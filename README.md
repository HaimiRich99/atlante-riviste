# Atlante delle riviste

[![Aggiorna le riviste](https://github.com/HaimiRich99/atlante-riviste/actions/workflows/aggiorna.yml/badge.svg)](https://github.com/HaimiRich99/atlante-riviste/actions/workflows/aggiorna.yml)

Le riviste letterarie italiane online in un colpo d'occhio: che cosa pubblicano, quando sono uscite l'ultima volta, quali sono ancora attive e che cosa è uscito negli ultimi giorni.

**Il sito: [haimirich99.github.io/atlante-riviste](https://haimirich99.github.io/atlante-riviste/)**

Le scelte di metodo e di design sono raccontate in [STUDIO.md](STUDIO.md).

---

## Come funziona

Il sito è fatto di pagine statiche pubblicate da **GitHub Pages**: nessun server, nessun database.

Le informazioni sulle riviste le aggiorna ogni mattina una **GitHub Action**, [Aggiorna le riviste](https://github.com/HaimiRich99/atlante-riviste/actions/workflows/aggiorna.yml):

```
ogni giorno alle 10 (ora italiana)
  GitHub Action ──► scripts/aggiorna.py ──► data/stato.json   ultime uscite, articoli, estratti
                                            assets/loghi/      loghi, scaricati una volta sola
                          │
                commit automatico nel repository
                          │
                GitHub Pages ripubblica il sito
```

Per ogni rivista lo script legge le fonti più affidabili (WordPress, Substack, feed RSS), poi quelle indiziarie (sitemap, date nella homepage). Ne ricava la data dell'ultima uscita e gli ultimi otto articoli, con autore e prime righe.

## Aggiornare

| Come | Che cosa fare |
|---|---|
| **Automatico** | Non serve fare nulla: l'Action parte ogni giorno alle 10, ora solare o legale. Se non cambia niente, non fa commit. |
| **Subito, dal browser** | Apri [l'Action](https://github.com/HaimiRich99/atlante-riviste/actions/workflows/aggiorna.yml) e premi **Run workflow**. Dopo 3–4 minuti il sito è aggiornato. |
| **Dal proprio computer** | `python scripts/aggiorna.py`, poi commit e push di `data/stato.json` e `assets/loghi/`. Va fatto da una rete che non filtri i siti. |

Per farla girare **ogni due giorni**, in [`.github/workflows/aggiorna.yml`](.github/workflows/aggiorna.yml) sostituisci `"* * *"` con `"*/2 * *"` nelle due righe `cron`.

Buono a sapersi:
- **Giro fallito.** GitHub manda un'email e il sito resta com'era.
- **Sospensione.** GitHub sospende le Action programmate dopo 60 giorni senza attività nel repository. Qui non succede, perché l'Action stessa fa un commit quasi ogni giorno. Se capitasse, basta riattivarla dalla scheda *Actions*.

## Aggiungere o correggere una rivista

Il catalogo è [`data/riviste.json`](data/riviste.json), curato a mano, con una rivista per riga:

```json
{"id": "nome-breve", "nome": "Nome", "url": "https://...", "tipo": "racconti", "funzioni": ["racconti", "interviste"], "formato": ["web"], "nata": 2024, "desc": "Una riga di descrizione."}
```

| Campo | Valori |
|---|---|
| `tipo` | `racconti`, `poesia`, `critica`, `mista` |
| `funzioni` | `racconti`, `poesia`, `critica`, `recensioni`, `interviste`, `traduzioni`, `reportage`, `genere`, `immagini`, `cultura`, `audio` |
| `formato` | `web`, `numeri`, `cartaceo`, `newsletter`, `social` |
| facoltativi | `"stato": "chiusa"` o `"pausa"` con `"dal": 2022`; `"tag": [...]`; `"ultimo_manuale": "2026-10-01"` con `"nota_manuale": "n. 12"` per le riviste a numeri; `"monitor": false` per escluderla dal controllo |

La nuova rivista compare subito sul sito. La sua data e il suo logo arrivano al giro successivo dell'Action.

Per controllare solo alcune riviste: `python scripts/aggiorna.py --solo nazione-indiana,micorrize`.

## Loghi

Lo script scarica il logo di ogni rivista **una volta sola** e lo salva in [`assets/loghi/`](assets/loghi/); se non lo trova, la pagina mostra le iniziali.

Scarta in automatico:
- le icone di piattaforma (WordPress, Wix, Blogger, Drupal, Facebook);
- le immagini vuote;
- gli SVG, perché possono contenere codice.

| Per… | Fai così |
|---|---|
| far riscaricare un logo | cancella il file in `assets/loghi/` |
| scartare una nuova icona generica | aggiungine una copia in [`scripts/loghi_generici/`](scripts/loghi_generici/) |

## Vedere il sito in locale

Aprire `index.html` con un doppio clic non basta: il browser blocca la lettura dei dati. Dalla cartella del progetto:

```powershell
python -m http.server 8000
```

poi apri http://localhost:8000.

## Struttura

| Percorso | Contenuto |
|---|---|
| `index.html` | la pagina principale: manifesto delle forme, Riviste, Ultime uscite, scheda di ogni rivista |
| `progetto.html` | "Il progetto": spiegazione per chi visita, segnalazioni, crediti |
| `assets/style.css`, `assets/app.js` | stile e logica della pagina, senza librerie esterne |
| `data/riviste.json` | il catalogo, curato a mano |
| `data/stato.json` | generato dall'Action: **non modificarlo a mano** |
| `scripts/aggiorna.py` | lo script di aggiornamento (Python; Pillow facoltativo, per i loghi) |
| `.github/workflows/aggiorna.yml` | l'Action che lo esegue ogni giorno |

## Se ricrei il repository da zero

1. *Settings → Pages*: "Deploy from a branch", branch `main`, cartella `/ (root)`.
2. *Settings → Actions → General → Workflow permissions*: "Read and write permissions", così l'Action può salvare i dati.
3. Scheda *Actions* → "Aggiorna le riviste" → **Run workflow** per il primo giro.

Le visite al sito si contano in forma anonima, senza cookie, con [GoatCounter](https://www.goatcounter.com).
