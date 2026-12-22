// test_raccoglitore.mjs - il raccoglitore del telefono (02/12/2026), con EA e GitHub finti.
//
// Cosa verifica, senza rete:
//   1. il file mandato ha la forma che il ciclo accetta: lo controlla tasto.py, il controllo
//      vero del ciclo, non una copia delle sue regole;
//   2. manda solo quando c'e' una partita nuova (o ogni RINFRESCO_ORE), non ad ogni giro;
//   3. le amichevoli non si chiedono a EA e non si mandano;
//   4. passa lo sha del file gia' presente, e se GitHub dice 409 riprova una volta;
//   5. gli avversari: al massimo 5 per giro, mai il nostro club, non riletti prima di 14 giorni;
//   6. la chiave va solo nell'intestazione verso GitHub, mai verso EA, mai nel registro;
//   7. gli avvisi, per l'invio a GitHub e per EA: niente al primo giro fallito, la notifica dal
//      secondo di fila (sempre la stessa, che suona una volta), «ripreso» quando quel passo
//      riesce, i due guasti con notifiche separate, e un comando di notifica che manca non
//      ferma il giro.
// Uso: node test_raccoglitore.mjs

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

const CARTELLA = fs.mkdtempSync(path.join(os.tmpdir(), "raccoglitore-"));
process.env.LENTONI_CARTELLA = CARTELLA;
const CHIAVE = "github_pat_PROVA_NON_VERA_123";
process.env.LENTONI_TOKEN = CHIAVE;

let errori = 0, controlli = 0;
const ok = (cond, msg) => { controlli++; if (!cond) { errori++; console.log("ERRORE: " + msg); } };

// ---- EA finto ----
let partiteLega = [];
const partita = (id, ts, avv) => ({
  matchId: String(id), timestamp: ts,
  clubs: { "18510": { details: { name: "Lentoni" }, goals: "2" }, [avv]: { details: { name: "Avv " + avv }, goals: "1" } },
  players: {},
});
const richiesteEA = [];
let shaPresente = null, rispondi409 = 0, rispondi500 = 0, eaGiu = 0;
const put = [];

globalThis.fetch = async (url, opz = {}) => {
  const u = String(url);
  const h = opz.headers || {};
  const risposta = (corpo, stato = 200) => ({ ok: stato < 400, status: stato, json: async () => corpo });
  if (u.startsWith("https://proclubs.ea.com/")) {
    richiesteEA.push({ u, h });
    if (eaGiu > 0 && u.includes("matchType=leagueMatch")) { eaGiu--; return risposta({}, 503); }
    if (u.includes("matchType=leagueMatch")) return risposta(partiteLega);
    if (u.includes("matchType=playoffMatch")) return risposta([partita(900, 1700000000, "777")]);
    if (u.includes("matchType=friendlyMatch")) return risposta([partita(999, 1700000001, "666")]);
    if (u.includes("/clubs/overallStats")) {
      const id = new URL(u).searchParams.get("clubIds");
      return risposta([{ clubId: id, skillRating: id === "18510" ? "1788" : "1500", gamesPlayed: "10" }]);
    }
    if (u.includes("/members/stats")) return risposta({ members: [{ name: "Pesix_97" }], positionCount: {} });
    if (u.includes("/clubs/info")) return risposta({ "18510": { name: "Lentoni", clubId: 18510 } });
    return risposta({}, 404);
  }
  if (u.startsWith("https://api.github.com/repos/Pesix97/lentoni-dashboard/contents/arrivi/club.json")) {
    ok(h.Authorization === `Bearer ${CHIAVE}`, "la chiave non arriva a GitHub");
    if ((opz.method || "GET") === "GET") return shaPresente ? risposta({ sha: shaPresente }) : risposta({}, 404);
    const corpo = JSON.parse(opz.body);
    if (rispondi409 > 0) { rispondi409--; return risposta({}, 409); }
    if (rispondi500 > 0) { rispondi500--; return risposta({}, 500); }
    put.push(corpo);
    return risposta({ content: {} }, 201);
  }
  throw new Error("richiesta inattesa: " + u);
};

const { giro, avversariDaLeggere, daMandare, decidiAvviso } = await import("./raccoglitore/raccoglitore.mjs");

// ---- 1-3: primo giro, manda ----
partiteLega = [1, 2, 3, 4, 5, 6, 7].map((i) => partita(100 + i, 1700000000 + i * 1200, String(2000 + i)));
await giro();
ok(put.length === 1, `primo giro: atteso un invio, ${put.length}`);
const mandato = JSON.parse(Buffer.from(put[0].content, "base64").toString("utf8"));
ok(put[0].message.startsWith("Partite dal telefono"), "messaggio del commit");
ok(!("sha" in put[0]), "senza file presente non deve mandare uno sha");
ok(mandato.fonte === "telefono", "fonte");
ok(mandato.matches.friendly.length === 0, "le amichevoli non vanno mandate");
ok(!richiesteEA.some((r) => r.u.includes("friendlyMatch")), "le amichevoli non vanno nemmeno chieste");
ok(richiesteEA.filter((r) => r.u.includes("/clubs/matches")).every((r) => r.u.includes("maxResultCount=10")),
   "senza maxResultCount EA ne da' 5");
