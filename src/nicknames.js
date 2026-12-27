// Motes fijos: el admin pone un mote y, si la persona se lo cambia, el bot se lo vuelve a poner al momento.
const db = require('./db');
const { log } = require('./log');

const key = (guildId) => `motes:${guildId}`;
// Cambios de apodo hechos por el bot que el chivato no debe publicar
const quiet = new Set();

/** { userId: { nick, by, at } } */
const list = (guildId) => db.getMeta(key(guildId)) ?? {};
const lockedNick = (guildId, userId) => list(guildId)[userId]?.nick ?? null;

/** Por qué el bot no puede cambiar el apodo de este miembro (o null si puede). */
function cannotChange(member) {
  if (member.id === member.guild.ownerId) return 'Discord no deja a ningún bot cambiar el apodo del dueño del servidor.';
  if (!member.manageable) return 'Su rol está por encima del mío o me falta el permiso **Gestionar apodos**.';
  return null;
}

/** Pone el mote guardado si no lo tiene. Devuelve true si lo ha cambiado. */
async function enforce(member) {
  const nick = lockedNick(member.guild.id, member.id);
  if (!nick || member.nickname === nick || cannotChange(member)) return false;
  return member.setNickname(nick, 'Mote fijo puesto por un admin').then(() => true, () => false);
}

async function set(member, nick, by) {
  const problem = cannotChange(member);
  if (problem) return { error: problem };
  const old = member.nickname ?? member.user.globalName ?? member.user.username;
  db.setMeta(key(member.guild.id), { ...list(member.guild.id), [member.id]: { nick, by: by.id, at: Date.now() } });
  const ok = await member.setNickname(nick, 'Mote fijo puesto por un admin').then(() => true, (err) => err.message);
  if (ok !== true) return { error: `No he podido cambiarle el apodo: ${ok}` };
  log(member.guild, { title: '🏷️ Mote fijo puesto', text: `<@${member.id}>: ${old} → **${nick}**`, user: by, type: 'info' });
  return { ok: true };
}

/** Quita el mote fijo. Con reset, le quita también el apodo (vuelve a su nombre). */
async function remove(guild, userId, by, reset = true) {
  const all = list(guild.id);
  const entry = all[userId];
  if (!entry) return null;
  delete all[userId];
  db.setMeta(key(guild.id), all);
  const member = guild.members.cache.get(userId) ?? await guild.members.fetch(userId).catch(() => null);
  if (reset && member && !cannotChange(member) && member.nickname === entry.nick) {
    quiet.add(userId);
    await member.setNickname(null, 'Mote fijo quitado').catch(() => quiet.delete(userId));
  }
  log(guild, { title: '🏷️ Mote fijo quitado', text: `<@${userId}> (era **${entry.nick}**)`, user: by, type: 'info' });
  return entry;
}

/** Al arrancar: pone los motes a quien se los haya cambiado mientras el bot estaba apagado. */
async function enforceAll(guild) {
  let changed = 0;
  for (const userId of Object.keys(list(guild.id))) {
    const member = guild.members.cache.get(userId) ?? await guild.members.fetch(userId).catch(() => null);
    if (member && await enforce(member)) changed++;
  }
  return changed;
}

module.exports = { quiet, list, lockedNick, cannotChange, enforce, set, remove, enforceAll };
