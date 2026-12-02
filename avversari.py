#!/usr/bin/env python3
"""I dati dei club affrontati, per sapere contro chi si e' giocato davvero.

I dati della singola partita contengono nome e id dell'avversario, ma non il suo
livello: senza quello "abbiamo perso 1-3" non distingue una sconfitta contro una
squadra molto piu' forte da una contro una piu' debole.

Dal 02/12/2026 questo script non fa piu' nessuna richiesta in rete. Fino ad allora
interrogava proclubstracker per ogni avversario; il gestore ha risposto che non ammette
richieste automatiche alla sua API, ed EA non risponde ai server di GitHub. Ora gli
avversari li legge il raccoglitore sul telefono di Peppe, direttamente da EA, e arrivano
nello stesso file delle partite (chiave `avversari`: la risposta di EA a
clubs/overallStats per un club, piu' `name` e `letto_il`). Qui si archiviano soltanto.
La data di lettura e' quella del telefono, non quella dell'arrivo: e' l'istante in cui
quel numero era vero (vedi test_avversari.js, «noi e loro letti nello stesso momento»).

Usa solo la libreria standard.
"""

import argparse
import json
import sqlite3
from datetime import datetime, timezone

SCHEMA = """
CREATE TABLE IF NOT EXISTS opponent_clubs (
    club_id       INTEGER PRIMARY KEY,
    name          TEXT,
    skill_rating  INTEGER,
    games_played  INTEGER,
    wins          INTEGER,
    losses        INTEGER,
    ties          INTEGER,
    best_division TEXT,
    fetched_at    TEXT NOT NULL
)
"""


def intero(v, default=None):
    try:
        return int(str(v).strip())
    except (TypeError, ValueError):
        return default


def leggi_avversari(percorso):
    """Gli avversari contenuti nel file arrivato; lista vuota se non ce ne sono."""
    try:
        with open(percorso, encoding="utf-8") as f:
            voci = json.load(f).get("avversari") or []
    except (OSError, ValueError, AttributeError):
        return []
    return [v for v in voci if isinstance(v, dict) and intero(v.get("clubId")) is not None]


def archivia(cur, voci):
    """Scrive o aggiorna un club per voce. Restituisce quanti ne ha scritti.

    Una lettura piu' vecchia di quella gia' in archivio non la sovrascrive: il tasto e il
    telefono possono mandare lo stesso club in ordine sparso.
    """
    scritti = 0
    for o in voci:
        quando = o.get("letto_il") or datetime.now(timezone.utc).isoformat()
        cur.execute(
            """INSERT INTO opponent_clubs
                 (club_id, name, skill_rating, games_played, wins, losses, ties,
                  best_division, fetched_at)
               VALUES (?,?,?,?,?,?,?,?,?)
               ON CONFLICT(club_id) DO UPDATE SET
                 name=excluded.name, skill_rating=excluded.skill_rating,
                 games_played=excluded.games_played, wins=excluded.wins,
                 losses=excluded.losses, ties=excluded.ties,
                 best_division=excluded.best_division, fetched_at=excluded.fetched_at
               WHERE julianday(excluded.fetched_at) >= julianday(opponent_clubs.fetched_at)""",
            (
                intero(o.get("clubId")),
                o.get("name"),
                intero(o.get("skillRating")),
                intero(o.get("gamesPlayed")),
                intero(o.get("wins")),
                intero(o.get("losses")),
                intero(o.get("ties")),
                o.get("bestDivision"),
                quando,
            ),
        )
        scritti += cur.rowcount
    return scritti


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--db", default="lentoni.db")
    ap.add_argument("--da-file", required=True,
                    help="il file arrivato dal telefono o dal tasto (arrivi/club.json)")
    args = ap.parse_args(argv)

    voci = leggi_avversari(args.da_file)
    con = sqlite3.connect(args.db)
    cur = con.cursor()
    cur.execute(SCHEMA)
    scritti = archivia(cur, voci)
    con.commit()
    totale = cur.execute("SELECT COUNT(*) FROM opponent_clubs").fetchone()[0]
    con.close()
    print(f"Avversari: {len(voci)} nel file, {scritti} archiviati | totale in archivio: {totale}")


if __name__ == "__main__":
    main()
