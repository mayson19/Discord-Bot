// Lógica de resultados compartida entre /game y el panel /settings.
const db = require('./db');

/** Victorias seguidas de un jugador antes de una partida (0 si la última la perdió). */
function streakBefore(guildId, userId, gameId) {
  let n = 0;
  for (const h of db.playerHistory(guildId, userId, gameId)) {
    if (!h.won) break;
    n++;
  }
  return n;
}

/**
 * Calcula cuántos puntos gana/pierde cada jugador con el resultado r1-r2 (con la configuración actual).
 * Los ganadores que llegan a una racha de `streakFrom` victorias seguidas (o más) suman `streakBonus` extra.
 */
function computeChanges(game, r1, r2) {
  const diff = Math.abs(r1 - r2);
  const winnerIdx = r1 > r2 ? 0 : 1;
  const { winPoints, lossPoints, roundPoints, streakFrom, streakBonus } = db.getConfig(game.guildId);
  const changes = {};
  const streaks = {}; // userId -> racha con esta victoria (solo si da bonus)
  for (const id of game.teams[winnerIdx]) {
    const streak = streakBefore(game.guildId, id, game.id) + 1;
    const bonus = streakBonus > 0 && streak >= streakFrom ? streakBonus : 0;
    changes[id] = winPoints + roundPoints * diff + bonus;
    if (bonus) streaks[id] = streak;
  }
  for (const id of game.teams[1 - winnerIdx]) changes[id] = -(lossPoints + roundPoints * diff);
  return { changes, winnerIdx, diff, streaks };
}

/** Solo los jugadores para los que cuenta la partida (si alguien se reinició después, no se le tocan los puntos). */
const onlyCounted = (game, changes) => Object.fromEntries(Object.entries(changes).filter(([id]) => db.counts(game, id)));

/** Deshace los puntos que dio una partida. */
function revertPoints(game) {
  if (!game.pointChanges) return;
  const undo = Object.fromEntries(Object.entries(onlyCounted(game, game.pointChanges)).map(([id, d]) => [id, -d]));
  db.addPoints(game.guildId, undo);
}

/** Pone (o corrige) el resultado de una partida y reparte los puntos. */
function setResult(game, r1, r2) {
  revertPoints(game);
  const computed = computeChanges(game, r1, r2);
  // Nadie baja de 0: se guarda lo que se ha restado de verdad (así, si se anula o corrige, se devuelve justo eso)
  const changes = { ...computed.changes, ...db.addPoints(game.guildId, onlyCounted(game, computed.changes)) };
  const { winnerIdx, diff, streaks } = computed;
  db.updateGame(game.id, { status: 'terminada', result: [r1, r2], pointChanges: changes, streaks, finishedAt: game.finishedAt ?? Date.now() });
  const bets = require('./bets').settleBets(game); // fichas: doble para quien acertó
  return { changes, winnerIdx, diff, streaks, bets };
}

/** Anula una partida terminada: devuelve los puntos y no cuenta para las estadísticas. */
function voidGame(game) {
  revertPoints(game);
  require('./mvp').revertMvp(game);
  db.updateGame(game.id, { status: 'anulada', pointChanges: null });
  require('./bets').settleBets(game); // se devuelven las fichas apostadas
}

/**
 * Se juega a 5 rondas (5-0, 5-1, 5-2 o 5-3). Si se llega a 4-4, se gana por 2 de diferencia: 6-4, 7-5, 8-6, 9-7…
 * Devuelve el problema del resultado, o null si es válido.
 */
function scoreProblem(r1, r2) {
  if (r1 === r2) return 'No puede haber empate: un equipo tiene que ganar.';
  const w = Math.max(r1, r2);
  const l = Math.min(r1, r2);
  if ((w === 5 && l <= 3) || (w >= 6 && w - l === 2)) return null;
  return `**${r1} - ${r2}** no es un resultado válido. Se juega a **5** (5-0, 5-1, 5-2 o 5-3). Si llegáis a **4-4**, se gana por **2 de diferencia**: 6-4, 7-5, 8-6, 9-7…`;
}

/** Comprueba el texto de las rondas. Devuelve [r1, r2] o un mensaje de error. */
function parseResult(t1, t2) {
  const r1 = Number(String(t1).trim());
  const r2 = Number(String(t2).trim());
  if (![r1, r2].every((n) => Number.isInteger(n) && n >= 0 && n < 1000)) return 'Las rondas tienen que ser números enteros (0 o más).';
  return scoreProblem(r1, r2) ?? [r1, r2];
}

/** La partida está creada pero todavía faltan jugadores por darle a «Listo». (Las partidas de antes ya cuentan como empezadas.) */
const waitingReady = (game) => game?.status === 'abierta' && Array.isArray(game.ready) && !game.startedAt;
const NOT_STARTED = 'La partida todavía no ha empezado: falta que alguien de cada equipo le dé a **Listo**.';

/** Qué equipos tienen ya a alguien listo: [true/false, true/false]. */
const teamsReady = (game) => game.teams.map((t) => t.some((id) => game.ready?.includes(id)));

/**
 * Darle a «Listo». La partida empieza cuando hay alguien listo en cada equipo,
 * o al momento si le da quien la creó y es admin (aunque no juegue).
 * Devuelve { error } o { game, started }.
 */
function markReady(game, member) {
  if (!game || game.status !== 'abierta') return { error: 'Esa partida ya está cerrada.' };
  if (!waitingReady(game)) return { error: 'La partida ya ha empezado.' };
  const adminCreator = member.id === game.creatorId && require('./permissions').canOpenSettings(member, game.guildId);
  const team = game.teams.findIndex((t) => t.includes(member.id));
  if (!adminCreator && team < 0) return { error: 'Solo pueden darle a Listo los jugadores de la partida.' };
  if (!adminCreator && teamsReady(game)[team]) return { error: 'Tu equipo ya está listo. Falta el otro equipo.' };
  const ready = game.ready.includes(member.id) ? game.ready : [...game.ready, member.id];
  const started = adminCreator || teamsReady({ ...game, ready }).every(Boolean);
  db.updateGame(game.id, { ready, ...(started ? { startedAt: Date.now() } : {}) });
  return { game: db.getGame(game.id), started };
}

module.exports = { setResult, voidGame, parseResult, scoreProblem, streakBefore, waitingReady, markReady, teamsReady, NOT_STARTED };
