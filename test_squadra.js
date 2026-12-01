// Dati squadra, ricalcolati dalle partite e confrontati con cio' che la pagina STAMPA.
//
// NATO IL 01/12/2026 con la sezione. Questo file non chiama funzioni della pagina: legge
// DATA.matches e DATA.matchPlayers, somma per conto suo e confronta ogni tessera della scheda
// e ogni riga di «Noi contro loro» per tutti e tre i filtri (tutte, ultimo mese, ultime 10).
// La riga di carriera di ogni titolo si controlla contro le partite DELLA PAGINA DI QUEL
// TITOLO (index.html per l'attivo, archivio/*.html per gli altri), non contro i numeri che
// Python ha messo in DATA.carriera.squadra: altrimenti si confronterebbe un numero con se stesso.
//
// Uso:  node test_squadra.js [percorso/index.html]

const fs = require("fs");
const path = require("path");
let JSDOM;
try { ({ JSDOM } = require("jsdom")); }
catch (e) { console.error("jsdom non installato: `npm install jsdom`. Senza, questo controllo non gira."); process.exit(2); }

const file = process.argv[2] || "index.html";
if (!fs.existsSync(file)) { console.error(`File non trovato: ${file}`); process.exit(1); }

let falliti = 0;
function verifica(descrizione, errori) {
  if (errori.length === 0) { console.log(`  ok    ${descrizione}`); return; }
  console.log(`  FAIL  ${descrizione}  ->  ${errori.length} differenze`);
  errori.slice(0, 6).forEach(e => console.log(`          ${e}`));
  falliti++;
}

function leggiDati(f) {
  const html = fs.readFileSync(f, "utf8");
  const ini = html.indexOf("const DATA = ") + "const DATA = ".length;
  return JSON.parse(html.slice(ini, ini + html.slice(ini).search(/;\r?\n/)));
}
const html = fs.readFileSync(file, "utf8");
const DATA = leggiDati(file);

// ---- Il riferimento ----------------------------------------------------------------------
const pct = (a, b) => b > 0 ? (100 * a / b).toFixed(1) + "%" : "-";
const med = (a, b) => b > 0 ? (a / b).toFixed(1) : "-";
function tot(lista, campo) { let t = 0; for (const x of lista) t += Number(x[campo]) || 0; return t; }

