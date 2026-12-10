// I grafici con le voci da scegliere (Andamento, Due voci a confronto, Squadra nel tempo),
// ricalcolati dalle partite e confrontati con le tabelle «Vedi i numeri» che la pagina STAMPA.
//
// NATO IL 10/12/2026 con i grafici. Questo file non chiama funzioni della pagina: legge
// DATA.matches, DATA.matchPlayers e DATA.serate, rifa' le medie per conto suo con le formule
// scritte qui sotto, e prova TUTTI i casi: ogni voce per ogni finestra (10, 20, tutto) e per
// ogni giocatore che si puo' scegliere, ogni coppia del confronto, ogni voce della squadra.
// Un grafico non si legge in jsdom (non c'e' un canvas vero): la tabella sotto ogni grafico e'
// scritta dagli stessi numeri del grafico, nello stesso giro, ed e' quella che si confronta.
//
// Tolleranza: la pagina stampa i valori arrotondati a d decimali, quindi lo scarto lecito e'
// al massimo mezza unita' dell'ultima cifra (0,005 con due decimali), piu' un niente per gli
// errori di virgola mobile. Non di piu': un errore di finestra o di formula sposta molto di piu'.
//
// Uso:  node test_grafici.js [percorso/index.html]

const fs = require("fs");
let JSDOM;
try { ({ JSDOM } = require("jsdom")); }
catch (e) { console.error("jsdom non installato: `npm install jsdom`. Senza, questo controllo non gira."); process.exit(2); }
const file = process.argv[2] || "index.html";
if (!fs.existsSync(file)) { console.error(`File non trovato: ${file}`); process.exit(1); }

let falliti = 0;
function verifica(descrizione, errori, controllati) {
  if (controllati === 0) { console.log(`  FAIL  ${descrizione}  ->  nessun caso controllato`); falliti++; return; }
  if (errori.length === 0) { console.log(`  ok    ${descrizione}${controllati ? ` (${controllati} valori)` : ""}`); return; }
  console.log(`  FAIL  ${descrizione}  ->  ${errori.length} differenze`);
  errori.slice(0, 6).forEach(e => console.log(`          ${e}`));
  falliti++;
}

let html = fs.readFileSync(file, "utf-8");
const ini = html.indexOf("const DATA = ") + "const DATA = ".length;
const fineDati = ini + html.slice(ini).search(/;\r?\n/);
const DATA = JSON.parse(html.slice(ini, fineDati));
const MIN = Number((html.match(/const LEADERBOARD_MIN_GAMES = (\d+);/) || [])[1]);

// I nomi nella pagina passano da un escape HTML (vedi pagina.js, neutralizzaNomi): per
// confrontarli con il testo delle celle si legge il testo, che e' quello originale.

// Un giocatore assente nelle ultime 10 serate, se i dati non ne hanno uno: senza, la regola del
// confronto (con 10 e 20 partite resta fuori chi non gioca da 10 serate) non avrebbe nessun caso
// su cui sbagliare, e toglierla non farebbe fallire niente (provato il 10/12/2026: con i dati di
// FC 27 era cosi'). Si tolgono le sue pagelle da quelle serate, nella pagina e qui, allo stesso modo.
let assente = null;
{
  const ordinate = [...DATA.matches].sort((a, b) => String(a.played_at || "").localeCompare(String(b.played_at || "")));
  const chiavi = [];
  const perId = new Map();
  (DATA.serate || []).forEach(s => s.matchIds.forEach(id => perId.set(id, s.chiave)));
  ordinate.forEach(m => { const k = perId.get(m.match_id) || m.match_id; if (chiavi[chiavi.length - 1] !== k) chiavi.push(k); });
  const ultime10 = new Set(chiavi.slice(-10));
  const recenti = ordinate.filter(m => ultime10.has(perId.get(m.match_id) || m.match_id));
  const conteggio = new Map();
  ordinate.forEach(m => (DATA.matchPlayers[m.match_id] || []).forEach(p => conteggio.set(p.player_name, (conteggio.get(p.player_name) || 0) + 1)));
  const giaAssente = [...conteggio].some(([n, c]) => c >= 10 && !recenti.some(m => (DATA.matchPlayers[m.match_id] || []).some(p => p.player_name === n)));
  if (!giaAssente) {
    // chi ha piu' partite prima delle ultime 10 serate, cosi' resta sopra ogni soglia
    const prima = new Map();
    ordinate.filter(m => !recenti.includes(m)).forEach(m => (DATA.matchPlayers[m.match_id] || []).forEach(p => prima.set(p.player_name, (prima.get(p.player_name) || 0) + 1)));
    assente = [...prima].sort((a, b) => b[1] - a[1])[0][0];
    recenti.forEach(m => { DATA.matchPlayers[m.match_id] = (DATA.matchPlayers[m.match_id] || []).filter(p => p.player_name !== assente); });
    html = html.slice(0, ini) + JSON.stringify(DATA).replace(/</g, "\\u003c") + html.slice(fineDati);
  }
}

