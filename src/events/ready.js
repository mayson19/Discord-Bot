const { Events } = require('discord.js');
const { startWeb } = require('../web/server');
const { registerCommands } = require('../registerCommands');

module.exports = {
  name: Events.ClientReady,
  once: true,
  async execute(client) {
    console.log(`🤖 Conectado como ${client.user.tag} en ${client.guilds.cache.size} servidor(es)`);

    const guildId = process.env.GUILD_ID;
    if (!guildId) {
      console.log('⚠️  Falta GUILD_ID: no se registran comandos ni se enciende la web.');
      return;
    }

    // Registra los comandos al arrancar, así no hace falta "npm run deploy"
    try {
      const n = await registerCommands({ token: process.env.DISCORD_TOKEN, clientId: client.application.id, guildId });
      console.log(`✅ ${n} comando(s) registrados en el servidor.`);
    } catch (err) {
      console.error('❌ No se pudieron registrar los comandos (¿GUILD_ID correcto y el bot está en ese servidor?):', err.message);
    }

    startWeb(client);
  },
};
