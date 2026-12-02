#!/usr/bin/env python3
"""Le partite mandate dal tasto, come riserva quando la fonte non risponde al ciclo.

Perche' esiste (30/11/2026). Dal 29/11 proclubstracker respinge quasi tutte le richieste
che arrivano dai server di GitHub (403, `x-vercel-mitigated: deny`), mentre dal browser di
una persona la pagina del club si legge normalmente. Il tasto e' un segnalibro: Peppe lo
preme sulla pagina del club, il browser scarica la stessa risposta che scaricherebbe
giro.sh e la pagina `ricevitore.html` la salva nel repository come `arrivi/club.json`.
Vedi README, «Il tasto».

Questo script decide se quel file si puo' usare al posto della fonte, e se si' lo copia
dove giro.sh si aspetta la risposta della fonte. Il resto della pipeline non cambia.

Uso (e' cosi' che lo chiama giro.sh):
    tasto.py <file arrivato> <destinazione> <club_id> <piattaforma>

Esce 0 se il file e' buono e copiato (e stampa quando e' stato salvato), 1 se non c'e' o
non va usato, con il motivo. Un file del club sbagliato non si usa mai: e' il guasto
tipico di questo progetto, due cose non confrontabili mescolate senza che nulla lo dica.
"""

import json
import shutil
import sys

CHIAVI = ("overallStats", "memberStats", "clubInfoData", "matches")


def controlla(dati, club_id, piattaforma):
    """None se il contenuto si puo' usare, altrimenti il motivo per cui no."""
    if not isinstance(dati, dict):
        return "non e' un oggetto JSON"
    mancanti = [k for k in CHIAVI if k not in dati]
    if mancanti:
        return f"mancano {', '.join(mancanti)}"
    if str(dati.get("clubId")) != str(club_id):
        return f"e' del club {dati.get('clubId')}, non di {club_id}"
    if str(dati.get("platform")) != str(piattaforma):
        return f"e' della piattaforma {dati.get('platform')}, non di {piattaforma}"
    partite = dati.get("matches")
    if not isinstance(partite, dict) or not isinstance(partite.get("league"), list):
        return "le partite non hanno la forma attesa"
    if not isinstance(dati.get("clubInfoData"), dict) or str(club_id) not in dati["clubInfoData"]:
        return "mancano i dati del club"
    return None


def main(argv):
    if len(argv) != 5:
        print(__doc__.split("Uso")[1], file=sys.stderr)
        return 2
    origine, destinazione, club_id, piattaforma = argv[1:]
    try:
        with open(origine, encoding="utf-8") as f:
            dati = json.load(f)
    except FileNotFoundError:
        print("  nessuna partita dal tasto")
        return 1
    except (OSError, ValueError) as e:
        print(f"  file del tasto illeggibile: {e}")
        return 1
    motivo = controlla(dati, club_id, piattaforma)
    if motivo:
        print(f"  file del tasto scartato: {motivo}")
        return 1
    shutil.copyfile(origine, destinazione)
    print(f"  partite dal {dati.get('fonte') or 'tasto'}, salvate alle {dati.get('salvato_il', '?')}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