// ---- Il riferimento ------------------------------------------------------------------------
const partite = [...DATA.matches].sort((a, b) => String(a.played_at || "").localeCompare(String(b.played_at || "")));
const pagelle = m => DATA.matchPlayers[m.match_id] || [];
const somma = (m, campo) => pagelle(m).reduce((t, p) => t + (Number(p[campo]) || 0), 0);

// Le serate: dagli elenchi di match_id di DATA.serate, in ordine di tempo; una partita senza
// serata fa serata da sola. Due serate nello stesso giorno prendono anche l'ora d'inizio.
const serataDi = new Map();
(DATA.serate || []).forEach(s => s.matchIds.forEach(id => serataDi.set(id, s)));
const serate = [];
partite.forEach(m => {
  const s = serataDi.get(m.match_id);
  const ultima = serate[serate.length - 1];
  if (s && ultima && ultima.s === s) ultima.partite.push(m);
  else serate.push({ s, partite: [m], giorno: s ? s.giorno : m.played_at.slice(8, 10) + "/" + m.played_at.slice(5, 7), inizio: s ? s.inizio : "" });
});
const volte = {};
serate.forEach(s => { volte[s.giorno] = (volte[s.giorno] || 0) + 1; });
serate.forEach(s => { if (volte[s.giorno] > 1 && s.inizio) s.giorno += " " + s.inizio; });

// Le voci, scritte di nuovo: [numeratore, denominatore] di UNA pagella p nella partita m.
const VG = {
  voto: (p) => p.rating > 0 ? [p.rating, 1] : [0, 0],
  motm: (p) => [100 * (Number(p.mom) || 0), 1],
  gol: (p) => [p.goals || 0, 1],
  ass: (p) => [p.assists || 0, 1],
  ga: (p) => [(p.goals || 0) + (p.assists || 0), 1],
  part: (p, m) => [100 * ((p.goals || 0) + (p.assists || 0)), m.goals_for || 0],
  tiri: (p) => [p.shots || 0, 1],
  conv: (p) => [100 * (p.goals || 0), p.shots || 0],
  pt: (p) => [p.pass_attempts || 0, 1],
  pr: (p) => [p.passes_made || 0, 1],
  pp: (p) => [100 * (p.passes_made || 0), p.pass_attempts || 0],
  ct: (p) => [p.tackle_attempts || 0, 1],
  cr: (p) => [p.tackles_made || 0, 1],
  cp: (p) => [100 * (p.tackles_made || 0), p.tackle_attempts || 0],
  sv: (p, m) => [m.win ? 100 : 0, 1],
  spt: (p, m) => [m.win ? 3 : m.tie ? 1 : 0, 1],
  sgf: (p, m) => [m.goals_for || 0, 1],
  sgs: (p, m) => [m.goals_against || 0, 1],
  sdr: (p, m) => [(m.goals_for || 0) - (m.goals_against || 0), 1],
};
const SQUADRA_DELLA_PARTITA = new Set(["sv", "spt", "sgf", "sgs", "sdr"]);
const DECIMALI = { voto: 2, motm: 1, gol: 2, ass: 2, ga: 2, part: 1, tiri: 2, conv: 1, pt: 1, pr: 1, pp: 1, ct: 2, cr: 2, cp: 1,
                   sv: 1, spt: 2, sgf: 2, sgs: 2, sdr: 2 };
