const { Events } = require('discord.js');
const { welcome } = require('../welcome');

module.exports = {
  name: Events.GuildMemberAdd,
  async execute(member) {
    if (member.guild.id !== process.env.GUILD_ID) return;
    await welcome(member).catch((e) => console.error('[bienvenida]', e.message));
  },
};
