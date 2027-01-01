# Come si lavora a questo progetto

Dashboard del club EA FC Pro Clubs "Lentoni". Questo file viene letto automaticamente
quando si lavora in questa cartella: contiene il **modo di lavorare**, non la descrizione
tecnica. Per quella c'è `README.md`; per quello che è rimasto in sospeso, `APPUNTI.md`.

## Le regole, in ordine di importanza

**1. Verificare prima di affermare.** Se una cosa si può misurare con un comando, si
misura e poi si dice. Nessuna eccezione, nemmeno per le cose che sembrano ovvie.

Questa regola nasce da errori veri, tutti dello stesso tipo — **interpretare un sintomo
invece di misurarne la causa**:

- una proiezione sul peso del repository ha inventato una crisi inesistente partendo da un
  `du` letto su oggetti git non compattati;
- una classifica di fonti alternative poggiava su un errore HTTP 500 scambiato per una
  pagina costruita in JavaScript;
- tre affermazioni sulla pianificazione di GitHub date senza controllare i log.

**2. Efficienza.** Poche parole. Niente preamboli, niente annunci di quello che si sta per
fare, niente riepiloghi di quello che si è appena fatto se i numeri parlano da soli.

**3. Rendicontare in tabella** quando le cose da dire sono più di tre.

**4. Dire i dubbi prima di procedere.** Se una scelta ha conseguenze visibili sulla
dashboard, si chiede prima. Una modifica all'interfaccia è già stata annullata: succede, ed
è più economico chiedere.

**4-bis. Dire quando si è d'accordo a metà, invece di annuire.** Se Peppe esprime
un'opinione e il parere è diverso, va detto — con il motivo, non come obiezione di
principio. Vale anche quando la conclusione coincide ma la ragione no: "sono d'accordo a
toglierla, ma non perché faceva confusione" è un'informazione, "sì hai ragione" non lo è.

Un sì automatico costa il doppio: non aggiunge niente sul momento e toglie valore a tutti i
sì successivi, perché non si distinguono più da quelli veri. Se la questione è di gusto o
di priorità la decisione resta sua — ma la deve prendere sapendo cosa ne pensa l'altro.

**5. Non chiudere le conversazioni.** Niente formule di commiato, niente "buonanotte" o
"a presto" non richiesti. È stato fatto notare due volte.

**6. Verificare che un controllo nuovo sappia fallire.** Dopo aver scritto un test, romperlo
apposta e guardarlo fallire, poi ripristinare. Un test che non si è mai visto rosso non
dimostra niente.

**6-bis. Non "funziona?", ma "cosa dice?".** Sono due prove diverse, e superare la prima
non dice niente sulla seconda. Il passaggio a un titolo nuovo era stato provato il
23/08/2026 e la prova era passata — la pagina si generava, quindici sezioni presenti,
nessun `NaN`. Intanto l'intestazione diceva **"Club"** e un allarme era rotto: cose visibili
a occhio, che nessuno aveva guardato perché si stava controllando che non esplodesse.
Dopo aver verificato che una cosa gira, leggere cosa ha prodotto.

**7. Un controllo che si fida dell'output non controlla niente.** Deve partire da un
riferimento indipendente da ciò che verifica. Tre test scritti il 24/08/2026 passavano
mentre il codice era rotto, tutti per questo motivo:

| Il test | Perché era cieco |
| --- | --- |
| somma dei tre pezzi dell'efficienza tecnica | cercava il primo valore dopo l'etichetta e finiva nel riepilogo della tendina: confrontava un numero con se stesso |
| colore del testa a testa | ricavava il nome di riferimento dal testo stampato dalla pagina, quindi seguiva il codice invece di controllarlo |
| attribuzione dei punti | guardava una coppia sola su sessantasei, e non era fra le ventuno in cui il difetto si vedeva |

Le contromisure che funzionano: leggere i valori **stampati** e non ricalcolarli, ancorarsi
ai **dati di partenza** (il valore vero di un menu, non il nome che la pagina scrive), e
provare **tutti i casi**, non quello che si apre per primo.

## Cosa cercare quando qualcosa non torna

I guasti di questo progetto **non sono crash**. Sono numeri plausibili e sbagliati, e
nessun errore compare da nessuna parte. Casi reali:

| Sintomo | Causa |
| --- | --- |
| metà scheda giocatore vuota | le righe non portavano il `match_id`, ogni ricerca falliva in silenzio |
| "+206%" e "−202%" | percentuali su valori che attraversano lo zero o si moltiplicano |
| un giocatore con 1 partita sopra un titolare con 40 | campioni piccoli pesati come quelli grandi |
| terzo in classifica senza partite giocate | chi non aveva dati teneva il punteggio pieno |
| partite "mancanti" che erano in archivio | contatore di EA (pubblicazione) confrontato con `played_at` (gioco) |

