# Appunti — questioni aperte

Aggiornato il 15/12/2026. Il README spiega **come funziona** il progetto; qui c'è solo
quello che è **rimasto in sospeso**, così una conversazione nuova parte informata.

**Regola di questo file: se una riga qui dentro non è più vera, va corretta subito.** Il
21/08 diceva che le eccezioni di ruolo erano zero — ne sono state scritte 109 nei tre
giorni successivi, e per un po' nessuno se n'è accorto. Un appunto che mente è peggio di
un appunto che manca, perché una conversazione nuova ci si fida.

Dal 24/08 la regola non dipende più dalla memoria: `test_pipeline.py` contiene una classe
`TestDocumentazioneAllineata` che verifica le affermazioni **al presente** — i file
elencati esistono, i file esistenti sono elencati, i numeri dichiarati sono quelli veri, le
soglie citate sono quelle del codice. Appena l'ha eseguita la prima volta ha trovato due
omissioni (`ruoli.py` e `serata.py` mancavano dalla tabella del README) e un conteggio
fermo a 32 test su 46.

Le frasi **datate** ("al 24/08 le partite erano 59") restano vere per sempre e non vanno
toccate: è la differenza fra raccontare la storia e descrivere lo stato.

Il 25/08 il meccanismo ha mostrato il suo limite. Fra le leve da valutare c'era ancora
"`generate_dashboard.py` è un file da 3200 righe con HTML, CSS e JavaScript dentro
un'unica stringa", risolta **due giorni prima**: il file era a 681 righe e il modello viveva
già in tre file. La frase era rimasta in **due** elenchi diversi, e nessun test se n'era
accorto perché nessuno gli aveva insegnato quel caso.

Ora la metà misurabile è coperta: ogni «N righe» accanto al nome di un file viene
confrontato con il file vero, con tolleranza del 25%. **L'altra metà no**: "dentro un'unica
stringa" era falso quanto il numero, ma nessun controllo sa che una leva rimandata non è
più da rimandare.

Per quella c'è un'attività pianificata, **`lentoni-rilettura-appunti`, ogni domenica**:
rilegge questi tre file contro lo stato vero del codice e propone le correzioni, senza
applicarle finché non c'è un sì esplicito. Non sostituisce il fatto che i difetti veri li
trova chi legge — anche questo l'ha trovato Peppe — ma mette un limite a quanto a lungo una
riga può restare falsa: sette giorni, **se gira**. È legata al PC di Peppe (deve essere acceso)
e lavora nella cartella `C:\dev`, che deve essere fra quelle collegate alla routine: dal 06/12
al 15/12/2026 è rimasta sospesa («dispositivo assente») ed era ancora collegata a Downloads,
quindi l'esecuzione del 30/11 non ha letto niente e per due settimane nessuno ha riletto.

---

## Da fare quando capita

**Raccoglitore dal telefono su EA: installato e in uso dal 03/12/2026.** Il ciclo programmato
è stato tolto il 09/12 e il tasto si preme solo se il telefono non manda: vedi «Pulizia dopo il
raccoglitore» e README, «Il raccoglitore».

**Dopo la prima serata col raccoglitore: la carriera completa dei giocatori (deciso con Peppe
il 02/12/2026).** La condizione è soddisfatta dal 03/12/2026; resta da fare (al 15/12 nel codice
non c'è ancora `members/career/stats`). EA ha `members/career/stats?platform=…&clubId=…`, che proclubstracker non
passava: per ogni membro partite, gol, assist, MVP e media voto su tutta la piattaforma, non
solo con i Lentoni (provato il 02/12: risponde 200, voci `name, proPos, gamesPlayed, goals,
assists, manOfTheMatch, ratingAve, prevGoals, favoritePosition`). Da aggiungere al raccoglitore
e alla scheda del giocatore. Scartata invece `allTimeLeaderboard/search`: ha «punti» e
«divisione attuale», ma il 02/12 diceva 125 partite e 15 di playoff, i numeri del 22/10. EA
non la aggiorna.

Perché non si è fatto subito (detto a Peppe): ad agosto il requisito era non dipendere da un
dispositivo di casa, e fra le fonti raggiungibili dal cloud c'era solo proclubstracker. Il
rischio di dipendere da un sito terzo non è mai stato scritto, né preparata una riserva.

**Il tasto: installato, funziona da telefono e da PC (01/12/2026).** Dal 29/11 22:13 UTC la
fonte risponde 403 (`x-vercel-mitigated: deny`) a quasi tutti i giri da GitHub: il 30/11 sei
prove a mano su sei rifiutate, da sei indirizzi diversi, e un solo giro passato (12:31 UTC).
Aggirare il filtro (indirizzi, intestazioni da browser, giri lanciati da Chrome) è escluso.

Peppe l'ha installato il 30/11 e lo usa da tutti e due. La sera del 30/11 la fonte è passata
a quattro giri su GitHub (20:59, 22:20, 22:40, 23:49 UTC), il resto è entrato dal tasto:
alla mattina del 01/12 l'archivio aveva 565 partite (561 il 30/11), l'ultima alle 23:46 UTC.
L'icona sulla home che salva da sola non si può fare: la fonte blocca il CORS (README).
Superato: il gestore di proclubstracker ha detto no il 02/12, e l'automatico è tornato col
raccoglitore.

## Programmato per settembre

*Il passaggio a FC 27 è avvenuto il 18/09/2026; quello che segue è la storia della preparazione.*

Tutto quello che è stato rimandato ha lo stesso motivo: **serve un archivio più grande**.
Al 24/08 le partite archiviate erano 59 (erano 33 il 21/08), e a ~9 per sessione a
settembre saranno diverse centinaia. Queste cose oggi non si possono né costruire bene né testare davvero.

### 1. Selettore del titolo nella dashboard

**Il club passa a FC 27 il 18 settembre 2026**, non a ottobre come diceva questo appunto
fino al 25/08. È l'unica scadenza vera del progetto, e ora sono due settimane più vicina:
il task `lentoni-piano-settembre` scatta il 1° settembre, quindi restano **diciassette
giorni** per avere il selettore pronto.

Cosa cambia con FC 27, ed è il motivo per cui tutto questo lavoro su FC 26 vale la pena:
**l'archivio partirà completo dalla prima partita.** Le 35 partite perse per sempre e la
copertura al 63% sono difetti di un archivio nato in corsa, e non si ripeteranno.

**Il passaggio è stato provato il 25/08/2026**, su una copia usa e getta, simulando sia il
primo giorno con zero partite sia i giorni successivi con poche. Ha trovato due difetti
veri, entrambi corretti:

| Cosa si rompeva | Perché |
| --- | --- |
| la pagina usciva intestata **"Club"**, e "Club — Club Dashboard" nel titolo della scheda | il nome del club sta nel database, dove lo scrive il primo scaricamento riuscito: al primo giorno quella riga non esiste. Ora `club.json` porta un campo `nome` che fa da ripiego |
| l'avviso sulle esclusioni diventava un **falso allarme permanente** | le tre esclusioni di FC 26 non corrispondono a nessuna partita di FC 27: la riga avrebbe detto "0 su 3" per sempre, e un allarme che suona sempre insegna a non guardarlo |

Ha retto senza toccare niente: l'isolamento fra titoli, i ruoli, le serate, e la pagina con
zero partite in tutte le sue sezioni.

Ora il passaggio non è più un'ipotesi: `TestPassaggioDiTitolo` lo percorre da capo a fondo
ad ogni esecuzione dei test.

FC 27 arriva il 18/09/2026. Database e script sono già pronti a contenere più
titoli insieme (vedi `club.json`), e ogni query filtra per club attivo — verificato
iniettando un secondo club finto e controllando che i numeri non cambiassero.

**Costruito il 06/09/2026, scelta B fra due discusse con Peppe.** A: un'unica pagina con
tutti i titoli dentro e uno switch via JavaScript — scartata, avrebbe richiesto riscrivere
buona parte delle 4000 righe di `pagina.js` (oggi calcola tutto una volta sola su un unico
`DATA` caricato all'apertura) a due settimane dalla scadenza, e la pagina sarebbe cresciuta
per sempre a ogni titolo nuovo. B, quella fatta: **una pagina statica per titolo**, stesso
generatore, stesso identico codice — le sezioni restano uguali per costruzione, non da
verificare a parte.

Come funziona: `generate_dashboard.py` genera sempre `index.html` per il titolo `attivo`
di `club.json`, e in più una pagina per ognuno di quelli in `storico`, dentro
`archivio/<titolo-in-minuscolo>.html` (es. `archivio/fc-26.html`). Ogni pagina porta in
alto un menu a tendina (`#titoloSelect`) con tutti i titoli conosciuti e i link relativi
per passare dall'uno all'altro; se c'è un solo titolo — la situazione di oggi, `storico` è
ancora vuoto — il menu non compare affatto, e la pagina pubblicata non cambia di un byte
per questo. Coperto da due test nuovi in `TestPassaggioDiTitolo`: uno verifica che senza
`storico` il menu non ci sia, l'altro che i link tornino giusti in entrambe le direzioni
(la pagina attiva sta alla radice, quella archiviata una cartella sotto — un link relativo
scritto guardando un verso solo è il tipo di errore che si scopre solo cliccando).

`giro.sh` ora aggiunge anche `archivio/` al commit quando la pagina attiva pubblica
regolarmente (stessa condizione di `index.html`: se la pagina non si apre, niente di nuovo
viene pubblicato, archivio compreso).

**Provato con una simulazione il 06/09/2026** (non sui dati veri: il vero passaggio è
ancora il 18/09): copia del progetto, `club.json` con FC 26 spostato in `storico` e un FC
27 finto attivo (club_id inesistente, quindi 0 partite). `archivio/fc-26.html` è uscita
identica a un `index.html` normale, con tutti i 154 dati veri di FC 26 dentro e il menu che
riporta al titolo nuovo. La pagina del titolo nuovo, con zero partite, ha fatto emergere
un buco NON di questa funzione ma preesistente: `test_apertura.js` assume che ci sia
sempre almeno una riga in tabella (4 controlli su 17 falliscono su un club vuoto: colonna
Tecnica non cliccabile, intestazioni non ordinabili, `#serateFiltri` vuoto). Non è mai
successo perché non era mai stato generato un titolo a zero partite fino ad oggi — il test
Python `test_il_primo_giorno_senza_neanche_una_partita` copre lo stesso caso ma non lancia
i controlli js. Da sistemare **prima del 18/09 mattina**, quando la pagina di FC 27 uscirà
davvero vuota per qualche ora.

**Le due cose segnalate sopra, sistemate il 06/09/2026 su richiesta di Peppe:**

- `test_apertura.js` falliva 4 controlli su 17 su un titolo a zero partite (colonna
  Tecnica non cliccabile, tabella non riordinabile, `#serateFiltri`) perché quei controlli
  davano per scontato che ci fosse sempre almeno un giocatore o una serata. Non era un
  difetto della pagina — la rosa vuota, `#serateFiltri` rimosso quando non c'è niente da
  filtrare sono scelte grafiche già corrette, verificate a mano — era il test a non saperlo
  distinguere da un guasto vero. Ora salta quei controlli specifici quando l'archivio è
  davvero vuoto (con una riga esplicita "salto" invece di sparire in silenzio) e li fa
  girare normalmente appena c'è almeno un giocatore. Verificato che sappia ancora fallire:
  rotto apposta `tec-apri` sulla pagina reale, il controllo l'ha preso.
- **Correzione a un mio errore**: avevo detto a Peppe che `saluteArchivio` calcola le
  partite attese dal tempo trascorso da `dal` a oggi, e che quindi su un titolo chiuso il
  numero si sarebbe allontanato dalla realtà per sempre. Non è così — controllato il
  codice: `calcola_salute_archivio()` legge solo gli snapshot già in `club_stats_history`,
  e un titolo chiuso non ne riceve più (il fetch di `giro.sh` scarica solo il `club_id`
  segnato come `attivo`): i numeri restano fissi, non derivano. Il problema vero era un
  altro, e più sottile: la parte del riquadro sulle "ultime 48 ore" resta congelata
  all'ultimo valore prima della chiusura e dice comunque «se il numero non scende entro il
  prossimo aggiornamento, quelle partite sono perse» — un prossimo aggiornamento che per un
  titolo chiuso non arriverà mai. Corretto con un campo `titoloChiuso` che ogni pagina
  conosce di sé: se chiuso, il riquadro mostra solo i numeri definitivi (partite
  archiviate, attese, il divario storico) e toglie la parte sulle ultime 48 ore invece di
  lasciarla congelata. Coperto da un'asserzione nel test del punto sopra.

**Sistemato il 15/09/2026:** le pagine di `archivio/` non avevano ancora un controllo di
apertura proprio — solo `index.html` veniva passato a `test_apertura.js`/`test_tecnica.js`
dentro `giro.sh`, e `git add archivio` pubblicava il resto in blocco, legato solo
all'esito di `index.html`. Ora ogni pagina in `archivio/*.html` passa dagli stessi due
controlli per conto suo, indipendentemente da come va `index.html`: se una non si apre non
si pubblica (torna alla versione precedente se ce n'era una online, altrimenti resta
assente finché non ne esce una buona), le altre proseguono lo stesso, e il guasto finisce
nel campo `problema` del battito insieme al nome della pagina. Verificato a mano simulando
tre casi — pagina sana, pagina già pubblicata che si rompe, pagina nuova che nasce rotta —
e coperto da quattro test nuovi in `TestBattito`.

**Sistemato il 17/09/2026, un giorno prima della scadenza:** il 06/09 era stato corretto
solo `test_apertura.js` per il caso "titolo a zero partite", ma `giro.sh` blocca la
pubblicazione anche su `test_tecnica.js`, che sullo stesso caso falliva per davvero (non
un salto, un FAIL: "qualcuno ha davvero una forma recente da mescolare" e "il riquadro del
dettaglio esiste nella pagina" — a zero giocatori non esiste nessuna forma né nessuna riga
da aprire, non è un guasto). Scoperto rigenerando con codice di oggi una simulazione del
passaggio (non quella statica del 06/09, che è ferma da prima che esistesse il pagellone).
Senza questa correzione, la pagina di FC 27 a zero partite avrebbe segnato "problema:
pagina non apribile" nel battito per tutte le ore fino alla prima partita archiviata — un
falso allarme, non una perdita di dati, ma comunque il tipo di rumore che il punto 1 di
questo appunto voleva evitare. Stesso pattern del 06/09: salta i due controlli con una riga
esplicita quando `#rosterTable .player-link` è vuoto, li fa girare normalmente altrimenti.
Verificato su entrambi i casi: la pagina FC 27 simulata a zero partite passa con i salti,
`archivio/fc-26.html` (dati veri) passa identico a prima, `test_pipeline` resta 102/102.

**Fatto il 18/09/2026: il passaggio e' reale.** `club.json` porta ora FC 27 in `attivo`
(club_id `18510`, trovato cercando "Lentoni" su proclubstracker.com/search - piattaforma
`common-gen5` confermata, la stessa di FC 26) e FC 26 (`2703620`) in `storico`. Rigenerato
`index.html` (0 partite, come previsto: EA non ha ancora dati, li porta il prossimo giro di
`giro.sh`) e `archivio/fc-26.html` (180 partite intatte). `test_apertura.js` e
`test_tecnica.js` - gli unici due che `giro.sh` fa girare prima di pubblicare - passano
puliti su entrambe le pagine.

Prima del commit, il primo `git push` e' stato respinto: il locale era 22 commit indietro
(l'automazione aveva continuato a girare su FC 26 mentre si cercava il club_id). Sistemato
con `git reset --hard origin/main` e rifacendo l'intero passaggio (edit di `club.json`,
rigenerazione, test) sul `lentoni.db` aggiornato, invece di un merge sui file generati.

**Scoperto qui, non prima: `test_pipeline.py` non era pronto per il giorno dopo - sistemato
in giornata.** Girato subito dopo il cambio, segnava 4 falliti su 102 (prima erano 102/102).
Non era un difetto della pagina - `giro.sh` non fa girare `test_pipeline.py`, solo i due test
js sopra - e la causa era la stessa in tutti e quattro:

| Test | Perche' falliva |
| --- | --- |
| `test_la_dashboard_contiene_i_dati_essenziali`, `test_pagellone_fc26_compare_sulla_pagina_attiva` | giravano `generate_dashboard.py` su una copia di `lentoni.db` (dati FC 26, club `2703620`) ma leggevano il `club.json` vero, che ora ha FC 27 attivo: cercavano dati di un club che quella copia del database non contiene |
| `test_zero_titoli_archiviati_niente_selettore` | copiava il `club.json` vero aspettandosi `storico` vuoto ("oggi" nel suo commento - un oggi che non era piu' quello reale) |
| `test_il_selettore_elenca_tutti_i_titoli_con_i_link_giusti` | la sua `_prepara()` spostava l'`attivo` del `club.json` vero in `storico` e scriveva un FC 27 finto sopra - ma l'`attivo` vero era gia' FC 27, quindi si ritrovava due titoli "FC 27" nello stesso file |

Tutti e quattro presumevano di girare *prima* del passaggio reale, non dopo: `CLUB = 2703620`
e' scritto fisso in cima al file, e due test copiavano `club.json` invece di costruirsene uno
proprio. Corretto aggiungendo `--club-json` a `generate_dashboard.py` (un percorso esplicito
che scavalca la ricerca accanto allo script, pensato apposta per isolare i test) e usandolo
ovunque un test genera la pagina da una copia di `lentoni.db`. `_prepara()` e il test del
selettore a zero titoli ora costruiscono un `club.json` sintetico proprio
(`PRIMA_DEL_PASSAGGIO`, FC 26 attivo e storico vuoto) invece di leggere quello vero del
repository - cosi' restano corretti qualunque sia il titolo attivo davvero, oggi o fra un
anno al prossimo passaggio. Di nuovo 102/102.

Anche `test_ruoli.js` non aveva ricevuto la correzione "salta se l'archivio e' vuoto" che
`test_apertura.js` e `test_tecnica.js` avevano avuto il 06/09 e il 17/09: su `index.html` a
zero partite falliva 13 controlli in tutto (11 trovati subito su scheda osservatore, testa a
testa e "novita' dall'ultima serata"; altri 2 - dettaglio dell'efficienza tecnica e la
scheda di chi ha giocato ma non e' in rosa - scoperti solo dopo aver corretto i primi, oltre
lo schermo del terminale). Non blocca `giro.sh` (non ne fa parte), ma era la stessa rete di
sicurezza rimasta cieca proprio nei primi giorni di un titolo nuovo - il momento in cui serve
di piu'. Sistemato con lo stesso pattern gia' in uso in `test_apertura.js`/`test_tecnica.js`:
un controllo su quanti dati ci sono prima di ogni sezione, e un "salto" esplicito invece del
silenzio (o del crash, per "novita' dall'ultima serata") quando non ce n'e' abbastanza.
Verificato su entrambe le pagine: `index.html` (0 partite) e `archivio/fc-26.html` (180,
dati veri) passano puliti.

**La prima partita vera di FC 27 non compariva sull'app - trovata la causa, non indovinata.**
Peppe ha segnalato che proclubstracker.com registrava una partita giocata e l'app no.
Guardando i log della corsa di `giro.sh` su GitHub Actions (non tirando a indovinare) si
vedeva: `Scatto ignorato: EA dice 1 partite ma ne avevamo gia' viste 800` e
`Nuove partite inserite in questa run: 0`. La causa era in `ingest_club_info()`: il
`club_id` veniva letto per primo da `raw/club_search.json`, l'unico file di `raw/` sotto
controllo di versione - una fotografia presa a mano il 27/08/2026, per il club di FC 26
(`clubId: 2703620`), che non si aggiorna da sola. La risposta fresca del giro (`clubId:
18510`, quella vera) arrivava solo dopo, e la riga `club_id = club_id or as_int(...)` non
scavalca mai un valore gia' scritto. Risultato: la partita e le statistiche nuove venivano
etichettate con il club_id sbagliato (`2703620`), la guardia sugli scatti all'indietro le
scartava perche' sembravano un crollo da ~800 partite a 1, e la partita veniva saltata in
silenzio in `ingest_matches()` perche' non compariva fra i partecipanti di quel club_id nel
JSON della partita. Zero righe scritte, nessun errore in output: esattamente il tipo di
guasto silenzioso che questo progetto cerca di non lasciarsi sfuggire.

Corretto facendo decidere per primo `overall_stats.json`, che e' sempre la risposta fresca
alla chiamata fatta con il club_id di `club.json` (mai una fotografia vecchia): il suo
`clubId` diventa `club_id_atteso` e viene passato a `ingest_club_info()`, che ora scarta
`club_search.json` quando il suo `clubId` non coincide con quello atteso, invece di
fidarsene sempre. Aggiunto un test mirato in `test_pipeline.py`
(`test_club_search_di_un_altro_club_non_scavalca_quello_vero`, in `TestIngest`) che isola
`ingest_club_info()` con un `club_search` fermo su un club diverso e verifica che vinca
`club_id_atteso`, cosi' la prossima volta che un file statico di `raw/` invecchia rispetto a
un titolo nuovo il test lo dice subito invece di scoprirlo su una partita vera persa. 103/103.

**La soglia dei 30 partite escludeva l'intera rosa a inizio stagione, solo su FC 27
(19/09/2026).** `MIN_GAMES` in `generate_dashboard.py` decide chi compare in rosa,
classifiche, premi e Indice di Forza: era 30 per qualunque titolo, un numero sensato
quando l'archivio ha centinaia di partite a testa, com'e' FC 26. Su FC 27, appena
iniziato, tutti hanno al massimo 3-4 partite - la soglia avrebbe mostrato una rosa vuota,
non una rosa filtrata. Segnalato da Peppe, che ha anche chiarito subito il confine: vale
solo per FC 27, non per FC 26. Diventata una soglia per titolo (`MIN_GAMES_PER_TITOLO =
{"FC 27": 0}`, col vecchio `MIN_GAMES = 30` come default per tutti gli altri) invece di un
solo numero globale. Aggiornati anche i due punti di `README.md` e il commento in
`test_ruoli.js` che citavano "30" senza distinguere i titoli. Da togliere per FC 27 quando
anche li' l'archivio avra' abbastanza partite perche' la soglia torni a fare quello per cui
era nata - non e' stata tolta dal codice, solo azzerata per un titolo.

Aprire per la prima volta una rosa non filtrata su FC 27 ha fatto uscire allo scoperto due
guasti che la vecchia soglia teneva chiusi dentro un ramo di codice mai eseguito su un
campione cosi' piccolo:

- **`cliccare un'intestazione riordina la tabella` falliva per un pareggio, non per un
  guasto vero.** Il controllo in `test_apertura.js` confrontava solo il NOME in cima prima
  e dopo il clic. Con quattro giocatori a pari presenze (4 partite a testa) e un
  ordinamento stabile, il primo della lista puo' restare lo stesso pur avendo ordinato
  correttamente. Corretto leggendo l'intera colonna Presenze dopo il clic e verificando che
  sia non-crescente (e non-decrescente dopo il secondo clic) - un riferimento indipendente
  dal nome che capita in cima, non piu' sensibile ai pareggi. Verificato che sappia ancora
  fallire: staccato apposta l'ascoltatore del clic (lo stesso guasto del 01/09/2026, vedi
  sotto), il controllo e' tornato rosso, poi ripristinato.

- **`tentativiDiCarriera()` stimava zero tentativi per chi ha lo 0% su tiro, passaggi o
  contrasti - anche se ne aveva fatti davvero.** EA non manda i tentativi grezzi di
  carriera per il club, solo i realizzati e la percentuale: la stima li ricava invertendo
  la percentuale (`realizzati / (percentuale/100)`), e a 0% realizzati e percentuale
  coincidono a zero. La stima non puo' distinguere "zero tentativi davvero" da "alcuni
  tentativi, tutti falliti" - un limite della formula, non un errore di battitura. Con la
  rosa aperta su un campione di 1-4 partite, quel 0% netto e' comune (bastano uno o due
  tiri sbagliati); prima non si vedeva mai perche' con centinaia di partite a testa nessuno
  arriva davvero a 0%. L'effetto: la colonna Tecnica smorzava del tutto quella voce verso la
  media di reparto, mentre il dettaglio - che usa i tentativi VERI della finestra recente,
  contati dalle partite archiviate - ne mostrava di piu' della carriera stimata, violando
  l'ovvio "la finestra e' un sottoinsieme della carriera" e facendo fallire `test_tecnica.js`
  (`ogni lato porta i propri tentativi...`). Corretto vincolando la stima al basso con i
  tentativi veri della finestra, quando ce ne sono: `carTent = max(stima, tentativi della
  finestra)`. Calcolato una sola volta e riusato sia per la colonna sia per il dettaglio
  (prima erano due chiamate separate alla stessa funzione): altrimenti sarebbero tornati a
  scucirsi, lo stesso guasto del 31/08/2026 in una forma nuova. 103/103, tutti i controlli
  `node` verdi su `index.html` e su `archivio/fc-26.html`.

**Un `dict.get(chiave, default)` non protegge da un JSON `null` esplicito - e per due
giorni ha bloccato in silenzio ogni partita nuova, comprese tutte quelle del 21/09/2026
(21-22/09/2026).** Peppe ha chiesto "le partite di ieri non le hai prese?" e il battito
(`stato.json`) confermava: `ingest fallito`, in corso da `2026-09-20T22:07:45Z`, 107 giri
di fila. `giro.sh` inghiotte l'errore di `ingest.py` ("ingest fallito, salto") e scrive
comunque battito ok con la nota - il giro non si ferma, salta soltanto il salvataggio, ogni
venti minuti, senza che nulla lo segnali finche' qualcuno non nota i dati mancanti da solo.

La causa, trovata leggendo il traceback vero di un'esecuzione GitHub Actions
(`AttributeError: 'NoneType' object has no attribute 'get'`, `ingest.py` riga 601): in
`ingest_matches()`, `opp.get("details", {}).get("name")` sembra al sicuro, ma il default
di `.get()` scatta solo quando la CHIAVE manca, non quando e' presente e vale JSON `null`.
Verificato contro il dato vero (non solo teorizzato): interrogata via browser l'API di
proclubstracker.com che `giro.sh` stesso chiama, trovata la partita `9920125220496` contro
il club avversario `290802` con `"details": null` esplicito nel JSON - non assente, proprio
`null`. Su quella partita `opp.get("details", {})` restituisce `None`, non `{}`, e la riga
successiva va in crash.

Corretto con `opp.get("details") or {}`, che copre sia la chiave assente sia il `null`
esplicito. Rafforzata per lo stesso motivo anche la riga precedente,
`clubs.get(opp_id, {})` → `clubs.get(opp_id) or {}`: stesso schema di bug, stessa funzione,
non ancora visto scattare ma a costo zero da chiudere insieme. Aggiunto un test mirato in
`test_pipeline.py` (`test_avversario_con_details_null_non_manda_in_crash_ingest`, in
`TestIngest`) che costruisce una partita sintetica con l'avversario a `details: null` e
verifica che l'ingest la salvi comunque, con `opponent_name` a `None` invece di andare in
crash - cosi' la prossima volta che EA manda un `null` al posto di ometterlo il test lo dice
subito invece di scoprirlo da un buco di due giorni nei dati. 104/104, tutti i controlli
`node` verdi su `index.html` e su `archivio/fc-26.html`.

**Restyling grafico completo, dal giallorosso a un tema grafite (24/09/2026).** Richiesta
di Peppe: il giallorosso era stato scelto perche' l'anno scorso erano la Roma, ma quest'anno
cambiano identita' ogni stagione - tenerlo avrebbe voluto dire sembrare sempre una squadra
vera, per caso. Mostrate tre direzioni (Blu Notte, Viola Elettrico, Grafite Minimal) sugli
stessi componenti veri della pagina, tenendo IDENTICI vittoria/pareggio/sconfitta e l'oro
dei piazzamenti in tutte e tre - quelli sono leggibilita' dei dati, non identita' visiva, e
non erano in discussione. Scelta: Grafite Minimal (`--bg:#161616`, `--accent:#2dd4bf`).

Il colore non stava tutto in `:root`: un audit completo ha trovato 35 tinte scritte a mano
in `stile.css` e 17 in `pagina.js`, oltre alle sei variabili principali. Tre categorie:

1. **Duplicati del vecchio brand fuori da `:root`** - la tinta di sfondo di `#topNav`, lo
   sfondo del badge "attaccante", il bordo dei giorni con partite nel calendario, i due
   grafici Chart.js, e l'intera scheda da condividere (`drawCard()` in `pagina.js`, tredici
   colori scritti a mano su un `<canvas>`, che non legge `var(...)`) ripetevano rosso e oro
   come tripletta rgb o hex invece di leggerli da `:root`. Un `<canvas>` non puo' leggere una
   variabile CSS da solo, quindi ora la legge lui: `cssVar(nome, ripiego)` in `pagina.js`
   interroga `getComputedStyle` una volta per disegno. Aggiunte anche `--accent-rgb`,
   `--accent-2-rgb`, `--accent-dark`, `--bg-rgb`: senza, un gradiente o una `rgba()` di
   sfondo avrebbero comunque richiesto di scrivere il colore una seconda volta a mano. La
   prossima volta che il tema cambia, tocca solo `:root`.

