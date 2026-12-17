const fs = require('node:fs');
const path = require('node:path');

// Base de datos sencilla en un archivo JSON (data/db.json).
// En un hosting, DATA_DIR debe apuntar a un disco persistente para no perder los puntos.
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const FILE = path.join(DATA_DIR, 'db.json');

let db = { nextGameId: 1, games: {}, points: {}, config: {}, top3: {} };

// Configuración por defecto de cada servidor (se cambia con /settings)
const DEFAULT_CONFIG = {
  staffRoles: [], // roles que pueden abrir /settings (además de quien tenga "Gestionar servidor")
  top3Role: null, // rol que se da automáticamente al top 3 del ranking
  playerRoles: [], // roles que pueden crear partidas (vacío = todo el mundo)
  managerRoles: [], // roles que pueden poner resultados/cancelar cualquier partida
  winPoints: 1000,
  lossPoints: 500,
  roundPoints: 50,
};
if (fs.existsSync(FILE)) db = { ...db, ...JSON.parse(fs.readFileSync(FILE, 'utf8')) };

function save() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, FILE); // escritura atómica: evita corromper el archivo si se apaga a mitad
}

module.exports = {
  createGame(data) {
    const id = db.nextGameId++;
    db.games[id] = { id, ...data };
    save();
    return db.games[id];
  },
  getGame: (id) => db.games[id] ?? null,
  /** Última partida abierta (sin resultado) de un servidor. */
  latestOpenGame: (guildId) =>
    Object.values(db.games).filter((g) => g.guildId === guildId && g.status === 'abierta').sort((a, b) => b.id - a.id)[0] ?? null,
  updateGame(id, changes) {
    Object.assign(db.games[id], changes);
    save();
    return db.games[id];
  },
  getPoints: (guildId, userId) => db.points[guildId]?.[userId] ?? 0,
  /** Suma (o resta, si es negativo) puntos a varios usuarios. changes = { userId: delta } */
  addPoints(guildId, changes) {
    const guildPoints = (db.points[guildId] ??= {});
    for (const [userId, delta] of Object.entries(changes)) guildPoints[userId] = (guildPoints[userId] ?? 0) + delta;
    save();
  },
  /** Pone los puntos de un usuario a un valor exacto. */
  setPoints(guildId, userId, value) {
    (db.points[guildId] ??= {})[userId] = value;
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
        const s = (stats[id] ??= { wins: 0, losses: 0 });
        if (i === winner) s.wins++; else s.losses++;
      }));
    }
    return stats;
  },
  countGames: (guildId) => Object.values(db.games).filter((g) => g.guildId === guildId && g.status === 'terminada').length,
  getTop3Holders: (guildId) => db.top3[guildId] ?? [],
  setTop3Holders(guildId, ids) {
    db.top3[guildId] = ids;
    save();
  },
  /** Devuelve [[userId, puntos], ...] ordenado de más a menos. */
  getRanking: (guildId) => Object.entries(db.points[guildId] ?? {}).sort((a, b) => b[1] - a[1]),
};
