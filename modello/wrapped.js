// Il lettore delle storie: vedi wrapped_dati.js per il contenuto.
// Banner nella pagina Wrapped (fino al 31/12/2026 stava in cima alla Home) + storie a schermo intero. Tutti i testi delle schermate arrivano
// gia' resi sicuri da wrapped_dati.js: si inseriscono con innerHTML, senza riscaparli.
(function(){
  if(typeof WRAPPED_ATTIVO === "undefined" || !WRAPPED_ATTIVO) return;

  const SQUADRA = "__squadra__";
  const DURATA = 7000;                 // ms per schermata
  const COLORI_RUOLO = {
    PORTIERI: ["#ffd23f", "#ff8a00"],
    DIFENSORI: ["#3ad1ff", "#2d6bff"],
    CENTROCAMPISTI: ["#d4ff3d", "#1ed760"],
    ESTERNI: ["#c59bff", "#f72585"],
    TREQUARTISTA: ["#ffb03a", "#ff2e88"],
    ATTACCANTI: ["#ff5a5a", "#ff9e00"]
  };
  const GIOCATORI = (typeof WRAPPED_GIOCATORI !== "undefined" && WRAPPED_GIOCATORI) || [];

  // Testo semplice da una stringa gia' in HTML (per etichette aria e per misurare).
  const tmp = document.createElement("div");
  function testo(html){ tmp.innerHTML = html == null ? "" : String(html); return tmp.textContent || ""; }
  function iniziali(nome){
    const parti = testo(nome).split(/[^A-Za-zÀ-ÿ]+/).filter(Boolean);
    if(!parti.length) return testo(nome).slice(0, 2).toUpperCase() || "?";
    if(parti.length === 1) return parti[0].slice(0, 2).toUpperCase();
    return (parti[0][0] + parti[1][0]).toUpperCase();
  }
  function gradiente(gruppo){
    const c = COLORI_RUOLO[gruppo] || ["#9aa7ff", "#5b6cff"];
    return `linear-gradient(135deg, ${c[0]}, ${c[1]})`;
  }
  // Dimensione del numero/nome grande, in centesimi della larghezza della scheda.
  function misuraGrande(html){
    const t = testo(html).trim();
    const lunga = Math.max(1, ...t.split(/\s+/).map(p => p.length));
    let cq = Math.min(30, 86 / (lunga * 0.62));
    if(t.length > 14) cq = Math.min(cq, 14);
    if(t.length > 24) cq = Math.min(cq, 11.5);
    return Math.max(7, Math.round(cq * 10) / 10);
  }

  // ---------- Banner ----------
  const sez = document.getElementById("wrapped");
  if(!sez) return;
  const avatar = GIOCATORI.map(g =>
    `<li><button type="button" class="wr-avatar" aria-label="Wrapped di ${g.nome}">
      <span class="wr-tondo" style="background:${gradiente(g.gruppo)}"><span>${iniziali(g.nome)}</span></span>
      <span class="wr-nome">${g.nome}</span>
    </button></li>`).join("");
  sez.innerHTML = `
    <div class="wr-banner">
      <div class="wr-banner-forme" aria-hidden="true"><span></span><span></span><span></span></div>
      <div class="wr-banner-testa">
        <div class="wr-banner-tit">
          <div class="wr-marchio"><span class="wr-logo">Lentoni Wrapped</span><span class="wr-badge">${WRAPPED_TITOLO}</span></div>
          <p class="wr-motto">${WRAPPED_CHIUSO ? WRAPPED_DICITURA + ", a schermate." : "La stagione, a schermate."}</p>
        </div>
        <button type="button" class="wr-btn-squadra"><span class="wr-play" aria-hidden="true"></span>Wrapped di squadra</button>
      </div>
      ${GIOCATORI.length ? `<div class="wr-rosa-tit">Il tuo wrapped</div>
      <ul class="wr-rosa">${avatar}</ul>` : ""}
    </div>`;
  sez.querySelector(".wr-btn-squadra").dataset.wrapped = SQUADRA;
  sez.querySelectorAll(".wr-avatar").forEach((b, i) => { b.dataset.wrapped = GIOCATORI[i].nome; });
  sez.removeAttribute("hidden");
  sez.addEventListener("click", e => {
    const b = e.target.closest ? e.target.closest("[data-wrapped]") : null;
    if(!b || !sez.contains(b)) return;
    const v = b.dataset.wrapped;
    if(v === SQUADRA) apri(SQUADRA, b);
    else { const g = GIOCATORI.find(x => x.nome === v); if(g) apri(g.nome, b); }
  });

  // ---------- Lettore ----------
  const ov = document.createElement("div");
  ov.id = "wrappedStorie";
  ov.className = "wr-storie";
  ov.setAttribute("role", "dialog");
  ov.setAttribute("aria-modal", "true");
  ov.setAttribute("aria-label", "Lentoni Wrapped");
  ov.tabIndex = -1;
  ov.hidden = true;
  ov.innerHTML = `
    <div class="wr-velo" aria-hidden="true"></div>
    <button type="button" class="wr-freccia wr-freccia-prec" aria-label="Schermata precedente"><span aria-hidden="true"></span></button>
    <div class="wr-scheda">
      <div class="wr-slides"></div>
      <div class="wr-cima">
        <div class="wr-barre" aria-hidden="true"></div>
        <div class="wr-testa">
          <span class="wr-mini" aria-hidden="true"></span>
          <span class="wr-chi"></span>
          <button type="button" class="wr-chiudi" aria-label="Chiudi"><span aria-hidden="true">×</span></button>
        </div>
      </div>
    </div>
    <button type="button" class="wr-freccia wr-freccia-succ" aria-label="Schermata successiva"><span aria-hidden="true"></span></button>`;
  document.body.appendChild(ov);
  const scheda = ov.querySelector(".wr-scheda");
  const boxSlides = ov.querySelector(".wr-slides");
  const boxBarre = ov.querySelector(".wr-barre");
  const elChi = ov.querySelector(".wr-chi");
  const elMini = ov.querySelector(".wr-mini");

  const st = { aperto: false, slides: [], i: 0, trascorso: 0, ultimo: 0, raf: 0,
               pausa: false, nascosto: false, opener: null, chi: null, overflow: null, giu: null };

  function htmlSlide(s, k, n, ultima){
    const righe = (s.righe || []).map((r, j) =>
      `<div class="w-riga" style="--j:${j}"><span class="w-etichetta">${r.etichetta}</span><span class="w-valore">${r.valore}</span></div>`).join("");
    const tema = ((Number(s.tema) || 0) % 9 + 9) % 9;
    return `<section class="wr-slide wr-t${tema} wr-l${k % 3}" data-chiave="${s.chiave}" role="group"
        aria-roledescription="schermata" aria-label="${k + 1} di ${n}" aria-hidden="true">
      <div class="wr-forme" aria-hidden="true"><span class="wr-f1"></span><span class="wr-f2"></span><span class="wr-f3"></span><span class="wr-f4"></span></div>
      <div class="wr-corpo">
        ${s.sopra ? `<div class="w-sopra">${s.sopra}</div>` : ""}
        <div class="w-grande" style="--wg:${misuraGrande(s.grande)}">${s.grande == null ? "" : s.grande}</div>
        ${s.unita ? `<div class="w-unita">${s.unita}</div>` : ""}
        ${s.frase ? `<p class="w-frase">${s.frase}</p>` : ""}
        ${righe ? `<div class="w-righe${(s.righe || []).length === 1 ? " w-righe-uno" : ""}">${righe}</div>` : ""}
        ${s.nota ? `<div class="w-nota">${s.nota}</div>` : ""}
        ${ultima ? `<div class="wr-fine"><button type="button" class="wr-ricomincia">Ricomincia</button><button type="button" class="wr-fine-chiudi">Chiudi</button></div>` : ""}
      </div>
    </section>`;
  }

  function apri(chi, opener){
    let dati = null;
    try { dati = chi === SQUADRA ? wrappedSquadra() : wrappedGiocatore(chi); } catch(err){ console.error("wrapped", err); }
    if(!dati || !dati.length) return false;
    if(st.aperto) chiudi(true);
    st.slides = dati; st.chi = chi; st.i = 0;
    st.opener = opener || (document.activeElement !== document.body ? document.activeElement : null);
    const n = dati.length;
    boxSlides.innerHTML = dati.map((s, k) => htmlSlide(s, k, n, k === n - 1)).join("");
    boxBarre.innerHTML = dati.map(() => `<span class="wr-barra"><i></i></span>`).join("");
    const g = GIOCATORI.find(x => x.nome === chi);
    elChi.innerHTML = chi === SQUADRA ? `Lentoni <em>· ${WRAPPED_TITOLO}</em>` : `${chi} <em>· ${WRAPPED_TITOLO}</em>`;
    elMini.textContent = chi === SQUADRA ? "L" : iniziali(chi);
    elMini.style.background = chi === SQUADRA ? "linear-gradient(135deg,#ff2e88,#7b2ff7)" : gradiente(g && g.gruppo);
    ov.setAttribute("aria-label", chi === SQUADRA ? "Wrapped di squadra" : `Wrapped di ${testo(chi)}`);
    st.overflow = [document.documentElement.style.overflow, document.body.style.overflow];
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    ov.hidden = false;
    ov.classList.add("aperto");
    st.aperto = true; st.pausa = false;
    vai(0);
    try { ov.focus({ preventScroll: true }); } catch(e){ ov.focus(); }
    avvia();
    return true;
  }

  function chiudi(silenzioso){
    if(!st.aperto) return;
    st.aperto = false;
    ferma();
    ov.classList.remove("aperto", "wr-in-pausa");
    ov.hidden = true;
    boxSlides.innerHTML = ""; boxBarre.innerHTML = "";
    if(st.overflow){
      document.documentElement.style.overflow = st.overflow[0];
      document.body.style.overflow = st.overflow[1];
      st.overflow = null;
    }
    const o = st.opener; st.opener = null;
    if(!silenzioso && o && typeof o.focus === "function" && document.contains(o)){
      try { o.focus({ preventScroll: true }); } catch(e){ o.focus(); }
    }
  }

  function vai(k){
    const n = st.slides.length;
    if(!n) return;
    st.i = Math.max(0, Math.min(n - 1, k));
    st.trascorso = 0;
    boxSlides.querySelectorAll(".wr-slide").forEach((el, j) => {
      const on = j === st.i;
      el.classList.toggle("attiva", on);
      el.setAttribute("aria-hidden", on ? "false" : "true");
      if(on){ const c = el.querySelector(".wr-corpo"); if(c) c.scrollTop = 0; }
    });
    boxBarre.querySelectorAll(".wr-barra").forEach((b, j) => {
      b.classList.toggle("piena", j < st.i);
      const bar = b.firstChild;
      if(bar) bar.style.transform = `scaleX(${j < st.i ? 1 : 0})`;
    });
    ov.classList.toggle("wr-ultima", st.i === n - 1);
    ov.classList.toggle("wr-prima", st.i === 0);
    const tema = ((Number(st.slides[st.i].tema) || 0) % 9 + 9) % 9;
    ov.classList.toggle("wr-chiaro", tema === 5 || tema === 8);
  }
  function avanti(){ if(!st.aperto) return; if(st.i >= st.slides.length - 1) chiudi(); else vai(st.i + 1); }
  function indietro(){ if(!st.aperto) return; vai(st.i - 1); }

  // Avanzamento automatico: si accumula il tempo solo mentre non e' in pausa.
  const ora = () => (window.performance && performance.now) ? performance.now() : Date.now();
  const prossimo = cb => window.requestAnimationFrame ? window.requestAnimationFrame(cb) : setTimeout(() => cb(ora()), 50);
  const annulla = id => window.cancelAnimationFrame ? window.cancelAnimationFrame(id) : clearTimeout(id);
  function avvia(){ ferma(); st.ultimo = ora(); st.raf = prossimo(passo); }
  function ferma(){ if(st.raf) annulla(st.raf); st.raf = 0; }
  function passo(){
    if(!st.aperto) return;
    const t = ora();
    const dt = Math.min(100, Math.max(0, t - st.ultimo));
    st.ultimo = t;
    const fermo = st.pausa || st.nascosto || st.i >= st.slides.length - 1 && st.trascorso >= DURATA;
    if(!fermo) st.trascorso += dt;
    const b = boxBarre.children[st.i];
    if(b && b.firstChild) b.firstChild.style.transform = `scaleX(${Math.min(1, st.trascorso / DURATA)})`;
    // All'ultima schermata non si chiude da solo: restano Ricomincia / Chiudi.
    if(st.trascorso >= DURATA && st.i < st.slides.length - 1){ vai(st.i + 1); }
    st.raf = prossimo(passo);
  }
  function pausa(on){ st.pausa = on; ov.classList.toggle("wr-in-pausa", on); }

  // Tocchi: destra 2/3 avanti, sinistra 1/3 indietro; trascinamento orizzontale = scorrere;
  // tenere premuto = pausa.
  scheda.addEventListener("pointerdown", e => {
    if(e.button > 0 || (e.target.closest && e.target.closest("button"))) return;
    st.giu = { x: e.clientX, y: e.clientY, t: ora(), id: e.pointerId };
    pausa(true);
  });
  function su(e, annullato){
    const g = st.giu; st.giu = null;
    if(!g) return;
    pausa(false);
    if(annullato) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y, dur = ora() - g.t;
    if(Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.3){ if(dx < 0) avanti(); else indietro(); return; }
    if(dur > 450 || Math.abs(dx) > 12 || Math.abs(dy) > 12) return;   // pressione lunga o scorrimento
    if(e.target.closest && e.target.closest("button")) return;
    let r = null;
    try { r = scheda.getBoundingClientRect(); } catch(err){ r = null; }
    const sx = r && r.width ? r.left : 0;
    const w = r && r.width ? r.width : (window.innerWidth || 1);
    if(e.clientX - sx < w / 3) indietro(); else avanti();
  }
  scheda.addEventListener("pointerup", e => su(e, false));
  scheda.addEventListener("pointercancel", e => su(e, true));
  scheda.addEventListener("contextmenu", e => { if(st.aperto) e.preventDefault(); });

  ov.addEventListener("click", e => {
    const t = e.target;
    if(!t.closest) return;
    if(t.closest(".wr-chiudi") || t.closest(".wr-fine-chiudi")) chiudi();
    else if(t.closest(".wr-ricomincia")) vai(0);
    else if(t.closest(".wr-freccia-prec")) indietro();
    else if(t.closest(".wr-freccia-succ")) avanti();
    else if(t.classList.contains("wr-velo")) chiudi();
  });

  document.addEventListener("keydown", e => {
    if(!st.aperto) return;
    const k = e.key;
    if(k === "Escape"){ e.preventDefault(); chiudi(); }
    else if(k === "ArrowRight"){ e.preventDefault(); avanti(); }
    else if(k === "ArrowLeft"){ e.preventDefault(); indietro(); }
    else if(k === " " || k === "Spacebar"){
      if(e.target.closest && e.target.closest("button") && e.target !== ov) return;
      e.preventDefault(); avanti();
    }
    else if(k === "Tab"){
      const vis = Array.prototype.filter.call(ov.querySelectorAll("button"), b =>
        !b.closest(".wr-slide:not(.attiva)") &&
        (b.offsetParent !== null || !window.getComputedStyle || getComputedStyle(b).display !== "none"));
      if(!vis.length) return;
      const a = vis.indexOf(document.activeElement);
      const dove = e.shiftKey ? (a <= 0 ? vis.length - 1 : a - 1) : (a < 0 || a === vis.length - 1 ? 0 : a + 1);
      e.preventDefault(); vis[dove].focus();
    }
  });
  document.addEventListener("visibilitychange", () => { st.nascosto = document.hidden === true; });
  window.addEventListener("hashchange", () => { if(st.aperto) chiudi(true); });

  window.apriWrapped = chi => apri(chi, null);
  window.chiudiWrapped = () => chiudi();
  window.wrappedAvanti = avanti;
  window.wrappedIndietro = indietro;
})();