2. **Due badge di ruolo che collidevano col nuovo accento.** Il difensore aveva un
   verde-teal (`#5fd6b0`) che col nuovo `--accent` teal (`#2dd4bf`) sarebbe diventato quasi
   lo stesso colore di "questo e' cliccabile" - spostato su un indaco (`#8f7de0`), libero
   nella tavolozza dei ruoli. Il portiere prendeva il colore da `var(--accent-2)`: con
   `--accent-2` diventato anch'esso un teal chiaro, avrebbe preso lo stesso problema.
   Sganciato dal tema con un oro fisso suo (`#f2c14e`), perche' l'identita' di un ruolo non
   dovrebbe dipendere da quale tema e' attivo in quel momento - era un accoppiamento
   nascosto, non solo un colore da cambiare.

3. **Otto punti dove `var(--accent)` significava "rosso di allarme", non "colore del
   marchio".** Residui di quando l'accento ERA rosso: l'avversario piu' forte di noi, la
   percentuale di archivio sotto soglia, le partite delle ultime 48 ore non ancora salvate,
   una variazione di skill rating in calo, l'esito "S" di una partita. Lasciati su
   `var(--accent)` sarebbero diventati teal - un peggioramento travestito da niente di
   che. Reindirizzati tutti su `var(--loss)`, il rosso "cattiva notizia" gia' usato ovunque
   nel resto della pagina (badge L, trend-down) e che questo restyling non tocca. Trovati
   due gialli scritti a parte (`#facc15`) per lo stesso significato di `var(--tie)` gia'
   presente nel tema: consolidati sullo stesso.

Verificato guardando la pagina vera, non fidandosi dei soli test: un server locale sul PC
di Peppe (`python3 -m http.server`, dato che un file `file://` aperto dal browser reale
via Claude in Chrome non trova un servizio sulla porta della VM di `device_bash` - sono due
"localhost" diversi) e uno stub di Chart.js per una copia di verifica in locale (il sandbox
cloud non raggiunge cdnjs.cloudflare.com, la CDN vera invece funziona sul sito pubblicato).
Controllati stemma, badge di ruolo, formazione, tabella confronto, e la scheda da
condividere. 104/104 (l'unico rosso, `test_la_guardia_regge_a_una_riga_ricostruita`, e'
scollegato: il `raw_json` del club FC 26 e' uscito dalla finestra delle ultime 15 partite
tenute da `potatura.py`, normale a sei giorni dal passaggio a FC 27 - vedi "Verifiche ancora aperte"),
tutti i controlli `node` verdi su `index.html` e su `archivio/fc-26.html`.

