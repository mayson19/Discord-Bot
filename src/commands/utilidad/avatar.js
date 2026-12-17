const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('avatar')
    .setDescription('Muestra el avatar de un usuario')
    .addUserOption((o) => o.setName('usuario').setDescription('Usuario')),
  async execute(interaction) {
    const user = interaction.options.getUser('usuario') ?? interaction.user;
    const url = user.displayAvatarURL({ size: 1024 });
    await interaction.reply({
      embeds: [new EmbedBuilder().setColor(0x5865f2).setTitle(`Avatar de ${user.username}`).setURL(url).setImage(url)],
    });
  },
};
