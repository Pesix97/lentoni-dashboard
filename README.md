# Dashboard club "Lentoni" (EA FC, PS5)

Statistiche del club Lentoni (titolo attivo FC 27, clubId `18510`; FC 26, `2703620`, è archiviato; piattaforma `common-gen5` = PS5),
raccolte dalle API pubbliche non ufficiali di EA e pubblicate come pagina web.

**Dashboard online:** https://pesix97.github.io/lentoni-dashboard/

Tutto si aggiorna da solo: il **telefono di Peppe** legge EA ogni venti minuti e manda le
partite nuove, e **i server di GitHub** le elaborano e pubblicano la pagina. Non serve tenere
acceso nessun computer.

---

## Come funziona

Il workflow `.github/workflows/aggiorna-dashboard.yml` esegue `giro.sh` **una volta**, quando
il raccoglitore (o il tasto) manda `arrivi/club.json`, quando cambia il codice, o a mano con
*Run workflow*. Non ci sono partenze programmate: fino all'08/12/2026 c'era un ciclo di sedici
giri da venti minuti con quattro partenze l'ora, nato per interrogare la fonte; dal 02/12 la
fonte non si interroga più, e il 09/12 è stato tolto dopo averlo misurato (vedi «Il
raccoglitore»). Ogni giro:

1. legge da `club.json` quale club interrogare;
2. guarda se è arrivato `arrivi/club.json`, mandato dal raccoglitore sul telefono o dal
   tasto (dal 02/12/2026 il ciclo non scarica più niente da sé, vedi «Il raccoglitore»); se
   non c'è, il giro finisce qui;
3. li scompone nei file che la pipeline si aspetta (`raw/`, non versionati);
4. `ingest.py` li scrive nel database `lentoni.db`, e `potatura.py` toglie subito il testo
   grezzo che nessuno legge più — era il **77%** del peso del file;
5. `avversari.py` archivia il livello dei club affrontati che il raccoglitore ha letto e
   messo nello stesso file (sotto un tetto duro di un minuto: è un arricchimento);
6. `generate_dashboard.py` rigenera `index.html`;
7. se qualcosa è cambiato compatta il database e committa, altrimenti non tocca nulla;
8. aggiorna il **battito** sul ramo `stato`.

### Il battito

Ogni giro riscrive `stato.json` sul ramo `stato`, anche quando non c'è niente da
pubblicare. Serve a distinguere "l'automazione è viva e non c'era nulla da fare" da
"l'automazione è morta": sul ramo principale le due cose lasciano la stessa identica
traccia, cioè nessuna.

Si consulta qui: **[stato.json](../../blob/stato/stato.json)**. È un ramo orfano riscritto
ogni volta, quindi la sua cronologia è lunga uno e non pesa sul repository.

```json
{ "ultimo_giro": "2026-08-25T05:00:00Z", "partite": 64,
  "fonte": "ok", "ultimo_successo_fonte": "2026-08-25T05:00:00Z",
  "fallimenti_di_fila": 0, "problema": null,
  "guasti_in_memoria": 1, "guasto_in_corso": false,
  "ultimo_guasto": { "fonte": "irraggiungibile", "partite": 59, "problema": null,
                     "da": "2026-08-25T03:00:00Z", "a": "2026-08-25T03:40:00Z", "giri": 3 },
  "storia": [ "..." ] }
```

**La memoria sta dentro il file, non nella storia del ramo.** Il ramo ha un commit solo per
scelta — così non cresce mai — ma il prezzo era che il battito diceva com'è *adesso*, non
com'è *andata*: un guasto notturno rientrato prima del mattino non lasciava traccia da
nessuna parte. Ed è proprio il caso che conta, perché in quelle ore le partite giocate
possono uscire dalla finestra delle dieci e sparire per sempre.

`battito.py` tiene quindi un registro di **cambiamenti**, non di campionamenti: finché i
giri raccontano la stessa cosa la voce esistente si allunga e il contatore `giri` sale, e
una voce nuova nasce solo quando qualcosa cambia davvero. Con cento voci si coprono mesi di
funzionamento regolare restando su pochi KB.

**Due memorie, perché le domande sono due.** Il registro per stato risponde a *"la fonte ha
mai smesso di rispondere?"*. Non risponde a *"l'automazione ha mai smesso di girare?"*, ed è
un'altra cosa: se il ciclo non parte non scrive niente, e nel registro per stato la voce
precedente si allunga e basta — sei ore di silenzio e sei ore di funzionamento regolare
producono la stessa identica riga.

Il 27/08/2026 è servito sapere proprio quello, e la risposta si è potuta solo **dedurre da
una media**: 51 giri dove ne erano attesi 78 in ventisei ore. Si sapeva che ne mancavano 27,
non dove. Da allora `giri_recenti` conserva l'istante di ogni giro senza accorpare, e
`interruzioni` elenca i vuoti oltre **un'ora e mezza** — sotto quella soglia è la
pianificazione di GitHub che salta un colpo, non un guasto.

**E chi ha fatto ogni giro.** Ogni giro porta anche `GITHUB_RUN_ID`, così `esecuzioni`
elenca i run del workflow partiti davvero, con quanti giri ha fatto ciascuno. Alla domanda
*«quanti run ci sono stati oggi»* si risponde leggendo il battito.

Serviva un modo di guardare le Actions, e la strada ovvia non funziona: **il connettore
GitHub sincronizza i file di un ramo, non la cronologia né i metadati** — quindi niente
esecuzioni (verificato sulla documentazione il 27/08/2026). Invece di aggiungere un accesso
esterno, è il workflow stesso a lasciare la propria traccia dove già scriviamo. Non serve
toccare il workflow: `GITHUB_RUN_ID` è già nell'ambiente di ogni esecuzione.

**E chi è partito senza arrivare.** Restava scoperto un caso: un run che muore *prima* del
primo giro non scriveva niente, quindi era indistinguibile da un run che GitHub non ha mai
lanciato. Sono due guasti opposti — il nostro codice che esplode contro la pianificazione
che salta — e senza distinguerli si cerca dalla parte sbagliata.

Dal 27/08/2026 il workflow scrive il proprio avvio nel battito **appena parte**, in un
passo separato prima del ciclo (`giro.sh --solo-avvio`). Confrontando `avvii` con
`esecuzioni` il quadro si chiude senza leggere i log:

| Cosa si legge | Cosa è successo |
| --- | --- |
| nessun avvio | il workflow non è mai arrivato al checkout — **o non è partito, o è stato cancellato mentre era in coda** |
| avvio senza giri (`morti_sul_nascere`) | il run è partito ed è morto subito |
| avvio con pochi giri | è stato ucciso a metà |
| avvio con tutti i giri | tutto regolare |

L'avvio più recente non conta mai fra i `morti_sul_nascere`: è quello in corso, e il suo
primo giro deve ancora arrivare. Contarlo produrrebbe un allarme ad ogni esecuzione, cioè
rumore continuo — il modo più sicuro di far ignorare un allarme vero. Il passo è
`continue-on-error`: è diagnostica, non deve poter fermare l'aggiornamento.

**Il limite della prima riga.** Il segno si scrive dopo il checkout, quindi un'esecuzione
cancellata *mentre è in coda* non lo scrive mai — ed è indistinguibile da una mai lanciata.
Il battito **restringe il campo, non lo chiude**: quando la prima riga è quella vera, le
Actions vanno guardate lo stesso, filtrate per `event: schedule`, e va guardato **l'esito**
delle righe, non solo se esistono. Vedi
[Quando il ciclo non gira](#quando-il-ciclo-non-gira) — quella distinzione è costata due
diagnosi sbagliate in una notte.

**Il battito distingue cinque guasti diversi**, che prima erano lo stesso silenzio:

| Sintomo | Significato |
| --- | --- |
| `ultimo_giro` vecchio di ore | l'automazione non gira più |
| `fonte: irraggiungibile` | l'automazione è viva, ma la fonte dei dati non risponde |
| `problema` valorizzato | la fonte risponde, ma la nostra pipeline si è rotta a valle |
| `interruzioni` non vuoto | l'automazione ha smesso di girare per un periodo, poi è tornata |
| `morti_sul_nascere` non vuoto | il workflow è partito ed è morto prima del primo giro |

**Dal 09/12/2026 tre righe su cinque non indicano più un guasto.** Senza ciclo programmato
si fa un giro solo quando arriva un file o cambia il codice: `ultimo_giro` vecchio di ore e
`interruzioni` sono normali (fra una serata e l'altra il telefono manda un file ogni sei
ore), e `fonte: irraggiungibile` vuol dire soltanto che quel giro non aveva un file da
elaborare (un push di codice). Restano significativi `problema` e `morti_sul_nascere`. Se
mancano partite, si guarda il registro del raccoglitore sul telefono (`--stato`), non il
battito.

Il secondo caso è quello che mancava, e conta perché **è indistinguibile da "non abbiamo
giocato"**: il ciclo continuerebbe a girare regolarmente scrivendo "fonte non
raggiungibile" in un log che nessuno legge, e il battito resterebbe verde perché diceva
solo "sono vivo". Ora il battito viene scritto **anche quando la fonte cade** — prima il
giro usciva prima di arrivarci — e porta da quanti giri consecutivi non risponde.

Perché è urgente e non cosmetico: EA espone solo le ultime 10 partite. Se la fonte resta
giù per una notte di gioco e nessuno se ne accorge, quelle partite escono dalla finestra e
sono perse per sempre.

**«Irraggiungibile» non vuol dire sempre «caduta» (27/11/2026).** Dal 26/11 alle 10:51 UTC la
fonte rispondeva **403 Forbidden** al nostro User-Agent corto (`Mozilla/5.0`) e 200 a quello
completo di un Chrome: il sito era su, rifiutava noi. Per il battito un 403 e un sito spento
sono la stessa cosa, perché `curl --fail` li tratta uguali, e il ciclo ha registrato 113 giri
falliti di fila in un giorno e mezzo, con le partite di playoff del 26/11 e del 27/11
visibili sul sito e assenti in archivio. Da allora `giro.sh` e `avversari.py` mandano lo
stesso User-Agent completo (`UA_FONTE`), e `TestUserAgentFonte` controlla che sia uguale nei
due file. (Tolti tutti e due il 02/12/2026, insieme a ogni richiesta automatica alla fonte: vedi
«Il raccoglitore».) Davanti a un «irraggiungibile» che dura, la prima prova è la stessa richiesta da un
PC con `-w "%{http_code}"`: 403 è un rifiuto, un timeout o un 5xx è un guasto del sito.

**Tolto il 09/12/2026**, insieme a `allarme.py` e `sentinella.yml`, spenti dal 02/12: i
paragrafi che seguono descrivono com'era e perché. Con il raccoglitore l'avviso utile è un
altro — il telefono che smette di mandare dati durante una serata — e va dato dal
telefono stesso, non da GitHub. Oggi c'è per metà: il raccoglitore avvisa quando EA non
risponde o l'invio a GitHub fallisce (vedi «Il raccoglitore», «Gli avvisi»), non quando il
telefono stesso si ferma.

**L'avviso parte da GitHub, non da fuori (27/11/2026).** Quel guasto il battito lo segnava
giusto, ma per un giorno e mezzo non è arrivato nessun avviso: Peppe se n'è accorto da solo.
I due controlli su claude.ai descritti sotto (23:45/09:45 e 02:00) sono girati, e quello
del 27/11 mattina il guasto l'aveva visto. Ma ha scritto di non avere uno strumento per le
notifiche push, quindi la notifica non è mai partita. Dal 28/11 le loro istruzioni mettono il
messaggio nella prima riga della risposta, e quello delle 09:45 scrive ogni mattina anche se
va tutto bene (vedi APPUNTI). Ora l'avviso lo dà anche chi vede il guasto, senza dipendere da un servizio esterno. `allarme.py` apre una segnalazione (issue, etichetta
`allarme-automazione`) che menziona Peppe, e l'app GitHub la manda sul telefono. Una sola
aperta alla volta; si chiude da sola con un commento quando il guasto rientra. Suona per:

| Guasto | Da quando | Chi lo vede |
| --- | --- | --- |
| fonte che non risponde | 60 minuti dall'ultima risposta | `giro.sh`, ad ogni giro |
| pipeline rotta (`problema`) | 60 minuti di guasto in corso | `giro.sh`, ad ogni giro |
| ciclo fermo | 90 minuti senza giri (`BUCO_MINUTI` del battito) | `sentinella.yml`, ogni ora a :43 |

Le soglie stanno sotto i ~190 minuti dopo cui EA (10 partite, una ogni 19 minuti) comincia a
perderne, anche aggiungendo il ritardo di chi guarda: `TestAllarme` lo verifica dai numeri
dei file. L'avviso ha un tetto di 20 secondi a giro (`ATTESA_ALLARME`), dentro il conto del
caso peggiore del ciclo: con 60 il ciclo avrebbe superato i 350 minuti di timeout.

Il limite: la sentinella è anch'essa una partenza programmata di GitHub, quindi uno scarto
per carico che fermasse tutto fermerebbe anche lei. Copre il caso del ciclo che si ferma
mentre la piattaforma lancia il resto. Perché la notifica arrivi serve l'app GitHub sul
telefono con le notifiche attive.

**Spento dal 02/12/2026, su decisione di Peppe.** Dal 29/11 la fonte rifiuta quasi tutti i
giri da GitHub e le partite arrivano dal tasto, che preme lui: l'avviso «la fonte non
risponde» suonava ogni notte per una cosa che sapeva già (l'ultima segnalazione, la #4, è
del 02/12 alle 02:53 UTC). In `allarme.py` c'è `SPENTO = True`: nessuno dei due chiamanti
legge il battito o chiama GitHub; `giro.sh` e la sentinella girano come prima. Insieme è
stato spento il controllo delle 09:45 su claude.ai. Il codice resta pronto, e
`TestAllarme` prova il percorso acceso anche da spento: per riaccenderlo basta `False`, e
va tolto `test_spento_non_chiama_github`, che esiste per non farlo riaccendere per sbaglio.
Quello che da spento nessuno segnala: una pipeline rotta dopo una pressione del tasto (il
tasto dice «salvato» quando il file è su GitHub, non quando la pagina si è aggiornata), e
il ciclo fermo.

**Storia: questi controlli sono stati spenti il 02/12/2026 e poi cancellati.** Dal raccoglitore
in poi nessun controllo legge il battito; l'avviso utile starebbe sul telefono (APPUNTI, «In
sospeso: un avviso dal telefono»). Il resto del paragrafo descrive com'era.

**Chi legge il battito, e quando.** (Durante il guasto della fonte del 26–27/11/2026 non hanno avvisato: l'esecuzione non aveva lo strumento per le notifiche push. Vedi «L'avviso parte da GitHub».) Due attività programmate **online**, che girano nel cloud e non
hanno bisogno del PC (dal 14/10/2026 le versioni locali dell'app sono state cancellate; sono
visibili e modificabili da `list_triggers`). **Notificano sul telefono quando c'è un guasto o un avviso, e quello delle 09:45 anche quando va
tutto bene (dal 28/11/2026)** (campo `avvisi`, vedi «Chi ha lasciato il club»); se va tutto bene
rispondono in una riga e non disturbano. Le email sono disattivate. Tre controlli, tre scopi:

| Task | Orario | A cosa serve |
| --- | --- | --- |
| `lentoni-controllo-battito` | 23:45 | arriva **prima** che si cominci a giocare: se l'automazione è ferma, si lancia il workflow a mano e la serata è salva |
| `lentoni-guardia-partite` | 02:00 | **in piena fascia di gioco**, ed è l'unico che può ancora salvare qualcosa mentre si è in tempo |
| `lentoni-controllo-battito` | 09:45 | il resoconto della notte, quando non c'è più niente da salvare ma c'è da capire |

Il controllo notturno è nato il 28/08/2026 da un vuoto misurato: fra le 23:45 e le 09:45
c'erano **nove ore scoperte**, tutte dentro la fascia in cui si gioca. Un guasto a metà
serata restava invisibile fino al mattino — e a 19 minuti a partita, tre ore di guasto
costano partite per sempre.

**Era all'01:10 e il 29/08 è stato spostato alle 02:00**, perché all'orario vecchio cadeva
nel punto sbagliato: i cicli programmati di quel giorno finivano attorno all'01:04, quindi
all'01:10 l'ultimo giro aveva cinque minuti e nessun allarme poteva scattare — anche se la
catena si era appena spezzata. Con la soglia a 45 minuti, alle 02:00 un'interruzione
avvenuta al cambio di ciclo si vede. È una lezione generale: **un controllo va messo dove
cade il rischio, non a un'ora comoda**, e dove cade il rischio dipende da quando i cicli si
passano il testimone.

**Parla solo se qualcosa è rotto.** All'una di notte un controllo che riferisce anche
quando va tutto bene diventa rumore, e un allarme che suona sempre si impara a ignorarlo.
Se il ciclo gira, la risposta è una riga sola.

### Quando il ciclo non gira

Storia del ciclo programmato, tolto il 09/12/2026 (vedi «Come funziona»). Resta per la
lezione sulla diagnosi, che vale per qualunque automazione; i rimedi elencati qui sotto
parlano del ciclo di allora.

La notte fra il **27 e il 28/08/2026** l'automazione è rimasta ferma **sedici ore** e la
serata non è finita in archivio. Dieci partite si sono salvate per un soffio: la finestra
di EA ne tiene dieci, e ne erano state giocate esattamente dieci.

**La causa: i cron erano ai minuti sbagliati.** La documentazione di GitHub dice che i
lavori programmati vengono ritardati quando la piattaforma è sotto carico, che *l'inizio di
ogni ora* è uno di quei momenti, e che se il carico è alto abbastanza **alcuni lavori in coda
vengono scartati**. Il consiglio esplicito è di programmare a un minuto diverso dell'ora.

I nostri erano a `:00` e `:30`, i due minuti più affollati possibili. La lista delle Actions,
guardata il 28/08, misura il danno:

| Giorno | Partenze programmate | Attese |
| --- | ---: | ---: |
| 26/08 | 7 | 24 |
| **27/08** | **0** | 48 |
| 28/08 (fino alle 14) | 1 | ~28 |

**E nessuna risultava cancellata: proprio mai create.** È la firma dello scarto per carico,
non di un'uccisione da parte nostra. Dal 28/08 i cron sono a `:07`, `:22`, `:37`, `:52` —
quattro occasioni per ora, nessuna su un minuto tondo.

**Il secondo difetto era vero ma latente.** Quella mattina il ciclo era passato da 2h20 a
5h20 e i cron da uno a due l'ora, senza togliere `cancel-in-progress` dal gruppo del ciclo.
Non ha causato il buco — non essendo partito niente, non c'era niente da cancellare — ma
sarebbe esploso al primo periodo di lanci regolari, perché vale questa aritmetica:

> Se il ciclo dura più dell'intervallo fra due partenze, cancellare significa non finire mai.

Le esecuzioni programmate ora si **accodano** (`cancel-in-progress` esclude `schedule`), e
si vede nei numeri: quelle del 26 agosto morivano a 1h06 e 1h46, quella del 28 agosto è
durata **5h 01m** ed è arrivata in fondo ai suoi sedici giri.

L'accodamento fa anche un secondo lavoro, meno ovvio: durante un ciclo di cinque ore le
partenze successive **aspettano invece di sprecarsi**, quindi quando il ciclo finisce ne
parte subito un'altra. Trasforma una pianificazione inaffidabile in una catena.

**La diagnosi ha sbagliato due volte, in direzioni opposte.** Prima si è concluso *«GitHub
non lancia»* leggendo solo il battito. Poi, davanti a *«ci sono un sacco di run»*, si è
ribaltato tutto e dato la colpa a noi — e quella versione è finita nel README. Erano run da
`push` e di giorni prima. La lezione non è «guarda le Actions» né «guarda l'ultima
modifica», ma una più scomoda: **guarda l'esito, non l'esistenza.** Una lista piena di run
non dice niente finché non sai di che tipo sono e come sono finiti.

Se dovesse ricapitare, in ordine:

1. **Chiudere il buco subito.** Actions → *Aggiorna dashboard Lentoni* → *Run workflow*,
   anche dal telefono. Fa il **ciclo completo**, sedici giri, 5h20 di copertura.

   Fino al 28/08/2026 non era vero: la condizione sui giri guardava solo `schedule`, quindi
   il pulsante cadeva nell'`altrimenti` e faceva **un giro solo**. Il rimedio d'emergenza
   descritto ovunque come «un tap e la serata è coperta» durava un minuto. Era
   un'affermazione data per ovvia e mai provata — trovata solo verificandola, e ora
   protetta da un test.

   **Un giro e un ciclo servono a due cose diverse:** un giro chiude un buco *già aperto*,
   prendendo le dieci partite che EA espone in quel momento; un ciclo *copre* le ore che
   verranno. In alternativa, un commit che tocchi uno dei file elencati fra i `paths`
   innesca una verifica da push, che fa un giro solo — utile a recuperare, non a coprire.
2. **Guardare l'esito delle esecuzioni programmate, non solo se esistono.** Il filtro
   giusto è questo — `Event: schedule` sul nostro workflow — e va guardata la colonna delle
   icone:

   ```
   .../actions/workflows/aggiorna-dashboard.yml?query=event%3Aschedule
   ```

   | Cosa si vede | Cosa significa |
   | --- | --- |
   | **nessuna riga** nella fascia | GitHub le ha scartate per carico: è il caso del 27/08 |
   | righe **grigie, cancellate** | normale con l'accodamento: se il ciclo precedente sta ancora girando, la partenza successiva aspetta e viene cancellata quando arriva il turno buono — non è un guasto nostro |
   | righe **rosse** | il codice fallisce, e il log dice dove |
   | righe verdi **più corte del ciclo** | qualcosa le tronca a metà |

   Il colore da solo non basta: il segnale vero è se **almeno un'esecuzione sta
   facendo giri**, e quello si legge nel battito (`esecuzioni` con evento `schedule`),
   non nelle Actions. Nelle Actions vale il contrario: se non c'è **nessuna riga**,
   GitHub non sta lanciando.
3. **Verificare il contatore di carriera di EA**, che è la prova indipendente di quante
   partite si siano perse davvero: la differenza fra due letture consecutive di
   `games_played` in `club_stats_history` dice quante se ne sono giocate, e si confronta
   con quante ne sono entrate in archivio. La notte del 27/08: da 708 a 718, dieci
   archiviate, **zero perse**.