function partiteDel(dati, periodo) {
  const ordinate = [...(dati.matches || [])].sort((a, b) => (b.ts || 0) - (a.ts || 0));
  if (periodo === "dieci") return ordinate.slice(0, 10);
  if (periodo === "mese") {
    const ultima = ordinate.length ? ordinate[0].ts : 0;
    return ordinate.filter(m => m.ts > ultima - 30 * 24 * 3600);
  }
  return ordinate;
}
function attese(dati, partite) {
  const pag = []; for (const m of partite) for (const p of (dati.matchPlayers[m.match_id] || [])) pag.push(p);
  const n = partite.length;
  const V = partite.filter(m => m.win).length, P = partite.filter(m => m.tie).length;
  const GF = tot(partite, "goals_for"), GS = tot(partite, "goals_against");
  const voti = pag.map(p => p.rating).filter(v => v > 0);
  const inv = partite.filter(m => !m.goals_against).length;
  const scheda = {
    "Partite": String(n),
    "Bilancio": `${V}V ${P}P ${n - V - P}S`,
    "% vittorie": pct(V, n),
    "Media voto": voti.length ? (voti.reduce((a, b) => a + b, 0) / voti.length).toFixed(2) : "-",
    "Gol fatti": `${GF} · ${med(GF, n)} a partita`,
    "Gol subiti": `${GS} · ${med(GS, n)} a partita`,
    "Assist": `${tot(pag, "assists")} · ${pct(tot(pag, "assists"), tot(pag, "goals"))} dei gol`,
    "Tiri a partita": med(tot(pag, "shots"), n),
    "% tiri in gol": pct(GF, tot(pag, "shots")),
    "Passaggi riusciti a partita": med(tot(pag, "passes_made"), n),
    "Passaggi tentati a partita": med(tot(pag, "pass_attempts"), n),
    "% passaggi": pct(tot(pag, "passes_made"), tot(pag, "pass_attempts")),
    "Contrasti riusciti a partita": med(tot(pag, "tackles_made"), n),
    "% contrasti": pct(tot(pag, "tackles_made"), tot(pag, "tackle_attempts")),
    "Porta inviolata": `${inv} · ${pct(inv, n)}`,
    "Parate (portiere vero)": String(tot(pag, "saves")),
    "Cartellini rossi": String(tot(pag, "red_cards")),
  };
  // Noi contro loro: le partite in cui EA ha mandato i numeri dell'avversario.
  const ca = partite.filter(m => m.opp_players !== null && m.opp_players !== undefined
                              && m.opp_shots !== null && m.opp_shots !== undefined);
  const pa = []; for (const m of ca) for (const p of (dati.matchPlayers[m.match_id] || [])) pa.push(p);
  const k = ca.length;
  const confronto = {
    "Giocatori veri in campo": [med(tot(ca, "own_players"), k), med(tot(ca, "opp_players"), k)],
    "Gol a partita": [med(tot(ca, "goals_for"), k), med(tot(ca, "goals_against"), k)],
    "Tiri a partita": [med(tot(pa, "shots"), k), med(tot(ca, "opp_shots"), k)],
    "% tiri in gol": [pct(tot(ca, "goals_for"), tot(pa, "shots")), pct(tot(ca, "goals_against"), tot(ca, "opp_shots"))],
    "Passaggi riusciti a partita": [med(tot(pa, "passes_made"), k), med(tot(ca, "opp_passes_made"), k)],
    "% passaggi": [pct(tot(pa, "passes_made"), tot(pa, "pass_attempts")), pct(tot(ca, "opp_passes_made"), tot(ca, "opp_pass_attempts"))],
    "Contrasti riusciti a partita": [med(tot(pa, "tackles_made"), k), med(tot(ca, "opp_tackles_made"), k)],
    "% contrasti": [pct(tot(pa, "tackles_made"), tot(pa, "tackle_attempts")), pct(tot(ca, "opp_tackles_made"), tot(ca, "opp_tackle_attempts"))],
  };
  const carriera = [String(n), `${V}-${P}-${n - V - P}`, pct(V, n), med(GF, n), med(GS, n),
                    pct(GF, tot(pag, "shots")), pct(tot(pag, "passes_made"), tot(pag, "pass_attempts")),
                    voti.length ? (voti.reduce((a, b) => a + b, 0) / voti.length).toFixed(2) : "-"];
  return { scheda, confronto, k, n, carriera };
}

// ---- La pagina -----------------------------------------------------------------------------
const dom = new JSDOM(html.replace(/<script id="lib-chartjs">[\s\S]*?<\/script>/, ""), {
  runScripts: "dangerously", pretendToBeVisual: true, url: "https://pesix97.github.io/lentoni-dashboard/",
  beforeParse(w) {
    const nulla = () => {};
    const ctx = new Proxy({}, { get: (_, k) => {
      if (k === "createLinearGradient" || k === "createRadialGradient" || k === "createPattern") return () => ({ addColorStop: nulla });
      if (k === "measureText") return () => ({ width: 10 });
      if (k === "canvas") return { width: 1000, height: 1000 };
      return nulla; } });
    w.Chart = function () { return { destroy: nulla, update: nulla, data: { datasets: [] }, options: {} }; };
    w.Chart.register = nulla; w.Chart.defaults = new Proxy({}, { get: () => ({}) });
    w.matchMedia = () => ({ matches: false, addListener: nulla, removeListener: nulla, addEventListener: nulla, removeEventListener: nulla });
    w.IntersectionObserver = function () { return { observe: nulla, disconnect: nulla, unobserve: nulla }; };
    w.HTMLCanvasElement.prototype.getContext = () => ctx;
    w.HTMLCanvasElement.prototype.toDataURL = () => "data:,";
    w.scrollTo = nulla;
  },
});
const T = el => (el ? el.textContent.replace(/\s+/g, " ").trim() : "");

