const { SlashCommandBuilder, InteractionContextType, PermissionFlagsBits } = require('discord.js');
const { ephemeralError } = require('./_utils');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('desbanear')
    .setDescription('Retira el baneo a un usuario')
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
    .setContexts(InteractionContextType.Guild)
    .addStringOption((o) => o.setName('id').setDescription('ID del usuario baneado').setRequired(true)),
  async execute(interaction) {
    const id = interaction.options.getString('id').trim();
    try {
      const user = await interaction.guild.members.unban(id, `Desbaneado por ${interaction.user.tag}`);
      await interaction.reply(`✅ **${user?.tag ?? id}** ya no está baneado.`);
    } catch {
      await ephemeralError(interaction, 'No encontré un baneo con ese ID.');
    }
  },
};
