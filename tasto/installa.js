// Mette nel bottone «Salva Lentoni» la riga del segnalibro (segnalibro.txt), cosi' si
// trascina nei preferiti senza copiare niente a mano.
"use strict";
fetch("segnalibro.txt", { cache: "no-store" })
  .then((r) => r.text())
  .then((riga) => { document.getElementById("segnalibro").href = riga.trim(); })
  .catch(() => { document.getElementById("segnalibro").textContent = "Segnalibro non caricato: ricarica la pagina"; });
