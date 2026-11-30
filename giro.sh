#!/usr/bin/env bash
# Un singolo giro di aggiornamento: scarica, aggiorna il database, rigenera, pubblica.
#
# Vive in un file separato perche' il workflow lo esegue in ciclo: la pianificazione di
# GitHub e' inaffidabile (misurato il 21/08/2026: con cadenza oraria impostata, in tre ore
# e mezza e' partita una sola esecuzione), quindi invece di sperare in trigger puntuali
# ogni esecuzione resta viva un paio d'ore e controlla piu' volte.
#
# Esce sempre 0 se il database e' rimasto integro: un singolo giro fallito non deve
# interrompere il ciclo, si ritenta tra venti minuti.
set -uo pipefail

# Club e piattaforma vengono da club.json: al passaggio a un titolo nuovo (FC 27 e
# successivi) si modifica solo quel file, non gli script.
leggi_club() {
  python3 -c "
import json,sys
try:
    a=json.load(open('club.json'))['attivo']
    print(a['club_id'], a.get('piattaforma','common-gen5'))
except Exception:
    print('2703620 common-gen5')
"
}
read -r CLUB_ID PIATTAFORMA <<< "$(leggi_club)"
echo "  club attivo: $CLUB_ID ($PIATTAFORMA)"

# I due tetti di attesa sulla rete, dichiarati qui perche' il ciclo del workflow ci
# costruisce sopra la propria aritmetica - e un test la ricalcola da questi numeri.
#
# Servono perche' il caso peggiore non stava dentro il limite di GitHub. Misurato il
# 28/08/2026: 16 giri con pause da 20 minuti fanno 300 minuti di sola attesa, e il timeout
# dichiarato e' 350, quindi ai giri restano 50 minuti in tutto. Ma `avversari.py` poteva
# prendersene fino a 5 a giro da solo (10 richieste con timeout di 30 secondi l'una),
# cioe' 80 minuti: il ciclo sarebbe stato ucciso da GitHub verso il quattordicesimo giro.
# Non si perdono partite - subentra l'esecuzione in coda - ma la copertura si accorcia
# proprio nelle ore che contano, senza che nulla lo segnali.
ATTESA_FONTE=60        # secondi: oltre questo la fonte e' da considerarsi caduta
ATTESA_AVVERSARI=60    # secondi: tetto DURO, e' un di piu' e non deve dettare i tempi
ATTESA_ALLARME=20      # secondi: tetto DURO dell'avviso (allarme.py), 27/11/2026

# Battito. Serve a distinguere "l'automazione e' viva e non c'era nulla da fare" da
# "l'automazione e' morta": sul ramo principale le due cose lasciano la stessa traccia,
# cioe' nessuna. Viene quindi scritto SEMPRE, anche quando non c'e' niente da pubblicare
# e anche quando la fonte non risponde - anzi soprattutto allora.
#
# Costruito con i comandi di basso livello di git, senza toccare il ramo corrente ne' la
# cartella di lavoro. La versione precedente creava un ramo orfano con checkout: dentro un
# ciclo che rilancia questo script sette volte di seguito il cambio di ramo a volte
# falliva, e il ramo 'stato' finiva per ereditare la storia di main con tutti i suoi file
# (verificato il 21/08/2026: 3 commit invece di 1). Cosi' invece il commit e' sempre
# senza genitore e contiene un solo file, e il force-push sostituisce il precedente.
#
# Il rovescio di quella scelta e' che il ramo non ha storia: diceva com'e' adesso, non
# com'e' andata. Un guasto notturno rientrato prima del mattino non lasciava traccia.
# Dal 24/08/2026 la memoria sta DENTRO il file - vedi battito.py - cosi' il ramo resta di
# un commit solo e il registro dei guasti esiste lo stesso.
scrivi_battito() {
  esito="$1"            # ok | irraggiungibile | --avvio
  problema="${2:-}"     # cosa si e' rotto dopo lo scaricamento, se qualcosa
  {
    # Lo stato precedente si rilegge dal ramo: il runner e' pulito ad ogni esecuzione,
    # quindi senza questo non si potrebbe sapere da quanto la fonte e' giu'.
    git fetch -q origin stato 2>/dev/null || true
    precedente=$(git show FETCH_HEAD:stato.json 2>/dev/null || echo '{}')

    # La costruzione dello stato sta in battito.py e non qui dentro: infilata in un
    # documento incorporato nello script non era collaudabile, e questa e' proprio la parte
    # che deve funzionare quando tutto il resto e' rotto. Ora ha i suoi test.
    if [ "$esito" = "--avvio" ]; then
      printf '%s' "$precedente" | python3 battito.py --avvio > /tmp/stato.json
      messaggio="avvio $(date -u '+%Y-%m-%d %H:%M') UTC - run ${GITHUB_RUN_ID:-locale}"
    else
      partite=$(python3 -c "import sqlite3;print(sqlite3.connect('lentoni.db').execute('select count(*) from matches').fetchone()[0])" 2>/dev/null || echo 0)
      printf '%s' "$precedente" | python3 battito.py "$esito" "$partite" "$problema" > /tmp/stato.json
      messaggio="battito $(date -u '+%Y-%m-%d %H:%M') UTC - fonte $esito${problema:+ - $problema}"
    fi

    blob=$(git hash-object -w /tmp/stato.json)
    albero=$(printf '100644 blob %s\tstato.json\n' "$blob" | git mktree)
    commit=$(git commit-tree "$albero" -m "$messaggio")
    git push -qf origin "$commit:refs/heads/stato"
  } >/dev/null 2>&1 || echo "  battito non aggiornato (non bloccante)"

  # L'avviso sul telefono (27/11/2026): se il guasto dura da piu' di un'ora apre una
  # segnalazione su GitHub che menziona Peppe, e la chiude quando rientra. Prima l'avviso
  # dipendeva solo da controlli su claude.ai, senza notifica nel guasto del 26-27/11. Vedi allarme.py.
  # Mai bloccante, e con un tetto: non deve poter allungare il giro.
  if [ "$esito" != "--avvio" ] && [ -s /tmp/stato.json ]; then
    timeout "$ATTESA_ALLARME" python3 allarme.py /tmp/stato.json || true
  fi
}

