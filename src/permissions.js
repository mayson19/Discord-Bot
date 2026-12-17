const { PermissionFlagsBits } = require('discord.js');
const db = require('./db');

/** Admin del bot = cualquiera con "Gestionar servidor" (o Administrador). */
const isAdmin = (member) => Boolean(member?.permissions?.has(PermissionFlagsBits.ManageGuild));

const hasAnyRole = (member, roleIds) => roleIds.some((id) => member?.roles?.cache?.has(id));

/** ¿Puede este miembro crear partidas? Si no hay roles configurados, puede todo el mundo. */
function canCreateGame(member, guildId) {
  const { playerRoles } = db.getConfig(guildId);
  return playerRoles.length === 0 || isAdmin(member) || hasAnyRole(member, playerRoles);
}

/** ¿Puede este miembro poner el resultado, cancelar o pedir revancha de esta partida? */
function canManageGame(member, game) {
  const { managerRoles } = db.getConfig(game.guildId);
  return member?.id === game.creatorId || isAdmin(member) || hasAnyRole(member, managerRoles);
}

/** ¿Puede abrir /settings? Admins (Gestionar servidor) y los roles de staff configurados. */
function canOpenSettings(member, guildId) {
  return isAdmin(member) || hasAnyRole(member, db.getConfig(guildId).staffRoles);
}

/** ¿Puede crear una categoría privada en #crear-calls? Admins y los roles configurados (Jefes). */
function canCreateCalls(member, guildId) {
  return isAdmin(member) || hasAnyRole(member, db.getConfig(guildId).callRoles ?? []);
}

module.exports = { isAdmin, canCreateGame, canManageGame, canOpenSettings, canCreateCalls };
