#!/usr/bin/env python3
"""
generate_dashboard.py — Legge lentoni.db e genera dashboard.html:
un'interfaccia grafica standalone (un solo file, nessun server richiesto)
con grafici e tabelle sui dati del club.

Uso:
    python generate_dashboard.py --db lentoni.db --out dashboard.html

Basta poi aprire dashboard.html con doppio click in qualsiasi browser.
Rigeneralo ogni volta che il DB viene aggiornato (fetch_and_update.py
lo fa automaticamente in coda).

Le sezioni ricalcano quelle di un tipico sito di tracking Pro Clubs
(club overview, player ratings, form graph, match history, awards/
records, roasts, squad chemistry, head-to-head tra membri della rosa,
season recap), costruite interamente dai dati già presenti nel DB
locale — nessuna chiamata di rete aggiuntiva richiesta.
"""
import argparse
import base64
import hashlib
import html
import json
import posixpath
import re
import sqlite3
from datetime import timezone
from pathlib import Path

import ruoli as ruoli_mod


QUI = Path(__file__).resolve().parent


def fetch_all(cur, sql, params=()):
    cur.execute(sql, params)
    cols = [d[0] for d in cur.description]
    return [dict(zip(cols, row)) for row in cur.fetchall()]


DEFAULT_CLUB = {"club_id": 2703620, "titolo": "FC 26", "piattaforma": "common-gen5"}


def carica_club(script_dir=None, club_json_path=None):
    """Quale club mostrare. Vedi club.json per il perche'.

    Ogni titolo EA crea un club nuovo: l'archivio li tiene tutti, ma la dashboard ne
    mostra uno alla volta. Senza questo filtro due titoli finirebbero sommati nella
    stessa rosa e nelle stesse classifiche, in silenzio.

    club_json_path scavalca la ricerca accanto allo script: serve ai test, che devono
    generare la pagina per il club di una copia di lentoni.db senza leggere il club.json
    vero del repository (che dal passaggio del 18/09/2026 ha un altro club attivo).
    """
    if club_json_path:
        path = Path(club_json_path)
    else:
        base = Path(script_dir) if script_dir else Path(__file__).resolve().parent
        path = base / "club.json"
    if not path.exists():
        print(f"  attenzione: {path.name} non trovato, uso il club predefinito")
        return dict(DEFAULT_CLUB)
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
        attivo = raw.get("attivo") or {}
        club_id = int(attivo["club_id"])
        return {
            "club_id": club_id,
            # Il nome vero sta nel database, ma al primo giorno di un titolo nuovo quella
            # riga non c'e' ancora: senza questo ripiego la pagina esce intestata "Club".
            "nome": attivo.get("nome") or "",
            "titolo": attivo.get("titolo") or "",
            "piattaforma": attivo.get("piattaforma") or "",
            "storico": raw.get("storico") or [],
        }
    except Exception as exc:  # noqa: BLE001 - meglio il predefinito che non pubblicare
        print(f"  attenzione: club.json non interpretabile ({exc.__class__.__name__}), uso il predefinito")
        return dict(DEFAULT_CLUB)


def slug_titolo(titolo, club_id):
    """Un nome di file leggibile per la pagina archiviata di un titolo: 'FC 26' -> 'fc-26'.

    Se il titolo manca (club.json non lo ha ancora scritto per quella riga) si ripiega sul
    club_id, cosi' il file si crea comunque invece di scontrarsi con quello di un altro
    titolo senza nome.
    """
    base = re.sub(r"[^a-z0-9]+", "-", (titolo or "").strip().lower()).strip("-")
    return base or f"club-{club_id}"


def elenco_titoli(club):
    """Tutti i titoli conosciuti - quello attivo e quelli archiviati - con il file che
    li mostra ciascuno. E' la stessa lista per ogni pagina generata: il selettore in alto
    deve elencare sempre tutti i titoli, qualunque pagina si stia guardando in quel momento.

    Il piu' recente subito dopo l'attivo, perche' e' quello a cui si passa piu' spesso
    appena scatta un titolo nuovo.
    """
    attivo = {
        "club_id": club["club_id"], "nome": club.get("nome") or "",
        "titolo": club.get("titolo") or "", "piattaforma": club.get("piattaforma") or "",
        "file": "index.html",
    }
    archiviati = []
    for e in club.get("storico") or []:
        if not isinstance(e, dict) or not e.get("club_id"):
            continue
        cid = int(e["club_id"])
        t = e.get("titolo") or ""
        archiviati.append({
            "club_id": cid, "nome": e.get("nome") or "", "titolo": t,
            "piattaforma": e.get("piattaforma") or "",
            "file": f"archivio/{slug_titolo(t, cid)}.html",
        })
    return [attivo] + list(reversed(archiviati))


def href_relativo(da_file, a_file):
    """Il link da mettere in `da_file` per raggiungere `a_file`, entrambi percorsi
    relativi alla radice del sito (sempre con '/', mai '\\': sono URL, non percorsi del
    filesystem, e generate_dashboard.py puo' girare anche su Windows).
    """
    return posixpath.relpath(a_file, posixpath.dirname(da_file) or ".")


def selettore_titoli_html(titoli, corrente_file):
    """Il menu a tendina in alto che passa da un titolo all'altro.

    Non serve JavaScript oltre a un `location.href` sull'evento change (in pagina.js, dal
    27/10/2026: la CSP non ammette gestori scritti nell'HTML): e' la stessa
    filosofia di tutto il resto di questa funzione, una pagina statica per titolo con lo
    stesso identico generatore, cosi' le sezioni restano uguali per costruzione invece che
    per un controllo a parte. Vuoto (nessun menu) quando c'e' un solo titolo: scegliere fra
    una sola opzione non serve a niente e sarebbe solo un elemento in piu' da spiegare.

    Il link porta anche l'ancora della sezione aperta (`location.hash`, es. "#giocatori"):
    la pagina la sa gia' leggere da sola all'apertura (vedi showPage() in pagina.js, usata
    per ogni link di navigazione interno). Senza, cambiare titolo da dentro una sezione
    riportava sempre alla home dell'altro titolo — segnalato da Peppe il 06/09/2026 provando
    la demo.
    """
    if len(titoli) <= 1:
        return ""
    opzioni = []
    for t in titoli:
        etichetta = html.escape(t["titolo"] or f"Club {t['club_id']}")
        if t["file"] == corrente_file:
            opzioni.append(f'<option value="" selected>{etichetta}</option>')
        else:
            href = html.escape(href_relativo(corrente_file, t["file"]))
            opzioni.append(f'<option value="{href}">{etichetta}</option>')
    return (
        # Niente onchange qui: la Content-Security-Policy blocca i gestori scritti
        # nell'HTML (27/10/2026). Il cambio di pagina lo fa pagina.js, cercando questo id.
        '<select id="titoloSelect" aria-label="Cambia titolo">'
        + "".join(opzioni) + "</select>"
    )


PIATTAFORME = {
    "common-gen5": "PS5 / Xbox Series · PC",
    "common-gen4": "PS4 / Xbox One",
    "nx": "Nintendo Switch",
}


def etichetta_piattaforma(codice):
    """Il codice EA in una forma leggibile, senza perdere l'originale se sconosciuto."""
    if not codice:
        return "-"
    return PIATTAFORME.get(codice, codice)


