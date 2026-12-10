/* Atlante delle riviste — tre viste sugli stessi punti: Costellazione, Mappa, Elenco. */
(() => {
  "use strict";

  // ------------------------------------------------------------ vocabolari
  const TIPI = [
    { id: "racconti", label: "Racconti" },
    { id: "poesia", label: "Poesia" },
    { id: "critica", label: "Critica" },
    { id: "mista", label: "Miste" },
  ];
  // ordine attorno all'anello della costellazione: vicini i poli che spesso convivono
  const FUNZ = [
    { id: "racconti", label: "Racconti", frase: "che pubblicano racconti" },
    { id: "genere", label: "Fantastico e genere", breve: "Fantastico", frase: "di fantastico, fantascienza e horror" },
    { id: "immagini", label: "Immagini e fumetto", frase: "con illustrazioni, fumetti o foto" },
    { id: "cultura", label: "Cultura e arti", frase: "che parlano anche di arti e cultura" },
    { id: "reportage", label: "Reportage", frase: "che pubblicano reportage" },
    { id: "critica", label: "Critica e saggi", frase: "di critica e saggistica" },
    { id: "recensioni", label: "Recensioni", frase: "che recensiscono libri" },
    { id: "interviste", label: "Interviste", frase: "con interviste" },
    { id: "audio", label: "Podcast", frase: "con podcast" },
    { id: "traduzioni", label: "Traduzioni", frase: "che pubblicano traduzioni" },
    { id: "poesia", label: "Poesia", frase: "che pubblicano poesia" },
  ];
  const F = Object.fromEntries(FUNZ.map((f) => [f.id, f]));
  const CERCA_PRINCIPALI = ["racconti", "poesia", "critica", "recensioni", "genere"];
  const VITA = [
    { id: "viva", label: "Viva", desc: "ultimo contenuto entro 30 giorni" },
    { id: "attiva", label: "Attiva", desc: "ultimo contenuto entro 6 mesi" },
    { id: "dormiente", label: "Ferma da mesi", desc: "ultimo contenuto tra 6 e 18 mesi fa" },
    { id: "silente", label: "Ferma da tempo", desc: "ultimo contenuto oltre 18 mesi fa" },
    { id: "chiusa", label: "Chiusa", desc: "chiusura dichiarata" },
    { id: "ignota", label: "Da verificare", desc: "nessuna data rilevata" },
  ];
  const V = Object.fromEntries(VITA.map((v) => [v.id, v]));
  const FERME = new Set(["dormiente", "silente", "chiusa"]);
  // sottogruppi della Mappa (più semplici dei 6 stati)
  const GRUPPI = [
    { id: "vive", label: "Vive", v: ["viva"] },
    { id: "attive", label: "Attive", v: ["attiva"] },
    { id: "ignote", label: "Da verificare", v: ["ignota"] },
    { id: "ferme", label: "Ferme", v: ["dormiente", "silente"] },
    { id: "chiuse", label: "Chiuse", v: ["chiusa"] },
  ];
  const FONTE_DATA = {
    wordpress: "API di WordPress", substack: "API di Substack", feed: "feed RSS/Atom",
    sitemap: "sitemap del sito", homepage: "date in homepage", manuale: "inserita a mano",
  };
  const DAY = 864e5;
  const fmtData = new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "long", year: "numeric" });
  const rtf = new Intl.RelativeTimeFormat("it", { numeric: "auto" });

  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const cssVar = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const colore = (tipo) => cssVar(`--c-${tipo}`);
  // fa ripartire un'animazione CSS sullo stesso elemento
  const ripeti = (el, cls) => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); };
  const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

  // Quanti giorni di calendario separano t da oggi (non quante ore): un articolo di ieri sera
  // è "ieri" anche se è uscito meno di 24 ore fa. Usato da tutte le viste, così non si contraddicono.
  function giorniDiCalendario(t) {
    const oggi = new Date(); oggi.setHours(0, 0, 0, 0);
    const g = new Date(t); g.setHours(0, 0, 0, 0);
    return Math.max(0, Math.round((oggi - g) / DAY));
  }
  function fa(giorni) {
    if (giorni == null) return "—";
    const n = giorniDiCalendario(Date.now() - giorni * DAY);
    if (n === 0) return "oggi";
    if (n === 1) return "ieri";
    if (n < 30) return `${n} giorni fa`;
    if (n < 365) { const m = Math.round(n / 30.4); return m <= 1 ? "un mese fa" : `${m} mesi fa`; }
    const a = Math.round(n / 365); return a <= 1 ? "un anno fa" : `${a} anni fa`;
  }

  // ------------------------------------------------------------ loghi
  const ARTICOLI = new Set(["il", "lo", "la", "i", "gli", "le", "l", "un", "una", "the"]);
  function iniziali(nome) {
    const parole = nome.replace(/[’']/g, " ").split(/[\s.\-–:|/]+/).filter((w) => /\p{L}/u.test(w));
    const utili = parole.filter((w, i) => !(ARTICOLI.has(w.toLowerCase()) && i < parole.length - 1));
    return (utili.slice(0, 2).map((w) => w.match(/\p{L}/u)[0]).join("") || nome[0]).toUpperCase();
  }
  // Tassello con il logo della rivista (scaricato una volta dallo script) o, se manca, un monogramma.
  function logoHtml(r, cls = "") {
    const l = r.s && r.s.logo;
    const mono = `<span class="mono-t">${esc(iniziali(r.nome))}</span>`;
    if (l && l.file && !r.s.sospetto) {   // niente logo da un dominio forse compromesso
      const lungo = Math.max(l.w || l.lato || 0, l.h || l.lato || 0);
      const forma = (lungo && lungo < 48 ? "piccolo " : "") + (l.w && l.h && l.w / l.h > 1.5 ? "largo" : "");
      return `<span class="logo t-${r.tipo} ${forma} ${cls}" aria-hidden="true">`
        + `<img src="${esc(l.file)}" alt="" loading="lazy" decoding="async" onerror="this.parentNode.classList.add('mono');this.remove()">${mono}</span>`;
    }
    return `<span class="logo mono t-${r.tipo} ${cls}" aria-hidden="true">${mono}</span>`;
  }

  // ------------------------------------------------------------ stato
  const DEFAULT = { cerca: "", soloAttive: true, q: "" };
  const st = { view: "riviste", esplora: "costellazione", compatta: false, ordine: "recenti",
               ...DEFAULT, sel: null, sort: { key: "giorni", dir: 1 } };
  const inMappa = () => st.view === "esplora" && st.esplora === "mappa";
  const inCost = () => st.view === "esplora" && st.esplora === "costellazione";
  let R = [], byId = new Map(), aggiornato = null;

  async function carica() {
    const [riviste, stato] = await Promise.all([
      fetch("data/riviste.json", { cache: "no-cache" }).then((r) => r.json()),
      fetch("data/stato.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : { riviste: {} })).catch(() => ({ riviste: {} })),
    ]);
    aggiornato = stato.aggiornato ? new Date(stato.aggiornato) : null;
    const now = Date.now();
    R = riviste.map((r) => {
      const s = stato.riviste?.[r.id] || {};
      let ultimo = s.ultimo ? { ...s.ultimo } : null;
      if (r.ultimo_manuale && (!ultimo || r.ultimo_manuale > ultimo.data)) {
        ultimo = { data: r.ultimo_manuale, fonte: "manuale", certezza: "alta", titolo: r.nota_manuale };
      }
      const giorni = ultimo ? Math.max(0, (now - new Date(ultimo.data)) / DAY) : null;
      let vita;
      if (r.stato === "chiusa" && (giorni == null || giorni > 180)) vita = "chiusa";
      else if (giorni == null) vita = "ignota";
      else if (giorni <= 30) vita = "viva";
      else if (giorni <= 180) vita = "attiva";
      else if (giorni <= 540) vita = "dormiente";
      else vita = "silente";
      return { ...r, s, ultimo, giorni, vita, n90: s.n90 ?? null };
    });
    byId = new Map(R.map((r) => [r.id, r]));
  }

  function passa(r, ignoraAttive = false) {
    if (!ignoraAttive && st.soloAttive && FERME.has(r.vita)) return false;
    if (st.cerca && !r.funzioni.includes(st.cerca)) return false;
    if (st.q) {
      const hay = `${r.nome} ${r.desc} ${(r.tag || []).join(" ")} ${r.funzioni.map((f) => F[f].label).join(" ")}`.toLowerCase();
      if (!st.q.split(/\s+/).every((w) => hay.includes(w))) return false;
    }
    return true;
  }

  // ------------------------------------------------------------ filtri
  function initControlli() {
    const seg = $("#f-cerca");
    [{ id: "", label: "Tutto" }, ...CERCA_PRINCIPALI.map((id) => ({ id, label: F[id].breve || F[id].label }))]
      .forEach((o) => {
        const b = document.createElement("button");
        b.type = "button";
        b.setAttribute("role", "radio");
        b.dataset.cerca = o.id;
        b.textContent = o.label;
        b.addEventListener("click", () => { st.cerca = o.id; cambiaFiltri(); });
        seg.appendChild(b);
      });
    const altro = $("#f-altro");
    FUNZ.filter((f) => !CERCA_PRINCIPALI.includes(f.id)).forEach((f) =>
      altro.insertAdjacentHTML("beforeend", `<option value="${f.id}">${esc(f.label)}</option>`));
    altro.addEventListener("change", () => { st.cerca = altro.value; cambiaFiltri(); });

    let t;
    $("#q").addEventListener("input", (e) => {
      clearTimeout(t);
      t = setTimeout(() => { st.q = e.target.value.trim().toLowerCase(); cambiaFiltri(); }, 150);
    });
    $("#f-attive").addEventListener("change", (e) => { st.soloAttive = e.target.checked; cambiaFiltri(); });
    $("#summary").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-act]");
      if (!b) return;
      if (b.dataset.act === "reset") Object.assign(st, DEFAULT);
      cambiaFiltri();
    });

    document.querySelectorAll(".views button").forEach((b) => b.addEventListener("click", () => setView(b.dataset.view)));
    document.querySelectorAll("#subviews button").forEach((b) => b.addEventListener("click", () => setView("esplora", b.dataset.sub)));
    document.querySelectorAll("#vtools [data-ordine]").forEach((b) => b.addEventListener("click", () => {
      st.ordine = b.dataset.ordine; st.sort = { key: st.ordine === "az" ? "nome" : "giorni", dir: 1 };
      document.querySelectorAll("#vtools [data-ordine]").forEach((x) => x.setAttribute("aria-checked", x === b));
      ridisegnaContenuti();
    }));
    $("#f-compatta").addEventListener("change", (e) => {
      st.compatta = e.target.checked;
      $("#vetrina").hidden = st.compatta;
      $("#list").hidden = !st.compatta;
      ridisegnaContenuti();
    });
    $("#vetrina").addEventListener("click", (e) => {
      if (e.target.closest("a")) return;                       // i link si aprono e basta
      if (e.target.closest("[data-act=reset]")) { Object.assign(st, DEFAULT); cambiaFiltri(); return; }
      const c = e.target.closest(".card");
      if (c) apriPannello(c.dataset.id);
    });
    $("#vetrina").addEventListener("keydown", (e) => {
      const c = e.target.closest(".card");
      if (c && e.key === "Enter" && e.target === c) apriPannello(c.dataset.id);
    });
    $("#uscite").addEventListener("click", (e) => {
      const b = e.target.closest("button.riv, button.logo-btn");
      if (b) { apriPannello(b.dataset.id); return; }
      if (e.target.closest("button.altri")) { quanteUscite += 60; disegnaUscite(); }
    });
    $("#theme").addEventListener("click", () => {
      const cur = document.documentElement.dataset.theme || "light";
      const next = cur === "light" ? "dark" : "light";
      document.documentElement.dataset.theme = next;
      try { localStorage.setItem("atlante-tema-2", next); } catch (_) { /* ok */ }
      ridisegnaContenuti();
      if (st.sel) apriPannello(st.sel, false);
    });
  }

  function syncControlli() {
    document.querySelectorAll("#f-cerca button").forEach((b) => b.setAttribute("aria-checked", b.dataset.cerca === st.cerca));
    const altro = $("#f-altro");
    const inAltro = st.cerca && !CERCA_PRINCIPALI.includes(st.cerca);
    altro.value = inAltro ? st.cerca : "";
    altro.classList.toggle("on", !!inAltro);
    $("#f-attive").checked = st.soloAttive;
    if (!st.q && $("#q").value) $("#q").value = "";   // tocca il campo solo quando si azzera
  }

  function riassunto(n) {
    let s = `<b>${n}</b> ${n === 1 ? "rivista" : "riviste"}`;
    if (st.cerca) s += " " + F[st.cerca].frase;
    if (st.q) s += `, per «${esc(st.q)}»`;
    const diverso = Object.keys(DEFAULT).some((k) => st[k] !== DEFAULT[k]);
    if (diverso) s += ` <span class="sep">·</span> <button class="lnk" data-act="reset">azzera i filtri</button>`;
    return s;
  }

  function cambiaFiltri() {
    syncControlli();
    aggiorna(true);
  }

  // ------------------------------------------------------------ svg comune
  const svg = d3.select("#graph");
  const root = svg.append("g");
  const gPack = root.append("g");
  const gLinks = root.append("g");
  const gHubs = root.append("g");
  const gNodes = root.append("g");
  let W = 800, H = 600, zoomK = 1;
  let hubs, links, linkSel, nodeSel, hubSel, sim;
  const zoom = d3.zoom().scaleExtent([0.4, 14]).on("zoom", (e) => {
    root.attr("transform", e.transform);
    zoomK = e.transform.k;
    etichette();
  });
  svg.call(zoom).on("dblclick.zoom", null);
  svg.on("click", (e) => {
    if (e.target !== svg.node()) return;
    if (!$("#panel").hidden) { chiudiPannello(); return; }
    if (inMappa() && focus?.parent) zoomA(focus.parent);
  });

  const raggio = (d) => {
    if (d.n90 == null) return d.vita === "viva" ? 5 : 4;
    return Math.min(12, 3.4 + Math.sqrt(d.n90) * 0.95);
  };

  function misura() {
    const r = $("#stage").getBoundingClientRect();
    W = r.width; H = r.height;
  }

  function impostaRaggio(sel, rFn, dur = 0) {
    const t = (s) => (dur ? s.transition().duration(dur) : s);
    sel.each(function (d) {
      const g = d3.select(this), r = rFn(d);
      d.rv = r;
      t(g.select("circle.core")).attr("r", r);
      g.select("circle.halo").attr("r", r).style("--r0", `${r}px`).style("--r1", `${r + Math.max(4, r * .8)}px`);
      g.select("path.cross").attr("d", `M${-r * .6},${-r * .6}L${r * .6},${r * .6}M${r * .6},${-r * .6}L${-r * .6},${r * .6}`);
    });
  }

  function initGrafo() {
    misura();
    const contaF = Object.fromEntries(FUNZ.map((f) => [f.id, R.filter((r) => r.funzioni.includes(f.id)).length]));
    hubs = FUNZ.map((f) => ({ ...f, id: "f:" + f.id, fid: f.id, kind: "f", n: contaF[f.id] }));
    links = R.flatMap((r) => r.funzioni.map((f) => ({ source: r.id, target: "f:" + f, w: 1 / r.funzioni.length })));

    linkSel = gLinks.selectAll("path").data(links).join("path").attr("class", "link");
    hubSel = gHubs.selectAll("g").data(hubs).join("g").attr("class", "hub")
      .on("mouseenter", (e, d) => evidenziaHub(d))
      .on("mouseleave", () => evidenziaHub(null))
      .on("click", (e, d) => { e.stopPropagation(); st.cerca = st.cerca === d.fid ? "" : d.fid; cambiaFiltri(); });
    hubSel.append("circle").attr("r", (d) => 7 + Math.sqrt(d.n) * 1.1);
    hubSel.append("circle").attr("class", "inner").attr("r", 2.2);
    hubSel.append("text").attr("dy", (d) => -(12 + Math.sqrt(d.n) * 1.1)).text((d) => d.label);
    hubSel.append("text").attr("class", "n").attr("dy", (d) => 20 + Math.sqrt(d.n) * 1.1).text((d) => d.n);

    nodeSel = gNodes.selectAll("g").data(R, (d) => d.id).join("g")
      .attr("class", (d) => `nodo t-${d.tipo} v-${d.vita}`)
      .on("mouseenter", (e, d) => { tip(e, d); evidenziaNodo(d); })
      .on("mousemove", (e, d) => tip(e, d))
      .on("mouseleave", () => { tip(null); evidenziaNodo(st.sel ? byId.get(st.sel) : null); })
      .on("click", (e, d) => { e.stopPropagation(); apriPannello(d.id); });
    nodeSel.each(function (d, i) {
      const g = d3.select(this);
      g.append("circle").attr("class", "halo").style("--d", `${(i % 17) * 0.17}s`);
      g.append("circle").attr("class", "core");
      if (d.vita === "chiusa") g.append("path").attr("class", "cross");
      g.append("text").attr("dy", "0.35em");
    });
    impostaRaggio(nodeSel, raggio);
    R.forEach((d) => { d.x = W / 2 + (Math.random() - .5) * 40; d.y = H / 2 + (Math.random() - .5) * 40; });
    sim = d3.forceSimulation().alphaDecay(0.025).on("tick", tick).stop();
    window.addEventListener("resize", debounce(() => { misura(); disegnaVista(false); }, 200));
  }

  // ------------------------------------------------------------ vista Costellazione
  function posizionaHub() {
    const mob = W < 720;
    const Ry = H / 2 - (mob ? 50 : 70);
    const Rx = Math.min(W / 2 - (mob ? 50 : 120), Ry * 1.5);
    const cx = W / 2, cy = H / 2 - (mob ? 10 : 24);
    hubs.forEach((h, i) => {
      const a = -Math.PI / 2 + (i / hubs.length) * Math.PI * 2;
      h.fx = h.x = cx + Math.cos(a) * Rx;
      h.fy = h.y = cy + Math.sin(a) * Ry;
    });
  }

  function costellazione() {
    gPack.selectAll("g.grp").interrupt().transition().duration(300).style("opacity", 0).remove();
    packRoot = focus = null;
    nodeSel.interrupt();
    impostaRaggio(nodeSel, raggio, 500);
    nodeSel.select("text").attr("x", (d) => raggio(d) + 4).attr("text-anchor", "start").style("font-size", null).style("stroke-width", null).text((d) => d.nome);
    posizionaHub();
    sim.nodes([...R, ...hubs])
      .force("link", d3.forceLink(links).id((d) => d.id).distance((l) => 40 + 60 * (1 - l.w)).strength((l) => 0.35 * l.w + 0.05))
      .force("charge", d3.forceManyBody().strength((d) => (d.kind === "f" ? -200 : -14)).distanceMax(260))
      .force("collide", d3.forceCollide((d) => (d.kind === "f" ? 28 : raggio(d) + 1.6)).iterations(2))
      .force("x", d3.forceX(W / 2).strength(0.012))
      .force("y", d3.forceY(H / 2).strength(0.012));
    gHubs.style("display", null).transition().duration(400).style("opacity", 1);
    gLinks.style("display", null).transition().duration(400).style("opacity", 1);
    sim.alpha(1).restart();
  }

  function tick() {
    nodeSel.attr("transform", (d) => `translate(${d.x},${d.y})`);
    hubSel.attr("transform", (d) => `translate(${d.x},${d.y})`);
    linkSel.attr("d", (l) => {
      const s = l.source, t = l.target;
      const mx = (s.x + t.x) / 2 + (W / 2 - (s.x + t.x) / 2) * 0.18;
      const my = (s.y + t.y) / 2 + (H / 2 - (s.y + t.y) / 2) * 0.18;
      return `M${s.x},${s.y}Q${mx},${my} ${t.x},${t.y}`;
    });
  }

  // ------------------------------------------------------------ vista Mappa (cerchi annidati)
  let packRoot = null, focus = null;

  function costruisciPack() {
    const vis = R.filter((r) => passa(r));
    const data = {
      name: "Tutte le riviste",
      children: TIPI.map((t) => ({
        name: t.label, tipo: t.id,
        children: GRUPPI.map((g) => ({
          name: g.label, gid: g.id, tipo: t.id,
          children: vis.filter((r) => r.tipo === t.id && g.v.includes(r.vita)).map((r) => ({ rivista: r })),
        })).filter((g) => g.children.length),
      })).filter((t) => t.children.length),
    };
    const h = d3.hierarchy(data)
      .sum((d) => (d.rivista ? Math.pow(raggio(d.rivista) + 1.5, 2) : 0))
      .sort((a, b) => b.value - a.value);
    const mob = W < 720;
    const S = Math.max(200, Math.min(W - (mob ? 20 : 80), H - (mob ? 30 : 60)));
    d3.pack().size([S, S]).padding((d) => (d.depth === 0 ? 22 : d.depth === 1 ? 9 : 2.2))(h);
    const ox = (W - S) / 2, oy = (H - S) / 2 + (mob ? 0 : 6);
    h.each((d) => { d.x += ox; d.y += oy; });
    return h;
  }

  function mappa(animaZoom = true) {
    sim.stop();
    gHubs.transition().duration(300).style("opacity", 0).on("end", () => gHubs.style("display", "none"));
    gLinks.transition().duration(300).style("opacity", 0).on("end", () => gLinks.style("display", "none"));
    packRoot = costruisciPack();
    focus = packRoot;

    const gruppi = packRoot.descendants().filter((d) => d.depth === 1 || d.depth === 2);
    const key = (d) => (d.depth === 1 ? d.data.tipo : `${d.data.tipo}/${d.data.gid}`);
    const sel = gPack.selectAll("g.grp").data(gruppi, key);
    sel.exit().interrupt().transition().duration(300).style("opacity", 0).remove();
    const en = sel.enter().append("g")
      .attr("class", (d) => `grp d${d.depth} t-${d.data.tipo}`)
      .attr("transform", (d) => `translate(${d.x},${d.y})`)
      .style("opacity", 0)
      .on("click", (e, d) => { e.stopPropagation(); zoomA(focus === d ? d.parent : d); });
    en.append("circle").attr("r", (d) => d.r);
    en.append("text").attr("class", "gl");
    const all = en.merge(sel);
    all.order();
    all.interrupt().transition().duration(750).style("opacity", 1)
      .attr("transform", (d) => `translate(${d.x},${d.y})`);
    all.select("circle").interrupt().transition().duration(750).attr("r", (d) => d.r);
    all.select("text.gl").text((d) => (d.depth === 1 ? d.data.name : `${d.data.name} · ${d.children.length}`));

    const pos = new Map(packRoot.leaves().filter((l) => l.data.rivista).map((l) => [l.data.rivista.id, l]));
    nodeSel.interrupt();
    nodeSel.filter((d) => pos.has(d.id)).each((d) => { const l = pos.get(d.id); d.x = l.x; d.y = l.y; });
    nodeSel.transition().duration(750).attr("transform", (d) => `translate(${d.x},${d.y})`);
    impostaRaggio(nodeSel, (d) => (pos.has(d.id) ? pos.get(d.id).r : d.rv || raggio(d)), 750);
    nodeSel.select("text").attr("x", 0).attr("text-anchor", "middle");
    if (animaZoom) svg.transition().duration(750).call(zoom.transform, d3.zoomIdentity);
    briciole();
    etichette();
  }

  function zoomA(d) {
    if (!d) return;
    focus = d;
    const k = d.depth === 0 ? 1 : Math.min(W, H) / (2 * d.r) * 0.9;
    const t = d.depth === 0 ? d3.zoomIdentity
      : d3.zoomIdentity.translate(W / 2, H / 2).scale(k).translate(-d.x, -d.y);
    svg.transition().duration(750).call(zoom.transform, t);
    briciole();
  }

  function briciole() {
    const c = $("#crumbs");
    if (!inMappa() || !focus) { c.hidden = true; return; }
    const path = focus.ancestors().reverse();
    c.innerHTML = path.map((d, i) => i === path.length - 1
      ? `<span aria-current="true">${esc(d.data.name)}</span>`
      : `<button type="button" data-i="${i}">${esc(d.data.name)}</button><span class="sep">›</span>`).join("");
    c.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => zoomA(path[+b.dataset.i])));
    if (path.length === 1) {
      c.insertAdjacentHTML("beforeend", `<span class="tipnav">clicca su un gruppo per entrarci</span>`);
    }
    c.hidden = false;
  }

  // ------------------------------------------------------------ etichette
  function etichette() {
    if (!nodeSel) return;
    if (inMappa()) {
      const k = zoomK;
      nodeSel.each(function (d) {
        const g = d3.select(this);
        const rs = (d.rv || 0) * k;      // raggio a schermo
        const ok = passa(d) && rs >= 15;
        g.classed("lab", ok);
        if (!ok) return;
        const max = Math.max(3, Math.floor((rs * 2 - 4) / 6.3));
        const nome = d.nome.length > max ? d.nome.slice(0, max - 1) + "…" : d.nome;
        g.select("text").text(nome).style("font-size", `${11 / k}px`).style("stroke-width", `${3 / k}px`);
      });
      gPack.selectAll("g.grp").each(function (d) {
        const g = d3.select(this), rs = d.r * k;
        const t = g.select("text.gl");
        if (d.depth === 1) {
          t.attr("y", -d.r - 8 / k).style("font-size", `${17 / k}px`).style("stroke-width", `${4 / k}px`)
            .style("opacity", focus && focus.depth >= 1 && focus !== d && !focus.ancestors().includes(d) ? 0.25 : 1);
        } else {
          t.attr("y", -d.r - 5 / k).style("font-size", `${9.5 / k}px`).style("stroke-width", `${3 / k}px`)
            .style("opacity", rs > 70 ? 1 : 0);
        }
      });
      return;
    }
    const soglia = zoomK > 2.2 ? 0 : zoomK > 1.4 ? 6 : 14;
    const pochi = R.filter((r) => passa(r)).length <= 30;   // con pochi risultati, tutti i nomi
    nodeSel.classed("lab", (d) => passa(d) && (pochi || (d.n90 ?? 0) >= soglia * 2 || zoomK > 2.2));
  }

  // ------------------------------------------------------------ aggiornamento
  function aggiorna(filtriCambiati = false) {
    const ok = new Set(R.filter((r) => passa(r)).map((r) => r.id));
    const frase = st.view === "uscite" ? riassuntoUscite() : riassunto(ok.size);
    const sp = $("#summary-text");
    if (sp.innerHTML !== frase) { sp.innerHTML = frase; ripeti(sp, "agg"); }
    const ferme = R.filter((r) => passa(r, true) && FERME.has(r.vita)).length;
    $("#f-attive-lbl").innerHTML = `Nascondi le riviste ferme o chiuse <span class="num" title="riviste nascoste">${ferme}</span>`;
    if (nodeSel) {
      nodeSel.classed("dim", (d) => !ok.has(d.id));
      linkSel.classed("dim", (l) => !ok.has(l.source.id));
      hubSel.classed("dim", (h) => st.cerca && h.fid !== st.cerca).classed("on", (h) => h.fid === st.cerca);
    }
    if (inMappa() && filtriCambiati) mappa();
    else etichette();
    ridisegnaContenuti();
    $("#hint").textContent = inMappa()
      ? "Le riviste per tipo e stato. Clic su un gruppo per entrarci, sullo sfondo per tornare indietro. Cerchio più grande = pubblica più spesso."
      : inCost()
        ? "Ogni rivista è attratta dalle funzioni che svolge: le miste stanno nel mezzo. Clic su un polo per filtrarlo, rotella per zoomare."
        : "";
  }

  function evidenziaNodo(d) {
    if (!nodeSel) return;
    nodeSel.classed("hl", (n) => d && n.id === d.id);
    linkSel.classed("hl", (l) => d && l.source.id === d.id);
    hubSel.classed("hl", (h) => d && d.funzioni.includes(h.fid));
  }

  function evidenziaHub(h) {
    if (!nodeSel) return;
    nodeSel.classed("fade", (n) => h && !n.funzioni.includes(h.fid));
    linkSel.classed("hl", (l) => h && l.target.id === h.id);
    hubSel.classed("hl", (x) => h && x.id === h.id);
    if (!h) evidenziaNodo(st.sel ? byId.get(st.sel) : null);
  }

  const tipEl = $("#tip");
  function tip(e, d) {
    if (!e) { tipEl.hidden = true; return; }
    tipEl.innerHTML = `<b>${esc(d.nome)}</b><span class="m">${esc(TIPI.find((t) => t.id === d.tipo).label)} · ${esc(V[d.vita].label)}${d.giorni != null ? " · " + fa(d.giorni) : ""}</span>`;
    tipEl.hidden = false;
    const r = $("#stage").getBoundingClientRect();
    let x = e.clientX - r.left + 14, y = e.clientY - r.top + 14;
    if (x + 260 > r.width) x -= 280;
    tipEl.style.left = x + "px"; tipEl.style.top = y + "px";
  }

  // ------------------------------------------------------------ scheda
  function vitaGlyph(v, c = "var(--ink-2)") {
    const r = 4.5, base = `<svg width="12" height="12" viewBox="-6 -6 12 12" aria-hidden="true">`;
    switch (v) {
      case "viva": return `${base}<circle r="${r}" fill="${c}"/><circle r="5.8" fill="none" stroke="${c}" stroke-opacity=".5"/></svg>`;
      case "attiva": return `${base}<circle r="${r}" fill="${c}" fill-opacity=".85"/></svg>`;
      case "dormiente": return `${base}<circle r="${r}" fill="${c}" fill-opacity=".25" stroke="${c}" stroke-opacity=".6"/></svg>`;
      case "silente": return `${base}<circle r="${r}" fill="${c}" fill-opacity=".1" stroke="var(--ink-3)" stroke-opacity=".6"/></svg>`;
      case "chiusa": return `${base}<circle r="${r}" fill="none" stroke="var(--ink-3)"/><path d="M-3 -3L3 3M3 -3L-3 3" stroke="var(--ink-3)"/></svg>`;
      default: return `${base}<circle r="${r}" fill="none" stroke="${c}" stroke-dasharray="1 2.5"/></svg>`;
    }
  }

  function affini(r) {
    const A = new Set(r.funzioni);
    return R.filter((x) => x.id !== r.id && !FERME.has(x.vita))
      .map((x) => {
        const B = new Set(x.funzioni);
        const inter = [...A].filter((f) => B.has(f)).length;
        let sc = inter / new Set([...A, ...B]).size + (x.tipo === r.tipo ? 0.25 : 0);
        sc += (r.tag || []).filter((t) => (x.tag || []).includes(t)).length * 0.4 + (x.vita === "viva" ? 0.08 : 0);
        return [sc, x];
      })
      .sort((a, b) => b[0] - a[0]).slice(0, 6).map((a) => a[1]);
  }

  function apriPannello(id, push = true) {
    const r = byId.get(id);
    if (!r) return;
    st.sel = id;
    nodeSel?.classed("sel", (n) => n.id === id);
    evidenziaNodo(r);
    if (push) history.replaceState(null, "", "#" + encodeURIComponent(id));
    const tipo = TIPI.find((t) => t.id === r.tipo);
    const u = r.ultimo, s = r.s || {};
    let vitaHtml;
    if (u) {
      const link = u.link ? `<a class="art" href="${esc(u.link)}" target="_blank" rel="noopener">${esc(u.titolo || "Vai all'ultimo contenuto")} ↗</a>`
        : u.titolo ? `<span class="art">${esc(u.titolo)}</span>` : "";
      const cert = u.certezza === "stima" ? " · stima: il segnale più affidabile è più vecchio" : "";
      const certo = s.ultimo_certo && u.certezza === "stima"
        ? `<div class="meta">Ultimo articolo certo: ${fmtData.format(new Date(s.ultimo_certo.data))} (${esc(FONTE_DATA[s.ultimo_certo.fonte] || s.ultimo_certo.fonte)})</div>` : "";
      vitaHtml = `<div class="stato">${vitaGlyph(r.vita, colore(r.tipo))} ${esc(V[r.vita].label)}</div>
        <div class="big">${fmtData.format(new Date(u.data))} <span style="color:var(--ink-3);font-size:14px">· ${fa(r.giorni)}</span></div>
        ${link}
        <div class="meta">Fonte della data: ${esc(FONTE_DATA[u.fonte] || u.fonte)}${cert}</div>${certo}
        ${r.n90 != null ? `<div class="meta">Ritmo: ${s.n90_min ? "almeno " : ""}${r.n90} contenut${r.n90 === 1 ? "o" : "i"} negli ultimi 90 giorni</div>` : ""}`;
    } else {
      const perche = r.sito_perso ? `Il dominio ${esc(r.sito_perso)} è passato a un sito estraneo: il link è stato rimosso.`
        : s.esito === "irraggiungibile" ? "Il sito non ha risposto all'ultimo controllo automatico."
        : s.esito === "redirect-esterno" ? "Il sito rimanda a un altro dominio: da verificare a mano."
        : s.esito === "social" ? "Pubblica sui social: le date non sono rilevabili in automatico."
        : s.esito === "senza-date" ? "Il sito risponde, ma non espone date leggibili."
        : "Nessun controllo ancora eseguito.";
      vitaHtml = `<div class="stato">${vitaGlyph(r.vita, colore(r.tipo))} ${esc(V[r.vita].label)}</div><div class="meta" style="font-size:12px">${perche}</div>`;
    }
    if (s.sospetto) vitaHtml += `<div class="meta warn">Attenzione: ${esc(s.sospetto)}.</div>`;
    if (s.redirect_verso) vitaHtml += `<div class="meta">Il sito rimanda a un altro dominio (non visitato).</div>`;
    if (r.stato === "chiusa") vitaHtml += `<div class="meta">Chiusa dal ${r.dal}</div>`;
    if (r.stato === "pausa") vitaHtml += `<div class="meta">In pausa dal ${r.dal}</div>`;

    const funzHtml = r.funzioni.map((f) => `<button class="tag" data-funz="${f}" title="Mostra tutte le riviste con questa funzione">${esc(F[f]?.label || f)}</button>`).join("");
    const aff = affini(r).map((x) => `<button data-id="${x.id}"><span class="dot" style="background:var(--c-${x.tipo})"></span>${esc(x.nome)}<small>${esc(V[x.vita].label.toLowerCase())}</small></button>`).join("");

    const p = $("#panel");
    p.innerHTML = `<button class="close" aria-label="Chiudi">×</button>
      <div class="kicker"><span class="dot" style="background:var(--c-${r.tipo})"></span>${esc(tipo.label)}${r.nata ? ` · dal ${r.nata}` : ""}</div>
      <div class="testa">${logoHtml(r, "grande")}<h2>${esc(r.nome)}</h2></div>
      <p class="desc">${esc(r.desc)}</p>
      <div class="vita">${vitaHtml}</div>
      <div class="actions">
        ${r.url && !s.sospetto ? `<a class="btn primary" href="${esc(r.url)}" target="_blank" rel="noopener">Visita la rivista ↗</a>` : ""}
        ${s.feed ? `<a class="btn" href="${esc(s.feed)}" target="_blank" rel="noopener">Feed RSS</a>` : ""}
      </div>
      <dl>
        <dt>Cosa pubblica</dt><dd class="tags">${funzHtml}</dd>
        <dt>Formato</dt><dd>${esc(r.formato.join(", "))}</dd>
        ${r.tag ? `<dt>Temi</dt><dd>${esc(r.tag.join(", "))}</dd>` : ""}
      </dl>
      <h3>Riviste affini</h3>
      <div class="affini">${aff}</div>`;
    const eraAperto = !p.hidden;
    p.hidden = false;
    if (eraAperto) [...p.children].forEach((c) => ripeti(c, "agg"));
    p.querySelector(".close").addEventListener("click", chiudiPannello);
    p.querySelectorAll(".affini button").forEach((b) => b.addEventListener("click", () => apriPannello(b.dataset.id)));
    p.querySelectorAll("button[data-funz]").forEach((b) => b.addEventListener("click", () => { st.cerca = b.dataset.funz; cambiaFiltri(); }));
  }

  function chiudiPannello() {
    st.sel = null;
    $("#panel").hidden = true;
    nodeSel?.classed("sel", false);
    evidenziaNodo(null);
    history.replaceState(null, "", location.pathname + location.search);
  }

  // ------------------------------------------------------------ vista Elenco
  function disegnaElenco() {
    const rows = R.filter((r) => passa(r));
    const { key, dir } = st.sort;
    const val = {
      nome: (r) => r.nome.toLowerCase(),
      tipo: (r) => r.tipo,
      giorni: (r) => (r.giorni ?? 1e9),
      ritmo: (r) => -(r.n90 ?? -1),
    }[key];
    rows.sort((a, b) => (val(a) > val(b) ? dir : val(a) < val(b) ? -dir : 0));
    const th = (k, lab, cls = "") => `<th class="${cls}" data-k="${k}" aria-sort="${key === k ? (dir > 0 ? "ascending" : "descending") : "none"}">${lab}</th>`;
    $("#list").innerHTML = `<table><thead><tr>
        ${th("nome", "Rivista")}${th("tipo", "Tipo")}<th class="c-fn">Cosa pubblica</th>${th("giorni", "Ultimo contenuto")}${th("ritmo", "Ritmo 90gg", "c-rt")}
      </tr></thead><tbody>${rows.map((r) => `<tr data-id="${r.id}" tabindex="0">
        <td class="nm">${esc(r.nome)}<small>${esc(r.desc)}</small></td>
        <td><span class="pill"><span class="dot" style="background:var(--c-${r.tipo})"></span>${esc(TIPI.find((t) => t.id === r.tipo).label)}</span></td>
        <td class="fn c-fn">${esc(r.funzioni.map((f) => F[f]?.label.toLowerCase()).join(", "))}</td>
        <td class="when"><span class="pill">${vitaGlyph(r.vita, colore(r.tipo))}${r.ultimo ? fmtData.format(new Date(r.ultimo.data)) : esc(V[r.vita].label)}</span>
          <br><span style="color:var(--ink-3)">${r.ultimo ? fa(r.giorni) + (r.ultimo.certezza === "stima" ? " · stima" : "") : ""}</span></td>
        <td class="when c-rt">${r.n90 != null ? (r.s.n90_min ? "≥" : "") + r.n90 : "—"}</td>
      </tr>`).join("")}</tbody></table>`;
    $("#list").querySelectorAll("th[data-k]").forEach((h) => h.addEventListener("click", () => {
      const k = h.dataset.k;
      st.sort = { key: k, dir: st.sort.key === k ? -st.sort.dir : 1 };
      disegnaElenco();
    }));
    $("#list").querySelectorAll("tr[data-id]").forEach((tr) => {
      tr.addEventListener("click", () => apriPannello(tr.dataset.id));
      tr.addEventListener("keydown", (e) => { if (e.key === "Enter") apriPannello(tr.dataset.id); });
    });
  }

  // ------------------------------------------------------------ viste
  let grafoPronto = false;
  function disegnaVista(animaZoom = true) {
    if (st.view !== "esplora") return;
    misura();
    if (!grafoPronto) { initGrafo(); grafoPronto = true; aggiorna(); }
    if (st.esplora === "costellazione") {
      if (animaZoom) svg.transition().duration(600).call(zoom.transform, d3.zoomIdentity);
      costellazione();
    } else {
      mappa(animaZoom);
    }
  }

  function setView(v, sotto) {
    if (v === st.view && (!sotto || sotto === st.esplora)) return;
    st.view = v;
    if (sotto) st.esplora = sotto;
    const stage = $("#stage");
    stage.dataset.view = v === "esplora" ? st.esplora : v;
    document.querySelectorAll(".views button").forEach((b) => b.setAttribute("aria-selected", b.dataset.view === v));
    document.querySelectorAll("#subviews button").forEach((b) => b.setAttribute("aria-checked", b.dataset.sub === st.esplora));
    const graf = v === "esplora";
    $("#graph").toggleAttribute("hidden", !graf);   // per gli <svg> la proprietà .hidden non esiste
    $("#legend").hidden = !graf;
    $("#hint").hidden = !graf;
    $("#subviews").hidden = !graf;
    $("#vtools").hidden = v !== "riviste";
    $("#vetrina").hidden = !(v === "riviste" && !st.compatta);
    $("#list").hidden = !(v === "riviste" && st.compatta);
    $("#uscite").hidden = v !== "uscite";
    if (!graf) { if (sim) sim.stop(); svg.interrupt(); $("#crumbs").hidden = true; tip(null); }
    else disegnaVista();
    briciole();
    aggiorna();
    window.scrollTo({ top: 0 });
  }

  function ridisegnaContenuti() {
    if (st.view === "riviste") (st.compatta ? disegnaElenco : disegnaVetrina)();
    if (st.view === "uscite") disegnaUscite();
  }

  // ------------------------------------------------------------ vista Riviste (vetrina)
  function ultimoHtml(r) {
    const u = r.ultimo;
    if (!u) {
      const perche = r.sito_perso ? "Sito non più disponibile"
        : r.s.esito === "social" ? "Pubblica sui social" : "Nessuna data rilevata";
      return `<div class="last vuoto"><span class="lab">${perche}</span></div>`;
    }
    const quando = `${fa(r.giorni)}${u.certezza === "stima" ? " (stima)" : ""}`;
    let titolo = "";
    if (u.titolo && u.link) titolo = `<a href="${esc(u.link)}" target="_blank" rel="noopener">${esc(u.titolo)}</a>`;
    else if (u.titolo) titolo = `<span>${esc(u.titolo)}</span>`;
    const lab = u.titolo && u.fonte !== "manuale" ? "Ultimo articolo" : "Ultimo aggiornamento";
    return `<div class="last"><span class="lab">${lab} · ${quando}</span>${titolo}</div>`;
  }

  function ordinate() {
    const rows = R.filter((r) => passa(r));
    if (st.ordine === "az") return rows.sort((a, b) => a.nome.localeCompare(b.nome, "it"));
    return rows.sort((a, b) => (a.giorni ?? 1e9) - (b.giorni ?? 1e9) || a.nome.localeCompare(b.nome, "it"));
  }

  function disegnaVetrina() {
    const rows = ordinate();
    const el = $("#vetrina");
    if (!rows.length) {
      el.innerHTML = `<p class="vuota">Nessuna rivista corrisponde ai filtri. <button class="lnk" data-act="reset">Azzera i filtri</button></p>`;
      return;
    }
    el.innerHTML = `<div class="grid">${rows.map((r, i) => `
      <article class="card t-${r.tipo}" data-id="${r.id}" tabindex="0" style="--i:${Math.min(i, 14)}">
        <div class="top"><span class="kind"><span class="dot" style="background:var(--c-${r.tipo})"></span>${esc(TIPI.find((t) => t.id === r.tipo).label)}</span>
          <span class="stato">${vitaGlyph(r.vita, colore(r.tipo))}${esc(V[r.vita].label)}</span></div>
        <div class="testa">${logoHtml(r)}<h3>${esc(r.nome)}</h3></div>
        <p class="d">${esc(r.desc)}</p>
        <p class="fn">${esc(r.funzioni.map((f) => F[f].label.toLowerCase()).join(" · "))}</p>
        ${ultimoHtml(r)}
        <div class="azioni">
          ${r.url && !r.s.sospetto ? `<a class="visit" href="${esc(r.url)}" target="_blank" rel="noopener">Visita la rivista ↗</a>` : ""}
          <button class="lnk scheda" type="button">Scheda</button>
        </div>
      </article>`).join("")}</div>`;
  }

  // ------------------------------------------------------------ vista Ultime uscite
  const GIORNI_USCITE = 45;
  let quanteUscite = 60;

  // "admin", "redazione" o il nome stesso della rivista non sono autori: meglio non mostrarli
  const NON_AUTORI = new Set(["admin", "administrator", "amministratore", "editor", "redazione", "staff",
    "webmaster", "author", "autore", "autrice", "guest", "ospite", "user"]);
  const semplifica = (x) => String(x || "").toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "");
  function autoreValido(a, r) {
    if (!a) return null;
    const k = semplifica(a);
    if (!k || NON_AUTORI.has(a.trim().toLowerCase()) || NON_AUTORI.has(k)) return null;
    const host = semplifica((r.url || "").replace(/^https?:\/\/(www\.)?/, "").split("/")[0].split(".")[0]);
    const nome = semplifica(r.nome);
    if (k === nome || k === host || (k.length > 3 && (nome.includes(k) || host.includes(k)))) return null;
    return a;
  }

  function uscite() {
    const out = [];
    const limite = Date.now() - GIORNI_USCITE * DAY;
    R.filter((r) => passa(r) && !r.s.sospetto).forEach((r) => {
      const arts = r.s.recenti && r.s.recenti.length ? r.s.recenti
        : (r.ultimo && r.ultimo.titolo && r.ultimo.link && r.ultimo.fonte !== "manuale" ? [r.ultimo] : []);
      const visti = new Set();   // lo stesso articolo può arrivare da due fonti con link diversi
      arts.forEach((a) => {
        const t = new Date(a.data).getTime();
        const chiave = semplifica(a.titolo);
        if (t < limite || visti.has(chiave)) return;
        visti.add(chiave);
        out.push({ ...a, autore: autoreValido(a.autore, r), t, r });
      });
    });
    return out.sort((a, b) => b.t - a.t);
  }

  function riassuntoUscite() {
    const u = uscite();
    const nr = new Set(u.map((x) => x.r.id)).size;
    let s = `<b>${u.length}</b> ${u.length === 1 ? "articolo uscito" : "articoli usciti"} negli ultimi ${GIORNI_USCITE} giorni in ${nr} ${nr === 1 ? "rivista" : "riviste"}`;
    if (st.cerca) s += " " + F[st.cerca].frase;
    if (st.q) s += `, per «${esc(st.q)}»`;
    const diverso = Object.keys(DEFAULT).some((k) => st[k] !== DEFAULT[k]);
    if (diverso) s += ` <span class="sep">·</span> <button class="lnk" data-act="reset">azzera i filtri</button>`;
    return s;
  }

  const fmtGiornoSett = new Intl.DateTimeFormat("it-IT", { weekday: "long", day: "numeric" });
  const fmtGiornoMese = new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "long" });
  function etichettaGiorno(t) {
    const diff = giorniDiCalendario(t);
    if (diff <= 0) return "Oggi";
    if (diff === 1) return "Ieri";
    if (diff < 7) return "Questa settimana";
    if (diff < 14) return "La settimana scorsa";
    return new Intl.DateTimeFormat("it-IT", { month: "long", year: "numeric" }).format(new Date(t)).replace(/^./, (c) => c.toUpperCase());
  }

  function disegnaUscite() {
    const tutte = uscite();
    const el = $("#uscite");
    if (!tutte.length) {
      el.innerHTML = `<p class="vuota">Nessun articolo recente per questi filtri.</p>`;
      return;
    }
    const items = tutte.slice(0, quanteUscite);
    let html = "", gruppo = null;
    items.forEach((a, i) => {
      const gl = etichettaGiorno(a.t);
      if (gl !== gruppo) { html += `${gruppo ? "</ol>" : ""}<h3 class="giorno">${gl}</h3><ol class="flusso">`; gruppo = gl; }
      // sotto "Oggi" e "Ieri" il giorno è già detto; negli altri gruppi si indica il giorno preciso
      const n = giorniDiCalendario(a.t);
      const giorno = n <= 1 ? "" : (n < 14 ? fmtGiornoSett : fmtGiornoMese).format(new Date(a.t));
      html += `<li class="usc t-${a.r.tipo}" style="--i:${Math.min(i % 60, 14)}">
        <button class="logo-btn" type="button" data-id="${a.r.id}" title="Scheda di ${esc(a.r.nome)}">${logoHtml(a.r)}</button>
        <div class="corpo">
          <div class="meta"><button class="riv" type="button" data-id="${a.r.id}">${esc(a.r.nome)}</button>${a.autore ? `<span class="sep">·</span><span class="aut">${esc(a.autore)}</span>` : ""}${giorno ? `<span class="giorno-art">${giorno}</span>` : ""}</div>
          <a class="tt" href="${esc(a.link)}" target="_blank" rel="noopener">${esc(a.titolo)}</a>
        </div>
      </li>`;
    });
    html += "</ol>";
    if (tutte.length > items.length) html += `<button class="altri" type="button">Mostra altri ${Math.min(60, tutte.length - items.length)}</button>`;
    el.innerHTML = html;
  }

  function legenda() {
    const tipi = TIPI.map((t) => `<span class="k"><svg width="10" height="10"><circle cx="5" cy="5" r="4.5" fill="var(--c-${t.id})"/></svg>${t.label}</span>`).join("");
    const vite = [["viva", "Viva"], ["attiva", "Attiva"], ["dormiente", "Ferma"], ["chiusa", "Chiusa"], ["ignota", "Da verificare"]]
      .map(([v, l]) => `<span class="k" title="${esc(V[v].desc)}">${vitaGlyph(v)}${l}</span>`).join("");
    $("#legend").innerHTML = `<div class="row"><span class="ttl">tipo</span>${tipi}</div>
      <div class="row"><span class="ttl">stato</span>${vite}</div>
      <div class="row sz"><span class="ttl">misura</span><span class="k"><svg width="34" height="14"><circle cx="5" cy="7" r="3.6" fill="var(--ink-2)"/><circle cx="22" cy="7" r="7" fill="var(--ink-2)"/></svg>contenuti negli ultimi 90 giorni</span></div>`;
  }

  // ------------------------------------------------------------ avvio
  (async function main() {
    try {
      const t = localStorage.getItem("atlante-tema-2");
      if (t) document.documentElement.dataset.theme = t;
    } catch (_) { /* ok */ }
    try {
      await carica();
    } catch (e) {
      $("#loading").textContent = "Impossibile caricare i dati. Se apri il file in locale, avvia un server (vedi README).";
      return;
    }
    $("#loading").remove();
    if (aggiornato) $("#updated").textContent = `Date controllate il ${fmtData.format(aggiornato)} · ${R.length} riviste`;
    initControlli();
    syncControlli();
    legenda();
    st.view = null;
    setView("riviste");
    const h = decodeURIComponent(location.hash.slice(1));
    if (h && byId.has(h)) apriPannello(h, false);
  })();
})();
