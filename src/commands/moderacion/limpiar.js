const { SlashCommandBuilder, InteractionContextType, PermissionFlagsBits, MessageFlags } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('limpiar')
    .setDescription('Borra mensajes recientes del canal')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .setContexts(InteractionContextType.Guild)
    .addIntegerOption((o) =>
      o.setName('cantidad').setDescription('Número de mensajes (1-100)').setRequired(true).setMinValue(1).setMaxValue(100),
    )
    .addUserOption((o) => o.setName('usuario').setDescription('Borrar solo los mensajes de este usuario')),
  async execute(interaction) {
    const amount = interaction.options.getInteger('cantidad');
    const user = interaction.options.getUser('usuario');
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    let messages = await interaction.channel.messages.fetch({ limit: 100 });
    if (user) messages = messages.filter((m) => m.author.id === user.id);
    const toDelete = [...messages.values()].slice(0, amount);

    // bulkDelete con filterOld=true ignora mensajes de más de 14 días (límite de Discord)
    const deleted = await interaction.channel.bulkDelete(toDelete, true);
    await interaction.editReply(`🧹 Se han borrado **${deleted.size}** mensajes.`);
  },
};