def controlla_identita(cur, club_id):
    """Segnala quando la stessa persona compare con due nomi diversi.

    Tutto il progetto identifica i giocatori dal NOME: nella pagina il nome e' la chiave
    69 volte, roles.json e' indicizzato per nome, e l'id numerico che EA assegna a ogni
    persona viene usato solo per deduplicare le vecchie righe ricostruite.

    Se qualcuno cambia il nome PSN, quindi, lo storico si spezza in due persone diverse:
    la nuova compare senza ruolo tra i "da assegnare", e le medie di entrambe diventano
    sbagliate. Tutto in silenzio. Riscrivere l'identita' sull'id EA vorrebbe dire toccare
    ogni chiave del progetto per un guasto che non e' ancora successo; segnalarlo il
    giorno stesso costa dieci righe e lascia il tempo di rimediare.

    Gli id 'recovered_*' sono sintetici, nati dalla ricostruzione manuale del 06/08/2026:
    vanno ignorati, altrimenti segnalerebbero ogni giocatore per sempre.
    """
    righe = fetch_all(
        cur,
        """SELECT ea_player_id, GROUP_CONCAT(DISTINCT player_name) AS nomi
           FROM match_player_stats
           WHERE club_id = ? AND ea_player_id NOT LIKE 'recovered\\_%' ESCAPE '\\'
           GROUP BY ea_player_id
           HAVING COUNT(DISTINCT player_name) > 1""",
        (club_id,),
    )
    for r in righe:
        print(f"  ATTENZIONE: l'id EA {r['ea_player_id']} compare con piu' nomi: {r['nomi']}."
              f" Probabile cambio di nome: lo storico risultera' spezzato in due giocatori"
              f" e il ruolo in roles.json non verra' piu' riconosciuto.")
    return [dict(r) for r in righe]


def assottiglia(storico, giorni_pieni=7, giorni_giornalieri=60):
    """Riduce le istantanee vecchie senza toccare quelle recenti.

    Ogni istantanea dei giocatori pesa circa 6 KB nella pagina pubblicata, e ne viene
    salvata una a ogni cambiamento: nelle notti di gioco sono sette o otto. Misurato il
    23/08/2026, questo storico occupava il 31% di index.html, e a tre serate a settimana
    avrebbe portato la pagina oltre i 6 MB in un anno.

    I grafici di crescita non hanno pero' bisogno del dettaglio a venti minuti di tre mesi
    fa: quello serve solo mentre si gioca. Si tengono percio' tutte le istantanee degli
    ultimi giorni, una al giorno per i due mesi precedenti, e una a settimana per il resto.
    Il primo e l'ultimo punto della serie non si toccano mai, cosi' le curve non cambiano
    ne' inizio ne' fine.

    Nessun dato viene perso: il database conserva tutto, si assottiglia solo cio' che
    finisce nella pagina.
    """
    if not storico:
        return storico
    from datetime import datetime, timedelta

    def quando(v):
        return datetime.fromisoformat(str(v).replace("Z", "+00:00").replace("+00:00", ""))

    istanti = sorted({h["fetched_at"] for h in storico})
    if len(istanti) <= 2:
        return storico
    ultimo = quando(istanti[-1])
    tenuti, visti_giorno, viste_settimana = set(), {}, {}
    for i in istanti:
        t = quando(i)
        eta = (ultimo - t).days
        if eta <= giorni_pieni:
            tenuti.add(i)
        elif eta <= giorni_giornalieri:
            visti_giorno[t.strftime("%Y-%m-%d")] = i      # l'ultima del giorno vince
        else:
            viste_settimana[t.strftime("%G-W%V")] = i     # l'ultima della settimana vince
    tenuti |= set(visti_giorno.values()) | set(viste_settimana.values())
    tenuti.add(istanti[0])
    tenuti.add(istanti[-1])
    return [h for h in storico if h["fetched_at"] in tenuti]