**Da Cowork non si rimedia via codice.** Quella macchina prende **403 dalla fonte** —
proclubstracker risponde ai runner GitHub, non a quel data center — e `api.github.com` non
è raggiungibile, quindi né i log delle Actions né `workflow_dispatch`. L'unico canale
aperto è `github.com` in git: da lì passa il push, che è appunto il rimedio numero 1.

### Il raccoglitore

Dal 02/12/2026 le partite le legge **il telefono di Peppe** (Android, sempre acceso),
direttamente da EA, e il ciclo su GitHub si limita a elaborarle. Il motivo: il gestore di
proclubstracker, a cui Peppe aveva chiesto di lasciar passare il ciclo, ha risposto che non
ammette richieste automatiche alla sua API, nemmeno con volumi piccoli. Guardare la pagina
del club dal proprio browser va bene. EA risponde 403 ai server di GitHub (data center, vedi
sotto), ma da una connessione di casa risponde.

`raccoglitore/raccoglitore.mjs` gira in Termux, avviato da Termux:Boot (`installa.sh` prepara
tutto). Ogni 20 minuti:

| Cosa chiede a EA | Perché |
| --- | --- |
| ultime partite di campionato e di playoff, con `maxResultCount=10` | senza parametro EA ne dà 5, cioè un'ora e mezza di gioco; con 10, tre ore |
| scheda del club, giocatori, dati del club | le stesse risposte che proclubstracker ripeteva tali e quali: confrontate il 02/12/2026, chiavi identiche |
| fino a 5 avversari mai letti o letti da più di 14 giorni | EA accetta un solo club per richiesta (con due id risponde 400) |

Le amichevoli non si chiedono: non sono mai entrate nell'archivio. Il file parte **solo se c'è
una partita nuova**, oppure ogni 6 ore per tenere freschi skill rating e giocatori; gli
avversari si leggono solo quando il file parte. Lo scrive in `arrivi/club.json`, con
`"fonte": "telefono"`, nella stessa forma del tasto: da lì in poi il ciclo è lo stesso, e il
commit dice «(dal telefono)».

**Perché Node e non Python.** EA sta dietro Akamai. Il 02/12/2026, dallo stesso PC e con lo
stesso User-Agent onesto, rispondeva 403 alla libreria standard di Python e 200 al `fetch` di
Node. Non si imita nessun browser: cambia solo il programma che fa la richiesta. Se un giorno
Akamai respingesse anche Node, il raccoglitore lo scrive nel registro («EA non ha risposto:
HTTP 403») e resta il tasto.

**La chiave** è la quarta di Peppe, «Raccoglitore Lentoni»: fine-grained, solo questo
repository, Contents in scrittura. Sta in `~/.lentoni/token` sul telefono, leggibile solo dal
proprietario; `installa.sh` la chiede una volta senza mostrarla.

Sul telefono: `node ~/.lentoni/raccoglitore.mjs --stato` mostra le ultime righe del registro.
Su Samsung Termux e Termux:Boot vanno messe con batteria «Senza restrizioni», altrimenti il
sistema le addormenta.

**Gli avvisi.** Se EA non risponde, o l'invio a GitHub fallisce, per due giri di fila (circa
40 minuti), il telefono mostra una notifica: quante volte, da che ora, con quale errore. Ogni
guasto ha la sua notifica (`--id lentoni-ea`, `--id lentoni-invio`): suona la prima volta, poi
i giri falliti la aggiornano in silenzio, e quando quel passo torna a riuscire diventa «EA
risponde di nuovo» o «invio ripreso». Dopo due ore di fallimenti il testo dice di premere il
tasto, perché EA tiene 10 partite, cioè circa tre ore di gioco. Il tasto legge da
proclubstracker nel browser, quindi serve anche quando EA respinge solo il telefono; se EA è
giù per tutti, non serve nemmeno lui. Un giro fallito non tocca le partite già mandate, quindi
il giro dopo riprova con le stesse.

| Caso | Avviso |
| --- | --- |
| EA non risponde (403, 5xx, rete) per 2 giri di fila | sì, «EA non risponde» |
| GitHub rifiuta l'invio (500, 401, rete) per 2 giri di fila | sì, «le partite non arrivano a GitHub» |
| il raccoglitore o Termux si fermano | no: un programma fermo non può avvisare |

Usa `termux-notification`: servono il pacchetto `termux-api` (lo mette `installa.sh`) e l'app
**Termux:API** da F-Droid, con il permesso per le notifiche. Se manca, il giro va avanti e il
registro scrive «avviso non mostrato». `--avviso-prova` mostra una notifica di prova, e
`--stato` scrive «EA IN ERRORE» o «INVIO IN ERRORE» finché i fallimenti non smettono.

`node test_raccoglitore.mjs` lo prova con EA e GitHub finti: il file mandato passa
`tasto.py` (il controllo vero del ciclo), parte solo con partite nuove, non chiede
amichevoli, passa lo sha del file presente e riprova dopo un 409, legge pochi avversari e
non due volte, la chiave non va mai a EA né nel registro, e gli avvisi (EA e invio, separati)
partono dal secondo giro fallito, si aggiornano, dicono «ripreso» e non fermano il giro se la
notifica non si può mostrare.

### Il tasto

È la riserva del raccoglitore, e lo era della fonte prima: le partite le manda Peppe dal suo
browser, dove la pagina del club su proclubstracker si legge normalmente. Il gestore ha
detto che dal proprio browser va bene. Dal 09/12/2026 si preme solo se il telefono non manda
(spento, Termux fermo): fino ad allora Peppe lo premeva una o due volte a serata. Il tasto
è un segnalibro.

| Passo | Chi |
| --- | --- |
| Apre la pagina del club su proclubstracker e preme il segnalibro «Salva Lentoni» | Peppe |
| Il segnalibro apre `tasto/ricevitore.html` sul sito della dashboard, chiede alla fonte la stessa risposta di `giro.sh` e la passa al ricevitore | il browser |
| Il ricevitore controlla club e piattaforma e la salva nel repository come `arrivi/club.json` | il browser, con la chiave GitHub del dispositivo |
| Il push fa partire un giro: `tasto.py` approva il file e il giro lo archivia come una risposta normale | il ciclo |

Regole:

- **Tasto e telefono scrivono lo stesso file.** Vince l'ultimo arrivato: sono due fotografie
  delle stesse ultime partite, e l'archiviazione salta quelle già presenti. Fino al
  02/12/2026 il file si usava solo se la richiesta del giro alla fonte falliva; da allora il
  giro non fa richieste.
- **Il file si toglie appena archiviato.** Se restasse, ogni giro lo rileggerebbe e il
  battito direbbe «ok» per sempre. Il commit dice da chi è arrivato («(dal tasto)»,
  «(dal telefono)»); senza file il battito segna «irraggiungibile», che ora vuol dire
  «nessun dato arrivato».
- **Un file di un altro club non si usa mai.** Il segnalibro non ha il club scritto dentro: lo
  chiede al ricevitore, che lo legge da `club.json`. Al cambio di titolo non va riscritto.
- **La chiave sta solo nel dispositivo**, nel `localStorage` del ricevitore: è un token
  fine-grained solo su questo repository, con permesso Contents in scrittura. Può modificare
  il sito, quindi non va data a nessuno. La pagina della fonte non la vede mai.

**L'icona sulla home.** `tasto/ricevitore.html` aperta da sola, senza il segnalibro, prova a chiedere
le partite direttamente alla fonte dal browser di chi la apre. Funziona solo se la fonte lascia
leggere le sue risposte ad altri siti (CORS); se no lo dice e rimanda al tasto.
Provato il 30/11/2026 dal telefono di Peppe: la fonte non lo permette, quindi l'icona non
serve e la pagina d'installazione non la propone più.

Col raccoglitore acceso il tasto è un controllo in più, non il modo principale. Da solo
andrebbe premuto almeno ogni dieci partite: la fonte ne mostra solo le ultime dieci (vedi
«Quanto può durare un buco»).

`tasto/` contiene ricevitore, segnalibro leggibile (`segnalibro.js`), la riga da incollare
(`segnalibro.txt`, rigenerata da `node tasto/fai_segnalibro.js`) e la sua prova in jsdom
(`node tasto/test_tasto.js`). Si installa da `tasto/installa.html`, pubblicata con il sito:
un link apre GitHub con la chiave già compilata (si sceglie solo il repository) e un bottone
si trascina nei preferiti.

### Perché fino al 02/12/2026 c'era proclubstracker, e non EA direttamente

Le API di EA rispondono **403 Access Denied** alle richieste che arrivano da un data
center — verificato il 20/08/2026 da un runner GitHub. proclubstracker espone gli stessi
identici dati, nella stessa forma, e rispondeva ai runner. Ad agosto il requisito era non
dipendere da un dispositivo di casa, e fra le fonti raggiungibili dal cloud c'era solo
quella. Il rischio di dipendere da un sito terzo non era stato scritto: dal 29/11 la fonte
ha bloccato i runner, e il 02/12 il gestore ha detto no alle richieste automatiche. Ora EA
si legge da casa, col raccoglitore.

### Perché ogni ora

EA rende disponibili solo le **ultime 10 partite**. Quelle giocate oltre quel limite tra
un aggiornamento e l'altro spariscono per sempre: non esistono API per recuperarle.

Due fatti misurati il 21/08/2026 rendono la cadenza oraria necessaria:

- **EA pubblica i risultati con ore di ritardo.** Una sessione finita alle 02:10 era
  ancora invisibile alle 03:00, e completa solo dopo le 05:00.
- **La pianificazione di GitHub non è puntuale.** Due esecuzioni sono partite con ~60
  minuti di ritardo e una è stata saltata del tutto: comportamento noto per i repository
  pubblici.

### Quanto può durare un buco prima di costare una partita

Misurato il 27/08/2026: il club gioca **una partita ogni 19 minuti** (mediana; 15 nelle
serate veloci), quasi sempre fra le **22:00 e le 03:00**. EA ne espone dieci, quindi

```
10 partite × 19 minuti ≈ 3 ore
```

Un'interruzione costa partite **solo se supera le tre ore mentre si sta giocando**. Di
giorno non ha alcun costo.

**E non si recuperano.** Verificato lo stesso giorno: la risposta di proclubstracker
contiene esattamente le stesse dieci partite di lega che dà EA — non è un archivio, è un
passaggio. Playoff e amichevoli sono vuote, quindi non c'è nemmeno il trucco di sommare
finestre diverse per tipo di partita. Una partita uscita dalla finestra è persa.

Da qui le difese contro i buchi, nate fra il 27 e il 28/08/2026 dopo che erano mancati **27 giri su 78
attesi** in ventisei ore:

| Difesa | Cosa cambia |
| --- | --- |
| **Ciclo da 16 giri** invece di 7 | un solo trigger riuscito copre 5h20 invece di 2h20: per scoprire una serata GitHub deve saltare sedici trigger di fila |
| **Quattro partenze l'ora, ai minuti `:07 :22 :37 :52`** | mai su un minuto tondo: GitHub *scarta* i lavori programmati nei momenti di carico, e l'inizio dell'ora è il picco. Con `:00` e `:30` le partenze riuscite sono state 7, 0 e 1 in tre giorni |
| **Esecuzioni programmate in coda, non cancellate** | durante un ciclo di cinque ore le partenze successive aspettano invece di sprecarsi: quando il ciclo finisce ne parte subito un'altra, e la pianificazione inaffidabile diventa una catena |
| **Tetto duro a ogni attesa di rete** (`ATTESA_FONTE`, `ATTESA_AVVERSARI`) | senza, il caso peggiore sforava il limite di sei ore di GitHub e il ciclo veniva ucciso verso il quattordicesimo giro |
| **Controllo del battito tre volte al giorno**: 23:45, 02:00, 09:45 | i primi due arrivano prima e durante le partite, quando c'è ancora qualcosa da salvare: il workflow si lancia a mano da GitHub, anche dal telefono, e fa il **ciclo completo** |

**Le prime due difese erano incompatibili fra loro, e nessuno se n'era accorto.** Allungare
il ciclo a 5h20 e raddoppiare i cron, senza togliere `cancel-in-progress` dal gruppo del
ciclo, garantiva che nessuna esecuzione arrivasse mai in fondo. Non è quello che ha causato
il buco di sedici ore del 27/08 — quel giorno GitHub non ha lanciato proprio niente — ma era
una mina innescata, che sarebbe esplosa al primo periodo di partenze regolari. La lezione,
in una riga: **se il ciclo dura più dell'intervallo fra due partenze, cancellare significa
non finire mai.**

Non è una garanzia, e vale la pena dirlo: una garanzia richiederebbe una fonte che conserva
lo storico, e non esiste. È il massimo ottenibile con quello che EA espone.

### Perché tre gruppi di concorrenza

| Evento | Gruppo | Si cancella? |
| --- | --- | --- |
| `push` | `verifica` | **sì** — dura un minuto, contano solo le ultime |
| `schedule` | `ciclo` | no — si accodano, e formano una catena |
| `workflow_dispatch` | `manuale` | sì, ma è solo con sé stesso |

**Il terzo gruppo è nato da un difetto trovato il 28/08/2026, a ciclo già lanciato.** Da
quando *Run workflow* fa il ciclo completo, un lancio a mano dura cinque ore — ma era rimasto
nel gruppo delle verifiche brevi, dove tutto si cancella a vicenda. Bastava un push
qualsiasi, anche di una riga di documentazione, per uccidere il ciclo appena lanciato per
coprire una serata. Quella notte non si è potuto pubblicare niente proprio per questo.

Il lancio a mano ha un gruppo tutto suo, e non è un dettaglio: se stesse in `ciclo` con
l'accodamento, premere il pulsante durante un ciclo in corso lo metterebbe **in fila per
ore** — inutile, visto che lo si preme quando serve copertura *adesso*. Così invece parte
subito e gira in parallelo. Provato la notte del 28/08: due cicli contemporanei, sedici giri
ciascuno, nessun problema — due esecuzioni che scrivono sullo stesso database sono già
gestite dal rebase in `giro.sh`.

Il ciclo pianificato e la verifica dopo un push vivono in **gruppi separati** e non si
cancellano a vicenda. Con un gruppo solo succedeva questo, misurato il 23/08/2026: su 28
push, **dodici sono stati seguiti da oltre venticinque minuti senza un giro automatico**.
Ogni pubblicazione di una modifica uccideva il ciclo che stava coprendo la notte, e la
finestra rimanente andava persa. Non è mai costato una partita solo perché non si stava
giocando in quei momenti.

**Ma dentro il gruppo del ciclo, cancellare è l'errore da non fare** — e questa riga ha
sostituito il 28/08/2026 quella che diceva il contrario. Finché il ciclo durava 2h20 con un
cron l'ora, ogni esecuzione aveva sessanta minuti prima di essere sostituita: bastavano, e
infatti le esecuzioni del 26 agosto duravano regolarmente 2h01. Portato il ciclo a 5h20 con
quattro partenze l'ora, la sostituzione arriverebbe dopo quindici minuti e nessuna
esecuzione finirebbe più.

Ora `cancel-in-progress` vale solo per le verifiche da push, che durano un minuto e di cui
contano solo le ultime. Le esecuzioni programmate si **accodano**: GitHub ne tiene una in
esecuzione e una in attesa, quindi non si accumulano, e la copertura non ha stacchi. Due
esecuzioni contemporanee sullo stesso database non sarebbero comunque un problema:
`giro.sh` gestisce già il push respinto rifacendo un rebase.

### Il fuso orario, e perché le chiavi sono in UTC

L'ora italiana era una somma fissa di due ore. Funziona da marzo a ottobre e sbaglia tutto
il resto dell'anno:

```
UTC 24/12 22:10   →   in Italia sono le 23:10 del 24
                      con il vecchio calcolo: le 00:10 del 25
```

Oltre all'ora sbagliata, **le partite di fine serata sarebbero finite datate al giorno
dopo**. Ora si usa il fuso vero `Europe/Rome`, con la regola europea scritta a mano come
ripiego se manca il database dei fusi.

Le chiavi delle serate confermate sono invece **ancorate a UTC** (`2026-08-22T23:21Z`).
Costruirle sull'ora locale sembrava più leggibile, ma le legava al fuso in vigore quel
giorno: correggere l'ora legale avrebbe cambiato ogni chiave e fatto riaprire tutte le
conferme già date. La migrazione delle nove serate esistenti è stata verificata — nessuna
conferma persa, nessuna serata riaperta.

### Perché lo storico si assottiglia

Ogni istantanea dei giocatori pesa circa 6 KB dentro `index.html`, e ne viene salvata una a
ogni cambiamento: in una notte di gioco sono sette o otto. Misurato il 23/08/2026 questo
storico era il **31% della pagina**, e a quel ritmo avrebbe superato i 6 MB in un anno.

`generate_dashboard.py` pubblica quindi tutte le istantanee degli ultimi 7 giorni, una al
giorno per i due mesi precedenti e una a settimana per il resto. Su una simulazione di un
anno: **1460 istantanee diventano 131, da 9 MB a 0,8 MB**. Il primo e l'ultimo punto non si
toccano mai, così le curve non cambiano né inizio né fine — e il database conserva tutto,
si assottiglia solo ciò che finisce nella pagina.

Girare spesso non costa nulla perché senza dati nuovi il database non cambia e non viene
prodotto alcun commit. Il ciclo interno serve proprio a questo: basta **un** trigger
riuscito per coprire una finestra ampia, anche quando GitHub ne salta tre di fila.

---

## File

