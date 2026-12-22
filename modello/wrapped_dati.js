// ---- Wrapped: i numeri e le frasi delle storie (22/12/2026) ----
//
// La stagione raccontata a schermate, sul modello di Spotify Wrapped: una per la squadra e una
// per ogni giocatore della rosa. Questo file produce SOLO il contenuto - un elenco di
// schermate per ciascuno - e non disegna niente: il lettore delle storie sta in wrapped.js.
//
// Scelte di Peppe (22/12/2026): solo la stagione FC 27; un wrapped per chi e' in rosa (la
// stessa soglia di partite del resto della pagina, gia' applicata a DATA.roster); i numeri
// arrotondati, perche' deve essere una cosa da godersi e non una tabella.
//
// I totali (partite, gol, assist, migliore in campo, voto, % vittorie, rossi; per la squadra
// partite, bilancio e gol) sono gli STESSI che la pagina mostra altrove: DATA.roster come in
// Giocatori, DATA.latest come in Home. Il resto (ore, ore piccole, coppie, serie, partita della
// vita, mesi, serate) esiste solo partita per partita e viene dall'archivio (DATA.matches e
// DATA.matchPlayers), gia' pulito dal generatore.
// test_wrapped.js rifa' questi conti per conto suo e li confronta con cio' che la pagina stampa.
//
// Ogni schermata e' un oggetto:
//   { chiave, tema, sopra, grande, unita, frase, righe: [{etichetta, valore}], nota }
// `chiave` la riconosce il test; `tema` sceglie i colori; i testi sono gia' HTML sicuro (i nomi
// arrivano neutralizzati da neutralizzaNomi, il resto e' scritto qui).

const WRAPPED_TITOLO = "FC 27";
const WRAPPED_ATTIVO = DATA.titolo === WRAPPED_TITOLO;
// Almeno tante partite insieme perche' una coppia conti: sotto, la percentuale e' rumore.
const WRAPPED_MIN_COPPIA = 40;
// Almeno tante partite in un mese perche' il mese entri nella sfida fra mesi.
const WRAPPED_MIN_MESE = 20;
const WRAPPED_MESI = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio",
  "agosto", "settembre", "ottobre", "novembre", "dicembre"];

// I Wrapped raccontano l'anno: si fermano alla serata del 31 dicembre 2026 (scelta di Peppe,
// 22/12/2026). Il taglio e' alle 06:00 del 1° gennaio, ora italiana, cioe' le 05:00 UTC: la
// stessa regola delle serate (una sessione che comincia prima delle 06:00 appartiene alla sera
// prima), cosi' la serata di Capodanno conta tutta anche se finisce dopo mezzanotte.
const WRAPPED_FINE = "2027-01-01T05:00:00Z";
const wPrimaDellaFine = m => Date.parse(m.played_at) < Date.parse(WRAPPED_FINE);
// Chiuso = in archivio c'e' almeno una partita dopo il taglio. Da quel momento i totali di EA
// (DATA.roster, DATA.latest) contengono anche partite del 2027 e non si possono riportare al
// 31/12: i totali si contano allora dalle partite in archivio fino al taglio, e la pagina lo
// scrive («La stagione fino al 31 dicembre»). Prima del taglio restano quelli di EA, uguali
// al resto della dashboard.
const WRAPPED_CHIUSO = (DATA.matches || []).some(m => !wPrimaDellaFine(m));
const WRAPPED_DICITURA = "La stagione fino al 31 dicembre";

const WRAPPED_PARTITE = (DATA.matches || []).filter(wPrimaDellaFine)
  .sort((a, b) => a.played_at < b.played_at ? -1 : a.played_at > b.played_at ? 1 : 0);
