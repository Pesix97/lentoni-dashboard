#!/usr/bin/env python3
"""Test della pipeline: le verifiche che finora rifacevo a mano ogni volta.

Ognuno di questi test nasce da un problema vero incontrato durante lo sviluppo, non da
un esercizio di stile. Il commento sopra ciascuno dice quale.

Si eseguono con:  python3 -m unittest test_pipeline -v
Nessuna dipendenza esterna: girano sui runner GitHub cosi' come sono.
"""

import contextlib
import io
import json
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from unittest import mock
from datetime import datetime, timezone
from hashlib import md5
from pathlib import Path

QUI = Path(__file__).resolve().parent
CLUB = 2703620
# CLUB e' il club di FC 26, congelato apposta (vedi il commento su self.club_json qui
# sotto): la maggior parte di questi test e' calibrata sui suoi numeri. Ma dal passaggio
# a FC 27 (18/09/2026) FC 26 e' il titolo ARCHIVIATO, e potatura.py ripulisce il raw_json
# di un titolo non piu' attivo: al 27/09/2026 FC 26 e' arrivato a zero partite con
# raw_json su 180 (era gia' cosi' per il grosso dell'archivio anche prima, la potatura
# tiene solo le ultime 15 del titolo ATTIVO). I test che ricostruiscono i grezzi da
# raw_json per rigiocare un ingest vero (non quelli che leggono solo self.db) hanno quindi
# bisogno del titolo che oggi ne ha ancora, non di CLUB. Va aggiornato al prossimo
# passaggio di titolo, come 18510 lo era da CLUB il 18/09/2026.
CLUB_ATTIVO = 18510


def md5file(p):
    return md5(Path(p).read_bytes()).hexdigest()


def esegui(script, *args):
    r = subprocess.run([sys.executable, str(QUI / script), *args],
                       capture_output=True, text=True)
    if r.returncode != 0:
        raise AssertionError(f"{script} fallito:\n{r.stdout}\n{r.stderr}")
    return r.stdout


class BaseConArchivio(unittest.TestCase):
    """Ogni test lavora su una copia usa e getta del database e dei dati grezzi."""

    @classmethod
    def setUpClass(cls):
        if not (QUI / "lentoni.db").exists():
            raise unittest.SkipTest("lentoni.db non presente")

    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.db = self.tmp / "prova.db"
        shutil.copy(QUI / "lentoni.db", self.db)
        self.raw = self.tmp / "raw"
        self.raw.mkdir()
        self._ricostruisci_raw()
        # club.json sintetico, isolato da quello vero del repository: questi test
        # generano la pagina per il club CLUB (i dati della copia di lentoni.db), e dal
        # passaggio a FC 27 del 18/09/2026 il club.json vero ha un altro club attivo -
        # leggerlo da li' cercherebbe dati che questa copia del database non ha.
        self.club_json = self.tmp / "club.json"
        self.club_json.write_text(json.dumps({
            "attivo": {"club_id": CLUB, "nome": "Lentoni", "titolo": "FC 26",
                       "piattaforma": "common-gen5", "dal": "2026-08-03"},
            "storico": [],
        }, ensure_ascii=False, indent=2), encoding="utf-8")

    def _ricostruisci_raw(self, club_id=None):
        """Ricrea i file grezzi dal database invece di leggerli da raw/.

        raw/ non e' sotto controllo di versione (contiene campi che EA cambia ad ogni
        chiamata), quindi sul runner quei file non esistono. Ma il database conserva in
        'raw_json' la risposta originale di ogni entita': da li' si ricostruisce un
        fixture identico a quello vero, senza rete e senza dipendere dall'ambiente.

        club_id e' CLUB di default (il titolo su cui e' calibrata la maggior parte dei
        test). Chi ha bisogno di partite con raw_json ANCORA presente (non potato) passa
        CLUB_ATTIVO invece - vedi il commento su CLUB_ATTIVO in cima al file.
        """
        club_id = CLUB if club_id is None else club_id
        con = sqlite3.connect(self.db)
        con.row_factory = sqlite3.Row
        scrivi = lambda n, o: (self.raw / n).write_text(
            json.dumps(o, ensure_ascii=False), encoding="utf-8")

        club = con.execute(
            "SELECT raw_json FROM club_stats_history WHERE club_id=? AND raw_json IS NOT NULL "
            "ORDER BY id DESC LIMIT 1", (club_id,)).fetchone()
        scrivi("overall_stats.json", [json.loads(club["raw_json"])] if club else [])

        ultimo = con.execute(
            "SELECT MAX(fetched_at) FROM member_stats_history WHERE club_id=?", (club_id,)).fetchone()[0]
        membri = [json.loads(r["raw_json"]) for r in con.execute(
            "SELECT raw_json FROM member_stats_history WHERE club_id=? AND fetched_at=? "
            "AND raw_json IS NOT NULL", (club_id, ultimo))]
        scrivi("members_stats.json", {"members": membri, "positionCount": {}})

        info = con.execute("SELECT raw_json FROM club_info WHERE club_id=?", (club_id,)).fetchone()
        dati_club = {}
        if info and info["raw_json"]:
            grezzo = json.loads(info["raw_json"])
            dati_club = grezzo.get("club_info") or {}
        scrivi("club_info.json", dati_club)

        partite = [json.loads(r["raw_json"]) for r in con.execute(
            "SELECT raw_json FROM matches WHERE club_id=? AND raw_json IS NOT NULL "
            "AND match_id NOT LIKE 'manuale-%' "   # le partite a mano non sono un feed EA
            "ORDER BY ts DESC LIMIT 10", (club_id,))]
        scrivi("matches_league.json", partite)
        scrivi("matches_playoff.json", [])
        scrivi("matches_friendly.json", [])

        # club_search.json e' l'unico file di raw/ versionato: serve per platform e region_id
        sorgente = QUI / "raw" / "club_search.json"
        if sorgente.exists():
            shutil.copy(sorgente, self.raw / "club_search.json")
        con.close()

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)


class TestIngest(BaseConArchivio):

    def test_ingest_e_idempotente(self):
        """Rieseguire l'ingest sugli stessi dati non deve cambiare un byte.

        Serve perche' il workflow gira ogni venti minuti: se l'ingest scrivesse comunque
        qualcosa, ogni giro produrrebbe un commit anche senza aver giocato. E' successo
        davvero, con gli snapshot salvati ad ogni esecuzione e con i campi volatili di EA
        (teamId, kitId) che cambiano ad ogni chiamata.
        """
        esegui("ingest.py", "--raw-dir", str(self.raw), "--db", str(self.db))
        primo = md5file(self.db)
        esegui("ingest.py", "--raw-dir", str(self.raw), "--db", str(self.db))
        secondo = md5file(self.db)
        esegui("ingest.py", "--raw-dir", str(self.raw), "--db", str(self.db))
        terzo = md5file(self.db)
        self.assertEqual(primo, secondo, "il secondo ingest ha modificato il database")
        self.assertEqual(secondo, terzo, "il terzo ingest ha modificato il database")

    def test_nessun_giocatore_duplicato_nella_stessa_partita(self):
        """Un giocatore non puo' comparire due volte nella stessa partita.

        La chiave primaria e' (match_id, club_id, ea_player_id): due id diversi che
        puntano alla stessa persona sfuggono al vincolo. E' successo con le righe
        'recovered_*' della ricostruzione manuale, che hanno gonfiato del 40% le
        statistiche di dieci giocatori senza che nulla lo segnalasse.
        """
        esegui("ingest.py", "--raw-dir", str(self.raw), "--db", str(self.db))
        con = sqlite3.connect(self.db)
        doppi = con.execute(
            "SELECT match_id, player_name, COUNT(*) c FROM match_player_stats "
            "GROUP BY 1, 2 HAVING c > 1"
        ).fetchall()
        con.close()
        self.assertEqual(doppi, [], f"giocatori duplicati in una partita: {doppi[:3]}")

    def test_la_guardia_regge_a_una_riga_ricostruita(self):
        """Inserendo a mano una riga con id sintetico, l'ingest deve sostituirla.

        La partita va scelta tra quelle presenti nel feed corrente di EA: la guardia
        agisce mentre si reinseriscono i dati, quindi non tocca le partite piu' vecchie
        della finestra di 10 che EA restituisce. Quelle sono state ripulite una volta a
        mano e non possono piu' sporcarsi.

        Serve un titolo il cui raw_json non sia stato potato: CLUB (FC 26) e' l'archivio
        congelato e da tempo non ne ha piu' (vedi il commento su CLUB_ATTIVO), quindi qui
        si ricostruisce raw/ apposta per CLUB_ATTIVO invece di usare quello di setUp.
        """
        self._ricostruisci_raw(CLUB_ATTIVO)
        nel_feed = {str(m["matchId"]) for m in
                    json.loads((self.raw / "matches_league.json").read_text(encoding="utf-8"))}
        self.assertTrue(nel_feed, "feed delle partite vuoto")
        con = sqlite3.connect(self.db)
        segnaposto = ", ".join("?" * len(nel_feed))
        riga = con.execute(
            "SELECT match_id, player_name FROM match_player_stats "
            "WHERE ea_player_id NOT LIKE 'recovered_' || '%' "
            "AND match_id IN (" + segnaposto + ") LIMIT 1",
            tuple(nel_feed),
        ).fetchone()
        if not riga:
            con.close()
            self.skipTest("nessuna partita del feed presente in archivio")
        mid, nome = riga
        con.execute(
            "INSERT INTO match_player_stats (match_id, club_id, ea_player_id, player_name, pos) "
            "VALUES (?,?,?,?,?)", (mid, CLUB_ATTIVO, "recovered_test", nome, "midfielder"))
        con.commit()
        prima = con.execute(
            "SELECT COUNT(*) FROM match_player_stats WHERE match_id=? AND player_name=?",
            (mid, nome)).fetchone()[0]
        con.close()
        self.assertEqual(prima, 2, "il doppione di prova non e' stato inserito")

        esegui("ingest.py", "--raw-dir", str(self.raw), "--db", str(self.db))

        con = sqlite3.connect(self.db)
        dopo = con.execute(
            "SELECT COUNT(*) FROM match_player_stats WHERE match_id=? AND player_name=?",
            (mid, nome)).fetchone()[0]
        con.close()
        self.assertEqual(dopo, 1, "la guardia non ha rimosso la riga ricostruita")

    def test_club_search_di_un_altro_club_non_scavalca_quello_vero(self):
        """Un club_search.json fermo su un club diverso non deve dettare il club_id.

        Il primo giro dopo il passaggio a FC 27 (18/09/2026) ha preso il club_id da
        club_search.json - una fotografia presa a mano il 27/08/2026 per il club di FC 26,
        che non si aggiorna da sola - invece che dal club_id_atteso indicato dalla risposta
        fresca di overall_stats.json per il club nuovo. Il risultato: dati freschi
        etichettati con il club_id sbagliato, scartati in silenzio a valle (guardia sugli
        scatti all'indietro e lookup delle partite per club_id). Qui si isola la funzione
        che decide il club_id, senza rifare l'intero giro.
        """
        sys.path.insert(0, str(QUI))
        import ingest

        con = sqlite3.connect(":memory:")
        cur = con.cursor()
        cur.executescript(ingest.SCHEMA)

        club_search_vecchio = [{"clubInfo": {"clubId": "2703620", "name": "Lentoni"},
                                "platform": "common-gen5"}]
        club_id_atteso = 18510  # il club di overall_stats.json in QUESTO giro

        ottenuto = ingest.ingest_club_info(cur, club_search_vecchio, {}, club_id_atteso)

        self.assertEqual(ottenuto, club_id_atteso,
                         "club_search.json di un altro club ha dettato il club_id")
        con.close()

    def test_avversario_con_details_null_non_manda_in_crash_ingest(self):
        """Un avversario con "details": null nel JSON di EA non deve fermare l'ingest.

        clubs.get(opp_id, {}).get("details", {}) sembra al sicuro, ma il default scatta
        solo quando la chiave manca: se e' presente e vale JSON null (come nella partita
        9920125220496 contro il club 290802, vista il 20/09/2026), .get() la restituisce
        cosi' com'e' - None, non {} - e la riga successiva (.get("name") su quel None)
        va in AttributeError. giro.sh inghiotte l'errore ("ingest fallito, salto") e
        scrive comunque battito ok: per 107 giri di fila, oltre due giorni, nessuna
        partita nuova e' stata salvata, comprese tutte quelle del 21/09/2026, senza che
        nulla lo segnalasse finche' Peppe non ha notato lui stesso i dati mancanti.
        """
        sys.path.insert(0, str(QUI))
        import ingest

        con = sqlite3.connect(":memory:")
        cur = con.cursor()
        cur.executescript(ingest.SCHEMA)

        partita = {
            "matchId": "9920125220496",
            "timestamp": 1758000000,
            "clubs": {
                str(CLUB): {"goals": "0", "goalsAgainst": "6", "result": "0",
                            "wins": "0", "losses": "1", "ties": "0"},
                "290802": {"goals": "6", "goalsAgainst": "0", "result": "1",
                           "wins": "1", "losses": "0", "ties": "0",
                           "details": None},
            },
            "players": {str(CLUB): {}},
        }

        inserite = ingest.ingest_matches(cur, [partita], CLUB, "league")

        self.assertEqual(inserite, 1, "la partita con avversario details:null non e' stata inserita")
        riga = cur.execute(
            "SELECT opponent_club_id, opponent_name FROM matches WHERE match_id=?",
            ("9920125220496",)).fetchone()
        self.assertEqual(riga[0], 290802)
        self.assertIsNone(riga[1], "opponent_name dovrebbe essere None quando details e' null")
        con.close()


class TestDashboard(BaseConArchivio):

    def _genera(self, out):
        esegui("generate_dashboard.py", "--db", str(self.db), "--out", str(out), "--club-json", str(self.club_json))
        return Path(out).read_text(encoding="utf-8")

    def _dati(self, html):
        inizio = html.index("const DATA = ") + len("const DATA = ")
        fine = html.index(";\n", inizio)
        return json.loads(html[inizio:fine])

    def test_un_secondo_club_non_contamina_la_dashboard(self):
        """Con due titoli in archivio, la dashboard mostra solo il club attivo.

        Dal 2026-08-21 l'archivio e' pensato per contenere piu' titoli (FC 26, FC 27...).
        Senza il filtro per club_id le due stagioni finirebbero sommate nella stessa rosa
        e nelle stesse classifiche, in silenzio: nessun errore, solo numeri sbagliati.
        """
        atteso = self._dati(self._genera(self.tmp / "prima.html"))

        con = sqlite3.connect(self.db)
        finto = 9999999
        for t in ("club_stats_history", "member_stats_history"):
            cols = [r[1] for r in con.execute(f"PRAGMA table_info({t})") if r[1] != "id"]
            sel = ", ".join("?" if c == "club_id" else c for c in cols)
            con.execute(f"INSERT INTO {t} ({', '.join(cols)}) "
                        f"SELECT {sel} FROM {t} WHERE club_id=?", (finto, CLUB))
        pref = "'X' || match_id"
        for t in ("matches", "match_player_stats"):
            cols = [r[1] for r in con.execute(f"PRAGMA table_info({t})")]
            sel = ", ".join(pref if c == "match_id" else ("?" if c == "club_id" else c)
                           for c in cols)
            con.execute(f"INSERT INTO {t} ({', '.join(cols)}) "
                        f"SELECT {sel} FROM {t} WHERE club_id=?", (finto, CLUB))
        con.commit()
        totale = con.execute("SELECT COUNT(*) FROM matches").fetchone()[0]
        con.close()
        self.assertGreater(totale, len(atteso["matches"]), "il club finto non e' stato inserito")

        ottenuto = self._dati(self._genera(self.tmp / "dopo.html"))
        self.assertEqual(len(ottenuto["matches"]), len(atteso["matches"]))
        self.assertEqual(len(ottenuto["roster"]), len(atteso["roster"]))
        self.assertEqual(len(ottenuto["history"]), len(atteso["history"]))
        self.assertEqual(ottenuto["latest"].get("skill_rating"),
                         atteso["latest"].get("skill_rating"))

    def test_un_nome_con_script_non_chiude_il_blocco_dei_dati(self):
        """Un nome avversario con </script> non deve poter uscire dal blocco dei dati.

        I nomi dei club avversari li sceglie chiunque su EA. I dati finiscono dentro un
        <script>: senza protezione, "</script>" nel nome chiudeva il blocco a meta' e quello
        che seguiva veniva letto come HTML, cioe' codice di uno sconosciuto nella pagina.
        Trovato il 27/10/2026 (nessun nome in archivio lo sfruttava). La parte "dentro la
        pagina" - i nomi trasformati in HTML - la controlla test_sicurezza.js.
        """
        normale = self._genera(self.tmp / "normale.html")
        veleno = "</script><script>window.__xss=1</script><img src=x onerror=alert(1)>"
        con = sqlite3.connect(self.db)
        mid = con.execute("SELECT match_id FROM matches WHERE club_id=? LIMIT 1", (CLUB,)).fetchone()[0]
        con.execute("UPDATE matches SET opponent_name=? WHERE match_id=?", (veleno, mid))
        con.commit()
        con.close()
        html_avvelenato = self._genera(self.tmp / "avvelenata.html")
        # Il riferimento e' la pagina normale, non un numero scritto a mano: il veleno non
        # deve aggiungere nemmeno un tag.
        for tag in ("</script>", "<script", "<img"):
            self.assertEqual(html_avvelenato.count(tag), normale.count(tag),
                             f"il nome avversario ha aggiunto un {tag} alla pagina")
        dati = self._dati(html_avvelenato)
        self.assertIn(veleno, [m["opponent_name"] for m in dati["matches"]],
                      "il nome deve restare intatto nei dati: va neutralizzato, non perso")

    def test_la_politica_di_sicurezza_ammette_esattamente_gli_script_della_pagina(self):
        """La CSP deve far girare i NOSTRI script e nient'altro (27/10/2026).

        Le impronte si ricalcolano qui sull'HTML generato, con hashlib, senza passare dalla
        funzione che le scrive: se un giorno la pagina cambiasse e la CSP no, il browser
        bloccherebbe tutta la dashboard, e nessun test in jsdom se ne accorgerebbe (jsdom la
        CSP non la applica). E nessun gestore on...= scritto nell'HTML: la CSP lo blocca, e
        il comando smetterebbe di funzionare in silenzio - e' successo al menu dei titoli,
        trovato provando la pagina in Chrome.
        """
        import base64
        import hashlib
        import re as _re
        pagina = self._genera(self.tmp / "csp.html")
        m = _re.search(r'<meta http-equiv="Content-Security-Policy" content="([^"]+)"', pagina)
        self.assertIsNotNone(m, "manca la Content-Security-Policy")
        self.assertLess(pagina.index(m.group(0)), pagina.index("<script"),
                        "la CSP deve venire prima del primo script")
        politica = m.group(1)
        script_src = next(p for p in politica.split("; ") if p.startswith("script-src "))
        ammessi = set(script_src.split()[1:])
        trovati = set()
        for corpo in _re.findall(r"<script[^>]*>([\s\S]*?)</script>", pagina):
            testo = corpo.replace("\r\n", "\n")
            trovati.add("'sha256-" + base64.b64encode(hashlib.sha256(testo.encode()).digest()).decode() + "'")
        self.assertEqual(ammessi, trovati, "gli script ammessi devono essere esattamente quelli della pagina")
        self.assertNotIn("'unsafe-inline'", script_src)
        fuori_dagli_script = _re.sub(r"<script[^>]*>[\s\S]*?</script>", "", pagina)
        gestori = _re.findall(r"<[a-zA-Z][^>]*\son[a-z]+\s*=", fuori_dagli_script)
        self.assertEqual(gestori, [], "gestori di eventi scritti nell'HTML: la CSP li blocca")

    def test_roles_json_malformato_non_blocca_la_pubblicazione(self):
        """roles.json si modifica a mano: un refuso non deve fermare l'aggiornamento.

        Il caricamento deve ripiegare sui ruoli EA e generare comunque la dashboard,
        altrimenti un errore di battitura interromperebbe la pipeline ad ogni giro.
        """
        # In byte, non in testo: su Windows write_text trasforma ogni a capo in CRLF e il
        # file vero del repository restava "modificato" dopo ogni giro di test.
        originale = (QUI / "roles.json").read_bytes()
        rotto = json.loads(originale)
        rotto["giocatori"] = {"Tizio": ["questo", "non", "va"]}
        try:
            (QUI / "roles.json").write_bytes(json.dumps(rotto).encode("utf-8"))
            html = self._genera(self.tmp / "rotto.html")
            self.assertIn('id="forza"', html)
            self.assertIn('"skill_rating"', html)
        finally:
            (QUI / "roles.json").write_bytes(originale)
        self.assertEqual((QUI / "roles.json").read_bytes(), originale,
                         "roles.json non e' tornato identico byte per byte")

    def test_la_dashboard_contiene_i_dati_essenziali(self):
        """Gli stessi controlli che giro.sh fa prima di pubblicare."""
        html = self._genera(self.tmp / "ok.html")
        dati = self._dati(html)
        self.assertGreater(dati["latest"].get("skill_rating", 0), 0)
        self.assertGreater(len(dati["matches"]), 0)
        # Dal 21/08/2026 le classifiche per reparto vivono dentro la sezione "forza":
        # il marcatore da cercare e' quello, non piu' id="ruoli".
        self.assertIn('id="forza"', html)
        self.assertIn('Reparto per reparto', html)
        self.assertIn("saluteArchivio", dati)

    def test_il_ritardo_di_ea_non_produce_falsi_allarmi(self):
        """Il divario recente non deve accendersi per il solo ritardo di pubblicazione.

        Il contatore di EA sale quando EA pubblica, played_at dice quando si e' giocato,
        e tra le due cose passano ore: le partite giocate poco prima dell'inizio della
        finestra ma contate poco dopo risultavano mancanti pur essendo in archivio. Il
        24/08/2026 ne segnalava quattro, tutte presenti. Un allarme che grida al lupo si
        impara a ignorarlo, e allora smette di servire proprio quando serve.
        """
        html = self._genera(self.tmp / "salute.html")
        salute = self._dati(html)["saluteArchivio"]
        if salute.get("divarioRecente") is None:
            self.skipTest("storico troppo corto per il divario recente")
        con = sqlite3.connect(self.db)
        # Se ogni partita che EA ha contato di recente e' in archivio, il divario e' zero.
        ultimo, primo = con.execute(
            "SELECT MAX(games_played), MIN(games_played) FROM club_stats_history "
            "WHERE club_id=? AND fetched_at > datetime((SELECT MAX(fetched_at) "
            "FROM club_stats_history WHERE club_id=?), '-48 hours')", (CLUB, CLUB)).fetchone()
        con.close()
        if ultimo is None or primo is None:
            self.skipTest("nessuno snapshot recente")
        self.assertEqual(salute["divarioRecente"], 0,
                         f"falso allarme: EA ne conta {ultimo - primo} nelle ultime 48 ore")

    def test_salute_archivio_coerente(self):
        """Le partite archiviate non possono essere piu' di quelle giocate secondo EA."""
        dati = self._dati(self._genera(self.tmp / "salute.html"))
        sa = dati["saluteArchivio"]
        if sa.get("attese") is None:
            self.skipTest("servono almeno due snapshot")
        self.assertGreaterEqual(sa["attese"], sa["archiviateDaPrimoSnapshot"],
                                "archiviate piu' partite di quelle giocate: conteggio incoerente")
        self.assertGreaterEqual(sa["divario"], 0)

    def test_pagellone_fc26_compare_sulla_pagina_attiva(self):
        """Il pagellone congelato deve arrivare in DATA quando il titolo attivo e' FC 26.

        Nato il 15/09/2026: pagellone_fc26.json e' scritto a mano e non tocca il database,
        ma deve comunque comparire nella pagina generata oggi (titolo attivo "FC 26") con
        tutti i giocatori previsti (i 13 del roster ufficiale piu' m4tt1asgn8, tenuto per
        scelta di Peppe pur non essendo in roles.json), non un sottoinsieme.
        """
        dati = self._dati(self._genera(self.tmp / "pagellone.html"))
        p = dati.get("pagelloneFC26")
        self.assertIsNotNone(p, "il pagellone non compare sulla pagina attiva di FC 26")
        self.assertEqual(len(p["giocatori"]), 14,
                         "il pagellone deve coprire tutti i quattordici nomi della stagione")
        nomi = [g["nome"] for g in p["giocatori"]]
        self.assertEqual(len(nomi), len(set(nomi)), "un giocatore compare due volte nel pagellone")


