// Ricevitore del tasto «Salva Lentoni» (30/11/2026). Vedi README, «Il tasto».
//
// Il segnalibro, premuto sulla pagina del club su proclubstracker, apre questa pagina e le
// passa la stessa risposta che giro.sh scaricherebbe dalla fonte. Questa pagina la salva nel
// repository come arrivi/club.json; il push fa partire un giro, che la archivia (tasto.py).
//
// La chiave GitHub sta solo qui, nel localStorage di questo dispositivo: la pagina della
// fonte non la vede mai, il segnalibro non la contiene.
"use strict";

const REPO = "Pesix97/lentoni-dashboard";
const PERCORSO = "arrivi/club.json";
const ORIGINI = ["https://proclubstracker.com", "https://www.proclubstracker.com"];
const CHIAVE = "lentoni-tasto-chiave";

const statoEl = document.getElementById("stato");
const sezioneChiave = document.getElementById("chiave");
let inAttesa = null;   // partite arrivate prima che ci fosse la chiave
let club = null;

function scrivi(testo, tipo) {
  statoEl.textContent = testo;
  statoEl.className = tipo || "";
}

function leggiChiave() {
  try { return localStorage.getItem(CHIAVE) || ""; } catch (e) { return ""; }
}

// Le stesse regole di tasto.py: se qui passa e lì no, il giro scarta il file e lo dice.
function controlla(d) {
  if (!d || typeof d !== "object" || Array.isArray(d)) return "risposta vuota o non valida";
  for (const k of ["overallStats", "memberStats", "clubInfoData", "matches"]) {
    if (!(k in d)) return "manca " + k;
  }
  if (String(d.clubId) !== String(club.club_id)) return "è del club " + d.clubId + ", non di " + club.club_id;
  if (String(d.platform) !== String(club.piattaforma)) return "piattaforma " + d.platform + ", non " + club.piattaforma;
  if (!d.matches || !Array.isArray(d.matches.league)) return "le partite non hanno la forma attesa";
  if (!d.clubInfoData || !(String(club.club_id) in d.clubInfoData)) return "mancano i dati del club";
  return null;
}

function base64(testo) {
  const byte = new TextEncoder().encode(testo);
  let s = "";
  for (let i = 0; i < byte.length; i += 0x8000) s += String.fromCharCode.apply(null, byte.subarray(i, i + 0x8000));
  return btoa(s);
}

async function manda(dati) {
  const chiave = leggiChiave();
  if (!chiave) {
    inAttesa = dati;
    sezioneChiave.hidden = false;
    scrivi("Partite ricevute. Manca la chiave per salvarle.");
    return;
  }
  scrivi("Salvo le partite…");
  const url = "https://api.github.com/repos/" + REPO + "/contents/" + PERCORSO;
  const testa = { "Authorization": "Bearer " + chiave, "Accept": "application/vnd.github+json" };
  try {
    let sha;
    const prima = await fetch(url + "?ref=main", { headers: testa, cache: "no-store" });
    if (prima.ok) sha = (await prima.json()).sha;
    else if (prima.status !== 404) throw new Error(spiega(prima.status));
    const ora = new Date().toISOString().slice(11, 16);
    const corpo = { message: "Partite dal tasto " + ora + " UTC", content: base64(JSON.stringify(dati)), branch: "main" };
    if (sha) corpo.sha = sha;
    const r = await fetch(url, { method: "PUT", headers: testa, body: JSON.stringify(corpo) });
    if (!r.ok) throw new Error(spiega(r.status));
    const m = dati.matches;
    const tutte = [].concat(m.league || [], m.playoff || [], m.friendly || []);
    const ultima = Math.max.apply(null, tutte.map(p => Number(p.timestamp) || 0));
    const quando = ultima > 0 ? new Date(ultima * 1000).toLocaleString("it-IT", { weekday: "short", hour: "2-digit", minute: "2-digit" }) : "?";
    scrivi("Fatto: " + tutte.length + " partite salvate (l'ultima: " + quando + "). " +
           "Il giro parte da solo, fra qualche minuto sono sulla dashboard.", "ok");
  } catch (e) {
    scrivi("Non salvate: " + e.message, "ko");
  }
}

