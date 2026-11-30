// Mette la riga del segnalibro (segnalibro.txt) nel bottone da trascinare (PC) e nel tasto
// «Copia» (telefono, dove non si trascina: si incolla come indirizzo di un preferito).
"use strict";
let riga = "";
fetch("segnalibro.txt", { cache: "no-store" })
  .then((r) => r.text())
  .then((t) => { riga = t.trim(); document.getElementById("segnalibro").href = riga; })
  .catch(() => { document.getElementById("copiato").textContent = "Non caricato: ricarica la pagina"; });

document.getElementById("copia").addEventListener("click", () => {
  const esito = document.getElementById("copiato");
  if (!riga) { esito.textContent = "Ancora in caricamento, riprova"; return; }
  navigator.clipboard.writeText(riga)
    .then(() => { esito.textContent = "Copiato ✓"; })
    .catch(() => { esito.textContent = "Il telefono non lascia copiare: dimmelo"; });
});