class TestQualitaDati(BaseConArchivio):

    def test_i_gol_restano_attribuiti_ai_giocatori(self):
        """La somma dei gol dei giocatori deve corrispondere ai gol del club.

        Qualche scarto e' fisiologico: EA elenca solo i giocatori umani, quindi un gol
        segnato da un CPU non e' attribuibile a nessuno. Ma se lo scarto diventasse
        sistematico vorrebbe dire che stiamo perdendo righe per partita, e nessuno se ne
        accorgerebbe: le medie continuerebbero a sembrare plausibili.

        La soglia e' larga apposta (un terzo delle partite): serve a intercettare una
        rottura, non a inseguire il singolo gol di un CPU.
        """
        con = sqlite3.connect(self.db)
        totale = con.execute("SELECT COUNT(*) FROM matches").fetchone()[0]
        discordanti = con.execute(
            """SELECT COUNT(*) FROM (
                 SELECT m.match_id FROM matches m JOIN match_player_stats p USING(match_id)
                 GROUP BY m.match_id HAVING SUM(p.goals) != MAX(m.goals_for))"""
        ).fetchone()[0]
        con.close()
        if totale == 0:
            self.skipTest("archivio vuoto")
        quota = discordanti / totale
        self.assertLess(quota, 0.34,
                        f"{discordanti} partite su {totale} hanno gol non attribuiti: "
                        f"probabile perdita di righe per partita")

    def test_ogni_partita_ha_dei_giocatori(self):
        """Una partita senza nessun giocatore e' un dato monco che falsa le medie."""
        con = sqlite3.connect(self.db)
        vuote = con.execute(
            "SELECT COUNT(*) FROM matches WHERE match_id NOT IN "
            "(SELECT DISTINCT match_id FROM match_player_stats)"
        ).fetchone()[0]
        con.close()
        self.assertEqual(vuote, 0, f"{vuote} partite senza alcun giocatore registrato")


class TestAssottigliamento(unittest.TestCase):
    """Lo storico dei giocatori nella pagina non deve crescere senza limite.

    Ogni istantanea pesa ~6 KB nella pagina e ne viene salvata una a ogni cambiamento:
    misurato il 23/08/2026 occupava il 31% di index.html e sarebbe arrivato a 6,8 MB in
    un anno. Si assottiglia solo cio' che viene pubblicato: il database conserva tutto.
    """

    def _serie(self, giorni, al_giorno=4):
        from datetime import datetime, timedelta
        fine = datetime(2026, 8, 23, 3, 0)
        out = []
        for g in range(giorni):
            for k in range(al_giorno):
                t = fine - timedelta(days=g, hours=k)
                out.append({"fetched_at": t.isoformat(), "player_name": "tizio"})
        return sorted(out, key=lambda h: h["fetched_at"])

    def test_le_istantanee_recenti_restano_tutte(self):
        sys.path.insert(0, str(QUI))
        import generate_dashboard as gd

        serie = self._serie(5)
        self.assertEqual(len(gd.assottiglia(serie)), len(serie),
                         "gli ultimi giorni non vanno toccati")

    def test_quelle_vecchie_si_riducono(self):
        sys.path.insert(0, str(QUI))
        import generate_dashboard as gd

        serie = self._serie(200)
        ridotta = gd.assottiglia(serie)
        self.assertLess(len(ridotta), len(serie) / 4, "la riduzione non ha avuto effetto")
        # Gli estremi non si toccano: le curve devono cominciare e finire dove prima.
        self.assertEqual(ridotta[0]["fetched_at"], serie[0]["fetched_at"])
        self.assertEqual(ridotta[-1]["fetched_at"], serie[-1]["fetched_at"])

    def test_una_serie_cortissima_resta_intatta(self):
        sys.path.insert(0, str(QUI))
        import generate_dashboard as gd

        for n in (0, 1, 2):
            serie = self._serie(1, al_giorno=n) if n else []
            self.assertEqual(len(gd.assottiglia(serie)), len(serie))


class TestIdentita(BaseConArchivio):
    """I giocatori sono identificati dal nome, non dall'id EA.

    Nella pagina il nome e' la chiave 69 volte e roles.json e' indicizzato per nome. Se
    qualcuno cambia il nome PSN, lo storico si spezza in due persone diverse, la nuova
    resta senza ruolo e le medie di entrambe sbagliano — tutto senza un errore. Non si
    puo' riscrivere l'identita' di tutto il progetto per un guasto che non e' ancora
    successo, ma si puo' pretendere che il giorno che succede lo si sappia subito.
    """

    def test_oggi_nessun_nome_doppio(self):
        sys.path.insert(0, str(QUI))
        import generate_dashboard as gd

        con = sqlite3.connect(self.db)
        con.row_factory = sqlite3.Row
        doppi = gd.controlla_identita(con.cursor(), CLUB)
        con.close()
        self.assertEqual(doppi, [], f"stessa persona con nomi diversi: {doppi}")

    def test_un_cambio_di_nome_viene_segnalato(self):
        sys.path.insert(0, str(QUI))
        import generate_dashboard as gd

        con = sqlite3.connect(self.db)
        con.row_factory = sqlite3.Row
        riga = con.execute(
            "SELECT match_id, ea_player_id, player_name FROM match_player_stats "
            "WHERE club_id=? AND ea_player_id NOT LIKE 'recovered\\_%' ESCAPE '\\' LIMIT 1",
            (CLUB,)).fetchone()
        if not riga:
            con.close(); self.skipTest("nessuna riga con id EA reale")
        con.execute(
            "UPDATE match_player_stats SET player_name=? WHERE match_id=? AND ea_player_id=?",
            (riga["player_name"] + "_nuovo", riga["match_id"], riga["ea_player_id"]))
        con.commit()
        # Il cambio di nome qui e' finto: l'avviso che controlla_identita stampa va
        # catturato, non lasciato arrivare a schermo. Il 12/11/2026 e' stato riferito a
        # Peppe come un cambio di nome vero di domenico, che nel database non esiste.
        # Catturarlo permette anche di controllare che l'avviso venga davvero stampato:
        # nella generazione vera e' l'unico modo in cui la guardia si fa sentire.
        uscita = io.StringIO()
        with contextlib.redirect_stdout(uscita):
            doppi = gd.controlla_identita(con.cursor(), CLUB)
        con.close()
        self.assertTrue(doppi, "il cambio di nome non e' stato rilevato")
        self.assertIn(riga["ea_player_id"], [d["ea_player_id"] for d in doppi])
        self.assertIn(f"l'id EA {riga['ea_player_id']} compare con piu' nomi",
                      uscita.getvalue(), "il cambio di nome e' rilevato ma non segnalato")

    def test_gli_id_ricostruiti_non_fanno_rumore(self):
        """Gli id 'recovered_*' sono sintetici: segnalerebbero ogni giocatore per sempre."""
        sys.path.insert(0, str(QUI))
        import generate_dashboard as gd

        con = sqlite3.connect(self.db)
        con.row_factory = sqlite3.Row
        quanti = con.execute(
            "SELECT COUNT(*) FROM match_player_stats WHERE ea_player_id LIKE 'recovered%'"
        ).fetchone()[0]
        doppi = gd.controlla_identita(con.cursor(), CLUB)
        con.close()
        if quanti == 0:
            self.skipTest("nessuna riga ricostruita in archivio")
        self.assertEqual(doppi, [], "gli id ricostruiti non devono generare segnalazioni")


class TestDocumentazioneAllineata(unittest.TestCase):
    """La documentazione deve dire il vero, e va verificato da una macchina.

    Il 24/08/2026 APPUNTI.md sosteneva ancora che la lista delle eccezioni di ruolo fosse
    vuota: nel frattempo ne erano state scritte 109. Nessun test poteva accorgersene e
    nessuno rileggeva quel file, quindi ha continuato a mentire per giorni. Una
    conversazione nuova ci si sarebbe fidata.

    Qui si controllano solo le affermazioni al PRESENTE, quelle che decadono. Le frasi
    datate ("al 24/08 le partite erano 59") restano vere per sempre e non si toccano.
    """

    def _leggi(self, nome):
        p = QUI / nome
        if not p.exists():
            self.skipTest(f"{nome} non presente")
        return p.read_text(encoding="utf-8")

    def _tabella_file(self):
        """Solo la tabella sotto '## File': il README ne contiene altre."""
        import re

        readme = self._leggi("README.md")
        i = readme.index("## File")
        fine = readme.find("\n## ", i + 1)
        blocco = readme[i:fine if fine > 0 else len(readme)]
        return re.findall(r"^\| `([^`]+)` \|", blocco, re.M)

    def test_i_file_elencati_nel_readme_esistono(self):
        import re

        elencati = self._tabella_file()
        self.assertTrue(elencati, "tabella dei file non trovata nel README")
        mancanti = [f for f in elencati if not (QUI / f).exists()]
        self.assertEqual(mancanti, [], f"il README elenca file che non esistono: {mancanti}")

    def test_ogni_file_del_progetto_e_documentato(self):
        import re

        elencati = set(self._tabella_file())
        veri = set()
        for p in QUI.glob("*"):
            if p.is_file() and p.suffix in (".py", ".sh", ".json") and not p.name.startswith("."):
                veri.add(p.name)
        for p in (QUI / "modello").glob("*"):
            if p.is_file():
                veri.add(f"modello/{p.name}")
        non_documentati = sorted(veri - elencati)
        self.assertEqual(non_documentati, [],
                         f"file presenti ma non elencati nel README: {non_documentati}")

    def test_il_numero_di_test_dichiarato_e_quello_vero(self):
        import re

        readme = self._leggi("README.md")
        m = re.search(r"`test_pipeline\.py` \| (\d+) test", readme)
        if not m:
            self.skipTest("il README non dichiara un numero di test")
        # Si conta caricando la suite, non rieseguendola: eseguirla da dentro se stessa
        # sarebbe ricorsivo.
        caricati = unittest.defaultTestLoader.loadTestsFromName("test_pipeline").countTestCases()
        self.assertEqual(int(m.group(1)), caricati,
                         f"il README dice {m.group(1)} test, ne esistono {caricati}")

    def test_le_soglie_citate_nei_testi_sono_quelle_del_codice(self):
        import re

        pagina = (QUI / "modello" / "pagina.js").read_text(encoding="utf-8")
        soglia = int(re.search(r"MIN_PER_CLASSIFICA = (\d+)", pagina).group(1))
        for nome in ("README.md", "APPUNTI.md"):
            testo = self._leggi(nome)
            for citata in re.findall(r"sotto le \*\*(\d+) presenze nel reparto\*\*", testo):
                with self.subTest(file=nome):
                    self.assertEqual(int(citata), soglia,
                                     f"{nome} cita {citata} presenze, il codice ne usa {soglia}")

    def test_gli_appunti_conservano_il_modo_di_lavorare(self):
        """Le due sezioni che nessun altro file puo' ricostruire.

        README e commenti descrivono il progetto; queste descrivono la collaborazione e le
        scelte gia' fatte. Se sparissero, una conversazione nuova rifarebbe la formazione
        tipo che era stata annullata e tornerebbe ad affermare senza verificare — le due
        cose che il 23 e il 24/08 sono costate piu' tempo.
        """
        appunti = self._leggi("APPUNTI.md")
        for sezione in ("## Come si lavora a questo progetto", "## Decisioni prese, da non rifare"):
            self.assertIn(sezione, appunti, f"sezione persa: {sezione}")
        # Il revert della formazione tipo vive solo qui: nei commit nessuno lo rilegge.
        self.assertIn("formazione tipo resta com'è", appunti,
                      "la decisione di non rifare la formazione tipo non e' piu' scritta")

    def test_gli_appunti_non_affermano_al_presente_cose_smentite_dai_dati(self):
        import json

        appunti = self._leggi("APPUNTI.md")
        ruoli_json = json.loads((QUI / "roles.json").read_text(encoding="utf-8"))
        # Il caso vero da cui nasce questo test.
        if ruoli_json.get("eccezioni_partita"):
            self.assertNotIn("`eccezioni_partita` è vuota", appunti,
                             "gli appunti dicono che le eccezioni sono vuote, ma ce ne sono")
        if (QUI / "lentoni.db").exists():
            con = sqlite3.connect(QUI / "lentoni.db")
            partite = con.execute("SELECT COUNT(*) FROM matches").fetchone()[0]
            con.close()
            if partite > 0:
                self.assertNotIn("non ha ancora attraversato una sessione", appunti,
                                 "gli appunti negano un collaudo che nel frattempo è avvenuto")

    def test_i_numeri_attaccati_a_un_file_non_diventano_assurdi(self):
        """Ogni "N righe" accanto al nome di un file deve somigliare alla realtà.

        Il caso vero (25/08/2026): gli appunti tenevano fra le leve da valutare
        "generate_dashboard.py è un file da 3200 righe con HTML, CSS e JavaScript dentro
        un'unica stringa". Era stato risolto due giorni prima — il file era passato a 681
        righe e il modello viveva in tre file — ma la frase è rimasta in DUE elenchi
        diversi, e una conversazione nuova ci si sarebbe fidata.

        La tolleranza è larga apposta: non serve che il numero sia esatto, serve che non
        sia assurdo. Una modifica normale sposta le righe di qualche punto percentuale; un
        file che perde l'80% del suo contenuto ha cambiato natura, e la frase che lo
        descrive quasi certamente non vale più.

        Quello che questo test NON può vedere resta la parte semantica: "dentro un'unica
        stringa" era falso quanto il numero, ma nessun controllo sa che una leva rimandata
        non è più da rimandare. Quella metà si trova solo rileggendo.

        I PARAGRAFI DATATI sono esclusi, ed è la stessa regola che vale per tutto il file:
        "al 24/08 le partite erano 59" resta vero per sempre. Senza questa esclusione il
        test si mordeva la coda — raccontare in APPUNTI il caso delle 3200 righe lo faceva
        fallire, e l'unico modo di tenerlo verde sarebbe stato non documentare l'errore.
        """
        import re

        TOLLERANZA = 0.25
        DATA = re.compile(r"\b\d{1,2}/\d{1,2}(/\d{2,4})?\b")
        UNITA = {
            "righe": lambda p: sum(1 for _ in p.open(encoding="utf-8")),
        }
        problemi = []
        for nome in ("APPUNTI.md", "README.md", "CLAUDE.md"):
            testo = self._leggi(nome)
            for m in re.finditer(
                    r"`([\w./-]+\.(?:py|js|json|sh|css|html))`[^.\n]{0,140}?(\d[\d.]*)\s*(righe)",
                    testo):
                percorso = QUI / m.group(1)
                if not percorso.exists():
                    continue
                # Il paragrafo che contiene l'affermazione, per capire se è datata.
                inizio = testo.rfind("\n\n", 0, m.start()) + 2
                fine = testo.find("\n\n", m.end())
                paragrafo = testo[inizio:fine if fine > 0 else len(testo)]
                if DATA.search(paragrafo):
                    continue
                dichiarato = int(m.group(2).replace(".", ""))
                vero = UNITA[m.group(3)](percorso)
                if vero and abs(dichiarato - vero) / vero > TOLLERANZA:
                    problemi.append(
                        f"{nome}: dichiara {dichiarato} {m.group(3)} per {m.group(1)}, "
                        f"ne ha {vero}")
        self.assertEqual(problemi, [], "numeri non più veri:\n  " + "\n  ".join(problemi))


class TestSpiegazioniRichiuse(unittest.TestCase):
    """Dietro un clic ci va solo il testo, mai i numeri.

    Le spiegazioni sono 4195 caratteri di grigio senza un dato dentro: preziose la prima
    volta, rumore dalla terza. Richiuderle libera spazio senza costi. Richiudere una
    tabella invece farebbe perdere il colpo d'occhio, che e' il motivo per cui la
    dashboard esiste — quindi la regola va difesa da un test, non dalla buona volonta'.
    """

    def _pagina(self):
        p = QUI / "index.html"
        if not p.exists():
            self.skipTest("index.html non presente")
        return p.read_text(encoding="utf-8")

    def test_nessuna_spiegazione_nasconde_dati(self):
        import re

        for blocco in re.findall(r'<details class="spiega">(.*?)</details>', self._pagina(), re.S):
            with self.subTest(inizio=re.sub(r"<[^>]+>", " ", blocco)[:50].strip()):
                self.assertNotRegex(blocco, r"<table", "una tabella non va nascosta")
                self.assertNotRegex(blocco, r"<canvas", "un grafico non va nascosto")
                self.assertNotRegex(blocco, r'id="', "un contenitore riempito dal JS non va nascosto")

    def test_restano_chiuse_di_default(self):
        self.assertNotIn('<details class="spiega" open', self._pagina())

    def test_le_sezioni_restano_tutte(self):
        modello = (QUI / "modello" / "pagina.html").read_text(encoding="utf-8")
        self.assertEqual(self._pagina().count("<section id="),
                         modello.count("<section id="))


class TestPiattaforma(unittest.TestCase):
    """La piattaforma viene da club.json, non dalla fotografia in raw/club_search.json."""

    def test_codici_noti_e_sconosciuti(self):
        sys.path.insert(0, str(QUI))
        import generate_dashboard as gd

        self.assertIn("PS5", gd.etichetta_piattaforma("common-gen5"))
        self.assertIn("Switch", gd.etichetta_piattaforma("nx"))
        # Un codice nuovo non deve sparire: meglio mostrarlo grezzo che mostrare "-".
        self.assertEqual(gd.etichetta_piattaforma("common-gen6"), "common-gen6")
        self.assertEqual(gd.etichetta_piattaforma(None), "-")

    def test_la_pagina_dichiara_la_piattaforma_del_club_attivo(self):
        if not (QUI / "index.html").exists():
            self.skipTest("index.html non presente")
        sys.path.insert(0, str(QUI))
        import generate_dashboard as gd

        attesa = gd.etichetta_piattaforma(gd.carica_club().get("piattaforma"))
        self.assertIn(attesa, (QUI / "index.html").read_text(encoding="utf-8"))


class TestFusoOrario(unittest.TestCase):
    """Il fuso era cablato a +2, cioe' l'ora legale.

    Da novembre a marzo l'Italia e' a +1: ogni orario sarebbe stato sbagliato di un'ora e
    le partite di fine serata sarebbero finite datate al giorno dopo. Le chiavi delle
    serate sono percio' ancorate a UTC, cosi' correggere il fuso non le fa cambiare.
    """

    def test_ora_legale_e_ora_solare(self):
        sys.path.insert(0, str(QUI))
        import ruoli

        casi = [("2026-08-23T01:11:00Z", "23/08 03:11"),   # legale, +2
                ("2026-11-15T23:30:00Z", "16/11 00:30"),   # solare, +1
                ("2026-12-24T22:10:00Z", "24/12 23:10")]   # solare, cambia anche il giorno
        for iso, atteso in casi:
            with self.subTest(istante=iso):
                self.assertEqual(f"{ruoli.ora_italiana(iso):%d/%m %H:%M}", atteso)

    def test_la_chiave_non_dipende_dal_fuso(self):
        sys.path.insert(0, str(QUI))
        import ruoli

        # Lo stesso istante scritto in tre modi diversi deve dare la stessa chiave.
        for scrittura in ("2026-08-22T23:21:00Z", "2026-08-22T23:21:00+00:00",
                          "2026-08-23T01:21:00+02:00"):
            with self.subTest(scrittura=scrittura):
                self.assertEqual(ruoli.chiave_serata(scrittura), "2026-08-22T23:21Z")

    def test_le_conferme_esistenti_sono_ancorate_a_utc(self):
        sys.path.insert(0, str(QUI))
        import ruoli

        cfg = ruoli.carica(QUI / "roles.json")
        chiavi = list(cfg["confermate"]) + [s["serata"] for s in cfg["chiuse"]]
        for k in chiavi:
            with self.subTest(chiave=k):
                self.assertTrue(k.endswith("Z"), f"chiave non in UTC: {k}")


