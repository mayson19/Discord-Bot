const { PermissionFlagsBits } = require('discord.js');
const db = require('./db');

/** Admin del bot = cualquiera con "Gestionar servidor" (o Administrador). */
const isAdmin = (member) => Boolean(member?.permissions?.has(PermissionFlagsBits.ManageGuild));

const hasAnyRole = (member, roleIds) => roleIds.some((id) => member?.roles?.cache?.has(id));

/** Jefes: pueden usar todos los comandos menos /settings (y no pueden tocar puntos). */
const isJefe = (member, guildId) => hasAnyRole(member, db.getConfig(guildId).callRoles ?? []);

/** Corona: el único que puede cambiar puntos (y el dueño del servidor, siempre). */
function isCrown(member, guildId) {
  const { crownRole } = db.getConfig(guildId);
  return Boolean(member) && (member.id === member.guild?.ownerId || Boolean(crownRole && member.roles?.cache?.has(crownRole)));
}

/** ¿Puede este miembro crear partidas? Si no hay roles configurados, puede todo el mundo. */
function canCreateGame(member, guildId) {
  const { playerRoles } = db.getConfig(guildId);
  return playerRoles.length === 0 || isAdmin(member) || isJefe(member, guildId) || hasAnyRole(member, playerRoles);
}

/** ¿Puede este miembro poner el resultado, cancelar o pedir revancha de esta partida? */
function canManageGame(member, game) {
  const { managerRoles } = db.getConfig(game.guildId);
  return member?.id === game.creatorId || isAdmin(member) || isJefe(member, game.guildId) || hasAnyRole(member, managerRoles);
}

/** ¿Puede abrir /settings? Admins (Gestionar servidor), la corona y los roles de staff configurados. */
function canOpenSettings(member, guildId) {
  return isAdmin(member) || isCrown(member, guildId) || hasAnyRole(member, db.getConfig(guildId).staffRoles);
}

/** ¿Puede crear una categoría privada en #crear-calls? Admins y los roles configurados (Jefes). */
function canCreateCalls(member, guildId) {
  return isAdmin(member) || isJefe(member, guildId);
}

/** Al arrancar, si no hay rol de corona elegido: uno que se llame "👑" o "corona", o si no, el rol más alto. */
function ensureCrownRole(guild) {
  const { crownRole } = db.getConfig(guild.id);
  if (crownRole && guild.roles.cache.has(crownRole)) return guild.roles.cache.get(crownRole);
  const zoneRoles = new Set(Object.values(db.allZones()).flatMap((z) => Object.values(z.roles ?? {})));
  const candidates = guild.roles.cache.filter((r) => r.id !== guild.id && !r.managed && !zoneRoles.has(r.id));
  const role = candidates.find((r) => r.name.trim() === '👑' || /corona|crown/i.test(r.name))
    ?? [...candidates.values()].sort((a, b) => b.position - a.position)[0];
  if (role) db.setConfig(guild.id, { crownRole: role.id });
  return role ?? null;
}

module.exports = { isAdmin, isJefe, isCrown, canCreateGame, canManageGame, canOpenSettings, canCreateCalls, ensureCrownRole };
