const { SlashCommandBuilder, InteractionContextType, EmbedBuilder, time } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('usuario')
    .setDescription('Muestra información de un usuario')
    .setContexts(InteractionContextType.Guild)
    .addUserOption((o) => o.setName('usuario').setDescription('Usuario a consultar')),
  async execute(interaction) {
    const user = interaction.options.getUser('usuario') ?? interaction.user;
    const member = await interaction.guild.members.fetch(user.id).catch(() => null);

    const embed = new EmbedBuilder()
      .setColor(member?.displayColor || 0x5865f2)
      .setAuthor({ name: user.tag, iconURL: user.displayAvatarURL() })
      .setThumbnail(user.displayAvatarURL({ size: 256 }))
      .addFields(
        { name: 'ID', value: user.id, inline: true },
        { name: 'Bot', value: user.bot ? 'Sí' : 'No', inline: true },
        { name: 'Cuenta creada', value: time(user.createdAt, 'R'), inline: true },
      );

    if (member) {
      const roles = member.roles.cache.filter((r) => r.id !== interaction.guild.id).sort((a, b) => b.position - a.position);
      embed.addFields(
        { name: 'Se unió al servidor', value: time(member.joinedAt, 'R'), inline: true },
        { name: `Roles (${roles.size})`, value: roles.size ? roles.first(15).join(' ') : 'Ninguno' },
      );
    }
    await interaction.reply({ embeds: [embed] });
  },
};
