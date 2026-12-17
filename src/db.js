const fs = require('node:fs');
const path = require('node:path');

// Base de datos sencilla en un archivo JSON (data/db.json).
const DATA_DIR = path.join(__dirname, '..', 'data');
const FILE = path.join(DATA_DIR, 'db.json');

let db = { nextGameId: 1, games: {}, points: {} };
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
  /** Devuelve [[userId, puntos], ...] ordenado de más a menos. */
  getRanking: (guildId) => Object.entries(db.points[guildId] ?? {}).sort((a, b) => b[1] - a[1]),
};