| File | Cosa fa |
| --- | --- |
| `CLAUDE.md` | Le regole di lavoro. Letto automaticamente da Claude quando opera in questa cartella. |
| `index.html` | La dashboard pubblicata. **Generata**, non modificarla a mano. |
| `lentoni.db` | Database SQLite con tutto lo storico. |
| `ingest.py` | Scrive i JSON scaricati nel database. Nessuna chiamata di rete. Applica anche le **partite a mano** dichiarate in `roles.json` (vedi «Partite a mano»). |
| `avversari.py` | Archivia skill rating e record dei club affrontati che arrivano nel file del raccoglitore. Nessuna richiesta in rete dal 02/12/2026. |
| `raccoglitore/raccoglitore.mjs` | Gira sul telefono di Peppe: legge le partite da EA ogni 20 minuti e le scrive in `arrivi/club.json`. `raccoglitore/installa.sh` lo installa in Termux. Vedi «Il raccoglitore». |
| `test_raccoglitore.mjs` | Prova il raccoglitore con EA e GitHub finti (vedi «Il raccoglitore»). |
| `generate_dashboard.py` | Legge il database e assembla `index.html` dai pezzi in `modello/`. |
| `modello/pagina.html` | Struttura della pagina, con i segnaposto `__STILE__`, `__SCRIPT__` e `__CHARTJS__`. |
| `modello/stile.css` | Tutto il CSS. |
| `modello/pagina.js` | Tutta la logica che gira nel browser. **File .js vero**: `node --check` lo verifica. |
| `modello/wrapped_dati.js` | I **Wrapped**: i numeri e le frasi di ogni schermata, per la squadra e per ogni giocatore in rosa. Solo contenuto, non disegna niente. Vedi «Wrapped». |
| `modello/wrapped.js` | Il lettore delle storie dei Wrapped e il banner della pagina Wrapped. Con `wrapped_dati.js` finisce nello stesso `<script>` di `pagina.js`. |
| `modello/wrapped.css` | Lo stile dei Wrapped, in coda a `stile.css` nello stesso `<style>`. Ogni regola è limitata alla sezione e al lettore. |
| `modello/chart.umd.min.js` | Chart.js 4.4.0, vendorizzato (non più da CDN dal 30/09/2026 — vedi sotto). |
| `manifest.webmanifest` | Nome, colori e icone per **installare la pagina sul telefono** come un'app (vedi «La Home»). File statico: `giro.sh` non lo tocca. |
| `icone/logo.png` | Lo stemma del club disegnato da Peppe (05/11/2026), sfondo tolto, alto 256 px: sta nel riquadro in alto a sinistra. Se non si carica, la pagina torna alle iniziali. |
| `icone/icona-512.png` | Icona dell'app: lo stemma su fondo scuro. Anche `icona-192.png`, `icona-180.png` (quella che usa iPhone) e `icona-512-maskable.png`, con lo stemma più piccolo perché Android ritaglia l'icona in un cerchio dell'80%. |
| `modello/geist-sub.woff2` | Font Geist (solo caratteri latini, 24 KB), incorporato nella pagina come data URI al posto di `__FONT_GEIST__` in `stile.css`: la pagina resta un file solo e non chiede nulla a terzi. Per questo la CSP ha `font-src data:`. |
| `giro.sh` | Un singolo giro completo: prende il file arrivato, aggiorna, rigenera, pubblica, batte. Con `--solo-avvio` segna solo «sono partito» ed esce, senza toccare la fonte. |
| `potatura.py` | Toglie dal database il grezzo di EA che nessuno legge più. Era il **77%** del peso, e il database intero viene committato ad ogni giro con novità. |
| `controllo_dati.py` | Dopo ogni aggiornamento confronta i numeri scritti nella pagina con quelli del database, con SQL semplice e senza fidarsi del codice che ha generato la pagina: partite (id, gol, esito), contatori del club contro l'ultimo scaricamento, gol e assist della rosa (dalla lettura con più partite di ogni giocatore, la stessa regola della pagina), valori impossibili (voto fuori da 0–10, passaggi riusciti più dei tentati). Se qualcosa non torna esce con 1 e `giro.sh` pubblica solo il database; se è il controllo stesso a non girare (uscita 2) non blocca niente. Non confronta i gol dei giocatori con quelli della squadra (su 212 partite 29 non sommano, per autogol e uscite dall'elenco) né la rosa di un titolo chiuso. |
| `battito.py` | Lo stato dell'automazione, con la memoria dei guasti. Il ramo `stato` ha un commit solo per scelta, quindi il registro vive dentro il file: una voce per ogni **cambiamento**, non per ogni giro. |
| `tasto.py` | La riserva quando la fonte respinge il ciclo: decide se le partite mandate dal **tasto** (`arrivi/club.json`) si possono usare al posto della fonte (club e piattaforma giusti, forma attesa) e le passa a `giro.sh`. Vedi «Il tasto». |
| `ruoli.py` | La regola dei ruoli in un posto solo: chi conta, in che reparto, in che serata. Condivisa fra gli script. |
| `serata.py` | La griglia di una serata da confermare, con le osservazioni su cosa non torna. |
| `club.json` | Quale club è attivo. **Unico file da toccare al passaggio a FC 27.** |
| `roles.json` | Ruoli reali dei giocatori, eccezioni per partita, ex giocatori. Scritto a mano. |
| `pagellone_fc26.json` | Il pagellone di fine stagione FC26, scritto a mano il 15/09/2026 e **congelato**: non viene ricalcolato a ogni giro, resta agganciato solo al titolo "FC 26" (vedi `README.md` più sotto). |
| `pagellone_2026.json` | Le pagelle ironiche di Capodanno 2027, scritte a mano e **congelate** alla serata del 31/12/2026, solo su "FC 27". Vedi «Pagellone 2026». |
| `traguardi.json` | I traguardi storici del club, scritti a mano e **congelati** come il pagellone: per ognuno le partite che l'hanno portato, la decisiva e gli eroi. La prima voce è la Divisione 1 del 07/11/2026. Vedi «Traguardi storici». |
| `affidabilita.py` | Misura quali metriche si confermano nel tempo. Serve a decidere i pesi dell'Indice di Forza con i dati invece che a intuito. Con `--completa` misura tutte le voci, anche i pezzi della tecnica, con la divisione pari/dispari e un intervallo al 90% (ultimi risultati in `APPUNTI.md`, punto 5). |
| `test_pipeline.py` | 152 test: ingest, duplicati, isolamento tra titoli, passaggio di titolo, qualità dei dati, modello, memoria del battito con interruzioni, esecuzioni e avvii, il workflow a un giro per esecuzione, senza partenze programmate e con l'accodamento al posto della cancellazione, controllo di apertura sulle pagine d'archivio, potatura del grezzo, numeri dichiarati nei testi, pagellone di fine stagione (struttura e aggancio al titolo), un nome con `</script>` che non deve chiudere il blocco dei dati, la Content-Security-Policy che ammette esattamente gli script della pagina, la carriera presa dalla lettura con più partite e messa insieme fra i titoli, i dati dell'avversario scritti per le partite nuove e recuperati dal grezzo per quelle già archiviate, le icone citate da pagine e manifest che esistono davvero, il tasto (il file di un altro club scartato, e `giro.sh` eseguito davvero con fonte muta o viva, con o senza file), le partite fuori stagione tolte da statistiche, carriera, bilancio e conferma del mattino, il ciclo che non fa più richieste a proclubstracker (nemmeno `avversari.py`, che archivia gli avversari dal file del raccoglitore). |
| `test_apertura.js` | 17 controlli che **aprono davvero** `index.html` in un motore HTML (jsdom): il JavaScript gira senza errori, il menu ha voci, le tabelle hanno righe, le sezioni non sono tutte visibili insieme, e i comandi **rispondono al clic** invece di limitarsi a esistere. Nato il 29/08/2026, dopo che una dashboard inutilizzabile era finita online con tutti gli altri test verdi. |
| `test_ruoli.js` | 120 controlli su ruoli, pesi dell’indice, testa a testa, novità dell’ultima serata, scheda giocatore e collegamenti interni, eseguiti sulla pagina generata. |
| `test_tecnica.js` | 26 controlli sulla tecnica (più la regola delle 1–2 partite nella formazione tipo): **il riquadro Tecnica deve spiegare il numero della colonna, non un altro.** Le righe devono sommare alla colonna (ogni giocatore × 3 finestre × 5 pesi), il valore scritto in ogni riga deve essere quello che produce i punti a fianco, ogni riquadro della generale deve avere il totale della sua colonna. Poi i gol subiti dei difensori (pesi, verso della scala, valore di carriera contro le righe grezze) e il testa a testa, i cui pezzi devono tornare con i riquadri stampati. Nato il 31/08/2026, quando la colonna diceva 68 e il riquadro aperto sulla stessa riga diceva 71. |
| `test_sicurezza.js` | 6 controlli: **un nome che arriva da fuori non deve diventare codice.** Avvelena i dati della pagina (nomi di avversari, di un club, nomi da pro) con `<img onerror=…>`, apre ogni sezione e verifica che nessun elemento iniettato esista e che il nome si legga come testo. Nato il 27/10/2026, vedi «Sicurezza». |
| `test_indice.js` | 27 controlli: **l'Indice di Forza e il testa a testa rifatti da zero.** Pesi, scale e regole riscritti dal README, numeri ricalcolati dai dati grezzi, nessuna funzione della pagina usata; poi il confronto con ciò che la pagina stampa: classifica generale (9 combinazioni di finestra e peso), tutte le coppie del testa a testa su tre viste, ogni tabella di «Reparto per reparto»; i passaggi tentati a partita, in tabella e in ogni scheda; il giocatore di ogni mese (vincitore, punteggio, chi è in testa nel mese in corso e la soglia di presenze), la corsa del mese in corso, le vittorie di ognuno con il numero di titolo su ogni tessera, e l'annuncio in Home con il suo link alla pagina POTM, aprendo la pagina con l'orologio spostato al giorno 1 di due mesi e al giorno 2. Nato il 28/10/2026, vedi «Il ricalcolo indipendente». |
| `test_record.js` | 15 controlli: **record, scalata e resoconto della serata rifatti da zero**, come `test_indice.js`. Ogni riga dei record (valore, chi, quando, chi lo eguaglia, battuto o eguagliato nell'ultima serata), e la stessa riga com'è scritta per il telefono, ogni promozione e retrocessione con la partita che l'ha portata, le frecce nel calendario, il resoconto in home. Poi la home: la serie in corso, dopo ognuna delle partite in archivio e non solo l'ultima; le ultime 20 della Forma e il dettaglio al tocco di ognuna; la serata in corso, anche con l'orologio spostato, così entrambi i casi vengono provati ogni volta. Poi si rilancia su una **simulazione**: la pagina com'era la mattina dopo l'ultima serata in cui è caduto un record, perché il caso «record battuto» non resti mai senza prova. Nato il 28/10/2026, vedi «Record e scalata». |
| `test_carriera.js` | 9 controlli sulla sezione **Carriera** e sul riquadro nella scheda: i titoli (Totale predefinito), in ogni titolo esattamente chi l'ha giocato, ogni cella contro un ricalcolo (conteggi sommati, media voto pesata sulle partite, % passaggi dai riusciti e dai tentati), ordinamento e inversione, colonne aggiunte e tolte, filtro, e il nome cliccabile esattamente quando la scheda si apre. Nato il 29/10/2026, vedi «Carriera nel club». |
| `test_traguardi.js` | 5 controlli sui traguardi: gli eroi sono esattamente chi è stato in campo in tutte le partite del traguardo, la decisiva è quella a cui i contatori di EA danno la promozione, nei Record ci sono tutti gli eroi e il risultato della decisiva, e il traguardo non compare da nessun'altra parte (la festa in Home è stata tolta l'08/11/2026). Nato il 07/11/2026. |
| `test_avversari.js` | 3 controlli sul **livello degli avversari**: le fasce del riquadro e i conteggi «più forti / più deboli» di ogni giocatore rifatti dai dati grezzi, con le due squadre confrontate nello stesso istante; e la prova che sugli stessi dati la regola vecchia (il nostro skill rating di oggi) darebbe fasce diverse. Nato l'11/11/2026, vedi «Il livello degli avversari». |
| `test_telefono.js` | 27 controlli sulla **vista da telefono** di Giocatori, Carriera, Partite, Serate, Avversari, Indice di Forza, Vittorie e sconfitte, Scheda osservatore, Dati squadra (la parte che era Riepilogo) e Formazione: per ognuna delle 16 statistiche del pannello, il numero grande di ogni giocatore contro `DATA.roster` (e il totale di carriera contro `DATA.carriera`), l'ordine, il pulsante che dice la scelta, l'inversione al secondo tocco, le nove tessere della riga aperta, il tocco che apre e chiude e «Apri scheda completa» che apre la scheda giusta; in Partite ogni riga (esito, avversario, risultato, tipo) e ogni intestazione di serata (le partite sotto e il saldo) contro `DATA.matches` e `DATA.serate`, anche con il filtro per tipo, e le pagelle della partita aperta contro `DATA.matchPlayers`; in Serate, per ogni serata di ogni mese del calendario, i riquadri (partite, saldo, gol), le righe delle partite, il tasto «mostra tutte» oltre la quinta e i giocatori (presenze, media, gol, assist, stelle) rifatti dalle pagelle. Se i dati non hanno una serata con due tipi di partita il test ne crea una, perché un saldo contato sul tipo sbagliato non resti senza prova. Il CSS non lo vede: va guardato a 375px in un Chromium vero. In Avversari, contro `DATA.matches` raggruppate da capo: le prime 20 per recenza, ogni riga dei 297 avversari, l'ordine, la ricerca anche fra le righe nascoste e le fasce di livello. Nell'Indice di Forza ogni riga da telefono contro le colonne della stessa riga (che `test_indice.js` rifà dai dati grezzi), il reparto scelto, i conti sui pulsanti e il pulsante della tecnica. Per le ultime quattro voci vedi «Le ultime voci di Altro sul telefono». Nato il 18/11/2026, vedi «Giocatori sul telefono», «Partite sul telefono», «Serate sul telefono», «Avversari sul telefono» e «Indice di Forza sul telefono». |
| `test_raccoglitore.mjs` | 76 controlli sul **raccoglitore** del telefono, con EA, GitHub e notifica finti: il file mandato passa `tasto.py`, parte solo con partite nuove (o ogni 6 ore), non chiede amichevoli, chiede 10 partite e non 5, passa lo sha e riprova dopo un 409, legge al massimo 5 avversari e solo quando manda, User-Agent onesto, la chiave mai a EA né nel registro né nella notifica; gli avvisi per l'invio e per EA (niente al primo giro fallito, la notifica dal secondo, la stessa aggiornata, «ripreso», le due notifiche separate, un comando di notifica che manca non ferma il giro). Nato il 02/12/2026, vedi «Il raccoglitore». |
| `test_squadra.js` | 10 controlli su **Dati squadra**: per ognuno dei tre filtri (tutte, ultimo mese, ultime 10) ogni tessera della scheda e ogni riga di «Noi contro loro» rifatte sommando `DATA.matches` e `DATA.matchPlayers`, con il numero di partite che hanno i dati dell'avversario; che i filtri contino partite diverse; la carriera della squadra di ogni titolo rifatta dalle partite **della pagina di quel titolo** (index.html e `archivio/*.html`), non dai numeri che Python mette in `DATA.carriera.squadra`; il vecchio indirizzo `#riepilogo` che porta alla pagina nuova. Nato il 01/12/2026, vedi «Dati squadra». |
| `test_grafici.js` | 9 controlli sui **grafici con le voci da scegliere** (Andamento, Due voci a confronto, Squadra nel tempo): le medie rifatte da `DATA.matches`, `DATA.matchPlayers` e `DATA.serate` con formule scritte nel test, senza funzioni della pagina, contro le tabelle «Vedi i numeri» che la pagina stampa. Tutti i casi: ogni voce × ogni finestra (10, 20, tutto) × ogni giocatore che si può scegliere × ogni serata, con la media della squadra accanto; ogni coppia del confronto con chi c'è, chi no e la mediana; ogni voce della squadra, noi e loro. Se nessuno manca dalle ultime 10 serate il test toglie un giocatore da quelle serate, perché la regola che lo esclude abbia un caso su cui sbagliare. Ci mette circa un minuto. Nato il 10/12/2026, vedi «Grafici con le voci da scegliere». |
| `test_pagellone.js` | Il **Pagellone 2026**: banner in Home, pagina dalla voce di menu, una scheda per ognuno, e partite, gol, assist e rossi scritti a mano contro l'archivio al 31/12. |
| `test_wrapped.js` | Controlli sui **Wrapped** rifatti da zero, come `test_indice.js`: chi ha un wrapped (la rosa, nessun altro), e per ognuno di loro e per la squadra ogni numero stampato nelle schermate (presenze, ore, gol, assist, posizioni in rosa, voto, partita della vita, coppia fissa e portafortuna, partite dopo mezzanotte, serie, mesi, goleada e batosta, numeri uno), contro conti fatti dal test su `DATA.roster`, `DATA.latest`, `DATA.matches` e `DATA.matchPlayers`, e la squadra contro le schede della Home. Gira due volte: sulla pagina vera e su una simulata a gennaio, con partite dopo il taglio del 31/12. Nato il 22/12/2026, vedi «Wrapped». |
| `raw/club_search.json` | Fotografia del club presa a mano, usata per stemma e regione. **Non** per la piattaforma. |

---

## club.json — quale club, quale titolo

Ogni titolo EA crea un club nuovo con un id diverso, ma le persone restano le stesse.
L'archivio tiene **tutti i titoli insieme**, distinti da `club_id`, e la dashboard ne
mostra uno alla volta: quello indicato in `attivo`.

Al passaggio a FC 27 (**18 settembre 2026**) si sposta il club corrente in `storico`, si
scrive il nuovo in `attivo` con `club_id`, `nome` e `titolo`, e non serve toccare
nient'altro. La **piattaforma mostrata viene da qui**, non da `raw/club_search.json`: quel
file è una fotografia presa a mano del club di FC 26 e avrebbe continuato a dichiarare la
piattaforma di quello vecchio, contraddicendo proprio la regola dell'unico file da toccare.
Ogni query di `generate_dashboard.py` filtra per club attivo — senza quel filtro due
stagioni finirebbero sommate nella stessa rosa senza che nulla lo segnali.

**La transizione è stata provata due volte, e la seconda serviva.** Il 23/08/2026 a vuoto:
con un club nuovo e zero partite la pagina si genera, tutte le sezioni ci sono, le guardie
di pubblicazione passano e non compaiono `NaN`. Quella prova però verificava che la pagina
*si generasse*, non **cosa dicesse** — e due difetti erano lì da allora senza che nessuno li
guardasse:

| Cosa si rompeva | Perché, e come è stato risolto |
| --- | --- |
| la pagina usciva intestata **"Club"**, con «Club — Club Dashboard» nel titolo della scheda | il nome vero sta nel database, dove lo scrive il primo scaricamento riuscito: al primo giorno di un titolo nuovo quella riga non esiste. Il ripiego è il campo `nome` di `club.json` |
| l'avviso `prestazioni escluse a mano: 3 su 3` sarebbe diventato **`0 su 3` per sempre** | le esclusioni sono elencate per `match_id` e quelli di FC 26 non esistono in FC 27. Ora le voci che riguardano titoli precedenti vengono dichiarate tali invece di essere contate come errori: un allarme che suona sempre insegna a non guardarlo |

Dal 25/08/2026 il passaggio non è più una prova a mano ma un test:
`TestPassaggioDiTitolo` in `test_pipeline.py` lo percorre da capo a fondo — primo giorno
senza partite e giorni successivi con poche — e verifica che il titolo vecchio non filtri
in quello nuovo.

**Dal 06/09/2026 il titolo che va in `storico` resta comunque visualizzabile.**
`generate_dashboard.py` genera `index.html` per l'`attivo` come sempre, e in più una
pagina identica — stesso generatore, stesse sezioni — per ogni voce di `storico`, in
`archivio/<titolo>.html` (es. `archivio/fc-26.html`). Ogni pagina porta in alto un menu a
tendina che passa da un titolo all'altro con un link relativo; se `storico` è vuoto (com'era
fino al 18/09/2026) il menu non compare, e la pagina pubblicata non cambia di un byte.

**Dal 15/09/2026 ogni pagina d'archivio passa dal controllo di apertura per conto suo.**
Fino a quella data `giro.sh` pubblicava `archivio/` in blocco, con la sola condizione che
`index.html` si aprisse — le pagine d'archivio non avevano nessun controllo proprio.
Segnalato qui sotto come punto aperto dal 06/09, corretto prima che ce ne fosse davvero una
da pubblicare (18/09). Ora `test_apertura.js` e `test_tecnica.js` girano su ogni
`archivio/<titolo>.html` singolarmente: una pagina che non si apre non si pubblica (torna
alla versione precedente, o resta assente se non ne esisteva una), le altre sì — index.html
compreso, che segue la sua stessa regola indipendentemente dall'esito dell'archivio.

---

## pagellone_fc26.json — il pagellone di fine stagione, congelato

Richiesto da Peppe il 15/09/2026, appena finita la stagione FC26: voto e commento in tono
scherzoso (elogi e frecciate) per la rosa della stagione. È un'eccezione datata alla
regola "niente premi, niente intrattenimento" del 23/08 — vedi `APPUNTI.md`, sezione
"Decisioni prese, da non rifare" — non un ripensamento di quella regola.

**Sono 14 schede, non 13.** Il roster ufficiale (`roles.json`, `giocatori`) ne conta 13, ma
`m4tt1asgn8` — che non ci compare, ne' fra gli attivi ne' fra gli ex — è stato tenuto lo
stesso su richiesta esplicita di Peppe. Il primo giro, prima della correzione del 15/09, era
partito dai partecipanti alle partite d'archivio invece che dal roster: risultato, escludeva
`eredes` (in `roles.json`, ma senza partite dopo l'inizio dell'archivio) e includeva
`m4tt1asgn8` al suo posto.

**`eredes` è in classifica ma fuori dalla numerazione.** Il suo voto medio (7.6, terzo più
alto della rosa) viene dallo stesso snapshot di `member_stats_history` di tutti gli altri,
quindi è un numero vero — ma è congelato da prima che l'archivio cominciasse a tracciare
(nessuna partita nelle ultime sei settimane di stagione): premiarlo come terzo giocatore
dell'anno su un dato così vecchio sarebbe fuorviante. La sua scheda porta `"rank": 14` e
`"rankLabel": "fuori classifica"` invece del solito `N° della rosa` — l'unico giocatore con
questa etichetta.

**I numeri contano l'intera carriera, non le sole partite in archivio.** La prima versione
usava le 180 partite archiviate, poi le 205 ricostruite dai contatori di carriera nella
sola finestra di tracciamento: Peppe ha chiesto di contare **tutte le partite di club**
(800), perché il club non ha giocato altro prima di FC26 — la carriera di ogni giocatore in
`member_stats_history` coincide quindi con la sua intera stagione. I numeri vengono
dall'ultimo snapshot di `member_stats_history` (per giocatore) e `club_stats_history` (per
il record di squadra), presi il 9 settembre 2026 alle 23:20 UTC, l'ultimo istante in cui il
club ha giocato.

**La pagina è congelata apposta.** `pagellone_fc26.json` è scritto a mano una volta, non
generato da una query: se lo fosse, dopo il passaggio a FC 27 (18/09) i contatori di
carriera degli stessi `player_name` ripartirebbero ad accumulare le partite del titolo
nuovo, e il pagellone di FC26 finirebbe silenziosamente a mescolare due stagioni sotto lo
stesso numero. `generate_dashboard.py` (`carica_pagellone_fc26()`) lo aggancia solo quando
`club["titolo"] == "FC 26"` — compare quindi sia sulla pagina attiva di oggi sia su
`archivio/fc-26.html` dopo il 18/09, e mai su un titolo diverso. Una correzione, se dovesse
servire, si fa editando il JSON a mano — non rilanciando uno script.

C'è anche una versione più curata, pubblicata come pagina condivisibile fuori dalla
dashboard (stesso testo, stessi numeri, veste grafica diversa): non fa parte del
repository, perché è un contenuto una tantum, non un pezzo della pipeline.

---

## roles.json — la mappa dei ruoli

EA conosce solo quattro etichette (`goalkeeper`, `defender`, `midfielder`, `forward`) e
**non sa distinguere un COC da un CC**: per lei sono entrambi "midfielder". Il ruolo reale
può quindi arrivare solo da un file mantenuto a mano.

Il gruppo indicato in `giocatori` è il ruolo **abituale**. Per la singola partita vince
invece il dato EA: se qualcuno viene schierato in una posizione diversa dalla sua, quella
partita conta nel reparto in cui ha davvero giocato.

Per i casi che EA non può distinguere esiste `eccezioni_partita`: una riga per partita,
e l'eccezione batte qualsiasi deduzione automatica.

```json
{ "match_id": "935736622260364", "quando": "04/08 22:47 CansaditosFC",
  "giocatore": "Pesix_97", "gruppo": "CENTROCAMPISTI" }
```

Modificare `roles.json` è sicuro: al giro successivo la dashboard si ricalcola **su tutto
lo storico**, non solo sulle partite future. Se il file è malformato, la generazione non
si ferma: ripiega sulle etichette EA e lo segnala nel log.

### Prestazioni che non contano

Quando qualcuno si disconnette, il CPU prende il controllo del suo pro ma EA continua ad
attribuire voto, gol e passaggi alla persona. Quella riga non racconta niente di vero, e
lasciandola dentro sposta le medie. Va elencata in `esclusioni_partita`:

```json
{ "match_id": "993784040560433", "quando": "22/08 01:55 albasrah",
  "giocatore": "Pesix_97", "motivo": "controllato dalla CPU" }
```

È una cosa diversa dalle eccezioni: quelle **correggono il reparto**, questa **toglie del
tutto la riga** dai calcoli che partono dalle partite — classifiche per reparto, indice di
forma, formazione tipo, schede osservatore. La riga sparisce dai dati prima che finiscano nella pagina,
quindi non c'è modo di dimenticarsene in un calcolo.

Resta invece dentro ai totali di carriera, perché quelli li somma EA e non sono
correggibili: è un limite, non una scelta. Il `motivo` è obbligatorio — senza, fra sei mesi
una statistica mancante sarebbe indistinguibile da una svista.

**Un caso si riconosce da solo** e non va elencato. Guardando la distribuzione dei voti su
tutto l'archivio (22/08/2026) è saltata fuori una discontinuità:

```
3.0    8 righe        ← e sotto, il vuoto
5.8    2 righe
6.0    3 righe
6.1    4 righe        ← da qui in su, continuo
```

Niente tra 3.0 e 5.8. E tutte e otto le righe da 3.0 avevano zero tiri e da tre a dieci
passaggi in un'ora di gioco. Non è il fondo di una scala: è **il valore che EA scrive
quando un voto non c'è**. La voce `voto_sentinella` in `roles.json` le esclude in
automatico, senza doverle segnalare una per una. Mettendola a `null` la regola si spegne e
le righe tornano.