def build_data(db_path, club_id=None, esclusi=None, righe_escluse=None,
               voto_sentinella=None, fuori_stagione=None):
    if club_id is None:
        club_id = carica_club()["club_id"]
    # Chi ha lasciato il gruppo viene tolto QUI, prima che i dati entrino nella pagina:
    # filtrarlo solo lato browser lascerebbe comunque i suoi nomi e le sue statistiche
    # dentro il file pubblicato.
    esclusi = set(esclusi or [])
    # Singole prestazioni da non conteggiare: quando il CPU ha preso il controllo di un pro,
    # EA attribuisce comunque voto, gol e passaggi alla persona. Si toglie la riga qui, una
    # volta sola, cosi' ogni calcolo che parte dalle partite la ignora senza doversene
    # ricordare: classifiche per reparto, indice di forma, formazione tipo, premi.
    righe_escluse = set(righe_escluse or [])
    # Oltre all'elenco a mano c'e' un caso riconoscibile da solo: il voto sentinella.
    # Misurato il 22/08/2026 sull'intero archivio, i voti si distribuiscono con continuita'
    # da 5.8 in su, e sotto c'e' il vuoto fino a un gruppo di righe tutte a 3.0 esatto, con
    # zero tiri e una manciata di passaggi in un'ora di gioco. Non e' una scala che tocca il
    # fondo: e' il valore che EA scrive quando un voto non c'e'. Vengono tolte come le altre.
    con = sqlite3.connect(db_path)
    con.row_factory = sqlite3.Row
    cur = con.cursor()

    club_info = fetch_all(cur, "SELECT * FROM club_info WHERE club_id = ? LIMIT 1", (club_id,))
    club_info = club_info[0] if club_info else {}

    history = fetch_all(
        cur,
        """SELECT fetched_at, wins, losses, ties, games_played,
                  games_played_playoff, goals, goals_against, skill_rating,
                  promotions, relegations, best_division, best_finish_group,
                  wstreak, unbeatenstreak, reputationtier, league_appearances,
                  finishes_div1_group1, finishes_div2_group1, finishes_div3_group1,
                  finishes_div4_group1, finishes_div5_group1, finishes_div6_group1
           FROM club_stats_history WHERE club_id = ? ORDER BY fetched_at ASC""",
        (club_id,),
    )
    latest_club = history[-1] if history else {}

    # La carriera di ogni giocatore: la lettura con PIU' PARTITE, non l'ultima.
    #
    # Trovato il 29/10/2026 preparando la sezione Carriera. Una carriera puo' solo crescere,
    # ma EA non lo rispetta: in tutti e due i titoli restituisce ogni tanto valori piu' bassi
    # del giro prima (da 4 partite a 1, da 355 a 354) che poi tornano normali; e il 18/09/2026,
    # all'uscita di FC 27, ha AZZERATO a una partita la carriera di FC 26 di chi era passato
    # al club nuovo. Pesix_97 aveva 491 partite, l'ultima lettura ne dice 1: con la soglia di
    # 30 partite i sei giocatori principali erano spariti dalla rosa della pagina di FC 26.
    # La lettura con piu' partite e' quella vera; a parita' vale la piu' recente, cosi' sul
    # titolo attivo resta l'ultima com'era prima.
    roster = fetch_all(
        cur,
        """SELECT player_name, pro_name, favorite_position, pro_pos,
                  pro_height, pro_nationality, games_played, win_rate,
                  goals, assists, rating_ave, pass_success_rate,
                  tackle_success_rate, shot_success_rate, passes_made,
                  tackles_made, man_of_the_match, red_cards,
                  clean_sheets_def, clean_sheets_gk, pro_overall,
                  prev_goals_trend
           FROM (
             SELECT m.*, ROW_NUMBER() OVER (
                      PARTITION BY m.player_name
                      ORDER BY m.games_played DESC, m.fetched_at DESC) AS posto
             FROM member_stats_history m
             WHERE m.club_id = ?
           )
           WHERE posto = 1 AND (games_played > 0 OR pro_name != '')
           ORDER BY goals DESC""",
        (club_id,),
    )
    roster = [r for r in roster if r["player_name"] not in esclusi]
    for r in roster:
        try:
            r["prev_goals_trend"] = json.loads(r["prev_goals_trend"]) if r["prev_goals_trend"] else []
        except (TypeError, ValueError):
            r["prev_goals_trend"] = []

    # Serie storica completa per giocatore: un punto per ogni aggiornamento.
    # A differenza delle statistiche calcolate dalle partite (archivio parziale,
    # EA restituisce solo le ultime 10), ogni snapshot e' un totale di carriera
    # completo, quindi le curve di crescita sono sempre esatte.
    member_history = fetch_all(
        cur,
        """SELECT fetched_at, player_name, games_played, goals, assists,
                  rating_ave, man_of_the_match, win_rate, pass_success_rate,
                  tackle_success_rate, shot_success_rate, red_cards
           FROM member_stats_history
           WHERE club_id = ?
           ORDER BY fetched_at ASC, player_name ASC""",
        (club_id,),
    )

    member_history = [h for h in member_history if h["player_name"] not in esclusi]
    member_history = assottiglia(member_history)

    matches = fetch_all(
        cur,
        # Le colonne dell'avversario servono a Dati squadra (01/12/2026), che mette i nostri
        # numeri accanto ai loro. NULL dove EA non le ha mandate: la pagina lo distingue da 0.
        """SELECT match_id, match_type, played_at, ts, opponent_club_id, opponent_name,
                  goals_for, goals_against, win, loss, tie,
                  own_players, opp_players, opp_shots, opp_passes_made, opp_pass_attempts,
                  opp_tackles_made, opp_tackle_attempts, winner_by_dnf, loser_by_dnf
           FROM matches WHERE club_id = ? ORDER BY ts DESC""",
        (club_id,),
    )

    match_players = {}
    tolte = 0
    tolte_voto = 0
    # Ogni riga tolta da qui (a mano o per voto sentinella) pesa comunque nel contatore
    # di carriera che arriva da EA (m.games_played, m.rating_ave...): quel numero non lo
    # calcoliamo noi, e non sa che l'abbiamo scartata. Segnalato il 24/09/2026 su Pesix_97:
    # "Indice di Forza" diceva 17 partite (quelle vere), "Giocatori" ne diceva 18 (quante
    # ne conta EA) - stesso giocatore, stessa serata, due numeri diversi. Qui si accumula
    # il contributo di ogni riga scartata, cosi' da poterlo sottrarre dalla carriera EA
    # subito dopo, invece di lasciare le due sezioni a raccontare partite diverse.
    correzioni_carriera = {}

    def accumula_scarto(nome, riga):
        c = correzioni_carriera.setdefault(nome, {
            "partite": 0, "voto_somma": 0.0, "gol": 0, "assist": 0, "mom": 0, "rosso": 0,
        })
        c["partite"]    += 1
        c["voto_somma"] += riga["rating"] or 0.0
        c["gol"]        += riga["goals"] or 0
        c["assist"]     += riga["assists"] or 0
        c["mom"]        += riga["mom"] or 0
        c["rosso"]      += riga["red_cards"] or 0

    # Le partite del titolo attivo, per distinguere una voce sbagliata di roles.json da una
    # che semplicemente riguarda un titolo precedente.
    id_partite = {str(m["match_id"]) for m in matches}

    # Fuori stagione (02/12/2026, vedi ruoli.fuori_stagione): le partite di campionato giocate
    # fra la fine dei playoff e la ripartenza non contano. Escono da qui, una volta sola, come
    # le righe escluse: ogni sezione che parte dalle partite le ignora senza saperlo. Le loro
    # pagelle finiscono negli scarti, cosi' anche la carriera EA dei giocatori le perde; il
    # bilancio EA del club si corregge piu' sotto. Lo skill rating no: e' un numero di EA che
    # non sappiamo ricalcolare.
    fuori = [m for m in matches
             if ruoli_mod.fuori_stagione(fuori_stagione or [], m["match_type"], m["played_at"])]
    if fuori:
        id_fuori = {m["match_id"] for m in fuori}
        matches = [m for m in matches if m["match_id"] not in id_fuori]
        for m in fuori:
            for r in fetch_all(
                cur,
                """SELECT player_name, MAX(rating) AS rating, MAX(goals) AS goals,
                          MAX(assists) AS assists, MAX(mom) AS mom, MAX(red_cards) AS red_cards
                   FROM match_player_stats WHERE match_id = ? AND club_id = ?
                   GROUP BY player_name""",
                (m["match_id"], club_id),
            ):
                accumula_scarto(r["player_name"], r)
        print(f"  partite fuori stagione, non contate: {len(fuori)}")
    for m in matches:
        rows = fetch_all(
            cur,
            # Una sola riga per giocatore per partita. La ricostruzione del DB
            # del 06/08/2026 ha lasciato righe duplicate con ea_player_id
            # "recovered_*": senza questo GROUP BY quelle 10 partite contano
            # doppio in ogni statistica calcolata dalle partite. Con MIN(...)
            # SQLite restituisce le colonne della riga vincente, cioe' quella
            # originale (_pref = 0) quando esiste.
            """SELECT player_name, pos, archetype_id, goals, assists, rating,
                      shots, passes_made, pass_attempts, tackles_made,
                      tackle_attempts, saves, cleansheetsgk, cleansheetsdef,
                      red_cards, mom, seconds_played, goals_conceded,
                      MIN(CASE WHEN ea_player_id LIKE 'recovered\\_%' ESCAPE '\\'
                               THEN 1 ELSE 0 END) AS _pref
               FROM match_player_stats WHERE match_id = ? AND club_id = ?
               GROUP BY player_name
               ORDER BY rating DESC""",
            (m["match_id"], club_id),
        )
        for r in rows:
            r.pop("_pref", None)
        tenute = []
        for r in rows:
            if f"{m['match_id']}|{r['player_name']}" in righe_escluse:
                tolte += 1
                accumula_scarto(r["player_name"], r)
            elif voto_sentinella is not None and r["rating"] == voto_sentinella:
                tolte_voto += 1
                accumula_scarto(r["player_name"], r)
            else:
                tenute.append(r)
        match_players[m["match_id"]] = tenute

    if righe_escluse:
        # Conta le righe davvero rimosse, non le voci elencate: se una si riferisce a una
        # partita non archiviata o a un nome sbagliato non toglie nulla, ed e' bene vederlo.
        #
        # Le voci che puntano a partite di ALTRI titoli non sono errori e non entrano nel
        # conteggio: dopo il passaggio a FC 27 le esclusioni di FC 26 resterebbero tutte
        # spaiate, e l'avviso direbbe "0 su 3" per sempre. Un allarme che suona sempre
        # insegna a non guardarlo, che e' il contrario di quello che serve. Provato il
        # 25/08/2026 simulando il passaggio.
        di_altri = sum(1 for k in righe_escluse if k.split("|", 1)[0] not in id_partite)
        attese = len(righe_escluse) - di_altri
        if attese:
            print(f"  prestazioni escluse a mano: {tolte} su {attese} elencate"
                  + (f" (altre {di_altri} sono di titoli precedenti)" if di_altri else ""))
        elif di_altri:
            print(f"  esclusioni a mano: nessuna per questo titolo "
                  f"({di_altri} riguardano titoli precedenti)")
    if tolte_voto:
        print(f"  prestazioni senza voto (sentinella {voto_sentinella}): {tolte_voto}")

    # La correzione vera e propria: dal contatore EA di ciascun giocatore si tolgono
    # esattamente le partite appena scartate, e la media voto si ricalcola senza il loro
    # contributo. Gol/assist/MOTM/rossi delle righe scartate sono quasi sempre zero (chi
    # non ha giocato non segna), ma si sottraggono comunque per i casi in cui non lo sono
    # (il CPU al posto di un disconnesso puo' segnare). Riguarda solo le partite che
    # abbiamo in archivio: un buco di FC 26 mai archiviato resta scoperto come prima,
    # non e' un peggioramento rispetto a oggi.
    corretti = 0
    for r in roster:
        c = correzioni_carriera.get(r["player_name"])
        if not c or not c["partite"]:
            continue
        vecchie = r["games_played"] or 0
        nuove = max(0, vecchie - c["partite"])
        vecchia_media = r["rating_ave"] or 0.0
        if nuove > 0:
            r["rating_ave"] = round((vecchia_media * vecchie - c["voto_somma"]) / nuove, 2)
        r["games_played"] = nuove
        r["goals"]            = max(0, (r["goals"] or 0) - c["gol"])
        r["assists"]          = max(0, (r["assists"] or 0) - c["assist"])
        r["man_of_the_match"] = max(0, (r["man_of_the_match"] or 0) - c["mom"])
        r["red_cards"]        = max(0, (r["red_cards"] or 0) - c["rosso"])
        corretti += 1
    if corretti:
        print(f"  carriera corretta per {corretti} giocatori: le partite scartate (a mano o "
              f"per voto sentinella) non contano piu' nemmeno in PG e media voto")

    # Il bilancio che EA tiene per il club (la scheda in alto) conta anche le partite fuori
    # stagione: si tolgono, come per la carriera dei giocatori.
    if fuori and latest_club:
        latest_club = dict(latest_club)
        for campo, valore in (("games_played", lambda m: 1), ("wins", lambda m: m["win"] or 0),
                              ("losses", lambda m: m["loss"] or 0), ("ties", lambda m: m["tie"] or 0),
                              ("goals", lambda m: m["goals_for"] or 0),
                              ("goals_against", lambda m: m["goals_against"] or 0)):
            if latest_club.get(campo) is not None:
                latest_club[campo] = max(0, latest_club[campo] - sum(valore(m) for m in fuori))

    salute = calcola_salute_archivio(cur, club_id)
    data_identita = controlla_identita(cur, club_id)

    # La tabella puo' non esistere ancora: avversari.py la crea alla prima esecuzione.
    try:
        avversari = {
            str(r["club_id"]): dict(r)
            for r in cur.execute("SELECT * FROM opponent_clubs").fetchall()
        }
    except sqlite3.OperationalError:
        avversari = {}

    con.close()

    return {
        "club": dict(club_info),
        "latest": dict(latest_club),
        "history": history,
        "roster": roster,
        "memberHistory": member_history,
        "matches": matches,
        "matchPlayers": match_players,
        "saluteArchivio": salute,
        "avversari": avversari,
    }


