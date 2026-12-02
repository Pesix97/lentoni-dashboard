#!/usr/bin/env python3
"""controllo_dati.py - i numeri della pagina tornano con il database?

Gira nel ciclo (giro.sh) dopo la generazione e PRIMA della pubblicazione. Rilegge
lentoni.db con SQL semplice, senza passare da generate_dashboard.py, e lo confronta con i
dati incorporati nella pagina (`const DATA = ...`). Se qualcosa non torna, la pagina non si
pubblica: resta online quella di prima e le partite entrano comunque nel database.

Cosa controlla, e perche' proprio queste cose (misurate sui dati veri il 04/11/2026: tutte
senza eccezioni oggi, altrimenti non sarebbero un controllo ma un falso allarme fisso):

  1. le partite mostrate sono ESATTAMENTE quelle del club nel database, con gli stessi gol e
     lo stesso esito - non una in piu', non una in meno (e' il guasto "club sbagliato" o
     "titolo mescolato");
  2. in ogni partita vittoria/pareggio/sconfitta sono coerenti con i gol (lo dice il
     database, indipendentemente dalla pagina);
  3. i contatori in alto (V/P/S, partite, gol, skill rating) sono quelli dell'ultimo
     scaricamento nel database, e V+P+S fa le partite giocate;
  4. l'ultimo punto del grafico e' lo skill rating di oggi;
  5. gol e assist della rosa sono quelli della lettura con PIU' PARTITE di ogni giocatore,
     la stessa regola della pagina (non per un titolo chiuso, la cui rosa e' fotografata a
     un'altra data);
  6. nessun valore impossibile nelle prestazioni: voto fuori da 0-10, passaggi riusciti piu'
     dei tentati, contrasti vinti piu' dei tentati, gol o assist negativi.

Cosa NON controlla, apposta: che i gol dei giocatori sommino ai gol della squadra. Misurato:
29 partite su 212 non tornano, e non e' un errore nostro (autogol, giocatori che escono
dall'elenco di EA). Un controllo che suona sempre non protegge da niente.

Non verifica nemmeno che EA abbia detto il vero: confronta la pagina con il database, non il
database con EA. Per quello c'e' il confronto col contatore di carriera (saluteArchivio).

Uscita: 0 tutto torna; 1 qualcosa non torna (elenco su stdout); 2 il controllo stesso non e'
riuscito a girare (file mancante, formato inatteso) - giro.sh lo tratta come NON bloccante,
perche' una rete di sicurezza che ferma l'archiviazione quando si rompe lei fa piu' danni di
quello che deve intercettare.
"""
import argparse
import json
import sqlite3
import sys
from datetime import datetime, timezone
from pathlib import Path

MAX_ELENCO = 12   # righe di dettaglio per controllo: il resto si riassume con un conteggio


def leggi_dati(percorso):
    with open(percorso, encoding="utf-8") as f:
        testo = f.read()
    inizio = testo.index("const DATA = ") + len("const DATA = ")
    return json.loads(testo[inizio:testo.index(";\n", inizio)])


def periodi_fuori_stagione(percorso=None):
    """I periodi «fuori stagione» di roles.json (02/12/2026) come stringhe UTC nel formato di
    `played_at`, cosi' il confronto si fa in SQL. Letti qui, non da ruoli.py: il controllo
    deve restare indipendente dalla regola che controlla. Voci malformate ignorate, come fa
    la pagina."""
    p = Path(percorso) if percorso else Path(__file__).resolve().parent / "roles.json"
    try:
        voci = json.loads(p.read_text(encoding="utf-8")).get("fuori_stagione") or []
    except (OSError, ValueError):
        return []

    def iso(v):
        t = datetime.fromisoformat(v.replace("Z", "+00:00"))
        if t.tzinfo is None:
            raise ValueError
        return t.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S+00:00")
    periodi = []
    for v in voci:
        try:
            periodi.append((iso(v["dal"]), iso(v["al"]) if v.get("al") else None))
        except (KeyError, TypeError, ValueError, AttributeError):
            continue
    return periodi


