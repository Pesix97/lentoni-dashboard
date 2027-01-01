// Il Pagellone 2026: banner in Home, pagina sua, e i numeri scritti a mano nel JSON contro le
// partite in archivio fino alla serata del 31/12/2026.
//   node test_pagellone.js index.html       (serve jsdom)
const fs = require("fs");
const { JSDOM, VirtualConsole } = require("jsdom");
const html = fs.readFileSync(process.argv[2] || "index.html", "utf8");
const i = html.indexOf("const DATA = ") + 13;
const DATA = JSON.parse(html.slice(i, html.indexOf(";\n", i)));
let rossi = 0;
const verifica = (nome, guai) => { console.log(`  ${guai.length ? "ROTTO" : "ok   "} ${nome}`); guai.forEach(g => console.log("        " + g)); rossi += guai.length ? 1 : 0; };

const errori = [];
const w = new JSDOM(html, { runScripts: "dangerously", url: "https://esempio.it/", pretendToBeVisual: true,
  beforeParse(win){ win.HTMLCanvasElement.prototype.getContext = () => null; win.scrollTo = () => {}; },
  virtualConsole: new VirtualConsole().on("jsdomError", e => {
    if (!/Not implemented|getContext|createLinearGradient/.test(String(e.message))) errori.push(String(e.message)); }) }).window;

setTimeout(() => {
  const d = w.document, banner = d.getElementById("pagellone26Banner"), pag = d.getElementById("pagellone26");
  const voce = d.querySelector('#navLinks a[data-page="pagellone26"]');
  const vista = s => s && !s.hidden && !s.classList.contains("page-hidden");
  verifica("la pagina si apre senza errori", errori);
  if (DATA.titolo !== "FC 27") {
    verifica("niente Pagellone 2026 fuori da FC 27", vista(banner) || voce ? ["banner o voce presenti"] : []);
  } else {
    const P = JSON.parse(fs.readFileSync(__dirname + "/pagellone_2026.json", "utf8"));
    verifica("in Home c'e' il banner e non la pagina", [!vista(banner) && "banner assente", vista(pag) && "pagina aperta in Home"].filter(Boolean));
    if (voce) voce.click();
    verifica("la voce di menu apre la pagina", !voce ? ["manca la voce"] : !vista(pag) || vista(banner) ? ["pagina non aperta"] : []);
    const schede = [...pag.querySelectorAll(".p26-card h3")].map(e => e.textContent.trim());
    const rosa = (DATA.roster || []).map(r => r.player_name);
    verifica("una scheda per ogni nome del file, tutti in rosa e senza doppioni", [
      ...P.giocatori.filter((g, k) => schede[k] !== g.nome).map(g => "scheda sbagliata: " + g.nome),
      ...schede.filter((n, k) => schede.indexOf(n) !== k || !rosa.includes(n)).map(n => "doppione o fuori rosa: " + n)]);
    // EA conta qualche partita che l'archivio non ha: scarto ammesso 3 partite, 3 gol, 3 assist.
    const conti = {};
    for (const m of DATA.matches) if (Date.parse(m.played_at) < Date.parse("2027-01-01T05:00:00Z"))
      for (const r of DATA.matchPlayers[m.match_id] || []) {
        const c = conti[r.player_name] = conti[r.player_name] || { partite: 0, gol: 0, assist: 0, rossi: 0 };
        c.partite++; c.gol += r.goals || 0; c.assist += r.assists || 0; c.rossi += r.red_cards || 0;
      }
    const guai = [];
    for (const g of P.giocatori) for (const [, n, che] of g.stat.matchAll(/(\d+) (partite|gol|assist|rossi|rosso)/g)) {
      const vero = (conti[g.nome] || {})[che === "rosso" ? "rossi" : che];
      if (!(Math.abs(vero - n) <= 3)) guai.push(`${g.nome}: ${n} ${che}, in archivio ${vero}`);
    }
    verifica("partite, gol, assist e rossi tornano con l'archivio al 31/12", guai);
  }
  console.log(rossi ? `\n${rossi} controlli rotti` : "\nTutto torna");
  process.exit(rossi ? 1 : 0);
}, 300);