# Modo "segna e basta": il workflow lo chiama appena parte, PRIMA del primo giro. Serve a
# distinguere un run che muore subito da un run che GitHub non ha mai lanciato - senza
# questo segno i due casi sono identici, e si finisce per cercare il guasto dalla parte
# sbagliata. E' l'unica alternativa a leggere i log delle Actions, che richiederebbero un
# accesso esterno al repository.
#
# Ha risposto la notte stessa in cui e' stato scritto. Fra il 27 e il 28/08/2026 il battito
# mostrava tre esecuzioni in sedici ore, TUTTE da push e NESSUNA programmata, e nessun
# avvio senza giri. Da questo si era concluso che GitHub non stesse lanciando: sbagliato.
# GitHub lanciava, ed erano le nostre impostazioni a uccidere le esecuzioni mentre erano
# ancora in coda - percio' non arrivavano mai al checkout e non scrivevano nemmeno l'avvio.
# Un'esecuzione cancellata prima di partire e una mai partita restano indistinguibili anche
# con questo segno, ed e' il limite da ricordare. Vedi il README, "Quando il ciclo non gira".
if [ "${1:-}" = "--solo-avvio" ]; then
  scrivi_battito --avvio
  echo "  avvio registrato (run ${GITHUB_RUN_ID:-locale})"
  exit 0
fi


echo "--- giro delle $(date -u '+%H:%M:%S') UTC ---"

# User-Agent completo di un browser (27/11/2026): dal 26/11 10:51 UTC la fonte risponde 403 a
# quello corto "Mozilla/5.0" e 200 a questo. Lo stesso valore e' in avversari.py (lo controlla
# test_pipeline). Se torna il 403 anche con questo, prima prova: un Chrome piu' recente.
UA_FONTE='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
# Le partite mandate dal tasto (30/11/2026), vedi tasto.py e README «Il tasto». Si usano
# SOLO se la fonte non risponde: se risponde vince lei, che e' piu' fresca.
ARRIVO_TASTO="arrivi/club.json"
# Dove finisce la risposta: variabile solo perche' il test di TestTasto possa eseguire
# davvero questo script (su Windows python3 non vede /tmp di bash). Sul runner e' /tmp.
export RISPOSTA_FONTE="${RISPOSTA_FONTE:-/tmp/club.json}"
DAL_TASTO=""
if ! curl -sS --fail --max-time "$ATTESA_FONTE" -H "User-Agent: $UA_FONTE" \
     "https://proclubstracker.com/api/clubs/${CLUB_ID}?platform=${PIATTAFORMA}" \
     -o "$RISPOSTA_FONTE"; then
  if python3 tasto.py "$ARRIVO_TASTO" "$RISPOSTA_FONTE" "$CLUB_ID" "$PIATTAFORMA"; then
    DAL_TASTO="si"
    echo "  fonte non raggiungibile: uso le partite mandate dal tasto"
  else
    # La fonte e' un progetto amatoriale di una persona: il 23/08/2026 il principale sito
    # alternativo rispondeva 500 su ogni pagina, homepage compresa. Un giorno capitera' a
    # questa. Il giro deve uscire, ma lasciando detto perche', altrimenti "fonte caduta" e
    # "non abbiamo giocato" sono indistinguibili.
    echo "  fonte non raggiungibile, salto questo giro"
    scrivi_battito irraggiungibile
    exit 0
  fi
