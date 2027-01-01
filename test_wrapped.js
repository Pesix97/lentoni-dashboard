// I Wrapped, rifatti da zero e confrontati con cio' che la pagina STAMPA.
//
// NATO IL 22/12/2026 insieme ai Wrapped. Come test_indice.js e test_record.js non usa nessuna
// funzione della pagina: legge i dati grezzi incorporati (DATA), rifa' i conti con codice suo,
// apre la pagina in jsdom, apre ogni wrapped con il suo pulsante e legge il testo delle
// schermate. Prova TUTTI i giocatori della rosa e la squadra, non il primo che capita.
//
// Le regole che verifica (README, "Wrapped"):
//   - solo la stagione FC 27;
//   - i totali sono quelli del resto della pagina (Peppe, 22/12/2026: «se io ho 438, sui
//     wrapped devono essere 438»): giocatori da DATA.roster, squadra da DATA.latest. Il test
//     controlla anche che coincidano con cio' che la Home STAMPA nelle sue schede;
//   - il resto (ore, coppie, serie, notte, partita della vita, mesi) dalle partite in archivio;
//   - un wrapped per chi e' in rosa: almeno LEADERBOARD_MIN_GAMES partite di carriera;
//   - posizione in rosa = 1 + quanti hanno strettamente di piu';
//   - coppia fissa = piu' partite insieme, portafortuna = piu' vittorie in proporzione, tutte
//     e due fra chi ha almeno 40 partite insieme;
//   - "dopo mezzanotte" = calcio d'inizio fra le 00:00 e le 05:59 ora italiana;
//   - numeri interi, voti e medie con un decimale.
//
// Uso:  node test_wrapped.js [percorso/index.html]

const fs = require("fs");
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

// I Wrapped si fermano alla serata del 31/12/2026: il taglio e' alle 06:00 del 1° gennaio, ora
// italiana (05:00 UTC). Finche' non c'e' nessuna partita dopo, i totali sono quelli di EA, come
// nel resto della pagina; dopo, si contano dalle partite in archivio fino al taglio.
const TAGLIO = Date.parse("2027-01-01T05:00:00Z");
const DICITURA = "La stagione fino al 31 dicembre";

const HTML_VERO = fs.readFileSync(file, "utf-8");
const iniDati = HTML_VERO.indexOf("const DATA = ") + "const DATA = ".length;
const fineDati = iniDati + HTML_VERO.slice(iniDati).search(/;\r?\n/);

