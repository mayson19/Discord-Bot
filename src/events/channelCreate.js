const { Events } = require('discord.js');
const { onChannelCreate } = require('../exAdmins');

// Canal nuevo cerrado a @everyone: se abre a los que tenían Administrador (/admins quitar)
module.exports = {
  name: Events.ChannelCreate,
  async execute(channel) {
    if (channel.guild?.id !== process.env.GUILD_ID) return;
    await onChannelCreate(channel).catch((e) => console.error('[admins]', e.message));
  },
};
