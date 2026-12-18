const { SlashCommandBuilder, InteractionContextType, EmbedBuilder } = require('discord.js');
const db = require('../../db');
const { seasonEndsAt } = require('../../hall');

const MEDALS = ['🥇', '🥈', '🥉'];
const fmt = (n) => n.toLocaleString('es-ES');
const date = (ms) => `<t:${Math.floor(ms / 1000)}:D>`;

module.exports = {
  data: new SlashCommandBuilder()
    .setName('temporada')
    .setDescription('Temporada actual, cuándo acaba y campeones de las anteriores')
    .setContexts(InteractionContextType.Guild),

  async execute(interaction) {
    const gid = interaction.guildId;
    const season = db.getSeason(gid);
    const { seasonsAuto } = db.getConfig(gid);
    const ranking = db.getRanking(gid);
    const past = [...season.history].reverse().slice(0, 10);

    const embed = new EmbedBuilder()
      .setColor(0xf59e0b)
      .setTitle(`🗓️ Temporada ${season.number}`)
      .setDescription(`Empezó el ${date(season.startedAt)}\n${seasonsAuto ? `Termina <t:${Math.floor(seasonEndsAt() / 1000)}:R> (el día 1 de cada mes se cierra la tabla y se empieza de 0)` : 'Se cierra a mano desde ⚙️ settings'}`)
      .addFields(
        { name: '🏆 Van ganando', value: ranking.slice(0, 3).map(([id, p], i) => `${MEDALS[i]} <@${id}> · **${fmt(p)}**`).join('\n') || '*Todavía nadie*', inline: true },
        { name: '🎮 Partidas', value: fmt(db.countGames(gid)), inline: true },
        {
          name: '👑 Campeones anteriores',
          value: past.map((s) => `**T${s.number}** · ${s.podium[0] ? `<@${s.podium[0].id}> (${fmt(s.podium[0].points)} pts)` : '—'}${s.podium[1] ? ` · 🥈 <@${s.podium[1].id}>` : ''}${s.podium[2] ? ` · 🥉 <@${s.podium[2].id}>` : ''}`).join('\n') || '*Esta es la primera temporada*',
        },
      );
    await interaction.reply({ embeds: [embed], allowedMentions: { parse: [] } });
  },
};