def calcola_salute_archivio(cur, club_id):
    """Quante partite EA dice che il club ha giocato, contro quante ne abbiamo archiviate.

    EA espone il dettaglio per giocatore solo delle ultime 10 partite: se tra un
    aggiornamento e l'altro se ne giocano di piu', quelle in eccesso spariscono per
    sempre. Il contatore "gamesPlayed" invece e' cumulativo e non perde nulla, quindi
    la differenza tra i due dice esattamente quante partite sono andate perse.

    Il divario recente e' quello che conta: qualche partita mancante nelle ultime ore
    e' normale (EA pubblica i risultati con ore di ritardo), mentre un divario che
    resta anche dopo un giorno significa che le abbiamo perse davvero.
    """
    snaps = cur.execute(
        "SELECT fetched_at, games_played FROM club_stats_history "
        "WHERE club_id = ? AND games_played IS NOT NULL ORDER BY fetched_at",
        (club_id,),
    ).fetchall()
    totale_archiviate = cur.execute(
        "SELECT COUNT(*) FROM matches WHERE club_id = ?", (club_id,)
    ).fetchone()[0]
    vuoto = {
        "archiviate": totale_archiviate, "attese": None, "divario": None,
        "divarioRecente": None, "daQuando": None, "giocateEA": None,
    }
    if len(snaps) < 2:
        return vuoto

    primo, ultimo = snaps[0], snaps[-1]
    attese = (ultimo["games_played"] or 0) - (primo["games_played"] or 0)
    archiviate_dopo = cur.execute(
        "SELECT COUNT(*) FROM matches WHERE club_id = ? AND played_at >= ?",
        (club_id, primo["fetched_at"]),
    ).fetchone()[0]

    # Divario recente: ultime 48 ore, l'unico su cui si possa ancora intervenire.
    limite = cur.execute(
        "SELECT datetime(?, '-48 hours')", (ultimo["fetched_at"],)
    ).fetchone()[0]
    recenti = [r for r in snaps if r["fetched_at"] >= limite]
    divario_recente = None
    if len(recenti) >= 2:
        attese_rec = (recenti[-1]["games_played"] or 0) - (recenti[0]["games_played"] or 0)
        # Il confronto e' tra due grandezze che non scorrono allo stesso ritmo: il
        # contatore di EA sale quando EA PUBBLICA, played_at dice quando si e' GIOCATO,
        # e tra le due cose passano ore. Le partite giocate poco prima dell'inizio della
        # finestra ma contate poco dopo risultavano quindi mancanti pur essendo in
        # archivio: il 24/08/2026 ne segnalava quattro, tutte presenti.
        #
        # Si allarga percio' il bordo sinistro del solo lato archivio, di quanto misurato
        # come ritardo massimo di EA. Rende il controllo un filo piu' permissivo al
        # confine, il che e' molto meglio di un allarme che suona ogni notte: un allarme
        # che grida al lupo si impara a ignorarlo, e allora non serve piu' a niente.
        # Le perdite vere restano visibili nel divario storico, che non ha bordi.
        margine = cur.execute(
            "SELECT datetime(?, '-6 hours')", (recenti[0]["fetched_at"],)
        ).fetchone()[0]
        arch_rec = cur.execute(
            "SELECT COUNT(*) FROM matches WHERE club_id = ? AND played_at >= ?",
            (club_id, margine),
        ).fetchone()[0]
        divario_recente = max(0, attese_rec - arch_rec)

    return {
        "archiviate": totale_archiviate,
        "attese": attese,
        "archiviateDaPrimoSnapshot": archiviate_dopo,
        "divario": max(0, attese - archiviate_dopo),
        "divarioRecente": divario_recente,
        "daQuando": primo["fetched_at"],
        "giocateEA": ultimo["games_played"],
    }


# Soglia minima di partite giocate per comparire in rosa, classifiche, premi e Indice di
# Forza. 30 partite ha senso su un archivio maturo, com'era FC 26 (centinaia di partite a
# testa): esclude solo chi ha davvero un campione minuscolo.
MIN_GAMES = 30

# Eccezione per titolo, non per il progetto: dal passaggio a FC 27 (19/09/2026) quella
# stessa soglia di 30 avrebbe svuotato la rosa intera invece di filtrarla, perche' a inizio
# stagione nessuno ha piu' di 3-4 partite. Vale solo per FC 27, su richiesta di Peppe - FC 26
# (chiuso, centinaia di partite a testa) resta alla soglia di sempre, dove il numero ha
# ancora senso. Da togliere per FC 27 quando anche li' l'archivio avra' abbastanza partite
# perche' la soglia torni a fare quello per cui era nata.
# Dal 18/11/2026 la soglia di FC 27 e' 10 (scelta di Peppe): a stagione avviata i titolari
# hanno 50-280 partite, e con 0 un giocatore con 4 partite e il 75% di vittorie finiva in
# cima alla classifica delle percentuali, sopra tutti.
MIN_GAMES_PER_TITOLO = {"FC 27": 10}

