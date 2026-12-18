const {
  SlashCommandBuilder, InteractionContextType, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle,
} = require('discord.js');
const db = require('../../db');

const PER_PAGE = 10;
const MEDALS = ['🥇', '🥈', '🥉'];
const fmt = (n) => n.toLocaleString('es-ES');

function leaderboardMessage(guild, page = 0) {
  const ranking = db.getRanking(guild.id);
  const stats = db.playerStats(guild.id);
  const { top3Role } = db.getConfig(guild.id);
  const pages = Math.max(1, Math.ceil(ranking.length / PER_PAGE));
  page = Math.min(Math.max(page, 0), pages - 1);

  const record = (id) => {
    const s = stats[id] ?? { wins: 0, losses: 0 };
    const total = s.wins + s.losses;
    return total ? `${s.wins}V · ${s.losses}D · ${Math.round((s.wins / total) * 100)}%` : 'sin partidas';
  };

  const embed = new EmbedBuilder()
    .setColor(0xe8c66a)
    .setAuthor({ name: guild.name, iconURL: guild.iconURL() ?? undefined })
    .setTitle('🏆 LEADERBOARD')
    .setThumbnail(guild.iconURL({ size: 256 }));

  const { prizes = [] } = db.getConfig(guild.id);
  const prizeLine = prizes.slice(0, 3).map((p, i) => (p ? `${MEDALS[i]} **${p}**` : '')).filter(Boolean).join('  ·  ');

  if (!ranking.length) {
    embed.setDescription(`Todavía no se ha jugado ninguna partida.\nCrea una con \`/game\` 🎮${prizeLine ? `\n\n💶 **Premios:** ${prizeLine}` : ''}`);
    return { embeds: [embed], components: [] };
  }

  const lines = [];
  if (page === 0) {
    // Podio destacado
    ranking.slice(0, 3).forEach(([id, pts], i) => {
      lines.push(`${MEDALS[i]} <@${id}>${prizes[i] ? `  💶 **${prizes[i]}**` : ''}\n> **${fmt(pts)}** pts  ·  ${record(id)}`);
    });
    if (ranking.length > 3) lines.push('');
  }
  const start = page === 0 ? 3 : page * PER_PAGE;
  const end = (page + 1) * PER_PAGE;
  ranking.slice(start, end).forEach(([id, pts], i) => {
    lines.push(`\`#${start + i + 1}\`  <@${id}> — **${fmt(pts)}** pts  ·  ${record(id)}`);
  });

  embed
    .setDescription(lines.join('\n'))
    .addFields(
      { name: '🎮 Partidas', value: fmt(db.countGames(guild.id)), inline: true },
      { name: '👥 Jugadores', value: fmt(ranking.length), inline: true },
      { name: '🏆 Rol TOP 3', value: top3Role ? `<@&${top3Role}>` : 'Sin configurar', inline: true },
    )
    .setFooter({ text: `Página ${page + 1}/${pages}  ·  V = victorias · D = derrotas` })
    .setTimestamp();

  const components = pages > 1
    ? [new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`leaderboard:page:${page - 1}`).setEmoji('◀️').setStyle(ButtonStyle.Secondary).setDisabled(page === 0),
        new ButtonBuilder().setCustomId(`leaderboard:page:${page + 1}`).setEmoji('▶️').setStyle(ButtonStyle.Secondary).setDisabled(page >= pages - 1),
      )]
    : [];
  return { embeds: [embed], components, allowedMentions: { parse: [] } };
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('leaderboard')
    .setDescription('Muestra la clasificación del servidor')
    .setContexts(InteractionContextType.Guild),
  leaderboardMessage,
  async execute(interaction) {
    await interaction.reply(leaderboardMessage(interaction.guild));
  },
  async handleButton(interaction, [, page]) {
    await interaction.update(leaderboardMessage(interaction.guild, Number(page)));
  },
};