def controlla(db, dati, periodi=None):
    """Ritorna la lista dei problemi, ciascuno una riga leggibile. Lista vuota = tutto torna."""
    problemi = []
    if periodi is None:
        periodi = periodi_fuori_stagione()
    # Le partite di campionato fuori stagione non stanno nella pagina, e i contatori della
    # pagina sono il dato EA meno quelle partite (README, «Partite fuori stagione»).
    filtro = " OR ".join("(played_at >= ?" + (" AND played_at < ?)" if al else ")")
                         for _, al in periodi) or "0"
    argomenti = [x for dal, al in periodi for x in ((dal, al) if al else (dal,))]
    fuori = {str(r[0]) for r in db.execute(
        f"SELECT match_id FROM matches WHERE match_type='leagueMatch' AND ({filtro})", argomenti)}

    def segnala(titolo, voci):
        if not voci:
            return
        extra = f" (+{len(voci) - MAX_ELENCO} altri)" if len(voci) > MAX_ELENCO else ""
        problemi.append(f"{titolo}: {len(voci)}{extra}\n" +
                        "\n".join("    " + v for v in voci[:MAX_ELENCO]))

    club_id = (dati.get("club") or {}).get("club_id")
    if club_id is None:
        raise ValueError("la pagina non dice di quale club e'")

    # 1. le partite mostrate sono quelle del database
    nel_db = {str(r["match_id"]): r for r in db.execute(
        "SELECT match_id, goals_for, goals_against, win, loss, tie FROM matches WHERE club_id=?",
        (club_id,))}
    tutte_nel_db = nel_db   # il punto 2 guarda anche le partite fuori stagione
    nel_db = {k: r for k, r in nel_db.items() if k not in fuori}
    in_pagina = {str(m["match_id"]): m for m in dati.get("matches", [])}
    segnala("partite nella pagina ma non nel database del club",
            [f"{k}" for k in in_pagina if k not in nel_db])
    segnala("partite del club nel database ma non nella pagina",
            [f"{k}" for k in nel_db if k not in in_pagina])
    diverse = []
    for k, r in nel_db.items():
        m = in_pagina.get(k)
        if m is None:
            continue
        a = (r["goals_for"], r["goals_against"], int(r["win"]), int(r["loss"]), int(r["tie"]))
        b = (m["goals_for"], m["goals_against"], int(bool(m["win"])), int(bool(m["loss"])),
             int(bool(m["tie"])))
        if a != b:
            diverse.append(f"{k}: database gf/gs/V/S/P {a}, pagina {b}")
    segnala("partite con gol o esito diversi fra pagina e database", diverse)

    # 2. esito coerente con i gol, letto dal solo database
    incoerenti = []
    for k, r in tutte_nel_db.items():
        gf, gs = r["goals_for"], r["goals_against"]
        atteso = (int(gf > gs), int(gf < gs), int(gf == gs))
        if (int(r["win"]), int(r["loss"]), int(r["tie"])) != atteso:
            incoerenti.append(f"{k}: {gf}-{gs} ma V/S/P = {r['win']}/{r['loss']}/{r['tie']}")
    segnala("partite il cui esito non torna con i gol (database)", incoerenti)

    # 3. contatori in alto = ultimo scaricamento
    ultimo = db.execute(
        "SELECT * FROM club_stats_history WHERE club_id=? ORDER BY fetched_at DESC LIMIT 1",
        (club_id,)).fetchone()
    latest = dati.get("latest") or {}
    if ultimo is not None:
        campi = ("wins", "losses", "ties", "games_played", "goals", "goals_against", "skill_rating")
        atteso = {c: ultimo[c] for c in campi}
        if fuori:
            segnaposti = ",".join("?" * len(fuori))
            t = db.execute(
                f"SELECT COUNT(*), SUM(win), SUM(loss), SUM(tie), SUM(goals_for), SUM(goals_against) "
                f"FROM matches WHERE club_id=? AND match_id IN ({segnaposti})",
                (club_id, *fuori)).fetchone()
            for c, v in zip(("games_played", "wins", "losses", "ties", "goals", "goals_against"), t):
                if atteso[c] is not None:
                    atteso[c] = max(0, atteso[c] - (v or 0))
        segnala("contatori in alto diversi dall'ultimo scaricamento",
                [f"{c}: database {atteso[c]}"
                 + (f" (EA {ultimo[c]}, meno le partite fuori stagione)" if atteso[c] != ultimo[c] else "")
                 + f", pagina {latest.get(c)}"
                 for c in campi if atteso[c] != latest.get(c)])
        if ultimo["wins"] + ultimo["losses"] + ultimo["ties"] != ultimo["games_played"]:
            problemi.append(
                f"V+P+S non fa le partite giocate nell'ultimo scaricamento: "
                f"{ultimo['wins']}+{ultimo['ties']}+{ultimo['losses']} contro {ultimo['games_played']}")
        # 4. ultimo punto del grafico
        storia = dati.get("history") or []
        if storia and storia[-1].get("skill_rating") != ultimo["skill_rating"]:
            problemi.append(f"l'ultimo punto del grafico e' {storia[-1].get('skill_rating')}, "
                            f"lo skill rating di oggi e' {ultimo['skill_rating']}")

    # 5. gol e assist della rosa = ultimo scaricamento dei giocatori
    # Non per un titolo chiuso: la sua rosa e' fotografata a un'altra data (e con i totali di
    # carriera di allora), non nell'ultimo scaricamento del club. Misurato il 04/11/2026 su
    # archivio/fc-26.html: 25 differenze, tutte legittime. Un controllo che li segnala suona
    # sempre, quindi per i titoli chiusi non si applica.
    #
    # La lettura giusta di ogni giocatore e' quella con PIU' PARTITE (a parita' la piu'
    # recente), non l'ultima: EA ogni tanto restituisce valori vecchi, e una carriera puo'
    # solo crescere (README, "Carriera nel club"). E' la regola della pagina dal 29/10/2026;
    # fino al 07/11/2026 qui c'era l'ultima lettura, e la notte della Divisione 1 il controllo
    # ha fermato due volte la pagina, alle 22:58 e alle 00:44 UTC, esattamente nei due giri
    # in cui EA aveva restituito numeri vecchi (Ironman-6-6 a 71 partite quando l'archivio ne
    # contava gia' 74). La pagina era giusta, il controllo seguiva un'altra regola. La SQL
    # resta scritta qui, non presa dal generatore: il controllo deve restare indipendente.
    ultimo_giro = None if dati.get("titoloChiuso") else db.execute(
        "SELECT MAX(fetched_at) FROM member_stats_history WHERE club_id=?", (club_id,)).fetchone()[0]
    if ultimo_giro:
        ref = {r["player_name"]: r for r in db.execute(
            "SELECT player_name, goals, assists FROM ("
            "  SELECT player_name, goals, assists, ROW_NUMBER() OVER ("
            "    PARTITION BY player_name ORDER BY games_played DESC, fetched_at DESC) AS posto"
            "  FROM member_stats_history WHERE club_id=?"
            ") WHERE posto = 1", (club_id,))}
        # Gol e assist delle partite fuori stagione si tolgono dalla lettura di EA.
        tolti = {}
        if fuori:
            for r in db.execute(
                    f"SELECT player_name, SUM(g), SUM(a) FROM ("
                    f"  SELECT match_id, player_name, MAX(goals) AS g, MAX(assists) AS a"
                    f"  FROM match_player_stats WHERE club_id=? AND match_id IN ({','.join('?' * len(fuori))})"
                    f"  GROUP BY match_id, player_name) GROUP BY player_name", (club_id, *fuori)):
                tolti[r[0]] = (r[1] or 0, r[2] or 0)
        errori = []
        for r in dati.get("roster", []):
            n = r["player_name"]
            if n in ref and n in tolti:
                ref[n] = {"goals": max(0, (ref[n]["goals"] or 0) - tolti[n][0]),
                          "assists": max(0, (ref[n]["assists"] or 0) - tolti[n][1])}
            if n not in ref:
                errori.append(f"{n}: in rosa nella pagina ma assente dalle letture dei giocatori")
            elif (ref[n]["goals"], ref[n]["assists"]) != (r["goals"], r["assists"]):
                errori.append(f"{n}: gol/assist database {ref[n]['goals']}/{ref[n]['assists']}, "
                              f"pagina {r['goals']}/{r['assists']}")
        segnala("rosa: gol o assist diversi dalla lettura con piu' partite", errori)

    # 6. valori impossibili nelle prestazioni mostrate
    assurdi = []
    for mid, righe in (dati.get("matchPlayers") or {}).items():
        for p in righe:
            nome = f"{mid} {p.get('player_name')}"
            v = p.get("rating")
            if v is not None and not (0 <= v <= 10):
                assurdi.append(f"{nome}: voto {v}")
            if (p.get("passes_made") or 0) > (p.get("pass_attempts") or 0):
                assurdi.append(f"{nome}: passaggi riusciti {p.get('passes_made')} > tentati {p.get('pass_attempts')}")
            if (p.get("tackles_made") or 0) > (p.get("tackle_attempts") or 0):
                assurdi.append(f"{nome}: contrasti vinti {p.get('tackles_made')} > tentati {p.get('tackle_attempts')}")
            if (p.get("goals") or 0) < 0 or (p.get("assists") or 0) < 0:
                assurdi.append(f"{nome}: gol/assist negativi")
    segnala("prestazioni con valori impossibili", assurdi)
    return problemi


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--db", default="lentoni.db")
    ap.add_argument("--html", default="index.html")
    a = ap.parse_args(argv)
    try:
        dati = leggi_dati(a.html)
        db = sqlite3.connect(f"file:{a.db}?mode=ro", uri=True)
        db.row_factory = sqlite3.Row
        problemi = controlla(db, dati)
    except Exception as e:          # il controllo non e' riuscito: non e' un verdetto
        print(f"  controllo dei dati non eseguibile: {type(e).__name__}: {e}")
        return 2
    if problemi:
        print(f"  {a.html}: i numeri non tornano con il database")
        for p in problemi:
            print("  - " + p)
        return 1
    print(f"  {a.html}: i numeri tornano con il database")
    return 0


if __name__ == "__main__":
    sys.exit(main())
