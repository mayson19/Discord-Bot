const { SlashCommandBuilder } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder().setName('moneda').setDescription('Lanza una moneda'),
  async execute(interaction) {
    await interaction.reply(`🪙 ¡Ha salido **${Math.random() < 0.5 ? 'cara' : 'cruz'}**!`);
  },
};