const wRighe = m => (DATA.matchPlayers || {})[m.match_id] || [];
const wNum = v => Number(v) || 0;
const wPct = (a, b) => b ? Math.round(100 * a / b) : 0;
const wUno = v => (Math.round(v * 10) / 10).toFixed(1).replace(".", ",");
const wEsito = m => m.win ? "V" : m.loss ? "S" : "P";
const wData = iso => { const d = new Date(iso); return isNaN(d) ? "" : d.toLocaleDateString("it-IT", { day: "numeric", month: "long", timeZone: "Europe/Rome" }); };
const wOra = iso => Number(new Intl.DateTimeFormat("it-IT", { hour: "2-digit", hourCycle: "h23", timeZone: "Europe/Rome" }).format(new Date(iso)));
const wMese = iso => Number(new Intl.DateTimeFormat("it-IT", { month: "numeric", timeZone: "Europe/Rome" }).format(new Date(iso))) - 1;
const wOrdinale = n => `${n}°`;
const WRAPPED_RUOLO = { DIFENSORI: "Difensore", CENTROCAMPISTI: "Centrocampista", ESTERNI: "Esterno",
  TREQUARTISTA: "Trequartista", ATTACCANTI: "Attaccante", PORTIERI: "Portiere" };

// Le statistiche di ognuno, dalle partite in archivio.
const WRAPPED_ROSA = (function(){
  const nomi = (DATA.roster || []).map(r => r.player_name);
  const out = {};
  nomi.forEach(n => { out[n] = { nome: n, partite: [], righe: [] }; });
  WRAPPED_PARTITE.forEach(m => wRighe(m).forEach(p => {
    const s = out[p.player_name];
    if(s){ s.partite.push(m); s.righe.push(p); }
  }));
  // I totali sono quelli che la pagina Giocatori mostra (DATA.roster, la carriera di EA gia'
  // corretta dal generatore), non la somma delle partite in archivio: chiesto da Peppe il
  // 22/12/2026, «se io ho 438, sui wrapped devono essere 438». Le due fonti differiscono di
  // qualche partita, quelle che EA conta e l'archivio non ha. Dall'archivio restano solo le
  // cose che esistono partita per partita (ore, ore piccole, coppie, serie, partita della
  // vita): per quelle `pgArchivio` e' il denominatore giusto.
  const carriera = Object.fromEntries((DATA.roster || []).map(r => [r.player_name, r]));
  Object.values(out).forEach(s => {
    const R = s.righe, c = carriera[s.nome];
    s.pgArchivio = R.length;
    if(WRAPPED_CHIUSO){
      const somma = k => R.reduce((t, p) => t + wNum(p[k]), 0);
      s.pg = R.length;
      s.vittoriePct = wPct(s.partite.filter(m => m.win).length, R.length);
      s.gol = somma("goals"); s.assist = somma("assists"); s.mom = somma("mom"); s.rossi = somma("red_cards");
      s.voto = R.length ? somma("rating") / R.length : 0;
    } else {
      s.pg = wNum(c.games_played);
      s.vittoriePct = Math.round(wNum(c.win_rate));
      s.gol = wNum(c.goals);
      s.assist = wNum(c.assists);
      s.mom = wNum(c.man_of_the_match);
      s.rossi = wNum(c.red_cards);
      s.voto = wNum(c.rating_ave);
    }
    s.secondi = R.reduce((t, p) => t + wNum(p.seconds_played), 0);
    s.notte = s.partite.filter(m => wOra(m.played_at) < 6).length;
  });
  // Da chiuso, chi ha un wrapped lo decidono le partite fino al 31/12: chi raggiunge la soglia
  // a gennaio non ha un anno da raccontare.
  return Object.values(out).filter(s => s.pgArchivio > 0 && (!WRAPPED_CHIUSO || s.pgArchivio >= LEADERBOARD_MIN_GAMES));
})();

// Posizione in classifica nella rosa (1 = il primo), a parita' stessa posizione.
function wPosto(chiave, nome){
  const v = s => typeof chiave === "function" ? chiave(s) : s[chiave];
  const mio = v(WRAPPED_ROSA.find(s => s.nome === nome));
  return 1 + WRAPPED_ROSA.filter(s => v(s) > mio).length;
}
function wPrimo(chiave){
  const v = s => typeof chiave === "function" ? chiave(s) : s[chiave];
  return WRAPPED_ROSA.slice().sort((a, b) => v(b) - v(a) || (a.nome < b.nome ? -1 : 1))[0];
}

