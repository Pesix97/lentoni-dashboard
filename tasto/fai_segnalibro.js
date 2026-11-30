// Rigenera segnalibro.txt (la riga javascript: da incollare nel segnalibro) da segnalibro.js.
// Toglie solo commenti e a capo: niente minificatori esterni, il codice resta riconoscibile.
const fs = require("fs");
const path = require("path");
const sorgente = fs.readFileSync(path.join(__dirname, "segnalibro.js"), "utf8");
const corpo = sorgente
  .split("\n")
  .filter((r) => !/^\s*\/\//.test(r))
  .map((r) => r.trim())
  .join(" ")
  .replace(/\s+/g, " ")
  .trim();
new Function(corpo); // se la riga non e' JavaScript valido, fallisce qui e non scrive niente
fs.writeFileSync(path.join(__dirname, "segnalibro.txt"), "javascript:" + encodeURIComponent(corpo) + "\n");
console.log("segnalibro.txt: " + corpo.length + " caratteri di codice");
