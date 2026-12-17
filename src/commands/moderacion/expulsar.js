const { SlashCommandBuilder, InteractionContextType, PermissionFlagsBits } = require('discord.js');
const { checkHierarchy, ephemeralError } = require('./_utils');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('expulsar')
    .setDescription('Expulsa a un miembro del servidor')
    .setDefaultMemberPermissions(PermissionFlagsBits.KickMembers)
    .setContexts(InteractionContextType.Guild)
    .addUserOption((o) => o.setName('usuario').setDescription('Miembro a expulsar').setRequired(true))
    .addStringOption((o) => o.setName('razon').setDescription('Motivo').setMaxLength(400)),
  async execute(interaction) {
    const target = interaction.options.getMember('usuario');
    const reason = interaction.options.getString('razon') ?? 'Sin motivo';
    const error = checkHierarchy(interaction, target);
    if (error) return ephemeralError(interaction, error);

    await target.send(`Has sido expulsado de **${interaction.guild.name}**. Motivo: ${reason}`).catch(() => {});
    await target.kick(`${interaction.user.tag}: ${reason}`);
    await interaction.reply(`👢 **${target.user.tag}** ha sido expulsado. Motivo: ${reason}`);
  },
};
