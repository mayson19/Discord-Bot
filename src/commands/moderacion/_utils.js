const { MessageFlags } = require('discord.js');

/**
 * Comprueba que el moderador y el bot pueden actuar sobre el objetivo según la jerarquía de roles.
 * Devuelve un mensaje de error o null si todo está bien.
 */
function checkHierarchy(interaction, target) {
  if (!target) return 'Ese usuario no está en el servidor.';
  if (target.id === interaction.user.id) return 'No puedes hacerte eso a ti mismo.';
  if (target.id === interaction.client.user.id) return 'No puedo hacerme eso a mí mismo.';
  if (target.id === interaction.guild.ownerId) return 'No se puede actuar sobre el propietario del servidor.';
  const mod = interaction.member;
  if (interaction.guild.ownerId !== mod.id && target.roles.highest.position >= mod.roles.highest.position) {
    return 'No puedes actuar sobre alguien con un rol igual o superior al tuyo.';
  }
  if (target.roles.highest.position >= interaction.guild.members.me.roles.highest.position) {
    return 'Mi rol está por debajo del de ese usuario; súbelo en Ajustes del servidor > Roles.';
  }
  return null;
}

const ephemeralError = (interaction, msg) =>
  interaction.reply({ content: `❌ ${msg}`, flags: MessageFlags.Ephemeral });

module.exports = { checkHierarchy, ephemeralError };
