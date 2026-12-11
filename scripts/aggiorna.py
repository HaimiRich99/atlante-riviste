#!/usr/bin/env python3
"""
Aggiorna data/stato.json: per ogni rivista in data/riviste.json stima la data
dell'ultimo contenuto pubblicato incrociando più segnali, perché gli RSS da
soli non bastano (molte riviste attive non li aggiornano o li hanno rotti).

Segnali, dal più affidabile al più indiziario:
  forti  -> API WordPress (/wp-json/wp/v2/posts), API Substack, feed RSS/Atom
  deboli -> sitemap XML (lastmod), date nella homepage (meta, <time>, JSON-LD,
            date negli URL degli articoli, date scritte in italiano)

Regola: "ultimo" = il segnale forte più recente; se un segnale debole è più
recente di oltre 7 giorni lo si usa comunque, marcato come "stima".
Solo libreria standard, più Pillow (facoltativo) per controllare e normalizzare i loghi.

Uso:  python scripts/aggiorna.py [--solo id1,id2] [--workers 16]
"""
import argparse
import concurrent.futures as cf
import datetime as dt
import email.utils
import gzip
import html
import json
import re
import ssl
import struct
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RIVISTE = ROOT / "data" / "riviste.json"
STATO = ROOT / "data" / "stato.json"

UA = "Mozilla/5.0 (compatible; litgraph-bot/1.0; navigatore di riviste letterarie)"
TIMEOUT = 20
MAX_BYTES = 4_000_000
NOW = dt.datetime.now(dt.timezone.utc)
FINESTRA = dt.timedelta(days=90)
NON_AUTORI = {"admin", "administrator", "amministratore", "editor", "redazione", "staff", "webmaster",
              "author", "autore", "autrice", "guest", "ospite", "user"}
N_RECENTI = 8            # articoli salvati per rivista, per la vista "Ultime uscite"
MESI = {m: i + 1 for i, m in enumerate(
    "gennaio febbraio marzo aprile maggio giugno luglio agosto settembre ottobre novembre dicembre".split())}
SOCIAL = ("instagram.com", "facebook.com", "issuu.com", "spotify.com")
# Domini da non visitare mai, neanche via redirect, feed o sitemap.
BLOCCATI = ("tokoloka", "totoloka")

_ssl_lax = ssl.create_default_context()
_ssl_lax.check_hostname = False
_ssl_lax.verify_mode = ssl.CERT_NONE


def bloccato(url):
    host = (urllib.parse.urlparse(url).hostname or "").lower()
    return any(b in host for b in BLOCCATI)


def _host(url):
    return (urllib.parse.urlparse(url).hostname or "").lower().removeprefix("www.")


class RedirectEsterno(Exception):
    def __init__(self, url):
        super().__init__(url)
        self.url = url