MODELLO = QUI / "modello"


def carica_modello():
    """Rimette insieme la pagina dai quattro pezzi in modello/.

    Fino al 23/08/2026 il modello era una stringa di 3711 righe dentro questo file, con
    dentro 2903 righe di JavaScript. Il problema non era la lunghezza: dentro una stringa
    Python nessun editor sa che quello e' JavaScript, quindi un tag mai chiuso, una
    parentesi in piu' o un ${} sbagliato non venivano segnalati da niente. I tre bug
    trovati quel giorno erano tutti di quel tipo.

    Separandoli, pagina.js e' un file .js vero: l'editor lo controlla, node lo puo'
    leggere direttamente. Il risultato non cambia di un byte - index.html resta un unico
    file autonomo - e la separazione e' stata verificata confrontando gli hash prima e
    dopo lo spostamento.

    Il quarto pezzo, chart.umd.min.js, e' arrivato il 30/09/2026: prima era un <script
    src="..."> verso cdnjs.cloudflare.com, l'unica cosa nella pagina non autonoma per
    davvero. Bloccato dalla rete sia del sandbox cloud che della VM locale durante una
    verifica visiva, si e' scoperto per quella via - non perche' un utente vero non
    riuscisse ad aprire la pagina, li' cdnjs funziona. Vendorizzato scaricandolo da
    registry.npmjs.org (raggiungibile anche dove cdnjs non lo e') invece che da un altro
    CDN: stessa versione (4.4.0), stesso comportamento, e ora un aggiornamento di versione
    si fa aggiornando questo file, non aspettando che qualcuno se ne accorga.
    """
    pagina = (MODELLO / "pagina.html").read_text(encoding="utf-8")
    return (pagina
            .replace("__STILE__", ((MODELLO / "stile.css").read_text(encoding="utf-8") + "\n"
                                   + (MODELLO / "wrapped.css").read_text(encoding="utf-8"))
                     # Il font (Geist, sottoinsieme latino) sta nella pagina come data URI:
                     # un file solo, nessuna richiesta a terzi. Serve font-src data: nella CSP.
                     .replace("__FONT_GEIST__", base64.b64encode(
                         (MODELLO / "geist-sub.woff2").read_bytes()).decode("ascii")))
            # I Wrapped (22/12/2026) stanno in due file a parte, nello STESSO script della
            # pagina: usano le sue funzioni (gruppoGiocatore, CAPITANO...) e la CSP conta gli
            # script, quindi uno in piu' non serve. wrapped_dati.js fa i conti, wrapped.js
            # disegna le storie.
            .replace("__SCRIPT__", "\n".join((MODELLO / f).read_text(encoding="utf-8")
                                              for f in ("pagina.js", "wrapped_dati.js", "wrapped.js")))
            .replace("__CHARTJS__", (MODELLO / "chart.umd.min.js").read_text(encoding="utf-8")))


HTML_TEMPLATE = carica_modello()


def con_politica_di_sicurezza(pagina):
    """Aggiunge la Content-Security-Policy, calcolata sulla pagina appena montata.

    Seconda difesa dietro l'escape dei nomi (27/10/2026): se un giorno un nome sfuggisse e
    finisse nell'HTML come <img onerror=...>, il browser si rifiuterebbe di eseguirlo.
    GitHub Pages non permette di impostare gli header, quindi la politica va in un <meta>.

    La pagina non carica NIENTE dall'esterno: due <script> e uno <style>, tutti incorporati.
    Gli script ammessi sono esattamente quei due, riconosciuti dall'impronta SHA-256 del loro
    contenuto - che cambia a ogni pubblicazione, perche' i dati stanno dentro uno dei due:
    per questo l'impronta si calcola qui, a ogni generazione, e non si scrive a mano.
    Qualunque altro script, attributo onxxx o javascript: viene bloccato.

    Gli stili restano 'unsafe-inline': la pagina usa centinaia di attributi style, e uno
    stile iniettato non esegue codice. Immagini solo dalla pagina stessa, data: e blob: (la
    scheda da condividere si disegna su un canvas e si scarica come blob).
    """
    impronte = []
    for contenuto in re.findall(r"<script[^>]*>([\s\S]*?)</script>", pagina):
        # Il browser calcola l'impronta sul testo dopo il parsing HTML, che trasforma ogni
        # CRLF in LF: si fa lo stesso, cosi' l'impronta vale anche per una pagina scritta
        # su Windows.
        testo = contenuto.replace("\r\n", "\n").replace("\r", "\n")
        digest = hashlib.sha256(testo.encode("utf-8")).digest()
        impronte.append("'sha256-" + base64.b64encode(digest).decode("ascii") + "'")
    politica = "; ".join([
        "default-src 'none'",
        "script-src " + " ".join(impronte),
        "style-src 'unsafe-inline'",
        "img-src 'self' data: blob:",
        "font-src data:",
        # Il manifest per installare la pagina come app sul telefono (05/11/2026): senza,
        # default-src 'none' lo blocca e il telefono la salva come un segnalibro qualsiasi.
        "manifest-src 'self'",
        "base-uri 'none'",
        "form-action 'none'",
        "object-src 'none'",
    ])
    meta = (f'<meta http-equiv="Content-Security-Policy" content="{politica}">\n'
            '<meta name="referrer" content="no-referrer">\n')
    segnaposto = '<meta charset="UTF-8">\n'
    if segnaposto not in pagina:
        raise SystemExit("modello senza <meta charset>: non so dove mettere la CSP")
    return pagina.replace(segnaposto, segnaposto + meta, 1)


DEFAULT_ROLE_GROUPS = {
    "order": ["DIFENSORI", "CENTROCAMPISTI", "ESTERNI", "TREQUARTISTA", "ATTACCANTI", "PORTIERI"],
    "labels": {"DIFENSORI": "Difensori", "CENTROCAMPISTI": "Centrocampisti",
               "ESTERNI": "Esterni", "ATTACCANTI": "Attaccanti", "TREQUARTISTA": "Trequartista",
               "PORTIERI": "Portieri"},
    "macro": {"defender": "DIFENSORI", "midfielder": "CENTROCAMPISTI",
              "forward": "ATTACCANTI", "goalkeeper": "PORTIERI"},
    "players": {},
    "eaLabels": {},
    "exPlayers": [],
    "capitano": None,
    "exceptions": {},
}


def load_role_groups(script_dir=None):
    """Wrapper difensivo: roles.json e' scritto a mano, un refuso non deve fermare tutto."""
    try:
        return _load_role_groups(script_dir)
    except Exception as exc:  # noqa: BLE001 - qualsiasi errore qui e' preferibile a non pubblicare
        print(f"  attenzione: roles.json non interpretabile ({exc.__class__.__name__}: {exc}), "
              f"uso i ruoli EA come ripiego")
        return dict(DEFAULT_ROLE_GROUPS)


