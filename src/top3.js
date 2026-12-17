// Da el rol de TOP 3 a los tres primeros del ranking y se lo quita a quien deje de estarlo.
const db = require('./db');

/**
 * @param guild servidor de Discord
 * @param oldRoleId (opcional) rol anterior, si se acaba de cambiar el rol de TOP 3 en /settings
 * @returns null si todo fue bien, o un texto con el problema
 */
async function syncTop3(guild, oldRoleId) {
  const { top3Role } = db.getConfig(guild.id);
  const previous = db.getTop3Holders(guild.id);
  const next = top3Role ? db.getRanking(guild.id).slice(0, 3).map(([id]) => id) : [];
  const errors = [];

  // Quitar el rol a quien ya no está en el top 3 (o a todos, si el rol ha cambiado)
  const removeRole = oldRoleId ?? top3Role;
  if (removeRole) {
    for (const id of previous) {
      if (oldRoleId || !next.includes(id)) {
        await guild.members.removeRole({ user: id, role: removeRole }).catch((e) => errors.push(e.message));
      }
    }
  }
  // Darlo a los nuevos (y asegurarlo a los que siguen)
  for (const id of next) {
    await guild.members.addRole({ user: id, role: top3Role }).catch((e) => errors.push(e.message));
  }
  db.setTop3Holders(guild.id, next);

  if (errors.length) {
    console.error('[top3] No se pudo actualizar el rol de TOP 3:', errors[0]);
    return 'No pude dar o quitar el rol de TOP 3. Comprueba que mi rol está por encima del rol de TOP 3 en Ajustes del servidor → Roles.';
  }
  return null;
}

module.exports = { syncTop3 };
