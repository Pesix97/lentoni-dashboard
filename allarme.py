#!/usr/bin/env python3
"""L'avviso sul telefono quando l'automazione e' in guasto: una segnalazione su GitHub.

Perche' esiste (27/11/2026). Il battito segnava il guasto giusto - fonte irraggiungibile,
113 giri di fila dal 26/11 - ma a leggerlo erano due controlli programmati su claude.ai
che il guasto l'hanno visto ma non avevano lo strumento per mandare la notifica. Peppe se n'e'
accorto da solo, guardando la fonte. Un allarme che dipende da un servizio
esterno muto e' lo stesso guasto silenzioso che il battito era nato per scoprire.

Cosi' l'avviso parte da chi vede il guasto: il workflow stesso apre una segnalazione
(issue) sul repository, che menziona Peppe, e l'app GitHub la manda come notifica. Quando
il guasto rientra la segnalazione si chiude da sola con un commento, che arriva anch'esso.
Una sola segnalazione aperta alla volta: niente raffiche, una per guasto.

Due chiamanti, una sola decisione:
  - giro.sh, dopo ogni battito: vede fonte caduta e pipeline rotta;
  - sentinella.yml, un'esecuzione a parte ogni ora: vede anche il CICLO FERMO, che giro.sh
    non puo' vedere perche' quando il ciclo e' fermo giro.sh non gira.

Uso:
    allarme.py <stato.json>      # decide e apre/chiude; serve GITHUB_TOKEN e GITHUB_REPOSITORY
    allarme.py <stato.json> --prova   # stampa solo la decisione, nessuna chiamata
Non esce mai con errore: un avviso che non parte non deve fermare l'archiviazione.
"""

import json
import os
import sys
import urllib.request
from datetime import datetime, timezone

# Da quanto deve durare un guasto prima di avvisare. Un giro fallito da solo e' rumore: la
# fonte e' un progetto amatoriale e ogni tanto non risponde per un giro. Il tetto vero e'
# EA, che tiene le ultime 10 partite: una ogni 19 minuti, quindi dopo ~190 minuti di gioco
# senza archiviare se ne perdono. A 60 minuti restano piu' di due ore per rimediare.
# I legami fra queste soglie, il ciclo e la sentinella sono scritti come test
# (TestAllarme in test_pipeline.py).
GUASTO_MINUTI = 60
# Oltre questo senza giri il ciclo e' fermo. E' la stessa soglia delle `interruzioni` del
# battito (BUCO_MINUTI): un giro ogni 20 minuti, e un cambio di esecuzione fra due cicli
# puo' lasciare un vuoto normale di mezz'ora.
FERMO_MINUTI = 90
# Le ultime dieci partite di EA, una ogni 19 minuti.
PARTITE_PERSE_DOPO_MINUTI = 10 * 19

# Spento il 02/12/2026 su decisione di Peppe: dal 29/11 la fonte rifiuta quasi tutti i giri
# da GitHub e le partite arrivano dal tasto, che preme lui; un avviso «fonte irraggiungibile»
# suonerebbe ogni sera per una cosa che sa gia'. Con SPENTO a True non si legge il battito e non
# si chiama GitHub, da nessuno dei due chiamanti. Per riaccenderlo basta False.
SPENTO = True

ETICHETTA = "allarme-automazione"
DESTINATARIO = "Pesix97"


