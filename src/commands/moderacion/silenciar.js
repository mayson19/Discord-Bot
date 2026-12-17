const { SlashCommandBuilder, InteractionContextType, PermissionFlagsBits } = require('discord.js');
const { checkHierarchy, ephemeralError } = require('./_utils');

const DURATIONS = [
  ['60 segundos', 60], ['5 minutos', 300], ['10 minutos', 600], ['1 hora', 3600],
  ['1 día', 86400], ['1 semana', 604800], ['Quitar aislamiento', 0],
];

module.exports = {
  data: new SlashCommandBuilder()
    .setName('silenciar')
    .setDescription('Aísla temporalmente a un miembro (timeout)')
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .setContexts(InteractionContextType.Guild)
    .addUserOption((o) => o.setName('usuario').setDescription('Miembro').setRequired(true))
    .addIntegerOption((o) =>
      o.setName('duracion').setDescription('Duración').setRequired(true)
        .addChoices(...DURATIONS.map(([name, value]) => ({ name, value }))),
    )
    .addStringOption((o) => o.setName('razon').setDescription('Motivo').setMaxLength(400)),
  async execute(interaction) {
    const target = interaction.options.getMember('usuario');
    const seconds = interaction.options.getInteger('duracion');
    const reason = interaction.options.getString('razon') ?? 'Sin motivo';
    const error = checkHierarchy(interaction, target);
    if (error) return ephemeralError(interaction, error);

    await target.timeout(seconds ? seconds * 1000 : null, `${interaction.user.tag}: ${reason}`);
    const label = DURATIONS.find(([, v]) => v === seconds)[0];
    await interaction.reply(
      seconds ? `🔇 **${target.user.tag}** aislado durante **${label}**. Motivo: ${reason}`
              : `🔊 Se ha quitado el aislamiento a **${target.user.tag}**.`,
    );
  },
};
