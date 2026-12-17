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

if [ ! -f .env ]; then
  say "Configuración (solo la primera vez)"
  echo "Pega cada dato y pulsa Enter. El token no se verá al pegarlo: es normal."
  read -rsp "DISCORD_TOKEN: " TOKEN </dev/tty; echo
  read -rp  "CLIENT_ID (Application ID): " CLIENT_ID </dev/tty
  read -rp  "GUILD_ID (ID de tu servidor): " GUILD_ID </dev/tty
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