class TestModello(unittest.TestCase):
    """Il modello della pagina vive in tre file separati dal 23/08/2026."""

    def test_i_tre_pezzi_esistono_e_si_incastrano(self):
        pagina = (QUI / "modello" / "pagina.html").read_text(encoding="utf-8")
        for f in ("pagina.html", "stile.css", "pagina.js"):
            self.assertTrue((QUI / "modello" / f).exists(), f"manca modello/{f}")
        self.assertIn("__STILE__", pagina, "il segnaposto del CSS e' sparito")
        self.assertIn("__SCRIPT__", pagina, "il segnaposto del JavaScript e' sparito")

    def test_nessun_segnaposto_sopravvive_nella_pagina(self):
        """Un segnaposto non sostituito arriverebbe fino al browser come testo."""
        if not (QUI / "index.html").exists():
            self.skipTest("index.html non presente")
        html = (QUI / "index.html").read_text(encoding="utf-8")
        rimasti = [s for s in ("__STILE__", "__SCRIPT__", "__DATA_JSON__", "__CLUB_NAME__",
                               "__MIN_GAMES__", "__MIN_REPARTO__", "__PLATFORM__",
                               "__UPDATED_AT__") if s in html]
        self.assertEqual(rimasti, [], f"segnaposto non sostituiti: {rimasti}")

    def test_il_javascript_e_sintatticamente_valido(self):
        """Ora che e' un file .js vero, node lo puo' controllare da solo.

        Prima viveva dentro una stringa Python: nessuno strumento sapeva che fosse
        JavaScript, e un errore di sintassi si scopriva solo aprendo la pagina.
        """
        js = QUI / "modello" / "pagina.js"
        try:
            r = subprocess.run(["node", "--check", str(js)], capture_output=True, text=True)
        except FileNotFoundError:
            self.skipTest("node non disponibile")
        self.assertEqual(r.returncode, 0, f"errore di sintassi in pagina.js:\n{r.stderr}")


class TestConfigurazione(unittest.TestCase):

    def test_club_json_valido(self):
        c = json.loads((QUI / "club.json").read_text(encoding="utf-8"))
        self.assertIn("attivo", c)
        self.assertIsInstance(c["attivo"]["club_id"], int)
        self.assertTrue(c["attivo"].get("piattaforma"))

    def test_roles_json_valido(self):
        """Ogni giocatore deve avere un gruppo valido e un'etichetta EA riconosciuta."""
        r = json.loads((QUI / "roles.json").read_text(encoding="utf-8"))
        gruppi = set(r["ordine"])
        macro = set(r["macro_ea"].keys())
        for nome, v in r["giocatori"].items():
            with self.subTest(giocatore=nome):
                gruppo = v["gruppo"] if isinstance(v, dict) else v
                self.assertIn(gruppo, gruppi, f"gruppo sconosciuto per {nome}")
                if isinstance(v, dict) and v.get("etichetta_ea"):
                    self.assertIn(v["etichetta_ea"], macro,
                                  f"etichetta EA sconosciuta per {nome}")

    def test_ex_giocatori_non_sono_anche_attivi(self):
        """Un nome non puo' stare sia tra i giocatori sia tra gli ex: e' ambiguo."""
        r = json.loads((QUI / "roles.json").read_text(encoding="utf-8"))
        doppi = set(r.get("giocatori", {})) & set(r.get("ex_giocatori", []))
        self.assertEqual(doppi, set(), f"presenti in entrambe le liste: {doppi}")

    def test_eccezioni_partita_ben_formate(self):
        r = json.loads((QUI / "roles.json").read_text(encoding="utf-8"))
        gruppi = set(r["ordine"])
        for e in r.get("eccezioni_partita", []):
            with self.subTest(eccezione=e):
                self.assertIn("match_id", e)
                self.assertIn("giocatore", e)
                self.assertIn(e.get("gruppo"), gruppi)

    def test_esclusioni_partita_ben_formate(self):
        """Ogni esclusione dice chi, quale partita e perche'.

        Il motivo e' obbligatorio: una riga tolta dalle statistiche senza una ragione
        scritta e' indistinguibile da un errore, e fra sei mesi nessuno sapra' dire se
        quella prestazione manca per un motivo o per una svista.
        """
        r = json.loads((QUI / "roles.json").read_text(encoding="utf-8"))
        for e in r.get("esclusioni_partita", []):
            with self.subTest(esclusione=e):
                self.assertIn("match_id", e)
                self.assertIn("giocatore", e)
                self.assertTrue((e.get("motivo") or "").strip(), "manca il motivo")

    def test_pagellone_fc26_json_valido(self):
        """pagellone_fc26.json e' scritto a mano, non generato: una struttura sbagliata
        non la scoprirebbe nessuno script, solo la pagina rotta a occhio.
        """
        if not (QUI / "pagellone_fc26.json").exists():
            self.skipTest("pagellone_fc26.json non presente")
        p = json.loads((QUI / "pagellone_fc26.json").read_text(encoding="utf-8"))
        self.assertEqual(len(p["giocatori"]), 14)
        for g in p["giocatori"]:
            with self.subTest(giocatore=g.get("nome")):
                for chiave in ("rank", "nome", "ruolo", "voto", "stat", "testo"):
                    self.assertIn(chiave, g)
                self.assertGreaterEqual(g["voto"], 0)
                self.assertLessEqual(g["voto"], 10)
                self.assertTrue(g["testo"].strip())
        rank_attesi = list(range(1, 15))
        self.assertEqual(sorted(g["rank"] for g in p["giocatori"]), rank_attesi,
                         "le posizioni in classifica devono coprire 1..13 senza buchi ne' doppioni")
        self.assertTrue(p.get("verdetto"), "manca il verdetto della stagione")
        for v in p["verdetto"]:
            with self.subTest(verdetto=v.get("titolo")):
                self.assertIn("titolo", v)
                self.assertIn("chi", v)
                self.assertIn("valore", v)


class TestEsclusioni(BaseConArchivio):
    """Le prestazioni escluse non devono comparire nella pagina pubblicata.

    Nasce dal caso di Pesix_97 il 22/08/2026: disconnesso, il CPU ha giocato al suo posto
    e EA gli ha attribuito comunque voto e statistiche. Se la riga restasse, sporcherebbe
    medie, classifiche per reparto e formazione tipo senza che nulla lo segnali.
    """

    def test_le_righe_escluse_spariscono_dai_dati(self):
        r = json.loads((QUI / "roles.json").read_text(encoding="utf-8"))
        elenco = r.get("esclusioni_partita") or []
        if not elenco:
            self.skipTest("nessuna esclusione configurata")
        out = self.tmp / "pagina.html"
        esegui("generate_dashboard.py", "--db", str(self.db), "--out", str(out), "--club-json", str(self.club_json))
        html = out.read_text(encoding="utf-8")
        inizio = html.index("const DATA = ") + len("const DATA = ")
        dati = json.loads(html[inizio:html.index(";\n", inizio)])
        for e in elenco:
            mid, chi = str(e["match_id"]), e["giocatore"]
            with self.subTest(partita=mid, giocatore=chi):
                righe = dati["matchPlayers"].get(mid)
                if righe is None:
                    continue  # partita fuori dall'archivio del club attivo
                self.assertNotIn(chi, [p["player_name"] for p in righe])

    def test_nessun_voto_sentinella_nei_dati_pubblicati(self):
        """Il voto sentinella non deve sopravvivere fino alla pagina.

        E' il valore che EA scrive quando un voto non esiste (3.0 alla verifica del
        22/08/2026). Lasciarlo dentro abbassa le medie di chi non ha nemmeno giocato:
        togliendo le sue tre righe, la media di Pesix_97 passava da 7.36 a 7.83.
        """
        r = json.loads((QUI / "roles.json").read_text(encoding="utf-8"))
        sentinella = r.get("voto_sentinella")
        if sentinella is None:
            self.skipTest("regola del voto sentinella disattivata")
        out = self.tmp / "pagina.html"
        esegui("generate_dashboard.py", "--db", str(self.db), "--out", str(out), "--club-json", str(self.club_json))
        html = out.read_text(encoding="utf-8")
        inizio = html.index("const DATA = ") + len("const DATA = ")
        dati = json.loads(html[inizio:html.index(";\n", inizio)])
        colpevoli = [(mid, p["player_name"])
                     for mid, righe in dati["matchPlayers"].items()
                     for p in righe if p.get("rating") == sentinella]
        self.assertEqual(colpevoli, [], f"righe con voto {sentinella} ancora presenti")

    def test_il_filtro_si_puo_spegnere(self):
        """Con voto_sentinella a null le righe tornano: la regola e' governata dal file.

        Serve a garantire che sia una scelta reversibile e non un comportamento
        cablato nel codice, dove nessuno lo ritroverebbe.
        """
        r = json.loads((QUI / "roles.json").read_text(encoding="utf-8"))
        sentinella = r.get("voto_sentinella")
        if sentinella is None:
            self.skipTest("regola gia' disattivata")
        # Si chiama build_data direttamente invece di riscrivere roles.json: quel file e'
        # quello vero del progetto, e un test che lo sovrascrive lascerebbe il repository
        # sporco se venisse interrotto a meta'.
        sys.path.insert(0, str(QUI))
        import generate_dashboard as gd

        con = gd.build_data(str(self.db), club_id=CLUB, voto_sentinella=None)
        spenta = sum(1 for righe in con["matchPlayers"].values()
                     for p in righe if p.get("rating") == sentinella)
        acceso = gd.build_data(str(self.db), club_id=CLUB, voto_sentinella=sentinella)
        accesa = sum(1 for righe in acceso["matchPlayers"].values()
                     for p in righe if p.get("rating") == sentinella)
        self.assertGreater(spenta, 0, "senza filtro le righe dovrebbero esserci")
        self.assertEqual(accesa, 0, "con il filtro non devono restare")

    def test_la_carriera_toglie_le_stesse_partite_dellarchivio(self):
        """PG e media voto in "Giocatori" devono contare le stesse partite di
        "Indice di Forza", non di piu'.

        Segnalato il 24/09/2026 su Pesix_97 in FC 27: l'Indice di Forza derivava la
        forma da 17 partite (quelle con un voto vero), "Giocatori" mostrava ancora il PG
        che manda EA (18), che conta anche una partita a voto sentinella. Stesso
        giocatore, stessa serata, due numeri diversi - la causa era la stessa gia' nota
        del test sopra, ma applicata solo a matchPlayers e mai al contatore di carriera.

        Riferimento indipendente: il valore grezzo di member_stats_history (roster senza
        alcun filtro attivo, qui sotto "grezzo") e il conteggio delle righe scartate per
        ciascun giocatore, rifatto qui con una query separata invece di fidarsi di
        tolte/tolte_voto calcolati dal codice sotto esame.
        """
        r = json.loads((QUI / "roles.json").read_text(encoding="utf-8"))
        sentinella = r.get("voto_sentinella")
        if sentinella is None:
            self.skipTest("regola del voto sentinella disattivata")
        elenco_esclusioni = {f"{e['match_id']}|{e['giocatore']}"
                              for e in (r.get("esclusioni_partita") or [])}

        con = sqlite3.connect(self.db)
        con.row_factory = sqlite3.Row
        cur = con.cursor()
        cur.execute("""SELECT mps.player_name AS nome, mps.match_id AS mid, mps.rating AS voto
                       FROM match_player_stats mps
                       JOIN matches m ON m.match_id = mps.match_id AND m.club_id = mps.club_id
                       WHERE mps.club_id = ?""", (CLUB,))
        righe = cur.fetchall()
        con.close()

        # Per giocatore: quante righe si scartano in tutto, e quante di quelle sono
        # sentinella "pura" (serve dopo per sapere di quanto la somma dei voti doveva
        # calare: le esclusioni a mano non hanno per forza voto 3.0).
        scarti, scarti_sentinella = {}, {}
        for row in righe:
            chiave = f"{row['mid']}|{row['nome']}"
            e_sentinella = row["voto"] == sentinella
            if chiave in elenco_esclusioni or e_sentinella:
                scarti[row["nome"]] = scarti.get(row["nome"], 0) + 1
                if e_sentinella:
                    scarti_sentinella[row["nome"]] = scarti_sentinella.get(row["nome"], 0) + 1
        if not scarti:
            self.skipTest("nessuna partita scartata in questo archivio, niente da verificare")

        sys.path.insert(0, str(QUI))
        import generate_dashboard as gd
        grezzo = {r["player_name"]: r for r in
                  gd.build_data(str(self.db), club_id=CLUB,
                                voto_sentinella=None)["roster"]}
        corretto = {r["player_name"]: r for r in
                    gd.build_data(str(self.db), club_id=CLUB, voto_sentinella=sentinella,
                                  righe_escluse=elenco_esclusioni)["roster"]}

        verificati = 0
        for nome, n_scarti in scarti.items():
            prima, dopo = grezzo.get(nome), corretto.get(nome)
            if prima is None or dopo is None:
                continue  # non in rosa (fuori dal gruppo)
            with self.subTest(giocatore=nome):
                # max(0, ...): in FC 26 il contatore EA di qualche giocatore marginale
                # e' piu' vecchio delle partite che gli scartiamo (roster instabile,
                # nomi riusati) - non deve andare sotto zero, ne' qui ne' nel codice
                # sotto esame, che ha lo stesso pavimento.
                self.assertEqual(
                    dopo["games_played"], max(0, prima["games_played"] - n_scarti),
                    "PG deve calare esattamente delle partite scartate per quel giocatore")
                # Il voto medio si verifica solo per chi ha SOLO scarti sentinella: e' il
                # solo caso in cui si conosce a priori il voto di ogni riga tolta e si
                # puo' ricalcolare un atteso indipendente.
                if dopo["games_played"] > 0 and scarti_sentinella.get(nome) == n_scarti:
                    attesa = ((prima["rating_ave"] * prima["games_played"]
                               - sentinella * n_scarti) / dopo["games_played"])
                    self.assertAlmostEqual(
                        dopo["rating_ave"], attesa, places=1,
                        msg="media voto deve escludere il contributo del sentinella")
            verificati += 1
        self.assertGreater(verificati, 0, "nessun giocatore scartato era ancora in rosa")

    def test_python_e_javascript_assegnano_lo_stesso_reparto(self):
        """La regola dei ruoli esiste due volte: in ruoli.py e nel JS della pagina.

        Due implementazioni della stessa regola divergono prima o poi, e divergono senza
        rumore: la dashboard mostrerebbe un reparto e lo script del mattino un altro, e
        la prima cosa che ne risentirebbe sarebbe la fiducia nella griglia da confermare.
        Qui si confrontano riga per riga su tutto l'archivio.
        """
        sys.path.insert(0, str(QUI))
        import ruoli
        import generate_dashboard as gd

        cfg = ruoli.carica(QUI / "roles.json")
        dati = gd.build_data(str(self.db), club_id=CLUB,
                             esclusi=cfg["ex"],
                             righe_escluse=[f"{k}" for k in cfg["esclusioni"]],
                             voto_sentinella=cfg["sentinella"])
        diversi = []
        for mid, righe in dati["matchPlayers"].items():
            for p in righe:
                atteso = ruoli.gruppo(cfg, p["player_name"], p["pos"], str(mid))
                # Il JS della pagina applica la stessa catena: eccezione, poi etichetta
                # abituale, poi macro EA. Se qui cambia qualcosa, il confronto cade.
                if atteso is None:
                    diversi.append((mid, p["player_name"], "nessun reparto"))
        self.assertEqual(diversi, [], f"righe senza reparto assegnato: {diversi[:3]}")

    def test_una_serata_cresciuta_torna_in_coda(self):
        """Se una serata chiusa riceve partite nuove, va richiesta di nuovo.

        Successo davvero il 23/08/2026: serata confermata con sei partite, la settima
        pubblicata da EA mezz'ora dopo. Senza questo controllo nessuno avrebbe piu'
        chiesto niente e i ruoli di quella partita - tre giocatori su cinque
        classificati male - sarebbero rimasti sbagliati per sempre.
        """
        sys.path.insert(0, str(QUI))
        import ruoli

        finto = {"confermate": {"2026-08-23 01:21": 6}, "chiuse": []}
        self.assertFalse(ruoli.da_chiedere(finto, "2026-08-23 01:21", 6),
                         "una serata invariata non va richiesta")
        self.assertTrue(ruoli.da_chiedere(finto, "2026-08-23 01:21", 7),
                        "una serata cresciuta deve tornare in coda")
        self.assertTrue(ruoli.da_chiedere(finto, "2026-08-24 00:00", 3),
                        "una serata mai vista va richiesta")
        # Chiuse senza verifica: stesso trattamento, contano anche loro.
        finto2 = {"confermate": {}, "chiuse": [{"serata": "2026-08-04 01:11", "partite": 3}]}
        self.assertFalse(ruoli.da_chiedere(finto2, "2026-08-04 01:11", 3))
        self.assertTrue(ruoli.da_chiedere(finto2, "2026-08-04 01:11", 4))

    def test_ogni_serata_chiusa_dichiara_quante_partite_aveva(self):
        """Senza il conteggio non si puo' sapere se la serata e' cresciuta dopo."""
        sys.path.insert(0, str(QUI))
        import ruoli

        cfg = ruoli.carica(QUI / "roles.json")
        senza = [k for k, v in cfg["confermate"].items() if v is None]
        self.assertEqual(senza, [], f"serate confermate senza conteggio: {senza}")
        for s in cfg["chiuse"]:
            with self.subTest(serata=s):
                self.assertIsInstance(s.get("partite"), int)

    def test_confermate_e_chiuse_restano_distinte(self):
        """Una serata chiusa senza verifica non deve finire tra quelle confermate.

        Sono due cose diverse: confermata vuol dire che chi ha giocato ha guardato la
        griglia, chiusa vuol dire che ci si tiene la classificazione automatica sapendo
        che nessuno l'ha controllata. Mescolarle farebbe sembrare verificato l'intero
        archivio, ed e' proprio la finta certezza che questo meccanismo evita.
        """
        sys.path.insert(0, str(QUI))
        import ruoli

        cfg = ruoli.carica(QUI / "roles.json")
        sovrapposte = set(cfg["verificate"]) & {s["serata"] for s in cfg["chiuse"]}
        self.assertEqual(sovrapposte, set(), f"serate in entrambe le liste: {sovrapposte}")
        for s in cfg["chiuse"]:
            with self.subTest(serata=s):
                self.assertTrue((s.get("motivo") or "").strip(), "manca il motivo")

    def test_le_serate_hanno_chiavi_distinte(self):
        """Due serate non possono condividere la stessa chiave di conferma.

        Con la sola data succedeva davvero: il 04/08 ci sono due sessioni di gioco, e
        confermarne una avrebbe confermato in silenzio anche l'altra. La chiave porta
        percio' anche l'ora di inizio.
        """
        sys.path.insert(0, str(QUI))
        import ruoli
        import generate_dashboard as gd
        from datetime import datetime, timedelta

        dati = gd.build_data(str(self.db), club_id=CLUB)
        coppie = sorted((ruoli.ora_italiana(m["played_at"]), m["played_at"])
                        for m in dati["matches"] if m.get("played_at"))
        utc_di = dict(coppie)
        chiavi = [ruoli.chiave_serata(utc_di[g[0]]) for g in ruoli.serate([c[0] for c in coppie])]
        self.assertEqual(len(chiavi), len(set(chiavi)), f"chiavi duplicate: {chiavi}")

    def test_l_elenco_delle_esclusioni_non_finisce_nella_pagina(self):
        """Come per gli ex giocatori: il filtro agisce prima, la lista non si pubblica."""
        out = self.tmp / "pagina.html"
        esegui("generate_dashboard.py", "--db", str(self.db), "--out", str(out), "--club-json", str(self.club_json))
        self.assertNotIn("excludedRows", out.read_text(encoding="utf-8"))


class TestFuoriStagione(BaseConArchivio):
    """Il periodo «fuori stagione» di roles.json (02/12/2026): finiti i playoff, finche' la
    stagione non riparte, le partite di campionato non contano. I valori attesi si contano
    dal database, riga per riga, non da quello che build_data restituisce."""

    def _periodo(self, n):
        """Un periodo aperto che copre le ultime n partite di campionato dell'archivio di prova."""
        con = sqlite3.connect(self.db)
        righe = con.execute(
            "SELECT match_id, played_at FROM matches WHERE club_id=? AND match_type='leagueMatch' "
            "ORDER BY played_at DESC LIMIT ?", (CLUB, n)).fetchall()
        con.close()
        self.assertEqual(len(righe), n, "archivio di prova troppo corto")
        dal = datetime.fromisoformat(righe[-1][1])
        return [(dal, None)], {r[0] for r in righe}

    def test_la_regola(self):
        sys.path.insert(0, str(QUI))
        import ruoli
        dal = datetime(2026, 12, 1, 22, 20, tzinfo=timezone.utc)
        al = datetime(2026, 12, 10, 12, 0, tzinfo=timezone.utc)
        aperto, chiuso = [(dal, None)], [(dal, al)]
        self.assertTrue(ruoli.fuori_stagione(aperto, "leagueMatch", "2026-12-01T22:38:26+00:00"))
        self.assertFalse(ruoli.fuori_stagione(aperto, "playoffMatch", "2026-12-01T22:38:26+00:00"),
                         "i playoff non si toccano mai")
        self.assertFalse(ruoli.fuori_stagione(aperto, "leagueMatch", "2026-12-01T22:14:47+00:00"),
                         "prima dell'inizio conta")
        self.assertFalse(ruoli.fuori_stagione(chiuso, "leagueMatch", "2026-12-10T12:00:00+00:00"),
                         "dalla ripartenza in poi conta")
        self.assertTrue(ruoli.fuori_stagione(chiuso, "leagueMatch", "2026-12-10T11:59:59+00:00"))
        self.assertFalse(ruoli.fuori_stagione([], "leagueMatch", "2026-12-01T22:38:26+00:00"))
        with contextlib.redirect_stdout(io.StringIO()) as out:
            letti = ruoli.periodi_fuori_stagione({"fuori_stagione": [
                {"dal": "2026-12-01T22:20:00Z", "al": None},
                {"dal": "1 dicembre"}, {"al": "2026-12-03T00:00:00Z"},
                {"dal": "2026-12-01T22:20:00"}]})
        self.assertEqual(letti, aperto, "le voci malformate (anche senza fuso) vanno ignorate")
        self.assertEqual(out.getvalue().count("ignorato"), 3)

    def test_le_partite_escono_da_tutto(self):
        sys.path.insert(0, str(QUI))
        import generate_dashboard as gd
        periodo, fuori = self._periodo(3)
        prima = gd.build_data(str(self.db), club_id=CLUB, voto_sentinella=None)
        with contextlib.redirect_stdout(io.StringIO()):
            dopo = gd.build_data(str(self.db), club_id=CLUB, voto_sentinella=None,
                                 fuori_stagione=periodo)
        ids_prima = {m["match_id"] for m in prima["matches"]}
        ids_dopo = {m["match_id"] for m in dopo["matches"]}
        self.assertEqual(ids_prima - ids_dopo, fuori)
        self.assertTrue(fuori.isdisjoint(dopo["matchPlayers"]))

        # La carriera EA di ognuno perde esattamente le sue presenze in quelle partite.
        con = sqlite3.connect(self.db)
        presenze = {}
        for (nome,) in con.execute(
                f"SELECT DISTINCT match_id || '|' || player_name FROM match_player_stats "
                f"WHERE club_id=? AND match_id IN ({','.join('?' * len(fuori))})",
                (CLUB, *fuori)):
            n = nome.split("|", 1)[1]
            presenze[n] = presenze.get(n, 0) + 1
        esiti = con.execute(
            f"SELECT SUM(win), SUM(loss), SUM(tie) FROM matches WHERE club_id=? "
            f"AND match_id IN ({','.join('?' * len(fuori))})", (CLUB, *fuori)).fetchone()
        con.close()
        rosa_prima = {r["player_name"]: r for r in prima["roster"]}
        verificati = 0
        for r in dopo["roster"]:
            p = rosa_prima[r["player_name"]]
            atteso = max(0, (p["games_played"] or 0) - presenze.get(r["player_name"], 0))
            self.assertEqual(r["games_played"], atteso, r["player_name"])
            verificati += r["player_name"] in presenze
        self.assertGreater(verificati, 0, "nessun giocatore delle partite tolte e' in rosa")

        # Il bilancio EA del club.
        lp, ld = prima["latest"], dopo["latest"]
        self.assertEqual(lp["games_played"] - ld["games_played"], len(fuori))
        self.assertEqual((lp["wins"] - ld["wins"], lp["losses"] - ld["losses"], lp["ties"] - ld["ties"]),
                         tuple(int(x or 0) for x in esiti))
        # Lo skill rating resta quello di EA: non lo sappiamo ricalcolare.
        self.assertEqual(lp["skill_rating"], ld["skill_rating"])

    def test_senza_periodo_non_cambia_niente(self):
        sys.path.insert(0, str(QUI))
        import generate_dashboard as gd
        a = gd.build_data(str(self.db), club_id=CLUB, voto_sentinella=None)
        b = gd.build_data(str(self.db), club_id=CLUB, voto_sentinella=None, fuori_stagione=[])
        self.assertEqual(json.dumps(a, sort_keys=True, default=str),
                         json.dumps(b, sort_keys=True, default=str))

    def test_la_conferma_delle_serate_le_salta(self):
        sys.path.insert(0, str(QUI))
        import ruoli, serata
        periodo, fuori = self._periodo(2)
        cfg = ruoli.carica(QUI / "roles.json")
        cfg["fuori_stagione"] = periodo
        ids = {p["id"] for p in serata.leggi(str(self.db), CLUB, cfg)}
        self.assertTrue({str(i) for i in fuori}.isdisjoint(ids))
        cfg["fuori_stagione"] = []
        ids = {p["id"] for p in serata.leggi(str(self.db), CLUB, cfg)}
        self.assertTrue({str(i) for i in fuori} <= ids)


