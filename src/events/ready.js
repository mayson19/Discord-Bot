const { Events } = require('discord.js');
const { startWeb } = require('../web/server');

module.exports = {
  name: Events.ClientReady,
  once: true,
  execute(client) {
    console.log(`🤖 Conectado como ${client.user.tag} en ${client.guilds.cache.size} servidor(es)`);
    if (process.env.GUILD_ID) startWeb(client);
    else console.log('🌐 Web desactivada: falta GUILD_ID en .env');
  },
};
