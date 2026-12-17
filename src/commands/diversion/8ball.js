const { SlashCommandBuilder } = require('discord.js');

const ANSWERS = [
  'Sí, definitivamente.', 'Es seguro.', 'Sin duda.', 'Probablemente sí.', 'Las señales apuntan a que sí.',
  'Pregunta más tarde.', 'Mejor no decírtelo ahora.', 'No puedo predecirlo ahora.',
  'No cuentes con ello.', 'Mi respuesta es no.', 'Muy dudoso.', 'Ni de broma.',
];

module.exports = {
  data: new SlashCommandBuilder()
    .setName('8ball')
    .setDescription('Pregunta a la bola mágica')
    .addStringOption((o) => o.setName('pregunta').setDescription('Tu pregunta').setRequired(true).setMaxLength(200)),
  async execute(interaction) {
    const question = interaction.options.getString('pregunta');
    const answer = ANSWERS[Math.floor(Math.random() * ANSWERS.length)];
    await interaction.reply(`🎱 **${question}**\n${answer}`);
  },
};
