const { SlashCommandBuilder, InteractionContextType, EmbedBuilder, MessageFlags } = require('discord.js');
const db = require('../../db');

const pct = (a, b) => (a + b ? `${Math.round((a / (a + b)) * 100)}%` : '—');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('vs')
    .setDescription('Cara a cara entre dos jugadores: juntos y en contra')
    .setContexts(InteractionContextType.Guild)
    .addUserOption((o) => o.setName('rival').setDescription('Contra quién').setRequired(true))
    .addUserOption((o) => o.setName('jugador').setDescription('Otro jugador en vez de ti (opcional)')),

  async execute(interaction) {
    const a = interaction.options.getUser('jugador') ?? interaction.user;
    const b = interaction.options.getUser('rival');
    if (a.id === b.id) return interaction.reply({ content: '❌ Elige a dos personas distintas.', flags: MessageFlags.Ephemeral });
    const guild = interaction.guild;
    const [ma, mb] = await Promise.all([a, b].map((u) => guild.members.fetch(u.id).catch(() => null)));
    const nameA = ma?.displayName ?? a.username;
    const nameB = mb?.displayName ?? b.username;

    const together = { wins: 0, losses: 0 };
    const against = { a: 0, b: 0 };
    const meetings = [];
    for (const { game, team, won } of db.playerHistoryAll(guild.id, a.id)) {
      if (!game.teams.flat().includes(b.id)) continue;
      const same = game.teams[team].includes(b.id);
      if (same) together[won ? 'wins' : 'losses']++;
      else against[won ? 'a' : 'b']++;
      const score = team === 0 ? game.result : [game.result[1], game.result[0]];
      if (meetings.length < 5) {
        meetings.push(same
          ? `🤝 \`#${game.id}\` juntos · **${score[0]}-${score[1]}** ${won ? '✅' : '❌'}`
          : `⚔️ \`#${game.id}\` **${score[0]}-${score[1]}** · gana ${won ? `**${nameA}**` : `**${nameB}**`}`);
      }
    }
    const fights = against.a + against.b;
    const leader = against.a === against.b ? (fights ? '🤝 Empate total' : '—')
      : `👑 Manda **${against.a > against.b ? nameA : nameB}**`;

    const embed = new EmbedBuilder()
      .setColor(0xef4444)
      .setTitle(`⚔️ ${nameA} vs ${nameB}`)
      .setThumbnail((mb ?? b).displayAvatarURL({ size: 128 }))
      .addFields(
        { name: '⚔️ En contra', value: fights ? `**${nameA}** ${against.a} - ${against.b} **${nameB}**\n${leader}` : '*Nunca se han enfrentado*' },
        { name: '🤝 Juntos', value: together.wins + together.losses ? `**${together.wins}V · ${together.losses}D** (${pct(together.wins, together.losses)} de victorias)` : '*Nunca han jugado en el mismo equipo*' },
        { name: '📜 Últimos encuentros', value: meetings.join('\n') || '—' },
      )
      .setFooter({ text: 'Cuenta todas las partidas, también las de temporadas anteriores' });
    await interaction.reply({ embeds: [embed], allowedMentions: { parse: [] } });
  },
};