function controlla(html) { return new Promise(chiudi => {
// ---- I dati grezzi ----
const DATA = JSON.parse(html.slice(iniDati, iniDati + html.slice(iniDati).search(/;\r?\n/)));
const MIN = Number((html.match(/const LEADERBOARD_MIN_GAMES = (\d+);/) || [])[1]);
if (DATA.titolo !== "FC 27") { console.log(`  (pagina di ${DATA.titolo}: i Wrapped sono solo di FC 27, controllo che non ci siano)`); }
const CHIUSO = (DATA.matches || []).some(m => Date.parse(m.played_at) >= TAGLIO);

// ---- I conti, rifatti ----
const partite = [...(DATA.matches || [])].filter(m => Date.parse(m.played_at) < TAGLIO)
  .sort((a, b) => Date.parse(a.played_at) - Date.parse(b.played_at));
const righeDi = m => (DATA.matchPlayers || {})[m.match_id] || [];
const n0 = v => Number(v) || 0;
const pct = (a, b) => b ? Math.round(100 * a / b) : 0;
const dec = v => (Math.round(v * 10) / 10).toFixed(1).replace(".", ",");
const roma = (iso, opz) => new Date(iso).toLocaleString("it-IT", { timeZone: "Europe/Rome", ...opz });
const oraRoma = iso => Number(roma(iso, { hour: "numeric", hourCycle: "h23" }));
const giornoLungo = iso => roma(iso, { day: "numeric", month: "long" });
const MESI = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];

const inRosa = (DATA.roster || []).filter(r => r.games_played >= MIN).map(r => r.player_name);
const G = {};
for (const nome of inRosa) G[nome] = { nome, M: [], R: [] };
for (const m of partite) for (const r of righeDi(m)) if (G[r.player_name]) { G[r.player_name].M.push(m); G[r.player_name].R.push(r); }
const tutti = Object.values(G).filter(g => g.R.length && (!CHIUSO || g.R.length >= MIN));
for (const g of tutti) {
  const c = DATA.roster.find(r => r.player_name === g.nome);
  const somma = k => g.R.reduce((t, r) => t + n0(r[k]), 0);
  Object.assign(g, CHIUSO ? {
    pg: g.R.length, vittPct: pct(g.M.filter(m => m.win).length, g.R.length), gol: somma("goals"), assist: somma("assists"),
    mom: somma("mom"), rossi: somma("red_cards"), voto: somma("rating") / g.R.length,
  } : {
    pg: n0(c.games_played), vittPct: Math.round(n0(c.win_rate)), gol: n0(c.goals), assist: n0(c.assists),
    mom: n0(c.man_of_the_match), rossi: n0(c.red_cards), voto: n0(c.rating_ave),
  }, {
    pgA: g.R.length, secondi: g.R.reduce((t, r) => t + n0(r.seconds_played), 0),
    notte: g.M.filter(m => oraRoma(m.played_at) < 6).length,
  });
}
const posto = (f, g) => 1 + tutti.filter(x => f(x) > f(g)).length;
const insieme = (a, b) => {
  const M = partite.filter(m => { const n = righeDi(m).map(r => r.player_name); return n.includes(a) && n.includes(b); });
  return { pg: M.length, vinte: M.filter(m => m.win).length };
};
function serieMassima(M, ok) {
  let best = 0, fine = null, n = 0;
  for (const m of M) { n = ok(m) ? n + 1 : 0; if (n > best) { best = n; fine = m.played_at; } }
  return { n: best, fine };
}

// ---- La pagina ----
const errori = [];
const dom = new JSDOM(html, { runScripts: "dangerously", pretendToBeVisual: true, url: "https://example.test/#home",
  virtualConsole: new (require("jsdom").VirtualConsole)().on("jsdomError", e => {
    if (!/Not implemented|getContext|createLinearGradient/.test(String(e.message))) errori.push(String(e.message));
  }) });
const w = dom.window;
w.HTMLCanvasElement.prototype.getContext = () => null;
w.scrollTo = () => {};

function leggi(chi) {
  const doc = w.document;
  const bottoni = [...doc.querySelectorAll("#wrapped [data-wrapped]")];
  const b = bottoni.find(x => x.dataset.wrapped === chi);
  if (!b) return null;
  b.click();
  const ov = doc.getElementById("wrappedStorie");
  const out = {};
  for (const s of ov.querySelectorAll(".wr-slide[data-chiave]")) {
    const t = sel => { const e = s.querySelector(sel); return e ? e.textContent.replace(/\s+/g, " ").trim() : ""; };
    const righe = {};
    for (const r of s.querySelectorAll(".w-riga")) righe[r.querySelector(".w-etichetta").textContent.trim()] = r.querySelector(".w-valore").textContent.replace(/\s+/g, " ").trim();
    out[s.dataset.chiave] = { grande: t(".w-grande"), unita: t(".w-unita"), frase: t(".w-frase"), sopra: t(".w-sopra"), nota: t(".w-nota"), righe };
  }
  out.__aperto = ov.classList.contains("aperto");
  w.chiudiWrapped();
  return out;
}

setTimeout(() => {
  verifica("la pagina si apre senza errori", errori);
  const sez = w.document.getElementById("wrapped");
  if (DATA.titolo !== "FC 27") {
    verifica("niente Wrapped fuori da FC 27", sez && !sez.hidden && sez.querySelector("[data-wrapped]") ? ["la sezione e' visibile"] : []);
    return chiudi();
  }
  // Dal 01/01/2027 il Wrapped ha una pagina sua: in Home non si vede, dalla voce di menu si'.
  const nascosta = () => !sez || sez.hidden || sez.classList.contains("page-hidden");
  verifica("il Wrapped non e' in Home", nascosta() ? [] : ["il banner e' ancora in Home"]);
  const voce = w.document.querySelector('#navLinks a[data-page="wrapped"]');
  if (voce) voce.click();
  verifica("la voce di menu Wrapped apre la sua pagina", !voce ? ["manca la voce"] : nascosta() ? ["la sezione resta nascosta"] : []);
  const motto = (sez.querySelector(".wr-motto") || {}).textContent || "";
  verifica(CHIUSO ? "dopo il taglio il banner dice che la stagione si ferma al 31 dicembre" : "prima del taglio il banner non parla di fine stagione",
    motto.includes(DICITURA) === CHIUSO ? [] : [`banner: «${motto}»`]);

  // Chi ha un wrapped
  const offerti = [...w.document.querySelectorAll("#wrapped [data-wrapped]")].map(b => b.dataset.wrapped).filter(x => x !== "__squadra__");
  const attesi = tutti.map(g => g.nome);
  verifica(`un wrapped per ognuno dei ${attesi.length} giocatori in rosa, e per nessun altro`, [
    ...attesi.filter(n => !offerti.includes(n)).map(n => `manca ${n}`),
    ...offerti.filter(n => !attesi.includes(n)).map(n => `in piu' ${n}`)]);

  // ---- Ogni giocatore ----
  const e = { partite: [], gol: [], voto: [], partita: [], compagno: [], notte: [], serie: [], tipo: [], aperti: [] };
  const uguale = (lista, nome, cosa, visto, atteso) => { if (visto !== atteso) lista.push(`${nome} ${cosa}: stampato «${visto}», atteso «${atteso}»`); };
  for (const g of tutti) {
    const p = leggi(g.nome);
    if (!p || !p.__aperto) { e.aperti.push(`${g.nome}: non si apre`); continue; }
    const s = k => p[k] || { righe: {} };
    uguale(e.partite, g.nome, "partite", s("partite").grande, String(g.pg));
    uguale(e.partite, g.nome, "posto presenze", s("partite").righe["Presenze in rosa"], `${posto(x => x.pg, g)}°`);
    uguale(e.partite, g.nome, "ore", s("partite").righe["Ore in campo"], `circa ${Math.round(g.secondi / 3600)}`);
    uguale(e.gol, g.nome, "gol", s("gol").grande, String(g.gol));
    uguale(e.gol, g.nome, "assist", s("gol").righe["Assist"], String(g.assist));
    uguale(e.gol, g.nome, "posto gol", s("gol").righe["Marcatori in rosa"], `${posto(x => x.gol, g)}°`);
    uguale(e.gol, g.nome, "posto assist", s("gol").righe["Assistman in rosa"], `${posto(x => x.assist, g)}°`);
    uguale(e.voto, g.nome, "voto", s("voto").grande, dec(g.voto));
    uguale(e.voto, g.nome, "MOTM", s("voto").righe["Migliore in campo"], String(g.mom));
    uguale(e.voto, g.nome, "posto voto", s("voto").righe["Voto in rosa"], `${posto(x => x.voto, g)}°`);

    // La partita della vita: voto piu' alto, poi piu' gol+assist, poi la prima in ordine di tempo.
    const idx = g.R.map((r, i) => i).sort((a, b) => n0(g.R[b].rating) - n0(g.R[a].rating)
      || (n0(g.R[b].goals) + n0(g.R[b].assists)) - (n0(g.R[a].goals) + n0(g.R[a].assists)) || a - b)[0];
    const pm = g.M[idx], pr = g.R[idx];
    uguale(e.partita, g.nome, "voto", s("partita").grande, dec(n0(pr.rating)));
    uguale(e.partita, g.nome, "avversario", s("partita").righe["Contro"], pm.opponent_name);
    uguale(e.partita, g.nome, "risultato", s("partita").righe["Risultato"], `${pm.goals_for}-${pm.goals_against}`);
    uguale(e.partita, g.nome, "gol e assist", s("partita").righe["Gol e assist"], `${n0(pr.goals)} + ${n0(pr.assists)}`);
    uguale(e.partita, g.nome, "data", s("partita").righe["Quando"], giornoLungo(pm.played_at));

    const coppie = tutti.filter(x => x !== g).map(x => ({ nome: x.nome, ...insieme(g.nome, x.nome) })).filter(c => c.pg >= 40);
    if (coppie.length) {
      const fisso = [...coppie].sort((a, b) => b.pg - a.pg || (a.nome < b.nome ? -1 : a.nome > b.nome ? 1 : 0))[0];
      const fort = [...coppie].sort((a, b) => b.vinte / b.pg - a.vinte / a.pg || b.pg - a.pg || (a.nome < b.nome ? -1 : a.nome > b.nome ? 1 : 0))[0];
      uguale(e.compagno, g.nome, "coppia fissa", s("compagno").grande, fisso.nome);
      uguale(e.compagno, g.nome, "partite insieme", s("compagno").unita, `${fisso.pg} partite insieme`);
      uguale(e.compagno, g.nome, "vittorie insieme", s("compagno").righe["Vittorie insieme"], `${pct(fisso.vinte, fisso.pg)}%`);
      uguale(e.compagno, g.nome, "portafortuna", s("compagno").righe["Il portafortuna"], fort.nome);
      uguale(e.compagno, g.nome, "vittorie col portafortuna", s("compagno").righe["Vittorie col portafortuna"], `${pct(fort.vinte, fort.pg)}%`);
    } else if (p.compagno) e.compagno.push(`${g.nome}: schermata della coppia senza nessuna coppia da 40 partite`);

    uguale(e.notte, g.nome, "dopo mezzanotte", s("notte").grande, `${pct(g.notte, g.pgA)}%`);
    uguale(e.notte, g.nome, "posto nottambulo", s("notte").righe["Nottambulo in rosa"], `${posto(x => x.notte / x.pgA, g)}°`);

    const sv = serieMassima(g.M, m => m.win), ss = serieMassima(g.M, m => m.loss);
    uguale(e.serie, g.nome, "vittorie di fila", s("serie").grande, String(sv.n));
    uguale(e.serie, g.nome, "fine serie", s("serie").righe["Finita il"], sv.fine ? giornoLungo(sv.fine) : "-");
    uguale(e.serie, g.nome, "serie nera", s("serie").righe["La serie nera"], `${ss.n} ${ss.n === 1 ? "sconfitta" : "sconfitte"}`);

    const r = s("tipo").righe;
    uguale(e.tipo, g.nome, "riepilogo", [r["Partite"], r["Gol"], r["Assist"], r["Voto"], r["Vittorie"]].join(" "),
      [g.pg, g.gol, g.assist, dec(g.voto), `${g.vittPct}%`].join(" "));
    for (const [k, v] of Object.entries(p)) if (k !== "__aperto" && (/NaN|undefined|null|Infinity/.test(JSON.stringify(v)))) e.tipo.push(`${g.nome} [${k}]: ${JSON.stringify(v)}`);
  }
  verifica("ogni wrapped si apre", e.aperti);
  verifica("presenze e ore, con la posizione in rosa", e.partite);
  verifica("gol, assist e le due classifiche", e.gol);
  verifica("voto medio, migliore in campo e posizione", e.voto);
  verifica("la partita della vita", e.partita);
  verifica("coppia fissa e portafortuna", e.compagno);
  verifica("le partite dopo mezzanotte", e.notte);
  verifica("le serie di vittorie e di sconfitte", e.serie);
  verifica("il riepilogo finale, e nessun NaN/undefined", e.tipo);

  // ---- La squadra ----
  const q = leggi("__squadra__") || {};
  const es = [];
  const sq = k => q[k] || { righe: {} };
  const L = CHIUSO ? {
    games_played: partite.length, wins: partite.filter(m => m.win).length, losses: partite.filter(m => m.loss).length,
    ties: partite.filter(m => m.tie).length, goals: partite.reduce((t, m) => t + n0(m.goals_for), 0),
    goals_against: partite.reduce((t, m) => t + n0(m.goals_against), 0) } : (DATA.latest || {});
  const N = n0(L.games_played), V = n0(L.wins), S = n0(L.losses), Pa = n0(L.ties);
  const gf = n0(L.goals), gs = n0(L.goals_against);
  if (CHIUSO) {
    if (!sq("sq_copertina").nota.includes(DICITURA)) es.push(`copertina di squadra senza «${DICITURA}»: «${sq("sq_copertina").nota}»`);
  } else {
  // E le stesse cifre come la Home le STAMPA, lette dalle sue schede.
  const scheda = et => { const c = [...w.document.querySelectorAll("#cards .card")].find(x => x.querySelector(".label").textContent.trim() === et); return c ? c.querySelector(".value").textContent.trim() : "(scheda assente)"; };
  uguale(es, "Home", "partite giocate", sq("sq_partite").grande, scheda("Partite giocate"));
  uguale(es, "Home", "bilancio", `${sq("sq_bilancio").righe["Vinte"]}V ${sq("sq_bilancio").righe["Pareggiate"]}P ${sq("sq_bilancio").righe["Perse"]}S`, scheda("Bilancio"));
  uguale(es, "Home", "win rate", sq("sq_bilancio").grande, scheda("Win rate"));
  uguale(es, "Home", "gol fatti/subiti", `${sq("sq_gol").grande} / ${sq("sq_gol").righe["Subiti"]}`, scheda("Gol fatti/subiti"));
  }
  const ids = new Set(partite.map(m => m.match_id));
  const serate = (DATA.serate || []).filter(s => s.matchIds.some(id => ids.has(id)));
  const ore = Math.round(partite.reduce((t, m) => t + Math.max(0, ...righeDi(m).map(r => n0(r.seconds_played))), 0) / 3600);
  uguale(es, "squadra", "partite", sq("sq_partite").grande, String(N));
  if (!sq("sq_partite").frase.includes(`In ${serate.length} serate`)) es.push(`squadra serate: «${sq("sq_partite").frase}», attese ${serate.length}`);
  uguale(es, "squadra", "ore", sq("sq_partite").righe["Ore in campo"], `circa ${ore}`);
  uguale(es, "squadra", "giorni", sq("sq_partite").righe["Cioè"], `${Math.round(ore / 24)} giorni interi`);
  uguale(es, "squadra", "% vittorie", sq("sq_bilancio").grande, `${pct(V, N)}%`);
  uguale(es, "squadra", "V-P-S", [sq("sq_bilancio").righe["Vinte"], sq("sq_bilancio").righe["Pareggiate"], sq("sq_bilancio").righe["Perse"]].join("-"), [V, Pa, S].join("-"));
  uguale(es, "squadra", "gol fatti", sq("sq_gol").grande, String(gf));
  uguale(es, "squadra", "gol subiti", sq("sq_gol").righe["Subiti"], String(gs));
  uguale(es, "squadra", "medie gol", `${sq("sq_gol").righe["Fatti a partita"]} ${sq("sq_gol").righe["Subiti a partita"]}`, `${dec(gf / N)} ${dec(gs / N)}`);

  const lunga = [...serate].sort((a, b) => b.matchIds.length - a.matchIds.length || (a.chiave < b.chiave ? -1 : 1))[0];
  uguale(es, "squadra", "serata piu' lunga", sq("sq_serata").grande, String(lunga.matchIds.length));
  if (!sq("sq_serata").frase.startsWith(`Il ${lunga.giorno}, dalle ${lunga.inizio} alle ${lunga.fine}`)) es.push(`squadra serata: «${sq("sq_serata").frase}», attesa ${lunga.giorno} ${lunga.inizio}-${lunga.fine}`);
  uguale(es, "squadra", "vinte quella sera", sq("sq_serata").righe["Vinte quella sera"], String(partite.filter(m => lunga.matchIds.includes(m.match_id) && m.win).length));

  const sc = m => n0(m.goals_for) - n0(m.goals_against);
  const gol1 = [...partite].sort((a, b) => sc(b) - sc(a) || n0(b.goals_for) - n0(a.goals_for) || Date.parse(a.played_at) - Date.parse(b.played_at))[0];
  const bat = [...partite].sort((a, b) => sc(a) - sc(b) || n0(b.goals_against) - n0(a.goals_against) || Date.parse(a.played_at) - Date.parse(b.played_at))[0];
  uguale(es, "squadra", "goleada", `${sq("sq_goleada").grande} ${sq("sq_goleada").unita}`, `${gol1.goals_for}-${gol1.goals_against} contro ${gol1.opponent_name}`);
  uguale(es, "squadra", "batosta", `${sq("sq_goleada").righe["La batosta"]} ${sq("sq_goleada").righe["Contro"]} ${sq("sq_goleada").righe["Quando"]}`,
    `${bat.goals_for}-${bat.goals_against} ${bat.opponent_name} ${giornoLungo(bat.played_at)}`);

  const primo = f => [...tutti].sort((a, b) => f(b) - f(a) || (a.nome < b.nome ? -1 : a.nome > b.nome ? 1 : 0))[0];
  const bomber = primo(x => x.gol);
  uguale(es, "squadra", "capocannoniere", `${sq("sq_podio").grande} ${sq("sq_podio").unita}`, `${bomber.nome} capocannoniere con ${bomber.gol} gol`);
  for (const [et, f, fmt] of [["Re degli assist", x => x.assist, String], ["Più volte migliore in campo", x => x.mom, String],
    ["Il più presente", x => x.pg, String], ["Voto medio più alto", x => x.voto, dec], ["Più cartellini rossi", x => x.rossi, String]]) {
    const p = primo(f);
    uguale(es, "squadra", et, sq("sq_podio").righe[et], `${p.nome} · ${fmt(f(p))}`);
  }

  const mesi = {};
  for (const m of partite) { const k = Number(roma(m.played_at, { month: "numeric" })) - 1; (mesi[k] = mesi[k] || { k, pg: 0, v: 0 }).pg++; if (m.win) mesi[k].v++; }
  const validi = Object.values(mesi).filter(x => x.pg >= 20).sort((a, b) => b.v / b.pg - a.v / a.pg || a.k - b.k);
  if (validi.length >= 2) {
    const oro = validi[0], buio = validi[validi.length - 1];
    uguale(es, "squadra", "mese d'oro", `${sq("sq_mese").grande} ${sq("sq_mese").unita}`, `${MESI[oro.k]} ${pct(oro.v, oro.pg)}% di vittorie`);
    if (!sq("sq_mese").frase.startsWith(`E poi c'è stato ${MESI[buio.k]}: ${pct(buio.v, buio.pg)}%`)) es.push(`squadra mese peggiore: «${sq("sq_mese").frase}», atteso ${MESI[buio.k]} ${pct(buio.v, buio.pg)}%`);
  }

  const coppie = [];
  tutti.forEach((a, i) => tutti.slice(i + 1).forEach(b => {
    const [x, y] = [a.nome, b.nome].sort(); const c = insieme(x, y);
    if (c.pg >= 40) coppie.push({ x, y, ...c });
  }));
  if (coppie.length) {
    const c = coppie.sort((a, b) => b.vinte / b.pg - a.vinte / a.pg || b.pg - a.pg || (a.x + a.y < b.x + b.y ? -1 : 1))[0];
    uguale(es, "squadra", "coppia d'oro", `${sq("sq_coppia").grande} ${sq("sq_coppia").unita}`, `${c.x} + ${c.y} ${pct(c.vinte, c.pg)}% di vittorie insieme`);
    uguale(es, "squadra", "coppia: partite e vinte", `${sq("sq_coppia").righe["Partite insieme"]}/${sq("sq_coppia").righe["Vinte"]}`, `${c.pg}/${c.vinte}`);
  }

  const cs = tutti.map(g => {
    const senza = partite.filter(m => !righeDi(m).some(r => r.player_name === g.nome));
    return { nome: g.nome, con: g.pgA, senza: senza.length, pc: g.M.filter(m => m.win).length / g.pgA, ps: senza.filter(m => m.win).length / (senza.length || 1) };
  }).filter(x => x.con >= 40 && x.senza >= 40).sort((a, b) => (b.pc - b.ps) - (a.pc - a.ps) || (a.nome < b.nome ? -1 : a.nome > b.nome ? 1 : 0));
  if (cs.length) {
    const f = cs[0];
    uguale(es, "squadra", "portafortuna", `${sq("sq_portafortuna").grande} ${sq("sq_portafortuna").unita}`, `${f.nome} ${Math.round(100 * f.pc)}% di vittorie quando c'è`);
    if (!sq("sq_portafortuna").frase.startsWith(`Quando manca, ${Math.round(100 * f.ps)}%`)) es.push(`squadra portafortuna senza: «${sq("sq_portafortuna").frase}», atteso ${Math.round(100 * f.ps)}%`);
  }
  for (const [k, v] of Object.entries(q)) if (k !== "__aperto" && /NaN|undefined|null|Infinity/.test(JSON.stringify(v))) es.push(`squadra [${k}]: ${JSON.stringify(v)}`);
  verifica("il wrapped di squadra, schermata per schermata", es);

  chiudi();
}, 800);
}); }