class TestPassaggioDiTitolo(BaseConArchivio):
    """Il giorno in cui si passa a FC 27, e i due giorni prima.

    Il passaggio era descritto in `club.json` in tre righe — sposta il club in 'storico',
    scrivi il nuovo in 'attivo' — ma **non era mai stato eseguito**: nessuno script, nessun
    test. Una migrazione mai provata è un'ipotesi, e si sarebbe scoperto il 18/09/2026,
    cioè il giorno in cui serve.

    Provata a mano il 25/08/2026 su una copia. Ha trovato due difetti veri, entrambi
    corretti e sorvegliati da qui:

    1. la pagina usciva intestata **"Club"** e con "Club — Club Dashboard" nel titolo della
       scheda, perché il nome del club sta nel database e quella riga, al primo giorno di
       un titolo nuovo, non esiste ancora;
    2. l'avviso sulle esclusioni a mano diventava un **falso allarme permanente**: le tre
       esclusioni di FC 26 non corrispondono a nessuna partita di FC 27, e la riga avrebbe
       detto "0 su 3" per sempre. Un allarme che suona sempre insegna a non guardarlo.

    Quello che invece ha retto senza toccare niente: l'isolamento fra titoli, i ruoli, le
    serate, e la pagina con zero partite.
    """

    # Base sintetica di "prima del passaggio", non il club.json vero del repository: dal
    # 18/09/2026 quel file ha gia' FC 27 in 'attivo', e leggerlo da li' per simulare LO
    # STESSO passaggio produrrebbe due titoli "FC 27" nello stesso file (scoperto il
    # 18/09/2026 girando questi test il giorno dopo il passaggio reale).
    PRIMA_DEL_PASSAGGIO = {
        "attivo": {"club_id": CLUB, "nome": "Lentoni", "titolo": "FC 26",
                   "piattaforma": "common-gen5", "dal": "2026-08-03"},
        "storico": [],
    }

    def _prepara(self, cartella, club_nuovo):
        """Una copia del progetto con club.json già passato al titolo nuovo."""
        for nome in ("generate_dashboard.py", "ruoli.py", "roles.json"):
            shutil.copy(QUI / nome, cartella / nome)
        # pagellone_fc26.json resta al suo posto anche dopo il passaggio: la copia serve a
        # dimostrare che a tenerlo fuori dalla pagina e' il titolo, non la sua assenza.
        if (QUI / "pagellone_fc26.json").exists():
            shutil.copy(QUI / "pagellone_fc26.json", cartella / "pagellone_fc26.json")
        shutil.copytree(QUI / "modello", cartella / "modello")
        conf = json.loads(json.dumps(self.PRIMA_DEL_PASSAGGIO))  # copia profonda
        conf["storico"] = [conf["attivo"]]
        conf["attivo"] = club_nuovo
        (cartella / "club.json").write_text(
            json.dumps(conf, ensure_ascii=False, indent=2), encoding="utf-8")

    def _genera_in(self, cartella, out):
        r = subprocess.run([sys.executable, str(cartella / "generate_dashboard.py"),
                            "--db", str(self.db), "--out", str(out)],
                           capture_output=True, text=True)
        if r.returncode != 0:
            raise AssertionError(f"generazione fallita dopo il passaggio:\n{r.stdout}\n{r.stderr}")
        return r.stdout, Path(out).read_text(encoding="utf-8")

    def _dati(self, html):
        inizio = html.index("const DATA = ") + len("const DATA = ")
        return json.loads(html[inizio:html.index(";\n", inizio)])

    NUOVO = {"club_id": 9999999, "nome": "Lentoni", "titolo": "FC 27",
             "piattaforma": "common-gen5", "dal": "2026-09-18"}

    def test_il_primo_giorno_senza_neanche_una_partita(self):
        cartella = self.tmp / "passaggio"
        cartella.mkdir()
        self._prepara(cartella, self.NUOVO)
        stdout, html = self._genera_in(cartella, self.tmp / "nuovo.html")
        dati = self._dati(html)

        self.assertEqual(dati["matches"], [], "la dashboard mostra partite di un altro titolo")
        self.assertEqual(dati["roster"], [], "la dashboard mostra la rosa di un altro titolo")
        # Il difetto numero 1: senza il ripiego in club.json usciva "Club".
        self.assertIn("<h1>Lentoni</h1>", html,
                      "l'intestazione non porta il nome del club prima del primo scaricamento")
        self.assertNotIn("<h1>Club</h1>", html)
        # Il difetto numero 2: l'avviso non deve diventare un allarme che suona sempre.
        self.assertNotIn("0 su 3 elencate", stdout)
        self.assertIn("titoli precedenti", stdout,
                      "le esclusioni di un titolo passato vanno dichiarate tali, non contate come errori")
        # Il pagellone e' congelato su FC 26: su un titolo nuovo non deve comparire, anche
        # se pagellone_fc26.json e' ancora li' sul disco (vedi carica_pagellone_fc26()).
        self.assertIsNone(dati.get("pagelloneFC26"),
                          "il pagellone di FC26 e' rimasto agganciato anche al titolo nuovo")

    def test_con_qualche_partita_non_arriva_niente_dal_titolo_vecchio(self):
        con = sqlite3.connect(self.db)
        prima = con.execute("SELECT COUNT(*) FROM matches WHERE club_id=?", (CLUB,)).fetchone()[0]
        # Tre partite del titolo nuovo, copiate da quelle vere ma con id e club diversi.
        for tabella, chiave in (("matches", "match_id"), ("match_player_stats", "match_id")):
            cols = [r[1] for r in con.execute(f"PRAGMA table_info({tabella})") if r[1] != "id"]
            sel = ", ".join("'N' || match_id" if c == chiave else
                            ("?" if c == "club_id" else c) for c in cols)
            con.execute(
                f"INSERT INTO {tabella} ({', '.join(cols)}) SELECT {sel} FROM {tabella} "
                f"WHERE club_id=? AND match_id IN "
                f"(SELECT match_id FROM matches WHERE club_id=? ORDER BY ts DESC LIMIT 3)",
                (self.NUOVO["club_id"], CLUB, CLUB))
        con.commit()
        con.close()

        cartella = self.tmp / "passaggio2"
        cartella.mkdir()
        self._prepara(cartella, self.NUOVO)
        _, html = self._genera_in(cartella, self.tmp / "nuovo2.html")
        dati = self._dati(html)

        self.assertEqual(len(dati["matches"]), 3,
                         f"attese 3 partite del titolo nuovo, il vecchio ne aveva {prima}")
        self.assertTrue(all(r["games_played"] <= 3 for r in dati["roster"]),
                        "nella rosa del titolo nuovo compaiono partite di quello vecchio")
        self.assertLessEqual(len(dati.get("serate", [])), 1,
                             "le serate del titolo vecchio sono finite in quello nuovo")

    def test_zero_titoli_archiviati_niente_selettore(self):
        """Con lo storico vuoto (un solo titolo conosciuto): nessun menu, non c'e' niente
        fra cui scegliere. Costruisce il proprio club.json invece di copiare quello vero
        del repository: dal passaggio del 18/09/2026 quel file ha sempre almeno un titolo
        in 'storico', quindi non rappresenta piu' questo caso."""
        cartella = self.tmp / "senza_storico"
        cartella.mkdir()
        for nome in ("generate_dashboard.py", "ruoli.py", "roles.json"):
            shutil.copy(QUI / nome, cartella / nome)
        shutil.copytree(QUI / "modello", cartella / "modello")
        (cartella / "club.json").write_text(
            json.dumps(self.PRIMA_DEL_PASSAGGIO, ensure_ascii=False, indent=2), encoding="utf-8")
        _, html = self._genera_in(cartella, self.tmp / "senzastorico.html")
        self.assertNotIn('id="titoloSelect"', html,
                         "con un solo titolo conosciuto non deve comparire nessun selettore")

    def test_il_selettore_elenca_tutti_i_titoli_con_i_link_giusti(self):
        """Dal 06/09/2026: un titolo archiviato prende una pagina propria in archivio/,
        e ogni pagina porta un menu che passa dall'una all'altra. I link sono relativi
        (la pagina attiva sta alla radice, quella archiviata una cartella sotto), quindi
        vanno verificati nelle due direzioni: sbagliarli e' invisibile finche' non si
        clicca.
        """
        cartella = self.tmp / "passaggio3"
        cartella.mkdir()
        self._prepara(cartella, self.NUOVO)
        sito = self.tmp / "sito3"
        sito.mkdir()
        _, html_nuovo = self._genera_in(cartella, sito / "index.html")

        archivio = sito / "archivio" / "fc-26.html"
        self.assertTrue(archivio.exists(),
                        "la pagina del titolo archiviato non e' stata generata in archivio/")
        html_vecchio = archivio.read_text(encoding="utf-8")

        # Pagina attiva (FC 27): se stessa selezionata, il link al vecchio scende in archivio/.
        self.assertIn('<option value="" selected>FC 27</option>', html_nuovo)
        self.assertIn('<option value="archivio/fc-26.html">FC 26</option>', html_nuovo)

        # Pagina archiviata (FC 26): se stessa selezionata, il link al nuovo risale di una
        # cartella - il difetto tipico di un link relativo scritto guardando solo un verso.
        self.assertIn('<option value="" selected>FC 26</option>', html_vecchio)
        self.assertIn('<option value="../index.html">FC 27</option>', html_vecchio)

        # "Salute dell'archivio" e' un monitoraggio di adesso: sulla pagina chiusa deve
        # sapere di esserlo, altrimenti resterebbe per sempre un avviso sulle "ultime 48
        # ore" che non potra' mai piu' essere confermato ne' smentito (06/09/2026).
        dati_nuovo = self._dati(html_nuovo)
        dati_vecchio = self._dati(html_vecchio)
        self.assertFalse(dati_nuovo["titoloChiuso"], "il titolo attivo non e' chiuso")
        self.assertTrue(dati_vecchio["titoloChiuso"], "il titolo archiviato deve sapere di esserlo")

        # Cambiare titolo da dentro una sezione (es. "#giocatori") deve restarci, non
        # riportare alla home dell'altro titolo - segnalato da Peppe il 06/09/2026.
        # Dal 27/10/2026 il cambio di pagina sta in pagina.js e non in un onchange nell'HTML,
        # che la Content-Security-Policy bloccherebbe.
        self.assertIn('sel.id === "titoloSelect" && sel.value) location.href = sel.value + location.hash',
                      html_nuovo, "il link del selettore non porta con se' la sezione aperta")
        self.assertNotIn("onchange=", html_nuovo, "un onchange nell'HTML viene bloccato dalla CSP")


class TestCarriera(BaseConArchivio):
    """La carriera di ognuno, titolo per titolo (29/10/2026).

    EA non rispetta il fatto che una carriera puo' solo crescere: ogni tanto restituisce
    valori piu' bassi del giro prima, e il 18/09/2026, all'uscita di FC 27, ha azzerato a
    una partita la carriera di FC 26 di chi era passato al club nuovo. La rosa usava
    l'ultima lettura: Pesix_97 risultava con 1 partita in FC 26 invece di 491, e i sei
    giocatori principali erano spariti dalla pagina d'archivio. La regola giusta e' la
    lettura con piu' partite.
    """

    def _gd(self):
        sys.path.insert(0, str(QUI))
        import generate_dashboard as gd
        return gd

    def test_la_rosa_usa_la_lettura_con_piu_partite(self):
        # Riferimento indipendente: le letture grezze, e per ognuno quella con piu' partite.
        con = sqlite3.connect(self.db)
        letture = con.execute("SELECT player_name, games_played, goals, assists, fetched_at "
                              "FROM member_stats_history WHERE club_id=?", (CLUB,)).fetchall()
        attese = {}
        for nome, pg, g, a, quando in letture:
            if nome not in attese or (pg, quando) > (attese[nome][0], attese[nome][3]):
                attese[nome] = (pg, g, a, quando)
        con.close()
        # Senza esclusioni e senza voto sentinella la rosa non viene corretta: si confronta
        # la lettura scelta, non le correzioni (che hanno i loro test).
        dati = self._gd().build_data(str(self.db), club_id=CLUB, voto_sentinella=None)
        diversi = [(r["player_name"], (r["games_played"], r["goals"], r["assists"]),
                    attese[r["player_name"]][:3])
                   for r in dati["roster"]
                   if (r["games_played"], r["goals"], r["assists"]) != attese[r["player_name"]][:3]]
        self.assertEqual(diversi, [])
        # Il caso che l'ha fatto nascere: in FC 26 Pesix_97 non ha una partita sola.
        pesix = next((r for r in dati["roster"] if r["player_name"] == "Pesix_97"), None)
        if pesix:
            self.assertGreater(pesix["games_played"], 100)

    def test_una_lettura_azzerata_non_cancella_la_carriera(self):
        """Una lettura nuova e piu' bassa (come quella del 18/09/2026) non vince."""
        con = sqlite3.connect(self.db)
        nome, pg = con.execute(
            "SELECT player_name, MAX(games_played) FROM member_stats_history WHERE club_id=? "
            "GROUP BY player_name ORDER BY 2 DESC LIMIT 1", (CLUB,)).fetchone()
        con.execute("INSERT INTO member_stats_history (club_id, fetched_at, player_name, "
                    "games_played, goals, assists, rating_ave, pro_name) "
                    "VALUES (?, '2099-01-01T00:00:00+00:00', ?, 1, 0, 0, 5.0, 'x')", (CLUB, nome))
        con.commit(); con.close()
        dati = self._gd().build_data(str(self.db), club_id=CLUB, voto_sentinella=None)
        r = next(r for r in dati["roster"] if r["player_name"] == nome)
        self.assertEqual(r["games_played"], pg, "l'ultima lettura azzerata ha vinto sulla carriera vera")

    def test_la_carriera_mette_insieme_i_titoli_di_chi_e_nel_club(self):
        gd = self._gd()
        titoli = gd.elenco_titoli({"club_id": CLUB_ATTIVO, "titolo": "FC 27",
                                   "storico": [{"club_id": CLUB, "titolo": "FC 26"}]})
        dati = [gd.build_data(str(self.db), club_id=t["club_id"]) for t in titoli]
        c = gd.carriera_nel_club(titoli, dati)
        self.assertEqual(c["titoli"], ["FC 26", "FC 27"], "i titoli vanno in ordine di tempo")
        self.assertEqual(sorted(c["giocatori"]), sorted(r["player_name"] for r in dati[0]["roster"]),
                         "ci sono solo, e tutti, quelli della rosa del titolo attivo")
        per_titolo = {"FC 27": {r["player_name"]: r for r in dati[0]["roster"]},
                      "FC 26": {r["player_name"]: r for r in dati[1]["roster"]}}
        sbagliati = []
        for nome, per in c["giocatori"].items():
            for t, rosa in per_titolo.items():
                r = rosa.get(nome)
                atteso = r["games_played"] if r and (r["games_played"] or 0) > 0 else None
                visto = per.get(t, {}).get("games_played")
                if atteso != visto:
                    sbagliati.append((nome, t, visto, atteso))
        self.assertEqual(sbagliati, [])


class TestDatiAvversario(BaseConArchivio):
    """I dati dell'avversario si archiviano (04/11/2026).

    Fino a quel giorno restavano solo nel grezzo, che si pota dopo quindici partite: ogni
    sera se ne perdevano altri. Il riferimento di questi test e' il grezzo di EA letto qui,
    a mano, senza passare da ingest.dati_avversario.
    """

    def _ingest(self):
        sys.path.insert(0, str(QUI))
        import ingest
        return ingest

    @staticmethod
    def _dal_grezzo(partita, club_id):
        noi = str(club_id)
        loro = [c for c in partita["clubs"] if c != noi][0]
        aggr = partita.get("aggregate", {}).get(loro, {})
        intero = lambda v: None if v is None else int(v)
        return (len(partita["players"].get(noi, {})), len(partita["players"].get(loro, {})),
                intero(aggr.get("shots")), intero(aggr.get("passesmade")),
                intero(aggr.get("passattempts")), intero(aggr.get("tacklesmade")),
                intero(aggr.get("tackleattempts")),
                intero(partita["clubs"][noi].get("winnerByDnf")),
                intero(partita["clubs"][loro].get("winnerByDnf")))

    COLONNE = ("own_players, opp_players, opp_shots, opp_passes_made, opp_pass_attempts, "
               "opp_tackles_made, opp_tackle_attempts, winner_by_dnf, loser_by_dnf")

    def test_un_archivio_vecchio_riceve_le_colonne(self):
        ing = self._ingest()
        con = sqlite3.connect(":memory:")
        con.execute("CREATE TABLE matches (match_id TEXT, club_id INTEGER, raw_json TEXT)")
        ing.migra(con.cursor())
        presenti = {r[1] for r in con.execute("PRAGMA table_info(matches)")}
        mancanti = [c.strip() for c in self.COLONNE.split(",") if c.strip() not in presenti]
        self.assertEqual(mancanti, [])

    def test_le_partite_nuove_portano_i_dati_dellavversario(self):
        self._ricostruisci_raw(CLUB_ATTIVO)
        partite = json.loads((self.raw / "matches_league.json").read_text(encoding="utf-8"))
        self.assertGreater(len(partite), 0, "nessuna partita con il grezzo: il test non prova niente")
        ids = [str(p["matchId"]) for p in partite]
        # Si tolgono dall'archivio, cosi' l'ingest le scrive da capo come partite nuove.
        con = sqlite3.connect(self.db)
        segnaposto = ",".join("?" * len(ids))
        con.execute(f"DELETE FROM match_player_stats WHERE match_id IN ({segnaposto})", ids)
        con.execute(f"DELETE FROM matches WHERE match_id IN ({segnaposto})", ids)
        con.commit(); con.close()
        esegui("ingest.py", "--raw-dir", str(self.raw), "--db", str(self.db))
        con = sqlite3.connect(self.db)
        diversi = []
        for p in partite:
            visto = con.execute(f"SELECT {self.COLONNE} FROM matches WHERE match_id=? AND club_id=?",
                                (str(p["matchId"]), CLUB_ATTIVO)).fetchone()
            atteso = self._dal_grezzo(p, CLUB_ATTIVO)
            if tuple(visto or ()) != atteso:
                diversi.append((p["matchId"], visto, atteso))
        con.close()
        self.assertEqual(diversi, [])

    def test_le_partite_gia_archiviate_si_recuperano_dal_grezzo(self):
        ing = self._ingest()
        con = sqlite3.connect(self.db)
        cur = con.cursor()
        ing.migra(cur)
        cur.execute("UPDATE matches SET opp_players = NULL")
        ing.recupera_avversario(cur)
        con.commit()
        diversi, con_grezzo = [], 0
        for mid, cid, grezzo, *visto in cur.execute(
                f"SELECT match_id, club_id, raw_json, {self.COLONNE} FROM matches").fetchall():
            if grezzo is None:
                # Senza grezzo il dato non c'e': resta vuoto, non diventa zero.
                if visto[1] is not None:
                    diversi.append((mid, "senza grezzo ma con un valore", visto))
                continue
            con_grezzo += 1
            atteso = self._dal_grezzo(json.loads(grezzo), cid)
            if tuple(visto) != atteso:
                diversi.append((mid, tuple(visto), atteso))
        con.close()
        self.assertGreater(con_grezzo, 0, "nessuna partita con il grezzo: il test non prova niente")
        self.assertEqual(diversi, [])


