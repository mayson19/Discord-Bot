// Apuestas con fichas en las partidas. Las fichas van aparte de los puntos de la tabla.
// Quien acierta recibe el doble de lo apostado; si la partida se cancela o se anula, se devuelve.
const db = require('./db');

const BET_MINUTES = 10; // las apuestas se cierran 10 minutos después de crear la partida (o al mover a las calls)
const MIN_BET = 10;
const DAILY = 200; // fichas gratis una vez al día con /fichas
const DAILY_EVERY = 20 * 60 * 60 * 1000;

const fmt = (n) => n.toLocaleString('es-ES');

/** Hasta cuándo se puede apostar en esta partida (ms) */
const closesAt = (game) => game.betsClosedAt ?? ((game.startedAt ?? game.createdAt) + BET_MINUTES * 60 * 1000);
const notStarted = (game) => Array.isArray(game.ready) && !game.startedAt;
const isOpen = (game) => game.status === 'abierta' && !notStarted(game) && db.getConfig(game.guildId).betsEnabled && Date.now() < closesAt(game);

/** Comprueba si alguien puede apostar. Devuelve un texto con el problema o null. */
function betProblem(game, userId) {
  if (!game || game.status !== 'abierta') return 'Esa partida ya está cerrada.';
  if (notStarted(game)) return 'Se puede apostar cuando todos los jugadores le den a Listo.';
  if (!db.getConfig(game.guildId).betsEnabled) return 'Las apuestas están desactivadas.';
  if (Date.now() >= closesAt(game)) return 'Las apuestas de esta partida ya están cerradas.';
  if (game.teams.flat().includes(userId)) return 'No puedes apostar en una partida en la que juegas 😏';
  if (game.bets?.[userId]) return `Ya has apostado **${fmt(game.bets[userId].amount)}** fichas al Team ${game.bets[userId].team + 1}.`;
  if (db.chips(game.guildId, userId).balance < MIN_BET) return `No te quedan fichas (mínimo ${MIN_BET}). Reclama las diarias con \`/fichas\`.`;
  return null;
}

/** Apuesta. Devuelve un texto con el problema o null. */
function placeBet(game, userId, team, amount) {
  const problem = betProblem(game, userId);
  if (problem) return problem;
  const { balance } = db.chips(game.guildId, userId);
  if (!Number.isInteger(amount) || amount < MIN_BET) return `La apuesta mínima es de **${MIN_BET}** fichas.`;
  if (amount > balance) return `Solo tienes **${fmt(balance)}** fichas.`;
  db.updateChips(game.guildId, userId, (c) => { c.balance -= amount; });
  db.updateGame(game.id, { bets: { ...(game.bets ?? {}), [userId]: { team, amount, at: Date.now() } } });
  return null;
}

/** Resumen por equipo: [{ people, total }, { people, total }] */
function totals(game) {
  const t = [{ people: 0, total: 0 }, { people: 0, total: 0 }];
  for (const b of Object.values(game.bets ?? {})) {
    t[b.team].people++;
    t[b.team].total += b.amount;
  }
  return t;
}

/** Texto para el mensaje de la partida. */
function betsField(game) {
  if (!db.getConfig(game.guildId).betsEnabled && !game.bets) return null;
  const [a, b] = totals(game);
  const side = (t) => (t.people ? `${t.people} ${t.people === 1 ? 'persona' : 'personas'} · **${fmt(t.total)}** 🪙` : '*nadie*');
  let state = '';
  if (game.status === 'abierta') {
    state = notStarted(game) ? '\n⏳ Se abren cuando todos le den a Listo' : isOpen(game)
      ? `\nAbiertas hasta <t:${Math.floor(closesAt(game) / 1000)}:t> · quien acierta se lleva **el doble**`
      : '\n🔒 Apuestas cerradas';
  }
  return { name: '🎰 Apuestas', value: `🔵 Team 1: ${side(a)}\n🔴 Team 2: ${side(b)}${state}` };
}

/** Deshace los pagos de una partida (por si se corrige el resultado o se anula). */
function undoPayouts(game) {
  for (const [id, p] of Object.entries(game.betPayouts ?? {})) {
    db.updateChips(game.guildId, id, (c) => {
      c.balance -= p.amount;
      if (p.kind === 'won') c.betsWon--;
      if (p.kind === 'lost') c.betsLost--;
    });
  }
}

/**
 * Reparte (o vuelve a repartir) las fichas según el estado de la partida.
 * Terminada: doble para quien acierta. Cancelada o anulada: se devuelve lo apostado.
 * Devuelve { winners: [[id, ganado]], losers: [[id, perdido]] }
 */
function settleBets(game) {
  game = db.getGame(game.id);
  if (!game?.bets || !Object.keys(game.bets).length) return { winners: [], losers: [] };
  undoPayouts(game);
  const payouts = {};
  const winners = [];
  const losers = [];
  const winnerIdx = game.status === 'terminada' ? (game.result[0] > game.result[1] ? 0 : 1) : null;
  for (const [id, bet] of Object.entries(game.bets)) {
    if (winnerIdx === null) payouts[id] = { amount: bet.amount, kind: 'refund' };
    else if (bet.team === winnerIdx) {
      payouts[id] = { amount: bet.amount * 2, kind: 'won' };
      winners.push([id, bet.amount]);
    } else {
      payouts[id] = { amount: 0, kind: 'lost' };
      losers.push([id, bet.amount]);
    }
    db.updateChips(game.guildId, id, (c) => {
      c.balance += payouts[id].amount;
      if (payouts[id].kind === 'won') c.betsWon++;
      if (payouts[id].kind === 'lost') c.betsLost++;
    });
  }
  db.updateGame(game.id, { betPayouts: payouts, betsClosedAt: game.betsClosedAt ?? Date.now() });
  return { winners, losers };
}

/** Cierra las apuestas (al mover a las calls). */
function closeBets(game) {
  if (game.status === 'abierta' && Date.now() < closesAt(game)) db.updateGame(game.id, { betsClosedAt: Date.now() });
}

/** Fichas diarias. Devuelve { ok, next } */
function claimDaily(guildId, userId) {
  const c = db.chips(guildId, userId);
  const next = c.lastDaily + DAILY_EVERY;
  if (Date.now() < next) return { ok: false, next };
  db.updateChips(guildId, userId, (x) => { x.balance += DAILY; x.lastDaily = Date.now(); });
  return { ok: true, next: Date.now() + DAILY_EVERY };
}

module.exports = { placeBet, betProblem, betsField, settleBets, closeBets, claimDaily, isOpen, totals, MIN_BET, DAILY, BET_MINUTES };
