// Niveles de los jugadores para los equipos equilibrados: una lista que pone el admin, de mejor a peor.
// Cada nivel tiene un valor (cuánto vale ese jugador) y puede tener varios jugadores igual de buenos.
// Quien no está en la lista vale 0.
const db = require('./db');

/**
 * Lista inicial (de mejor a peor) con su valor. Los huecos entre valores marcan la distancia real:
 * mayson y sanchez muy por encima, copi bastante más abajo, modzy un poco por debajo de copi,
 * y luego taufik, asier, veli y soby, cada uno en su nivel.
 */
const SEED = [
  { names: ['mayson', 'sanchez'], value: 100 },
  { names: ['copi'], value: 60 },
  { names: ['modzy'], value: 50 },
  { names: ['taufik'], value: 35 },
  { names: ['asier'], value: 25 },
  { names: ['veli'], value: 15 },
  { names: ['soby'], value: 5 },
];
const SEED_VERSION = 2; // al cambiar SEED se sube, y la lista se vuelve a rellenar una vez

/** { tiers: [[ids]], values: [número por nivel] } */
function skillList(guildId) {
  const c = db.getConfig(guildId);
  const tiers = c.skillTiers ?? [];
  const values = tiers.map((_, i) => (Number.isFinite(c.skillValues?.[i]) ? c.skillValues[i] : (tiers.length - i) * 10));
  return { tiers, values };
}

/** Lo que vale un jugador. Fuera de la lista = 0. */
function skillOf(guildId, id, list = skillList(guildId)) {
  const i = list.tiers.findIndex((t) => t.includes(id));
  return i < 0 ? 0 : list.values[i];
}

const teamSkill = (guildId, team, list = skillList(guildId)) => team.reduce((acc, id) => acc + skillOf(guildId, id, list), 0);

/** Jugadores de una lista de ids que no están en los niveles. */
const unlisted = (guildId, ids, list = skillList(guildId)) => ids.filter((id) => !list.tiers.some((t) => t.includes(id)));

/** Limpia lo que llega de la web: niveles con ids y su valor, sin repetidos ni niveles vacíos. */
function cleanTiers(raw, rawValues) {
  if (!Array.isArray(raw) || raw.length > 50) return null;
  if (rawValues !== undefined && (!Array.isArray(rawValues) || rawValues.length !== raw.length)) return null;
  const seen = new Set();
  const tiers = [];
  const values = [];
  for (const [i, t] of raw.entries()) {
    if (!Array.isArray(t) || t.length > 25) return null;
    const ids = [];
    for (const id of t.map(String)) {
      if (/^\d{1,25}$/.test(id) && !seen.has(id)) { seen.add(id); ids.push(id); }
    }
    if (!ids.length) continue;
    const v = rawValues === undefined ? (raw.length - i) * 10 : Number(rawValues[i]);
    if (!Number.isFinite(v) || v < 0 || v > 100000) return null;
    tiers.push(ids);
    values.push(Math.round(v));
  }
  return { tiers, values };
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

/** Rellena la lista con SEED (la primera vez o si SEED cambió). Devuelve los nombres que no encontró, o null si no hacía falta. */
async function seedSkill(guild) {
  const c = db.getConfig(guild.id);
  if ((c.skillSeedVersion ?? (c.skillSeeded ? 1 : 0)) >= SEED_VERSION) return null;
  const used = new Set();
  const missing = [];
  const tiers = [];
  const values = [];
  for (const tier of SEED) {
    const ids = [];
    for (const name of tier.names) {
      const m = await findByName(guild, name);
      if (m && !used.has(m.id)) { used.add(m.id); ids.push(m.id); } else missing.push(name);
    }
    if (ids.length) { tiers.push(ids); values.push(tier.value); }
  }
  db.setConfig(guild.id, { skillTiers: tiers, skillValues: values, skillSeeded: true, skillSeedVersion: SEED_VERSION, skillMissing: missing });
  return missing;
}

module.exports = { SEED, SEED_VERSION, skillList, skillOf, teamSkill, unlisted, cleanTiers, seedSkill };
