// Cálculos de estadísticas compartidos (perfil, mensajes privados...).

/** Rachas a partir del historial (de más reciente a más antigua). */
function streaks(history) {
  let current = 0;
  const kind = history[0]?.won;
  for (const h of history) {
    if (h.won !== kind) break;
    current++;
  }
  let best = 0;
  let run = 0;
  for (const h of [...history].reverse()) {
    run = h.won ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return { current, currentWon: kind, best };
}

/** "3 victorias seguidas", "1 derrota"... */
function streakText(s) {
  if (!s.current) return '—';
  const word = s.currentWon ? (s.current === 1 ? 'victoria' : 'victorias') : (s.current === 1 ? 'derrota' : 'derrotas');
  return `${s.current} ${word}${s.current > 1 ? ' seguidas' : ''}`;
}

module.exports = { streaks, streakText };