def _load_role_groups(script_dir=None):
    """Legge roles.json (mappa ruoli scritta a mano) accanto a questo script.

    EA espone solo quattro etichette e non distingue un COC da un CC, quindi il ruolo
    reale puo' arrivare solo da un file mantenuto a mano. Se il file manca o e' rotto la
    dashboard si genera comunque: le classifiche per ruolo ripiegano sull'etichetta EA.
    """
    base = Path(script_dir) if script_dir else Path(__file__).resolve().parent
    path = base / "roles.json"
    cfg = dict(DEFAULT_ROLE_GROUPS)
    if not path.exists():
        print(f"  attenzione: {path.name} non trovato, uso i ruoli EA come ripiego")
        return cfg
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except (ValueError, OSError) as exc:
        print(f"  attenzione: {path.name} illeggibile ({exc}), uso i ruoli EA come ripiego")
        return cfg
    cfg["order"] = raw.get("ordine") or cfg["order"]
    cfg["labels"] = raw.get("etichette") or cfg["labels"]
    cfg["macro"] = raw.get("macro_ea") or cfg["macro"]
    players = raw.get("giocatori") or {}
    valid = set(cfg["order"])
    macro_valide = set(cfg["macro"].keys())
    cleaned, etichette, ignored = {}, {}, []
    for name, valore in players.items():
        # Due forme accettate, cosi' il file resta leggibile anche a mano:
        #   "ilmille": "CENTROCAMPISTI"
        #   "Pesix_97": {"gruppo": "ATTACCANTI", "etichetta_ea": "midfielder"}
        if isinstance(valore, dict):
            group = valore.get("gruppo")
            et = valore.get("etichetta_ea")
        else:
            group, et = valore, None
        if group not in valid:
            ignored.append(f"{name}={group}")
            continue
        cleaned[name] = group
        if et:
            if et in macro_valide:
                etichette[name] = et
            else:
                ignored.append(f"{name}.etichetta_ea={et}")
    if ignored:
        print(f"  attenzione: gruppi non validi in {path.name}, ignorati: {', '.join(ignored)}")
    cfg["players"] = cleaned
    cfg["eaLabels"] = etichette
    cfg["exPlayers"] = [n for n in (raw.get("ex_giocatori") or []) if isinstance(n, str)]
    # Il capitano vale solo se e' in rosa: un nome scritto male non deve comparire da nessuna parte.
    cap = raw.get("capitano")
    cfg["capitano"] = cap if isinstance(cap, str) and cap in cleaned else None

    # Eccezioni per singola partita. Servono dove l'etichetta EA e' ambigua: EA scrive
    # "midfielder" sia per un COC sia per un CC, quindi per un giocatore schierato COC di
    # solito non c'e' modo di distinguere le partite in cui ha davvero fatto il centrocampista.
    # Qui si elencano a mano, una riga per partita.
    exceptions = {}
    for item in raw.get("eccezioni_partita") or []:
        try:
            mid = str(item["match_id"]); who = item["giocatore"]; grp = item["gruppo"]
        except (KeyError, TypeError):
            print(f"  attenzione: eccezione malformata in {path.name}, ignorata: {item!r}")
            continue
        if grp not in valid:
            print(f"  attenzione: gruppo non valido nell'eccezione {who}@{mid}, ignorata: {grp}")
            continue
        exceptions[f"{mid}|{who}"] = grp
    cfg["exceptions"] = exceptions
    if exceptions:
        print(f"  eccezioni di ruolo per partita caricate: {len(exceptions)}")

    # Prestazioni da non conteggiare affatto. Diverse dalle eccezioni: quelle correggono il
    # reparto, queste dicono che la riga non appartiene alla persona (CPU al controllo dopo
    # una disconnessione, tipicamente). La riga viene tolta dai dati prima che finiscano
    # nella pagina, quindi non serve pubblicare la lista.
    esclusioni = set()
    for item in raw.get("esclusioni_partita") or []:
        try:
            mid = str(item["match_id"]); who = item["giocatore"]
        except (KeyError, TypeError):
            print(f"  attenzione: esclusione malformata in {path.name}, ignorata: {item!r}")
            continue
        esclusioni.add(f"{mid}|{who}")
    cfg["excludedRows"] = sorted(esclusioni)

    # Il voto sentinella si legge da qui invece di essere scritto nel codice: se un domani
    # EA cambiasse il valore, o se si volesse spegnere la regola, basta questo file.
    # Assente o nullo = nessun filtro automatico, che e' il ripiego prudente: meglio
    # pubblicare una riga in piu' che nasconderne una vera senza accorgersene.
    cfg["offSeason"] = ruoli_mod.periodi_fuori_stagione(raw)

    voto = raw.get("voto_sentinella")
    try:
        cfg["sentinelRating"] = float(voto) if voto is not None else None
    except (TypeError, ValueError):
        print(f"  attenzione: voto_sentinella non numerico in {path.name}, ignorato: {voto!r}")
        cfg["sentinelRating"] = None
    return cfg


def elenco_serate(matches):
    """Le partite raggruppate in serate di gioco, dalla più recente.

    Il raggruppamento sta qui e non nel JavaScript perché la regola dello stacco - oltre
    tre ore di pausa comincia un'altra serata - è la stessa che usano serata.py e la
    marcatura delle serate da confermare. Averla in due posti significa vederla cambiare
    in uno solo. La pagina riceve solo gli elenchi di match_id e ricostruisce il resto
    con i dati che ha già.
    """
    try:
        import ruoli as _r
        from datetime import datetime, timedelta
        quando = {}
        for m in matches:
            if not m.get("played_at"):
                continue
            quando[_r.ora_italiana(m["played_at"])] = (m["match_id"], m["played_at"])
        gruppi = _r.serate(sorted(quando))
        cfg = _r.carica()
        out = []
        for g in gruppi:
            chiave = _r.chiave_serata(quando[g[0]][1])
            # La serata appartiene alla SERA in cui e' cominciata, non alla data di
            # calendario. Senza questo, la notte fra il 22 e il 23 e quella fra il 23 e il
            # 24 finivano entrambe etichettate "23/08": una comincia poco dopo mezzanotte,
            # l'altra poco prima, e per il calendario iniziano lo stesso giorno. Per chi ha
            # giocato sono due serate diverse, e chiamarle allo stesso modo confondeva.
            #
            # Sei ore di scarto: una sessione che comincia prima delle 06:00 appartiene
            # alla sera precedente. Restano insieme solo i doppioni veri, come il 18/08
            # quando si e' giocato sia il pomeriggio sia la notte.
            sera = g[0] - timedelta(hours=6)
            notte = g[0].hour < 6
            out.append({
                "chiave": chiave,
                "giorno": f"{sera:%d/%m}",
                "notte": notte,
                "giornoInizio": f"{g[0]:%d/%m}",
                "giornoFine": f"{g[-1]:%d/%m}",
                "inizio": f"{g[0]:%H:%M}",
                "fine": f"{g[-1]:%H:%M}",
                "daConfermare": _r.da_chiedere(cfg, chiave, len(g)),
                "matchIds": [quando[t][0] for t in g],
            })
        # La prima serata dell'archivio quasi certamente non e' intera: le partite
        # precedenti non sono mai state catturate, perche' EA ne espone solo dieci alla
        # volta e l'archivio e' cominciato a raccolta gia' avviata. Dichiararlo evita di
        # far passare un frammento per una sessione completa.
        if out:
            out[0]["inizioIncerto"] = True
        out.reverse()
        return out
    except Exception as exc:  # noqa: BLE001 - una sezione in meno, non una pagina rotta
        print(f"  attenzione: elenco serate non costruito ({exc.__class__.__name__}: {exc})")
        return []


