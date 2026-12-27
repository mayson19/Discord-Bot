const { Events } = require('discord.js');
const chivato = require('../chivato');

// Chivato: cambios de la cuenta de Discord (foto, nombre visible, nombre de usuario)
module.exports = {
  name: Events.UserUpdate,
  async execute(oldUser, newUser, client) {
    const guild = client.guilds.cache.get(process.env.GUILD_ID);
    if (!guild) return;
    await chivato.onUserUpdate(oldUser, newUser, guild).catch((e) => console.error('[chivato]', e.message));
  },
};
