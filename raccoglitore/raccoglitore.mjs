#!/usr/bin/env node
// Raccoglitore Lentoni: legge le partite da EA e le manda alla dashboard.
//
// Gira sul telefono di Peppe (Android, Termux), che e' sempre acceso ed esce da una
// connessione di casa: EA risponde a una richiesta onesta da li', non dai server di GitHub.
// Nato il 02/12/2026, quando il gestore di proclubstracker ha risposto che non ammette
// richieste automatiche alla sua API. Vedi README, «Il raccoglitore».
//
// Perche' Node e non Python: EA sta dietro Akamai, che il 02/12/2026 rispondeva 403 alla
// libreria standard di Python e 200 al fetch di Node, con lo stesso User-Agent onesto. Non si
// imita nessun browser: e' solo il programma che fa la richiesta.
//
// Ogni giro chiede a EA le ultime 10 partite di campionato e di playoff, la scheda del club,
// i giocatori e qualche avversario non ancora letto, e scrive tutto in arrivi/club.json sul
// repository, nella stessa forma del tasto: da li' il ciclo su GitHub fa quello che ha sempre
// fatto. Manda il file solo se c'e' una partita nuova, o ogni RINFRESCO_ORE per tenere
// aggiornati skill rating e giocatori: senza partite non riempie il repository di commit.
// Le amichevoli non si chiedono: non sono mai entrate nell'archivio e non devono entrarci.
//
// Uso:
//   node raccoglitore.mjs --prova       legge EA e dice cosa manderebbe, non scrive niente
//   node raccoglitore.mjs --una-volta   un giro solo
//   node raccoglitore.mjs --ciclo       un giro ogni 20 minuti, per sempre (lo avvia Termux:Boot)
//   node raccoglitore.mjs --stato       le ultime righe del registro
//
// La chiave GitHub («Raccoglitore Lentoni», solo questo repository, Contents in scrittura)
// sta in ~/.lentoni/token, leggibile solo dal proprietario. Non si stampa mai.
// Nessuna dipendenza: solo Node (18 o piu' recente).

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const CLUB = "18510";
const PIATTAFORMA = "common-gen5";
const REPO = "Pesix97/lentoni-dashboard";
const PERCORSO = "arrivi/club.json";
const EA = "https://proclubs.ea.com/api/fc";
// Onesto: dice chi siamo.
const UA = "lentoni-dashboard raccoglitore (uso personale)";

const CARTELLA = process.env.LENTONI_CARTELLA || path.join(os.homedir(), ".lentoni");
const PAUSA = 20 * 60 * 1000;   // fra due giri: EA tiene 10 partite, una ogni ~19 minuti
const RINFRESCO_ORE = 6;        // anche senza partite nuove, un invio ogni tanto
const AVVERSARI_GIORNI = 14;    // un avversario si rilegge dopo questi giorni
const AVVERSARI_PER_GIRO = 5;   // EA accetta un club per richiesta: pochi per volta
const PAUSA_AVVERSARI = 1500;
const RIGHE_REGISTRO = 500;

const dorme = (ms) => new Promise((r) => setTimeout(r, ms));
const iso = (d = new Date()) => d.toISOString().replace(/\.\d{3}Z$/, "Z");
const file = (n) => path.join(CARTELLA, n);

function registra(riga) {
  fs.mkdirSync(CARTELLA, { recursive: true });
  const f = file("registro.txt");
  const righe = fs.existsSync(f) ? fs.readFileSync(f, "utf8").split("\n").filter(Boolean) : [];
  const d = new Date();
  const ora = `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")} `
    + `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")} UTC`;
  righe.push(`${ora}  ${riga}`);
  fs.writeFileSync(f, righe.slice(-RIGHE_REGISTRO).join("\n") + "\n");
  console.log(riga);
}

function leggiStato() {
  try { return JSON.parse(fs.readFileSync(file("stato.json"), "utf8")); } catch { return {}; }
}

function scriviStato(stato) {
  fs.mkdirSync(CARTELLA, { recursive: true });
  fs.writeFileSync(file("stato.json"), JSON.stringify(stato, null, 1));
}

