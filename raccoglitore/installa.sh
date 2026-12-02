#!/data/data/com.termux/files/usr/bin/bash
# Installa (o aggiorna) il raccoglitore Lentoni sul telefono, dentro Termux.
# Uso, da Termux:
#   curl -fsSL https://pesix97.github.io/lentoni-dashboard/raccoglitore/installa.sh -o installa.sh && bash installa.sh
# Si puo' rilanciare quando si vuole: scarica l'ultima versione e riavvia il ciclo.
# La chiave si chiede solo la prima volta, e non compare mai a schermo.
set -e
DOVE="$HOME/.lentoni"
SITO="https://pesix97.github.io/lentoni-dashboard/raccoglitore"

echo "1/5  Node"
command -v node >/dev/null 2>&1 || pkg install -y nodejs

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
# Tiene sveglio Termux e avvia il raccoglitore, se non gira gia'.
termux-wake-lock
P="$HOME/.lentoni/pid"
if [ -f "$P" ] && kill -0 "$(cat "$P")" 2>/dev/null; then exit 0; fi
nohup node "$HOME/.lentoni/raccoglitore.mjs" --ciclo >/dev/null 2>&1 &
AVVIO
chmod +x "$HOME/.termux/boot/lentoni.sh"

echo "5/5  Prova e partenza"
node "$DOVE/raccoglitore.mjs" --prova
# Riparte con la versione appena scaricata.
if [ -f "$DOVE/pid" ]; then kill "$(cat "$DOVE/pid")" 2>/dev/null || true; rm -f "$DOVE/pid"; fi
sh "$HOME/.termux/boot/lentoni.sh"
sleep 3
node "$DOVE/raccoglitore.mjs" --stato
echo
echo "Fatto. Il raccoglitore gira: un giro ogni 20 minuti."
echo "Per vedere cosa fa:  node ~/.lentoni/raccoglitore.mjs --stato"