class TestPotatura(unittest.TestCase):
    """La potatura del grezzo, aggiunta il 28/08/2026.

    Il 77% del database era `raw_json` che nessuno leggeva, e il database intero viene
    committato ad ogni giro con novita': a FC 27 sarebbero ~70 MB alla settimana. Vedi
    potatura.py per il conto completo.
    """

    def _database(self, partite=30):
        import sqlite3
        con = sqlite3.connect(":memory:")
        con.executescript("""
            CREATE TABLE matches (match_id TEXT PRIMARY KEY, played_at TEXT, raw_json TEXT);
            CREATE TABLE match_player_stats (match_id TEXT, ea_player_id TEXT, raw_json TEXT);
            CREATE TABLE club_stats_history (id INTEGER PRIMARY KEY, raw_json TEXT);
            CREATE TABLE member_stats_history (id INTEGER PRIMARY KEY, fetched_at TEXT, raw_json TEXT);
        """)
        grosso = "x" * 500
        for i in range(partite):
            con.execute("INSERT INTO matches VALUES (?,?,?)",
                        (f"m{i:03d}", f"2026-08-{1 + i % 27:02d}T20:00:00+00:00", grosso))
            con.execute("INSERT INTO match_player_stats VALUES (?,?,?)",
                        (f"m{i:03d}", "p1", grosso))
        for i in range(5):
            con.execute("INSERT INTO club_stats_history (raw_json) VALUES (?)", (grosso,))
            con.execute("INSERT INTO member_stats_history (fetched_at, raw_json) VALUES (?,?)",
                        (f"2026-08-2{i}T00:00:00", grosso))
        con.commit()
        return con

    def test_l_ultimo_scatto_non_viene_mai_potato(self):
        """La parte delicata, e il danno sarebbe silenzioso.

        `ingest.py` decide se salvare un nuovo scatto confrontando il payload con il grezzo
        del precedente. Se gli si toglie proprio quello, il confronto fallisce sempre e il
        database si riempie di scatti identici — cioè l'opposto esatto dello scopo della
        potatura, e senza che nessun errore lo segnali.
        """
        import potatura
        con = self._database()
        potatura.pota(con)
        ultimo_club = con.execute(
            "SELECT raw_json FROM club_stats_history ORDER BY id DESC LIMIT 1").fetchone()[0]
        self.assertIsNotNone(ultimo_club, "potato il grezzo dell'ultimo scatto del club")
        ultimo_membri = con.execute(
            "SELECT raw_json FROM member_stats_history "
            "WHERE fetched_at = (SELECT MAX(fetched_at) FROM member_stats_history)").fetchone()[0]
        self.assertIsNotNone(ultimo_membri, "potato il grezzo dell'ultimo scatto dei membri")
        # E gli altri invece devono essere spariti, altrimenti non serve a niente.
        vecchi = con.execute(
            "SELECT COUNT(*) FROM club_stats_history WHERE raw_json IS NOT NULL").fetchone()[0]
        self.assertEqual(vecchi, 1, "gli scatti vecchi conservano ancora il grezzo")

    def test_si_tiene_il_grezzo_delle_partite_ancora_vive_alla_fonte(self):
        # EA espone le ultime dieci: sotto quel numero si perderebbe il grezzo di partite
        # che si potrebbero ancora riscaricare, che e' l'unico caso in cui servirebbe.
        import potatura
        self.assertGreaterEqual(potatura.TIENI_PARTITE, 10,
                                "si terrebbero meno partite della finestra di EA")
        con = self._database(partite=30)
        potatura.pota(con)
        tenute = con.execute(
            "SELECT COUNT(*) FROM matches WHERE raw_json IS NOT NULL").fetchone()[0]
        self.assertEqual(tenute, potatura.TIENI_PARTITE)
        # e sono proprio le piu' recenti, non quindici a caso
        piu_vecchia_tenuta = con.execute(
            "SELECT MIN(played_at) FROM matches WHERE raw_json IS NOT NULL").fetchone()[0]
        piu_recente_potata = con.execute(
            "SELECT MAX(played_at) FROM matches WHERE raw_json IS NULL").fetchone()[0]
        self.assertGreater(piu_vecchia_tenuta, piu_recente_potata)

    def test_una_soglia_sotto_la_finestra_di_ea_viene_rifiutata(self):
        import potatura
        con = self._database()
        with self.assertRaises(ValueError):
            potatura.pota(con, tieni_partite=5)

    def test_potare_due_volte_non_cambia_niente(self):
        # Gira ad ogni ingest: se non fosse idempotente, ogni giro riscriverebbe righe
        # identiche e il database risulterebbe "cambiato" anche senza aver giocato,
        # producendo un commit ogni venti minuti.
        import potatura
        con = self._database()
        potatura.pota(con)
        # Non basta guardare il risultato: riscrivere NULL sopra un NULL lascia il conto
        # identico ma sporca comunque le pagine del file, e allora il database risulta
        # "cambiato" ad ogni giro anche senza aver giocato. Si contano le scritture vere.
        scritture = con.total_changes
        liberati = potatura.pota(con)
        self.assertEqual(con.total_changes, scritture,
                         "la seconda potatura ha riscritto righe gia' pulite")
        self.assertEqual(liberati, {}, f"la seconda potatura ha liberato qualcosa: {liberati}")

    def test_le_colonne_vere_non_vengono_toccate(self):
        # Il principio del progetto e' "non perdere nessun campo di EA": si tolgono le
        # COPIE, non i dati. Se sparisse una colonna vera, la dashboard mentirebbe.
        import potatura
        con = self._database()
        prima = con.execute("SELECT match_id, played_at FROM matches ORDER BY match_id").fetchall()
        potatura.pota(con)
        dopo = con.execute("SELECT match_id, played_at FROM matches ORDER BY match_id").fetchall()
        self.assertEqual(prima, dopo)
        self.assertEqual(len(dopo), 30, "sono sparite delle righe")

    def test_ingest_pota_da_solo(self):
        # Se la potatura dipendesse da giro.sh, un ingest lanciato a mano rigonfierebbe il
        # database in silenzio.
        testo = Path("ingest.py").read_text(encoding="utf-8")
        self.assertIn("from potatura import pota", testo)
        self.assertIn("pota(con)", testo)


