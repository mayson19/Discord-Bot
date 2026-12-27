const { Events } = require('discord.js');
const { welcome } = require('../welcome');

module.exports = {
  name: Events.GuildMemberAdd,
  async execute(member) {
    if (member.guild.id !== process.env.GUILD_ID) return;
    // Lista negra: se le echa antes de darle la bienvenida
    const blocked = await require('../blacklist').onJoin(member).catch((e) => { console.error('[lista negra]', e.message); return false; });
    if (blocked) return;
    // Si tenía mote fijo y vuelve, se le pone otra vez
    require('../nicknames').enforce(member).catch(() => {});
    await welcome(member).catch((e) => console.error('[bienvenida]', e.message));
  },
};