ok(mandato.matches.league.length === 7 && mandato.matches.playoff.length === 1, "partite mandate");
ok(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(mandato.salvato_il), "salvato_il in UTC");

// Il controllo vero del ciclo.
const f = path.join(CARTELLA, "mandato.json");
fs.writeFileSync(f, JSON.stringify(mandato));
let tastoOk = true;
try { execFileSync("python3", ["tasto.py", f, path.join(CARTELLA, "copia.json"), "18510", "common-gen5"], { stdio: "pipe" }); }
catch { tastoOk = false; }
ok(tastoOk, "tasto.py rifiuta il file del raccoglitore");

// ---- 5: avversari ----
ok(mandato.avversari.length === 5, `avversari per giro: attesi 5, ${mandato.avversari.length}`);
ok(mandato.avversari.every((a) => a.clubId !== "18510" && a.name && a.letto_il && a.skillRating), "voci avversario complete");

// ---- 6: la chiave ----
ok(richiesteEA.every((r) => !JSON.stringify(r.h).includes(CHIAVE)), "la chiave e' andata a EA");
ok(richiesteEA.every((r) => /lentoni/.test(r.h["User-Agent"]) && !/Chrome|Mozilla/.test(r.h["User-Agent"])),
   "User-Agent non onesto");
const registro = () => fs.readFileSync(path.join(CARTELLA, "registro.txt"), "utf8");
ok(!registro().includes(CHIAVE), "la chiave e' finita nel registro");

// ---- 2: stesso contenuto, non manda; gli avversari gia' letti non si rileggono ----
const primaEA = richiesteEA.length;
await giro();
ok(put.length === 1, "senza partite nuove non deve mandare");
const avvChiesti = richiesteEA.slice(primaEA).filter((r) => r.u.includes("overallStats") && !r.u.includes("clubIds=18510")).length;
ok(avvChiesti === 0, `senza invio non si devono leggere avversari: chiesti ${avvChiesti}`);

// ---- 2 e 4: una partita nuova, file gia' presente, un 409 ----
partiteLega = [partita(108, 1700099999, "2001"), ...partiteLega];
shaPresente = "abc123"; rispondi409 = 1;
await giro();
ok(put.length === 2, "partita nuova: atteso un invio dopo il 409");
ok(put[1].sha === "abc123", "deve mandare lo sha del file presente");
const secondo = JSON.parse(Buffer.from(put[1].content, "base64").toString("utf8"));
const giaLetti = new Set(mandato.avversari.map((a) => a.clubId));
ok(secondo.avversari.every((a) => !giaLetti.has(a.clubId)), "un avversario letto da poco non va riletto");

// ---- 7: l'avviso ----
// Il finto termux-notification scrive gli argomenti ricevuti, uno per riga di file.
const NOTIFICHE = path.join(CARTELLA, "notifiche.txt");
const finto = path.join(CARTELLA, "finto-notifica.mjs");
fs.writeFileSync(finto, `import fs from "node:fs"; fs.appendFileSync(${JSON.stringify(NOTIFICHE)}, JSON.stringify(process.argv.slice(2)) + "\\n");`);
process.env.LENTONI_NOTIFICA = finto;
const notifiche = () => fs.existsSync(NOTIFICHE)
  ? fs.readFileSync(NOTIFICHE, "utf8").split("\n").filter(Boolean).map((r) => JSON.parse(r)) : [];
const val = (a, k) => a[a.indexOf(k) + 1];
const stato = () => JSON.parse(fs.readFileSync(path.join(CARTELLA, "stato.json"), "utf8"));

shaPresente = null;
partiteLega = [partita(109, 1700100000, "2001"), ...partiteLega];
const putPrima = put.length;
rispondi500 = 1;
ok(await giro() === 1, "un invio fallito deve dare 1");
ok(notifiche().length === 0, "al primo invio fallito non si avvisa");
ok(stato().fallimenti && stato().fallimenti.quanti === 1, "il primo fallimento va contato");

rispondi500 = 1;
await giro();
let n = notifiche();
ok(n.length === 1, `al secondo fallimento di fila: attesa una notifica, ${n.length}`);
ok(n.length && val(n[0], "--id") === "lentoni-invio" && n[0].includes("--alert-once"), "notifica: sempre la stessa, suona una volta");
ok(n.length && /HTTP 500/.test(val(n[0], "--content")) && /2 volte/.test(val(n[0], "--content")), "notifica: errore e conteggio");
ok(n.every((a) => !a.join(" ").includes(CHIAVE)), "la chiave e' finita in una notifica");

rispondi500 = 1;
await giro();
n = notifiche();
ok(n.length === 2 && /3 volte/.test(val(n[1], "--content")) && val(n[1], "--id") === "lentoni-invio", "terzo fallimento: la stessa notifica aggiornata");
ok(put.length === putPrima, "un invio fallito non deve risultare mandato");

