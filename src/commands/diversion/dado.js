const { SlashCommandBuilder } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('dado')
    .setDescription('Tira uno o varios dados')
    .addIntegerOption((o) => o.setName('caras').setDescription('Caras del dado (por defecto 6)').setMinValue(2).setMaxValue(1000))
    .addIntegerOption((o) => o.setName('cantidad').setDescription('Número de dados (por defecto 1)').setMinValue(1).setMaxValue(20)),
  async execute(interaction) {
    const sides = interaction.options.getInteger('caras') ?? 6;
    const count = interaction.options.getInteger('cantidad') ?? 1;
    const rolls = Array.from({ length: count }, () => 1 + Math.floor(Math.random() * sides));
    const total = rolls.reduce((a, b) => a + b, 0);
    await interaction.reply(`🎲 ${count}d${sides}: **${rolls.join(', ')}**${count > 1 ? ` (total: **${total}**)` : ''}`);
  },
};
