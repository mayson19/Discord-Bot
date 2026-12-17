// Lógica de resultados compartida entre /game y el panel /settings.
const db = require('./db');

/** Calcula cuántos puntos gana/pierde cada jugador con el resultado r1-r2 (con la configuración actual). */
function computeChanges(game, r1, r2) {
  const diff = Math.abs(r1 - r2);
  const winnerIdx = r1 > r2 ? 0 : 1;
  const { winPoints, lossPoints, roundPoints } = db.getConfig(game.guildId);
  const changes = {};
  for (const id of game.teams[winnerIdx]) changes[id] = winPoints + roundPoints * diff;
  for (const id of game.teams[1 - winnerIdx]) changes[id] = -(lossPoints + roundPoints * diff);
  return { changes, winnerIdx, diff };
}

/** Deshace los puntos que dio una partida. */
function revertPoints(game) {
  if (!game.pointChanges) return;
  const undo = Object.fromEntries(Object.entries(game.pointChanges).map(([id, d]) => [id, -d]));
  db.addPoints(game.guildId, undo);
}

/** Pone (o corrige) el resultado de una partida y reparte los puntos. */
function setResult(game, r1, r2) {
  revertPoints(game);
  const { changes, winnerIdx, diff } = computeChanges(game, r1, r2);
  db.addPoints(game.guildId, changes);
  db.updateGame(game.id, { status: 'terminada', result: [r1, r2], pointChanges: changes, finishedAt: game.finishedAt ?? Date.now() });
  return { changes, winnerIdx, diff };
}

/** Anula una partida terminada: devuelve los puntos y no cuenta para las estadísticas. */
function voidGame(game) {
  revertPoints(game);
  db.updateGame(game.id, { status: 'anulada', pointChanges: null });
}

/** Comprueba el texto de las rondas. Devuelve [r1, r2] o un mensaje de error. */
function parseResult(t1, t2) {
  const r1 = Number(String(t1).trim());
  const r2 = Number(String(t2).trim());
  if (![r1, r2].every((n) => Number.isInteger(n) && n >= 0 && n < 1000)) return 'Las rondas tienen que ser números enteros (0 o más).';
  if (r1 === r2) return 'No puede haber empate: un equipo tiene que ganar.';
  return [r1, r2];
}

module.exports = { setResult, voidGame, parseResult };