Sulle medie pesava parecchio:

```
Pesix_97           7.36 → 7.83
Jysmu              7.20 → 7.58
Maverik_44_        6.43 → 6.77
ilmille            6.97 → 7.11
domenicocasaburi   7.40 → 7.52
```

### Partite fuori stagione

Dal 02/12/2026, su richiesta di Peppe. Finiti i nostri playoff, finché la stagione non
riparte, le partite che si giocano EA le registra comunque come **campionato**
(`leagueMatch`). Verificato il 02/12 chiedendo a EA i tre elenchi: le 3 partite del 01/12
dopo i playoff sono fra quelle di campionato, l'elenco delle amichevoli è vuoto, e il club
le conta nelle presenze in campionato (da 349 a 352) e nello skill rating (+11 con la
vittoria). Secondo la regola di EA (FC 24 Clubs deep dive) dopo i playoff si può
continuare a giocare in campionato: si guadagnano reputazione e skill rating, ma non punti
per salire. In campo però si gioca da amichevole, e quelle partite sporcherebbero le medie.

Nei dati niente le distingue, quindi il periodo lo apre e lo chiude Peppe a voce, nella
chiave `fuori_stagione` di roles.json (`dal`/`al` in UTC, `al` a `null` finché la stagione
non riparte). La regola sta in `ruoli.fuori_stagione` ed è usata da due parti:

- `build_data` toglie le partite di campionato del periodo prima di tutto il resto, come le
  righe escluse. Le loro pagelle passano dagli scarti, così la carriera EA dei giocatori (PG,
  media voto, gol, assist) le perde. Anche il bilancio EA del club nella scheda in alto
  (partite, V/P/S, gol) viene corretto;
- `serata.py` non le propone alla conferma del mattino.
- `controllo_dati.py`, che confronta la pagina col database prima di pubblicarla, legge
  lo stesso periodo da roles.json per conto suo (in SQL, senza `ruoli.py`): le partite tolte
  e i contatori EA meno quelle partite non sono un errore.

I playoff non vengono mai toccati. Le partite restano nell'archivio e nel database: escono
solo dalle statistiche, e chiudendo il periodo tornano.

Quello che non si può togliere è **lo skill rating**: è un numero di EA, che dipende anche
dagli avversari, e non sappiamo ricalcolarlo. Il grafico mostra quello che dice EA, compresi
i movimenti delle partite fuori stagione. Il record «Skill rating più alto» invece ignora le
letture del club prese dentro un periodo fuori stagione (dal 02/12/2026, su richiesta di
Peppe: «tieni conto solo di stagione e playoff»): la pagina riceve i periodi in
`DATA.fuoriStagione`, e `test_record.js` li rilegge da roles.json e prova con una lettura
finta a 9999 dentro il periodo, che non deve diventare il record.
Allo stesso modo, a ottobre (playoff finiti il 20/10, campionato ripreso il 22/10 con una
promozione la sera stessa) non c'era stato nessun periodo fuori stagione da togliere.

### La domanda del mattino

Il punto debole di tutto l'impianto non è tecnico: è che le eccezioni dipendono dalla
memoria di chi ha giocato. Una serata non segnalata resta classificata male per sempre, e
niente lo indica.

Il 22/08/2026 ho provato a rilevarle dai numeri. **Non funziona**: le partite giocate
fuori ruolo hanno tiri, contrasti e passaggi identici a quelle normali, dentro la stessa
distribuzione. Un classificatore su quei dati produce rumore, e non va costruito.

Funziona invece un vincolo di formazione: **il club gioca con due esterni**, quindi quando
ne risulta uno solo o l'altra fascia la teneva la CPU, oppure la copriva un umano che di
solito gioca altrove. Misurata su 42 partite a eccezioni rimosse, intercetta 10 delle 12
correzioni note con 12 falsi allarmi.

Due regole che sembravano buone sono state scartate, ed è utile sapere perché:

| regola | esito |
|---|---|
| due della rotazione COC insieme tra gli attaccanti | segnalava 27 partite senza che ci fosse nulla da correggere: quando giocano insieme uno fa il COC e l'altro la punta, quindi sono attaccanti entrambi |
| quattro o più conteggiati a centrocampo | zero correzioni intercettate su dodici |
| tiri, contrasti e passaggi anomali per il ruolo | nessun segnale: i valori cadono dentro la distribuzione normale |

La prima è stata smontata da una frase di chi ci gioca, non dai dati. È il motivo per cui
lo strumento chiede invece di decidere.

Dieci su dodici non basta per decidere, ma basta per **accorciare la domanda**. Da qui:

```
python3 serata.py            l'ultima serata non ancora confermata
python3 serata.py --tutte    tutte quelle in sospeso
```

Stampa la griglia della serata — chi ha giocato dove, secondo la classificazione
automatica — con sotto le osservazioni delle regole strutturali e la chiave da incollare
in `serate_confermate` quando è tutto giusto. Le serate non confermate sono **marcate come
provvisorie anche sulla dashboard**, così se una mattina nessuno risponde i numeri non
diventano falsi di nascosto.

Le regole sono tarate larghe di proposito: un falso allarme costa una riga di risposta,
una svista costa un dato sbagliato per sempre.

**Una serata chiusa può riaprirsi.** Di ogni conferma si registra anche quante partite
aveva quel giorno:

```json
{ "serata": "2026-08-23 01:21", "partite": 7 }
```

Serve perché EA pubblica in ritardo. Il 23/08/2026 una serata è stata confermata con sei
partite e la settima è arrivata mezz'ora dopo, finendo dentro una serata già chiusa: tre
giocatori su cinque erano classificati male e **nessuno avrebbe più chiesto niente**. Ora
se il conteggio cresce la serata torna in coda, con un avviso che dice quante partite sono
arrivate dopo.

**Confermata e chiusa non sono la stessa cosa.** `serate_confermate` elenca le serate che
qualcuno ha guardato e dichiarato giuste. `serate_chiuse` elenca quelle di cui nessuno
ricorda più niente: ci si tiene la classificazione automatica sapendo che non è stata
verificata. Per la domanda del mattino valgono uguale — non le ripropone né l'una né
l'altra — ma restano separate nel file, perché mescolarle farebbe sembrare controllato
tutto l'archivio, che è esattamente la finta certezza che questo meccanismo evita.

Le 26 partite anteriori al 21/08/2026 sono chiuse così: sono quelle giocate quando ancora
niente chiedeva i ruoli il giorno dopo.

### Chi ha lasciato il club

La voce `ex_giocatori` elenca chi non fa più parte del gruppo. Viene escluso da tutta la
dashboard prima ancora che i dati entrino nella pagina, e il suo nome non compare nel file
pubblicato. Serve una lista esplicita perché **EA continua a restituirli tra i membri del
club** anche dopo che ne sono usciti: cancellarne le righe dal database sarebbe inutile,
il primo aggiornamento le riscriverebbe.

Non è una cancellazione: lo storico resta, e togliendo un nome dalla lista il giocatore
ricompare com'era.

**La lista non si aggiorna da sola, nemmeno quando qualcuno torna.** VRT_ernestino era stato
segnato come ex giocatore il 21/08/2026, durante FC 26; in FC 27 è tornato a giocare dal
02/10/2026 ed è rimasto nascosto per quasi un mese — 48 partite, 18 delle ultime 30, sesto
nell'Indice di Forza una volta rimesso in rosa. Se n'è accorto Peppe guardando la sezione
Giocatori il 28/10/2026. Gli altri quattro ex giocatori della lista sono davvero usciti:
nessuna partita in FC 27, non più fra i membri.

**Dal 10/11/2026 la lista si controlla da sola, ma non si corregge da sola.** A ogni giro
`ruoli.py --avvisi` cerca nelle partite del titolo attivo i nomi di `ex_giocatori` e, se ne
trova, scrive una frase per riga nel campo `avvisi` del battito (nome, quante partite, data
dell'ultima). Non è un guasto e sta fuori da `problema` apposta: quello entra nel registro dei
guasti e farebbe suonare gli allarmi di «automazione rotta». Le partite del titolo vecchio non
contano (l'ex ha giocato in FC 26, è il motivo per cui è «ex»). Chi legge `avvisi` è il controllo
del battito (9:45 e 23:45), che manda la notifica push; l'avviso si ripete a ogni controllo finché
il nome non viene tolto da `ex_giocatori`. Se il controllo non riesce a girare, nessun avviso e
nessun blocco: non deve mai fermare l'archiviazione. Provato su dati finti in `TestExGiocatoriTornati`
(compreso: partite di un altro titolo, avviso non scambiato per guasto) e sull'archivio vero,
dove oggi nessuno è tornato.

### Il capitano

Pesix_97 è il capitano, dal 10/11/2026 (chiesto da Peppe: «far vedere nelle varie sezioni»).
EA non lo espone, quindi sta in `roles.json` (`capitano`, un nome solo, che deve essere in
`giocatori`: un nome scritto male non compare da nessuna parte). Nella pagina è un tondo dorato
con la «C» accanto al nome, ovunque il nome compaia: tabelle, schede, formazione, Record, POTM,
ricerca esclusa. **Non è messo a mano nei singoli punti**: `segnaCapitano()` in `pagina.js`
passa sul documento dopo ogni disegno (un `MutationObserver`) e segna ogni elemento il cui
testo è esattamente quel nome, quindi una sezione nuova lo prende da sola. Il segno è un
attributo `data-cap` disegnato dal CSS (`::after`), **non un elemento**: provato prima come
`<span>`, faceva leggere «Pesix_97C» ai test che confrontano i nomi (e a chiunque lo copiasse). Nell'immagine da
condividere compare come «(C)». `test_apertura.js` verifica che ogni comparsa abbia il segno,
e che nessun altro lo abbia.

### L'intestazione

È solo «Lentoni» (10/11/2026, scelta di Peppe). Il «Divisione 3» che compariva nel suggerimento
sopra il nome e nell'immagine da condividere era il `best_division` di EA, un dato dei playoff e
non la divisione in cui si gioca: tolto da entrambi, insieme alla piattaforma. La piattaforma del
club attivo resta dichiarata nell'attributo `data-piattaforma` del `<body>`, presa da `club.json`,
perché un test controlla che la pagina non usi quella di un titolo vecchio.

---

## La documentazione è verificata, non promessa

`README.md` descrive **come funziona**, `APPUNTI.md` cosa è **rimasto in sospeso**. Il
problema di due file così è che invecchiano senza rumore: il 24/08/2026 gli appunti
sostenevano ancora che la lista delle eccezioni di ruolo fosse vuota, mentre ne contava
109, e nessuno se n'era accorto per giorni.

`TestDocumentazioneAllineata` in `test_pipeline.py` controlla le affermazioni **al
presente**, quelle che decadono:

- ogni file elencato nella tabella qui sopra esiste davvero;
- ogni file del progetto è elencato nella tabella;
- il numero di test dichiarato è quello reale;
- le soglie citate nei testi sono quelle scritte nel codice;
- ogni «N righe» scritto accanto al nome di un file somiglia alla realtà, con una
  tolleranza del 25%: non serve che il numero sia esatto, serve che non sia assurdo;
- gli appunti non negano cose che i dati smentiscono.

Alla prima esecuzione ha trovato tre disallineamenti veri, fra cui due file mai
documentati. Le frasi **datate** non vengono toccate: "al 24/08 erano 59 partite" resta
vero per sempre, ed è la differenza fra raccontare la storia e descrivere lo stato.

**Metà del problema però non è meccanizzabile**, e va detto invece di far finta. Il
25/08/2026 gli appunti tenevano ancora fra le leve da valutare una cosa risolta due giorni
prima: il numero sbagliato adesso lo prende un test, ma la frase diceva anche "dentro
un'unica stringa", e nessun controllo sa che una leva rimandata non è più da rimandare.
Quella metà si trova solo rileggendo — ed è stata trovata così.

Per non lasciarla al caso c'è un'attività pianificata, **`lentoni-rilettura-appunti`, ogni
domenica**: rilegge `APPUNTI.md`, `README.md` e `CLAUDE.md` contro lo stato vero del
codice, guarda cosa è cambiato nella settimana e propone le correzioni. Non applica niente
senza un sì esplicito. È legata al PC di Peppe e lavora in `C:\dev`: se il PC è spento o la
cartella non è collegata alla routine, non gira (dal 06/12 al 15/12/2026 è rimasta sospesa).

Cerca **due guasti diversi**, ed è importante che siano due:

- **le righe diventate false** — una leva descritta come da valutare che è già stata
  realizzata, una cosa data per mancante che ora c'è;
- **le cose fatte e mai scritte** — il guasto opposto, e altrettanto comune: il 25/08/2026
  quattro modifiche importanti erano state documentate solo a metà.

Il secondo non è meccanizzabile, e conviene sapere perché invece di riprovarci. Un test del
tipo "ogni sezione della dashboard dev'essere nominata nel README" è stato costruito e
scartato: **8 sezioni su 17 non lo sono, e la maggior parte va benissimo così.** Questo file
spiega *perché* le cose sono come sono, non cataloga l'interfaccia — e cosa meriti una
riga è un giudizio, non una regola.

Niente di tutto questo sostituisce chi legge: le lacune di quel giorno le ha trovate il
club, non un controllo. Quello che cambia è il limite — una riga falsa resta in piedi al
massimo sette giorni invece che indefinitamente, a patto che la routine giri.

## Test

```bash
python3 -m unittest test_pipeline -v          # pipeline e qualità dei dati
python3 generate_dashboard.py --db lentoni.db --out /tmp/prova.html
node test_ruoli.js /tmp/prova.html            # logica dei ruoli
```

Girano da soli ad ogni modifica del codice, tramite `.github/workflows/test.yml`.

Sono **deliberatamente fuori** dal workflow di aggiornamento: se un test avesse un difetto
bloccherebbe la raccolta dei dati, e una partita persa non si recupera. Proteggono le
modifiche, non devono poter fermare l'archiviazione.

Due dettagli utili. I test ricostruiscono i dati grezzi **dal database** invece di leggere
`raw/`, che non è versionato: girano ovunque, senza rete. E quelli JavaScript **estraggono
le funzioni dalla pagina generata** ed eseguono quelle, non una copia che potrebbe
divergere.

`test_indice.js` fa apposta il contrario: **non usa niente della pagina** se non i dati e i
numeri stampati, e rifà i conti per conto suo. Un test che esegue le funzioni della pagina
verifica che siano coerenti fra loro; solo un riferimento scritto a parte può accorgersi che
sbagliano tutte insieme.

---

## Perché il modello sta in tre file

Fino al 23/08/2026 la pagina intera viveva dentro una stringa Python di 3711 righe, con
dentro 2903 righe di JavaScript. Il problema non era la lunghezza: **dentro una stringa
nessun editor sa che quel testo è JavaScript**, quindi un tag mai chiuso o una parentesi
di troppo non venivano segnalati da niente e si scoprivano solo aprendo la pagina.

Ora `modello/pagina.js` è un file `.js` vero e `node --check` lo verifica a ogni giro di
test. Il risultato pubblicato non cambia: `index.html` resta un unico file autonomo.

La separazione è stata fatta con una garanzia verificabile — **hash identico prima e
dopo**. Chiunque la rifaccia dovrebbe pretendere lo stesso: se `index.html` cambia anche
di un byte, qualcosa è andato storto.

## Cosa si aggiorna, e quando

Ogni giro riesegue `generate_dashboard.py`, che **ricalcola tutto da zero** partendo dal
database: schede osservatore, diagnosi vittorie/sconfitte, serate, classifiche. Non ci sono
valori congelati da qualche parte — la pagina è sempre una fotografia del database in quel
momento, esattamente come lo skill rating.

Due sole cose hanno un ritmo diverso, ed è bene saperlo quando si leggono i confronti con
gli avversari:

- lo **skill rating degli avversari** viene riletto solo se più vecchio di 14 giorni, al
  massimo cinque club per invio (il raccoglitore, poi `avversari.py`). Un avversario affrontato oggi porta il
  livello che aveva quando è stato interrogato, non quello di stasera;
- **16 partite su 154 non hanno l'id dell'avversario** nei dati EA, quindi restano fuori da
  ogni confronto per forza dell'avversario. Compaiono in tutto il resto.

### Il livello degli avversari: le due squadre nello stesso momento

Il riquadro in cima ad Avversari e la voce «Contro avversari più forti» nelle curiosità dei
giocatori confrontano lo skill rating dell'avversario con **il nostro dello stesso istante**
in cui è stato letto il suo (`nostroLivelloAl`, `scartoLivello` in `modello/pagina.js`), non
con quello di oggi.

Fino all'11/11/2026 il confronto era con il nostro attuale, ed era sbagliato in modo
plausibile: la lettura di un avversario ha fino a sei settimane, e in FC 27 siamo passati da
1407 a 1742. Misurato su 252 partite:

| Confronto | Più deboli | Alla pari | Più forti |
| --- | --- | --- | --- |
| loro letti dopo, noi oggi (prima) | 180 · 1,78 punti a partita | 44 · 0,50 | 28 · 0,71 |
| entrambi nello stesso istante (ora) | 120 · 2,06 | 63 · 1,11 | 69 · 0,67 |

La firma dell'errore era che contro chi risultava «alla pari» si facevano meno punti che
contro i più forti. Nello stesso istante l'ordine torna.

Cosa resta approssimato: la lettura dell'avversario è di qualche giorno dopo la partita (in
mediana 14), quindi per le partite vecchie lo scarto è quello di allora fra le due squadre,
non quello del giorno della partita. **Il valore del giorno della partita non è
recuperabile**: la fonte non conserva lo storico dei club. Si è provato a ricavarlo dal
nostro guadagno in ogni partita (lo skill rating si comporta come un Elo): il legame c'è, ma
fra un avversario alla pari e uno più forte di 100 punti il nostro guadagno cambia di circa
4 punti, meno del rumore delle nostre letture. Salvare la lettura dell'avversario dentro
ogni partita, al momento in cui entra, è stato proposto e lasciato fuori l'11/11/2026 (Peppe:
troppo poco per quello che porta).

Nell'archivio di un titolo chiuso gli avversari sono stati riletti durante il titolo dopo:
una lettura che cade più di un giorno fuori dal nostro storico non ha un nostro valore dello
stesso momento, quindi la partita resta fuori e il riquadro lo dice. `test_avversari.js` rifà
le fasce e i conteggi per giocatore dai dati grezzi e controlla che la regola vecchia, sugli
stessi dati, darebbe un risultato diverso.

### Dati squadra

Dal 01/12/2026, su richiesta di Peppe: la scheda di un giocatore rifatta per la squadra, come se
i Lentoni fossero un giocatore solo. Sta nel menu sotto Squadra; ha preso dentro Riepilogo,
che ne è la parte bassa («Tutto il periodo tracciato»), e il vecchio indirizzo `#riepilogo`
porta qui (`PAGINE_TRASLOCATE`).

Le voci sono le somme delle pagelle di tutti i giocatori, partita per partita, sulle partite
scelte con il filtro: **tutte**, **ultimo mese** (trenta giorni contati dall'ultima partita del
titolo, non da oggi, altrimenti su un titolo chiuso darebbe zero) e **ultime 10**.

Le definizioni, perché qui è facile confrontare cose non confrontabili:

- **tiri, passaggi e contrasti sono dei giocatori veri.** EA non conta la CPU, né per noi né
  per gli avversari. Verificato il 01/12/2026 su 196 partite: il totale `aggregate` che EA manda
  per una squadra è esattamente la somma delle pagelle dei suoi giocatori umani (1.176 confronti
  su 1.176);
- **i gol sono quelli della partita**, compresi CPU e autogol: in FC 27 sono 906, contro 841
  segnati dai giocatori. Si è scelto il gol della partita perché per l'avversario abbiamo solo
  quello: l'`aggregate` dei gol avversari non si archivia. Così «% tiri in gol» è calcolata allo
  stesso modo per le due parti;
- **la media voto è la media di tutte le pagelle**, non dei giocatori: chi gioca di più pesa
  di più, come in campo;
- **«Noi contro loro» usa solo le partite con i numeri dell'avversario**, per tutte e due le
  colonne, e lo scrive sopra la tabella. Al 01/12/2026 sono 384 su 385 in FC 27 e 164 su 180 in
  FC 26, dopo il recupero dalla cronologia (vedi «Struttura del database»). I giocatori veri in
  campo stanno nella prima riga perché cambiano la lettura di tutto il resto: in FC 27 siamo
  6,9 contro 4,1 di media, e gli avversari tirano lo stesso più di noi (6,6 contro 6,2).

Le pagelle scartate (righe escluse in roles.json, voto sentinella) restano fuori anche qui: è
il motivo per cui i passaggi a partita stampati (96,0) differiscono di poco dalla somma grezza
del database (96,2).

La carriera della squadra, una riga per titolo, si calcola in Python (`squadra_per_titolo`):
ogni pagina contiene solo le partite del suo titolo.

Sul telefono la scheda va su due colonne. Le due tabelle non usano `responsive-table`, che le
trasformava in schede una per riga e allargava la pagina: con tre colonne, e con nove che
scorrono di lato, stanno nello schermo. Guardato a 390px il 01/12/2026, dentro un riquadro
largo 390: Chrome senza finestra non scende sotto i 500px, e uno screenshot fatto lì
direttamente mostra la pagina tagliata, non quella vera.

### Grafici con le voci da scegliere (10/12/2026)

Tre grafici chiesti da Peppe, provati prima su un prototipo a parte e approvati prima di
toccare la pagina: **Andamento** e **Due voci a confronto** in Giocatori, sotto il testa a
testa; **Squadra nel tempo** in Dati squadra, sotto «Noi contro loro». Il codice sta in
`pagina.js` (`graficiAndamento`, `graficiConfronto`, `graficiSquadra`, separati dal disegno);
sotto ogni grafico c'è la tabella «Vedi i numeri», scritta dagli stessi numeri, che è anche
quella che `test_grafici.js` confronta.

Perché sono fatti così:

- **niente che si veda già altrove.** Il prototipo aveva una classifica a barre per voce: è
  stata tolta perché Gol, Assist e Media voto stanno già nella rosa. Andamento aggiunge quello
  che la rosa non ha (la strada, non solo la media di tutto il titolo); Squadra nel tempo
  aggiunge la strada alla fotografia di «Noi contro loro»;