def serate_da_confermare(matches):
    """Le serate di gioco per cui nessuno ha ancora confermato i ruoli.

    Le partite giocate fuori ruolo non lasciano traccia nei dati (verificato il
    22/08/2026: tiri, contrasti e passaggi coincidono con quelli delle partite normali),
    quindi la classificazione di una serata resta un'ipotesi finche' qualcuno non la
    conferma. Segnalarlo sulla pagina evita che l'ipotesi si travesta da certezza:
    se una mattina nessuno risponde, i numeri restano visibilmente provvisori.
    """
    try:
        import ruoli as _r
        from datetime import datetime, timedelta
        # da_chiedere() tratta insieme le serate verificate e quelle chiuse senza verifica
        # - su entrambe non c'e' piu' niente da chiedere - ma riapre quelle cresciute dopo
        # la chiusura, perche' EA pubblica in ritardo e le partite arrivate dopo non le ha
        # guardate nessuno.
        cfg = _r.carica()
        coppie = sorted((_r.ora_italiana(m["played_at"]), m["played_at"])
                        for m in matches if m.get("played_at"))
        utc_di = dict(coppie)
        quando = [c[0] for c in coppie]
        aperte = []
        for gruppo in _r.serate(quando):
            if not _r.da_chiedere(cfg, _r.chiave_serata(utc_di[gruppo[0]]), len(gruppo)):
                continue
            aperte.append({"giorno": f"{gruppo[0]:%d/%m %H:%M}", "partite": len(gruppo)})
        return aperte
    except Exception as exc:  # noqa: BLE001 - un avviso mancante non deve fermare la pagina
        print(f"  attenzione: serate non calcolate ({exc.__class__.__name__})")
        return []


def carica_traguardi(titolo):
    """I traguardi storici del club (traguardi.json), solo quelli del titolo della pagina.

    Scritti a mano e congelati come il pagellone: gli eroi di una promozione sono quelli di
    QUELLE partite, e non devono cambiare con le partite che arrivano dopo. Un file assente
    o illeggibile toglie i traguardi, non la pagina.
    """
    path = QUI / "traguardi.json"
    if not path.exists():
        return []
    try:
        tutti = json.loads(path.read_text(encoding="utf-8")).get("traguardi") or []
    except (json.JSONDecodeError, OSError, AttributeError) as exc:
        print(f"  attenzione: traguardi.json non leggibile, traguardi omessi ({exc})")
        return []
    return [t for t in tutti if isinstance(t, dict) and t.get("titolo") == titolo]


def carica_pagellone_fc26():
    """Il pagellone di fine stagione FC26: una fotografia scritta a mano il 15/09/2026,
    non una vista sul database.

    Volutamente NON si ricalcola a ogni giro: dal 18/09/2026 club.json passa a FC 27, e i
    contatori di carriera dei giocatori (member_stats_history) ripartirebbero a mescolare
    numeri di titoli diversi sotto lo stesso player_name. Il file resta congelato per
    sempre sulla pagina FC26 - vedi carica_pagellone_fc26() e la sua chiamata in
    genera_pagina(), che la aggancia solo quando club["titolo"] == "FC 26".
    """
    path = QUI / "pagellone_fc26.json"
    if not path.exists():
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError) as exc:
        print(f"  attenzione: pagellone_fc26.json non leggibile, sezione omessa ({exc})")
        return None


def carica_pagellone_2026(titolo):
    """Le pagelle ironiche di Capodanno (pagellone_2026.json), congelate alla serata del
    31/12/2026 come il pagellone di FC 26. Solo sulla pagina del titolo che il file dichiara."""
    path = QUI / "pagellone_2026.json"
    if not path.exists():
        return None
    try:
        p = json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError) as exc:
        print(f"  attenzione: pagellone_2026.json non leggibile, sezione omessa ({exc})")
        return None
    return p if isinstance(p, dict) and p.get("titolo") == titolo else None


# ---- La carriera nel club, titolo per titolo (29/10/2026) ----
# Chiesta da Peppe: per ognuno di chi e' nel club oggi, quanto ha fatto in ogni titolo e il
# totale. Le cifre sono quelle della rosa di ciascun titolo, gia' pulite: la lettura con piu'
# partite (vedi sopra, l'azzeramento del 18/09/2026) e senza le partite scartate. Il totale
# lo fa la pagina, cosi' come le medie: una media voto o una percentuale non si sommano.
CAMPI_CARRIERA = ("games_played", "goals", "assists", "rating_ave", "man_of_the_match",
                  "red_cards", "win_rate", "passes_made", "pass_success_rate",
                  "tackles_made", "tackle_success_rate", "shot_success_rate",
                  "clean_sheets_def")


def carriera_nel_club(titoli, dati_per_titolo):
    """`titoli` come li da' elenco_titoli() (l'attivo per primo, poi dal piu' recente);
    `dati_per_titolo` le rispettive build_data(). Restituisce i titoli in ordine di tempo e,
    per chi e' nella rosa del titolo attivo, le cifre di ogni titolo in cui ha giocato."""
    ordine = list(range(len(titoli) - 1, 0, -1)) + [0]   # dal piu' vecchio all'attivo
    membri = [r["player_name"] for r in dati_per_titolo[0]["roster"]]
    giocatori = {}
    for nome in membri:
        per = {}
        for i in ordine:
            r = next((x for x in dati_per_titolo[i]["roster"] if x["player_name"] == nome), None)
            if r and (r.get("games_played") or 0) > 0:
                per[titoli[i]["titolo"]] = {k: r.get(k) for k in CAMPI_CARRIERA}
        giocatori[nome] = per
    return {"titoli": [titoli[i]["titolo"] for i in ordine], "giocatori": giocatori}


def squadra_per_titolo(titoli, dati_per_titolo):
    """La carriera della SQUADRA, titolo per titolo, dal piu' vecchio all'attivo: la stessa
    tabella che la scheda di un giocatore mostra per lui, rifatta sulle partite archiviate.
    Va calcolata qui perche' una pagina contiene solo le partite del suo titolo.

    Tiri e passaggi sono quelli dei giocatori veri (EA non conta la CPU); i gol sono quelli
    della partita, CPU e autogol compresi. Vedi README, «Dati squadra»."""
    righe = []
    for i in list(range(len(titoli) - 1, 0, -1)) + [0]:
        d = dati_per_titolo[i]
        partite = d["matches"]
        if not partite:
            continue
        voti, tiri, pf, pt = [], 0, 0, 0
        for m in partite:
            for r in d["matchPlayers"].get(m["match_id"], []):
                if r.get("rating"):
                    voti.append(r["rating"])
                tiri += r.get("shots") or 0
                pf += r.get("passes_made") or 0
                pt += r.get("pass_attempts") or 0
        gf = sum(m["goals_for"] for m in partite)
        righe.append({
            "titolo": titoli[i]["titolo"],
            "partite": len(partite),
            "vinte": sum(1 for m in partite if m["win"]),
            "pari": sum(1 for m in partite if m["tie"]),
            "perse": sum(1 for m in partite if not m["win"] and not m["tie"]),
            "gol_fatti": gf,
            "gol_subiti": sum(m["goals_against"] for m in partite),
            "tiri": tiri,
            "passaggi_riusciti": pf,
            "passaggi_tentati": pt,
            "media_voto": round(sum(voti) / len(voti), 2) if voti else None,
        })
    return righe


