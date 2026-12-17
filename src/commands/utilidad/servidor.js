const { SlashCommandBuilder, InteractionContextType, EmbedBuilder, time } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder().setName('servidor').setDescription('Muestra información del servidor').setContexts(InteractionContextType.Guild),
  async execute(interaction) {
    const { guild } = interaction;
    const owner = await guild.fetchOwner().catch(() => null);
    const embed = new EmbedBuilder()
      .setColor(0x5865f2)
      .setTitle(guild.name)
      .setThumbnail(guild.iconURL({ size: 256 }))
      .addFields(
        { name: 'Propietario', value: owner ? `${owner}` : 'Desconocido', inline: true },
        { name: 'Miembros', value: `${guild.memberCount}`, inline: true },
        { name: 'Creado', value: time(guild.createdAt, 'R'), inline: true },
        { name: 'Canales', value: `${guild.channels.cache.size}`, inline: true },
        { name: 'Roles', value: `${guild.roles.cache.size}`, inline: true },
        { name: 'Mejoras', value: `${guild.premiumSubscriptionCount ?? 0} (nivel ${guild.premiumTier})`, inline: true },
      )
      .setFooter({ text: `ID: ${guild.id}` });
    await interaction.reply({ embeds: [embed] });
  },
};
