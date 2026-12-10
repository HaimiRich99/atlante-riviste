# Atlante delle riviste

Navigatore delle riviste letterarie italiane online: cosa pubblicano, dove sono, se sono ancora vive, cosa è uscito di recente.
Scelte e metodo sono spiegati in [STUDIO.md](STUDIO.md).

## Struttura

```
index.html               la pagina: manifesto delle forme, Riviste, Ultime uscite, scheda di ogni rivista
progetto.html            "Il progetto": spiegazione per chi visita, segnalazioni, crediti
assets/style.css         stile (forme e colori per genere, un solo carattere: Bricolage Grotesque)
assets/app.js            logica della pagina, senza librerie esterne
data/riviste.json        catalogo curato a mano: una rivista per riga
data/stato.json          generato da scripts/aggiorna.py: non modificare a mano
scripts/aggiorna.py      controlla date, ultimi articoli con estratto e loghi (Python, più Pillow per i loghi)
scripts/loghi_generici/  icone di piattaforma da scartare quando si cercano i loghi
.github/workflows/       aggiornamento automatico ogni giorno alle 10
assets/loghi/            loghi delle riviste (generati dallo script)
```

## Come funziona online

Il sito è **statico**: GitHub Pages pubblica i file così come sono. Non serve nessun server, né Python sul sito.
Python serve solo allo script di aggiornamento, che gira su **GitHub Actions**:

```
ogni giorno, alle 10 italiane
  GitHub Actions ──► scripts/aggiorna.py ──► data/stato.json (date e ultimi articoli)
                                            assets/loghi/      (loghi, scaricati una volta sola)
                                                │
                                    commit automatico nel repository
                                                │
                                    GitHub Pages ripubblica il sito
```

## Pubblicare su GitHub Pages (una volta sola)

1. Crea un repository su GitHub (pubblico, se vuoi Pages gratuito) e carica questa cartella.
2. *Settings → Pages*: "Deploy from a branch", branch `main`, cartella `/ (root)`.
   Dopo un minuto il sito è su `https://<utente>.github.io/<repository>/`.
3. *Settings → Actions → General → Workflow permissions*: scegli "Read and write permissions".
   Serve al workflow per salvare `stato.json`.
4. Scheda *Actions*: apri "Aggiorna le riviste" e premi *Run workflow* per il primo giro.
   Dopo 2–3 minuti le date e le Ultime uscite sono aggiornate.

## Aggiornamento

**Automatico.** Il workflow gira ogni giorno alle **10:00 italiane**, sia con l'ora solare sia con quella legale. GitHub può avviarlo con qualche minuto di ritardo. Se non cambia nulla, non fa commit.
Per farlo girare **ogni due giorni**, in `.github/workflows/aggiorna.yml` sostituisci `"* * *"` con `"*/2 * *"` nelle due righe `cron`.

**A mano, dal browser.** Scheda *Actions* → "Aggiorna le riviste" → *Run workflow*. È il modo consigliato per forzare un aggiornamento.

**A mano, dal proprio computer.** Esegui lo script, poi fai commit e push di `data/stato.json`:

```powershell
python scripts/aggiorna.py
```

Va fatto da una rete che non filtri i siti: su una rete aziendale molte riviste risultano irraggiungibili e finirebbero tra quelle "da verificare".

**Cose da sapere**
- GitHub sospende i workflow programmati dei repository **pubblici** dopo 60 giorni senza attività. Finché le riviste pubblicano, il workflow stesso fa un commit quasi ogni giorno e questo non succede. Se dovesse succedere, GitHub manda un'email e basta riattivarlo dalla scheda *Actions*.
- Se un giro fallisce, GitHub manda un'email al proprietario del repository e il sito resta com'era: niente si rompe.
- I **loghi** si scaricano una volta sola. Lo script prova nell'ordine: icona del sito WordPress, apple-touch-icon, favicon grandi, logo del tema WordPress, immagini con "logo" nel nome o nella classe, favicon piccole. Accetta solo PNG, JPG, GIF, WebP o ICO: gli SVG sono scartati perché possono contenere codice. Ogni logo viene ritagliato dei margini vuoti e salvato in PNG.
- Le **icone generiche** vengono scartate e lo script passa al candidato successivo:
  - icone di piattaforma (WordPress, Wix, Blogger, Drupal), riconosciute dall'indirizzo o confrontando l'immagine con i modelli in `scripts/loghi_generici/`;
  - immagini vuote: tutte bianche, trasparenti o di un solo colore;
  - file identici trovati su riviste di domini diversi, la cui impronta resta in `stato.json` alla voce `loghi_generici`.

  Se ne compare un'altra, basta aggiungerne una copia in `scripts/loghi_generici/`.
- Per aggiornare un logo, cancella il file in `assets/loghi/`: verrà riscaricato al giro successivo. Se un logo non si trova, lo script riprova dopo 14 giorni e intanto la pagina mostra un monogramma.
- Il catalogo (`data/riviste.json`) non si aggiorna da solo: nuove riviste, chiusure e correzioni si fanno a mano (vedi sotto).

## Vedere il sito in locale

Il browser blocca la lettura dei JSON se apri `index.html` con un doppio clic. Avvia un piccolo server dalla cartella del progetto:

```powershell
python -m http.server 8000
```

Poi apri http://localhost:8000. Serve solo in locale: online ci pensa GitHub Pages.

## Aggiungere o correggere una rivista

Aggiungi una riga in `data/riviste.json`:

```json
{"id": "nome-breve", "nome": "Nome", "url": "https://...", "tipo": "racconti", "funzioni": ["racconti", "interviste"], "formato": ["web"], "nata": 2024, "desc": "Una riga di descrizione."}
```

- `tipo`: `poesia` · `racconti` · `critica` · `mista`
- `funzioni`: `racconti` `poesia` `critica` `recensioni` `interviste` `traduzioni` `reportage` `genere` `immagini` `cultura` `audio`
- `formato`: `web` · `numeri` · `cartaceo` · `newsletter` · `social`
- facoltativi: `"stato": "chiusa"` o `"pausa"` con `"dal": 2022`; `"tag": [...]`; `"ultimo_manuale": "2026-10-01"` con `"nota_manuale": "n. 12"` per le riviste a numeri; `"monitor": false` per escluderla dal controllo automatico.

Per controllare solo alcune riviste:

```powershell
python scripts/aggiorna.py --solo nazione-indiana,micorrize
```

Per escludere un dominio dal controllo, aggiungilo a `BLOCCATI` in `scripts/aggiorna.py`.