def genera_pagina(club, titoli, corrente_file, db_path, out_path, data=None, carriera=None):
    """Costruisce la pagina di UN titolo (quello in `club`) e la scrive in `out_path`.

    Stessa funzione per il titolo attivo e per ognuno di quelli archiviati: e' il motivo
    per cui tutte le sezioni restano identiche fra un titolo e l'altro. Non c'e' un
    controllo a parte che lo garantisce - lo garantisce il fatto che il codice che le
    produce e' letteralmente lo stesso.
    """
    ruoli = load_role_groups()
    if data is None:
        data = build_data(db_path, club_id=club["club_id"],
                          esclusi=ruoli.get("exPlayers"),
                          righe_escluse=ruoli.get("excludedRows"),
                          voto_sentinella=ruoli.get("sentinelRating"),
                          fuori_stagione=ruoli.get("offSeason"))
    # La stessa carriera su ogni pagina: la scheda di un giocatore la mostra anche
    # dall'archivio di un titolo vecchio.
    data["carriera"] = carriera or {"titoli": [], "giocatori": {}}
    # Le liste di esclusione hanno gia' fatto il loro lavoro qui sopra: non vengono
    # pubblicate nella pagina, cosi' chi ha lasciato il club non compare da nessuna
    # parte nel file, nemmeno tra i dati grezzi, e le righe non valide sono gia' sparite.
    data["roleGroups"] = {k: v for k, v in ruoli.items()
                          if k not in ("exPlayers", "excludedRows", "sentinelRating", "offSeason")}
    # I periodi fuori stagione, in chiaro: la pagina li usa per il record dello skill rating,
    # che e' un numero di EA e non si puo' togliere partita per partita (02/12/2026).
    data["fuoriStagione"] = [
        {"dal": dal.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
         "al": al.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ") if al else None}
        for dal, al in (ruoli.get("offSeason") or [])]
    data["serateAperte"] = serate_da_confermare(data["matches"])
    data["serate"] = elenco_serate(data["matches"])
    data["titolo"] = club.get("titolo") or ""
    # Il pagellone resta legato al titolo, non al file: compare sia sulla pagina attiva sia
    # su quella archiviata di FC26, perche' entrambe passano di qui con lo stesso titolo -
    # e mai su un titolo diverso, FC27 compreso.
    if data["titolo"] == "FC 26":
        data["pagelloneFC26"] = carica_pagellone_fc26()
    data["pagellone2026"] = carica_pagellone_2026(data["titolo"])
    data["traguardi"] = carica_traguardi(data["titolo"])
    # Vero per ogni pagina tranne quella del titolo attivo (sempre il primo di `titoli`,
    # per come lo costruisce elenco_titoli()). Serve a "Salute dell'archivio": quel
    # riquadro racconta se l'automazione sta tenendo il passo ADESSO, e su un titolo
    # chiuso l'automazione non lo tocca piu' - dirlo con lo stesso riquadro di un titolo
    # vivo lascerebbe per sempre in pagina un "se non arriva entro il prossimo
    # aggiornamento e' persa" su un aggiornamento che non arrivera' mai piu'.
    data["titoloChiuso"] = corrente_file != titoli[0]["file"]
    # Il nome viene dal database, dove lo scrive il primo scaricamento riuscito. Al
    # passaggio a un titolo nuovo pero' quella riga non esiste ancora: provato il
    # 25/08/2026 simulando il 18 settembre, la pagina usciva intestata "Club" e con
    # "Club — Club Dashboard" nel titolo della scheda. Il ripiego sta quindi in club.json,
    # che il nome lo conosce prima di qualsiasi scaricamento.
    club_name = (data["club"].get("name") or club.get("nome") or "Club").title()
    # La piattaforma viene da club.json, non da raw/club_search.json. Quel file e' una
    # fotografia presa a mano del club di FC 26: al passaggio a un titolo nuovo avrebbe
    # continuato a dichiarare la piattaforma di quello vecchio, contraddicendo la regola
    # per cui club.json e' l'unico file da toccare. La piattaforma la conosciamo gia': e'
    # il parametro che passiamo a ogni chiamata.
    platform = etichetta_piattaforma(club.get("piattaforma")
                                     or data["club"].get("platform"))
    updated_at = data["history"][-1]["fetched_at"] if data["history"] else "-"
    min_games = MIN_GAMES_PER_TITOLO.get(data["titolo"], MIN_GAMES)

    # I dati finiscono dentro un <script>: un nome che contenesse "</script>" chiuderebbe il
    # blocco a meta' e il resto verrebbe letto come HTML. Ogni "<" diventa \u003c, che per
    # JSON e JavaScript e' lo stesso carattere ma per il parser HTML non apre niente. Il nome
    # del club va invece dritto nell'HTML (titolo, intestazione), quindi si fa l'escape HTML.
    # Trovati il 27/10/2026, vedi "Sicurezza" nel README.
    dati_js = json.dumps(data, ensure_ascii=False).replace("<", "\\u003c")
    pagina_html = (
        HTML_TEMPLATE
        .replace("__CLUB_NAME__", html.escape(club_name))
        .replace("__PLATFORM__", html.escape(str(platform)))
        .replace("__UPDATED_AT__", str(updated_at))
        .replace("__MIN_GAMES__", str(min_games))
        .replace("__SELETTORE_TITOLI__", selettore_titoli_html(titoli, corrente_file))
        # Icona e manifest per installare la pagina sul telefono (05/11/2026) stanno nella
        # radice del sito: una pagina in archivio/ li raggiunge risalendo.
        .replace("__RADICE__", href_relativo(corrente_file, "x")[:-1])
        .replace("__DATA_JSON__", dati_js)
    )

    pagina_html = con_politica_di_sicurezza(pagina_html)

    out_path = Path(out_path)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(pagina_html, encoding="utf-8")
    print(f"Dashboard generata: {out_path}")
    print(f"  club: {club_name} ({club['club_id']}, {club.get('titolo') or 'titolo non indicato'}) | snapshot storico: {len(data['history'])} | roster: {len(data['roster'])} | partite: {len(data['matches'])}")

    sa = data.get("saluteArchivio") or {}
    if sa.get("attese") is not None:
        print(f"  salute archivio: {sa['archiviateDaPrimoSnapshot']}/{sa['attese']} partite archiviate "
              f"dal {sa['daQuando'][:10]} (divario storico {sa['divario']})")
        if sa.get("divarioRecente"):
            print(f"  ATTENZIONE: {sa['divarioRecente']} partite delle ultime 48 ore non sono in archivio. "
                  f"Se il numero non scende entro il prossimo giro, EA le ha contate ma non le pubblica "
                  f"(o sono uscite dalle ultime 10).")
    return data


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--db", default="lentoni.db")
    ap.add_argument("--out", default="dashboard.html")
    ap.add_argument("--club-json", default=None,
                    help="club.json da usare al posto di quello accanto allo script "
                         "(serve a isolare i test dal club.json vero del repository)")
    args = ap.parse_args()

    club = carica_club(club_json_path=args.club_json)
    titoli = elenco_titoli(club)

    # I dati di ogni titolo si costruiscono una volta sola: servono sia alla sua pagina sia
    # alla carriera, che li mette insieme e finisce su tutte le pagine.
    ruoli = load_role_groups()
    dati = [build_data(args.db, club_id=t["club_id"],
                       esclusi=ruoli.get("exPlayers"),
                       righe_escluse=ruoli.get("excludedRows"),
                       voto_sentinella=ruoli.get("sentinelRating"),
                       fuori_stagione=ruoli.get("offSeason")) for t in titoli]
    carriera = carriera_nel_club(titoli, dati)
    carriera["squadra"] = squadra_per_titolo(titoli, dati)

    # Il titolo attivo va sempre nel file chiesto con --out (di norma index.html): e'
    # l'unico comportamento che il resto del progetto conosce e su cui gira il pubblicato.
    genera_pagina(titoli[0], titoli, titoli[0]["file"], args.db, args.out,
                  data=dati[0], carriera=carriera)

    # Ogni titolo archiviato accanto, nella stessa cartella di --out. Se non ce n'e'
    # ancora nessuno (caso di oggi, prima del 18/09/2026) questo giro non fa nulla:
    # elenco_titoli() restituisce solo l'attivo e il ciclo e' vuoto.
    cartella = Path(args.out).resolve().parent
    for i, t in enumerate(titoli[1:], start=1):
        genera_pagina(t, titoli, t["file"], args.db, cartella / t["file"],
                      data=dati[i], carriera=carriera)


if __name__ == "__main__":
    main()