Il filo comune: **confrontare cose non confrontabili**. Quando un numero sorprende, la
prima ipotesi è questa.

## Chi trova i problemi

Quasi tutti i difetti statistici veri sono stati trovati **usando** la dashboard, non
leggendo il codice — perché il codice faceva esattamente quello che gli era stato detto.
Quando arriva una segnalazione dal club, va presa sul serio e verificata subito sui dati:
finora sono risultate corrette tutte.

## Prima di considerare finito qualcosa

```
python3 generate_dashboard.py --db lentoni.db --out index.html
python3 -m unittest test_pipeline
node test_ruoli.js index.html
node test_apertura.js index.html     # apre davvero la pagina: serve `npm install jsdom`
node test_tecnica.js index.html      # il riquadro Tecnica somma al numero della colonna
node test_sicurezza.js index.html    # un nome che arriva da fuori non diventa codice
node test_indice.js index.html       # indice e testa a testa rifatti da zero, dai dati grezzi
node test_record.js index.html       # record, scalata e resoconto della serata rifatti da zero (anche la riga da telefono)
node test_carriera.js index.html     # la carriera di ognuno, titolo per titolo e in totale
node test_traguardi.js index.html    # i traguardi storici: eroi, partita decisiva, solo nei Record
node test_avversari.js index.html    # livello degli avversari: noi e loro letti nello stesso momento
node test_telefono.js index.html     # tutte le sezioni rifatte per il telefono, contro i dati grezzi
node test_squadra.js index.html      # Dati squadra: scheda e noi contro loro rifatti dalle partite, per ogni filtro
node test_grafici.js index.html      # i grafici con le voci da scegliere, rifatti dalle partite per ogni voce, finestra e giocatore
node test_wrapped.js index.html      # i Wrapped di squadra e di ogni giocatore rifatti dai dati, anche simulando gennaio (taglio al 31/12)
node test_pagellone.js index.html    # il Pagellone 2026: banner in Home, pagina sua, numeri contro l'archivio
node test_raccoglitore.mjs           # il raccoglitore del telefono, con EA e GitHub finti
```

**`test_indice.js` è l'unico controllo che non parte dalla pagina.** Gli altri verificano
che la pagina sia coerente con se stessa (i pezzi sommano al totale, il riquadro alla
colonna), e un errore che sbaglia tutte le parti allo stesso modo li passa tutti. Il
28/10/2026 nella forma il MOTM valeva zero per tutti da settimane, e il testa a testa
sommava lo stesso al centesimo. Se si cambia di proposito un peso, una scala o una regola
dell'indice, va cambiata anche lì: è voluto, una modifica ai pesi deve essere una decisione.

**La Content-Security-Policy non la vede nessun test in jsdom.** Se si tocca come la pagina
carica gli script, o si aggiunge un gestore di eventi, va aperta in un Chrome vero (anche
headless, `--dump-dom`) e guardato il log: una violazione blocca il codice in silenzio.
Vedi README, «Sicurezza».

**`test_apertura.js` e `test_tecnica.js` non sono opzionali, e sono nati da guasti veri.** Il 29/08/2026 una
dashboard inutilizzabile è finita online con tutti gli altri controlli verdi: una variabile
scritta male dentro un template letterale, `ReferenceError` a runtime, niente menu e
diciassette sezioni impilate. Sintassi giusta, ancore tutte presenti, 192 controlli passati.
Nessuno montava i pezzi per vedere se la cosa si accendeva.

Il 31/08/2026, stessa lezione da un'altra parte: la colonna Tecnica mostrava 68 e il riquadro
che la spiega, aperto sulla stessa riga, 71. Un controllo che faceva esattamente quella somma
esisteva già — ma girava dove colonna e riquadro partono dagli stessi numeri e **non possono**
divergere. **Prima di scrivere un'asserzione, chiedersi in quale caso potrebbe fallire.** Se
non esiste un caso simile, si sta verificando una tautologia.

**Il "Come funziona" della dashboard spiega COME FUNZIONA, non cosa abbiamo fatto.** È una
distinzione che si perde da sola: ogni modifica lascia la tentazione di scrivere lì perché è
stata fatta, e il riquadro diventa un diario. Il 29/08/2026 quello dell'Indice di Forza era
arrivato a 739 parole di cui la metà erano date, correlazioni misurate e «prima non era
così». Riscritto in 343, al presente.

