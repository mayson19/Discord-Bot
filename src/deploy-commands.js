require('dotenv').config({ quiet: true });
const { registerCommands } = require('./registerCommands');

// Ya no hace falta normalmente: el bot registra los comandos solo al arrancar.
const { DISCORD_TOKEN, CLIENT_ID, GUILD_ID } = process.env;
if (!DISCORD_TOKEN || !CLIENT_ID || !GUILD_ID) {
  console.error('Faltan DISCORD_TOKEN, CLIENT_ID y/o GUILD_ID en el archivo .env');
  process.exit(1);
}

registerCommands({ token: DISCORD_TOKEN, clientId: CLIENT_ID, guildId: GUILD_ID })
  .then((n) => console.log(`✅ ${n} comando(s) registrados en el servidor.`))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
