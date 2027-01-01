
const DATA = __DATA_JSON__;

// ---- I nomi che arrivano da fuori vengono neutralizzati QUI, una volta sola ----
//
// Trovato il 27/10/2026: la pagina inserisce HTML in oltre settanta punti, e i nomi ci
// finivano dentro cosi' come arrivavano da EA. I gamertag hanno un alfabeto ristretto, ma i
// nomi dei CLUB AVVERSARI li sceglie chiunque: un club chiamato <img src=x onerror=...>
// avrebbe fatto eseguire codice a chiunque aprisse la dashboard. Al 27/10/2026 nessuno dei
// 317 avversari conosciuti conteneva caratteri pericolosi - il buco era aperto, non usato.
//
// Perche' qui e non punto per punto: i punti sono decine e chi aggiunge una sezione nuova
// dimenticherebbe l'escape alla prima occasione. Facendolo sui dati, prima di qualunque
// disegno, ogni uso presente e futuro e' coperto. Per tutti i nomi che non contengono
// & < > " ' (oggi: tutti) non cambia un carattere. Per uno che li contiene, nell'HTML si
// legge giusto; in un canvas o in un campo di testo si leggerebbe l'entita' (&amp;): un
// difetto estetico su un nome strano, contro un buco di sicurezza su tutti.
//
// Coperti: i campi con un nome (sotto) a qualunque profondita', e le CHIAVI dei dizionari
// dei ruoli, che sono gamertag. test_sicurezza.js inietta nomi malevoli e controlla.
const CAMPI_NOME = new Set(["player_name", "name", "opponent_name", "pro_name", "stad_name", "nome"]);
function escHtml(s){
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
                  .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
// Il contrario, per i pochi posti che scrivono testo e non HTML (un canvas, un titolo).
function testoDaHtml(s){
  return String(s).replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&gt;/g, ">")
                  .replace(/&lt;/g, "<").replace(/&amp;/g, "&");
}
(function neutralizzaNomi(x){
  if(Array.isArray(x)){ x.forEach(neutralizzaNomi); return; }
  if(!x || typeof x !== "object") return;
  Object.keys(x).forEach(k => {
    const v = x[k];
    if(typeof v === "string"){ if(CAMPI_NOME.has(k)) x[k] = escHtml(v); }
    else neutralizzaNomi(v);
  });
})(DATA);
(function chiaviDeiRuoli(rg){
  if(!rg) return;
  ["players", "eaLabels", "exceptions"].forEach(k => {
    if(!rg[k] || typeof rg[k] !== "object") return;
    rg[k] = Object.fromEntries(Object.entries(rg[k]).map(([chiave, v]) => [escHtml(chiave), v]));
  });
})(DATA.roleGroups);

// Un canvas (Chart.js o <canvas> diretto, es. la scheda da condividere) non capisce
// "var(--accent)": vuole un colore vero. Prima ogni punto che disegnava su un canvas si
// teneva una sua copia scritta a mano dei colori del tema - due giri sullo stesso rosso e
// oro persi la volta del passaggio a FC 27, e ritrovati uno a uno per il restyling
// grafite del 24/09/2026. cssVar() legge il valore VERO da :root al momento del disegno,
// cosi' un cambio di tema in stile.css basta da solo, senza tornare a cercare ogni canvas.
function cssVar(nome, ripiego){
  try{
    const v = getComputedStyle(document.documentElement).getPropertyValue(nome).trim();
    return v || ripiego;
  }catch(e){ return ripiego; }
}

// Esclude OVUNQUE (rosa, classifiche, premi, top marcatori, confronto giocatori) chi ha
// giocato meno di questo numero di partite col club: sample troppo piccolo per essere
// rappresentativo (es. 2 partite giocate falsano medie e statistiche). Il filtro è
// applicato una sola volta qui, alla fonte, così nessuna sezione può più mostrarli.
const LEADERBOARD_MIN_GAMES = __MIN_GAMES__;

// Chi ha lasciato il club non arriva nemmeno qui: generate_dashboard.py lo esclude
// prima di scrivere la pagina, e il suo nome non compare nel file. Vedi 'ex_giocatori'
// in roles.json.
DATA.roster = (DATA.roster || []).filter(r => r.games_played >= LEADERBOARD_MIN_GAMES);

// ---- Ruolo effettivo: la posizione occupata davvero in campo ----
// EA espone due cose diverse: "favoritePosition" (il ruolo dichiarato/archetipo del
// pro) e il campo "pos" di ogni singola partita (dove ha giocato per davvero).
// Contano solo le partite: se un attaccante viene schierato in difesa, quella
// partita pesa come difensore. Il ruolo preferito resta solo come ripiego per chi
// non ha ancora partite archiviate.
const ROLE_COUNTS_BY_NAME = (function(){
  const m = new Map();
  (DATA.matches || []).forEach(mt => {
    (DATA.matchPlayers[mt.match_id] || []).forEach(p => {
      if(!p.pos) return;
      if(!m.has(p.player_name)) m.set(p.player_name, {});
      const c = m.get(p.player_name);
      c[p.pos] = (c[p.pos] || 0) + 1;
    });
  });
  return m;
})();

function roleCountsSorted(name){
  const c = ROLE_COUNTS_BY_NAME.get(name);
  return c ? Object.entries(c).sort((a,b) => b[1] - a[1]) : [];
}

(DATA.roster || []).forEach(r => {
  const sorted = roleCountsSorted(r.player_name);
  // role_counts (quante partite per reparto, mostrato nella scheda giocatore) si calcola
  // piu' sotto con groupCountsSorted(), dopo che i gruppi di roles.json sono caricati: deve
  // contare il reparto reale (con le correzioni a mano), non l'etichetta EA grezza per
  // partita. Vedi GROUP_COUNTS_BY_NAME.
  r.role_matches = sorted.reduce((a, [,n]) => a + n, 0);
  r.role_effective = sorted.length ? sorted[0][0] : (r.favorite_position || null);
  r.role_from_matches = sorted.length > 0;
});

// ---- Ruoli del club e classifiche per reparto ----
// Stessa formula dell'Indice di Forza, ma ogni giocatore viene normalizzato SOLO contro i pari
// ruolo: cosi' un difensore non viene penalizzato dal fatto che gol e assist pesano il 20%.
// Il ruolo abituale arriva da roles.json (EA non distingue COC da CC); per la singola partita
// vince invece l'etichetta EA, cosi' chi gioca fuori ruolo viene conteggiato dove ha giocato.
const ROLE_CFG = DATA.roleGroups || {};
const GROUP_ORDER = ROLE_CFG.order || ["DIFENSORI", "CENTROCAMPISTI", "ESTERNI", "ATTACCANTI", "PORTIERI"];
const GROUP_LABELS = ROLE_CFG.labels || {};
const GROUP_OF_PLAYER = ROLE_CFG.players || {};
// Il capitano del club, scritto in roles.json (EA non lo espone): un nome solo.
const CAPITANO = ROLE_CFG.capitano || null;
const EA_LABEL_OF_PLAYER = ROLE_CFG.eaLabels || {};
const MACRO_TO_GROUP = ROLE_CFG.macro || {};
const ROLE_EXCEPTIONS = ROLE_CFG.exceptions || {};
const GROUP_ICONS = { DIFENSORI: "🛡️", CENTROCAMPISTI: "🎛️", ESTERNI: "🏃", ATTACCANTI: "🎯", TREQUARTISTA: "🧠", PORTIERI: "🧤" };

function mainPosOf(name){
  const sorted = roleCountsSorted(name);
  return sorted.length ? sorted[0][0] : null;
}

// Gruppo di UNA singola partita. Se l'etichetta EA di quella partita coincide con la posizione
// abituale del giocatore vale il ruolo scritto a mano (e' li' che serve: EA direbbe "midfielder"
// anche per un COC). Se invece differisce, ha giocato fuori ruolo e conta il dato EA.
// Qual e' l'etichetta che EA usa normalmente per questo giocatore quando gioca nel suo
// ruolo. Dedurla dalla posizione piu' frequente sembrava comodo, ma rendeva lo storico
// instabile: domenicocasaburi aveva 15 partite come "midfielder" e 15 come "forward", e
// una sola partita in piu' avrebbe riclassificato all'indietro tutte le altre. Quando
// l'etichetta e' dichiarata in roles.json il passato non si muove piu'.
function etichettaAttesa(name){
  return EA_LABEL_OF_PLAYER[name] || mainPosOf(name);
}

function groupForMatch(name, pos){
  const manual = GROUP_OF_PLAYER[name] || null;
  const fromEa = MACRO_TO_GROUP[pos] || null;
  if(!manual) return fromEa;
  const attesa = etichettaAttesa(name);
  if(pos && attesa && pos !== attesa) return fromEa || manual;
  return manual;
}

// ---- Quante partite per reparto reale, per la scheda giocatore ----
// Il badge "Attacco N partite / Centrocampo M partite" deve contare le STESSE partite
// della classifica per reparto (computeGroupScores piu' sotto), non l'etichetta EA
// grezza per partita: altrimenti i due numeri non tornano mai. Un COC come Pesix_97 ha
// 122 partite "forward"/"midfielder" secondo EA, ma solo 92 contano davvero come
// Attaccanti dopo le correzioni a mano di roles.json (eccezioni_partita). Segnalato da
// Peppe il 05/09/2026: i due numeri devono coincidere.
const GROUP_COUNTS_BY_NAME = (function(){
  const m = new Map();
  (DATA.matches || []).forEach(mt => {
    (DATA.matchPlayers[mt.match_id] || []).forEach(p => {
      if(!p.pos) return;
      const gruppo = ROLE_EXCEPTIONS[mt.match_id + "|" + p.player_name]
                  || groupForMatch(p.player_name, p.pos);
      if(!gruppo) return;
      if(!m.has(p.player_name)) m.set(p.player_name, {});
      const c = m.get(p.player_name);
      c[gruppo] = (c[gruppo] || 0) + 1;
    });
  });
  return m;
})();

function groupCountsSorted(name){
  const c = GROUP_COUNTS_BY_NAME.get(name);
  return c ? Object.entries(c).sort((a,b) => b[1] - a[1]) : [];
}

// Etichette brevi per il badge: stesso stile di ROLE_LABELS ma per reparto reale
// (ATTACCANTI/CENTROCAMPISTI/...) invece che per etichetta EA grezza (forward/midfielder/...).
const GROUP_SHORT_LABELS = {
  ATTACCANTI: "Attacco", CENTROCAMPISTI: "Centrocampo", ESTERNI: "Esterni",
  DIFENSORI: "Difesa", TREQUARTISTA: "Trequartista", PORTIERI: "Portiere",
};

// Il ruolo ufficiale di un giocatore nella dashboard e' il suo gruppo di roles.json.
// Prima convivevano due nozioni diverse: le classifiche per reparto usavano i gruppi
// veri, tutto il resto (rosa, indice di forza, scheda giocatore) l'etichetta EA piu'
// frequente. Jysmu risultava "Centrocampo" in una sezione ed "Esterni" nell'altra.
// Chi non e' ancora assegnato in roles.json ripiega sull'etichetta EA, tradotta in gruppo.
function gruppoGiocatore(nome, ripiego){
  if(GROUP_OF_PLAYER[nome]) return GROUP_OF_PLAYER[nome];
  return MACRO_TO_GROUP[ripiego] || null;
}

const GRUPPO_CSS = {
  DIFENSORI: "defender", CENTROCAMPISTI: "midfielder", ESTERNI: "esterni",
  ATTACCANTI: "forward", TREQUARTISTA: "trequartista", PORTIERI: "goalkeeper",
};

function gruppoBadge(gruppo, daAssegnare){
  const cls = GRUPPO_CSS[gruppo] || "unknown";
  const etichetta = GROUP_LABELS[gruppo] || gruppo || "-";
  const titolo = daAssegnare
    ? ' title="Ruolo dedotto dai dati EA: non ancora assegnato in roles.json"' : "";
  return `<span class="role-badge ${cls}"${titolo}>${etichetta}${daAssegnare ? " ?" : ""}</span>`;
}

(DATA.roster || []).forEach(r => {
  r.gruppo = gruppoGiocatore(r.player_name, r.role_effective);
  r.gruppo_da_assegnare = !GROUP_OF_PLAYER[r.player_name];
  // Stesso conteggio della classifica per reparto: il badge nella scheda giocatore e
  // "Partite nel ruolo" mostrano sempre lo stesso numero.
  const sortedGruppi = groupCountsSorted(r.player_name);
  r.role_counts = sortedGruppi.length ? Object.fromEntries(sortedGruppi) : null;
});

// Stesso gruppo gia' risolto qui sopra (con la sua vera scorciatoia di ripiego,
// r.role_effective), riusabile da chi calcola la forma senza rifare la risoluzione con
// un ripiego sbagliato. Vedi GRUPPO_FORMA_BUG piu' sotto per il perche' serve.
const GRUPPO_BY_NAME = new Map((DATA.roster || []).map(r => [r.player_name, r.gruppo]));

// ---- I pesi dell'Indice di Forza, in un posto solo ----
// Erano ripetuti in quattro punti (generale storico, generale forma, per reparto, per
// ruolo EA). Quattro copie della stessa regola significa vederla cambiare in tre.
//
// MOTM sceso dal 15% al 5% il 24/08/2026, i dieci punti alla media voto. Il premio di
// migliore in campo e' quasi tautologico - quando si vince lo prende quasi sempre uno dei
// nostri - e nella misura di affidabilita' si conferma +0.08, cioe' rumore. Restava pero'
// il terzo peso piu' alto della formula.
//
// TARATURA DEL 29/08/2026. La media voto e' scesa dal 50% al 30%, gol+assist e' salita dal
// 20% al 30%, l'efficienza tecnica dal 10% al 25%. Motivo: con il rating a meta' peso
// l'indice era di fatto una classifica della media voto di EA, e le altre cinque voci
// facevano da contorno. Chi era primo sul rating era primo e basta.
//
// I pesi ora sommano a 100 fra le voci positive; la disciplina resta una PENALITA' a parte,
// che sottrae fino a 5 punti invece di aggiungerne.
// SECONDA TARATURA DEL 29/08/2026: la % vittorie e' USCITA dall'indice.
//
// Misurata la sua affidabilita', risultava NEGATIVA (-0.40) con divisione casuale delle
// partite e +0.008 con divisione cronologica: zero puro, contro +0.71 del rating e +0.76 di
// gol+assist. Il motivo e' strutturale e non si aggiusta con un peso diverso: la vittoria e'
// della SQUADRA, e due giocatori di questo club condividono in media il 66% delle partite.
// Vincono e perdono insieme. Infatti stavano tutti fra il 41,9% e il 56%: la voce non aveva
// nessuno da distinguere. Non era rumore, era una costante travestita da variabile che si
// portava via il 10% del peso distribuendolo a caso.
//
// I dieci punti sono andati, per decisione del club, meta' alla media voto e meta'
// all'efficienza tecnica. La % vittorie resta VISIBILE nelle tabelle: e' un dato che si
// guarda volentieri, semplicemente non misura il singolo.
const PESI_INDICE = { rating: 0.35, contrib: 0.30, motm: 0.05, tech: 0.30, disc: 0.05 };

// ---- Le scale su cui si misura ogni voce ----
//
// Prima ogni voce veniva normalizzata sul MINIMO E MASSIMO del gruppo: il peggiore prendeva
// zero, il migliore cento, tutti gli altri in mezzo. Sembra ragionevole e non lo e', per due
// motivi misurati il 29/08/2026 sul reparto attaccanti:
//
//   - la scala della media voto era larga 1.15 punti (da 7.11 a 8.26), quindi mezzo punto di
//     differenza reale occupava il 41% della scala e valeva 20 punti di indice. Un vantaggio
//     del 5,6% diventava un distacco del 41%;
//   - lo zero non significava "male" ma "ultimo del gruppo". Due giocatori con 7.11 di media,
//     che e' una prestazione normale, prendevano zero su meta' dell'indice.
//
// Con scale fisse lo zero significa zero e il cento significa cento. In piu' i punteggi
// diventano confrontabili fra reparti diversi - un 53 in attacco e un 53 in difesa vogliono
// dire la stessa cosa - e soprattutto fra TITOLI diversi: al passaggio a FC 27 la scala non
// cambia, quindi i numeri delle due stagioni si possono mettere accanto.
//
// Gli estremi non sono a occhio: vengono dalla distribuzione vera dell'archivio (medie di
// carriera dei giocatori con almeno 10 partite), allargata quanto basta perche' nessuno
// finisca schiacciato contro un bordo.
const SCALE_INDICE = {
  rating:  [5.0, 10.0],  // 5 e' una prestazione pessima, 10 esiste davvero nelle singole partite
  contrib: [0, 4],       // osservato max 1.78 in generale, 2.17 fra gli attaccanti: 4 lascia
                         // spazio a un attaccante fortissimo senza buttare mezza scala nel
                         // vuoto. Era stato proposto 0-7, ma sette gol+assist a partita non
                         // e' un tetto ambizioso: e' irraggiungibile, e un tratto di scala
                         // che nessuno raggiungera' mai non distingue nessuno - schiaccia
                         // solo tutti verso il basso.
  motm:    [0, 50],      // migliore in campo in meta' delle partite. Osservato max 32%
  tech:    [0, 100],     // gia' normalizzata dalle sue sottoscale, vedi qui sotto
  disc:    [0, 0.2],     // cartellini rossi a partita: uno ogni cinque e' il fondo
};

function suScala(valore, chiave){
  const [min, max] = SCALE_INDICE[chiave];
  if(max === min) return 0.5;
  return Math.max(0, Math.min(1, (valore - min) / (max - min)));
}

// ---- Efficienza tecnica: quanto contano i suoi tre pezzi ----
// Era la media semplice di passaggi, contrasti e tiro: un terzo a testa.
//
// La percentuale di contrasti vinti e' la piu' fragile delle tre, e non per il campione:
// misurato il 24/08/2026, chi tenta piu' contrasti ha la percentuale piu' bassa, con una
// correlazione di -0.78. Se tenti solo i contrasti facili la vinci quasi sempre, quindi la
// voce premia in parte la selettivita' invece della bravura. ktm-008 e' al 9% ma ne tenta
// 12.6 a partita e ne vince 1.13; Pesix_97 e' al 42% tentandone 1.3 e vincendone 0.56.
//
// Le altre due non hanno questo vizio: sui tiri la correlazione e' +0.36 e sui passaggi
// +0.44, cioe' chi ne fa di piu' ha percentuali MIGLIORI. Li' la percentuale misura davvero.
//
// Decisione del club: la voce si chiama efficienza e deve restare efficienza - chi tenta
// tanto e sbaglia tanto va penalizzato lo stesso. Quindi la percentuale resta, ma i
// contrasti scendono a un decimo. Sostituirli con i contrasti VINTI a partita e' stato
// valutato e scartato: e' un dato di volume, non di efficienza.
//
// Nel reparto difensori risalgono a meta': li' un contrasto vinto vale piu' di un tiro in
// porta. E' l'unico punto dove i pesi cambiano col ruolo, perche' e' l'unico dove il ruolo
// si conosce partita per partita.
//
// Il dribbling non c'e': EA non lo espone, ne' per partita ne' in carriera. Verificato il
// 24/08/2026 su colonne del database, campi per giocatore e campi di carriera.
// ---- I pesi della tecnica cambiano con il reparto, tutti e quattro ----
//
// Fino al 29/08/2026 c'erano due sole tarature: i difensori e "tutti gli altri". Ma
// "tutti gli altri" mette insieme un centrocampista e un attaccante, che con la palla
// fanno mestieri diversi: il primo la fa girare e recupera, il secondo la mette dentro.
//
// La regola del club, decisa il 29/08/2026: **i contrasti hanno un peso minimo solo per gli
// attaccanti**, e crescono man mano che si scende verso la difesa. I passaggi restano il
// mestiere comune a tutti, quindi il loro peso e' quasi costante; a variare sono contrasti
// e tiro, che si scambiano il posto passando dalla difesa all'attacco.
//
//                    passaggi  contrasti  tiro
//   DIFENSORI            40%      50%      10%
//   CENTROCAMPISTI       40%      30%      30%
//   ESTERNI              40%      20%      40%
//   ATTACCANTI           45%      10%      45%
//
// Il trequartista (il COC, in gergo calcistico: EA lo etichetta "midfielder" come un
// centrocampista puro, ma il suo mestiere e' un altro) ha condiviso questi pesi con gli
// attaccanti fino all'8/09/2026. Da allora e' un reparto a se', vedi sotto.
//
// Il quarto pezzo, `difesa`, sono i gol subiti ogni 90 minuti in campo, e pesa solo per i
// difensori (deciso da Peppe il 27/10/2026): 25 / 40 / 5 / 30. Per tutti gli altri vale
// zero, quindi la loro tecnica resta esattamente quella di prima. Il perche' della misura
// (e perche' non le reti inviolate) sta nel README, "Gol subiti dei difensori".
const PESI_TECNICA_PER_REPARTO = {
  DIFENSORI:      { passaggi: 0.25, contrasti: 0.40, tiro: 0.05, difesa: 0.30 },
  CENTROCAMPISTI: { passaggi: 0.40, contrasti: 0.30, tiro: 0.30, difesa: 0 },
  ESTERNI:        { passaggi: 0.40, contrasti: 0.20, tiro: 0.40, difesa: 0 },
  ATTACCANTI:     { passaggi: 0.45, contrasti: 0.10, tiro: 0.45, difesa: 0 },
  // Deciso da Peppe l'8/09/2026, quando il trequartista (il COC, per chi mastica di
  // calcio) e' diventato un reparto vero (prima ne condivideva i pesi con gli
  // attaccanti): passaggi ancora piu' centrali del reparto attacco (fa girare la
  // squadra), contrasti allo stesso minimo, tiro sacrificato di conseguenza.
  TREQUARTISTA:   { passaggi: 0.50, contrasti: 0.10, tiro: 0.40, difesa: 0 },
};

// Quando il reparto non si conosce si usa quello dell'attacco, che e' il piu' comune in
// questa rosa. Succede solo per chi non ha ancora un ruolo assegnato in roles.json.
const PESI_TECNICA = PESI_TECNICA_PER_REPARTO.ATTACCANTI;
const PESI_TECNICA_DIFESA = PESI_TECNICA_PER_REPARTO.DIFENSORI;

// ---- E su quali scale vivono i tre pezzi ----
//
// Difetto trovato il 29/08/2026, ed era il solito: confrontare cose non confrontabili.
// Le tre percentuali NON stanno sulla stessa scala, misurato su tutto l'archivio:
//
//     passaggi riusciti   79.3%
//     contrasti riusciti  15.1%
//
// Sommarle come numeri grezzi significa che i contrasti valgono strutturalmente meno,
// qualunque peso gli si dia. E la conseguenza cadeva tutta sui difensori, che sono gli
// unici ad avere i contrasti al 50%: la loro efficienza tecnica usciva fra 37 e 58 contro
// il 37-86 dei centrocampisti. Con la tecnica salita al 25% dell'indice, perdevano quasi
// tutta la voce per come e' fatta la formula, non per come giocano.
//
// Ogni pezzo viene quindi portato sulla PROPRIA scala prima di essere pesato, e gli estremi
// vengono dai dodici giocatori con almeno dieci partite:
//
//     passaggi    osservati 72.6 - 83.7   scala 60 - 90
//     contrasti   osservati  5.0 - 74.5   scala  5 - 50   (mediana 23.9)
//     tiro        osservati 20.7 - 50.0   scala 10 - 50   (mediana 30.5)
//
// Cosi' "contrasti al 15%" diventa "un terzo della scala" invece di "quasi zero", e il
// risultato esce gia' fra 0 e 100 per tutti i ruoli.
//
// I gol subiti vanno al contrario: meno e' meglio. La scala e' scritta da 4 a 0, e la
// stessa formula (valore - min) / (max - min) da' 1 a zero gol e 0 da quattro in su. Al
// 27/10/2026 la media del club era 2,52 gol ogni 90', i difensori di FC 27 fra 2,2 e 5,7.
const SCALE_TECNICA = { passaggi: [60, 90], contrasti: [5, 50], tiro: [10, 50], difesa: [4, 0] };

// I quattro pezzi, in ordine di riquadro. Etichetta e unita' servono ai dettagli: i primi
// tre sono percentuali, i gol subiti no, e scriverci "%" accanto sarebbe falso.
const PEZZI_TECNICA_DETTAGLIO = [
  { chiave: "passaggi",  eti: "passaggi riusciti" },
  { chiave: "contrasti", eti: "contrasti riusciti" },
  { chiave: "tiro",      eti: "tiri trasformati" },
  { chiave: "difesa",    eti: "gol subiti ogni 90'" },
];
// Due decimali per i gol subiti: con peso 30% e una scala di 4 gol, un centesimo vale
// 0,075 punti, e test_tecnica.js ricalcola i punti dal valore scritto (tolleranza 0,15).
// Con un decimale l'errore lecito arriverebbe a 0,375 e il controllo fallirebbe.
function valorePezzo(v, chiave){
  return chiave === "difesa" ? `${v.toFixed(2)}` : `${v.toFixed(1)}%`;
}

function suScalaTecnica(valore, chiave){
  const [min, max] = SCALE_TECNICA[chiave];
  return Math.max(0, Math.min(1, ((valore || 0) - min) / (max - min)));
}

// Il dettaglio che si apre cliccando sulla colonna Tecnica in "Reparto per reparto". Una riga
// per pezzo: la percentuale che conta, il peso che ha IN QUEL REPARTO, i punti che ne escono.
// La barra dice dove cade il valore sulla PROPRIA scala, non su una da 0 a 100.
//
// Serve perche' la tecnica pesa il 30% dell'indice ed era l'unica voce che non si poteva
// guardare: si vedeva il risultato senza sapere da cosa nascesse.
// `difesa` sono i gol subiti ogni 90' nel reparto: la riga compare solo dove pesa.
function dettaglioTecnica(passaggi, contrasti, tiro, gruppo, colonne, tentativi, difesa){
  const p = PESI_TECNICA_PER_REPARTO[gruppo] || PESI_TECNICA;
  const tent = tentativi || {};
  const valori = { passaggi, contrasti, tiro, difesa };
  const pezzi = PEZZI_TECNICA_DETTAGLIO
    .map(z => ({ ...z, val: valori[z.chiave] || 0, peso: p[z.chiave] || 0 }))
    .filter(z => z.chiave !== "difesa" || z.peso > 0);
  let totale = 0;
  let qualcunoSmorzato = false;
  const righe = pezzi.map(z => {
    // Per i gol subiti il "tentativo" sono i minuti in campo: senza, si vale la media del
    // club. Un undefined qui darebbe invece zero gol subiti, cioe' il punteggio pieno.
    const n = z.chiave === "difesa" ? (tent.difesa || 0) : tent[z.chiave];
    const contato = versoLaMediaTecnica(z.val, n, z.chiave);
    const quota = suScalaTecnica(contato, z.chiave);
    const punti = 100 * z.peso * quota;
    totale += punti;
    const sensibile = z.chiave === "difesa" ? 0.05 : 1;
    if(n !== undefined && n !== null && Math.abs(contato - z.val) >= sensibile) qualcunoSmorzato = true;
    // Si mostra il valore CONTATO, non quello grezzo: e' quello che genera i punti a fianco.
    return `<div class="tecq-riga">
      <span class="tecq-eti">${z.eti}</span>
      <span class="tecq-val"><strong>${valorePezzo(contato, z.chiave)}</strong></span>
      <span class="tecq-barra"><i style="width:${(quota * 100).toFixed(1)}%"></i></span>
      <span class="tecq-peso">\u00d7${(z.peso * 100).toFixed(0)}%</span>
      <span class="tecq-punti">${punti.toFixed(1)}</span>
    </div>`;
  }).join("");
  const nota = qualcunoSmorzato
    ? `<div class="tecq-nota">Valori gi\u00e0 corretti per il numero di prove (per i gol subiti, per i minuti in campo).</div>`
    : "";
  return `<tr class="match-detail tecnica-detail"><td colspan="${colonne}"><div class="inner">
      <div class="tecq-titolo">Efficienza tecnica \u2014 pesi da ${GROUP_LABELS[gruppo] || "attaccante"}</div>
      ${righe}
      <div class="tecq-riga tecq-totale">
        <span class="tecq-eti">efficienza tecnica</span><span class="tecq-val"></span>
        <span class="tecq-barra"></span><span class="tecq-peso"></span>
        <span class="tecq-punti">${totale.toFixed(0)}</span>
      </div>
      ${nota}
    </div></td></tr>`;
}

// Riporta una quota (0-1) alla percentuale corrispondente sulla propria scala. Serve a
// mostrare UN numero per riga: quello che, messo sulla scala, produce i punti scritti a
// fianco. Senza questa inversione la riga mostrerebbe una percentuale e ne calcolerebbe
// un'altra, che e' il difetto da cui nasce tutto questo.
function daScalaTecnica(quota, chiave){
  const [min, max] = SCALE_TECNICA[chiave];
  return min + quota * (max - min);
}

// Il dettaglio della classifica generale, dove la colonna Tecnica e' un misto fra carriera e
// finestra recente. Si mescolano le QUOTE - i valori gia' portati sulla loro scala - e non le
// percentuali: e' l'unico modo perche' le tre righe sommino esattamente al numero nella
// colonna. Una riga per pezzo, la percentuale che conta davvero, i punti che ne escono.
// I quattro pezzi di un giocatore della classifica generale, con i pesi DEL SUO REPARTO e le
// quote gia' mescolate fra storico e forma. E' l'unico posto in cui si fa questo conto: lo
// usano sia il riquadro della colonna Tecnica sia il confronto testa a testa, che fino al
// 27/10/2026 rifaceva il conto per conto suo con i pesi dell'attacco per tutti.
function pezziTecnicaMisti(tec, gruppo){
  const p = PESI_TECNICA_PER_REPARTO[gruppo] || PESI_TECNICA;
  const w = tec.pesoForma;
  return PEZZI_TECNICA_DETTAGLIO.map(z => {
    const d = tec.pezzi[z.chiave];
    const peso = p[z.chiave] || 0;
    const misto = d.forma !== null && w > 0;
    // Ogni lato viene smorzato con le PROPRIE prove prima di essere pesato.
    const quotaCar = suScalaTecnica(versoLaMediaTecnica(d.car, d.carTent, z.chiave), z.chiave);
    const quotaFor = misto
      ? suScalaTecnica(versoLaMediaTecnica(d.forma, d.formaTent, z.chiave), z.chiave)
      : 0;
    const quota = misto ? (1 - w) * quotaCar + w * quotaFor : quotaCar;
    return { ...z, peso, quota, punti: 100 * peso * quota };
  });
}

function dettaglioTecnicaMista(tec, gruppo, colonne){
  const pezzi = pezziTecnicaMisti(tec, gruppo)
    .filter(z => z.chiave !== "difesa" || z.peso > 0);
  let totale = 0;

  const righe = pezzi.map(z => {
    const { quota, punti } = z;
    totale += punti;

    return `<div class="tecq-riga">
      <span class="tecq-eti">${z.eti}</span>
      <span class="tecq-val"><strong>${valorePezzo(daScalaTecnica(quota, z.chiave), z.chiave)}</strong></span>
      <span class="tecq-barra"><i style="width:${(quota * 100).toFixed(1)}%"></i></span>
      <span class="tecq-peso">×${(z.peso * 100).toFixed(0)}%</span>
      <span class="tecq-punti">${punti.toFixed(1)}</span>
    </div>`;
  }).join("");

  return `<tr class="match-detail tecnica-detail"><td colspan="${colonne}"><div class="inner">
      <div class="tecq-titolo">Efficienza tecnica — pesi da ${GROUP_LABELS[gruppo] || "attaccante"}</div>
      ${righe}
      <div class="tecq-riga tecq-totale">
        <span class="tecq-eti">efficienza tecnica</span><span class="tecq-val"></span>
        <span class="tecq-barra"></span><span class="tecq-peso"></span>
        <span class="tecq-punti">${totale.toFixed(0)}</span>
      </div>
      <div class="tecq-nota">Valori già corretti per il numero di prove e per il miscuglio
        storico/forma scelto sopra.</div>
    </div></td></tr>`;
}

// ---- Quante prove servono perche' una percentuale valga per se stessa ----
//
// Difetto trovato il 29/08/2026 su una segnalazione: un centrocampista risultava a 97 di
// efficienza tecnica. I numeri dietro quel 97, su 14 partite in quel ruolo:
//
//     passaggi    269 / 307 = 87,6%      21,9 tentativi a partita   solido
//     contrasti    15 /  26 = 57,7%       1,9 tentativi a partita   fragile
//     tiro          6 /  10 = 60,0%       0,7 tiri a partita        niente
//
// Sei gol su dieci tiri: vero come numero, privo di significato come misura - e valeva il
// 30% della voce. Peggio, 57,7% e 60% sfondavano il tetto delle rispettive scale e venivano
// tagliati a 1,00: due pezzi su tre al massimo assoluto.
//
// L'indice principale smorza gia' chi ha poche partite (versoLaMedia), ma i tre pezzi della
// tecnica erano rapporti grezzi: 6 su 10 contava quanto 60 su 100.
//
// Ogni percentuale viene quindi tirata verso la media del club in proporzione ai TENTATIVI,
// non alle partite: quel che rende affidabile una percentuale e' il denominatore. Le soglie
// sono l'ordine di grandezza in cui il dato smette di essere aneddotico.
//
// Per i gol subiti il denominatore sono i MINUTI, contati in partite intere da 90': con 5
// partite il valore del giocatore conta per meta', con 24 (il difensore piu' presente al
// 27/10/2026) per l'83%. Chi e' uscito al 10' pesa un nono di partita, ed e' cosi' che le
// reti inviolate "regalate" da un'uscita anticipata smettono di contare.
const TENTATIVI_CREDIBILI = { passaggi: 150, contrasti: 40, tiro: 25, difesa: 5 };

// Gol subiti e minuti in campo, sommati sulle righe di partita che li hanno davvero. Le
// partite inserite a mano non hanno ne' l'uno ne' l'altro, e chi ha 0 secondi in campo non
// e' stato esposto a niente (c'e' una riga, al 27/10/2026, con 0 secondi e un gol subito).
function sommaGolSubiti(acc, p){
  if(p.goals_conceded === null || p.goals_conceded === undefined) return acc;
  if(!(p.seconds_played > 0)) return acc;
  acc.gol += p.goals_conceded;
  acc.secondi += p.seconds_played;
  return acc;
}
const golSubiti90 = acc => (acc.secondi > 0 ? acc.gol * 5400 / acc.secondi : 0);
const partite90  = acc => acc.secondi / 5400;

// EA non tiene i gol subiti nella carriera: la "carriera" di questo pezzo e' tutto
// l'archivio del titolo, in qualunque ruolo. E' una misura di squadra in campo con lui,
// quindi il ruolo della singola partita non la cambia.
const GOL_SUBITI_ARCHIVIO = (function(){
  const perNome = new Map();
  Object.values(DATA.matchPlayers || {}).forEach(righe => (righe || []).forEach(p => {
    if(!perNome.has(p.player_name)) perNome.set(p.player_name, { gol: 0, secondi: 0 });
    sommaGolSubiti(perNome.get(p.player_name), p);
  }));
  return perNome;
})();

// La media del club, dai totali di CARRIERA: e' il riferimento piu' stabile che abbiamo
// (decine di migliaia di passaggi) e non si sposta quando cambia l'archivio.
const MEDIE_TECNICA = (function(roster){
  const stima = (fatti, perc) => (perc > 0 ? (fatti || 0) / (perc / 100) : 0);
  let pf = 0, pt = 0, cf = 0, ct = 0, tf = 0, tt = 0;
  (roster || []).forEach(r => {
    pf += r.passes_made || 0;  pt += stima(r.passes_made,  r.pass_success_rate);
    cf += r.tackles_made || 0; ct += stima(r.tackles_made, r.tackle_success_rate);
    tf += r.goals || 0;        tt += stima(r.goals,        r.shot_success_rate);
  });
  // I gol subiti dalla squadra ogni 90', su tutte le righe dell'archivio del titolo.
  const club = [...GOL_SUBITI_ARCHIVIO.values()].reduce(
    (t, a) => ({ gol: t.gol + a.gol, secondi: t.secondi + a.secondi }), { gol: 0, secondi: 0 });
  return {
    passaggi:  pt > 0 ? pf / pt * 100 : 75,
    contrasti: ct > 0 ? cf / ct * 100 : 20,
    tiro:      tt > 0 ? tf / tt * 100 : 35,
    difesa:    club.secondi > 0 ? golSubiti90(club) : 2.5,
  };
})(DATA.roster);

// I tentativi contati davvero, partita per partita, in tutto l'archivio del titolo.
const TENTATIVI_ARCHIVIO = (function(){
  const perNome = new Map();
  Object.values(DATA.matchPlayers || {}).forEach(righe => (righe || []).forEach(p => {
    if(!perNome.has(p.player_name)) perNome.set(p.player_name, { passaggi: 0, contrasti: 0, tiro: 0 });
    const t = perNome.get(p.player_name);
    t.passaggi  += p.pass_attempts || 0;
    t.contrasti += p.tackle_attempts || 0;
    t.tiro      += p.shots || 0;
  }));
  return perNome;
})();

// EA non da' i tentativi di carriera, ma li da' indirettamente: riusciti e percentuale.
// 7089 passaggi riusciti all'81% vogliono dire circa 8752 tentati.
//
// A 0% realizzati la stima vale zero ("nessun tentativo") anche quando i tentativi ci sono,
// tutti falliti: chi non ha ancora segnato sembrava non aver mai tirato, e il suo 0% veniva
// sostituito per intero dalla media del club. L'archivio e' un sottoinsieme della carriera e
// i suoi tentativi sono contati davvero, quindi fanno da minimo. Fino al 28/10/2026 il minimo
// si prendeva dalla FINESTRA della forma, e solo nella colonna Tecnica: l'indice usava la
// stima nuda, e per brizeer87 (zero gol, 0% di tiri) la tecnica dell'indice era 61,5 e quella
// della colonna 60,6. Nel testa a testa le due differenze avevano segno opposto, e la
// ripartizione capovolgeva il segno di tutti i pezzi. Ora la regola e' una, e non dipende
// dalla finestra scelta: lo storico resta storico.
function tentativiDiCarriera(r){
  const stima = (fatti, perc) => (perc > 0 ? (fatti || 0) / (perc / 100) : 0);
  const gs = GOL_SUBITI_ARCHIVIO.get(r.player_name) || { gol: 0, secondi: 0 };
  const arch = TENTATIVI_ARCHIVIO.get(r.player_name) || { passaggi: 0, contrasti: 0, tiro: 0 };
  return {
    passaggi:  Math.max(stima(r.passes_made,  r.pass_success_rate),   arch.passaggi),
    contrasti: Math.max(stima(r.tackles_made, r.tackle_success_rate), arch.contrasti),
    tiro:      Math.max(stima(r.goals,        r.shot_success_rate),   arch.tiro),
    // Questo invece non e' stimato: sono i minuti veri dell'archivio, in partite da 90'.
    difesa:    partite90(gs),
  };
}

// ---- Passaggi tentati a partita (28/10/2026) ----
// Chiesto da Peppe come dato da guardare, NON come voce dell'indice: misurato, e' il numero
// piu' stabile che abbiamo (pari/dispari +0,85) ma non ha nessun legame con la vittoria
// (-0,02), e da noi passano di piu' gli attaccanti dei centrocampisti. Descrive lo stile.
// Tentati, non riusciti: dice quanto uno e' coinvolto nel gioco, la precisione sta gia' in
// "% Passaggi". EA non da' i tentati di carriera: si stimano da riusciti e percentuale, con
// l'archivio come minimo (tentativiDiCarriera, la stessa regola dell'indice). Verificata il
// 28/10/2026 contro i tentati contati davvero nelle partite di FC 27: scarto massimo 0,4.
// Chi non e' in rosa ha solo le partite archiviate, e li' i tentati sono contati davvero.
function passaggiTentatiAPartita(r){
  if(r.parziale) return r.games_played ? r.pass_attempts / r.games_played : 0;
  return r.games_played ? tentativiDiCarriera(r).passaggi / r.games_played : 0;
}

function versoLaMediaTecnica(valore, tentativi, chiave){
  // Senza il numero di tentativi non si puo' smorzare: si prende il valore com'e'.
  if(tentativi === null || tentativi === undefined) return valore || 0;
  const c = tentativi / (tentativi + TENTATIVI_CREDIBILI[chiave]);
  return c * (valore || 0) + (1 - c) * MEDIE_TECNICA[chiave];
}

// `difesa` = gol subiti ogni 90', con tentativi.difesa = partite da 90' giocate. Se manca
// il denominatore si vale la media del club (0 partite), MAI zero gol: versoLaMediaTecnica
// senza tentativi restituisce il valore grezzo, e un grezzo assente vale 0, cioe' il
// massimo della scala. E' lo stesso tipo di difetto silenzioso trovato il 31/08/2026.
function efficienzaTecnica(passaggi, contrasti, tiro, gruppo, tentativi, difesa){
  const t = tentativi || {};
  const P = versoLaMediaTecnica(passaggi,  t.passaggi,  "passaggi");
  const C = versoLaMediaTecnica(contrasti, t.contrasti, "contrasti");
  const T = versoLaMediaTecnica(tiro,      t.tiro,      "tiro");
  const D = versoLaMediaTecnica(difesa,    t.difesa || 0, "difesa");
  const p = PESI_TECNICA_PER_REPARTO[gruppo] || PESI_TECNICA;
  return 100 * (
    p.passaggi  * suScalaTecnica(P, "passaggi") +
    p.contrasti * suScalaTecnica(C, "contrasti") +
    p.tiro      * suScalaTecnica(T, "tiro") +
    (p.difesa || 0) * suScalaTecnica(D, "difesa")
  );
}

function computeGroupScores(){
  const rosterNames = new Set((DATA.roster || []).map(r => r.player_name));
  const winByMatch = new Map((DATA.matches || []).map(m => [m.match_id, m.win ? 1 : 0]));
  const agg = {};
  (DATA.matches || []).forEach(m => {
    (DATA.matchPlayers[m.match_id] || []).forEach(p => {
      if(!rosterNames.has(p.player_name)) return;
      // Un'eccezione dichiarata a mano batte qualsiasi deduzione: e' l'unico modo di
      // separare un COC da un CC, che per EA hanno la stessa identica etichetta.
      const group = ROLE_EXCEPTIONS[m.match_id + "|" + p.player_name]
                 || groupForMatch(p.player_name, p.pos);
      if(!group) return;
      const key = p.player_name + "|" + group;
      if(!agg[key]){
        agg[key] = { player_name: p.player_name, group, games: 0, sumRating: 0, sumGoals: 0,
          sumAssists: 0, sumMom: 0, sumWin: 0, sumPassesMade: 0, sumPassAttempts: 0,
          sumTacklesMade: 0, sumTackleAttempts: 0, sumShots: 0, sumRedCards: 0,
          golSubiti: { gol: 0, secondi: 0 },
          unassigned: !GROUP_OF_PLAYER[p.player_name] };
      }
      const a = agg[key];
      a.games++;
      a.sumRating        += p.rating || 0;
      a.sumGoals         += p.goals || 0;
      a.sumAssists       += p.assists || 0;
      a.sumMom           += p.mom || 0;
      a.sumWin           += winByMatch.get(m.match_id) || 0;
      a.sumPassesMade    += p.passes_made || 0;
      a.sumPassAttempts  += p.pass_attempts || 0;
      a.sumTacklesMade   += p.tackles_made || 0;
      a.sumTackleAttempts+= p.tackle_attempts || 0;
      a.sumShots         += p.shots || 0;
      a.sumRedCards      += p.red_cards || 0;
      sommaGolSubiti(a.golSubiti, p);
    });
  });
  return Object.values(agg).map(a => {
    const passSuccess   = a.sumPassAttempts > 0 ? (a.sumPassesMade / a.sumPassAttempts) * 100 : 0;
    const tackleSuccess = a.sumTackleAttempts > 0 ? (a.sumTacklesMade / a.sumTackleAttempts) * 100 : 0;
    const shotSuccess   = a.sumShots > 0 ? (a.sumGoals / a.sumShots) * 100 : 0;
    return { ...a,
      ratingAve: a.sumRating / a.games,
      contrib:   (a.sumGoals + a.sumAssists) / a.games,
      motmRate:  (a.sumMom / a.games) * 100,
      winRate:   (a.sumWin / a.games) * 100,
      // L'unico punto in cui i pesi della tecnica cambiano col ruolo: qui il reparto e'
      // quello in cui si e' davvero giocato quella partita, non quello abituale.
      // I gol subiti sono quelli delle sole partite giocate IN QUESTO reparto.
      techEff:   efficienzaTecnica(passSuccess, tackleSuccess, shotSuccess, a.group,
                   { passaggi: a.sumPassAttempts, contrasti: a.sumTackleAttempts, tiro: a.sumShots,
                     difesa: partite90(a.golSubiti) }, golSubiti90(a.golSubiti)),
      // I pezzi si conservano separati: la colonna Tecnica si apre e li mostra.
      passaggi: passSuccess, contrasti: tackleSuccess, tiro: shotSuccess,
      difesa: golSubiti90(a.golSubiti), partite90Difesa: partite90(a.golSubiti),
      redRate:   a.sumRedCards / a.games,
    };
  });
}

// Il punteggio si normalizza sui soli giocatori che superano la soglia: cambiando il minimo
// cambia il gruppo di confronto, quindi va ricalcolato ogni volta invece che filtrato dopo.
// Quante partite servono perche' un dato valga per se stesso. Sotto questa soglia il
// valore del giocatore viene tirato verso la media del reparto, in proporzione a quante
// partite ha davvero giocato: con 1 partita conta per un sesto e per il resto vale la
// media, con 30 conta per l'86%.
//
// Nasce da un caso concreto (24/08/2026): Ironman-6-6 compariva in cima agli ESTERNI con
// UNA partita giocata li', sopra chi ci gioca da quaranta. Una partita buona non e' un
// rendimento, e' un episodio - ma senza correzione pesa esattamente quanto una carriera.
const CREDIBILITA = 5;

function credibilita(n){ return n / (n + CREDIBILITA); }

// ---- La soglia delle classifiche per reparto ----
//
// ALZATA IL 01/09/2026, e con essa e' cambiata la forma della correzione. Il caso: fra i
// DIFENSORI, Adriano risultava primo con UNA partita giocata li'. Alzare la vecchia soglia
// da 5 a 8, 10, 15, 20 non spostava NIENTE - misurato, resta primo a 20.
//
// Il motivo, guardando i suoi numeri da difensore su quella partita:
//
//     media voto   9.30   (media del reparto 7.60)
//     MOTM        100%    (un premio su una partita; media del reparto 16.7%)
//
// La vecchia correzione tirava ogni valore verso la media del reparto in proporzione alle
// partite: `c = n/(n+K)`, con c che vale un sesto per chi ne ha una. Ma c non arriva mai a
// zero, e chi ha il valore grezzo piu' alto resta il piu' alto anche dopo: comprimere
// avvicina tutti alla media SENZA scambiarli di posto, se gli altri stanno gia' sulla media.
// Su MOTM era matematicamente impossibile che scendesse - nessun altro difensore ha premi,
// quindi la media e' fatta quasi solo da lui e comprimere verso quella media non lo tocca.
// **Una soglia moltiplicativa non puo' correggere un episodio: puo' solo ridurlo.**
//
// Sotto le PARTITE_MINIME_REPARTO, quindi, il peso e' zero netto: quel giocatore vale
// esattamente la media del suo reparto, su ogni voce. Non sparisce dalla classifica - resta
// visibile, a meta' - ma non puo' ne' vincerla ne' perderla con un episodio. Sopra la soglia
// la credibilita' riparte da zero e cresce col solito n/(n+K), contate le partite OLTRE la
// soglia: con tre partite si comincia a valere per se stessi, piano.
const PARTITE_MINIME_REPARTO = 2;   // 1-2 partite in un ruolo non dicono niente
const CREDIBILITA_REPARTO = 8;      // e da li' in su si sale piano

function credibilitaReparto(n){
  const oltre = (n || 0) - PARTITE_MINIME_REPARTO;
  return oltre <= 0 ? 0 : oltre / (oltre + CREDIBILITA_REPARTO);
}

// E la media verso cui si tira e' pesata sulla credibilita', non semplice. Serve, e il caso
// dei difensori lo mostra: il 100% di premi di Adriano su una partita entrava nella media del
// reparto e la portava da 0% a 16,7%. Poi ognuno veniva tirato verso QUELLA media - cioe'
// verso un numero fatto quasi solo dall'episodio che si voleva correggere, che finiva per
// premiare tutti quelli sotto soglia e penalizzare i difensori veri, che di premi ne hanno
// zero. Un episodio non deve sporcare il metro con cui lo si misura.
function versoLaMedia(valori, partite){
  const pesi = partite.map(credibilitaReparto);
  const somma = pesi.reduce((t, p) => t + p, 0);
  const media = somma > 0
    ? valori.reduce((t, v, i) => t + v * pesi[i], 0) / somma
    : valori.reduce((t, v) => t + v, 0) / valori.length;
  return valori.map((v, i) => pesi[i] * v + (1 - pesi[i]) * media);
}

function rankGroup(pool){
  if(pool.length === 0) return [];

  // Una metrica su cui tutti hanno lo stesso valore non distingue nessuno. Normalizzarla
  // darebbe 0.5 a testa, cioe' meta' del suo peso regalato a tutti: nei reparti dove
  // nessuno ha premi MOTM questo gonfiava ogni punteggio di 7.5 punti su 100, rendendo
  // i valori non confrontabili tra un reparto e l'altro. Qui invece la metrica viene
  // esclusa e il suo peso ridistribuito sulle altre, in proporzione.
  // Ogni metrica viene prima ridimensionata verso la media del reparto in base a quante
  // partite la sostengono. La classifica confronta cosi' quanto uno ha DIMOSTRATO, non
  // quanto e' andato bene una sera.
  const partite = pool.map(a => a.games);
  const METRICHE = [
    { chiave: "rating",  peso: PESI_INDICE.rating,  valori: versoLaMedia(pool.map(a => a.ratingAve), partite) },
    { chiave: "contrib", peso: PESI_INDICE.contrib, valori: versoLaMedia(pool.map(a => a.contrib), partite) },
    { chiave: "motm",    peso: PESI_INDICE.motm,    valori: versoLaMedia(pool.map(a => a.motmRate), partite) },
    { chiave: "tech",    peso: PESI_INDICE.tech,    valori: versoLaMedia(pool.map(a => a.techEff), partite) },
  ];
  const disc = versoLaMedia(pool.map(a => a.redRate), partite);
  // Con le scale fisse non serve piu' escludere le metriche su cui sono tutti uguali. Prima
  // era necessario: col minimo-massimo una voce piatta dava 0.5 a testa, cioe' meta' del suo
  // peso regalato a tutti, e i punteggi di reparti diversi non erano piu' confrontabili. Ora
  // una voce su cui sono tutti a zero vale zero per tutti, che e' semplicemente la verita'.
  const ignorate = [];
  const normalizzate = METRICHE.map(m => ({
    peso: m.peso,
    valori: m.valori.map(x => suScala(x, m.chiave)),
  }));
  const nDisc = disc.map(x => suScala(x, "disc"));

  return pool.map((a, i) => ({ ...a,
    metricheIgnorate: ignorate,
    score: Math.max(0, Math.min(100, 100 * (
      normalizzate.reduce((t, m) => t + m.peso * m.valori[i], 0) - 0.05 * nDisc[i]
    ))),
  })).sort((x, y) => y.score - x.score);
}


function fmtDate(iso){
  if(!iso) return "-";
  const d = new Date(iso);
  return d.toLocaleDateString("it-IT", {day:"2-digit", month:"short", year:"numeric", hour:"2-digit", minute:"2-digit"});
}

const ROLE_LABELS = { forward: "Attacco", midfielder: "Centrocampo", defender: "Difesa", goalkeeper: "Portiere" };
function roleBadge(pos){
  const cls = ["forward","midfielder","defender","goalkeeper"].includes(pos) ? pos : "unknown";
  const label = ROLE_LABELS[pos] || pos || "-";
  return `<span class="role-badge ${cls}">${label}</span>`;
}

// I gol subiti "di carriera": tutto l'archivio del titolo (EA non li tiene nella carriera).
// Il loro denominatore, le partite da 90', lo restituisce tentativiDiCarriera come `difesa`.
function golSubitiCarriera(nome){
  const acc = GOL_SUBITI_ARCHIVIO.get(nome) || { gol: 0, secondi: 0 };
  return { valore: golSubiti90(acc), partite: partite90(acc) };
}

// ---- Indice di Forza: calcolo condiviso (usato dalla sezione dedicata E dalla card giocatore) ----
function computePowerScores(roster){
  if(!roster || roster.length === 0) return [];
  const contrib = roster.map(r => r.games_played ? (r.goals + r.assists) / r.games_played : 0);
  const motmRate = roster.map(r => r.games_played ? r.man_of_the_match / r.games_played : 0);
  // Il reparto abituale (roles.json) decide i pesi anche qui, non solo nelle classifiche
  // per reparto: un centrocampista va giudicato con i pesi del centrocampo pure quando lo
  // si confronta con tutta la rosa. Chi non ha ancora un ruolo assegnato usa il ripiego.
  const techEff = roster.map(r => efficienzaTecnica(
    r.pass_success_rate, r.tackle_success_rate, r.shot_success_rate, r.gruppo,
    tentativiDiCarriera(r), golSubitiCarriera(r.player_name).valore));
  const redRate = roster.map(r => r.games_played ? r.red_cards / r.games_played : 0);

  // Scale fisse, non piu' il minimo e massimo della rosa: cosi' il punteggio dice quanto
  // vale un giocatore in assoluto, non quanto vale rispetto ai compagni di quest'anno.
  // I MOTM arrivano come frazione e la scala e' in percentuale, da qui il per cento.
  const nRating  = roster.map(r => suScala(r.rating_ave, "rating"));
  const nContrib = contrib.map(v => suScala(v, "contrib"));
  const nMotm    = motmRate.map(v => suScala(v * 100, "motm"));
  const nTech    = techEff.map(v => suScala(v, "tech"));
  const nDisc    = redRate.map(v => suScala(v, "disc"));

  return roster.map((r, i) => {
    const score = Math.max(0, Math.min(100,
      100 * (
        PESI_INDICE.rating  * nRating[i] +
        PESI_INDICE.contrib * nContrib[i] +
        PESI_INDICE.motm    * nMotm[i] +
        PESI_INDICE.tech    * nTech[i] -
        PESI_INDICE.disc    * nDisc[i]
      )
    ));
    return {
      r,
      score,
      contrib: contrib[i],
      motmRate: motmRate[i] * 100,
      breakdown: { rating: nRating[i], contrib: nContrib[i], motm: nMotm[i], tech: nTech[i], disc: nDisc[i] },
    };
  });
}
const POWER_SCORES = computePowerScores(DATA.roster);
const POWER_SCORE_BY_NAME = new Map(POWER_SCORES.map(s => [s.r.player_name, s]));

// ---- Indice di Forza pesato (meccanismo tipo coefficiente UEFA) ----
// Il punteggio storico usa i totali di carriera: e' stabile ma reagisce
// lentissimamente. Quello di forma usa solo le ultime N partite archiviate.
// Il punteggio finale e' una media pesata dei due, cosi' una crescita o un calo
// recenti si vedono subito senza cancellare quello che uno ha costruito negli anni.
const FORM_MIN_APPS = 4;   // presenze minime nella finestra per avere un punteggio di forma
const FORM_WINDOWS = [30, 40, 0];
let formWindow = 30;
let formWeight = 0.5;      // 0 = solo storico, 1 = solo forma recente

// Il confronto testa a testa spiega il distacco della classifica: quando finestra o peso
// cambiano, deve rifare i conti anche lui, altrimenti spiega un distacco che non c'e' piu'.
// Viene riempito dalla sezione del confronto, che si costruisce piu' in basso nel file.
let ridisegnaConfronto = null;

// Scale di riferimento (min/max di ogni metrica sull'intera rosa, dai totali di
// carriera). Storico e forma DEVONO essere normalizzati sulla stessa scala:
// normalizzarli separatamente sui rispettivi gruppi produrrebbe un Δ falso,
// perche' misurerebbe la differenza tra i due gruppi e non il cambio di rendimento.
// Storico e forma DEVONO essere misurati sulla stessa scala, altrimenti il Δ fra i due
// misurerebbe la differenza fra due tarature invece del cambio di rendimento. Prima erano
// le scale minimo-massimo della rosa, calcolate una volta sola; ora sono le scale fisse,
// che hanno la stessa proprieta' e in piu' non cambiano se cambia la rosa.
function normWith(v, chiave){
  return suScala(v, chiave);
}

// Punteggio calcolato SOLO sulle ultime N partite, con gli stessi pesi dello storico.
function computeFormScores(windowSize){
  const matches = [...(DATA.matches || [])];
  return indiceSuPartite(windowSize > 0 ? matches.slice(0, windowSize) : matches);
}

// L'Indice di Forza calcolato su un elenco qualsiasi di partite, con gli stessi pesi e le
// stesse scale dello storico. Lo usano la forma (le ultime N) e il giocatore del mese (le
// partite del mese): un calcolo solo, cosi' i due non possono divergere.
function indiceSuPartite(scoped){
  const winByMatch = new Map(scoped.map(m => [m.match_id, m.win ? 1 : 0]));
  const agg = new Map();

  scoped.forEach(m => {
    (DATA.matchPlayers[m.match_id] || []).forEach(p => {
      if(!agg.has(p.player_name)){
        agg.set(p.player_name, { games:0, rating:0, goals:0, assists:0, mom:0, win:0,
          passesMade:0, passAtt:0, tacklesMade:0, tackleAtt:0, shots:0, red:0,
          golSubiti: { gol: 0, secondi: 0 } });
      }
      const a = agg.get(p.player_name);
      a.games++;
      a.rating      += p.rating || 0;
      a.goals       += p.goals || 0;
      a.assists     += p.assists || 0;
      a.mom         += p.mom || 0;
      a.win         += winByMatch.get(m.match_id) || 0;
      a.passesMade  += p.passes_made || 0;
      a.passAtt     += p.pass_attempts || 0;
      a.tacklesMade += p.tackles_made || 0;
      a.tackleAtt   += p.tackle_attempts || 0;
      a.shots       += p.shots || 0;
      a.red         += p.red_cards || 0;
      sommaGolSubiti(a.golSubiti, p);
    });
  });

  // Conteggio grezzo delle presenze nella finestra, PRIMA del filtro sulla soglia minima.
  // Serve a chi resta sotto soglia: senza questo la scheda non sa dire "ne hai 3" e puo'
  // solo dire "nessuna", che e' falso per chi ne ha 1-3 (bug analogo gia' trovato e corretto
  // nella scheda giocatore, vedi commento piu' sotto su role_from_matches).
  const gamesByPlayer = new Map([...agg.entries()].map(([name, a]) => [name, a.games]));

  const pool = [...agg.entries()]
    .filter(([, a]) => a.games >= FORM_MIN_APPS)
    .map(([name, a]) => {
      const pass   = a.passAtt   > 0 ? (a.passesMade  / a.passAtt)   * 100 : 0;
      const tackle = a.tackleAtt > 0 ? (a.tacklesMade / a.tackleAtt) * 100 : 0;
      const shot   = a.shots     > 0 ? (a.goals       / a.shots)     * 100 : 0;
      return {
        name, games: a.games,
        ratingAve: a.rating / a.games,
        contrib:   (a.goals + a.assists) / a.games,
        motmRate:  a.mom / a.games,
        winRate:   (a.win / a.games) * 100,
        // GRUPPO_FORMA_BUG, trovato il 27/09/2026 da una segnalazione di Peppe (pagina
        // ferma da 38 ore, test_tecnica.js falliva su m4tt1asgn8 a finestra 30, peso 1:
        // colonna 48.40, dettaglio 46.38). Qui sotto c'era gruppoGiocatore(name, null): per
        // chi non ha un'assegnazione manuale in roles.json (m4tt1asgn8, "gruppo_da_assegnare")
        // il ripiego null fa restituire null a gruppoGiocatore, ed efficienzaTecnica ripiega
        // sui pesi di DEFAULT invece di quelli veri del reparto (qui DIFENSORI: 40/50/10).
        // La colonna e il dettaglio, invece, usano sempre r.gruppo (riga ~162, risolto con
        // r.role_effective come ripiego) - due pesi diversi mescolati nello stesso numero,
        // ed e' esattamente il tipo di guasto di questo progetto: confrontare cose non
        // confrontabili. Corretto riusando lo stesso gruppo gia' risolto sul roster
        // (GRUPPO_BY_NAME) invece di ricalcolarlo qui con un ripiego che non c'entra.
        techEff:   efficienzaTecnica(pass, tackle, shot, GRUPPO_BY_NAME.get(name) || null,
                     { passaggi: a.passAtt, contrasti: a.tackleAtt, tiro: a.shots,
                       difesa: partite90(a.golSubiti) }, golSubiti90(a.golSubiti)),
        // I tre pezzi si conservano anche separati: il testa a testa apre l'efficienza
        // tecnica per mostrare da quale dei tre nasce il distacco.
        passaggi: pass, contrasti: tackle, tiro: shot,
        // E con loro i TENTATIVI della finestra. Senza questi il dettaglio finiva per
        // spiegare una percentuale recente usando i tentativi di tutta la carriera, cioe'
        // per non smorzarla affatto: e' il difetto trovato il 31/08/2026.
        tentPassaggi: a.passAtt, tentContrasti: a.tackleAtt, tentTiro: a.shots,
        difesa: golSubiti90(a.golSubiti), tentDifesa: partite90(a.golSubiti),
        redRate:   a.red / a.games,
      };
    });

  const formMap = pool.length === 0 ? new Map() : new Map(pool.map(p => [p.name, {
    ...p,
    // Serve al testa a testa: senza i valori normalizzati anche della forma, il distacco
    // si puo' mostrare solo sulle carriere, e non coinciderebbe con la classifica filtrata.
    breakdown: {
      rating:  normWith(p.ratingAve, "rating"),
      contrib: normWith(p.contrib,   "contrib"),
      // motmRate qui e' una FRAZIONE (0,20), la scala del MOTM e' in PERCENTUALE (0-50):
      // va moltiplicata per 100 come fa lo storico. Fino al 28/10/2026 mancava, e nella forma
      // il MOTM valeva quasi zero per tutti (trovato dal ricalcolo indipendente, test_indice.js).
      motm:    normWith(p.motmRate * 100, "motm"),
      tech:    normWith(p.techEff,   "tech"),
      disc:    normWith(p.redRate,   "disc"),
    },
    score: Math.max(0, Math.min(100, 100 * (
      PESI_INDICE.rating  * normWith(p.ratingAve, "rating") +
      PESI_INDICE.contrib * normWith(p.contrib,   "contrib") +
      PESI_INDICE.motm    * normWith(p.motmRate * 100, "motm") +
      PESI_INDICE.tech    * normWith(p.techEff,   "tech") -
      PESI_INDICE.disc    * normWith(p.redRate,   "disc")
    ))),
  }]));

  return { formMap, gamesByPlayer };
}

// Fonde storico e forma. Chi non ha abbastanza partite recenti resta al 100% storico
// (segnalato con `formAvailable: false`), invece di essere penalizzato per assenza di dati.
function computeBlendedScores(windowSize, weight){
  const { formMap: form, gamesByPlayer } = computeFormScores(windowSize);
  const punteggi = POWER_SCORES.map(s => {
    const f = form.get(s.r.player_name);
    const hasForm = !!f;
    // La forma vale in proporzione a quante partite la sostengono: quattro presenze non
    // possono spostare il giudizio quanto trenta. Il peso non speso torna allo storico.
    const cred = hasForm ? credibilita(f.games) : 0;
    const pesoForma = weight * cred;
    const blended = hasForm ? (1 - pesoForma) * s.score + pesoForma * f.score : s.score;
    // Lo stesso miscuglio applicato voce per voce. Serve a rispondere alla domanda "perche'
    // e' piu' in alto di lui": la somma di queste voci ricostruisce il punteggio, quindi il
    // distacco si puo' spezzare in pezzi che sommano esattamente al totale.
    const voci = {};
    Object.keys(s.breakdown).forEach(k => {
      voci[k] = hasForm ? (1 - pesoForma) * s.breakdown[k] + pesoForma * f.breakdown[k]
                        : s.breakdown[k];
    });
    // Gli stessi valori, ma nell'unita' di misura vera. Servono a mostrare accanto ai punti
    // il numero che li ha prodotti: far vedere la media di CARRIERA accanto a un punteggio
    // che contiene anche la forma produce righe assurde del tipo "+13.4 punti, 7.10 contro
    // 7.10". La normalizzazione e' lineare, quindi mescolare i valori grezzi con lo stesso
    // peso da' esattamente lo stesso risultato che mescolare i normalizzati.
    const g = s.r, gp = g.games_played || 1;
    // I tentativi di carriera: stimati da EA, con l'archivio intero come minimo (vedi
    // tentativiDiCarriera). Gli STESSI dell'indice storico: fino al 28/10/2026 qui il minimo
    // veniva dalla finestra della forma, e colonna e indice usavano due tecniche diverse.
    // Trovato il 19/09/2026 il caso dello 0% (la stima non distingue "nessun tentativo" da
    // "tutti falliti"), corretto qui il 28/10/2026 una volta per tutte, nel posto giusto.
    const tCar = tentativiDiCarriera(g);
    const gsCar = golSubitiCarriera(g.player_name).valore;
    const carriera = {
      rating: g.rating_ave, contrib: (g.goals + g.assists) / gp, motm: g.man_of_the_match / gp,
      tech: efficienzaTecnica(g.pass_success_rate, g.tackle_success_rate, g.shot_success_rate, g.gruppo, tCar, gsCar),
      disc: g.red_cards / gp,
      passaggi: g.pass_success_rate, contrasti: g.tackle_success_rate, tiro: g.shot_success_rate,
      difesa: gsCar,
    };
    const daForma = hasForm ? { rating: f.ratingAve, contrib: f.contrib, motm: f.motmRate,
                                tech: f.techEff, disc: f.redRate,
                                passaggi: f.passaggi, contrasti: f.contrasti, tiro: f.tiro,
                                difesa: f.difesa } : null;
    const grezzi = {};
    Object.keys(carriera).forEach(k => {
      grezzi[k] = hasForm ? (1 - pesoForma) * carriera[k] + pesoForma * daForma[k] : carriera[k];
    });
    // ---- I due lati della tecnica, tenuti separati ----
    //
    // DIFETTO TROVATO IL 31/08/2026, su segnalazione: la colonna Tecnica diceva 68 e il
    // dettaglio, aperto sulla stessa riga, 71. Su Adriano alla vista predefinita lo scarto
    // arrivava a sette punti.
    //
    // Le due cose calcolavano davvero numeri diversi. La colonna mescola le due efficienze
    // GIA' FINITE (quella di carriera e quella di forma); il dettaglio mescolava le tre
    // percentuali grezze e poi rifaceva il calcolo da capo. Coinciderebbero se il calcolo
    // fosse lineare - ed e' esattamente cio' che il commento qui sopra da' per scontato,
    // scritto quando le voci erano solo media voto, gol+assist e cartellini. Per quelle e'
    // vero. Per la tecnica no: lo smorzamento dipende dai TENTATIVI (diversi fra carriera e
    // finestra) e le scale tagliano a 0 e a 100, e un taglio non e' un'operazione lineare.
    //
    // Ai due errori se ne sommava un terzo: il dettaglio mostrava i tentativi di CARRIERA
    // ("su 8810 passaggi") accanto a percentuali che erano al 92% di forma, quindi non
    // smorzava quasi nulla mentre la colonna smorzava sul campione vero della finestra.
    //
    // La somma pesata resta pero' lineare NELLE QUOTE, cioe' nei tre valori gia' portati
    // sulla loro scala. Mescolando li' - e non prima, sulle percentuali - le tre righe del
    // dettaglio tornano a sommare esattamente alla colonna, qualunque sia il peso scelto.
    // Per questo qui si conservano i due lati separati invece del solo risultato.
    const lato = (car, carTent, fo, foTent) => ({
      car, carTent, forma: hasForm ? fo : null, formaTent: hasForm ? foTent : null,
    });
    const tecnica = {
      pesoForma,
      partiteFinestra: hasForm ? f.games : 0,
      pezzi: {
        passaggi:  lato(g.pass_success_rate,   tCar.passaggi,
                        hasForm ? f.passaggi : 0,  hasForm ? f.tentPassaggi : 0),
        contrasti: lato(g.tackle_success_rate, tCar.contrasti,
                        hasForm ? f.contrasti : 0, hasForm ? f.tentContrasti : 0),
        tiro:      lato(g.shot_success_rate,   tCar.tiro,
                        hasForm ? f.tiro : 0,      hasForm ? f.tentTiro : 0),
        difesa:    lato(gsCar,                 tCar.difesa,
                        hasForm ? f.difesa : 0,    hasForm ? f.tentDifesa : 0),
      },
    };
    return {
      ...s,
      vociMescolate: voci,
      grezziMescolati: grezzi,
      // La sola carriera, MAI mescolata con la forma: serve al testa a testa per mostrare
      // da dove parte il mescolamento, cosi' un +13 punti con una media diversa da quella
      // della card del giocatore non sembra un numero spuntato dal nulla.
      grezziCarriera: carriera,
      tecnica,
      historicScore: s.score,
      formScore: hasForm ? f.score : null,
      formGames: hasForm ? f.games : 0,
      // Presenze REALI nella finestra, anche sotto la soglia minima: serve a chi resta
      // fuori classifica per dire quante ne ha davvero invece di dire sempre "nessuna".
      formGamesInWindow: gamesByPlayer.get(s.r.player_name) || 0,
      formAvailable: hasForm,
      pesoFormaEffettivo: pesoForma,
      blendedScore: blended,
      delta: blended - s.score,
    };
  });

  // Chi non ha partite archiviate non viene valutato sulla forma: teneva il punteggio
  // storico PIENO e continuava a competere nella stessa classifica. A "100% forma"
  // eredes risultava terzo senza una sola partita in archivio (segnalato il 24/08/2026).
  //
  // Non e' che rendesse male: e' che la domanda "come sta adesso" per lui non ha
  // risposta. Metterlo terzo e' falso, metterlo ultimo lo sarebbe altrettanto. Viene
  // quindi tenuto fuori dall'ordinamento e mostrato a parte, dichiarando il perche'.
  const conForma = punteggi.filter(p => p.formAvailable);
  const senzaForma = punteggi.filter(p => !p.formAvailable);
  conForma.sort((a, b) => b.blendedScore - a.blendedScore);
  senzaForma.sort((a, b) => b.historicScore - a.historicScore);
  if(weight === 0) return [...punteggi].sort((a, b) => b.blendedScore - a.blendedScore);
  return [...conForma, ...senzaForma.map(p => ({ ...p, fuoriClassifica: true }))];
}

// ---- Record della squadra e dei giocatori, e la scalata della stagione (28/10/2026) ----
//
// Chiesti da Peppe per rendere la dashboard piu' appassionante: record di squadra, record
// personali dentro la squadra, promozioni e retrocessioni come eventi, e un resoconto della
// serata in cima alla home. I premi individuali erano stati tolti il 23/08/2026 perche'
// mettevano i giocatori in gara fra loro; i record personali sono una scelta del club
// diversa: si batte un numero, non un compagno, e ogni record dice quando e contro chi.
//
// Tutto si calcola da cio' che la pagina ha gia': le partite del titolo, le righe dei
// giocatori, le serate e le istantanee del club. Questa parte non tocca la pagina: e' qui,
// prima delle sezioni, perche' test_ruoli.js e test_record.js la possano eseguire fuori dal
// browser.
//
// Le regole, uguali per ogni record:
//   - vale il valore piu' alto; a parita' il record e' di chi ci e' arrivato PRIMA, e chi lo
//     raggiunge dopo lo "eguaglia";
//   - "battuto ieri sera" vuol dire che il record di adesso supera quello che c'era prima
//     dell'ultima serata, e che e' stato fatto in quella serata;
//   - una serie (vittorie, imbattibilita', gol di fila...) si conta sulle partite in ordine;
//     quella ancora aperta si mostra accanto al record come "in corso".
// Le prestazioni con 0 secondi in campo (disconnessioni) non arrivano fin qui: le toglie il
// generatore (README, "Prestazioni che non contano").

const PARTITE_CRONO = [...(DATA.matches || [])]
  .sort((a, b) => String(a.played_at || "").localeCompare(String(b.played_at || "")));
// Quante partite mostra la Forma in Home.
const ULTIME_FORMA = 20;
const SERATA_DI_PARTITA = new Map();
(DATA.serate || []).forEach(s => (s.matchIds || []).forEach(id => SERATA_DI_PARTITA.set(id, s)));
const PARTITA_PER_ID = new Map((DATA.matches || []).map(m => [m.match_id, m]));

// Il giorno di una partita e' quello della sua serata: una partita all'una di notte appartiene
// alla sera prima, come nella sezione Serate.
function giornoDellaPartita(id){
  const s = SERATA_DI_PARTITA.get(id);
  if(s) return s.giorno;
  const m = PARTITA_PER_ID.get(id);
  return m && m.played_at ? m.played_at.slice(8, 10) + "/" + m.played_at.slice(5, 7) : "?";
}
function controChi(m){ return `${m.goals_for}-${m.goals_against} contro ${m.opponent_name}`; }

// Una serie: le partite consecutive che rispettano una condizione. Ogni serie e' un candidato,
// e l'ultima, se arriva fino all'ultima partita, e' ancora aperta.
function serieDi(partite, condizione, nome){
  const out = [];
  let corsa = [];
  const chiudi = (aperta) => {
    if(!corsa.length) return;
    const a = corsa[0], b = corsa[corsa.length - 1];
    out.push({ valore: corsa.length, nome: nome || null, istante: b.played_at, ultima: b.match_id,
      quando: giornoDellaPartita(a.match_id) === giornoDellaPartita(b.match_id) ? giornoDellaPartita(b.match_id)
            : `dal ${giornoDellaPartita(a.match_id)} al ${giornoDellaPartita(b.match_id)}`,
      dettaglio: "", aperta });
    corsa = [];
  };
  partite.forEach(m => { if(condizione(m)) corsa.push(m); else chiudi(false); });
  chiudi(true);
  return out;
}

// La serie in corso, per la scheda in Home: le partite di fila, a partire dall'ultima, che
// condividono il suo esito. Si conta sulle partite in archivio, come le serie dei Record.
// Prima arrivava dai contatori di EA, che hanno solo vittorie di fila e imbattibilita': dopo
// una sconfitta la scheda diceva "0 imbattuta", cioe' niente.
// Dopo una vittoria o una sconfitta vale la serie dello stesso esito; se e' lunga una partita
// sola e la serie piu' larga (senza perdere / senza vincere) e' piu' lunga, si mostra quella.
// Dopo un pareggio si mostra la piu' lunga fra "senza perdere" e "senza vincere".
function serieInCorso(partite){
  const n = partite.length;
  if(!n) return null;
  const coda = (ok) => { let k = 0; for(let i = n - 1; i >= 0 && ok(partite[i]); i--) k++; return k; };
  const ultima = partite[n - 1];
  const vinte = coda(m => !!m.win), perse = coda(m => !!m.loss);
  const senzaPerdere = coda(m => !m.loss), senzaVincere = coda(m => !m.win);
  if(ultima.win){
    if(vinte === 1 && senzaPerdere > 1) return { tipo: "senzaPerdere", n: senzaPerdere, testo: `${senzaPerdere} senza perdere` };
    return { tipo: "vittorie", n: vinte, testo: vinte === 1 ? "1 vittoria" : `${vinte} vittorie di fila` };
  }
  if(ultima.loss){
    if(perse === 1 && senzaVincere > 1) return { tipo: "senzaVincere", n: senzaVincere, testo: `${senzaVincere} senza vincere` };
    return { tipo: "sconfitte", n: perse, testo: perse === 1 ? "1 sconfitta" : `${perse} sconfitte di fila` };
  }
  if(senzaPerdere === 1 && senzaVincere === 1) return { tipo: "pareggio", n: 1, testo: "1 pareggio" };
  return senzaPerdere >= senzaVincere
    ? { tipo: "senzaPerdere", n: senzaPerdere, testo: `${senzaPerdere} senza perdere` }
    : { tipo: "senzaVincere", n: senzaVincere, testo: `${senzaVincere} senza vincere` };
}

// Le serate presenti in un elenco di partite, ognuna con le SOLE partite dell'elenco (cosi'
// il record "prima dell'ultima serata" non vede l'ultima serata).
function serateDi(partite){
  const per = new Map();
  partite.forEach(m => {
    const s = SERATA_DI_PARTITA.get(m.match_id);
    const k = s ? s.chiave : m.match_id;
    if(!per.has(k)) per.set(k, { serata: s, partite: [] });
    per.get(k).partite.push(m);
  });
  return [...per.values()];
}

function righeDi(partite){
  const out = [];
  partite.forEach(m => (DATA.matchPlayers[m.match_id] || []).forEach(p => out.push({ m, p })));
  return out;
}

const DEFINIZIONI_RECORD = [
  // ---- Squadra
  { chiave: "serieVittorie", tipo: "squadra", eti: "Vittorie di fila", unita: "",
    candidati: P => serieDi(P, m => !!m.win) },
  { chiave: "imbattibilita", tipo: "squadra", eti: "Partite di fila senza perdere", unita: "",
    candidati: P => serieDi(P, m => !m.loss) },
  { chiave: "porteInviolate", tipo: "squadra", eti: "Partite di fila senza subire gol", unita: "",
    candidati: P => serieDi(P, m => (m.goals_against || 0) === 0) },
  { chiave: "vittoriaLarga", tipo: "squadra", eti: "Vittoria più larga", unita: " gol di scarto",
    candidati: P => P.filter(m => m.win).map(m => ({ valore: (m.goals_for || 0) - (m.goals_against || 0),
      nome: null, istante: m.played_at, ultima: m.match_id, quando: giornoDellaPartita(m.match_id),
      dettaglio: controChi(m) })) },
  { chiave: "golPartita", tipo: "squadra", eti: "Più gol in una partita", unita: " gol",
    candidati: P => P.map(m => ({ valore: m.goals_for || 0, nome: null, istante: m.played_at,
      ultima: m.match_id, quando: giornoDellaPartita(m.match_id), dettaglio: controChi(m) })) },
  { chiave: "vittorieSerata", tipo: "squadra", eti: "Più vittorie in una serata", unita: "",
    candidati: P => serateDi(P).map(({ serata, partite }) => {
      const ult = partite[partite.length - 1];
      const v = partite.filter(m => m.win).length;
      return { valore: v, nome: null, istante: ult.played_at, ultima: ult.match_id,
        quando: serata ? serata.giorno : giornoDellaPartita(ult.match_id),
        dettaglio: `${v} su ${partite.length}` };
    }) },
  { chiave: "golSerata", tipo: "squadra", eti: "Più gol in una serata", unita: " gol",
    candidati: P => serateDi(P).map(({ serata, partite }) => {
      const ult = partite[partite.length - 1];
      return { valore: partite.reduce((t, m) => t + (m.goals_for || 0), 0), nome: null,
        istante: ult.played_at, ultima: ult.match_id,
        quando: serata ? serata.giorno : giornoDellaPartita(ult.match_id),
        dettaglio: `in ${partite.length} partite` };
    }) },
  // Lo skill rating non e' un dato di partita: lo si legge dalle istantanee del club, fino al
  // limite di tempo dato (per il confronto con "prima dell'ultima serata"). Le letture fatte
  // fuori stagione non contano (02/12/2026): EA muove il numero anche in quelle partite, che
  // dalle statistiche sono tolte. README, «Partite fuori stagione».
  { chiave: "skillRating", tipo: "squadra", eti: "Skill rating più alto", unita: "",
    candidati: (P, limite) => (DATA.history || [])
      .filter(h => h.skill_rating && (!limite || h.fetched_at < limite) && !inFuoriStagione(h.fetched_at))
      .map(h => ({ valore: h.skill_rating, nome: null, istante: h.fetched_at, ultima: null,
        quando: new Date(h.fetched_at).toLocaleDateString("it-IT", { day: "2-digit", month: "2-digit" }),
        dettaglio: "" })) },
  // ---- Personali
  ...[
    ["golGiocatore",       "Gol in una partita",            " gol",   p => p.goals || 0],
    ["assistGiocatore",    "Assist in una partita",         " assist", p => p.assists || 0],
    ["gaGiocatore",        "Gol + assist in una partita",   "",       p => (p.goals || 0) + (p.assists || 0)],
    ["votoGiocatore",      "Voto più alto in una partita",  "",       p => p.rating || 0],
    ["passaggiGiocatore",  "Passaggi riusciti in una partita", "",    p => p.passes_made || 0],
    ["contrastiGiocatore", "Contrasti vinti in una partita", "",      p => p.tackles_made || 0],
  ].map(([chiave, eti, unita, f]) => ({ chiave, tipo: "personale", eti, unita,
    candidati: P => righeDi(P).map(({ m, p }) => ({ valore: f(p), nome: p.player_name, istante: m.played_at,
      ultima: m.match_id, quando: giornoDellaPartita(m.match_id), dettaglio: controChi(m) })) })),
  { chiave: "golSerataGiocatore", tipo: "personale", eti: "Gol in una serata", unita: " gol",
    candidati: P => {
      const out = [];
      serateDi(P).forEach(({ serata, partite }) => {
        const per = new Map();
        partite.forEach(m => (DATA.matchPlayers[m.match_id] || []).forEach(p => {
          if(!per.has(p.player_name)) per.set(p.player_name, { gol: 0, n: 0, ultima: m });
          const x = per.get(p.player_name); x.gol += p.goals || 0; x.n++; x.ultima = m;
        }));
        per.forEach((x, nome) => out.push({ valore: x.gol, nome, istante: x.ultima.played_at,
          ultima: x.ultima.match_id, quando: serata ? serata.giorno : giornoDellaPartita(x.ultima.match_id),
          dettaglio: `in ${x.n} partite` }));
      });
      return out;
    } },
  // Partite di fila a segno: si contano le partite GIOCATE da lui, in ordine. Una sera di
  // assenza non interrompe la serie, una partita giocata senza segnare si'.
  { chiave: "serieGolGiocatore", tipo: "personale", eti: "Partite di fila a segno", unita: "",
    candidati: P => {
      const per = new Map();
      P.forEach(m => (DATA.matchPlayers[m.match_id] || []).forEach(p => {
        if(!per.has(p.player_name)) per.set(p.player_name, []);
        per.get(p.player_name).push({ ...m, _gol: p.goals || 0 });
      }));
      const out = [];
      per.forEach((lst, nome) => serieDi(lst, x => x._gol > 0, nome).forEach(c => out.push(c)));
      return out;
    } },
];

// I record calcolati su un elenco di partite (in ordine cronologico) e, per lo skill rating,
// sulle istantanee fino a un certo istante.
// true se l'istante cade in un periodo fuori stagione (DATA.fuoriStagione, da roles.json).
function inFuoriStagione(istante){
  const t = Date.parse(istante);
  return (DATA.fuoriStagione || []).some(p => t >= Date.parse(p.dal) && (!p.al || t < Date.parse(p.al)));
}
function calcolaRecord(partite, limite){
  return DEFINIZIONI_RECORD.map(d => {
    const c = d.candidati(partite, limite).filter(x => x.valore > 0)
      .sort((a, b) => String(a.istante).localeCompare(String(b.istante)));
    if(!c.length) return { ...d, vuoto: true };
    const massimo = Math.max(...c.map(x => x.valore));
    const tutti = c.filter(x => x.valore === massimo);
    // Una serie aperta di squadra: quella che arriva all'ultima partita. Per i giocatori non
    // si mostra (sarebbero una per testa).
    const aperta = d.tipo === "squadra" ? c.find(x => x.aperta) : null;
    return { ...d, valore: massimo, primo: tutti[0], pari: tutti.slice(1), aperta: aperta || null };
  });
}

// L'ultima serata, e i record com'erano prima che cominciasse.
const ULTIMA_SERATA = (DATA.serate || [])[0] || null;
const INIZIO_ULTIMA = ULTIMA_SERATA
  ? (ULTIMA_SERATA.matchIds || []).map(id => (PARTITA_PER_ID.get(id) || {}).played_at).filter(Boolean).sort()[0] || null
  : null;
// La serata e' "in corso" se la sua ultima partita e' di meno di tre ore fa, misurate quando
// la pagina si apre (05/11/2026). Non un orario fisso (22-03): si gioca anche prima, e una
// pagina aperta la mattina dopo non deve dire "in corso". Tre ore coprono il buco piu' lungo
// fra due partite della stessa serata piu' il ritardo del giro che le porta qui.
const SERATA_IN_CORSO = (function(){
  if(!ULTIMA_SERATA) return false;
  const ultima = (ULTIMA_SERATA.matchIds || []).map(id => (PARTITA_PER_ID.get(id) || {}).played_at)
    .filter(Boolean).map(t => new Date(t).getTime()).filter(t => !isNaN(t));
  if(!ultima.length) return false;
  const fa = Date.now() - Math.max(...ultima);
  return fa >= 0 && fa < 3 * 3600 * 1000;
})();
const RECORD = calcolaRecord(PARTITE_CRONO, null);
const RECORD_PRIMA = INIZIO_ULTIMA
  ? calcolaRecord(PARTITE_CRONO.filter(m => !(ULTIMA_SERATA.matchIds || []).includes(m.match_id)), INIZIO_ULTIMA)
  : [];

// Che cosa e' successo ai record nell'ultima serata: battuti (il valore e' salito ed e' stato
// fatto ieri sera) o eguagliati (stesso valore, raggiunto ieri sera da qualcun altro).
const NOVITA_RECORD = (function(){
  if(!INIZIO_ULTIMA) return [];
  const prima = new Map(RECORD_PRIMA.map(r => [r.chiave, r]));
  const out = [];
  RECORD.forEach(r => {
    if(r.vuoto) return;
    const p = prima.get(r.chiave);
    const pv = p && !p.vuoto ? p.valore : 0;
    if(r.valore > pv && r.primo.istante >= INIZIO_ULTIMA){
      out.push({ record: r, esito: "battuto", primaValore: pv || null, primaChi: p && !p.vuoto ? p.primo : null });
    } else if(p && !p.vuoto && r.valore === pv){
      const nuovi = r.pari.filter(x => x.istante >= INIZIO_ULTIMA);
      if(nuovi.length) out.push({ record: r, esito: "eguagliato", da: nuovi });
    }
  });
  return out;
})();

// ---- Promozioni e retrocessioni ----
// EA conta le promozioni e le retrocessioni del club. Quale partita le ha portate si ricava da
// DUE informazioni, ognuna presa dove e' affidabile:
//   - QUANTE: il contatore delle partite di EA nella stessa istantanea in cui compare la
//     promozione (di solito una partita in piu' della lettura precedente);
//   - QUALI: le ultime partite giocate PRIMA di quella lettura, per orario.
// Non basta l'orario da solo: EA aggiorna i contatori qualche minuto dopo la partita, e la
// partita che ha portato la prima promozione (22:38) cade prima della lettura precedente
// (22:46). E non basta il conteggio da solo: all'archivio manca una partita rispetto a EA, e
// contando si finisce su partite giocate DOPO la lettura. E' il guasto gia' scritto in
// CLAUDE.md: contatore di EA (pubblicazione) confrontato con l'orario della partita (gioco).
// Verificato evento per evento il 28/10/2026. La DIVISIONE
// ATTUALE invece non si sa: il campo "best_division" che EA manda e' un dato dei playoff (compare
// solo dal 15/10/2026, insieme alle partite di coppa, e va e viene fra 0 e 3). Verificato il
// 28/10/2026 prima di usarlo: ricavarne la divisione sarebbe stato un numero plausibile e falso.
// Quello che si sa davvero e' di quante divisioni si e' saliti rispetto alla partenza.
const EVENTI_DIVISIONE = (function(){
  const h = DATA.history || [];
  const out = [];
  for(let i = 1; i < h.length; i++){
    const a = h[i - 1], b = h[i];
    const dp = (b.promotions || 0) - (a.promotions || 0);
    const dr = (b.relegations || 0) - (a.relegations || 0);
    if(dp <= 0 && dr <= 0) continue;
    const quante = Math.max(1, (b.games_played || 0) - (a.games_played || 0));
    const partite = PARTITE_CRONO.filter(m => m.played_at <= b.fetched_at).slice(-quante);
    const serate = [...new Set(partite.map(m => SERATA_DI_PARTITA.get(m.match_id)).filter(Boolean))];
    const ev = { da: a.fetched_at, a: b.fetched_at, partite, serata: serate.length === 1 ? serate[0] : null,
                 serate, ultima: partite[partite.length - 1] || null };
    for(let k = 0; k < dp; k++) out.push({ ...ev, tipo: "promozione" });
    for(let k = 0; k < dr; k++) out.push({ ...ev, tipo: "retrocessione" });
  }
  return out;
})();
const SALDO_DIVISIONI = EVENTI_DIVISIONE.reduce((t, e) => t + (e.tipo === "promozione" ? 1 : -1), 0);

// ---- Giocatore del mese (05/11/2026) ----
// Istituito da Peppe il 05/11/2026, rivedendo la decisione del 23/08 che aveva tolto i premi.
// Vince il primo dell'Indice di Forza calcolato sulle SOLE partite del mese (stessi pesi e
// scale di sempre, indiceSuPartite), fra chi ha giocato almeno MIN_PRESENZE_MESE partite nel
// mese. Era un terzo delle partite del mese fino al 16/11/2026: Peppe ha preferito un numero
// fisso, che si sa in anticipo e non si sposta mentre il mese va avanti. Una formula diversa (indice + gol/assist + media) e' stata scartata: dentro l'indice
// media e gol/assist ci sono gia', e contati due volte arrivavano oltre l'80% del peso.
// Il mese di una partita e' quello della sua serata: l'una di notte del 1° appartiene al mese
// prima, come in Serate.
const MIN_PRESENZE_MESE = 15;
const NOMI_MESI = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio",
  "agosto", "settembre", "ottobre", "novembre", "dicembre"];
function meseDellaPartita(m){
  const s = SERATA_DI_PARTITA.get(m.match_id);
  if(s && s.chiave && s.giornoInizio){
    let anno = Number(s.chiave.slice(0, 4));
    const mese = Number(s.giornoInizio.slice(3, 5));
    if(mese === 1 && s.chiave.slice(5, 7) === "12") anno++;   // serata cominciata a Capodanno
    return `${anno}-${String(mese).padStart(2, "0")}`;
  }
  // Senza serata: la data della partita a Roma.
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit" })
    .formatToParts(new Date(m.played_at));
  return `${p.find(x => x.type === "year").value}-${p.find(x => x.type === "month").value}`;
}
function giocatoreDelMese(partite){
  const soglia = MIN_PRESENZE_MESE;
  const { formMap } = indiceSuPartite(partite);
  const classifica = [...formMap.values()].filter(x => x.games >= soglia)
    .sort((a, b) => b.score - a.score || b.games - a.games);
  return { partite: partite.length, soglia, classifica };
}
const MESE_ADESSO = (function(){
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit" })
    .formatToParts(new Date(Date.now()));
  return `${p.find(x => x.type === "year").value}-${p.find(x => x.type === "month").value}`;
})();
// Il giorno del mese a Roma, adesso: il vincitore si annuncia in Home solo il giorno 1.
const GIORNO_ADESSO = Number(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome", day: "2-digit" })
  .format(new Date(Date.now())));
const GIOCATORI_DEL_MESE = (function(){
  const per = new Map();
  PARTITE_CRONO.forEach(m => {
    const k = meseDellaPartita(m);
    if(!per.has(k)) per.set(k, []);
    per.get(k).push(m);
  });
  return [...per.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([mese, lista]) => ({
    mese, nome: NOMI_MESI[Number(mese.slice(5, 7)) - 1] + " " + mese.slice(0, 4),
    inCorso: mese === MESE_ADESSO, ...giocatoreDelMese(lista),
  }));
})();

// ---- La carriera nel club, titolo per titolo e in totale (29/10/2026) ----
// Le cifre di ogni titolo arrivano dal generatore (DATA.carriera), gia' pulite. Qui si fa il
// totale: i conteggi si sommano, ma una media voto o una percentuale no. La media si pesa
// sulle partite; le percentuali si rifanno dai riusciti e dai tentati, che EA non da' e si
// stimano da riusciti e percentuale come per l'Indice di Forza.
const TITOLI_CARRIERA = (DATA.carriera && DATA.carriera.titoli) || [];
const CARRIERA = (DATA.carriera && DATA.carriera.giocatori) || {};
function totaleCarriera(perTitolo){
  const righe = Object.values(perTitolo || {});
  if(!righe.length) return null;
  const somma = k => righe.reduce((t, r) => t + (r[k] || 0), 0);
  const pg = somma("games_played");
  const stima = (fatti, perc) => (perc > 0 ? (fatti || 0) / (perc / 100) : 0);
  const pesata = k => (pg ? righe.reduce((t, r) => t + (r[k] || 0) * (r.games_played || 0), 0) / pg : 0);
  const tentPass = righe.reduce((t, r) => t + stima(r.passes_made, r.pass_success_rate), 0);
  const tentContr = righe.reduce((t, r) => t + stima(r.tackles_made, r.tackle_success_rate), 0);
  const tiri = righe.reduce((t, r) => t + stima(r.goals, r.shot_success_rate), 0);
  return {
    games_played: pg, goals: somma("goals"), assists: somma("assists"),
    man_of_the_match: somma("man_of_the_match"), red_cards: somma("red_cards"),
    clean_sheets_def: somma("clean_sheets_def"),
    rating_ave: pesata("rating_ave"), win_rate: pesata("win_rate"),
    passes_made: somma("passes_made"), tackles_made: somma("tackles_made"),
    pass_success_rate: tentPass ? somma("passes_made") / tentPass * 100 : 0,
    tackle_success_rate: tentContr ? somma("tackles_made") / tentContr * 100 : 0,
    shot_success_rate: tiri ? somma("goals") / tiri * 100 : 0,
  };
}

// Il nome si clicca solo se su QUESTA pagina la scheda si puo' aprire: nell'archivio di FC 26
// chi ha giocato solo FC 27 non ha ne' rosa ne' partite, e un nome cliccabile che non apre
// niente e' il difetto gia' visto il 25/08/2026 (README, "La scheda si apre anche per chi non
// e' ancora in rosa").
function schedaApribile(nome){
  return (DATA.roster || []).some(r => r.player_name === nome) ||
    Object.values(DATA.matchPlayers || {}).some(righe => (righe || []).some(p => p.player_name === nome));
}
function righeCarriera(nome, conNome){
  const per = CARRIERA[nome] || {};
  const tot = totaleCarriera(per);
  if(!tot) return "";
  const cella = (r, eti, cls, dataNome) => `<tr class="${cls}" data-carriera="${dataNome}|${eti}">
      ${conNome ? `<td data-label="Giocatore">${cls !== "carriera-totale" ? ""
          : schedaApribile(nome) ? `<span class="player-link" data-player="${nome}">${nome}</span>`
          : `<span title="Non ha giocato in questo titolo: la sua scheda è nella pagina del titolo in cui ha giocato">${nome}</span>`}</td>` : ""}
      <td data-label="Titolo">${eti}</td>
      <td data-label="PG">${r.games_played}</td>
      <td data-label="Gol">${r.goals}</td>
      <td data-label="Assist">${r.assists}</td>
      <td data-label="G+A/partita">${r.games_played ? ((r.goals + r.assists) / r.games_played).toFixed(2) : "—"}</td>
      <td data-label="Media">${(r.rating_ave || 0).toFixed(2)}</td>
      <td data-label="MOTM">${r.man_of_the_match}</td>
      <td data-label="% vittorie">${Math.round(r.win_rate || 0)}%</td>
    </tr>`;
  return cella(tot, "Totale", "carriera-totale", nome) +
    TITOLI_CARRIERA.filter(t => per[t]).map(t => cella(per[t], t, "carriera-titolo", nome)).join("");
}
// ---- I traguardi storici del club (07/11/2026) ----
// Il primo: la Divisione 1, raggiunta per la prima volta nella storia del club il 07/11/2026.
// Il traguardo e i suoi eroi sono scritti a mano in traguardi.json (congelati) e stanno nei
// Record, sotto "Traguardi". Il risultato della decisiva la pagina lo prende dalle partite.
const TRAGUARDI = (DATA.traguardi || []).map(t => {
  const partite = (t.partite || []).map(id => PARTITA_PER_ID.get(id)).filter(Boolean);
  return { ...t, eroi: t.eroi || [],
    decisivaDati: PARTITA_PER_ID.get(t.decisiva) || partite[partite.length - 1] || null };
});
function dataTraguardo(t){
  const [a, m, g] = String(t.data || "").split("-");
  return g ? `${g}/${m}/${a}` : "";
}

// ---- Cards ----
(function renderCards(){
  const l = DATA.latest || {};
  const gp = l.games_played || 0;
  const wins = l.wins || 0;
  const winPct = gp ? Math.round((wins/gp)*100) : 0;
  const cards = [
    ["Partite giocate", gp, ""],
    ["Bilancio", `${l.wins ?? 0}V ${l.ties ?? 0}P ${l.losses ?? 0}S`, ""],
    // Il colore in questa riga di schede e' riservato ai numeri col segno: un 45% rosso
    // diceva "male" senza un metro, e sopra il 50 diventava verde per una partita.
    ["Win rate", winPct + "%", ""],
    ["Gol fatti/subiti", `${l.goals ?? 0} / ${l.goals_against ?? 0}`, ""],
    ["Promozioni / retrocessioni", `${l.promotions ?? 0} / ${l.relegations ?? 0}`, ""],
    ["Serie in corso", (serieInCorso(PARTITE_CRONO) || { testo: "—" }).testo, "", "serie"],
    ["Partite playoff", l.games_played_playoff ?? 0, ""],
  ];
  const el = document.getElementById("cards");
  el.innerHTML = cards.map(([label, value, cls, chiave]) =>
    `<div class="card"${chiave ? ` data-card="${chiave}"` : ""}><div class="label">${label}</div><div class="value ${cls}">${value}</div></div>`
  ).join("");
})();

// ---- Form strip ----
(function renderFormStrip(){
  const el = document.getElementById("formStrip");
  // Solo le ultime ULTIME_FORMA partite (05/11/2026): con tutto lo storico erano sei righe di
  // barrette in cui l'ultima serata non si distingueva. Lo storico intero sta in Partite.
  const matches = PARTITE_CRONO.slice(-ULTIME_FORMA);
  if(matches.length === 0){
    el.innerHTML = '<span class="empty">Nessuna partita nel database ancora.</span>';
    return;
  }
  const esito = m => m.win ? "W" : (m.tie ? "T" : "L");
  const chips = matches.map((m, i) =>
    `<button type="button" class="forma-pill ${esito(m)}" data-i="${i}" aria-label="${fmtDate(m.played_at)}: ${controChi(m)}">${m.goals_for}-${m.goals_against}</button>`
  ).join("");
  const v = matches.filter(m => m.win).length, p = matches.filter(m => m.tie).length, s = matches.filter(m => m.loss).length;
  el.innerHTML = `<div class="forma-griglia">${chips}</div>` +
    `<div class="forma-dettaglio" id="formaDettaglio" aria-live="polite"></div>` +
    `<div class="form-chip-info">Ultime ${matches.length} partite, dalla più vecchia alla più recente: ` +
    `<strong data-forma="bilancio">${v}V ${p}P ${s}S</strong>. Tocca una partita per vederla. Lo storico completo è in <a href="#partite">Partite</a>.</div>`;
  const dett = document.getElementById("formaDettaglio");
  const mostra = (i) => {
    const m = matches[i];
    el.querySelectorAll(".forma-pill").forEach(b => b.classList.toggle("sel", Number(b.dataset.i) === i));
    const s = SERATA_DI_PARTITA.get(m.match_id);
    dett.innerHTML = `<span class="forma-esito ${esito(m)}">${m.win ? "Vinta" : (m.tie ? "Pareggiata" : "Persa")}</span> ` +
      `<strong>${m.goals_for}-${m.goals_against}</strong> contro <strong>${m.opponent_name || "?"}</strong>` +
      ` <span class="muted">· ${fmtDate(m.played_at)}${s ? ` · serata del ${s.giorno}` : ""}</span>`;
  };
  el.querySelectorAll(".forma-pill").forEach(b => b.addEventListener("click", () => mostra(Number(b.dataset.i))));
  mostra(matches.length - 1);
})();

// ---- Disegnare quando serve, non tutto all'apertura (27/10/2026) ----
//
// Misurato in Chrome il 27/10/2026: lo script della pagina durava ~0,36 s, e il 60% erano
// due grafici - l'andamento in home (~125 ms) e la distribuzione dei risultati in Riepilogo
// (~100 ms) - piu' la scheda da condividere (~35 ms). Tutti disegnati all'apertura, anche
// quando la pagina scelta era un'altra, prima che lo schermo mostrasse qualunque cosa. Su un
// telefono, 4-5 volte piu' lento, voleva dire 1,5-2 secondi di schermo vuoto.
//
// Ora questi pezzi si registrano qui con la pagina in cui stanno, e partono la prima volta
// che quella pagina si apre, DOPO che il browser ha disegnato la schermata: la parte alta
// di home compare senza aspettarli, e Riepilogo disegna il suo grafico solo se lo si apre.
// Le altre sezioni costano pochi millisecondi l'una e restano come prima.
const IN_ATTESA = {};
function disegnaQuando(pagina, fn){
  (IN_ATTESA[pagina] = IN_ATTESA[pagina] || []).push(fn);
}
function eseguiInAttesa(pagina){
  const lista = IN_ATTESA[pagina];
  if(!lista || lista.length === 0) return;
  IN_ATTESA[pagina] = [];
  // Un fotogramma, poi un giro dell'event loop: il primo lascia disegnare la schermata,
  // il secondo fa partire il lavoro subito dopo. Un errore in un pezzo non ferma gli altri.
  requestAnimationFrame(() => setTimeout(() => lista.forEach(fn => {
    try { fn(); } catch(e){ console.error(fn.name, e); }
  }), 0));
}

// ---- History chart ----
// I punti dello storico non sono equidistanti: ne viene salvato uno solo quando i dati
// cambiano davvero, quindi una notte di gioco produce un punto ogni venti minuti e una
// settimana di pausa nessuno. Su un asse temporale lineare le serate schiacciavano tutto
// il resto; le etichette restano percio' categoriche, un punto per rilevazione, e il
// filtro serve proprio a scegliere quanta storia guardare insieme.
disegnaQuando("home", function renderHistoryChart(){
  const ctx = document.getElementById("chartHistory");
  const barraEl = document.getElementById("historyRange");
  const riepilogoEl = document.getElementById("historyRiepilogo");
  const hist = DATA.history || [];
  if(hist.length === 0){
    ctx.parentElement.innerHTML = '<div class="empty">Ancora nessuno storico: servono più aggiornamenti nel tempo per vedere il grafico.</div>';
    if(barraEl) barraEl.remove();
    return;
  }

  const PERIODI = [
    { id: "24h",  label: "24 ore",     ore: 24 },
    { id: "7g",   label: "7 giorni",   ore: 24 * 7 },
    { id: "30g",  label: "30 giorni",  ore: 24 * 30 },
    { id: "tutto",label: "Tutto",      ore: null },
  ];

  const ora = Date.now();
  const conTempo = hist.map(h => ({ ...h, t: new Date(h.fetched_at).getTime() }))
                       .filter(h => !isNaN(h.t));

  function puntiDi(periodo){
    if(periodo.ore === null) return conTempo;
    const da = ora - periodo.ore * 3600 * 1000;
    return conTempo.filter(h => h.t >= da);
  }

  // Le serate da segnare sul grafico, come indici dei punti mostrati: la fascia va dall'ultima
  // rilevazione PRIMA della serata (il punteggio di partenza) all'ultima entro un'ora dalla
  // fine (EA aggiorna i contatori qualche minuto dopo la partita, e il giro passa ogni venti
  // minuti). Una serata senza rilevazioni dentro quella finestra non si segna.
  function fasceSerate(punti){
    return (DATA.serate || []).map(s => {
      const orari = (s.matchIds || []).map(id => (PARTITA_PER_ID.get(id) || {}).played_at)
        .filter(Boolean).map(t => new Date(t).getTime()).filter(t => !isNaN(t)).sort((a, b) => a - b);
      if(!orari.length) return null;
      const inizio = orari[0], fine = orari[orari.length - 1] + 3600 * 1000;
      let da = -1, a = -1;
      punti.forEach((p, i) => { if(p.t < inizio) da = i; else if(p.t <= fine) a = i; });
      if(a < 0) return null;
      if(da < 0) da = Math.max(0, punti.findIndex(p => p.t >= inizio) - 1);
      if(a <= da) return null;
      const P = (s.matchIds || []).map(id => PARTITA_PER_ID.get(id)).filter(Boolean);
      const v = P.filter(m => m.win).length, pa = P.filter(m => m.tie).length, pe = P.filter(m => m.loss).length;
      const d = punti[a].skill_rating - punti[da].skill_rating;
      return { da, a, delta: d,
        testo: `Serata del ${s.giorno}: ${v}V ${pa}P ${pe}S, ${d > 0 ? "+" : ""}${d} punti` };
    }).filter(Boolean);
  }

  // Un periodo con meno di due punti non disegna una linea: il bottone resta visibile ma
  // spento, cosi' si capisce che quel periodo esiste e semplicemente non ha ancora dati,
  // invece di sembrare un grafico rotto.
  const disponibili = PERIODI.filter(p => puntiDi(p).length >= 2);
  let scelto = disponibili.find(p => p.id === "30g") || disponibili[disponibili.length - 1]
            || PERIODI[PERIODI.length - 1];

  let grafico = null;

  function disegna(){
    const punti = puntiDi(scelto);
    const fasce = fasceSerate(punti);
    const fasciaDi = (i) => fasce.find(f => i > f.da && i <= f.a) || null;
    if(grafico) grafico.destroy();
    grafico = new Chart(ctx, {
      type: "line",
      plugins: [{
        // Le serate come fasce dietro la linea (05/11/2026), verdi se hanno fatto salire il
        // punteggio e rosse se l'hanno fatto scendere. Lo storico salva un punto solo quando i
        // dati cambiano, cioe' quasi solo durante le serate: una fascia di un colore solo
        // copriva tutto il grafico. Fra una serata e l'altra resta un pixel di stacco.
        id: "fasceSerate",
        beforeDatasetsDraw(chart){
          const { ctx: c, chartArea: a, scales: { x } } = chart;
          if(!a) return;
          const su = cssVar("--win", "#33c17a"), giu = cssVar("--loss", "#e5566d");
          c.save();
          c.globalAlpha = .13;
          fasce.forEach(f => {
            if(f.delta === 0) return;
            const x0 = Math.max(a.left, x.getPixelForValue(f.da) + 1), x1 = Math.min(a.right, x.getPixelForValue(f.a));
            c.fillStyle = f.delta > 0 ? su : giu;
            c.fillRect(x0, a.top, Math.max(2, x1 - x0), a.bottom - a.top);
          });
          c.restore();
        },
      }],
      data: {
        labels: punti.map(h => fmtDate(h.fetched_at)),   // intera: la legge il tooltip
        datasets: [{
          label: "Skill rating",
          data: punti.map(h => h.skill_rating),
          // Linea piatta nel colore d'accento, con una sfumatura leggera sotto (restyling
          // grafite del 04/11/2026): Chart.js chiama questa funzione ad ogni disegno e
          // chartArea non esiste ancora al primissimo giro di layout, quindi c'e' un ripiego.
          borderColor: cssVar("--accent", "#6ea2ff"),
          borderWidth: 2,
          backgroundColor: (context) => {
            const { ctx, chartArea } = context.chart;
            const rgb = cssVar("--accent-rgb", "110,162,255");
            if(!chartArea) return `rgba(${rgb},.12)`;
            const g = ctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
            g.addColorStop(0, `rgba(${rgb},.22)`);
            g.addColorStop(1, `rgba(${rgb},0)`);
            return g;
          },
          tension: 0.25,
          fill: true,
          pointRadius: punti.length > 40 ? 0 : 3,
          pointBackgroundColor: cssVar("--accent", "#6ea2ff"),
          pointBorderWidth: 0,
        }]
      },
      options: {
        responsive: true,
        aspectRatio: window.innerWidth < 700 ? 1.45 : 2.7,
        plugins: { legend: { display: false },
          tooltip: { callbacks: { footer: (voci) => {
            const f = voci.length ? fasciaDi(voci[0].dataIndex) : null;
            return f ? f.testo : "";
          } } } },
        scales: {
          // Sull'asse una data corta (giorno e mese); quella intera, con l'ora, resta nel tooltip.
          x: { ticks: { color: cssVar("--muted", "#8f9aae"), maxRotation: 0, autoSkipPadding: 16, maxTicksLimit: window.innerWidth < 700 ? 4 : 8,
                        callback: (v) => { const p = punti[v]; return p ? new Date(p.fetched_at).toLocaleDateString("it-IT", { day: "numeric", month: "short", timeZone: "Europe/Rome" }) : ""; } }, grid: { display: false }, border: { color: cssVar("--border", "#222a37") } },
          y: { ticks: { color: cssVar("--muted", "#8f9aae"), maxTicksLimit: 5 }, grid: { color: cssVar("--border", "#222a37") }, border: { display: false } },
        }
      }
    });

    const valori = punti.map(h => h.skill_rating).filter(v => v != null);
    if(valori.length === 0){ riepilogoEl.textContent = ""; return; }
    const primo = valori[0], ultimo = valori[valori.length - 1];
    const delta = ultimo - primo;
    const segno = delta > 0 ? "+" : "";
    const colore = delta > 0 ? "var(--ok,#4ade80)" : (delta < 0 ? "var(--loss)" : "var(--muted)");
    // Il numero grande e' l'ultima rilevazione del periodo; la variazione e' quella
    // stessa differenza (ultimo - primo) che il riepilogo qui sotto descrive a parole.
    const heroV = document.getElementById("heroRating");
    const heroD = document.getElementById("heroDelta");
    if(heroV) heroV.textContent = ultimo;
    if(heroD){
      heroD.textContent = `${segno}${delta} nel periodo`;
      heroD.className = "chip " + (delta > 0 ? "up" : (delta < 0 ? "dn" : ""));
    }
    riepilogoEl.innerHTML =
      `Nel periodo selezionato: da <strong style="color:var(--text);">${primo}</strong> a ` +
      `<strong style="color:var(--text);">${ultimo}</strong>, ` +
      `<strong style="color:${colore};">${segno}${delta}</strong>. ` +
      `Minimo ${Math.min(...valori)}, massimo ${Math.max(...valori)}, su ${valori.length} rilevazioni.`;
  }

  function disegnaBarra(){
    barraEl.innerHTML = PERIODI.map(p => {
      const attivo = p.id === scelto.id;
      const vuoto = !disponibili.some(d => d.id === p.id);
      return `<span class="filter-btn ${attivo ? "active" : ""}" data-id="${p.id}" role="button" tabindex="0"
                    ${vuoto ? 'style="opacity:.35; cursor:default;"' : ""}
                    title="${vuoto ? "Non ci sono ancora abbastanza rilevazioni in questo periodo" : ""}">${p.label}</span>`;
    }).join("");
    barraEl.querySelectorAll(".filter-btn").forEach(b => {
      b.addEventListener("click", () => {
        const p = PERIODI.find(x => x.id === b.dataset.id);
        if(!p || !disponibili.some(d => d.id === p.id)) return;
        scelto = p;
        disegnaBarra();
        disegna();
      });
    });
  }

  disegnaBarra();
  disegna();
});

// ---- Finishes per division chart ----
(function renderFinishesChart(){
  const ctx = document.getElementById("chartFinishes");
  const l = DATA.latest || {};
  const labels = ["Div 1","Div 2","Div 3","Div 4","Div 5","Div 6"];
  const values = [
    l.finishes_div1_group1, l.finishes_div2_group1, l.finishes_div3_group1,
    l.finishes_div4_group1, l.finishes_div5_group1, l.finishes_div6_group1,
  ].map(v => v || 0);
  if(values.every(v => v === 0)){
    // La sezione va presa PRIMA di sostituire il contenuto: dopo, il canvas non e' piu' nel DOM
    // e closest() non trova niente (visto sulla pagina pubblicata il 04/11/2026).
    const sezione = ctx.closest("section");
    ctx.parentElement.innerHTML = '<div class="empty">Nessun piazzamento registrato ancora per questo club.</div>';
    sezione?.classList.add("senza-piazzamenti");
    return;
  }
  new Chart(ctx, {
    type: "bar",
    data: {
      labels,
      datasets: [{ label: "Primi posti", data: values, backgroundColor: cssVar("--accent", "#6ea2ff"), borderRadius: 4 }]
    },
    options: {
      responsive: true,
      plugins: { legend: { display: false } },
      scales: {
        x: { ticks: { color: cssVar("--muted", "#9a9a95") }, grid: { display: false } },
        y: { ticks: { color: cssVar("--muted", "#9a9a95"), precision: 0 }, grid: { color: cssVar("--border", "#35353a") } },
      }
    }
  });
})();

function sparkline(trend){
  if(!trend || trend.length === 0) return "-";
  const max = Math.max(...trend, 1);
  return `<div class="sparkline">${trend.map(v =>
    `<div class="bar ${v===0?"zero":""}" style="height:${Math.max(2, Math.round((v/max)*20))}px" title="${v} gol"></div>`
  ).join("")}</div>`;
}

// ---- Definizione di tutte le statistiche disponibili (usata da Premi e da Classifiche) ----
const MIN_GAMES_RATE = LEADERBOARD_MIN_GAMES;
const STAT_DEFS = [
  { key: "goals", label: "Gol fatti", icon: "⚽", unit: "gol", minGames: 0, awardTitle: "Capocannoniere" },
  { key: "assists", label: "Assist fatti", icon: "🎯", unit: "assist", minGames: 0, awardTitle: "Miglior assistman" },
  { key: "goals_plus_assists", label: "Gol + assist", icon: "🔥", unit: "g+a", minGames: 0, awardTitle: "Miglior contributo offensivo", compute: r => r.goals + r.assists },
  { key: "contribution_pg", label: "Gol+assist a partita", icon: "🎒", unit: "a partita", minGames: MIN_GAMES_RATE, awardTitle: "Il carry della squadra", compute: r => r.games_played ? (r.goals + r.assists) / r.games_played : 0, decimals: 2 },
  { key: "games_played", label: "Presenze", icon: "🧤", unit: "partite", minGames: 0, awardTitle: "Più presenze" },
  { key: "win_rate", label: "% Vittorie", icon: "🏆", unit: "%", minGames: MIN_GAMES_RATE, awardTitle: "Miglior % vittorie" },
  { key: "rating_ave", label: "Media voto", icon: "⭐", unit: "", minGames: MIN_GAMES_RATE, awardTitle: "Media voto migliore", decimals: 2 },
  { key: "man_of_the_match", label: "Uomo delle partite (MOTM)", icon: "🏅", unit: "MOTM", minGames: 0, awardTitle: "Uomo delle partite" },
  { key: "red_cards", label: "Cartellini rossi", icon: "🟥", unit: "rossi", minGames: 0, awardTitle: "Re dei cartellini" },
  { key: "pass_success_rate", label: "% Passaggi riusciti", icon: "📡", unit: "%", minGames: MIN_GAMES_RATE, awardTitle: "Miglior % passaggi" },
  { key: "passes_made", label: "Passaggi totali", icon: "🔁", unit: "passaggi", minGames: 0, awardTitle: "Più passaggi effettuati" },
  { key: "pass_attempts_pg", label: "Passaggi tentati a partita", icon: "📨", unit: "a partita", minGames: 0, compute: passaggiTentatiAPartita, decimals: 1 },
  { key: "tackle_success_rate", label: "% Contrasti vinti", icon: "🛡️", unit: "%", minGames: MIN_GAMES_RATE, awardTitle: "Miglior % contrasti" },
  { key: "tackles_made", label: "Contrasti totali", icon: "⚔️", unit: "contrasti", minGames: 0, awardTitle: "Più contrasti vinti" },
  { key: "shot_success_rate", label: "% Precisione tiro", icon: "🎯", unit: "%", minGames: MIN_GAMES_RATE, awardTitle: "Miglior % precisione tiro" },
  { key: "clean_sheets_def", label: "Clean sheet (difensore)", icon: "🧱", unit: "clean sheet", minGames: 0, awardTitle: "Miglior muro difensivo" },
];
function statValue(def, r){
  return def.compute ? def.compute(r) : (r[def.key] ?? 0);
}
function fmtStatValue(def, v){
  if(def.decimals != null) return v.toFixed(def.decimals);
  return Math.round(v * 100) / 100;
}

// I premi della rosa e le stats divertenti sono stati rimossi il 23/08/2026: erano
// intrattenimento, e il progetto ha preso la direzione opposta - descrivere come si
// gioca invece di premiare chi sta davanti. Le sezioni analitiche che le sostituiscono
// sono "Vittorie e sconfitte" e "Scheda osservatore".

// ---- La tabella dei giocatori: rosa e classifiche nello stesso posto ----
//
// UNIFICATA IL 01/09/2026. Prima erano due sezioni distinte che guardavano gli stessi dati:
// "Rosa" mostrava dieci colonne insieme, "Classifiche complete" mostrava UNA statistica alla
// volta scelta da un menu, ordinata, con la posizione a fianco. Due schermate, due modi di
// scegliere, un solo insieme di numeri sotto.
//
// Adesso e' una tabella sola: ordinabile per qualunque colonna (che e' cio' che faceva il
// menu delle classifiche) e con una colonna # che mostra la posizione nell'ordinamento
// scelto (che e' cio' che le classifiche aggiungevano). Le statistiche che stavano solo di
// la' - passaggi, contrasti, tiro, clean sheet, gol+assist - si aggiungono come colonne
// quando servono, invece di occupare spazio sempre.
//
// Niente e' andato perso, incluse le soglie: le classifiche escludevano dalle percentuali
// chi aveva poche partite (MIN_GAMES_RATE), ma quella soglia coincide con il minimo per
// entrare in rosa, quindi qui la rispettano gia' tutti.
// Quattro statistiche sempre a schermo - presenze, gol, assist, media - e tutto il resto a
// portata di un clic. Scelta del club il 01/09/2026, dopo aver visto la tabella piena:
// undici colonne sempre accese fanno leggere peggio le quattro che si guardano davvero.
// % vittorie, MOTM e cartellini sono passati fra le colonne da aggiungere; OVR e i clean
// sheet del portiere sono spariti del tutto (l'OVR non dice niente sul rendimento, e in
// porta non ci va nessuno). Restano nella scheda del giocatore, dove hanno senso.
const COLONNE_BASE = ["player_name","gruppo","games_played","goals","assists","rating_ave"];
const COLONNE_EXTRA = STAT_DEFS
  .filter(d => !COLONNE_BASE.includes(d.key))
  .map(d => ({ key: d.key, label: d.label, icon: d.icon, def: d }));

// ---- Telefono: Giocatori e Carriera come elenco, non come tabella (18/11/2026) ----
//
// Sotto i 700px ogni riga della tabella mostra solo due celle in piu', scritte apposta:
// rango, nome, ruolo e presenze a sinistra, e a destra IN GRANDE il numero su cui si sta
// ordinando. Al tocco la riga si apre con le altre statistiche e il link alla scheda. Le
// celle della tabella restano nel DOM (nascoste dal CSS): il computer non cambia, e i test
// che leggono le colonne continuano a leggere le stesse celle.
//
// Sul telefono le due file "Ordina per" e "Aggiungi colonne" diventano un pulsante solo
// che apre un pannello dal basso: la statistica scelta e' insieme l'ordinamento e il numero
// grande. Aggiungere colonne a uno schermo largo 375px non ha senso: era quello che faceva
// crescere ogni scheda fino a riempire lo schermo (vedi README, «Giocatori sul telefono»).
const ETICHETTA_BREVE = {
  games_played: "PG", goals: "Gol", assists: "Assist", rating_ave: "Media",
  goals_plus_assists: "G+A", contribution_pg: "G+A/partita", win_rate: "% vittorie",
  man_of_the_match: "MOTM", red_cards: "Rossi", pass_success_rate: "% passaggi",
  passes_made: "Passaggi", pass_attempts_pg: "Passaggi/partita",
  tackle_success_rate: "% contrasti", tackles_made: "Contrasti", shot_success_rate: "% tiro",
  clean_sheets_def: "Clean sheet",
};
const GRUPPI_STAT = [
  ["Generale", ["games_played", "rating_ave", "win_rate", "man_of_the_match"]],
  ["Attacco", ["goals", "assists", "goals_plus_assists", "contribution_pg", "shot_success_rate"]],
  ["Passaggi", ["pass_success_rate", "passes_made", "pass_attempts_pg"]],
  ["Difesa", ["tackle_success_rate", "tackles_made", "clean_sheets_def", "red_cards"]],
];
// Cosa si vede aprendo una riga: le prime nove, saltando la statistica gia' in grande, cosi'
// la griglia da tre e' sempre piena.
const DETTAGLIO_TEL = ["games_played", "goals", "assists", "rating_ave",
  "goals_plus_assists", "contribution_pg", "win_rate", "man_of_the_match",
  "pass_success_rate", "tackle_success_rate"];

function sulTelefono(){
  return !!(window.matchMedia && window.matchMedia("(max-width:700px)").matches);
}
// defs: chiave -> definizione di STAT_DEFS (la Carriera ne sostituisce una).
function valoreTel(defs, key, r){
  const def = defs[key];
  if(!def) return String(r[key] ?? "-");
  return fmtStatValue(def, statValue(def, r)) + (def.unit === "%" ? "%" : "");
}
function chiaveTel(key){ return ETICHETTA_BREVE[key] ? key : "goals"; }
function celleTelefono(r, i, sortKey, defs, opz){
  const k = chiaveTel(sortKey);
  const tessere = DETTAGLIO_TEL.filter(x => x !== k).slice(0, 9).map(x =>
    `<div class="tel-tessera"><span>${ETICHETTA_BREVE[x]}</span><b>${valoreTel(defs, x, r)}</b></div>`).join("");
  return `<td class="tel-riga"><span class="tel-rango">${i + 1}</span>`
    + `<span class="tel-chi"><span class="pname">${r.player_name}</span>`
    + `<span class="tel-sotto">${gruppoBadge(r.gruppo, opz.daAssegnare)}<span class="tel-pg">${r.games_played} PG</span></span></span>`
    + `<span class="tel-valore" data-stat="${k}"><b>${valoreTel(defs, k, r)}</b><span>${ETICHETTA_BREVE[k]}</span></span>`
    + `<span class="tel-freccia" aria-hidden="true"></span></td>`
    + `<td class="tel-dettaglio"><div class="tel-tessere">${tessere}</div>`
    + (opz.forma ? `<div class="tel-forma"><span>Forma</span>${opz.forma}</div>` : "")
    + (opz.apribile ? `<button type="button" class="player-link tel-scheda" data-player="${r.player_name}">Apri scheda completa</button>` : "")
    + `</td>`;
}
function etichettaScelta(sort){
  const base = ETICHETTA_BREVE[sort.key] || (sort.key === "player_name" ? "Nome" : "Ruolo");
  return `${base} ${sort.dir === -1 ? "↓" : "↑"}`;
}
// Il pannello dal basso, uno solo per tutta la pagina: chi lo apre passa la statistica
// attuale e cosa fare con quella scelta.
let sceltaStatCallback = null;
function apriSceltaStat(attuale, onScegli){
  let sheet = document.getElementById("statSheet");
  if(!sheet){
    document.body.insertAdjacentHTML("beforeend", `<div id="statSheet" class="stat-sheet" hidden>
      <div class="stat-sheet-pannello" role="dialog" aria-modal="true" aria-label="Scegli la statistica">
        <div class="stat-sheet-maniglia" aria-hidden="true"></div>
        <div class="stat-sheet-testa">Ordina per <span>tocca di nuovo per invertire</span></div>
        ${GRUPPI_STAT.map(([nome, chiavi]) => `<div class="stat-sheet-gruppo">${nome}</div>
          <div class="stat-sheet-scelte">${chiavi.map(k =>
            `<button type="button" class="filter-btn" data-stat="${k}">${ETICHETTA_BREVE[k]}</button>`).join("")}</div>`).join("")}
      </div></div>`);
    sheet = document.getElementById("statSheet");
    sheet.addEventListener("click", e => {
      const b = e.target.closest("[data-stat]");
      if(b){ const cb = sceltaStatCallback; chiudiSceltaStat(); if(cb) cb(b.dataset.stat); return; }
      if(e.target === sheet) chiudiSceltaStat();
    });
    document.addEventListener("keydown", e => { if(e.key === "Escape") chiudiSceltaStat(); });
  }
  sceltaStatCallback = onScegli;
  sheet.querySelectorAll("[data-stat]").forEach(b => b.classList.toggle("active", b.dataset.stat === attuale));
  sheet.hidden = false;
  document.body.classList.add("sheet-aperto");
}
function chiudiSceltaStat(){
  const sheet = document.getElementById("statSheet");
  if(!sheet || sheet.hidden) return;
  sheet.hidden = true;
  sceltaStatCallback = null;
  document.body.classList.remove("sheet-aperto");
}
// Tocco su una riga: si apre o si chiude. Solo sul telefono: sul computer la riga
// mostra gia' tutto, e il nome apre la scheda come sempre.
function collegaRigheTelefono(tbody){
  if(!tbody) return;
  tbody.addEventListener("click", e => {
    if(!sulTelefono() || e.target.closest(".tel-scheda, .tel-tec, .tec-apri")) return;
    const tr = e.target.closest("tr");
    if(tr && tr.querySelector(".tel-riga")) tr.classList.toggle("aperta");
  });
}

// Indice di Forza sul telefono (18/11/2026): stessa riga di Giocatori - posizione, nome, una
// riga sotto, il numero a destra - e al tocco le tessere. Il link della tecnica non ha un
// riquadro suo: apre quello della colonna, che test_tecnica.js controlla gia'.
function celleForza(o){
  return `<td class="tel-riga"><span class="tel-rango">${o.rango}</span>`
    + `<span class="tel-chi"><span class="pname">${o.nome}</span><span class="tel-sotto">${o.sotto}</span></span>`
    + `<span class="tel-valore"><b>${o.valore}</b>${o.piccolo ? `<span>${o.piccolo}</span>` : ""}</span>`
    + `<span class="tel-freccia" aria-hidden="true"></span></td>`
    + `<td class="tel-dettaglio"><div class="tel-tessere">${o.tessere.map(([e, v]) =>
        `<div class="tel-tessera"><span>${e}</span><b>${v}</b></div>`).join("")}</div>`
    + `<button type="button" class="tel-tec" data-tec="${o.tec}">Come si compone la Tecnica</button>`
    + `<button type="button" class="player-link tel-scheda" data-player="${o.nome}">Apri scheda completa</button></td>`;
}
let rosterSort = { key: "goals", dir: -1 };
const colonneAttive = new Set();
const DEFS_ROSA = Object.fromEntries(STAT_DEFS.map(d => [d.key, d]));

function renderRoster(){
  const filterVal = document.getElementById("rosterFilter").value.toLowerCase();
  let rows = (DATA.roster || []).filter(r =>
    (r.player_name||"").toLowerCase().includes(filterVal) ||
    (r.pro_name||"").toLowerCase().includes(filterVal)
  );
  const extra = COLONNE_EXTRA.filter(c => colonneAttive.has(c.key));
  const valore = (r, key) => {
    const c = COLONNE_EXTRA.find(x => x.key === key);
    return c ? statValue(c.def, r) : r[key];
  };
  rows.sort((a,b) => {
    const av = valore(a, rosterSort.key), bv = valore(b, rosterSort.key);
    if (typeof av === "string") return av.localeCompare(bv) * rosterSort.dir;
    return ((av||0) - (bv||0)) * rosterSort.dir;
  });

  // Le intestazioni si ridisegnano perche' le colonne aggiunte compaiono e spariscono.
  const testa = document.getElementById("rosterHead");
  const fisse = [...testa.querySelectorAll("th")].filter(th => !th.dataset.extra);
  const forma = fisse.pop();   // "Forma" resta sempre l'ultima colonna
  testa.innerHTML = fisse.map(th => th.outerHTML).join("") +
    extra.map(c => `<th data-key="${c.key}" data-extra="1">${c.label}</th>`).join("") +
    forma.outerHTML;
  testa.querySelectorAll("th").forEach(th => {
    th.classList.toggle("ordinata", th.dataset.key === rosterSort.key);
    if(th.dataset.key === rosterSort.key)
      th.dataset.verso = rosterSort.dir === -1 ? "giu" : "su";
    else delete th.dataset.verso;
  });

  const tbody = document.querySelector("#rosterTable tbody");
  if(rows.length === 0){
    tbody.innerHTML = `<tr><td colspan="${8 + extra.length}" class="empty">Nessun giocatore trovato</td></tr>`;
    return;
  }
  tbody.innerHTML = rows.map((r, i) => `
    <tr>
      <td data-label="#" class="col-rango">${i + 1}</td>
      <td data-label="Giocatore"><span class="player-link" data-player="${r.player_name}">${r.player_name}</span>${r.pro_name && r.pro_name !== r.player_name ? ` <span class="pos-badge">(${r.pro_name})</span>` : ""}</td>
      <td data-label="Ruolo">${gruppoBadge(r.gruppo, r.gruppo_da_assegnare)}</td>
      <td data-label="PG">${r.games_played}</td>
      <td data-label="Gol">${r.goals}</td>
      <td data-label="Assist">${r.assists}</td>
      <td data-label="Media">${r.rating_ave}</td>
      ${extra.map(c => `<td data-label="${c.label}">${fmtStatValue(c.def, statValue(c.def, r))}${c.def.unit === "%" ? "%" : ""}</td>`).join("")}
      <td data-label="Forma">${sparkline((r.prev_goals_trend||[]).slice().reverse())}</td>
      ${celleTelefono(r, i, rosterSort.key, DEFS_ROSA, { daAssegnare: r.gruppo_da_assegnare,
        forma: sparkline((r.prev_goals_trend||[]).slice().reverse()), apribile: true })}
    </tr>
  `).join("");
  updateQuickFilterHighlight();
  const scegli = document.getElementById("rosterScegli");
  if(scegli) scegli.textContent = etichettaScelta(rosterSort);
}

function updateQuickFilterHighlight(){
  document.querySelectorAll('#rosterQuickFilters .filter-btn').forEach(btn => {
    btn.classList.toggle("active", btn.dataset.key === rosterSort.key);
  });
  document.querySelectorAll('#rosterColonne .filter-btn').forEach(btn => {
    btn.classList.toggle("active", colonneAttive.has(btn.dataset.col));
  });
}

function ordinaPer(key){
  rosterSort.dir = (rosterSort.key === key) ? -rosterSort.dir : -1;
  rosterSort.key = key;
  renderRoster();
}

// L'ascolto sta sulla RIGA delle intestazioni, non sulle singole celle.
//
// Le celle vengono ricostruite a ogni disegno (le colonne aggiunte compaiono e spariscono),
// quindi un ascoltatore attaccato a una cella muore con lei. Il primo tentativo riattaccava
// gli ascoltatori dopo ogni ricostruzione, saltando quelle gia' collegate con un attributo
// `data-collegata` - ma le celle si ricostruiscono da `outerHTML`, che quell'attributo se lo
// porta dietro: rinascevano tutte marcate come collegate, e nessuna lo era piu'.
// Risultato: le intestazioni non rispondevano piu' al clic. Segnalato subito, il 01/09/2026.
//
// Un ascoltatore solo sulla riga - che non viene mai sostituita - non ha questo problema e
// non ha stato da tenere in ordine.
(function ascoltaIntestazioni(){
  const testa = document.getElementById("rosterHead");
  if(!testa) return;
  testa.addEventListener("click", (e) => {
    const th = e.target.closest("th");
    if(th && th.dataset.key) ordinaPer(th.dataset.key);
  });
})();

(function inizializzaColonne(){
  const barra = document.getElementById("rosterColonne");
  if(!barra) return;
  barra.insertAdjacentHTML("beforeend", COLONNE_EXTRA.map(c =>
    `<span class="filter-btn" data-col="${c.key}">${c.label}</span>`).join(""));
  barra.querySelectorAll(".filter-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const k = btn.dataset.col;
      if(colonneAttive.has(k)){
        colonneAttive.delete(k);
        // Se si toglie la colonna su cui si stava ordinando, l'ordinamento torna ai gol
        // invece di restare appeso a una colonna che non c'e' piu'.
        if(rosterSort.key === k){ rosterSort.key = "goals"; rosterSort.dir = -1; }
      } else {
        colonneAttive.add(k);
        ordinaPer(k);   // si aggiunge una colonna per guardarla: la si ordina subito
        return;
      }
      renderRoster();
    });
  });
})();

document.getElementById("rosterFilter").addEventListener("input", renderRoster);
collegaRigheTelefono(document.querySelector("#rosterTable tbody"));
(function(){
  const b = document.getElementById("rosterScegli");
  if(b) b.addEventListener("click", () => apriSceltaStat(rosterSort.key, ordinaPer));
})();
document.querySelectorAll('#rosterQuickFilters .filter-btn').forEach(btn => {
  btn.addEventListener("click", () => ordinaPer(btn.dataset.key));
});
renderRoster();

// ---- La sezione Carriera (29/10/2026) ----
// Una tabella sola, che si comporta ESATTAMENTE come quella dei Giocatori (chiesto da Peppe il
// 29/10/2026): filtro per nome, "Ordina per", intestazioni cliccabili (il secondo clic inverte),
// colonne da aggiungere. In piu' il titolo: il Totale di tutti i titoli (predefinito) o uno solo.
// I titoli vengono da DATA.carriera, cioe' da club.json: quando arriva FC 28 compare da solo.
let carrieraTitolo = "Totale";
const carrieraSort = { key: "goals", dir: -1 };
const carrieraColonne = new Set();
// Le stesse colonne aggiungibili di Giocatori. I passaggi tentati a partita qui si stimano dai
// soli numeri di carriera: tentativiDiCarriera() guarda l'archivio di QUESTA pagina, che e' di
// un titolo solo.
const COLONNE_CARRIERA = COLONNE_EXTRA.map(c => c.key !== "pass_attempts_pg" ? c : { ...c, def: { ...c.def,
  compute: r => (r.games_played && r.pass_success_rate > 0 ? r.passes_made / (r.pass_success_rate / 100) / r.games_played : 0) } });
const DEFS_CARRIERA = { ...DEFS_ROSA, ...Object.fromEntries(COLONNE_CARRIERA.map(c => [c.key, c.def])) };
function rigaCarriera(nome){
  const per = CARRIERA[nome] || {};
  const v = carrieraTitolo === "Totale" ? totaleCarriera(per) : per[carrieraTitolo];
  // Il ruolo come in Giocatori: quello di roles.json o, per chi non e' assegnato, quello
  // dedotto da EA sulla rosa di questa pagina.
  const inRosa = (DATA.roster || []).find(r => r.player_name === nome);
  return v ? { ...v, player_name: nome, gruppo: (inRosa && inRosa.gruppo) || gruppoGiocatore(nome, null) } : null;
}
function renderCarrieraTabella(){
  const tbody = document.querySelector("#carrieraTable tbody");
  if(!tbody) return;
  const filtro = (document.getElementById("carrieraFilter").value || "").toLowerCase();
  const extra = COLONNE_CARRIERA.filter(c => carrieraColonne.has(c.key));
  const valore = (r, key) => { const c = COLONNE_CARRIERA.find(x => x.key === key); return c ? statValue(c.def, r) : r[key]; };
  const righe = Object.keys(CARRIERA).map(rigaCarriera).filter(Boolean)
    .filter(r => r.player_name.toLowerCase().includes(filtro));
  righe.sort((a, b) => {
    const av = valore(a, carrieraSort.key), bv = valore(b, carrieraSort.key);
    if(typeof av === "string" || typeof bv === "string") return String(av || "").localeCompare(String(bv || "")) * carrieraSort.dir;
    return ((av || 0) - (bv || 0)) * carrieraSort.dir;
  });
  const testa = document.getElementById("carrieraHead");
  const fisse = [...testa.querySelectorAll("th")].filter(th => !th.dataset.extra);
  testa.innerHTML = fisse.map(th => th.outerHTML).join("") +
    extra.map(c => `<th data-key="${c.key}" data-extra="1">${c.label}</th>`).join("");
  testa.querySelectorAll("th").forEach(th => {
    th.classList.toggle("ordinata", th.dataset.key === carrieraSort.key);
    if(th.dataset.key === carrieraSort.key) th.dataset.verso = carrieraSort.dir === -1 ? "giu" : "su";
    else delete th.dataset.verso;
  });
  tbody.innerHTML = righe.length ? righe.map((r, i) => `
    <tr data-carriera="${r.player_name}">
      <td data-label="#" class="col-rango">${i + 1}</td>
      <td data-label="Giocatore">${schedaApribile(r.player_name)
        ? `<span class="player-link" data-player="${r.player_name}">${r.player_name}</span>`
        : `<span title="Non ha giocato in questo titolo: la sua scheda è nella pagina del titolo in cui ha giocato">${r.player_name}</span>`}</td>
      <td data-label="Ruolo">${gruppoBadge(r.gruppo, !GROUP_OF_PLAYER[r.player_name])}</td>
      <td data-label="PG">${r.games_played}</td>
      <td data-label="Gol">${r.goals}</td>
      <td data-label="Assist">${r.assists}</td>
      <td data-label="Media">${(r.rating_ave || 0).toFixed(2)}</td>
      ${extra.map(c => `<td data-label="${c.label}">${fmtStatValue(c.def, statValue(c.def, r))}${c.def.unit === "%" ? "%" : ""}</td>`).join("")}
      ${celleTelefono(r, i, carrieraSort.key, DEFS_CARRIERA, { daAssegnare: !GROUP_OF_PLAYER[r.player_name],
        apribile: schedaApribile(r.player_name) })}
    </tr>`).join("")
    : `<tr><td colspan="${7 + extra.length}" class="empty">Nessun giocatore trovato</td></tr>`;
  const scegli = document.getElementById("carrieraScegli");
  if(scegli) scegli.textContent = etichettaScelta(carrieraSort);
  document.querySelectorAll("#carrieraTitoli .filter-btn").forEach(b => b.classList.toggle("active", b.dataset.titolo === carrieraTitolo));
  document.querySelectorAll("#carrieraQuickFilters .filter-btn").forEach(b => b.classList.toggle("active", b.dataset.key === carrieraSort.key));
  document.querySelectorAll("#carrieraColonne .filter-btn").forEach(b => b.classList.toggle("active", carrieraColonne.has(b.dataset.col)));
}
function ordinaCarrieraPer(key){
  carrieraSort.dir = (carrieraSort.key === key) ? -carrieraSort.dir : -1;
  carrieraSort.key = key;
  renderCarrieraTabella();
}
(function inizializzaCarriera(){
  const titoliEl = document.getElementById("carrieraTitoli");
  if(!titoliEl) return;
  titoliEl.insertAdjacentHTML("beforeend", ["Totale", ...TITOLI_CARRIERA].map(t =>
    `<span class="filter-btn" data-titolo="${t}">${t}</span>`).join(""));
  titoliEl.querySelectorAll(".filter-btn").forEach(b => b.addEventListener("click", () => {
    carrieraTitolo = b.dataset.titolo; renderCarrieraTabella();
  }));
  const colEl = document.getElementById("carrieraColonne");
  colEl.insertAdjacentHTML("beforeend", COLONNE_CARRIERA.map(c =>
    `<span class="filter-btn" data-col="${c.key}">${c.label}</span>`).join(""));
  colEl.querySelectorAll(".filter-btn").forEach(btn => btn.addEventListener("click", () => {
    const k = btn.dataset.col;
    if(carrieraColonne.has(k)){
      carrieraColonne.delete(k);
      if(carrieraSort.key === k){ carrieraSort.key = "goals"; carrieraSort.dir = -1; }
      renderCarrieraTabella();
    } else { carrieraColonne.add(k); ordinaCarrieraPer(k); }
  }));
  document.getElementById("carrieraFilter").addEventListener("input", renderCarrieraTabella);
  collegaRigheTelefono(document.querySelector("#carrieraTable tbody"));
  const scegli = document.getElementById("carrieraScegli");
  if(scegli) scegli.addEventListener("click", () => apriSceltaStat(carrieraSort.key, ordinaCarrieraPer));
  document.querySelectorAll("#carrieraQuickFilters .filter-btn").forEach(b => b.addEventListener("click", () => ordinaCarrieraPer(b.dataset.key)));
  // Come in Giocatori: un ascoltatore solo sulla riga delle intestazioni, che non viene mai
  // sostituita (le celle si ricostruiscono a ogni disegno).
  document.getElementById("carrieraHead").addEventListener("click", e => {
    const th = e.target.closest("th");
    if(th && th.dataset.key) ordinaCarrieraPer(th.dataset.key);
  });
  renderCarrieraTabella();
})();

// ---- Novita: confronto fra l'ultima serata e la penultima ----
// Ogni run del task salva uno snapshot dei totali di carriera. La differenza
// tra gli ultimi due dice esattamente cosa e' successo nel frattempo, senza
// dipendere dall'archivio parziale delle singole partite.
// Confronta l'ULTIMA SERATA con la penultima, non gli ultimi due aggiornamenti.
//
// Prima si confrontavano due istantanee consecutive dello storico del club, e la finestra
// dipendeva da quando EA pubblicava: poteva contenere una partita, sei, o zero. Con le
// serate la finestra e' quella in cui si e' giocato davvero, ed e' l'unita' in cui il club
// ragiona: "com'e' andata ieri sera rispetto alla volta prima".
(function renderNews(){
  const el = document.getElementById("newsBody");
  if(!el) return;
  const serate = DATA.serate || [];
  const partiteDi = new Map((DATA.matches || []).map(m => [m.match_id, m]));

  if(serate.length < 2){
    el.innerHTML = `<div class="panel"><div class="empty">
      Serve una seconda serata in archivio per fare un confronto.</div></div>`;
    return;
  }
  const ultima = serate[0], precedente = serate[1];

  function riassunto(serata){
    const ids = serata.matchIds || [];
    const r = { partite: ids.length, v: 0, n: 0, p: 0, gf: 0, gs: 0, voto: 0, quanti: 0, per: {} };
    ids.forEach(id => {
      const m = partiteDi.get(id);
      if(m){
        r.v += m.win ? 1 : 0; r.p += m.loss ? 1 : 0; r.n += m.tie ? 1 : 0;
        r.gf += m.goals_for || 0; r.gs += m.goals_against || 0;
      }
      (DATA.matchPlayers[id] || []).forEach(g => {
        r.voto += g.rating || 0; r.quanti++;
        const q = r.per[g.player_name] = r.per[g.player_name] ||
          { partite:0, gol:0, assist:0, voto:0, mom:0 };
        q.partite++; q.gol += g.goals || 0; q.assist += g.assists || 0;
        q.voto += g.rating || 0; q.mom += g.mom ? 1 : 0;
      });
    });
    r.media = r.quanti ? r.voto / r.quanti : null;
    Object.values(r.per).forEach(q => q.media = q.partite ? q.voto / q.partite : null);
    return r;
  }
  const A = riassunto(ultima), B = riassunto(precedente);

  // Lo skill rating non e' un dato di partita: si legge dalle istantanee del club. Si prende
  // l'ultima nota prima che la serata cominciasse e la piu' recente in assoluto. E' una
  // finestra, non una misura esatta della serata, e va detto invece di far finta di no.
  const storia = DATA.history || [];
  let dSr = null, srOra = storia.length ? storia[storia.length-1].skill_rating : null;
  if(storia.length >= 2 && ultima.matchIds && ultima.matchIds.length){
    // Il minimo, non il primo elemento: dentro una serata i match_id sono dal piu' vecchio
    // al piu' recente, ma le serate sono elencate al contrario. Prendere una posizione per
    // buona significa sbagliare finestra alla prima volta che l'ordine cambia - ed esce un
    // numero plausibile e sbagliato, che nessuno nota.
    const istanti = ultima.matchIds
      .map(id => (partiteDi.get(id) || {}).played_at).filter(Boolean).sort();
    const inizio = istanti[0];
    const prima = [...storia].reverse().find(h => inizio && h.fetched_at < inizio);
    if(prima) dSr = srOra - prima.skill_rating;
  }

  const segno = (n, dec) => (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n).toFixed(dec || 0);
  const verso = (n) => n > 0 ? "up" : n < 0 ? "down" : "flat";
  const quando = (s) => `${s.giorno} ${s.inizio}–${s.fine}`;

  // Il colore sta SOLO sui numeri col segno: il valore grande e' un dato di fatto - 15 gol
  // sono 15 gol - e colorarlo costringe a decidere se sia buono o cattivo, cosa che il
  // numero da solo non dice. La variazione invece un verso ce l'ha.
  //
  // E il verso e' quello del MIGLIORAMENTO, non quello del segno: "+12 gol subiti" e' rosso
  // pur avendo il piu' davanti. Il segno resta quello vero - dodici in piu' sono in piu' -
  // ma il colore risponde all'unica domanda per cui serve un colore: e' andata meglio o
  // peggio? Il verso si passa esplicitamente, cosi' ogni scheda dichiara il suo.
  const delta = (n, dec, buono) => {
    const versoBuono = (buono === undefined ? 1 : buono) * n;
    return `<span class="${verso(versoBuono)}">${segno(n, dec)}</span>`;
  };
  const PIU_E_MEGLIO = 1, MENO_E_MEGLIO = -1;

  const schede = [
    { k:"Partite", v:String(A.partite),
      s:`${A.v}V · ${A.n}N · ${A.p}P` + (B.partite ? ` · la volta prima ${B.partite}` : "") },
    { k:"Gol fatti", v:String(A.gf),
      s:`${delta(A.gf - B.gf, 0, PIU_E_MEGLIO)} rispetto alla serata precedente` },
    { k:"Gol subiti", v:String(A.gs),
      s:`${delta(A.gs - B.gs, 0, MENO_E_MEGLIO)} rispetto alla serata precedente` },
    { k:"Media voto squadra", v: A.media ? A.media.toFixed(2) : "—",
      s: A.media && B.media
        ? `${delta(A.media - B.media, 2, PIU_E_MEGLIO)} rispetto alla serata precedente`
        : "prima serata utile" },
  ];
  if(dSr !== null)
    schede.push({ k:"Skill rating", v:String(srOra),
                  s:`${delta(dSr, 0, PIU_E_MEGLIO)} da prima della serata` });

  // Chi c'era. Il confronto della media ha senso solo per chi ha giocato in entrambe: per
  // gli altri si dichiara l'assenza invece di inventare una variazione.
  const nomi = Object.keys(A.per).sort((x, y) =>
    (A.per[y].gol + A.per[y].assist) - (A.per[x].gol + A.per[x].assist) ||
    (A.per[y].media || 0) - (A.per[x].media || 0));
  const righe = nomi.map(n => {
    const a = A.per[n], b = B.per[n];
    const delta = (a.media != null && b && b.media != null)
      ? `<span class="${verso(a.media - b.media)}">${segno(a.media - b.media, 2)}</span>`
      : `<span style="color:var(--muted);">non c'era</span>`;
    return `<div class="mover">
      <b>${n}</b> — ${a.partite} pt · media ${a.media ? a.media.toFixed(2) : "—"} ${delta}
      ${a.gol ? ` · ${a.gol} gol` : ""}
      ${a.assist ? ` · ${a.assist} assist` : ""}
      ${a.mom ? ` · ⭐${a.mom}` : ""}
    </div>`;
  }).join("");

  const assenti = Object.keys(B.per).filter(n => !A.per[n]);

  el.innerHTML = `
    <div class="news-grid">
      ${schede.map(c => `
        <div class="news-card">
          <div class="nk">${c.k}</div>
          <div class="nv">${c.v}</div>
          <div class="ns">${c.s}</div>
        </div>`).join("")}
    </div>
    <div class="news-movers">${righe}</div>
    ${assenti.length ? `<div class="empty" style="text-align:left; padding:8px 0 0;">
        Non hanno giocato l'ultima serata ma c'erano la volta prima: ${assenti.join(", ")}.
      </div>` : ""}
    <div class="empty" style="text-align:left; padding:10px 0 0;">
      Ultima serata ${quando(ultima)} · precedente ${quando(precedente)}.
    </div>`;
})();

// ---- La sezione Carriera (29/10/2026) ----
// Una riga di totale per giocatore, e sotto una riga per ogni titolo in cui ha giocato.
// data-carriera="nome|titolo" (o "nome|Totale") serve a test_carriera.js.

// ---- La sezione Record (28/10/2026) ----
// I numeri vengono da calcolaRecord() piu' in alto; qui si disegnano soltanto. Ogni riga porta
// data-record con la chiave del record: test_record.js la usa per confrontare cio' che e'
// stampato con il suo ricalcolo.
const ESITO_RECORD = new Map(NOVITA_RECORD.map(n => [n.record.chiave, n]));
function valoreRecord(r, v){
  return r.chiave === "votoGiocatore" ? Number(v).toFixed(1) : String(v);
}
(function renderRecord(){
  const scalataEl = document.getElementById("recordScalata");
  const squadraEl = document.getElementById("recordSquadra");
  const personaliEl = document.getElementById("recordPersonali");
  if(!squadraEl || !personaliEl) return;

  const ultimo = (DATA.history || [])[(DATA.history || []).length - 1] || {};
  const primo = (DATA.history || [])[0] || {};
  if(scalataEl){
    const promo = EVENTI_DIVISIONE.filter(e => e.tipo === "promozione").length;
    const retro = EVENTI_DIVISIONE.length - promo;
    // Se l'archivio e' nato a stagione gia' cominciata, gli eventi di prima non si vedono:
    // EA li conta lo stesso, e lo si dice invece di far tornare i conti per finta.
    const primaDellArchivio = (primo.promotions || 0) + (primo.relegations || 0) > 0;
    const quando = e => e.serata ? e.serata.giorno
      : e.serate.length > 1 ? `fra il ${e.serate[0].giorno} e il ${e.serate[e.serate.length - 1].giorno}`
      : new Date(e.a).toLocaleDateString("it-IT", { day: "2-digit", month: "2-digit" });
    const conChi = e => e.partite.length === 1 ? ` · ${controChi(e.partite[0])}` : "";
    scalataEl.innerHTML = `
      <div class="panel" style="margin-bottom:16px;">
        <h3 style="margin:0 0 6px; font-size:15px;">La scalata</h3>
        <div style="font-size:14px; margin-bottom:10px;" id="recordSaldo">
          ${EVENTI_DIVISIONE.length === 0
            ? "Nessuna promozione o retrocessione in archivio, per ora."
            : `<strong>${promo}</strong> ${promo === 1 ? "promozione" : "promozioni"} e
               <strong>${retro}</strong> ${retro === 1 ? "retrocessione" : "retrocessioni"}:
               ${SALDO_DIVISIONI > 0 ? `<strong>${SALDO_DIVISIONI} ${SALDO_DIVISIONI === 1 ? "divisione" : "divisioni"} sopra</strong> quella di partenza`
                 : SALDO_DIVISIONI < 0 ? `<strong>${-SALDO_DIVISIONI} sotto</strong> quella di partenza`
                 : "alla stessa divisione di partenza"}.`}
        </div>
        ${EVENTI_DIVISIONE.length ? `<div style="display:flex; flex-direction:column; gap:4px; font-size:13px;">
          ${EVENTI_DIVISIONE.map(e => `<div data-evento="${e.tipo}">
            ${e.tipo === "promozione" ? "<strong>Promozione</strong>" : "<strong>Retrocessione</strong>"}
            <span style="color:var(--muted);"> — ${quando(e)}${conChi(e)}</span></div>`).join("")}
        </div>` : ""}
        <div style="font-size:11.5px; color:var(--muted); margin-top:10px; line-height:1.5;">
          EA dice quante promozioni e retrocessioni ci sono state, non in che divisione si gioca adesso:
          per questo si conta la salita rispetto alla partenza.${primaDellArchivio
            ? ` L'archivio è cominciato a stagione già avviata: gli eventi di prima non compaiono qui.` : ""}
        </div>
      </div>`;
  }

  function tabella(tipo, titolo){
    const righe = RECORD.filter(r => r.tipo === tipo);
    return `<div class="panel" style="margin-bottom:16px;">
      <h3 style="margin:0 0 10px; font-size:15px;">${titolo}</h3>
      <div class="table-wrap"><table class="responsive-table record-tabella">
        <thead><tr><th>Record</th><th>Valore</th>${tipo === "personale" ? "<th>Chi</th>" : ""}<th>Quando</th><th></th></tr></thead>
        <tbody>${righe.map(r => {
          if(r.vuoto) return `<tr data-record="${r.chiave}"><td data-label="Record">${r.eti}</td>
            <td data-label="Valore" colspan="${tipo === "personale" ? 4 : 3}" style="color:var(--muted);">ancora nessuno</td>
            <td class="tel-record"><span class="tel-chi"><span class="tel-eti">${r.eti}</span>`
            + `<span class="tel-sotto">ancora nessuno</span></span><span class="tel-valore"><b>—</b></span></td></tr>`;
          const n = ESITO_RECORD.get(r.chiave);
          const segno = !n ? ""
            : n.esito === "battuto" ? `<span class="record-nuovo">battuto nell'ultima serata</span>`
            : `<span class="record-pari">eguagliato nell'ultima serata</span>`;
          // Chi eguaglia: per la squadra quando, per i giocatori chi (mai il detentore stesso,
          // che se ripete la prestazione la "ripete").
          const altri = [...new Set(r.pari.filter(x => x.nome && x.nome !== r.primo.nome).map(x => x.nome))];
          const ripetuto = r.pari.filter(x => x.nome && x.nome === r.primo.nome).length;
          const pari = !r.pari.length ? ""
            : r.tipo === "squadra" ? `<div style="font-size:11px; color:var(--muted);">eguagliato ${r.pari.map(x => x.quando).join(", ")}</div>`
            : `<div style="font-size:11px; color:var(--muted);">${[
                altri.length ? "eguagliato da " + altri.join(", ") : "",
                ripetuto ? `ripetuto da lui ${ripetuto === 1 ? "un'altra volta" : "altre " + ripetuto + " volte"}` : ""
              ].filter(Boolean).join(" · ")}</div>`;
          const aperta = r.aperta && r.aperta !== r.primo && r.aperta.valore > 0
            ? `<div style="font-size:11px; color:var(--muted);">in corso: ${r.aperta.valore}</div>`
            : r.aperta && r.aperta === r.primo ? `<div style="font-size:11px; color:var(--muted);">ancora in corso</div>` : "";
          return `<tr data-record="${r.chiave}">
            <td data-label="Record">${r.eti}</td>
            <td data-label="Valore"><strong>${valoreRecord(r, r.valore)}</strong>${r.unita}${aperta}</td>
            ${tipo === "personale" ? `<td data-label="Chi"><span class="player-link" data-player="${r.primo.nome}">${r.primo.nome}</span>${pari}</td>` : ""}
            <td data-label="Quando">${r.primo.quando}${r.primo.dettaglio ? `<div style="font-size:11px; color:var(--muted);">${r.primo.dettaglio}</div>` : ""}${tipo === "squadra" ? pari : ""}</td>
            <td data-label="">${segno}</td>
            <td class="tel-record"><span class="tel-chi"><span class="tel-eti">${r.eti}</span>`
            + `<span class="tel-sotto">${tipo === "personale" ? `<span class="player-link pname" data-player="${r.primo.nome}">${r.primo.nome}</span> · ` : ""}`
            + `${r.primo.quando}${r.primo.dettaglio ? ` · ${r.primo.dettaglio}` : ""}</span>`
            + `${pari}${aperta}${segno ? `<span class="tel-segno">${segno}</span>` : ""}</span>`
            + `<span class="tel-valore"><b>${valoreRecord(r, r.valore)}</b>${r.unita.trim() ? `<span>${r.unita.trim()}</span>` : ""}</span></td>
          </tr>`;
        }).join("")}</tbody>
      </table></div>
    </div>`;
  }
  squadraEl.innerHTML = tabella("squadra", "Della squadra");
  personaliEl.innerHTML = tabella("personale", "Dei giocatori");
})();

// ---- Il resoconto della serata, in cima alla home (28/10/2026) ----
// Un messaggio a parole, non altri numeri: com'e' andata, chi e' stato il migliore, quali record
// sono caduti, se si e' saliti o scesi di divisione. I dettagli restano nelle Novita' qui sotto.
// Il migliore della serata: la media voto piu' alta fra chi ha giocato almeno meta' delle
// partite (una partita sola non e' una serata); a parita', piu' gol e assist.
(function renderResoconto(){
  const el = document.getElementById("resocontoBody");
  if(!el || !ULTIMA_SERATA) return;
  const partite = (ULTIMA_SERATA.matchIds || []).map(id => PARTITA_PER_ID.get(id)).filter(Boolean);
  if(!partite.length) return;
  const v = partite.filter(m => m.win).length, p = partite.filter(m => m.loss).length;
  const n = partite.length - v - p;
  const gf = partite.reduce((t, m) => t + (m.goals_for || 0), 0);
  const gs = partite.reduce((t, m) => t + (m.goals_against || 0), 0);
  const per = new Map();
  partite.forEach(m => (DATA.matchPlayers[m.match_id] || []).forEach(x => {
    if(!per.has(x.player_name)) per.set(x.player_name, { nome: x.player_name, n: 0, voto: 0, gol: 0, assist: 0, mom: 0 });
    const a = per.get(x.player_name);
    a.n++; a.voto += x.rating || 0; a.gol += x.goals || 0; a.assist += x.assists || 0; a.mom += x.mom ? 1 : 0;
  }));
  const migliore = [...per.values()].filter(a => a.n >= Math.ceil(partite.length / 2))
    .map(a => ({ ...a, media: a.voto / a.n }))
    .sort((x, y) => y.media - x.media || (y.gol + y.assist) - (x.gol + x.assist))[0] || null;
  const parti = (k, uno, tanti) => `${k} ${k === 1 ? uno : tanti}`;
  const esito = [v ? parti(v, "vinta", "vinte") : null, n ? parti(n, "pareggiata", "pareggiate") : null,
                 p ? parti(p, "persa", "perse") : null].filter(Boolean).join(", ");
  const righe = [];
  righe.push(`<div data-riga="esito"><strong>${parti(partite.length, "partita", "partite")}</strong>: ${esito} · ${gf} gol fatti, ${gs} subiti.</div>`);
  if(migliore){
    const cosa = [migliore.gol ? parti(migliore.gol, "gol", "gol") : null,
                  migliore.assist ? parti(migliore.assist, "assist", "assist") : null,
                  migliore.mom ? `${migliore.mom === 1 ? "una volta" : migliore.mom + " volte"} migliore in campo` : null].filter(Boolean);
    righe.push(`<div data-riga="migliore">Il migliore: <strong><span class="player-link" data-player="${migliore.nome}">${migliore.nome}</span></strong>
      — media ${migliore.media.toFixed(2)} in ${parti(migliore.n, "partita", "partite")}${cosa.length ? ", " + cosa.join(", ") : ""}.</div>`);
  }
  NOVITA_RECORD.forEach(x => {
    const r = x.record, chi = r.tipo === "personale";
    if(x.esito === "battuto"){
      const prima = x.primaValore ? ` (prima ${valoreRecord(r, x.primaValore)}${chi && x.primaChi ? ", di " + x.primaChi.nome : ""})` : "";
      righe.push(`<div data-riga="record" data-record="${r.chiave}">Record battuto${chi ? ` da <strong>${r.primo.nome}</strong>` : ""}:
        ${r.eti.toLowerCase()}, <strong>${valoreRecord(r, r.valore)}</strong>${r.unita}${prima}.</div>`);
    } else {
      const chi2 = [...new Set(x.da.map(d => d.nome).filter(Boolean))].filter(nm => nm !== r.primo.nome);
      righe.push(`<div data-riga="record" data-record="${r.chiave}">Record eguagliato${chi2.length ? ` da <strong>${chi2.join(", ")}</strong>` : ""}:
        ${r.eti.toLowerCase()}, <strong>${valoreRecord(r, r.valore)}</strong>${r.unita}.</div>`);
    }
  });
  EVENTI_DIVISIONE.filter(e => e.serata && e.serata.chiave === ULTIMA_SERATA.chiave).forEach(e => {
    righe.push(e.tipo === "promozione"
      ? `<div data-riga="divisione"><strong>Promozione!</strong> Il club sale di divisione${e.partite.length === 1 ? ` con il ${controChi(e.partite[0])}` : ""}.</div>`
      : `<div data-riga="divisione"><strong>Retrocessione</strong>: il club scende di una divisione${e.partite.length === 1 ? ` con il ${controChi(e.partite[0])}` : ""}.</div>`);
  });
  // Le serie di squadra ancora aperte, quando valgono la pena di essere dette.
  const aperta = k => { const r = RECORD.find(x => x.chiave === k); return r && !r.vuoto && r.aperta ? { r, n: r.aperta.valore } : null; };
  const sv = aperta("serieVittorie"), si = aperta("imbattibilita");
  if(sv && sv.n >= 2) righe.push(`<div data-riga="serie">Serie aperta: <strong>${sv.n} vittorie di fila</strong> (record ${sv.r.valore}).</div>`);
  else if(si && si.n >= 3) righe.push(`<div data-riga="serie">Serie aperta: <strong>${si.n} partite senza perdere</strong> (record ${si.r.valore}).</div>`);

  el.innerHTML = `
    <div class="panel resoconto">
      <div style="font-size:12px; color:var(--muted); margin-bottom:6px;" data-riga="intestazione">${SERATA_IN_CORSO
        ? `<span class="in-corso">In corso</span> Stasera · dalle ${ULTIMA_SERATA.inizio}, ultima partita alle ${ULTIMA_SERATA.fine}`
        : `L'ultima serata · ${ULTIMA_SERATA.giorno}, ${ULTIMA_SERATA.inizio}–${ULTIMA_SERATA.fine}`}</div>
      <div style="display:flex; flex-direction:column; gap:6px; font-size:14px; line-height:1.5;">${righe.join("")}</div>
      <div style="margin-top:10px; font-size:12px;"><span class="vai-a" data-vai="record">Tutti i record →</span></div>
    </div>`;
})();

// ---- I Traguardi nei Record (07/11/2026) ----
// data-traguardo serve a test_traguardi.js. Fino all'08/11/2026 c'era anche una festa in
// cima alla Home: tolta su richiesta di Peppe, il traguardo resta solo qui.
(function renderTraguardi(){
  const el = document.getElementById("recordTraguardi");
  if(!el) return;
  if(!TRAGUARDI.length){ el.innerHTML = ""; return; }
  el.innerHTML = `<div class="panel" style="margin-bottom:16px;">
    <h3 style="margin:0 0 10px; font-size:15px;">🏆 Traguardi</h3>
    ${TRAGUARDI.map(t => `<div class="traguardo-riga" data-traguardo="${t.id}">
      <strong>${t.nome}</strong> <span style="color:var(--muted);">— ${dataTraguardo(t)}${t.decisivaDati ? `, ${t.decisivaDati.goals_for}-${t.decisivaDati.goals_against} contro ${t.decisivaDati.opponent_name}` : ""}</span>
      <div style="font-size:12px; margin-top:4px;">Gli eroi: ${t.eroi.map(n => `<span class="player-link" data-player="${n}">${n}</span>`).join(", ")}</div>
    </div>`).join("")}
  </div>`;
})();

// ---- Giocatore del mese: l'annuncio in Home, solo il giorno 1 ----
// Il resto dell'anno la sezione sta nei Record. Il giorno 1 la Home premia il mese appena
// chiuso: e' il mese prima di quello di oggi, non "l'ultimo con partite".
(function renderAnnuncioMese(){
  const el = document.getElementById("meseAnnuncio");
  if(!el) return;
  const [a, m] = MESE_ADESSO.split("-").map(Number);
  const prima = m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, "0")}`;
  const g = GIOCATORI_DEL_MESE.find(x => x.mese === prima);
  const v = g && g.classifica[0];
  // Vuota, non tolta: il CSS nasconde la sezione vuota (e test_ruoli.js la esegue senza DOM vero).
  if(GIORNO_ADESSO !== 1 || !v){ el.innerHTML = ""; return; }
  el.innerHTML = `<div class="panel mese-annuncio" data-vincitore="${v.name}" data-mese="${g.mese}">
    <div class="mese-eti">POTM di ${g.nome}</div>
    <div class="mese-vincitore"><span class="player-link" data-player="${v.name}">${v.name}</span> <span class="mese-punti">${v.score.toFixed(1)}</span></div>
    <div class="mese-nota">Primo dell'Indice di Forza sulle partite di ${g.nome.split(" ")[0]}, ${v.games} su ${g.partite}${g.classifica[1] ? ` · secondo ${g.classifica[1].name} (${g.classifica[1].score.toFixed(1)})` : ""}.
      <span class="vai-a" data-vai="mese">Albo d'oro e corsa del mese →</span></div>
  </div>`;
})();

// ---- POTM (giocatore del mese), nella sua pagina ----
(function renderMese(){
  // Prima l'albo d'oro (il premio), poi la corsa del mese in corso (la gara che lo assegnera').
  // Nell'albo tutti i vincitori hanno lo stesso peso; nella corsa nessuno e' in oro, perche'
  // non ha ancora vinto niente.
  const el = document.getElementById("meseBody");
  if(!el) return;
  const link = (n) => `<span class="player-link" data-player="${n}">${n}</span>`;
  const maiusc = (t) => t[0].toUpperCase() + t.slice(1);
  const corrente = GIOCATORI_DEL_MESE.find(g => g.inCorso);
  const chiusi = GIOCATORI_DEL_MESE.filter(g => !g.inCorso);
  const [ay, am] = MESE_ADESSO.split("-").map(Number);
  const giorniMese = new Date(ay, am, 0).getDate();
  const nomeOra = maiusc(NOMI_MESI[am - 1]) + " " + ay;
  const prossimo = NOMI_MESI[am % 12];

  // Il numero del titolo su ogni tessera: quante volte quel giocatore aveva vinto fino a quel
  // mese compreso. Si conta in ordine di tempo, dal mese piu' vecchio.
  const ordinale = new Map(), totali = new Map();
  [...chiusi].reverse().forEach(g => { const v = g.classifica[0]; if(!v) return;
    totali.set(v.name, (totali.get(v.name) || 0) + 1);
    ordinale.set(g.mese, totali.get(v.name)); });
  const classificaTitoli = [...totali.entries()].sort((a, b) => b[1] - a[1]);

  const tessere = chiusi.map(g => {
    const v = g.classifica[0];
    return v
      ? `<div class="albo-tessera" data-mese="${g.mese}" data-stato="chiuso">
          <div class="albo-mese"><span>${maiusc(g.nome)}</span><span class="albo-coppa" aria-hidden="true"></span></div>
          <div class="albo-chi">${link(v.name)}</div>
          <div class="albo-dati"><span class="mese-punti">${v.score.toFixed(1)}</span> · ${v.games} su ${g.partite} partite</div>
          <span class="albo-titolo" data-titolo="${ordinale.get(g.mese)}">${ordinale.get(g.mese)}° titolo</span>
        </div>`
      : `<div class="albo-tessera albo-vuota" data-mese="${g.mese}" data-stato="chiuso">
          <div class="albo-mese"><span>${maiusc(g.nome)}</span></div>
          <div class="albo-dati">Non assegnato: nessuno con ${g.soglia} presenze su ${g.partite}.</div>
        </div>`;
  });
  // Nell'archivio di un titolo chiuso non c'e' un mese in corso: niente tessera d'attesa ne' corsa.
  const chiuso = !!DATA.titoloChiuso;
  if(!chiuso) tessere.unshift(`<div class="albo-tessera albo-prossima" data-prossimo="${MESE_ADESSO}">
      <div class="albo-mese"><span>${nomeOra}</span></div>
      <div class="albo-attesa">si assegna il 1° ${prossimo}</div>
    </div>`);

  const albo = `<div class="albo-testa"><span class="mese-eti">Albo d'oro</span>${classificaTitoli.length
      ? `<span class="albo-totali">${classificaTitoli.map(([n, k]) => `<span class="mese-vinti" data-player="${n}">${n} · <strong class="mese-quante">${k}</strong> ${k === 1 ? "titolo" : "titoli"}</span>`).join("")}</span>` : ""}</div>
    <div class="albo-griglia">${tessere.join("")}</div>`;

  // La corsa: tutti quelli che hanno gia' le presenze. Le barre partono poco sotto l'ultimo
  // in corsa, non da zero: con punteggi fra 35 e 55 una barra da zero schiaccerebbe i distacchi.
  const c = corrente ? corrente.classifica : [];
  const alto = c.length ? c[0].score : 0, basso = c.length ? c[c.length - 1].score : 0;
  const larghezza = (x) => (alto > basso ? 15 + 85 * (x - basso) / (alto - basso) : 100).toFixed(1);
  const corsa = `<div class="panel mese-corsa" data-mese="${MESE_ADESSO}" data-stato="in-corso">
      <div class="corsa-testa"><strong>La corsa di ${NOMI_MESI[am - 1]}</strong><span>giorno ${GIORNO_ADESSO} di ${giorniMese}</span></div>
      <div class="corsa-tempo"><div style="width:${(100 * GIORNO_ADESSO / giorniMese).toFixed(1)}%"></div></div>
      ${c.length
        ? `<div class="corsa-righe">${c.map((x, i) => `<div class="corsa-riga">
            <span class="corsa-pos">${i + 1}</span><span class="corsa-chi">${link(x.name)}</span>
            <div class="corsa-barra"><div style="width:${larghezza(x.score)}%"></div></div>
            <span class="mese-punti">${x.score.toFixed(1)}</span><span class="corsa-pg">${x.games} partite</span>
          </div>`).join("")}</div>`
        : `<div class="muted">${corrente ? "Nessuno ha ancora le presenze che servono." : "Nessuna partita ancora questo mese."}</div>`}
      <div class="mese-nota">${corrente ? `${corrente.partite} partite nel mese · in corsa chi ne ha giocate almeno ${corrente.soglia}` : `In corsa chi gioca almeno ${MIN_PRESENZE_MESE} partite nel mese`}</div>
    </div>`;

  el.innerHTML = albo + (chiuso ? "" : corsa);
})();

// ---- Share card: immagine PNG generata su canvas, senza librerie esterne ----
disegnaQuando("home", function initShare(){
  const canvas = document.getElementById("shareCanvas");
  if(!canvas) return;
  const ctx = canvas.getContext("2d");
  const W = canvas.width, H = canvas.height;
  const club = DATA.club || {};
  const l = DATA.latest || {};
  // Il nome e' stato neutralizzato per l'HTML (vedi in cima): in un canvas va riportato a testo.
  const clubName = testoDaHtml(club.name || "Club").toUpperCase();

  function roundRect(x, y, w, h, r){
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawCard(){
    // Un <canvas> non legge var(...): i colori del tema si leggono UNA volta qui, con
    // cssVar(), invece che restare scritti a mano come prima del restyling grafite del
    // 24/09/2026 (era rosso e oro duplicati in tredici punti diversi di questa funzione).
    const colBg = cssVar("--bg", "#0b0e13"), colPanel2 = cssVar("--panel-2", "#181e29");
    const colAccent = cssVar("--accent", "#6ea2ff"), colAccentRgb = cssVar("--accent-rgb", "110,162,255");
    const colAccent2 = cssVar("--accent-2", "#6ea2ff"), colAccent2Rgb = cssVar("--accent-2-rgb", "110,162,255");
    const colText = cssVar("--text", "#f2f0ec"), colMuted = cssVar("--muted", "#9a9a95");
    const colWin = cssVar("--win", "#33c17a"), colTie = cssVar("--tie", "#e0b23f"), colLoss = cssVar("--loss", "#e5566d");

    // sfondo
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, colBg); g.addColorStop(1, colPanel2);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = colAccent2; ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, W - 8, H - 8);

    // intestazione
    ctx.textAlign = "center";
    ctx.fillStyle = colText;
    ctx.font = "bold 76px -apple-system, Segoe UI, Roboto, sans-serif";
    ctx.fillText(clubName, W/2, 120);
    // Sotto il nome non c'e' nient'altro: niente divisione (era il dato dei playoff di EA, non
    // quella in cui si gioca) e niente piattaforma. Deciso da Peppe il 10/11/2026.

    // skill rating in evidenza
    ctx.fillStyle = `rgba(${colAccent2Rgb},.10)`;
    roundRect(70, 210, W - 140, 190, 20); ctx.fill();
    ctx.strokeStyle = `rgba(${colAccent2Rgb},.45)`; ctx.lineWidth = 2;
    roundRect(70, 210, W - 140, 190, 20); ctx.stroke();
    ctx.fillStyle = colAccent2;
    ctx.font = "bold 110px -apple-system, Segoe UI, Roboto, sans-serif";
    ctx.fillText(String(l.skill_rating || "-"), W/2, 335);
    ctx.fillStyle = colMuted;
    ctx.font = "26px -apple-system, Segoe UI, Roboto, sans-serif";
    ctx.fillText("SKILL RATING", W/2, 378);

    // record W/N/P
    const stats = [
      ["VITTORIE", l.wins,   colWin],
      ["PAREGGI",  l.ties,   colTie],
      ["SCONFITTE",l.losses, colLoss],
    ];
    stats.forEach(([k, v, col], i) => {
      const x = 70 + i * ((W - 140) / 3) + ((W - 140) / 6);
      ctx.fillStyle = col;
      ctx.font = "bold 62px -apple-system, Segoe UI, Roboto, sans-serif";
      ctx.fillText(String(v ?? "-"), x, 480);
      ctx.fillStyle = colMuted;
      ctx.font = "22px -apple-system, Segoe UI, Roboto, sans-serif";
      ctx.fillText(k, x, 515);
    });

    // forma recente: ultime 5 partite dal database
    const recent = [...(DATA.matches || [])].slice(0, 5).reverse();
    if(recent.length){
      ctx.fillStyle = colMuted;
      ctx.font = "24px -apple-system, Segoe UI, Roboto, sans-serif";
      ctx.fillText("FORMA RECENTE", W/2, 585);
      const bw = 90, gap = 18;
      const totalW = recent.length * bw + (recent.length - 1) * gap;
      recent.forEach((m, i) => {
        const x = (W - totalW)/2 + i * (bw + gap);
        const isW = m.win, isT = m.tie;
        ctx.fillStyle = isW ? "rgba(51,193,122,.22)" : isT ? "rgba(224,178,63,.22)" : "rgba(229,86,109,.22)";
        roundRect(x, 610, bw, 78, 12); ctx.fill();
        ctx.fillStyle = isW ? colWin : isT ? colTie : colLoss;
        ctx.font = "bold 34px -apple-system, Segoe UI, Roboto, sans-serif";
        ctx.fillText(`${m.goals_for}-${m.goals_against}`, x + bw/2, 658);
      });
    }

    // top 3 marcatori di sempre
    const top = [...(DATA.roster || [])].sort((a,b) => (b.goals||0) - (a.goals||0)).slice(0, 3);
    if(top.length){
      ctx.fillStyle = colMuted;
      ctx.font = "24px -apple-system, Segoe UI, Roboto, sans-serif";
      ctx.fillText("TOP MARCATORI", W/2, 750);
      const medals = ["🥇","🥈","🥉"];
      top.forEach((p, i) => {
        const y = 800 + i * 52;
        ctx.textAlign = "left";
        ctx.fillStyle = colText;
        ctx.font = "bold 34px -apple-system, Segoe UI, Roboto, sans-serif";
        ctx.fillText(`${medals[i]}  ${p.player_name}${p.player_name === CAPITANO ? "  (C)" : ""}`, 150, y);
        ctx.textAlign = "right";
        ctx.fillStyle = colAccent2;
        ctx.fillText(`${p.goals} gol`, W - 150, y);
        ctx.textAlign = "center";
      });
    }

    // piede: la stessa tinta muted, ma piu' spenta - prima era un grigio-rosa scritto a
    // parte (#8a6c72), qui basta abbassare l'opacita' del muted del tema.
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = colMuted;
    ctx.font = "22px -apple-system, Segoe UI, Roboto, sans-serif";
    ctx.fillText(location.host + location.pathname, W/2, H - 40);
    ctx.globalAlpha = 1;
  }

  drawCard();

  const msg = document.getElementById("shareMsg");
  const flash = (t) => { msg.textContent = t; setTimeout(() => { msg.textContent = ""; }, 3000); };
  const fileName = `${(club.name || "club").toLowerCase().replace(/\s+/g,"-")}-${new Date().toISOString().slice(0,10)}.png`;

  document.getElementById("shareDownloadBtn").addEventListener("click", () => {
    canvas.toBlob(blob => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = fileName;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      flash("Immagine scaricata.");
    }, "image/png");
  });

  // Condivisione nativa (WhatsApp, Telegram...): solo su browser che la supportano.
  const nativeBtn = document.getElementById("shareNativeBtn");
  if(navigator.canShare && navigator.canShare({ files: [new File([""], "t.png", {type:"image/png"})] })){
    nativeBtn.style.display = "";
    nativeBtn.addEventListener("click", () => {
      canvas.toBlob(async blob => {
        const file = new File([blob], fileName, { type: "image/png" });
        try{ await navigator.share({ files: [file], title: clubName, text: `${clubName} — skill rating ${l.skill_rating}` }); }
        catch(e){ /* condivisione annullata dall'utente */ }
      }, "image/png");
    });
  }

  document.getElementById("shareCopyBtn").addEventListener("click", async () => {
    const url = location.origin + location.pathname;
    try{ await navigator.clipboard.writeText(url); flash("Link copiato: " + url); }
    catch(e){ flash("Copia non riuscita, il link è " + url); }
  });
});

// ---- Indice di Forza (power ranking) ----
(function renderPowerRanking(){
  const podiumEl = document.getElementById("powerPodium");
  const tbody = document.querySelector("#powerTable tbody");
  collegaRigheTelefono(tbody);
  const roster = DATA.roster || [];
  if(roster.length === 0){
    podiumEl.innerHTML = "";
    tbody.innerHTML = `<tr><td colspan="11" class="empty">Nessun giocatore con almeno ${LEADERBOARD_MIN_GAMES} partite ancora.</td></tr>`;
    return;
  }

  const winEl    = document.getElementById("formWindowFilters");
  const weightEl = document.getElementById("formWeightFilters");
  const covEl    = document.getElementById("formCoverage");
  let scored = [];

  const WEIGHT_OPTS = [
    { v: 0,   label: "100% storico" },
    { v: 0.5, label: "50/50" },
    { v: 1,   label: "100% forma" },
  ];
  const winLabel = (w) => (w === 0 ? "Tutte" : "Ultime " + w);

  function topFactor(s){
    const labels = { rating: "media voto alta", contrib: "tanti gol+assist a partita", motm: "spesso migliore in campo", tech: "solidissimo tecnicamente" };
    const best = Object.entries(s.breakdown).sort((a,b) => b[1]-a[1])[0][0];
    return labels[best];
  }

  function tessereForza(s){
    return [["Storico", s.historicScore.toFixed(1)], ["Forma", s.formAvailable ? s.formScore.toFixed(1) : "-"],
      ["Media", s.r.rating_ave], ["G+A/partita", s.contrib.toFixed(2)],
      ["Tecnica", s.grezziMescolati.tech.toFixed(0)], ["MOTM%", `${s.motmRate.toFixed(0)}%`]];
  }
  function deltaCell(s){
    if(!s.formAvailable) return '<span class="trend-flat" title="Poche partite recenti">solo storico</span>';
    const d = s.delta;
    if(Math.abs(d) < 0.05) return '<span class="trend-flat">—</span>';
    return d > 0
      ? `<span class="trend-up">▲ +${d.toFixed(1)}</span>`
      : `<span class="trend-down">▼ ${d.toFixed(1)}</span>`;
  }

  function renderControls(){
    winEl.innerHTML = FORM_WINDOWS.map(w =>
      `<span class="filter-btn ${w === formWindow ? "active" : ""}" data-win="${w}">${winLabel(w)}</span>`).join("");
    weightEl.innerHTML = WEIGHT_OPTS.map(o =>
      `<span class="filter-btn ${o.v === formWeight ? "active" : ""}" data-w="${o.v}">${o.label}</span>`).join("");
    winEl.querySelectorAll(".filter-btn").forEach(b => b.addEventListener("click", () => {
      formWindow = Number(b.dataset.win); recompute();
    }));
    weightEl.querySelectorAll(".filter-btn").forEach(b => b.addEventListener("click", () => {
      formWeight = Number(b.dataset.w); recompute();
    }));
  }

  function renderPodium(){
    podiumEl.innerHTML = scored.slice(0, 3).map((s, i) => `
      <div class="power-card rank${i+1}">
        <div class="medal">${i===0?"🥇":i===1?"🥈":"🥉"}</div>
        <div class="pname player-link" data-player="${s.r.player_name}">${s.r.player_name}</div>
        <div class="pscore">${s.blendedScore.toFixed(1)}</div>
        <div class="power-bar-track"><div class="power-bar-fill" style="width:${s.blendedScore}%"></div></div>
        <div class="pwhy">${GROUP_LABELS[s.r.gruppo] || "-"} · ${topFactor(s)}</div>
      </div>
    `).join("");
  }

  function renderCoverage(){
    const total = (DATA.matches || []).length;
    const used = formWindow > 0 ? Math.min(formWindow, total) : total;
    const withForm = scored.filter(s => s.formAvailable).length;
    covEl.innerHTML = formWeight === 0
      ? `Vista storica pura: la forma recente non incide sul punteggio.`
      : `Forma calcolata su <strong>${used} partite</strong> archiviate (${withForm} giocatori con almeno ${FORM_MIN_APPS} presenze).
         Peso applicato: ${Math.round((1-formWeight)*100)}% storico + ${Math.round(formWeight*100)}% forma.`;
  }

  // QUI C'ERANO I FILTRI PER REPARTO. Tolti il 25/08/2026 perche' promettevano una cosa
  // che questa classifica non puo' mantenere.
  //
  // La generale e' calcolata sulle CARRIERE COMPLETE, e nelle carriere EA non esiste
  // traccia del ruolo: c'e' un totale e basta. Il reparto di ciascuno era quindi quello
  // abituale di roles.json, uno solo per giocatore. Filtrando "Centrocampisti" si otteneva
  // "chi fa il centrocampista di mestiere", ma chiunque leggeva capiva "chi ha giocato a
  // centrocampo" - e i due insiemi sono diversi.
  //
  // Il caso che l'ha fatto notare: Maverik_44_ ha 4 partite a centrocampo su 20, ma il suo
  // ruolo abituale e' ESTERNI, quindi filtrando i centrocampisti spariva. Sembrava un dato
  // mancante, era il filtro che rispondeva a un'altra domanda.
  //
  // Due file di bottoni identici a pochi centimetri di distanza, con significati diversi e
  // niente a dirlo. Ora il confronto fra pari ruolo si fa solo dove il ruolo si conosce
  // davvero, cioe' in "Reparto per reparto", che usa il dato di ogni singola partita.

  function draw(){
    const rows = scored;
    if(rows.length === 0){
      tbody.innerHTML = `<tr><td colspan="11" class="empty">Nessun giocatore.</td></tr>`;
      return;
    }
    // Chi non ha dati recenti sta sotto la classifica, non dentro: senza posizione e con
    // il motivo scritto. Numerarlo lo farebbe sembrare piu' forte o piu' debole di altri
    // quando in realta' non e' stato misurato.
    let posizione = 0;
    tbody.innerHTML = rows.map((s) => {
      if(s.fuoriClassifica){
        // "Nessuna" e' vero solo a 0. Da 1 a FORM_MIN_APPS-1 il giocatore le partite
        // le ha, solo non abbastanza: dirlo in modo diverso evita di sembrare un dato
        // mancante quando invece e' sotto soglia (segnalato il 03/09/2026 su gio05596,
        // 3 presenze contro le 4 richieste).
        const n = s.formGamesInWindow;
        const motivoBreve = n === 0
          ? "nessuna partita archiviata"
          : `solo ${n} partit${n === 1 ? "a" : "e"} archiviat${n === 1 ? "a" : "e"} (ne servono ${FORM_MIN_APPS})`;
        const motivoTitolo = n === 0
          ? "Nessuna partita archiviata nella finestra scelta"
          : `${n} partit${n === 1 ? "a" : "e"} archiviat${n === 1 ? "a" : "e"} nella finestra scelta, ne servono ${FORM_MIN_APPS}`;
        return `
        <tr style="opacity:.6;">
          <td data-label="#"><span class="opp-tag" title="${motivoTitolo}">—</span></td>
          <td data-label="Giocatore"><span class="player-link" data-player="${s.r.player_name}">${s.r.player_name}</span></td>
          <td data-label="Ruolo">${gruppoBadge(s.r.gruppo, s.r.gruppo_da_assegnare)}</td>
          <td data-label="Indice" class="lb-value" colspan="2" style="font-size:12px; color:var(--muted);">
            non valutabile sulla forma: ${motivoBreve}</td>
          <td data-label="Storico" class="career-cell">${s.historicScore.toFixed(1)}</td>
          <td data-label="Forma" class="career-cell">-</td>
          <td data-label="Media">${s.r.rating_ave}</td>
          <td data-label="G+A/partita">${s.contrib.toFixed(2)}</td>
          <td data-label="Tecnica"><span class="tec-apri" data-tec="g-${s.r.player_name}">${s.grezziMescolati.tech.toFixed(0)}</span></td>
          <td data-label="MOTM%">${s.motmRate.toFixed(0)}%</td>
          ${celleForza({ rango: "–", nome: s.r.player_name, valore: "—", piccolo: "fuori",
            sotto: `${gruppoBadge(s.r.gruppo, s.r.gruppo_da_assegnare)}<span class="tel-pg">${motivoBreve}</span>`,
            tec: `g-${s.r.player_name}`, tessere: tessereForza(s) })}
        </tr>
        ${dettaglioTecnicaMista(s.tecnica, s.r.gruppo, 11).replace('class="match-detail tecnica-detail"', `class="match-detail tecnica-detail" id="tec-g-${s.r.player_name}"`)}`;
      }
      const i = posizione++;
      const rankCls = i===0 ? "g1" : i===1 ? "g2" : i===2 ? "g3" : "";
      return `
        <tr>
          <td data-label="#"><span class="lb-rank ${rankCls}">#${i+1}</span></td>
          <td data-label="Giocatore"><span class="player-link" data-player="${s.r.player_name}">${s.r.player_name}</span></td>
          <td data-label="Ruolo">${gruppoBadge(s.r.gruppo, s.r.gruppo_da_assegnare)}</td>
          <td data-label="Indice" class="lb-value">${s.blendedScore.toFixed(1)}</td>
          <td data-label="Δ">${deltaCell(s)}</td>
          <td data-label="Storico" class="career-cell">${s.historicScore.toFixed(1)}</td>
          <td data-label="Forma" class="career-cell">${s.formAvailable ? `${s.formScore.toFixed(1)} <span class="opp-tag">(${s.formGames} pt)</span>` : "-"}</td>
          <td data-label="Media">${s.r.rating_ave}</td>
          <td data-label="G+A/partita">${s.contrib.toFixed(2)}</td>
          <td data-label="Tecnica"><span class="tec-apri" data-tec="g-${s.r.player_name}">${s.grezziMescolati.tech.toFixed(0)}</span></td>
          <td data-label="MOTM%">${s.motmRate.toFixed(0)}%</td>
          ${celleForza({ rango: i + 1, nome: s.r.player_name, valore: s.blendedScore.toFixed(1), piccolo: deltaCell(s),
            sotto: `${gruppoBadge(s.r.gruppo, s.r.gruppo_da_assegnare)}<span class="tel-pg">${s.formAvailable ? `forma ${s.formScore.toFixed(1)}` : "solo storico"}</span>`,
            tec: `g-${s.r.player_name}`, tessere: tessereForza(s) })}
        </tr>
        ${dettaglioTecnicaMista(s.tecnica, s.r.gruppo, 11).replace('class="match-detail tecnica-detail"', `class="match-detail tecnica-detail" id="tec-g-${s.r.player_name}"`)}
      `;
    }).join("");
  }

  function recompute(){
    scored = computeBlendedScores(formWindow, formWeight);
    renderControls();
    renderPodium();
    renderCoverage();
    draw();
    if(ridisegnaConfronto) ridisegnaConfronto();
  }

  recompute();
})();

// Serate i cui ruoli nessuno ha ancora confermato. Un fuori ruolo non lascia traccia nei
// dati, quindi finche' non c'e' una conferma la classificazione e' un'ipotesi: meglio
// scriverlo che lasciare che i numeri sembrino piu' solidi di quanto siano.
(function renderDaConfermare(){
  const el = document.getElementById("daConfermare");
  if(!el) return;
  const aperte = DATA.serateAperte || [];
  if(!aperte.length) return;
  const partite = aperte.reduce((s, x) => s + x.partite, 0);
  const giorni = aperte.slice(-4).map(x => x.giorno).join(", ");
  el.innerHTML = `<div class="panel" style="margin-bottom:12px; border-left:3px solid var(--warn,#e0a800);">
    <div style="font-size:12px; color:var(--muted); line-height:1.5;">
      <strong style="color:var(--text);">${partite} partite in attesa di conferma</strong>
      su ${aperte.length} ${aperte.length === 1 ? "serata" : "serate"} (${giorni}${aperte.length > 4 ? " e altre" : ""}).
      EA non distingue un COC da un CC da un esterno: per queste partite il reparto è
      quello abituale di ciascuno, che è l'ipotesi più probabile ma resta un'ipotesi
      finché non la conferma chi ha giocato.
    </div>
  </div>`;
})();

(function renderRoleBoards(){
  const boardsEl = document.getElementById("roleBoards");
  const filtersEl = document.getElementById("roleMinFilters");
  const coverageEl = document.getElementById("roleCoverage");
  if(!boardsEl) return;

  const ALL = computeGroupScores();
  // Presenze minime nel reparto per entrare in classifica. Sotto questa soglia il
  // giocatore resta in tabella con tutte le sue cifre, ma senza posizione.
  // Scelta dal club il 24/08/2026: con 3 partite il valore conta ancora solo per il 38%
  // di se stesso, ma la riduzione verso la media impedisce comunque che un episodio
  // finisca in cima, quindi la soglia serve solo a escludere l'aneddoto puro.
  const MIN_PER_CLASSIFICA = 3;
  
  // Sotto questo numero di partite complessive, un reparto non ha abbastanza dati perche' il
  // suo indice significhi qualcosa, e la pagina lo dichiara invece di far finta di niente.
  // Cento: gli altri reparti stanno fra 200 e 300, la difesa al 29/08/2026 era a 17.
  const SOGLIA_REPARTO_ATTENDIBILE = 100;
  const MIN_OPTIONS = [1, 3, 5, 10];
  let minMatches = 1;   // default: mostra tutti, anche chi ha una sola presenza nel ruolo

  const MEDALS = ["🥇", "🥈", "🥉"];
  let repartoTel = null;
  boardsEl.addEventListener("click", e => {
    const b = e.target.closest(".tel-reparti [data-reparto]");
    if(!b) return;
    repartoTel = b.dataset.reparto;
    boardsEl.querySelectorAll("[data-reparto]").forEach(x => {
      x.classList.toggle(x.classList.contains("filter-btn") ? "active" : "tel-scelto", x.dataset.reparto === repartoTel);
    });
  });

  function renderFilters(){
    filtersEl.innerHTML = MIN_OPTIONS.map(n =>
      `<span class="filter-btn ${n === minMatches ? "active" : ""}" data-min="${n}">${n}</span>`).join("");
    filtersEl.querySelectorAll(".filter-btn").forEach(b => {
      b.addEventListener("click", () => { minMatches = Number(b.dataset.min); renderFilters(); draw(); });
    });
  }

  function groupTable(group, ranked){
    const label = GROUP_LABELS[group] || group;
    const icon = GROUP_ICONS[group] || "•";
    if(ranked.length === 0){
      return `<div class="panel forza-reparto${group === repartoTel ? " tel-scelto" : ""}" data-reparto="${group}" style="margin-bottom:16px;">
        <h3 style="margin:0 0 8px; font-size:15px;">${icon} ${label}</h3>
        <div class="empty">Nessun giocatore con almeno ${minMatches} ${minMatches === 1 ? "partita" : "partite"} in questo ruolo.</div>
      </div>`;
    }
    // Con un solo giocatore nel reparto non c'e' nessuno con cui normalizzare: ogni componente
    // varrebbe 0.5 e il punteggio uscirebbe sempre 45.0, un numero privo di significato.
    // Meglio dichiararlo apertamente che mostrare una cifra che sembra un giudizio.
    const rankable = ranked.length > 1;
    // Chi ha giocato pochissimo nel reparto resta visibile - le sue cifre sono vere e
    // vanno viste - ma non prende una posizione. Ridurre verso la media non bastava: con
    // una partita sola il punteggio finiva esattamente a meta' classifica, e meta'
    // classifica e' comunque sopra chi in quel ruolo ci gioca da quaranta partite ed e'
    // semplicemente sotto la media. Una partita non e' un rendimento: non si ordina.
    // Prima i classificati in ordine di punteggio, poi i fuori classifica in ordine di
    // presenze: lasciarli sparsi in mezzo faceva leggere "1, 2, fuori, fuori, 3" e
    // sembrava un errore di ordinamento invece di una scelta.
    const ordinati = [
      ...ranked.filter(a => a.games >= MIN_PER_CLASSIFICA),
      ...ranked.filter(a => a.games < MIN_PER_CLASSIFICA).sort((x, y) => y.games - x.games),
    ];
    let posto = 0;
    const rows = ordinati.map((a) => {
      const inClassifica = rankable && a.games >= MIN_PER_CLASSIFICA;
      const i = inClassifica ? posto++ : -1;
      return `
      <tr${inClassifica ? "" : ' style="opacity:.62;"'}>
        <td data-label="#">${!rankable ? "–"
            : inClassifica ? (MEDALS[i] || (i + 1))
            : `<span class="opp-tag" title="Servono almeno ${MIN_PER_CLASSIFICA} partite nel reparto per entrare in classifica">fuori</span>`}</td>
        <td data-label="Giocatore"><span class="player-link" data-player="${a.player_name}">${a.player_name}</span>${a.unassigned ? ` <span class="pos-badge" title="Non presente in roles.json: gruppo dedotto dall'etichetta EA">da assegnare</span>` : ""}</td>
        <td data-label="Indice">${!rankable ? `<span style="color:var(--muted);" title="Serve almeno un altro giocatore nello stesso reparto per calcolare un punteggio relativo">n/d</span>`
            : inClassifica ? `<strong>${a.score.toFixed(1)}</strong>`
            : `<span style="color:var(--muted); font-size:12px;">poche partite qui</span>`}</td>
        <td data-label="Partite nel ruolo">${a.games}</td>
        <td data-label="Gol">${a.sumGoals}</td>
        <td data-label="Assist">${a.sumAssists}</td>
        <td data-label="Media">${a.ratingAve.toFixed(2)}</td>
        <td data-label="G+A/partita">${a.contrib.toFixed(2)}</td>
        <td data-label="Tecnica"><span class="tec-apri" data-tec="r-${group}-${a.player_name}">${a.techEff.toFixed(0)}</span></td>
        <td data-label="MOTM%">${a.motmRate.toFixed(0)}%</td>
        ${celleForza({ rango: !rankable || !inClassifica ? "–" : i + 1, nome: a.player_name,
          valore: !rankable ? "n/d" : inClassifica ? a.score.toFixed(1) : "—", piccolo: !rankable || inClassifica ? "" : "poche partite",
          sotto: `${a.games} ${a.games === 1 ? "partita" : "partite"} qui · ${a.sumGoals} gol · ${a.sumAssists} assist`,
          tec: `r-${group}-${a.player_name}`,
          tessere: [["Media", a.ratingAve.toFixed(2)], ["G+A/partita", a.contrib.toFixed(2)], ["Tecnica", a.techEff.toFixed(0)],
            ["MOTM%", `${a.motmRate.toFixed(0)}%`], ["Gol", a.sumGoals], ["Assist", a.sumAssists]] })}
      </tr>
      ${dettaglioTecnica(a.passaggi, a.contrasti, a.tiro, group, 10, { passaggi: a.sumPassAttempts, contrasti: a.sumTackleAttempts, tiro: a.sumShots, difesa: a.partite90Difesa }, a.difesa).replace('class="match-detail tecnica-detail"', `class="match-detail tecnica-detail" id="tec-r-${group}-${a.player_name}"`)}`;
    }).join("");
    const ignorate = (ranked[0] && ranked[0].metricheIgnorate) || [];
    const ETICHETTE = { rating:"media voto", contrib:"gol+assist", motm:"MOTM", tech:"efficienza tecnica" };
    const notaIgnorate = ignorate.length
      ? `<div style="font-size:12px; color:var(--muted); margin-bottom:10px;">In questo reparto
         ${ignorate.map(k => ETICHETTE[k] || k).join(", ")} ${ignorate.length > 1 ? "non distinguono" : "non distingue"}
         nessuno (tutti allo stesso valore): ${ignorate.length > 1 ? "sono state escluse" : "è stata esclusa"}
         dal calcolo e il ${ignorate.length > 1 ? "loro peso è stato ridistribuito" : "suo peso è stato ridistribuito"}
         sulle altre metriche.</div>`
      : "";
    const soloNote = rankable ? "" :
      `<div style="font-size:12px; color:var(--muted); margin-bottom:10px;">Un solo giocatore in questo reparto: l'indice è relativo ai pari ruolo, quindi non è calcolabile. Le statistiche qui sotto restano reali.</div>`;

    // Avviso onesto sui reparti con pochissime partite. Il caso che l'ha fatto nascere e' la
    // difesa: al 29/08/2026 tre giocatori per diciassette partite complessive, e nessuno
    // marcato stabilmente difensore in roles.json - ci sono capitati, partita per partita.
    // Un indice calcolato su quei numeri e' aritmeticamente corretto e non significa niente.
    //
    // Peggio ancora, per la difesa manca proprio la metrica che conterebbe: EA restituisce
    // i clean sheet SEMPRE a zero (1 prestazione su 671). Dal 29/08 archiviamo i gol subiti,
    // che il dato ce l'hanno davvero, ma servira' tempo perche' diventi utilizzabile.
    const partiteReparto = ranked.reduce((t, a) => t + a.games, 0);
    const pochiDati = rankable && partiteReparto < SOGLIA_REPARTO_ATTENDIBILE;
    const notaPochiDati = pochiDati
      ? `<div style="font-size:12px; color:var(--loss); margin-bottom:10px;">
         <strong>Troppe poche partite per un indice attendibile:</strong> ${partiteReparto} in tutto il
         reparto, contro le centinaia degli altri. I numeri qui sotto sono calcolati come gli altri, ma
         una differenza di qualche punto qui non vuol dire niente. Le statistiche restano reali.</div>`
      : "";

    return `<div class="panel forza-reparto${group === repartoTel ? " tel-scelto" : ""}" data-reparto="${group}" style="margin-bottom:16px;">
      <h3 style="margin:0 0 10px; font-size:16px; font-weight:600;">${label} <span class="h2-sub">${ranked.length} ${ranked.length === 1 ? "giocatore" : "giocatori"}</span></h3>
      ${notaPochiDati}${notaIgnorate}${soloNote}
      <div class="table-wrap">
        <table class="responsive-table">
          <thead><tr><th>#</th><th>Giocatore</th><th>Indice</th><th>Partite nel ruolo</th><th>Gol</th><th>Assist</th><th>Media <span class="h2-sub">35%</span></th><th>G+A/partita <span class="h2-sub">30%</span></th><th>Tecnica <span class="h2-sub">30%</span></th><th>MOTM% <span class="h2-sub">5%</span></th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </div>`;
  }

  function draw(){
    const used = GROUP_ORDER.filter(g => ALL.some(a => a.group === g));
    // Sul telefono un reparto alla volta (18/11/2026); si parte da quello con piu' partite,
    // che e' il piu' solido, e la scelta resta quando cambia il minimo di partite.
    const partiteDi = g => ALL.filter(a => a.group === g).reduce((t, a) => t + a.games, 0);
    if(!used.includes(repartoTel)) repartoTel = used.slice().sort((x, y) => partiteDi(y) - partiteDi(x))[0] || null;
    const conti = Object.fromEntries(used.map(g => [g, ALL.filter(a => a.group === g && a.games >= minMatches).length]));
    boardsEl.innerHTML = used.length === 0
      ? `<div class="panel"><div class="empty">Nessuna partita archiviata con un ruolo riconosciuto.</div></div>`
      : `<div class="filter-bar tel-reparti" role="tablist">${used.map(g =>
          `<button type="button" class="filter-btn${g === repartoTel ? " active" : ""}" data-reparto="${g}" role="tab">${GROUP_LABELS[g] || g} <span>${conti[g]}</span></button>`).join("")}</div>`
        + used.map(g => groupTable(g, rankGroup(ALL.filter(a => a.group === g && a.games >= minMatches)))).join("");
    boardsEl.querySelectorAll("tbody").forEach(collegaRigheTelefono);

    const rosterNames = (DATA.roster || []).map(r => r.player_name);
    const withMatches = new Set(ALL.map(a => a.player_name));
    const missing = rosterNames.filter(n => !withMatches.has(n));
    const emptyGroups = GROUP_ORDER.filter(g => !ALL.some(a => a.group === g));
    const parts = [];
    // Copertura: senza questo numero i totali qui sotto sembrano sbagliati. EA espone il
    // dettaglio per giocatore solo delle ultime partite, quindi l'archivio e' una frazione
    // della carriera del club e nessuno avra' mai qui i numeri che ha nella sezione Rosa.
    const archived = (DATA.matches || []).length;
    const clubGames = (DATA.latest && DATA.latest.games_played) || 0;
    const pct = clubGames ? Math.round((archived / clubGames) * 100) : 0;
    const dates = (DATA.matches || []).map(m => m.played_at).filter(Boolean).sort();
    const shortDate = (iso) => new Date(iso).toLocaleDateString("it-IT", { day: "2-digit", month: "short" });
    const span = dates.length ? `, dal ${shortDate(dates[0])} al ${shortDate(dates[dates.length - 1])}` : "";
    parts.push(`<strong style="color:var(--text);">${archived} partite archiviate</strong>`
      + (clubGames ? ` su ${clubGames} giocate dal club (${pct}%)` : "")
      + `${span}. Gol, assist e presenze qui sotto contano solo queste: le statistiche di carriera complete sono nelle altre sezioni.`);
    if(missing.length){
      parts.push(`Fuori classifica per mancanza di partite archiviate: ${missing.join(", ")} — compariranno appena giocheranno una partita tracciata.`);
    }
    if(emptyGroups.length){
      parts.push(`Reparti ancora vuoti: ${emptyGroups.map(g => GROUP_LABELS[g] || g).join(", ")}.`);
    }
    coverageEl.innerHTML = parts.join("<br>");
  }

  renderFilters();
  draw();
})();

// ---- Livello degli avversari ----
// Il dato della partita dice contro chi si e' giocato ma non quanto valesse: senza
// questo, "perso 1-3" non distingue una sconfitta contro una corazzata da una contro
// una squadra alla nostra portata. Lo skill rating dei club affrontati viene raccolto
// a parte da avversari.py.
//
// Il confronto si fa con il NOSTRO skill rating dello stesso istante in cui e' stato
// letto il loro, non con quello di oggi. La lettura di un avversario puo' avere fino a
// sei settimane, e in quel tempo noi ci siamo mossi di centinaia di punti (da 1407 a
// 1742 in FC 27): col nostro attuale quasi tutti sembravano piu' deboli, e contro chi
// era "alla pari" facevamo meno punti che contro i piu' forti. Vedi README.
const SOGLIA_LIVELLO = 50;  // sotto questa differenza consideriamo l'avversario alla pari

// Il nostro skill rating all'istante t: l'ultima lettura non successiva. null se t cade
// fuori dal nostro storico di piu' di un giorno: succede nell'archivio di un titolo
// chiuso, dove gli avversari sono stati riletti durante il titolo dopo e un confronto
// "nello stesso momento" non esiste.
const MARGINE_STORICO = 24 * 3600 * 1000;
function nostroLivelloAl(t){
  const storia = (DATA.history || []).filter(h => h.skill_rating);
  if(!storia.length) return null;
  const quando = Date.parse(t);
  if(isNaN(quando)) return null;
  if(quando < Date.parse(storia[0].fetched_at) - MARGINE_STORICO) return null;
  if(quando > Date.parse(storia[storia.length - 1].fetched_at) + MARGINE_STORICO) return null;
  let scelto = storia[0];
  for(const h of storia){
    if(Date.parse(h.fetched_at) <= quando) scelto = h; else break;
  }
  return Number(scelto.skill_rating);
}

// Quanto l'avversario di una partita era sopra (positivo) o sotto di noi, con i due
// valori letti nello stesso istante. null se di quel club non abbiamo la lettura.
function scartoLivello(m){
  const a = m && m.opponent_club_id ? (DATA.avversari || {})[String(m.opponent_club_id)] : null;
  if(!a || !a.skill_rating) return null;
  const nostro = nostroLivelloAl(a.fetched_at);
  return nostro ? Number(a.skill_rating) - nostro : null;
}

(function renderLivelloAvversari(){
  const el = document.getElementById("livelloAvversari");
  if(!el) return;
  const nostro = Number((DATA.latest || {}).skill_rating) || null;
  const conDati = (DATA.matches || []).filter(m => scartoLivello(m) !== null);

  const letti = (DATA.matches || []).some(m =>
    m.opponent_club_id && ((DATA.avversari || {})[String(m.opponent_club_id)] || {}).skill_rating);
  if(!nostro || conDati.length === 0){
    el.innerHTML = `<div style="font-size:13px; color:var(--muted);">${letti
      ? `Il livello degli avversari non si può confrontare con il nostro: i loro dati sono stati
         raccolti dopo la fine di questo titolo, quando il nostro skill rating non era più quello.`
      : `Il livello degli avversari non è ancora disponibile: viene raccolto un club alla volta
         dagli aggiornamenti automatici e comparirà qui man mano.`}</div>`;
    return;
  }

  const fasce = [
    { chiave:"forti",  etichetta:"Più forti di noi",  test:d => d >  SOGLIA_LIVELLO, colore:"var(--loss)" },
    { chiave:"pari",   etichetta:"Al nostro livello", test:d => Math.abs(d) <= SOGLIA_LIVELLO, colore:"var(--tie)" },
    { chiave:"deboli", etichetta:"Più deboli di noi", test:d => d < -SOGLIA_LIVELLO, colore:"var(--ok,#4ade80)" },
  ];
  const agg = {};
  fasce.forEach(f => agg[f.chiave] = { n:0, v:0, p:0, s:0, gf:0, ga:0, pt:0 });
  conDati.forEach(m => {
    const d = scartoLivello(m);
    const f = fasce.find(x => x.test(d));
    if(!f) return;
    const a = agg[f.chiave];
    a.n++; a.gf += m.goals_for || 0; a.ga += m.goals_against || 0;
    if(m.goals_for > m.goals_against){ a.v++; a.pt += 3; }
    else if(m.goals_for === m.goals_against){ a.p++; a.pt += 1; }
    else a.s++;
  });

  const righe = fasce.filter(f => agg[f.chiave].n > 0).map(f => {
    const a = agg[f.chiave];
    return `<tr>
      <td data-label="Fascia"><span style="color:${f.colore};">●</span> ${f.etichetta}</td>
      <td data-label="Partite">${a.n}</td>
      <td data-label="Bilancio">${a.v}V ${a.p}P ${a.s}S</td>
      <td data-label="Gol">${a.gf}-${a.ga}</td>
      <td data-label="Punti a partita"><strong>${(a.pt / a.n).toFixed(2)}</strong></td>
      <td class="tel-fascia"><span class="tel-punto" style="background:${f.colore};"></span>`
      + `<span class="tel-chi"><span class="tel-avv">${f.etichetta}</span>`
      + `<span class="tel-sotto">${a.n} partite · ${a.v}V ${a.p}P ${a.s}S · <span style="white-space:nowrap;">${a.gf}–${a.ga}</span></span></span>`
      + `<span class="tel-valore"><b>${(a.pt / a.n).toFixed(2)}</b><span>punti/partita</span></span></td>
    </tr>`;
  }).join("");

  const senzaDati = (DATA.matches || []).length - conDati.length;
  el.innerHTML = `
    <div style="font-size:12px; color:var(--muted); line-height:1.5; margin-bottom:10px;">
      Ogni partita è classificata confrontando lo skill rating dell'avversario con il nostro
      dello stesso momento: le due squadre lette insieme, nel giorno in cui è stato raccolto il
      dato dell'avversario. Scarti entro ${SOGLIA_LIVELLO} punti contano come "al nostro livello".
      Il dato dell'avversario viene riletto ogni due settimane, quindi per gli incontri più vecchi
      lo scarto è quello di qualche giorno dopo, non del giorno della partita. Il nostro skill
      rating più recente è <strong style="color:var(--text);">${nostro}</strong>.
    </div>
    <div class="table-wrap">
      <table class="responsive-table livello-tabella">
        <thead><tr><th>Fascia</th><th>Partite</th><th>Bilancio</th><th>Gol</th><th>Punti a partita</th></tr></thead>
        <tbody>${righe}</tbody>
      </table>
    </div>
    ${senzaDati > 0 ? `<div style="font-size:12px; color:var(--muted); margin-top:10px;">
      ${senzaDati} ${senzaDati === 1 ? "partita è esclusa" : "partite sono escluse"} perché il livello di
      quell'avversario non è ancora stato raccolto.</div>` : ""}`;
})();

// ---- Formazione tipo: modulo fisso 3-4-1-2, portiere sempre libero ----
// Ogni ruolo di movimento (3 difensori, 4 centrocampisti, 1 trequartista, 2 attaccanti)
// viene SEMPRE riempito con un giocatore reale: prima si usano i dati di partita specifici
// per quel ruolo (stesso algoritmo pesato dell'Indice di Forza, calcolato solo sulle partite
// giocate lì), poi — solo se non bastano candidati con dati specifici — si completa con i
// migliori rimasti secondo l'Indice di Forza generale (segnati come "stima" in tabella).
const OUTFIELD_ROLES = ["defender", "midfielder", "forward"];
const FORMATION_SLOTS = { defender: 3, midfielder: 4, trequartista: 1, forward: 2 }; // portiere volutamente escluso

function computeRoleAggregates(){
  const winByMatch = new Map((DATA.matches || []).map(m => [m.match_id, m.win]));
  const agg = {};
  (DATA.matches || []).forEach(m => {
    const players = DATA.matchPlayers[m.match_id] || [];
    const win = winByMatch.get(m.match_id) ? 1 : 0;
    players.forEach(p => {
      if(!OUTFIELD_ROLES.includes(p.pos)) return;
      const key = p.player_name + "|" + p.pos;
      if(!agg[key]){
        agg[key] = {
          player_name: p.player_name, role: p.pos, games: 0,
          sumRating: 0, sumGoals: 0, sumAssists: 0, sumMom: 0, sumWin: 0,
          sumPassesMade: 0, sumPassAttempts: 0, sumTacklesMade: 0, sumTackleAttempts: 0,
          sumShots: 0, sumRedCards: 0,
        };
      }
      const a = agg[key];
      a.games++;
      a.sumRating += p.rating || 0;
      a.sumGoals += p.goals || 0;
      a.sumAssists += p.assists || 0;
      a.sumMom += p.mom || 0;
      a.sumWin += win;
      a.sumPassesMade += p.passes_made || 0;
      a.sumPassAttempts += p.pass_attempts || 0;
      a.sumTacklesMade += p.tackles_made || 0;
      a.sumTackleAttempts += p.tackle_attempts || 0;
      a.sumShots += p.shots || 0;
      a.sumRedCards += p.red_cards || 0;
    });
  });
  return Object.values(agg).map(a => {
    const passSuccess = a.sumPassAttempts > 0 ? (a.sumPassesMade / a.sumPassAttempts) * 100 : 0;
    const tackleSuccess = a.sumTackleAttempts > 0 ? (a.sumTacklesMade / a.sumTackleAttempts) * 100 : 0;
    const shotSuccess = a.sumShots > 0 ? (a.sumGoals / a.sumShots) * 100 : 0;
    return {
      ...a,
      ratingAve: a.sumRating / a.games,
      contrib: (a.sumGoals + a.sumAssists) / a.games,
      motmRate: a.sumMom / a.games,
      winRate: (a.sumWin / a.games) * 100,
      // Qui NON si usano i pesi difensivi: questa e' la base della formazione tipo, che
      // per decisione esplicita del club resta com'e' finche' non si chiede di cambiarla.
      // I nomi dei campi qui sono sumPassAttempts / sumTackleAttempts / sumShots. Fino al
      // 31/08/2026 c'era scritto a.passAtt / a.tackleAtt / a.shots, che su questo oggetto
      // sono tre `undefined`: versoLaMediaTecnica e' scritta per tollerare il tentativo
      // mancante (senza denominatore non si puo' smorzare) e restituiva il valore grezzo.
      // Risultato: lo smorzamento qui non si e' mai applicato, in silenzio. Un difetto che
      // non fa rumore e' peggio di uno che rompe la pagina - questo e' rimasto nascosto
      // finche' non e' saltato fuori cercando tutt'altro.
      techEff: efficienzaTecnica(passSuccess, tackleSuccess, shotSuccess, null,
                 { passaggi: a.sumPassAttempts, contrasti: a.sumTackleAttempts, tiro: a.sumShots }),
      redRate: a.sumRedCards / a.games,
      fallback: false,
    };
  });
}

// La formazione tipo continua a usare il minimo-massimo, ed e' voluto. Qui il punteggio non
// deve dire "quanto vale questo giocatore" ma "chi e' il migliore disponibile per questa
// casella": e' una scelta relativa per definizione, dove conta l'ordine e non la distanza.
// Le scale fisse non aggiungerebbero niente e la decisione del club e' che la formazione
// tipo non si tocca senza chiederlo (una riscrittura era gia' stata annullata).
//
// Il minimo-massimo pero' si applica DOPO la stessa regola dei reparti (versoLaMedia): con 1-2
// partite in un ruolo si vale la media di quel ruolo, poi si sale piano. Senza, il 24/11/2026
// Ocirne_1197 stava in difesa con UNA partita (voto 8.40), sopra chi ci aveva giocato 10, 39,
// 73 volte: lo stesso episodio corretto nei reparti il 01/09. Applicata con il permesso di Peppe.
function normalizeRelativa(values){
  const min = Math.min(...values), max = Math.max(...values);
  if(max === min) return values.map(() => 0.5);
  return values.map(v => (v - min) / (max - min));
}

function computeRoleScores(){
  const all = computeRoleAggregates();
  const byRole = {};
  OUTFIELD_ROLES.forEach(role => {
    const pool = all.filter(a => a.role === role);
    if(pool.length === 0){ byRole[role] = []; return; }
    const partite = pool.map(a => a.games);
    const normalize = valori => normalizeRelativa(versoLaMedia(valori, partite));
    const nRating = normalize(pool.map(a => a.ratingAve));
    const nContrib = normalize(pool.map(a => a.contrib));
    const nMotm = normalize(pool.map(a => a.motmRate));
    const nTech = normalize(pool.map(a => a.techEff));
    const nDisc = normalize(pool.map(a => a.redRate));
    // Il numero che si MOSTRA e' un altro (25/11/2026): stesso calcolo e stesse scale fisse del
    // «Reparto per reparto», sulle stesse partite. Il minimo-massimo qui sotto serve solo a
    // scegliere chi va nella casella; scritto sul campo, il primo del ruolo leggeva 100 e il
    // secondo 55 per tre decimi di voto. Il MOTM qui e' una frazione, le scale lo vogliono in %.
    const scala = new Map(rankGroup(pool.map(a => ({ ...a, motmRate: a.motmRate * 100 })))
      .map(a => [a.player_name, a.score]));
    byRole[role] = pool.map((a, i) => ({
      ...a,
      scoreScala: scala.get(a.player_name),
      score: Math.max(0, Math.min(100, 100 * (
        PESI_INDICE.rating * nRating[i] + PESI_INDICE.contrib * nContrib[i] + PESI_INDICE.motm * nMotm[i]
        + PESI_INDICE.tech * nTech[i] - PESI_INDICE.disc * nDisc[i]
      ))),
    })).sort((x, y) => y.score - x.score);
  });
  return byRole;
}

// Giocatori che non fanno più parte del club: esclusi da tutti i suggerimenti di formazione
// (ma restano visibili nelle altre sezioni della dashboard, es. Indice di Forza, che sono storiche).

function computeOutfieldLineup(){
  // Gli ex giocatori sono gia' fuori da DATA.roster: qui non serve rifiltrarli.
  const roster = DATA.roster || [];
  const goalkeeperNames = new Set(roster
    .filter(r => r.gruppo === "PORTIERI" || r.role_effective === "goalkeeper")
    .map(r => r.player_name));
  // I punteggi di ruolo nascono dalle partite archiviate, che includono anche chi non raggiunge
  // la soglia minima di presenze: qui li scartiamo, per restare coerenti con il resto della dashboard.
  const rosterNames = new Set(roster.map(r => r.player_name));
  const byRole = computeRoleScores();
  const assigned = new Set();
  const lineup = { defender: [], midfielder: [], forward: [], trequartista: null };

  const genericRanked = [...POWER_SCORES]
    .filter(s => !goalkeeperNames.has(s.r.player_name))
    .sort((a, b) => b.score - a.score);

  function fillRole(role, count){
    const pool = (byRole[role] || []).filter(c => rosterNames.has(c.player_name) && !goalkeeperNames.has(c.player_name) && !assigned.has(c.player_name));
    const picked = [];
    for(const c of pool){
      if(picked.length >= count) break;
      picked.push(c);
      assigned.add(c.player_name);
    }
    if(picked.length < count){
      for(const s of genericRanked){
        if(picked.length >= count) break;
        if(assigned.has(s.r.player_name)) continue;
        picked.push({
          player_name: s.r.player_name, role, score: s.score, games: 0,
          ratingAve: s.r.rating_ave, contrib: s.contrib, fallback: true,
        });
        assigned.add(s.r.player_name);
      }
    }
    return picked;
  }

  lineup.defender = fillRole("defender", FORMATION_SLOTS.defender);
  lineup.forward = fillRole("forward", FORMATION_SLOTS.forward);
  const midPool = fillRole("midfielder", FORMATION_SLOTS.midfielder + FORMATION_SLOTS.trequartista);
  const sortedByAttack = [...midPool].sort((a, b) => (b.contrib || 0) - (a.contrib || 0));
  lineup.trequartista = sortedByAttack[0] || null;
  lineup.midfielder = midPool.filter(p => p !== lineup.trequartista);

  return lineup;
}

// Sul campo e in tabella: l'indice nel ruolo sulla scala dell'Indice di Forza. Chi e' a stima
// ha gia' l'Indice di Forza generale, che sta sulla stessa scala.
function indiceMostrato(e){ return e.fallback || e.scoreScala === undefined ? e.score : e.scoreScala; }
(function renderFormation(){
  const lineup = computeOutfieldLineup();
  const pitchEl = document.getElementById("pitchField");

  function slotHtml(role, entry, cssRole){
    if(!entry){
      return `<div class="pitch-player"><div class="dot empty">?</div><div class="pname">—</div></div>`;
    }
    const estBadge = entry.fallback ? `<div class="pscore est">stima</div>` : `<div class="pscore">${entry.games}p · ${entry.ratingAve.toFixed(2)}</div>`;
    return `
      <div class="pitch-player player-link" data-player="${entry.player_name}">
        <div class="dot ${cssRole}">${indiceMostrato(entry).toFixed(0)}</div>
        <div class="pname">${entry.player_name}</div>
        ${estBadge}
      </div>`;
  }

  const rows = [];
  rows.push(`<div class="pitch-row">${lineup.forward.map(e => slotHtml("forward", e, "forward")).join("")}</div>`);
  rows.push(`<div class="pitch-row">${slotHtml("trequartista", lineup.trequartista, "trequartista")}</div>`);
  rows.push(`<div class="pitch-row">${lineup.midfielder.map(e => slotHtml("midfielder", e, "midfielder")).join("")}</div>`);
  rows.push(`<div class="pitch-row">${lineup.defender.map(e => slotHtml("defender", e, "defender")).join("")}</div>`);
  rows.push(`<div class="pitch-row"><div class="pitch-player"><div class="dot empty">GK</div><div class="pname">Libero</div><div class="pscore">a rotazione</div></div></div>`);
  pitchEl.innerHTML = rows.join("");

  const tbody = document.querySelector("#formationTable tbody");
  const allSlots = [
    ...lineup.forward.map(e => ({ ...e, roleLabel: "Attacco" })),
    lineup.trequartista ? { ...lineup.trequartista, roleLabel: "Trequartista" } : null,
    ...lineup.midfielder.map(e => ({ ...e, roleLabel: "Centrocampo" })),
    ...lineup.defender.map(e => ({ ...e, roleLabel: "Difesa" })),
  ].filter(Boolean);

  tbody.innerHTML = allSlots.map(e => `
    <tr>
      <td data-label="Ruolo">${e.roleLabel}</td>
      <td data-label="Giocatore"><span class="player-link" data-player="${e.player_name}">${e.player_name}</span></td>
      <td data-label="Indice" class="lb-value">${indiceMostrato(e).toFixed(1)}</td>
      <td data-label="Partite nel ruolo">${e.games}</td>
      <td data-label="Media voto">${e.ratingAve.toFixed(2)}</td>
      <td data-label="Fonte">${e.fallback ? "stima (Indice di Forza generale)" : "dati di ruolo reali"}</td>
      <td class="tel-formazione"><span class="tel-ruolo">${e.roleLabel}</span>`
      + `<span class="tel-chi"><span class="player-link pname" data-player="${e.player_name}">${e.player_name}</span>`
      + `<span class="tel-sotto">${e.games} ${e.games === 1 ? "partita" : "partite"} · media ${e.ratingAve.toFixed(2)}${e.fallback ? " · stima" : ""}</span></span>`
      + `<span class="tel-valore"><b>${indiceMostrato(e).toFixed(1)}</b></span></td>
    </tr>
  `).join("");
})();

// Il testa a testa spiegava poco: confrontava gol e assist come TOTALI di carriera accanto
// a delle percentuali. Con 541 partite contro 96 il piu' anziano vinceva sempre, anche
// rendendo meno. Ora risponde alla domanda vera - perche' uno sta piu' in alto dell'altro -
// spezzando il distacco dell'Indice di Forza nelle voci che lo compongono.
(function renderH2H(){
  const selA = document.getElementById("h2hA");
  const selB = document.getElementById("h2hB");
  const elVerdetto = document.getElementById("h2hVerdetto");
  const elVoci = document.getElementById("h2hVoci");
  const elNote = document.getElementById("h2hNote");
  if(!selA || !selB) return;
  const roster = [...(DATA.roster || [])].sort((a,b)=> a.player_name.localeCompare(b.player_name));
  if(roster.length < 2){
    elVerdetto.parentElement.innerHTML = '<div class="empty">Servono almeno due giocatori con statistiche.</div>';
    return;
  }
  const options = roster.map(r => `<option value="${r.player_name}">${r.player_name}</option>`).join("");
  selA.innerHTML = options;
  selB.innerHTML = options;
  selA.value = roster[0].player_name;
  selB.value = roster[1].player_name;

  const dec2 = v => v.toFixed(2);
  const pc = v => v.toFixed(1) + "%";
  const VOCI = [
    { k:"rating",  eti:"Media voto",           fmt:dec2 },
    { k:"contrib", eti:"Gol+assist a partita", fmt:dec2 },
    { k:"tech",    eti:"Efficienza tecnica",   fmt:v => v.toFixed(1) },
    { k:"motm",    eti:"Migliore in campo",    fmt:v => (100*v).toFixed(1) + "%" },
    { k:"disc",    eti:"Cartellini rossi",     fmt:v => v.toFixed(3) + "/partita" },
  ];

  // L'efficienza tecnica e' l'unica voce composta, ed era anche l'unica opaca: diceva
  // "61.7 contro 49.1" senza far vedere da quale dei tre pezzi nascesse il divario.
  const PEZZI_TECNICA = [
    { k:"passaggi",  eti:"Passaggi riusciti",  su:"sui passaggi tentati" },
    { k:"tiro",      eti:"Realizzazione",      su:"gol sui tiri tentati" },
    { k:"contrasti", eti:"Contrasti vinti",    su:"sui contrasti tentati" },
    // Dal 27/10/2026, solo per i difensori: compare solo se pesa per almeno uno dei due.
    { k:"difesa",    eti:"Gol subiti ogni 90'", su:"in campo, meno sono meglio" },
  ];
  // I gol subiti non sono una percentuale: due decimali e nessun "%".
  const valoreH2H = (v, k) => k === "difesa" ? v.toFixed(2) : pc(v);

  // Minimo, mediana e massimo: senza questo riferimento "7.80 contro 7.50" non si puo'
  // leggere. La mediana e non la media, cosi' un solo valore estremo non la sposta. Si
  // calcola sugli stessi valori mescolati che si mostrano, altrimenti il confronto sarebbe
  // con una rosa diversa da quella a cui appartengono i due numeri.
  function scaleDi(punteggi){
    const s = {};
    [...VOCI, ...PEZZI_TECNICA].forEach(v => {
      const vals = punteggi.map(p => p.grezziMescolati[v.k]).sort((a,b)=>a-b);
      s[v.k] = { min: vals[0], max: vals[vals.length-1],
                 med: vals.length % 2 ? vals[(vals.length-1)/2]
                                      : (vals[vals.length/2 - 1] + vals[vals.length/2]) / 2 };
    });
    return s;
  }

  // Il punto di vista e' SEMPRE il giocatore scelto a sinistra, non chi sta piu' in alto in
  // classifica. Verde vuol dire "quello di sinistra e' in vantaggio in questa voce", rosso
  // "e' in svantaggio". Con il colore ancorato a chi sta sopra, per capire una riga bisognava
  // prima ricordarsi chi dei due fosse il primo: leggibile in teoria, inutile in pratica.
  const COL_PRO = "var(--win,#33c17a)";
  const COL_CONTRO = "var(--loss,#e5566d)";

  // Barra che parte dal centro e va verso chi vince quella voce: a sinistra il giocatore di
  // sinistra, a destra quello di destra. Lunghezza relativa alla voce piu' pesante.
  function barraDivergente(diff, massimo){
    const larghezza = Math.min(50, 50 * Math.abs(diff) / massimo);
    const verso = diff >= 0
      ? `right:50%; background:${COL_PRO};`     // vantaggio di sinistra -> barra a sinistra
      : `left:50%; background:${COL_CONTRO};`;  // vantaggio di destra   -> barra a destra
    return `
      <div style="position:relative; height:6px; background:var(--panel-2,rgba(255,255,255,.06));
                  border-radius:3px; margin:7px 0 6px;">
        <div style="position:absolute; left:50%; top:-2px; bottom:-2px; width:1px;
                    background:var(--border,rgba(255,255,255,.25));"></div>
        <div style="position:absolute; top:0; height:6px; width:${larghezza}%;
                    border-radius:3px; ${verso}"></div>
      </div>`;
  }

  // I punti con accanto il nome di chi li guadagna: il colore da solo non basta, e su un
  // telefono in pieno sole non si distingue affatto.
  function etichettaPunti(diff, sinistra, destra, dim){
    if(Math.abs(diff) < 0.05)
      return `<span style="font-size:${dim}; color:var(--muted); white-space:nowrap;">pari</span>`;
    const chi = diff >= 0 ? sinistra : destra;
    const col = diff >= 0 ? COL_PRO : COL_CONTRO;
    return `<strong style="font-size:${dim}; color:${col}; white-space:nowrap;">
              ${diff >= 0 ? "+" : "−"}${Math.abs(diff).toFixed(1)} punti
              <span style="font-weight:400; font-size:11px; opacity:.85;">a ${chi.r.player_name}</span>
            </strong>`;
  }

  // I pezzi dell'efficienza tecnica, con quanti punti porta ciascuno. La somma torna
  // esatta perche' la voce e' una combinazione lineare dei pezzi e nessuno viene piu'
  // schiacciato ai bordi della scala: se un giorno non tornasse, il test se ne accorge.
  //
  // DIFETTO CORRETTO IL 27/10/2026: qui c'erano sempre i pesi dell'ATTACCO (PESI_TECNICA)
  // e i grezzi mescolati, qualunque fosse il reparto dei due. Il totale tornava lo stesso -
  // i punti si ripartiscono in proporzione - ma la ripartizione era falsa per chiunque non
  // fosse attaccante: a un difensore i contrasti pesavano il 10% invece del 40%, e i gol
  // subiti (30%) non c'erano proprio. Ora ogni giocatore porta i punti dei SUOI pezzi, gli
  // stessi del riquadro della colonna Tecnica (pezziTecnicaMisti).
  // I VALORI scritti sotto ogni pezzo sono quelli che generano i punti: gia' corretti per il
  // numero di prove e mescolati fra storico e forma, gli stessi del riquadro della colonna
  // Tecnica. Fino al 28/10/2026 qui c'erano le percentuali grezze, e nel 30% delle righe i
  // punti andavano a chi mostrava il valore peggiore ("0,0% contro 29,0%, +1,6 a chi ha lo
  // 0%"): il conto era giusto, ma lo 0% su quattro tiri vale la media del club, e la riga
  // non lo diceva. Anche gli estremi della rosa in fondo sono calcolati sugli stessi valori.
  function pezziTecnica(alto, basso, punteggi, totale){
    // I punti si ripartiscono in proporzione a quanto ciascun pezzo contribuisce alla
    // differenza di efficienza tecnica. E' esatto per costruzione: l'efficienza e' una
    // combinazione lineare dei tre, quindi i loro scarti pesati SONO la differenza.
    //
    // Dividere invece per l'ampiezza della scala sembra piu' diretto e non torna: la parte
    // storica e quella di forma vengono normalizzate su intervalli che non coincidono, e
    // chi esce dai bordi viene schiacciato. Ripartire il totale realmente ottenuto assorbe
    // entrambe le cose senza inventare niente.
    const puntiDi = s => new Map(pezziTecnicaMisti(s.tecnica, s.r.gruppo).map(z => [z.chiave, z]));
    const A = puntiDi(alto), B = puntiDi(basso);
    const contributi = PEZZI_TECNICA
      .filter(p => A.get(p.k).peso > 0 || B.get(p.k).peso > 0)
      .map(p => ({
        p, quota: A.get(p.k).punti - B.get(p.k).punti,
        pesoA: A.get(p.k).peso, pesoB: B.get(p.k).peso,
        a: daScalaTecnica(A.get(p.k).quota, p.k), b: daScalaTecnica(B.get(p.k).quota, p.k),
      }));
    // Gli estremi della rosa sugli stessi valori contati, non sui grezzi.
    const contati = punteggi.map(puntiDi);
    const estremi = k => {
      const v = contati.map(m => daScalaTecnica(m.get(k).quota, k));
      return { min: Math.min(...v), max: Math.max(...v) };
    };
    const scale = { passaggi: estremi("passaggi"), tiro: estremi("tiro"),
                    contrasti: estremi("contrasti"), difesa: estremi("difesa") };
    const totQuote = contributi.reduce((t, c) => t + c.quota, 0);
    if(Math.abs(totQuote) < 1e-9) return "";
    const righe = contributi
      .map(c => ({ ...c, diff: totale * c.quota / totQuote }))
      .sort((x, y) => y.diff - x.diff);
    const somma = righe.reduce((t, r) => t + r.diff, 0);
    const maxPezzo = Math.max(...righe.map(r => Math.abs(r.diff)), 0.01);
    return `
      <details style="margin-top:8px;">
        <summary style="font-size:11.5px; color:var(--muted); cursor:pointer;">
          Da dove arrivano questi ${Math.abs(totale).toFixed(1)} punti</summary>
        <div style="margin:8px 0 2px; padding-left:12px; border-left:2px solid var(--panel-2,rgba(255,255,255,.10));">
          ${righe.map(r => `
            <div style="padding:6px 0;">
              <div style="display:flex; justify-content:space-between; gap:10px; font-size:12px;">
                <span>${r.p.eti}
                  <span style="color:var(--muted); font-size:10.5px;">
                    — ${r.p.su}, pesa ${r.pesoA === r.pesoB
                        ? (100 * r.pesoA).toFixed(0) + "%"
                        : `${(100 * r.pesoA).toFixed(0)}% a ${alto.r.player_name}, ${(100 * r.pesoB).toFixed(0)}% a ${basso.r.player_name}`}</span>
                </span>
                ${etichettaPunti(r.diff, alto, basso, "12px")}
              </div>
              ${barraDivergente(r.diff, maxPezzo)}
              <div style="font-size:10.5px; color:var(--muted);">
                <strong style="color:${r.diff >= 0 ? COL_PRO : COL_CONTRO};">${valoreH2H(r.a, r.p.k)}</strong>
                contro ${valoreH2H(r.b, r.p.k)}
              </div>
            </div>`).join("")}
          <div style="font-size:10.5px; color:var(--muted); padding-top:5px; opacity:.8;">
            I ${righe.length === 4 ? "quattro" : "tre"} sommano a ${somma >= 0 ? "+" : "−"}${Math.abs(somma).toFixed(1)} punti.
            Nella rosa: passaggi ${pc(scale.passaggi.min)}–${pc(scale.passaggi.max)},
            realizzazione ${pc(scale.tiro.min)}–${pc(scale.tiro.max)},
            contrasti ${pc(scale.contrasti.min)}–${pc(scale.contrasti.max)}${righe.some(r => r.p.k === "difesa")
              ? `, gol subiti ogni 90' ${scale.difesa.min.toFixed(2)}–${scale.difesa.max.toFixed(2)}` : ""}.
            I pesi sono quelli del reparto di ciascuno, e i valori sono già corretti per il
            numero di prove: pochi tiri o pochi passaggi valgono quasi la media del club.
          </div>
        </div>
      </details>`;
  }

  function draw(){
    const nomeA = selA.value, nomeB = selB.value;
    if(nomeA === nomeB){
      elVerdetto.innerHTML = '<div class="empty">Scegli due giocatori diversi.</div>';
      elVoci.innerHTML = ""; elNote.innerHTML = "";
      return;
    }
    const punteggi = computeBlendedScores(formWindow, formWeight);
    const sA = punteggi.find(s => s.r.player_name === nomeA);
    const sB = punteggi.find(s => s.r.player_name === nomeB);
    if(!sA || !sB){ elVerdetto.innerHTML = '<div class="empty">Dati non disponibili.</div>'; return; }

    // L'ordine e' quello dei due menu, non quello della classifica: chi si sceglie a
    // sinistra resta a sinistra. Tutto il resto della sezione e' letto dal suo punto di
    // vista, cosi' verde significa sempre "questo qui e' in vantaggio".
    const alto = sA, basso = sB;
    const distacco = alto.blendedScore - basso.blendedScore;

    const scale = scaleDi(punteggi);
    const righe = VOCI.map(v => {
      const punti = k => 100 * PESI_INDICE[v.k] * (k.vociMescolate[v.k] || 0) * (v.k === "disc" ? -1 : 1);
      return { v, diff: punti(alto) - punti(basso),
               grezzoA: alto.grezziMescolati[v.k], grezzoB: basso.grezziMescolati[v.k],
               carrieraA: alto.grezziCarriera[v.k], carrieraB: basso.grezziCarriera[v.k] };
    }).sort((x,y) => y.diff - x.diff);

    const somma = righe.reduce((t,r) => t + r.diff, 0);
    const maxAss = Math.max(...righe.map(r => Math.abs(r.diff)), 0.01);

    const avanti = distacco >= 0;
    elVerdetto.innerHTML = `
      <div style="font-size:15px; line-height:1.5;">
        <strong>${alto.r.player_name}</strong> sta
        <strong style="color:${avanti ? COL_PRO : COL_CONTRO};">${Math.abs(distacco).toFixed(1)} punti</strong>
        ${avanti ? "sopra" : "sotto"} <strong>${basso.r.player_name}</strong>
        <span style="color:var(--muted); font-size:13px;">
          (${alto.blendedScore.toFixed(1)} contro ${basso.blendedScore.toFixed(1)})</span>
      </div>
      <div style="font-size:12px; color:var(--muted); margin-top:4px;">
        Ecco da dove arriva quel distacco, voce per voce. In
        <span style="color:${COL_PRO};">verde</span> dove ${alto.r.player_name} è in vantaggio, in
        <span style="color:${COL_CONTRO};">rosso</span> dove è in svantaggio. I pezzi sommano al
        distacco: non resta niente di inspiegato.
      </div>`;

    // Le barre partivano tutte da sinistra e il colore non bastava a dire chi stesse
    // vincendo quella voce. Ora divergono da un asse centrale - a destra chi sta piu' in
    // alto, a sinistra l'altro - e accanto ai punti c'e' scritto il nome. Il colore aiuta,
    // ma non e' l'unica cosa che porta l'informazione.
    elVoci.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;
                  font-size:11.5px; margin:14px 0 2px; padding-bottom:6px;
                  border-bottom:1px solid var(--panel-2,rgba(255,255,255,.10));">
        <span><strong>◀ ${alto.r.player_name}</strong></span>
        <span style="color:var(--muted); opacity:.8;">chi guadagna punti</span>
        <span><strong>${basso.r.player_name} ▶</strong></span>
      </div>` + righe.map(r => {
      const s = scale[r.v.k];
      const f = r.v.fmt;
      // Il numero sopra e' mescolato con la forma recente, quello di carriera no: se
      // coincidono (nessuno dei due ha abbastanza partite recenti, o la forma non li ha
      // spostati) mostrarli entrambi sarebbe solo rumore, percio' la riga in piu' compare
      // solo quando dicono davvero cose diverse. Risponde alla domanda "perche' qui la media
      // non e' quella della scheda del giocatore", che senza questo non aveva risposta.
      const mostraCarriera = f(r.carrieraA) !== f(r.grezzoA) || f(r.carrieraB) !== f(r.grezzoB);
      return `
      <div style="padding:10px 0; border-bottom:1px solid var(--panel-2,rgba(255,255,255,.06));">
        <div style="display:flex; justify-content:space-between; align-items:baseline; gap:10px;">
          <span style="font-size:13.5px;">${r.v.eti}</span>
          ${etichettaPunti(r.diff, alto, basso, "13.5px")}
        </div>
        ${barraDivergente(r.diff, maxAss)}
        <div style="font-size:11.5px; color:var(--muted);">
          <strong style="color:${r.diff >= 0 ? COL_PRO : COL_CONTRO};">${f(r.grezzoA)}</strong>
          contro ${f(r.grezzoB)}
          <span style="opacity:.75;"> · nella rosa da ${f(s.min)} a ${f(s.max)}, mediana ${f(s.med)}</span>
        </div>
        ${mostraCarriera ? `
        <div style="font-size:10px; color:var(--muted); opacity:.65; margin-top:2px;">
          di sola carriera (senza la forma recente): ${f(r.carrieraA)} contro ${f(r.carrieraB)}
        </div>` : ""}
        ${r.v.k === "tech" ? pezziTecnica(alto, basso, punteggi, r.diff) : ""}
      </div>`;
    }).join("");

    // Chi e' ultimo della rosa in una voce perde TUTTO il peso di quella voce: e' l'effetto
    // della scala, non della bravura, e va detto perche' gonfia i distacchi.
    const note = [];
    const vicino = (x, y) => Math.abs(x - y) < 1e-9;
    righe.forEach(r => {
      const s = scale[r.v.k];
      [[alto, r.grezzoA], [basso, r.grezzoB]].forEach(([chi, val]) => {
        if(vicino(val, s.min) && r.v.k !== "disc" && Math.abs(r.diff) > 1)
          note.push(`<strong>${chi.r.player_name}</strong> è il più basso della rosa in <strong>${r.v.eti.toLowerCase()}</strong>:
                     quella voce gli costa tutto il suo peso, quindi il distacco è più marcato di quanto dicano i numeri veri.`);
      });
    });
    if(Math.abs(somma - distacco) > 0.15)
      note.push(`Le voci sommano a ${somma.toFixed(1)} invece di ${distacco.toFixed(1)}: uno dei due punteggi
                 tocca il fondo o il tetto della scala 0-100.`);
    if(!alto.formAvailable || !basso.formAvailable)
      note.push(`Uno dei due non ha partite archiviate nella finestra scelta: per lui il punteggio è tutto storico.`);
    elNote.innerHTML = note.length
      ? note.map(t => `<div style="font-size:11.5px; color:var(--muted); line-height:1.5; margin-top:6px;">⚠︎ ${t}</div>`).join("")
      : "";
  }

  selA.addEventListener("change", draw);
  selB.addEventListener("change", draw);
  // L'Indice di Forza chiama questo aggancio quando cambiano finestra o peso della forma,
  // cosi' il confronto spiega sempre il distacco che si sta guardando davvero.
  ridisegnaConfronto = draw;
  draw();
})();

// ---- Riepilogo periodo (wrapped) ----
(function renderWrapped(){
  const el = document.getElementById("wrappedGrid");
  const matches = DATA.matches || [];
  if(matches.length === 0){
    el.innerHTML = '<div class="empty">Nessuna partita tracciata ancora.</div>';
    return;
  }
  const totalGoalsFor = matches.reduce((s,m)=>s+m.goals_for,0);
  const totalGoalsAgainst = matches.reduce((s,m)=>s+m.goals_against,0);
  const wins = matches.filter(m=>m.win).length;
  const ties = matches.filter(m=>m.tie).length;
  const losses = matches.filter(m=>!m.win && !m.tie).length;
  const bestWin = [...matches].filter(m=>m.win).sort((a,b)=> (b.goals_for-b.goals_against)-(a.goals_for-a.goals_against))[0];
  const worstLoss = [...matches].filter(m=>!m.win && !m.tie).sort((a,b)=> (a.goals_for-a.goals_against)-(b.goals_for-b.goals_against))[0];

  // capocannoniere e MVP nel periodo tracciato (solo partite con dettaglio giocatori)
  const perPlayer = {};
  matches.forEach(m => {
    (DATA.matchPlayers[m.match_id] || []).forEach(p => {
      if(!p.player_name) return;
      if(!perPlayer[p.player_name]) perPlayer[p.player_name] = { goals:0, assists:0, mom:0 };
      perPlayer[p.player_name].goals += p.goals;
      perPlayer[p.player_name].assists += p.assists;
      perPlayer[p.player_name].mom += p.mom ? 1 : 0;
    });
  });
  const topScorerPeriod = Object.entries(perPlayer).sort((a,b)=> b[1].goals - a[1].goals)[0];
  const mvpPeriod = Object.entries(perPlayer).sort((a,b)=> b[1].mom - a[1].mom)[0];

  // Strisce e porta inviolata. Si calcolano scorrendo le partite in ordine di gioco: il
  // record e' il piu' lungo mai raggiunto, la striscia in corso quella che sta durando
  // adesso. Le due cose coincidono solo finche' il record e' quello attuale.
  const inOrdine = matches.slice().sort((a, b) => (a.ts || 0) - (b.ts || 0));
  let recordV = 0, recordI = 0, correnteV = 0, correnteI = 0;
  inOrdine.forEach(m => {
    correnteV = m.win ? correnteV + 1 : 0;
    correnteI = m.loss ? 0 : correnteI + 1;
    recordV = Math.max(recordV, correnteV);
    recordI = Math.max(recordI, correnteI);
  });
  const inviolate = inOrdine.filter(m => (m.goals_against || 0) === 0).length;
  const ultima = inOrdine[inOrdine.length - 1];
  const strisciaOra = !ultima ? "—"
    : correnteV >= 2 ? `${correnteV} vittorie di fila`
    : correnteI >= 2 ? `${correnteI} risultati utili`
    : ultima.win ? "1 vittoria" : (ultima.loss ? "nessuna, ultima persa" : "1 pareggio");

  const cards = [
    ["Partite tracciate", matches.length],
    ["Bilancio nel periodo", `${wins}V ${ties}P ${losses}S`],
    ["Gol fatti / subiti", `${totalGoalsFor} / ${totalGoalsAgainst}`],
    ["Striscia di vittorie (record)", recordV > 0 ? `${recordV} di fila` : "-"],
    ["Imbattibilità (record)", recordI > 0 ? `${recordI} partite` : "-"],
    ["Striscia in corso", strisciaOra],
    ["Porta inviolata", matches.length ? `${inviolate} partite · ${Math.round(100 * inviolate / matches.length)}%` : "-"],
    ["Miglior vittoria", bestWin ? `${bestWin.goals_for}-${bestWin.goals_against} vs ${bestWin.opponent_name||"?"}` : "-"],
    ["Peggior sconfitta", worstLoss ? `${worstLoss.goals_for}-${worstLoss.goals_against} vs ${worstLoss.opponent_name||"?"}` : "-"],
    ["Capocannoniere del periodo", topScorerPeriod && topScorerPeriod[1].goals > 0 ? `${topScorerPeriod[0]} (${topScorerPeriod[1].goals} gol)` : "-"],
    ["MVP del periodo (MOTM)", mvpPeriod && mvpPeriod[1].mom > 0 ? `${mvpPeriod[0]} (${mvpPeriod[1].mom})` : "-"],
  ];
  el.innerHTML = cards.map(([label, value]) => `
    <div class="wrapped-card"><div class="label">${label}</div><div class="value">${value}</div></div>
  `).join("");
})();

// ---- Dati squadra (01/12/2026) ----
// La scheda di un giocatore rifatta per la squadra intera: le pagelle di tutti sommate,
// partita per partita. Tiri, passaggi e contrasti sono dei giocatori veri (EA non conta la
// CPU, ne' per noi ne' per loro); i gol sono quelli della partita. Vedi README, «Dati squadra».
// I conti stanno in squadraConti(), separati dal disegno; test_squadra.js li rifa' da capo
// partendo dalle partite e confronta con quel che la pagina stampa.
function squadraPartite(periodo){
  const tutte = DATA.matches || [];   // gia' dalla piu' recente
  if(periodo === "dieci") return tutte.slice(0, 10);
  if(periodo === "mese"){
    // Trenta giorni contati dall'ultima partita, non da oggi: su un titolo chiuso "da oggi"
    // darebbe sempre zero.
    const ultima = tutte.length ? (tutte[0].ts || 0) : 0;
    return tutte.filter(m => (m.ts || 0) > ultima - 30 * 86400);
  }
  return tutte.slice();
}
function squadraConti(partite){
  const somma = (lista, f) => lista.reduce((t, x) => t + (Number(f(x)) || 0), 0);
  const pagelle = partite.flatMap(m => DATA.matchPlayers[m.match_id] || []);
  const voti = pagelle.map(p => p.rating).filter(v => v > 0);
  const conAvv = partite.filter(m => m.opp_players != null && m.opp_shots != null);
  const pagelleAvv = conAvv.flatMap(m => DATA.matchPlayers[m.match_id] || []);
  return {
    partite: partite.length,
    vinte: partite.filter(m => m.win).length,
    pari: partite.filter(m => m.tie).length,
    perse: partite.filter(m => !m.win && !m.tie).length,
    golFatti: somma(partite, m => m.goals_for),
    golSubiti: somma(partite, m => m.goals_against),
    golGiocatori: somma(pagelle, p => p.goals),
    assist: somma(pagelle, p => p.assists),
    tiri: somma(pagelle, p => p.shots),
    passaggiRiusciti: somma(pagelle, p => p.passes_made),
    passaggiTentati: somma(pagelle, p => p.pass_attempts),
    contrastiRiusciti: somma(pagelle, p => p.tackles_made),
    contrastiTentati: somma(pagelle, p => p.tackle_attempts),
    parate: somma(pagelle, p => p.saves),
    rossi: somma(pagelle, p => p.red_cards),
    inviolate: partite.filter(m => (m.goals_against || 0) === 0).length,
    mediaVoto: voti.length ? somma(voti, v => v) / voti.length : null,
    // Noi contro loro: solo le partite con i totali dell'avversario, per tutte e due le parti.
    confronto: {
      partite: conAvv.length,
      noi: {
        giocatori: somma(conAvv, m => m.own_players), gol: somma(conAvv, m => m.goals_for),
        tiri: somma(pagelleAvv, p => p.shots),
        passaggiRiusciti: somma(pagelleAvv, p => p.passes_made), passaggiTentati: somma(pagelleAvv, p => p.pass_attempts),
        contrastiRiusciti: somma(pagelleAvv, p => p.tackles_made), contrastiTentati: somma(pagelleAvv, p => p.tackle_attempts),
      },
      loro: {
        giocatori: somma(conAvv, m => m.opp_players), gol: somma(conAvv, m => m.goals_against),
        tiri: somma(conAvv, m => m.opp_shots),
        passaggiRiusciti: somma(conAvv, m => m.opp_passes_made), passaggiTentati: somma(conAvv, m => m.opp_pass_attempts),
        contrastiRiusciti: somma(conAvv, m => m.opp_tackles_made), contrastiTentati: somma(conAvv, m => m.opp_tackle_attempts),
      },
    },
  };
}
function squadraPct(parte, tutto){ return tutto > 0 ? (100 * parte / tutto).toFixed(1) + "%" : "-"; }
function squadraMedia(tot, n){ return n > 0 ? (tot / n).toFixed(1) : "-"; }
(function renderSquadra(){
  const schedaEl = document.getElementById("squadraScheda");
  if(!schedaEl) return;
  const filtro = document.getElementById("squadraFiltro");
  function disegna(periodo){
    const partite = squadraPartite(periodo);
    const c = squadraConti(partite);
    const n = c.partite;
    if(n === 0){
      schedaEl.innerHTML = '<div class="empty">Nessuna partita in questo periodo.</div>';
    } else {
      const voci = [
        ["Partite", n],
        ["Bilancio", `${c.vinte}V ${c.pari}P ${c.perse}S`],
        ["% vittorie", squadraPct(c.vinte, n)],
        ["Media voto", c.mediaVoto == null ? "-" : c.mediaVoto.toFixed(2)],
        ["Gol fatti", `${c.golFatti} · ${squadraMedia(c.golFatti, n)} a partita`],
        ["Gol subiti", `${c.golSubiti} · ${squadraMedia(c.golSubiti, n)} a partita`],
        ["Assist", `${c.assist} · ${squadraPct(c.assist, c.golGiocatori)} dei gol`],
        ["Tiri a partita", squadraMedia(c.tiri, n)],
        ["% tiri in gol", squadraPct(c.golFatti, c.tiri)],
        ["Passaggi riusciti a partita", squadraMedia(c.passaggiRiusciti, n)],
        ["Passaggi tentati a partita", squadraMedia(c.passaggiTentati, n)],
        ["% passaggi", squadraPct(c.passaggiRiusciti, c.passaggiTentati)],
        ["Contrasti riusciti a partita", squadraMedia(c.contrastiRiusciti, n)],
        ["% contrasti", squadraPct(c.contrastiRiusciti, c.contrastiTentati)],
        ["Porta inviolata", `${c.inviolate} · ${squadraPct(c.inviolate, n)}`],
        ["Parate (portiere vero)", c.parate],
        ["Cartellini rossi", c.rossi],
      ];
      schedaEl.innerHTML = voci.map(([k, v]) =>
        `<div class="wrapped-card" data-voce="${k}"><div class="label">${k}</div><div class="value">${v}</div></div>`).join("");
    }

    const cf = c.confronto, noi = cf.noi, loro = cf.loro, k = cf.partite;
    document.getElementById("squadraConfrontoSub").textContent = k === n
      ? `su ${k} partite`
      : `su ${k} partite di ${n}: nelle altre EA non ha mandato i numeri dell'avversario`;
    const righe = [
      ["Giocatori veri in campo", squadraMedia(noi.giocatori, k), squadraMedia(loro.giocatori, k)],
      ["Gol a partita", squadraMedia(noi.gol, k), squadraMedia(loro.gol, k)],
      ["Tiri a partita", squadraMedia(noi.tiri, k), squadraMedia(loro.tiri, k)],
      ["% tiri in gol", squadraPct(noi.gol, noi.tiri), squadraPct(loro.gol, loro.tiri)],
      ["Passaggi riusciti a partita", squadraMedia(noi.passaggiRiusciti, k), squadraMedia(loro.passaggiRiusciti, k)],
      ["% passaggi", squadraPct(noi.passaggiRiusciti, noi.passaggiTentati), squadraPct(loro.passaggiRiusciti, loro.passaggiTentati)],
      ["Contrasti riusciti a partita", squadraMedia(noi.contrastiRiusciti, k), squadraMedia(loro.contrastiRiusciti, k)],
      ["% contrasti", squadraPct(noi.contrastiRiusciti, noi.contrastiTentati), squadraPct(loro.contrastiRiusciti, loro.contrastiTentati)],
    ];
    document.querySelector("#squadraConfronto tbody").innerHTML = k === 0
      ? '<tr><td colspan="3" class="empty">Nessuna partita con i numeri dell\'avversario in questo periodo.</td></tr>'
      : righe.map(([voce, a, b]) => `<tr data-voce="${voce}"><td>${voce}</td><td>${a}</td><td>${b}</td></tr>`).join("");
  }
  filtro.addEventListener("click", (e) => {
    const b = e.target.closest("[data-periodo]");
    if(!b) return;
    filtro.querySelectorAll("[data-periodo]").forEach(x => {
      const si = x === b;
      x.classList.toggle("active", si);
      x.setAttribute("aria-selected", si ? "true" : "false");
    });
    disegna(b.dataset.periodo);
  });
  disegna("tutte");

  // Carriera della squadra: calcolata in Python su tutti i titoli (questa pagina ha le
  // partite del suo titolo soltanto).
  const carr = (DATA.carriera && DATA.carriera.squadra) || [];
  document.querySelector("#squadraCarriera tbody").innerHTML = carr.length === 0
    ? '<tr><td colspan="9" class="empty">Nessun titolo con partite archiviate.</td></tr>'
    : carr.map(t => `<tr data-titolo="${escHtml(t.titolo)}">
        <td>${escHtml(t.titolo)}</td><td>${t.partite}</td><td>${t.vinte}-${t.pari}-${t.perse}</td>
        <td>${squadraPct(t.vinte, t.partite)}</td>
        <td>${squadraMedia(t.gol_fatti, t.partite)}</td><td>${squadraMedia(t.gol_subiti, t.partite)}</td>
        <td>${squadraPct(t.gol_fatti, t.tiri)}</td><td>${squadraPct(t.passaggi_riusciti, t.passaggi_tentati)}</td>
        <td>${t.media_voto == null ? "-" : t.media_voto.toFixed(2)}</td></tr>`).join("");
})();

// ---- Grafici con le voci da scegliere (10/12/2026) ----
// Tre grafici, provati prima su un prototipo e approvati da Peppe: l'andamento di un giocatore
// contro la squadra (Giocatori), due voci legate fra loro a confronto (Giocatori), la squadra
// nel tempo (Dati squadra). Vedi README, «Grafici con le voci da scegliere».
//
// I conti stanno in graficiAndamento(), graficiConfronto() e graficiSquadra(), separati dal
// disegno, e finiscono anche nella tabella «Vedi i numeri» sotto ogni grafico: test_grafici.js
// li rifa' da capo partendo da DATA.matches e DATA.matchPlayers e confronta con quelle tabelle,
// per ogni voce, ogni finestra e ogni giocatore.
//
// Tre regole valgono per tutti e tre:
// - una media e' la somma dei numeratori divisa per la somma dei denominatori: per le
//   percentuali e' riusciti / tentati sui totali, non la media delle percentuali di ogni partita
//   (una partita con un tiro solo pesava quanto una con dieci);
// - le finestre sono 10 partite, 20 partite o tutto; una finestra di N si disegna solo quando le
//   partite sono almeno N, «tutto» dalla quinta (GRAF_MIN_TUTTO): prima sono una o due partite e
//   la linea oscilla a caso;
// - un punto per serata, non uno per partita: con 444 partite la linea per partita era solo
//   rumore (visto sul prototipo).
const GRAF_MIN_TUTTO = 5;
const GRAF_FINESTRE = [["10", "10 partite"], ["20", "20 partite"], ["tutto", "Tutto"]];
const graf = { serie: ["#4f9bf5", "#e76624", "#00a888"] };   // validati: vedi README

// Le voci di un giocatore, su una riga {m, p} (la partita e la sua pagella).
const GRAF_VOCI_GIOCATORE = [
  ["Rendimento", {
    voto: { t: "Voto", num: x => x.p.rating > 0 ? x.p.rating : 0, den: x => x.p.rating > 0 ? 1 : 0, d: 2 },
    motm: { t: "% migliore in campo", num: x => 100 * (Number(x.p.mom) || 0), den: () => 1, d: 1, pct: 1 } }],
  ["Attacco", {
    gol:  { t: "Gol", num: x => x.p.goals || 0, den: () => 1, d: 2 },
    ass:  { t: "Assist", num: x => x.p.assists || 0, den: () => 1, d: 2 },
    ga:   { t: "Gol + assist", num: x => (x.p.goals || 0) + (x.p.assists || 0), den: () => 1, d: 2 },
    part: { t: "% gol della squadra in cui c'entra", num: x => 100 * ((x.p.goals || 0) + (x.p.assists || 0)), den: x => x.m.goals_for || 0, d: 1, pct: 1 },
    tiri: { t: "Tiri", num: x => x.p.shots || 0, den: () => 1, d: 2 },
    conv: { t: "% tiri in gol", num: x => 100 * (x.p.goals || 0), den: x => x.p.shots || 0, d: 1, pct: 1 } }],
  ["Costruzione", {
    pt:   { t: "Passaggi tentati", num: x => x.p.pass_attempts || 0, den: () => 1, d: 1 },
    pr:   { t: "Passaggi riusciti", num: x => x.p.passes_made || 0, den: () => 1, d: 1 },
    pp:   { t: "% passaggi riusciti", num: x => 100 * (x.p.passes_made || 0), den: x => x.p.pass_attempts || 0, d: 1, pct: 1 } }],
  ["Difesa", {
    ct:   { t: "Contrasti tentati", num: x => x.p.tackle_attempts || 0, den: () => 1, d: 2 },
    cr:   { t: "Contrasti vinti", num: x => x.p.tackles_made || 0, den: () => 1, d: 2 },
    cp:   { t: "% contrasti vinti", num: x => 100 * (x.p.tackles_made || 0), den: x => x.p.tackle_attempts || 0, d: 1, pct: 1 } }],
  // Il risultato della squadra nelle partite in cui c'era lui: la linea di riferimento e' la
  // squadra in tutte le partite, non la media delle pagelle (pesata su quanti erano in campo).
  ["La squadra quando gioca lui", {
    sv:   { t: "% vittorie", num: x => x.m.win ? 100 : 0, den: () => 1, d: 1, pct: 1, sq: 1 },
    spt:  { t: "Punti per partita", num: x => x.m.win ? 3 : x.m.tie ? 1 : 0, den: () => 1, d: 2, sq: 1 },
    sgf:  { t: "Gol fatti dalla squadra", num: x => x.m.goals_for || 0, den: () => 1, d: 2, sq: 1 },
    sgs:  { t: "Gol subiti dalla squadra", num: x => x.m.goals_against || 0, den: () => 1, d: 2, sq: 1 },
    sdr:  { t: "Differenza reti", num: x => (x.m.goals_for || 0) - (x.m.goals_against || 0), den: () => 1, d: 2, sq: 1, neg: 1 } }],
];
const GRAF_VG = Object.assign({}, ...GRAF_VOCI_GIOCATORE.map(g => g[1]));

// Le coppie del confronto: solo quelle che rispondono a una domanda (Peppe, 10/12/2026: con due
// voci libere «tiri e voto» non dice niente). q = le zone [↖, ↗, ↙, ↘].
const GRAF_COPPIE = [
  { t: "Tiri e gol: chi finalizza", x: "tiri", y: "gol", q: ["segna tanto con pochi tiri", "tira tanto e segna tanto", "tira poco e segna poco", "tira tanto, segna poco"] },
  { t: "Tiri e precisione: quanto tira e quanto bene", x: "tiri", y: "conv", q: ["pochi tiri ma precisi", "tira tanto ed è preciso", "pochi tiri, poco precisi", "tira tanto, sbaglia tanto"] },
  { t: "Gol e assist: finalizzatore o rifinitore", x: "gol", y: "ass", q: ["rifinitore", "segna e fa segnare", "poco dentro i gol", "finalizzatore"] },
  { t: "Passaggi riusciti e assist: la manovra diventa occasioni?", x: "pr", y: "ass", q: ["pochi passaggi, tanti assist", "costruisce e rifinisce", "poco nella manovra", "fa girare palla, pochi assist"] },
  { t: "Passaggi tentati e precisione", x: "pt", y: "pp", q: ["pochi passaggi, precisi", "tanti passaggi e precisi", "pochi passaggi, imprecisi", "tanti passaggi, ne perde"] },
  { t: "Contrasti tentati e vinti: quanto difende e quanto bene", x: "ct", y: "cp", q: ["pochi contrasti ma vinti", "difende tanto e bene", "pochi contrasti, persi", "tanti contrasti, ne perde"] },
  { t: "Con lui in campo: gol fatti e subiti dalla squadra", x: "sgf", y: "sgs", q: ["si segna poco e si subisce tanto", "si segna tanto e si subisce tanto", "si segna poco e si subisce poco", "si segna tanto e si subisce poco"] },
];

// Le voci della squadra, su una partita. Tiri, passaggi e contrasti nostri sono la somma delle
// pagelle (come in Dati squadra). Le voci con `avv` usano solo le partite in cui EA ha mandato
// anche i numeri dell'avversario, per tutte e due le parti: stessa regola di «Noi contro loro».
function grafSomma(m, campo){
  return (DATA.matchPlayers[m.match_id] || []).reduce((t, p) => t + (Number(p[campo]) || 0), 0);
}
const GRAF_VOCI_SQUADRA = [
  ["Risultati", {
    pti: { t: "Punti per partita", d: 2, lati: [["Punti", m => m.win ? 3 : m.tie ? 1 : 0, () => 1]] },
    vit: { t: "% vittorie", d: 1, pct: 1, lati: [["Vittorie", m => m.win ? 100 : 0, () => 1]] },
    dr:  { t: "Differenza reti", d: 2, neg: 1, lati: [["Differenza reti", m => (m.goals_for || 0) - (m.goals_against || 0), () => 1]] },
    cs:  { t: "% partite senza subire gol", d: 1, pct: 1, lati: [["Senza subire gol", m => (m.goals_against || 0) === 0 ? 100 : 0, () => 1]] } }],
  ["Gol e tiri", {
    gol:  { t: "Gol fatti e subiti", d: 2, lati: [["Noi", m => m.goals_for || 0, () => 1], ["Loro", m => m.goals_against || 0, () => 1]] },
    tiri: { t: "Tiri", d: 1, avv: 1, lati: [["Noi", m => grafSomma(m, "shots"), () => 1], ["Loro", m => m.opp_shots || 0, () => 1]] },
    conv: { t: "% tiri in gol", d: 1, pct: 1, avv: 1, lati: [["Noi", m => 100 * (m.goals_for || 0), m => grafSomma(m, "shots")], ["Loro", m => 100 * (m.goals_against || 0), m => m.opp_shots || 0]] } }],
  ["Gioco", {
    pr: { t: "Passaggi riusciti", d: 1, avv: 1, lati: [["Noi", m => grafSomma(m, "passes_made"), () => 1], ["Loro", m => m.opp_passes_made || 0, () => 1]] },
    pp: { t: "% passaggi riusciti", d: 1, pct: 1, avv: 1, lati: [["Noi", m => 100 * grafSomma(m, "passes_made"), m => grafSomma(m, "pass_attempts")], ["Loro", m => 100 * (m.opp_passes_made || 0), m => m.opp_pass_attempts || 0]] },
    ct: { t: "Contrasti tentati", d: 1, avv: 1, lati: [["Noi", m => grafSomma(m, "tackle_attempts"), () => 1], ["Loro", m => m.opp_tackle_attempts || 0, () => 1]] },
    cp: { t: "% contrasti vinti", d: 1, pct: 1, avv: 1, lati: [["Noi", m => 100 * grafSomma(m, "tackles_made"), m => grafSomma(m, "tackle_attempts")], ["Loro", m => 100 * (m.opp_tackles_made || 0), m => m.opp_tackle_attempts || 0]] } }],
];
const GRAF_VS = Object.assign({}, ...GRAF_VOCI_SQUADRA.map(g => g[1]));

function grafMedia(lista, num, den){
  let n = 0, d = 0;
  for(const x of lista){ n += num(x); d += den(x); }
  return d > 0 ? n / d : null;
}
function grafFinestra(lista, j, fin){ return lista.slice(fin === "tutto" ? 0 : Math.max(0, j - Number(fin) + 1), j + 1); }
function grafPronta(j, fin){ return j + 1 >= (fin === "tutto" ? GRAF_MIN_TUTTO : Number(fin)); }
function grafNumero(v, V){
  if(v == null || !isFinite(v)) return "-";
  return v.toLocaleString("it-IT", { minimumFractionDigits: V.d, maximumFractionDigits: V.d }) + (V.pct ? "%" : "");
}
function grafHaAvversario(m){ return m.opp_players != null && m.opp_shots != null; }

// Le serate in ordine di tempo, ognuna con le sue partite in ordine (le partite senza serata,
// cioe' senza orario, restano una serata a se').
// Due sessioni nello stesso giorno (il 06/12/2026: pomeriggio e notte) prendono anche l'ora
// d'inizio, altrimenti l'asse e la tabella avrebbero due «06/12» indistinguibili.
const GRAF_SERATE = (function(){
  const lista = serateDi(PARTITE_CRONO).map(s => ({
    giorno: s.serata ? s.serata.giorno : giornoDellaPartita(s.partite[0].match_id),
    inizio: s.serata ? s.serata.inizio : "", partite: s.partite }));
  const volte = {};
  lista.forEach(s => { volte[s.giorno] = (volte[s.giorno] || 0) + 1; });
  lista.forEach(s => { if(volte[s.giorno] > 1 && s.inizio) s.giorno += " " + s.inizio; });
  return lista;
})();
const GRAF_INDICE = new Map(PARTITE_CRONO.map((m, i) => [m.match_id, i]));
const GRAF_SERATA_DI = new Map();
GRAF_SERATE.forEach((s, k) => s.partite.forEach(m => GRAF_SERATA_DI.set(m.match_id, k)));
// Le pagelle di ogni giocatore, in ordine di tempo.
const GRAF_RIGHE = new Map();
PARTITE_CRONO.forEach(m => (DATA.matchPlayers[m.match_id] || []).forEach(p => {
  if(!GRAF_RIGHE.has(p.player_name)) GRAF_RIGHE.set(p.player_name, []);
  GRAF_RIGHE.get(p.player_name).push({ m, p });
}));
// I giocatori fra cui scegliere: quelli con almeno LEADERBOARD_MIN_GAMES partite in archivio,
// dal piu' presente. Se nessuno ci arriva (i primi giorni di un titolo), tutti.
const GRAF_GIOCATORI = (function(){
  const tutti = [...GRAF_RIGHE.keys()].sort((a, b) => GRAF_RIGHE.get(b).length - GRAF_RIGHE.get(a).length);
  const sopra = tutti.filter(n => GRAF_RIGHE.get(n).length >= LEADERBOARD_MIN_GAMES);
  return sopra.length ? sopra : tutti;
})();

// Andamento: per ogni serata, il valore di ogni giocatore scelto (null se non ha giocato
// quella sera o non ha ancora abbastanza partite) e quello della squadra.
function graficiAndamento(nomi, chiave, fin){
  const V = GRAF_VG[chiave];
  const giocatori = nomi.map(nome => {
    const righe = GRAF_RIGHE.get(nome) || [];
    const valori = GRAF_SERATE.map(() => null), partite = GRAF_SERATE.map(() => 0);
    righe.forEach((r, j) => {
      const k = GRAF_SERATA_DI.get(r.m.match_id);
      partite[k]++;
      // l'ultima riga della serata sovrascrive le precedenti: resta la media a fine serata
      valori[k] = grafPronta(j, fin) ? grafMedia(grafFinestra(righe, j, fin), V.num, V.den) : null;
    });
    return { nome, valori, partite, totale: righe.length };
  });
  const squadra = GRAF_SERATE.map(s => {
    const j = GRAF_INDICE.get(s.partite[s.partite.length - 1].match_id);
    if(!grafPronta(j, fin)) return null;
    const finestra = grafFinestra(PARTITE_CRONO, j, fin);
    return V.sq
      ? grafMedia(finestra.map(m => ({ m, p: {} })), V.num, V.den)
      : grafMedia(finestra.flatMap(m => (DATA.matchPlayers[m.match_id] || []).map(p => ({ m, p }))), V.num, V.den);
  });
  return { V, etichette: GRAF_SERATE.map(s => s.giorno), partiteSerata: GRAF_SERATE.map(s => s.partite.length), giocatori, squadra };
}

// Confronto: un punto per giocatore. «Tutto»: almeno LEADERBOARD_MIN_GAMES partite in archivio.
// 10 / 20: le sue ultime N, solo se le ha e se ha giocato in una delle ultime 10 serate - senza,
// le «ultime 10» di chi non gioca da settimane finirebbero accanto a quelle di ieri.
function graficiConfronto(indice, fin){
  const C = GRAF_COPPIE[indice], VX = GRAF_VG[C.x], VY = GRAF_VG[C.y];
  const recenti = new Set(GRAF_SERATE.slice(-10).flatMap(s => s.partite.map(m => m.match_id)));
  const punti = [], esclusi = [];
  [...GRAF_RIGHE.keys()].sort((a, b) => GRAF_RIGHE.get(b).length - GRAF_RIGHE.get(a).length).forEach(nome => {
    const righe = GRAF_RIGHE.get(nome);
    const dentro = fin === "tutto"
      ? righe.length >= Math.max(1, LEADERBOARD_MIN_GAMES)
      : righe.length >= Number(fin) && righe.some(r => recenti.has(r.m.match_id));
    const usate = fin === "tutto" ? righe : righe.slice(-Number(fin));
    const x = dentro ? grafMedia(usate, VX.num, VX.den) : null, y = dentro ? grafMedia(usate, VY.num, VY.den) : null;
    if(x == null || y == null){ esclusi.push({ nome, partite: righe.length }); return; }
    punti.push({ nome, x, y, partite: usate.length });
  });
  const mediana = a => { const s = a.slice().sort((p, q) => p - q), h = s.length >> 1;
    return s.length ? (s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2) : null; };
  return { C, VX, VY, punti, esclusi, medX: mediana(punti.map(p => p.x)), medY: mediana(punti.map(p => p.y)) };
}

// Squadra nel tempo: a fine di ogni serata, la media sulle ultime partite giocate fino a li'.
function graficiSquadra(chiave, fin){
  const V = GRAF_VS[chiave];
  const valide = V.avv ? PARTITE_CRONO.filter(grafHaAvversario) : PARTITE_CRONO;
  const pos = new Map(valide.map((m, i) => [m.match_id, i]));
  const righe = [];
  GRAF_SERATE.forEach(s => {
    const sue = s.partite.filter(m => pos.has(m.match_id));
    if(!sue.length) return;
    const j = pos.get(sue[sue.length - 1].match_id);
    const finestra = grafFinestra(valide, j, fin);
    righe.push({ giorno: s.giorno, partite: s.partite.length,
                 valori: V.lati.map(([, num, den]) => grafPronta(j, fin) ? grafMedia(finestra, num, den) : null) });
  });
  return { V, righe, usate: valide.length, totali: PARTITE_CRONO.length };
}

// ---- Il disegno ----
function grafPulsanti(el, scelta, onScegli){
  el.innerHTML = GRAF_FINESTRE.map(([v, t]) =>
    `<button type="button" class="filter-btn${v === scelta ? " active" : ""}" data-fin="${v}" aria-pressed="${v === scelta}">${t}</button>`).join("");
  el.addEventListener("click", e => {
    const b = e.target.closest("[data-fin]");
    if(!b) return;
    el.querySelectorAll("[data-fin]").forEach(x => { const si = x === b; x.classList.toggle("active", si); x.setAttribute("aria-pressed", si); });
    onScegli(b.dataset.fin);
  });
}
function grafMenu(el, gruppi, scelta){
  el.innerHTML = gruppi.map(([g, voci]) => `<optgroup label="${g}">` +
    Object.entries(voci).map(([k, v]) => `<option value="${k}"${k === scelta ? " selected" : ""}>${v.t}</option>`).join("") + "</optgroup>").join("");
}
// I decimali dei numeri sull'asse seguono il passo fra due tacche (con passo 0,05 e un
// decimale si leggeva «2,3 2,3»).
function grafTacche(V){
  return { color: cssVar("--muted", "#8f9aae"), callback(v, i, t){
    const passo = t.length > 1 ? Math.abs(t[1].value - t[0].value) : 1;
    return Number(v).toLocaleString("it-IT", { maximumFractionDigits: passo >= 1 ? 0 : passo >= .1 ? 1 : 2,
      minimumFractionDigits: passo >= 1 ? 0 : passo >= .1 ? 1 : 2 }) + (V.pct ? "%" : ""); } };
}
function grafTooltip(){
  return { backgroundColor: cssVar("--side", "#0e1218"), borderColor: cssVar("--border", "#222a37"), borderWidth: 1, padding: 10,
           titleColor: cssVar("--text", "#e9edf4"), bodyColor: cssVar("--text", "#e9edf4"), boxPadding: 4, usePointStyle: true };
}
const GRAF_LEGENDA = { labels: { usePointStyle: true, boxWidth: 8, boxHeight: 8, color: cssVar("--muted", "#8f9aae") } };

disegnaQuando("giocatori", function renderGraficiAndamento(){
  const sel = document.getElementById("andVar");
  if(!sel) return;
  const st = { voce: "voto", fin: "20", scelti: GRAF_GIOCATORI.slice(0, 1) };
  let grafico = null;
  grafMenu(sel, GRAF_VOCI_GIOCATORE, st.voce);
  sel.addEventListener("change", () => { st.voce = sel.value; disegna(); });
  grafPulsanti(document.getElementById("andFin"), st.fin, f => { st.fin = f; disegna(); });
  const chips = document.getElementById("andGioc");
  chips.addEventListener("click", e => {
    const b = e.target.closest("[data-i]");
    if(!b) return;
    const nome = GRAF_GIOCATORI[Number(b.dataset.i)], k = st.scelti.indexOf(nome);
    if(k >= 0){ if(st.scelti.length > 1) st.scelti.splice(k, 1); }
    else { if(st.scelti.length === 3) st.scelti.shift(); st.scelti.push(nome); }
    disegna();
  });
  function disegna(){
    // Il pulsante porta la posizione nell'elenco, non il nome: un nome con & o " arriva gia'
    // neutralizzato (&amp;), e l'attributo lo restituirebbe decodificato, diverso dalla chiave.
    chips.innerHTML = GRAF_GIOCATORI.map((n, i) => { const k = st.scelti.indexOf(n);
      return `<button type="button" class="filter-btn${k >= 0 ? " active" : ""}" data-i="${i}" aria-pressed="${k >= 0}">`
           + `<i${k >= 0 ? ` style="background:${graf.serie[k]}"` : ""}></i>${n} <span>${GRAF_RIGHE.get(n).length}</span></button>`; }).join("");
    const a = graficiAndamento(st.scelti, st.voce, st.fin), V = a.V;
    const ds = a.giocatori.map((g, k) => ({ label: testoDaHtml(g.nome), data: g.valori, partite: g.partite,
      borderColor: graf.serie[k], backgroundColor: graf.serie[k], borderWidth: 2, pointRadius: 0, pointHoverRadius: 5, tension: .25, spanGaps: true }));
    ds.push({ label: "Media squadra", data: a.squadra, rif: true, borderColor: cssVar("--muted", "#8f9aae"), backgroundColor: cssVar("--muted", "#8f9aae"),
      borderDash: [5, 4], borderWidth: 1.5, pointRadius: 0, pointHoverRadius: 0, tension: .25, spanGaps: true });
    if(grafico) grafico.destroy();
    grafico = new Chart(document.getElementById("chartAndamento"), { type: "line", data: { labels: a.etichette, datasets: ds },
      options: { responsive: true, maintainAspectRatio: false, animation: { duration: 250 }, interaction: { mode: "index", intersect: false },
        scales: { x: { grid: { display: false }, ticks: { color: cssVar("--muted", "#8f9aae"), maxTicksLimit: window.innerWidth < 700 ? 5 : 10, maxRotation: 0 } },
                  y: { grid: { color: cssVar("--soft", "#1a212c") }, ticks: grafTacche(V) } },
        plugins: { legend: GRAF_LEGENDA,
          tooltip: { ...grafTooltip(), filter: i => i.raw != null && (i.dataset.rif || i.dataset.partite[i.dataIndex] > 0), callbacks: {
            title: it => "Serata del " + it[0].label,
            label: i => ` ${i.dataset.label}: ${grafNumero(i.raw, V)}` + (i.dataset.rif ? "" : ` (${i.dataset.partite[i.dataIndex]} partite quella sera)`) } } } } });
    const corti = a.giocatori.filter(g => !grafPronta(g.totale - 1, st.fin)).map(g => g.nome);
    document.getElementById("andNota").innerHTML = corti.length
      ? `${corti.join(", ")}: meno di ${st.fin === "tutto" ? GRAF_MIN_TUTTO : st.fin} partite in archivio, la linea non c'è.` : "";
    // La tabella: le serate in cui ha giocato almeno uno dei scelti, dalla piu' recente.
    const tab = document.getElementById("andTab");
    const righe = a.etichette.map((e, k) => ({ e, k })).filter(({ k }) => a.giocatori.some(g => g.partite[k] > 0)).reverse();
    tab.innerHTML = `<thead><tr><th>Serata</th>${a.giocatori.map(g => `<th data-nome="${g.nome}">${g.nome}</th>`).join("")}<th>Media squadra</th></tr></thead><tbody>`
      + righe.map(({ e, k }) => `<tr data-serata="${k}"><td>${e}</td>${a.giocatori.map(g =>
          `<td>${g.partite[k] > 0 ? grafNumero(g.valori[k], V) : ""}</td>`).join("")}<td>${grafNumero(a.squadra[k], V)}</td></tr>`).join("") + "</tbody>";
  }
  disegna();
});

disegnaQuando("giocatori", function renderGraficiConfronto(){
  const sel = document.getElementById("xyCop");
  if(!sel) return;
  const st = { coppia: 0, fin: "tutto" };
  let grafico = null;
  sel.innerHTML = GRAF_COPPIE.map((c, i) => `<option value="${i}">${c.t}</option>`).join("");
  sel.addEventListener("change", () => { st.coppia = Number(sel.value); disegna(); });
  grafPulsanti(document.getElementById("xyFin"), st.fin, f => { st.fin = f; disegna(); });
  const nascostiEl = document.createElement("p");
  nascostiEl.className = "graf-nota";
  document.getElementById("xyNota").after(nascostiEl);
  // I nomi accanto ai punti: a destra, a sinistra, sopra, sotto, in diagonale; se non c'e' posto
  // libero il nome si elenca sotto il grafico invece di finire sopra un altro.
  const nomi = { id: "grafNomi", afterDatasetsDraw(ch){
    const c = ch.ctx, a = ch.chartArea, meta = ch.getDatasetMeta(0), dati = ch.data.datasets[0].data;
    const occ = meta.data.map(q => [q.x - 7, q.y - 7, q.x + 7, q.y + 7]), nascosti = [];
    c.save(); c.font = "12px Geist, system-ui, sans-serif"; c.fillStyle = cssVar("--text", "#e9edf4"); c.textBaseline = "middle";
    meta.data.forEach((q, i) => {
      const t = testoDaHtml(dati[i].nome), w = c.measureText(t).width;
      const prove = [[q.x + 9, q.y], [q.x - 9 - w, q.y], [q.x - w / 2, q.y - 15], [q.x - w / 2, q.y + 15], [q.x + 6, q.y - 15],
                     [q.x - w - 6, q.y - 15], [q.x + 6, q.y + 15], [q.x - w - 6, q.y + 15], [q.x - w / 2, q.y - 28], [q.x - w / 2, q.y + 28]];
      for(const [x, y] of prove){
        if(x < a.left || x + w > a.right || y - 8 < a.top || y + 8 > a.bottom) continue;
        const box = [x - 2, y - 8, x + w + 2, y + 8];
        if(occ.some(b => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) continue;
        occ.push(box); c.fillText(t, x, y); return;
      }
      nascosti.push(dati[i].nome);
    });
    c.restore();
    nascostiEl.innerHTML = nascosti.length ? `Senza nome per mancanza di spazio: ${nascosti.join(", ")} (tocca il punto per vederlo).` : "";
  } };
  const mediane = { id: "grafMediane", beforeDatasetsDraw(ch){
    const { ctx: c, chartArea: a, scales: { x, y } } = ch, md = ch.options.plugins.grafMediane;
    if(!md) return;
    c.save(); c.strokeStyle = "#3a4760"; c.setLineDash([5, 4]); c.lineWidth = 1;
    if(md.x != null){ const px = x.getPixelForValue(md.x); c.beginPath(); c.moveTo(px, a.top); c.lineTo(px, a.bottom); c.stroke(); }
    if(md.y != null){ const py = y.getPixelForValue(md.y); c.beginPath(); c.moveTo(a.left, py); c.lineTo(a.right, py); c.stroke(); }
    c.restore();
  } };
  // Margine attorno ai punti, ma mai sotto zero per una voce che non puo' esserlo.
  const asse = (vs, V, f) => { const o = { grace: `${f * 100}%` }; if(!vs.length) return o;
    const lo = Math.min(...vs), hi = Math.max(...vs), pad = (hi - lo || 1) * f;
    if(!V.neg && lo - pad < 0) o.min = 0;
    if(V.pct && hi + pad > 100) o.max = 100;
    return o; };
  function disegna(){
    const r = graficiConfronto(st.coppia, st.fin), { VX, VY } = r;
    document.getElementById("xyZone").innerHTML = ["↖", "↗", "↙", "↘"].map((f, i) => `<span><b>${f}</b>${r.C.q[i]}</span>`).join("");
    if(grafico) grafico.destroy();
    grafico = new Chart(document.getElementById("chartConfronto"), { type: "scatter", plugins: [nomi, mediane],
      data: { datasets: [{ data: r.punti, backgroundColor: graf.serie[0], borderColor: cssVar("--panel", "#12171f"), borderWidth: 2,
                           pointRadius: 6, pointHoverRadius: 8, pointHitRadius: 12 }] },
      options: { responsive: true, maintainAspectRatio: false, animation: { duration: 250 }, layout: { padding: { right: 8, top: 8 } },
        scales: { x: { ...asse(r.punti.map(p => p.x), VX, .12), title: { display: true, text: VX.t, color: cssVar("--muted", "#8f9aae") },
                       grid: { color: cssVar("--soft", "#1a212c") }, ticks: grafTacche(VX) },
                  y: { ...asse(r.punti.map(p => p.y), VY, .2), title: { display: true, text: VY.t, color: cssVar("--muted", "#8f9aae") },
                       grid: { color: cssVar("--soft", "#1a212c") }, ticks: grafTacche(VY) } },
        plugins: { legend: { display: false }, grafMediane: { x: r.medX, y: r.medY },
          tooltip: { ...grafTooltip(), callbacks: { title: it => `${testoDaHtml(it[0].raw.nome)} · ${it[0].raw.partite} partite`,
            label: i => [` ${VX.t}: ${grafNumero(i.raw.x, VX)}`, ` ${VY.t}: ${grafNumero(i.raw.y, VY)}`] } } } } });
    document.getElementById("xyNota").innerHTML = r.esclusi.length
      ? "Esclusi: " + r.esclusi.map(e => `${e.nome} (${e.partite})`).join(", ")
        + (st.fin === "tutto" ? ` (meno di ${LEADERBOARD_MIN_GAMES} partite in archivio).` : ` (meno di ${st.fin} partite, o assenti nelle ultime 10 serate).`)
      : "";
    document.getElementById("xyTab").innerHTML = `<thead><tr><th>Giocatore</th><th>Partite</th><th>${VX.t}</th><th>${VY.t}</th></tr></thead><tbody>`
      + r.punti.map(p => `<tr data-nome="${p.nome}"><td>${p.nome}</td><td>${p.partite}</td><td>${grafNumero(p.x, VX)}</td><td>${grafNumero(p.y, VY)}</td></tr>`).join("")
      + `<tr class="graf-mediana"><td>Mediana</td><td></td><td>${grafNumero(r.medX, VX)}</td><td>${grafNumero(r.medY, VY)}</td></tr></tbody>`;
  }
  disegna();
});

disegnaQuando("squadra", function renderGraficiSquadra(){
  const sel = document.getElementById("sqVar");
  if(!sel) return;
  const st = { voce: "gol", fin: "20" };
  let grafico = null;
  grafMenu(sel, GRAF_VOCI_SQUADRA, st.voce);
  sel.addEventListener("change", () => { st.voce = sel.value; disegna(); });
  grafPulsanti(document.getElementById("sqFin"), st.fin, f => { st.fin = f; disegna(); });
  function disegna(){
    const r = graficiSquadra(st.voce, st.fin), V = r.V;
    const nomeFin = st.fin === "tutto" ? "dall'inizio" : `ultime ${st.fin}`;
    if(grafico) grafico.destroy();
    grafico = new Chart(document.getElementById("chartSquadraTempo"), { type: "line",
      data: { labels: r.righe.map(x => x.giorno), datasets: V.lati.map(([nome], k) => ({ label: nome, data: r.righe.map(x => x.valori[k]),
        borderColor: graf.serie[k], backgroundColor: graf.serie[k], borderWidth: 2, pointRadius: 0, pointHoverRadius: 5, tension: .2 })) },
      options: { responsive: true, maintainAspectRatio: false, animation: { duration: 250 }, interaction: { mode: "index", intersect: false },
        scales: { x: { grid: { display: false }, ticks: { color: cssVar("--muted", "#8f9aae"), maxTicksLimit: window.innerWidth < 700 ? 5 : 10, maxRotation: 0 } },
                  y: { beginAtZero: !V.pct && !V.neg, grid: { color: c => V.neg && c.tick.value === 0 ? "#3a4760" : cssVar("--soft", "#1a212c") }, ticks: grafTacche(V) } },
        plugins: { legend: V.lati.length > 1 ? GRAF_LEGENDA : { display: false },
          tooltip: { ...grafTooltip(), callbacks: { title: it => `Fine serata del ${it[0].label} (${r.righe[it[0].dataIndex].partite} partite) · ${nomeFin}`,
            label: i => ` ${i.dataset.label}: ${grafNumero(i.raw, V)}` } } } } });
    document.getElementById("sqNota").textContent = V.avv && r.usate < r.totali
      ? `Su ${r.usate} partite di ${r.totali}: nelle altre EA non ha mandato i numeri dell'avversario.` : "";
    document.getElementById("sqTab").innerHTML = `<thead><tr><th>Serata</th><th>Partite</th>${V.lati.map(l => `<th>${l[0]} (${nomeFin})</th>`).join("")}</tr></thead><tbody>`
      + r.righe.slice().reverse().map(x => `<tr><td>${x.giorno}</td><td>${x.partite}</td>${x.valori.map(v => `<td>${grafNumero(v, V)}</td>`).join("")}</tr>`).join("") + "</tbody>";
  }
  disegna();
});

// ---- Distribuzione risultati per margine di gol ----
disegnaQuando("squadra", function renderResultsDistribution(){
  const ctx = document.getElementById("chartResultsDist");
  const matches = DATA.matches || [];
  if(matches.length === 0){
    ctx.parentElement.innerHTML = '<div class="empty">Nessuna partita nel database ancora.</div>';
    return;
  }

  const buckets = [
    { label: "Sconfitta pesante (-3 o più)", test: d => d <= -3, color: "#8a1424" },
    { label: "Sconfitta netta (-2)", test: d => d === -2, color: "#b23347" },
    { label: "Sconfitta di misura (-1)", test: d => d === -1, color: "#e5566d" },
    { label: "Pareggio (0)", test: d => d === 0, color: "#e0b23f" },
    { label: "Vittoria di misura (+1)", test: d => d === 1, color: "#6fc99a" },
    { label: "Vittoria netta (+2)", test: d => d === 2, color: "#33c17a" },
    { label: "Vittoria schiacciante (+3 o più)", test: d => d >= 3, color: "#1f8f56" },
  ];
  const counts = buckets.map(b => matches.filter(m => b.test(m.goals_for - m.goals_against)).length);
  // Sul telefono le sette etichette non stanno sotto le barre e si sovrappongono: lo stesso
  // dato in righe, una per margine, con la barra in proporzione alla piu' alta (24/11/2026).
  const massimo = Math.max(...counts, 1);
  const lista = document.getElementById("telMargini");
  if(lista) lista.innerHTML = buckets.map((b, i) => `<div class="tel-margine" data-n="${counts[i]}">
    <div class="tel-margine-testa"><span>${b.label}</span><b>${counts[i]}</b></div>
    <div class="tel-margine-traccia"><div style="width:${(100 * counts[i] / massimo).toFixed(1)}%; background:${b.color};"></div></div>
  </div>`).join("");

  new Chart(ctx, {
    type: "bar",
    data: {
      labels: buckets.map(b => b.label),
      datasets: [{ data: counts, backgroundColor: buckets.map(b => b.color), borderRadius: 4 }]
    },
    options: {
      responsive: true,
      plugins: { legend: { display: false } },
      scales: {
        x: { ticks: { color: cssVar("--muted", "#9a9a95"), autoSkip: false, maxRotation: 40, minRotation: 0 }, grid: { display: false } },
        y: { ticks: { color: cssVar("--muted", "#9a9a95"), precision: 0 }, grid: { color: cssVar("--border", "#35353a") } },
      }
    }
  });
});

// ---- Avversari: bilancio contro ogni club affrontato ----
// Pareggio = P, come in Home e in Serate ("111V 40P 107S"). Sta qui e non con Partite
// perche' Avversari, piu' in alto nel file, la usa gia': una const letta prima della sua
// riga e' un ReferenceError che spegne la pagina.
const ESITO_LETTERA = { W: "V", T: "P", L: "S" };
// Avversari sul telefono: quante righe alla volta (18/11/2026).
const TEL_AVVERSARI = 20;
function giornoBreve(iso){
  return iso ? new Date(iso).toLocaleDateString("it-IT", { day: "numeric", month: "short" }) : "-";
}
(function renderOpponents(){
  const matches = DATA.matches || [];
  const cardsEl = document.getElementById("opponentCards");
  const tbody = document.querySelector("#opponentsTable tbody");
  const filterInput = document.getElementById("opponentFilter");

  if(matches.length === 0){
    cardsEl.innerHTML = "";
    tbody.innerHTML = `<tr><td colspan="9" class="empty">Nessuna partita nel database ancora.</td></tr>`;
    return;
  }

  const groups = {};
  matches.forEach(m => {
    const key = m.opponent_name || "Sconosciuto";
    if(!groups[key]){
      groups[key] = { name: key, games: 0, wins: 0, ties: 0, losses: 0, goalsFor: 0, goalsAgainst: 0, lastTs: 0, lastPlayedAt: null };
    }
    const g = groups[key];
    g.games++;
    if(m.win) g.wins++;
    else if(m.tie) g.ties++;
    else g.losses++;
    g.goalsFor += m.goals_for;
    g.goalsAgainst += m.goals_against;
    if((m.ts || 0) >= g.lastTs){
      g.lastTs = m.ts || 0;
      g.lastPlayedAt = m.played_at;
      g.lastEsito = m.win ? "W" : m.tie ? "T" : "L";
    }
  });

  const list = Object.values(groups).map(g => ({ ...g, goalDiff: g.goalsFor - g.goalsAgainst }));

  const mostPlayed = [...list].sort((a,b) => b.games - a.games)[0];
  const withAtLeast2 = list.filter(g => g.games >= 2);
  const nemesis = [...withAtLeast2].sort((a,b) => (a.wins - a.losses) - (b.wins - b.losses) || a.wins - b.wins)[0];
  const victim = [...withAtLeast2].sort((a,b) => (b.wins - b.losses) - (a.wins - a.losses) || b.wins - a.wins)[0];

  const cards = [
    ["Avversari diversi affrontati", list.length, ""],
    ["Più affrontato", mostPlayed ? `${mostPlayed.name}<span class="bilancio">${mostPlayed.games} partite</span>` : "-", ""],
    ["Bestia nera", nemesis ? `${nemesis.name}<span class="bilancio">${nemesis.wins}V ${nemesis.ties}P ${nemesis.losses}S</span>` : "-", nemesis && nemesis.losses > nemesis.wins ? "loss" : ""],
    ["Vittima preferita", victim ? `${victim.name}<span class="bilancio">${victim.wins}V ${victim.ties}P ${victim.losses}S</span>` : "-", victim && victim.wins > victim.losses ? "win" : ""],
  ];
  cardsEl.innerHTML = cards.map(([label, value, cls]) =>
    `<div class="card"><div class="label">${label}</div><div class="value ${cls}">${value}</div></div>`
  ).join("");

  // Sul telefono si parte dai piu' recenti e si mostrano 20 righe alla volta: 283 avversari
  // su 297 sono stati incontrati una volta sola, e l'ordine per partite li lascerebbe a caso.
  let sort = sulTelefono() ? { key: "lastTs", dir: -1 } : { key: "games", dir: -1 };
  let mostrati = TEL_AVVERSARI;
  const ordina = document.getElementById("opponentOrdina");
  const altri = document.getElementById("opponentAltri");
  if(ordina) ordina.value = sort.key;
  function draw(){
    const q = (filterInput.value || "").toLowerCase();
    let rows = list.filter(g => g.name.toLowerCase().includes(q));
    rows.sort((a,b) => {
      const av = a[sort.key], bv = b[sort.key];
      if(typeof av === "string") return av.localeCompare(bv) * sort.dir;
      return ((av||0) - (bv||0)) * sort.dir;
    });
    if(rows.length === 0){
      tbody.innerHTML = `<tr><td colspan="9" class="empty">Nessun avversario trovato</td></tr>`;
      return;
    }
    tbody.innerHTML = rows.map(g => `
      <tr>
        <td data-label="Avversario">${g.name}</td>
        <td data-label="Partite">${g.games}</td>
        <td data-label="V">${g.wins}</td>
        <td data-label="P">${g.ties}</td>
        <td data-label="S">${g.losses}</td>
        <td data-label="GF">${g.goalsFor}</td>
        <td data-label="GS">${g.goalsAgainst}</td>
        <td data-label="DR">${g.goalDiff > 0 ? "+" : ""}${g.goalDiff}</td>
        <td data-label="Ultima">${fmtDate(g.lastPlayedAt)}</td>
        <td class="tel-avversario"><span class="tel-esito badge ${g.lastEsito}">${ESITO_LETTERA[g.lastEsito]}</span>`
        + `<span class="tel-chi"><span class="tel-avv">${g.name}</span>`
        + `<span class="tel-sotto">${g.games > 1 ? `${g.games} partite · ultima ` : ""}${giornoBreve(g.lastPlayedAt)}</span></span>`
        + (g.games > 1
          ? `<span class="tel-valore"><b>${g.wins}V ${g.ties}P ${g.losses}S</b><span>gol ${g.goalsFor}–${g.goalsAgainst}</span></span>`
          : `<span class="tel-ris">${g.goalsFor} – ${g.goalsAgainst}</span>`)
        + `</td>
      </tr>
    `).join("");
    // Il limite vale solo senza ricerca: chi cerca un nome deve trovarlo anche se e' il 290esimo.
    const nascosti = q ? 0 : Math.max(0, rows.length - mostrati);
    if(!q) [...tbody.rows].slice(mostrati).forEach(tr => tr.classList.add("tel-oltre"));
    if(altri){
      altri.hidden = nascosti === 0;
      altri.textContent = `Mostra altri ${Math.min(TEL_AVVERSARI, nascosti)} (ne restano ${nascosti})`;
    }
  }
  if(ordina) ordina.addEventListener("change", () => {
    sort = { key: ordina.value, dir: ordina.value === "name" ? 1 : -1 };
    mostrati = TEL_AVVERSARI;
    draw();
  });
  if(altri) altri.addEventListener("click", () => { mostrati += TEL_AVVERSARI; draw(); });
  document.querySelectorAll("#opponentsTable th").forEach(th => {
    th.addEventListener("click", () => {
      const key = th.dataset.key;
      if(!key) return;
      sort.dir = (sort.key === key) ? -sort.dir : -1;
      sort.key = key;
      draw();
    });
  });
  filterInput.addEventListener("input", draw);
  draw();
})();

// ---- Matches table ----
// ---- Vittorie e sconfitte: cosa cambia ----
// Misurato il 23/08/2026 sull'archivio: tiri, passaggi e precisione sono quasi identici
// nelle vittorie e nelle sconfitte. Cambiano solo la conversione dei tiri e i gol subiti.
// La sezione esiste per rendere visibile questo tipo di cosa, non per assegnare colpe.
(function renderDiagnosi(){
  const tbody = document.querySelector("#diagnosiTabella tbody");
  const letturaEl = document.getElementById("diagnosiLettura");
  if(!tbody) return;

  const esiti = { vittoria: [], pareggio: [], sconfitta: [] };
  (DATA.matches || []).forEach(m => {
    const e = m.win ? "vittoria" : (m.tie ? "pareggio" : "sconfitta");
    esiti[e].push(m);
  });

  function medie(partite){
    if(partite.length === 0) return null;
    let gf = 0, gs = 0, tiri = 0, gol = 0, pm = 0, pt = 0, tm = 0, tt = 0, voto = 0, righe = 0;
    partite.forEach(m => {
      gf += m.goals_for || 0; gs += m.goals_against || 0;
      (DATA.matchPlayers[m.match_id] || []).forEach(p => {
        righe++; tiri += p.shots || 0; gol += p.goals || 0;
        pm += p.passes_made || 0; pt += p.pass_attempts || 0;
        tm += p.tackles_made || 0; tt += p.tackle_attempts || 0;
        voto += p.rating || 0;
      });
    });
    const n = partite.length;
    return {
      n, golFatti: gf / n, golSubiti: gs / n, tiri: tiri / n,
      conversione: tiri ? 100 * gol / tiri : 0,
      passaggi: pm / n, precisione: pt ? 100 * pm / pt : 0,
      contrasti: tt / n, riuscita: tt ? 100 * tm / tt : 0,
      voto: righe ? voto / righe : 0,
      scarto: (gf - gs) / n,
      inviolata: 100 * partite.filter(m => (m.goals_against || 0) === 0).length / n,
      crollo: 100 * partite.filter(m => (m.goals_against || 0) >= 4).length / n,
      corte: 100 * partite.filter(m => Math.abs((m.goals_for || 0) - (m.goals_against || 0)) <= 1).length / n,
    };
  }

  const V = medie(esiti.vittoria), P = medie(esiti.pareggio), S = medie(esiti.sconfitta);
  if(!V || !S){
    letturaEl.innerHTML = '<div class="empty">Servono partite vinte e perse per il confronto.</div>';
    return;
  }

  const VOCI = [
    { k: "n",           lab: "Partite",                  f: x => x, quanto: null },
    { k: "golFatti",    lab: "Gol fatti",                f: x => x.toFixed(1) },
    { k: "golSubiti",   lab: "Gol subiti",               f: x => x.toFixed(1) },
    { k: "tiri",        lab: "Tiri",                     f: x => x.toFixed(1) },
    { k: "conversione", lab: "Gol per tiro",             f: x => Math.round(x) + "%", perc: true },
    { k: "passaggi",    lab: "Passaggi riusciti",        f: x => Math.round(x) },
    { k: "precisione",  lab: "Precisione passaggi",      f: x => Math.round(x) + "%", perc: true },
    { k: "contrasti",   lab: "Contrasti tentati",        f: x => x.toFixed(1) },
    { k: "riuscita",    lab: "Contrasti riusciti",       f: x => Math.round(x) + "%", perc: true },
    { k: "voto",        lab: "Voto medio",               f: x => x.toFixed(2) },
    // Lo scarto reti attraversa lo zero: una variazione percentuale su un valore che passa
    // da +2.7 a -2.8 produce un -202% che non significa niente. Si confronta in gol.
    { k: "scarto",      lab: "Scarto reti medio",        f: x => (x > 0 ? "+" : "") + x.toFixed(1), gol: true, fDiff: x => x.toFixed(1) },
    { k: "inviolata",   lab: "Porta inviolata",          f: x => Math.round(x) + "%", perc: true },
    { k: "crollo",      lab: "Almeno 4 gol subiti",      f: x => Math.round(x) + "%", perc: true },
    { k: "corte",       lab: "Decise da un gol o pari",  f: x => Math.round(x) + "%", perc: true },
  ];

  tbody.innerHTML = VOCI.map(v => {
    const a = V[v.k], b = P ? P[v.k] : null, c = S[v.k];
    let diff = "";
    if(v.quanto !== null){
      let testo = null, rilevante = false, segno = 0;
      if(v.gol){
        const d = c - a;
        testo = `${d > 0 ? "+" : "−"}${Math.abs(d).toFixed(1)} gol`;
        rilevante = Math.abs(d) >= 0.5;
        segno = d;
      } else if(v.perc){
        const d = Math.round(c - a);
        testo = d === 0 ? "uguale"
              : `${d > 0 ? "+" : "−"}${Math.abs(d)} ${Math.abs(d) === 1 ? "punto" : "punti"}`;
        rilevante = Math.abs(d) >= 5;
        segno = d;
      } else {
        // Come nella scheda osservatore: differenza assoluta, stessa unita' della riga.
        // "+3.5 gol subiti" invece di "+287%", che sembrava un refuso.
        const diffAssoluta = c - a;
        const scritto = v.f(Math.abs(diffAssoluta));
        testo = scritto === v.f(0) ? "uguale" : `${diffAssoluta > 0 ? "+" : "−"}${scritto}`;
        rilevante = a ? Math.abs(100 * diffAssoluta / Math.abs(a)) >= 8 : diffAssoluta !== 0;
        segno = diffAssoluta;
      }
      if(testo !== null){
        // Su richiesta di Peppe (04/09/2026): solo i delta negativi risaltano in rosso,
        // quelli positivi restano nel colore del testo normale, cosi' il rosso significa
        // sempre "peggio nelle sconfitte" e non semplicemente "e' cambiato qualcosa".
        const colore = !rilevante ? "var(--muted)" : (segno < 0 ? "var(--loss)" : "var(--text)");
        diff = `<span style="color:${colore};">${rilevante ? testo : "quasi uguale"}</span>`;
      }
    }
    return `<tr>
      <td data-label="Indicatore">${v.lab}</td>
      <td data-label="Vittoria" class="diag-win">${v.f(a)}</td>
      <td data-label="Pareggio">${b == null ? "—" : v.f(b)}</td>
      <td data-label="Sconfitta" class="diag-loss">${v.f(c)}</td>
      <td data-label="Differenza" style="font-size:12px;">${diff}</td>
      <td class="tel-diag"><span class="tel-chi"><span class="tel-eti">${v.lab}</span>${diff ? `<span class="tel-sotto">${diff}</span>` : ""}</span>`
      + `<span class="tel-tre"><b class="diag-win">${v.f(a)}</b><b>${b == null ? "—" : v.f(b)}</b><b class="diag-loss">${v.f(c)}</b></span></td>
    </tr>`;
  }).join("");

  // La lettura si costruisce dai numeri, non e' scritta a mano: se un giorno cambiassero
  // - per esempio se cominciaste a tirare molto meno nelle sconfitte - cambierebbe anche
  // la frase, invece di restare una diagnosi vecchia travestita da conclusione.
  const CONFRONTABILI = ["golFatti", "golSubiti", "tiri", "conversione", "passaggi",
                         "precisione", "contrasti", "riuscita"];
  const uguali = [], diversi = [];
  VOCI.filter(v => CONFRONTABILI.includes(v.k)).forEach(v => {
    const punti = v.perc;
    const d = punti ? S[v.k] - V[v.k] : 100 * (S[v.k] - V[v.k]) / Math.abs(V[v.k] || 1);
    const soglia = punti ? 5 : 8;
    const assoluta = S[v.k] - V[v.k];
    const testo = punti
      ? `${d > 0 ? "+" : "−"}${Math.abs(Math.round(d))} ${Math.abs(Math.round(d)) === 1 ? "punto" : "punti"}`
      : `${assoluta > 0 ? "+" : assoluta < 0 ? "−" : ""}${v.f(Math.abs(assoluta))}`;
    (Math.abs(d) < soglia ? uguali : diversi).push({ lab: v.lab.toLowerCase(), d, testo, k: v.k });
  });
  diversi.sort((a, b) => Math.abs(b.d) - Math.abs(a.d));
  const elenco = a => a.map(x => x.lab).join(", ");
  const num = x => `${x > 0 ? "+" : ""}${Math.round(x)}%`;

  // Il commento si compone a pezzi, ognuno acceso dai numeri che lo giustificano: se un
  // domani la difesa reggesse e il problema diventasse il gioco, sparirebbero le frasi
  // sulla difesa e comparirebbero le altre. Una diagnosi scritta a mano invecchia in
  // silenzio e resta li' a sembrare ancora valida.
  const pezzi = [];

  if(uguali.length){
    pezzi.push(`<strong>Quello che non cambia.</strong> Nelle sconfitte restano praticamente
      identici ${elenco(uguali)}. La squadra arriva a costruire come sempre: il problema non
      nasce dalla manovra.`);
  }
  if(diversi.length){
    pezzi.push(`<strong>Quello che cambia.</strong> ${diversi.map(x =>
      `${x.lab} <span style="color:var(--muted);">(${x.testo})</span>`).join(", ")}.`);
  }

  // Attacco: si tira uguale ma si segna meno, oppure si tira proprio meno?
  const tiriUguali = Math.abs(100 * (S.tiri - V.tiri) / (V.tiri || 1)) < 12;
  const convGiu = S.conversione < V.conversione - 5;
  if(tiriUguali && convGiu){
    pezzi.push(`<strong>Davanti.</strong> Il numero di tiri è lo stesso
      (${V.tiri.toFixed(1)} contro ${S.tiri.toFixed(1)}), ma ne entra il
      <strong>${Math.round(S.conversione)}%</strong> invece del
      <strong>${Math.round(V.conversione)}%</strong>. Non è che si creino meno occasioni:
      si concretizza meno. Servono circa ${(100 / Math.max(S.conversione, 1)).toFixed(1)} tiri
      per un gol nelle sconfitte, contro ${(100 / Math.max(V.conversione, 1)).toFixed(1)} nelle vittorie.`);
  } else if(!tiriUguali){
    pezzi.push(`<strong>Davanti.</strong> Nelle sconfitte si tira ${S.tiri < V.tiri ? "meno" : "di più"}:
      ${S.tiri.toFixed(1)} contro ${V.tiri.toFixed(1)} a partita.`);
  }

  // Difesa: la parte che di solito pesa di piu' e che i totali medi nascondono.
  if(S.golSubiti > V.golSubiti * 1.5){
    pezzi.push(`<strong>Dietro.</strong> I gol subiti passano da <strong>${V.golSubiti.toFixed(1)}</strong>
      a <strong>${S.golSubiti.toFixed(1)}</strong> a partita. La porta resta inviolata nel
      ${Math.round(V.inviolata)}% delle vittorie e nel ${Math.round(S.inviolata)}% delle sconfitte,
      e si incassano quattro o più gol nel <strong>${Math.round(S.crollo)}%</strong> delle partite perse
      contro il ${Math.round(V.crollo)}% di quelle vinte. È qui che le partite si perdono davvero.`);
  }

  // Quante partite si giocano sul filo: dice se il margine di miglioramento e' vicino.
  if(P){
    pezzi.push(`<strong>Quanto sono in bilico.</strong> Il ${Math.round(S.corte)}% delle sconfitte
      si decide entro un gol di scarto, contro il ${Math.round(V.corte)}% delle vittorie.
      ${S.corte >= 40
        ? "Buona parte delle sconfitte è quindi a portata: non sono partite dominate dall'avversario."
        : "Le sconfitte tendono a essere nette, non episodi sfortunati."}`);
  }

  pezzi.push(`<span style="color:var(--muted);">Su ${V.n} vittorie, ${P ? P.n : 0} pareggi e
    ${S.n} sconfitte. Sono medie: dicono cosa succede di solito, non cosa è successo in una
    partita precisa. E confrontano la squadra con sé stessa, senza tenere conto di quanto
    fosse forte l'avversario.</span>`);

  letturaEl.innerHTML = `<div class="panel" style="margin-bottom:12px;">
    ${pezzi.map(p => `<div style="font-size:13px; line-height:1.65; margin-bottom:10px;">${p}</div>`).join("")}
  </div>`;
})();

// ---- Scheda osservatore ----
// Descrive come gioca una persona, non quanto vale. Tre metri di confronto, scelti da chi
// guarda: il proprio reparto, tutta la rosa, oppure se stesso nelle ultime partite.
(function renderOsservatore(){
  const metroEl = document.getElementById("ossMetro");
  const listaEl = document.getElementById("ossGiocatori");
  const curiositaEl = document.getElementById("ossCuriosita");
  const confrontoEl = document.getElementById("ossConfronto");
  if(!metroEl) return;

  const inRosa = new Set((DATA.roster || []).map(r => r.player_name));
  const raccolta = {};
  const ordinate = (DATA.matches || []).slice().sort((a, b) => (a.ts || 0) - (b.ts || 0));
  ordinate.forEach(m => {
    (DATA.matchPlayers[m.match_id] || []).forEach(p => {
      if(!inRosa.has(p.player_name)) return;
      const a = raccolta[p.player_name] = raccolta[p.player_name] || { nome: p.player_name, righe: [] };
      // match_id va aggiunto a mano: le righe di matchPlayers sono indicizzate per partita
      // e non se lo portano dentro. Senza, ogni voce che deve risalire alla partita -
      // avversario, esito, posizione nella serata - falliva restituendo nulla, e la scheda
      // si limitava a mostrare meno cose invece di segnalare l'errore.
      a.righe.push({ ...p, ts: m.ts, match_id: m.match_id,
        gruppo: ROLE_EXCEPTIONS[m.match_id + "|" + p.player_name] || groupForMatch(p.player_name, p.pos) });
    });
  });

  function sintesi(righe){
    const n = righe.length;
    if(n === 0) return null;
    const s = (f) => righe.reduce((t, r) => t + (f(r) || 0), 0);
    const voti = righe.map(r => r.rating || 0);
    const media = voti.reduce((a, b) => a + b, 0) / n;
    const varianza = voti.reduce((t, v) => t + (v - media) ** 2, 0) / n;
    const tiri = s(r => r.shots), pt = s(r => r.pass_attempts), tt = s(r => r.tackle_attempts);
    return {
      n, voto: media, oscillazione: Math.sqrt(varianza),
      tiri: tiri / n, conversione: tiri ? 100 * s(r => r.goals) / tiri : 0,
      assist: s(r => r.assists) / n, passaggi: s(r => r.passes_made) / n,
      precisione: pt ? 100 * s(r => r.passes_made) / pt : 0,
      contrasti: tt / n, riuscita: tt ? 100 * s(r => r.tackles_made) / tt : 0,
      motm: 100 * s(r => r.mom) / n,
      // I denominatori servono a sapere quanto fidarsi delle percentuali: una riuscita
      // nei contrasti calcolata su otto tentativi non e' un dato, e' un caso.
      tiriTot: tiri, passTot: pt, contrTot: tt,
    };
  }

  // Le percentuali si confrontano in PUNTI, non in variazione relativa. Passare dal 7% al
  // 20% e' "+186%" ma sono tredici punti: espresso cosi' dominava ogni sintesi e faceva
  // sembrare straordinario chiunque avesse pochi contrasti tentati e due riusciti.
  const DIM = [
    { k: "voto",         lab: "Voto medio",           f: x => x.toFixed(2) },
    { k: "oscillazione", lab: "Oscillazione del voto",f: x => x.toFixed(2), neutra: true },
    { k: "tiri",         lab: "Tiri a partita",       f: x => x.toFixed(1) },
    { k: "conversione",  lab: "Gol per tiro",         f: x => Math.round(x) + "%", perc: true, minimo: s => s.tiriTot >= 15 },
    { k: "assist",       lab: "Assist a partita",     f: x => x.toFixed(2) },
    { k: "passaggi",     lab: "Passaggi a partita",   f: x => Math.round(x) },
    { k: "precisione",   lab: "Precisione passaggi",  f: x => Math.round(x) + "%", perc: true, minimo: s => s.passTot >= 100 },
    { k: "contrasti",    lab: "Contrasti tentati",    f: x => x.toFixed(1) },
    { k: "riuscita",     lab: "Contrasti riusciti",   f: x => Math.round(x) + "%", perc: true, minimo: s => s.contrTot >= 25 },
    { k: "motm",         lab: "Migliore in campo",    f: x => Math.round(x) + "%", perc: true },
  ];

  const METRI = [
    { id: "reparto", lab: "vs il proprio reparto" },
    { id: "rosa",    lab: "vs tutta la rosa" },
    { id: "tempo",   lab: "vs sé stesso nel tempo" },
  ];
  const MIN_RIGHE = 5;
  // Presenze minime in un reparto alternativo perche' il confronto con il ruolo abituale
  // significhi qualcosa. Sotto, la voce lo dichiara invece di tacere.
  const MIN_CONFRONTO_REPARTO = 3;
  // Per le percentuali calcolate sulle partite - vittorie con e senza un giocatore - la
  // riduzione verso la media deve essere piu' forte che per le medie voto: un esito e'
  // binario e oscilla molto di piu'. Con 6 partite il valore conta per un terzo.
  const CREDIBILITA_PARTITE = 12;
  const FINESTRA = 10;   // quante partite recenti guarda il metro "nel tempo"

  const giocatori = Object.values(raccolta).filter(a => a.righe.length >= MIN_RIGHE)
    .map(a => ({ ...a, s: sintesi(a.righe),
      gruppo: (() => {
        const c = {}; a.righe.forEach(r => { if(r.gruppo) c[r.gruppo] = (c[r.gruppo] || 0) + 1; });
        return Object.entries(c).sort((x, y) => y[1] - x[1])[0]?.[0];
      })() }))
    .sort((a, b) => b.s.n - a.s.n);

  if(giocatori.length === 0){
    curiositaEl.innerHTML = `<div class="empty">Servono almeno ${MIN_RIGHE} partite archiviate per giocatore.</div>`;
    metroEl.remove(); listaEl.remove();
    return;
  }

  let metro = "reparto";
  let scelto = giocatori[0].nome;

  function riferimento(g){
    if(metro === "tempo"){
      if(g.righe.length < MIN_RIGHE * 2) return null;
      const recenti = g.righe.slice(-FINESTRA);
      const prima = g.righe.slice(0, g.righe.length - recenti.length);
      if(prima.length < MIN_RIGHE) return null;
      return { s: sintesi(prima), etichetta: `le sue prime ${prima.length} partite`,
               attuale: sintesi(recenti), etichettaAttuale: `ultime ${recenti.length}` };
    }
    const pool = metro === "reparto"
      ? giocatori.filter(x => x.gruppo === g.gruppo && x.nome !== g.nome)
      : giocatori.filter(x => x.nome !== g.nome);
    if(pool.length === 0) return null;
    const tutte = pool.flatMap(x => x.righe);
    return { s: sintesi(tutte),
             etichetta: metro === "reparto"
               ? `gli altri ${GROUP_LABELS[g.gruppo] ? GROUP_LABELS[g.gruppo].toLowerCase() : "del reparto"} (${pool.length})`
               : `il resto della rosa (${pool.length})`,
             attuale: g.s, etichettaAttuale: "lui" };
  }

  // Quanto e' distante un giocatore dal riferimento, in una misura confrontabile tra
  // indicatori diversi: lo scarto diviso per quanto quell'indicatore varia normalmente
  // nella rosa. Senza, +186% su una percentuale e +40% su un volume finivano nella stessa
  // classifica come se volessero dire la stessa cosa.
  const dispersione = {};
  DIM.forEach(d => {
    const v = giocatori.map(g => g.s[d.k]).filter(x => isFinite(x));
    const m = v.reduce((a, b) => a + b, 0) / Math.max(v.length, 1);
    dispersione[d.k] = Math.sqrt(v.reduce((t, x) => t + (x - m) ** 2, 0) / Math.max(v.length, 1)) || 1;
  });

  // Oltre il raddoppio la variazione percentuale smette di comunicare: "+206%" sembra un
  // errore di calcolo, mentre 9.7 contro 3.2 e' semplicemente il triplo. Sopra il 100% si
  // scrive quindi come moltiplicatore. Le percentuali vere (precisione, conversione) non
  // c'entrano: quelle si confrontano in punti e non superano mai i cento.
  function scartoDi(d, suo, base){
    if(d.perc){
      const p = Math.round(suo - base);
      const segno = p > 0 ? "+" : p < 0 ? "−" : "";
      return { valore: suo - base,
               testo: p === 0 ? "uguale"
                    : `${segno}${Math.abs(p)} ${Math.abs(p) === 1 ? "punto" : "punti"}` };
    }
    // Differenza assoluta, nella stessa unita' e con gli stessi decimali del valore
    // mostrato accanto. 9.7 contro 3.2 diventa "+6.5 contrasti": si legge senza doverlo
    // interpretare, e resta leggibile qualunque sia il rapporto. La variazione
    // percentuale su questi numeri produceva "+206%", che sembra un errore di calcolo.
    const diff = suo - base;
    // "Uguale" non vuol dire identico al decimale: vuol dire che la differenza sparisce
    // ai decimali che stiamo mostrando. Scrivere "+0.00" accanto a due 7.33 e' peggio che
    // dire uguale, perche' fa cercare una differenza che nessuno puo' vedere.
    const scritto = d.f(Math.abs(diff));
    return { valore: diff,
             testo: scritto === d.f(0) ? "uguale" : `${diff > 0 ? "+" : "−"}${scritto}` };
  }

  function frase(g, rif){
    if(!rif) return "";
    const scarti = DIM.filter(d => !d.neutra && d.k !== "voto")
      .filter(d => !d.minimo || d.minimo(rif.attuale))
      .map(d => {
        const suo = rif.attuale[d.k], base = rif.s[d.k];
        return { d, s: scartoDi(d, suo, base), forza: (suo - base) / dispersione[d.k] };
      }).sort((a, b) => b.forza - a.forza);
    const forti = scarti.filter(x => x.forza > 0.7).slice(0, 2);
    const deboli = scarti.filter(x => x.forza < -0.7).slice(-2).reverse();
    const dice = a => a.map(x => `<strong>${x.d.lab.toLowerCase()}</strong> (${x.s.testo})`).join(" e ");
    const parti = [];
    if(forti.length) parti.push(`Si distingue per ${dice(forti)}`);
    if(deboli.length) parti.push(`resta indietro su ${dice(deboli)}`);
    if(parti.length === 0) return `Nessuno scarto rilevante rispetto a ${rif.etichetta}: un profilo in linea.`;
    return parti.join(", ") + ".";
  }

  // ---- Le domande che gli indicatori da soli non rispondono ----
  // Ognuna esce solo se il campione la regge: meglio una scheda con tre voci vere che
  // con otto, di cui cinque calcolate su due partite. La soglia e' scritta accanto a
  // ciascuna, e i numeri piccoli restano visibili ma dichiarati.
  const partitaDi = {};
  (DATA.matches || []).forEach(m => partitaDi[m.match_id] = m);

  function media(v){ return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; }

  function curiosita(g){
    const righe = g.righe;
    const voci = [];
    const scheda = (titolo, testo, nota) => voci.push(
      `<div style="padding:10px 0; border-bottom:1px solid var(--panel-2,rgba(255,255,255,.06));">
         <div style="font-size:12px; color:var(--muted); margin-bottom:2px;">${titolo}</div>
         <div style="font-size:13.5px; line-height:1.5;">${testo}</div>
         ${nota ? `<div style="font-size:11px; color:var(--muted); margin-top:2px;">${nota}</div>` : ""}
       </div>`);
    const seg = (n) => n === 1 ? "1 partita" : `${n} partite`;

    // Dove rende di piu'. Il confronto e' ANCORATO al ruolo abituale, cioe' quello con
    // piu' presenze: prima prendeva il migliore contro il peggiore fra tutti i reparti
    // con almeno tre partite, e per chi ha 32 presenze da attaccante finiva a confrontare
    // nove partite a centrocampo con tre da esterno - un paragone tra due eccezioni, che
    // del giocatore non dice niente (segnalato il 24/08/2026).
    const perReparto = {};
    righe.forEach(r => { if(r.gruppo) (perReparto[r.gruppo] = perReparto[r.gruppo] || []).push(r.rating); });
    const reparti = Object.entries(perReparto)
      .map(([k, v]) => ({ k, n: v.length, m: media(v) })).sort((a, b) => b.n - a.n);
    const etichettaReparto = k => (GROUP_LABELS[k] || k);
    if(reparti.length){
      const casa = reparti[0];
      const alternativi = reparti.slice(1).filter(r => r.n >= MIN_CONFRONTO_REPARTO);
      if(alternativi.length){
        // Tra le alternative vince quella con PIU' PARTITE, non quella con lo scarto piu'
        // vistoso. Scegliere lo scarto maggiore riportava il difetto da cui siamo partiti:
        // per Pesix_97 preferiva tre partite da esterno a nove da centrocampista, perche'
        // la differenza era piu' grande - cioe' premiava proprio il campione piu' fragile.
        const alt = alternativi[0];
        const d = alt.m - casa.m;
        scheda("Dove rende di più",
          Math.abs(d) < 0.15
            ? `Rende uguale ovunque: <strong>${casa.m.toFixed(2)}</strong> nel suo ruolo abituale
               (${etichettaReparto(casa.k).toLowerCase()}), <strong>${alt.m.toFixed(2)}</strong> da ${etichettaReparto(alt.k).toLowerCase()}.`
            : `${d > 0 ? "Rende meglio" : "Rende meno"} da <strong>${etichettaReparto(alt.k).toLowerCase()}</strong>
               (${alt.m.toFixed(2)}) che nel suo ruolo abituale di ${etichettaReparto(casa.k).toLowerCase()}
               (${casa.m.toFixed(2)}): <strong>${d > 0 ? "+" : "−"}${Math.abs(d).toFixed(2)}</strong>.`,
          reparti.map(r => `${etichettaReparto(r.k).toLowerCase()} ${seg(r.n)}`).join(" · ") +
          (alt.n < 5 ? ` — attenzione, ${seg(alt.n)} da ${etichettaReparto(alt.k).toLowerCase()} sono poche per un confronto solido` : ""));
      } else {
        // Nessun secondo reparto con abbastanza partite: dirlo e' comunque un fatto utile.
        const altrove = reparti.slice(1).reduce((t, r) => t + r.n, 0);
        scheda("Dove rende di più",
          `Gioca quasi solo da <strong>${etichettaReparto(casa.k).toLowerCase()}</strong>:
           ${seg(casa.n)} lì${altrove ? `, ${seg(altrove)} altrove` : ""}, media
           <strong>${casa.m.toFixed(2)}</strong>. Non c'è un altro reparto con abbastanza
           partite per un confronto.`,
          reparti.length > 1
            ? reparti.map(r => `${etichettaReparto(r.k).toLowerCase()} ${seg(r.n)}`).join(" · ") : null);
      }
    }

    // Se cresce quando la squadra vince o se la tiene su quando perde.
    const inV = righe.filter(r => partitaDi[r.match_id]?.win).map(r => r.rating);
    const inS = righe.filter(r => partitaDi[r.match_id]?.loss).map(r => r.rating);
    if(inV.length >= 5 && inS.length >= 5){
      const d = media(inV) - media(inS);
      scheda("Vittorie e sconfitte",
        d > 0.8 ? `Segue molto l'andamento della squadra: <strong>${media(inV).toFixed(2)}</strong> nelle vittorie
                   contro <strong>${media(inS).toFixed(2)}</strong> nelle sconfitte, ${d.toFixed(2)} di scarto.`
        : d < 0.25 ? `Tiene lo stesso rendimento comunque vada: <strong>${media(inV).toFixed(2)}</strong> nelle
                      vittorie, <strong>${media(inS).toFixed(2)}</strong> nelle sconfitte.`
        : `<strong>${media(inV).toFixed(2)}</strong> nelle vittorie, <strong>${media(inS).toFixed(2)}</strong>
           nelle sconfitte: ${d.toFixed(2)} di scarto.`,
        `${seg(inV.length)} vinte, ${seg(inS.length)} perse`);
    }

    // Contro chi rende. Piu' forte o piu' debole del club nello stesso momento (scartoLivello),
    // non rispetto al nostro livello di oggi.
    const forti = righe.filter(r => { const d = scartoLivello(partitaDi[r.match_id]); return d !== null && d >= 0; }).map(r => r.rating);
    const deboli = righe.filter(r => { const d = scartoLivello(partitaDi[r.match_id]); return d !== null && d < 0; }).map(r => r.rating);
    if(forti.length >= 5 && deboli.length >= 5){
      const d = media(forti) - media(deboli);
      scheda("Contro avversari più forti",
        Math.abs(d) < 0.2
          ? `Non cambia: <strong>${media(forti).toFixed(2)}</strong> contro chi è più forte del club,
             <strong>${media(deboli).toFixed(2)}</strong> contro chi è più debole.`
          : d > 0
            ? `Sale nelle partite difficili: <strong>${media(forti).toFixed(2)}</strong> contro i più forti,
               <strong>${media(deboli).toFixed(2)}</strong> contro i più deboli.`
            : `Rende meno quando l'avversario è forte: <strong>${media(forti).toFixed(2)}</strong> contro
               <strong>${media(deboli).toFixed(2)}</strong>, ${Math.abs(d).toFixed(2)} in meno.`,
        `${seg(forti.length)} contro squadre più forti del club, ${seg(deboli.length)} contro più deboli, confrontate nello stesso momento`);
    }

    // QUI C'ERA "Come regge la serata": prime due partite contro dalla quinta in poi.
    // Tolta il 24/08/2026 perche' misurava rumore. Tre misure, in ordine di gravita':
    //
    //  1. il confronto era sbilanciato. La quinta partita esiste solo nelle serate lunghe
    //     (7 su 10), mentre "inizio serata" pescava da tutte e dieci: due popolazioni
    //     diverse. Calcolandolo DENTRO ogni serata, quattro giudizi su dieci cambiavano e
    //     due invertivano il segno;
    //  2. anche corretto non si confermava: prime cinque serate contro ultime cinque,
    //     affidabilita' +0.13 su sei giocatori. Uno passava da +0.92 a -0.20;
    //  3. non esiste nemmeno per la squadra: pendenza +0.013 voto per partita, e
    //     rimescolando le posizioni a caso il valore esce piu' estremo nel 70% dei casi.
    //
    // La scheda pero' una risposta la dava, con due decimali. Rifarla non serve finche'
    // l'archivio non raddoppia: la misura si rifa' con `python3 affidabilita.py --serata`.

    // Quanto la squadra dipende da lui. Serve un numero decente di partite senza.
    const suoi = new Set(righe.map(r => r.match_id));
    const con = (DATA.matches || []).filter(m => suoi.has(m.match_id));
    const senza = (DATA.matches || []).filter(m => !suoi.has(m.match_id));
    if(senza.length >= 5 && con.length >= 5){
      const vinteCon = con.filter(m => m.win).length;
      const vinteSenza = senza.filter(m => m.win).length;
      const pc = 100 * vinteCon / con.length;
      const ps = 100 * vinteSenza / senza.length;
      // Le percentuali mostrate sono quelle vere, con accanto i conteggi che ne rendono
      // evidente la solidita'. Il GIUDIZIO invece usa valori tirati verso la media della
      // squadra in proporzione alle partite: su sei assenze un 50% e' tre vittorie su
      // sei, cioe' un caso, e senza correzione diventava "la squadra va peggio senza".
      const tutte = DATA.matches || [];
      const mediaClub = tutte.length ? 100 * tutte.filter(m => m.win).length / tutte.length : 50;
      const verso = (perc, n) => {
        const c = n / (n + CREDIBILITA_PARTITE);
        return c * perc + (1 - c) * mediaClub;
      };
      const d = verso(pc, con.length) - verso(ps, senza.length);
      const conta = (v, n) => `${v} ${v === 1 ? "vittoria" : "vittorie"} su ${n}`;
      scheda("Con lui e senza di lui",
        Math.abs(d) < 5
          ? `Nessuna differenza rilevabile: <strong>${Math.round(pc)}%</strong> di vittorie quando c'è
             (${conta(vinteCon, con.length)}), <strong>${Math.round(ps)}%</strong> quando non c'è
             (${conta(vinteSenza, senza.length)}).`
          : `La squadra vince il <strong>${Math.round(pc)}%</strong> quando c'è
             (${conta(vinteCon, con.length)}) e il <strong>${Math.round(ps)}%</strong> quando non c'è
             (${conta(vinteSenza, senza.length)}): ${d > 0 ? "con lui va meglio" : "senza di lui va meglio"},
             di circa <strong>${Math.abs(Math.round(d))} punti</strong> una volta tenuto conto di
             quante partite reggono il confronto.`,
        senza.length < 12
          ? `Solo ${seg(senza.length)} senza di lui: il confronto è indicativo, non una conclusione.`
          : null);
    }

    // Quanta parte dei gol passa da lui.
    const contributi = righe.reduce((t, r) => t + (r.goals || 0) + (r.assists || 0), 0);
    const golSquadra = [...suoi].reduce((t, id) => t + (partitaDi[id]?.goals_for || 0), 0);
    if(golSquadra > 0){
      scheda("Quota nei gol",
        `Partecipa al <strong>${Math.round(100 * contributi / golSquadra)}%</strong> dei gol segnati dal club
         nelle partite che gioca: ${contributi} tra gol e assist su ${golSquadra}.`);
    }

    // Estremi: due partite concrete valgono piu' di una media.
    const migliore = righe.reduce((a, b) => (b.rating > a.rating ? b : a));
    const peggiore = righe.reduce((a, b) => (b.rating < a.rating ? b : a));
    const nome = id => partitaDi[id]?.opponent_name || "—";
    scheda("I due estremi",
      `Meglio: <strong>${migliore.rating.toFixed(1)}</strong> contro ${nome(migliore.match_id)}
       (${migliore.goals || 0} gol, ${migliore.assists || 0} assist). Peggio:
       <strong>${peggiore.rating.toFixed(1)}</strong> contro ${nome(peggiore.match_id)}.`);

    // Forma: le ultime cinque contro la sua media.
    if(righe.length >= 12){
      const ultime = righe.slice(-5).map(r => r.rating);
      const d = media(ultime) - g.s.voto;
      scheda("Come sta adesso",
        `Ultime cinque partite: <strong>${media(ultime).toFixed(2)}</strong> di media, ${d >= 0 ? "+" : ""}${d.toFixed(2)}
         rispetto alla sua media di sempre (${g.s.voto.toFixed(2)}).`);
    }

    if(voci.length === 0) return "";
    return `<div class="panel" style="margin-bottom:12px;">
      <h3 style="margin:0 0 4px; font-size:15px;">Cosa dicono i dati su ${g.nome}</h3>
      ${voci.join("")}
    </div>`;
  }

  function disegna(){
    metroEl.innerHTML = METRI.map(m =>
      `<span class="filter-btn ${m.id === metro ? "active" : ""}" data-m="${m.id}">${m.lab}</span>`).join("");
    metroEl.querySelectorAll(".filter-btn").forEach(b =>
      b.addEventListener("click", () => { metro = b.dataset.m; disegna(); }));

    listaEl.innerHTML = giocatori.map(g =>
      `<span class="filter-btn ${g.nome === scelto ? "active" : ""}" data-n="${g.nome}">${g.nome}
       <span style="opacity:.65;">${g.s.n}</span></span>`).join("");
    listaEl.querySelectorAll(".filter-btn").forEach(b =>
      b.addEventListener("click", () => { scelto = b.dataset.n; disegna(); }));

    const g = giocatori.find(x => x.nome === scelto) || giocatori[0];
    const rif = riferimento(g);

    // Le curiosita' non dipendono dal metro scelto: parlano del giocatore e basta. Stanno
    // percio' sopra, e i tre metri di confronto sotto, accanto alla tabella che governano.
    curiositaEl.innerHTML = curiosita(g);

    if(!rif){
      confrontoEl.innerHTML = `<div class="panel"><div class="empty">
        ${metro === "tempo"
          ? `Servono almeno ${MIN_RIGHE * 2} partite archiviate per confrontare ${g.nome} con sé stesso: ne ha ${g.s.n}.`
          : `Nessun altro giocatore nel reparto di ${g.nome} con cui confrontarlo.`}
      </div></div>`;
      return;
    }

    const righe = DIM.map(d => {
      const suo = rif.attuale[d.k], base = rif.s[d.k];
      const sc = scartoDi(d, suo, base);
      const forza = (suo - base) / dispersione[d.k];
      const scarso = d.minimo && !d.minimo(rif.attuale);
      const col = d.neutra || Math.abs(forza) < 0.4 ? "var(--muted)"
                : forza > 0 ? "var(--ok,#4ade80)" : "var(--loss)";
      const larghezza = Math.min(100, Math.abs(forza) * 45);
      return `<tr>
        <td data-label="Indicatore">${d.lab}${d.neutra ? ` <span style="color:var(--muted); font-size:11px;">(né bene né male)</span>` : ""}</td>
        <td data-label="${rif.etichettaAttuale}" class="lb-value">${d.f(suo)}${scarso ? ` <span style="color:var(--muted); font-size:11px;" title="Troppi pochi tentativi perché la percentuale significhi qualcosa">·  pochi dati</span>` : ""}</td>
        <td data-label="Riferimento" style="color:var(--muted);">${d.f(base)}</td>
        <td data-label="Scarto">
          <span style="color:${col}; font-size:12px;">${sc.testo}</span>
          <div style="height:4px; border-radius:2px; background:${col}; opacity:.5; width:${larghezza}%; margin-top:3px;"></div>
        </td>
        <td class="tel-oss"><span class="tel-chi"><span class="tel-eti">${d.lab}${d.neutra ? ` <span class="tel-neutra">né bene né male</span>` : ""}</span>`
        + `<span class="tel-sotto">rif. ${d.f(base)} · <span style="color:${col};">${sc.testo}</span></span></span>`
        + `<span class="tel-valore"><b>${d.f(suo)}</b>${scarso ? `<span>pochi dati</span>` : ""}</span></td>
      </tr>`;
    }).join("");

    confrontoEl.innerHTML = `<div class="panel">
      <div style="display:flex; flex-wrap:wrap; gap:10px; align-items:baseline; margin-bottom:6px;">
        <strong style="font-size:17px;">${g.nome}</strong>
        <span style="font-size:12px; color:var(--muted);">${GROUP_LABELS[g.gruppo] || "—"} · ${g.s.n} partite in archivio</span>
      </div>
      <div style="font-size:13px; line-height:1.6; margin-bottom:14px;">${frase(g, rif)}</div>
      <div style="font-size:12px; color:var(--muted); margin-bottom:10px;">
        Confronto con ${rif.etichetta}.${g.s.n < 15 ? ` Campione ridotto: con ${g.s.n} partite qualche scarto può essere casuale.` : ""}
      </div>
      <div class="table-wrap">
        <table class="responsive-table oss-tabella">
          <thead><tr><th>Indicatore</th><th>${rif.etichettaAttuale}</th><th>Riferimento</th><th>Scarto</th></tr></thead>
          <tbody>${righe}</tbody>
        </table>
      </div>
    </div>`;
  }
  disegna();
})();

// ---- Pagellone FC26 ----
// Congelato il 15/09/2026: DATA.pagelloneFC26 arriva da un JSON scritto a mano
// (pagellone_fc26.json), non da un calcolo su questa pagina. Non ricalcola niente e non
// legge il roster: se lo facesse, dopo il passaggio a FC 27 i contatori di carriera dei
// giocatori ripartirebbero a mescolare i due titoli sotto lo stesso nome. Vedi
// carica_pagellone_fc26() in generate_dashboard.py per il motivo per cui resta cosi'.
(function renderPagelloneFC26(){
  const p = DATA.pagelloneFC26;
  const verdettoEl = document.getElementById("pagelloneVerdetto");
  const gridEl = document.getElementById("pagelloneGrid");
  if(!verdettoEl || !gridEl || !p) return;

  verdettoEl.innerHTML = `
    <div style="font-family:inherit; font-size:12px; text-transform:uppercase; letter-spacing:.06em; color:var(--accent-2); font-weight:700; margin-bottom:10px;">
      Il verdetto della stagione
    </div>
    <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(210px,1fr)); gap:10px;">
      ${p.verdetto.map(v => `
        <div style="background:var(--panel-2); border:1px solid var(--border); border-radius:8px; padding:10px 12px;">
          <div style="font-size:10.5px; color:var(--muted); text-transform:uppercase; letter-spacing:.03em;">${v.titolo}</div>
          <div style="font-size:13.5px; margin-top:3px;"><strong class="player-link" data-player="${v.chi}">${v.chi}</strong> — ${v.valore}</div>
        </div>`).join("")}
    </div>
    <div style="font-size:11px; color:var(--muted); margin-top:12px;">
      ${p.stagione.partite} partite di club dall'inizio della stagione FC26 · ${p.stagione.vittorie}V
      ${p.stagione.pareggi}N ${p.stagione.sconfitte}P · ${p.stagione.golFatti} gol fatti, ${p.stagione.golSubiti} subiti ·
      fermo al ${p.finoAl.split("-").reverse().join("/")}
    </div>`;

  gridEl.innerHTML = p.giocatori.map(g => `
    <div class="pagellone-card">
      <div class="pc-riga1">
        <div class="pc-voto">${g.voto.toFixed(1)}</div>
        <div class="pc-chi">
          <div class="pc-rank">${g.rankLabel || (g.rank + "° della rosa")}</div>
          <h3 class="player-link" data-player="${g.nome}">${g.nome}</h3>
          <span class="pc-ruolo">${g.ruolo}</span>
        </div>
      </div>
      <div class="pc-stat">${g.stat}</div>
      <p>${g.testo}</p>
    </div>`).join("");
})();

// ---- Pagellone 2026 ----
// Le pagelle ironiche di Capodanno, congelate in pagellone_2026.json come quelle di FC 26: un
// banner in Home e una pagina sua. Il file c'e' solo per il titolo che lo dichiara.
(function renderPagellone26(){
  const p = DATA.pagellone2026;
  const corpo = document.getElementById("p26Corpo"), banner = document.getElementById("pagellone26Banner");
  if(!p || !corpo || !banner) return;
  document.getElementById("p26BannerSub").textContent = p.sotto;
  banner.hidden = false;
  corpo.innerHTML = `
    <div class="p26-testa">${p.sotto}</div>
    <h2>${p.squadra.titolo}</h2>
    <div class="p26-numeri">${p.squadra.numeri.map(([n, t]) => `<div><b>${n}</b>${t}</div>`).join("")}</div>
    <div class="p26-testi">${p.squadra.testi.map(t => `<p>${t}</p>`).join("")}</div>
    <div class="p26-gemello"><h2>${p.gemello.titolo}</h2><p>${p.gemello.testo}</p>
      ${p.gemello.barre.map(([t, w]) => `<div class="p26-barra" style="width:${w}%">${t}</div>`).join("")}</div>
    <h2>Le pagelle, dal più bravo al più Smilzo</h2>
    <div class="p26-griglia">${p.giocatori.map(g => `
      <article class="p26-card">
        <div class="p26-riga"><div class="p26-voto">${g.voto}</div>
          <div><h3 class="player-link" data-player="${g.nome}">${g.nome}</h3><span class="p26-ruolo">${g.ruolo}</span></div></div>
        <div class="p26-gem">Gemello brutto: ${g.gemello}</div>
        <div class="p26-stat">${g.stat}</div>
        <p>${g.testo}</p>
      </article>`).join("")}</div>
    <p class="p26-fine">${p.chiusura}</p>
    <p class="p26-note">Stagione FC 27, ferma alla serata del 31 dicembre 2026: non si aggiorna più. I paragoni sono
      per ridere. Dati dei calciatori veri: ${p.fonti.map(([t, u]) => `<a href="${u}" target="_blank" rel="noopener">${t}</a>`).join(", ")}.</p>`;
})();

// ---- Serate ----
// Le serate arrivano gia' raggruppate da Python (stessa regola di serata.py); qui si
// ricostruisce il resto dai dati che la pagina ha comunque, senza duplicare niente.
// Sul telefono una serata mostra le prime cinque partite e un tasto per le altre (18/11/2026).
const TEL_PARTITE_SERATA = 5;
(function renderSerate(){
  const filtriEl = document.getElementById("serateFiltri");
  const detEl = document.getElementById("serataDettaglio");
  if(!filtriEl || !detEl) return;
  const serate = DATA.serate || [];
  if(serate.length === 0){
    detEl.innerHTML = '<div class="empty">Nessuna serata in archivio.</div>';
    filtriEl.remove();
    return;
  }

  const matchById = new Map((DATA.matches || []).map(m => [m.match_id, m]));
  detEl.addEventListener("click", e => {
    const b = e.target.closest(".tel-tutte");
    if(!b) return;
    b.previousElementSibling.classList.add("tutte");
    b.remove();
  });
  const storico = (DATA.history || [])
    .map(h => ({ t: new Date(h.fetched_at).getTime(), v: h.skill_rating }))
    .filter(h => !isNaN(h.t) && h.v != null)
    .sort((a, b) => a.t - b.t);

  const soloOra = iso => new Date(iso).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });

  // Una sessione che scavalca la mezzanotte porta la data del giorno in cui e' cominciata,
  // ma finisce il giorno dopo. Senza dirlo, due schede dello stesso giorno sembravano
  // separate da pochi minuti quando in mezzo c'erano ventun ore: il 04/08/2026 una serata
  // finiva "alle 01:04" e l'altra cominciava "alle 01:11", su due notti diverse.
  // Una sessione cominciata dopo mezzanotte porta l'etichetta della sera precedente, ma
  // le partite sono state giocate il giorno dopo: la dicitura lo dice per esteso, cosi'
  // l'etichetta e gli orari non sembrano contraddirsi.
  const quando = s => s.notte
    ? `notte fra il ${s.giorno} e il ${s.giornoInizio}, dalle ${s.inizio} alle ${s.fine}`
    : (s.giornoFine && s.giornoFine !== s.giornoInizio
        ? `dalle ${s.inizio} alle ${s.fine} del ${s.giornoFine}`
        : `dalle ${s.inizio} alle ${s.fine}`);

  // Lo skill rating non viene rilevato a ogni partita ma a ogni giro riuscito. Per la
  // serata si prende l'ultimo valore noto PRIMA che cominciasse e l'ultimo prima che
  // cominci la serata successiva.
  //
  // Non il primo valore dopo l'ultima partita: EA pubblica in ritardo, quindi il rating
  // continua a muoversi anche dopo che avete spento. La sera del 23/08/2026 il rilevamento
  // subito dopo l'ultima partita diceva 1883, e cinque minuti dopo - registrata la settima
  // partita - 1892. Fermarsi al primo valore avrebbe attribuito alla serata nove punti in
  // meno di quelli che ha prodotto.
  function variazione(partite, limite){
    const t0 = new Date(partite[0].played_at).getTime();
    const t1 = new Date(partite[partite.length - 1].played_at).getTime();
    const prima = storico.filter(h => h.t <= t0).pop();
    const dopo = storico.filter(h => h.t >= t1 && h.t < limite).pop();
    if(!prima || !dopo) return null;
    return { da: prima.v, a: dopo.v, delta: dopo.v - prima.v };
  }

  function scheda(s, limite){
    const partite = s.matchIds.map(id => matchById.get(id)).filter(Boolean);
    if(partite.length === 0) return '<div class="empty">Partite non disponibili.</div>';
    let v = 0, n = 0, gf = 0, gs = 0;
    partite.forEach(m => {
      gf += m.goals_for || 0; gs += m.goals_against || 0;
      if(m.goals_for > m.goals_against) v++; else if(m.goals_for === m.goals_against) n++;
    });
    const p = partite.length - v - n;

    const agg = {};
    partite.forEach(m => {
      (DATA.matchPlayers[m.match_id] || []).forEach(x => {
        const a = agg[x.player_name] = agg[x.player_name] ||
          { nome: x.player_name, n: 0, somma: 0, gol: 0, ass: 0, mom: 0, gruppi: {} };
        a.n++; a.somma += x.rating || 0; a.gol += x.goals || 0;
        a.ass += x.assists || 0; a.mom += x.mom || 0;
        const g = ROLE_EXCEPTIONS[m.match_id + "|" + x.player_name]
               || groupForMatch(x.player_name, x.pos);
        if(g) a.gruppi[g] = (a.gruppi[g] || 0) + 1;
      });
    });
    const giocatori = Object.values(agg).map(a => ({ ...a, media: a.somma / a.n }))
      .sort((x, y) => y.media - x.media);

    const sr = variazione(partite, limite);
    const srHtml = sr
      ? `<span style="color:${sr.delta > 0 ? "var(--ok,#4ade80)" : sr.delta < 0 ? "var(--loss)" : "var(--muted)"};">
           ${sr.da} → ${sr.a} (${sr.delta > 0 ? "+" : ""}${sr.delta})</span>`
      : `<span style="color:var(--muted);">variazione non rilevata</span>`;

    const badge = s.daConfermare
      ? `<span style="font-size:11px; color:var(--muted); border:1px solid var(--border); border-radius:4px; padding:2px 7px; margin-left:8px;">ruoli da confermare</span>`
      : "";

    const esito = m => m.goals_for > m.goals_against ? ["V", "var(--ok,#4ade80)"]
                     : m.goals_for === m.goals_against ? ["P", "var(--muted)"]
                     : ["S", "var(--loss)"];

    return `
      <div class="panel" style="margin-bottom:12px;">
        <div style="display:flex; flex-wrap:wrap; gap:10px; align-items:baseline; margin-bottom:10px;">
          <strong style="font-size:16px;">${s.giorno}</strong>
          <span style="font-size:12px; color:var(--muted);">${quando(s)}</span>
          ${badge}
          ${EVENTI_DIVISIONE.filter(e => e.serata && e.serata.chiave === s.chiave).map(e => e.tipo === "promozione"
            ? `<span class="record-nuovo" data-evento="promozione">promozione</span>`
            : `<span class="record-pari" data-evento="retrocessione">retrocessione</span>`).join(" ")}
        </div>
        ${s.inizioIncerto ? `<div style="font-size:12px; color:var(--muted); margin:-4px 0 12px; line-height:1.5;">
          È la prima serata dell'archivio, e quasi certamente non è intera: le partite giocate prima
          non sono mai state catturate, perché EA ne espone solo dieci alla volta e la raccolta è
          cominciata dopo.</div>` : ""}
        <div class="tel-riquadri">
          <div class="tel-riquadro"><span>Partite</span><b data-v="partite">${partite.length}</b></div>
          <div class="tel-riquadro"><span>Saldo</span><b data-v="saldo">${v}V ${n}P ${p}S</b></div>
          <div class="tel-riquadro"><span>Gol fatti – subiti</span><b data-v="gol">${gf} – ${gs}</b></div>
          <div class="tel-riquadro"><span>Skill rating</span><b data-v="skill">${sr
            ? `<span style="color:${sr.delta > 0 ? "var(--ok,#4ade80)" : sr.delta < 0 ? "var(--loss)" : "var(--muted)"};">${sr.a} (${sr.delta > 0 ? "+" : sr.delta < 0 ? "−" : ""}${Math.abs(sr.delta)})</span>`
            : `<span style="color:var(--muted); font-size:12.5px; font-weight:400;">non rilevato</span>`}</b></div>
        </div>
        <div class="serata-riga-numeri" style="display:flex; flex-wrap:wrap; gap:18px; font-size:13px; margin-bottom:14px;">
          <span><strong>${partite.length}</strong> partite</span>
          <span><strong>${v}</strong>V <strong>${n}</strong>P <strong>${p}</strong>S</span>
          <span>${gf} gol fatti, ${gs} subiti</span>
          <span>Skill rating: ${srHtml}</span>
        </div>
        <div class="tel-titoletto">Partite</div>
        <div class="table-wrap" style="margin-bottom:14px;">
          <table class="responsive-table serata-partite">
            <thead><tr><th>Ora</th><th>Avversario</th><th>Risultato</th><th>Esito</th></tr></thead>
            <tbody>${partite.map((m, i) => {
              const [e, c] = esito(m);
              const cls = m.goals_for > m.goals_against ? "W" : m.goals_for === m.goals_against ? "T" : "L";
              return `<tr data-match="${m.match_id}"${i >= TEL_PARTITE_SERATA ? ' class="tel-oltre"' : ""}>
                <td data-label="Ora">${soloOra(m.played_at)}</td>
                <td data-label="Avversario">${m.opponent_name || "—"}${String(m.match_id).startsWith("manuale-") ? ' <span class="pos-badge" title="Inserita a mano: EA la conta ma non l\'ha pubblicata">a mano</span>' : ""}</td>
                <td data-label="Risultato" class="lb-value">${m.goals_for}-${m.goals_against}</td>
                <td data-label="Esito"><span style="color:${c}; font-weight:600;">${e}</span></td>
                <td class="tel-partita"><span class="tel-esito badge ${cls}">${e}</span>`
                + `<span class="tel-chi"><span class="tel-avv">${m.opponent_name || "—"}</span>`
                + `<span class="tel-sotto">${soloOra(m.played_at)}</span></span>`
                + `<span class="tel-ris">${m.goals_for} – ${m.goals_against}</span></td>
              </tr>`;
            }).join("")}</tbody>
          </table>
          ${partite.length > TEL_PARTITE_SERATA
            ? `<button type="button" class="tel-tutte">Mostra tutte le ${partite.length} partite</button>` : ""}
        </div>
        <div class="tel-titoletto">Giocatori</div>
        <div class="table-wrap">
          <table class="responsive-table serata-giocatori">
            <thead><tr>
              <th>Giocatore</th><th>Reparto</th><th>Presenze</th><th>Media voto</th>
              <th>Gol</th><th>Assist</th><th>MOTM</th>
            </tr></thead>
            <tbody>${giocatori.map(a => {
              const rep = Object.entries(a.gruppi).sort((x, y) => y[1] - x[1])
                .map(([g, q]) => (GROUP_LABELS[g] || g) + (Object.keys(a.gruppi).length > 1 ? ` ${q}` : ""))
                .join(", ");
              return `<tr>
                <td data-label="Giocatore"><span class="player-link" data-player="${a.nome}">${a.nome}</span></td>
                <td data-label="Reparto" style="color:var(--muted); font-size:12px;">${rep || "—"}</td>
                <td data-label="Presenze">${a.n}</td>
                <td data-label="Media voto" class="lb-value">${a.media.toFixed(2)}</td>
                <td data-label="Gol">${a.gol}</td>
                <td data-label="Assist">${a.ass}</td>
                <td data-label="MOTM">${a.mom || "—"}</td>
                <td class="tel-giocatore"><span class="tel-chi"><span><span class="player-link pname" data-player="${a.nome}">${a.nome}</span>${a.mom ? `<span class="tel-motm" title="Migliore in campo ${a.mom} ${a.mom === 1 ? "volta" : "volte"}">⭐${a.mom > 1 ? a.mom : ""}</span>` : ""}</span>`
                + `<span class="tel-sotto">${[rep || "—", `${a.n} pres`, a.gol ? `${a.gol} gol` : "", a.ass ? `${a.ass} assist` : ""].filter(Boolean).join(" · ")}</span></span>`
                + `<span class="tel-voto">${a.media.toFixed(2)}</span></td>
              </tr>`;
            }).join("")}</tbody>
          </table>
        </div>
      </div>`;
  }

  // Un bottone per GIORNO, non per sessione. Capita di giocare il pomeriggio e poi la
  // sera - il 18/08/2026 e' successo - e quelle restano due serate distinte nei conti,
  // ma due bottoni con la stessa data addosso sono solo fastidiosi da guardare. Il
  // giorno con due sessioni mostra semplicemente due schede, che si distinguono da sole
  // perche' ognuna dichiara i propri orari.
  const giorni = [];
  serate.forEach(s => {
    const g = giorni.find(x => x.giorno === s.giorno);
    if(g) g.sessioni.push(s);
    else giorni.push({ giorno: s.giorno, sessioni: [s] });
  });

  const limiteDi = s => {
    const i = serate.findIndex(x => x.chiave === s.chiave);
    const prossima = serate[i - 1];   // l'elenco e' dal piu' recente: la successiva e' prima
    return prossima
      ? new Date(matchById.get(prossima.matchIds[0]).played_at).getTime()
      : Infinity;
  };

  // Ogni giorno prende anche una data vera (anno/mese/numero), con lo stesso scarto di
  // sei ore usato in Python per "sera" (generate_dashboard.py, elenco_serate): senza,
  // un giorno vicino a mezzanotte finirebbe piazzato nel mese sbagliato della griglia.
  giorni.forEach(g => {
    const primo = matchById.get(g.sessioni[0].matchIds[0]);
    const sera = new Date(new Date(primo.played_at).getTime() - 6 * 3600 * 1000);
    g.anno = sera.getFullYear();
    g.mese = sera.getMonth();
    g.numGiorno = sera.getDate();
    g.partite = g.sessioni.reduce((n, s) => n + s.matchIds.length, 0);
  });

  // I mesi con almeno una serata, dal piu' recente: e' quello che si apre di default,
  // non il mese del calendario di oggi (con una pausa lunga potrebbero non coincidere).
  const mesi = [];
  giorni.forEach(g => {
    if(!mesi.find(m => m.anno === g.anno && m.mese === g.mese)) mesi.push({ anno: g.anno, mese: g.mese });
  });
  mesi.sort((a, b) => (b.anno - a.anno) || (b.mese - a.mese));

  let meseIdx = 0;
  let scelto = giorni[0].giorno;

  const NOMI_MESE = ["gennaio","febbraio","marzo","aprile","maggio","giugno","luglio",
    "agosto","settembre","ottobre","novembre","dicembre"];
  const NOMI_GIORNO = ["Lun","Mar","Mer","Gio","Ven","Sab","Dom"];

  function disegna(){
    const { anno, mese } = mesi[meseIdx];
    const primoDelMese = new Date(anno, mese, 1);
    // getDay(): 0=domenica..6=sabato. La griglia comincia di lunedi'.
    const primaColonna = (primoDelMese.getDay() + 6) % 7;
    const giorniNelMese = new Date(anno, mese + 1, 0).getDate();

    const celle = [];
    for(let i = 0; i < primaColonna; i++) celle.push(null);
    for(let d = 1; d <= giorniNelMese; d++){
      celle.push(giorni.find(g => g.anno === anno && g.mese === mese && g.numGiorno === d)
        || { vuoto: true, numGiorno: d });
    }

    const celleHtml = celle.map(c => {
      if(c === null) return `<span class="calDay fuori"></span>`;
      if(c.vuoto) return `<span class="calDay vuoto">${c.numGiorno}</span>`;
      // Un giorno con piu' sessioni (es. pomeriggio e sera) si distingue da uno con una
      // sola: badge quadrato dorato invece che cerchietto rosso, non solo il numero.
      const multi = c.sessioni.length > 1 ? " multi" : "";
      const attiva = c.giorno === scelto ? " active" : "";
      // Una promozione o una retrocessione in una delle sessioni del giorno: una freccia sul
      // numero, cosi' i momenti della scalata si trovano nel calendario (28/10/2026).
      const ev = EVENTI_DIVISIONE.filter(e => e.serata && c.sessioni.some(s => s.chiave === e.serata.chiave));
      const freccia = ev.length
        ? `<span class="calEvento" data-evento="${ev[0].tipo}" title="${ev.map(e => e.tipo).join(", ")}">${ev[0].tipo === "promozione" ? "⬆" : "⬇"}</span>` : "";
      return `<span class="calDay haPartite${multi}${attiva}" data-g="${c.giorno}">${freccia}${c.numGiorno}` +
        `<span class="badge">${c.partite}</span></span>`;
    }).join("");

    filtriEl.innerHTML = `
      <div class="calMese">
        <span class="calNav" data-d="1"${meseIdx >= mesi.length - 1 ? ' style="visibility:hidden;"' : ""}>&lsaquo;</span>
        <span class="calTitolo">${NOMI_MESE[mese]} ${anno}</span>
        <span class="calNav" data-d="-1"${meseIdx <= 0 ? ' style="visibility:hidden;"' : ""}>&rsaquo;</span>
      </div>
      <div class="calGrid">
        ${NOMI_GIORNO.map(n => `<span class="calDow">${n}</span>`).join("")}
        ${celleHtml}
      </div>`;

    filtriEl.querySelectorAll(".calNav").forEach(b => b.addEventListener("click", () => {
      const nuovo = meseIdx + Number(b.dataset.d);
      if(nuovo < 0 || nuovo >= mesi.length) return;
      meseIdx = nuovo;
      // Cambiare mese senza selezionare niente lascerebbe la scheda sotto a mostrare la
      // sera del mese precedente, con la griglia sopra senza nessun giorno acceso: si
      // seleziona la sera piu' recente del mese appena mostrato.
      const { anno, mese } = mesi[meseIdx];
      const primaDelMese = giorni.find(g => g.anno === anno && g.mese === mese);
      if(primaDelMese) scelto = primaDelMese.giorno;
      disegna();
    }));
    filtriEl.querySelectorAll(".calDay.haPartite").forEach(b => b.addEventListener("click", () => {
      scelto = b.dataset.g;
      disegna();
    }));

    const g = giorni.find(x => x.giorno === scelto) || giorni[0];
    detEl.innerHTML = g.sessioni.map(s => scheda(s, limiteDi(s))).join("");
  }
  disegna();
})();

// ---- Partite ----
// Sul computer una tabella; sotto i 700px (18/11/2026) un elenco raggruppato per serata, con il
// saldo della serata nell'intestazione e una riga per partita (esito, avversario, ora e tipo,
// risultato). Come in Giocatori le celle della tabella restano nel DOM e il telefono ne aggiunge
// una sua (.tel-partita); le intestazioni di serata sono righe in piu' che il computer non
// mostra. La serata e' quella di DATA.serate, la stessa della sezione Serate: una partita
// all'una di notte appartiene alla sera prima. Vedi README, «Partite sul telefono».
const TIPO_PARTITA = { leagueMatch: "Campionato", playoffMatch: "Playoff", friendlyMatch: "Amichevole" };
function tipoPartita(t){ return TIPO_PARTITA[t] || t || "-"; }
function oraLocale(iso){
  const d = new Date(iso);
  return isNaN(d) ? "" : d.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
}
function titoloSerata(s, m){
  // La chiave della serata e' l'istante d'inizio: il giorno della settimana viene da li'.
  const d = new Date(s ? s.chiave : m.played_at);
  if(isNaN(d)) return s ? s.giorno : "";
  const t = d.toLocaleDateString("it-IT", { weekday: "short", day: "numeric", month: "long" });
  return t.charAt(0).toUpperCase() + t.slice(1);
}
// La riga compatta di un giocatore nella partita aperta: solo i numeri che dicono qualcosa.
function sintesiGiocatore(p){
  const pezzi = [ROLE_LABELS[p.pos] || p.pos || "-"];
  if(p.goals) pezzi.push(`${p.goals} gol`);
  if(p.assists) pezzi.push(`${p.assists} assist`);
  if(p.saves) pezzi.push(`${p.saves} parate`);
  if(p.pass_attempts) pezzi.push(`pass ${p.passes_made}/${p.pass_attempts}`);
  if(p.tackle_attempts) pezzi.push(`contr ${p.tackles_made}/${p.tackle_attempts}`);
  if(p.seconds_played) pezzi.push(`${Math.round(p.seconds_played / 60)}'`);
  return pezzi.join(" · ");
}
let filtroPartite = "tutte";

(function renderMatches(){
  const tbody = document.querySelector("#matchesTable tbody");
  const matches = DATA.matches || [];
  if(matches.length === 0){
    tbody.innerHTML = `<tr><td colspan="5" class="empty">Nessuna partita nel database</td></tr>`;
    return;
  }

  function disegna(){
    const visibili = matches.map((m, i) => ({ m, i }))
      .filter(({ m }) => filtroPartite === "tutte" || m.match_type === filtroPartite);
    // Il saldo di ogni serata, sulle sole partite mostrate dal filtro.
    const saldo = new Map();
    visibili.forEach(({ m }) => {
      const s = SERATA_DI_PARTITA.get(m.match_id), k = s ? s.chiave : m.match_id;
      const x = saldo.get(k) || { V: 0, P: 0, S: 0 };
      x[m.win ? "V" : (m.tie ? "P" : "S")]++;
      saldo.set(k, x);
    });
    const rowsHtml = [];
    let ultimaSerata = null;
    visibili.forEach(({ m, i }) => {
      const s = SERATA_DI_PARTITA.get(m.match_id), k = s ? s.chiave : m.match_id;
      if(k !== ultimaSerata){
        ultimaSerata = k;
        const x = saldo.get(k);
        rowsHtml.push(`<tr class="tel-serata" data-serata="${k}"><td colspan="5"><span>${titoloSerata(s, m)}</span>`
          + `<span class="tel-saldo">${x.V}V ${x.P}P ${x.S}S</span></td></tr>`);
      }
      const outcome = m.win ? "W" : (m.tie ? "T" : "L");
      const outcomeLabel = m.win ? "Vittoria" : (m.tie ? "Pareggio" : "Sconfitta");
      const aMano = String(m.match_id).startsWith("manuale-") ? ' <span class="pos-badge" title="Inserita a mano: EA la conta ma non l\'ha pubblicata">a mano</span>' : "";
      rowsHtml.push(`
        <tr class="match-row" data-idx="${i}" data-match="${m.match_id}">
          <td data-label="Data">${fmtDate(m.played_at)}</td>
          <td data-label="Tipo" class="pos-badge">${tipoPartita(m.match_type)}</td>
          <td data-label="Avversario">${m.opponent_name || "-"}${aMano}</td>
          <td data-label="Risultato">${m.goals_for} - ${m.goals_against}</td>
          <td data-label="Esito"><span class="badge ${outcome}">${outcomeLabel}</span></td>
          <td class="tel-partita"><span class="tel-esito badge ${outcome}">${ESITO_LETTERA[outcome]}</span>`
          + `<span class="tel-chi"><span class="tel-avv">${m.opponent_name || "-"}${aMano}</span>`
          + `<span class="tel-sotto">${oraLocale(m.played_at)} · ${tipoPartita(m.match_type)}</span></span>`
          + `<span class="tel-ris">${m.goals_for} – ${m.goals_against}</span></td>
        </tr>
        <tr class="match-detail" id="detail-${i}">
          <td colspan="5"><div class="inner"></div></td>
        </tr>
      `);
    });
    tbody.innerHTML = rowsHtml.length ? rowsHtml.join("")
      : `<tr><td colspan="5" class="empty">Nessuna partita di questo tipo</td></tr>`;
    document.querySelectorAll("#partiteFiltro .filter-btn").forEach(b => b.classList.toggle("active", b.dataset.tipo === filtroPartite));
  }

  function apri(row){
    const idx = row.dataset.idx;
    const detailRow = document.getElementById(`detail-${idx}`);
    const isOpen = detailRow.classList.contains("open");
    tbody.querySelectorAll(".match-detail").forEach(d => d.classList.remove("open"));
    tbody.querySelectorAll(".match-row.aperta").forEach(r => r.classList.remove("aperta"));
    if(isOpen) return;
    const match = matches[idx];
    const players = DATA.matchPlayers[match.match_id] || [];
    const inner = detailRow.querySelector(".inner");
    if(players.length === 0){
      inner.innerHTML = '<span class="empty">Nessun dettaglio giocatori disponibile</span>';
    } else {
      inner.innerHTML = `
        <table class="responsive-table pagelle">
          <thead><tr><th>Giocatore</th><th>Ruolo</th><th>Gol</th><th>Assist</th><th>Rating</th><th>Tiri</th><th>Passaggi</th><th>Contrasti</th><th>Parate</th><th>Minuti</th></tr></thead>
          <tbody>
            ${players.map(p => `
              <tr data-giocatore="${p.player_name}">
                <td data-label="Giocatore">${p.player_name}${p.mom ? " ⭐" : ""}</td>
                <td data-label="Ruolo" class="pos-badge">${p.pos}</td>
                <td data-label="Gol">${p.goals}</td>
                <td data-label="Assist">${p.assists}</td>
                <td data-label="Rating">${p.rating}</td>
                <td data-label="Tiri">${p.shots}</td>
                <td data-label="Passaggi">${p.passes_made}/${p.pass_attempts}</td>
                <td data-label="Contrasti">${p.tackles_made}/${p.tackle_attempts}</td>
                <td data-label="Parate">${p.saves || 0}</td>
                <td data-label="Minuti">${p.seconds_played ? Math.round(p.seconds_played/60) + "'" : "-"}</td>
                <td class="tel-pagella"><span class="tel-chi"><span><span class="pname">${p.player_name}</span>${p.mom ? '<span class="tel-motm" title="Migliore in campo">⭐</span>' : ""}</span>`
                + `<span class="tel-sotto">${sintesiGiocatore(p)}</span></span>`
                + `<span class="tel-voto">${p.rating}</span></td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      `;
    }
    detailRow.classList.add("open");
    row.classList.add("aperta");
  }

  // Un ascoltatore solo sul corpo della tabella, che non viene mai sostituito: le righe si
  // ridisegnano a ogni cambio di filtro. Sul telefono il tocco su un giocatore della partita
  // aperta mostra tutti i suoi numeri.
  tbody.addEventListener("click", e => {
    const row = e.target.closest("tr.match-row");
    if(row){ apri(row); return; }
    const pag = e.target.closest(".pagelle tbody tr");
    if(pag && sulTelefono()) pag.classList.toggle("aperta");
  });
  const filtro = document.getElementById("partiteFiltro");
  if(filtro) filtro.addEventListener("click", e => {
    const b = e.target.closest(".filter-btn");
    if(!b) return;
    filtroPartite = b.dataset.tipo;
    disegna();
  });
  disegna();
})();

// ---- Traguardi/achievement: soglie assolute sulle statistiche di un giocatore ----
const ACHIEVEMENT_TIERS = [
  { key: "games_played", icon: "🏛️", suffix: "presenze", tiers: [[500,"Leggenda"],[300,"Veterano"],[100,"Habitué"]] },
  { key: "goals", icon: "💣", suffix: "gol", tiers: [[200,"Bomber"],[100,"Cecchino"],[50,"Marcatore"]] },
  { key: "assists", icon: "🎁", suffix: "assist", tiers: [[100,"Regista"],[50,"Rifinitore"]] },
  { key: "man_of_the_match", icon: "🌟", suffix: "MOTM", tiers: [[50,"Fenomeno"],[20,"Trascinatore"]] },
];
function getAchievements(r){
  const badges = [];
  ACHIEVEMENT_TIERS.forEach(({key, icon, suffix, tiers}) => {
    const v = r[key] || 0;
    const hit = tiers.find(([min]) => v >= min);
    if(hit) badges.push({ icon, label: `${hit[1]} (${hit[0]}+ ${suffix})` });
  });
  if(r.pass_success_rate >= 82) badges.push({ icon: "📡", label: `Metronomo (${r.pass_success_rate}% passaggi)` });
  if(r.tackle_success_rate >= 48) badges.push({ icon: "🛡️", label: `Muro (${r.tackle_success_rate}% contrasti)` });
  if(r.shot_success_rate >= 48) badges.push({ icon: "🏹", label: `Preciso (${r.shot_success_rate}% tiro)` });
  if(r.clean_sheets_gk >= 5) badges.push({ icon: "🧤", label: `Portiere insuperabile (${r.clean_sheets_gk} clean sheet)` });
  if(r.clean_sheets_def >= 5) badges.push({ icon: "🧱", label: `Baluardo difensivo (${r.clean_sheets_def} clean sheet)` });
  if(r.win_rate >= 60) badges.push({ icon: "🍀", label: `Portafortuna (${r.win_rate}% vittorie)` });
  if(r.red_cards >= 5) badges.push({ icon: "🟥", label: `Testa calda (${r.red_cards} rossi)` });
  return badges;
}

// ---- Card giocatore (modal con tutte le statistiche) ----
function closePlayerCard(){
  document.getElementById("playerModalOverlay").classList.remove("open");
}
// Chi ha giocato ma non e' ancora in rosa: la scheda si costruisce dalle partite
// archiviate invece di non aprirsi.
//
// La rosa contiene solo chi ha almeno LEADERBOARD_MIN_GAMES partite di CARRIERA, ma la
// sezione Serate elenca chiunque abbia giocato quella sera - e quei nomi sono cliccabili.
// Per un giocatore nuovo il clic quindi non apriva niente, in silenzio: nessun errore,
// nessun messaggio, solo un nome che non risponde (segnalato il 25/08/2026 su
// Bagherese_95, cinque partite giocate la sera prima).
//
// Quello che si puo' mostrare e' meno, ma non e' poco: presenze, media, gol, assist,
// premi e percentuali si calcolano tutti dalle partite archiviate. Mancano i totali di
// carriera, l'OVR e la nazionalita', che vivono solo nei dati di rosa di EA.
function schedaDaPartite(name){
  const righe = [];
  (DATA.matches || []).forEach(m => {
    const p = (DATA.matchPlayers[m.match_id] || []).find(x => x.player_name === name);
    if(p) righe.push(p);
  });
  if(righe.length === 0) return null;
  const somma = (f) => righe.reduce((t, p) => t + (f(p) || 0), 0);
  const pa = somma(p => p.pass_attempts), ta = somma(p => p.tackle_attempts);
  const sh = somma(p => p.shots), gol = somma(p => p.goals);
  const perc = (fatti, tentati) => tentati ? Math.round(100 * fatti / tentati) + "%" : "—";
  return {
    player_name: name,
    parziale: true,
    games_played: righe.length,
    rating_ave: (somma(p => p.rating) / righe.length).toFixed(2),
    goals: gol, assists: somma(p => p.assists),
    man_of_the_match: somma(p => p.mom ? 1 : 0),
    red_cards: somma(p => p.red_cards),
    passes_made: somma(p => p.passes_made),
    pass_attempts: pa,
    pass_success_rate: perc(somma(p => p.passes_made), pa),
    tackle_success_rate: perc(somma(p => p.tackles_made), ta),
    shot_success_rate: perc(gol, sh),
    tackles_made: somma(p => p.tackles_made),
    gruppo: gruppoGiocatore(name, (righe[0] || {}).pos),
    gruppo_da_assegnare: !GROUP_OF_PLAYER[name],
    // Senza questi due la scheda scriveva "nessuna partita archiviata" proprio a chi le
    // partite archiviate ce le ha - sono l'unica cosa che ha.
    role_from_matches: true,
    // Stesso criterio della rosa: reparto reale (con le correzioni di roles.json), non
    // l'etichetta EA grezza per partita. Vedi GROUP_COUNTS_BY_NAME.
    role_counts: Object.fromEntries(groupCountsSorted(name)),
    favorite_position: null,
  };
}

function openPlayerCard(name){
  let r = (DATA.roster || []).find(p => p.player_name === name);
  if(!r) r = schedaDaPartite(name);
  if(!r) return;

  const powerEntry = POWER_SCORE_BY_NAME.get(name);
  const nationalityStr = r.pro_nationality ? `Nazionalità #${r.pro_nationality}` : null;
  const heightStr = r.pro_height ? `${r.pro_height} cm` : null;
  const subParts = [r.pro_name && r.pro_name !== r.player_name ? `"${r.pro_name}"` : null, heightStr, nationalityStr].filter(Boolean);

  // Per chi non e' ancora in rosa le percentuali arrivano gia' formattate e la % vittorie
  // non esiste: e' un dato di carriera, e la carriera qui non c'e'.
  const pc = (v) => r.parziale ? v : v + "%";
  const stats = r.parziale ? [
    ["Partite archiviate", r.games_played], ["Media voto", r.rating_ave],
    ["Gol", r.goals], ["Assist", r.assists], ["MOTM", r.man_of_the_match],
    ["Passaggi", r.passes_made], ["% Passaggi", pc(r.pass_success_rate)],
    ["Passaggi tentati a partita", passaggiTentatiAPartita(r).toFixed(1)],
    ["Contrasti", r.tackles_made], ["% Contrasti", pc(r.tackle_success_rate)],
    ["% Tiro", pc(r.shot_success_rate)], ["Cartellini rossi", r.red_cards],
  ] : [
    ["Partite", r.games_played], ["Win %", r.win_rate + "%"], ["Media voto", r.rating_ave],
    ["Gol", r.goals], ["Assist", r.assists], ["MOTM", r.man_of_the_match],
    ["Passaggi", r.passes_made], ["% Passaggi", r.pass_success_rate + "%"],
    ["Passaggi tentati a partita", passaggiTentatiAPartita(r).toFixed(1)], ["% Contrasti", r.tackle_success_rate + "%"],
    ["Contrasti", r.tackles_made], ["% Tiro", r.shot_success_rate + "%"], ["Cartellini rossi", r.red_cards],
  ];
  if(r.clean_sheets_gk > 0) stats.push(["Clean sheet (POR)", r.clean_sheets_gk]);
  if(r.clean_sheets_def > 0) stats.push(["Clean sheet (DIF)", r.clean_sheets_def]);

  // I traguardi si calcolano sui totali di carriera: per chi non e' ancora in rosa non
  // esistono, e mostrare "nessun traguardo" farebbe pensare che non ne abbia invece che
  // che non li sappiamo.
  const achievements = r.parziale ? [] : getAchievements(r);

  // ultime partite di questo giocatore, dalle più recenti (DATA.matches è già ordinato ts DESC)
  const recentMatches = [];
  for(const m of (DATA.matches || [])){
    const players = DATA.matchPlayers[m.match_id] || [];
    const p = players.find(pl => pl.player_name === name);
    if(p){
      recentMatches.push({ match: m, p });
      if(recentMatches.length >= 5) break;
    }
  }

  const modal = document.getElementById("playerModal");
  modal.innerHTML = `
    <div class="pm-head">
      <div>
        <div class="pm-name">${r.player_name}</div>
        ${subParts.length ? `<div class="pm-sub">${subParts.join(" · ")}</div>` : ""}
        <div class="pm-badges">
          ${gruppoBadge(r.gruppo, r.gruppo_da_assegnare)}
          ${r.pro_overall ? `<span class="pm-ovr">OVR ${r.pro_overall}</span>` : ""}
          ${powerEntry ? `<span class="pm-ovr">💪 Indice ${powerEntry.score.toFixed(1)}</span>` : ""}
        </div>
        <div class="role-split">
          ${r.role_from_matches
            // "n" e' gia' un conteggio di partite giocate in quel ruolo (vedi
            // ROLE_COUNTS_BY_NAME sopra e "righe.reduce" piu' sotto per chi non e' ancora
            // in rosa): l'etichetta diceva "pt" come se fosse un punteggio, ma non lo e'
            // mai stato. Corretto il 04/09/2026 su segnalazione di Peppe.
            ? Object.entries(r.role_counts).sort((a,b) => b[1]-a[1]).map(([gruppo, n]) =>
                `<span class="rs"><b>${GROUP_SHORT_LABELS[gruppo] || gruppo}</b> ${n} ${n === 1 ? "partita" : "partite"}</span>`).join("")
              + (r.favorite_position && r.favorite_position !== r.role_effective
                  ? `<span class="rs">ruolo EA: ${ROLE_LABELS[r.favorite_position] || r.favorite_position}</span>` : "")
            : `<span class="rs">ruolo EA: ${ROLE_LABELS[r.favorite_position] || r.favorite_position || "-"} · nessuna partita archiviata</span>`}
        </div>
      </div>
      <button class="pm-close" id="pmCloseBtn" aria-label="Chiudi">✕</button>
    </div>
    ${r.parziale ? `
      <div style="font-size:12px; color:var(--muted); line-height:1.5; margin:10px 0 2px;
                  border-left:3px solid var(--accent-2); padding-left:10px;">
        <strong style="color:var(--text);">Non è ancora in rosa.</strong> La rosa mostra chi
        ha almeno ${LEADERBOARD_MIN_GAMES} partite di carriera. Questi numeri vengono dalle
        <strong style="color:var(--text);">${r.games_played} partite archiviate</strong>:
        sono veri, ma parziali. Mancano i totali di carriera, l'OVR e i traguardi, che EA
        manda solo per chi è in rosa — comparirà da solo al raggiungimento della soglia.
      </div>` : ""}
    <div class="pm-stats-grid">
      ${stats.map(([k,v]) => `<div class="pm-stat"><div class="k">${k}</div><div class="v">${v}</div></div>`).join("")}
    </div>
    ${CARRIERA[name] && Object.keys(CARRIERA[name]).length ? `
    <div class="pm-section-title">Carriera nel club</div>
    <div class="table-wrap pm-carriera"><table class="responsive-table">
      <thead><tr><th>Titolo</th><th>PG</th><th>Gol</th><th>Assist</th><th>G+A/partita</th><th>Media</th><th>MOTM</th><th>% vittorie</th></tr></thead>
      <tbody>${righeCarriera(name, false)}</tbody>
    </table></div>` : ""}
    ${r.parziale ? "" : `
    <div class="pm-section-title">Traguardi</div>
    <div class="pm-achievements">
      ${achievements.length === 0 ? '<div class="empty">Nessun traguardo raggiunto ancora.</div>' : achievements.map(a => `<span class="pm-badge">${a.icon} ${a.label}</span>`).join("")}
    </div>
    <div class="pm-section-title">Forma (gol ultime partite)</div>
    ${sparkline((r.prev_goals_trend||[]).slice().reverse())}`}
    <div class="pm-section-title">Ultime partite giocate</div>
    <div class="pm-matches">
      ${recentMatches.length === 0 ? '<div class="empty">Nessun dettaglio partita disponibile per questo giocatore.</div>' : recentMatches.map(({match, p}) => `
        <div class="pm-match-row">
          <span class="pm-opp">${fmtDate(match.played_at)} vs ${match.opponent_name || "?"}${p.mom ? " ⭐" : ""}</span>
          <span class="pm-stat-mini">${p.goals}g ${p.assists}a · ${p.rating}</span>
        </div>
      `).join("")}
    </div>
  `;
  modal.querySelector("#pmCloseBtn").addEventListener("click", closePlayerCard);
  document.getElementById("playerModalOverlay").classList.add("open");
}

document.addEventListener("click", (e) => {
  const link = e.target.closest(".player-link");
  if(link){
    openPlayerCard(link.dataset.player);
    return;
  }
  if(e.target.id === "playerModalOverlay"){
    closePlayerCard();
  }
  // Il pulsante della tecnica sul telefono (Indice di Forza) tocca la cella della sua riga.
  const telTec = e.target.closest && e.target.closest(".tel-tec");
  if(telTec){
    const cella = [...document.querySelectorAll(".tec-apri")].find(x => x.dataset.tec === telTec.dataset.tec);
    if(cella) cella.click();
    return;
  }
  // Apertura del dettaglio della tecnica. Delegato invece di agganciato riga per riga,
  // perche' le tabelle si ridisegnano ad ogni cambio di filtro e i gestori andrebbero persi.
  const apri = e.target.closest && e.target.closest(".tec-apri");
  if(apri){
    const riga = document.getElementById("tec-" + apri.dataset.tec);
    if(riga){
      const eraAperta = riga.classList.contains("open");
      document.querySelectorAll(".tecnica-detail.open").forEach(d => d.classList.remove("open"));
      document.querySelectorAll(".tec-apri.aperto").forEach(d => d.classList.remove("aperto"));
      if(!eraAperta){ riga.classList.add("open"); apri.classList.add("aperto"); }
    }
    return;
  }
});
document.addEventListener("keydown", (e) => {
  if(e.key === "Escape") closePlayerCard();
});

// ---- Crest header ----
(function renderCrest(){
  const el = document.getElementById("crestBadge");
  const club = DATA.club || {};
  // Lo stemma del club (icone/logo.png, dal 05/11/2026). Se l'immagine non si carica restano
  // le iniziali, come prima.
  const iniziali = () => { el.textContent = (club.name || "?").slice(0, 2).toUpperCase(); el.classList.remove("con-logo"); };
  const img = el.querySelector("img");
  if(!img) return iniziali();
  el.classList.add("con-logo");
  img.addEventListener("error", iniziali);
  if(img.complete && img.naturalWidth === 0 && img.src) iniziali();
})();

// ---- Nav: menu a comparsa da sinistra (drawer) + navigazione a pagine ----
// Ogni voce del menu mostra SOLO la propria pagina (le altre sezioni vengono
// nascoste), invece di scorrere una lunga pagina unica. La Home raggruppa
// le sezioni di riepilogo generale (overview, forma, andamento); tutte le
// altre sezioni corrispondono 1:1 a una pagina.
const PAGE_MAP = {
  pagellone26Banner: "home", wrapped: "wrapped", pagellone26: "pagellone26", homeTabs: "home", resoconto: "home", overview: "home", novita: "home", meseAnnuncio: "home", forma: "home", andamento: "home", condividi: "home",
  giocatori: "giocatori", carriera: "carriera", record: "record", mese: "potm",
  forza: "forza", formazione: "formazione",
  riepilogo: "squadra", avversari: "avversari", diagnosi: "diagnosi",
  osservatore: "osservatore", serate: "serate", partite: "partite",
  pagellone: "pagellone",
};
  // Le pagine tolte il 01/09/2026. Un link vecchio - salvato nei preferiti, mandato nel gruppo
// - deve portare dove il contenuto e' finito, non alla home senza spiegazioni.
const PAGINE_TRASLOCATE = {
  rosa: "giocatori", classifiche: "giocatori", h2h: "giocatori",
  crescita: "giocatori",   // la sezione Crescita non esiste piu': i suoi dati stanno in tabella
  riepilogo: "squadra",    // 01/12/2026: Riepilogo e' diventato la parte bassa di Dati squadra
};

// Icone a tratto (stesso disegno ovunque: barra laterale, barra in basso, menu "Altro").
// `gruppo` raggruppa le voci nel menu; `tab` marca le quattro sempre in primo piano sul
// telefono. Le emoji di prima sono state tolte il 04/11/2026: cambiavano stile da un
// sistema all'altro e non si lasciavano colorare con lo stato attivo.
const PAGES = [
  { key: "home", label: "Home", gruppo: "Squadra", tab: true, d: "M3 11l9-8 9 8M5 9.5V20h5v-6h4v6h5V9.5" },
  { key: "partite", label: "Partite", gruppo: "Squadra", tab: true, d: "M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM3 10h18M8 3v4M16 3v4" },
  { key: "serate", label: "Serate", gruppo: "Squadra", tab: true, d: "M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z" },
  { key: "avversari", label: "Avversari", gruppo: "Squadra", d: "M4 8h13l-3.5-3.5M20 16H7l3.5 3.5" },
  { key: "squadra", label: "Dati squadra", gruppo: "Squadra", d: "M4 20V10M10 20V4M16 20v-8M22 20H2" },
  { key: "record", label: "Record", gruppo: "Squadra", d: "M8 4h8v5a4 4 0 0 1-8 0V4zM8 6H4v1a4 4 0 0 0 4 4M16 6h4v1a4 4 0 0 1-4 4M12 13v4M8 20h8" },
  // Le due pagine di fine anno (01/01/2027). Il Wrapped era un banner in cima alla Home: il suo
  // posto l'ha preso il Pagellone. Tutte e due solo sul titolo che raccontano (filtro sotto).
  { key: "pagellone26", label: "Pagellone 2026", gruppo: "Il 2026", d: "M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h7" },
  { key: "wrapped", label: "Wrapped", gruppo: "Il 2026", d: "M5 4h14v16H5zM10 9l5 3-5 3z" },
  { key: "giocatori", label: "Giocatori", gruppo: "Giocatori", tab: true, d: "M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.2a6.5 6.5 0 0 1 3.5 5.8" },
  // POTM, "Player of the Month" come in FIFA: il giocatore del mese ha una pagina sua dal 05/11/2026.
  { key: "potm", label: "POTM", gruppo: "Giocatori", d: "M12 3l2.6 5.3 5.9.9-4.25 4.1 1 5.85L12 16.4l-5.25 2.75 1-5.85L3.5 9.2l5.9-.9z" },
  { key: "forza", label: "Indice di Forza", gruppo: "Giocatori", d: "M13 2L4 14h7l-1 8 9-12h-7l1-8z" },
  { key: "formazione", label: "Formazione", gruppo: "Giocatori", d: "M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM12 5v14M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z" },
  { key: "osservatore", label: "Scheda osservatore", gruppo: "Giocatori", d: "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z" },
  { key: "carriera", label: "Carriera", gruppo: "Giocatori", d: "M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2" },
  { key: "diagnosi", label: "Vittorie e sconfitte", gruppo: "Analisi", d: "M12 3v18M6 21h12M5 7h14M5 7l-3 7a3 3 0 0 0 6 0L5 7zM19 7l-3 7a3 3 0 0 0 6 0l-3-7z" },
  // Solo sulla pagina FC26: è un pagellone congelato a fine stagione, non una sezione che
  // ha senso su un titolo diverso (FC27 compreso). Niente da mostrare, niente voce di menu -
  // altrimenti sarebbe un link che porta a una pagina vuota, esattamente quello che
  // PAGINE_TRASLOCATE esiste per evitare dall'altro lato.
  { key: "pagellone", label: "Pagellone FC26", gruppo: "Analisi", d: "M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h7" },
].filter(p => Object.values(PAGE_MAP).includes(p.key) && (p.key !== "pagellone" || DATA.pagelloneFC26)
  && (p.key !== "pagellone26" || DATA.pagellone2026)
  // Il titolo e' lo stesso di WRAPPED_TITOLO, che pero' nasce piu' sotto, in wrapped_dati.js.
  && (p.key !== "wrapped" || DATA.titolo === "FC 27"));

// Home su telefono: tre schede (andamento / serata / forma). Su schermo largo la barra e'
// nascosta dal CSS e si vede tutto insieme; qui si cambia solo l'attributo che il CSS legge.
function impostaSchedaHome(nome){
  document.body.dataset.homeTab = nome;
  document.querySelectorAll("#homeTabs [data-home-tab]").forEach(b => {
    const on = b.dataset.homeTab === nome;
    b.classList.toggle("active", on);
    b.setAttribute("aria-selected", on ? "true" : "false");
  });
}
document.querySelectorAll("#homeTabs [data-home-tab]").forEach(b =>
  b.addEventListener("click", () => { impostaSchedaHome(b.dataset.homeTab); window.scrollTo(0, 0); }));
// Durante una serata la Home apre sulla serata: su telefono la scheda Serata, su schermo largo
// il resoconto sale sopra il grafico.
if(SERATA_IN_CORSO){
  impostaSchedaHome("serata");
  const duo = document.querySelector(".home-duo"), andamento = document.getElementById("andamento");
  if(duo && andamento) andamento.before(duo);
}

// ---- Il capitano si riconosce in ogni sezione (10/11/2026) ----
// Il nome del capitano compare in decine di punti (tabelle, schede, formazione, record...),
// scritti da funzioni diverse. Invece di toccarli uno per uno - e dimenticarne uno ad ogni
// sezione nuova - si passa sul documento dopo ogni disegno e si appende il segno "C" a ogni
// elemento che e' ESATTAMENTE quel nome. Conta solo il testo proprio dell'elemento: un
// contenitore che lo contiene (la riga di tabella, il campo in formazione) non e' un nome.
// Il segno e' un attributo (data-cap) disegnato dal CSS con ::after, NON un elemento: cosi' il
// testo del nome resta "Pesix_97" e non "Pesix_97C" per chi lo legge, lo copia o lo cerca.
const SELETTORE_NOMI = ".player-link, .pname, .pm-name, strong, td[data-label='Giocatore'], td[data-label='Chi'], .res-item > span:first-child";
function segnaCapitano(radice){
  if(!CAPITANO) return;
  (radice || document).querySelectorAll(SELETTORE_NOMI).forEach(el => {
    let proprio = "";
    for(const n of el.childNodes){ if(n.nodeType === 3 && n.nodeValue.trim()){ proprio = n.nodeValue.trim(); break; } }
    // Nelle partite il nome puo' essere seguito dalla stella del migliore in campo.
    if(proprio.replace(/\s*\u2B50$/, "") !== CAPITANO) return;
    if(el.hasAttribute("data-cap")) return;
    el.setAttribute("data-cap", "");
    if(!el.hasAttribute("title")) el.setAttribute("title", "Capitano");
  });
}
(function(){
  if(!CAPITANO || typeof MutationObserver === "undefined") return;
  let atteso = false;
  new MutationObserver(() => {
    if(atteso) return;
    atteso = true;
    (window.requestAnimationFrame || setTimeout)(() => { atteso = false; segnaCapitano(); });
  }).observe(document.body, { childList: true, subtree: true });
  segnaCapitano();
})();

function showPage(pageKey){
  if(PAGINE_TRASLOCATE[pageKey]) pageKey = PAGINE_TRASLOCATE[pageKey];
  if(!PAGES.some(p => p.key === pageKey)) pageKey = "home";
  Object.keys(PAGE_MAP).forEach(sectionId => {
    const el = document.getElementById(sectionId);
    if(!el) return;
    el.classList.toggle("page-hidden", PAGE_MAP[sectionId] !== pageKey);
  });
  document.querySelectorAll("#navLinks a, #tabBar [data-page]").forEach(l => l.classList.toggle("active", l.dataset.page === pageKey));
  // "Altro" si accende quando la pagina aperta non e' una delle quattro in primo piano.
  const altro = document.getElementById("tabAltro");
  if(altro) altro.classList.toggle("active", !PAGES.some(p => p.tab && p.key === pageKey));
  const titolo = document.getElementById("pageTitle");
  const voce = PAGES.find(p => p.key === pageKey);
  if(titolo && voce) titolo.textContent = voce.label;
  window.scrollTo(0, 0);
  if(location.hash.slice(1) !== pageKey) history.replaceState(null, "", "#" + pageKey);
  eseguiInAttesa(pageKey);
}

const icona = (d, n) => `<svg width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;

function openDrawer(){
  document.getElementById("sideDrawer").classList.add("open");
  document.getElementById("drawerOverlay").classList.add("open");
}
function closeDrawer(){
  document.getElementById("sideDrawer").classList.remove("open");
  document.getElementById("drawerOverlay").classList.remove("open");
}

// Il menu per passare da un titolo all'altro (FC 27 / FC 26), scritto da
// generate_dashboard.py. Sta qui, fra le parti che toccano la pagina, e non in cima:
// test_ruoli.js esegue la parte alta del file fuori dal browser, dove document non c'e'.
// Prima aveva un onchange nell'HTML, che la Content-Security-Policy
// blocca (27/10/2026): l'ancora si porta dietro, cosi' si resta sulla stessa sezione.
document.addEventListener("change", e => {
  const sel = e.target;
  if(sel && sel.id === "titoloSelect" && sel.value) location.href = sel.value + location.hash;
});

(function renderNav(){
  const el = document.getElementById("navLinks");
  let html = "", gruppoCorrente = null;
  PAGES.forEach(p => {
    if(p.gruppo !== gruppoCorrente){ gruppoCorrente = p.gruppo; html += `<div class="nav-grp">${p.gruppo}</div>`; }
    html += `<a href="#${p.key}" data-page="${p.key}">${icona(p.d, 20)}<span>${p.label}</span></a>`;
  });
  el.innerHTML = html;
  el.querySelectorAll("a").forEach(a => {
    a.addEventListener("click", (e) => {
      e.preventDefault();
      showPage(a.dataset.page);
      closeDrawer();
    });
  });

  // Barra in basso (solo telefono): le quattro pagine d'uso quotidiano + "Altro", che
  // apre il menu completo come pannello dal basso.
  const tab = document.getElementById("tabBar");
  tab.innerHTML = PAGES.filter(p => p.tab).map(p =>
    `<a href="#${p.key}" data-page="${p.key}">${icona(p.d, 22)}<span>${p.label}</span></a>`).join("") +
    `<button type="button" id="tabAltro" aria-haspopup="dialog">${icona("M4 7h16M4 12h16M4 17h16", 22)}<span>Altro</span></button>`;
  tab.querySelectorAll("a").forEach(a => a.addEventListener("click", (e) => {
    e.preventDefault(); showPage(a.dataset.page); closeDrawer();
  }));
  document.getElementById("tabAltro").addEventListener("click", openDrawer);
  document.getElementById("drawerClose").addEventListener("click", closeDrawer);
  document.getElementById("drawerOverlay").addEventListener("click", closeDrawer);
  document.addEventListener("keydown", (e) => { if(e.key === "Escape") closeDrawer(); });

  // Salti interni alla pagina gia' aperta. Con un <a href="#sottotitolo"> succedeva il
  // contrario di quel che il collegamento prometteva: showPage() riceve l'ancora nuova,
  // non la riconosce come pagina e rimanda a home. Qui invece non si tocca l'ancora, si
  // scorre e basta - e se il bersaglio fosse in un'altra pagina, prima la si apre.
  document.addEventListener("click", (e) => {
    const salto = e.target.closest?.("[data-vai]");
    if(!salto) return;
    const bersaglio = document.getElementById(salto.dataset.vai);
    if(!bersaglio) return;
    const sezione = bersaglio.closest("section");
    if(sezione && PAGE_MAP[sezione.id] && location.hash.slice(1) !== PAGE_MAP[sezione.id]){
      showPage(PAGE_MAP[sezione.id]);
    }
    bersaglio.scrollIntoView({ behavior: "smooth", block: "start" });
  });

  window.addEventListener("hashchange", () => showPage(location.hash.slice(1)));
  // Un'ancora di una pagina traslocata e' valida quanto una attuale: showPage() la
  // reindirizza da sola, quindi qui basta non scartarla prima di passargliela.
  const initial = location.hash.slice(1);
  const riconosciuta = PAGES.some(p => p.key === initial) || !!PAGINE_TRASLOCATE[initial];
  showPage(riconosciuta ? initial : "home");
})();

// ---- Back to top ----
(function backToTop(){
  const btn = document.getElementById("backToTop") || (() => {
    const b = document.createElement("button");
    b.id = "backToTop";
    b.title = "Torna su";
    b.textContent = "↑";
    document.body.appendChild(b);
    return b;
  })();
  window.addEventListener("scroll", () => {
    btn.classList.toggle("show", window.scrollY > 500);
  });
  btn.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
})();

// ---- Ricerca globale ----
(function globalSearch(){
  const input = document.getElementById("navSearch");
  const results = document.getElementById("navSearchResults");

  function jumpToPlayer(name){
    closeDrawer();
    showPage("giocatori");
    const filterInput = document.getElementById("rosterFilter");
    filterInput.value = name;
    filterInput.dispatchEvent(new Event("input"));
    results.classList.remove("open");
    input.value = "";
  }
  function jumpToMatch(idx){
    closeDrawer();
    showPage("partite");
    setTimeout(() => {
      const row = document.querySelector(`.match-row[data-idx="${idx}"]`);
      if(row){
        row.scrollIntoView({ behavior: "smooth", block: "center" });
        if(!document.getElementById(`detail-${idx}`).classList.contains("open")) row.click();
      }
    }, 200);
    results.classList.remove("open");
    input.value = "";
  }

  input.addEventListener("input", () => {
    const q = input.value.trim().toLowerCase();
    if(q.length < 2){ results.classList.remove("open"); return; }

    const players = (DATA.roster || []).filter(r =>
      (r.player_name||"").toLowerCase().includes(q) || (r.pro_name||"").toLowerCase().includes(q)
    ).slice(0, 6);
    const matches = (DATA.matches || []).map((m, i) => ({m, i})).filter(({m}) =>
      (m.opponent_name||"").toLowerCase().includes(q)
    ).slice(0, 6);

    if(players.length === 0 && matches.length === 0){
      results.innerHTML = '<div class="res-empty">Nessun risultato</div>';
    } else {
      let html = "";
      if(players.length){
        html += '<div class="res-group-label">Giocatori</div>';
        html += players.map(r => `<div class="res-item" data-type="player" data-name="${r.player_name}"><span>${r.player_name}</span><span class="res-meta">${r.goals} gol · ${r.games_played} pg</span></div>`).join("");
      }
      if(matches.length){
        html += '<div class="res-group-label">Partite (avversario)</div>';
        html += matches.map(({m, i}) => `<div class="res-item" data-type="match" data-idx="${i}"><span>vs ${m.opponent_name}</span><span class="res-meta">${m.goals_for}-${m.goals_against}</span></div>`).join("");
      }
      results.innerHTML = html;
    }
    results.classList.add("open");
  });

  results.addEventListener("click", (e) => {
    const item = e.target.closest(".res-item");
    if(!item) return;
    if(item.dataset.type === "player") jumpToPlayer(item.dataset.name);
    else if(item.dataset.type === "match") jumpToMatch(item.dataset.idx);
  });

  document.addEventListener("click", (e) => {
    if(!e.target.closest("#navSearchWrap")) results.classList.remove("open");
  });
})();

// ---- "Aggiornato il ..." leggibile (04/11/2026) ----
// Il valore che scrive il generatore e' un istante ISO con microsecondi, illeggibile cosi'
// com'e'. Qui lo si mostra come giorno e ora in Italia; se non e' una data valida resta
// il testo originale, mai una data inventata.
(function dataAggiornamento(){
  const el = document.getElementById("aggiornato");
  if(!el) return;
  const d = new Date(el.dataset.iso);
  if(isNaN(d.getTime())) return;
  const giorno = d.toLocaleDateString("it-IT", { day: "numeric", month: "long", timeZone: "Europe/Rome" });
  const ora = d.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" });
  el.textContent = `Aggiornato il ${giorno} alle ${ora}`;
})();

// ---- "solo giocatori con almeno N partite": se N e' 0 la frase non dice niente ----
document.querySelectorAll(".h2-sub").forEach(el => {
  if(/ · solo giocatori con almeno 0 partite/.test(el.textContent))
    el.textContent = el.textContent.replace(" · solo giocatori con almeno 0 partite", "");
});
