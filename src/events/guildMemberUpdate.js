const { Events } = require('discord.js');
const { enforce } = require('../nicknames');
const chivato = require('../chivato');

module.exports = {
  name: Events.GuildMemberUpdate,
  async execute(oldMember, newMember) {
    if (newMember.guild.id !== process.env.GUILD_ID) return;
    // Chivato: cambios de apodo o de foto del servidor
    await chivato.onMemberUpdate(oldMember, newMember).catch((e) => console.error('[chivato]', e.message));
    // Si alguien con mote fijo se cambia el apodo, se le vuelve a poner
    if (oldMember.nickname === newMember.nickname && !oldMember.partial) return;
    await enforce(newMember).catch((e) => console.error('[motes]', e.message));
  },
};
