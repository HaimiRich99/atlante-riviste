# Atlante delle riviste — studio

## Il problema

Chi scrive e chi legge fatica a orientarsi tra le riviste letterarie italiane online. Le domande sono sempre le stesse:

1. **Dove sono?** Ci sono molte testate, spesso dentro un blog, un Substack o una pagina Instagram.
2. **Cosa fanno?** "Rivista letteraria" vuol dire cose diverse: racconti, poesia, critica, recensioni, o tutto insieme.
3. **Sono ancora vive?** Le liste esistenti invecchiano in fretta. Molte riviste chiudono senza annunciarlo, e alcuni domini scaduti finiscono a siti estranei.

Le liste che circolano rispondono di solito a una sola di queste domande, e invecchiano. L'atlante prova a incrociarle tutte e tre, e a tenere aggiornata la terza da solo.

## Le scelte

### 1. Un catalogo curato e un controllo automatico, separati

- `data/riviste.json` è il **catalogo**, scritto a mano: nome, URL, tipo, funzioni, formato, anno. Cambia raramente e va curato.
- `data/stato.json` è lo **stato**, generato dallo script: ultima data, titolo e link dell'ultimo contenuto, ritmo. Cambia ogni settimana e non va toccato a mano.

Così il giudizio umano (cos'è una rivista, che tipo è) resta separato dal dato misurabile (quando ha pubblicato).

### 2. Tipo e funzioni

Ogni rivista ha **un tipo principale**: `poesia`, `racconti`, `critica` (comprende saggistica e recensioni) oppure `mista`. Per le miste conta l'elenco delle **funzioni**, scelte fra 11 voci:

`racconti · poesia · critica · recensioni · interviste · traduzioni · reportage · genere (fantastico, sf, horror, weird) · immagini (illustrazione, fumetto, foto) · cultura (arti, cinema, società) · podcast`

Il tipo risponde a "che cos'è"; le funzioni rispondono a "che cosa ci trovo" e diventano i poli del grafo.

### 3. Vivacità: perché non basta l'RSS

Molte riviste attive hanno feed rotti o fermi, e alcune pubblicano solo numeri in PDF. Lo script `scripts/aggiorna.py` incrocia quindi più segnali:

| Segnale | Affidabilità | Note |
|---|---|---|
| API WordPress (`/wp-json`), compresi i tipi di contenuto personalizzati | alta | data, titolo, link, numero di articoli in 90 giorni |
| API Substack | alta | |
| Feed RSS/Atom | alta | spesso fermo o rotto |
| Sitemap XML | stima | `lastmod` indica le modifiche, quindi si preferisce la data nell'URL |
| Date nella homepage (meta, `<time>`, URL, date scritte in italiano) | stima | ultimo appiglio |

Regola: vale il segnale affidabile più recente. Se però un segnale debole è più recente di oltre 7 giorni, si usa quello, marcato come **stima**, e la pagina mostra anche l'ultimo articolo certo. Per le riviste a numeri cartacei o in PDF si può scrivere a mano `"ultimo_manuale": "2026-10-01"` nel catalogo.

Stati: **viva** (≤ 30 giorni) · **attiva** (≤ 6 mesi) · **dormiente** (6–18 mesi) · **silente** (> 18 mesi) · **chiusa** (chiusura dichiarata e niente di nuovo da 6 mesi) · **da verificare** (nessuna data rilevata).

**Sicurezza.** Lo script non segue mai un redirect verso un altro dominio: lo segnala e basta. Al primo controllo tre domini di riviste chiuse portavano già a un casinò, un negozio di scarpe e un ristorante (A4, Donne Difettose, threeFaces). Quei link sono stati rimossi. Il filtro `BLOCCATI` permette di escludere esplicitamente qualunque dominio.

### 4. La forma: un manifesto, poi le schede

L'aspetto si ispira ai manifesti di Giovanni Pintori per Olivetti. Ogni genere è una forma piena: **racconti** cerchio verde, **poesia** piramide blu, **critica** quadrato viola, **miste** esagono rosso. Le riviste ferme sono grigie. Nero pieno per ciò che è selezionato, un solo carattere (Bricolage Grotesque), niente tema scuro.

- **Il manifesto.** In testa alla pagina, una forma per ogni rivista: più è grande, più di recente ha pubblicato. È la vista d'insieme del panorama e si può raggruppare per genere. Ogni forma apre la scheda della rivista. Ha preso il posto delle vecchie viste Costellazione e Mappa, più difficili da leggere e con sovrapposizioni.
- **Riviste (predefinita).** Una scheda per rivista: logo (o monogramma), nome, che cosa pubblica e da quanto è uscita. Si ordina per più recenti o dalla A alla Z. L'interruttore **Vista compatta** la trasforma in una tabella.
- **Ultime uscite.** Gli articoli usciti negli ultimi 45 giorni, divisi per periodo (oggi, ieri, questa settimana, la settimana scorsa, mesi) e, dentro ogni periodo, raggruppati per rivista: al massimo tre titoli, poi "altri N articoli". Sotto ogni titolo ci sono le prime righe dell'articolo, quando la fonte le fornisce, e poi autore e giorno. Il tempo è contato in giorni di calendario in tutto il sito, così un articolo di ieri sera non risulta "oggi" da una parte e "ieri" dall'altra. Lo script salva gli ultimi 8 articoli di ogni rivista, con estratto, solo dai segnali affidabili (WordPress, Substack, feed).

### 5. Filtri pensati per chi legge

I filtri seguono le domande di un lettore, non le categorie del catalogo:

- **Genere**: le quattro forme nella barra, per vedere solo racconti, poesia, critica o miste.
- **Che pubblicano…**: un elenco a discesa per *funzione* (recensioni, interviste, traduzioni, fantastico...). Funziona anche sui generi: chi cerca poesia trova anche le riviste miste che la pubblicano.
- **Nascondi le riviste ferme o chiuse**, acceso di default. Le riviste "da verificare" restano visibili, perché non sono note come morte.
- **Ricerca libera** su nome, descrizione, temi e funzioni.

Sotto la barra un contatore dice quante riviste o quanti articoli si stanno guardando, con "Togli i filtri" quando ce n'è qualcuno attivo. I filtri valgono per il manifesto e per entrambe le viste.

Il clic su una rivista, ovunque sia (scheda, forma del manifesto, nome nelle Ultime uscite), apre la sua **anagrafica**: descrizione, genere, che cosa pubblica, formato, anno, stato e data dell'ultima uscita (segnalando quando è una stima), gli ultimi 5 articoli con estratto e le **riviste affini** (calcolate su funzioni, genere e temi in comune). Ogni scheda ha un link diretto: `index.html#nazione-indiana`.

La pagina **Il progetto** (`progetto.html`) spiega il sito a chi non è del mestiere: che cos'è, come si legge, i limiti, come fare una segnalazione (modulo Google, il link si imposta nella costante `MODULO` in fondo alla pagina) e i crediti.

### 6. Perché un sito statico

Il sito non ha server né database: due pagine, un foglio di stile, uno script e due JSON, ospitati su GitHub Pages, senza librerie esterne. L'unica parte "viva" è GitHub Actions, che **ogni giorno alle 10** esegue lo script e salva `stato.json` se ci sono novità; GitHub Pages ripubblica il sito da solo. Si può anche lanciare a mano con *Run workflow* (vedi README).

## Perimetro del catalogo (219 riviste)

Sono escluse le riviste solo cartacee senza contenuti online, le testate non letterarie (sport, semiotica, economia) e la maggior parte delle chiusure anteriori al 2019.

## Sviluppi futuri

- **Contributori.** Lo script già salva l'autore degli ultimi articoli quando il feed lo dichiara: è il punto di partenza per un indice di autori, chi pubblica dove e quali riviste condividono autori.
- **Call aperte.** Un campo `call` con le scadenze per inviare testi.
- **Storico.** Salvare ogni settimana il numero di contenuti per disegnare il "battito" nel tempo di ogni rivista.
