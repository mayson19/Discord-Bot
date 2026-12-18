// Logros y medallas que se ven en /perfil. Cuentan todas las partidas, aunque se reinicie la tabla o cambie la temporada.
const db = require('./db');

/** Racha más larga de victorias (won = true) o de derrotas (won = false). */
function longest(history, won) {
  let best = 0;
  let run = 0;
  for (const h of [...history].reverse()) {
    run = h.won === won ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
}

const ACHIEVEMENTS = [
  { id: 'debut', emoji: '🎮', name: 'Debut', desc: 'Jugar tu primera partida', test: (s) => s.games >= 1 },
  { id: 'games10', emoji: '🎯', name: 'Habitual', desc: 'Jugar 10 partidas', test: (s) => s.games >= 10 },
  { id: 'games50', emoji: '🪖', name: 'Veterano', desc: 'Jugar 50 partidas', test: (s) => s.games >= 50 },
  { id: 'games100', emoji: '🏛️', name: 'Leyenda', desc: 'Jugar 100 partidas', test: (s) => s.games >= 100 },
  { id: 'wins10', emoji: '🏆', name: 'Ganador', desc: 'Ganar 10 partidas', test: (s) => s.wins >= 10 },
  { id: 'wins50', emoji: '💎', name: 'Máquina', desc: 'Ganar 50 partidas', test: (s) => s.wins >= 50 },
  { id: 'streak3', emoji: '🔥', name: 'En racha', desc: '3 victorias seguidas', test: (s) => s.bestStreak >= 3 },
  { id: 'streak5', emoji: '☄️', name: 'Imparable', desc: '5 victorias seguidas', test: (s) => s.bestStreak >= 5 },
  { id: 'streak10', emoji: '👹', name: 'Dios', desc: '10 victorias seguidas', test: (s) => s.bestStreak >= 10 },
  { id: 'follao3', emoji: '💀', name: 'Follao', desc: 'Perder 3 seguidas', test: (s) => s.worstStreak >= 3 },
  { id: 'paliza', emoji: '🧹', name: 'Paliza', desc: 'Ganar por 5 rondas o más', test: (s) => s.bigWin },
  { id: 'remontada', emoji: '😮‍💨', name: 'Por los pelos', desc: 'Ganar por 1 ronda', test: (s) => s.closeWin },
  { id: 'mvp1', emoji: '⭐', name: 'MVP', desc: 'Ser MVP de una partida', test: (s) => s.mvp >= 1 },
  { id: 'mvp10', emoji: '🌟', name: 'Estrella', desc: 'Ser MVP 10 veces', test: (s) => s.mvp >= 10 },
  { id: 'weekly', emoji: '📅', name: 'MVP semanal', desc: 'Ser MVP de la semana', test: (s) => s.weekly >= 1 },
  { id: 'champion', emoji: '👑', name: 'Campeón', desc: 'Ganar una temporada', test: (s) => s.champion >= 1 },
  { id: 'podium', emoji: '🥉', name: 'Podio', desc: 'Acabar una temporada en el top 3', test: (s) => s.podium >= 1 },
  { id: 'bets10', emoji: '🎰', name: 'Apostador', desc: 'Acertar 10 apuestas', test: (s) => s.betsWon >= 10 },
  { id: 'rich', emoji: '🤑', name: 'Forrado', desc: 'Tener 5.000 fichas', test: (s) => s.chips >= 5000 },
];

/** Datos de un jugador para calcular los logros. Con beforeGameId, como estaba antes de esa partida. */
function playerSummary(guildId, userId, beforeGameId = Infinity) {
  const history = db.playerHistoryAll(guildId, userId).filter((h) => h.game.id < beforeGameId);
  const wins = history.filter((h) => h.won);
  const diff = (h) => Math.abs(h.game.result[0] - h.game.result[1]);
  const seasons = db.getSeason(guildId).history;
  const chips = db.chips(guildId, userId);
  return {
    games: history.length,
    wins: wins.length,
    bestStreak: longest(history, true),
    worstStreak: longest(history, false),
    bigWin: wins.some((h) => diff(h) >= 5),
    closeWin: wins.some((h) => diff(h) === 1),
    mvp: history.filter((h) => h.game.mvp?.includes(userId)).length,
    weekly: db.getWeekly(guildId).filter((w) => w.userId === userId).length,
    champion: seasons.filter((s) => s.podium[0]?.id === userId).length,
    podium: seasons.filter((s) => s.podium.some((p) => p.id === userId)).length,
    betsWon: chips.betsWon,
    chips: chips.balance,
  };
}

/** Logros conseguidos: [{ id, emoji, name, desc }] */
function unlocked(guildId, userId, beforeGameId) {
  const s = playerSummary(guildId, userId, beforeGameId);
  return ACHIEVEMENTS.filter((a) => a.test(s));
}

/** Logros nuevos que da una partida. */
function newFromGame(guildId, userId, gameId) {
  const before = new Set(unlocked(guildId, userId, gameId).map((a) => a.id));
  return unlocked(guildId, userId).filter((a) => !before.has(a.id));
}

module.exports = { ACHIEVEMENTS, unlocked, newFromGame, playerSummary };
