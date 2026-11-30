// Prova del tasto in jsdom: segnalibro e ricevitore eseguiti davvero, con la rete finta.
// Uso:  node tasto/test_tasto.js     (serve jsdom, come test_apertura.js)
//
// Il riferimento indipendente e' il JSON di partenza: quello che il ricevitore manda a GitHub
// si decodifica dal base64 e si confronta con l'originale, non con cio' che la pagina scrive.
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const QUI = __dirname;
const club = JSON.parse(fs.readFileSync(path.join(QUI, "..", "club.json"), "utf8")).attivo;
let falliti = 0;
const ok = (cond, cosa) => { console.log((cond ? "  ok   " : "  NO   ") + cosa); if (!cond) falliti++; };
const attendi = (ms) => new Promise((r) => setTimeout(r, ms));

function risposta(extra) {
  return Object.assign({
    clubId: club.club_id, platform: club.piattaforma, overallStats: { skillRating: "1500" },
    memberStats: { members: [{ name: "Caffè è più" }] },          // accenti: il base64 deve reggere l'UTF-8
    clubInfoData: { [String(club.club_id)]: { name: "Lentoni" } },
    matches: { league: [{ matchId: "1", timestamp: 1796000000 }, { matchId: "2", timestamp: 1796001000 }], playoff: [], friendly: [] },
    salvato_il: "2026-11-30T23:00:00Z",
  }, extra || {});
}

async function ricevitore({ chiave = "pat-finto", esistente = false, conOpener = true, fonte = null } = {}) {
  const html = fs.readFileSync(path.join(QUI, "ricevitore.html"), "utf8").replace(/<script src="ricevitore.js"><\/script>/, "");
  const dom = new JSDOM(html, { url: "https://pesix97.github.io/lentoni-dashboard/tasto/ricevitore.html", runScripts: "outside-only" });
  const w = dom.window;
  const chiamate = [];
  const annunci = [];
  const opener = { postMessage: (m, o) => annunci.push([m, o]) };
  Object.defineProperty(w, "opener", { value: conOpener ? opener : null });
  if (chiave) w.localStorage.setItem("lentoni-tasto-chiave", chiave);
  w.fetch = async (url, opz = {}) => {
    chiamate.push({ url, opz });
    const risp = (status, corpo) => ({ ok: status < 300, status, json: async () => corpo });
    if (url === "../club.json") return risp(200, { attivo: club });
    if (url.startsWith("https://proclubstracker.com/api/")) {
      if (fonte === "cors") throw new w.TypeError("Failed to fetch");
      if (fonte === "403") return risp(403, {});
      const d = risposta(); delete d.salvato_il; return risp(200, d);
    }
    if (url.endsWith("?ref=main")) return esistente ? risp(200, { sha: "abc123" }) : risp(404, {});
    if (opz.method === "PUT") return risp(201, {});
    return risp(500, {});
  };
  w.TextEncoder = TextEncoder;
  w.eval(fs.readFileSync(path.join(QUI, "ricevitore.js"), "utf8"));
  await attendi(20);
  const manda = (dati, origine = "https://proclubstracker.com", source = opener) =>
    w.dispatchEvent(new w.MessageEvent("message", { data: { tipo: "partite", dati }, origin: origine, source }));
  const put = () => chiamate.filter((c) => c.opz.method === "PUT");
  const stato = () => w.document.getElementById("stato").textContent;
  return { w, annunci, chiamate, manda, put, stato };
}