// Una pagina com'e' a gennaio: si aggiungono partite dopo il taglio (copie delle ultime tre, con
// un altro id e il 2 gennaio come data), si fanno crescere i totali di EA come farebbe EA, e si
// aggiunge un giocatore che arriva alla soglia solo a gennaio. Se il taglio non funzionasse, i
// totali di EA (cresciuti) o le partite nuove finirebbero nei Wrapped.
function paginaDiGennaio() {
  const D = JSON.parse(HTML_VERO.slice(iniDati, fineDati));
  const ultime = [...D.matches].sort((a, b) => Date.parse(b.played_at) - Date.parse(a.played_at)).slice(0, 3);
  const NUOVO = "Nuovo_2027";
  ultime.forEach((m, i) => {
    const id = `999000000000${i}`;
    D.matches.push({ ...m, match_id: id, played_at: `2027-01-02T2${i}:00:00+00:00`, ts: (m.ts || 0) + 9e6, win: 1, loss: 0, tie: 0, goals_for: 9, goals_against: 0 });
    D.matchPlayers[id] = (D.matchPlayers[m.match_id] || []).map(r => ({ ...r, goals: 5, mom: 1 })).concat([{ ...(D.matchPlayers[m.match_id] || [])[0], player_name: NUOVO }]);
    D.serate = [{ chiave: `2027-01-02T2${i}:00Z`, giorno: "02/01", matchIds: [id], inizio: "22:00", fine: "22:00" }, ...(D.serate || [])];
  });
  // Il nuovo arrivato: 3 partite a dicembre (le stesse tre, in archivio), dieci di carriera per EA.
  ultime.forEach(m => D.matchPlayers[m.match_id] = (D.matchPlayers[m.match_id] || []).concat([{ ...(D.matchPlayers[m.match_id] || [])[0], player_name: NUOVO }]));
  D.roster.forEach(r => { r.games_played += 3; r.goals += 15; });
  D.roster.push({ ...D.roster[0], player_name: NUOVO, games_played: 12 });
  Object.assign(D.latest, { games_played: D.latest.games_played + 3, wins: D.latest.wins + 3, goals: D.latest.goals + 27 });
  return HTML_VERO.slice(0, iniDati) + JSON.stringify(D).replace(/</g, "\\u003c") + HTML_VERO.slice(fineDati);
}

(async () => {
  console.log("La pagina vera:");
  await controlla(HTML_VERO);
  console.log("\nLa stessa pagina a gennaio, con partite dopo il 31/12:");
  await controlla(paginaDiGennaio());
  console.log(falliti ? `\n${falliti} controlli falliti` : "\nTutto a posto.");
  process.exit(falliti ? 1 : 0);
})();
