// Da el rol de TOP 3 a los tres primeros del ranking y se lo quita a quien deje de estarlo.
const { PermissionFlagsBits } = require('discord.js');
const db = require('./db');

const UNKNOWN_MEMBER = 10007; // ya no está en el servidor: no es un fallo del rol

/** Si no hay rol de TOP 3 (y nadie lo ha desactivado), usa uno que se llame "TOP 3" o lo crea. */
async function ensureTop3Role(guild) {
  const { top3Role, top3Disabled } = db.getConfig(guild.id);
  if (top3Disabled || (top3Role && guild.roles.cache.has(top3Role))) return;
  const role = guild.roles.cache.find((r) => /top\s*3/i.test(r.name))
    ?? await guild.roles.create({ name: 'TOP 3 🏆', color: 0xe8c66a, hoist: true, reason: 'Rol automático para los tres primeros del ranking' });
  db.setConfig(guild.id, { top3Role: role.id });
}

/** Explica por qué el bot no puede dar el rol, o null si puede. */
function top3Problem(guild) {
  const { top3Role } = db.getConfig(guild.id);
  if (!top3Role) return 'No hay ningún rol de TOP 3 elegido.';
  const role = guild.roles.cache.get(top3Role);
  if (!role) return 'El rol de TOP 3 se ha borrado. Elige otro o pulsa «Crear rol».';
  const me = guild.members.me;
  if (!me.permissions.has(PermissionFlagsBits.ManageRoles)) return 'Me falta el permiso **Gestionar roles**.';
  if (role.managed) return 'Ese rol es de una integración y no se puede dar a mano. Elige otro.';
  if (me.roles.highest.comparePositionTo(role) <= 0) {
    return `Mi rol (**${me.roles.highest.name}**) está **por debajo** de **${role.name}**. En Ajustes del servidor → Roles, arrastra mi rol por encima.`;
  }
  return null;
}

/** Los N primeros del ranking que siguen en el servidor (quien se ha ido no ocupa puesto). */
async function topMembers(guild, n) {
  const result = [];
  for (const [id] of db.getRanking(guild.id)) {
    if (result.length >= n) break;
    const gone = await guild.members.fetch(id).then(() => false, (e) => e.code === UNKNOWN_MEMBER);
    if (!gone) result.push(id);
  }
  return result;
}

/**
 * @param guild servidor de Discord
 * @param oldRoleId (opcional) rol anterior, si se acaba de cambiar el rol de TOP 3 en /settings
 * @returns null si todo fue bien, o un texto con el problema
 */
async function syncTop3(guild, oldRoleId) {
  // Cada vez que cambian los puntos se pasa por aquí: también se actualiza la imagen del salón de la fama
  require('./hallBoard').scheduleBoard(guild);
  const { top3Role } = db.getConfig(guild.id);
  const previous = db.getTop3Holders(guild.id);
  const next = top3Role ? await topMembers(guild, 3) : [];
  const errors = [];
  const fail = (e) => { if (e.code !== UNKNOWN_MEMBER) errors.push(e.message); };

  // Quitar el rol a quien ya no está en el top 3 (o a todos, si el rol ha cambiado)
  const removeRole = oldRoleId ?? top3Role;
  if (removeRole && guild.roles.cache.has(removeRole)) {
    for (const id of previous) {
      if (oldRoleId || !next.includes(id)) await guild.members.removeRole({ user: id, role: removeRole }).catch(fail);
    }
  }
  // Darlo a los nuevos (y asegurarlo a los que siguen)
  if (top3Role && guild.roles.cache.has(top3Role)) {
    for (const id of next) await guild.members.addRole({ user: id, role: top3Role, reason: 'TOP 3 del ranking' }).catch(fail);
  }
  db.setTop3Holders(guild.id, next);

  if (!errors.length && (!top3Role || guild.roles.cache.has(top3Role))) {
    db.setMeta(`top3Error:${guild.id}`, null);
    return null;
  }
  const problem = top3Problem(guild) ?? `Discord no me deja dar el rol: ${errors[0]}`;
  console.error('[top3]', problem.replace(/\*\*/g, ''));
  // Se avisa en #📋-registro solo cuando el problema cambia, para no llenarlo
  if (db.getMeta(`top3Error:${guild.id}`) !== problem) {
    db.setMeta(`top3Error:${guild.id}`, problem);
    require('./log').log(guild, { title: '⚠️ No puedo dar el rol de TOP 3', text: problem, type: 'danger' });
  }
  return problem;
}

module.exports = { syncTop3, ensureTop3Role, top3Problem };