// Partite giocate insieme da due giocatori, e quante vinte.
function wInsieme(a, b){
  let pg = 0, vinte = 0;
  WRAPPED_PARTITE.forEach(m => {
    const r = wRighe(m);
    if(r.some(p => p.player_name === a) && r.some(p => p.player_name === b)){ pg++; if(m.win) vinte++; }
  });
  return { pg, vinte };
}

// La serie piu' lunga di partite consecutive che soddisfano `ok` (prima quella arrivata prima).
function wSerie(partite, ok){
  let migliore = { n: 0, fine: null }, n = 0;
  partite.forEach(m => {
    if(ok(m)){ n++; if(n > migliore.n) migliore = { n, fine: m.played_at }; }
    else n = 0;
  });
  return migliore;
}

function wOre(secondi){ return Math.round(secondi / 3600); }

// ---------------------------------------------------------------- Il wrapped di un giocatore
function wrappedGiocatore(nome){
  const s = WRAPPED_ROSA.find(x => x.nome === nome);
  if(!s) return [];
  const gruppo = gruppoGiocatore(nome);
  const etichettaRuolo = WRAPPED_RUOLO[gruppo] || "";
  const schermate = [];
  const n = WRAPPED_ROSA.length;

  schermate.push({ chiave: "copertina", tema: 0, sopra: `Lentoni Wrapped · ${WRAPPED_TITOLO}`,
    grande: nome, unita: etichettaRuolo,
    frase: nome === CAPITANO ? "La stagione del capitano. Senza filtri, o quasi."
                             : "La tua stagione al Lentoni. Senza filtri, o quasi.",
    nota: WRAPPED_CHIUSO ? WRAPPED_DICITURA + "." : "" });

  // Presenze
  const pPres = wPosto("pg", nome), ore = wOre(s.secondi);
  const frasePres = pPres === 1 ? "Nessuno in rosa ha giocato più di te. Hai una vita fuori da qui? Domanda retorica."
    : pPres <= 3 ? "Sul podio delle presenze: il divano ormai ha la tua forma."
    : pPres <= Math.ceil(n / 2) ? "Presenza fissa. Quando manchi, se ne accorgono. Più o meno."
    : "Poche partite, ma buone. Si spera. La console ti aspetta.";
  schermate.push({ chiave: "partite", tema: 1, sopra: "Hai giocato", grande: String(s.pg), unita: "partite",
    frase: frasePres,
    righe: [{ etichetta: "Presenze in rosa", valore: wOrdinale(pPres) },
            { etichetta: "Ore in campo", valore: `circa ${ore}` }],
    nota: ore >= 24 ? `Sono più di ${Math.floor(ore / 24)} giorni interi. Senza pause per il bagno.` : `Sono ${ore} ore. Un weekend lungo, ma col pad in mano.` });

  // Gol e assist
  const gpp = s.gol / s.pg, app = s.assist / s.pg;
  const pGol = wPosto("gol", nome), pAss = wPosto("assist", nome);
  const fraseGol = gpp >= 0.6 ? "Davanti alla porta sei una sentenza. I portieri avversari ti sognano di notte, e non sono bei sogni."
    : gpp >= 0.35 ? "Bottino da attaccante vero. Il portiere avversario ormai ti saluta per nome."
    : gpp >= 0.15 ? "Il gol c'è, ogni tanto. Come il bus notturno: arriva, ma non chiedere quando."
    : app >= 0.15 ? "Segni poco ma fai segnare: il gol lo regali, come a Natale."
    : "Il gol per te è un concetto filosofico. Ma non sei lì per quello. Speriamo.";
  schermate.push({ chiave: "gol", tema: 2, sopra: "Hai segnato", grande: String(s.gol), unita: "gol",
    frase: fraseGol,
    righe: [{ etichetta: "Assist", valore: String(s.assist) },
            { etichetta: "Marcatori in rosa", valore: wOrdinale(pGol) },
            { etichetta: "Assistman in rosa", valore: wOrdinale(pAss) }] });

  // Voto e migliore in campo
  const fraseVoto = s.voto >= 7.5 ? "Media da titolare inamovibile. Il mister non ti toglierebbe neanche se lo implorassi."
    : s.voto >= 7.2 ? "Solido. Uno di quelli che non fanno notizia perché non sbagliano quasi mai."
    : s.voto >= 7.0 ? "Sufficienza piena, con qualche lampo e qualche serata da dimenticare in fretta."
    : "Il voto dice «si può fare di più». La pagella dice «si impegna».";
  const fraseMom = s.mom >= 20 ? `${s.mom} volte migliore in campo: la statuetta ormai la tieni in salotto.`
    : s.mom >= 5 ? `${s.mom} volte migliore in campo. Non tutte le sere, ma quelle giuste.`
    : s.mom >= 1 ? (s.mom === 1 ? "Migliore in campo una volta. Incorniciala." : `Migliore in campo ${s.mom} volte. Incorniciale.`)
    : "Migliore in campo: mai. La giuria è severa, ma non è finita.";
  schermate.push({ chiave: "voto", tema: 3, sopra: "Voto medio", grande: wUno(s.voto), unita: "in pagella",
    frase: fraseVoto, nota: fraseMom,
    righe: [{ etichetta: "Migliore in campo", valore: String(s.mom) },
            { etichetta: "Voto in rosa", valore: wOrdinale(wPosto("voto", nome)) }] });

  // La partita della vita: voto piu' alto, poi gol+assist, poi la prima.
  let meglio = 0;
  s.righe.forEach((p, i) => {
    const q = s.righe[meglio];
    if(wNum(p.rating) > wNum(q.rating) || (wNum(p.rating) === wNum(q.rating) && wNum(p.goals) + wNum(p.assists) > wNum(q.goals) + wNum(q.assists))) meglio = i;
  });
  const pm = s.partite[meglio], pr = s.righe[meglio];
  const esitoPm = wEsito(pm);
  schermate.push({ chiave: "partita", tema: 4, sopra: "La partita della vita", grande: wUno(wNum(pr.rating)), unita: "di voto",
    frase: esitoPm === "V" ? "Quella sera eri ingiocabile. Gli avversari stanno ancora cercando il pallone."
         : esitoPm === "P" ? "Partita da incorniciare, risultato da dimenticare: un pareggio. Il calcio sa essere ingrato."
         : "Voto altissimo e sconfitta lo stesso. Il calcio è crudele, e tu lo sai meglio di tutti.",
    righe: [{ etichetta: "Contro", valore: pm.opponent_name },
            { etichetta: "Risultato", valore: `${pm.goals_for}-${pm.goals_against}` },
            { etichetta: "Gol e assist", valore: `${wNum(pr.goals)} + ${wNum(pr.assists)}` },
            { etichetta: "Quando", valore: wData(pm.played_at) }] });

  // La coppia fissa: il compagno con cui hai giocato di piu'; e il portafortuna, quello con cui
  // vinci di piu' (almeno WRAPPED_MIN_COPPIA partite insieme). La schermata la apre la coppia
  // fissa perche' il portafortuna, al 22/12/2026, era lo stesso per quasi tutti.
  const mioPct = s.vittoriePct;
  const coppie = WRAPPED_ROSA.filter(x => x.nome !== nome)
    .map(x => ({ nome: x.nome, ...wInsieme(nome, x.nome) }))
    .filter(c => c.pg >= WRAPPED_MIN_COPPIA);
  if(coppie.length){
    const fort = coppie.slice().sort((a, b) => (b.vinte / b.pg) - (a.vinte / a.pg) || b.pg - a.pg || (a.nome < b.nome ? -1 : 1))[0];
    const fisso = coppie.slice().sort((a, b) => b.pg - a.pg || (a.nome < b.nome ? -1 : 1))[0];
    const pctFisso = wPct(fisso.vinte, fisso.pg);
    schermate.push({ chiave: "compagno", tema: 5, sopra: "La tua coppia fissa", grande: fisso.nome, unita: `${fisso.pg} partite insieme`,
      frase: pctFisso >= mioPct + 3 ? "In coppia vincete di più. Non separatevi, nemmeno a cena."
           : pctFisso <= mioPct - 3 ? "Vi volete bene, si vede. Il tabellino un po' meno."
           : "Inseparabili. Come il pad e il caricabatterie: uno senza l'altro dura poco.",
      righe: [{ etichetta: "Vittorie insieme", valore: `${pctFisso}%` },
              { etichetta: "Il portafortuna", valore: fort.nome },
              { etichetta: "Vittorie col portafortuna", valore: `${wPct(fort.vinte, fort.pg)}%` }] });
  }

  // Le ore piccole
  const pctNotte = wPct(s.notte, s.pgArchivio), pNotte = wPosto(x => x.notte / x.pgArchivio, nome);
  schermate.push({ chiave: "notte", tema: 6, sopra: "Dopo mezzanotte", grande: `${pctNotte}%`, unita: "delle tue partite",
    // La frase va per posizione e non per percentuale: dopo mezzanotte gioca mezza rosa
    // (misurato il 22/12/2026, tutti fra il 40 e il 60%), una soglia fissa direbbe a tutti
    // la stessa cosa.
    frase: pNotte <= 3 ? "Il tuo calcio comincia quando gli altri dormono. Il vicinato ringrazia."
         : pNotte > n - 3 ? "A mezzanotte sei fra i primi ad andare a letto. Il più saggio della rosa, forse."
         : "Fai l'una con disinvoltura. Il caffè del mattino un po' meno.",
    righe: [{ etichetta: "Nottambulo in rosa", valore: wOrdinale(pNotte) }] });

  // Serie
  const sv = wSerie(s.partite, m => m.win), ss = wSerie(s.partite, m => m.loss);
  schermate.push({ chiave: "serie", tema: 7, sopra: "La striscia più bella", grande: String(sv.n), unita: sv.n === 1 ? "vittoria di fila" : "vittorie di fila",
    frase: sv.n >= 8 ? "Una striscia così, per un po', vi ha fatti sentire imbattibili. Per un po'."
         : sv.n >= 5 ? "Una bella cavalcata. Poi è arrivato qualcuno a rovinare la festa."
         : "Non lunghissima, ma conta anche questa. Le strisce lunghe sono sopravvalutate.",
    righe: [{ etichetta: "Finita il", valore: sv.fine ? wData(sv.fine) : "-" },
            { etichetta: "La serie nera", valore: `${ss.n} ${ss.n === 1 ? "sconfitta" : "sconfitte"}` }],
    nota: ss.n >= 5 ? "Quella delle sconfitte di fila la dimentichiamo insieme. Pronti? Già fatto." : "" });

  // Il personaggio
  const top3Pres = pPres <= 3;
  const segni = [];
  if(pNotte <= 3) segni.push("Nottambulo");
  if(s.rossi >= 5) segni.push("Fumantino");
  if(top3Pres) segni.push("Stakanovista");
  if(s.mom >= 20) segni.push("Uomo partita");
  const sq = WRAPPED_CHIUSO ? { wins: WRAPPED_PARTITE.filter(m => m.win).length, games_played: WRAPPED_PARTITE.length } : (DATA.latest || {});
  if(mioPct >= wPct(wNum(sq.wins), wNum(sq.games_played)) + 5) segni.push("Portafortuna");
  const tipo = gpp >= 0.5 && app >= 0.5 ? ["Il Fuoriclasse", "Fai tutto tu: segni, fai segnare, e probabilmente porti anche le bibite."]
    : gpp >= 0.5 ? ["Il Bomber", "Vedi la porta anche bendato. Il resto del campo è un dettaglio."]
    : app >= 0.4 ? ["Il Regista", "Gli altri segnano, tu firmi. Il merito è tuo, ma lo sai solo tu (e adesso tutti)."]
    : gpp >= 0.25 ? ["L'Incursore", "Arrivi da dietro quando nessuno se lo aspetta. Nemmeno tu, a volte."]
    : gruppo === "DIFENSORI" || gruppo === "PORTIERI" ? ["Il Muro", "Da lì non si passa. O almeno, non sempre e non gratis."]
    : s.mom >= 10 ? ["L'Uomo Ovunque", "Non segni molto, ma il migliore in campo lo prendi lo stesso. Mistero."]
    : ["Il Polmone", "Corri, recuperi, ricominci. Il lavoro sporco qualcuno lo deve fare, e quel qualcuno sei tu."];
  schermate.push({ chiave: "tipo", tema: 8, sopra: "Il tuo personaggio", grande: tipo[0], unita: segni.join(" · "),
    frase: tipo[1],
    righe: [{ etichetta: "Partite", valore: String(s.pg) }, { etichetta: "Gol", valore: String(s.gol) },
            { etichetta: "Assist", valore: String(s.assist) }, { etichetta: "Voto", valore: wUno(s.voto) },
            { etichetta: "Vittorie", valore: `${mioPct}%` }] });
  return schermate;
}

