require('dotenv').config();
const { REST, Routes } = require('discord.js');
const { loadCommands } = require('./loadCommands');

const { DISCORD_TOKEN, CLIENT_ID, GUILD_ID } = process.env;
if (!DISCORD_TOKEN || !CLIENT_ID) {
  console.error('Faltan DISCORD_TOKEN y/o CLIENT_ID en el archivo .env');
  process.exit(1);
}

const body = loadCommands().map((c) => c.data.toJSON());
const rest = new REST().setToken(DISCORD_TOKEN);

(async () => {
  try {
    // Con GUILD_ID los comandos aparecen al instante en ese servidor;
    // sin él se registran globalmente (pueden tardar hasta 1 hora).
    const route = GUILD_ID
      ? Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID)
      : Routes.applicationCommands(CLIENT_ID);
    const data = await rest.put(route, { body });
    console.log(`✅ ${data.length} comandos registrados ${GUILD_ID ? 'en el servidor' : 'globalmente'}.`);
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
})();