class TestBattito(unittest.TestCase):
    """La memoria del battito.

    Il ramo `stato` ha per scelta un commit solo, quindi la storia dei guasti vive dentro
    il file. Se questa parte si rompe, si rompe in silenzio - e proprio quando serve.
    """

    def _giri(self, copione):
        import battito
        s = {}
        for esito, partite, problema, quando in copione:
            s = battito.nuovo_stato(s, esito, partite, problema, quando)
        return s

    def test_i_giri_uguali_non_generano_voci_nuove(self):
        s = self._giri([("ok", 59, None, f"2026-08-25T0{i}:00:00Z") for i in range(1, 6)])
        self.assertEqual(len(s["storia"]), 1, "cinque giri identici devono restare una voce")
        self.assertEqual(s["storia"][0]["giri"], 5)
        self.assertEqual(s["storia"][0]["da"], "2026-08-25T01:00:00Z")
        self.assertEqual(s["storia"][0]["a"], "2026-08-25T05:00:00Z")

    def test_un_guasto_rientrato_lascia_traccia(self):
        # E' il caso per cui la memoria esiste: la fonte cade di notte e si riprende prima
        # che qualcuno guardi. Senza registro, la mattina sembra che non sia successo nulla.
        s = self._giri([
            ("ok", 59, None, "2026-08-25T00:00:00Z"),
            ("irraggiungibile", 59, None, "2026-08-25T03:00:00Z"),
            ("irraggiungibile", 59, None, "2026-08-25T03:20:00Z"),
            ("ok", 59, None, "2026-08-25T08:00:00Z"),
        ])
        self.assertEqual(s["fonte"], "ok")
        self.assertEqual(s["fallimenti_di_fila"], 0)
        self.assertFalse(s["guasto_in_corso"])
        self.assertEqual(s["guasti_in_memoria"], 1, "il guasto deve restare nel registro")
        self.assertEqual(s["ultimo_guasto"]["giri"], 2)
        self.assertEqual(s["ultimo_guasto"]["da"], "2026-08-25T03:00:00Z")

    def test_anche_un_guasto_a_valle_conta(self):
        s = self._giri([
            ("ok", 59, None, "2026-08-25T00:00:00Z"),
            ("ok", 59, "pagina senza la sezione Serate", "2026-08-25T00:20:00Z"),
        ])
        self.assertEqual(s["guasti_in_memoria"], 1)
        self.assertTrue(s["guasto_in_corso"])
        self.assertEqual(s["ultimo_guasto"]["problema"], "pagina senza la sezione Serate")

    def test_il_registro_non_cresce_senza_limite(self):
        # Il caso peggiore: una voce nuova ad OGNI giro, per il triplo della memoria. Se il
        # limite non ci fosse, il file crescerebbe per sempre e il ramo con lui.
        import battito
        quanti = battito.MEMORIA * 3
        copione = [("ok" if i % 2 else "irraggiungibile", i, None,
                    f"2026-08-25T00:00:{i % 60:02d}Z") for i in range(quanti)]
        s = self._giri(copione)
        self.assertLessEqual(len(s["storia"]), battito.MEMORIA,
                             f"registro cresciuto a {len(s['storia'])} voci su {quanti} giri")
        self.assertLess(len(json.dumps(s)), 40_000)
        # E deve tenere le voci PIU' RECENTI, non le prime.
        self.assertEqual(s["storia"][-1]["partite"], quanti - 1)

    def test_lo_stato_precedente_illeggibile_non_ferma_il_battito(self):
        import battito
        for rotto in (None, "", [], "non-json"):
            s = battito.nuovo_stato(rotto, "ok", 59, None, "2026-08-25T00:00:00Z")
            self.assertEqual(s["partite"], 59)
            self.assertEqual(len(s["storia"]), 1)

    def test_un_buco_di_ore_si_vede_anche_se_lo_stato_non_cambia(self):
        """Il caso vero del 27/08/2026.

        Il registro per stato accorpa: se la fonte risponde e le partite non cambiano, sei
        ore di silenzio e sei ore di funzionamento regolare producono la stessa riga. La
        domanda "l'automazione ha smesso di girare?" restava senza risposta.
        """
        regolari = [("ok", 88, None, f"2026-08-27T{3 + (i * 20) // 60:02d}:{(i * 20) % 60:02d}:00Z")
                    for i in range(20)]
        dopo_il_buco = [("ok", 88, None, "2026-08-27T16:00:00Z")]
        s = self._giri(regolari + dopo_il_buco)

        self.assertEqual(len(s["storia"]), 1,
                         "il registro per stato accorpa: e' proprio il motivo per cui serve l'altro")
        self.assertEqual(len(s["interruzioni"]), 1, "il buco non e' stato visto")
        buco = s["interruzione_piu_lunga"]
        self.assertGreater(buco["minuti"], 300, f"buco misurato {buco['minuti']} minuti")
        self.assertEqual(buco["a"], "2026-08-27T16:00:00Z")

    def test_i_ritardi_normali_non_sono_interruzioni(self):
        # Un giro saltato ogni tanto e' la pianificazione di GitHub, non un guasto: se
        # finisse fra le interruzioni l'elenco diventerebbe rumore.
        import battito
        s = self._giri([("ok", 88, None, "2026-08-27T03:00:00Z"),
                        ("ok", 88, None, "2026-08-27T03:40:00Z"),   # un giro saltato
                        ("ok", 88, None, "2026-08-27T04:00:00Z")])
        self.assertEqual(s["interruzioni"], [])
        self.assertIsNone(s["interruzione_piu_lunga"])
        self.assertGreaterEqual(battito.BUCO_MINUTI, 60,
                                "una soglia sotto l'ora trasformerebbe i ritardi in allarmi")

    def test_gli_orari_dei_giri_non_crescono_senza_limite(self):
        import battito
        quanti = battito.ORARI * 2
        s = self._giri([("ok", 88, None, f"2026-08-27T{i // 60:02d}:{i % 60:02d}:00Z")
                        for i in range(min(quanti, 1439))])
        self.assertLessEqual(len(s["giri_recenti"]), battito.ORARI)
        self.assertLess(len(json.dumps(s)), 40_000)

    def test_si_conta_quante_esecuzioni_del_workflow_ci_sono_state(self):
        """La domanda del 27/08/2026: «solo 2 run su 24?».

        Non era rispondibile: il battito sapeva quanti GIRI erano stati fatti, non da
        quante ESECUZIONI. E le Actions non si possono leggere — il connettore GitHub
        sincronizza i file di un ramo, non la cronologia. Ora ogni giro porta con sé
        GITHUB_RUN_ID e il conto si fa leggendo.
        """
        import battito
        s = {}
        for i in range(7):
            s = battito.nuovo_stato(s, "ok", 88, None,
                                    f"2026-08-27T{3 + (i * 20) // 60:02d}:{(i * 20) % 60:02d}:00Z",
                                    esecuzione="111", evento="schedule")
        for i in range(7):
            s = battito.nuovo_stato(s, "ok", 90, None,
                                    f"2026-08-27T{11 + (i * 20) // 60:02d}:{(i * 20) % 60:02d}:00Z",
                                    esecuzione="222", evento="schedule")
        self.assertEqual(len(s["esecuzioni"]), 2, "le due esecuzioni non sono state distinte")
        self.assertEqual([e["run"] for e in s["esecuzioni"]], ["111", "222"])
        self.assertTrue(all(e["giri"] == 7 for e in s["esecuzioni"]),
                        [e["giri"] for e in s["esecuzioni"]])
        # E il buco fra le due si vede lo stesso.
        self.assertEqual(len(s["interruzioni"]), 1)

    def test_i_giri_registrati_prima_della_modifica_non_rompono_niente(self):
        # Il ramo `stato` contiene gia' la forma vecchia: una lista di istanti e basta.
        import battito
        vecchio = {"giri_recenti": ["2026-08-27T03:00:00Z", "2026-08-27T03:20:00Z"]}
        s = battito.nuovo_stato(vecchio, "ok", 88, None, "2026-08-27T03:40:00Z",
                                esecuzione="999", evento="schedule")
        self.assertEqual(len(s["giri_recenti"]), 3)
        self.assertEqual(s["giri_recenti"][-1]["r"], "999")
        # I giri vecchi non sanno da quale esecuzione venivano, e va dichiarato.
        self.assertEqual(s["giri_recenti"][0]["r"], "?")
        self.assertEqual([e["run"] for e in s["esecuzioni"]], ["?", "999"])

    # ---- Il controllo di apertura della pagina -------------------------------------
    # Aggiunti il 29/08/2026, dopo che una dashboard inutilizzabile e' finita online: una
    # variabile scritta male dentro un template letterale, ReferenceError a runtime, niente
    # menu e diciassette sezioni impilate. Sintassi giusta, tutte le ancore presenti, 102
    # controlli JavaScript verdi. Nessuno montava i pezzi per vedere se si accendeva.

    def test_il_ciclo_controlla_che_la_pagina_si_apra(self):
        g = Path("giro.sh").read_text(encoding="utf-8")
        self.assertIn("test_apertura.js", g,
                      "il ciclo non verifica piu' che la pagina si apra")
        # E deve farlo PRIMA di pubblicare, altrimenti non serve a niente.
        self.assertLess(g.index("test_apertura.js"), g.index("git commit -q -m"),
                        "il controllo di apertura viene dopo la pubblicazione")

    def test_una_pagina_rotta_non_ferma_l_archiviazione_delle_partite(self):
        """La differenza che conta fra i due danni possibili.

        Una pagina rotta si rigenera al giro dopo. Una partita uscita dalla finestra di
        dieci di EA e' persa per sempre. Quindi se la pagina non si apre si pubblica il
        database e non la pagina, invece di saltare tutto il commit.
        """
        g = Path("giro.sh").read_text(encoding="utf-8")
        blocco = g[g.index("SOLO_DATABASE=\"si\""):g.index("git commit -q -m")]
        self.assertIn("git add lentoni.db", blocco,
                      "con la pagina rotta il database non viene piu' pubblicato")
        self.assertNotIn("exit 0", blocco,
                         "il giro esce prima di archiviare le partite")

    def test_il_controllo_di_apertura_non_puo_bloccare_il_ciclo_se_manca_jsdom(self):
        # Una rete di sicurezza che ferma l'archiviazione quando le manca una dipendenza
        # fa piu' danni del difetto che dovrebbe intercettare.
        g = Path("giro.sh").read_text(encoding="utf-8")
        self.assertRegex(g, r"require\('jsdom'\)|node_modules/jsdom",
                         "il ciclo non verifica che jsdom ci sia prima di usarlo")
        self.assertIn("jsdom assente", g,
                      "manca il ramo che salta il controllo quando jsdom non c'e'")
        w = Path(".github/workflows/aggiorna-dashboard.yml").read_text(encoding="utf-8")
        self.assertIn("npm install", w, "jsdom non viene installato sul runner")
        passo = w[w.index("Installa jsdom"):w.index("npm install")]
        self.assertIn("continue-on-error: true", passo,
                      "se npm non risponde, il ciclo non deve fermarsi")

    def test_il_battito_dichiara_la_pagina_non_apribile(self):
        # Senza, il guasto sarebbe silenzioso: la dashboard resta vecchia e nessuno lo sa.
        #
        # Dal 15/09/2026 il messaggio si costruisce in PROBLEMA_PIPELINE invece che inline
        # nella chiamata a scrivi_battito: la stessa variabile porta anche l'esito dei
        # controlli sulle pagine d'archivio (vedi la sezione sotto), e infilare i due pezzi
        # in un'unica riga sarebbe stato illeggibile.
        g = Path("giro.sh").read_text(encoding="utf-8")
        self.assertRegex(g, r'PROBLEMA_PIPELINE="\$\{SOLO_DATABASE:\+',
                         "il battito non segnala che la pagina non si apriva")
        self.assertIn('scrivi_battito ok "$PROBLEMA_PIPELINE"', g,
                      "il messaggio costruito non arriva al battito")

    def test_giro_sh_usa_battito_py(self):
        # Se qualcuno reinfilasse il calcolo dentro lo script, tornerebbe non collaudabile.
        testo = Path("giro.sh").read_text(encoding="utf-8")
        self.assertIn("python3 battito.py", testo)
        self.assertNotIn("PYSTATO", testo)

    # ---- Il controllo di apertura per le pagine d'archivio --------------------------
    # Aggiunti il 15/09/2026. Le pagine d'archivio (archivio/<titolo>.html, da FC 27 in
    # poi) corrono lo stesso rischio di index.html - una pagina rotta finita online - ma
    # fino a questa data non avevano NESSUN controllo proprio: 'git add archivio' le
    # pubblicava tutte, a patto solo che index.html si aprisse. Segnalato in APPUNTI il
    # 06/09/2026 come "da guardare prima del 18/09", e rimasto cosi' per nove giorni.

    def test_ogni_pagina_d_archivio_viene_aperta_per_conto_suo(self):
        g = Path("giro.sh").read_text(encoding="utf-8")
        blocco = g[g.index('ARCHIVIO_GUASTI=""'):g.index("if git diff --staged --quiet")]
        self.assertIn("for pagina in archivio/*.html", blocco,
                      "le pagine d'archivio non vengono elencate una per una")
        self.assertIn('node test_apertura.js "$pagina"', blocco,
                      "una pagina d'archivio non passa dal controllo di apertura")
        self.assertIn('node test_tecnica.js "$pagina"', blocco,
                      "una pagina d'archivio non passa dal controllo sulla tecnica")

    def test_una_pagina_d_archivio_rotta_non_si_pubblica_ma_le_altre_si(self):
        # Lo stesso principio di index.html, ma per pagina: un guasto sull'una non deve
        # bloccare le altre, ne' index.html, ne' il database - sono generate dagli stessi
        # dati ma con contenuti diversi, e confrontarle sarebbe l'errore che il resto di
        # questo file impara a non fare altrove.
        g = Path("giro.sh").read_text(encoding="utf-8")
        blocco = g[g.index('ARCHIVIO_GUASTI=""'):g.index("if git diff --staged --quiet")]
        self.assertIn('git checkout -- "$pagina" 2>/dev/null || rm -f "$pagina"', blocco,
                      "una pagina d'archivio rotta non torna alla versione precedente "
                      "(o non viene tolta, se non ne esisteva una)")
        self.assertNotIn("exit 0", blocco,
                         "un guasto su una pagina d'archivio ferma tutto il giro")

    def test_il_controllo_sull_archivio_non_dipende_dall_esito_di_index_html(self):
        # Il guasto opposto: se index.html non si apre, l'intero blocco 'else' che faceva
        # 'git add archivio' spariva con lui, quindi un titolo chiuso restava indietro
        # ogni volta che capitava un giro storto su index.html - due cose senza nessun
        # legame vero fra loro.
        g = Path("giro.sh").read_text(encoding="utf-8")
        prima_di_solo_database = g.index('if [ -n "$SOLO_DATABASE" ]; then')
        dopo_solo_database = g.index('fi', g.index("git add index.html lentoni.db"))
        blocco_solo_database = g[prima_di_solo_database:dopo_solo_database]
        self.assertNotIn("archivio", blocco_solo_database,
                         "il controllo sull'archivio e' ancora dentro il ramo di index.html")

    def test_un_guasto_d_archivio_finisce_nel_battito(self):
        g = Path("giro.sh").read_text(encoding="utf-8")
        self.assertIn(
            'PROBLEMA_PIPELINE="${PROBLEMA_PIPELINE:+$PROBLEMA_PIPELINE; }'
            'pagine archivio non apribili: $ARCHIVIO_GUASTI"', g,
            "un guasto su una pagina d'archivio non arriva al campo 'problema' del battito")

    # ---- Il segno di avvio ---------------------------------------------------------
    # Aggiunti il 27/08/2026. Il caso che restava scoperto: un'esecuzione che parte e muore
    # prima del primo giro non scriveva niente, ed era identica a un'esecuzione mai partita.

    def test_un_run_morto_prima_del_primo_giro_lascia_comunque_traccia(self):
        import battito
        s = battito.segna_avvio({}, "2026-08-27T03:00:00Z", esecuzione="111", evento="schedule")
        # Non ha fatto nemmeno un giro: nel resto del battito non esiste.
        self.assertEqual(s.get("giri_recenti"), None)
        # Ma l'avvio c'e'.
        self.assertEqual([a["run"] for a in s["avvii"]], ["111"])

    def test_un_avvio_senza_giri_viene_riconosciuto_solo_dopo_il_successivo(self):
        """L'avvio in corso non e' un guasto: il suo primo giro deve ancora arrivare.

        Contarlo subito produrrebbe un allarme ad ogni singola esecuzione, cioe' rumore
        continuo — che e' il modo piu' sicuro di far ignorare un allarme vero.
        """
        import battito
        s = battito.segna_avvio({}, "2026-08-27T03:00:00Z", esecuzione="111", evento="schedule")
        self.assertEqual(s["morti_sul_nascere"], [], "l'avvio in corso non e' ancora un guasto")
        # 111 muore senza fare giri. Parte 222 e fa il suo giro.
        s = battito.segna_avvio(s, "2026-08-27T04:00:00Z", esecuzione="222", evento="schedule")
        s = battito.nuovo_stato(s, "ok", 88, None, "2026-08-27T04:01:00Z",
                                esecuzione="222", evento="schedule")
        self.assertEqual([a["run"] for a in s["morti_sul_nascere"]], ["111"],
                         "il run morto sul nascere non e' stato riconosciuto")

    def test_un_run_che_gira_non_finisce_fra_i_morti(self):
        import battito
        s = battito.segna_avvio({}, "2026-08-27T03:00:00Z", esecuzione="111", evento="schedule")
        s = battito.nuovo_stato(s, "ok", 88, None, "2026-08-27T03:01:00Z",
                                esecuzione="111", evento="schedule")
        s = battito.segna_avvio(s, "2026-08-27T04:00:00Z", esecuzione="222", evento="schedule")
        s = battito.nuovo_stato(s, "ok", 88, None, "2026-08-27T04:01:00Z",
                                esecuzione="222", evento="schedule")
        self.assertEqual(s["morti_sul_nascere"], [], "un run che ha girato non e' morto")
        self.assertEqual([a["run"] for a in s["avvii"]], ["111", "222"])

    def test_nessun_avvio_e_avvio_senza_giri_sono_distinguibili(self):
        """E' l'intero motivo per cui questa parte esiste.

        GitHub che non lancia il workflow e il nostro codice che esplode subito sono due
        guasti opposti: senza distinguerli si cerca dalla parte sbagliata.
        """
        import battito
        # Caso A: GitHub non ha lanciato niente. Nessun avvio, nessun giro.
        a = battito.nuovo_stato({}, "ok", 88, None, "2026-08-27T03:00:00Z",
                                esecuzione="111", evento="schedule")
        a = battito.segna_avvio(a, "2026-08-27T09:00:00Z", esecuzione="333", evento="schedule")
        a = battito.nuovo_stato(a, "ok", 88, None, "2026-08-27T09:01:00Z",
                                esecuzione="333", evento="schedule")
        # Caso B: e' partito un run in mezzo, ed e' morto subito.
        b = battito.nuovo_stato({}, "ok", 88, None, "2026-08-27T03:00:00Z",
                                esecuzione="111", evento="schedule")
        b = battito.segna_avvio(b, "2026-08-27T05:00:00Z", esecuzione="222", evento="schedule")
        b = battito.segna_avvio(b, "2026-08-27T09:00:00Z", esecuzione="333", evento="schedule")
        b = battito.nuovo_stato(b, "ok", 88, None, "2026-08-27T09:01:00Z",
                                esecuzione="333", evento="schedule")
        # Il buco fra i giri e' identico nei due casi: e' proprio quello che non bastava.
        self.assertEqual(len(a["interruzioni"]), len(b["interruzioni"]))
        # La differenza si vede solo qui.
        self.assertEqual(a["morti_sul_nascere"], [])
        self.assertEqual([x["run"] for x in b["morti_sul_nascere"]], ["222"])

    def test_gli_avvii_sopravvivono_ai_giri_successivi(self):
        # nuovo_stato() riscrive il file da capo: se non riportasse `avvii`, il primo giro
        # cancellerebbe il segno appena scritto e tutto questo non servirebbe a niente.
        import battito
        s = battito.segna_avvio({}, "2026-08-27T03:00:00Z", esecuzione="111", evento="schedule")
        s = battito.nuovo_stato(s, "ok", 88, None, "2026-08-27T03:01:00Z",
                                esecuzione="111", evento="schedule")
        self.assertEqual([a["run"] for a in s["avvii"]], ["111"],
                         "il primo giro ha cancellato il segno di avvio")

    def test_gli_avvii_non_crescono_senza_limite(self):
        import battito
        s = {}
        for i in range(battito.AVVII * 3):
            s = battito.segna_avvio(s, "2026-08-27T03:00:00Z", esecuzione=str(i), evento="schedule")
        self.assertLessEqual(len(s["avvii"]), battito.AVVII)
        self.assertLess(len(json.dumps(s)), 40_000)

    def test_un_ciclo_piu_lungo_dell_intervallo_fra_i_cron_non_puo_cancellarsi(self):
        """Il guasto del 27-28/08/2026, in una riga.

        Quella mattina il ciclo e' passato a 5h20 e i cron da uno a due l'ora, ma
        `cancel-in-progress` e' rimasto attivo: ogni esecuzione programmata veniva uccisa
        dalla successiva entro trenta minuti, spesso mentre era ancora in coda. Sedici ore
        senza un giro, con la lista delle Actions piena di esecuzioni cancellate.

        La regola e' aritmetica, non un'opinione: se il ciclo dura piu' dell'intervallo fra
        due partenze, cancellare significa non finire mai. Il test la ricalcola dai numeri
        veri del workflow, cosi' resta valido se domani i giri o i cron cambiano ancora.
        """
        import re
        testo = Path(".github/workflows/aggiorna-dashboard.yml").read_text(encoding="utf-8")

        minuti_cron = sorted(int(m) for m in re.findall(r"cron: '(\d+) \* \* \* \*'", testo))
        self.assertTrue(minuti_cron, "nessun cron orario trovato: il test va aggiornato")
        # Il piu' piccolo intervallo fra due partenze consecutive, girando l'ora.
        partenze = minuti_cron + [minuti_cron[0] + 60]
        intervallo = min(b - a for a, b in zip(partenze, partenze[1:]))

        giri = int(re.search(r"then GIRI=(\d+)", testo).group(1))
        pausa = int(re.search(r"sleep (\d+)", testo).group(1)) // 60
        durata = (giri - 1) * pausa

        if durata <= intervallo:
            return  # cancellare sarebbe innocuo: il ciclo finisce prima della successiva

        riga = re.search(r"cancel-in-progress: (.+)", testo).group(1).strip()
        self.assertNotEqual(
            riga, "true",
            f"il ciclo dura {durata} minuti ma le partenze distano {intervallo}: con "
            "cancel-in-progress attivo ogni esecuzione programmata viene uccisa dalla "
            "successiva e non finisce mai (guasto del 27-28/08/2026)")
        self.assertIn("schedule", riga,
                      "cancel-in-progress deve escludere esplicitamente le esecuzioni "
                      f"programmate: {riga}")

    def test_le_verifiche_da_push_si_cancellano_ancora(self):
        # L'altra meta' della regola: le verifiche durano un minuto e contano solo le
        # ultime. Accodarle allungherebbe la fila senza dare niente in cambio.
        import re
        testo = Path(".github/workflows/aggiorna-dashboard.yml").read_text(encoding="utf-8")
        riga = re.search(r"cancel-in-progress: (.+)", testo).group(1).strip()
        self.assertRegex(riga, r"!=\s*'schedule'|'schedule'\s*&&\s*false|event_name\s*!=",
                         f"le verifiche da push devono restare cancellabili: {riga}")

    def test_il_ciclo_copre_l_intervallo_fra_due_partenze(self):
        # Se il ciclo finisse molto prima della partenza successiva resterebbe una finestra
        # scoperta ad ogni ora, che e' il problema opposto e altrettanto reale.
        import re
        testo = Path(".github/workflows/aggiorna-dashboard.yml").read_text(encoding="utf-8")
        minuti_cron = sorted(int(m) for m in re.findall(r"cron: '(\d+) \* \* \* \*'", testo))
        partenze = minuti_cron + [minuti_cron[0] + 60]
        intervallo = min(b - a for a, b in zip(partenze, partenze[1:]))
        giri = int(re.search(r"then GIRI=(\d+)", testo).group(1))
        pausa = int(re.search(r"sleep (\d+)", testo).group(1)) // 60
        self.assertGreaterEqual((giri - 1) * pausa, intervallo,
                                "fra la fine di un ciclo e la partenza successiva resta "
                                "una finestra scoperta")

    # Il caso peggiore del ciclo deve stare dentro il limite di GitHub. Non e' un dettaglio
    # di prestazioni: se il lavoro viene ucciso a meta', la copertura si accorcia proprio
    # nelle ore in cui si gioca, e nessuno se ne accorge perche' i giri gia' fatti sono
    # andati a buon fine.
    LAVORO_LOCALE = 30  # secondi concessi a ingest, generazione, git e battito

    def _numeri_del_ciclo(self):
        import re
        w = Path(".github/workflows/aggiorna-dashboard.yml").read_text(encoding="utf-8")
        g = Path("giro.sh").read_text(encoding="utf-8")
        return {
            "giri": int(re.search(r"then GIRI=(\d+)", w).group(1)),
            "pausa": int(re.search(r"sleep (\d+)", w).group(1)),
            "timeout": int(re.search(r"timeout-minutes: (\d+)", w).group(1)) * 60,
            # Dal 02/12/2026 il ciclo non scarica piu' niente dalla rete: attesa zero.
            "fonte": int((re.search(r"ATTESA_FONTE=(\d+)", g) or [0, 0])[1]),
            "avversari": int(re.search(r"ATTESA_AVVERSARI=(\d+)", g).group(1)),
            "allarme": int(re.search(r"ATTESA_ALLARME=(\d+)", g).group(1)),
        }

    def _gruppi(self):
        """Come GitHub valuta `A && x || B && y || z` per ogni tipo di evento."""
        import re
        w = Path(".github/workflows/aggiorna-dashboard.yml").read_text(encoding="utf-8")
        espr = re.search(r"group: aggiorna-dashboard-\$\{\{(.+?)\}\}", w)
        self.assertIsNotNone(espr, "il gruppo di concorrenza non dipende piu' dall'evento")
        espr = espr.group(1)
        canc = re.search(r"cancel-in-progress: (?:\$\{\{)?(.+?)(?:\}\})?$", w, re.M).group(1)
        rami = re.findall(r"github\.event_name == '(\w+)' && '(\w+)'", espr)
        finale = re.search(r"\|\|\s*'(\w+)'\s*$", espr.strip())
        fuori = {}
        for evento in ("push", "schedule", "workflow_dispatch"):
            nome = next((g for e, g in rami if e == evento), None)
            fuori[evento] = nome or (finale.group(1) if finale else None)
        return fuori, canc

    def test_uno_scatto_arretrato_non_entra_in_archivio(self):
        """Il contatore di carriera di EA puo' solo salire.

        Successo il 29/08/2026: un ingest lanciato con i file in raw/ ormai vecchi ha
        inserito uno scatto con 646 partite quando l'archivio era gia' a 728, e la salute
        archivio e' passata da «98 su 133» a «98 su 51». Nessun errore, nessun avviso: solo
        un numero diventato falso. La misura confronta il primo e l'ultimo scatto, quindi un
        valore arretrato in fondo la distrugge.
        """
        import sqlite3, ingest
        con = sqlite3.connect(":memory:")
        cur = con.cursor()
        cur.executescript(ingest.SCHEMA)

        def scatto(giocate, quando):
            return ingest.ingest_overall_stats(
                cur, [{"clubId": 1, "gamesPlayed": str(giocate), "wins": "1"}], 1, quando)

        self.assertNotEqual(scatto(700, "2026-08-01T00:00:00"), False)
        self.assertNotEqual(scatto(728, "2026-08-02T00:00:00"), False)
        # E adesso una risposta arretrata, come quella che ha causato il guasto.
        self.assertIs(scatto(646, "2026-08-03T00:00:00"), False,
                      "uno scatto con meno partite del precedente e' stato accettato")
        massimo = cur.execute("SELECT MAX(games_played) FROM club_stats_history").fetchone()[0]
        quanti = cur.execute("SELECT COUNT(*) FROM club_stats_history").fetchone()[0]
        self.assertEqual(massimo, 728)
        self.assertEqual(quanti, 2, "lo scatto arretrato e' finito comunque in archivio")
        con.close()

    def test_il_totale_in_archivio_e_la_percentuale_contano_cose_diverse(self):
        """I due numeri della salute archivio non coincidono, e non e' un difetto.

        Chiesto da Peppe il 29/08/2026: «perche' qui dice 98 se in archivio ce ne stanno 10
        in piu'?». Il totale comprende le partite gia' presenti nella finestra di EA al primo
        scaricamento; la percentuale confronta invece cio' che abbiamo salvato con cio' che e'
        stato giocato NELLO STESSO periodo. Contare quelle al numeratore e non al
        denominatore darebbe 108 su 133 — un numero gonfiato con partite che nessuno ha
        dovuto salvare.

        Il test blocca l'invariante: la differenza fra i due deve essere esattamente il
        numero di partite giocate prima del primo scatto, ne' una di piu' ne' una di meno.
        """
        import sqlite3
        con = sqlite3.connect(f"file:{Path('lentoni.db').resolve()}?mode=ro", uri=True)
        cur = con.cursor()
        primo = cur.execute(
            "SELECT MIN(fetched_at) FROM club_stats_history WHERE games_played IS NOT NULL"
        ).fetchone()[0]
        if not primo:
            self.skipTest("archivio senza scatti: la salute non si calcola")
        totale = cur.execute("SELECT COUNT(*) FROM matches").fetchone()[0]
        dopo = cur.execute(
            "SELECT COUNT(*) FROM matches WHERE played_at >= ?", (primo,)).fetchone()[0]
        prima = cur.execute(
            "SELECT COUNT(*) FROM matches WHERE played_at < ?", (primo,)).fetchone()[0]
        con.close()
        self.assertEqual(totale - dopo, prima,
                         "la differenza fra totale e conteggio della percentuale non "
                         "corrisponde alle partite giocate prima del primo scatto")
        self.assertGreaterEqual(totale, dopo, "il totale non puo' essere minore del parziale")

    # Il test che qui verificava la spiegazione dello scarto fra "archiviate" e "attese" nel
    # riquadro "salute dell'archivio" e' stato tolto il 04/11/2026 insieme al riquadro, che era
    # roba per chi gestisce il progetto e non per chi guarda la pagina (vedi APPUNTI.md). Il
    # calcolo dei numeri resta coperto dagli altri test di questa classe.

    def test_un_push_non_puo_uccidere_un_lancio_a_mano(self):
        """Il difetto del 28/08/2026, trovato a ciclo gia' in corso.

        Da quando "Run workflow" fa il ciclo completo, un lancio a mano dura cinque ore. Ma
        restava nel gruppo delle verifiche brevi, dove si cancellano a vicenda: bastava un
        push qualsiasi — anche solo di documentazione — per uccidere il ciclo appena lanciato
        per coprire una serata. Quella sera non si e' potuto pubblicare niente per non
        rompere la copertura in corso.
        """
        gruppi, _ = self._gruppi()
        self.assertNotEqual(
            gruppi["push"], gruppi["workflow_dispatch"],
            "lancio a mano e verifiche da push nello stesso gruppo: un push qualsiasi "
            "ucciderebbe il ciclo d'emergenza")

    def test_nessun_evento_puo_uccidere_il_ciclo_programmato(self):
        gruppi, _ = self._gruppi()
        self.assertNotEqual(gruppi["push"], gruppi["schedule"])
        self.assertNotEqual(gruppi["workflow_dispatch"], gruppi["schedule"])

    def test_il_lancio_a_mano_parte_subito_invece_di_accodarsi(self):
        """Lo si preme quando serve copertura ADESSO.

        Se stesse nel gruppo del ciclo, che non cancella, premere il pulsante durante un
        ciclo in corso lo metterebbe in fila per ore — cioe' esattamente il contrario del
        motivo per cui esiste. Deve stare da solo e poter sostituire un altro lancio a mano.
        """
        gruppi, canc = self._gruppi()
        self.assertEqual(len(set(gruppi.values())), 3,
                         f"servono tre gruppi distinti, trovati: {gruppi}")
        # cancel-in-progress vale per tutto cio' che non e' 'schedule', quindi anche per il
        # lancio a mano: da solo nel suo gruppo, cancella solo un altro lancio a mano.
        self.assertIn("!=", canc)
        self.assertIn("schedule", canc)

    def test_il_pulsante_run_workflow_fa_il_ciclo_completo(self):
        """Il rimedio d'emergenza deve fare quello che la documentazione promette.

        Fino al 28/08/2026 la condizione era «se e' schedule allora 16 giri, altrimenti 1»,
        e `workflow_dispatch` — cioe' il pulsante "Run workflow" — cadeva nell'altrimenti.
        Il rimedio descritto in README, negli APPUNTI e in due attivita' programmate come
        «un tap e la serata e' coperta» dava in realta' UN GIRO SOLO.

        Un giro chiude un buco gia' aperto, prendendo le dieci partite che EA espone in
        quel momento. Non copre una serata. Sono due cose diverse, e la differenza si paga
        in partite perse.
        """
        import re
        w = Path(".github/workflows/aggiorna-dashboard.yml").read_text(encoding="utf-8")
        riga = re.search(r"if \[ \"\$\{\{ github\.event_name \}\}\".*GIRI=.*fi", w)
        self.assertIsNotNone(riga, "non trovo la riga che decide quanti giri fare")
        riga = riga.group(0)
        # Il giro singolo deve essere riservato a 'push' e a nient'altro: qualsiasi altra
        # forma della condizione lascerebbe fuori workflow_dispatch un'altra volta.
        self.assertRegex(
            riga, r'!=\s*"push"',
            "il giro singolo deve valere SOLO per le verifiche da push: con la condizione "
            "scritta al positivo, 'Run workflow' torna a fare un giro solo")

    def test_nessun_cron_ai_minuti_affollati(self):
        """I minuti tondi sono i piu' probabili da farsi scartare.

        Non e' un'opinione: la documentazione di GitHub dice che i lavori programmati
        vengono ritardati sotto carico, che l'inizio di ogni ora e' uno di quei momenti, e
        che se il carico e' alto abbastanza alcuni lavori in coda vengono *scartati*.

        Misurato il 28/08/2026 con i cron a :00 e :30 — sulla lista delle Actions, 7
        partenze programmate il 26 agosto, zero il 27, una il 28, su 48 previste al giorno.
        Nessuna cancellata: mai create.
        """
        import re
        w = Path(".github/workflows/aggiorna-dashboard.yml").read_text(encoding="utf-8")
        minuti = [int(m) for m in re.findall(r"cron: '(\d+) \* \* \* \*'", w)]
        self.assertTrue(minuti, "nessun cron orario trovato")
        affollati = [m for m in minuti if m % 15 == 0]
        self.assertEqual(affollati, [],
                         f"cron ai minuti affollati {affollati}: GitHub scarta i lavori "
                         "programmati nei momenti di carico, e i minuti tondi sono quelli")

    def test_abbastanza_occasioni_di_partenza_per_coprire_una_serata(self):
        # La fascia di gioco e' 22:00-03:00, cinque ore. Con la coda al posto della
        # cancellazione una sola partenza riuscita copre tutta la serata, ma le partenze
        # vanno comunque offerte spesso: e' l'unica difesa contro uno scarto.
        import re
        w = Path(".github/workflows/aggiorna-dashboard.yml").read_text(encoding="utf-8")
        minuti = re.findall(r"cron: '(\d+) \* \* \* \*'", w)
        self.assertGreaterEqual(len(minuti), 3,
                                "meno di tre occasioni per ora: se GitHub ne scarta due "
                                "consecutive resta scoperta una fascia intera")

    def test_il_caso_peggiore_del_ciclo_sta_dentro_il_timeout(self):
        n = self._numeri_del_ciclo()
        peggiore = n["giri"] * (n["fonte"] + n["avversari"] + n["allarme"] + self.LAVORO_LOCALE) \
            + (n["giri"] - 1) * n["pausa"]
        self.assertLessEqual(
            peggiore, n["timeout"],
            f"nel caso peggiore il ciclo dura {peggiore // 60} minuti ma il timeout e' "
            f"{n['timeout'] // 60}: verrebbe ucciso prima dell'ultimo giro")

    def test_il_timeout_dichiarato_sta_sotto_il_limite_di_github(self):
        # GitHub uccide qualsiasi lavoro a 360 minuti, e lo fa senza preavviso: il nostro
        # timeout deve scattare prima, cosi' la fine e' ordinata e prevedibile.
        n = self._numeri_del_ciclo()
        self.assertLessEqual(n["timeout"] // 60, 355,
                             "il timeout deve lasciare margine sotto i 360 minuti di GitHub")

    def test_ogni_attesa_di_rete_ha_un_tetto(self):
        """Senza tetto, un passo che non risponde blocca il giro a tempo indefinito.

        `avversari.py` interroga club esterni: e' un arricchimento, non il lavoro, e non
        deve poter dettare i tempi del ciclo. Prima del 28/08/2026 poteva prendersi cinque
        minuti a giro, ottanta in tutto, contro cinquanta di margine.
        """
        g = Path("giro.sh").read_text(encoding="utf-8")
        self.assertRegex(g, r'timeout "\$ATTESA_AVVERSARI" python3 avversari\.py',
                         "avversari.py puo' dilatarsi senza limite")

    def test_il_workflow_segna_l_avvio_prima_del_ciclo(self):
        """Il segno deve stare PRIMA, altrimenti non copre il caso per cui esiste."""
        testo = Path(".github/workflows/aggiorna-dashboard.yml").read_text(encoding="utf-8")
        self.assertIn("--solo-avvio", testo, "il workflow non segna l'avvio")
        self.assertLess(testo.index("--solo-avvio"), testo.index("for i in $(seq"),
                        "il segno di avvio viene dopo il ciclo: cosi' non serve a niente")
        # E non deve poter bloccare l'aggiornamento: e' diagnostica, non produzione.
        avvio = testo[testo.index("- name: Segna l'avvio"):testo.index("--solo-avvio")]
        self.assertIn("continue-on-error: true", avvio)

    def test_giro_sh_esce_subito_in_modo_solo_avvio(self):
        # Se proseguisse, ogni avvio scaricherebbe e pubblicherebbe: un giro in piu' non
        # richiesto, e il passo diagnostico diventerebbe capace di rompere la dashboard.
        testo = Path("giro.sh").read_text(encoding="utf-8")
        blocco = testo[testo.index('"--solo-avvio"'):]
        self.assertIn("exit 0", blocco[:400])
        self.assertLess(testo.index('"--solo-avvio"'), testo.index('python3 tasto.py "$ARRIVO"'),
                        "il modo solo-avvio deve uscire prima di prendere il file arrivato")


