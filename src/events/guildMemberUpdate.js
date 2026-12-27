const { Events } = require('discord.js');
const { enforce } = require('../nicknames');

// Si alguien con mote fijo se cambia el apodo, se le vuelve a poner
module.exports = {
  name: Events.GuildMemberUpdate,
  async execute(oldMember, newMember) {
    if (newMember.guild.id !== process.env.GUILD_ID) return;
    if (oldMember.nickname === newMember.nickname && !oldMember.partial) return;
    await enforce(newMember).catch((e) => console.error('[motes]', e.message));
  },
};