await giro();
n = notifiche();
ok(put.length === putPrima + 1, "dopo i fallimenti deve riprovare con le stesse partite, senza partite nuove");
ok(n.length === 3 && /ripreso/.test(val(n[2], "--title")) && val(n[2], "--id") === "lentoni-invio", "invio riuscito: la notifica dice ripreso");
ok(!stato().fallimenti, "dopo un invio riuscito il conteggio va azzerato");

partiteLega = [partita(110, 1700101000, "2001"), ...partiteLega];
await giro();
ok(notifiche().length === 3, "un invio riuscito senza fallimenti prima non deve avvisare");

// EA giu': notifica sua, con un id diverso, che non tocca quella dell'invio.
eaGiu = 1;
ok(await giro() === 1, "EA giu': il giro deve dare 1");
ok(notifiche().length === 3, "al primo giro con EA giu' non si avvisa");
ok(stato().fallimenti_ea && stato().fallimenti_ea.quanti === 1 && !stato().fallimenti, "EA giu' va contato a parte dall'invio");
eaGiu = 1;
await giro();
n = notifiche();
ok(n.length === 4 && val(n[3], "--id") === "lentoni-ea" && /EA non risponde/.test(val(n[3], "--title")), "secondo giro con EA giu': la notifica di EA");
ok(n.length === 4 && /HTTP 503/.test(val(n[3], "--content")) && /2 volte/.test(val(n[3], "--content")), "notifica di EA: errore e conteggio");
const putEA = put.length;
await giro();
n = notifiche();
ok(n.length === 5 && val(n[4], "--id") === "lentoni-ea" && /di nuovo/.test(val(n[4], "--title")), "EA torna: la notifica di EA dice ripreso");
ok(!stato().fallimenti_ea, "EA torna: il conteggio va azzerato");
ok(put.length === putEA, "EA torna senza partite nuove: niente invio");
// EA giu' una volta sola, poi torna: nessuna notifica, ma il conteggio si azzera.
eaGiu = 1;
await giro();
await giro();
ok(notifiche().length === 5 && !stato().fallimenti_ea, "un solo giro con EA giu': niente avvisi, conteggio azzerato");

// Il comando di notifica che manca (Termux:API non installato) non ferma niente.
process.env.LENTONI_NOTIFICA = path.join(CARTELLA, "non-esiste");
partiteLega = [partita(111, 1700102000, "2001"), ...partiteLega];
rispondi500 = 2;
await giro();
let esito = await giro().catch(() => "eccezione");
ok(esito === 1, `senza il comando di notifica il giro deve finire normalmente: ${esito}`);
ok(/avviso non mostrato/.test(registro()), "senza il comando di notifica va scritto nel registro");
await giro();
ok(put.length === putPrima + 3, "senza il comando di notifica l'invio deve riprendere lo stesso");

// ---- funzioni pure ----
const ora = new Date("2026-12-02T12:00:00Z");
ok(daMandare(["a"], { ultimi_id: ["a"], ultimo_invio: "2026-12-02T07:00:00Z" }, ora).manda === false, "5 ore: non manda");
ok(daMandare(["a"], { ultimi_id: ["a"], ultimo_invio: "2026-12-02T05:00:00Z" }, ora).manda === true, "7 ore: rinfresco");
ok(daMandare(["a", "b"], { ultimi_id: ["a"], ultimo_invio: "2026-12-02T11:00:00Z" }, ora).nuove === 1, "una nuova");
const { scelti } = avversariDaLeggere([partita(1, 1, "50")], { avversari: { "50": "2026-11-17T12:00:00Z" } }, ora);
ok(scelti.length === 1, "letto 15 giorni fa: va riletto");
const r2 = avversariDaLeggere([partita(1, 1, "50")], { avversari: { "50": "2026-11-25T12:00:00Z" } }, ora);
ok(r2.scelti.length === 0, "letto 7 giorni fa: non va riletto");

const f1 = { dal: "2026-12-02T11:00:00Z", quanti: 3, errore: "HTTP 500" };
ok(/Riprova da solo/.test(decidiAvviso("invio", f1, false, ora).testo), "dopo un'ora: riprova da solo");
ok(/premi il tasto/.test(decidiAvviso("invio", { ...f1, dal: "2026-12-02T09:30:00Z" }, false, ora).testo), "dopo due ore e mezza: premi il tasto");
ok(/premi il tasto/.test(decidiAvviso("ea", { ...f1, dal: "2026-12-02T09:30:00Z" }, false, ora).testo), "EA giu' da due ore e mezza: premi il tasto");
ok(decidiAvviso("invio", { ...f1, quanti: 1 }, true, ora) === null, "un fallimento solo, mai avvisato: niente ripreso");

fs.rmSync(CARTELLA, { recursive: true, force: true });
console.log(errori ? `${errori} errori su ${controlli} controlli` : `Il raccoglitore manda quello che il ciclo accetta (${controlli} controlli).`);
process.exitCode = errori ? 1 : 0;
