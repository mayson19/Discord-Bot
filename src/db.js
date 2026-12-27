const fs = require('node:fs');
const path = require('node:path');

// Base de datos sencilla en un archivo JSON (data/db.json).
// En un hosting, DATA_DIR debe apuntar a un disco persistente para no perder los puntos.
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const FILE = path.join(DATA_DIR, 'db.json');

const EMPTY = () => ({ nextGameId: 1, games: {}, points: {}, config: {}, top3: {}, queues: {}, zones: {}, resets: {}, chips: {}, seasons: {}, weekly: {}, meta: {}, nextTournamentId: 1, tournaments: {} });
let db = EMPTY();

// Configuración por defecto de cada servidor (se cambia con /settings)
const DEFAULT_CONFIG = {
  staffRoles: [], // roles que pueden abrir /settings (además de quien tenga "Gestionar servidor")
  top3Role: null, // rol que se da automáticamente al top 3 del ranking
  crownRole: null, // rol corona: el único que puede cambiar puntos (se elige solo al arrancar)
  top3Disabled: false, // true si alguien lo ha desactivado en /settings (si no, el bot crea el rol solo)
  playerRoles: [], // roles que pueden crear partidas (vacío = todo el mundo)
  managerRoles: [], // roles que pueden poner resultados/cancelar cualquier partida
  winPoints: 1000,
  lossPoints: 500,
  roundPoints: 50,
  streakFrom: 3, // a partir de cuántas victorias seguidas hay bonus
  streakBonus: 100, // puntos extra por victoria mientras dure la racha
  logChannel: null, // canal privado de registro (lo crea el bot)
  backupChannel: null, // canal privado de copias de seguridad (lo crea el bot)
  settingsChannel: null, // canal privado con el panel de /settings siempre abierto
  amongusChannel: null, // canal con el panel de muteo de Among Us
  callsChannel: null, // canal #crear-calls
  gamesChannel: null, // canal #crear-partida
  callRoles: null, // roles que pueden crear calls privadas (null = se busca o se crea el rol "Jefes")
  panels: {}, // id del mensaje fijo de cada panel: { settings, amongus, calls }
  welcomeChannel: null, // canal de bienvenidas (con imagen)
  welcomeEnabled: true,
  hallChannel: null, // #🏆-salón-de-la-fama: MVP de la semana y campeones de temporada
  weeklyRole: null, // rol «⭐ MVP de la semana»
  championRole: null, // rol «👑 Campeón de temporada»
  betsEnabled: true, // apuestas con fichas en las partidas
  mvpBonus: 100, // puntos extra para el MVP de cada partida (0 = sin bonus)
  seasonsAuto: true, // cerrar la temporada sola cada mes
  chivatoChannel: null, // #🕵️-chivato: quién se cambia la foto o el nombre (lo crea el bot)
  chivatoEnabled: true,
  castigoChannel: null, // call «⛓️ Castigo» (la crea el bot)
  tournamentsChannel: null, // #🏁-torneos: resultados de torneos aprobados (lo crea el bot)
  tournamentReviewChannel: null, // canal privado donde el staff aprueba los resultados de torneos
  skillTiers: [], // niveles para los equipos equilibrados, de mejor a peor: [[ids del nivel 1], [ids del nivel 2], …]
  skillValues: [], // lo que vale cada nivel (mismo orden que skillTiers)
  skillSeeded: false, // ya se rellenó la lista inicial con los nombres
  skillSeedVersion: 0, // versión de la lista inicial que se usó
  skillMissing: [], // nombres de la lista inicial que no se encontraron en el servidor
  prizes: ['5€', '3€', '2€'], // premio del 1º, 2º y 3º de la tabla (sale en la tabla de /leaderboard y del salón de la fama)
};
if (fs.existsSync(FILE)) db = { ...db, ...JSON.parse(fs.readFileSync(FILE, 'utf8')) };
for (const [k, v] of Object.entries(EMPTY())) db[k] ??= v;
// En la tabla no hay puntos negativos: quien tuviera menos de 0 se queda en 0
function noNegatives() {
  for (const guildPoints of Object.values(db.points)) {
    for (const [userId, p] of Object.entries(guildPoints)) if (p < 0) guildPoints[userId] = 0;
  }
}
noNegatives();

function save() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, FILE); // escritura atómica: evita corromper el archivo si se apaga a mitad
}

// --- Reinicios de estadísticas: las partidas terminadas antes del reinicio no cuentan para ese jugador
const START_CHIPS = 1000;
const resetAt = (guildId, userId) => Math.max(db.resets[guildId]?.all ?? 0, db.resets[guildId]?.users?.[userId] ?? 0);
const finishedAt = (g) => g.finishedAt ?? Date.now();
/** ¿Cuenta esta partida para las estadísticas (y los puntos) de este jugador? */
const counts = (g, userId) => finishedAt(g) >= resetAt(g.guildId, userId);

