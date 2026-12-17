const { SlashCommandBuilder, InteractionContextType, PermissionFlagsBits } = require('discord.js');
const { checkHierarchy, ephemeralError } = require('./_utils');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('banear')
    .setDescription('Banea a un usuario del servidor')
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
    .setContexts(InteractionContextType.Guild)
    .addUserOption((o) => o.setName('usuario').setDescription('Usuario a banear').setRequired(true))
    .addStringOption((o) => o.setName('razon').setDescription('Motivo').setMaxLength(400))
    .addIntegerOption((o) =>
      o.setName('borrar_dias').setDescription('Días de mensajes a borrar (0-7)').setMinValue(0).setMaxValue(7),
    ),
  async execute(interaction) {
    const user = interaction.options.getUser('usuario');
    const member = interaction.options.getMember('usuario');
    const reason = interaction.options.getString('razon') ?? 'Sin motivo';
    const days = interaction.options.getInteger('borrar_dias') ?? 0;

    // Si es miembro comprobamos jerarquía; si no, se puede banear por ID igualmente.
    if (member) {
      const error = checkHierarchy(interaction, member);
      if (error) return ephemeralError(interaction, error);
      await user.send(`Has sido baneado de **${interaction.guild.name}**. Motivo: ${reason}`).catch(() => {});
    }

    await interaction.guild.members.ban(user, {
      reason: `${interaction.user.tag}: ${reason}`,
      deleteMessageSeconds: days * 86400,
    });
    await interaction.reply(`🔨 **${user.tag}** ha sido baneado. Motivo: ${reason}`);
  },
};