fi

python3 - <<'PY' || { echo "  JSON inatteso, salto questo giro"; scrivi_battito ok "json inatteso"; exit 0; }
import json, os, pathlib
j = json.load(open(os.environ['RISPOSTA_FONTE']))
raw = pathlib.Path('raw'); raw.mkdir(exist_ok=True)
scrivi = lambda n, o: (raw / n).write_text(json.dumps(o, ensure_ascii=False))
scrivi('overall_stats.json',    [j['overallStats']])
scrivi('members_stats.json',    j['memberStats'])
scrivi('club_info.json',        j['clubInfoData'])
scrivi('matches_league.json',   j['matches']['league'])
scrivi('matches_playoff.json',  j['matches']['playoff'])
scrivi('matches_friendly.json', j['matches']['friendly'])
print(f"  skillRating {(j.get('overallStats') or {}).get('skillRating', '?')} | partite nel feed {len(j['matches']['league'])}")
PY

python3 ingest.py --raw-dir raw --db lentoni.db || { echo "  ingest fallito, salto"; scrivi_battito ok "ingest fallito"; exit 0; }
# Un ex giocatore e' tornato a giocare? (10/11/2026) Non e' un guasto e non ferma niente: la
# frase finisce nel battito (campo `avvisi`) e il controllo del battito la porta a Peppe.
# Se il controllo non riesce a girare, nessun avviso: non deve mai fermare l'archiviazione.
BATTITO_AVVISI=$(python3 ruoli.py --avvisi --db lentoni.db 2>/dev/null || true)
# Il file del tasto, una volta archiviato, si toglie dal repository - anche quando ha vinto
# la fonte, perche' a quel punto e' vecchio. Se restasse, ogni giro con la fonte muta lo
# rileggerebbe e il battito direbbe "ok" per sempre, nascondendo il guasto. La rimozione
# entra nel commit di questo giro: e' una modifica in staging, quindi il commit c'e' sempre.
if [ -e "$ARRIVO_TASTO" ]; then
  git rm -q "$ARRIVO_TASTO" 2>/dev/null || rm -f "$ARRIVO_TASTO"
fi
# Partite arrivate dal tasto: per il battito la fonte e' "ok" (le partite sono entrate e
# l'allarme non deve suonare), ma lo dice come avviso, cosi' resta visibile che il ciclo da
# solo non passa.
if [ -n "$DAL_TASTO" ]; then
  BATTITO_AVVISI="${BATTITO_AVVISI:+$BATTITO_AVVISI
}partite arrivate dal tasto: la fonte non risponde al ciclo"
fi
export BATTITO_AVVISI
[ -n "$BATTITO_AVVISI" ] && echo "  AVVISO: $BATTITO_AVVISI"
# Sotto `timeout` perche' e' l'unico passo che puo' dilatarsi senza limite: dieci
# richieste a club esterni, ognuna con la sua attesa. E' un arricchimento, non il
# lavoro: se non sta nel tetto, si rinuncia e si riprova al giro dopo.
timeout "$ATTESA_AVVERSARI" python3 avversari.py --db lentoni.db --max-richieste 10 \
  || echo "  avversari non aggiornati (non bloccante)"

python3 generate_dashboard.py --db lentoni.db --out index.html || { echo "  generazione fallita, salto"; scrivi_battito ok "generazione fallita"; exit 0; }

# Controlli minimi: meglio non pubblicare che pubblicare una pagina rotta.
grep -q '"skill_rating": [1-9]' index.html || { echo "  dashboard senza skill rating, non pubblico"; scrivi_battito ok "pagina senza skill rating"; exit 0; }
# Nessuna sezione deve sparire per strada. Invece di elencarle una per una - erano tre
# su quindici, e le altre dodici sarebbero potute uscire rotte in silenzio - si confronta
# il numero di sezioni della pagina prodotta con quelle del modello. Cosi' la guardia si
# aggiorna da sola quando se ne aggiunge una.
attese=$(grep -c '<section id=' modello/pagina.html)
prodotte=$(grep -c '<section id=' index.html)
if [ "$prodotte" -lt "$attese" ]; then
  echo "  sezioni mancanti: $prodotte su $attese, non pubblico"; scrivi_battito ok "sezioni mancanti"; exit 0
