// Il segnalibro «Salva Lentoni», versione leggibile. Quella da incollare come indirizzo del
// segnalibro sta in segnalibro.txt (una riga, prefisso javascript:), e si rigenera da questa
// con:  node tasto/fai_segnalibro.js
//
// Si preme sulla pagina del club su proclubstracker. Apre il ricevitore SUBITO (dopo un'attesa
// il browser bloccherebbe la finestra), poi chiede alla fonte la stessa risposta di giro.sh,
// dal browser di chi preme, e la passa al ricevitore. Non contiene nessuna chiave.
(() => {
  const R = "https://pesix97.github.io";
  if (!/(^|\.)proclubstracker\.com$/.test(location.hostname)) {
    alert("Apri prima la pagina del club Lentoni su proclubstracker.com, poi premi il tasto.");
    return;
  }
  const w = window.open(R + "/lentoni-dashboard/tasto/ricevitore.html");
  if (!w) { alert("Il browser ha bloccato la finestra: consenti i popup per proclubstracker.com."); return; }
  const ascolta = (e) => {
    if (e.origin !== R || e.source !== w || !e.data || e.data.tipo !== "pronto") return;
    removeEventListener("message", ascolta);
    const club = encodeURIComponent(e.data.club), piatt = encodeURIComponent(e.data.piattaforma);
    fetch("/api/clubs/" + club + "?platform=" + piatt, { credentials: "same-origin", cache: "no-store" })
      .then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then((d) => { d.salvato_il = new Date().toISOString().slice(0, 19) + "Z"; w.postMessage({ tipo: "partite", dati: d }, R); })
      .catch((err) => w.postMessage({ tipo: "errore", testo: String(err.message || err) }, R));
  };
  addEventListener("message", ascolta);
})();