// ---------------------------------------------------------------- Il wrapped della squadra
function wrappedSquadra(){
  const P = WRAPPED_PARTITE;
  if(!P.length) return [];
  // Partite, bilancio e gol sono quelli della Home (DATA.latest, i contatori di EA gia'
  // corretti per il fuori stagione), non la somma dell'archivio: stessa ragione dei giocatori.
  const L = WRAPPED_CHIUSO ? {
    games_played: P.length, wins: P.filter(m => m.win).length, ties: P.filter(m => m.tie).length,
    losses: P.filter(m => m.loss).length,
    goals: P.reduce((t, m) => t + wNum(m.goals_for), 0), goals_against: P.reduce((t, m) => t + wNum(m.goals_against), 0),
  } : (DATA.latest || {});
  const N = wNum(L.games_played), V = wNum(L.wins), Pa = wNum(L.ties), S = wNum(L.losses);
  const gf = wNum(L.goals), gs = wNum(L.goals_against);
  const ids = new Set(P.map(m => m.match_id));
  const serate = (DATA.serate || []).filter(s => s.matchIds.some(id => ids.has(id)));
  const secondi = P.reduce((t, m) => t + Math.max(0, ...wRighe(m).map(p => wNum(p.seconds_played))), 0);
  const ore = wOre(secondi);
  const schermate = [];

  schermate.push({ chiave: "sq_copertina", tema: 0, sopra: `Lentoni Wrapped · ${WRAPPED_TITOLO}`, grande: "Lentoni", unita: "la stagione della squadra",
    frase: "Mettetevi comodi: è stata lunga, rumorosa e piena di gol. Da tutte e due le parti.",
    nota: WRAPPED_CHIUSO ? WRAPPED_DICITURA + "." : "" });

  schermate.push({ chiave: "sq_partite", tema: 1, sopra: "Quest'anno avete giocato", grande: String(N), unita: "partite",
    frase: `In ${serate.length} serate. Le vostre famiglie ne sono consapevoli e hanno smesso di chiedere.`,
    righe: [{ etichetta: "Ore in campo", valore: `circa ${ore}` }, { etichetta: "Cioè", valore: `${Math.round(ore / 24)} giorni interi` }] });

  const pctV = wPct(V, N);
  schermate.push({ chiave: "sq_bilancio", tema: 2, sopra: "Il bilancio", grande: `${pctV}%`, unita: "di partite vinte",
    frase: V > S ? "Più vittorie che sconfitte: in Italia si chiama stagione positiva, e si festeggia."
                 : "Più sconfitte che vittorie. Ma vuoi mettere il divertimento?",
    righe: [{ etichetta: "Vinte", valore: String(V) }, { etichetta: "Pareggiate", valore: String(Pa) }, { etichetta: "Perse", valore: String(S) }] });

  schermate.push({ chiave: "sq_gol", tema: 3, sopra: "Gol segnati", grande: String(gf), unita: "gol",
    frase: gf > gs ? `E ${gs} subiti. Lo spettacolo è garantito, la difesa un po' meno.` : `E ${gs} subiti. La difesa era in ferie, va detto.`,
    righe: [{ etichetta: "Subiti", valore: String(gs) }, { etichetta: "Fatti a partita", valore: wUno(gf / N) }, { etichetta: "Subiti a partita", valore: wUno(gs / N) }] });

  // La serata piu' lunga: piu' partite; a parita' la prima.
  const lunga = serate.slice().reverse().reduce((a, s) => !a || s.matchIds.length > a.matchIds.length ? s : a, null);
  if(lunga){
    const suoi = P.filter(m => lunga.matchIds.includes(m.match_id));
    const v = suoi.filter(m => m.win).length;
    schermate.push({ chiave: "sq_serata", tema: 4, sopra: "La serata più lunga", grande: String(lunga.matchIds.length), unita: "partite in una notte",
      frase: `Il ${lunga.giorno}, dalle ${lunga.inizio} alle ${lunga.fine}. A un certo punto qualcuno ha detto «ultima». Ha mentito.`,
      righe: [{ etichetta: "Vinte quella sera", valore: String(v) }] });
  }

  // La goleada e la batosta: scarto piu' grande, a parita' piu' gol fatti (o subiti), poi la prima.
  const scarto = m => wNum(m.goals_for) - wNum(m.goals_against);
  const goleada = P.reduce((a, m) => !a || scarto(m) > scarto(a) || (scarto(m) === scarto(a) && wNum(m.goals_for) > wNum(a.goals_for)) ? m : a, null);
  const batosta = P.reduce((a, m) => !a || scarto(m) < scarto(a) || (scarto(m) === scarto(a) && wNum(m.goals_against) > wNum(a.goals_against)) ? m : a, null);
  schermate.push({ chiave: "sq_goleada", tema: 5, sopra: "La goleada", grande: `${goleada.goals_for}-${goleada.goals_against}`, unita: `contro ${goleada.opponent_name}`,
    frase: `Il ${wData(goleada.played_at)}. C'è chi la racconta ancora, e ogni volta i gol aumentano.`,
    righe: [{ etichetta: "La batosta", valore: `${batosta.goals_for}-${batosta.goals_against}` },
            { etichetta: "Contro", valore: batosta.opponent_name },
            { etichetta: "Quando", valore: wData(batosta.played_at) }],
    nota: "Di quella sotto non parla nessuno. Infatti non ne stiamo parlando." });

  // I numeri uno della rosa
  const re = (chiave, testo, fmt) => { const p = wPrimo(chiave); return { etichetta: testo, valore: `${p.nome} · ${(fmt || String)(p[chiave])}` }; };
  const bomber = wPrimo("gol");
  schermate.push({ chiave: "sq_podio", tema: 6, sopra: "I numeri uno", grande: bomber.nome, unita: `capocannoniere con ${bomber.gol} gol`,
    frase: "Gli altri premi della stagione. Chi non c'è, si consoli: l'anno prossimo è un altro anno.",
    righe: [re("assist", "Re degli assist"), re("mom", "Più volte migliore in campo"), re("pg", "Il più presente"), re("voto", "Voto medio più alto", wUno), re("rossi", "Più cartellini rossi")] });

  // Il mese d'oro e quello da dimenticare.
  const mesi = {};
  P.forEach(m => { const k = wMese(m.played_at); (mesi[k] = mesi[k] || { k, pg: 0, v: 0 }).pg++; if(m.win) mesi[k].v++; });
  const validi = Object.values(mesi).filter(x => x.pg >= WRAPPED_MIN_MESE);
  if(validi.length >= 2){
    const ord = validi.slice().sort((a, b) => b.v / b.pg - a.v / a.pg || a.k - b.k);
    const oro = ord[0], buio = ord[ord.length - 1];
    schermate.push({ chiave: "sq_mese", tema: 7, sopra: "Il mese d'oro", grande: WRAPPED_MESI[oro.k], unita: `${wPct(oro.v, oro.pg)}% di vittorie`,
      frase: `E poi c'è stato ${WRAPPED_MESI[buio.k]}: ${wPct(buio.v, buio.pg)}% di vittorie. Facciamo finta che fosse colpa del server.`,
      righe: [{ etichetta: `Partite a ${WRAPPED_MESI[oro.k]}`, valore: String(oro.pg) }, { etichetta: `Partite a ${WRAPPED_MESI[buio.k]}`, valore: String(buio.pg) }] });
  }

  // La coppia d'oro: la coppia della rosa che vince di piu' insieme.
  const coppie = [];
  WRAPPED_ROSA.forEach((a, i) => WRAPPED_ROSA.slice(i + 1).forEach(b => {
    const c = wInsieme(a.nome, b.nome);
    if(c.pg >= WRAPPED_MIN_COPPIA) coppie.push({ a: a.nome < b.nome ? a.nome : b.nome, b: a.nome < b.nome ? b.nome : a.nome, ...c });
  }));
  if(coppie.length){
    coppie.sort((x, y) => y.vinte / y.pg - x.vinte / x.pg || y.pg - x.pg || (x.a + x.b < y.a + y.b ? -1 : 1));
    const c = coppie[0];
    schermate.push({ chiave: "sq_coppia", tema: 8, sopra: "La coppia d'oro", grande: `${c.a} + ${c.b}`, unita: `${wPct(c.vinte, c.pg)}% di vittorie insieme`,
      frase: "Quando giocano tutti e due, gli avversari dovrebbero preoccuparsi. Statisticamente.",
      righe: [{ etichetta: "Partite insieme", valore: String(c.pg) }, { etichetta: "Vinte", valore: String(c.vinte) }] });
  }

  // Il portafortuna: chi fa salire di piu' le vittorie quando c'e' (almeno WRAPPED_MIN_COPPIA
  // partite con e senza).
  const conSenza = WRAPPED_ROSA.map(x => {
    const con = x.partite, senza = P.filter(m => !wRighe(m).some(p => p.player_name === x.nome));
    return { nome: x.nome, con: con.length, senza: senza.length,
             pCon: con.filter(m => m.win).length / (con.length || 1), pSenza: senza.filter(m => m.win).length / (senza.length || 1) };
  }).filter(x => x.con >= WRAPPED_MIN_COPPIA && x.senza >= WRAPPED_MIN_COPPIA);
  if(conSenza.length){
    const f = conSenza.sort((a, b) => (b.pCon - b.pSenza) - (a.pCon - a.pSenza) || (a.nome < b.nome ? -1 : 1))[0];
    schermate.push({ chiave: "sq_portafortuna", tema: 2, sopra: "Il portafortuna", grande: f.nome, unita: `${Math.round(100 * f.pCon)}% di vittorie quando c'è`,
      frase: `Quando manca, ${Math.round(100 * f.pSenza)}%. Una maglia a vita, subito.`,
      righe: [{ etichetta: "Partite giocate", valore: String(f.con) }, { etichetta: "Partite senza", valore: String(f.senza) }] });
  }

  schermate.push({ chiave: "sq_fine", tema: 0, sopra: "Fine della stagione. Per ora.", grande: "Alla prossima", unita: "serata",
    frase: "Si comincia alle 22, come sempre. Cioè alle 22:40.", nota: "Ognuno ha il suo wrapped: cerca il tuo nome qui sotto." });
  return schermate;
}

// Chi ha un wrapped: la rosa, in ordine di partite giocate.
const WRAPPED_GIOCATORI = WRAPPED_ROSA.slice().sort((a, b) => b.pg - a.pg || (a.nome < b.nome ? -1 : 1))
  .map(s => ({ nome: s.nome, gruppo: gruppoGiocatore(s.nome), partite: s.pg }));