fi

# Piu' i contenitori che devono essere riempiti dal JavaScript: una sezione presente ma
# vuota passerebbe il conteggio qui sopra.
for ancora in 'id="forza"' 'Reparto per reparto' 'id="historyRange"' 'id="serateFiltri"' \
              'id="diagnosiTabella"' 'id="ossConfronto"' 'id="wrappedGrid"' 'id="pitchField"'; do
  grep -q "$ancora" index.html || { echo "  manca $ancora nella pagina, non pubblico"; scrivi_battito ok "pagina incompleta"; exit 0; }
done

# ULTIMO CONTROLLO, E IL PIU' SEMPLICE: la pagina si apre?
#
# Tutti quelli qui sopra guardano il FILE. Nessuno montava i pezzi per vedere se la cosa si
# accendeva, e il 29/08/2026 e' finita online una dashboard che moriva alla prima riga per
# una variabile scritta male: niente menu, diciassette sezioni impilate, inutilizzabile.
# Sintassi giusta, tutte le ancore al loro posto, 102 controlli verdi.
#
# Se il controllo fallisce si pubblica IL DATABASE MA NON LA PAGINA. E' la differenza che
# conta: una pagina rotta si rigenera al giro dopo, una partita uscita dalla finestra di
# EA e' persa per sempre. Le altre guardie qui sopra saltano l'intero commit, ed e' una
# scelta piu' rischiosa che andrebbe rivista.
#
# Se jsdom non c'e' il controllo non blocca niente: meglio pubblicare senza questa rete che
# fermare l'archiviazione perche' manca una dipendenza.
SOLO_DATABASE=""
# Perche' si pubblica solo il database: la stessa conseguenza (la pagina resta quella di
# prima, le partite entrano lo stesso) puo' avere due cause diverse, e il messaggio nel
# battito e nel commit deve dire quella vera.
MOTIVO_SOLO_DB="la pagina non si apriva"
PROBLEMA_SOLO_DB="pagina non apribile: pubblicato solo il database"
JSDOM_OK=""
if [ -d node_modules/jsdom ] || node -e "require('jsdom')" 2>/dev/null; then
  JSDOM_OK="si"
  if ! node test_apertura.js index.html; then
    echo "  la pagina non si apre: pubblico solo il database, non la pagina"
    SOLO_DATABASE="si"
  fi
  # Il riquadro della tecnica deve sommare al numero della colonna. Sta qui e non fra i test
  # generali perche' e' una cosa che si rompe con i DATI, non con il codice: bastano poche
  # partite recenti di un giocatore per finire in un caso limite delle scale.
  if ! node test_tecnica.js index.html; then
    echo "  il dettaglio della tecnica non quadra con la colonna: pubblico solo il database"
    SOLO_DATABASE="si"
  fi
else
  echo "  jsdom assente: salto il controllo di apertura (non bloccante)"
fi

# I numeri della pagina tornano con il database? (04/11/2026)
#
# I controlli qui sopra dicono che la pagina si APRE e che la tecnica quadra; nessuno
# confrontava cio' che la pagina MOSTRA con cio' che il database CONTIENE. Il guasto tipico
# di questo progetto non e' un crash ma un numero plausibile e sbagliato (club o titolo
# mescolato, una partita in piu' o in meno, un contatore di un altro scaricamento).
#
# Stessa regola degli altri: se non torna si pubblica il database e NON la pagina. E la
# stessa cautela di jsdom: l'uscita 1 e' un verdetto (i numeri non tornano), qualunque
# altra uscita significa che il controllo stesso non e' riuscito a girare, e una rete di
# sicurezza rotta non deve fermare l'archiviazione. Non dipende da jsdom, quindi sta fuori
# dal blocco qui sopra.
python3 controllo_dati.py --db lentoni.db --html index.html
ESITO_DATI=$?
if [ "$ESITO_DATI" -eq 1 ]; then
  echo "  i numeri della pagina non tornano con il database: pubblico solo il database"
  if [ -z "$SOLO_DATABASE" ]; then
    MOTIVO_SOLO_DB="i numeri della pagina non tornavano con il database"
    PROBLEMA_SOLO_DB="numeri della pagina non coerenti con il database: pubblicato solo il database"
  else
    MOTIVO_SOLO_DB="la pagina non si apriva e i numeri non tornavano con il database"
    PROBLEMA_SOLO_DB="pagina non apribile e numeri non coerenti con il database: pubblicato solo il database"
  fi
  SOLO_DATABASE="si"
