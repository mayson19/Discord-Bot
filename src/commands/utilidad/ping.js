const { SlashCommandBuilder } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder().setName('ping').setDescription('Muestra la latencia del bot'),
  async execute(interaction, client) {
    const { resource } = await interaction.reply({ content: 'Calculando...', withResponse: true });
    const latency = resource.message.createdTimestamp - interaction.createdTimestamp;
    await interaction.editReply(`🏓 Pong! Latencia: **${latency} ms** · API: **${Math.round(client.ws.ping)} ms**`);
  },
};