**La carriera di un giocatore ora toglie anche lei le partite scartate (24/09/2026).**
Segnalato da Peppe: su Pesix_97, "Indice di Forza" diceva 17 partite e "Giocatori" ne
diceva 18 - stesso giocatore, stessa serata. La causa era gia' nota (vedi il voto
sentinella, sopra in questa sezione, e le esclusioni a mano in `TestEsclusioni`): quando
una riga viene scartata da `matchPlayers` (voto 3.0 di EA per un voto mai registrato,
o un'esclusione a mano per CPU-al-posto-del-disconnesso), tutto cio' che parte
dall'archivio delle partite smette di contarla. Ma il contatore di carriera che arriva
gia' pronto da EA (`member_stats_history.games_played`, `.rating_ave`) non lo sa, e
continuava a contare 18.

Non e' un numero nostro da correggere alla fonte - e' quello che manda EA. Quello che si
puo' fare, e ora si fa in `generate_dashboard.py`: ogni riga scartata (a mano o per
sentinella) viene accumulata per giocatore mentre si costruisce `matchPlayers`, e subito
dopo sottratta dal contatore EA del roster - `games_played` -1 per riga, media voto
ricalcolata togliendo il suo contributo dalla somma, gol/assist/MOTM/rossi sottratti
anche loro (quasi sempre zero, ma il CPU al posto di un disconnesso puo' segnare). Vale
solo per le partite che abbiamo in archivio: un buco di FC 26 mai archiviato (35 partite,
vedi "salute archivio") resta scoperto come prima, non e' un peggioramento.

Verificato con un riferimento indipendente, non con l'output del codice sotto esame:
`test_la_carriera_toglie_le_stesse_partite_dellarchivio` in `TestEsclusioni` rifa' il
conteggio delle righe scartate con una query SQL propria (non con `tolte`/`tolte_voto`
del codice) e ricalcola a mano il voto medio atteso per chi ha solo scarti sentinella.
Fatto fallire apposta disattivando la correzione, per essere sicuri che sappia
accorgersene. Su Pesix_97 in FC 27: 18 -> 17 partite, media voto 7.20 -> 7.45 (quel 3.0
pesava per un diciottesimo della media, non poco quando le partite sono ancora poche).
105/105, README aggiornato al nuovo conteggio.

### 2. Pesi specifici per reparto nell'Indice di Forza

**Fatto il 27/10/2026, in una forma diversa da quella decisa qui sotto.** Al posto delle reti
inviolate individuali i difensori hanno i **gol subiti ogni 90' in campo** (25 / 40 / 5 / 30):
misurando, la rete inviolata di EA coincide con quella della squadra nel 98% delle righe, e un
sì/no premia anche chi esce prima della fine. Il perché e le misure stanno nel README, «Gol
subiti dei difensori». Il testo qui sotto descrive la decisione del 06/09.

Oggi il confronto tra pari ruolo corregge la **classifica**, non il **criterio**: un
difensore è ancora valutato per il 30% su gol e assist, solo rispetto ad altri difensori.

Un indice davvero fedele al ruolo peserebbe contrasti e clean sheet per chi sta dietro,
passaggi e assist per chi costruisce, precisione sotto porta per chi finalizza. Era stato
proposto e volutamente rimandato: tarare un algoritmo nuovo su poche decine di partite
non ha senso. Vedi anche il punto 5, che lo dimostra con i numeri.
Con qualche centinaio si potrà capire se i pesi alternativi producono classifiche sensate
o solo diverse.

**Decisione presa (06/09/2026): i clean sheet individuali per i difensori si aggiungono al
passaggio a FC 27**, non prima. Motivo verificato sul database quel giorno, non solo
sentito: le prestazioni contate come DIFENSORI erano 29 in tutto l'archivio (il reparto
è già sotto la soglia di 100 partite che la dashboard usa per dire "indice non
attendibile"), e di quelle 29 solo 9 avevano `goals_conceded` valorizzato — il 31%,
spalmate su 8 giocatori diversi, nessuno oltre 4 letture valide. Un peso costruito su
numeri così pochi sarebbe stato lo stesso errore del laboratorio del 25/08: corretto per
costruzione, incapace di dire qualcosa. Con FC 27 l'archivio riparte completo e cresce più
in fretta (vedi punto 1): quando avrà abbastanza partite, i pesi dell'efficienza tecnica
per i DIFENSORI diventano

    passaggi 25%  ·  contrasti 40%  ·  tiro 5%  ·  reti inviolate (clean sheet) 30%

al posto degli attuali 40% / 50% / 10% (vedi `PESI_TECNICA_PER_REPARTO` in
`modello/pagina.js`). "Reti inviolate" per il singolo va misurata da `goals_conceded`
per prestazione (== 0), non dal campo `cleansheetsdef` di EA: quello resta sempre a zero
(vedi "Cose imparate"). Gli altri reparti non cambiano.

### 3. Riprendere la sezione "Analisi serate"

Era stata costruita e poi rimossa il 21/08 perché il campione era troppo piccolo — sette
sessioni. Il codice è recuperabile dalla cronologia: **commit `7010b50`**.

Conteneva il rendimento in base a quante partite si erano già giocate quella sera (i dati
suggerivano 1.50 punti nelle prime tre contro 0.67 dalla quinta in poi) e le coppie di
giocatori in campo. Il difetto era evidente: quattro coppie di FFLI_Adriano avevano numeri
identici, perché erano semplicemente le stesse dieci partite viste da angoli diversi.

### 4. Idee proposte e mai realizzate

**Riepilogo dell'ultima serata: realizzato.** È la sezione «Novità dall'ultima serata»
(`#novita`, `renderNews()` in `pagina.js`), seconda in pagina: confronta l'ultima serata con
la penultima. Vedi README, «Novità dall'ultima serata». Trovato falso nella rilettura del
22/10/2026: l'appunto lo dava ancora per mai fatto.

**Traguardi**: i badge a soglia fissa esistono già (`getAchievements()` e `ACHIEVEMENT_TIERS`
in `pagina.js`, scheda giocatore: presenze, gol, assist, MOTM, percentuali, clean sheet).
Resta da fare solo la parte «chi sta per tagliare una cifra tonda», cioè l'avvicinamento alla
soglia.

### 5. Ripesare l'Indice di Forza sull'affidabilità misurata

Misurato il 24/08/2026 su 59 partite. Per ogni metrica ho confrontato la prima metà
dell'archivio con la seconda: se una misura dice qualcosa di vero, chi era sopra la media
prima dovrebbe esserlo anche dopo.

```
gol + assist            +0.63     l'unica cosa che persiste
scarto vs compagni      +0.19     debole, ma il doppio del voto grezzo
media voto              +0.07     praticamente rumore
premio migliore         +0.08     rumore
```

**L'indice dà il 50% del peso alla metrica meno stabile (media voto) e il 20% alla più
stabile (gol+assist).** È pesato quasi al contrario, e nessuno se n'era accorto perché quei
pesi sembrano ragionevoli a chiunque li legga. Il 24/08 il MOTM è sceso dal 15% al 5% e i
dieci punti sono andati proprio alla media voto: era la scelta del club, fatta sapendo che
va nella direzione opposta a questa (vedi sotto, "Cosa si è misurato provando a tarare").

C'è anche un vizio strutturale: il voto di EA **già contiene** gol, assist e premi, quindi
sommarli come voci separate li conta due o tre volte.

Come rifarlo:

- pesare le metriche in base alla stabilità **misurata**, non stimata a sentimento;
- sostituire la media voto con lo **scarto rispetto ai compagni della stessa partita**, che
  cancella forza dell'avversario, andamento della squadra e stanchezza della serata — è la
  ragione per cui la sua affidabilità è il doppio di quella del voto grezzo;
- non sommare metriche correlate fra loro;
- mostrare l'affidabilità accanto al punteggio e **rimisurarla ogni mese**, lasciando che
  siano i dati a decidere i pesi.

Perché è rimandato e non fatto subito: con 59 partite e dieci giocatori, l'incertezza su
quelle correlazioni è di circa ±0.33. Il +0.63 è indicativo, non provato. In più, fra le
due metà il club ha cambiato modulo di continuo, e la prima metà è antecedente alla
pulizia di ruoli ed esclusioni: è la parte più sporca dell'archivio.

**La cosa da rifare a settembre non è l'indice: è la misura.** Lo script che l'ha prodotta
va rieseguito quando le partite saranno il doppio, e solo allora i pesi vanno riscritti.

**Rimisurato il 02/09/2026, come previsto: 124 partite utilizzabili su 125, 11 giocatori.**

```
gol + assist            +0.93     era +0.63
scarto vs compagni      +0.87     era +0.19
media voto              +0.86     era +0.07 (rumore)
premio migliore         +0.82     era +0.08 (rumore)
```

Il distacco netto di agosto è sparito: tutte e quattro sono ora vicine, dentro lo stesso
margine di incertezza dichiarato (±0.33 con una decina di giocatori) — non distinguibili
statisticamente fra loro. Non basta per ripesare l'indice verso una in particolare.

Il salto più sospetto è quello del premio migliore: da +0.08 (rumore puro) a +0.82. Può
essere il segnale vero che emerge con più dati, o un artefatto di come si sono divise le
due metà stavolta. Non c'è modo di distinguerlo da qui.

**Deciso insieme il 02/09/2026: non si ripesa ora.** Si aspetta ancora un pezzo di
archivio per vedere se questo quadro tiene. Attenzione però al conflitto con la scadenza
qui sopra: l'archivio di FC 26 si chiude il 18/09 e con FC 27 si riparte da zero — se si
aspetta troppo, questa misura non si potrà più rifare su questo titolo. Va tenuto d'occhio
il ritmo delle partite fra ora e il 18/09 per capire se resta tempo per un secondo giro.

**Va fatto entro il 18 settembre**, perché lì l'archivio di FC 26 si chiude e non crescerà
più. Misurato il 25/08: 8,6 partite al giorno nell'ultima settimana, quindi si chiuderà fra
le 144 e le 275 partite a seconda del ritmo. È anche l'ultima occasione per rifare la
misura su questo titolo: da FC 27 si riparte da zero, e i pesi tarati qui saranno l'unica
eredità utile.
Con 59 partite nessun indice regge davvero, incluso quello che proporrei io.

**Rimisurato il 27/10/2026 su FC 27, con `affidabilita.py --completa`: 158 partite
utilizzabili su 162, 14 giocatori.** Due cose nuove rispetto alle misure di agosto e
settembre: ci sono anche l'efficienza tecnica e i suoi pezzi, e c'è la divisione
**pari/dispari** (partite alternate, quindi senza i cambi di modulo e di rosa nel tempo),
con un intervallo al 90% ricampionando i giocatori.

```
                            1a/2a meta  pari/disp   90% pari/disp      FC 26 pari/disp
gol + assist a partita        +0.71      +0.88     +0.79 .. +0.96        +0.91
media voto                    +0.67      +0.73     +0.47 .. +0.88        +0.79
scarto voto vs compagni       +0.57      +0.56     +0.15 .. +0.82        +0.79
% migliore in campo           +0.34      +0.50     +0.07 .. +0.89        +0.67
efficienza tecnica            +0.57      +0.41     -0.10 .. +0.77        +0.75
  passaggi riusciti %         +0.86      +0.69     +0.24 .. +0.91        +0.21
  contrasti riusciti %        +0.91      +0.94     +0.85 .. +0.98        +0.93
  tiri trasformati %          -0.21      -0.20     -0.66 .. +0.64        +0.56
  gol subiti ogni 90'         -0.46      -0.48     -0.77 .. +0.16        -0.09
```

Cosa dicono, letti con l'intervallo accanto:

- **gol + assist è la voce più solida**, in entrambi i titoli e in entrambe le divisioni: è
  l'unica con l'intervallo tutto sopra +0.79. Oggi pesa il 30%, meno della media voto (35%).
- **media voto** regge (+0.73), e lo **scarto vs compagni** non fa meglio di lei: l'idea di agosto
  di sostituire l'una con l'altro non trova conferma su FC 27.
- **l'efficienza tecnica su FC 27 è la voce meno stabile dell'indice** (+0.41, intervallo che
  tocca lo zero), mentre su FC 26 reggeva (+0.75). Il motivo si vede nei pezzi: i **contrasti**
  sono la cosa più stabile di tutta la tabella (+0.94), i **tiri trasformati** su FC 27 sono
  rumore puro (−0.20) — e il tiro pesa il 45% della tecnica degli attaccanti e il 40% di
  esterni e trequartista.
- **i gol subiti ogni 90' non si confermano** (−0.48, su FC 26 −0.09): non sono una
  caratteristica del giocatore che si ripete. È quello che la misura del 27/10 sulle reti
  inviolate lasciava prevedere: un dato di squadra si ridistribuisce fra chi gioca. Sono
  entrati nei pesi dei difensori per scelta del club, sapendolo.

**Nessun peso è stato cambiato.** Le leve che i numeri indicano: alzare gol+assist rispetto
alla media voto, e abbassare il tiro dentro la tecnica di attaccanti, esterni e
trequartista. Con 14 giocatori l'intervallo resta largo: una riga che cambia segno fra due
titoli (tiri, passaggi) non va presa come verità, solo come segnale da rimisurare.

**Simulato lo stesso giorno, sulla classifica generale (finestra 30, forma al 50%):**

| Variante | Pesi | Effetto |
| --- | --- | --- |
| B | gol+assist 35, media voto 30 | primi cinque identici; scambi solo fra vicini a pochi decimi; tutti scendono di 1–2 punti |
| C | tiro più basso: attaccanti 55/15/30, esterni 45/25/30, centrocampisti 45/35/20, trequartista 60/10/30 | primi cinque identici; domenicocasaburi dall'11° al 9° |
| D | B e C insieme | come B, più lo spostamento di C |

Le voci vanno insieme (chi fa più gol+assist ha anche la media voto più alta), quindi
spostare peso fra loro cambia poco l'ordine. **Deciso con Peppe il 27/10/2026: i pesi restano
come sono.**

**DA RIFARE IL 27/11/2026 (o alla prima conversazione dopo):** rieseguire
`python3 affidabilita.py --completa` su FC 27 e confrontare con la tabella qui sopra. Le
domande da fare ai numeri nuovi:

- **i tiri trasformati** sono ancora rumore (oggi −0.20)? Se sì anche con un mese di partite
  in più, la variante C ha una base vera e va riproposta;
- **gol + assist** resta la voce più stabile, sopra la media voto?
- **i gol subiti ogni 90'** dei difensori si confermano o restano negativi (oggi −0.48)?
- l'**efficienza tecnica** nel suo insieme risale (oggi +0.41)?

Poi rifare la simulazione delle varianti: cambiare i pesi ha senso solo se sposta qualcuno in
alto in classifica, non per scambiare vicini a pochi decimi.

### Cosa si è misurato provando a tarare (24/08/2026)

Prima di toccare i pesi sono state confrontate quattro tarature: quelle attuali, una pesata
sull'affidabilità, una sul legame con la vittoria, e la stessa senza le voci circolari.

| | si conferma nel tempo | sale nelle vittorie |
| --- | --- | --- |
| efficienza tecnica | **+0.71** | +0.44 |
| gol + assist | **+0.63** | +0.47 |
| % vittorie | +0.17 | — |
| MOTM | +0.08 | +0.79 |
| media voto | +0.07 | +0.58 |

Tre cose ne sono uscite, e vanno tenute a mente prima di riprovare:

1. **Le voci si somigliano troppo.** Media voto, gol+assist, MOTM e % vittorie sono
   correlate fra loro da +0.49 a +0.84: spostare peso dall'una all'altra non cambia la
   classifica. L'unica voce indipendente è l'efficienza tecnica — che però è correlata
   **negativamente** con le vittorie (−0.39). Capire cosa misuri davvero viene prima di
   darle peso.
2. **Nessuna taratura è più riproducibile delle altre.** Su 400 divisioni casuali
   dell'archivio, i pesi attuali danno +0.72 e le alternative +0.67/+0.68. La taratura
   "migliore" batte quella in uso in 4 divisioni su 400.
3. **Una sola divisione a metà inganna.** Con la divisione cronologica le alternative
   sembravano nettamente meglio (+0.48 contro +0.21). Era una divisione fortunata, e per
   giunta confusa dal fatto che fra le due metà il club ha cambiato modulo.

### Il testa a testa ora spiega il distacco (24/08/2026)

Il vecchio confronto mostrava un grafico a barre con gol e assist come **totali di carriera**
accanto a delle percentuali: con 541 partite contro 96, il più anziano vinceva sempre anche
rendendo meno. È stato sostituito dalla scomposizione del distacco nell'Indice di Forza.

**Il punto di vista è il giocatore scelto a sinistra**, non chi sta più in alto in
classifica. Verde e barra a sinistra quando è lui in vantaggio in quella voce, rosso e barra
a destra quando è in svantaggio. Scambiando i due menu i colori si invertono, ed è
voluto: ancorare il colore a chi sta primo obbligava a ricordarsi ogni volta quale dei due
fosse, e rendeva il grafico inutile.

Tre cose da non rompere:

- **Le voci devono sommare al distacco.** È la promessa scritta nella sezione, ed è
  verificata su tutte le coppie da `test_ruoli.js`, leggendo i numeri *stampati* e non
  ricalcolandoli: un difetto può stare nel modo in cui vengono mostrati (per esempio il
  segno dei cartellini) e un controllo che rifà il conto per conto suo non se ne accorge.
- **I valori grezzi mostrati sono mescolati come il punteggio.** Mostrare la media di
  carriera accanto a un punteggio che contiene anche la forma produceva righe assurde tipo
  «+13.4 punti, 7.10 contro 7.10». Funziona perché la normalizzazione è lineare: mescolare
  i valori grezzi dà lo stesso risultato che mescolare i normalizzati.
- **I tre pezzi dell'efficienza tecnica si attribuiscono ripartendo il totale ottenuto**,
  in proporzione a quanto ciascuno contribuisce alla differenza. Dividere invece per
  l'ampiezza della scala sembra più diretto e **non torna in 21 coppie su 66**: la parte
  storica e quella di forma si normalizzano su intervalli che non coincidono, e chi esce
  dai bordi viene schiacciato.

Allargare le scale per comprendere anche i valori di forma è stato **provato e scartato**:
risolverebbe lo schiacciamento (nella vista predefinita nessuno cambia posizione, scarto
massimo 1,7 punti) ma richiede di cambiare anche la normalizzazione dello storico, che oggi
usa un intervallo calcolato per conto suo. Farne metà è peggio di non farne: le due metà
dell'indice finirebbero su scale diverse. Se un giorno si riprende, vanno cambiate insieme.

**Aggiunta una riga di sola carriera sotto ogni voce (08/09/2026).** Peppe ha notato che la
scheda di un giocatore (media di carriera pura) e il testa a testa (mescolata con la forma)
mostrano due numeri diversi per la stessa voce — su Bagherese_95, 7,4 contro 7,55 — e ha
chiesto perché il testa a testa non usa semplicemente la carriera, dato che la forma si vede
già nell'Indice. La regola tre righe sopra spiega perché non si può fare così com'era
chiesto: i punti restano per forza mescolati (spiegano il distacco vero in classifica), e se
i valori sotto tornassero di sola carriera si ricreerebbe esattamente la riga assurda già
scartata il 24/08 — con Bagherese_95 contro domenicocasaburi capita davvero: stessa media di
carriera (7,40 e 7,40) ma +0,5 punti, perché il vantaggio è tutto nella forma recente.

Invece di cambiare il numero, sotto ogni voce compare ora una seconda riga più piccola "di
sola carriera" — SOLO quando differisce da quella mescolata (stessi valori formattati =
riga nascosta, per non ripetere due volte lo stesso numero quando nessuno dei due ha
abbastanza partite recenti). Risponde alla domanda senza rompere la promessa che i punti
sommino al distacco. Il dato viene da un nuovo campo `grezziCarriera` su ogni punteggio di
`computeBlendedScores`, mai mescolato con la forma.

### La percentuale di contrasti misura in parte la selettività (24/08/2026)

Chi tenta più contrasti ha la percentuale più bassa: **correlazione −0,78**. Non è un caso —
se tenti solo i duelli facili li vinci quasi sempre.

| | % vinti | tentati a partita | vinti a partita |
| --- | --- | --- | --- |
| Smilzo_87 | 9% | 12,9 | 1,16 |
| ktm-008 | 9% | 12,6 | 1,13 |
| gio05596 | 58% | 1,8 | 1,02 |
| Pesix_97 | 42% | 1,3 | 0,56 |

Il 9% di ktm è calcolato su 5233 contrasti, il 42% di Pesix su 502: il dato di ktm è dieci
volte meglio sostenuto, e in contrasti vinti a partita ne fa il doppio.

**Le altre due voci non hanno questo vizio**: tiri +0,36 e passaggi +0,44, cioè chi ne fa di
più ha percentuali migliori. Il difetto è solo nei contrasti.

Sostituire la percentuale con i **contrasti vinti a partita** è stato proposto e **scartato
dal club**: la voce si chiama efficienza e deve restare efficienza, chi tenta tanto e
sbaglia tanto va penalizzato lo stesso. I contrasti sono invece scesi dal 20% al **10%**
dentro l'efficienza tecnica. La classifica generale è identica con i contrasti al 20, 15,
10 o 5 per cento: cambia solo il valore della voce, non le posizioni.

**Il dribbling non è disponibile.** Verificato su colonne del database, campi EA per
giocatore/partita e campi di carriera: non esiste. L'unica traccia è
`match_event_aggregate_0`, 146 codici numerici non documentati; nessuno di essi coincide
con un valore noto (gol, tiri, passaggi, contrasti), quindi non è decodificabile senza
inventare.

## Il laboratorio: costruito, misurato e rimosso (25/08/2026)

Era una sezione sperimentale con quattro modi diversi di fare la stessa classifica, per
decidere con i numeri davanti quali tenere. **È stata tolta lo stesso giorno**, su richiesta
del club: con 69 partite le prove erano troppo povere di dati per significare qualcosa.

La decisione è coerente con quello che le prove stesse dicevano — vedi l'ultima riga della
tabella. Il codice è nella storia di git; qui restano le misure, che valgono comunque e
vanno rilette quando l'archivio sarà molto più grande.

Cosa hanno detto le prove su 69 partite:

| Prova | Esito |
| --- | --- |
| **Minuti giocati davvero** | **non sposta nessuno.** Scartare le prestazioni sotto i 5 minuti e rapportare gol e assist al tempo in campo cambia i punteggi di poco e le posizioni di zero. Si può buttare |
| **Scarto rispetto ai compagni** | cambia 4 posizioni su 11 |
| **Scala a percentili** | cambia 6 posizioni su 11 |
| **Fasce di incertezza** | **33 coppie su 55 hanno forchette che si sovrappongono** |

L'ultima riga è la più importante e non è una variante della classifica: è una lettura di
quella che c'è già. Rifacendola 500 volte su campioni diversi delle stesse partite, dal
secondo al settimo posto non c'è **nessuna differenza misurabile**. Regge il primo posto, e
regge lo stacco fra il gruppo di testa e quello di coda.

**Le fasce: perché non sono in dashboard.** Misurato il 25/08 quanto si stringono al
crescere dell'archivio, ricampionando: 4,8 posti di larghezza media a 20 partite, 3,9 a 50,
3,7 a 69, con le coppie indistinguibili scese dal 78% al 48%. Estrapolando servirebbero
**circa 280 partite** perché quasi ogni posizione sia distinguibile dalla successiva.

Una frase fissa del tipo "fra il 2° e il 7° posto le differenze non sono misurabili"
sarebbe quindi vera oggi e falsa fra due mesi — cioè esattamente il difetto degli appunti.
Se un giorno si rimette, il numero va **calcolato**, così sparisce da solo quando smette di
valere. Ma non ne vale il prezzo: un ricampionamento a ogni caricamento di pagina per una
riga destinata a spegnersi.

**Le tre cose da ricordare quando si riproverà:**

1. i minuti giocati non contano — è già misurato, non serve rifarlo;
2. se l'obiettivo è una classifica *fra compagni*, le fasce sono la risposta più onesta, ma
   hanno senso solo quando saranno abbastanza strette da separare qualcuno;
3. prima di toccare i pesi va rifatta la misura di affidabilità (punto 5 qui sopra).

E la lezione che vale al di là di questo caso: **una misura può essere corretta e lo stesso
inutile**. Le quattro prove erano giuste, i controlli passavano, il calcolo era esatto — ma
non c'erano abbastanza partite perché dicessero qualcosa. Prima di costruire uno strumento
di analisi conviene chiedersi se i dati bastano a farlo parlare.

## Fuori stagione: lo apre e lo chiude Peppe (02/12/2026)