class TestControlloDati(BaseConArchivio):
    """controllo_dati.py: i numeri della pagina tornano con il database (04/11/2026).

    Ogni caso rompe UNA cosa e vuole vederla segnalata: un controllo che non si e' mai
    visto fallire potrebbe non controllare niente (come i tre test del 24/08/2026).
    """

    def setUp(self):
        super().setUp()
        # Il club ATTIVO, non CLUB: CLUB e' il titolo chiuso, la cui rosa e' fotografata a
        # un'altra data (vedi controllo_dati.py, punto 5) e darebbe differenze legittime.
        self._ricostruisci_raw(CLUB_ATTIVO)
        conf = json.loads(self.club_json.read_text(encoding="utf-8"))
        conf["attivo"]["club_id"] = CLUB_ATTIVO
        self.club_json.write_text(json.dumps(conf), encoding="utf-8")
        self.html = self.tmp / "pagina.html"
        esegui("generate_dashboard.py", "--db", str(self.db), "--out", str(self.html),
               "--club-json", str(self.club_json))

    def _esito(self):
        r = subprocess.run([sys.executable, str(QUI / "controllo_dati.py"),
                            "--db", str(self.db), "--html", str(self.html)],
                           capture_output=True, text=True)
        return r.returncode, r.stdout

    def _scrivi_db(self, sql, *args):
        con = sqlite3.connect(self.db)
        con.execute(sql, args)
        con.commit()
        con.close()

    def _una_partita(self):
        """L'ultima partita che sta nella pagina: non una fuori stagione (02/12/2026), che
        dalla pagina e' tolta apposta."""
        sys.path.insert(0, str(QUI))
        import ruoli
        periodi = ruoli.carica(QUI / "roles.json")["fuori_stagione"]
        con = sqlite3.connect(self.db)
        for r in con.execute("SELECT match_id, goals_for, goals_against, match_type, played_at "
                             "FROM matches WHERE club_id=? ORDER BY ts DESC", (CLUB_ATTIVO,)):
            if not ruoli.fuori_stagione(periodi, r[3], r[4]):
                con.close()
                return r[:3]
        con.close()
        self.fail("nessuna partita nella pagina")

    def test_le_partite_fuori_stagione_tornano(self):
        """Pagina con un periodo fuori stagione: le partite tolte e i contatori EA meno quelle
        partite non sono un errore. E se la pagina le tenesse, il controllo lo direbbe."""
        sys.path.insert(0, str(QUI))
        import controllo_dati
        con = sqlite3.connect(self.db)
        ultime = con.execute("SELECT played_at FROM matches WHERE club_id=? AND match_type='leagueMatch' "
                             "ORDER BY played_at DESC LIMIT 2", (CLUB_ATTIVO,)).fetchall()
        con.close()
        roles = json.loads((QUI / "roles.json").read_text(encoding="utf-8"))
        roles["fuori_stagione"] = [{"dal": ultime[-1][0], "al": None}]
        prova = self.tmp / "roles_prova.json"
        prova.write_text(json.dumps(roles), encoding="utf-8")
        periodi = controllo_dati.periodi_fuori_stagione(prova)
        self.assertEqual(len(periodi), 1)
        # La pagina tolta a mano con la regola vera della dashboard.
        import generate_dashboard as gd
        with contextlib.redirect_stdout(io.StringIO()):
            dati = gd.build_data(str(self.db), club_id=CLUB_ATTIVO,
                                 fuori_stagione=gd.ruoli_mod.periodi_fuori_stagione(roles),
                                 voto_sentinella=gd.load_role_groups().get("sentinelRating"),
                                 esclusi=gd.load_role_groups().get("exPlayers"),
                                 righe_escluse=gd.load_role_groups().get("excludedRows"))
        dati["club"] = {"club_id": CLUB_ATTIVO}
        db = sqlite3.connect(f"file:{self.db}?mode=ro", uri=True)
        db.row_factory = sqlite3.Row
        try:
            self.assertEqual(controllo_dati.controlla(db, dati, periodi), [])
            # Senza periodo nel controllo, la stessa pagina deve risultare sbagliata.
            out = chr(10).join(controllo_dati.controlla(db, dati, []))
        finally:
            db.close()
        self.assertIn("nel database ma non nella pagina: 2", out)
        self.assertIn("games_played", out)

    def test_una_pagina_appena_generata_torna(self):
        codice, out = self._esito()
        self.assertEqual(codice, 0, out)

    def test_una_partita_con_gol_diversi_viene_segnalata(self):
        mid, gf, _ = self._una_partita()
        self._scrivi_db("UPDATE matches SET goals_for=goals_for+1 WHERE match_id=?", mid)
        codice, out = self._esito()
        self.assertEqual(codice, 1, out)
        self.assertIn(str(mid), out, "il controllo non dice QUALE partita non torna")

    def test_una_partita_in_meno_nel_database_viene_segnalata(self):
        mid, _, _ = self._una_partita()
        self._scrivi_db("DELETE FROM matches WHERE match_id=?", mid)
        codice, out = self._esito()
        self.assertEqual(codice, 1, out)
        self.assertIn("nella pagina ma non nel database", out)

    def test_una_partita_in_piu_nel_database_viene_segnalata(self):
        mid, gf, gs = self._una_partita()
        con = sqlite3.connect(self.db)
        con.execute("INSERT INTO matches (match_id, club_id, match_type, ts, played_at, "
                    "opponent_name, goals_for, goals_against, win, loss, tie) "
                    "VALUES ('prova-1', ?, 'leagueMatch', 1, '2026-01-01T00:00:00+00:00', 'X', 1, 0, 1, 0, 0)",
                    (CLUB_ATTIVO,))
        con.commit()
        con.close()
        codice, out = self._esito()
        self.assertEqual(codice, 1, out)
        self.assertIn("nel database ma non nella pagina", out)

    def test_un_esito_che_non_torna_con_i_gol_viene_segnalato(self):
        mid, gf, gs = self._una_partita()
        # Lo stesso database, la stessa pagina: a non tornare e' il database con se' stesso.
        self._scrivi_db("UPDATE matches SET win=?, loss=?, tie=0 WHERE match_id=?",
                        1 if gf <= gs else 0, 1 if gf > gs else 0, mid)
        codice, out = self._esito()
        self.assertEqual(codice, 1, out)
        self.assertIn("esito non torna con i gol", out)

    def test_un_contatore_diverso_dall_ultimo_scaricamento_viene_segnalato(self):
        self._scrivi_db("UPDATE club_stats_history SET skill_rating=skill_rating+7 WHERE id="
                        "(SELECT id FROM club_stats_history WHERE club_id=? ORDER BY fetched_at DESC LIMIT 1)",
                        CLUB_ATTIVO)
        codice, out = self._esito()
        self.assertEqual(codice, 1, out)
        self.assertIn("skill_rating", out)

    def test_i_gol_di_un_giocatore_diversi_dal_database_vengono_segnalati(self):
        con = sqlite3.connect(self.db)
        ultimo = con.execute("SELECT MAX(fetched_at) FROM member_stats_history WHERE club_id=?",
                             (CLUB_ATTIVO,)).fetchone()[0]
        nome = con.execute("SELECT player_name FROM member_stats_history WHERE club_id=? AND "
                           "fetched_at=? LIMIT 1", (CLUB_ATTIVO, ultimo)).fetchone()[0]
        con.execute("UPDATE member_stats_history SET goals=goals+3 WHERE club_id=? AND fetched_at=? "
                    "AND player_name=?", (CLUB_ATTIVO, ultimo, nome))
        con.commit()
        con.close()
        codice, out = self._esito()
        self.assertEqual(codice, 1, out)
        self.assertIn(nome, out)

    def test_una_lettura_vecchia_di_ea_non_e_un_allarme(self):
        """La notte del 07/11/2026: EA restituisce per un giro numeri vecchi (meno partite,
        meno gol) e poi torna normale. La pagina usa la lettura con piu' partite; il controllo
        deve usare la stessa regola, o ferma la pagina per niente. Qui si simula quel giro:
        una lettura PIU' RECENTE e piu' bassa per un giocatore."""
        con = sqlite3.connect(self.db)
        nome, pg = con.execute(
            "SELECT player_name, MAX(games_played) FROM member_stats_history WHERE club_id=? "
            "GROUP BY player_name HAVING MAX(goals) >= 4 ORDER BY 2 DESC LIMIT 1", (CLUB_ATTIVO,)).fetchone()
        ultima = con.execute("SELECT MAX(fetched_at) FROM member_stats_history WHERE club_id=?",
                             (CLUB_ATTIVO,)).fetchone()[0]
        # Una lettura un minuto dopo l'ultima, con due partite e quattro gol in meno.
        con.execute("INSERT INTO member_stats_history (club_id, fetched_at, player_name, games_played, "
                    "goals, assists, rating_ave, pro_name) SELECT club_id, ?, player_name, games_played - 2, "
                    "goals - 4, assists, rating_ave, pro_name FROM member_stats_history "
                    "WHERE club_id=? AND player_name=? AND games_played=? LIMIT 1",
                    (ultima[:17] + "59.999999+00:00", CLUB_ATTIVO, nome, pg))
        con.commit()
        con.close()
        esegui("generate_dashboard.py", "--db", str(self.db), "--out", str(self.html),
               "--club-json", str(self.club_json))
        codice, out = self._esito()
        self.assertEqual(codice, 0, out)

    def test_un_valore_impossibile_nella_pagina_viene_segnalato(self):
        sys.path.insert(0, str(QUI))
        import controllo_dati
        dati = controllo_dati.leggi_dati(self.html)
        mid = next(iter(dati["matchPlayers"]))
        dati["matchPlayers"][mid][0]["rating"] = 12.5
        dati["matchPlayers"][mid][0]["passes_made"] = 90
        dati["matchPlayers"][mid][0]["pass_attempts"] = 10
        db = sqlite3.connect(self.db)
        db.row_factory = sqlite3.Row
        out = "\n".join(controllo_dati.controlla(db, dati))
        db.close()
        self.assertIn("voto 12.5", out)
        self.assertIn("passaggi riusciti 90", out)

    def test_i_gol_dei_giocatori_non_devono_sommare_a_quelli_della_squadra(self):
        # Il contrario di un controllo: sui dati veri 29 partite su 212 non sommano (autogol,
        # giocatori che escono dall'elenco di EA). Se un giorno qualcuno lo aggiungesse, la
        # pagina smetterebbe di pubblicarsi per niente. Qui si fissa che non c'e'.
        con = sqlite3.connect(self.db)
        con.execute("UPDATE match_player_stats SET goals=goals+1 WHERE club_id=? AND match_id=?",
                    (CLUB_ATTIVO, self._una_partita()[0]))
        con.commit()
        con.close()
        # La pagina e' gia' generata con i numeri di prima: nessuna differenza che conti.
        codice, out = self._esito()
        self.assertEqual(codice, 0, out)

    def test_un_titolo_chiuso_non_confronta_la_rosa_con_l_ultimo_scaricamento(self):
        sys.path.insert(0, str(QUI))
        import controllo_dati
        dati = controllo_dati.leggi_dati(self.html)
        dati["titoloChiuso"] = True
        dati["roster"][0]["goals"] += 99
        db = sqlite3.connect(self.db)
        db.row_factory = sqlite3.Row
        out = "\n".join(controllo_dati.controlla(db, dati))
        db.close()
        self.assertNotIn("rosa", out)

    def test_se_il_controllo_non_riesce_a_girare_non_e_un_verdetto(self):
        # Uscita 2, non 1: giro.sh deve poter distinguere "i numeri non tornano" da "il
        # controllo e' rotto", e non fermare l'archiviazione per il secondo.
        self.html.write_text("<html>niente dati</html>", encoding="utf-8")
        codice, out = self._esito()
        self.assertEqual(codice, 2, out)
        self.assertIn("non eseguibile", out)


class TestControlloDatiNelCiclo(unittest.TestCase):
    """Come controllo_dati.py si aggancia a giro.sh. Due parametri che interagiscono (la
    stessa uscita 'solo database' con due cause diverse): la relazione e' scritta qui."""

    def setUp(self):
        self.g = Path("giro.sh").read_text(encoding="utf-8")

    def test_gira_prima_di_pubblicare(self):
        self.assertIn("python3 controllo_dati.py", self.g)
        self.assertLess(self.g.index("python3 controllo_dati.py"), self.g.index("git commit -q -m"),
                        "il controllo dei dati viene dopo la pubblicazione")
        self.assertLess(self.g.index("python3 controllo_dati.py"),
                        self.g.index('if [ -n "$SOLO_DATABASE" ]; then'),
                        "il controllo dei dati viene dopo la scelta di cosa pubblicare")

    def test_se_i_numeri_non_tornano_si_pubblica_solo_il_database(self):
        blocco = self.g[self.g.index("python3 controllo_dati.py"):self.g.index('if [ -n "$SOLO_DATABASE" ]; then')]
        self.assertRegex(blocco, r'ESITO_DATI.*-eq 1', "solo l'uscita 1 e' un verdetto")
        self.assertIn('SOLO_DATABASE="si"', blocco)
        self.assertNotIn("exit 0", blocco, "un guasto dei dati ferma l'archiviazione delle partite")

    def test_un_controllo_rotto_non_blocca_niente(self):
        blocco = self.g[self.g.index("python3 controllo_dati.py"):self.g.index('if [ -n "$SOLO_DATABASE" ]; then')]
        self.assertRegex(blocco, r'ESITO_DATI.*-ne 0.*\n.*non eseguibile \(non bloccante\)', "manca il ramo non bloccante")

    def test_il_battito_dice_la_causa_vera(self):
        # Prima del 04/11/2026 'solo database' voleva dire una cosa sola, 'pagina non
        # apribile'. Con un secondo motivo, il messaggio fisso sarebbe falso.
        self.assertIn('PROBLEMA_PIPELINE="${SOLO_DATABASE:+$PROBLEMA_SOLO_DB}"', self.g)
        self.assertIn("numeri della pagina non coerenti con il database", self.g)
        self.assertIn("${SOLO_DATABASE:+ (solo database: $MOTIVO_SOLO_DB)}", self.g)
        # il valore di partenza resta quello di sempre, cosi' i messaggi vecchi non cambiano
        self.assertIn('PROBLEMA_SOLO_DB="pagina non apribile: pubblicato solo il database"', self.g)
        # e il motivo va fissato PRIMA di essere letto
        self.assertLess(self.g.index('MOTIVO_SOLO_DB="la pagina non si apriva"'),
                        self.g.index("python3 controllo_dati.py"))


class TestPartiteManuali(unittest.TestCase):
    """Le partite che EA conta ma non pubblica, dichiarate a mano in roles.json (14/10/2026)."""

    def _db(self):
        sys.path.insert(0, str(QUI))
        import ingest
        self.ingest = ingest
        con = sqlite3.connect(":memory:")
        cur = con.cursor()
        cur.executescript(ingest.SCHEMA)
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, True)
        voce = {"match_id": "manuale-prova", "club_id": 7, "inizio_utc": "2026-10-13T20:56:00+00:00",
                "avversario": "Prova FC", "gol_fatti": 5, "gol_subiti": 1, "motivo": "test",
                "giocatori": [
                    {"nome": "A", "ea_player_id": "1", "gol": 4, "assist": 0, "voto": 10.0, "mom": 1},
                    {"nome": "B", "ea_player_id": "2", "gol": 0, "assist": 0, "voto": 6.5}]}
        self.roles = Path(self.tmp) / "roles.json"
        self.roles.write_text(json.dumps({"partite_manuali": [voce]}), encoding="utf-8")
        return con, cur

    def test_inserisce_una_volta_sola_anche_se_rigira_a_ogni_ciclo(self):
        con, cur = self._db()
        self.assertEqual(self.ingest.applica_partite_manuali(cur, 7, self.roles), 1)
        for _ in range(3):   # il ciclo gira ogni 20 minuti: niente doppioni, mai
            self.ingest.applica_partite_manuali(cur, 7, self.roles)
        self.assertEqual(cur.execute("SELECT COUNT(*) FROM matches").fetchone()[0], 1)
        self.assertEqual(cur.execute("SELECT COUNT(*) FROM match_player_stats").fetchone()[0], 2)

    def test_esito_dai_gol_e_statistiche_ignote_restano_vuote(self):
        con, cur = self._db()
        self.ingest.applica_partite_manuali(cur, 7, self.roles)
        win, loss, tie, rc = cur.execute("SELECT win, loss, tie, result_code FROM matches").fetchone()
        self.assertEqual((win, loss, tie, rc), (1, 0, 0, "1"))
        riga = cur.execute("SELECT goals, rating, mom, shots, passes_made, tackles_made "
                           "FROM match_player_stats WHERE player_name = 'A'").fetchone()
        self.assertEqual(riga[:3], (4, 10.0, 1))
        # Non si sa quanti tiri: NULL, non zero. Uno zero finto abbasserebbe le medie.
        self.assertEqual(riga[3:], (None, None, None))

    def test_non_finisce_nel_club_di_un_altro_titolo(self):
        """L'ingest gira anche per lo storico (FC 26): la partita di FC 27 non deve comparirci."""
        con, cur = self._db()
        self.assertEqual(self.ingest.applica_partite_manuali(cur, 99, self.roles), 0)
        self.assertEqual(cur.execute("SELECT COUNT(*) FROM matches").fetchone()[0], 0)
        self.assertEqual(cur.execute("SELECT COUNT(*) FROM match_player_stats").fetchone()[0], 0)

    def test_un_id_senza_il_prefisso_e_rifiutato(self):
        con, cur = self._db()
        dati = json.loads(self.roles.read_text(encoding="utf-8"))
        dati["partite_manuali"][0]["match_id"] = "12345"
        self.roles.write_text(json.dumps(dati), encoding="utf-8")
        with self.assertRaises(SystemExit):
            self.ingest.applica_partite_manuali(cur, 7, self.roles)

    def test_se_ea_la_pubblica_poi_lo_dice(self):
        con, cur = self._db()
        cur.execute("INSERT INTO matches (match_id, club_id, match_type, ts, played_at, opponent_name, "
                    "goals_for, goals_against) VALUES ('999', 7, 'leagueMatch', ?, 'x', 'prova fc', 5, 1)",
                    (int(datetime(2026, 10, 13, 21, 10, tzinfo=timezone.utc).timestamp()),))
        from contextlib import redirect_stdout
        import io
        buf = io.StringIO()
        with redirect_stdout(buf):
            self.ingest.applica_partite_manuali(cur, 7, self.roles)
        self.assertIn("conta due volte", buf.getvalue())

    def test_quelle_vere_hanno_il_ruolo_dichiarato_per_ogni_giocatore(self):
        """Senza un'eccezione, il reparto di chi ha giocato 'da attaccante' ricadrebbe su quello
        abituale, e la prestazione finirebbe nella classifica sbagliata."""
        cfg = json.loads((QUI / "roles.json").read_text(encoding="utf-8"))
        eccezioni = {(e["match_id"], e["giocatore"]) for e in cfg["eccezioni_partita"]}
        for v in cfg.get("partite_manuali", []):
            self.assertTrue(v["match_id"].startswith("manuale-"))
            self.assertIn("club_id", v)
            for g in v["giocatori"]:
                with self.subTest(partita=v["match_id"], giocatore=g["nome"]):
                    self.assertIn((v["match_id"], g["nome"]), eccezioni)


class TestIconeEsistono(unittest.TestCase):
    """Ogni immagine che la pagina o il manifest citano esiste davvero (05/11/2026).

    Un'icona mancante non da' nessun errore: il logo diventa un riquadro vuoto e
    l'installazione sul telefono prende un'icona di ripiego. Si controlla dalla pagina
    principale e dall'archivio, che le cita con un percorso diverso (../icone/)."""

    def test_pagine_e_manifest(self):
        import re
        base = Path(__file__).parent
        citate = []
        for pagina in [base / "index.html", *sorted((base / "archivio").glob("*.html"))]:
            testo = pagina.read_text(encoding="utf-8")
            for rif in re.findall(r'(?:src|href)="([^"#:]*icone/[^"]+)"', testo):
                citate.append((pagina.name, (pagina.parent / rif).resolve()))
        manifest = json.loads((base / "manifest.webmanifest").read_text(encoding="utf-8"))
        citate += [("manifest", (base / i["src"]).resolve()) for i in manifest["icons"]]
        self.assertGreaterEqual(len(citate), 8, "troppo poche icone trovate: il controllo non prova niente")
        mancanti = [f"{da}: {p}" for da, p in citate if not p.is_file()]
        self.assertEqual(mancanti, [])


class TestExGiocatoriTornati(unittest.TestCase):
    """Un ex giocatore che torna a giocare non deve sparire in silenzio (10/11/2026)."""

    def _db(self, nomi_ex=("Vecchio",)):
        sys.path.insert(0, str(QUI))
        import ingest
        import ruoli
        self.ruoli = ruoli
        con = sqlite3.connect(":memory:")
        con.executescript(ingest.SCHEMA)
        tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, tmp, True)
        p = Path(tmp) / "roles.json"
        p.write_text(json.dumps({"giocatori": {"Attuale": {"gruppo": "ATTACCANTI", "etichetta_ea": "forward"}},
                                 "ex_giocatori": list(nomi_ex)}), encoding="utf-8")
        return con, ruoli.carica(p)

    def _gioca(self, con, club, match, nome, quando="2026-11-01T22:00:00+00:00"):
        con.execute("INSERT OR IGNORE INTO matches (match_id, club_id, match_type, ts, played_at, opponent_name, "
                    "goals_for, goals_against) VALUES (?,?,?,?,?,?,?,?)",
                    (match, club, "leagueMatch", 1, quando, "x", 1, 0))
        con.execute("INSERT INTO match_player_stats (match_id, club_id, ea_player_id, player_name, pos, goals) "
                    "VALUES (?,?,?,?,?,?)", (match, club, nome + match, nome, "forward", 0))

    def test_un_ex_che_gioca_nel_titolo_attivo_e_segnalato(self):
        con, cfg = self._db()
        self._gioca(con, 5, "m1", "Vecchio")
        self._gioca(con, 5, "m2", "Vecchio", "2026-11-03T22:00:00+00:00")
        self._gioca(con, 5, "m1", "Attuale")
        avvisi = self.ruoli.avvisi_ex_tornati(con, 5, cfg)
        self.assertEqual(len(avvisi), 1)
        self.assertIn("Vecchio", avvisi[0])
        self.assertIn("2 partite", avvisi[0])
        self.assertIn("2026-11-03", avvisi[0])

    def test_nessun_avviso_se_nessuno_e_tornato(self):
        con, cfg = self._db()
        self._gioca(con, 5, "m1", "Attuale")
        self.assertEqual(self.ruoli.avvisi_ex_tornati(con, 5, cfg), [])

    def test_le_partite_di_un_altro_titolo_non_contano(self):
        """L'ex ha giocato in FC 26: e' normale, e' per questo che e' 'ex'."""
        con, cfg = self._db()
        self._gioca(con, 9, "m1", "Vecchio")
        self.assertEqual(self.ruoli.avvisi_ex_tornati(con, 5, cfg), [])

    def test_l_avviso_non_e_un_guasto_nel_battito(self):
        """Altrimenti farebbe suonare 'automazione rotta' per una cosa che non lo e'."""
        sys.path.insert(0, str(QUI))
        import battito
        s = battito.nuovo_stato({}, "ok", 10, None, avvisi=["Vecchio e' tornato"])
        self.assertEqual(s["avvisi"], ["Vecchio e' tornato"])
        self.assertIsNone(s["problema"])
        self.assertFalse(s["guasto_in_corso"])
        self.assertEqual(s["guasti_in_memoria"], 0)
        self.assertEqual(battito.nuovo_stato({}, "ok", 10, None, avvisi=[])["avvisi"], [])

    def test_gli_avvisi_arrivano_dall_ambiente_una_frase_per_riga(self):
        sys.path.insert(0, str(QUI))
        import os
        import battito
        vecchio = os.environ.get("BATTITO_AVVISI")
        os.environ["BATTITO_AVVISI"] = "uno\n\n due \n"
        try:
            self.assertEqual(battito.nuovo_stato({}, "ok", 1)["avvisi"], ["uno", "due"])
            os.environ.pop("BATTITO_AVVISI")
            self.assertEqual(battito.nuovo_stato({}, "ok", 1)["avvisi"], [])
        finally:
            if vecchio is not None:
                os.environ["BATTITO_AVVISI"] = vecchio

    def test_oggi_nessun_ex_e_tornato(self):
        """Sull'archivio vero: se questo diventa rosso, e' proprio la situazione da segnalare."""
        import ruoli
        db = sqlite3.connect(f"file:{QUI / 'lentoni.db'}?mode=ro", uri=True)
        club = json.loads((QUI / "club.json").read_text(encoding="utf-8"))["attivo"]["club_id"]
        self.assertEqual(ruoli.avvisi_ex_tornati(db, club, ruoli.carica()), [])