class ErroreHttp extends Error {
  constructor(codice, dove) { super(`HTTP ${codice} da ${dove}`); this.codice = codice; }
}

async function ea(percorso) {
  const r = await fetch(EA + percorso, {
    headers: { "User-Agent": UA, "Accept": "application/json" },
    signal: AbortSignal.timeout(20000),
  });
  if (!r.ok) throw new ErroreHttp(r.status, "EA");
  return r.json();
}

const partite = (tipo) =>
  ea(`/clubs/matches?matchType=${tipo}&platform=${PIATTAFORMA}&clubIds=${CLUB}&maxResultCount=10`);

export function avversariDaLeggere(tutte, stato, ora = new Date()) {
  const visti = stato.avversari || {};
  const scelti = [], nomi = {};
  for (const m of tutte) {
    for (const [cid, c] of Object.entries(m.clubs || {})) {
      if (cid === CLUB) continue;
      nomi[cid] = (c && c.details && c.details.name) || nomi[cid] || null;
      const quando = visti[cid];
      const vecchio = !quando || (ora - new Date(quando)) / 86400000 >= AVVERSARI_GIORNI;
      if (vecchio && !scelti.includes(cid)) scelti.push(cid);
    }
  }
  return { scelti: scelti.slice(0, AVVERSARI_PER_GIRO), nomi };
}

async function raccogli() {
  const lega = await partite("leagueMatch");
  const playoff = await partite("playoffMatch");
  const dati = {
    clubId: CLUB,
    platform: PIATTAFORMA,
    overallStats: (await ea(`/clubs/overallStats?platform=${PIATTAFORMA}&clubIds=${CLUB}`))[0],
    memberStats: await ea(`/members/stats?platform=${PIATTAFORMA}&clubId=${CLUB}`),
    clubInfoData: await ea(`/clubs/info?platform=${PIATTAFORMA}&clubIds=${CLUB}`),
    matches: { league: lega, playoff, friendly: [] },
    avversari: [],
    fonte: "telefono",
  };
  dati.salvato_il = iso();
  return dati;
}

// Gli avversari si leggono solo quando il file parte davvero: altrimenti ogni giro senza
// partite rileggerebbe gli stessi club e butterebbe via la risposta.
async function aggiungiAvversari(dati, stato) {
  const { scelti, nomi } = avversariDaLeggere([...dati.matches.league, ...dati.matches.playoff], stato);
  for (const cid of scelti) {
    await dorme(PAUSA_AVVERSARI);
    try {
      const o = (await ea(`/clubs/overallStats?platform=${PIATTAFORMA}&clubIds=${cid}`))[0];
      if (o) dati.avversari.push({ ...o, clubId: cid, name: nomi[cid], letto_il: iso() });
    } catch { /* si riprova al giro dopo */ }
  }
}

function chiave() {
  if (process.env.LENTONI_TOKEN) return process.env.LENTONI_TOKEN.trim();
  const f = file("token");
  if (!fs.existsSync(f)) throw new Error(`manca la chiave: ${f}`);
  return fs.readFileSync(f, "utf8").trim();
}

async function github(metodo, corpo, token) {
  const r = await fetch(`https://api.github.com/repos/${REPO}/contents/${PERCORSO}`, {
    method: metodo,
    headers: {
      "Authorization": `Bearer ${token}`, "Accept": "application/vnd.github+json",
      "User-Agent": UA, "Content-Type": "application/json",
    },
    body: corpo ? JSON.stringify(corpo) : undefined,
    signal: AbortSignal.timeout(30000),
  });
  if (!r.ok) throw new ErroreHttp(r.status, "GitHub");
  return r.json();
}

// Scrive arrivi/club.json. Se il file c'e' gia' (il ciclo non l'ha ancora tolto, o il tasto
// e' arrivato prima) serve il suo sha; se cambia nel frattempo si riprova una volta.
async function invia(dati, token) {
  const contenuto = Buffer.from(JSON.stringify(dati), "utf8").toString("base64");
  for (const tentativo of [1, 2]) {
    let sha = null;
    try { sha = (await github("GET", null, token)).sha; }
    catch (e) { if (e.codice !== 404) throw e; }
    const d = new Date();
    const corpo = {
      message: `Partite dal telefono ${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")} UTC`,
      content: contenuto,
    };
    if (sha) corpo.sha = sha;
    try { await github("PUT", corpo, token); return; }
    catch (e) { if (![409, 422].includes(e.codice) || tentativo === 2) throw e; }
  }
}