Finiti i playoff il 01/12, Peppe ha chiesto di non contare le partite fino alla ripartenza
della stagione: «una volta finiti i playoff io te lo dico, e il giorno in cui ricomincia la
stagione te lo ridico». In roles.json, `fuori_stagione`, il periodo va dal 2026-12-01T22:20Z (dopo l'ultima di playoff)
al 2026-12-03T00:00Z: **chiuso da Peppe il 04/12**, modificando il file dal sito di GitHub
(`d3b845f`). Fuori stagione restano le 3 partite di campionato del 01/12 dopo i playoff; la
prima che conta di nuovo è del 03/12 alle 23:13 UTC. Al prossimo periodo `al` si scrive con
l'ora della prima partita che conta.

Da ricordare: il sito di GitHub non valida `roles.json`. Il primo salvataggio del 04/12 aveva
rotto il JSON (`"al": "al": …`), corretto un minuto dopo (`f1454c0`). Dopo una modifica fatta
lì conviene guardare che il workflow sia finito bene.
Vedi README, «Partite fuori stagione».

Lo skill rating non si corregge: è un numero di EA e non sappiamo ricalcolarlo. Il 02/12
Peppe ha chiesto di escludere dal record «Skill rating più alto» le letture fatte fuori
stagione: fatto lo stesso giorno. Il grafico resta quello di EA.

## Verifiche ancora aperte

**Il collaudo del ciclo: superato tre volte.** Le notti del 21, 22 e 23 agosto il ciclo
ha attraversato sessioni complete di 7, 9 e 10 partite. Ogni volta il contatore di EA e
l'archivio hanno detto lo stesso numero: **zero partite perse**. La prova che mancava al
21/08 è stata fatta, e ripetuta.

**La prova a PC spento: superata dalla storia.** Dal 03/12/2026 i dati li manda il telefono,
non più un ciclo su GitHub, quindi la domanda non si pone più. Il punto scoperto ora è il
telefono che smette di mandare durante una serata (vedi «Pulizia dopo il raccoglitore», «In
sospeso: un avviso dal telefono»).

**`test_la_guardia_regge_a_una_riga_ricostruita`: risolto il 27/09/2026 (`b6d3dd1`).** Il test ricostruiva il feed dal club FC 26, ma `potatura.py` tiene il grezzo solo delle ultime 15 partite in tutto il database, non per club: dopo il 18/09 il `raw_json` di FC 26 era uscito dalla finestra e il test falliva sempre con «feed delle partite vuoto». Ora `_ricostruisci_raw()` accetta un `club_id` e il test usa `CLUB_ATTIVO` (oggi 18510, FC 27). **Da ricordare:** `CLUB_ATTIVO` in `test_pipeline.py` va aggiornato a mano al prossimo passaggio di titolo.

---

## Come si lavora a questo progetto

Le stesse regole vivono in tre posti, con raggi d'azione diversi: qui, in `CLAUDE.md`
(letto automaticamente da Claude appena lavora in questa cartella) e nella skill
`lentoni-dashboard`, che compare in ogni sessione anche senza aprire il progetto. Se una
regola cambia, vanno aggiornati tutti e tre.

Questa sezione non parla di codice. Serve a una conversazione nuova — o a una che ha perso
la memoria delle prime ore — per non ripetere errori già fatti.

**Verificare prima di affermare.** È la regola più importante, e nasce da tre affermazioni
imprecise sulla pianificazione date senza controllare. Se una cosa si può misurare con un
comando, si misura e poi si dice. Vale anche per le proprie conclusioni: il 23/08 una
proiezione sul peso del repository ha inventato una crisi inesistente perché partiva da un
`du` letto male, e il 24/08 una classifica di siti alternativi poggiava su un errore 500
scambiato per una pagina in JavaScript. Due volte lo stesso vizio: interpretare un sintomo
invece di misurarne la causa.

**Non toccare l'automazione vicino alle partite, e scrivere come test le relazioni fra
parametri.** Sono due regole nate lo stesso giorno dallo stesso danno. Il 27/08/2026 alle
10:22 sono stati pubblicati insieme un ciclo più lungo (2h20 → 5h20) e un cron in più (uno
→ due l'ora): entrambe difese *contro* i buchi, entrambe sensate prese una per una, test
verdi. Nessuno copriva l'interazione — con `cancel-in-progress` attivo, un ciclo più lungo
dell'intervallo fra due partenze non finisce mai. Quella notte l'automazione è rimasta ferma
**sedici ore**, e la serata si è salvata per un soffio: dieci partite giocate, dieci
archiviate, esattamente la capienza della finestra di EA.

Quindi: le modifiche al ciclo si pubblicano lontano dalla fascia 22:00–03:00, e quando due
parametri si condizionano a vicenda la disuguaglianza che li lega va scritta come test
**prima**, non dopo il guasto.

**Guardare l'esito, non l'esistenza.** La diagnosi di quel guasto ha sbagliato **due volte,
in direzioni opposte**: prima *"GitHub non lancia"* dedotto da un'assenza nel battito, poi —
davanti a «ci sono un sacco di run» — il ribaltamento completo, con la colpa data alle
nostre impostazioni e la versione sbagliata scritta nel README. Erano run da `push` e di
giorni prima.

La verità è emersa solo filtrando le Actions per `event: schedule`: **zero righe** il 27
agosto, né riuscite né cancellate. Quindi: una lista piena di run non dice niente finché non
si sa di che tipo sono e come sono finiti, e **un'assenza è un dato**, non un vuoto da
riempire con l'ipotesi più comoda. Il filtro giusto è
`.../actions/workflows/aggiorna-dashboard.yml?query=event%3Aschedule`.

**GitHub scarta i lavori programmati nei minuti affollati, e lo dice lui stesso.** La
documentazione: i lavori programmati vengono ritardati quando la piattaforma è sotto carico,
l'inizio di ogni ora è uno di quei momenti, e se il carico è alto abbastanza alcuni lavori in
coda **vengono scartati**. Noi avevamo i cron a `:00` e `:30`. Partenze riuscite misurate il
28/08: **7 il 26 agosto, 0 il 27, 1 il 28**, su 24-48 attese al giorno. Ora sono a `:07`,
`:22`, `:37`, `:52`. Prima di inventare spiegazioni sofisticate su un servizio esterno,
vale la pena leggere cosa dice la sua documentazione delle proprie stranezze.

**Efficienza prima di tutto.** Poche parole, niente preamboli, niente riepiloghi di quello
che si sta per fare. I risultati con i numeri accanto.

**Rendicontare in tabella** quando le cose da dire sono più di tre.

**Dire i dubbi prima di procedere**, non dopo. Quando una scelta ha conseguenze visibili
sulla dashboard, si chiede.

**Dire quando si è d'accordo a metà, invece di annuire.** Se Peppe esprime un'opinione e il
parere è diverso, va detto, con il motivo. Vale anche quando la conclusione coincide ma la
ragione no: "sono d'accordo a toglierla, ma non perché faceva confusione" è
un'informazione, "sì hai ragione" non lo è. Un sì automatico non aggiunge niente sul
momento e toglie valore a tutti i sì successivi. Se la questione è di gusto o di priorità
la decisione resta sua, ma la prende sapendo cosa ne pensa l'altro. Chiesto esplicitamente
il 25/08/2026.

**Non chiudere le conversazioni.** Niente formule di commiato, niente "buonanotte" non
richiesti: è stato fatto notare due volte.

**Le correzioni migliori arrivano da chi gioca.** Quasi tutti i difetti statistici veri
sono stati trovati usando la dashboard, non leggendo il codice: eredes terzo senza partite,
un giocatore con una presenza sopra un titolare, confronti fra due eccezioni. Il codice
faceva esattamente quello che gli era stato detto — per questo nessun test poteva
accorgersene. Quando arriva una segnalazione così, va presa sul serio subito.

---

## Decisioni prese, da non rifare

**La formazione tipo resta com'è.** Il 23/08 era stata riscritta sui reparti di
`roles.json` (sei posti reali invece di un 3-4-1-2 con cinque caselle riempite da stime).
La modifica è stata **annullata su richiesta**, per ripensarla meglio. Il codice è nella
storia di git, commit `e9f0b6c` per il ripristino. Non va rifatta senza chiederlo.
Il 24/11/2026 Peppe ha approvato una correzione puntuale, non una riscrittura: la regola delle
1–2 partite dei reparti applicata anche ai punteggi della formazione (scala relativa, modulo e
caselle invariati). Vedi README, «Formazione tipo: un episodio non prende un posto».
Il 25/11/2026, su richiesta di Peppe («com'è possibile che ho 100?»), il numero scritto sul
campo è passato alla scala dell'Indice di Forza; la scelta dei giocatori è invariata.

**Premi e Stats divertenti sono stati rimossi il 23/08**, non persi. Erano intrattenimento
copiato dalle funzioni di proclubstracker, e il progetto ha preso la direzione opposta:
descrivere come si gioca invece di premiare chi sta davanti.

**Il giocatore del mese invece c'è, dal 05/11/2026**, deciso da Peppe sapendo che rivede la
regola qui sopra. Vince il primo dell'Indice di Forza sulle partite del mese, fra chi ne ha
giocate almeno un terzo. La sua prima proposta (indice 50%, gol+assist 25%, media 25%) è
stata scartata insieme a lui: dentro l'indice media e gol+assist ci sono già, e contati due
volte arrivavano all'82,5% del peso con la tecnica scesa al 15%. Non si cambia la formula
senza chiederlo.

**Eccezione datata: il Pagellone FC26 (15/09/2026).** Peppe ha chiesto esplicitamente un
pagellone di fine stagione, con voti e commenti in tono scherzoso — la stessa cosa
allontanata dalla dashboard il 23/08. Non è un ripensamento della regola sopra: è una
sezione a parte, **una tantum e congelata** (`pagellone_fc26.json`, agganciata solo al
titolo "FC 26", vedi README.md), non uno stile che torni ad applicarsi al resto della
dashboard. Richiesta di nuovo, andrebbe rifatta uguale — non riaperta come discussione
generale sui premi.

**L'archetipo di EA non si usa mai**, per decisione esplicita del club.

**Il Trequartista e' un reparto vero, non piu' un sottoinsieme degli attaccanti (dal
09/09/2026).** Fino all'8/09/2026 valeva la regola opposta, tenuta ferma qui apposta: "il
COC conta fra gli attaccanti, sempre". Peppe ha chiesto di renderlo un ruolo a se' - vedi
la sezione "Il trequartista diventa un reparto vero" piu' sotto per la decisione intera
(il nome del reparto era COC nella prima versione, rinominato Trequartista lo stesso
giorno su richiesta di Peppe - vedi in fondo alla sezione). Chi legge questo file per la
lista delle decisioni da non toccare: quella riga non vale piu', questa la sostituisce.

**La soglia per entrare in classifica nei reparti è 3**, scelta sapendo il compromesso.
Va rialzata solo se il club lo chiede.

**L'Indice di Forza generale non si filtra per reparto**, dal 25/08/2026. Quei bottoni
promettevano una cosa che quella classifica non può mantenere: è calcolata sulle carriere
complete, e nelle carriere EA non registra in che ruolo si è giocato. Il reparto era quindi
quello abituale di `roles.json`, uno solo per giocatore, e filtrare "Centrocampisti"
rispondeva a "chi fa il centrocampista di mestiere" mentre chi leggeva capiva "chi ha
giocato a centrocampo".

Il caso che l'ha fatto notare: Maverik_44_ ha **4 partite a centrocampo su 20** ma ruolo
abituale ESTERNI, quindi filtrando i centrocampisti spariva — e sembrava un dato mancante.
Le sue presenze sono 10 da esterno, 4 a centrocampo, 4 in difesa, 2 in attacco: in "Reparto
per reparto" compare in tutti e quattro.

Il difetto non era nel calcolo ma nell'avere **due file di bottoni identici a pochi
centimetri di distanza con significati diversi**, senza niente a dirlo. Non vanno rimessi.

**"Come regge la serata" è stata tolta il 24/08/2026** dalle schede giocatore, perché
misurava rumore. Confrontava le prime due partite della serata con quelle dalla quinta in
poi, e dava un giudizio con due decimali. Tre misure, in ordine di gravità:

| Cosa è stato misurato | Risultato |
| --- | --- |
| il confronto è fra popolazioni diverse — la quinta partita esiste solo nelle serate lunghe, 7 su 10 | ricalcolandolo dentro la stessa serata, 4 giudizi su 10 cambiano e 2 invertono il segno |
| si conferma nel tempo? prime 5 serate contro ultime 5 | affidabilità **+0.13** su 6 giocatori: uno passa da +0.92 a −0.20 |
| esiste almeno per la squadra? | pendenza **+0.013** voto per partita, p = **0.70**, intervallo del caso da −0.06 a +0.06 |

Non va rifatta finché l'archivio non raddoppia, e comunque solo dopo aver rieseguito
`python3 affidabilita.py --serata`. Il codice tolto è documentato nel commento che ha
lasciato al suo posto, in `modello/pagina.js`.

---

## Cose imparate, da non riscoprire

- **jsdom non applica il CSS: un test tutto verde non dice niente sul layout.** Il
  07/09/2026 Peppe ha visto dal telefono le righe di dettaglio (Tecnica, dettaglio
  partita) mostrarsi SEMPRE aperte nelle tabelle a schermi stretti, invece che solo al
  clic. Causa: `.match-detail{display:none;}` e la regola mobile che trasforma le righe
  in card (`.table-wrap table.responsive-table tr{display:block;}`, dentro
  `@media(max-width:700px)`) hanno specificita' diversa, e la seconda vinceva su
  qualunque schermo stretto — invisibile a `test_apertura.js` e a tutti i controlli node,
  perche' jsdom non ha un motore di layout e non applica le media query. Corretto
  aggiungendo `display:none` con specificita' piu' alta sulla riga `.match-detail` dentro
  la stessa media query, verificato **non** con jsdom ma con Playwright (gia' installato
  nell'ambiente cloud) su viewport 390px reale: 154 righe su "Partite" e 49 su "Reparto
  per reparto" passavano da altezza reale (36px e 258px, cioe' visibili) a zero. Nessun
  controllo di questo repository sa fare questo tipo di verifica da solo: da valutare se
  vale la pena aggiungere Playwright come dipendenza di test per il layout mobile, o se
  restare a un controllo visivo occasionale come questo basta.

- **Un `<td>` reso `display:flex` non allarga da solo il proprio unico figlio.** Stessa
  giornata (07/09/2026), stesso spot: Peppe ha segnalato che il dettaglio di una partita,
  su telefono, era illeggibile e sprecava spazio in verticale. Causa diversa dalla riga
  sopra: la tabella nidificata con i 10 valori per giocatore (Ruolo, Gol, Assist, Rating,
  Tiri, Passaggi, Contrasti, Parate, Minuti) restava una tabella normale a scorrimento
  orizzontale — le intestazioni sparivano scorrendo, e capire quale numero fosse cosa
  era impossibile. Prima correzione: darle `class="responsive-table"` come ogni altra
  tabella, cosi' eredita lo stesso impilamento a card. Non bastava: la card veniva larga
  meta' schermo. Motivo: il `<td colspan>` che la contiene e' anche lui preso dalla
  regola generica `display:flex;justify-content:space-between;`, pensata per celle con
  un'etichetta e un valore affiancati — ma qui dentro c'e' un solo figlio a blocco
  (`.inner`), e un figlio unico dentro un flex-container in riga NON si allarga da solo
  alla larghezza disponibile: si dimensiona sul proprio contenuto, non sul contenitore.
  Corretto tornando quel `<td>` a `display:block` con una regola piu' specifica, cosi'
  `.inner` si comporta come un div qualunque e si allarga per intero. Verificato con
  Playwright: card piena larghezza, zero scorrimento orizzontale sulla pagina, apertura e
  chiusura al clic ancora funzionanti.

- La **media voto di carriera arriva da EA con un solo decimale** (7.1, non 7.13). Le
  medie a due cifre che si vedono in rosa e nell'Indice di Forza sono quindi un decimale
  vero e uno zero di formattazione. Dove invece la media è calcolata sulle partite
  archiviate — classifiche per reparto, formazione tipo — le due cifre sono entrambe vere.
  Le due colonne non sono confrontabili: la prima è su centinaia di partite di carriera, la
  seconda solo sulle archiviate. Al 24/08/2026 Ironman-6-6 aveva 7.1 di carriera e 7.62
  sull'archivio, e non è un errore. Mostrare la media esatta sull'archivio è stato proposto
  e **scartato**: il dato EA non migliorerebbe comunque, e aggiungere una terza colonna di
  medie confondibili con le altre due costa più di quanto renda.
- EA espone solo le **ultime 10 partite**. Non esiste paginazione: testati `offset`,
  `page`, `startIndex`, `before`, `beforeTimestamp`, `timestampBefore`, tutti ignorati.
- EA pubblica i risultati con **ore di ritardo** — misurate fino a tre.
- Le API di EA rispondono **403 da un data center**: i runner GitHub non possono usarle,
  serve proclubstracker. In locale è il contrario: proclubstracker richiede un browser.
- La **pianificazione di GitHub Actions non è puntuale**: ritardi fino a un'ora ed
  esecuzioni saltate. Da qui il ciclo interno.
- `VACUUM` di SQLite **non è deterministico**: ricompattare lo stesso contenuto produce
  byte diversi. Va eseguito solo quando c'è davvero qualcosa da pubblicare.
- EA restituisce campi volatili (`teamId`, `kitId`) che cambiano ad ogni chiamata pur non
  significando nulla.
- EA elenca solo i giocatori **umani** di ogni partita, di solito 5 o 6. Il resto sono CPU.
- Le partite **abbandonate o interrotte** non vengono conteggiate da EA.
- **Una percentuale vale quanto il suo denominatore, e va smorzata sui TENTATIVI non sulle
  partite.** Un centrocampista risultava a 97 di efficienza tecnica con 6 gol su 10 tiri in
  14 partite: 0,7 tiri a partita. L'indice smorzava già chi aveva poche *partite*, ma i tre
  pezzi della tecnica erano rapporti grezzi — 6 su 10 contava quanto 60 su 100. Regola
  generale: **quando si costruisce un indice da rapporti, il denominatore va guardato prima
  del quoziente.**
- **Una scala troppo larga cancella le differenze quanto una troppo stretta.** Era stato
  proposto 0–7 per i gol+assist: sette a partita è irraggiungibile (il massimo mai visto è
  2,17), quindi metà scala non distinguerebbe nessuno e schiaccerebbe tutti in basso — la
  classifica si stringeva da 38 a 27 punti. Scelto 0–4. Vale in entrambe le direzioni:
  **una scala va larga quanto i valori che devono starci dentro, più un margine, non di più.**
- **Un controllo va messo dove cade il rischio, non a un'ora comoda.** La guardia notturna
  era all'01:10, ma i cicli programmati del 29/08/2026 finivano attorno all'**01:04**: a
  quell'ora l'ultimo giro aveva cinque minuti e nessun allarme poteva scattare, anche se la
  catena si era appena spezzata. Il buco sarebbe stato visibile solo alle 09:45, a partite
  finite. Spostata alle 02:00. La cosa da ricordare è che **quel punto si sposta**: dipende
  da quando GitHub lancia i cicli, quindi l'orario del controllo va rivisto se cambia il
  ritmo delle esecuzioni.
- **Una guardia che avvisa non è una guardia che ripara.** Il controllo notturno legge il
  battito e lo scrive nel pannello «Scheduled» — che alle due di notte, mentre si gioca,
  nessuno sta guardando. Non può nemmeno lanciare il workflow: da Cowork `api.github.com`
  non è raggiungibile. È una rete per **accorgersi** di un buco, non per evitarlo, e l'unica
  cosa che dà davvero copertura resta *Run workflow* premuto prima di iniziare a giocare.
- **Verificare che i pezzi siano giusti non è verificare che la cosa si accenda.** Il
  29/08/2026 è finita online una dashboard inutilizzabile — niente menu, diciassette sezioni
  impilate — per una variabile scritta male dentro un template letterale. Sintassi giusta,
  tutte le ancore presenti, **102 controlli JavaScript e 90 Python tutti verdi**. Nessuno
  montava i pezzi: `node --check` guarda la sintassi, `test_ruoli.js` chiama le funzioni una
  per una, `test_pipeline.py` cerca stringhe nel file. Da qui `test_apertura.js`, che apre
  davvero la pagina in un motore HTML e chiede: parte? il menu ha voci? le tabelle hanno
  righe? È la domanda più semplice di tutte, ed era l'unica che nessuno faceva.
- **«C'è» non vuol dire «funziona».** Le intestazioni della tabella giocatori esistevano,
  avevano il `data-key` giusto, erano perfette a guardarle — e al clic non facevano niente.
  Causa: le celle si ricostruiscono da `outerHTML`, che si porta dietro il `data-collegata`
  con cui si evitava di riattaccare due volte l'ascoltatore. Rinascevano tutte marcate come
  collegate, e nessuna lo era. **Un attributo non è uno stato affidabile se il markup viene
  rigenerato**: meglio un ascoltatore solo sul contenitore, che non ha stato da tenere in
  ordine. E i controlli devono *cliccare*, non contare elementi.
- **Due tabelle sugli stessi numeri sono una tabella e un filtro.** «Rosa» e «Classifiche
  complete» leggevano lo stesso `DATA.roster`: la prima mostrava dieci colonne insieme, la
  seconda una statistica alla volta con la posizione a fianco. Non erano due funzioni, erano
  due viste della stessa — e costavano due schermate, due modi di scegliere un giocatore e
  due pezzi di codice da tenere allineati. Unificate il 01/09/2026: ordinamento per colonna
  (era il menu delle classifiche), colonna `#` (era la posizione), colonne che si aggiungono
  (erano le statistiche in più). Regola: **prima di aggiungere una vista, chiedersi se non
  sia un ordinamento di quella che c'è già.**
- **Togliere una pagina non è togliere il suo indirizzo.** `#rosa`, `#classifiche`, `#h2h` e
  `#crescita` restano validi e portano dove il contenuto è finito. Un link vive nei preferiti
  e nelle chat molto più a lungo della sezione che lo ha generato.
- **Una correzione moltiplicativa riduce un episodio, non lo corregge.** Tirare un valore
  verso la media con `c = n/(n+K)` non porta mai chi ha il valore grezzo più alto sotto chi
  sta già sulla media: comprime tutti *senza scambiarli di posto*. Alzare K da 5 a 20 non
  spostava di una posizione Adriano primo fra i difensori con una partita — misurato, non
  supposto. Per correggere un episodio serve un **pavimento**: sotto la soglia il peso è
  zero netto, e quel giocatore vale la media, punto.
- **Un episodio non deve entrare nella media con cui lo si corregge.** Il 100% di premi di
  Adriano su una partita portava la media MOTM del reparto da 0% a 16,7%, e poi ciascuno
  veniva tirato verso *quel* numero: il metro era fatto dall'anomalia da misurare. La media
  ora è pesata sulla credibilità, così chi non è credibile non contribuisce al riferimento.
  Regola generale: **quando si corregge verso un aggregato, controllare che il caso da
  correggere non sia dentro l'aggregato.**
- **Una costante usata in due posti diventa due decisioni legate per sbaglio.** `CREDIBILITA`
  serviva sia alle classifiche di reparto sia al peso della forma nell'indice: alzarla per il
  primo avrebbe cambiato il secondo senza che nessuno l'avesse chiesto. Ora sono separate.
- **Un test che verifica una proprietà dove non può rompersi non è un test.** Dal 29/08 c'era
  un controllo che sommava i tre pezzi del riquadro Tecnica e chiedeva che facessero il
  numero della colonna. Girava su *Reparto per reparto*, dove colonna e riquadro partono
  dagli stessi identici numeri: la somma **non poteva** non tornare. Nella classifica
  generale, dove c'è il miscuglio carriera/forma, nessuno guardava — e lì lo scarto era di
  sette punti. Regola: prima di scrivere un'asserzione, chiedersi **in quale caso potrebbe
  fallire**; se non esiste, si sta verificando una tautologia.
- **Un commento giusto invecchia insieme al codice che descrive.** «La normalizzazione è
  lineare, quindi mescolare i grezzi dà lo stesso risultato dei normalizzati» era vero quando
  è stato scritto (media voto, gol+assist, cartellini). Poi l'efficienza tecnica è stata
  agganciata allo stesso meccanismo: ha lo smorzamento, che dipende dai tentativi, e le scale
  che tagliano a 0 e 100. Il commento è rimasto lì a rassicurare per due giorni su una cosa
  che non valeva più. **Quando si aggiunge una voce a un meccanismo, si rilegge il commento
  che ne giustifica il funzionamento**, non solo il codice.
- **Un difetto silenzioso è peggio di uno che rompe la pagina.** In `computeRoleAggregates` lo
  smorzamento veniva chiamato con `a.passAtt` invece di `a.sumPassAttempts`: tre `undefined`.
  E `versoLaMediaTecnica` è scritta per tollerare il tentativo mancante — senza denominatore
  non si può smorzare — quindi restituiva il valore grezzo e nessuno se ne è accorto per
  giorni. La tolleranza che rende robusta una funzione è la stessa che nasconde l'errore di
  chi la chiama. Dove si tollera un dato mancante, **vale la pena distinguere "assente" da
  "sbagliato"**.
- **Fra due danni possibili, proteggere quello irreversibile.** Le guardie prima della
  pubblicazione saltavano l'intero commit quando la pagina usciva male — database compreso.
  Ma una pagina rotta si rigenera al giro dopo, mentre una partita uscita dalla finestra di
  dieci di EA è persa per sempre. Il controllo nuovo pubblica quindi **il database e non la
  pagina**. Le guardie più vecchie fanno ancora l'opposto, ed è una cosa da rivedere.
- **Una rete di sicurezza non deve poter fare più danni del difetto che intercetta.** Se
  `jsdom` manca, il controllo si salta invece di bloccare l'archiviazione; se `npm install`
  fallisce sul runner, il passo è `continue-on-error`. Un test che ferma la raccolta dati
  perché gli manca una dipendenza costa più di quanto valga.
- **"Tutti gli altri" non e' un reparto.** Fino al 29/08/2026 i pesi della tecnica erano
  due: difensori e resto del mondo. Ma quel secondo gruppo metteva insieme un centrocampista
  e un attaccante, che con la palla fanno mestieri opposti. Ora sono quattro tarature, con i
  contrasti che calano scendendo verso l'attacco (50 → 30 → 20 → 10) e il tiro che cresce.
  Regola generale: **quando una categoria si chiama "gli altri", quasi sempre contiene due
  cose diverse.**
- **Una metrica di squadra non misura il singolo, e nessun peso la aggiusta.** La % vittorie
  pesava il 10% dell'indice e la sua affidabilità era **+0,008** (divisione cronologica),
  contro +0,71 della media voto: due giocatori di questo club condividono in media il **66%
  delle partite**, quindi vincono e perdono insieme e stanno tutti fra il 41,9% e il 56%.
  Non era rumore, era **una costante travestita da variabile**. Regola generale: prima di
  dare peso a una voce, chiedersi se può distinguere due compagni di squadra.
- **Stabile e utile sono due cose diverse.** I contrasti hanno l'affidabilità più alta di
  tutte le voci (0,948) e pesano il 2,5%: alzarli perché "sono i più affidabili" sarebbe un
  errore, perché sono stabili in quanto misurano lo **stile** — chi ne tenta pochi e facili
  ha la percentuale più alta (−0,78 fra tentativi e riuscita). Un indice pesato solo
  sull'affidabilità premierebbe chi non prova niente.
- **La correlazione fra due metà sottostima l'affidabilità dell'indice intero.** Va corretta
  con Spearman-Brown: 0,78 fra le metà significa **0,875** sull'indice completo, cioè ~12%
  di rumore e non ~20%. Il 29/08/2026 il numero sbagliato è stato detto a voce prima di fare
  la correzione. Con un archivio doppio si arriverebbe a 0,933, con uno triplo a 0,954: **la
  leva più forte sul rumore non è la taratura, è il numero di partite.**
- **Normalizzare fra il minimo e il massimo del gruppo non misura la bravura, misura la
  distanza dal peggiore.** Fra gli attaccanti la scala della media voto era larga 1,15 punti,
  quindi un vantaggio reale del 5,6% diventava un distacco del 41% e valeva 20 punti su 100.
  Chi era ultimo prendeva zero anche con 7,11 di media. Dal 29/08/2026 le scale sono fisse e
  ricavate dalla distribuzione dell'archivio. Il segnale che qualcosa non andava non è
  arrivato da un test ma da Peppe, che ha detto «non è possibile che ci sia tutto sto
  margine» guardando la tabella.
- **Cambiare i pesi non basta se la scala è sbagliata, e può peggiorare.** Portare la media
  voto dal 50% al 30% da sola faceva *salire* il primo in classifica da 94.0 a 97.4, perché
  era primo anche sulla voce che cresceva. Le due modifiche funzionano solo insieme: prima si
  aggiusta come si misura, poi quanto pesa.
- **Le percentuali di EA non stanno sulla stessa scala fra loro.** Passaggi riusciti 79,3%,
  contrasti riusciti 15,1%, misurato su tutto l'archivio. Sommarle pesandole come numeri
  grezzi penalizza strutturalmente chi vive di contrasti — cioè i difensori, gli unici ad
  averli al 50%. È lo stesso vizio di sempre in una forma nuova: **confrontare cose non
  confrontabili**, stavolta dentro una singola voce invece che fra due giocatori.
- **EA non valorizza i clean sheet: sono sempre zero** (1 prestazione su 671, verificato sul
  grezzo il 29/08/2026). Non è un difetto dell'ingest. Al loro posto c'è `goalsconceded`, i
  gol subiti mentre il giocatore era in campo, che ha valori veri da 0 a 8: archiviato dal
  29/08 e recuperato per le 102 prestazioni che avevano ancora il grezzo.
- **Un contatore cumulativo che scende è un dato vecchio, non un dato.** Un ingest lanciato
  a mano con i file in `raw/` ormai stantii ha inserito uno scatto con 646 partite quando
  l'archivio era già a 728, e la salute archivio è passata da «98 su 133» a «98 su 51».
  Nessun errore, nessun avviso: solo un numero diventato falso. Ora `ingest.py` rifiuta gli
  scatti arretrati. Vale in generale: **le misure che confrontano due estremi si rompono in
  silenzio se un estremo è sbagliato.**
- **Il 77% del database era testo grezzo che nessuno leggeva.** `raw_json` nasceva da un
  principio giusto — non perdere nessun campo di EA, perché al momento dell'ingest non si
  sa quale servirà domani — ma il database intero viene committato ad ogni giro con novità,
  e a FC 27 sarebbero stati ~70 MB alla settimana. Il principio resta rispettato: si sono
  tolte le **copie**, non i dati, e ogni versione passata del database è un commit di git,
  quindi il grezzo di ieri è recuperabile da lì. Misurato il 28/08/2026: da 3576 a 752 KB,
  **79% in meno**, con la pagina generata **identica byte per byte**. Vedi `potatura.py`.
- **Una difesa che gira in automatico va resa idempotente, non solo corretta.** La potatura
  parte ad ogni ingest: se riscrivesse `NULL` sopra righe già pulite, il database
  risulterebbe "cambiato" ad ogni giro e produrrebbe un commit ogni venti minuti anche
  senza aver giocato — cioè l'opposto esatto del suo scopo. Il test non guarda il risultato
  ma **conta le scritture** (`con.total_changes`): controllare l'esito non basta, perché
  riscrivere un valore identico lascia l'esito identico.
- **Il grezzo dell'ULTIMO scatto non va mai potato.** `ingest.py` decide se salvare un nuovo
  scatto confrontando il payload con il grezzo del precedente: toglierlo proprio a quello fa
  fallire il confronto per sempre e riempie il database di scatti identici. Il codice regge
  (tratta il `NULL` come "diverso" e salva) ma il danno sarebbe **silenzioso**, cioè del tipo
  peggiore: nessun errore, solo un file che ricomincia a gonfiarsi.
- **Se il ciclo dura più dell'intervallo fra due partenze, `cancel-in-progress` significa
  non finire mai.** Il 27/08/2026 il ciclo è passato a 5h20 e i cron a due l'ora, entrambe
  modifiche fatte *per ridurre i buchi*: quella notte hanno prodotto il buco più lungo mai
  misurato, sedici ore, perché ogni esecuzione programmata veniva uccisa dalla successiva
  dopo trenta minuti — e con i ritardi di dispatch di GitHub spesso *mentre era ancora in
  coda*, quindi senza eseguire un solo passo. Lezione più larga del caso specifico: **due
  difese giuste separatamente possono annullarsi a vicenda**, e nessuna delle due sembra
  sbagliata guardandola da sola. Quando si cambiano due parametri che interagiscono, la
  disuguaglianza fra i due va scritta come test, non tenuta a mente.
- **Un'esecuzione cancellata in coda non lascia nemmeno l'avvio.** Il segno si scrive dopo
  il checkout: se GitHub la cancella prima, il battito la vede identica a una mai lanciata.
  È il limite noto di `avvii`, ed è costato una diagnosi sbagliata ("GitHub non lancia")
  proprio la notte in cui `avvii` è stato scritto. Il battito restringe il campo, non lo
  chiude: la lista delle Actions va guardata lo stesso, e va guardato **l'esito** dei run,
  non solo se esistono. Una lista piena di run *cancellati* è un guasto nostro.
- **Il connettore GitHub non serve a guardare le Actions**: sincronizza i *file* di un
  ramo, non la cronologia né i metadati (verificato sulla documentazione il 27/08/2026).
  Chiedere "quanti run sono partiti stanotte" a un connettore è la strada che sembra ovvia
  e non funziona. Al suo posto è il workflow stesso a lasciare la propria traccia dove già
  scriviamo: `avvii` (scritto appena parte, prima del ciclo) ed `esecuzioni` (dedotto dai
  giri). Un accesso in meno da gestire, e la risposta si legge invece di dedurla.
- **Un run morto subito e un run mai partito lasciano la stessa traccia: nessuna.** È il
  motivo per cui esiste `avvii`. Sono guasti opposti — il nostro codice che esplode contro
  la pianificazione che salta — e senza distinguerli si cerca dalla parte sbagliata. Vale
  in generale: quando due cause diverse producono lo stesso silenzio, il silenzio va rotto
  dalla parte che sappiamo controllare, non interrogando quella che non controlliamo.
- **L'avvio in corso non va contato fra i guasti.** `morti_sul_nascere` esclude sempre
  l'ultimo avvio, perché il suo primo giro deve ancora arrivare: contarlo darebbe un
  allarme ad ogni esecuzione, cioè rumore continuo — il modo più sicuro di far ignorare
  un allarme vero.
- **Una soglia di confronto deve reggere l'arrotondamento della pagina, non solo la
  matematica.** Trovato il 02/09/2026: il controllo che verifica che la percentuale
  mostrata nel dettaglio tecnica produca i punti a fianco confrontava valori già
  arrotondati a un decimale (percentuale e punti, ±0,05 ciascuno) con una soglia di 0,1 -
  più stretta del possibile scarto legittimo (fino a 0,125 nel caso peggiore: "passaggi
  riusciti" per attaccanti/esterni, peso 45% su una scala di 30 punti). Risultato: la
  pagina è rimasta ferma **8 ore** (dalle 23:35 alle 07:19 UTC, 25 giri) bloccata da un
  falso positivo su Pesix_97, mentre il database continuava ad aggiornarsi sotto in
  silenzio - nessuna partita persa, solo la pagina vecchia. Soglia alzata a 0,15, con il
  calcolo del caso peggiore scritto nel commento accanto. Verificato che il controllo sa
  ancora fallire: un errore di +5 punti iniettato apposta viene ancora segnalato.
  Confermato in produzione lo stesso giorno alle 07:58 UTC: il ciclo lanciato a mano
  (run `33606224066`) ha rigenerato e pubblicato la pagina al primo giro, battito senza
  `problema`, pagina online tornata al dato corrente.
- **Un ciclo già avviato lavora con il codice del suo checkout.** Corollario pratico del
  punto sopra, costato quasi un'ora il 02/09/2026: il fix era su GitHub alle 07:50, ma il
  ciclo programmato era partito alle 07:39:29 e avrebbe continuato per 5h20 con la versione
  vecchia — pagina ferma fino alle 13:00. Dopo una correzione che sblocca la pubblicazione
  non si aspetta il ciclo in corso: si lancia *Run workflow*, che parte con il codice
  aggiornato e in un gruppo di concorrenza suo.
- **Uno script che "salta in silenzio" un file mancante è un guasto silenzioso come gli
  altri.** `genera-documenti.py` cerca `proclubs_lentoni/CLAUDE.md` (e README, APPUNTI)
  dentro `Downloads`, perché prima ci stava, ed è scritto per non fermarsi se un file manca
  — utile finché i file mancano per un errore di battitura, un problema quando spariscono
  perché la cartella si è spostata per davvero. Il 02/09/2026, dopo lo spostamento del
  progetto in `C:\dev`, ha continuato a girare senza errori producendo `Documenti.html` con
  4 documenti invece di 7: i tre file di Lentoni mancavano all'appello e nessuno se n'è
  accorto finché non è stato rilanciato apposta. Corretto aggiungendo `LENTONI_BASE` (una
  variabile d'ambiente, default `C:\dev` per Windows) invece di ricalcolare il percorso
  della dashboard come offset fisso dallo script: i due non condividono più una cartella
  comune, quindi nessun percorso relativo può reggere in entrambi i contesti (Windows di
  Peppe e la sandbox di sessione con cui lo rilancia Claude).

- **Due modi di contare la stessa cosa possono disaccordare senza un errore visibile.**
  Il badge della scheda giocatore contava le partite per etichetta EA grezza
  (forward/midfielder), la classifica per reparto contava il reparto reale dopo le
  correzioni di `roles.json`: per un COC come Pesix_97, 36 contro 92. Corretto il
  05/09/2026 facendoli passare dalla stessa funzione (`groupForMatch` +
  `ROLE_EXCEPTIONS`).


### Il trequartista diventa un reparto vero (09/09/2026)

Peppe ha chiesto di rendere il COC retroattivo: ogni volta che una partita l'ha segnata a
mano come COC (o che il ruolo abituale di un giocatore lo prevede), quella prestazione deve
comparire come COC ovunque - scheda giocatore, tabella rosa, formazione tipo, indice di
forza reparto per reparto - non piu' nascosta dentro "Attaccanti".

**Cosa c'era gia', misurato prima di scrivere codice.** Il meccanismo per marcare "questa
partita e' COC" esisteva da tempo: e' `eccezioni_partita` con `gruppo: "ATTACCANTI"` su una
partita etichettata `midfielder` da EA (o, per i quattro giocatori dichiarati COC di
carriera, il ruolo di default quando l'etichetta coincide). Scansionando tutto l'archivio
(13 giocatori) sono uscite 157 partite cosi', 151 delle quali contano nelle statistiche:

| Giocatore | Partite COC | Di cui contano |
|---|---|---|
| Pesix_97 | 67 | 63 |
| domenicocasaburi | 40 | 39 |
| ilmille | 36 | 36 |
| ktm-008 | 9 | 5 |
| Bagherese_95 | 6 | 6 (non convertite, vedi sotto) |
| gio05596 | 3 | 3 |
| FFLI_Adriano | 2 | 2 |
| Jysmu | 2 | 2 |
| Ironman-6-6 | 1 | 1 |

Ben sopra i 100 che il codice stesso chiede per dire "reparto attendibile" (vedi
`SOGLIA_REPARTO_ATTENDIBILE` in pagina.js), quindi non e' il "laboratorio con pochi dati"
del 25/08 - un reparto COC vero regge fin da subito.

Per ktm-008, Peppe ha rivisto a mente le 13 partite `midfielder` gia' spostate a mano fuori
da ATTACCANTI (7 a centrocampo, 6 esterno): confermate giuste cosi', non erano COC. Restano
li'.

**Cosa e' cambiato in `roles.json`.** "COC" e' un valore vero adesso, non piu' una deduzione
(gruppo=ATTACCANTI + etichetta abituale=midfielder). Due modi di assegnarlo, stessi di
sempre:

- **di carriera**, in `giocatori`: Pesix_97, domenicocasaburi e ktm-008 hanno il campo
  `gruppo` cambiato da `"ATTACCANTI"` a `"COC"` - sono i tre "COC abituali" secondo Peppe.
- **per singola partita**, in `eccezioni_partita`: tutte le voci con `gruppo: "ATTACCANTI"`
  sui giocatori sopra (il mille, gio05596, FFLI_Adriano, Jysmu, Ironman-6-6, e le eccezioni
  ridondanti di ktm-008/Pesix_97/domenicocasaburi) sono state riscritte a `"COC"`, ma SOLO
  dove la partita era davvero etichettata `midfielder` da EA - le eccezioni ATTACCANTI su
  partite gia' `forward` (vera punta, 21 casi) sono rimaste tali.

**Bagherese_95 e' stata lasciata fuori apposta.** Peppe, alla domanda su chi fossero i "COC
abituali", ha risposto "io, domenico e ktm" - non lei, pur essendo nel vecchio insieme
dedotto. La sua indicazione esplicita: "continualo a registrare come attaccante, se giocherà
COC lo metteremo come eccezione". Le sue 6 partite gia' marcate ATTACCANTI da `midfielder`
NON sono state convertite: restano Attaccante. Una futura eccezione con `gruppo: "COC"` su
una sua partita la marchera' COC da quel momento, non prima.

**Corretto il 09/09/2026: Bagherese_95 aveva gia' 4 partite segnate a mano.** Chiedendo
perche' non comparisse in Trequartista, si e' visto che 4 delle sue 6 partite ATTACCANTI-da-
`midfielder` non erano un default, ma un'eccezione esplicita - lo stesso identico modo in
cui il mille, ktm-008 eccetera erano stati segnati COC prima che il reparto esistesse
come valore. Le altre 2 restano di puro default (nessuna eccezione), quindi restano
Attaccante. Convertite le 4 segnate a mano in Trequartista, con lo stesso criterio gia'
usato per tutti gli altri: eccezione esplicita = segnato a mano = conta. Verificato che non
ne restassero altre cosi' combinate in tutto l'archivio (zero trovate).

**"COC" e' entrato nell'elenco dei reparti validi** (`ordine` in roles.json,
`DEFAULT_ROLE_GROUPS["order"]` in generate_dashboard.py come ripiego): senza, il caricatore
di roles.json avrebbe scartato in silenzio ogni `gruppo: "COC"` con un
"attenzione: gruppi non validi, ignorati" - lo stesso genere di guasto silenzioso gia' visto
con `genera-documenti.py` il 02/09. Da li' in poi tutto il resto e' arrivato gratis, perche'
il codice che legge il reparto (`groupForMatch` + `ROLE_EXCEPTIONS`, `computeGroupScores`,
`GROUP_ORDER.filter(...)` di "Reparto per reparto") non ha MAI il nome dei reparti scritto a
mano nella logica - solo nelle liste di stile (icone, colori, etichette brevi), aggiornate a
parte.

**Tecnica ad hoc per il COC**, decisa da Peppe dopo aver visto la misura reale sulle 157
partite (passaggi/tentativi, contrasti/tentativi, tiri/tentativi confrontati con
centrocampisti e attaccanti veri): **passaggi 50% / tiro 40% / contrasti 10%** - piu'
sbilanciato sui passaggi persino degli attaccanti (45/10/45), a fare da regista. Prima il
COC prendeva in prestito i pesi degli attaccanti perche' non esisteva come reparto proprio.

**Cosa NON e' stato toccato.** La formazione tipo (`FORMATION_SLOTS`,
`computeOutfieldLineup`) lavora sull'etichetta EA grezza per partita (`defender` /
`midfielder` / `forward`), non sul reparto di `roles.json`: non ha percepito il cambiamento,
e non e' stata modificata - toccarla senza chiederlo e' vietato da una decisione precedente
(vedi sopra, "la formazione tipo resta com'e'"). Se Peppe vuole che anche li' compaia "COC"
(per esempio rinominando lo slot "trequartista", che di fatto e' gia' il migliore per
contributo offensivo nel pool centrocampisti), va deciso a parte.

**Il nome del reparto era "COC", cambiato in "Trequartista" lo stesso giorno.** Prima
versione di questo lavoro chiamava il reparto "COC" ovunque - chiave in `roles.json`
(`ordine`, `etichette`, `gruppo` dei tre giocatori, le 55 eccezioni_partita convertite),
icona, etichetta breve, classe CSS, peso tecnica. Peppe ha chiesto di scrivere sempre
"Trequartista" invece: rinominata la chiave stessa da `COC` a `TREQUARTISTA` in tutti quei
punti (non solo l'etichetta visibile), cosi' chi legge `roles.json` a mano vede lo stesso
nome che vede sulla pagina. Lasciato "COC" solo nella prosa che spiega il problema di
fondo (EA non distingue un COC da un CC) - li' e' terminologia calcistica, non
un'etichetta della dashboard. Nota a margine: il nome coincide ora con lo slot
"trequartista" gia' esistente nella formazione tipo (vedi sopra) - stesso concetto
calcistico, due sistemi ancora separati, non unificati qui.

**GRUPPO_FORMA_BUG, trovato il 27/09/2026 confermando la serata del 26/09.**
`test_tecnica.js` segnalava uno scarto vero (non arrotondamento) fra colonna e dettaglio
della Tecnica: per m4tt1asgn8, finestra 30 / peso 1, colonna 48.40 contro dettaglio 46.38.
Causa: in `computeFormScores` il lato "forma" dell'efficienza tecnica calcolava il reparto
con `gruppoGiocatore(name, null)` - ripiego `null` esplicito. Per chi non ha
un'assegnazione manuale in `roles.json` (come m4tt1asgn8, difensore ma "da assegnare"),
`gruppoGiocatore` restituisce `null` e `efficienzaTecnica` ripiega sui pesi di default
(quelli dell'attacco: 45/10/45) invece dei pesi veri del reparto (difensore: 40/50/10). Il
lato "carriera", invece, usa sempre `r.gruppo` - risolto una volta sola sul roster con
`r.role_effective` come ripiego, mai `null`. Due pesi diversi mescolati nello stesso
numero: lo stesso schema di guasto di questo progetto, confrontare cose non confrontabili.
Corretto riusando il gruppo gia' risolto sul roster (`GRUPPO_BY_NAME`, una mappa nome→gruppo
costruita subito dopo quel roster.forEach) invece di ricalcolarlo con un ripiego sbagliato.
Prova indipendente: sulla pagina generata PRIMA di questa correzione `test_tecnica.js`
falliva proprio su questo scarto; rigenerata la pagina con la correzione, lo stesso test
passa su tutte le 150 combinazioni (3 finestre x 5 pesi x 10 giocatori), scarto massimo
misurato 1.4e-14.

**Il comando di pubblicazione puntava ancora a `C:\Downloads`, trovato il 30/09/2026.**
Segnalato da Peppe: la cartella del progetto s'e' spostata da `Downloads` a `C:\dev` il
02/09/2026, ma non tutta la documentazione lo riflette ancora. Cercando "Downloads" in
tutto il repository si e' trovato un solo punto davvero rotto, non solo "non aggiornato":
in `CLAUDE.md`, "Pubblicazione" dava il comando

    LENTONI_BASE=".." python3 "../../Downloads/Claude - skill/genera-documenti.py"

Quel `../../Downloads` risaliva due cartelle da dentro `Downloads`, dove il progetto viveva
prima del 02/09. Da `C:\dev\proclubs_lentoni` le stesse due risalite portano a `C:\`, non
a `C:\Users\gseid`, quindi il percorso puntava a `C:\Downloads\Claude - skill\...` - una
cartella che non esiste. La riga subito sotto descriveva gia' in prosa il motivo esatto per
cui questo non puo' funzionare ("i due non condividono più una cartella comune, quindi
nessun percorso relativo può reggere in entrambi i contesti") - lezione imparata il
02/09/2026 per i DATI che lo script legge (risolta li' con `LENTONI_BASE`), mai applicata
al percorso dello SCRIPT stesso nella riga di comando qui sopra. Non si era ancora rotto
per davvero solo perche' nessuno l'aveva rilanciato da `C:\dev` prima d'ora: uguale, nella
forma, al bug di `genera-documenti.py` gia' raccontato sopra (fallisce in silenzio finche'
qualcuno lo rilancia apposta).

Corretto usando un percorso assoluto per lo script (`C:/Users/gseid/Downloads/Claude -
skill/genera-documenti.py`), che non dipende piu' da dove vive il repository. Stessa
correzione riportata nella skill Cowork `lentoni-dashboard`, che duplicava la riga
identica. Nessun altro punto trovato: il resto delle citazioni di `Downloads` nel
repository (qui sopra, e in `CLAUDE.md` sulle credenziali) sono gia' corrette - descrivono
dov'era il progetto PRIMA, o dove vive tuttora lo script (che non s'e' mai spostato).

**Secondo restyling grafico: da Grafite ad "Aurora Elettrica" (30/09/2026).** Richiesta di
Peppe: il tema grafite del 24/09 "e' troppo spenta". Chiarito con due domande invece di
indovinare: mancava profondita'/movimento (non i colori in se'), e la direzione voluta era
piu' energica, da gaming. Mostrate tre direzioni sugli stessi componenti veri della pagina
(Aurora Elettrica viola->ciano, Plasma Notturno magenta->arancio, Cyber Lime lime->ciano),
tutte con un accento a due toni invece di uno piatto, glow ambientali e uno sparkline a
tratto sfumato al posto della linea in tinta unita; vittoria/pareggio/sconfitta e l'oro dei
piazzamenti di nuovo fuori discussione, identici nelle tre. Scelta: Aurora Elettrica
(`--accent:#8b7cff`, `--accent-2:#22d3ee`, `--bg:#0b0b12`).

Stessa collisione del restyling di sei giorni prima, stessa causa: cambiare l'accento ha
fatto scontrare tre badge di ruolo gia' vicini al nuovo viola - difensore (`#8f7de0`),
esterni (`#c4a0f0`), centrocampista (`#7fb3f0`). Validati uno per uno con lo stesso
`validate_palette.js` del restyling precedente (modalita' dark, contro il vero sfondo dei
badge `--panel-2`) finche' non si e' trovata una terna che non collide ne' con l'accento
ne' fra loro ne' col resto della tavolozza: centrocampista -> blu `#3363bd`, esterni ->
magenta `#a844a0`, difensore -> bronzo `#a6793a`.

Profondita' aggiunta in tre punti, tutta CSS/JS puro, nessuna immagine: due aloni radiali
impilati nello sfondo di `<body>` (mai un `::before`/`::after`, per non rischiare lo
z-index della barra di navigazione fissa, `#topNav` a `z-index:100`); un bagliore in piu'
nel box-shadow di `.card:hover`; e il grafico dello skill rating (`chartHistory` in
`pagina.js`) che ora disegna linea e riempimento con veri gradienti Chart.js - opzioni
"scriptable" (`borderColor`/`backgroundColor` come funzioni che costruiscono un
`CanvasGradient` da `context.chart.ctx`/`chartArea`), con un ripiego a tinta piatta per il
primissimo giro di disegno, quando `chartArea` non esiste ancora. Aggiornati anche i
quattro ripieghi rimasti scritti a mano nei `cssVar()` di `pagina.js` (grafico primi posti,
scheda da condividere) - stesso genere di residuo gia' documentato nel restyling
precedente - e ricontrollato con un grep mirato sui vecchi esadecimali che non ne restasse
indietro nessuno.

Verificato guardando la pagina vera, non i soli test: 105/105 Python, tutti i controlli
`node` verdi (`test_ruoli`, `test_apertura`, `test_tecnica`) su `index.html` rigenerato, e
screenshot reali via Playwright delle pagine Home, Giocatori e Indice di Forza con
Chart.js sostituito da uno stub (stesso motivo del restyling precedente:
cdnjs.cloudflare.com non raggiungibile dal sandbox cloud - la CDN vera funziona sul sito
pubblicato) - badge di ruolo tutti leggibili e distinti, bagliore visibile su stemma e
card, vittoria/pareggio/sconfitta/oro invariati.

**Il token del file credenziali serve anche a far partire la pipeline, non solo a
pubblicare (30/09/2026).** Il push del restyling "Aurora Elettrica" (sopra) non ha fatto
scattare da solo la rigenerazione della pagina: la pipeline (`aggiorna-dashboard.yml`) parte
sui push del bot con nuovi dati o a intervalli fissi, non su un push qualsiasi, e c'era gia'
un ciclo lungo in corso partito PRIMA di quel push - avrebbe continuato a rigenerare la
pagina dal codice vecchio per ore (lo stesso avvertimento gia' scritto sopra in questo file,
mai capitato finora per un restyling). Il rimedio previsto (`Run workflow` a mano) e' stato
tentato prima dalla UI di GitHub via Chrome - clic non andato a buon fine, niente nuovo run
- poi con l'API (`POST .../dispatches`), che pero' vuole lo stesso token del file
credenziali passato come header. Il token (`lentoni-dashboard-updater`, letto senza mai
stamparlo) all'inizio rispondeva 403: aveva lo scope per pushare codice, non quello
("Actions") per far partire un workflow. Peppe l'ha ampliato lui dalle impostazioni di
GitHub (serve la sua password, "sudo mode" - nessuno strumento puo' farlo al posto suo);
con lo scope aggiunto la dispatch e' andata (204), il giro e' partito, la pagina nuova si e'
vista online un minuto dopo - verificato con Chrome vero, non con un altro giro di test.

Chiarita nello stesso momento la regola sul file delle credenziali (vedi `CLAUDE.md`,
"Pubblicazione"): **leggerlo per usare il token va bene, era gia' implicito nel fatto che
serve a git per autenticarsi** - quello che resta vietato e' scriverci sopra o far
comparire il suo contenuto, anche solo un pezzo. La lettura di questa sera l'ha rispettato:
il token e' stato estratto dentro lo stesso comando che lo consumava (mai stampato, mai in
due passaggi), e la variabile scartata subito dopo.

**Chart.js vendorizzato nel repository, non più da CDN (30/09/2026).** Nato dalla domanda
di Peppe su come restare efficienti dopo la sessione di stasera: l'unico vero collo di
bottiglia rimasto era che Chart.js arrivava da `cdnjs.cloudflare.com`, bloccato sia dal
sandbox cloud che dalla VM locale — per vedere un grafico vero serviva sempre passare dal
sito già pubblicato con Chrome reale, mai prima. Scaricato da `registry.npmjs.org`
(raggiungibile anche dove cdnjs non lo è) invece che da un altro CDN, stessa versione
(4.4.0): `modello/chart.umd.min.js`, quarto pezzo del modello insieme a `pagina.html`,
`stile.css` e `pagina.js`, montato con lo stesso meccanismo `__CHARTJS__`. `index.html`
torna così ad essere autonomo per davvero, non quasi.

Due correzioni necessarie per non rompere niente: `test_ruoli.js` cercava il primo
`<script>` della pagina assumendo fosse quello dell'app — ora che ce ne sono due (Chart.js
e l'app), trovava quello sbagliato e falliva su "Blocco non trovato: const DATA = {".
Risolto dando un `id="lib-chartjs"` al tag di Chart.js, così il primo `<script>` senza
attributi resta sempre quello dell'app. E siccome Chart.js ora gira per davvero dentro
jsdom (prima jsdom non caricava proprio lo `<script src>` esterno), provava a disegnare
contro un `<canvas>` che jsdom non implementa, stampando "Failed to create chart" — non un
errore fatale, ma un rumore che prima non c'era. `test_apertura.js` e `test_tecnica.js`
tolgono ora il blocco `<script id="lib-chartjs">` dalla pagina PRIMA di darla a jsdom,
cosi' lo stesso guscio (`w.Chart = function(){...}`) già scritto per il CDN irraggiungibile
torna a fare il suo lavoro, invariato.

Verificato con uno screenshot reale (Playwright, sandbox cloud, senza alcun guscio questa
volta): la pagina si apre offline, il grafico dello skill rating si disegna con la vera
sfumatura viola-ciano — prima non era mai stato possibile controllarlo così, da nessuna
parte tranne il sito già pubblicato. 105/105 Python, tutti i controlli `node` verdi senza
più il warning di Chart.js.

## Didascalia della salute dell'archivio: non dire "perse" quando non lo sappiamo (04/10/2026)

Il riquadro diceva che le partite mancanti «sono andate perse prima che l'aggiornamento
diventasse abbastanza frequente». Il 03/10/2026 FC 27 mostrava 61 giocate per EA, 60 in
archivio, 59 salvate dall'automazione, e la frase era falsa: il ciclo girava ogni 20
minuti, il contatore era fermo da un giorno (quindi nessuna uscita dalla finestra delle
ultime 10), e il conto V/P/S tornava esattamente fino alle 00:05 UTC, poi EA contava una
vittoria (24 contro 23 in archivio) che non è mai comparsa nell'elenco partite, in una
sera in cui fra le partite vicine non c'è spazio per una in più (18-24 minuti l'una
dall'altra).

I numeri: 61 = contatore EA; 60 = giocate dal primo scaricamento (61 meno la partita già
dentro la finestra di EA al primo scaricamento); 59 = quelle salvate dall'automazione; la
partita in più in archivio (60 totali) è quella «in regalo».

Il riquadro ora dice solo ciò che i dati provano: quante ne mancano. Le cause possibili
sono due (uscita dalle ultime 10, o contata da EA e mai pubblicata, per esempio vittoria a
tavolino o avversario disconnesso) e **dai dati non si distinguono**. L'ipotesi sulla
vittoria a tavolino è appunto un'ipotesi. Modificate: `modello/pagina.js` (due rami,
titolo chiuso e normale), il messaggio di log in `generate_dashboard.py`, la sezione
«Salute dell'archivio» del README.

## Partite contate da EA ma mai pubblicate: la prima inserita a mano (14/10/2026)

La sera del 13/10/2026 il contatore EA aveva una vittoria in più dell'archivio (la seconda
dopo quella del 03/10), giocata fra le 22:56 e le 23:16 ora italiana, prima della prima
partita archiviata (23:30). Peppe l'ha dichiarata: 5-1 contro gengiskan, 4 gol suoi e un
autogol, voto 10 e migliore in campo; ilmille voto 6,5, 0 gol e 0 assist; entrambi
attaccanti. Inserita con `partite_manuali` in `roles.json` (vedi README).

Assunzioni da ricordare: inizio 22:56 (il messaggio diceva «fine 22:16», quasi certamente
23:16); assist di Pesix_97 messi a 0 (non dichiarati); tiri, passaggi, contrasti vuoti.
**La vittoria del 03/10 non è dichiarata**: servono avversario, gol e voti. Se EA
pubblicasse mai una di queste partite, togliere la voce da `partite_manuali`.

## Ruoli di ilmillejr e m4tt1asgn8 assegnati (14/10/2026)

Erano gli ultimi due "da assegnare". Peppe: il primo è centrocampista, il secondo difensore
che gioca spesso a centrocampo. Messi in `roles.json` come CENTROCAMPISTI e DIFENSORI. Per
m4tt1asgn8 il ruolo abituale è difensore, ma conta la posizione EA di ogni partita: le 33
partite che EA gli ha dato da `midfielder` vanno ai centrocampisti, le 16 da `defender` ai
difensori. Il nome in EA è `ilmillejr` (Peppe ha scritto "millejr"). Il testo del 27/09
sopra, che parla di m4tt1asgn8 come "da assegnare", descrive la situazione di allora.

## Gol subiti ogni 90' nella tecnica dei difensori (27/10/2026)

Peppe ha voluto che i gol subiti pesassero sul difensore anche dopo aver visto che sono, al
98%, un dato di squadra. Scelta del club, dichiarata come tale: misure e motivazioni nel README
(«Gol subiti dei difensori»). Da ricordare:

- è ancora una misura di squadra in campo con lui: non dice di chi è la colpa di un gol;
- la scala 4 → 0 dà 11 punti su 30 a un difensore nella media del club: la tecnica di tutti i
  difensori è scesa (da 3 a 16 punti), e nella classifica generale i difensori abituali
  perdono un po' rispetto agli altri reparti. Se dà fastidio, la leva è la scala, non il peso;
- la pagina d'archivio di FC 26 cambia anch'essa (stesso codice), con molte prestazioni senza
  gol subiti perché precedenti al 29/08/2026: per quelle il pezzo vale la media del club;
- il confronto testa a testa spezzava la tecnica con i tre pezzi e i pesi dell'attacco per
  tutti, e i gol subiti non vi comparivano: corretto lo stesso giorno, ora usa i pesi del
  reparto di ciascuno e mostra il quarto pezzo (README, «Il confronto testa a testa spiega
  il distacco»).

## Sicurezza e velocità del sito (27/10/2026)

Fatto e pubblicato lo stesso giorno: escape dei nomi che arrivano da fuori, blocco dei dati
protetto, Content-Security-Policy, workflow con versioni fissate e permessi minimi, e i due
grafici più pesanti (più la scheda da condividere) disegnati solo quando la loro pagina si
apre. Tutto nel README, «Sicurezza» e «Velocità: disegnare quando serve».

Da ricordare:

- **la CSP blocca in silenzio**: un `onclick=` o uno script aggiunto senza passare dal
  generatore non funzionano, e nessun test in jsdom se ne accorge. Il test Python vieta i
  gestori nell'HTML, ma il controllo vero è aprire la pagina in Chrome;
- `jsdom@30.1.1` e `actions/checkout` sono fissati: aggiornarli è una scelta da fare
  apposta, provando i test con la versione nuova;
- il task `lentoni-dashboard-update` in pausa va ancora tolto a mano dall'app (vedi sopra).

## Controllo intero dell'indice e del testa a testa (28/10/2026)

Chiesto da Peppe: «ho bisogno di un check intero». Ricalcolo indipendente in Python dai dati
grezzi, confrontato con ogni numero stampato (9 combinazioni della classifica, 720 coppie
del testa a testa, 145 righe dei reparti). Trovati e corretti tre difetti — MOTM della forma
a zero, valori grezzi sotto i pezzi del testa a testa, tentativi di carriera diversi fra
indice e colonna: dettagli nel README, «Il ricalcolo indipendente». Il ricalcolo è diventato
`test_indice.js` (in CI, non in `giro.sh`: come `test_sicurezza.js`, un difetto del test non
deve fermare l'archiviazione).

Effetto nella vista predefinita: ordine invariato, punteggi fino a +0,8 (ktm-008).
Bagherese_95 e brizeer87, che non hanno ancora segnato, perdono 0,5 e 0,3 punti di storico:
il loro 0% di tiri ora conta per i tiri fatti davvero invece di valere la media del club.

Le misure di affidabilità del punto 5 non ne risentono: `affidabilita.py` non usa il codice
della pagina, rifà i conti dalle righe del database (verificato il 28/10/2026).

## Passaggi tentati a partita nella sezione Giocatori (28/10/2026)

Chiesto da Peppe: «passaggi per partita». Misurato prima (stabilissimo, +0,85, ma nessun
legame con la vittoria, e premia gli attaccanti più dei centrocampisti) e deciso da Peppe:
**solo un dato da guardare, non conta nell'indice**, e sui passaggi **tentati**. Colonna da
aggiungere nella tabella Giocatori e casella nella scheda. Dettagli nel README.

## VRT_ernestino rimesso in rosa (28/10/2026)

Segnalato da Peppe: mancava fra i giocatori. Era in `ex_giocatori` dal 21/08/2026 (FC 26),
ma in FC 27 gioca dal 02/10/2026: 48 partite, ancora membro del club secondo EA. Tolto dalla
lista e assegnato ai **Centrocampisti** (scelta di Peppe; EA lo segna «midfielder» in 46
partite su 48). Entra sesto nell'Indice di Forza. In rosa risultano 46 partite e non 48: le
due disconnessioni (0 secondi, voto 3,0) si tolgono anche dalla carriera, come per tutti.

**Fatto il 10/11/2026** (Peppe: «l'avviso mi piace»): un avviso automatico quando un nome di
`ex_giocatori` torna a comparire nelle partite del titolo attivo. Campo `avvisi` del battito,
letto dal controllo delle 9:45 e delle 23:45 (README, «Chi ha lasciato il club»).

## Record, scalata e resoconto della serata (28/10/2026)

Chiesto da Peppe: qualcosa che renda tutto più appassionante. Proposte misurate prima (le
rivalità non reggono: 4 avversari ritrovati su 163; le coppie affiatate sono probabilmente
rumore), poi fatte le tre scelte da lui: sezione **Record** (squadra e personali), **scalata**
con promozioni e retrocessioni, **resoconto della serata in home** — niente bot Telegram.
Dettagli e regole nel README, «Record e scalata». Nuovo `test_record.js`, in CI.

**Deciso il 10/11/2026**: l'intestazione scriveva «Divisione 3», ma quel numero è il
`best_division` di EA, un dato dei playoff (verificato il 28/10/2026), non la divisione in cui
si gioca. Peppe: l'intestazione è «Lentoni» e basta. Tolto dal suggerimento sopra il nome e
dall'immagine da condividere (README, «L'intestazione»).

## Carriera nel club, e la rosa di FC 26 ritrovata (29/10/2026)

Chiesta da Peppe: la carriera di ognuno titolo per titolo e in totale. Scelte sue: chi è nel
club oggi (la rosa di FC 27), voce di menu più riquadro nella scheda. Costruendola si è visto
che il 18/09/2026 EA ha azzerato la carriera di FC 26 di sei giocatori principali, e la pagina
d'archivio di FC 26 li aveva persi dalla rosa: corretto (lettura con più partite, non
l'ultima), con il permesso di Peppe. Dettagli nel README, «Carriera nel club». Nuovo
`test_carriera.js`, in CI; `TestCarriera` in `test_pipeline.py`.

Nell'archivio di FC 26 chi ha giocato solo FC 27 compare nella Carriera senza link: lì non ha
una scheda da aprire.

## Dati dell'avversario: si archiviano dal 04/11/2026

Chiesto da Peppe: quali altri dati si possono estrarre. Misurato sul grezzo di EA:

| Dato | Esito |
| --- | --- |
| giocatori veri avversari, loro tiri, passaggi, contrasti, ritiri | utili, e si perdevano dopo 15 partite: **ora si archiviano** (`ingest.py`, README «Struttura del database») |
| quanti eravamo in campo | 32–62% di vittorie senza andamento: rumore |
| stanchezza a fine serata | nessun calo (4ª partita 52%, 3ª 31%): rumore |
| numero di stagione e di partita, eventi, attributi del pro, tempo inattivo | sempre 0 o vuoti: inutili |

Nelle 15 partite recuperate si gioca spesso in netta superiorità (9 contro 2, 9 contro 3) e si
perde lo stesso, e il 3-0 del 02/11 è una vittoria per ritiro dell'avversario.

**Misurato il 20/12/2026**, su 501 partite FC 27 con i dati (447 senza i 54 ritiri):

| Domanda | Misura | Deciso |
| --- | --- | --- |
| superiorità numerica | conta quanti sono loro (2-3: 49% di vittorie, 4: 37%, 5 o più: 25%) e soprattutto il loro skill rating; a parità di avversari quanti siamo noi non si vede | niente in pagina: farebbe credere che basti essere in tanti |
| tiri concessi | 6,8 a partita contro 2-3 avversari, 7,9 contro 5 o più | niente: l'aggregato di EA è la somma dei soli umani, i tiri della CPU non ci sono |
| possesso (quota di passaggi) | 55% di vittorie sopra il 70%, 21% sotto il 50%, ma tenendo conto di livello e numero di avversari non si distingue dal caso | niente: anche i passaggi sono dei soli umani |
| ritiri | 51 vittorie e 3 sconfitte; le vittorie passano dal 43,5% al 37,4% senza | né segnati né tolti dai record (Peppe, 22/12) |

**Deciso il 22/12: i ritiri restano come le altre partite, anche nei record, e non sono
segnati.** Il segno «per ritiro» in Partite è stato online per qualche ora il 22/12 e poi tolto
su richiesta di Peppe. Il 20/12 la scelta di lasciarli nei record poggiava su una misura
sbagliata: «cambiano due record di una partita sola», contata con una regola scritta a
mano invece che con `calcolaRecord` della pagina. Rifatto il 22/12 con la funzione della pagina
(FC 27, 523 partite di cui 58 per ritiro), ne cambiano sette su sedici:

| Record | Con i ritiri | Senza |
| --- | --- | --- |
| Vittorie di fila | 6 | 5 |
| Partite di fila senza perdere | 9 | 8 |
| Partite di fila senza subire gol | 3 | 2 |
| Più vittorie in una serata | 8 | 6 |
| Più gol in una serata | 41 | 34 |
| Gol in una serata (giocatore) | 16 | 14 |
| Partite di fila a segno (giocatore) | 8 | 7 |

Restano uguali vittoria più larga, gol in una partita, skill rating e i sei record personali di
una partita. In FC 26 i ritiri sono 31 su 180 e i record che cambiano otto. Peppe li ha visti e ha
deciso di lasciare tutto com'è.

**Terzo restyling: interfaccia "grafite" sobria, con barra laterale (04/11/2026).** Dopo le tre
direzioni scartate (troppo "a tema"), Peppe ha chiesto un'interfaccia seria ma facile da usare,
sempre scura, e ha approvato la seconda proposta ("direzione giusta") con una richiesta: pagina
da telefono meglio organizzata. Cosa e' cambiato, e perche':

- **Struttura.** Barra laterale fissa su schermi larghi (>= 901px); sul telefono una barra in
  basso con le quattro pagine d'uso quotidiano (Home, Partite, Serate, Giocatori) e "Altro", che
  apre il menu completo come pannello dal basso. Il menu a hamburger e' sparito. `#sideDrawer`,
  `#navLinks`, `#navSearch` e `#drawerOverlay` sono rimasti con gli stessi id: sono l'unico
  elemento che cambia forma fra i due schermi, non due menu da tenere allineati.
- **Un solo colore d'accento** (azzurro `#6ea2ff`); `--accent-2` e' ora uguale a `--accent` apposta,
  cosi' tutte le regole che li usavano insieme restano valide. Il resto del colore e' per i
  significati: vittoria, sconfitta, pareggio, oro.
- **Ruoli: pallino + testo**, non piu' pillola piena. Il centrocampista e' verde acqua e non
  azzurro (come nella bozza di design) perche' l'azzurro e' l'unico accento della pagina e i due
  si sarebbero confusi.
- **Font Geist incorporato** (`modello/geist-sub.woff2`, data URI). Ha richiesto `font-src data:`
  nella CSP; jsdom non applica la CSP, quindi il font va verificato in un Chromium vero (fatto:
  `document.fonts.check` vero, nessun errore di CSP in console).
- **Home riordinata**: andamento del rating in testa (numero grande + variazione nel periodo),
  poi le schede (lo skill rating e' uscito dalla fila perche' e' gia' il numero grande), resoconto
  e novita', forma recente. La forma e' ora una fila di barrette (212 partite non stanno piu' in
  sette righe di quadrati), con la lettera ancora nel DOM ma invisibile.
- **Date**: "Aggiornato il 4 novembre alle 01:31" (ora italiana) al posto dell'istante ISO con
  microsecondi. Se la data non si legge resta il testo originale, mai una data inventata. Le
  etichette dell'asse del grafico sono corte; l'intera, con l'ora, resta nel tooltip.
- **Telefono, classifiche**: le tabelle con la colonna del rango diventano righe compatte (nome in
  evidenza, il resto su una riga che va a capo) invece di una scheda alta quasi una schermata a
  giocatore. Le barre dei filtri scorrono in orizzontale. Due commenti di Peppe sulla bozza
  (blocco "Ordina per" confuso, numeri dei gol troppo grandi) sono stati recepiti qui, non nella
  tavola di design.
- **Emoji**: tolte da navigazione, resoconto, pulsanti e intestazioni; restano medaglie dei primi
  tre, icone dei traguardi nella scheda giocatore e `⭐` dei migliori in campo, perche' portano
  un significato. `test_record.js` non cerca piu' il `⚽` all'inizio della riga dell'esito.
- **Frase "solo giocatori con almeno 0 partite"** nascosta quando la soglia e' 0.

Non ancora fatto: i tab della Home su telefono (andamento / serata / forma in schede separate) e
la sezione "Piazzamenti" come blocco proprio; senza piazzamenti registrati il riquadro sparisce.

**Tolto dalla pagina il riquadro "salute dell'archivio" (04/11/2026).** Era il blocco in cima a
Partite con archiviate / giocate secondo EA / percentuale salvata / "nessuna partita mancante
nelle ultime 48 ore": roba per chi gestisce il progetto, non per chi guarda la dashboard
(Peppe: "tutto cio e' per noi, non per chi visualizza"). `DATA.saluteArchivio` e il suo calcolo
restano, e i controlli sul buco di partite restano dove erano (battito, task pianificati,
`TestSaluteArchivio`): e' sparita solo la presentazione. Se serve di nuovo a colpo d'occhio, la
strada e' un punto di stato fuori dalla pagina pubblica, non un riquadro nella sezione Partite.

## Controllo dei dati dopo ogni aggiornamento (04/11/2026)

`controllo_dati.py` gira in `giro.sh` dopo i controlli di apertura e prima di pubblicare. Legge
i numeri dentro la pagina appena generata e li confronta col database con SQL semplice.

| Cosa confronta | Perché |
| --- | --- |
| partite della pagina = partite del database (id, gol, esito) | una partita persa o doppia non dà errore, dà solo numeri sbagliati |
| esito (V/P/N) coerente con i gol | il database può contraddire se stesso |
| contatori del club = ultimo scaricamento, V+P+N = partite giocate | è il riferimento indipendente di EA |
| ultimo punto dello storico = valore attuale | il grafico non deve finire altrove |
| gol e assist della rosa = ultimo scaricamento | non per un titolo chiuso: ha la rosa di un'altra data (25 differenze legittime misurate su `fc-26.html`) |
| valori impossibili (voto fuori 0–10, riusciti > tentati, gol negativi) | sono dati rotti, non dati strani |

**Non controllato apposta:** i gol dei giocatori contro quelli della squadra. Misurato: 29
partite su 212 non sommano (autogol, giocatori usciti dall'elenco). Un controllo che suona
sempre blocca la pagina per niente; c'è un test che fissa che non esista.

**Come si legge:** uscita 1 = i numeri non tornano, si pubblica solo il database e il battito
dice `numeri della pagina non coerenti con il database`; il log elenca quale partita o giocatore.
Uscita diversa da 0 e 1 = il controllo stesso non è partito: non blocca l'archiviazione, perché
una rete di sicurezza rotta non deve fermare le partite. Provato che sa fallire: `TestControlloDati`
rompe una cosa alla volta (gol, partita tolta, partita aggiunta, esito, contatore, rosa, voto).

## Home su telefono: tre schede (04/11/2026)

Sotto i 900px la Home mostra una scheda alla volta — Andamento (grafico e numeri), Serata
(resoconto, novità, condividi), Forma — scelta con una barra in alto. Si parte da
Andamento, tranne durante una serata (sotto, 05/11/2026). Su schermo largo la barra non c'è e si vede tutto insieme, come prima. La scelta la
fa solo il CSS leggendo `body[data-home-tab]`; il JavaScript cambia l'attributo. `test_apertura.js`
verifica che i clic lo cambino (il CSS non si può provare in jsdom: schede viste a 390px in Chromium).

## Home: serie, forma, serate sul grafico, serata in corso, icona (05/11/2026)

Cinque proposte fatte guardando la pagina dopo il restyling, tutte accettate da Peppe. Il
perché di ognuna è nel README, «La Home».

- «Serie in corso» diceva **0 imbattuta** dopo quattro sconfitte: i contatori di EA non
  hanno le serie negative. Ora si conta sull'archivio, come i Record.
- La fascia unica per serata sul grafico **non funzionava**: provata a occhio, copriva quasi
  tutto, perché lo storico ha punti quasi solo durante le serate. Diventata verde/rossa per
  saldo. Delta controllati a mano contro lo storico per quattro serate fra il 31/10 e il 04/11.
- **Installazione sul telefono: provata da Peppe il 05/11/2026 su un telefono vero, funziona.**
  (Android: menu ⋮ → «Installa app» o «Aggiungi a schermata Home»; iPhone: Condividi →
  «Aggiungi a Home».) Prima si era potuto provare il manifest solo in Chrome desktop.
- **Giocatore del mese: proposto e lasciato fuori** perché andava contro la decisione del
  23/08. Poi istituito da Peppe lo stesso giorno (sotto, e «Decisioni prese»).

## Giocatore del mese (05/11/2026)

Il primo dell'Indice di Forza calcolato sulle sole partite del mese (`indiceSuPartite`, la
stessa funzione della forma), fra chi ha giocato almeno un terzo delle partite del mese. Il
mese è quello della serata. Nella pagina POTM (stava nei Record, spostata il 05/11 su richiesta di
Peppe): prima l'albo d'oro a tessere, poi la corsa del mese in corso (rifatta due volte
il 05/11: la prima non faceva capire quale fosse il mese corrente, la seconda era anonima e
metteva in risalto il primo del mese in corso). Prima di ritoccarla, un modello da approvare. In Home solo l'annuncio, il giorno 1 del mese dopo (chiesto da Peppe: la
sezione non doveva stare fissa in Home).

Al primo calcolo **Pesix_97 vince tutti e tre i mesi** (settembre 51,9, ottobre 52,7, novembre
in testa con 53,2), con 8-10 punti sul secondo. Detto a Peppe prima di pubblicare: è il
risultato dell'indice, non un difetto, ma un premio che va sempre allo stesso giocatore dice
poco. Se diventa un problema, la leva è decidere cosa si vuole premiare, non ritoccare i pesi.

Lo storico delle vittorie (chiesto da Peppe il 05/11/2026, «anche in maniera retroattiva»)
conta **solo FC 27**: scelta sua, fra tre (due premi per settembre, uno su partite unite, solo
FC 27). Al 05/11: Pesix_97 2 (settembre e ottobre). FC 26 avrebbe dato 2 a FFLI_Adriano
(agosto 58,6, settembre 1–9 56,8): restano visibili nell'archivio di FC 26.

## Divisione 1, e la festa in Home (07/11/2026)

Per la prima volta nella storia del club. Festa in Home con i 6 eroi (titolari di tutte e
quattro le partite della promozione), che resta finché non si retrocede; poi nei Record.
`traguardi.json` (congelato) e `test_traguardi.js`. Dettagli nel README, «Traguardi storici».

**08/11/2026: la festa in Home è tolta.** Chiesto da Peppe: il traguardo resta solo nei
Record, nella riga corta che c'era già (scelta sua fra questa e spostare lì il pannello
intero).
Per un traguardo futuro basta aggiungere una voce a `traguardi.json`.

## La pagina ferma due volte la notte della Divisione 1 (07/11/2026)

Alle 22:58 e alle 00:44 UTC il ciclo ha pubblicato solo il database: «i numeri della pagina
non tornavano». Riprodotto con il codice e il database di quei giri: erano i due giri in cui
EA aveva restituito letture vecchie (Ironman-6-6 a 71 partite quando l'archivio ne contava
74). La pagina usava la lettura con più partite, quella giusta (regola del 29/10/2026);
`controllo_dati.py`, nato il 04/11/2026, usava l'ultima. Due controlli con due regole per la
stessa cosa: confrontare cose non confrontabili, di nuovo. Corretto il controllo, con un test
che simula quella lettura vecchia (visto fallire con il controllo di prima); sui due database
di quella notte il controllo corretto dà «i numeri tornano». Nessun dato perso: le partite
erano entrate, era ferma solo la pagina, per un giro.

## Capitano, intestazione, avviso sugli ex giocatori (10/11/2026)

Chieste da Peppe in un messaggio solo. Il capitano (Pesix_97) si vede in ogni sezione con una
«C» dorata, messa da una funzione sola e non punto per punto; l'intestazione è «Lentoni» e
basta; gli ex giocatori tornati a giocare vengono segnalati nel battito. Il perché e i limiti
sono nel README («Il capitano», «L'intestazione», «Chi ha lasciato il club»). Da ricordare:

- il capitano è scritto in `roles.json`: se cambia, si cambia lì e la pagina lo segue;
- **il segno si vede solo dove il nome compare come testo del suo elemento**: una frase che lo
  contiene in mezzo ad altre parole («a Pesix_97», «POTM di Pesix_97») non lo riceve, apposta;
- l'avviso sugli ex si ripete a ogni controllo del battito finché il nome non è tolto da
  `ex_giocatori`: è voluto, non si perde per strada;
- il campo `data-piattaforma` sul `<body>` esiste solo perché un test controlla che la pagina
  dichiari la piattaforma del titolo attivo e non quella di uno vecchio.

## Livello degli avversari: confronto nello stesso momento (11/11/2026)

Chiesto da Peppe: vedere lo skill rating di ogni avversario al momento dell'incontro. Quel
valore non esiste per le partite vecchie (la fonte non ha storico, e ricavarlo dal nostro
guadagno non regge: README, «Il livello degli avversari»). Misurandolo è venuto fuori che il
riquadro in Avversari confrontava l'avversario con il nostro skill rating di oggi: 180
partite su 252 «contro più deboli», e meno punti contro chi era alla pari che contro i più
forti. Corretto, su scelta di Peppe, con il nostro valore dello stesso istante della loro
lettura; stessa correzione nelle curiosità dei giocatori. Nuovo `test_avversari.js`, in CI.

Lasciato fuori da Peppe («troppo poco per quello che porta»): salvare lo skill rating
dell'avversario dentro ogni partita, colonna «Livello» e l'elenco per club.

## Allineamenti: barra della Home, celle su telefono, schede dei numeri (11/11/2026)

Segnalato da Peppe: in alcuni riquadri il testo non sembrava centrato. Giro di tutte le
pagine a 375px e 1280px; tre difetti, tutti nel CSS (`modello/stile.css`, il perché accanto a
ogni regola):

| Dove | Causa | Ora |
| --- | --- | --- |
| barra Andamento/Serata/Forma (telefono) | pulsanti flex: `text-align:center` non ha effetto, il testo stava a sinistra | `justify-content:center` |
| tutte le tabelle su telefono | cella flex con `space-between`: con più di un pezzo (pallino + testo, «51.0» + «(30 pt)», data + «eguagliato da») quello di mezzo finiva al centro | cella a blocco, etichetta che flotta a sinistra, valore che scorre a destra; nascoste le celle vuote |
| schede dei numeri in Home (schermo largo) | un'etichetta a capo spingeva giù il suo numero; il Bilancio tagliato | numero in fondo alla scheda; sempre due file (4 + 3), scelta di Peppe |

Da ricordare: in fila da sette le schede **non stanno a nessuna larghezza**, perché la pagina
si ferma a 1320px (al massimo 137px di testo per scheda contro i 148 di «111V 40P 107S»).
La giustificazione in senso stretto (`text-align:justify`) non è stata usata apposta: nei
riquadri stretti apre buchi fra le parole. Nessun test in jsdom vede il CSS: verificato nel
browser, misurando gli spazi e guardando le pagine.

## POTM: in corsa da 15 partite, non da un terzo del mese (16/11/2026)

Chiesto da Peppe: il concetto resta, ma la soglia diventa un numero preciso. Misurato prima di
pubblicare, con la pagina rigenerata:

| Mese | Prima (un terzo) | Ora (15) | Vincitore |
| --- | --- | --- | --- |
| settembre FC 27 (48 partite) | 16 | 15 | Pesix_97, invariato |
| ottobre (137) | 46 | 15 | Pesix_97, invariato |
| novembre in corso (108 al 16/11) | 36 → 10 in corsa | 15 → 14 in corsa | Pesix_97 in testa |

Entrano in corsa a novembre ilmillejr (27 partite, terzo con 48,6), Ocirne_1197,
domenicocasaburi e YnotPa84. Nell'archivio di FC 26 cambia solo la soglia, non i vincitori.

Il dubbio, detto a Peppe prima di pubblicare: la quota era stata scelta apposta perché i mesi
hanno volumi molto diversi (README, «Giocatore del mese»), e su 15 partite pescate a caso
l'indice di un titolare oscilla di circa ±6 punti (±4 su 30, ±2-3 su 45), più del distacco
abituale fra primo e secondo. Misurato quindi sui mesi chiusi, ricampionando le serate di
ogni mese 300-400 volte e contando quante volte vince lo stesso:

| Regola | ago FC 26 | set FC 26 | set FC 27 | ott | nov (in corso) |
| --- | --- | --- | --- | --- | --- |
| un terzo | 64% | 92% | 91% | 99% | 94% |
| 15 | 76% | 96% | 93% | 67% | 83% |
| 20 | 74% | 92% | 90% | 72% | 86% |
| 15 + correzione n/(n+15) verso la media del mese | 61% | 96% | 96% | 97% | 98% |
| 15 + almeno 5 serate | 71% | 94% | 94% | 69% | 87% |

Nessuna regola cambia un vincitore. Il solo caso fragile è ottobre: con 15 entra eredes (25
partite in **7 serate**, 51,3 contro il 52,8 di Pesix_97 su 128). Non è un episodio fortunato
ma un rendimento su un campione medio, e il terzo era «stabile» solo perché lo escludeva.

Scartate, con il motivo:

- **la correzione verso la media** (K=10 o 15): toglie il caso di ottobre, ma premia la
  presenza — in agosto il margine di FFLI_Adriano (55 partite) su Pesix_97 (101) scendeva da
  4,3 a 2,3 punti — e il punteggio del POTM smette di essere l'indice del mese. Peppe: non si
  vuole premiare né chi gioca molto più degli altri né chi fa poche partite bene;
- **un minimo di serate**: eredes le supera tutte, non cambia niente;
- **20 invece di 15**: cambia poco (ottobre 72% invece di 67%) e apre la corsa una serata dopo.

Il prezzo accettato: la corsa è vuota per le prime 2-3 serate del mese, e un mese con meno di
15 partite non assegna il premio. Gli script dell'analisi non sono nel repository: erano
esplorativi, e il calcolo è quello di `indiceSuPartite` letto dalla pagina.
`test_indice.js` ha la soglia scritta a mano (`MIN_MESE`): se cambia, va cambiata anche lì.

## Il task della conferma serate non pubblicava (17/11/2026)

La conferma della serata del 16/11 (`163fb79`) è rimasta solo in locale: il task pianificato
`lentoni-conferma-serata` (istruzioni in `C:\Users\gseid\Claude\Scheduled\lentoni-conferma-serata\SKILL.md`,
fuori dal repository) aveva le istruzioni ferme al 23/08/2026 — «per pubblicare serve il token,
chiediglielo» e «NON fare push» — scritte prima che il token andasse nel file delle credenziali
(02/09). Ha fatto esattamente quello che diceva: pull alle 10:04 UTC, commit alle 10:09, nessun
push. Pubblicato a mano lo stesso giorno.

Riscritte con Peppe: cartella `C:\dev`, `python` invece di `python3`, `PYTHONIOENCODING=utf-8`,
tutti i test prima di pubblicare, push con la riga che esclude Git Credential Manager, e alla
fine il controllo che `git status -sb` non dica «ahead». Da ricordare: **quelle istruzioni non
le vede `TestDocumentazioneAllineata`**, perché non stanno nel repository. Quando cambia il modo
di pubblicare o la cartella, vanno aggiornate a mano anche lì.

## Giocatori e Carriera sul telefono: elenco invece di tabella (18/11/2026)

Peppe: la vista da telefono era ancora troppo tabellare, soprattutto aggiungendo colonne in
Giocatori. Bozza approvata il 18/11/2026: riga compatta con il numero dell'ordinamento in
grande, riga che si apre al tocco, un pulsante con pannello dal basso al posto di «Ordina per» e
«Aggiungi colonne». Stessa vista per la Carriera. Dettagli e perché nel README, «Giocatori sul
telefono»; controllo nuovo `test_telefono.js` (in CI), visto fallire su quattro rotture: numero
grande sbagliato, tessere col doppione, tocco sul pulsante della scheda, totale di carriera.

Visto durante la prova: ordinando per «% vittorie» in cima finiva un giocatore con 4 partite
(75%), sopra i titolari — il caso «campioni piccoli pesati come quelli grandi» del CLAUDE.md,
uguale sul computer, perché la soglia della rosa per FC 27 era 0. **Peppe l'ha portata a 10
lo stesso giorno** (`MIN_GAMES_PER_TITOLO`): escono dalla rosa Bagherese_95 (3) e brizeer87 (4),
la rosa passa da 17 a 15. Restano in Carriera, che elenca chi è nel club su tutti i titoli:
se debbano uscire anche da lì non è stato chiesto.

Fatte lo stesso giorno anche Partite e Serate, sotto.

## Partite sul telefono: elenco per serata (18/11/2026)

Bozza approvata da Peppe: partite raggruppate per serata con il saldo, una riga per partita,
filtro Campionato/Playoff, pagelle compatte nella partita aperta. Il tipo in italiano anche sul
computer (unica modifica visibile lì). Dettagli nel README, «Partite sul telefono». Controlli
aggiunti a `test_telefono.js`, visti fallire su cinque rotture (serata per data di calendario,
saldo con i pareggi contati come vittorie, saldo sul tipo sbagliato, voto sbagliato, tipo non
tradotto sul computer). La rottura del saldo sul tipo sbagliato **passava** coi dati veri:
nessuna serata di FC 27 mescola campionato e playoff. Il test ora ne crea una quando manca.

## Serate sul telefono, e il pareggio di nuovo «P» (18/11/2026)

Bozza approvata da Peppe: calendario più basso, riepilogo in quattro riquadri, partite e
giocatori della sera in righe, «mostra tutte» oltre la quinta partita. Dettagli nel README,
«Serate sul telefono». Trovata nel farlo un'incoerenza introdotta poche ore prima: Partite sul
telefono scriveva il pareggio «N», il resto della pagina «P». Corretto, e il test ora lo
controlla. Controlli aggiunti a `test_telefono.js` (tutte le 52 serate), visti fallire su cinque
rotture: saldo del riquadro, soglia del «mostra tutte», media voto, tasto che non mostra, «N».

Con questo le quattro pagine d'uso quotidiano (Home era già stata rifatta il 04/11) sono
tutte pensate per il telefono. Delle sezioni del menu «Altro», fatta Record (sotto).

## Record sul telefono (18/11/2026)

Bozza approvata da Peppe: un record per riga, valore in grande a destra, chi/quando/eguagliato
sotto il nome. Traguardi e Scalata invariati. Dettagli nel README, «Record sul telefono».
Controllo aggiunto a `test_record.js` (non a `test_telefono.js`: lì c'è già il ricalcolo da
zero), visto fallire su quattro rotture; quella dell'etichetta «battuto» solo nella simulazione.

Restano da guardare sul telefono le altre voci di «Altro»: Indice di Forza, POTM, Formazione,
Scheda osservatore, Avversari e il resto (Carriera è già fatta).

## Le voci di «Altro» guardate sul telefono, e Avversari rifatta (18/11/2026)

Misurate a 375px una per una. POTM e Pagellone vanno bene così (già elenco e testo). Da
rifare, in quest'ordine: Avversari (115.370px), Indice di Forza (33.190px, sette tabelle a
schede da 11 righe), Vittorie e sconfitte e Scheda osservatore (indicatori a schede da 4-5
righe), Riepilogo (il grafico «margine di gol» ha le etichette sovrapposte e non si legge) e
Formazione (sotto il campo, dieci schede che ripetono il campo).

Avversari fatta: bozza approvata da Peppe, dettagli nel README, «Avversari sul telefono».
Controlli in `test_telefono.js`, visti fallire su sei rotture; quella della ricerca solo dopo
aver aggiunto una ricerca larga (vedi README). Aperta, non toccata: «Bestia nera» e «Vittima
preferita» poggiano su avversari con 2 partite (14 su 297), quindi oggi dicono poco — se
tenerle è una decisione di Peppe.

## Indice di Forza sul telefono (18/11/2026)

Bozza approvata da Peppe, con i reparti uno alla volta (l'alternativa, tutti aperti a lista,
gli era stata detta: circa 3.500px invece di 1.000, nessun tocco). Da 33.190px a 3.865px.
Dettagli nel README, «Indice di Forza sul telefono». Controlli in `test_telefono.js`, visti
fallire su otto rotture. Restano, sul telefono: Vittorie e sconfitte, Scheda osservatore,
Riepilogo (il grafico) e Formazione.

## Le ultime voci di «Altro» sul telefono (24/11/2026)

Peppe ha chiesto di farle tutte insieme («fai tutto adesso»), senza bozza per ciascuna: Vittorie
e sconfitte, Scheda osservatore, Riepilogo (grafico dei margini sostituito da un elenco a barre
solo sul telefono) e Formazione. Dettagli e misure nel README, «Le ultime voci di Altro sul
telefono». Cinque controlli nuovi in `test_telefono.js`, visti fallire su dieci rotture; quella
della «stima» in Formazione solo dopo aver aggiunto la copia della pagina senza difensori.
Con queste, tutte le voci del menu sono state guardate sul telefono.

## La fonte rifiutava il nostro User-Agent (27/11/2026)

Peppe ha segnalato partite visibili sulla fonte e assenti nell'app «da ieri». Il battito diceva
`fonte: irraggiungibile`, 113 giri di fila dal 26/11 10:51 UTC; la stessa richiesta da PC dava
403 con `Mozilla/5.0` e 200 con un User-Agent completo di Chrome. Nel feed c'erano 8 partite di
playoff non archiviate (26/11 e 27/11). Correzione pubblicata la sera stessa, in orario di
gioco, con il suo consenso: il ciclo non archiviava comunque niente e la fonte tiene solo le
ultime 10 partite per tipo. Vedi README, «Irraggiungibile non vuol dire sempre caduta».

Perché nessuno se n'è accorto prima di Peppe. I due controlli su claude.ai che leggono il
battito (`Lentoni controllo battito`, `Lentoni guardia partite`) sono girati ogni giorno, e
quello del 27/11 alle 09:46 il guasto l'aveva visto e descritto bene («fonte caduta da circa
22 ore, 70 giri falliti»). Poi ha chiuso con «non ho uno strumento dedicato alle notifiche
push»: le istruzioni dicevano di notificare, ma l'esecuzione non aveva lo strumento per farlo.
Le esecuzioni stanno nella pagina della routine su claude.ai (Pianificate → la routine →
Cronologia), che si apre come chat.

Una diagnosi sbagliata da ricordare. La sera stessa, dall'elenco delle esecuzioni dello
strumento `RemoteTrigger` (`list_runs`), fermo al 12/11, si era concluso «non partono più dal
13/11». Era falso: quell'elenco non mostra queste esecuzioni. Era un'assenza letta come un
dato, l'errore descritto in CLAUDE.md.

Rimedi del 28/11/2026, su richiesta di Peppe («lo voglio sul telefono, il PC non è sempre
acceso»):
- le istruzioni dei due controlli, modificate dalla pagina della routine. La prima riga della
  risposta è il messaggio («Lentoni ok:» / «Lentoni GUASTO:»), e la notifica dello strumento si
  usa solo se c'è. Il controllo delle 09:45 scrive ogni mattina, anche se va tutto bene: se
  una mattina non arriva niente, è fermo il controllo. Copia del testo in
  `.claude/istruzioni-controllo-battito.txt` e `.claude/istruzioni-guardia-partite.txt` (non
  versionati);
- l'avviso da GitHub (`allarme.py`, `sentinella.yml`, vedi README, «L'avviso parte da
  GitHub»), che non dipende da claude.ai.

Da verificare: la notifica «Lentoni ok» del 28/11 alle 09:45 deve arrivare sul telefono di
Peppe. Se non arriva, la prima riga della risposta non basta e va trovato un altro canale.

Aggiornamento 02/12/2026: **avvisi spenti tutti**, su richiesta di Peppe («se il tasto non
funziona me ne accorgo io»). Spento il controllo delle 09:45 su claude.ai (quelli delle 23:45 e
delle 02:00 lo erano dal 01/12) e l'avviso da GitHub (`SPENTO = True` in `allarme.py`); la
segnalazione #4 di stanotte, che era il blocco della fonte, va chiusa a mano da Peppe: il
token del progetto non ha il permesso sulle segnalazioni (403, provato il 02/12). Resta accesa la conferma delle
serate delle 11:00, che non è un avviso. Detto a Peppe prima di spegnere: da spento nessuno
segnala una pipeline rotta dopo il tasto né il ciclo fermo; dopo una pressione conviene
guardare che la pagina mostri le partite nuove. Se si torna a una fonte automatica (il
raccoglitore dal telefono), gli avvisi tornano utili e vanno riaccesi.

## Pulizia dopo il raccoglitore (09/12/2026)

Peppe ha provato il raccoglitore per una settimana («funziona perfettamente») e ha chiesto di
togliere ciò che il telefono ha sostituito. Misurato prima di togliere: dal 03/12 i 55 file
arrivati dal telefono li aveva elaborati tutti il giro partito col push, entro 142 secondi;
il ciclo programmato aveva fatto 130 giri a vuoto dal 07/12. Il tasto non è mai stato usato.

| Cosa | Decisione |
| --- | --- |
| ciclo programmato (4 partenze l'ora, 16 giri, 5h20) | tolto: un giro per esecuzione, solo da push o a mano, esecuzioni accodate (`TestWorkflowSoloArrivi`) |
| `sentinella.yml`, `allarme.py` | tolti (spenti dal 02/12) |
| il tasto | resta come riserva, si preme solo se il telefono non manda |
| conferma serate delle 11:00 | rifatta in cloud lo stesso giorno, vedi sotto |
| routine su claude.ai «Lentoni controllo battito» e «Lentoni guardia partite» (spente dal 02/12, leggono campi del battito che non indicano più un guasto) | cancellate da Peppe (verificato il 15/12/2026: non compaiono più fra le routine). Le cartelle in `C:/Users/gseid/Claude/Scheduled` sono avanzi: le versioni locali sono state cancellate il 14/10, le routine vivono tutte su claude.ai |

**La conferma serate era legata al PC, e lo si era detto sbagliato due volte.** La routine
«Lentoni conferma serata» aveva come dispositivo il PC di Peppe e lavorava nella cartella
`C:\dev` (`bound_device` e `folders` nella sua configurazione): partiva solo a PC acceso. Le
date lo confermano: nessuna esecuzione il 20–23/11, il 28–29/11 e il 04–08/12, e il 09/12
è partita alle 11:40 UTC invece delle 10:00, all'accensione. Per questo le serate in sospeso
erano diventate sette.

Peppe vuole confermare dal telefono, a PC spento. Il 09/12 è nata «Lentoni conferma serata
(cloud)» (`trig_011JrBRafkU8UxCQLEGv2JfT`): clona il repository, gira `serata.py --tutte`,
presenta le serate e aspetta la risposta di Peppe nella sessione, che si apre anche dall'app
Claude sul telefono. Alla conferma committa **solo `roles.json`** e lo spinge direttamente su
`main` (il proxy git del cloud non limita i rami; nessun file credenziali): il push di
`roles.json` fa partire il workflow, che rigenera la pagina. Niente `index.html` né
`lentoni.db` dal cloud, così non si scontra con i giri del telefono. La vecchia routine è stata cancellata da Peppe (verificato il 15/12/2026). Orario: `0 10 * * *` in UTC, cioè le 11:00 d'inverno e le
12:00 con l'ora legale. Provata a vuoto il 09/12 («Nessuna serata da confermare», 92
confermate): il push su `main` dal cloud è provato. La prima prova ha preso un 403 («Claude doesn't have
GitHub access to Pesix97/lentoni-dashboard»): il repository è pubblico, quindi il clone
funzionava senza permessi, ma per scrivere serve l'app GitHub di Claude, che non era
installata. Peppe l'ha installata solo su `lentoni-dashboard`, non su tutti i repository,
per tenere confinato un eventuale errore. Alla seconda prova (commit `705abd1`, riga vuota
finta in `roles.json`, e `2f89622` che la annulla) entrambi i push sono passati, e ognuno ha
fatto partire «Aggiorna dashboard Lentoni», chiuso con successo. La notifica sul telefono invece è provata (09/12, routine di prova «Lentoni
prova notifica»): alla terza prova, dopo che Peppe ha sistemato le impostazioni di notifica, è
arrivata e ha risposto «Ok» dall'app nove secondi dopo l'invio.

In sospeso: **un avviso dal telefono.** Ora che la fonte è di nuovo automatica, se il
raccoglitore smette di mandare durante una serata non lo dice nessuno. Detto a Peppe il 09/12:
l'avviso giusto sta nel raccoglitore (notifica Termux quando EA non risponde per più giri), non
su GitHub. Da fare più avanti, se lo vuole.

**Fatto in parte il 22/12/2026, chiesto da Peppe.** La sera del 21/12 GitHub ha risposto 500
alle scritture del telefono fra le 22:01 e le 23:02 UTC, senza dichiarare incidenti: due
partite sono arrivate un'ora dopo, e Peppe se n'è accorto guardando la pagina. Ora il
raccoglitore mostra una notifica dal secondo invio fallito di fila (README, «Il raccoglitore»,
«Gli avvisi»). Lo stesso giorno, sempre su sua richiesta, la stessa notifica anche quando EA
non risponde per due giri di fila, con un id suo. Resta scoperto il caso del telefono che si ferma: un programma fermo non può
avvisare, servirebbe un controllo da fuori. Sul telefono va rilanciato `installa.sh` e
installata l'app Termux:API da F-Droid.

Il battito resta, ma `ultimo_giro`, `interruzioni` e `fonte: irraggiungibile` non indicano più
un guasto (README, «Il battito»): `battito.py` porta ancora la logica pensata per il ciclo, da
semplificare se un giorno serve.

**I 30 «morti sul nascere» erano un falso allarme** (visto lo stesso giorno). Le due memorie del
battito hanno lunghezze diverse — 150 giri, 60 avvii — e con il ciclo da 20 minuti i giri
coprivano due giorni, gli avvii quattro: ogni avvio più vecchio del primo giro rimasto
risultava senza giri. Verificato su una fonte indipendente: i 20 run da push dell'elenco
avevano tutti pubblicato il loro commit entro cinque minuti. Corretto in `battito.py`: quando
la memoria dei giri è piena, un avvio più vecchio del primo giro rimasto non si giudica.
Sui dati veri l'elenco passa da 30 a 0.

## Pagellone 2026 in Home, Wrapped in una pagina sua (01/01/2027)

Chiesto da Peppe: le pagelle ironiche di Capodanno in Home al posto del Wrapped, che passa a una
voce di menu sua. Seconda eccezione datata alla regola «niente premi», come il pagellone di FC 26:
una tantum e congelata. Dettagli nel README, «Pagellone 2026».
