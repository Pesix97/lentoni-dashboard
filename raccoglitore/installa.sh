#!/data/data/com.termux/files/usr/bin/bash
# Installa (o aggiorna) il raccoglitore Lentoni sul telefono, dentro Termux.
# Uso, da Termux:
#   curl -fsSL https://pesix97.github.io/lentoni-dashboard/raccoglitore/installa.sh -o installa.sh && bash installa.sh
# Si puo' rilanciare quando si vuole: scarica l'ultima versione e riavvia il ciclo.
# La chiave si chiede solo la prima volta, e non compare mai a schermo.
set -e
DOVE="$HOME/.lentoni"
SITO="https://pesix97.github.io/lentoni-dashboard/raccoglitore"

echo "1/5  Node e termux-api (per l'avviso)"
command -v node >/dev/null 2>&1 || pkg install -y nodejs
# Il comando termux-notification. Da solo non basta: serve anche l'app Termux:API da F-Droid.
command -v termux-notification >/dev/null 2>&1 || pkg install -y termux-api

echo "2/5  Il raccoglitore"
mkdir -p "$DOVE" "$HOME/.termux/boot"
curl -fsSL "$SITO/raccoglitore.mjs?$(date +%s)" -o "$DOVE/raccoglitore.mjs"

echo "3/5  La chiave"
if [ ! -s "$DOVE/token" ]; then
  printf "Incolla la chiave GitHub «Raccoglitore Lentoni» e premi Invio (non si vede): "
  read -rs CHIAVE; echo
  case "$CHIAVE" in
    github_pat_*|ghp_*) ;;
    *) echo "Non sembra una chiave GitHub: niente salvato. Rilancia e riprova."; exit 1 ;;
  esac
  ( umask 077; printf '%s' "$CHIAVE" > "$DOVE/token" )
  unset CHIAVE
fi
chmod 600 "$DOVE/token"

echo "4/5  Avvio automatico (Termux:Boot)"
cat > "$HOME/.termux/boot/lentoni.sh" <<'AVVIO'
#!/data/data/com.termux/files/usr/bin/sh
# Tiene sveglio Termux e avvia il raccoglitore, se non gira gia'. Ogni passo lascia una riga
# in ~/.lentoni/avvio.txt: se dopo un riavvio non c'e' niente, Termux:Boot non l'ha lanciato.
D="$HOME/.lentoni"
echo "$(date -u '+%d/%m %H:%M') UTC  avvio chiamato" >> "$D/avvio.txt"
termux-wake-lock
# Gira gia'? Si guarda il comando del processo, non solo il numero: dopo un riavvio lo
# stesso numero puo' appartenere a un altro processo, e l'avvio rinuncerebbe a torto.
if [ -f "$D/pid" ] && grep -q raccoglitore "/proc/$(cat "$D/pid")/cmdline" 2>/dev/null; then
  echo "$(date -u '+%d/%m %H:%M') UTC  gia' acceso, niente da fare" >> "$D/avvio.txt"
  exit 0
fi
nohup node "$D/raccoglitore.mjs" --ciclo >> "$D/avvio.txt" 2>&1 &
echo "$(date -u '+%d/%m %H:%M') UTC  lanciato (pid $!)" >> "$D/avvio.txt"
AVVIO
chmod +x "$HOME/.termux/boot/lentoni.sh"

# La scorciatoia: in Termux basta scrivere «stato».
grep -q "alias stato=" "$HOME/.bashrc" 2>/dev/null ||   echo "alias stato='node ~/.lentoni/raccoglitore.mjs --stato'" >> "$HOME/.bashrc"

echo "5/5  Prova e partenza"
node "$DOVE/raccoglitore.mjs" --prova
# Riparte con la versione appena scaricata.
if [ -f "$DOVE/pid" ]; then kill "$(cat "$DOVE/pid")" 2>/dev/null || true; rm -f "$DOVE/pid"; fi
sh "$HOME/.termux/boot/lentoni.sh"
sleep 3
node "$DOVE/raccoglitore.mjs" --stato
echo "--- avviso ---"
node "$DOVE/raccoglitore.mjs" --avviso-prova || echo "Manca l'app Termux:API (F-Droid), o non ha il permesso per le notifiche."
echo "--- avvio ---"; tail -n 3 "$DOVE/avvio.txt"
echo
echo "Fatto. Il raccoglitore gira: un giro ogni 20 minuti."
echo "Per vedere cosa fa: scrivi  stato  (da una sessione nuova di Termux)"
