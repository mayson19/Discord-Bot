require('dotenv').config({ quiet: true });
const { REST, Routes } = require('discord.js');
const { loadCommands } = require('./loadCommands');

const { DISCORD_TOKEN, CLIENT_ID, GUILD_ID } = process.env;
if (!DISCORD_TOKEN || !CLIENT_ID || !GUILD_ID) {
  console.error('Faltan DISCORD_TOKEN, CLIENT_ID y/o GUILD_ID en el archivo .env');
  process.exit(1);
}

const body = loadCommands().map((c) => c.data.toJSON());

new REST()
  .setToken(DISCORD_TOKEN)
  .put(Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID), { body })
  .then((data) => console.log(`✅ ${data.length} comando(s) registrados en el servidor.`))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