elif [ "$ESITO_DATI" -ne 0 ]; then
  echo "  controllo dei dati non eseguibile (non bloccante)"
fi

if [ -n "$SOLO_DATABASE" ]; then
  # La pagina resta com'era online - vecchia ma funzionante - e le partite entrano lo stesso.
  git checkout -- index.html 2>/dev/null || true
  git add lentoni.db
else
  git add index.html lentoni.db
fi

# Le pagine d'archivio (archivio/<titolo>.html, da FC 27 in poi - vedi elenco_titoli() e
# selettore_titoli_html() in generate_dashboard.py) corrono lo stesso rischio di index.html,
# una pagina rotta finita online, ma fino al 15/09/2026 non avevano NESSUN controllo proprio:
# 'git add archivio' le pubblicava tutte, qualunque cosa contenessero, a patto solo che
# index.html si aprisse. Segnalato in APPUNTI il 06/09/2026 come "da guardare prima del
# 18/09" - risolto qui, prima che ce ne sia davvero una da pubblicare.
#
# Ogni pagina si controlla per conto suo, indipendentemente dall'esito di index.html: stesso
# generatore ma dati diversi (partite, giocatori; un titolo chiuso smette di cambiare), un
# guasto sull'una non dice niente sull'altra - confrontarle sarebbe lo stesso errore che
# altrove in questo script si e' imparato a non fare. Una pagina che non si apre non si
# pubblica: torna alla versione precedente se ce n'era una online, altrimenti resta assente
# finche' non ne esce una buona. Il resto del commit (database, index.html, le altre pagine
# d'archivio) prosegue lo stesso.
ARCHIVIO_GUASTI=""
if [ -d archivio ]; then
  if [ -n "$JSDOM_OK" ]; then
    for pagina in archivio/*.html; do
      [ -e "$pagina" ] || continue
      apre="si"
      node test_apertura.js "$pagina" || apre=""
      node test_tecnica.js "$pagina" || apre=""
      if [ -z "$apre" ]; then
        echo "  $pagina non si apre: non lo pubblico"
        git checkout -- "$pagina" 2>/dev/null || rm -f "$pagina"
        ARCHIVIO_GUASTI="${ARCHIVIO_GUASTI:+$ARCHIVIO_GUASTI, }$(basename "$pagina")"
      else
        git add "$pagina"
      fi
    done
  else
    # Stessa scelta di index.html: senza jsdom il controllo non blocca niente.
    git add archivio
  fi
fi

if git diff --staged --quiet; then
  echo "  nessuna modifica"
else
  # VACUUM solo quando c'e' davvero qualcosa da pubblicare. Non e' deterministico:
  # ricompattare un contenuto identico produce byte diversi ad ogni esecuzione
  # (verificato il 21/08/2026, tre VACUUM di fila = tre hash diversi). Eseguirlo ad
  # ogni giro significherebbe un commit ogni venti minuti anche senza aver giocato.
  python3 -c "import sqlite3; c=sqlite3.connect('lentoni.db'); c.execute('VACUUM'); c.close()" || true
  git add lentoni.db
  git commit -q -m "Aggiornamento automatico $(date -u '+%Y-%m-%d %H:%M') UTC${DAL_TASTO:+ (dal tasto)}${SOLO_DATABASE:+ (solo database: $MOTIVO_SOLO_DB)}${ARCHIVIO_GUASTI:+ (archivio escluso: $ARCHIVIO_GUASTI)}"
  if ! git push -q origin HEAD:main 2>/dev/null; then
    echo "  push respinto, riprovo dopo un rebase"
    git pull -q --rebase origin main && git push -q origin HEAD:main && echo "  pubblicato al secondo tentativo"
  else
    echo "  pubblicato"
  fi
fi

# Se la pagina (o una pagina d'archivio) non si apriva, il battito lo dice: e' un guasto
# della pipeline a valle, esattamente il caso per cui il campo `problema` esiste. I
# controlli delle 23:45, 01:10 e 09:45 lo leggono e lo segnalano.
PROBLEMA_PIPELINE="${SOLO_DATABASE:+$PROBLEMA_SOLO_DB}"
if [ -n "$ARCHIVIO_GUASTI" ]; then
  PROBLEMA_PIPELINE="${PROBLEMA_PIPELINE:+$PROBLEMA_PIPELINE; }pagine archivio non apribili: $ARCHIVIO_GUASTI"
fi
scrivi_battito ok "$PROBLEMA_PIPELINE"

exit 0
