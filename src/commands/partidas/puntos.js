const { SlashCommandBuilder, InteractionContextType } = require('discord.js');
const db = require('../../db');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('puntos')
    .setDescription('Muestra los puntos de un jugador')
    .setContexts(InteractionContextType.Guild)
    .addUserOption((o) => o.setName('usuario').setDescription('Jugador (por defecto, tú)')),
  async execute(interaction) {
    const user = interaction.options.getUser('usuario') ?? interaction.user;
    const points = db.getPoints(interaction.guildId, user.id);
    const ranking = db.getRanking(interaction.guildId);
    const pos = ranking.findIndex(([id]) => id === user.id) + 1;
    await interaction.reply({
      content: `📊 ${user} tiene **${points}** puntos${pos ? ` (puesto #${pos} de ${ranking.length})` : ''}.`,
      allowedMentions: { parse: [] },
    });
  },
};
