# Discord-Bot

Bot de Discord en **Node.js** con **discord.js v14**. Por ahora no tiene funciones: solo se conecta y aparece en línea.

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