module.exports = {
  createGame(data) {
    const id = db.nextGameId++;
    db.games[id] = { id, ...data };
    save();
    return db.games[id];
  },
  getGame: (id) => db.games[id] ?? null,

  // --- Torneos de Fortnite (resultados que sube cada jugador y aprueba el staff)
  createTournament(data) {
    const id = db.nextTournamentId++;
    db.tournaments[id] = { id, ...data };
    save();
    return db.tournaments[id];
  },
  getTournament: (id) => db.tournaments[id] ?? null,
  updateTournament(id, changes) {
    Object.assign(db.tournaments[id], changes);
    save();
    return db.tournaments[id];
  },
  tournaments: (guildId, filter = () => true) => Object.values(db.tournaments).filter((t) => t.guildId === guildId && filter(t)),
  /** Última partida abierta (sin resultado) de un servidor. */
  openGames: (guildId) => Object.values(db.games).filter((g) => g.guildId === guildId && g.status === 'abierta'),
  latestOpenGame: (guildId) =>
    Object.values(db.games).filter((g) => g.guildId === guildId && g.status === 'abierta').sort((a, b) => b.id - a.id)[0] ?? null,
  updateGame(id, changes) {
    Object.assign(db.games[id], changes);
    save();
    return db.games[id];
  },
  getPoints: (guildId, userId) => db.points[guildId]?.[userId] ?? 0,
  /**
   * Suma (o resta, si es negativo) puntos a varios usuarios. changes = { userId: delta }
   * Nadie baja de 0. Devuelve lo que se ha sumado/restado de verdad a cada uno (p. ej. -200 si solo tenía 200).
   */
  addPoints(guildId, changes) {
    const guildPoints = (db.points[guildId] ??= {});
    const applied = {};
    for (const [userId, delta] of Object.entries(changes)) {
      const before = guildPoints[userId] ?? 0;
      guildPoints[userId] = Math.max(0, before + delta);
      applied[userId] = guildPoints[userId] - before;
    }
    save();
    return applied;
  },
  /** Pone los puntos de un usuario a un valor exacto (como mínimo 0). */
  setPoints(guildId, userId, value) {
    (db.points[guildId] ??= {})[userId] = Math.max(0, value);
    save();
  },
  removePlayer(guildId, userId) {
    if (db.points[guildId]) delete db.points[guildId][userId];
    save();
  },
  resetPoints(guildId) {
    db.points[guildId] = {};
    save();
  },
  /** Reinicia TODA la tabla: puntos y estadísticas de todos (el historial de partidas se guarda). */
  resetAll(guildId) {
    db.points[guildId] = {};
    db.resets[guildId] = { all: Date.now(), users: {} };
    save();
  },
  /** Reinicia puntos y estadísticas de varios jugadores. */
  resetPlayers(guildId, userIds) {
    const r = (db.resets[guildId] ??= { all: 0, users: {} });
    r.users ??= {};
    for (const id of userIds) {
      r.users[id] = Date.now();
      if (db.points[guildId]) delete db.points[guildId][id];
    }
    save();
  },
  counts,
  START_CHIPS,
  getConfig: (guildId) => ({ ...DEFAULT_CONFIG, ...db.config[guildId] }),
  setConfig(guildId, changes) {
    db.config[guildId] = { ...DEFAULT_CONFIG, ...db.config[guildId], ...changes };
    save();
  },
  /** Partidas con resultado (terminadas o anuladas), de más reciente a más antigua. */
  recentGames: (guildId, limit = 10) =>
    Object.values(db.games)
      .filter((g) => g.guildId === guildId && (g.status === 'terminada' || g.status === 'anulada'))
      .sort((a, b) => b.id - a.id)
      .slice(0, limit),
  /** Victorias y derrotas de cada jugador: { userId: { wins, losses } } */
  playerStats(guildId) {
    const stats = {};
    for (const g of Object.values(db.games)) {
      if (g.guildId !== guildId || g.status !== 'terminada') continue;
      const winner = g.result[0] > g.result[1] ? 0 : 1;
      g.teams.forEach((team, i) => team.forEach((id) => {
        if (!counts(g, id)) return;
        const s = (stats[id] ??= { wins: 0, losses: 0 });
        if (i === winner) s.wins++; else s.losses++;
      }));
    }
    return stats;
  },
  countGames: (guildId) => Object.values(db.games)
    .filter((g) => g.guildId === guildId && g.status === 'terminada' && finishedAt(g) >= (db.resets[guildId]?.all ?? 0)).length,
  /** Todas las partidas terminadas de un jugador, sin tener en cuenta reinicios ni temporadas (para logros y /vs). */
  playerHistoryAll(guildId, userId) {
    return Object.values(db.games)
      .filter((g) => g.guildId === guildId && g.status === 'terminada' && g.teams.flat().includes(userId))
      .sort((a, b) => b.id - a.id)
      .map((g) => {
        const team = g.teams[0].includes(userId) ? 0 : 1;
        return { game: g, team, won: (g.result[0] > g.result[1] ? 0 : 1) === team };
      });
  },
  /** Partidas de un servidor (con filtro opcional). */
  games: (guildId, filter = () => true) => Object.values(db.games).filter((g) => g.guildId === guildId && filter(g)),
  // --- Fichas (apuestas). Cada uno empieza con START_CHIPS.
  chips(guildId, userId) {
    return db.chips[guildId]?.[userId] ?? { balance: START_CHIPS, betsWon: 0, betsLost: 0, lastDaily: 0 };
  },
  updateChips(guildId, userId, fn) {
    const all = (db.chips[guildId] ??= {});
    const c = (all[userId] ??= { balance: START_CHIPS, betsWon: 0, betsLost: 0, lastDaily: 0 });
    fn(c);
    save();
    return c;
  },
  chipsRanking: (guildId) => Object.entries(db.chips[guildId] ?? {}).map(([id, c]) => [id, c.balance]).sort((a, b) => b[1] - a[1]),
  // --- Temporadas: { number, startedAt, month, history: [{ number, startedAt, endedAt, podium, games }] }
  getSeason(guildId) {
    return (db.seasons[guildId] ??= { number: 1, startedAt: Date.now(), month: null, history: [] });
  },
  updateSeason(guildId, changes) {
    Object.assign(module.exports.getSeason(guildId), changes);
    save();
  },
  // --- MVP de la semana: [{ week, userId, points, at }]
  getWeekly: (guildId) => (db.weekly[guildId] ??= []),
  addWeekly(guildId, entry) {
    module.exports.getWeekly(guildId).push(entry);
    save();
  },
  /**
   * Partidas terminadas de un jugador, de más reciente a más antigua: [{ game, won, team }].
   * Con beforeId, solo las anteriores a esa partida.
   */
  playerHistory(guildId, userId, beforeId = Infinity) {
    return Object.values(db.games)
      .filter((g) => g.guildId === guildId && g.status === 'terminada' && g.id < beforeId && g.teams.flat().includes(userId) && counts(g, userId))
      .sort((a, b) => b.id - a.id)
      .map((g) => {
        const team = g.teams[0].includes(userId) ? 0 : 1;
        return { game: g, team, won: (g.result[0] > g.result[1] ? 0 : 1) === team };
      });
  },
  // --- Colas (/cola)
  createQueue(data) {
    const id = String((db.meta.nextQueueId = (db.meta.nextQueueId ?? 0) + 1));
    db.queues[id] = { id, ...data };
    save();
    return db.queues[id];
  },
  getQueue: (id) => db.queues[id] ?? null,
  updateQueue(id, changes) {
    Object.assign(db.queues[id], changes);
    save();
    return db.queues[id];
  },
  // --- Copias de seguridad
  getMeta: (k) => db.meta[k],
  setMeta(k, v) {
    db.meta[k] = v;
    save();
  },
  /** Contenido completo de la base de datos (para la copia de seguridad). */
  // --- Categorías privadas (#crear-calls)
  createZone(data) {
    const id = String((db.meta.nextZoneId = (db.meta.nextZoneId ?? 0) + 1));
    db.zones[id] = { id, guests: [], readers: [], ...data };
    save();
    return db.zones[id];
  },
  getZone: (id) => db.zones[id] ?? null,
  zoneOf: (guildId, ownerId) => Object.values(db.zones).find((z) => z.guildId === guildId && z.ownerId === ownerId) ?? null,
  allZones: () => db.zones,
  updateZone(id, changes) {
    Object.assign(db.zones[id], changes);
    save();
    return db.zones[id];
  },
  deleteZone(id) {
    delete db.zones[id];
    save();
  },
  exportAll: () => JSON.stringify(db, null, 2),
  /** Sustituye toda la base de datos por una copia. */
  importAll(data) {
    if (!data || typeof data !== 'object' || !data.games || !data.points) throw new Error('El archivo no es una copia válida del bot.');
    db = { ...EMPTY(), ...data };
    noNegatives();
    save();
  },
  getTop3Holders: (guildId) => db.top3[guildId] ?? [],
  setTop3Holders(guildId, ids) {
    db.top3[guildId] = ids;
    save();
  },
  /** Devuelve [[userId, puntos], ...] ordenado de más a menos. */
  getRanking: (guildId) => Object.entries(db.points[guildId] ?? {}).sort((a, b) => b[1] - a[1]),
};
