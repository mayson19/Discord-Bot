const { SlashCommandBuilder, InteractionContextType, EmbedBuilder } = require('discord.js');
const db = require('../../db');
const { streaks, streakText } = require('../../stats');
const { ACHIEVEMENTS, unlocked, playerSummary } = require('../../achievements');

const fmt = (n) => n.toLocaleString('es-ES');

/** Compañero con el que más partidas ha ganado. */
function bestMate(history, userId) {
  const mates = {};
  for (const { game, team, won } of history) {
    for (const id of game.teams[team]) {
      if (id === userId) continue;
      const m = (mates[id] ??= { wins: 0, games: 0 });
      m.games++;
      if (won) m.wins++;
    }
  }
  const [id, m] = Object.entries(mates).sort((a, b) => b[1].wins - a[1].wins || b[1].games - a[1].games)[0] ?? [];
  return id && m.wins ? { id, ...m } : null;
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('perfil')
    .setDescription('Ficha de un jugador: puntos, récord, rachas y últimas partidas')
    .setContexts(InteractionContextType.Guild)
    .addUserOption((o) => o.setName('usuario').setDescription('Jugador (por defecto, tú)')),

  async execute(interaction) {
    const user = interaction.options.getUser('usuario') ?? interaction.user;
    const member = await interaction.guild.members.fetch(user.id).catch(() => null);
    const gid = interaction.guildId;

    const ranking = db.getRanking(gid);
    const pos = ranking.findIndex(([id]) => id === user.id);
    const history = db.playerHistory(gid, user.id);
    const wins = history.filter((h) => h.won).length;
    const losses = history.length - wins;
    const s = streaks(history);
    const mate = bestMate(history, user.id);
    const top3 = pos >= 0 && pos < 3;

    const last = history.slice(0, 5).map(({ game, team, won }) => {
      const [mine, theirs] = team === 0 ? game.result : [game.result[1], game.result[0]];
      const d = game.pointChanges?.[user.id];
      return `${won ? '✅' : '❌'} \`#${game.id}\` ${game.format}s · **${mine}-${theirs}**${d !== undefined ? ` · ${d >= 0 ? '+' : ''}${fmt(d)}` : ''}`;
    });

    const embed = new EmbedBuilder()
      .setColor(top3 ? 0xe8c66a : 0xd4d4d8)
      .setAuthor({ name: interaction.guild.name, iconURL: interaction.guild.iconURL() ?? undefined })
      .setTitle(`${top3 ? ['🥇', '🥈', '🥉'][pos] : '👤'} ${member?.displayName ?? user.globalName ?? user.username}`)
      .setThumbnail((member ?? user).displayAvatarURL({ size: 256 }))
      .addFields(
        { name: '🏅 Puntos', value: pos >= 0 ? `**${fmt(ranking[pos][1])}**\nPuesto #${pos + 1} de ${ranking.length}` : '*Sin puntos todavía*', inline: true },
        { name: '📊 Récord', value: history.length ? `**${wins}V · ${losses}D**\n${Math.round((wins / history.length) * 100)}% de victorias` : '*Sin partidas*', inline: true },
        { name: '🎮 Partidas', value: `**${history.length}**`, inline: true },
        { name: '🔥 Racha actual', value: s.currentWon ? `**${streakText(s)}**` : streakText(s), inline: true },
        { name: '⭐ Mejor racha', value: s.best ? `${s.best} ${s.best === 1 ? 'victoria' : 'victorias'}` : '—', inline: true },
        { name: '🤝 Mejor compañero', value: mate ? `<@${mate.id}>\n${mate.wins} ganadas juntos` : '—', inline: true },
        { name: '📜 Últimas partidas', value: last.join('\n') || '*Todavía no ha jugado*' },
      );

    // Títulos, MVPs, fichas y logros (de siempre, no solo de esta temporada)
    const sum = playerSummary(gid, user.id);
    const season = db.getSeason(gid);
    const titles = [
      ...season.history.filter((x) => x.podium[0]?.id === user.id).map((x) => `👑 Campeón T${x.number}`),
      ...season.history.filter((x) => x.podium.slice(1).some((p) => p.id === user.id)).map((x) => `${x.podium[1]?.id === user.id ? '🥈' : '🥉'} T${x.number}`),
    ];
    embed.addFields(
      { name: '⭐ MVP', value: `${sum.mvp} ${sum.mvp === 1 ? 'partida' : 'partidas'}${sum.weekly ? `\n📅 ${sum.weekly}× MVP de la semana` : ''}`, inline: true },
      { name: '🪙 Fichas', value: `${fmt(db.chips(gid, user.id).balance)}\n${sum.betsWon} apuestas ganadas`, inline: true },
      { name: '🗓️ Temporadas', value: titles.join('\n') || `Jugando la T${season.number}`, inline: true },
    );
    const got = unlocked(gid, user.id);
    embed.addFields({
      name: `🏅 Logros (${got.length}/${ACHIEVEMENTS.length})`,
      value: got.length ? got.map((a) => `${a.emoji} **${a.name}**`).join(' · ') : '*Ninguno todavía. ¡A jugar!*',
    });
    const nextOnes = ACHIEVEMENTS.filter((a) => !got.includes(a)).slice(0, 3);
    if (nextOnes.length) embed.addFields({ name: '🔒 Próximos logros', value: nextOnes.map((a) => `${a.emoji} ${a.name}: *${a.desc}*`).join('\n') });
    if (top3) embed.setFooter({ text: '🏆 TOP 3 del servidor' });
    await interaction.reply({ embeds: [embed], allowedMentions: { parse: [] } });
  },
};
