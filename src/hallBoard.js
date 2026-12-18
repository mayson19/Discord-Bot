// Clasificación en #🏆-salón-de-la-fama: la tabla normal (la misma que /leaderboard, con los premios) en un solo mensaje.
// Se actualiza sola cada vez que cambian los puntos: se edita el mismo mensaje, sin avisar a nadie.
const db = require('./db');

async function updateBoard(guild) {
  const hall = require('./hall');
  const { leaderboardMessage } = require('./commands/partidas/leaderboard');
  const channel = guild.channels.cache.get(db.getConfig(guild.id).hallChannel) ?? await hall.ensureHallChannel(guild).catch(() => null);
  if (!channel) return;
  const { embeds } = leaderboardMessage(guild);
  const payload = { content: '', embeds, components: [], allowedMentions: { parse: [] } };
  const key = `hallBoard:${guild.id}`;
  const saved = db.getMeta(key) ?? {};
  // Versión anterior: imagen + mensaje con el top 3. Se borran y se deja solo la tabla.
  for (const old of [saved.image, saved.tags]) {
    if (old) await channel.messages.fetch(old).then((m) => m.delete()).catch(() => {});
  }
  const current = saved.board && await channel.messages.fetch(saved.board).catch(() => null);
  if (current) {
    await current.edit(payload);
    if (saved.image || saved.tags) db.setMeta(key, { board: current.id });
    return;
  }
  const msg = await channel.send(payload);
  db.setMeta(key, { board: msg.id });
}

const running = new Map(); // guildId -> promesa en curso
const pending = new Map(); // guildId -> temporizador

/** Espera unos segundos para juntar varios cambios seguidos en una sola actualización. */
function scheduleBoard(guild, delay = 4000) {
  clearTimeout(pending.get(guild.id));
  pending.set(guild.id, setTimeout(() => {
    pending.delete(guild.id);
    const prev = running.get(guild.id) ?? Promise.resolve();
    const next = prev.then(() => updateBoard(guild)).catch((e) => console.error('[tabla salón]', e.message));
    running.set(guild.id, next);
  }, delay));
}

module.exports = { updateBoard, scheduleBoard };