function media(coppie) {
  let n = 0, d = 0;
  coppie.forEach(([a, b]) => { n += a; d += b; });
  return d > 0 ? n / d : null;
}
const minimo = fin => fin === "tutto" ? 5 : Number(fin);
const ultime = (lista, j, fin) => lista.slice(fin === "tutto" ? 0 : Math.max(0, j + 1 - Number(fin)), j + 1);

// Il testo stampato e il valore atteso: "-" per nessun valore, altrimenti entro mezza unita'.
function confronta(testo, atteso, d, dove, errori) {
  const t = (testo || "").trim();
  if (atteso === null) { if (t !== "-") errori.push(`${dove}: atteso "-", stampato "${t}"`); return; }
  const v = Number(t.replace("%", "").replace(/\./g, "").replace(",", "."));
  if (!isFinite(v) || Math.abs(v - atteso) > 0.5 * 10 ** -d + 1e-9) errori.push(`${dove}: atteso ${atteso.toFixed(d + 2)}, stampato "${t}"`);
}

// ---- La pagina -----------------------------------------------------------------------------
const errori = [];
const dom = new JSDOM(html.replace(/<script id="lib-chartjs">[\s\S]*?<\/script>/, ""), {
  runScripts: "dangerously", pretendToBeVisual: true, url: "https://pesix97.github.io/lentoni-dashboard/",
  beforeParse(w) {
    w.Chart = function () { return { destroy() {}, update() {} }; };
    w.Chart.register = () => {};
    const nulla = () => {};
    const ctx = new Proxy({}, { get: (_, k) => k === "measureText" ? () => ({ width: 10 })
      : (k === "createLinearGradient" || k === "createRadialGradient" || k === "createPattern") ? () => ({ addColorStop: nulla })
      : k === "canvas" ? { width: 1000, height: 1000 } : nulla });
    w.HTMLCanvasElement.prototype.getContext = () => ctx;
    w.HTMLCanvasElement.prototype.toDataURL = () => "data:,";
    w.addEventListener("error", e => errori.push(e.message || String(e.error)));
  },
});
const w = dom.window, d = w.document;
const attendi = ms => new Promise(r => setTimeout(r, ms));
const scegli = (id, valore) => { const s = d.getElementById(id); s.value = valore; s.dispatchEvent(new w.Event("change")); };
const finestra = (id, fin) => d.querySelector(`#${id} [data-fin="${fin}"]`).dispatchEvent(new w.MouseEvent("click", { bubbles: true }));
const celle = tr => [...tr.querySelectorAll("td")].map(td => td.textContent);
// I grafici si disegnano la prima volta che si apre la loro pagina, un attimo dopo: si aspetta
// che il menu ci sia, invece di un tempo fisso (con 300 ms, in un giro carico, a volte non bastava).
async function aspettaMenu(id) {
  for (let i = 0; i < 200 && !d.querySelector(`#${id} option`); i++) await attendi(50);
}