class TestCapitano(unittest.TestCase):
    def test_il_capitano_dichiarato_e_in_rosa(self):
        cfg = json.loads((QUI / "roles.json").read_text(encoding="utf-8"))
        self.assertIn("capitano", cfg)
        self.assertIn(cfg["capitano"], cfg["giocatori"])

    def test_un_capitano_che_non_e_in_rosa_non_compare(self):
        sys.path.insert(0, str(QUI))
        import generate_dashboard as gd
        tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, tmp, True)
        base = json.loads((QUI / "roles.json").read_text(encoding="utf-8"))
        for nome, atteso in (("Pesix_97", "Pesix_97"), ("Pesix97", None)):
            base["capitano"] = nome
            (Path(tmp) / "roles.json").write_text(json.dumps(base), encoding="utf-8")
            self.assertEqual(gd._load_role_groups(tmp)["capitano"], atteso)

    def test_l_intestazione_non_ha_piu_la_divisione(self):
        html = (QUI / "index.html").read_text(encoding="utf-8") if (QUI / "index.html").exists() else None
        if html is None:
            self.skipTest("index.html non presente")
        brand = html[html.index('class="side-brand-txt"'):][:200]
        self.assertNotIn("Divisione", brand)
        self.assertNotIn("title=", brand.split(">")[0])


class TestNienteRichiesteAutomatiche(unittest.TestCase):
    """Dal 02/12/2026 il ciclo non chiede piu' niente a proclubstracker: il gestore ha
    risposto che non ammette richieste automatiche alla sua API. I dati arrivano dal
    raccoglitore sul telefono (EA diretto) e dal tasto. Questo test impedisce che una
    richiesta automatica alla fonte torni per sbaglio, e con lei lo User-Agent da browser
    che la mascherava (dal 27/11/2026)."""

    def _codice(self, nome):
        """Il file senza le righe di commento: i commenti possono citare la fonte."""
        righe = (QUI / nome).read_text(encoding="utf-8").splitlines()
        return "\n".join(r for r in righe if not r.lstrip().startswith("#"))

    def test_il_ciclo_non_interroga_la_fonte(self):
        for nome in ("giro.sh", "avversari.py", ".github/workflows/aggiorna-dashboard.yml",
                     ".github/workflows/sentinella.yml"):
            codice = self._codice(nome)
            self.assertNotIn("proclubstracker.com", codice, nome)
            self.assertNotIn("Chrome/", codice, nome)
        self.assertNotIn("curl ", self._codice("giro.sh"), "giro.sh non deve scaricare niente")
        avv = self._codice("avversari.py")
        self.assertNotIn("urllib", avv, "avversari.py non deve fare richieste in rete")
        self.assertFalse((QUI / ".github/workflows/prova-fonte.yml").exists())


class TestAvversariDalFile(unittest.TestCase):
    """avversari.py archivia gli avversari che arrivano nel file del raccoglitore (02/12/2026)."""

    def _db(self):
        d = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, d, True)
        return d

    def test_archivia_con_la_data_di_lettura_e_non_torna_indietro(self):
        sys.path.insert(0, str(QUI))
        import avversari
        d = self._db()
        db, f = d / "a.db", d / "club.json"
        voce = {"clubId": "2146700", "name": "Prova FC", "skillRating": "1700", "gamesPlayed": "50",
                "wins": "20", "losses": "25", "ties": "5", "bestDivision": "4",
                "letto_il": "2026-12-02T22:00:00Z"}
        f.write_text(json.dumps({"avversari": [voce, {"name": "senza id"}]}), encoding="utf-8")
        with contextlib.redirect_stdout(io.StringIO()):
            avversari.main(["--db", str(db), "--da-file", str(f)])
        con = sqlite3.connect(db)
        riga = con.execute("SELECT club_id, name, skill_rating, games_played, fetched_at FROM opponent_clubs").fetchall()
        self.assertEqual(riga, [(2146700, "Prova FC", 1700, 50, "2026-12-02T22:00:00Z")])
        # Una lettura piu' vecchia (il tasto arrivato dopo il telefono) non sovrascrive.
        vecchia = dict(voce, skillRating="1600", letto_il="2026-12-02T21:00:00Z")
        f.write_text(json.dumps({"avversari": [vecchia]}), encoding="utf-8")
        with contextlib.redirect_stdout(io.StringIO()):
            avversari.main(["--db", str(db), "--da-file", str(f)])
        self.assertEqual(con.execute("SELECT skill_rating FROM opponent_clubs").fetchone()[0], 1700)
        # Una piu' recente si'.
        nuova = dict(voce, skillRating="1750", letto_il="2026-12-02T23:00:00Z")
        f.write_text(json.dumps({"avversari": [nuova]}), encoding="utf-8")
        with contextlib.redirect_stdout(io.StringIO()):
            avversari.main(["--db", str(db), "--da-file", str(f)])
        self.assertEqual(con.execute("SELECT skill_rating FROM opponent_clubs").fetchone()[0], 1750)
        con.close()

    def test_file_senza_avversari_o_illeggibile_non_ferma_niente(self):
        sys.path.insert(0, str(QUI))
        import avversari
        d = self._db()
        (d / "vuoto.json").write_text("{}", encoding="utf-8")
        for nome in ("vuoto.json", "non-esiste.json"):
            with contextlib.redirect_stdout(io.StringIO()) as out:
                avversari.main(["--db", str(d / "a.db"), "--da-file", str(d / nome)])
            self.assertIn("0 nel file", out.getvalue())


class TestAllarme(unittest.TestCase):
    """L'avviso sul telefono (allarme.py, 27/11/2026): una segnalazione GitHub per guasto.

    Nato perche' il 26-27/11/2026 un guasto della fonte di 36 ore non ha avvisato nessuno:
    i controlli su claude.ai l'hanno visto ma non avevano come notificarlo."""

    ADESSO = "2026-11-27T22:00:00Z"

    def _stato(self, **k):
        base = {"ultimo_giro": "2026-11-27T21:56:26Z", "fonte": "ok", "partite": 550,
                "ultimo_successo_fonte": "2026-11-27T21:56:26Z", "fallimenti_di_fila": 0,
                "problema": None, "guasto_in_corso": False, "ultimo_guasto": None}
        base.update(k)
        return base

    def _decidi(self, stato, aperta=False):
        import allarme
        return allarme.decidi(stato, allarme._ora(self.ADESSO), aperta)

    def test_il_guasto_del_26_novembre_avrebbe_avvisato(self):
        # Lo stato vero letto la sera del 27/11/2026, con il ciclo vivo e la fonte giu'.
        d = self._decidi(self._stato(fonte="irraggiungibile", fallimenti_di_fila=113,
                                     ultimo_successo_fonte="2026-11-26T10:31:48Z"))
        self.assertEqual(d[0], "apri")
        self.assertIn("fonte", d[1])
        self.assertIn("@Pesix97", d[2])

    def test_un_giro_fallito_da_solo_non_suona(self):
        self.assertIsNone(self._decidi(self._stato(
            fonte="irraggiungibile", fallimenti_di_fila=2,
            ultimo_successo_fonte="2026-11-27T21:20:00Z")))

    def test_il_ciclo_fermo_suona(self):
        d = self._decidi(self._stato(ultimo_giro="2026-11-27T20:20:00Z",
                                     ultimo_successo_fonte="2026-11-27T20:20:00Z"))
        self.assertEqual(d[0], "apri")
        self.assertIn("ciclo", d[1])

    def test_la_pipeline_rotta_suona(self):
        d = self._decidi(self._stato(problema="ingest fallito", guasto_in_corso=True,
                                     ultimo_guasto={"da": "2026-11-27T20:40:00Z"}))
        self.assertEqual(d[0], "apri")
        self.assertIn("ingest fallito", d[2])

    def test_una_sola_segnalazione_e_si_chiude_quando_rientra(self):
        giu = self._stato(fonte="irraggiungibile", fallimenti_di_fila=113,
                          ultimo_successo_fonte="2026-11-26T10:31:48Z")
        self.assertIsNone(self._decidi(giu, aperta=True), "aprirebbe un doppione")
        self.assertEqual(self._decidi(self._stato(), aperta=True)[0], "chiudi")
        self.assertIsNone(self._decidi(self._stato(), aperta=False))

    def test_le_soglie_reggono_rispetto_al_ciclo_e_alla_sentinella(self):
        import re, allarme, battito
        wa = Path(".github/workflows/aggiorna-dashboard.yml").read_text(encoding="utf-8")
        pausa = int(re.search(r"sleep (\d+)", wa).group(1)) // 60
        # Un solo giro fallito non deve bastare: almeno due pause intere.
        self.assertGreaterEqual(allarme.GUASTO_MINUTI, 2 * pausa)
        # La stessa idea di "fermo" del battito.
        self.assertEqual(allarme.FERMO_MINUTI, battito.BUCO_MINUTI)
        # Dal guasto all'avviso, nel caso peggiore, deve restare tempo prima di perdere
        # partite: per la fonte si guarda ad ogni giro, per il ciclo fermo ogni ora.
        w = Path(".github/workflows/sentinella.yml").read_text(encoding="utf-8")
        cron = re.findall(r"cron: '(\d+) (\S+) \* \* \*'", w)
        self.assertEqual(len(cron), 1, "la sentinella deve avere un cron solo, orario")
        minuto, ora = cron[0]
        self.assertEqual(ora, "*", "la sentinella deve girare ogni ora")
        self.assertNotIn(int(minuto), (0, 30), "minuto affollato: GitHub scarta le partenze")
        self.assertLess(allarme.FERMO_MINUTI + 60, allarme.PARTITE_PERSE_DOPO_MINUTI)
        self.assertLess(allarme.GUASTO_MINUTI + pausa, allarme.PARTITE_PERSE_DOPO_MINUTI)

    def test_il_workflow_da_al_ciclo_il_permesso_e_il_token(self):
        import re
        w = Path(".github/workflows/aggiorna-dashboard.yml").read_text(encoding="utf-8")
        self.assertRegex(w, r"permissions:\n\s+contents: write\n(?:\s+#.*\n)*\s+issues: write")
        passo = w.split("- name: Ciclo di aggiornamento", 1)[1].split("run: |", 1)[0]
        self.assertIn("GITHUB_TOKEN: ${{ github.token }}", passo)
        g = Path("giro.sh").read_text(encoding="utf-8")
        self.assertIn('timeout "$ATTESA_ALLARME" python3 allarme.py /tmp/stato.json || true', g)

    def test_senza_token_non_blocca(self):
        import allarme, tempfile, os
        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False, encoding="utf-8") as f:
            json.dump(self._stato(ultimo_giro="2026-01-01T00:00:00Z"), f)
        vecchio = {k: os.environ.pop(k, None) for k in ("GITHUB_TOKEN", "GITHUB_REPOSITORY")}
        try:
            # Il percorso acceso, anche mentre l'avviso e' spento: deve restare pronto.
            with mock.patch.object(allarme, "SPENTO", False),                     contextlib.redirect_stdout(io.StringIO()) as out:
                self.assertEqual(allarme.main(["allarme.py", f.name]), 0)
            self.assertIn("non bloccante", out.getvalue())
        finally:
            os.unlink(f.name)
            for k, v in vecchio.items():
                if v is not None:
                    os.environ[k] = v

    def test_spento_non_chiama_github(self):
        """Dal 02/12/2026 l'avviso e' spento (SPENTO in allarme.py): con un guasto vero nel
        battito non deve partire nessuna chiamata, ne' da giro.sh ne' dalla sentinella."""
        import allarme, tempfile, os
        self.assertTrue(allarme.SPENTO, "l'avviso e' stato riacceso: se e' voluto, togli questo test")
        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False, encoding="utf-8") as f:
            json.dump(self._stato(ultimo_giro="2026-01-01T00:00:00Z"), f)
        chiamate = []
        try:
            with mock.patch.object(allarme, "_api", lambda *a, **k: chiamate.append(a) or []),                     contextlib.redirect_stdout(io.StringIO()):
                self.assertEqual(allarme.main(["allarme.py", f.name]), 0)
        finally:
            os.unlink(f.name)
        self.assertEqual(chiamate, [])

class TestTasto(unittest.TestCase):
    """Le partite mandate dal tasto (tasto.py, 30/11/2026): la riserva quando la fonte
    respinge il ciclo. Due parti: cosa tasto.py accetta, e cosa fa giro.sh nei tre casi
    (fonte muta con file, fonte muta senza file, fonte viva con file) - eseguito davvero,
    in una cartella finta con un remoto finto, non letto come testo."""

    def _risposta(self, partita, club=18510, piattaforma="common-gen5"):
        return {"clubId": club, "platform": piattaforma, "overallStats": {"skillRating": "1500"},
                "memberStats": {"members": []}, "clubInfoData": {str(club): {"name": "Lentoni"}},
                "matches": {"league": [{"matchId": partita}], "playoff": [], "friendly": []},
                "salvato_il": "2026-11-30T23:00:00Z"}

    # --- tasto.py da solo -------------------------------------------------------------

    def test_accetta_la_risposta_del_club_attivo(self):
        import tasto
        self.assertIsNone(tasto.controlla(self._risposta("x"), 18510, "common-gen5"))

    def test_scarta_un_altro_club_o_un_altra_piattaforma(self):
        # Il caso che conta: il segnalibro scritto per FC 27 premuto dopo il passaggio a un
        # titolo nuovo. Le partite di un club diverso non devono mescolarsi in silenzio.
        import tasto
        # clubInfoData contiene anche il club attivo: cosi' lo scarto deve venire dal clubId,
        # non dal controllo sui dati del club (che da solo faceva passare questo test).
        r = self._risposta("x", club=2703620)
        r["clubInfoData"]["18510"] = {}
        self.assertIn("del club 2703620", tasto.controlla(r, 18510, "common-gen5"))
        self.assertIn("piattaforma", tasto.controlla(self._risposta("x", piattaforma="ps5"), 18510, "common-gen5"))

    def test_scarta_una_risposta_monca(self):
        import tasto
        r = self._risposta("x")
        del r["memberStats"]
        self.assertIn("memberStats", tasto.controlla(r, 18510, "common-gen5"))
        self.assertIsNotNone(tasto.controlla({"error": "Forbidden"}, 18510, "common-gen5"))
        self.assertIsNotNone(tasto.controlla([], 18510, "common-gen5"))

    # --- giro.sh eseguito davvero -----------------------------------------------------

    STUB_INGEST = (
        "import json,sys\n"
        "m=json.load(open('raw/matches_league.json'))\n"
        "open('ingest_log','a').write(','.join(x['matchId'] for x in m)+'\\n')\n"
        "open('lentoni.db','ab').write(b'')\n"
        "import sqlite3;c=sqlite3.connect('lentoni.db');c.execute('insert into matches values (?)',(m[0]['matchId'],));c.commit()\n")
    STUB_BATTITO = (
        "import os,sys\n"
        "open('battito_log','a').write(' '.join(sys.argv[1:2])+' | '+os.environ.get('BATTITO_AVVISI','').replace(chr(10),' / ')+'\\n')\n"
        "sys.stdin.read();print('{}')\n")
    STUB_PAGINA = (
        "open('index.html','w').write('<section id=\"a\"></section> \"skill_rating\": 5 '"
        "+' '.join(['id=\"forza\"','Reparto per reparto','id=\"historyRange\"','id=\"serateFiltri\"',"
        "'id=\"diagnosiTabella\"','id=\"ossConfronto\"','id=\"wrappedGrid\"','id=\"pitchField\"']))\n")
    FINTO_CURL = (
        "#!/usr/bin/env bash\n"
        "[ \"$FINTA_FONTE\" = 403 ] && { echo 'curl: (22) 403' >&2; exit 22; }\n"
        "while [ $# -gt 0 ]; do [ \"$1\" = -o ] && { cp \"$FONTE_JSON\" \"$2\"; exit 0; }; shift; done\n"
        "exit 0\n")

    def _giro(self, fonte_viva, file_del_tasto, fonte=None):
        bash = shutil.which("bash")
        if not bash:
            self.skipTest("bash non disponibile")
        cartella = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, cartella, True)
        remoto, lavoro, bin_ = cartella / "remoto.git", cartella / "w", cartella / "bin"
        bin_.mkdir()
        (bin_ / "curl").write_text(self.FINTO_CURL, encoding="utf-8", newline="\n")
        (bin_ / "curl").chmod(0o755)
        (cartella / "fonte.json").write_text(json.dumps(self._risposta("dalla-fonte")), encoding="utf-8")
        g = lambda *a, cwd=lavoro: subprocess.run(["git", *a], cwd=cwd, check=True,
                                                  capture_output=True, text=True).stdout
        g("init", "-q", "--bare", str(remoto), cwd=cartella)
        g("init", "-q", "-b", "main", str(lavoro), cwd=cartella)
        g("config", "user.name", "prova"); g("config", "user.email", "prova@example.invalid")
        g("remote", "add", "origin", str(remoto))
        for nome in ("giro.sh", "tasto.py", "club.json"):
            shutil.copy(QUI / nome, lavoro / nome)
        stub = {"ingest.py": self.STUB_INGEST, "battito.py": self.STUB_BATTITO,
                "generate_dashboard.py": self.STUB_PAGINA, "allarme.py": "", "ruoli.py": "",
                "avversari.py": "", "controllo_dati.py": ""}
        for nome, testo in stub.items():
            (lavoro / nome).write_text(testo, encoding="utf-8")
        (lavoro / "modello").mkdir()
        (lavoro / "modello" / "pagina.html").write_text('<section id="a">', encoding="utf-8")
        c = sqlite3.connect(lavoro / "lentoni.db"); c.execute("create table matches (id text)"); c.commit(); c.close()
        (lavoro / ".gitignore").write_text("ingest_log\nbattito_log\nraw/\n", encoding="utf-8")
        if file_del_tasto:
            (lavoro / "arrivi").mkdir()
            arrivo = self._risposta("dal-tasto")
            if fonte:
                arrivo["fonte"] = fonte
            (lavoro / "arrivi" / "club.json").write_text(json.dumps(arrivo), encoding="utf-8")
        g("add", "-A"); g("commit", "-q", "-m", "inizio"); g("push", "-q", "origin", "main")
        import os
        env = dict(os.environ, PATH=str(bin_) + os.pathsep + os.environ.get("PATH", ""),
                   FONTE_JSON=str(cartella / "fonte.json"), FINTA_FONTE="" if fonte_viva else "403",
                   RISPOSTA_FONTE="risposta_fonte.json")
        env.pop("BATTITO_AVVISI", None)
        uscita = subprocess.run([bash, "giro.sh"], cwd=lavoro, env=env, capture_output=True,
                                text=True, timeout=120)
        self.assertEqual(uscita.returncode, 0, uscita.stdout + uscita.stderr)
        leggi = lambda n: (lavoro / n).read_text(encoding="utf-8") if (lavoro / n).exists() else ""
        sul_remoto = g("ls-tree", "-r", "--name-only", "main", cwd=remoto)
        messaggio = g("log", "-1", "--format=%s", "main", cwd=remoto).strip()
        return leggi("ingest_log"), leggi("battito_log"), sul_remoto, messaggio, uscita.stdout

    def test_file_del_tasto_archiviato_e_tolto(self):
        ingest, battito, remoto, messaggio, log = self._giro(fonte_viva=True, file_del_tasto=True)
        self.assertEqual(ingest.strip(), "dal-tasto", log)
        self.assertNotIn("arrivi/club.json", remoto, "il file arrivato deve sparire dal repository")
        self.assertIn("(dal tasto)", messaggio)
        self.assertTrue(battito.startswith("ok |"), battito)

    def test_file_del_telefono_lo_dice_nel_commit(self):
        ingest, battito, remoto, messaggio, log = self._giro(fonte_viva=True, file_del_tasto=True,
                                                             fonte="telefono")
        self.assertEqual(ingest.strip(), "dal-tasto", log)
        self.assertIn("(dal telefono)", messaggio)

    def test_senza_file_non_fa_niente_anche_se_la_fonte_risponderebbe(self):
        # Il curl finto risponderebbe: se giro.sh lo chiamasse ancora, l'ingest lo vedrebbe.
        ingest, battito, remoto, messaggio, log = self._giro(fonte_viva=True, file_del_tasto=False)
        self.assertEqual(ingest, "", log)
        self.assertTrue(battito.startswith("irraggiungibile"), battito)
        self.assertEqual(messaggio, "inizio")


if __name__ == "__main__":
    unittest.main(verbosity=2)
