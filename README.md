# Atlante delle riviste

[![Aggiorna le riviste](https://github.com/HaimiRich99/atlante-riviste/actions/workflows/aggiorna.yml/badge.svg)](https://github.com/HaimiRich99/atlante-riviste/actions/workflows/aggiorna.yml)

Le riviste letterarie italiane online in un colpo d'occhio: che cosa pubblicano, quando sono uscite l'ultima volta, quali sono ancora attive e che cosa è uscito negli ultimi giorni.

**[haimirich99.github.io/atlante-riviste](https://haimirich99.github.io/atlante-riviste/)**

[![L'Atlante delle riviste: in alto una forma colorata per ogni rivista, sotto le schede delle riviste dalla più recente](docs/anteprima.png)](https://haimirich99.github.io/atlante-riviste/)

---

## Che cosa fa

- **Riviste.** Più di duecento riviste, ciascuna disegnata come una forma che dice il genere: cerchio verde per i racconti, piramide blu per la poesia, quadrato viola per la critica, esagono rosso per le miste. Si filtrano per genere, per che cosa pubblicano e per nome.
- **Anagrafica.** Ogni rivista ha una scheda con descrizione, formato, ultimi articoli, riviste affini e link al sito.
- **Stato.** Dalla data dell'ultima uscita il sito ricava se una rivista è viva (entro 30 giorni), attiva (entro sei mesi), ferma o chiusa.
- **Ultime uscite.** Gli articoli recenti, raggruppati per periodo e per rivista, con autore e prime righe del testo.
- **Il progetto.** Una pagina con il manifesto, i limiti, un modulo per le segnalazioni e i crediti.

Le scelte di metodo e di design sono raccontate in [STUDIO.md](STUDIO.md).

## Stack

| | |
|---|---|
| **Sito** | HTML, CSS e JavaScript senza framework, librerie o passaggi di build. Un solo carattere: Bricolage Grotesque. |
| **Dati** | Due file JSON: il catalogo curato a mano e lo stato generato in automatico. |
| **Aggiornamento** | Uno script Python ([`scripts/aggiorna.py`](scripts/aggiorna.py)) che usa solo la libreria standard, più Pillow per i loghi. |
| **Automazione** | Una [GitHub Action](https://github.com/HaimiRich99/atlante-riviste/actions/workflows/aggiorna.yml) che esegue lo script ogni giorno alle 10, ora italiana. |
| **Pubblicazione** | GitHub Pages, dal branch `main`. |
| **Segnalazioni** | Un modulo nella pagina che invia le risposte a un Google Form. |
| **Visite** | [GoatCounter](https://www.goatcounter.com): conteggio anonimo, senza cookie. |

## Come si aggiorna

```
ogni giorno alle 10 (ora italiana)
  GitHub Action ──► scripts/aggiorna.py ──► data/stato.json   ultime uscite, articoli, estratti
                                            assets/loghi/      loghi, scaricati una volta sola
                          │
                commit automatico nel repository
                          │
                GitHub Pages ripubblica il sito
```

Per ogni rivista lo script interroga prima le fonti strutturate: le API di WordPress e di Substack, poi i feed RSS e Atom. Se non ci sono, ripiega su indizi più deboli, come le sitemap e le date nella homepage; in quel caso la scheda segnala che la data è una stima.

Da ogni fonte ricava la data dell'ultima uscita e gli ultimi otto articoli, con titolo, autore e un estratto ripulito fino a 300 caratteri. Se non cambia nulla, l'Action non fa commit.

### Loghi

Il logo di ogni rivista si scarica una volta sola. Lo script cerca nell'ordine:
1. l'icona del sito WordPress;
2. l'icona per iPhone (apple-touch-icon);
3. le favicon grandi;
4. il logo del tema;
5. le immagini che si chiamano "logo".

Scarta:
- le icone generiche delle piattaforme (WordPress, Wix, Blogger, Drupal, Facebook), riconosciute confrontandole con gli esempi in [`scripts/loghi_generici/`](scripts/loghi_generici/);
- le immagini vuote;
- le immagini identiche su siti diversi;
- gli SVG, perché possono contenere codice.

Quando non trova un logo, la pagina mostra le iniziali.

## Il catalogo

[`data/riviste.json`](data/riviste.json) è curato a mano, una rivista per riga:

```json
{"id": "finzioni", "nome": "Finzioni", "url": "https://finzioni.unibo.it/", "tipo": "critica", "funzioni": ["critica"], "formato": ["web", "numeri"], "nata": null, "desc": "…"}
```

| Campo | Valori |
|---|---|
| `tipo` | il genere, cioè la forma: `racconti`, `poesia`, `critica`, `mista` |
| `funzioni` | che cosa pubblica: `racconti`, `poesia`, `critica`, `recensioni`, `interviste`, `traduzioni`, `reportage`, `genere`, `immagini`, `cultura`, `audio` |
| `formato` | `web`, `numeri`, `cartaceo`, `newsletter`, `social` |
| facoltativi | `stato` (`chiusa`, `pausa`) con `dal`; `tag`; `ultimo_manuale` e `nota_manuale` per le riviste a numeri; `monitor: false` per escluderla dal controllo automatico |

## Struttura

| Percorso | Contenuto |
|---|---|
| `index.html` | la pagina principale: forme, Riviste, Ultime uscite, anagrafica |
| `progetto.html` | Il progetto: manifesto, limiti, segnalazioni, crediti |
| `assets/style.css`, `assets/app.js` | stile e logica della pagina |
| `assets/loghi/` | i loghi scaricati, in PNG |
| `data/riviste.json` | il catalogo |
| `data/stato.json` | lo stato generato dall'Action |
| `scripts/aggiorna.py` | lo script di aggiornamento |
| `.github/workflows/aggiorna.yml` | l'Action quotidiana |
| `docs/anteprima.png` | lo screenshot di questo README |
