// Niveles de los jugadores para los equipos equilibrados: una lista que pone el admin, de mejor a peor.
// Cada nivel puede tener varios jugadores (están igual de buenos). Quien no está en la lista cuenta como el peor.
const db = require('./db');

/** Lista inicial (de mejor a peor). Se busca a cada uno por su nombre en el servidor la primera vez. */
const SEED = [['mayson', 'sanchez'], ['copi'], ['modzy'], ['taufik'], ['veli'], ['asier'], ['soby']];

const tiers = (guildId) => db.getConfig(guildId).skillTiers ?? [];

/** Puntuación de nivel: el primero de la lista vale más. Fuera de la lista = 0. */
function skillOf(guildId, id, list = tiers(guildId)) {
  const i = list.findIndex((t) => t.includes(id));
  return i < 0 ? 0 : list.length - i;
}

const teamSkill = (guildId, team, list = tiers(guildId)) => team.reduce((acc, id) => acc + skillOf(guildId, id, list), 0);

/** Limpia una lista que llega de fuera: niveles con ids, sin repetidos ni niveles vacíos. */
function cleanTiers(raw) {
  if (!Array.isArray(raw) || raw.length > 50) return null;
  const seen = new Set();
  const out = [];
  for (const t of raw) {
    if (!Array.isArray(t) || t.length > 25) return null;
    const ids = [];
    for (const id of t.map(String)) {
      if (/^\d{1,25}$/.test(id) && !seen.has(id)) { seen.add(id); ids.push(id); }
    }
    if (ids.length) out.push(ids);
  }
  return out;
}

/** Busca a un miembro por nombre: primero nombre exacto, luego que empiece igual, luego que lo contenga. */
async function findByName(guild, name) {
  const res = await guild.members.search({ query: name, limit: 10 }).catch(() => null);
  const pool = new Map([...(res?.values() ?? []), ...guild.members.cache.values()].map((m) => [m.id, m]));
  const names = (m) => [m.displayName, m.nickname, m.user.username, m.user.globalName].filter(Boolean).map((s) => s.toLowerCase());
  const people = [...pool.values()].filter((m) => !m.user.bot);
  return people.find((m) => names(m).includes(name))
    ?? people.find((m) => names(m).some((s) => s.startsWith(name)))
    ?? people.find((m) => names(m).some((s) => s.includes(name)))
    ?? null;
}

/** La primera vez, rellena la lista con los nombres de SEED. Devuelve los nombres que no encontró. */
async function seedSkill(guild) {
  const c = db.getConfig(guild.id);
  if (c.skillSeeded) return null;
  const used = new Set();
  const missing = [];
  const list = [];
  for (const tier of SEED) {
    const ids = [];
    for (const name of tier) {
      const m = await findByName(guild, name);
      if (m && !used.has(m.id)) { used.add(m.id); ids.push(m.id); } else missing.push(name);
    }
    if (ids.length) list.push(ids);
  }
  db.setConfig(guild.id, { skillTiers: list, skillSeeded: true, skillMissing: missing });
  return missing;
}

module.exports = { SEED, tiers, skillOf, teamSkill, cleanTiers, seedSkill };
