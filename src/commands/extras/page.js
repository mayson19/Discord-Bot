// /page: manda el enlace a la web del bot (tabla, perfiles, partidas y panel de administración).
const {
  SlashCommandBuilder, InteractionContextType, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags,
} = require('discord.js');

/** Dirección de la web, o null si todavía no está encendida (falta en el .env). */
function webUrl() {
  const url = (process.env.WEB_URL || '').trim().replace(/\/+$/, '');
  if (!process.env.DISCORD_CLIENT_SECRET || !/^https?:\/\/[^\s]+$/.test(url)) return null;
  return url;
}

module.exports = {
  webUrl,
  data: new SlashCommandBuilder()
    .setName('page')
    .setDescription('Enlace a la web del servidor: tabla, perfiles, partidas y panel')
    .setContexts(InteractionContextType.Guild),

  async execute(interaction) {
    const url = webUrl();
    if (!url) {
      return interaction.reply({ content: '🌐 La web todavía no está encendida.', flags: MessageFlags.Ephemeral });
    }
    const embed = new EmbedBuilder()
      .setColor(0xe8775f)
      .setTitle(`🌐 Web de ${interaction.guild.name}`)
      .setDescription('Entra con tu Discord para ver la tabla, tu perfil y crear partidas.')
      .setThumbnail(interaction.guild.iconURL({ size: 256 }) ?? null);
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('Abrir la web').setEmoji('🌐').setURL(`${url}/`),
    );
    await interaction.reply({ embeds: [embed], components: [row] });
  },
};