(async () => {
  await attendi(1500);
  w.location.hash = "#giocatori";
  await aspettaMenu("andVar");
  await aspettaMenu("xyCop");
  console.log("\nGrafici con le voci da scegliere");
  verifica("la pagina gira senza errori", errori, null);

  // ---- 1. Andamento -------------------------------------------------------------------------
  const righeDi = new Map();
  partite.forEach(m => pagelle(m).forEach(p => {
    const n = p.player_name;   // gia' come nella pagina: il testo delle celle e' decodificato
    if (!righeDi.has(n)) righeDi.set(n, []);
    righeDi.get(n).push({ m, p });
  }));
  const nomiTesto = new Map([...righeDi.keys()].map(n => [n, new w.DOMParser().parseFromString(n, "text/html").body.textContent]));
  const scegliibili = [...righeDi.keys()].sort((a, b) => righeDi.get(b).length - righeDi.get(a).length);
  const sopra = scegliibili.filter(n => righeDi.get(n).length >= MIN);
  const elenco = sopra.length ? sopra : scegliibili;
  const pulsanti = [...d.querySelectorAll("#andGioc [data-i]")];
  verifica(`i giocatori fra cui scegliere sono quelli con almeno ${MIN} partite (${elenco.length})`,
    pulsanti.length === elenco.length && pulsanti.every((b, i) => b.textContent.startsWith(nomiTesto.get(elenco[i])))
      ? [] : [`stampati ${pulsanti.length}: ${pulsanti.map(b => b.textContent).join(" | ")}`], null);

  const serataPartita = new Map();
  serate.forEach((s, k) => s.partite.forEach(m => serataPartita.set(m.match_id, k)));
  const errA = [], errRif = [];
  let contaA = 0, contaRif = 0;
  for (const voce of Object.keys(VG)) {
    scegli("andVar", voce);
    for (const fin of ["10", "20", "tutto"]) {
      finestra("andFin", fin);
      // La squadra, a fine di ogni serata: tutte le pagelle delle ultime partite, o le partite stesse.
      const attesaSquadra = serate.map(s => {
        const j = partite.indexOf(s.partite[s.partite.length - 1]);
        if (j + 1 < minimo(fin)) return null;
        const fin_ = ultime(partite, j, fin);
        return SQUADRA_DELLA_PARTITA.has(voce)
          ? media(fin_.map(m => VG[voce]({}, m)))
          : media(fin_.flatMap(m => pagelle(m).map(p => VG[voce](p, m))));
      });
      for (const nome of elenco) {
        const b = d.querySelector(`#andGioc [data-i="${elenco.indexOf(nome)}"]`);
        if (b.getAttribute("aria-pressed") !== "true") b.dispatchEvent(new w.MouseEvent("click", { bubbles: true }));
        const tab = d.getElementById("andTab");
        const intest = [...tab.querySelectorAll("thead th")].map(th => th.textContent);
        const col = intest.indexOf(nomiTesto.get(nome));
        if (col < 0) { errA.push(`${voce}/${fin}: ${nome} non ha una colonna`); continue; }
        const righeTab = new Map([...tab.querySelectorAll("tbody tr")].map(tr => [celle(tr)[0], celle(tr)]));
        const sue = righeDi.get(nome);
        const atteso = new Map();
        sue.forEach((r, j) => atteso.set(serataPartita.get(r.m.match_id),
          j + 1 >= minimo(fin) ? media(ultime(sue, j, fin).map(x => VG[voce](x.p, x.m))) : null));
        serate.forEach((s, k) => {
          const riga = righeTab.get(s.giorno);
          if (atteso.has(k)) {
            if (!riga) { errA.push(`${voce}/${fin}/${nome}: manca la serata ${s.giorno}`); return; }
            confronta(riga[col], atteso.get(k), DECIMALI[voce], `${voce}/${fin}/${nome}/${s.giorno}`, errA); contaA++;
          } else if (riga && riga[col].trim() !== "") errA.push(`${voce}/${fin}/${nome}/${s.giorno}: non ha giocato, stampato "${riga[col]}"`);
          if (riga) { confronta(riga[riga.length - 1], attesaSquadra[k], DECIMALI[voce], `${voce}/${fin}/squadra/${s.giorno}`, errRif); contaRif++; }
        });
      }
    }
  }
  verifica("Andamento: ogni giocatore, ogni voce, ogni finestra, ogni serata", errA, contaA);
  verifica("Andamento: la media della squadra accanto", errRif, contaRif);

  // ---- 2. Due voci a confronto --------------------------------------------------------------
  const COPPIE = [["tiri", "gol"], ["tiri", "conv"], ["gol", "ass"], ["pr", "ass"], ["pt", "pp"], ["ct", "cp"], ["sgf", "sgs"]];
  const recenti = new Set(serate.slice(-10).flatMap(s => s.partite.map(m => m.match_id)));
  const errX = [];
  let contaX = 0;
  const opzioni = [...d.querySelectorAll("#xyCop option")].length;
  verifica(`Confronto: le coppie nel menu sono ${COPPIE.length}`, opzioni === COPPIE.length ? [] : [`sono ${opzioni}`], null);
  for (let c = 0; c < COPPIE.length; c++) {
    const [vx, vy] = COPPIE[c];
    scegli("xyCop", String(c));
    for (const fin of ["10", "20", "tutto"]) {
      finestra("xyFin", fin);
      const attesi = [];
      for (const [nome, sue] of righeDi) {
        const dentro = fin === "tutto" ? sue.length >= Math.max(1, MIN)
          : sue.length >= Number(fin) && sue.some(r => recenti.has(r.m.match_id));
        if (!dentro) continue;
        const usate = fin === "tutto" ? sue : sue.slice(-Number(fin));
        const x = media(usate.map(r => VG[vx](r.p, r.m))), y = media(usate.map(r => VG[vy](r.p, r.m)));
        if (x !== null && y !== null) attesi.push({ nome: nomiTesto.get(nome), partite: usate.length, x, y });
      }
      const stampate = [...d.querySelectorAll("#xyTab tbody tr")].map(celle);
      const punti = stampate.filter(r => r[0] !== "Mediana"), mediana = stampate.find(r => r[0] === "Mediana");
      const dove = `${vx}-${vy}/${fin}`;
      if (punti.length !== attesi.length)
        errX.push(`${dove}: ${punti.length} giocatori stampati, attesi ${attesi.length} (${attesi.map(a => a.nome).join(", ")})`);
      attesi.forEach(a => {
        const r = punti.find(p => p[0] === a.nome);
        if (!r) { errX.push(`${dove}: manca ${a.nome}`); return; }
        if (Number(r[1]) !== a.partite) errX.push(`${dove}/${a.nome}: partite ${r[1]}, attese ${a.partite}`);
        confronta(r[2], a.x, DECIMALI[vx], `${dove}/${a.nome}/x`, errX);
        confronta(r[3], a.y, DECIMALI[vy], `${dove}/${a.nome}/y`, errX);
        contaX += 2;
      });
      const med = v => { const s = v.slice().sort((p, q) => p - q), h = s.length >> 1; return s.length ? (s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2) : null; };
      if (!mediana) errX.push(`${dove}: manca la riga della mediana`);
      else {
        confronta(mediana[2], med(attesi.map(a => a.x)), DECIMALI[vx], `${dove}/mediana x`, errX);
        confronta(mediana[3], med(attesi.map(a => a.y)), DECIMALI[vy], `${dove}/mediana y`, errX);
        contaX += 2;
      }
    }
  }
  verifica("Confronto: ogni coppia, ogni finestra, chi c'e' e chi no, la mediana", errX, contaX);
  if (assente) console.log(`        (per provare l'esclusione, ${assente} e' stato tolto dalle ultime 10 serate)`);

  // ---- 3. Squadra nel tempo -----------------------------------------------------------------
  w.location.hash = "#riepilogo";
  await aspettaMenu("sqVar");
  const conAvv = m => m.opp_players !== null && m.opp_players !== undefined && m.opp_shots !== null && m.opp_shots !== undefined;
  // [numeratore, denominatore] di una partita, per ogni lato; avv = solo partite con i numeri dell'avversario
  const VS = {
    pti: { d: 2, lati: [m => [m.win ? 3 : m.tie ? 1 : 0, 1]] },
    vit: { d: 1, lati: [m => [m.win ? 100 : 0, 1]] },
    dr: { d: 2, lati: [m => [(m.goals_for || 0) - (m.goals_against || 0), 1]] },
    cs: { d: 1, lati: [m => [(m.goals_against || 0) === 0 ? 100 : 0, 1]] },
    gol: { d: 2, lati: [m => [m.goals_for || 0, 1], m => [m.goals_against || 0, 1]] },
    tiri: { d: 1, avv: 1, lati: [m => [somma(m, "shots"), 1], m => [m.opp_shots, 1]] },
    conv: { d: 1, avv: 1, lati: [m => [100 * (m.goals_for || 0), somma(m, "shots")], m => [100 * (m.goals_against || 0), m.opp_shots]] },
    pr: { d: 1, avv: 1, lati: [m => [somma(m, "passes_made"), 1], m => [m.opp_passes_made || 0, 1]] },
    pp: { d: 1, avv: 1, lati: [m => [100 * somma(m, "passes_made"), somma(m, "pass_attempts")], m => [100 * (m.opp_passes_made || 0), m.opp_pass_attempts || 0]] },
    ct: { d: 1, avv: 1, lati: [m => [somma(m, "tackle_attempts"), 1], m => [m.opp_tackle_attempts || 0, 1]] },
    cp: { d: 1, avv: 1, lati: [m => [100 * somma(m, "tackles_made"), somma(m, "tackle_attempts")], m => [100 * (m.opp_tackles_made || 0), m.opp_tackle_attempts || 0]] },
  };
  const errQ = [];
  let contaQ = 0;
  const voci = [...d.querySelectorAll("#sqVar option")].map(o => o.value);
  verifica("Squadra: le voci nel menu sono quelle previste", voci.slice().sort().join() === Object.keys(VS).sort().join() ? [] : [voci.join()], null);
  for (const voce of Object.keys(VS)) {
    scegli("sqVar", voce);
    const V = VS[voce];
    const valide = V.avv ? partite.filter(conAvv) : partite;
    for (const fin of ["10", "20", "tutto"]) {
      finestra("sqFin", fin);
      const stampate = new Map([...d.querySelectorAll("#sqTab tbody tr")].map(tr => [celle(tr)[0], celle(tr)]));
      let righeAttese = 0;
      serate.forEach(s => {
        const sue = s.partite.filter(m => valide.includes(m));
        if (!sue.length) return;
        righeAttese++;
        const j = valide.indexOf(sue[sue.length - 1]);
        const r = stampate.get(s.giorno);
        if (!r) { errQ.push(`${voce}/${fin}: manca la serata ${s.giorno}`); return; }
        if (Number(r[1]) !== s.partite.length) errQ.push(`${voce}/${fin}/${s.giorno}: partite ${r[1]}, attese ${s.partite.length}`);
        V.lati.forEach((f, k) => {
          const atteso = j + 1 >= minimo(fin) ? media(ultime(valide, j, fin).map(f)) : null;
          confronta(r[2 + k], atteso, V.d, `${voce}/${fin}/${s.giorno}/lato ${k}`, errQ);
          contaQ++;
        });
      });
      if (stampate.size !== righeAttese) errQ.push(`${voce}/${fin}: ${stampate.size} serate stampate, attese ${righeAttese}`);
    }
  }
  verifica("Squadra nel tempo: ogni voce, ogni finestra, ogni serata, noi e loro", errQ, contaQ);
  verifica("nessun errore durante tutte le scelte", errori, null);

  console.log(falliti === 0 ? "\nTutti i grafici tornano con le partite." : `\n${falliti} controlli falliti.`);
  process.exit(falliti === 0 ? 0 : 1);
})();