function spiega(codice) {
  if (codice === 401) return "chiave non valida o scaduta (401).";
  if (codice === 403 || codice === 404) return "la chiave non ha il permesso di scrivere su questo repository (" + codice + ").";
  return "GitHub ha risposto " + codice + ".";
}

document.getElementById("salvaChiave").addEventListener("click", () => {
  const v = document.getElementById("campoChiave").value.trim();
  if (!v) return;
  try { localStorage.setItem(CHIAVE, v); } catch (e) { scrivi("Questo browser non lascia salvare la chiave.", "ko"); return; }
  document.getElementById("campoChiave").value = "";
  sezioneChiave.hidden = true;
  if (inAttesa) { const d = inAttesa; inAttesa = null; manda(d); }
  else scrivi("Chiave salvata.", "ok");
});

document.getElementById("dimentica").addEventListener("click", () => {
  try { localStorage.removeItem(CHIAVE); } catch (e) { /* niente da togliere */ }
  scrivi("Chiave tolta da questo dispositivo.");
});

window.addEventListener("message", (e) => {
  if (!ORIGINI.includes(e.origin) || e.source !== window.opener || !club) return;
  const msg = e.data || {};
  if (msg.tipo === "errore") { scrivi("La pagina del club non ha dato le partite: " + msg.testo, "ko"); return; }
  if (msg.tipo !== "partite") return;
  const motivo = controlla(msg.dati);
  if (motivo) { scrivi("Partite scartate: " + motivo + ".", "ko"); return; }
  manda(msg.dati);
});

async function prendiDaSola() {
  scrivi("Prendo le partite da proclubstracker…");
  const url = ORIGINI[0] + "/api/clubs/" + encodeURIComponent(club.club_id) +
              "?platform=" + encodeURIComponent(club.piattaforma);
  let dati;
  try {
    const r = await fetch(url, { cache: "no-store" });
    if (!r.ok) throw new Error("la fonte ha risposto " + r.status);
    dati = await r.json();
  } catch (e) {
    // Un rifiuto CORS arriva come TypeError senza dettagli: il browser non dice di piu'.
    const perche = e instanceof TypeError ? "proclubstracker non lascia leggere le partite da qui" : e.message;
    scrivi("Da qui non si può: " + perche + ". Usa il tasto: apri la pagina del club, " +
           "scrivi «Salva Lentoni» nella barra degli indirizzi e tocca il preferito.", "ko");
    return;
  }
  dati.salvato_il = new Date().toISOString().slice(0, 19) + "Z";
  const motivo = controlla(dati);
  if (motivo) { scrivi("Partite scartate: " + motivo + ".", "ko"); return; }
  await manda(dati);
}

(async function avvia() {
  try {
    const r = await fetch("../club.json", { cache: "no-store" });
    club = (await r.json()).attivo;
  } catch (e) {
    scrivi("Non riesco a leggere quale club salvare (club.json).", "ko");
    return;
  }
  if (!window.opener) {
    // Aperta da sola (l'icona sulla schermata home, 30/11/2026): prova a chiedere le partite
    // direttamente alla fonte, dal browser di chi tocca. Riesce solo se la fonte permette ad
    // altri siti di leggerla (CORS); se no lo dice e resta il tasto.
    await prendiDaSola();
    return;
  }
  // Il segnalibro aspetta questo segnale per sapere quale club chiedere: cosi' al cambio di
  // titolo basta club.json, il segnalibro non va riscritto. Club e piattaforma non sono
  // segreti, quindi possono andare a qualunque origine; le partite si accettano solo dalla fonte.
  window.opener.postMessage({ tipo: "pronto", club: club.club_id, piattaforma: club.piattaforma }, "*");
})();
