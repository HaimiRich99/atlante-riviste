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

### 4. La forma: prima leggere, poi esplorare

Chi arriva sul sito non vuole decifrare un grafico: vuole sapere cosa leggere. Per questo la vista predefinita è la più semplice, e le visualizzazioni restano un "di più" per chi vuole il panorama dall'alto. Le schede in alto sono tre.

- **Riviste (predefinita).** Una vetrina di schede, una per rivista, come copertine in edicola. Ognuna mostra il nome, una riga di descrizione, cosa pubblica in parole ("racconti · poesia") e l'**ultimo articolo**, con titolo cliccabile e "3 giorni fa". Si ordina per più recenti o dalla A alla Z. Non serve legenda e funziona bene su telefono. L'interruttore **Vista compatta** trasforma la vetrina in una tabella ordinabile, per chi preferisce l'elenco.
- **Ultime uscite.** Un flusso cronologico degli articoli usciti nelle riviste: oggi, ieri, questa settimana, la settimana scorsa. Ogni articolo ha accanto il logo della rivista (o un monogramma, se il logo non è disponibile), poi rivista, autore quando il feed lo dichiara, e il titolo con link diretto. Il tempo è indicato una volta sola e in giorni di calendario: sotto "Oggi" e "Ieri" non si ripete, negli altri gruppi c'è il giorno preciso. La stessa regola vale in tutto il sito, così un articolo di ieri sera non risulta "oggi" da una parte e "ieri" dall'altra. È la vista per l'uso quotidiano. Lo script salva gli ultimi 8 articoli di ogni rivista, ma solo dai segnali affidabili (WordPress, Substack, feed).
- **Esplora.** Le due visualizzazioni, con un selettore in alto a destra:
  - *Costellazione*: un grafo di forze in cui gli 11 poli-funzione stanno su un anello e ogni rivista è attratta dalle funzioni che svolge. Le monotematiche si raccolgono attorno al loro polo, le miste finiscono nel mezzo. Si vede dove il panorama è affollato (racconti) e dove è rado (traduzioni, podcast), al prezzo di qualche sovrapposizione al centro.
  - *Mappa*: la stessa informazione senza sovrapposizioni, con cerchi annidati. I gruppi sono per tipo, dentro ognuno i sottogruppi Vive, Attive, Da verificare, Ferme e Chiuse. Si naviga per zoom, con un percorso cliccabile in alto.

  Qui ogni rivista è un punto: il colore dice il tipo, il riempimento se è viva, la dimensione il ritmo degli ultimi 90 giorni. È l'unica vista che ha bisogno di una legenda, e ce l'ha.

### 5. Filtri pensati per chi legge

I filtri seguono le domande di un lettore, non le categorie del catalogo:

- **Cosa cerchi?** È una scelta singola: Tutto · Racconti · Poesia · Critica e saggi · Recensioni · Fantastico, più "Altro…" per interviste, traduzioni, reportage, immagini, arti e podcast. Filtra per *funzione*, non per tipo: chi cerca poesia trova anche le riviste miste che la pubblicano. Lo stesso filtro si attiva con un clic su un polo della costellazione o su una funzione nella scheda.
- **Nascondi le riviste ferme o chiuse**, acceso di default. Le riviste "da verificare" restano visibili, perché non sono note come morte.
- **Ricerca libera** su nome, descrizione, temi e funzioni.

Accanto ai filtri una frase dice in parole cosa si sta guardando, per esempio "58 riviste che pubblicano poesia · azzera i filtri". L'interruttore indica quante riviste sta nascondendo. I filtri valgono per tutte e tre le viste.

In ogni vista il clic su una rivista apre una scheda con descrizione, data e link dell'ultimo contenuto, fonte della data, funzioni, formato e **riviste affini** (calcolate su funzioni, tipo e temi in comune), così si naviga da una rivista all'altra. Ogni scheda ha un link diretto: `index.html#nazione-indiana`.

### 6. Perché un sito statico

Il sito non ha server né database: tre file e due JSON, ospitati su GitHub Pages. L'unica parte "viva" è GitHub Actions, che **ogni giorno alle 10** esegue lo script e salva `stato.json` se ci sono novità; GitHub Pages ripubblica il sito da solo. Si può anche lanciare a mano con *Run workflow* (vedi README).

## Perimetro del catalogo (219 riviste)

Sono escluse le riviste solo cartacee senza contenuti online, le testate non letterarie (sport, semiotica, economia) e la maggior parte delle chiusure anteriori al 2019.

## Sviluppi futuri

- **Contributori.** Lo script già salva l'autore degli ultimi articoli quando il feed lo dichiara: è il punto di partenza per un indice di autori. Il grafo diventa allora bipartito, riviste ↔ autori: chi pubblica dove, quali riviste condividono autori.
- **Call aperte.** Un campo `call` con le scadenze per inviare testi.
- **Storico.** Salvare ogni settimana il numero di contenuti per disegnare il "battito" nel tempo di ogni rivista.