def _ora(t):
    try:
        return datetime.strptime(t, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
    except (TypeError, ValueError):
        return None


def guasti(stato, adesso):
    """Le frasi dei guasti in corso da abbastanza tempo per avvisare; lista vuota se niente."""
    fuori = []
    giro = _ora(stato.get("ultimo_giro"))
    if giro is None:
        return ["il battito non ha un ultimo giro leggibile"]
    fermo = (adesso - giro).total_seconds() / 60
    if fermo >= FERMO_MINUTI:
        fuori.append(f"il ciclo non gira da {round(fermo)} minuti (ultimo giro {stato['ultimo_giro']} UTC)")
    if stato.get("fonte") != "ok":
        ok = _ora(stato.get("ultimo_successo_fonte"))
        if ok is not None and (adesso - ok).total_seconds() / 60 >= GUASTO_MINUTI:
            fuori.append(f"la fonte non risponde da {round((adesso - ok).total_seconds() / 60)} minuti "
                         f"({stato.get('fallimenti_di_fila')} giri di fila, ultima risposta "
                         f"{stato['ultimo_successo_fonte']} UTC)")
    if stato.get("problema"):
        g = stato.get("ultimo_guasto") or {}
        da = _ora(g.get("da")) if stato.get("guasto_in_corso") else None
        if da is not None and (adesso - da).total_seconds() / 60 >= GUASTO_MINUTI:
            fuori.append(f"la pipeline e' rotta da {round((adesso - da).total_seconds() / 60)} minuti: "
                         f"{stato['problema']}")
    return fuori


def decidi(stato, adesso, aperta):
    """("apri", titolo, testo) | ("chiudi", testo) | None. `aperta`: c'e' gia' una segnalazione."""
    g = guasti(stato, adesso)
    if g and not aperta:
        titolo = "Automazione Lentoni: " + g[0].split(" (")[0].split(":")[0]
        testo = (f"@{DESTINATARIO} l'automazione della dashboard e' in guasto.\n\n"
                 + "\n".join(f"- {x}" for x in g)
                 + f"\n\nLe partite si perdono dopo circa {PARTITE_PERSE_DOPO_MINUTI} minuti di gioco "
                   "senza archiviare. Rimedio immediato per il ciclo fermo: Actions -> Run workflow. "
                   "Per la fonte: provare la richiesta da un PC (vedi README, «Irraggiungibile non vuol "
                   "dire sempre caduta»).\n\nSi chiude da sola quando il guasto rientra.")
        return ("apri", titolo, testo)
    if not g and aperta:
        return ("chiudi", f"Rientrato: ultimo giro {stato.get('ultimo_giro')} UTC, fonte "
                          f"{stato.get('fonte')}, {stato.get('partite')} partite in archivio.")
    return None


def _api(metodo, percorso, corpo=None):
    req = urllib.request.Request(
        "https://api.github.com/repos/" + os.environ["GITHUB_REPOSITORY"] + percorso,
        data=json.dumps(corpo).encode() if corpo is not None else None, method=metodo,
        headers={"Authorization": "Bearer " + os.environ["GITHUB_TOKEN"],
                 "Accept": "application/vnd.github+json", "User-Agent": "lentoni-allarme"})
    with urllib.request.urlopen(req, timeout=6) as r:
        return json.loads(r.read() or b"null")


def main(argv):
    if len(argv) < 2:
        print("uso: allarme.py <stato.json> [--prova]", file=sys.stderr)
        return 0
    if SPENTO:
        print("  allarme spento (02/12/2026, vedi SPENTO in allarme.py)")
        return 0
    try:
        stato = json.load(open(argv[1], encoding="utf-8"))
        adesso = datetime.now(timezone.utc)
        if "--prova" in argv:
            print(decidi(stato, adesso, aperta=False) or "nessun guasto da avvisare")
            return 0
        aperte = _api("GET", f"/issues?state=open&labels={ETICHETTA}") or []
        azione = decidi(stato, adesso, aperta=bool(aperte))
        if azione and azione[0] == "apri":
            n = _api("POST", "/issues", {"title": azione[1], "body": azione[2], "labels": [ETICHETTA]})
            print(f"  ALLARME: aperta la segnalazione #{n.get('number')}")
        elif azione and azione[0] == "chiudi":
            for i in aperte:
                _api("POST", f"/issues/{i['number']}/comments", {"body": azione[1]})
                _api("PATCH", f"/issues/{i['number']}", {"state": "closed"})
                print(f"  allarme rientrato: chiusa la segnalazione #{i['number']}")
    except Exception as e:  # mai bloccare il giro
        print(f"  allarme non controllato (non bloccante): {type(e).__name__}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
