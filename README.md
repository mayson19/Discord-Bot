# Discord-Bot

Bot de Discord en **Node.js** con **discord.js v14**.

## Comandos

| Comando | Qué hace |
|---|---|
| `/game formato jugador1 jugador2 …` | Crea una partida con dos equipos aleatorios. Formatos: 2s, 4s, 6s, 8s y 10s. |
| `/puntos [usuario]` | Muestra los puntos de un jugador y su puesto. |
| `/ranking` | Muestra la clasificación del servidor. |

### Cómo funcionan las partidas

1. `/game` reparte a los jugadores en dos equipos al azar y publica un mensaje con los equipos.
2. Al acabar, quien creó la partida (o un admin con *Gestionar servidor*) pulsa **📝 Poner resultado** y escribe las rondas de cada equipo. También puede **Cancelar** la partida.
3. Puntos, siendo *diferencia* las rondas de ventaja del ganador:
   - Cada jugador del equipo ganador: **+1000 + 50 × diferencia**
   - Cada jugador del equipo perdedor: **−500 − 50 × diferencia**
   - Ejemplo 5-1: ganadores +1200, perdedores −700.
4. El mensaje de resultados trae dos botones para seguir jugando (se pueden usar una sola vez):
   - **🔁 Revancha**: nueva partida con los mismos equipos.
   - **🔀 Rebarajar equipos**: nueva partida con los mismos jugadores en equipos distintos.

Los puntos y la configuración se guardan en `data/db.json`. Si borras ese archivo, se reinician.

## Web: ranking y panel de admin

Al encender el bot también se enciende una web en **http://localhost:3000**:

- **Ranking** (`/`): clasificación y últimas partidas. La puede ver cualquiera.
- **Panel admin** (`/admin`): se entra con la cuenta de Discord y solo pueden usarlo quienes tengan el permiso **Gestionar servidor**. Desde ahí se configura:
  - qué roles pueden crear partidas (si no se marca ninguno, puede todo el mundo);
  - qué roles pueden poner resultados, cancelar y crear revanchas de cualquier partida;
  - cuántos puntos se ganan, se pierden y por cada ronda de diferencia;
  - los puntos de cada jugador (editar, quitar o reiniciar el ranking).

### Activar el inicio de sesión del panel

