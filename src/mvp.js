// Votación del MVP al acabar cada partida. Solo votan los jugadores y nadie puede votarse a sí mismo.
// Se cierra a los 10 minutos o cuando han votado todos. El más votado (o los empatados) se lleva el bonus.
const { EmbedBuilder, ActionRowBuilder, StringSelectMenuBuilder } = require('discord.js');
const db = require('./db');

const VOTE_MINUTES = 10;
const timers = new Map();
const fmt = (n) => n.toLocaleString('es-ES');

const onlyCounted = (game, changes) => Object.fromEntries(Object.entries(changes).filter(([id]) => db.counts(game, id)));

function tally(game) {
  const count = {};
  for (const target of Object.values(game.mvpVotes ?? {})) count[target] = (count[target] ?? 0) + 1;
  return count;
}

function voteMessage(guild, game) {
  const votes = game.mvpVotes ?? {};
  const players = game.teams.flat();
  const name = (id) => guild.members.cache.get(id)?.displayName ?? 'Jugador';
  const closed = Boolean(game.mvpClosed);
  const embed = new EmbedBuilder().setColor(0xfacc15);

  if (closed) {
    const winners = game.mvp ?? [];
    const count = tally(game);
    embed
      .setTitle(`⭐ MVP de la partida #${game.id}`)
      .setDescription(winners.length
        ? `${winners.map((id) => `<@${id}>`).join(' y ')} ${winners.length > 1 ? 'empatan como MVP' : 'es el MVP'} con **${count[winners[0]]}** ${count[winners[0]] === 1 ? 'voto' : 'votos'} 🎉${game.mvpBonus ? `\n**+${fmt(game.mvpBonus)}** puntos de bonus` : ''}`
        : 'Nadie ha votado, así que esta vez no hay MVP 🤷');
    return { embeds: [embed], components: [] };
  }

  const until = game.mvpOpenUntil;
  embed
    .setTitle(`⭐ ¿Quién ha sido el MVP de la partida #${game.id}?`)
    .setDescription(`Solo votan los jugadores de la partida y **no vale votarse a uno mismo**.\nSe puede cambiar el voto hasta que se cierre <t:${Math.floor(until / 1000)}:R>.`
      + `${db.getConfig(game.guildId).mvpBonus ? `\nEl MVP se lleva **+${fmt(db.getConfig(game.guildId).mvpBonus)}** puntos.` : ''}`)
    .addFields({ name: `🗳️ Votos (${Object.keys(votes).length}/${players.length})`, value: players.map((id) => `${votes[id] ? '✅' : '⏳'} <@${id}>`).join('\n') });
  const menu = new StringSelectMenuBuilder()
    .setCustomId(`game:mvp:${game.id}`)
    .setPlaceholder('⭐ Vota al MVP…')
    .addOptions(players.map((id) => ({ label: name(id).slice(0, 100), value: id, emoji: game.teams[0].includes(id) ? '🔵' : '🔴' })));
  return { embeds: [embed], components: [new ActionRowBuilder().addComponents(menu)], allowedMentions: { parse: [] } };
}

/** Publica la votación en el canal de la partida. */
async function startVote(channel, game) {
  await channel.guild.members.fetch({ user: game.teams.flat() }).catch(() => {});
  db.updateGame(game.id, { mvpVotes: {}, mvpOpenUntil: Date.now() + VOTE_MINUTES * 60 * 1000 });
  game = db.getGame(game.id);
  const msg = await channel.send(voteMessage(channel.guild, game));
  db.updateGame(game.id, { mvpMessage: { channelId: channel.id, messageId: msg.id } });
  schedule(channel.guild, game.id);
}

function schedule(guild, gameId) {
  clearTimeout(timers.get(gameId));
  const game = db.getGame(gameId);
  const wait = Math.max(0, game.mvpOpenUntil - Date.now());
  timers.set(gameId, setTimeout(() => closeVote(guild, gameId).catch((e) => console.error('[mvp]', e)), wait));
}

/** Cierra la votación, da el bonus y actualiza el mensaje. */
async function closeVote(guild, gameId) {
  clearTimeout(timers.get(gameId));
  timers.delete(gameId);
  const game = db.getGame(gameId);
  if (!game || game.mvpClosed) return;
  const count = tally(game);
  const max = Math.max(0, ...Object.values(count));
  const winners = max ? Object.keys(count).filter((id) => count[id] === max) : [];
  // Si la partida se anuló mientras se votaba, no hay bonus
  const bonus = game.status === 'terminada' && winners.length ? db.getConfig(guild.id).mvpBonus : 0;
  if (bonus) db.addPoints(guild.id, onlyCounted(game, Object.fromEntries(winners.map((id) => [id, bonus]))));
  db.updateGame(gameId, { mvpClosed: true, mvp: winners, mvpBonus: bonus });

  const { channelId, messageId } = game.mvpMessage ?? {};
  const channel = guild.channels.cache.get(channelId);
  await channel?.messages.edit(messageId, voteMessage(guild, db.getGame(gameId))).catch(() => {});
  if (bonus) await require('./top3').syncTop3(guild);
  if (winners.length) {
    require('./log').log(guild, { title: `⭐ MVP partida #${gameId}`, text: `${winners.map((id) => `<@${id}>`).join(', ')} (${max} votos)${bonus ? ` · +${bonus} pts` : ''}`, type: 'ok' });
  }
}

/** Voto (menú del mensaje). */
async function handleVote(interaction, gameId) {
  const game = db.getGame(gameId);
  const reply = (content) => interaction.reply({ content, flags: 64 });
  if (!game || game.mvpClosed) return reply('❌ Esta votación ya está cerrada.');
  const voter = interaction.user.id;
  const target = interaction.values[0];
  if (!game.teams.flat().includes(voter)) {
    await interaction.message.edit(voteMessage(interaction.guild, game)).catch(() => {}); // deja el menú limpio
    return reply('❌ Solo votan los jugadores de esta partida.');
  }
  if (target === voter) return reply('❌ No vale votarse a uno mismo 😏');
  const votes = { ...(game.mvpVotes ?? {}), [voter]: target };
  db.updateGame(game.id, { mvpVotes: votes });
  if (Object.keys(votes).length >= game.teams.flat().length) {
    await interaction.deferUpdate();
    await closeVote(interaction.guild, game.id);
    return;
  }
  await interaction.update(voteMessage(interaction.guild, db.getGame(game.id)));
}

/** Deshace el bonus del MVP (al anular una partida). */
function revertMvp(game) {
  if (!game.mvpBonus || !game.mvp?.length) return;
  db.addPoints(game.guildId, onlyCounted(game, Object.fromEntries(game.mvp.map((id) => [id, -game.mvpBonus]))));
  db.updateGame(game.id, { mvpBonus: 0 });
}

/** Al arrancar: vuelve a programar (o cierra) las votaciones que quedaron abiertas. */
function resumeVotes(guild) {
  for (const g of db.games(guild.id, (x) => x.mvpOpenUntil && !x.mvpClosed)) schedule(guild, g.id);
}

/** Veces que un jugador ha sido MVP de partida. */
const mvpCount = (guildId, userId) => db.games(guildId, (g) => g.status === 'terminada' && g.mvp?.includes(userId)).length;

module.exports = { startVote, closeVote, handleVote, revertMvp, resumeVotes, mvpCount, voteMessage };
