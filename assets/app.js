// Atlante delle riviste: logica della pagina. Nessuna libreria esterna.
(() => {
  "use strict";

  // ------------------------------------------------------------ vocabolari
  const GENERI = ["racconti", "poesia", "critica", "mista"];
  const GENERE = { racconti: "Racconti", poesia: "Poesia", critica: "Critica", mista: "Mista" };
  const GENERE_PLUR = { racconti: "Racconti", poesia: "Poesia", critica: "Critica", mista: "Miste" };
  // [etichetta breve per le schede, etichetta piena per filtri e anagrafica]
  const FUNZ = {
    racconti: ["racconti", "racconti"], poesia: ["poesia", "poesia"], critica: ["critica", "critica e saggi"],
    recensioni: ["recensioni", "recensioni"], cultura: ["cultura", "cultura e arti"], interviste: ["interviste", "interviste"],
    genere: ["fantastico", "fantastico e genere"], immagini: ["immagini", "immagini e fumetto"],
    reportage: ["reportage", "reportage"], traduzioni: ["traduzioni", "traduzioni"], audio: ["podcast", "podcast"],
  };
  const FORMATO = { web: "sito", numeri: "a numeri", cartaceo: "anche su carta", newsletter: "newsletter", social: "social" };
  const VITA = { viva: "Viva", attiva: "Attiva", dormiente: "Ferma da mesi", silente: "Ferma da tempo", chiusa: "Chiusa", ignota: "Da verificare" };
  const FERME = new Set(["dormiente", "silente", "chiusa"]);
  const GIORNI_USCITE = 45;
  const NON_AUTORI = new Set(["admin", "administrator", "amministratore", "editor", "redazione", "staff",
    "webmaster", "author", "autore", "autrice", "guest", "ospite", "user"]);
  const ARTICOLI = new Set(["il", "lo", "la", "i", "gli", "le", "l", "un", "una", "the"]);
  const DAY = 864e5;

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const semplifica = (x) => String(x || "").toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "");
  const elenco = (a) => (a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " e " + a[a.length - 1]);
  const maiuscola = (s) => s.replace(/^./, (c) => c.toUpperCase());
  const fmtData = new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "long", year: "numeric" });
  const fmtGiorno = new Intl.DateTimeFormat("it-IT", { weekday: "long", day: "numeric" });
  const fmtGiornoMese = new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "long" });
  const fmtMese = new Intl.DateTimeFormat("it-IT", { month: "long", year: "numeric" });

  // ------------------------------------------------------------ tempo
  // Giorni di calendario (non ore) tra t e oggi: un articolo di ieri sera è "ieri" ovunque.
  function giorniDiCalendario(t) {
    const oggi = new Date(); oggi.setHours(0, 0, 0, 0);
    const g = new Date(t); g.setHours(0, 0, 0, 0);
    return Math.max(0, Math.round((oggi - g) / DAY));
  }
  function fa(t) {
    const n = giorniDiCalendario(t);
    if (n === 0) return "oggi";
    if (n === 1) return "ieri";
    if (n < 30) return `${n} giorni fa`;
    if (n < 365) { const m = Math.round(n / 30.4); return m <= 1 ? "un mese fa" : `${m} mesi fa`; }
    const a = Math.round(n / 365); return a <= 1 ? "un anno fa" : `${a} anni fa`;
  }

  // ------------------------------------------------------------ forme e loghi
  function forma(tipo, lato, colore) {
    const p = { racconti: `<circle cx="50" cy="50" r="50"/>`, poesia: `<path d="M50 4 100 96H0z"/>`,
                critica: `<rect width="100" height="100"/>`, mista: `<path d="M50 0 93.3 25v50L50 100 6.7 75V25z"/>` }[tipo];
    return `<svg width="${lato}" height="${lato}" viewBox="0 0 100 100" fill="${colore || `var(--${tipo})`}" aria-hidden="true">${p}</svg>`;
  }
  const ferma = (r) => FERME.has(r.vita) || r.vita === "ignota";
  const coloreDi = (r) => (ferma(r) ? "var(--spento)" : `var(--${r.tipo})`);
  // lato nel manifesto: da 44 px (uscita oggi) a 8 px (ferma da mesi), su scala logaritmica
  const latoManifesto = (r) => (r.giorni == null ? 8 : Math.round(Math.max(8, 44 - 7 * Math.log(1 + r.giorni))));

  function iniziali(nome) {
    const parole = nome.replace(/[’']/g, " ").split(/[\s.\-–:|/\\]+/).filter((w) => /\p{L}/u.test(w));
    const utili = parole.filter((w, i) => !(ARTICOLI.has(w.toLowerCase()) && i < parole.length - 1));
    return (utili.slice(0, 2).map((w) => w.match(/\p{L}/u)[0]).join("") || nome[0]).toUpperCase();
  }
  // Tassello con il logo (scaricato una volta dallo script) o, se manca, un monogramma.
  function tassello(r, cls = "") {
    const l = r.s.logo;
    const mono = `<span class="mono">${esc(iniziali(r.nome))}</span>`;
    if (l && l.file && !r.s.sospetto) {   // niente logo da un dominio forse compromesso
      const lungo = Math.max(l.w || l.lato || 0, l.h || l.lato || 0);
      return `<span class="logo ${lungo && lungo < 48 ? "piccolo" : ""} ${cls}" aria-hidden="true">`
        + `<img src="${esc(l.file)}" alt="" loading="lazy" decoding="async" onerror="this.remove()">${mono}</span>`;
    }
    return `<span class="logo ${cls}" aria-hidden="true">${mono}</span>`;
  }

  // ------------------------------------------------------------ dati
  const DEFAULT = { tipo: "", funzione: "", q: "", soloAttive: true };
  const st = { tab: "riviste", ordine: "recenti", compatta: false, ...DEFAULT };
  let R = [], perId = new Map(), aggiornato = null;

  async function carica() {
    const [riviste, stato] = await Promise.all([
      fetch("data/riviste.json", { cache: "no-cache" }).then((r) => r.json()),
      fetch("data/stato.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : { riviste: {} })).catch(() => ({ riviste: {} })),
    ]);
    aggiornato = stato.aggiornato ? new Date(stato.aggiornato) : null;
    const ora = Date.now();
    R = riviste.map((r) => {
      const s = stato.riviste?.[r.id] || {};
      let ultimo = s.ultimo ? { ...s.ultimo } : null;
      if (r.ultimo_manuale && (!ultimo || r.ultimo_manuale > ultimo.data)) {
        ultimo = { data: r.ultimo_manuale, fonte: "manuale", certezza: "alta", titolo: r.nota_manuale };
      }
      const t = ultimo ? new Date(ultimo.data).getTime() : null;
      const giorni = t ? Math.max(0, (ora - t) / DAY) : null;
      let vita;
      if (r.stato === "chiusa" && (giorni == null || giorni > 180)) vita = "chiusa";
      else if (giorni == null) vita = "ignota";
      else if (giorni <= 30) vita = "viva";
      else if (giorni <= 180) vita = "attiva";
      else if (giorni <= 540) vita = "dormiente";
      else vita = "silente";
      return { ...r, s, ultimo, t, giorni, vita };
    });
    perId = new Map(R.map((r) => [r.id, r]));
  }

  function passa(r, ignoraAttive = false) {
    if (!ignoraAttive && st.soloAttive && FERME.has(r.vita)) return false;
    if (st.tipo && r.tipo !== st.tipo) return false;
    if (st.funzione && !r.funzioni.includes(st.funzione)) return false;
    if (st.q) {
      const testo = semplifica(`${r.nome} ${r.desc || ""} ${(r.tag || []).join(" ")} ${r.funzioni.map((f) => FUNZ[f]?.[1] || f).join(" ")}`);
      if (!st.q.split(/\s+/).every((w) => testo.includes(semplifica(w)))) return false;
    }
    return true;
  }
  function ordinate() {
    const l = R.filter((r) => passa(r));
    return st.ordine === "az"
      ? l.sort((a, b) => a.nome.localeCompare(b.nome, "it"))
      : l.sort((a, b) => (b.t || 0) - (a.t || 0) || a.nome.localeCompare(b.nome, "it"));
  }
  const filtriAttivi = () => Object.keys(DEFAULT).some((k) => st[k] !== DEFAULT[k]);
  const quando = (r) => (r.t ? `Ultima uscita ${fa(r.t)}` : r.vita === "chiusa" ? "Chiusa" : "Data da verificare");

  // ------------------------------------------------------------ manifesto
  // Il manifesto mostra sempre tutte le riviste, così la sua altezza non cambia e la pagina non salta:
  // i filtri attenuano le forme che non c'entrano invece di toglierle.
  function disegnaManifesto() {
    const el = $("#forme");
    if (!el.childElementCount) {
      el.innerHTML = [...R].sort((a, b) => (b.t || 0) - (a.t || 0)).map((r) =>
        `<button type="button" data-scheda="${esc(r.id)}" title="${esc(r.nome)}, ${r.t ? fa(r.t) : "data sconosciuta"}" aria-label="${esc(r.nome)}">${forma(r.tipo, latoManifesto(r), coloreDi(r))}</button>`).join("");
    }
    $$("button", el).forEach((b) => {
      const dentro = passa(perId.get(b.dataset.scheda), true);
      b.classList.toggle("fuori", !dentro);
      b.tabIndex = dentro ? 0 : -1;
    });
  }

  // ------------------------------------------------------------ vista Riviste
  function disegnaRiviste() {
    const l = ordinate();
    const el = $("#riviste");
    if (!l.length) { el.innerHTML = `<p class="vuoto">Nessuna rivista con questi filtri. Prova a toglierne uno o a cercare un'altra parola.</p>`; return; }
    if (st.compatta) {
      el.innerHTML = `<table class="tabella"><thead><tr><th>Rivista</th><th>Genere</th><th class="c-pub">Pubblica</th><th>Ultima uscita</th></tr></thead><tbody>
        ${l.map((r) => `<tr data-scheda="${esc(r.id)}" tabindex="0" class="${ferma(r) ? "ferma" : ""}">
          <td><span class="nm">${forma(r.tipo, 12, coloreDi(r))}${esc(r.nome)}</span></td>
          <td>${GENERE[r.tipo]}</td>
          <td class="c-pub grigio">${esc(elenco(r.funzioni.map((f) => FUNZ[f]?.[0] || f)))}</td>
          <td>${r.t ? `${fmtData.format(r.t)}<br><span class="grigio">${fa(r.t)}</span>` : `<span class="grigio">${VITA[r.vita]}</span>`}</td></tr>`).join("")}
        </tbody></table>`;
      return;
    }
    el.innerHTML = `<div class="griglia">${l.map((r, i) => `<button type="button" class="sch ${ferma(r) ? "ferma" : ""}" data-scheda="${esc(r.id)}" aria-expanded="false" style="--i:${i}">
        <span class="angolo">${forma(r.tipo, 96, coloreDi(r))}</span>
        ${tassello(r)}
        <span class="nome">${esc(r.nome)}</span>
        <span class="pubblica-c">${esc(maiuscola(elenco(r.funzioni.slice(0, 3).map((f) => FUNZ[f]?.[0] || f))))}</span>
        <span class="fa">${quando(r)}</span></button>`).join("")}</div>`;
  }

  // ------------------------------------------------------------ vista Ultime uscite
  function autoreValido(a, r) {
    if (!a) return null;
    const k = semplifica(a);
    if (!k || NON_AUTORI.has(a.trim().toLowerCase()) || NON_AUTORI.has(k) || /^redazione/i.test(a.trim())) return null;
    const host = semplifica((r.url || "").replace(/^https?:\/\/(www\.)?/, "").split("/")[0].split(".")[0]);
    const nome = semplifica(r.nome);
    if (k === nome || k === host || (k.length > 3 && (nome.includes(k) || host.includes(k)))) return null;
    return a;
  }
  function etichettaPeriodo(t) {
    const d = giorniDiCalendario(t);
    if (d === 0) return "Oggi";
    if (d === 1) return "Ieri";
    if (d < 7) return "Questa settimana";
    if (d < 14) return "La settimana scorsa";
    return maiuscola(fmtMese.format(t));
  }
  // giorno dell'articolo, solo dove il periodo non lo dice già (sotto "Oggi" e "Ieri" sarebbe ripetuto)
  function giornoArticolo(t) {
    const d = giorniDiCalendario(t);
    return d < 2 ? "" : d < 7 ? fmtGiorno.format(t) : fmtGiornoMese.format(t);
  }
  // sfuma solo gli estratti che non ci stanno nelle tre righe
  function sfuma(el) {
    $$(".estratto", el).forEach((e) => e.classList.toggle("lungo", e.scrollHeight > e.clientHeight + 1));
  }
  function articoliRecenti(r) {
    if (r.s.sospetto) return [];
    const visti = new Set(), out = [];
    (r.s.recenti || []).forEach((a) => {
      const k = semplifica(a.titolo);
      if (!k || visti.has(k)) return;
      visti.add(k);
      out.push({ ...a, t: new Date(a.data).getTime(), autore: autoreValido(a.autore, r), r });
    });
    return out;
  }
  function uscite() {
    const limite = Date.now() - GIORNI_USCITE * DAY;
    const arts = R.filter((r) => passa(r)).flatMap(articoliRecenti).filter((a) => a.t >= limite).sort((a, b) => b.t - a.t);
    const gruppi = [];
    arts.forEach((a) => {
      const nome = etichettaPeriodo(a.t);
      let g = gruppi[gruppi.length - 1];
      if (!g || g.nome !== nome) gruppi.push(g = { nome, blocchi: [], idx: new Map() });
      let b = g.idx.get(a.r.id);
      if (!b) { b = { r: a.r, arts: [] }; g.idx.set(a.r.id, b); g.blocchi.push(b); }
      b.arts.push(a);
    });
    return { gruppi, n: arts.length, nr: new Set(arts.map((a) => a.r.id)).size };
  }
  function disegnaUscite(u) {
    const el = $("#uscite");
    if (!u.n) { el.innerHTML = `<p class="vuoto">Nessun articolo negli ultimi ${GIORNI_USCITE} giorni con questi filtri.</p>`; return; }
    requestAnimationFrame(() => sfuma(el));
    el.innerHTML = u.gruppi.map((g) => `<section class="periodo"><h2>${esc(g.nome)}</h2><div class="blocchi">
      ${g.blocchi.map((b) => `<div class="blocco" data-blocco><h3>${forma(b.r.tipo, 14)}<button type="button" data-scheda="${esc(b.r.id)}">${esc(b.r.nome)}</button></h3><ul>
        ${b.arts.map((a, i) => {
          const chi = [a.autore ? `di ${esc(a.autore)}` : "", giornoArticolo(a.t)].filter(Boolean).join(", ");
          return `<li class="${i >= 3 ? "extra" : ""}"><a href="${esc(a.link)}" target="_blank" rel="noopener">${esc(a.titolo)}</a>`
            + `${a.estratto ? `<span class="estratto">${esc(a.estratto)}</span>` : ""}${chi ? `<span class="chi">${chi}</span>` : ""}</li>`;
        }).join("")}
        </ul>${b.arts.length > 3 ? `<button type="button" class="altri" data-altri>${b.arts.length === 4 ? "Un altro articolo" : `Altri ${b.arts.length - 3} articoli`}</button>` : ""}</div>`).join("")}
      </div></section>`).join("");
  }

  // ------------------------------------------------------------ riepilogo e ridisegno
  function disegna() {
    $$("[data-tab]").forEach((b) => b.setAttribute("aria-selected", b.dataset.tab === st.tab));
    $$("[data-tipo]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.tipo === st.tipo));
    $$("[data-ordine]").forEach((b) => b.setAttribute("aria-checked", b.dataset.ordine === st.ordine));
    $("#funzione").value = st.funzione;
    $("#funzione").classList.toggle("attivo", !!st.funzione);
    $("#solo-attive").checked = st.soloAttive;
    $("#riviste").hidden = st.tab !== "riviste";
    $("#uscite").hidden = st.tab !== "uscite";
    $("#strumenti").hidden = st.tab !== "riviste";
    let testo;
    if (st.tab === "riviste") {
      disegnaRiviste();
      const n = $$("#riviste [data-scheda]").length;
      testo = `${n} ${n === 1 ? "rivista" : "riviste"}`;
    } else {
      const u = uscite();
      disegnaUscite(u);
      testo = `${u.n} ${u.n === 1 ? "articolo" : "articoli"} da ${u.nr} ${u.nr === 1 ? "rivista" : "riviste"}, negli ultimi ${GIORNI_USCITE} giorni`;
    }
    $("#conteggio").innerHTML = esc(testo) + (filtriAttivi() ? ` <button type="button" class="azzera" data-azzera>Togli i filtri</button>` : "");
    disegnaManifesto();
  }

  // ------------------------------------------------------------ scheda (anagrafica)
  function affini(r) {
    const A = new Set(r.funzioni);
    return R.filter((x) => x.id !== r.id && !ferma(x))
      .map((x) => {
        const B = new Set(x.funzioni);
        const comuni = [...A].filter((f) => B.has(f)).length;
        let p = comuni / new Set([...A, ...B]).size + (x.tipo === r.tipo ? 0.25 : 0);
        p += (r.tag || []).filter((t) => (x.tag || []).includes(t)).length * 0.4 + (x.vita === "viva" ? 0.08 : 0);
        return [p, x];
      })
      .sort((a, b) => b[0] - a[0]).slice(0, 6).map((a) => a[1]);
  }
  function righeStato(r) {
    const s = r.s, u = r.ultimo;
    let v = VITA[r.vita];
    if (r.t) v += `, ultima uscita ${fa(r.t)} (${fmtData.format(r.t)})`;
    const note = [];
    if (u && u.certezza === "stima") {
      note.push(s.ultimo_certo ? `Data stimata. L'ultimo articolo sicuro è del ${fmtData.format(new Date(s.ultimo_certo.data))}.` : "Data stimata.");
    }
    if (!u) {
      note.push(r.sito_perso ? `Il vecchio indirizzo ${esc(r.sito_perso)} ora porta a un sito estraneo.`
        : s.esito === "irraggiungibile" ? "Il sito non ha risposto all'ultimo controllo."
        : s.esito === "redirect-esterno" ? "Il sito rimanda a un altro indirizzo."
        : s.esito === "social" ? "Pubblica sui social, dove le date non si leggono in automatico."
        : s.esito === "senza-date" ? "Il sito risponde, ma non mostra date leggibili."
        : "Non ancora controllata.");
    }
    if (r.stato === "chiusa" && r.dal) note.push(`Chiusa dal ${r.dal}.`);
    if (r.stato === "pausa" && r.dal) note.push(`In pausa dal ${r.dal}.`);
    return v + note.map((n) => `<span class="nota">${n}</span>`).join("");
  }
  let origineScheda = null;
  function apriScheda(id, origine) {
    const r = perId.get(id);
    if (!r) return;
    origineScheda = origine || null;
    $$('.sch[aria-expanded="true"]').forEach((x) => x.setAttribute("aria-expanded", "false"));
    $(`.sch[data-scheda="${CSS.escape(id)}"]`)?.setAttribute("aria-expanded", "true");
    history.replaceState(null, "", "#" + encodeURIComponent(id));
    const s = r.s;
    const righe = [
      ["Genere", `<span class="gen">${forma(r.tipo, 13)}${GENERE[r.tipo]}</span>`],
      ["Pubblica", esc(maiuscola(r.funzioni.map((f) => FUNZ[f]?.[1] || f).join(", ")))],   // virgole: le etichette contengono già "e"
      r.formato?.length ? ["Formato", esc(elenco(r.formato.map((f) => FORMATO[f] || f)))] : null,
      r.nata ? ["Dal", r.nata] : null,
      r.tag?.length ? ["Temi", esc(r.tag.join(", "))] : null,
      ["Stato", righeStato(r)],
    ].filter(Boolean);
    const arts = articoliRecenti(r).slice(0, 5);
    const aff = affini(r);
    const sch = $("#scheda");
    sch.innerHTML = `<span class="angolo">${forma(r.tipo, 170, coloreDi(r))}</span>
      <button type="button" class="chiudi" data-chiudi>Chiudi</button>
      ${tassello(r, "grande")}
      <h2>${esc(r.nome)}</h2>
      ${r.desc ? `<p class="desc">${esc(r.desc)}</p>` : ""}
      ${s.sospetto ? `<p class="avviso">Attenzione: ${esc(s.sospetto)}. Per prudenza il link al sito è nascosto.</p>` : ""}
      <dl>${righe.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl>
      <div class="azioni">
        ${r.url && !s.sospetto ? `<a class="vai" href="${esc(r.url)}" target="_blank" rel="noopener">Vai alla rivista</a>` : ""}
        ${s.feed && !s.sospetto ? `<a class="feed" href="${esc(s.feed)}" target="_blank" rel="noopener">Feed RSS</a>` : ""}
      </div>
      ${arts.length ? `<h3>Ultimi articoli</h3><ol>${arts.map((a) => {
        const chi = [a.autore ? `di ${esc(a.autore)}` : "", fa(a.t)].filter(Boolean).join(", ");
        return `<li><a href="${esc(a.link)}" target="_blank" rel="noopener">${esc(a.titolo)}</a>${a.estratto ? `<span class="estratto">${esc(a.estratto)}</span>` : ""}<span class="chi">${chi}</span></li>`;
      }).join("")}</ol>` : ""}
      ${aff.length ? `<h3>Riviste affini</h3><div class="affini">${aff.map((x) => `<button type="button" data-scheda="${esc(x.id)}">${forma(x.tipo, 11)}${esc(x.nome)}</button>`).join("")}</div>` : ""}`;
    sch.hidden = $("#velo").hidden = false;
    sch.scrollTop = 0;
    sfuma(sch);
    $(".chiudi", sch).focus({ preventScroll: true });
  }
  function chiudiScheda() {
    if ($("#scheda").hidden) return;
    $("#scheda").hidden = $("#velo").hidden = true;
    $$('.sch[aria-expanded="true"]').forEach((x) => x.setAttribute("aria-expanded", "false"));
    history.replaceState(null, "", location.pathname + location.search);
    if (origineScheda && document.contains(origineScheda)) origineScheda.focus({ preventScroll: true });
  }

  // ------------------------------------------------------------ controlli
  function initControlli() {
    $("#tipi").innerHTML = GENERI.map((g) => `<button type="button" data-tipo="${g}" aria-pressed="false">${forma(g, 14)}${GENERE_PLUR[g]}</button>`).join("");
    $("#funzione").insertAdjacentHTML("beforeend", Object.entries(FUNZ)
      .map(([k, v]) => `<option value="${k}">${maiuscola(v[1])}</option>`).join(""));

    document.addEventListener("click", (e) => {
      const t = e.target;
      if (t.closest("[data-chiudi]") || t === $("#velo")) return chiudiScheda();
      const scheda = t.closest("[data-scheda]");
      if (scheda) return apriScheda(scheda.dataset.scheda, scheda);
      const tab = t.closest("[data-tab]");
      if (tab) { st.tab = tab.dataset.tab; return disegna(); }
      const tipo = t.closest("[data-tipo]");
      if (tipo) { st.tipo = st.tipo === tipo.dataset.tipo ? "" : tipo.dataset.tipo; return disegna(); }
      const ord = t.closest("[data-ordine]");
      if (ord) { st.ordine = ord.dataset.ordine; return disegna(); }
      if (t.closest("[data-azzera]")) { Object.assign(st, DEFAULT); $("#q").value = ""; return disegna(); }
      const altri = t.closest("[data-altri]");
      if (altri) { const b = altri.closest("[data-blocco]"); b.classList.add("aperto"); altri.remove(); sfuma(b); }
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") chiudiScheda();
      if (e.key === "Enter" && e.target.matches("tr[data-scheda]")) apriScheda(e.target.dataset.scheda, e.target);
    });
    let attesa;
    $("#q").addEventListener("input", (e) => {
      clearTimeout(attesa);
      attesa = setTimeout(() => { st.q = e.target.value.trim().toLowerCase(); disegna(); }, 150);
    });
    $("#funzione").addEventListener("change", (e) => { st.funzione = e.target.value; disegna(); });
    $("#solo-attive").addEventListener("change", (e) => { st.soloAttive = e.target.checked; disegna(); });
    $("#compatta").addEventListener("change", (e) => { st.compatta = e.target.checked; disegna(); });
    // la barra dei filtri può andare a capo: le etichette "Oggi", "Ieri"... si fermano sempre sotto di lei
    const barra = $("#barra");
    new ResizeObserver(() => document.documentElement.style.setProperty("--barra", barra.offsetHeight + "px")).observe(barra);
  }

  // ------------------------------------------------------------ avvio
  (async function avvio() {
    try {
      await carica();
    } catch (e) {
      $("#caricamento").textContent = "Non riesco a caricare i dati. Se hai aperto il file dal disco, avvia un piccolo server locale (vedi README).";
      return;
    }
    $("#caricamento").remove();
    if (aggiornato) $("#aggiornato").textContent = `Date controllate il ${fmtData.format(aggiornato)}. ${R.length} riviste in catalogo.`;
    initControlli();
    disegna();
    const h = decodeURIComponent(location.hash.slice(1));
    if (h && perId.has(h)) apriScheda(h);
  })();
})();
