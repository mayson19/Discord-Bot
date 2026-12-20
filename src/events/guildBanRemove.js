const { Events } = require('discord.js');
const { onUnban } = require('../blacklist');

// Si alguien le quita el ban a una persona de la lista negra, se le vuelve a banear
module.exports = {
  name: Events.GuildBanRemove,
  async execute(ban) {
    if (ban.guild.id !== process.env.GUILD_ID) return;
    await onUnban(ban).catch((e) => console.error('[lista negra]', e.message));
  },
};