class _NoRedirectBloccati(urllib.request.HTTPRedirectHandler):
    """Segue i redirect solo dentro lo stesso dominio. Un redirect verso un altro
    dominio NON viene visitato: i domini scaduti delle riviste chiuse finiscono
    spesso a casinò o negozi. Lo si segnala per una verifica manuale."""
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        newurl = urllib.parse.urljoin(req.full_url, newurl)
        if bloccato(newurl) or _host(newurl) != _host(req.full_url):
            raise RedirectEsterno(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def _opener(ctx):
    return urllib.request.build_opener(_NoRedirectBloccati(), urllib.request.HTTPSHandler(context=ctx))


_OPENERS = {None: _opener(None), "lax": _opener(_ssl_lax)}


# ---------------------------------------------------------------- HTTP
def fetch(url, accept="*/*"):
    """GET -> (status, final_url, text, headers). Non solleva eccezioni."""
    if bloccato(url):
        return 451, url, "", {"errore": "dominio bloccato"}
    req = urllib.request.Request(url, headers={
        "User-Agent": UA, "Accept": accept, "Accept-Encoding": "gzip, deflate",
        "Accept-Language": "it,en;q=0.8"})
    for ctx in (None, "lax"):
        try:
            with _OPENERS[ctx].open(req, timeout=TIMEOUT) as r:
                raw = r.read(MAX_BYTES)
                enc = (r.headers.get("Content-Encoding") or "").lower()
                if enc == "gzip":
                    raw = gzip.decompress(raw)
                elif enc == "deflate":
                    raw = zlib.decompress(raw)
                cs = r.headers.get_content_charset() or "utf-8"
                return r.status, r.geturl(), raw.decode(cs, "replace"), dict(r.headers)
        except RedirectEsterno as e:
            return 399, url, "", {"redirect_esterno": e.url}
        except urllib.error.HTTPError as e:
            return e.code, url, "", dict(e.headers or {})
        except ssl.SSLError:
            continue
        except urllib.error.URLError as e:
            if isinstance(e.reason, ssl.SSLError) and ctx is None:
                continue
            return 0, url, "", {"errore": str(e.reason)[:120]}
        except Exception as e:  # timeout, reset, decodifica...
            return 0, url, "", {"errore": f"{type(e).__name__}: {e}"[:120]}
    return 0, url, "", {"errore": "SSL"}


# ---------------------------------------------------------------- date
def parse_date(s):
    if not s:
        return None
    s = html.unescape(str(s)).strip()
    d = None
    try:
        d = email.utils.parsedate_to_datetime(s)
    except Exception:
        pass
    if d is None:
        t = s.replace("Z", "+00:00")
        t = re.sub(r"(\.\d+)", "", t)
        for cand in (t, t[:25], t[:19], t[:10]):
            try:
                d = dt.datetime.fromisoformat(cand)
                break
            except Exception:
                continue
    if d is None:
        return None
    if d.tzinfo is None:
        d = d.replace(tzinfo=dt.timezone.utc)
    if d > NOW + dt.timedelta(days=1) or d.year < 1995:
        return None
    return d


def iso(d):
    return d.astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ") if d else None


def clean(s, n=160):
    s = html.unescape(re.sub(r"<[^>]+>", "", s or "")).strip()
    return re.sub(r"\s+", " ", s)[:n]


ESTRATTO_MAX = 300
_CODA = re.compile(r"(\[\s*(…|\.\.\.|&hellip;)\s*\]|\b(continua a leggere|leggi tutto|read more|leggi di più)\b.*$"
                   r"|l'articolo .{0,200} proviene da .*$|the post .{0,200} appeared first on .*$)", re.I | re.S)


def estratto(s, titolo=None):
    """Le prime righe di un articolo, in testo semplice, per l'anteprima nella pagina.
    Toglie HTML, i "[…]" e i "Continua a leggere" dei feed, e taglia a fine parola."""
    if not s:
        return None
    s = re.sub(r"<(script|style)\b.*?</\1>", " ", s, flags=re.I | re.S)
    s = html.unescape(re.sub(r"<[^>]+>", " ", s))
    s = _CODA.sub("", re.sub(r"\s+", " ", s)).strip(" \u00a0-–—:")
    if titolo and s.lower().startswith(titolo.lower()):
        s = s[len(titolo):].strip(" \u00a0-–—:.")
    if len(s) < 40:          # troppo poco per dire qualcosa
        return None
    if len(s) > ESTRATTO_MAX:
        s = s[:ESTRATTO_MAX].rsplit(" ", 1)[0].rstrip(",;:.–—-") + "…"
    return s


# ---------------------------------------------------------------- segnali
WP_TIPI_ESCLUSI = {"pages", "media", "blocks", "templates", "template-parts", "navigation",
                   "menu-items", "font-families", "font-faces", "global-styles", "wp_pattern",
                   "elementor_library", "product", "products", "feedback", "jp_pay_order",
                   "jp_pay_product", "e-landing-page", "e-floating-buttons"}


def _wp_url(api_root, route, query):
    if "rest_route=" in api_root:
        return f"{api_root}/{route}&{query}"
    return f"{api_root}/{route}?{query}"


def _wp_latest(api_root, rest_base):
    st, _, txt, _ = fetch(_wp_url(api_root, f"wp/v2/{rest_base}", f"per_page={N_RECENTI}&_fields=date_gmt,date,link,title,excerpt"),
                          "application/json")
    if st != 200:
        return None
    try:
        posts = json.loads(txt)
    except Exception:
        return None
    if not isinstance(posts, list) or not posts or not isinstance(posts[0], dict):
        return None
    recenti = []
    for p in posts:
        if not isinstance(p, dict):
            continue
        d = parse_date((p.get("date_gmt") + "Z") if p.get("date_gmt") else p.get("date"))
        if d:
            t = clean((p.get("title") or {}).get("rendered"))
            recenti.append((d, t, p.get("link"), None, estratto((p.get("excerpt") or {}).get("rendered"), t)))
    if not recenti:
        return None
    recenti.sort(key=lambda x: x[0], reverse=True)
    d, titolo, link = recenti[0][:3]
    sig = {"fonte": "wordpress", "data": d, "titolo": titolo, "link": link, "tipo_wp": rest_base,
           "recenti": recenti}
    after = (NOW - FINESTRA).strftime("%Y-%m-%dT%H:%M:%S")
    st2, _, _, h = fetch(_wp_url(api_root, f"wp/v2/{rest_base}", f"per_page=1&after={after}&_fields=id"),
                         "application/json")
    tot = h.get("X-WP-Total") or h.get("x-wp-total")
    if st2 == 200 and tot and tot.isdigit():
        sig["n90"] = int(tot)
    return sig


def from_wordpress(api_root):
    """Ultimo contenuto tra i post e i tipi personalizzati pubblici (es. 'contributo', 'racconti')."""
    api_root = api_root.rstrip("/")
    best = _wp_latest(api_root, "posts")
    if best is None and "rest_route=" not in api_root:
        # l'API non risponde affatto: inutile interrogare i tipi
        st, _, _, _ = fetch(api_root + "/", "application/json")
        if st != 200:
            return None
    st, _, txt, _ = fetch(_wp_url(api_root, "wp/v2/types", "_fields=rest_base,slug"), "application/json")
    tipi = []
    if st == 200:
        try:
            tipi = [t.get("rest_base") for t in json.loads(txt).values()]
        except Exception:
            tipi = []
    n90 = best.get("n90", 0) if best else 0
    for rb in tipi:
        if not rb or rb == "posts" or rb in WP_TIPI_ESCLUSI or rb.startswith("wp_"):
            continue
        s = _wp_latest(api_root, rb)
        if not s:
            continue
        n90 += s.get("n90", 0)
        tutti = (best or {}).get("recenti", []) + s["recenti"]
        if not best or s["data"] > best["data"]:
            best = s
        best["recenti"] = sorted(tutti, key=lambda x: x[0], reverse=True)[:N_RECENTI]
    if best:
        best["n90"] = n90
    return best


def from_substack(base):
    st, _, txt, _ = fetch(base.rstrip("/") + "/api/v1/posts?limit=20", "application/json")
    if st != 200:
        return None
    try:
        posts = json.loads(txt)
    except Exception:
        return None
    if not isinstance(posts, list) or not posts:
        return None
    ds = [(parse_date(p.get("post_date")), p) for p in posts]
    ds = [x for x in ds if x[0]]
    if not ds:
        return None
    ds.sort(key=lambda x: x[0], reverse=True)
    d, p = ds[0]
    recenti = [(x[0], clean(x[1].get("title")), x[1].get("canonical_url"),
                ", ".join(b.get("name", "") for b in (x[1].get("publishedBylines") or []) if b.get("name")) or None,
                estratto(x[1].get("subtitle") or x[1].get("description"), clean(x[1].get("title"))))
               for x in ds[:N_RECENTI]]
    return {"fonte": "substack", "data": d, "titolo": clean(p.get("title")),
            "link": p.get("canonical_url"), "n90": sum(1 for x in ds if NOW - x[0] <= FINESTRA),
            "n90_min": len(ds) == 20, "recenti": recenti}


def _local(tag):
    return tag.rsplit("}", 1)[-1].lower()


def parse_feed(txt):
    """Restituisce lista di (data, titolo, link, autore, estratto) da RSS o Atom."""
    try:
        root = ET.fromstring(txt.encode("utf-8", "replace") if isinstance(txt, str) else txt)
    except ET.ParseError:
        # alcuni feed hanno spazzatura prima della dichiarazione XML
        m = re.search(r"<(rss|feed|rdf:RDF)\b", txt)
        if not m:
            return None
        try:
            root = ET.fromstring(txt[m.start():].encode("utf-8", "replace"))
        except ET.ParseError:
            return None
    if _local(root.tag) not in ("rss", "feed", "rdf"):
        return None
    items = []
    for el in root.iter():
        if _local(el.tag) not in ("item", "entry"):
            continue
        d = titolo = link = autore = None
        sommario = contenuto = None
        for c in el:
            n = _local(c.tag)
            if n in ("pubdate", "published", "date", "issued") and not d:
                d = parse_date(c.text)
            elif n == "updated" and not d:
                d = parse_date(c.text)
            elif n == "title":
                titolo = clean(c.text)
            elif n == "link":
                link = c.get("href") or (c.text or "").strip() or link
            elif n == "creator" and (c.text or "").strip():
                autore = clean(c.text, 80)
            elif n == "author" and not autore:
                nome = next((x.text for x in c if _local(x.tag) == "name"), None) or c.text
                if nome and "@" not in nome:
                    autore = clean(nome, 80)
            elif n in ("description", "summary") and not sommario:
                sommario = c.text
            elif n in ("encoded", "content") and not contenuto:
                contenuto = c.text
        if d:
            items.append((d, titolo, link, autore, estratto(sommario, titolo) or estratto(contenuto, titolo)))
    return items


def from_feeds(candidates):
    for u in candidates:
        st, fu, txt, _ = fetch(u, "application/rss+xml, application/atom+xml, application/xml, text/xml")
        if st != 200 or not txt:
            continue
        items = parse_feed(txt)
        if not items:
            continue
        items.sort(key=lambda x: x[0], reverse=True)
        d, t, l = items[0][:3]
        n90 = sum(1 for x in items if NOW - x[0] <= FINESTRA)
        return {"fonte": "feed", "data": d, "titolo": t, "link": l, "feed": fu,
                "n90": n90, "n90_min": n90 == len(items) and len(items) >= 10,
                "recenti": items[:N_RECENTI]}
    return None


def from_sitemap(base, robots_txt, sezione=None):
    cands = [urllib.parse.urljoin(base + "/", c) for c in
             re.findall(r"(?im)^\s*sitemap:\s*(\S+)", robots_txt or "")]
    cands += [base + p for p in ("/sitemap_index.xml", "/wp-sitemap.xml", "/sitemap.xml")]
    seen = set()
    for u in cands:
        if u in seen:
            continue
        seen.add(u)
        st, _, txt, _ = fetch(u, "application/xml, text/xml")
        if st != 200 or "<" not in txt[:200]:
            continue
        locs = re.findall(r"<sitemap>\s*<loc>\s*([^<\s]+)", txt)
        if locs:  # indice: preferisci le sitemap degli articoli
            posts = [l for l in locs if re.search(r"post|articol|news|blog", l, re.I)
                     and not re.search(r"page|categor|tag|author|attachment", l, re.I)]
            best = None
            for child in (posts or locs)[:4]:
                st2, _, t2, _ = fetch(html.unescape(child), "application/xml, text/xml")
                if st2 == 200:
                    r = _sitemap_urls(t2, sezione)
                    if r and r.get("spam"):
                        return r
                    if r and (not best or r["data"] > best["data"]):
                        best = r
            if best:
                return best
            continue
        r = _sitemap_urls(txt, sezione)
        if r:
            return r
    return None


URL_ANNO_MESE = re.compile(r"/(20\d\d)/(0[1-9]|1[0-2])/(?:(0[1-9]|[12]\d|3[01])/)?")
# pagine che cambiano senza che esca nulla di nuovo, o che non sono letteratura
NON_ARTICOLO = re.compile(
    r"cache|/tag/|/category/|/categoria/|/author/|/autore/|/page/|collabora|contatt|chi-siamo|about|"
    r"newsletter|privacy|cookie|redazione|/shop|/product|/prodott|/negozio|/cart|/carrello|"
    r"tank-top|apparel|jersey|sneaker|casino|/libri/?$|/numeri|tutti-i-numeri", re.I)
# se compaiono nella sitemap, il dominio è probabilmente compromesso o rivenduto
SPAM = re.compile(r"tank-top|apparel|ncaa|jersey|casino|slot|betting|viagra|replica|outlet", re.I)


def _sitemap_urls(txt, base=None):
    """lastmod è la data di *modifica*: se l'URL contiene /AAAA/MM/ usiamo quella
    (un vecchio post ritoccato non deve sembrare un articolo nuovo). Si scartano la
    home, le pagine di servizio e gli URL fuori dalla sezione della rivista."""
    best = None
    spam = 0
    for m in re.finditer(r"<url>(.*?)</url>", txt, re.S):
        blk = m.group(1)
        lm = re.search(r"<lastmod>\s*([^<\s]+)", blk)
        loc = re.search(r"<loc>\s*([^<\s]+)", blk)
        d = parse_date(lm.group(1)) if lm else None
        if not loc:
            continue
        u_loc = html.unescape(loc.group(1))
        if SPAM.search(u_loc):
            spam += 1
            continue
        if NON_ARTICOLO.search(u_loc):
            continue
        if base and not u_loc.rstrip("/").startswith(base.rstrip("/")):
            continue
        if not urllib.parse.urlparse(u_loc).path.strip("/"):
            continue  # la home cambia sempre
        loc = re.match(r"(.*)", u_loc)
        u = URL_ANNO_MESE.search(loc.group(1)) if loc else None
        if u:
            try:
                du = dt.datetime(int(u[1]), int(u[2]), int(u[3] or 1), 12, tzinfo=dt.timezone.utc)
            except ValueError:
                du = None
            if du and (not d or d - du > dt.timedelta(days=31)):
                d = du if du <= NOW else None
        if d and (not best or d > best[0]):
            best = (d, loc.group(1) if loc else None)
    if spam >= 3:
        return {"fonte": "sitemap", "spam": spam}
    if not best:
        return None
    return {"fonte": "sitemap", "data": best[0], "titolo": None, "link": html.unescape(best[1] or "")}


DATE_URL = re.compile(r"/(20\d\d)/(0[1-9]|1[0-2])/(0[1-9]|[12]\d|3[01])/")
DATE_IT = re.compile(r"\b([0-3]?\d)\s+(" + "|".join(MESI) + r")\s+(20\d\d)\b", re.I)


def from_homepage(page, host, sezione=None):
    """Ultimo appiglio. Si ignorano le date di *oggi* non legate a un link: molti temi
    stampano la data del giorno nell'intestazione."""
    oggi = NOW.date()
    cands = []
    for pat in (r'property="article:published_time"\s+content="([^"]+)"',
                r'content="([^"]+)"\s+property="article:published_time"',
                r'"datePublished"\s*:\s*"([^"]+)"',
                r'<time[^>]+datetime="([^"]+)"'):
        for m in re.finditer(pat, page):
            d = parse_date(m.group(1))
            if d and d.date() != oggi:
                cands.append((d, "meta", None))
    for m in re.finditer(r'href="([^"]+)"', page):
        href = m.group(1)
        if host not in href and not href.startswith("/"):
            continue
        if sezione and href.startswith("http") and not href.startswith(sezione):
            continue
        u = DATE_URL.search(href)
        if u:
            try:
                d = dt.datetime(int(u[1]), int(u[2]), int(u[3]), 12, tzinfo=dt.timezone.utc)
            except ValueError:
                continue
            if d <= NOW:
                cands.append((d, "url", href))
    testo = re.sub(r"<script.*?</script>|<style.*?</style>", " ", page, flags=re.S | re.I)
    testo = re.sub(r"<[^>]+>", " ", testo)
    for m in DATE_IT.finditer(testo):
        try:
            d = dt.datetime(int(m[3]), MESI[m[2].lower()], int(m[1]), 12, tzinfo=dt.timezone.utc)
        except ValueError:
            continue
        if d <= NOW and d.date() != oggi:
            cands.append((d, "testo", None))
    if not cands:
        return None
    cands.sort(key=lambda x: x[0], reverse=True)
    d, how, link = cands[0]
    return {"fonte": "homepage", "data": d, "titolo": None, "link": link, "come": how}


# ---------------------------------------------------------------- loghi
# Il logo di ogni rivista si scarica UNA volta e si salva in assets/loghi/<id>.<ext>;
# ai giri successivi si riusa il file. Se non si trova, si riprova dopo RIPROVA_LOGO.
LOGHI = ROOT / "assets" / "loghi"
LOGO_MAX = 600_000
LOGO_LATO = 256          # i loghi nuovi si salvano in PNG, al massimo 256 px di lato
RIPROVA_LOGO = dt.timedelta(days=14)
# Icone di piattaforma (WordPress, Wix, Blogger, Drupal...): non sono il logo della rivista.
GENERICI_DIR = ROOT / "scripts" / "loghi_generici"
GENERICI_URL = re.compile(r"wp-includes/images/w-logo|//s\d\.wp\.com/i/|wordpress\.com/i/|/misc/favicon\.ico"
                          r"|wix\.com/favicon|parastorage\.com/client/pfavico|blogger\.com/favicon"
                          r"|squarespace\.com/universal/default-favicon", re.I)
GENERICI_SHA = set()     # impronte di icone trovate identiche su riviste diverse (da stato.json)

try:  # Pillow serve a riconoscere icone generiche o vuote e a normalizzare i file; senza, si fa a meno
    from PIL import Image, ImageStat
except ImportError:
    Image = None


def _su_bianco(im):
    im = im.convert("RGBA")
    bg = Image.new("RGBA", im.size, (255, 255, 255, 255))
    bg.alpha_composite(im)
    return bg.convert("RGB")


def _dhash(im):
    g = _su_bianco(im).convert("L").resize((9, 8), Image.LANCZOS)
    p = list(g.tobytes())
    return sum(1 << i for i in range(64) if p[(i // 8) * 9 + i % 8] > p[(i // 8) * 9 + i % 8 + 1])


_DHASH_GENERICI = None


def _dhash_generici():
    global _DHASH_GENERICI
    if _DHASH_GENERICI is None:
        _DHASH_GENERICI = []
        for f in sorted(GENERICI_DIR.glob("*")) if Image else []:
            try:
                _DHASH_GENERICI.append(_dhash(Image.open(f)))
            except Exception:
                pass
    return _DHASH_GENERICI


def sha(b):
    import hashlib
    return hashlib.sha1(b).hexdigest()


def generico(b):
    """True se l'immagine è un'icona di piattaforma, vuota (tutta bianca, trasparente o di un
    solo colore) o già vista identica su un'altra rivista."""
    if sha(b) in GENERICI_SHA:
        return True
    if not Image:
        return False
    try:
        import io
        im = Image.open(io.BytesIO(b))
        im.load()
    except Exception:
        return False
    if max(ImageStat.Stat(_su_bianco(im)).stddev) < 8:
        return True
    h = _dhash(im)
    return any(bin(h ^ g).count("1") <= 6 for g in _dhash_generici())


def normalizza(b):
    """-> (bytes PNG, larghezza, altezza): toglie i margini vuoti e riduce a LOGO_LATO px.
    Senza Pillow restituisce l'originale."""
    if not Image:
        return None
    try:
        import io
        im = Image.open(io.BytesIO(b))
        im.load()
        im = im.convert("RGBA")
        bianco = _su_bianco(im)
        fondo = Image.new("RGB", im.size, (255, 255, 255))
        from PIL import ImageChops
        box = ImageChops.difference(bianco, fondo).convert("L").point(lambda v: 255 if v > 12 else 0).getbbox()
        if box and (box[2] - box[0]) * (box[3] - box[1]) < im.width * im.height:
            m = max(1, round(max(box[2] - box[0], box[3] - box[1]) * .04))  # un filo di respiro
            box = (max(0, box[0] - m), max(0, box[1] - m), min(im.width, box[2] + m), min(im.height, box[3] + m))
            im = im.crop(box)
        im.thumbnail((LOGO_LATO, LOGO_LATO), Image.LANCZOS)
        out = io.BytesIO()
        im.save(out, "PNG", optimize=True)
        return out.getvalue(), im.width, im.height
    except Exception:
        return None


def fetch_bin(url):
    """GET di un'immagine -> bytes o None. Stesse protezioni di fetch (redirect, domini bloccati).
    Scarta anche le icone generiche riconoscibili dall'indirizzo, pure dopo un redirect."""
    if bloccato(url) or GENERICI_URL.search(url):
        return None
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "image/avif,image/webp,image/png,image/*;q=0.8"})
    for ctx in (None, "lax"):
        try:
            with _OPENERS[ctx].open(req, timeout=TIMEOUT) as r:
                if r.status != 200 or GENERICI_URL.search(r.geturl()):
                    return None
                data = r.read(LOGO_MAX + 1)
                return data if len(data) <= LOGO_MAX else None
        except ssl.SSLError:
            continue
        except urllib.error.URLError as e:
            if isinstance(e.reason, ssl.SSLError) and ctx is None:
                continue
            return None
        except Exception:
            return None
    return None


def formato_immagine(b):
    """Riconosce il formato dai primi byte. Gli SVG (e tutto il resto) sono rifiutati:
    possono contenere script e verrebbero serviti dal nostro dominio."""
    if b[:8] == b"\x89PNG\r\n\x1a\n":
        return "png"
    if b[:3] == b"\xff\xd8\xff":
        return "jpg"
    if b[:6] in (b"GIF87a", b"GIF89a"):
        return "gif"
    if b[:4] == b"RIFF" and b[8:12] == b"WEBP":
        return "webp"
    if b[:4] == b"\x00\x00\x01\x00":
        return "ico"
    return None


def dim_immagine(b, fmt):
    """(larghezza, altezza) in pixel, se ricavabili dall'intestazione."""
    try:
        if fmt == "png":
            return struct.unpack(">II", b[16:24])
        if fmt == "gif":
            return struct.unpack("<HH", b[6:10])
        if fmt == "ico":
            n = struct.unpack("<H", b[4:6])[0]
            lato = max((b[6 + 16 * i] or 256) for i in range(min(n, 20)))
            return lato, lato
        if fmt == "jpg":
            i = 2
            while i < len(b) - 9:
                if b[i] != 0xFF:
                    i += 1
                    continue
                m = b[i + 1]
                if m in (0xC0, 0xC1, 0xC2):
                    h, w = struct.unpack(">HH", b[i + 5:i + 9])
                    return w, h
                i += 2 + struct.unpack(">H", b[i + 2:i + 4])[0]
        if fmt == "webp":
            if b[12:16] == b"VP8X":
                w = int.from_bytes(b[24:27], "little") + 1
                h = int.from_bytes(b[27:30], "little") + 1
                return w, h
            if b[12:16] == b"VP8 ":
                w, h = struct.unpack("<HH", b[26:30])
                return w & 0x3FFF, h & 0x3FFF
    except Exception:
        return None
    return None


def _attr(tag, nome):
    m = re.search(r"\b" + nome + r"""\s*=\s*["']([^"']*)["']""", tag, re.I)
    return html.unescape(m.group(1)).strip() if m else ""


NON_LOGO = re.compile(r"sponsor|partner|patrocin|footer|payment|paypal|facebook|\bfb\b|instagram|\big\b|twitter"
                      r"|linkedin|youtube|whatsapp|telegram|tiktok|spotify|pinterest|tumblr|social|badge|banner"
                      r"|cookie|siae|creative-?commons|gravatar", re.I)
# "logo" come parola a sé (logo.png, site-logo, custom-logo), non dentro "decalogo" o "catalogo"
PAROLA_LOGO = re.compile(r"(?<![a-z])logo|(?:site|main|header|brand)logo", re.I)


def _src_img(tag, base):
    """L'indirizzo vero di un <img>, anche se caricato in differita (data-src, srcset)."""
    for nome in ("data-lazy-src", "data-src", "src"):
        v = _attr(tag, nome)
        if v and not v.startswith("data:"):
            return urllib.parse.urljoin(base, v)
    for nome in ("data-srcset", "srcset"):
        v = _attr(tag, nome)
        if v:
            return urllib.parse.urljoin(base, v.split(",")[0].split()[0])
    return None


def _wp_media(wp_root, mid):
    """URL di un'immagine della libreria media WordPress, in una misura adatta a un logo."""
    st, _, txt, _ = fetch(wp_root.rstrip("/") + f"/wp/v2/media/{int(mid)}", "application/json")
    if st != 200:
        return None
    try:
        j = json.loads(txt)
        md = j.get("media_details") or {}
        misure = md.get("sizes") or {}
        prop = (md.get("width") or 1) / (md.get("height") or 1)
        # solo le misure in proporzione: "thumbnail" e simili sono ritagli a quadrato che tagliano le scritte
        adatte = [m for nome, m in misure.items() if isinstance(m, dict) and "thumb" not in nome
                  and m.get("width") and m.get("height") and abs(m["width"] / m["height"] / prop - 1) < .03
                  and 150 <= max(m["width"], m["height"]) <= 600]
        if adatte:
            return min(adatte, key=lambda m: max(m["width"], m["height"]))["source_url"]
        return j.get("source_url")
    except Exception:
        return None


def candidati_logo(page, final, origin, wp_root):
    """Possibili loghi in ordine di preferenza. Prima le icone quadrate grandi (icona del sito
    WordPress, apple-touch-icon, <link rel=icon> ampie), poi il logo vero e proprio (logo del tema
    WordPress, <img> con "logo" nella classe o nel nome), infine favicon piccole e percorsi standard.
    Le icone generiche vengono scartate più avanti, così si passa al candidato successivo."""
    cand = []
    if wp_root:
        st, _, txt, _ = fetch(wp_root.rstrip("/") + "/", "application/json")
        if st == 200:
            try:
                j = json.loads(txt)
                if j.get("site_icon_url"):
                    cand.append((0, 512, j["site_icon_url"]))
                if isinstance(j.get("site_logo"), int) and j["site_logo"] > 0:
                    u = _wp_media(wp_root, j["site_logo"])
                    if u:
                        cand.append((3, 300, u))
            except Exception:
                pass
    for m in re.finditer(r"<link\b[^>]*>", page[:200_000], re.I):
        tag = m.group(0)
        rel, href = _attr(tag, "rel").lower(), _attr(tag, "href")
        if not href or href.startswith("data:") or href.lower().split("?")[0].endswith(".svg"):
            continue
        lati = [int(x) for x in re.findall(r"(\d+)x\d+", _attr(tag, "sizes"))]
        lato = max(lati) if lati else 0
        if "apple-touch-icon" in rel:
            cand.append((1, lato or 180, urllib.parse.urljoin(final, href)))
        elif "icon" in rel.split():
            cand.append((2 if lato >= 96 else 5, lato or 32, urllib.parse.urljoin(final, href)))
    n_img = 0
    for m in re.finditer(r"<img\b[^>]*>", page[:300_000], re.I):
        tag = m.group(0)
        src = _src_img(tag, final)
        if not src:
            continue
        nomi = " ".join((_attr(tag, "class"), _attr(tag, "id"), _attr(tag, "alt"),
                         urllib.parse.urlparse(src).path.rsplit("/", 1)[-1]))
        if not PAROLA_LOGO.search(nomi) or NON_LOGO.search(nomi) or src.lower().split("?")[0].endswith(".svg"):
            continue
        cand.append((3 if "custom-logo" in nomi else 4, 200 - n_img, src))
        n_img += 1
        if n_img == 3:
            break
    cand.append((6, 180, origin + "/apple-touch-icon.png"))
    cand.append((7, 32, origin + "/favicon.ico"))
    cand.sort(key=lambda c: (c[0], -c[1]))
    return list(dict.fromkeys(u for _, _, u in cand))


def _info_logo(f, w, h):
    info = {"file": f.relative_to(ROOT).as_posix()}
    if w and h:
        info.update(w=w, h=h, lato=min(w, h))
    return info


def logo(r, page, final, origin, wp_root, prev):
    """Restituisce (campo 'logo' per stato.json o None, data dell'ultimo tentativo o None)."""
    esistente = next(iter(sorted(LOGHI.glob(f"{r['id']}.*"))), None)
    if esistente:
        if not generico(esistente.read_bytes()):  # già scaricato e valido: si riusa
            vecchio = prev.get("logo") or {}
            info = {"file": esistente.relative_to(ROOT).as_posix()}
            info.update({k: vecchio[k] for k in ("w", "h", "lato") if vecchio.get(k)})
            return info, None
        esistente.unlink()       # era un'icona generica: si cerca di nuovo, subito
    else:
        t = parse_date(prev.get("logo_tentato"))
        if t and NOW - t < RIPROVA_LOGO:
            return None, prev["logo_tentato"]
    migliore = None
    for u in candidati_logo(page, final, origin, wp_root)[:10]:
        b = fetch_bin(u)
        fmt = formato_immagine(b) if b else None
        if not fmt or generico(b):
            continue
        n = normalizza(b)
        if n:
            b, fmt, (w, h) = n[0], "png", n[1:]
        else:
            w, h = dim_immagine(b, fmt) or (0, 0)
        if w and h and max(w, h) / min(w, h) > 3.2:   # striscione troppo largo per un riquadro
            continue
        voto = (w * h) ** .5 if w and h else 0
        if not migliore or voto > migliore[0]:
            migliore = (voto, b, fmt, w, h)
        if voto >= 96:  # abbastanza nitido: basta così
            break
    if not migliore:
        return None, iso(NOW)
    _, b, fmt, w, h = migliore
    LOGHI.mkdir(parents=True, exist_ok=True)
    for vecchio in LOGHI.glob(f"{r['id']}.*"):
        vecchio.unlink()
    f = LOGHI / f"{r['id']}.{fmt}"
    f.write_bytes(b)
    return _info_logo(f, w, h), None


# ---------------------------------------------------------------- per rivista
def analizza(r, prev=None):
    prev = prev or {}
    url = r.get("url")
    out = {"controllato": iso(NOW)}
    if not url or r.get("monitor") is False:
        out["esito"] = "non-monitorata"
        return out
    if any(s in url for s in SOCIAL):
        out["esito"] = "social"
        return out
    st, final, page, hdr = fetch(url, "text/html,application/xhtml+xml")
    out["http"] = st
    if hdr.get("redirect_esterno"):
        out["esito"] = "redirect-esterno"
        out["redirect_verso"] = hdr["redirect_esterno"]  # non visitato: da verificare a mano
        return out
    if final and final != url:
        out["url_finale"] = final
    if st == 0 or st >= 400 or not page:
        # un secondo tentativo dopo una pausa: molti piccoli hosting sono lenti
        time.sleep(3)
        st, final, page, hdr = fetch(url, "text/html,application/xhtml+xml")
        out["http"] = st
        if st == 0 or st >= 400 or not page:
            out["esito"] = "irraggiungibile"
            if hdr.get("errore"):
                out["errore"] = hdr["errore"]
            return out
    p = urllib.parse.urlparse(final or url)
    origin = f"{p.scheme}://{p.netloc}"
    host = p.netloc.replace("www.", "")
    path = p.path.rstrip("/")
    base = origin + (path if path and not re.search(r"\.\w{2,5}$", path) else "")

    segnali = []
    piattaforma = None
    api = re.search(r'<link[^>]+rel="https://api\.w\.org/"[^>]+href="([^"]+)"', page) \
        or re.search(r'href="([^"]+)"[^>]+rel="https://api\.w\.org/"', page)
    wp_root = None
    if api or "wp-content" in page or "wp-includes" in page:
        piattaforma = "wordpress"
        wp_root = html.unescape(api.group(1)) if api else origin + "/wp-json"
        roots = [html.unescape(api.group(1))] if api else []
        roots += [origin + "/wp-json", base + "/wp-json", origin + "/?rest_route="]
        for root in dict.fromkeys(roots):
            s = from_wordpress(root)
            if s:
                segnali.append(s)
                break
    if "substack" in page[:20000] or "substack.com" in host:
        piattaforma = piattaforma or "substack"
        s = from_substack(origin)
        if s:
            segnali.append(s)
    if "blogger.com" in page[:20000] or host.endswith("blogspot.com"):
        piattaforma = piattaforma or "blogger"
    if "wix.com" in page[:30000] or "wixsite" in host:
        piattaforma = piattaforma or "wix"
    if "squarespace" in page[:30000]:
        piattaforma = piattaforma or "squarespace"

    try:
        info_logo, tentato = logo(r, page, final, origin, wp_root, prev)
    except Exception:
        info_logo, tentato = None, iso(NOW)
    if info_logo:
        out["logo"] = info_logo
    elif tentato:
        out["logo_tentato"] = tentato

    feeds = [urllib.parse.urljoin(final, html.unescape(m)) for m in re.findall(
        r'<link[^>]+type="application/(?:rss|atom)\+xml"[^>]+href="([^"]+)"', page)]
    feeds += [urllib.parse.urljoin(final, html.unescape(m)) for m in re.findall(
        r'<link[^>]+href="([^"]+)"[^>]+type="application/(?:rss|atom)\+xml"', page)]
    feeds = [f for f in feeds if "comments" not in f]
    feeds += [base + s for s in ("/feed/", "/feed", "/rss", "/rss.xml", "/atom.xml",
                                 "/index.xml", "/feeds/posts/default", "/blog-feed.xml")]
    s = from_feeds(list(dict.fromkeys(feeds))[:9])
    if s:
        segnali.append(s)

    _, _, robots, _ = fetch(origin + "/robots.txt", "text/plain")
    sezione = base if base != origin else None  # es. pidgin.it/split: solo quella sezione
    s = from_sitemap(origin, robots, sezione)
    if s and s.get("spam"):
        out["sospetto"] = f"la sitemap contiene {s['spam']} pagine commerciali estranee: dominio forse compromesso"
        s = None
    if s:
        segnali.append(s)
    s = from_homepage(page, host, sezione)
    if s:
        segnali.append(s)

    if piattaforma:
        out["piattaforma"] = piattaforma
    if not segnali:
        out["esito"] = "senza-date"
        return out

    forti = [x for x in segnali if x["fonte"] in ("wordpress", "substack", "feed")]
    deboli = [x for x in segnali if x not in forti]
    best_f = max(forti, key=lambda x: x["data"]) if forti else None
    best_d = max(deboli, key=lambda x: x["data"]) if deboli else None
    if best_f and (not best_d or best_d["data"] - best_f["data"] <= dt.timedelta(days=7)):
        best, certezza = best_f, "alta"
    else:
        best, certezza = best_d, "stima"
    out["esito"] = "ok"
    out["ultimo"] = {"data": iso(best["data"]), "fonte": best["fonte"], "certezza": certezza}
    if best.get("titolo"):
        out["ultimo"]["titolo"] = best["titolo"]
    if best.get("link"):
        out["ultimo"]["link"] = best["link"]
    # se la data migliore viene da un segnale debole, prendi titolo/link dal forte più recente
    if certezza == "stima" and best_f:
        out["ultimo_certo"] = {"data": iso(best_f["data"]), "fonte": best_f["fonte"],
                               "titolo": best_f.get("titolo"), "link": best_f.get("link")}
    # ultimi articoli (dai soli segnali affidabili), senza doppioni
    visti, recenti = {}, []
    nome_sito = re.sub(r"[^a-z0-9]", "", (r.get("nome") or "").lower())
    for d, t, l, a, e in sorted((x for s_ in forti for x in s_.get("recenti", [])), key=lambda x: x[0], reverse=True):
        if not (t and l) or bloccato(l):
            continue
        if a:  # "admin", "redazione" o il nome della rivista non sono autori
            k = re.sub(r"[^a-z0-9]", "", a.lower())
            if not k or k in NON_AUTORI or k == nome_sito or k == re.sub(r"[^a-z0-9]", "", host.split(".")[0]):
                a = None
        chiave = re.sub(r"\W+", "", t.lower())   # stesso articolo da due fonti, anche con link diversi
        if chiave in visti:
            if a and "autore" not in visti[chiave]:
                visti[chiave]["autore"] = a
            if "?p=" in visti[chiave]["link"] and "?p=" not in l:   # meglio il link leggibile
                visti[chiave]["link"] = l
            if e and "estratto" not in visti[chiave]:
                visti[chiave]["estratto"] = e
            continue
        if len(recenti) == N_RECENTI:
            continue
        art = {"data": iso(d), "titolo": t, "link": l}
        if a:
            art["autore"] = a
        if e:
            art["estratto"] = e
        visti[chiave] = art
        recenti.append(art)
    if recenti:
        out["recenti"] = recenti
    ritmo = next((x for x in sorted(forti, key=lambda x: x["fonte"] != "wordpress") if "n90" in x), None)
    if ritmo:
        out["n90"] = ritmo["n90"]
        if ritmo.get("n90_min"):
            out["n90_min"] = True
    out["segnali"] = {x["fonte"]: iso(x["data"]) for x in segnali}
    feed = next((x.get("feed") for x in segnali if x.get("feed")), None)
    if feed:
        out["feed"] = feed
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--solo", help="id separati da virgola")
    ap.add_argument("--workers", type=int, default=16)
    a = ap.parse_args()
    riviste = json.loads(RIVISTE.read_text(encoding="utf-8"))
    vecchio = json.loads(STATO.read_text(encoding="utf-8")) if STATO.exists() else {"riviste": {}}
    todo = [r for r in riviste if not a.solo or r["id"] in a.solo.split(",")]
    res = dict(vecchio.get("riviste", {}))
    GENERICI_SHA.update(vecchio.get("loghi_generici", []))
    t0 = time.time()
    with cf.ThreadPoolExecutor(a.workers) as ex:
        futs = {ex.submit(analizza, r, res.get(r["id"], {})): r for r in todo}
        for i, f in enumerate(cf.as_completed(futs), 1):
            r = futs[f]
            try:
                o = f.result()
            except Exception as e:
                o = {"esito": "errore", "errore": f"{type(e).__name__}: {e}"[:120], "controllato": iso(NOW)}
            # non perdere una data nota se oggi il sito non risponde
            prev = res.get(r["id"], {})
            if o.get("esito") != "ok" and prev.get("ultimo"):
                o["ultimo"] = prev["ultimo"]
                o["ultimo_da_controllo_precedente"] = True
            # il logo già scaricato resta anche se oggi il sito non risponde
            f_logo = ROOT / (prev.get("logo") or {}).get("file", "-")
            if "logo" not in o and f_logo.is_file():
                if generico(f_logo.read_bytes()):
                    f_logo.unlink()
                else:
                    o["logo"] = prev["logo"]
            res[r["id"]] = o
            u = o.get("ultimo", {})
            print(f"[{i:3}/{len(todo)}] {r['id']:28} {o.get('esito',''):15} {u.get('data','')[:10]} {u.get('fonte','')}",
                  flush=True)
            if i % 20 == 0:  # salvataggio progressivo: un'interruzione non butta via il lavoro
                salva(res, riviste)
    doppioni_loghi(res, riviste)
    salva(res, riviste)
    print(f"Fatto in {time.time() - t0:.0f}s -> {STATO}")


def doppioni_loghi(res, riviste):
    """Lo stesso file su riviste di domini diversi è un'icona di piattaforma (tema, hosting...):
    lo si toglie e se ne ricorda l'impronta, così al prossimo giro si cerca il logo vero."""
    host = {r["id"]: _host(r["url"]) for r in riviste if r.get("url")}
    gruppi = {}
    for k, o in res.items():
        f = ROOT / (o.get("logo") or {}).get("file", "-")
        if k in host and f.is_file():
            gruppi.setdefault(sha(f.read_bytes()), []).append((k, f))
    for h, voci in gruppi.items():
        if len({host[k] for k, _ in voci}) < 2:
            continue
        GENERICI_SHA.add(h)
        for k, f in voci:
            print(f"logo generico (uguale su {len(voci)} riviste): {k}", flush=True)
            f.unlink(missing_ok=True)
            res[k].pop("logo", None)
            res[k].pop("logo_tentato", None)


def salva(res, riviste):
    ids = {r["id"] for r in riviste}
    out = {k: v for k, v in sorted(res.items()) if k in ids}
    tmp = STATO.with_suffix(".tmp")
    tmp.write_text(json.dumps({"aggiornato": iso(NOW), "riviste": out, "loghi_generici": sorted(GENERICI_SHA)},
                              ensure_ascii=False, indent=1),
                   encoding="utf-8")
    tmp.replace(STATO)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