function riassunto(dati) {
  const tutte = [...dati.matches.league, ...dati.matches.playoff];
  const ultima = Math.max(0, ...tutte.map((m) => Number(m.timestamp) || 0));
  const quando = ultima ? iso(new Date(ultima * 1000)).slice(0, 16).replace("T", " ") : "-";
  return `${dati.matches.league.length} campionato, ${dati.matches.playoff.length} playoff, `
    + `ultima ${quando} UTC, skill ${dati.overallStats && dati.overallStats.skillRating}, `
    + `avversari letti ${dati.avversari.length}`;
}

export function daMandare(ids, stato, ora = new Date()) {
  const prima = new Set(stato.ultimi_id || []);
  const nuove = ids.filter((i) => !prima.has(i)).length;
  const scaduto = !stato.ultimo_invio || (ora - new Date(stato.ultimo_invio)) > RINFRESCO_ORE * 3600000;
  return { nuove, manda: nuove > 0 || scaduto };
}

export async function giro(prova = false) {
  const stato = leggiStato();
  let dati;
  try { dati = await raccogli(); }
  catch (e) { registra(`EA non ha risposto: ${e.message}`); return 1; }
  const ids = [...dati.matches.league, ...dati.matches.playoff].map((m) => String(m.matchId)).sort();
  const { nuove, manda } = daMandare(ids, stato);
  if (prova) {
    await aggiungiAvversari(dati, stato);
    // Il file che manderebbe, per controllarlo a mano: niente chiave, niente GitHub.
    fs.mkdirSync(CARTELLA, { recursive: true });
    fs.writeFileSync(file("prova.json"), JSON.stringify(dati));
    console.log(riassunto(dati));
    console.log(`partite nuove rispetto all'ultimo invio: ${nuove}; ${manda ? "manderebbe" : "non manderebbe"} il file`);
    return 0;
  }
  if (!manda) { registra(`niente di nuovo (${riassunto(dati)})`); return 0; }
  await aggiungiAvversari(dati, stato);
  try { await invia(dati, chiave()); }
  catch (e) {
    registra(`invio non riuscito: ${e.message}` + ([401, 403].includes(e.codice) ? " (controlla la chiave)" : ""));
    return 1;
  }
  stato.avversari = stato.avversari || {};
  for (const a of dati.avversari) stato.avversari[a.clubId] = a.letto_il;
  stato.ultimi_id = ids;
  stato.ultimo_invio = dati.salvato_il;
  scriviStato(stato);
  registra(`MANDATO: ${nuove} partite nuove (${riassunto(dati)})`);
  return 0;
}

async function main(modo = "--una-volta") {
  if (modo === "--prova") return giro(true);
  if (modo === "--una-volta") return giro();
  if (modo === "--stato") {
    const f = file("registro.txt"), a = file("avvio.txt");
    const coda = (n, k) => fs.readFileSync(n, "utf8").split("\n").filter(Boolean).slice(-k).join("\n");
    console.log(`adesso: ${iso().slice(11, 16)} UTC`);
    console.log(fs.existsSync(f) ? coda(f, 15) : "registro vuoto");
    if (fs.existsSync(a)) console.log("--- avvio ---\n" + coda(a, 4));
    return 0;
  }
  if (modo === "--ciclo") {
    // Il pid, perche' l'avvio (Termux:Boot o installa.sh) non ne lanci due.
    fs.mkdirSync(CARTELLA, { recursive: true });
    fs.writeFileSync(file("pid"), String(process.pid));
    registra("avviato");
    for (;;) {
      try { await giro(); } catch (e) { registra(`giro fallito: ${e.message}`); }
      await dorme(PAUSA);
    }
  }
  console.log("uso: node raccoglitore.mjs --prova | --una-volta | --ciclo | --stato");
  return 2;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"))) {
  main(process.argv[2]).then((c) => { process.exitCode = c; });
}