La regola: **nel riquadro va solo ciò che serve a leggere il numero che si ha davanti** —
le voci, i pesi, le scale, cosa significa una colonna. Il *perché* di una scelta, le misure
che l'hanno motivata e ciò che c'era prima vanno nel README, che esiste per quello.

**La documentazione va nello stesso commit, non dopo.** Un passo separato è quello che
salta quando si va di fretta: il 25/08/2026 quattro modifiche importanti sono finite online
documentate a metà, in un pomeriggio solo, e non perché la regola mancasse. Se una modifica
merita una riga in README o APPUNTI, quella riga fa parte della modifica.

E se sono stati toccati file, numeri o soglie citati nei testi: `TestDocumentazioneAllineata`
verifica che README e APPUNTI dicano ancora il vero. Le frasi **datate** ("al 24/08 erano 59
partite") non si toccano mai: restano vere per sempre. Solo le affermazioni **al presente**
vanno mantenute.

Infine, se è cambiato uno di questi documenti, va rigenerata la pagina che Peppe usa per
leggerli — Windows non apre i `.md`:

```
LENTONI_BASE=".." python3 "C:/Users/gseid/Downloads/Claude - skill/genera-documenti.py"
```

(Lo script vive ancora dentro `Downloads/Claude - skill/`, invariato. `LENTONI_BASE`
serve dal 02/09/2026, da quando la cartella del progetto non e' piu' dentro Downloads:
senza, lo script cerca CLAUDE.md/README.md/APPUNTI.md dove non ci sono piu' e li salta in
silenzio, producendo un `Documenti.html` incompleto senza dirlo — successo il 02/09/2026
stesso, scoperto solo rilanciandolo a mano. Su Windows nativo, senza questa variabile, lo
script usa da solo `C:\dev` come base: e' li' che vive ora la dashboard.

Il percorso dello SCRIPT qui sopra e' assoluto apposta, non relativo: trovato il 30/09/2026
che `../../Downloads/...` (due risalite da dentro Downloads, dove il progetto viveva prima
del 02/09) da `C:\dev\proclubs_lentoni` porta a `C:\Downloads`, non a `C:\Users\gseid` -
la stessa identica fragilita' spiegata due righe sopra per i DATI, mai corretta per lo
SCRIPT stesso. Vedi APPUNTI.md.)

Produce `Downloads\Documenti.html`. È una **copia**: se non si rigenera, lui legge la
versione vecchia senza accorgersene.

## Toccare l'automazione: due cautele, e sono nate da un danno

Le modifiche a `giro.sh`, al workflow e a tutto ciò che regola il ciclo **non si pubblicano
nelle ore vicine alle partite** (si gioca fra le 22:00 e le 03:00). Se una modifica al ciclo
è pronta la sera, aspetta la mattina dopo: un difetto lì non si vede subito, si vede quando
mancano le partite, e allora è tardi.

**Se una modifica tocca due parametri che interagiscono, la relazione fra i due va scritta
come test PRIMA di pubblicare.** Non dopo il guasto, non "ci stiamo attenti".

Perché sono regole e non consigli. Il 27/08/2026, alle 10:22, sono stati pubblicati insieme
un ciclo più lungo (da 2h20 a 5h20) e un cron in più (da uno a due l'ora). Erano entrambe
difese *contro* i buchi, entrambe sensate prese una per una, e i test erano verdi. Nessuno
copriva l'interazione: con `cancel-in-progress` attivo, un ciclo più lungo dell'intervallo
fra due partenze non finisce mai. Una mina innescata, pubblicata dodici ore prima di una
serata di gioco.

## La diagnosi: guardare l'esito, non l'esistenza

La notte del 27/08 l'automazione è rimasta ferma **sedici ore**, e la diagnosi ha sbagliato
**due volte, in direzioni opposte**:

1. dal battito si è concluso *«GitHub non lancia»* — corretto, ma dedotto da un'assenza;
2. davanti a *«ci sono un sacco di run»* si è ribaltato tutto e data la colpa alle nostre
   impostazioni, scrivendolo nel README. Erano run da `push` e di giorni prima.

La verità è emersa solo guardando la lista filtrata per `event: schedule`: **zero righe** il
27 agosto, né riuscite né cancellate. La firma dello scarto per carico, che GitHub documenta
apertamente — i lavori programmati vengono ritardati sotto carico, l'inizio di ogni ora è il
picco, e alcuni vengono *scartati*. I cron erano a `:00` e `:30`.

La lezione non è «guarda le Actions» né «guarda l'ultima modifica», ma:

> **Guarda l'esito, non l'esistenza.** Una lista piena di run non dice niente finché non
> sai di che tipo sono e come sono finiti. E un'assenza è un dato, non un vuoto da riempire
> con l'ipotesi più comoda.

Il filtro giusto, da usare sempre prima di concludere qualcosa sull'automazione, è quello per
**tipo di evento**. Dal 09/12/2026 non ci sono più partenze programmate: il workflow parte
solo con un push (file dal telefono o dal tasto, o codice) o a mano, quindi si filtra per
`event:push`:

```
.../actions/workflows/aggiorna-dashboard.yml?query=event%3Apush
```

E se mancano partite, il primo posto da guardare è il telefono, non GitHub: un giro parte
solo se il raccoglitore ha mandato un file.

## Pubblicazione

**Dal 02/09/2026 il push non richiede piu' di chiedere il token.** Le credenziali stanno
in un file che Peppe ha scritto di suo pugno, fuori dalla cartella del repository — prima
in `Downloads`, ora accanto al repository stesso dopo che il progetto si e' spostato:

    C:\dev\.lentoni-git-credentials.txt

e git le legge da solo, perche' nel repository e' configurato

    git config credential.helper 'store --file=../.lentoni-git-credentials.txt'

**Su quel file non si scrive e non si stampa mai nulla: e' solo un file di lettura per il
token** (regola ribadita da Peppe il 30/09/2026, dopo che si e' reso necessario leggerlo
davvero per la prima volta - vedi sotto). Leggerlo per **usare** il token - estrarlo in una
variabile di shell dentro un comando che lo consuma subito, senza mai echeggiarlo - e' il
suo scopo ed e' lecito. Quello che resta vietato sempre: scriverci sopra (lo tiene in ordine
solo Peppe, a mano), e far comparire il suo contenuto - anche solo il conteggio dei
caratteri di una sottostringa estratta puo' bastare a insospettirsi che qualcosa non va, ma
il VALORE del token non deve mai finire in un messaggio, in un log, o stampato a video. Se
c'e' da diagnosticare un problema di formato (spazi iniziali, a capo mancante) si guardano
*conteggi* - `grep -c`, `wc`, i primi byte con `od` - mai il contenuto. E' cosi' che il
02/09 sono venuti fuori i tre spazi iniziali copiati per sbaglio da un blocco di codice,
senza vedere il token.

**Su Windows nativo il push va fatto escludendo Git Credential Manager** (trovato il
27/10/2026, primo push da `C:\dev` invece che dalla VM). Git interroga gli helper in ordine,
e quello di sistema (`manager`, in `C:/Program Files/Git/etc/gitconfig`) viene **prima** del
file del progetto: fornisce una credenziale vecchia, GitHub risponde «Invalid username or
token» e il file non viene mai letto. La riga che azzera l'elenco e lascia solo il file:

    git -c credential.helper= -c "credential.helper=store --file=../.lentoni-git-credentials.txt" push origin main

Non toccare la configurazione di sistema per risolverlo: il `-c` vale solo per quel comando.
La dispatch della pipeline via API non ha questo problema, perche' legge il token dal file.

Perche' fuori dalla cartella del repository: dentro, prima o poi, finirebbe in un commit.
Perche' il percorso e' **relativo**: la cartella montata ha l'id di sessione nel percorso
assoluto, che cambia ad ogni sessione nuova — quello relativo regge finche' i comandi
partono dalla radice del repository. Se in una sessione futura git torna a chiedere le
credenziali, si rimette quella riga di `git config`: non serve nessun token per farlo.

Resta valida la regola di prima: il token non deve mai finire in `.git/config` (li' c'e'
solo il percorso del file) ne' nei log — filtrare l'output con
`sed 's/github_pat_[A-Za-z0-9_]*/[TOKEN]/g'`.

**Un token incollato in chat e' un token bruciato**: va revocato e rigenerato, non usato.

**Il token in quel file autentica anche verso l'API di GitHub, non solo verso `git push`.**
Scoperto il 30/09/2026: per far ripartire la pipeline subito dopo un push di sole modifiche
sorgente (senza nuovi dati di partita, che sono l'unico evento che la fa scattare da sola)
serve chiamare l'endpoint di dispatch del workflow, e quello vuole lo stesso token passato
come header `Authorization`. Il pattern sicuro, usato quella volta: estrarlo con
`head -n1 file | sed ...` dentro la STESSA riga di comando che lo consuma (`curl -H
"Authorization: token $TOKEN" ...`), mai in due passaggi separati, e la variabile va
`unset` subito dopo. Il token del progetto (`lentoni-dashboard-updater`, fine-grained, solo
su questo repository) all'inizio non aveva lo scope "Actions" - dava 403 - e Peppe l'ha
ampliato lui a mano dal suo Chrome (serve la sua password, "sudo mode" di GitHub, un passo
che nessuno strumento puo' fare al posto suo).