- **le finestre sono 10 partite, 20 partite, tutto** (Peppe, 10/12/2026), uguali nei tre
  grafici. Con «tutto» la linea parte dalla quinta partita: prima sono una o due partite e
  oscilla a caso;
- **un punto per serata, non per partita.** Sul prototipo la squadra con un punto per partita
  (444) era un elettrocardiogramma; a fine serata (73 punti) si legge la tendenza;
- **le coppie del confronto sono fisse.** Con due menu liberi si potevano mettere insieme voci
  che non rispondono a nessuna domanda. Il criterio non è la correlazione: misurata il
  10/12/2026 sui 15 giocatori di FC 27 con almeno 30 partite, tiri e voto hanno r = 0,51 (il
  voto di EA premia chi entra nell'azione), mentre contrasti tentati e % vinti hanno r = −0,80
  ed è una delle coppie più utili. Conta che la coppia risponda a una domanda; le quattro zone
  sotto il grafico dicono cosa vuol dire stare in ognuna;
- **con 10 e 20 partite il confronto lascia fuori chi non gioca da 10 serate.** Le «ultime
  10» di chi non si vede da settimane finirebbero accanto a quelle di ieri;
- **la linea della squadra in Andamento** è la media di tutte le pagelle per le voci del
  giocatore, e i risultati della squadra in tutte le partite per «la squadra quando gioca lui»:
  per quelle la media delle pagelle peserebbe ogni partita per quanti erano in campo;
- **le voci noi contro loro** (tiri, passaggi, contrasti) usano solo le partite con i numeri
  dell'avversario, come la tabella sopra; una partita senza, contata come zero, abbassava la
  media «loro» (sul prototipo succedeva);
- **le percentuali sono riusciti / tentati sui totali**, come ovunque nella pagina.

I colori delle linee sono `#4f9bf5`, `#e76624`, `#00a888`, passati dal validatore di palette
della skill dataviz sul fondo dei pannelli (`#12171f`), tutte le coppie: l'azzurro del tema
(`#6ea2ff`) è troppo chiaro per stare accanto agli altri due e non passa il controllo di
luminosità.

Due sessioni nello stesso giorno (il 06/12/2026: pomeriggio e notte) prendono anche l'ora
d'inizio sull'asse e in tabella, altrimenti sarebbero due «06/12» indistinguibili.

## I pesi dell'Indice di Forza stanno in un posto solo

`PESI_INDICE` e `PESI_TECNICA` in `modello/pagina.js`. Erano ripetuti a mano in **quattro**
punti — generale storico, generale forma, per reparto, per ruolo EA — ed è il tipo di
duplicato che prima o poi si disallinea in silenzio. Otto controlli in `test_ruoli.js`
impediscono che le copie tornino.

Il 24/08/2026 il club ha deciso due ritocchi, entrambi con la misura davanti:

- **il MOTM è sceso dal 15% al 5%**, i dieci punti alla media voto. Il premio di migliore in
  campo è quasi automatico quando si vince (correla +0,79 con la vittoria) e messo alla
  prova non si conferma: +0,08 fra prima e seconda metà dell'archivio;
- **l'efficienza tecnica** era la media semplice di passaggi, contrasti e tiro. I contrasti
  sono scesi, perché sono la voce più ambigua delle tre: chi ne tenta di più ha la
  percentuale più bassa (correlazione **−0,78**), quindi in parte premia chi sceglie i
  duelli facili. Sulle altre due il vizio non c'è — tiri +0,36 e passaggi +0,44. Dal
  29/08/2026 i pesi dei tre pezzi **cambiano con il reparto**, vedi più sotto.

Sostituire la percentuale di contrasti con i **contrasti vinti a partita** è stato proposto
e **scartato dal club**: la voce si chiama efficienza e deve restare efficienza, chi tenta
tanto e sbaglia tanto va penalizzato lo stesso.

I pesi dei pezzi **cambiano con il reparto** — una taratura per reparto, vedi
[I pesi della tecnica sono quattro](#i-pesi-della-tecnica-sono-quattro-uno-per-reparto).
È l'unico punto della dashboard dove i pesi dipendono dal ruolo. Per i difensori c'è un
quarto pezzo, i gol subiti ogni 90' in campo: vedi
[Gol subiti dei difensori](#gol-subiti-dei-difensori-27102026).

### La ritaratura del 29/08/2026

Nata da una domanda: *«non è possibile che tra me e Adriano ci sia tutto sto margine»*. Il
distacco era **94 contro 59** fra gli attaccanti. Misurando, non era colpa dei pesi.

| | Prima | Dopo |
| --- | ---: | ---: |
| media voto | 50% | **30%** |
| gol + assist | 20% | **30%** |
| efficienza tecnica | 10% | **25%** |
| % vittorie | 10% | 10% |
| MOTM | 5% | 5% |
| disciplina | −5% | −5% (penalità separata) |

**Con la media voto a metà peso l'indice era una classifica della media voto**, e le altre
cinque voci facevano da contorno. Ma i pesi nuovi da soli **peggioravano** il caso: Adriano
saliva da 94.0 a 97.4, perché era primo sia sul rating sia sui gol+assist. La causa era
un'altra.

**Ogni voce era riscalata fra il peggiore e il migliore del gruppo.** Fra gli attaccanti la
scala della media voto era larga **1,15 punti** (da 7,11 a 8,26), quindi mezzo punto di
differenza reale occupava il 41% della scala e valeva 20 punti di indice: un vantaggio del
**5,6%** diventava un distacco del **41%**. E chi era ultimo prendeva **zero** anche con
7,11 di media, che è una prestazione normale.

Dal 29/08 ogni voce ha una **scala fissa**: media voto **5–10**, gol+assist **0–4**, MOTM
0–50%. Un 5 è una prestazione pessima e un 10 esiste davvero; quattro gol+assist a partita
lasciano spazio a un attaccante fortissimo senza sprecare mezza scala — era stato proposto
0–7, ma sette a partita non è un tetto ambizioso, è irraggiungibile, e un tratto di scala
che nessuno raggiungerà mai non distingue nessuno: schiaccia solo tutti verso il basso. Zero significa zero, e i
punteggi diventano confrontabili **fra reparti** e **fra titoli** — cosa che con FC 27 a tre
settimane vale più della taratura stessa. Il distacco fra i due è passato da **35 a 11
punti**, con l'ordine invariato: Adriano resta primo, perché lo è su quattro voci su cinque.

### Una percentuale vale quanto il suo denominatore

Segnalato da Peppe il 29/08/2026: un centrocampista risultava a **97** di efficienza
tecnica. I numeri dietro quel 97, su 14 partite in quel ruolo:

| | riuscite / tentate | a partita | |
| --- | ---: | ---: | --- |
| passaggi | 269 / 307 = 87,6% | 21,9 | solido |
| contrasti | 15 / 26 = 57,7% | 1,9 | fragile |
| tiro | **6 / 10 = 60,0%** | 0,7 | niente |

Sei gol su dieci tiri: vero come numero, privo di significato come misura — e valeva il 30%
della voce. Peggio, il 57,7% e il 60% **sfondavano il tetto** delle rispettive scale e
venivano tagliati a 1,00: due pezzi su tre al massimo assoluto.

L'indice principale smorzava già chi ha poche partite, ma i tre pezzi della tecnica erano
rapporti grezzi: **6 su 10 contava quanto 60 su 100**.

Ogni percentuale viene ora tirata verso la media del club in proporzione ai **tentativi**,
non alle partite — perché ciò che rende affidabile una percentuale è il denominatore. Le
soglie di credibilità sono 150 tentativi per i passaggi, 40 per i contrasti, 25 per i tiri:
l'ordine di grandezza in cui il dato smette di essere aneddotico.

Nel dettaglio cliccabile la riga lo dice a parole — *«60% **vale** 40% — su 10 tiri»* — e
dove le prove bastano la seconda percentuale non compare. La prima versione mostrava il
valore vero **barrato** accanto a quello corretto: illeggibile, e per giunta sfasciava la
griglia perché la colonna era larga 52 pixel e ci finivano due numeri. Lezione minuta ma
generale: **una colonna a larghezza fissa va dimensionata sul contenuto più lungo che potrà
mai contenere**, non su quello che contiene il giorno in cui la si scrive.

Il caso segnalato passa da **97 a 72**. E funziona nei due sensi: chi aveva 0% su due tiri
veniva trattato da incapace, e risale — Maverik fra gli attaccanti va da 13 a 44 di tecnica.

**Effetto collaterale che vale la pena dichiarare:** la classifica dei difensori si è
appiattita a 33,7 / 33,1 / 32,2. Non è un difetto, è la verità — diciassette partite fra tre
giocatori non permettono di distinguere nessuno, e il pannello lo dice già.

### La % vittorie è uscita dall'indice

Stesso giorno, dopo aver misurato l'affidabilità **voce per voce**: dividendo a caso le
partite di ogni giocatore in due metà, quanto si somigliano i due punteggi?

| Voce | Affidabilità | Peso che aveva |
| --- | ---: | ---: |
| contrasti | 0,948 | 2,5% |
| gol + assist | 0,881 | 30% |
| MOTM | 0,823 | 5% |
| media voto | 0,811 | 30% |
| passaggi | 0,717 | 11,2% |
| tiro | 0,273 | 11,2% |
| **% vittorie** | **−0,401** | **10%** |

Il valore negativo era in parte un artefatto del metodo, ma la verifica con divisione
**cronologica** ha confermato il sostanziale: **+0,008**, cioè zero puro, contro +0,71 della
media voto e +0,76 dei gol+assist.

La causa è strutturale e nessun peso la aggiusta: la vittoria è della **squadra**, e due
giocatori di questo club condividono in media il **66% delle partite**. Vincono e perdono
insieme, e infatti stavano tutti fra il 41,9% e il 56%. **Non era rumore: era una costante
travestita da variabile**, che si portava via il 10% del peso distribuendolo a caso.

I dieci punti sono andati metà alla media voto (35%) e metà all'efficienza tecnica (30%).
La % vittorie **resta visibile nelle tabelle**: è un dato che si guarda volentieri,
semplicemente non misura il singolo.

Il guadagno in affidabilità è **piccolo e onesto dirlo**: da 0,777 a 0,784 sulle metà, cioè
da 0,875 a 0,879 sull'indice intero. Una voce senza varianza fra i giocatori toglie poco
rumore quando esce, perché ne aggiungeva poco. Resta giusto toglierla perché dava peso a
caso, non perché cambi molto i numeri.

**Una tentazione da non seguire.** I contrasti hanno l'affidabilità più alta di tutte
(0,948) e pesano il 2,5%: alzarli sembra ovvio ed è sbagliato. Sono stabili **perché
misurano lo stile, non la bravura** — chi ne tenta pochi e facili ha una percentuale
altissima (correlazione −0,78 fra tentativi e riuscita). Stabile e utile sono due cose
diverse, e un indice pesato solo sull'affidabilità premierebbe chi non prova niente.

### Le colonne stanno in ordine di peso

Nelle tabelle dell'Indice di Forza le voci compaiono **dall'più pesante alla più leggera**,
con il peso scritto nell'intestazione:

```
Media 35%  |  G+A/partita 30%  |  Tecnica 30%  |  MOTM% 5%
```

Prima c'era una colonna **Win%** che non pesa più nulla — è uscita dall'indice il
29/08/2026 — e **mancava del tutto la tecnica**, che pesa il 30%. Si guardava una tabella in
cui la voce più importante dopo la media voto era invisibile, e una che non conta occupava
spazio. Il caso concreto: domenicocasaburi sta sopra ktm-008 pur avendo media, gol+assist e
MOTM peggiori, e il motivo — **tecnica 63 contro 52** — non si leggeva da nessuna parte.

I pesi dell'indice sono gli stessi per tutti i reparti, quindi l'ordine delle colonne è
identico ovunque. A cambiare col reparto sono i pesi *dentro* la tecnica.

**E quelli si aprono cliccando sul numero della colonna Tecnica**, in entrambe le tabelle:

```
Efficienza tecnica — pesi da Attaccanti
                      valore   dove cade sulla sua scala   scala   peso   punti
passaggi riusciti      77.3%   ████████████░░░░░░░         60–90   ×45%    25.9
contrasti riusciti     30.6%   ██████░░░░░░░░░░░░░          5–50   ×10%     5.7
tiri trasformati       38.2%   ███████████░░░░░░░░         10–50   ×45%    31.7
                                                                          ─────
efficienza tecnica                                                           63
```

La barra dice **dove cade il valore sulla propria scala**, non su una da 0 a 100: un 30,6%
nei contrasti è a metà strada, non «quasi zero». Ed è il punto in cui la taratura per
reparto diventa visibile — gli stessi numeri grezzi di ktm-008 danno 52 da attaccante, 46 da
esterno, 40 da centrocampista e 28 da difensore.

Tre controlli in `test_ruoli.js` verificano che il dettaglio non menta: i tre pezzi devono
**ricostruire esattamente** il numero scritto in tabella (37 righe controllate), i pesi
devono essere quelli del reparto, e le barre non devono uscire dal contenitore nemmeno con
valori fuori scala.

#### Il riquadro che spiegava un numero diverso da quello mostrato (31/08/2026)

Nella **classifica generale** — quella con i filtri finestra e peso della forma — la colonna
Tecnica diceva `68` e il riquadro aperto sulla stessa riga sommava `71`. Alla vista
predefinita lo scarto arrivava a **sette punti** su Adriano, quasi sette su Jysmu.

Le due cose calcolavano davvero numeri diversi:

| | cosa faceva |
|---|---|
| **colonna** | mescolava le due efficienze **già calcolate**: `8% × tecnica di carriera + 92% × tecnica di forma` |
| **riquadro** | mescolava le tre **percentuali grezze** e poi rifaceva il calcolo da capo |

Coinciderebbero se il calcolo fosse lineare. Nel codice c'era anche scritto — *«la
normalizzazione è lineare, quindi mescolare i grezzi dà lo stesso risultato dei
normalizzati»* — ed era vero **quando è stato scritto**, con media voto, gol+assist e
cartellini. La tecnica è stata agganciata a quello stesso meccanismo più tardi, e non è
lineare: lo smorzamento dipende dai tentativi, e le scale tagliano a 0 e a 100. Un commento
esatto è invecchiato in silenzio insieme al codice che descriveva.

Ai due errori se ne sommava un terzo, più concreto: il riquadro scriveva **«su 8810 passaggi
tentati»**, cioè i tentativi di *carriera*, accanto a percentuali che erano al 92% di
*forma*. Quindi non smorzava quasi niente proprio dove il campione era piccolo — su Jysmu
mostrava `50% di tiri` senza dire che erano **quattro tiri**.

La correzione: si mescolano le **quote**, cioè i tre valori già portati sulla loro scala, e
non le percentuali. La somma pesata resta lineare lì, quindi le tre righe tornano a sommare
esattamente alla colonna con qualsiasi filtro.

Una riga per pezzo, e la percentuale scritta è **quella che genera i punti a fianco** — già
corretta per il numero di prove e per il miscuglio storico/forma. Il conto torna anche
rifacendolo a mano:

```
passaggi riusciti     81.5%   ████████████░░░░░░   ×45%   32.2      (81.5−60)/30 × 45
contrasti riusciti    15.8%   ██░░░░░░░░░░░░░░░░   ×10%    2.4      (15.8−5)/45 × 10
tiri trasformati      40.3%   █████████████░░░░░   ×45%   34.1      (40.3−10)/40 × 45
                                                          ─────
efficienza tecnica                                           69
```

Una prima versione mostrava due righe per pezzo — carriera e finestra separate, ciascuna con
le sue prove. Scartata: troppo rumore accanto ai numeri, e «sue ultime 19 partite» faceva
nascere la domanda sbagliata. Quello che serve sapere è **quale percentuale conta**, non da
quali due pezzi nasce.

**Perché nessun test se n'era accorto.** Un controllo che fa esattamente questa somma esisteva
già dal 29/08 in `test_ruoli.js`. Ma girava su *Reparto per reparto*, dove non c'è nessun
miscuglio: colonna e riquadro partono dagli stessi identici numeri e **non possono**
divergere. Il test verificava il caso in cui la proprietà è vera per costruzione. Da qui
`test_tecnica.js`, che la verifica dove può rompersi: 15 combinazioni di finestra e peso, su
ogni giocatore, e gira in `giro.sh` prima di pubblicare.

Terza cosa, trovata cercando questa: in `computeRoleAggregates` (la formazione tipo) lo
smorzamento veniva chiamato con `a.passAtt`, `a.tackleAtt`, `a.shots`, mentre su quell'oggetto
i campi si chiamano `sumPassAttempts`, `sumTackleAttempts`, `sumShots`. Tre `undefined`, e
`versoLaMediaTecnica` è scritta per tollerare il tentativo mancante — senza denominatore non
si può smorzare — quindi restituiva il valore grezzo. **Lo smorzamento lì non si è mai
applicato, senza un errore, senza un test rosso, senza niente.** Corretto: la formazione tipo
scelta non cambia, cambiano solo i punteggi interni.

### I pesi della tecnica sono quattro, uno per reparto

Fino al 29/08/2026 le tarature erano **due**: i difensori e "tutti gli altri". Ma quel
secondo gruppo metteva insieme un centrocampista e un attaccante, che con la palla fanno
mestieri diversi — il primo la fa girare e recupera, il secondo la mette dentro.

| Reparto | Passaggi | Contrasti | Tiro | Gol subiti ogni 90' |
| --- | ---: | ---: | ---: | ---: |
| Difensori | 25% | **40%** | 5% | **30%** |
| Centrocampisti | 40% | 30% | 30% | — |
| Esterni | 40% | 20% | 40% | — |
| Trequartista | 50% | **10%** | 40% | — |
| Attaccanti | 45% | **10%** | 45% | — |

Fino al 27/10/2026 i difensori avevano 40% / 50% / 10% e nessuna voce sui gol subiti.

La regola del club: **i contrasti hanno il peso minimo solo per gli attaccanti**, e crescono
scendendo verso la difesa. I passaggi sono il mestiere comune a tutti, quindi il loro peso
quasi non cambia; a scambiarsi il posto sono contrasti e tiro.

Il reparto usato è quello **abituale** (`roles.json`) nella classifica generale, e quello
**della singola partita** nelle classifiche per reparto, dove il ruolo si conosce volta per
volta. Prima la generale usava sempre i pesi dell'attacco, anche per un centrocampista.

Effetto misurato subito: fra i difensori **Ocirne passa primo** (efficienza tecnica 82,3) e
gio05596 sale nella generale, perché da centrocampista i suoi contrasti ora valgono il 30%
invece del 10%.

Sei controlli in `test_ruoli.js` bloccano la monotonia: se un giorno qualcuno riscrive i pesi
e i contrasti smettono di calare dalla difesa all'attacco, il test diventa rosso.

### Le tre percentuali della tecnica non erano confrontabili

Difetto trovato lo stesso giorno, e più grave del precedente. Sull'archivio i **passaggi
riescono al 79,3%** e i **contrasti al 15,1%**: sommarli come numeri grezzi significa che i
contrasti valgono strutturalmente meno, qualunque peso si dia loro.

A pagarne il prezzo erano **solo i difensori**, gli unici ad averli al 50%: la loro
efficienza tecnica usciva fra 37 e 58 contro il 37–86 dei centrocampisti. Con la tecnica
salita al 25%, perdevano quasi tutta la voce per come è fatta la formula, non per come
giocano — e l'ordine del reparto si ribaltava.

Ogni pezzo viene ora portato sulla **propria** scala prima di essere pesato: passaggi 60–90,
contrasti 5–50, tiro 10–50, estremi presi dai dodici giocatori con almeno dieci partite.
Così un 15% nei contrasti vale un terzo della scala invece di quasi zero.

### La difesa non è valutabile, e la pagina lo dice

Al 29/08/2026 il reparto difensori ha **tre giocatori per diciassette partite** complessive,
contro le centinaia degli altri — e in `roles.json` **nessuno è marcato difensore in modo
stabile**: ci sono capitati, partita per partita. Un indice calcolato lì è aritmeticamente
corretto e non significa niente, quindi il pannello lo dichiara invece di far finta.

Peggio: manca proprio la metrica che conterebbe. **EA restituisce i clean sheet sempre a
zero** — 1 prestazione su 671, verificato sul grezzo, non è un difetto del nostro ingest.

Esiste però `goalsconceded`, i gol subiti mentre il giocatore era in campo, ed è valorizzato
davvero (valori da 0 a 8). Lo stavamo buttando. **Dal 29/08 lo archiviamo**, e le 102
prestazioni che avevano ancora il grezzo sono state recuperate. Non serve oggi: serve il 18
settembre, quando i ruoli saranno stabili dal primo giorno.

### Gol subiti dei difensori (27/10/2026)

Il 06/09/2026 si era deciso di aggiungere le **reti inviolate individuali** ai pesi dei
difensori al passaggio a FC 27, quando ci fossero stati abbastanza dati. Il 27/10/2026 i dati
c'erano — 90 prestazioni da difensore in FC 27, tutte con `goals_conceded`, contro le 9 del
06/09 — ma misurandoli è venuto fuori che la rete inviolata **non è una misura individuale**:

| Misura, FC 27 al 27/10/2026 | Valore |
| --- | --- |
| `goals_conceded` uguale ai gol subiti dalla squadra | 1021 righe su 1044 (98%) |
| partite con un difensore in cui il dato è identico per tutti i compagni | 50 su 53 |
| reti inviolate dei difensori nate da un'uscita anticipata (squadra ha preso gol) | 2 su 18 |
| differenze fra difensori oltre il caso (permutazione) | no, p = 0,16 |

Peppe ha voluto comunque che i gol subiti pesassero sul difensore: dare alla difesa la
responsabilità dei gol presi è una scelta del club, non una misura statistica, ed è
dichiarata come tale. La forma scelta toglie le due distorsioni peggiori della rete inviolata:

- **gol subiti ogni 90 minuti in campo** invece del sì/no: perdere 1-0 e 5-0 non valgono
  uguale, e chi esce al 10' pesa un nono di partita. Si contano solo le righe con gol
  subiti e almeno un secondo in campo (le partite inserite a mano non hanno né l'uno né
  l'altro);
- **smorzati verso la media del club** in proporzione alle partite da 90' giocate, come
  passaggi e contrasti lo sono ai tentativi: con 5 partite il valore del giocatore conta
  per metà (`TENTATIVI_CREDIBILI.difesa`).

Scala **da 4 a 0**: zero gol subiti vale il massimo, quattro o più valgono zero (media del
club al 27/10/2026: 2,52). Pesi del difensore 25 / 40 / 5 / 30, quelli già decisi il 06/09.

Dove viene il dato:

- nelle **classifiche per reparto**, dalle sole partite giocate in quel reparto;
- nella **classifica generale**, la "carriera" è tutto l'archivio del titolo (EA non tiene i
  gol subiti nella carriera) e la forma è la finestra scelta, come per gli altri pezzi;
- la **formazione tipo** non lo usa: lì per decisione del club non si usano pesi di ruolo.

Vale anche per la pagina d'archivio di FC 26, che si genera con lo stesso codice: lì molte
prestazioni sono di prima del 29/08/2026, quando `goals_conceded` non si archiviava ancora, e
per quelle il pezzo vale la media del club.

Effetto misurato subito (27/10/2026, classifica dei difensori di FC 27, minimo 3 partite):
ktm-008 resta primo; m4tt1asgn8 sale dal 6° al 5° e Smilzo_87 dall'8° al 6°; Maverik_44_ e
YnotPa84 scendono di due posti; Jysmu resta ultimo ma con distacco maggiore (5,08 gol subiti
ogni 90'). La tecnica di **tutti** i difensori scende, da 3 a 16 punti: a un difensore nella
media del club (2,52 gol ogni 90') il pezzo dà 11 punti su 30. Nella classifica generale
questo pesa sui difensori abituali rispetto agli altri reparti: m4tt1asgn8 passa da 54 a 50
di tecnica e resta sesto.

`test_tecnica.js` controlla i pesi, la direzione della scala (più gol, meno tecnica), che
senza minuti si valga la media e non il massimo, che il valore di carriera sia quello delle
righe grezze dell'archivio, e che la riga compaia solo nei riquadri dei difensori.

### Il ricalcolo indipendente (28/10/2026)

Su richiesta di Peppe, un controllo intero dell'indice e del testa a testa: ogni numero
rifatto in Python dai dati grezzi e dalle regole di questo README, senza il codice della
pagina, e confrontato con quello stampato. I dati della pagina coincidevano col database;
reparto per reparto tornava tutto. Tre difetti, tutti invisibili ai test che c'erano:

| Difetto | Cosa succedeva | Effetto |
| --- | --- | --- |
| **MOTM della forma** | nella forma la quota di MOTM era una frazione (0,20) misurata sulla scala in percentuale (0–50): valeva quasi zero per tutti. Nello storico invece si moltiplicava per 100 | fino a 0,8 punti nella vista predefinita (ordine invariato), fino a 1,7 a sola forma, con qualche scambio di posizione |
| **valori del testa a testa** | sotto i pezzi della tecnica comparivano le percentuali grezze, mentre i punti nascono da quelle corrette per il numero di prove. «Realizzazione 0,0% contro 29,0%» dava +1,6 a chi aveva lo 0%, perché lo 0% su pochi tiri vale la media del club | il 30% delle righe dava i punti a chi mostrava il valore peggiore |
| **tentativi di carriera** | a 0% realizzati la stima dei tentativi vale zero, come se non si fosse mai tirato. La colonna Tecnica correggeva con i tentativi della finestra, l'indice no: due tecniche diverse per lo stesso giocatore | brizeer87 61,5 nell'indice e 60,6 in colonna; nel testa a testa le due differenze avevano segno opposto e la ripartizione capovolgeva **tutti** i pezzi |

Correzioni: il MOTM della forma si moltiplica per 100 come nello storico; il testa a testa
scrive i valori **contati**, gli stessi del riquadro della colonna Tecnica, e anche gli
estremi della rosa in fondo; i tentativi di carriera sono la stima di EA ma **mai meno di
quelli contati in tutto l'archivio del titolo**, la stessa regola per indice e colonna e
indipendente dalla finestra scelta (lo storico resta storico).

Dopo le correzioni, nel testa a testa a pesi uguali i punti vanno sempre a chi ha il valore
migliore. Restano righe in cui vanno a chi ha il valore peggiore (il 26%), tutte con pesi
diversi per i due — un centrocampista è premiato sui contrasti tre volte più di un
attaccante — e la riga lo scrive: «pesa 10% a uno, 30% all'altro».

**Perché nessun test l'aveva visto.** Il MOTM sbagliato entrava sia nel punteggio sia nelle
voci del testa a testa, quindi le voci sommavano al distacco al centesimo: i controlli di
coerenza passavano tutti. Da qui `test_indice.js`, che rifà i conti per conto suo e diventa
rosso su ognuna delle tre correzioni tolta da sola (provato).

### Passaggi tentati a partita: un dato, non una voce (28/10/2026)

Chiesto da Peppe come dato da guardare nella sezione Giocatori — colonna da aggiungere nella
tabella e casella nella scheda — e **deliberatamente fuori dall'Indice di Forza**. Misurato
prima di aggiungerlo, su FC 27:

| | |
| --- | --- |
| stabilità (partite pari contro dispari) | +0,85, la più alta di tutte le voci |
| legame con la vittoria | −0,02, nessuno |
| passaggi riusciti a partita per posizione EA | attaccanti 16,5, centrocampisti 13,8, difensori 10,4 |

Stabile e utile sono due cose diverse, come per i contrasti: descrive lo stile di gioco, e
da noi chi passa di più sono gli attaccanti, non i centrocampisti. Come voce dell'indice
avrebbe premiato attaccanti e trequartisti senza misurare niente che faccia vincere.

**Tentati, non riusciti**: dice quanto uno è coinvolto nel gioco; la precisione sta già in
«% Passaggi». EA non dà i tentati di carriera, quindi si stimano da riusciti e percentuale,
con l'archivio come minimo (`tentativiDiCarriera`, la stessa regola dell'indice). Verificata
contro i tentati contati davvero nelle partite di FC 27: scarto massimo 0,4 a partita. Per
chi non è in rosa la scheda usa solo l'archivio, dove i tentati sono contati.

## Traguardi storici: la Divisione 1 (07/11/2026)

La notte del 07/11/2026 il club è arrivato in **Divisione 1, per la prima volta nella sua
storia**, con quattro vittorie di fila (4-1, 2-0, 4-2, 3-2): secondo i contatori di EA la
promozione arriva con il 3-2 contro MixFood FC, l'unica partita fra le due letture in cui il
contatore cresce. Peppe ha chiesto di festeggiarla in Home e di onorare i **6 eroi**, i
titolari di tutte e quattro: Ironman-6-6 (8 gol), Pesix_97, eredes, ilmillejr,
VRT_ernestino, Smilzo_87.

Il traguardo sta nei Record, sotto «Traguardi»: nome, data, il risultato della decisiva e i
nomi degli eroi, cliccabili. Dal 07 all'08/11/2026 c'è stata anche una festa in cima alla
Home (pannello dorato, coriandoli, una tessera per eroe), pensata per restare finché non si
retrocedeva: l'08/11 Peppe ha chiesto di toglierla e di lasciare il traguardo solo nei Record,
nella forma corta. `test_traguardi.js` controlla che non ricompaia altrove.

Il traguardo sta in `traguardi.json`, scritto a mano e congelato come il pagellone di FC 26:
gli eroi sono quelli di quelle partite e non devono cambiare con le partite che arrivano dopo.
Nel file non c'è nessun numero: le cifre le calcola la pagina dalle partite. La divisione è
quella che ha detto Peppe — EA non la dà, vedi «Record e scalata».

## Carriera nel club (29/10/2026)

Chiesta da Peppe: per ognuno di chi è nel club oggi, presenze, gol, assist e il resto **titolo
per titolo** e **in totale**. Una voce di menu, «Carriera», e un riquadro nella scheda di ogni
giocatore. Le cifre di ogni titolo sono quelle che EA tiene per il club di quel titolo, quindi
complete: per FC 26 tutte le 800 partite del club, non solo quelle archiviate da agosto. I
conteggi si sommano; la media voto e la % vittorie si **pesano sulle partite**, perché una
media fra due titoli da 483 e 156 partite non è una media.

La tabella si comporta **esattamente come quella dei Giocatori** (richiesta di Peppe): filtro
per nome, «Ordina per», intestazioni cliccabili con il secondo clic che inverte, colonne da
aggiungere. In più il **titolo**: «Totale» di tutti i titoli, che è il predefinito, oppure uno
solo. I titoli vengono da `club.json`: al passaggio a FC 28 il club nuovo entra nel totale e
nel selettore da solo. La prima versione mostrava per ognuno tre righe (totale e titoli) e non
si poteva ordinare: scartata il giorno stesso.

**Costruendola è venuto fuori un difetto che c'era già.** La rosa di ogni titolo usava
l'*ultima* lettura di EA, e una carriera — che può solo crescere — EA la restituisce ogni tanto
più bassa (da 4 partite a 1, da 355 a 354, poi torna normale). E il **18/09/2026**, all'uscita
di FC 27, ha **azzerato a una partita** la carriera di FC 26 di chi era passato al club nuovo:
Pesix_97 da 491 partite a 1, ilmille da 640 a 1, e così Smilzo_87, ktm-008, FFLI_Adriano,
Jysmu. Con la soglia di 30 partite della pagina di FC 26, **quei sei erano spariti dalla sua
rosa** e da tutte le sue classifiche: 7 giocatori invece di 13. Nessun errore da nessuna parte,
solo una rosa più corta.

La regola ora è **la lettura con più partite**, a parità la più recente (sul titolo attivo
resta l'ultima, com'era). Sta in `build_data`, quindi vale per la rosa di ogni pagina e per la
carriera. `TestCarriera` in `test_pipeline.py` la controlla contro le letture grezze, e con una
lettura azzerata inventata apposta.

## Record e scalata (28/10/2026)

Chiesti da Peppe per rendere la dashboard più appassionante: una sezione **Record** con i
record della squadra e quelli personali dentro la squadra, la **scalata** (promozioni e
retrocessioni come eventi), e un **resoconto della serata** a parole in cima alla home. Le
rivalità con gli avversari sono state scartate dopo averle misurate: in FC 27 su 163 club
affrontati se ne sono ritrovati 4, due volte ciascuno.

**I premi individuali erano stati tolti il 23/08/2026** perché mettevano i giocatori in gara
fra loro. I record personali sono una scelta diversa del club: si batte un numero, non un
compagno, e ogni record dice quando e contro chi.

| | Record |
| --- | --- |
| squadra | vittorie di fila, partite di fila senza perdere, partite di fila senza subire gol, vittoria più larga, più gol in una partita, più vittorie e più gol in una serata, skill rating più alto |
| giocatori | gol, assist, gol+assist, voto, passaggi riusciti e contrasti vinti in una partita; gol in una serata; partite di fila a segno |

Le regole: vale il valore più alto, e **a parità il record è di chi ci è arrivato prima** —
chi lo raggiunge dopo lo eguaglia (per un giocatore che ripete la propria prestazione si
scrive «ripetuto»). «Battuto nell'ultima serata» vuol dire che il record di adesso supera
quello di prima della serata ed è stato fatto lì. Le serie di un giocatore contano le partite
**giocate da lui**: un'assenza non interrompe la serie, una partita senza gol sì.

### Quale partita ha portato una promozione

EA conta promozioni e retrocessioni, e la partita che le ha portate si ricava da due dati,
ognuno preso dove è affidabile: **quante** partite dal contatore di EA nella stessa
istantanea, **quali** dall'orario — le ultime giocate prima di quella lettura. La prima
versione usava solo l'orario, cioè le partite *fra* due letture, e la prima promozione di
FC 27 restava senza partita: EA aggiorna i contatori qualche minuto dopo, e la partita delle
22:38 cadeva prima della lettura delle 22:46. Contare soltanto non basta nemmeno: all'archivio
manca una partita rispetto a EA, e contando si finiva su partite giocate *dopo* la lettura.
È il guasto già scritto in CLAUDE.md — contatore di EA (pubblicazione) contro orario di gioco.
Quando fra due letture le partite sono due, si indica la serata ma non la partita.

**La divisione attuale non si sa, e la pagina non la inventa.** Il campo `best_division` di
EA sembrava darla: con 6 promozioni, 1 retrocessione e un massimo in Divisione 3, l'unico
percorso coerente portava alla Divisione 3. Verificato sullo storico prima di usarlo: il
campo compare solo dal 15/10/2026, insieme alle partite dei playoff, e va e viene fra 0 e 3.
È un dato delle coppe. Si dice quindi quanto si è saliti rispetto alla partenza (oggi 5
divisioni sopra), che è vero. Il campo non compare più
nell'intestazione (tolto il 10/11/2026, vedi «L'intestazione»).

### Il resoconto della serata

Un messaggio a parole in cima alla home, non altri numeri: quante partite e come sono
andate, il migliore della serata (la media voto più alta fra chi ha giocato almeno metà
delle partite; a parità più gol e assist), i record battuti o eguagliati, una promozione o
una retrocessione, una serie aperta che valga la pena dire. I dettagli restano nelle Novità.

## La Home: serie, forma, serate sul grafico, serata in corso, giocatore del mese (05/11/2026)

**Serie in corso.** Si conta sulle partite in archivio, all'indietro dall'ultima, come le
serie dei Record (`serieInCorso()` in `pagina.js`). Prima arrivava dai contatori di EA, che
hanno solo `wstreak` e `unbeatenstreak`: dopo una sconfitta la scheda diceva «0 imbattuta».
Dopo una vittoria o una sconfitta vale la serie dello stesso esito; se è lunga una partita
sola e quella più larga («senza perdere» / «senza vincere») è più lunga, si mostra quella.
Dopo un pareggio, la più lunga delle due larghe. Le altre schede della riga restano i
contatori di EA: archivio e contatori possono differire di qualche partita (vedi «Salute
dell'archivio»), e la serie deve stare sulle stesse partite dei Record.

**Forma.** Le ultime 20 partite, col risultato dentro ogni pillola; un tocco mostra
avversario, data e serata. Con tutto lo storico erano sei righe di barrette in cui l'ultima
serata non si distingueva; lo storico intero sta in Partite.

**Serate sul grafico.** Ogni serata è una fascia dietro la linea dello skill rating, verde se
ha fatto salire il punteggio e rossa se l'ha fatto scendere; il tooltip dice bilancio e
punti. La fascia va dall'ultima rilevazione prima della prima partita all'ultima entro un'ora
dall'ultima partita. Una fascia di un colore solo copriva quasi tutto il grafico: lo storico
salva un punto solo quando i dati cambiano, cioè quasi solo durante le serate, e l'asse è a
categorie (un punto per rilevazione), non a tempo.

**Serata in corso.** Se l'ultima partita della serata è di meno di tre ore fa, misurate quando
la pagina si apre, la Home apre sulla serata: su telefono la scheda Serata, su schermo largo
il resoconto sopra il grafico, con l'etichetta «In corso». Non un orario fisso: si gioca anche
prima delle 22, e una pagina aperta la mattina dopo non deve dirlo.

**Giocatore del mese.** Il primo dell'Indice di Forza calcolato sulle sole partite del mese,
fra chi ne ha giocate almeno 15 (`MIN_PRESENZE_MESE`); a parità di punteggio, chi ha
giocato di più. Il mese è quello della serata, come in Serate. L'indice è lo stesso della
forma (`indiceSuPartite`), con gli stessi pesi e scale: nessun conto a parte che possa
divergere. Fino al 16/11/2026 la soglia era un terzo delle partite del mese, pensata per mesi
diversissimi (48 partite a settembre, 137 a ottobre); Peppe ha preferito un numero fisso, che
si conosce in anticipo e non cresce mentre il mese va avanti. Il prezzo: in un mese da 137
partite basta giocarne poco più di una su dieci, e in un mese con meno di 15 partite il premio
non si assegna. Una formula con gol+assist e media aggiunti all'indice è
stata scartata: dentro l'indice ci sono già, e contati due volte pesavano l'82,5%.
La sezione ha una pagina sua, **POTM** («Player of the Month», come in FIFA), nel menu sotto
Giocatori: stava nei Record, Peppe l'ha voluta a parte il 05/11/2026. È stata rifatta due volte
lo stesso giorno su sua indicazione:
la prima versione mescolava mese in corso e mesi chiusi, la seconda era troppo anonima e
metteva in risalto il primo del mese in corso come se avesse già vinto. Ora: prima l'**albo
d'oro**, una tessera per mese chiuso tutte uguali (il premio), con una tessera tratteggiata
per il mese in corso («si assegna il 1° …»); poi **la corsa** del mese, con tutti quelli che
hanno già le presenze, nessuno in oro. Le barre della corsa partono poco sotto l'ultimo in
corsa e non da zero: con punteggi fra 26 e 53 una barra da zero schiaccia i distacchi.
Le vittorie stanno dentro l'albo: ogni tessera dice «N° titolo» e in cima c'è il totale di ognuno, rifatto dalle partite di tutti i
mesi chiusi del titolo, anche quelli precedenti al premio. Conta solo il titolo della pagina:
settembre 2026 è diviso fra FC 26 (1–9/09, 60 partite) e FC 27 (dal 18/09, 48), e Peppe ha
scelto di contare solo FC 27 invece di due premi per lo stesso mese o di un indice che mescola
due giochi. L'archivio di FC 26 mostra i suoi mesi (agosto e settembre a FFLI_Adriano) nella
sua pagina, senza entrare nel conteggio di quella principale.

**Installabile sul telefono.** `manifest.webmanifest` e le icone in `icone/` fanno aggiungere
la pagina alla schermata Home come un'app a schermo intero. La CSP ammette il manifest con
`manifest-src 'self'`. Niente service worker, di proposito: servirebbe solo a far funzionare
la pagina offline, e il prezzo sarebbe una dashboard vecchia servita dalla cache dopo ogni
aggiornamento.

## Pagellone 2026 (01/01/2027)

Le pagelle ironiche di fine anno chieste da Peppe: squadra e quindici giocatori, ognuno con un
calciatore vero in annata storta. In Home c'è un **banner** che apre la pagina «Pagellone 2026»,
non le quindici schede intere: spingerebbero lo skill rating in fondo. Il Wrapped, che stava in
quel posto, ha ora una voce sua; le due stanno nel gruppo di menu «Il 2026».

`pagellone_2026.json` è **congelato** alla serata del 31/12/2026, con lo stesso taglio dei Wrapped
(06:00 del 1° gennaio, ora italiana) e gli stessi totali di EA. Una correzione si fa a mano lì.

## Wrapped (22/12/2026)

La stagione raccontata a schermate, sul modello di Spotify Wrapped: un banner nella
pagina «Wrapped» (fino al 31/12/2026 era in cima alla Home) apre il wrapped di squadra o quello di un giocatore, e le schermate si sfogliano come le
storie (tocco a destra o a sinistra, scorrimento, frecce della tastiera; Esc chiude).

Le scelte, di Peppe:

- **solo la stagione FC 27**: il banner c'è solo sulla pagina di quel titolo
  (`WRAPPED_TITOLO` in `wrapped_dati.js`), non nell'archivio di FC 26;
- **un wrapped per chi è in rosa**, cioè chi ha almeno le partite minime del titolo
  (`MIN_GAMES_PER_TITOLO`): la stessa soglia del resto della pagina, già applicata a
  `DATA.roster`;
- **resta finché non lo si toglie**, ma **racconta l'anno**: si aggiorna a ogni giro fino alla
  serata del 31 dicembre 2026, poi si ferma (vedi sotto, «Il taglio del 31 dicembre»);
- **numeri arrotondati**: interi, e voti e medie con un decimale. Deve essere una cosa da
  godersi, i numeri servono a scrivere il giudizio.

Da dove vengono i numeri. **I totali sono gli stessi del resto della pagina**: per un
giocatore partite, gol, assist, migliore in campo, voto, % vittorie e rossi vengono da
`DATA.roster`, come in Giocatori; per la squadra partite, bilancio e gol da `DATA.latest`, come
nelle schede della Home. Regola di Peppe del 22/12/2026, «se io ho 438, sui wrapped devono
essere 438»: la prima versione li sommava dalle partite in archivio e dava 436, perché EA
conta anche qualche partita che l'archivio non ha. Quello che esiste solo partita per partita
— ore in campo, partite dopo mezzanotte, coppie, serie, partita della vita, mesi, serate —
viene invece dalle **partite in archivio** (`DATA.matches`, `DATA.matchPlayers`), già pulite
dal generatore, e le percentuali di quelle voci usano le partite in archivio come
denominatore. `test_wrapped.js` confronta anche il wrapped di squadra con quello che le
schede della Home stampano.

### Il taglio del 31 dicembre

Contano le partite giocate prima delle **06:00 del 1° gennaio 2027, ora italiana**
(`WRAPPED_FINE`, in UTC le 05:00): la stessa regola delle serate, per cui una sessione che
comincia prima delle 06:00 appartiene alla sera prima. La serata di Capodanno conta tutta.

Il taglio si scontra con la regola dei totali uguali alla dashboard, e la vince lui. I totali
di EA (`DATA.roster`, `DATA.latest`) sono un numero solo, che da gennaio contiene anche le
partite nuove e non si può riportare al 31/12. Quindi:

- **finché non c'è nessuna partita dopo il taglio**, i totali sono quelli di EA, uguali a
  Giocatori e alla Home;
- **dalla prima partita dopo il taglio** (`WRAPPED_CHIUSO`), si contano dalle partite in
  archivio fino al taglio, e il banner e le copertine lo scrivono: «La stagione fino al 31
  dicembre». Da lì possono differire di qualche partita dalla carriera di EA. Scelta di
  Peppe del 22/12/2026, sapendolo. Anche chi ha un wrapped lo decidono allora le partite fino
  al 31/12: chi arriva alla soglia a gennaio non ha un anno da raccontare.

`test_wrapped.js` prova tutti e due i casi: la pagina vera e la stessa pagina simulata a
gennaio, con tre partite dopo il taglio, i totali di EA cresciuti e un giocatore che arriva
alla soglia solo a gennaio.

Le regole, quelle che `test_wrapped.js` rifà per conto suo:

- **posizione in rosa** = 1 + quanti hanno strettamente di più (a pari merito, stesso posto);
- **partita della vita** = voto più alto, poi più gol + assist, poi la prima in ordine di tempo;
- **coppia fissa** = il compagno con più partite insieme; **portafortuna** = quello con cui si
  vince di più in proporzione. Tutte e due fra chi ha almeno **40 partite insieme**
  (`WRAPPED_MIN_COPPIA`): sotto, una percentuale è rumore. La schermata apre sulla coppia
  fissa perché al 22/12/2026 il portafortuna era lo stesso giocatore per quasi tutti — che è
  invece diventato una schermata della squadra: chi fa salire di più le vittorie quando c'è,
  rispetto a quando manca (almeno 40 partite con e 40 senza);
- **dopo mezzanotte** = calcio d'inizio fra le 00:00 e le 05:59, ora italiana. La frase va per
  posizione in rosa e non per percentuale: al 22/12/2026 tutti stavano fra il 40 e il 60%, e
  una soglia fissa avrebbe detto a tutti la stessa cosa;
- **mese d'oro** e mese peggiore: percentuale di vittorie, fra i mesi con almeno 20 partite;
- **goleada** e **batosta**: lo scarto più grande, a parità più gol fatti (o subiti);
- a parità in una classifica («i numeri uno», le coppie) vince l'ordine alfabetico;
- il **personaggio** di fine wrapped (il Fuoriclasse, il Bomber, il Regista...) dipende da gol
  e assist a partita e dal reparto; i segni particolari (Nottambulo, Stakanovista, Fumantino,
  Uomo partita, Portafortuna) da soglie scritte accanto, in `wrappedGiocatore()`.

Le frasi sono scritte a mano a fasce: cambiano con i numeri, ma restano frasi fisse. Se una
fascia comincia a dire la stessa cosa a tutti, come è successo con le ore piccole, va
cambiata la regola, non la frase.

## Novità dall'ultima serata

La sezione in cima confronta **l'ultima serata con la penultima**. Prima confrontava gli
ultimi due aggiornamenti dello storico del club, e la finestra dipendeva da quando EA
pubblicava: poteva contenere una partita, sei o zero, e non corrispondeva a niente di
riconoscibile. La serata invece è l'unità in cui il club gioca e ragiona.

Cambia anche la fonte dei numeri: non la differenza fra due istantanee di totali di
carriera, ma le partite archiviate di quella serata. Sono esatte e non dipendono dai tempi
di pubblicazione di EA.

Per ogni giocatore: partite, media voto con la variazione rispetto alla **sua** serata
precedente, gol, assist e premi. Chi la volta prima non c'era viene dichiarato invece di
mostrare una variazione inventata, e in fondo si legge chi c'era prima e stavolta no.

Lo skill rating è l'unico dato che non viene dalle partite — si legge dalle istantanee del
club, prendendo l'ultima precedente all'inizio della serata. È una finestra, non una misura
esatta, e l'etichetta lo dichiara.

**Il colore è riservato alle variazioni, e segue il miglioramento — non il segno.** Tutti i
valori sono bianchi; solo i numeri col `+` o col `−` sono colorati, verde se le cose sono
andate meglio, rosso se peggio.

Prima erano colorati anche i valori grandi — 15 gol fatti in verde, 26 subiti in rosso, il
win rate in rosso sotto il 50% — e quel colore era un giudizio mascherato da dato: 26 gol
subiti in sette partite sono un numero, se sia molto o poco lo dice il confronto, non la
tinta. E il win rate cambiava colore per una partita.

Il caso che decide la regola sono i **gol subiti**: `+12` ha il più davanti ma è un
peggioramento, quindi è **rosso**. Il segno resta quello vero — dodici in più sono in più —
mentre il colore risponde all'unica domanda per cui serve un colore: *è andata meglio o
peggio?* Ogni scheda dichiara il proprio verso (`PIU_E_MEGLIO` o `MENO_E_MEGLIO`) invece di
lasciarlo dedurre, e un controllo in `test_ruoli.js` verifica proprio quel caso.

## Le serate si sfogliano da un calendario, non da un elenco che cresce

Fino al 02/09/2026 ogni sera con partite aveva un suo bottone, tutti in fila, uno per
giorno — funzionava con poche decine di serate, ma la fila non aveva un limite: con la
stagione ancora aperta fino al 18/09 sarebbero diventati troppi per stare su una riga,
anche a capo.

Ora è una griglia mensile: si apre sull'ultimo mese con partite (non sul mese del
calendario di oggi — con una pausa lunga potrebbero non coincidere), i giorni senza
partite restano visibili ma spenti e non cliccabili, e due frecce cambiano mese, disabili
oltre il primo e l'ultimo con dati.

Un giorno con **due sessioni** (è successo il 18/08: partita nel pomeriggio e poi la sera)
si distingue **anche visivamente**, non solo nel numero: il pallino col conteggio delle
partite diventa un quadratino verde invece che un cerchietto rosso. La regola del
raggruppamento — un bottone per giorno di calendario, non per sessione — resta quella
decisa a suo tempo (vedi il commento in `pagina.js`, funzione `renderSerate`); cambia solo
come viene mostrata.

I dati non sono cambiati: ogni serata aveva già un timestamp completo (`chiave`, in
`elenco_serate` dentro `generate_dashboard.py`), la griglia lo usa per sapere in che mese
e giorno piazzarla, con lo stesso scarto di sei ore già usato per l'etichetta "sera" — la
stessa regola in due posti, come sempre in questo progetto, l'avrebbe fatta prima o poi
divergere.

## Il confronto testa a testa spiega il distacco

Mostrava un grafico a barre con gol e assist come **totali di carriera** accanto a delle
percentuali: con 541 partite contro 96 il più anziano vinceva sempre, anche rendendo meno.

Ora il distacco nell'Indice di Forza viene spezzato nelle voci che lo compongono, e i pezzi
sommano esattamente al totale. Accanto a ogni voce ci sono i valori dei due giocatori e
dove si collocano nella rosa: «7,80 contro 7,50» non si legge finché non sai che la rosa va
da 6,80 a 8,00. L'efficienza tecnica si apre in una tendina nei suoi pezzi: tre, quattro
quando c'è di mezzo un difensore (i gol subiti ogni 90').

**Ogni pezzo usa i pesi del reparto di ciascuno dei due giocatori**, gli stessi del riquadro
della colonna Tecnica (`pezziTecnicaMisti` in `pagina.js`). Fino al 27/10/2026 la tendina
usava i pesi dell'attacco per tutti: il totale tornava lo stesso, perché i punti si
ripartiscono in proporzione, ma la ripartizione era falsa per chiunque non fosse attaccante
— rimettendo il vecchio calcolo, 47 pezzi su 12 coppie con un difensore escono sbagliati, uno
anche di segno (+7,9 invece di −4,85). Il controllo che c'era guardava solo che i pezzi
sommassero, e sommano sempre: per questo non se n'è mai accorto. Quello nuovo, in
`test_tecnica.js`, confronta ogni pezzo con i riquadri stampati nella classifica generale.

Sotto ogni pezzo della tecnica si leggono i valori **che generano i punti**: già corretti
per il numero di prove e mescolati fra storico e forma, come nel riquadro della colonna
Tecnica. Fino al 28/10/2026 c'erano le percentuali grezze, e uno 0% su quattro tiri — che
vale la media del club — sembrava regalare punti a chi l'aveva; vedi «Il ricalcolo
indipendente».

Il punto di vista è **il giocatore scelto a sinistra**, non chi sta più in alto in
classifica: verde quando è lui in vantaggio in quella voce, rosso quando è in svantaggio.
Scambiando i due menu i colori si invertono, ed è voluto — ancorare il colore al primo in
classifica obbligava a ricordarsi ogni volta quale dei due fosse.

I salti interni alla pagina usano `data-vai`, non `href="#..."`: la dashboard mostra una
sezione alla volta in base all'ancora, e un'ancora che non è una pagina fa tornare a home.
Due controlli in `test_ruoli.js` impediscono che il difetto rientri.

## La scheda si apre anche per chi non è ancora in rosa

La rosa mostra solo chi supera una soglia minima di partite di carriera (`MIN_GAMES` in
`generate_dashboard.py`). La sezione **Serate** invece elenca chiunque abbia giocato
quella sera, e quei nomi sono cliccabili: per un giocatore appena arrivato il clic
quindi non apriva niente, **in silenzio**. Nessun errore, nessun messaggio, solo un
nome che non risponde — segnalato dal club il 25/08/2026 su Bagherese_95, cinque
partite giocate la sera prima.

**Per FC 27 la soglia è 10 partite** (dal 18/11/2026; dal 19/09 al 17/11/2026 era 0, cioè
nessuna esclusione) — non per FC 26, che resta a 30. Il 18/11/2026, con i titolari a 50-280
partite, la soglia a 0 metteva in cima alla classifica delle percentuali un giocatore con 4
partite e il 75% di vittorie: Peppe l'ha portata a 10. Vale per rosa, classifiche e Indice di
Forza; non per la Carriera, che elenca chi è nel club su tutti i titoli. La soglia storica di 30 partite ha senso su un archivio maturo (centinaia di
partite a testa, com'è FC 26): a inizio stagione, con tutti a 3-4 partite, avrebbe svuotato
la rosa intera invece di escludere solo i pochi con un campione minuscolo. La soglia non è
più un solo numero ma una per titolo (`MIN_GAMES_PER_TITOLO` in `generate_dashboard.py`,
`{"FC 27": 10}`, col vecchio `MIN_GAMES = 30` come default per tutti gli altri).

Ora la scheda si costruisce dalle **partite archiviate**: presenze, media voto, gol,
assist, premi, percentuali di passaggi, contrasti e tiro, e in che ruolo ha giocato. Un
riquadro dichiara che i numeri sono veri ma parziali, e cosa manca — totali di carriera,
OVR e traguardi, che EA manda solo per chi è in rosa.

Il silenzio resta giusto in un caso solo: un nome che non ha proprio giocato non apre
niente, ed è quello che deve succedere.

## I campioni piccoli non pesano quanto quelli grandi

Segnalati il 24/08/2026, due sintomi della stessa causa:

- nell'Indice di Forza filtrato al **100% forma**, eredes risultava terzo **senza una sola
  partita archiviata**;
- tra gli ESTERNI, Ironman-6-6 compariva sopra chi in quel ruolo gioca da quaranta partite,
  con **una presenza**.

Il primo era un errore vero nel codice: chi non aveva dati di forma teneva il punteggio
storico **pieno** e continuava a competere nella stessa classifica. Non era valutato male,
non era valutato affatto. Ora chi non ha partite archiviate resta **fuori classifica**, in
fondo e con il motivo scritto: metterlo terzo sarebbe falso, metterlo ultimo pure.

Il secondo si corregge con la statistica. Ogni valore viene tirato verso la media del
reparto in proporzione a quante partite lo sostengono.

#### Perché una soglia moltiplicativa non bastava (01/09/2026)

La prima versione usava `c = n/(n+5)`: con una partita il valore contava per un sesto e per
il resto valeva la media del reparto. Sembra sufficiente, e non lo è. Il caso che l'ha
smontata: fra i **difensori**, Adriano primo con **una partita**.

| | Adriano (1 partita) | media reparto |
|---|---|---|
| media voto | 9,30 | 7,60 |
| MOTM | **100%** | 16,7% |

Alzare la soglia a 8, 10, 15, 20 non spostava niente — **misurato, resta primo anche a 20**.
Due motivi, e nessuno dei due si risolve con un numero più grande:

1. `c` non arriva mai a zero, e comprimere verso la media **avvicina tutti senza scambiarli
   di posto** quando gli altri sono già sulla media. Chi ha il valore grezzo più alto resta
   il più alto, per quanto lo si comprima.
2. Peggio: quel 100% di premi **entrava nella media stessa**, portandola da 0% a 16,7%. Ogni
   difensore veniva quindi tirato verso un numero fatto quasi solo dall'episodio che si
   voleva correggere. Un episodio non deve sporcare il metro con cui lo si misura.

La correzione ha due pezzi:

```
c(n) = 0                              se n ≤ 2
c(n) = (n−2) / (n−2 + 8)              altrimenti

 1-2 partite  →   0%   vale esattamente la media dei credibili
 3 partite    →  11%
 6 partite    →  33%
10 partite    →  50%
40 partite    →  83%
```

…e la media verso cui si tira è **pesata sulla credibilità**, così chi non è credibile non
contribuisce al riferimento.

Chi sta sotto le tre presenze non sparisce dalla classifica: resta visibile, ma vale come un
giocatore medio del suo reparto, quindi non può né vincerla né perderla con un episodio.
Nei difensori l'ordine è tornato quello sensato — Maverik (6 partite) e Smilzo (10) davanti,
Adriano terzo — e l'Indice di Forza non cambia di un decimale, perché questa correzione vive
solo dentro le classifiche per reparto.

Le due soglie sono separate in `modello/pagina.js`: `PARTITE_MINIME_REPARTO` e
`CREDIBILITA_REPARTO` per i reparti, `CREDIBILITA` per il peso della forma nell'indice — che
prima erano la stessa costante, e cambiarne una cambiava anche l'altra.

Resta valida anche la soglia più vecchia delle **classifiche per reparto**: sotto le 3
presenze il giocatore compare con tutte le sue cifre ma senza posizione
(`MIN_PER_CLASSIFICA`).

## Rosa, classifiche e confronto sono una sezione sola

Fino al 01/09/2026 erano **tre pagine più una**, e guardavano tutte gli stessi giocatori:

- **Rosa** — dieci colonne insieme, ordinabili;
- **Classifiche complete** — *una* statistica alla volta scelta da un menu, con la posizione
  a fianco;
- **Confronto giocatori** — due menu e la scomposizione del distacco;
- **Crescita nel tempo** — un grafico per giocatore e per statistica.

Tre modi diversi di scegliere un giocatore nella stessa dashboard, e due tabelle costruite
sugli stessi numeri. Ora è una pagina sola, **Giocatori**:

- la tabella si ordina per qualunque colonna — è ciò che faceva il menu delle classifiche —
  e una colonna `#` mostra la posizione nell'ordinamento scelto, che è ciò che le classifiche
  aggiungevano;
- a schermo restano **quattro statistiche**: presenze, gol, assist, media voto. Le altre
  undici **si aggiungono come colonne** quando servono (gol+assist e gol+assist a partita,
  % vittorie, MOTM, cartellini, passaggi e contrasti totali, le tre percentuali, i clean
  sheet da difensore). Aggiungerne una la ordina subito, che è il motivo per cui la si
  aggiunge;
- il **testa a testa** è sotto la tabella, invariato.

Undici colonne sempre accese facevano leggere peggio le quattro che si guardano davvero.
Sono sparite del tutto l'**OVR** — non dice niente sul rendimento — e i **clean sheet da
portiere**, che in questo club nessuno fa. Restano entrambi nella scheda del giocatore, dove
il contesto c'è.

Nessuna funzione è andata persa, incluse le soglie: le classifiche escludevano dalle
percentuali chi aveva poche partite (`MIN_GAMES_RATE`), ma quella soglia coincide con il
minimo per entrare in rosa, quindi la rispettano già tutti.

**Crescita nel tempo** è stata invece tolta e basta, su richiesta.

I vecchi indirizzi continuano a funzionare: `#rosa`, `#classifiche`, `#h2h` e `#crescita`
portano alla pagina Giocatori (`PAGINE_TRASLOCATE`). Un link salvato nei preferiti o mandato
nel gruppo non deve finire sulla home senza spiegazioni.

### La scheda osservatore e i confronti onesti

Due correzioni del 24/08/2026, entrambe nate dallo stesso vizio — confrontare cose che non
sono confrontabili:

- **"Dove rende di più"** prendeva il reparto migliore contro il peggiore fra tutti quelli
  con almeno tre partite. Per chi ha 32 presenze da attaccante finiva a confrontare nove
  partite a centrocampo con tre da esterno: un paragone fra due eccezioni. Ora il confronto
  è **ancorato al ruolo abituale** — quello con più presenze — e l'alternativa scelta è
  quella **con più partite**, non quella con lo scarto più vistoso. Chi non ha un secondo
  reparto abbastanza giocato se lo sente dire.
- **"Con lui e senza di lui"** confrontava percentuali grezze. Con sei assenze, "50%" sono
  tre vittorie su sei, cioè un caso. Le percentuali mostrate restano quelle vere, **con
  accanto i conteggi**, ma il giudizio in parole usa valori tirati verso la media della
  squadra in proporzione alle partite. Per domenicocasaburi la voce è passata da "la
  squadra va peggio senza di lui" a "nessuna differenza rilevabile".

## Giocatori sul telefono (18/11/2026)

Sotto i 700px Giocatori e Carriera non sono più una tabella ma un **elenco**: una riga per
giocatore con rango, nome, ruolo e presenze, e a destra in grande il numero della statistica su
cui si ordina. Al tocco la riga si apre con nove tessere (le altre statistiche principali), la
forma e «Apri scheda completa». Le due file «Ordina per» e «Aggiungi colonne» sono sostituite da
un pulsante solo («Gol ↓») che apre un pannello dal basso con le 16 statistiche divise in
Generale, Attacco, Passaggi e Difesa; toccare di nuovo quella scelta inverte l'ordine. Sopra i
700px non cambia niente.

**Perché.** Segnalazione di Peppe: sul telefono la pagina era ancora «troppo tabellare».
Misurato a 375px: ogni giocatore era una scheda alta circa 190px, quindi tre per schermata, e
ogni colonna aggiunta la allungava ancora («Uomo delle partite (MOTM)» andava a capo da sola).
Le 12 statistiche aggiungibili stavano in una fila che scorreva di lato, fuori dallo schermo.
Ora ne stanno otto per schermata.

**Aggiungere colonne sul telefono non esiste più, apposta.** Su uno schermo da 375px non c'è
spazio per le colonne: era proprio quello che faceva crescere le schede. Il prezzo è che
sul telefono non si confrontano due statistiche affiancate nell'elenco: si vedono aprendo il
giocatore. Sul computer la tabella con le colonne è quella di sempre.

**Come è fatto.** Ogni riga della tabella ha due celle in più (`.tel-riga`, `.tel-dettaglio`),
visibili solo sotto i 700px; le celle della tabella restano nel DOM, nascoste dal CSS. Così il
computer non cambia e i test che leggono le colonne leggono le stesse celle. Il rischio di questa
scelta è che le due strade si separino (il numero grande che dice una cosa e la colonna
un'altra): `test_telefono.js` confronta ogni numero da telefono con i dati grezzi della pagina,
non con la tabella. Il nome da pro accanto al nome non compare nella riga da telefono: c'è nella
scheda.

## Partite sul telefono (18/11/2026)

Sotto i 700px Partite è un **elenco raggruppato per serata**: un'intestazione per ogni sera, con
il giorno e il saldo («2V 4P 5S»), e sotto una riga per partita con l'esito in una lettera
colorata, l'avversario, l'ora, il tipo e il risultato. In alto un filtro (Tutte, Campionato,
Playoff), solo sul telefono: con il filtro attivo il saldo di ogni serata conta le sole partite
mostrate. Toccando una partita si apre una riga per giocatore: ruolo, i numeri che non sono zero
(gol, assist, parate, passaggi, contrasti, minuti) e il voto in grande; toccando un giocatore
tornano tutti i suoi numeri con le etichette. Sul computer non cambia niente, tranne il tipo
scritto in italiano («Campionato», «Playoff») invece di «leagueMatch».

**Perché.** Stessa segnalazione di Giocatori. Misurato a 375px: ogni partita era una scheda di
cinque righe con etichetta, due per schermata, su 311 partite in un elenco unico; una partita
aperta faceva di ogni giocatore una scheda di dieci righe, quattro-cinque schermate da scorrere.
Ora sono una decina per schermata, e la serata dà all'elenco una struttura.

**La serata è quella di Serate**, presa da `DATA.serate`: una partita all'una di notte appartiene
alla sera prima. Raggruppare per data di calendario avrebbe spezzato ogni serata in due.

## Serate sul telefono (18/11/2026)

Sotto i 700px la scheda di una serata ha quattro riquadri (partite, saldo, gol fatti e subiti,
skill rating con la variazione), poi le partite in righe come in Partite (esito, avversario,
ora, risultato) e i giocatori in righe (reparto, presenze, gol e assist sotto il nome, media
voto in grande, una stella per ogni migliore in campo; il nome apre la scheda). Oltre la quinta
partita le altre si vedono con «Mostra tutte». Il calendario è più basso: caselle da 34px con
un puntino al posto del numero di partite, che è già nel riquadro. Sul computer non cambia niente.

**Perché.** Stessa segnalazione di Giocatori e Partite. Misurato a 375px sulla serata del 17/11
(11 partite, 11 giocatori): il calendario prendeva due terzi della prima schermata, ogni partita
era una scheda di quattro righe e ogni giocatore di sette, circa dodici schermate in tutto.

**Le righe delle partite non si aprono**, apposta: le pagelle sono in Partite, e rifarle qui
vorrebbe dire tenere lo stesso dettaglio in due posti.

**Pareggio = P ovunque.** Nella prima versione di Partite sul telefono il pareggio era «N»,
mentre Home e Serate scrivono «111V 40P 107S»: corretto lo stesso giorno.

## Record sul telefono (18/11/2026)

Sotto i 700px le due tabelle dei record (della squadra, dei giocatori) diventano righe: il nome
del record in grassetto e il valore in grande a destra, con l'unità sotto («gol di scarto»);
sotto il nome, chi lo detiene (per i giocatori, e il nome apre la scheda), quando e contro chi,
poi chi lo eguaglia o la serie ancora in corso, e l'etichetta «battuto» o «eguagliato
nell'ultima serata». Traguardi e Scalata restano come sono: sono testo e si leggono già bene.
Sul computer non cambia niente.

**Perché.** Misurato a 375px: la sezione era alta 3.777px, quasi cinque schermate, e due terzi
erano le due tabelle (ogni record una scheda di tre-quattro righe con etichetta). Ora è 2.060px.

Il controllo sta in `test_record.js`, accanto al ricalcolo da zero dei record: la riga del
telefono si confronta con lo stesso riferimento delle colonne. L'etichetta «battuto» si prova
solo nella **simulazione** della serata in cui è caduto l'ultimo record: provato, la sua
rottura passava nel giro sui dati di oggi (nessun record caduto ieri sera) e cadeva in quello.

## Avversari sul telefono (18/11/2026)

Sotto i 700px le tre fasce di livello diventano tre righe (punti a partita in grande, sotto
partite, saldo e gol) e l'elenco degli avversari una riga per club: la lettera dell'**ultima**
partita contro di loro, il nome, la data; a destra il risultato se c'è stata una partita sola,
il saldo e i gol se più d'una. L'elenco parte dai **più recenti** e mostra **20 righe alla
volta** (`TEL_AVVERSARI`), con un tasto per le successive; un menu cambia l'ordine (più
recenti, più affrontati, differenza reti, nome). La ricerca guarda sempre tutti gli avversari:
con un filtro scritto il limite non vale. Sul computer non cambia niente: tabella intera,
ordinata per partite.

**Perché.** Misurato a 375px: la sezione era alta 115.370px, circa 140 schermate, perché ogni
avversario era una scheda di nove righe. Ora è 2.492px. E dei 297 avversari, 283 erano stati
incontrati **una volta sola** (14 due volte): l'ordine per numero di partite lasciava quasi
tutto l'elenco a pari merito, cioè in un ordine casuale. Sul telefono la sezione serve a
rispondere «li abbiamo già incontrati?», e a quello servono la ricerca e la data.

`ESITO_LETTERA` (V/P/S) è definita prima di Avversari e non accanto a Partite: Avversari sta
più in alto nel file, e una `const` letta prima della sua riga è un `ReferenceError` che spegne
la pagina — il guasto del 29/08/2026.

In `test_telefono.js`, contro `DATA.matches` raggruppate da capo: le prime 20 per recenza, il
conto sul tasto, ogni riga dei 297 (lettera, partite, saldo o risultato) dopo aver toccato il
tasto fino in fondo, l'ordine «più affrontati», la ricerca del meno recente e una ricerca larga
(«fc», 92 avversari) che deve mostrarli tutti. Quest'ultima c'è perché una ricerca di un nome
solo passava anche col limite applicato alla ricerca: un risultato solo sta sempre nelle prime
venti righe.

## Indice di Forza sul telefono (18/11/2026)

Sotto i 700px il podio diventa tre tessere affiancate (medaglia, nome, indice) e le due
classifiche diventano l'elenco di Giocatori: posizione, nome, sotto il ruolo e la forma (nei
reparti: partite nel reparto, gol, assist), a destra l'indice in grande con la variazione. Un
tocco apre le tessere con il resto delle colonne, il pulsante **«Come si compone la Tecnica»**
e «Apri scheda completa». Il reparto per reparto ne mostra **uno alla volta**, scelto con i
pulsanti in cima che dicono anche quanti giocatori ha; si parte dal reparto con più partite,
il più solido, e la scelta resta quando si cambia il minimo di partite. Finestra, peso e
«Come funziona» restano come sono. Sul computer non cambia niente.

**Perché.** Misurato a 375px: la sezione era alta 33.190px, circa quaranta schermate — il podio
700, la generale 7.000 (15 giocatori a schede da 11 righe), i sei reparti 24.500 (56 righe).
Ora è 3.865px.

Il pulsante della tecnica non ha un riquadro suo: tocca la cella Tecnica della stessa riga, e
si apre il riquadro di sempre. Così `test_tecnica.js` continua a controllare un riquadro solo,
e non uno per vista. Il tocco su quel pulsante (e sulla cella che aziona) non chiude la riga:
`collegaRigheTelefono` li esclude.

In `test_telefono.js` la riga da telefono si confronta con le colonne della stessa riga, in tutte
le sette tabelle: le colonne le rifà da zero `test_indice.js` partendo dai dati grezzi, quindi la
catena arriva ai dati. Più ciò che esiste solo sul telefono: il reparto di partenza (quello con
più partite, sommate dalla colonna), un reparto visibile per tocco, i conti sui pulsanti anche
con il minimo a 10, il pulsante della tecnica su tutte le 71 righe.

## Le ultime voci di «Altro» sul telefono (24/11/2026)

Sotto i 700px, come nelle altre sezioni, le tabelle diventano righe (celle `.tel-*` in più,
nascoste sul computer, dove non cambia niente):

| Sezione | Sul telefono | Prima → dopo, a 375px |
| --- | --- | --- |
| Vittorie e sconfitte | una riga per indicatore: il nome e sotto la differenza, a destra i tre numeri in colonna (V verde, P, S rosso) sotto un'intestazione `V P S` | 4.138 → 1.971px |
| Scheda osservatore | una riga per indicatore: il nome e sotto «rif.» e lo scarto colorato, a destra il numero del giocatore (e «pochi dati» se serve) | 3.800 → 2.513px |
| Riepilogo (dal 01/12/2026 parte bassa di Dati squadra) | il grafico dei margini di gol è sostituito da un elenco a barre (`#telMargini`): sette righe con nome, conteggio e barra in proporzione alla più alta; i riquadri due per riga | 1.608 → 991px |
| Formazione | il campo resta; sotto, una riga per posto: reparto, nome, partite e media, a destra l'indice, «stima» se il posto è riempito con l'Indice di Forza generale | 3.627 → 1.806px |

**Perché il grafico è diventato un elenco.** A 375px le sette etichette sotto le barre si
sovrapponevano e venivano ruotate fino a non leggersi, e l'area del grafico restava di pochi
pixel. Un elenco dice lo stesso dato e si legge a qualsiasi larghezza; ed è HTML, quindi un
test lo può leggere (il canvas no). Sul computer resta il grafico.

In `test_telefono.js`: Vittorie e sconfitte con partite, gol fatti e subiti e porta inviolata
rifatti da `DATA.matches`, e le altre voci contro le colonne; l'osservatore con **ogni
giocatore e ogni metro di confronto** (450 righe); i margini contati da `DATA.matches`, barre
comprese; la formazione contro le colonne e il campo. Oggi nessun posto della formazione è a
stima, quindi il test apre una seconda copia della pagina in cui nessuna partita risulta in
difesa: i tre posti dietro vanno a stima, e la parola deve comparire. Senza quella copia la
rottura passava.

## Formazione tipo: un episodio non prende un posto (24/11/2026)

La formazione tipo sceglie per ogni casella il migliore nel ruolo, con un punteggio relativo
(minimo-massimo: il primo del ruolo vale 100). Prima del minimo-massimo ora ogni voce passa
per la stessa regola dei reparti dell'Indice di Forza (`versoLaMedia`): con al massimo
`PARTITE_MINIME_REPARTO` (2) partite in un ruolo si vale la media di quel ruolo, poi si sale
piano. La scala relativa resta, come deciso.

**Perché.** Il 24/11/2026, guardando la formazione, in difesa c'era Ocirne_1197 con **una**
partita in quel ruolo (voto 8.40), terzo con 56.7, sopra chi ci aveva giocato 10, 39 e 73
volte. Era lo stesso episodio corretto nei reparti il 01/09 (Adriano primo fra i difensori con
una partita), ma la formazione calcola i suoi punteggi con un'altra funzione
(`computeRoleScores`) e la correzione lì non era mai arrivata. Peppe ha scelto fra due
versioni misurate sui dati: questa, che tiene la scala relativa, e il calcolo dei reparti per
intero, con le scale fisse. Davano gli stessi dieci giocatori; questa non cambia la forma dei
numeri sul campo. Effetto quel giorno: in difesa FFLI_Adriano e ktm-008 (10 partite lì) al
posto di Jysmu (12) e Ocirne_1197 (1), che passano a centrocampo dove hanno 116 e 83 partite.

Resta com'era, e va saputo: la difesa si riempie per prima, quindi prende chi serve anche a
centrocampo. Con 10 partite in difesa la scelta poggia comunque su pochi dati.

Controlli: `test_indice.js` conta dai dati grezzi le partite nel ruolo di ogni posto e le
confronta con la tabella; `test_tecnica.js` verifica che tutti quelli sotto soglia abbiano lo
stesso punteggio (sul codice vecchio falliva: 56.7, 32.5, 31.0, 28.6, 15.8 fra i difensori).

**Il numero scritto non è quello che sceglie (25/11/2026).** Il minimo-massimo resta per
decidere chi va in ogni casella, ma sul campo e in tabella si scrive l'indice nel ruolo sulla
scala dell'Indice di Forza: stesso calcolo e stesse scale fisse del «Reparto per reparto»
(`rankGroup`), sulle stesse partite della colonna accanto (`scoreScala`, mostrato da
`indiceMostrato`). Chi è a stima mostra l'Indice di Forza generale, che sta già su quella scala.

Perché. Peppe ha chiesto come facesse ad avere 100: era il primo dell'attacco in tutte e quattro
le voci, e il minimo-massimo dà 100 a chi è primo su tutto. Il secondo, eredes, leggeva 55 per
tre decimi di voto in meno. Il numero si legge come un voto e quella distanza non c'era. Con la
scala fissa: 59.0 e 50.3.

Perché non il numero del «Reparto per reparto» preso pari pari: quei reparti dividono le partite
secondo i reparti del club (trequartista ed esterni a parte, serate confermate), la formazione
secondo la posizione EA di ogni partita. Il 25/11 ilmillejr, trequartista in formazione, nel
reparto Trequartista non c'era, e Jysmu avrebbe mostrato 119 partite accanto a un indice fatto
su 18. Trovato anche, misurando: nella formazione il MOTM è una frazione (0.25), le scale lo
vogliono in percentuale, e passato così valeva quasi zero per tutti; si moltiplica per 100.

Due conseguenze da sapere: dentro un ruolo due numeri vicini possono comparire in ordine
inverso a quello della scelta (pochi decimi), e il numero non coincide al decimale con quello
del «Reparto per reparto», per la ragione detta sopra. `test_indice.js` rifà l'indice scritto
dai dati grezzi, senza funzioni della pagina; visto fallire con il numero di prima e con il MOTM
lasciato frazione. Togliere dal ruolo chi non è in rosa non lo fa fallire, ed è giusto: oggi ha
al massimo due partite, cioè peso zero nella media.

## L'identità dei giocatori è il nome, non l'id

Nella pagina il nome del giocatore è la chiave **69 volte**; l'id numerico che EA assegna a
ogni persona compare **due volte in tutto**, solo per deduplicare le vecchie righe
ricostruite. Anche `roles.json` è indicizzato per nome.

Se qualcuno cambia il nome PSN, lo storico si spezza in due persone diverse: la nuova
compare senza ruolo tra i "da assegnare", e le medie di entrambe diventano sbagliate. Senza
alcun errore da nessuna parte.

Riscrivere l'identità sull'id EA vorrebbe dire toccare ogni chiave del progetto per un
guasto che non è ancora successo. Al suo posto c'è un **rilevamento**: se un id EA compare
con più di un nome, la generazione lo scrive nel log e un test lo verifica. Provato
simulando un cambio di nome su due partite — segnalato correttamente.

Il giorno che succede, la soluzione sarà una riga: rinominare a mano le righe vecchie, o
aggiungere una mappa di alias.

## Sicurezza

Il sito è statico, ma mostra nomi che **non scriviamo noi**: i club avversari si chiamano
come vuole chi li ha creati su EA. Il 27/10/2026 la pagina inseriva HTML in oltre settanta
punti senza alcun escape, e i dati stavano in un `<script>` che un nome con `</script>`
avrebbe chiuso a metà: un club chiamato `<img src=x onerror=…>` avrebbe eseguito il suo
codice nel browser di chiunque aprisse la dashboard. Nessuno dei 317 avversari in archivio
lo faceva. Le difese, dalla più interna:

| Difesa | Dove | Cosa ferma |
| --- | --- | --- |
| `<` scritto come `\u003c` nei dati | `generate_dashboard.py` | un nome con `</script>` che chiude il blocco dei dati |
| nomi neutralizzati appena caricati (`neutralizzaNomi`) | in cima a `pagina.js` | un nome che diventa HTML in una qualunque sezione, presente o futura |
| Content-Security-Policy con le impronte dei due script | `<meta>` scritto dal generatore | qualunque codice che riuscisse comunque a entrare: script, `onerror`, `javascript:` |
| `test_sicurezza.js`, due test in `test_pipeline.py` | test | che una delle tre smetta di funzionare |

I nomi si neutralizzano **sui dati**, una volta sola, e non punto per punto: i punti sono
decine, e chi aggiunge una sezione nuova dimenticherebbe l'escape alla prima occasione. Per
i nomi senza `& < > " '` (al 27/10/2026, tutti) non cambia un carattere. Nei pochi posti che
scrivono testo e non HTML (il canvas della scheda da condividere) si torna al testo con
`testoDaHtml`.

La CSP non ammette `'unsafe-inline'` per gli script: la pagina ha due `<script>` incorporati
e sono ammessi solo quelli, per impronta SHA-256, ricalcolata a ogni generazione perché i dati
cambiano. Di conseguenza **nessun gestore `on…=` può stare nell'HTML**: il menu dei titoli
aveva un `onchange`, trovato provando la pagina in Chrome (jsdom la CSP non la applica), e
ora lo gestisce `pagina.js`. Un test lo impedisce. GitHub Pages non permette di impostare
header, per questo la politica sta in un `<meta>`. Oltre agli script ammette solo il font
incorporato (`font-src data:`), le immagini della pagina stessa e il manifest per installarla
(`manifest-src 'self'`): qualunque altra richiesta, `fetch` comprese, è bloccata.

Nei workflow: `test.yml` ha permessi in sola lettura; `actions/checkout` è fissata al
commit (v4.4.0) e `jsdom` alla versione 30.1.1, perché il job di aggiornamento può scrivere
sul repository e prima installava qualunque versione fosse uscita quel giorno.

`test_sicurezza.js` gira in `test.yml` a ogni modifica del codice, **non** in `giro.sh`:
fallirebbe solo per una modifica sbagliata al codice, non per un nome avversario (quello è
proprio il caso che le difese reggono), e il ciclo non deve fermarsi per un difetto dei test.

## Velocità: disegnare quando serve

Misurato in Chrome il 27/10/2026 sulla pagina vera: la rete non era il problema (219 KB
compressi, risposta in 175 ms), lo era lo script che all'apertura costruisce la pagina. Il
60% del suo tempo erano due grafici - l'andamento dello skill rating in home e la
distribuzione dei risultati in Riepilogo - più la scheda da condividere.

Ora quei tre pezzi si registrano con `disegnaQuando(pagina, …)` e partono la prima volta che
la loro pagina si apre, **dopo** che il browser ha disegnato la schermata (`eseguiInAttesa`,
chiamata da `showPage`). Il grafico dei margini si disegna solo se si apre Dati squadra
(fino al 01/12/2026 si chiamava Riepilogo).

| Chrome, stesso PC, pagina di FC 27 | prima | dopo |
| --- | ---: | ---: |
| fine dello script d'apertura (mediana di 7 prove) | 0,72 s | 0,17 s |
| durata dello script | ~360 ms | 147 ms |

Misurare con `--virtual-time-budget` di Chrome headless dà numeri falsi: il tempo che fa
scorrere è virtuale. Le misure sopra sono a tempo reale. Le altre sezioni costano pochi
millisecondi l'una e restano costruite all'apertura: spostarle tutte darebbe poco e
cambierebbe molto codice.

## Il peso del repository

Misurato il 23/08/2026, perché una proiezione fatta a occhio diceva il contrario:

```
clone locale, .git non compattato       5,9 MB
lo stesso dopo un repack                428 KB
repository come lo consegna GitHub      1,09 MiB per 107 commit
aggiungere una serata (7 partite)       +14 KiB nel pack
```

Git **sa** comprimere per differenze anche un file binario: le pagine di SQLite che non
cambiano vengono deltate senza problemi. Conservare il database come dump SQL testuale
farebbe risparmiare 3 KiB a serata, cioè niente, e non vale il rischio di riscrivere come
è custodito l'archivio.

A quattro serate a settimana la storia cresce di circa **15 MB in un anno**, contro il
gigabyte oltre il quale GitHub comincia a lamentarsi.

L'unica accortezza riguarda il clone locale, non il progetto. Git compatta da solo quando
gli oggetti sciolti superano una soglia, ma quella soglia **conta gli oggetti, non i
byte**: qui ce n'erano diciassette da 1,5 MB l'uno, lontanissimi dai 6700 previsti, e la
pulizia non partiva mai. Si risolve una volta sola, e sono impostazioni locali:

```
git config gc.auto 50
git config gc.autoPackLimit 10
```

Se un giorno la cartella venisse ricreata da zero, vanno rimesse — altrimenti `.git`
ricomincia a gonfiarsi senza che nulla lo segnali. Non ha conseguenze sulla dashboard né
sull'automazione: il runner di GitHub fa un checkout pulito a ogni giro.

## Struttura del database

- `club_info` — nome, piattaforma, stemma, kit del club.
- `club_stats_history` — uno snapshot per ogni cambiamento reale (W/L/T, gol, skill rating,
  piazzamenti). Le esecuzioni che non trovano novità non lasciano traccia.
- `member_stats_history` — stessa logica, per ogni giocatore.
- `matches` — una riga per partita, deduplicata su `match_id`. Dal 04/11/2026 anche i dati
  dell'**avversario**: giocatori veri in campo per parte (`own_players`, `opp_players`; EA
  elenca solo gli umani), i totali della squadra avversaria (`opp_shots`, `opp_passes_made`,
  `opp_pass_attempts`, `opp_tackles_made`, `opp_tackle_attempts`) e le partite finite per
  ritiro (`winner_by_dnf` se si è ritirato l'avversario, `loser_by_dnf` se ci siamo ritirati
  noi). Prima restavano solo nel grezzo, che si pota dopo quindici partite: quelle quindici
  sono state recuperate subito. Le precedenti sono state ritrovate il 01/12/2026 nelle copie
  del database salvate dalla cronologia di git (ognuna conservava il grezzo delle sue ultime
  quindici): 196 partite su 197 per FC 27, 164 su 180 per FC 26, rilette da 673 copie e scritte
  con la stessa `dati_avversario` dell'ingest. Restano vuote 1 partita FC 27 (13/10, in nessuna copia
  con il grezzo) e 16 FC 26 (03-05/08, prima del primo commit del database, il 21/08/2026). Dove EA non manda il dato la colonna resta
  vuota, mai zero. Dal 01/12/2026 li usa **Dati squadra** («Noi contro loro», vedi sotto). Il
  resto della pagina no: le partite finite per ritiro non sono segnate, e record, serie e
  indice le contano come le altre (decisione di Peppe, `APPUNTI.md`, «Dati dell'avversario»).
- `match_player_stats` — statistiche per giocatore per partita.
- `opponent_clubs` — livello dei club affrontati.

`ingest.py` unifica automaticamente i giocatori con più account: vedi `NAME_ALIASES` in
cima al file (attualmente "Pinosix97" confluisce in "Pesix_97").

---

## Backup

**La cronologia di git è il backup.** Ogni commit di `lentoni.db` è uno stato completo e
recuperabile:

```bash
git log --oneline -- lentoni.db     # trova il commit buono
git show <commit>:lentoni.db > lentoni.db
```

Non esiste una cartella `backups/`: raddoppierebbe lo spazio occupato senza aggiungere
niente che git non faccia già.

---

## Salute dell'archivio

EA tiene un contatore cumulativo delle partite giocate che non perde mai nulla. La
differenza tra quel numero e le partite effettivamente archiviate dice **quante ne mancano**,
non perché: una partita mancante può essere uscita dalle ultime 10 che EA mostra, oppure essere
stata contata da EA e mai pubblicata nell'elenco (vittoria a tavolino, avversario disconnesso).
I dati non permettono di distinguere i due casi. La dashboard lo mostra nella sezione *Partite*, e il workflow lo scrive
nel log ad ogni esecuzione.

Un divario nelle ultime ore è normale: EA pubblica in ritardo. Un divario che resta anche
il giorno dopo significa che quelle partite non sono più recuperabili.

Storicamente ne sono state perse 35, quasi tutte tra il 7 e il 19 agosto 2026, quando
l'aggiornamento girava una sola volta al giorno.

---

## Lavorare in locale

Gli script non richiedono dipendenze esterne, solo Python 3:

```bash
python3 ingest.py --raw-dir raw --db lentoni.db
python3 avversari.py --db lentoni.db --da-file arrivi/club.json
python3 generate_dashboard.py --db lentoni.db --out index.html
```

Per modificare la dashboard conviene lavorare su `generate_dashboard.py` e lasciare che
sia il workflow a rigenerare `index.html`: un `index.html` modificato a mano viene
sovrascritto al primo aggiornamento.

---

## Limiti da tenere presente

- Endpoint non documentati: possono cambiare o sparire senza preavviso.
- Solo le ultime 10 partite sono recuperabili, e non esiste modo di paginare all'indietro
  (testati `offset`, `page`, `startIndex`, `before`, `beforeTimestamp`: tutti ignorati).
- EA elenca solo i giocatori **umani** di ogni partita, tipicamente 5 o 6: il resto sono CPU.
- Le partite abbandonate o interrotte da disconnessione non vengono conteggiate da EA.
- Non esistono dati su posizione in campo, minuti dei gol o errori difensivi: analisi che
  richiedono quel livello di dettaglio non sono realizzabili.
- Uso non ufficiale delle API EA: fuori dai termini di servizio in senso stretto, anche se
  è la stessa tecnica usata da proclubstracker e simili.

## Partite a mano

Capita che EA **conti** una partita nel contatore di carriera (vittoria a tavolino, avversario
disconnesso: è un'ipotesi) e **non la pubblichi mai** nell'elenco. Non c'è modo di
recuperarla dall'API, quindi si dichiara a mano nella chiave `partite_manuali` di
`roles.json` (club, avversario, orario di inizio in UTC, gol, giocatori con gol/assist/voto/MoM).

Vive in `ingest.py` e non solo nella pagina perché `avversari.py`, `serata.py`, `ruoli.py` e
gli altri moduli leggono il database direttamente. Ad ogni ciclo `applica_partite_manuali`
la scrive se manca (idempotente, id che inizia con `manuale-`). Delle statistiche non
dichiarate (tiri, passaggi, contrasti) resta **NULL**, mai zero: uno zero finto
abbasserebbe le medie. I totali e le carte V/P/S non cambiano, vengono dai contatori EA che
la contano già; cambiano lo storico, gli avversari, la serata e il «buco» nella salute
dell'archivio. Nella pagina la riga porta il marchio «a mano». Per ogni giocatore serve
anche un'eccezione di ruolo (`eccezioni_partita`) con lo stesso id, verificato da un test.
Se EA un giorno la pubblica, `ingest` lo segnala: togliere la voce, altrimenti conta due volte.
