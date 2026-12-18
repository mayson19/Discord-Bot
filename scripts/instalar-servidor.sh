#!/usr/bin/env bash
# Instala el bot en un servidor Linux (Ubuntu/Debian) y lo deja encendido 24/7.
# Uso:  curl -fsSL <url de este archivo> | bash
# Se puede volver a ejecutar sin problema: actualiza el código y conserva .env y los puntos.
set -euo pipefail

REPO_URL="${REPO_URL:-https://github.com/mayson19/Discord-Bot.git}"
BRANCH="${BRANCH:-claude/compassionate-archimedes-ci5ycr}"
DIR="${DIR:-$HOME/discord-bot}"
SERVICE=discord-bot
RUN_USER="${USER:-$(id -un)}"

say() { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }

say "Instalando programas necesarios (git, Node.js)…"
sudo apt-get update -y >/dev/null
sudo apt-get install -y git curl ca-certificates >/dev/null
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 18 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - >/dev/null
  sudo apt-get install -y nodejs >/dev/null
fi
echo "Node.js $(node -v)"

say "Descargando el bot…"
if [ -d "$DIR/.git" ]; then
  git -C "$DIR" fetch --quiet origin "$BRANCH"
  git -C "$DIR" checkout --quiet -B "$BRANCH" FETCH_HEAD
else
  git clone --quiet --branch "$BRANCH" "$REPO_URL" "$DIR"
fi
cd "$DIR"
npm ci --omit=dev --no-audit --no-fund

# Navegador invisible para la captura de la tabla del salón de la fama. Si falla, el bot sigue funcionando igual.
say "Preparando la captura de la tabla (la primera vez tarda un par de minutos)…"
sudo apt-get install -y fonts-noto-color-emoji >/dev/null 2>&1 || true
sudo env "PATH=$PATH" npx --yes playwright-core install-deps chromium 2>&1 | tail -n 3 || true
npx --yes playwright-core install chromium 2>&1 | tail -n 3 || true
if node -e "require('playwright-core').chromium.launch({args:['--no-sandbox','--disable-dev-shm-usage']}).then((b)=>b.close())" 2>/tmp/captura-error.txt; then
  echo "✅ Captura de la tabla lista."
else
  echo "❌ La captura de la tabla NO funciona. Manda una foto de esto:"; head -n 5 /tmp/captura-error.txt
fi

# Pregunta un dato hasta que se escriba algo válido.
ask() { # ask <variable> <texto> <regex> [secreto]
  local value
  while true; do
    if [ "${4:-}" = secreto ]; then read -rsp "$2: " value </dev/tty; echo; else read -rp "$2: " value </dev/tty; fi
    value="$(printf '%s' "$value" | tr -d '[:space:]')"
    if [[ "$value" =~ $3 ]]; then printf -v "$1" '%s' "$value"; return; fi
    echo "   ❌ Eso no parece correcto. Vuelve a pegarlo."
  done
}

if [ ! -f .env ] || ! grep -qE '^DISCORD_TOKEN=.+' .env; then
  say "Configuración (solo la primera vez)"
  # Descarta lo que se haya pulsado mientras se instalaba (p. ej. Enter), para que no cuente como respuesta
  while read -r -t 0.1 -n 10000 _ </dev/tty 2>/dev/null; do :; done
  echo "Pega cada dato y pulsa Enter. El token no se verá al pegarlo: es normal."
  ask TOKEN "DISCORD_TOKEN" '^[A-Za-z0-9_.-]{50,}$' secreto
  ask CLIENT_ID "CLIENT_ID (Application ID)" '^[0-9]{15,25}$'
  ask GUILD_ID "GUILD_ID (ID de tu servidor)" '^[0-9]{15,25}$'
  umask 077
  cat > .env <<ENV
DISCORD_TOKEN=$TOKEN
CLIENT_ID=$CLIENT_ID
GUILD_ID=$GUILD_ID
ENV
  echo "Guardado en $DIR/.env"
fi

say "Configurando el arranque automático…"
sudo tee /etc/systemd/system/$SERVICE.service >/dev/null <<UNIT
[Unit]
Description=Bot de Discord
After=network-online.target
Wants=network-online.target

[Service]
User=$RUN_USER
WorkingDirectory=$DIR
ExecStart=$(command -v node) src/index.js
Restart=always
RestartSec=5
Environment=NODE_ENV=production

[Install]
WantedBy=multi-user.target
UNIT
sudo systemctl daemon-reload
sudo systemctl enable --quiet $SERVICE
sudo systemctl restart $SERVICE

sleep 6
say "Últimas líneas del bot:"
sudo journalctl -u $SERVICE -n 8 --no-pager -o cat || true
cat <<MSG

✅ Listo. El bot está encendido y se encenderá solo si el servidor se reinicia.
   Ver lo que hace:     sudo journalctl -u $SERVICE -f      (Ctrl+C para salir)
   Reiniciar:           sudo systemctl restart $SERVICE
   Actualizar el bot:   vuelve a ejecutar el mismo comando de instalación
MSG