1. En el [Developer Portal](https://discord.com/developers/applications), entra en tu aplicación → **OAuth2**.
2. Pulsa **Reset Secret**, copia el **Client Secret** y ponlo en `.env` como `CLIENT_SECRET=...`.
3. En esa misma página, en **Redirects**, pulsa **Add Redirect**, escribe `http://localhost:3000/auth/callback` y guarda los cambios.
4. Reinicia el bot y entra en http://localhost:3000/admin.

> La web solo se ve desde tu ordenador mientras el bot esté encendido. Para que la vean otras personas hay que subir el bot a un hosting y poner su dirección en `WEB_URL` (y añadir `WEB_URL/auth/callback` en **Redirects**).

## 1. Crear el bot en Discord

1. Entra en <https://discord.com/developers/applications> → **New Application** y ponle nombre.
2. En **General Information** copia el **Application ID** (es el `CLIENT_ID`).
3. En **Bot** pulsa **Reset Token** y copia el token (es el `DISCORD_TOKEN`). No lo compartas con nadie.
4. En **OAuth2 → URL Generator** marca `bot` y `applications.commands`. En *Bot Permissions* marca **Administrator** para ir probando (luego se puede ajustar). Abre la URL que aparece abajo y añade el bot a tu servidor.
5. En Discord activa *Ajustes → Avanzado → Modo desarrollador*, haz clic derecho en tu servidor → **Copiar ID del servidor** (es el `GUILD_ID`).

## 2. Arrancarlo

Necesitas [Node.js](https://nodejs.org) 18 o superior.

```bash
npm install
cp .env.example .env    # en Windows: copy .env.example .env
```

Rellena `.env` con los tres valores y arranca:

```bash
npm start
```

Si en la consola sale `🤖 Conectado como ...`, el bot aparecerá **en línea** en tu servidor. Seguirá en línea mientras la consola esté abierta.

## 3. Comandos

El bot registra sus comandos en el servidor de `GUILD_ID` cada vez que arranca, así que basta con reiniciarlo tras actualizar el código. (`npm run deploy` sigue existiendo por si se quiere registrar a mano.)

Los comandos van en `src/commands/` (un archivo `.js` por comando).

## Comandos

| Comando | Qué hace |
|---|---|
| `/game formato jugador1 jugador2 …` | Crea una partida con dos equipos aleatorios. Formatos: 2s, 4s, 6s, 8s y 10s. |
| `/puntos [usuario]` | Muestra los puntos de un jugador y su puesto. |
| `/ranking` | Muestra la clasificación del servidor. |

### Cómo funcionan las partidas

1. `/game` reparte a los jugadores en dos equipos al azar y publica un mensaje con los equipos.
2. Al acabar, quien creó la partida (o un admin con *Gestionar servidor*) pulsa **📝 Poner resultado** y escribe las rondas de cada equipo. También puede **Cancelar** la partida.
3. Puntos, siendo *diferencia* las rondas de ventaja del ganador:
   - Cada jugador del equipo ganador: **+1000 + 50 × diferencia**
   - Cada jugador del equipo perdedor: **−500 − 50 × diferencia**
   - Ejemplo 5-1: ganadores +1200, perdedores −700.
4. El mensaje de resultados trae dos botones para seguir jugando (se pueden usar una sola vez):
   - **🔁 Revancha**: nueva partida con los mismos equipos.
   - **🔀 Rebarajar equipos**: nueva partida con los mismos jugadores en equipos distintos.

Los puntos y la configuración se guardan en `data/db.json`. Si borras ese archivo, se reinician.

## Web: ranking y panel de admin

Al encender el bot también se enciende una web en **http://localhost:3000**:

- **Ranking** (`/`): clasificación y últimas partidas. La puede ver cualquiera.
- **Panel admin** (`/admin`): se entra con la cuenta de Discord y solo pueden usarlo quienes tengan el permiso **Gestionar servidor**. Desde ahí se configura:
  - qué roles pueden crear partidas (si no se marca ninguno, puede todo el mundo);
  - qué roles pueden poner resultados, cancelar y crear revanchas de cualquier partida;
  - cuántos puntos se ganan, se pierden y por cada ronda de diferencia;
  - los puntos de cada jugador (editar, quitar o reiniciar el ranking).

### Activar el inicio de sesión del panel

1. En el [Developer Portal](https://discord.com/developers/applications), entra en tu aplicación → **OAuth2**.
2. Pulsa **Reset Secret**, copia el **Client Secret** y ponlo en `.env` como `CLIENT_SECRET=...`.
3. En esa misma página, en **Redirects**, pulsa **Add Redirect**, escribe `http://localhost:3000/auth/callback` y guarda los cambios.
4. Reinicia el bot y entra en http://localhost:3000/admin.

> La web solo se ve desde tu ordenador mientras el bot esté encendido. Para que la vean otras personas hay que subir el bot a un hosting y poner su dirección en `WEB_URL` (y añadir `WEB_URL/auth/callback` en **Redirects**).

## 1. Crear el bot en Discord

1. Entra en <https://discord.com/developers/applications> → **New Application** y ponle nombre.
2. En **General Information** copia el **Application ID** (es el `CLIENT_ID`).
3. En **Bot** pulsa **Reset Token** y copia el token (es el `DISCORD_TOKEN`). No lo compartas con nadie.
4. En **OAuth2 → URL Generator** marca `bot` y `applications.commands`. En *Bot Permissions* marca **Administrator** para ir probando (luego se puede ajustar). Abre la URL que aparece abajo y añade el bot a tu servidor.
5. En Discord activa *Ajustes → Avanzado → Modo desarrollador*, haz clic derecho en tu servidor → **Copiar ID del servidor** (es el `GUILD_ID`).

## 2. Arrancarlo

Necesitas [Node.js](https://nodejs.org) 18 o superior.

```bash
npm install
cp .env.example .env    # en Windows: copy .env.example .env
```

Rellena `.env` con los tres valores y arranca:

```bash
npm start
```

Si en la consola sale `🤖 Conectado como ...`, el bot aparecerá **en línea** en tu servidor. Seguirá en línea mientras la consola esté abierta.

## 3. Cuando añadamos comandos

Cada vez que se añada o cambie un comando:

```bash
npm run deploy   # registra los comandos en tu servidor
npm start        # reinicia el bot
```

Los comandos van en `src/commands/` (un archivo `.js` por comando).

## Tenerlo encendido 24/7 en un servidor (gratis con Oracle Cloud)

En un servidor Linux (Ubuntu) basta con ejecutar:

```bash
curl -fsSL https://raw.githubusercontent.com/mayson19/Discord-Bot/refs/heads/claude/compassionate-archimedes-ci5ycr/scripts/instalar-servidor.sh | bash
```

El script instala Node.js, descarga el bot, pide el token y los IDs (solo la primera vez) y lo deja como servicio: se enciende solo al arrancar el servidor y se reinicia si falla. Para **actualizar** el bot, vuelve a ejecutar el mismo comando; conserva el `.env` y los puntos.

- Ver lo que hace: `sudo journalctl -u discord-bot -f`
- Reiniciar: `sudo systemctl restart discord-bot`
- Apagar: `sudo systemctl stop discord-bot`

> El repositorio tiene que ser público para que el servidor pueda descargarlo. El token nunca se sube: está en `.env`, que git ignora.
