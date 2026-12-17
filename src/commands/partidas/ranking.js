const { SlashCommandBuilder, InteractionContextType, EmbedBuilder } = require('discord.js');
const db = require('../../db');

const MEDALS = ['🥇', '🥈', '🥉'];

module.exports = {
  data: new SlashCommandBuilder()
    .setName('ranking')
    .setDescription('Muestra la clasificación de puntos del servidor')
    .setContexts(InteractionContextType.Guild),
  async execute(interaction) {
    const top = db.getRanking(interaction.guildId).slice(0, 15);
    const description = top.length
      ? top.map(([id, pts], i) => `${MEDALS[i] ?? `**${i + 1}.**`} <@${id}> — **${pts}** pts`).join('\n')
      : 'Todavía no se ha jugado ninguna partida.';
    await interaction.reply({
      embeds: [new EmbedBuilder().setColor(0xfee75c).setTitle('🏆 Ranking').setDescription(description)],
    });
  },
};
