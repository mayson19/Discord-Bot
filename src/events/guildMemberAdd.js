const { Events, EmbedBuilder } = require('discord.js');

module.exports = {
  name: Events.GuildMemberAdd,
  async execute(member) {
    const { WELCOME_CHANNEL_ID, AUTO_ROLE_ID } = process.env;

    if (AUTO_ROLE_ID) {
      await member.roles.add(AUTO_ROLE_ID).catch((err) =>
        console.error('No se pudo asignar el autorol (¿el rol del bot está por encima?):', err.message),
      );
    }

    if (!WELCOME_CHANNEL_ID) return;
    const channel = member.guild.channels.cache.get(WELCOME_CHANNEL_ID);
    if (!channel?.isTextBased()) return;

    const embed = new EmbedBuilder()
      .setColor(0x57f287)
      .setTitle('¡Bienvenido/a! 👋')
      .setDescription(`Hola ${member}, bienvenido/a a **${member.guild.name}**.\nYa somos **${member.guild.memberCount}** miembros.`)
      .setThumbnail(member.user.displayAvatarURL({ size: 256 }))
      .setTimestamp();

    await channel.send({ embeds: [embed] }).catch((err) => console.error('No se pudo enviar la bienvenida:', err.message));
  },
};
