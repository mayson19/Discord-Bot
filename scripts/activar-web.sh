#!/usr/bin/env bash
# Activa la web del bot (tabla + panel de administración) y la publica en tu dominio
# con un túnel de Cloudflare, sin abrir puertos en el servidor.
# Uso (en el servidor, con el bot ya instalado):
#   curl -fsSL <url de este archivo> | bash
# Se puede volver a ejecutar: reutiliza el túnel si ya existe.
set -euo pipefail

DIR="${DIR:-$HOME/discord-bot}"
SERVICE=discord-bot
TUNNEL="${TUNNEL:-plebeyos-bot}"
PORT="${WEB_PORT:-3000}"

say() { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }
fail() { printf '\n\033[1;31m✖ %s\033[0m\n' "$*"; exit 1; }

[ -f "$DIR/.env" ] || fail "No encuentro $DIR/.env. Instala primero el bot con instalar-servidor.sh."

# Pregunta un dato hasta que se escriba algo válido.
ask() { # ask <variable> <texto> <regex> [secreto]
  local value
  while true; do
    if [ "${4:-}" = secreto ]; then read -rsp "$2: " value </dev/tty; echo; else read -rp "$2: " value </dev/tty; fi
    value="$(printf '%s' "$value" | tr -d '[:space:]')"
    if [[ "$value" =~ $3 ]]; then printf -v "$1" '%s' "$value"; return; fi
    echo "   Eso no parece correcto, prueba otra vez."
  done
}

# Cambia (o añade) una línea CLAVE=valor del .env sin tocar las demás.
set_env() {
  local key="$1" value="$2" file="$DIR/.env"
  if grep -q "^$key=" "$file"; then
    local tmp; tmp="$(mktemp)"
    awk -v k="$key" -v v="$value" 'BEGIN{FS=OFS="="} $1==k {print k "=" v; next} {print}' "$file" >"$tmp"
    cat "$tmp" >"$file"; rm -f "$tmp"
  else
    printf '%s=%s\n' "$key" "$value" >>"$file"
  fi
}

say "Datos de la web"
echo "1) Client Secret: Developer Portal > tu aplicación > OAuth2 > Client Secret > Reset Secret > Copiar."
echo "   (No se verá mientras lo pegas, es normal.)"
ask SECRET "Pega el Client Secret" '^[A-Za-z0-9_-]{20,}$' secreto
echo
echo "2) Dirección de la web. Tiene que ser de un dominio que tengas en Cloudflare."
ask HOST "Dirección (por ejemplo bot.droppilotcalc.com)" '^[a-z0-9-]+(\.[a-z0-9-]+)+$'

set_env DISCORD_CLIENT_SECRET "$SECRET"
set_env WEB_URL "https://$HOST"
set_env WEB_PORT "$PORT"
chmod 600 "$DIR/.env"
echo "Guardado en .env (el secreto no sale de tu servidor)."

say "Instalando cloudflared…"
if ! command -v cloudflared >/dev/null; then
  ARCH="$(dpkg --print-architecture)"
  TMP="$(mktemp -d)"
  curl -fsSL -o "$TMP/cloudflared.deb" "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-$ARCH.deb"
  sudo dpkg -i "$TMP/cloudflared.deb" >/dev/null
  rm -rf "$TMP"
fi
cloudflared --version

say "Conectando con tu cuenta de Cloudflare"
if [ ! -f "$HOME/.cloudflared/cert.pem" ]; then
  echo "Ahora sale un enlace. Ábrelo en tu navegador, entra en Cloudflare y elige el dominio (droppilotcalc.com)."
  cloudflared tunnel login
fi

say "Creando el túnel '$TUNNEL'…"
if ! cloudflared tunnel info "$TUNNEL" >/dev/null 2>&1; then
  cloudflared tunnel create "$TUNNEL"
fi
TUNNEL_ID="$(cloudflared tunnel list --name "$TUNNEL" --output json | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s)[0].id))')"
[ -n "$TUNNEL_ID" ] || fail "No he podido leer el túnel."
if ! cloudflared tunnel route dns "$TUNNEL" "$HOST"; then
  echo
  echo "⚠️  No he creado la dirección $HOST porque ya existe algo con ese nombre en tu dominio"
  echo "   (o ya estaba creada de una vez anterior). No he tocado nada de lo que tenías."
  echo "   Si es de una vez anterior, no pasa nada. Si no, vuelve a ejecutar esto y elige otro nombre,"
  echo "   por ejemplo panel.droppilotcalc.com."
fi

say "Dejando el túnel encendido 24/7…"
sudo mkdir -p /etc/cloudflared
sudo cp "$HOME/.cloudflared/$TUNNEL_ID.json" "/etc/cloudflared/$TUNNEL_ID.json"
sudo tee /etc/cloudflared/config.yml >/dev/null <<EOF
tunnel: $TUNNEL_ID
credentials-file: /etc/cloudflared/$TUNNEL_ID.json
ingress:
  - hostname: $HOST
    service: http://127.0.0.1:$PORT
  - service: http_status:404
EOF
if [ -f /etc/systemd/system/cloudflared.service ]; then
  sudo systemctl restart cloudflared
else
  sudo cloudflared service install
fi

say "Reiniciando el bot…"
sudo systemctl restart "$SERVICE"
sleep 6
if journalctl -u "$SERVICE" -n 40 --no-pager | grep -q "Panel web en"; then
  printf '\n\033[1;32m✔ Listo: https://%s\033[0m\n' "$HOST"
else
  echo "El bot se ha reiniciado. Si la web no carga en un par de minutos, mira: journalctl -u $SERVICE -n 50"
fi
echo
echo "Último paso en el Developer Portal > OAuth2 > Redirects, añade:"
echo "   https://$HOST/auth/callback"
