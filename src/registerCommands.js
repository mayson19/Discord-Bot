const { REST, Routes } = require('discord.js');
const { loadCommands } = require('./loadCommands');

/** Registra (o actualiza) los slash commands en el servidor de GUILD_ID. Devuelve cuántos hay. */
async function registerCommands({ token, clientId, guildId }) {
  const body = loadCommands().map((c) => c.data.toJSON());
  const data = await new REST().setToken(token).put(Routes.applicationGuildCommands(clientId, guildId), { body });
  return data.length;
}

module.exports = { registerCommands };
