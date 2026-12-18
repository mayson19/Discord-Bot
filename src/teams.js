// Reparto de jugadores en dos equipos: aleatorio o equilibrado por nivel (la lista de niveles del admin).
const db = require('./db');
const { teamSkill, skillList } = require('./skill');

function shuffle(array) {
  const a = [...array];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const teamsKey = (teams) => teams.map((t) => [...t].sort().join(',')).sort().join('|');

/** Todas las formas de partir a los jugadores en dos equipos iguales (sin contar el orden de los equipos). */
function allSplits(ids) {
  const half = ids.length / 2;
  const [first, ...rest] = ids; // fijamos al primero en el Team 1 para no repetir cada reparto dos veces
  const out = [];
  const pick = (start, chosen) => {
    if (chosen.length === half - 1) {
      const t1 = [first, ...chosen];
      out.push([t1, ids.filter((id) => !t1.includes(id))]);
      return;
    }
    for (let i = start; i < rest.length; i++) pick(i + 1, [...chosen, rest[i]]);
  };
  pick(0, []);
  return out;
}

const sumPoints = (guildId, team) => team.reduce((acc, id) => acc + db.getPoints(guildId, id), 0);

/**
 * Reparte a los jugadores.
 * mode 'aleatorio': al azar. 'equilibrado': la diferencia de nivel entre equipos lo más pequeña posible,
 * según la lista de niveles (si hay varias igual de buenas, elige una al azar). Con previous, intenta no repetir esos equipos.
 */
function makeTeams(ids, { mode = 'aleatorio', guildId, previous } = {}) {
  const prevKey = previous && teamsKey(previous);
  if (mode === 'equilibrado') {
    const list = skillList(guildId);
    const options = allSplits(ids)
      .filter((t) => !prevKey || teamsKey(t) !== prevKey || ids.length === 2)
      .map((t) => ({ t, diff: Math.abs(teamSkill(guildId, t[0], list) - teamSkill(guildId, t[1], list)) }));
    const best = Math.min(...options.map((o) => o.diff));
    const candidates = options.filter((o) => o.diff === best);
    const chosen = candidates[Math.floor(Math.random() * candidates.length)].t;
    return Math.random() < 0.5 ? chosen : [chosen[1], chosen[0]];
  }
  let teams;
  for (let tries = 0; tries < 20; tries++) {
    const s = shuffle(ids);
    teams = [s.slice(0, ids.length / 2), s.slice(ids.length / 2)];
    if (!prevKey || teamsKey(teams) !== prevKey) break; // en 2s no hay otra combinación posible
  }
  return teams;
}

module.exports = { makeTeams, sumPoints };