(async () => {
  console.log("Ricevitore");
  {
    const r = await ricevitore();
    ok(r.annunci.length === 1 && r.annunci[0][0].tipo === "pronto" && r.annunci[0][0].club === club.club_id,
       "annuncia al segnalibro il club di club.json (" + club.club_id + ")");
    const dati = risposta();
    r.manda(dati);
    await attendi(30);
    const p = r.put();
    ok(p.length === 1, "una sola scrittura su GitHub");
    ok(p[0] && p[0].url === "https://api.github.com/repos/Pesix97/lentoni-dashboard/contents/arrivi/club.json", "nel percorso che legge giro.sh");
    const corpo = p[0] && JSON.parse(p[0].opz.body);
    const decodificato = corpo && JSON.parse(Buffer.from(corpo.content, "base64").toString("utf8"));
    ok(JSON.stringify(decodificato) === JSON.stringify(dati), "il file salvato e' identico alla risposta, accenti compresi");
    ok(corpo && corpo.branch === "main" && !("sha" in corpo), "su main, senza sha quando il file non c'e'");
    ok(p[0] && p[0].opz.headers.Authorization === "Bearer pat-finto", "con la chiave del dispositivo");
    ok(/^Fatto: 2 partite/.test(r.stato()), "dice quante partite ha salvato: «" + r.stato() + "»");
  }
  {
    const r = await ricevitore({ esistente: true });
    r.manda(risposta());
    await attendi(30);
    const corpo = r.put()[0] && JSON.parse(r.put()[0].opz.body);
    ok(corpo && corpo.sha === "abc123", "se il file c'e' gia', lo sostituisce passando lo sha");
  }
  {
    const r = await ricevitore();
    r.manda(risposta(), "https://sito-qualunque.example");
    r.manda(risposta(), "https://proclubstracker.com", { postMessage() {} });
    await attendi(30);
    ok(r.put().length === 0, "ignora messaggi da altre origini o da un'altra finestra");
  }
  {
    const r = await ricevitore();
    r.manda(risposta({ clubId: 2703620 }));
    await attendi(30);
    ok(r.put().length === 0 && /club 2703620/.test(r.stato()), "scarta le partite di un altro club: «" + r.stato() + "»");
  }
  {
    const r = await ricevitore({ chiave: "" });
    r.manda(risposta());
    await attendi(30);
    ok(r.put().length === 0 && !r.w.document.getElementById("chiave").hidden, "senza chiave chiede la chiave e non scrive");
    r.w.document.getElementById("campoChiave").value = "pat-nuovo";
    r.w.document.getElementById("salvaChiave").click();
    await attendi(30);
    ok(r.put().length === 1 && r.put()[0].opz.headers.Authorization === "Bearer pat-nuovo", "salvata la chiave, manda le partite che aspettavano");
  }

  console.log("Icona sulla home (ricevitore aperto da solo)");
  {
    const r = await ricevitore({ conOpener: false, fonte: "ok" });
    await attendi(40);
    const f = r.chiamate.find((c) => c.url.startsWith("https://proclubstracker.com/"));
    ok(f && f.url === "https://proclubstracker.com/api/clubs/" + club.club_id + "?platform=" + club.piattaforma, "chiede alla fonte la richiesta di giro.sh");
    const corpo = r.put()[0] && JSON.parse(r.put()[0].opz.body);
    const dec = corpo && JSON.parse(Buffer.from(corpo.content, "base64").toString("utf8"));
    const atteso = risposta(); delete atteso.salvato_il;
    ok(dec && JSON.stringify(dec.matches) === JSON.stringify(atteso.matches) && /Z$/.test(dec.salvato_il), "se la fonte risponde, salva le sue partite con l'ora");
    ok(/^Fatto/.test(r.stato()), "e dice Fatto: «" + r.stato() + "»");
  }
  for (const caso of ["cors", "403"]) {
    const r = await ricevitore({ conOpener: false, fonte: caso });
    await attendi(40);
    ok(r.put().length === 0 && /Usa il tasto/.test(r.stato()), "fonte " + caso + ": non salva e rimanda al tasto: «" + r.stato().slice(0, 70) + "…»");
  }

  console.log("Segnalibro");
  {
    {
      const riga = fs.readFileSync(path.join(QUI, "segnalibro.txt"), "utf8").trim();
      ok(riga.startsWith("javascript:"), "segnalibro.txt e' una riga javascript:");
      const codice = decodeURIComponent(riga.slice("javascript:".length));
      const dom = new JSDOM("<!doctype html><p>club</p>", { url: "https://proclubstracker.com/club/" + club.club_id, runScripts: "outside-only" });
      const w = dom.window;
      const ricevuti = [];
      const finestra = { postMessage: (m, o) => ricevuti.push([m, o]) };
      let aperto = null;
      w.open = (u) => { aperto = u; return finestra; };
      const richieste = [];
      const dati = risposta();
      delete dati.salvato_il;
      w.fetch = async (u) => { richieste.push(u); return { ok: true, status: 200, json: async () => JSON.parse(JSON.stringify(dati)) }; };
      w.eval(codice);
      ok(aperto === "https://pesix97.github.io/lentoni-dashboard/tasto/ricevitore.html", "apre il ricevitore subito, prima di scaricare");
      ok(richieste.length === 0, "non scarica niente prima che il ricevitore sia pronto");
      w.dispatchEvent(new w.MessageEvent("message", { data: { tipo: "pronto", club: club.club_id, piattaforma: club.piattaforma }, origin: "https://pesix97.github.io", source: finestra }));
      await attendi(30);
      ok(richieste[0] === "/api/clubs/" + club.club_id + "?platform=" + club.piattaforma, "chiede la stessa risposta di giro.sh: " + richieste[0]);
      const m = ricevuti[0] && ricevuti[0][0];
      ok(m && m.tipo === "partite" && ricevuti[0][1] === "https://pesix97.github.io", "passa le partite solo all'origine del ricevitore");
      ok(m && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(m.dati.salvato_il), "aggiunge l'ora del salvataggio");
      ok(m && JSON.stringify(m.dati.matches) === JSON.stringify(dati.matches), "le partite passano intatte");
    }
    {
      const riga = fs.readFileSync(path.join(QUI, "segnalibro.txt"), "utf8").trim();
      const dom = new JSDOM("<!doctype html>", { url: "https://www.google.com/", runScripts: "outside-only" });
      let avviso = "", aperto = false;
      dom.window.alert = (t) => { avviso = t; };
      dom.window.open = () => { aperto = true; return {}; };
      dom.window.eval(decodeURIComponent(riga.slice("javascript:".length)));
      ok(!aperto && /proclubstracker/.test(avviso), "premuto su un altro sito, avvisa e non apre niente");
    }
  }

  console.log(falliti ? `\n${falliti} controlli falliti` : "\nTutto ok");
  process.exit(falliti ? 1 : 0);
})();