(async () => {
  await new Promise(r => setTimeout(r, 1500));
  const w = dom.window, d = w.document;

  console.log("\nMenu e indirizzi");
  w.location.hash = "#riepilogo";
  await new Promise(r => setTimeout(r, 50));
  const sez = d.getElementById("riepilogo");
  verifica("il vecchio indirizzo #riepilogo apre Dati squadra",
    sez && !sez.classList.contains("page-hidden") ? [] : ["la sezione resta nascosta"]);
  const voce = [...d.querySelectorAll("#navLinks a")].find(a => a.dataset.page === "squadra");
  verifica("«Dati squadra» e' nel menu, «Riepilogo» non piu'", [
    ...(voce && T(voce) === "Dati squadra" ? [] : ["voce Dati squadra assente"]),
    ...([...d.querySelectorAll("#navLinks a")].some(a => T(a) === "Riepilogo") ? ["Riepilogo ancora nel menu"] : []),
  ]);

  const periodi = { tutte: "Tutte", mese: "Ultimo mese", dieci: "Ultime 10" };
  const conteggi = {};
  for (const [periodo, etichetta] of Object.entries(periodi)) {
    console.log(`\nFiltro «${etichetta}»`);
    const bottone = d.querySelector(`#squadraFiltro [data-periodo="${periodo}"]`);
    bottone.dispatchEvent(new w.MouseEvent("click", { bubbles: true }));
    const att = attese(DATA, partiteDel(DATA, periodo));
    conteggi[periodo] = att.n;

    const err = [];
    const tessere = [...d.querySelectorAll("#squadraScheda .wrapped-card")];
    const stampate = Object.fromEntries(tessere.map(t => [T(t.querySelector(".label")), T(t.querySelector(".value"))]));
    for (const [k, v] of Object.entries(att.scheda)) {
      if (stampate[k] !== v) err.push(`${k}: stampato «${stampate[k]}», atteso «${v}»`);
    }
    if (tessere.length !== Object.keys(att.scheda).length) err.push(`${tessere.length} tessere, attese ${Object.keys(att.scheda).length}`);
    verifica(`la scheda: ${Object.keys(att.scheda).length} voci su ${att.n} partite`, err);

    const err2 = [];
    const righe = [...d.querySelectorAll("#squadraConfronto tbody tr")];
    for (const [voce, [noi, loro]] of Object.entries(att.confronto)) {
      const r = righe.find(x => T(x.cells[0]) === voce);
      if (!r) { err2.push(`riga «${voce}» assente`); continue; }
      if (T(r.cells[1]) !== noi) err2.push(`${voce}, Lentoni: «${T(r.cells[1])}», atteso «${noi}»`);
      if (T(r.cells[2]) !== loro) err2.push(`${voce}, avversari: «${T(r.cells[2])}», atteso «${loro}»`);
    }
    const sub = T(d.getElementById("squadraConfrontoSub"));
    if (!sub.startsWith(`su ${att.k} partite`)) err2.push(`sottotitolo «${sub}», attese ${att.k} partite`);
    if (att.k < att.n && !sub.includes(`di ${att.n}`)) err2.push(`sottotitolo «${sub}» non dice che sono ${att.k} su ${att.n}`);
    verifica(`noi contro loro, su ${att.k} partite con i numeri dell'avversario`, err2);
  }
  // Se i tre filtri contassero le stesse partite, il test non distinguerebbe un filtro rotto.
  verifica("i filtri contano partite diverse", conteggi.dieci === Math.min(10, conteggi.tutte)
    && conteggi.tutte > conteggi.dieci ? [] : [JSON.stringify(conteggi)]);

  console.log("\nCarriera della squadra");
  const err3 = [];
  const righe = [...d.querySelectorAll("#squadraCarriera tbody tr")];
  // L'attivo dalle partite di questa pagina, gli altri dalle partite della loro pagina.
  const pagine = [file, ...fs.readdirSync(path.join(path.dirname(file), "archivio"))
    .filter(f => f.endsWith(".html")).map(f => path.join(path.dirname(file), "archivio", f))];
  let controllati = 0;
  for (const f of pagine) {
    const dati = leggiDati(f);
    if (!dati.matches || !dati.matches.length) continue;
    const r = righe.find(x => x.dataset.titolo === dati.titolo);
    if (!r) { err3.push(`nessuna riga per ${dati.titolo}`); continue; }
    const att = attese(dati, partiteDel(dati, "tutte")).carriera;
    const stampati = [...r.cells].slice(1).map(T);
    att.forEach((v, i) => { if (stampati[i] !== v) err3.push(`${dati.titolo}, colonna ${i + 2}: «${stampati[i]}», atteso «${v}»`); });
    controllati++;
  }
  if (righe.length !== controllati) err3.push(`${righe.length} righe in tabella, ${controllati} titoli con partite`);
  verifica(`una riga per titolo (${controllati}), rifatta dalle partite della sua pagina`, err3);

  console.log(falliti ? `\n${falliti} controlli falliti.` : "\nDati squadra tornano con il ricalcolo.");
  process.exit(falliti ? 1 : 0);
})();
