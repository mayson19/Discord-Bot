// Manda por privado a cada jugador cómo le ha ido la partida.
const { EmbedBuilder } = require('discord.js');
const db = require('./db');
const { streaks, streakText } = require('./stats');
const { newFromGame } = require('./achievements');

const GIF = 'https://media.tenor.com/-sqxfT0_cTkAAAAM/ai-dog-ai-dog-dance.gif'; // al ganar
const LOSS_GIF = 'https://i.pinimg.com/originals/3c/a4/06/3ca40684a8138e980ddfca7fd87e78d2.gif'; // al perder
const MEDALS = ['🥇', '🥈', '🥉'];
const fmt = (n) => n.toLocaleString('es-ES');
const signed = (n) => (n >= 0 ? `+${fmt(n)}` : fmt(n));

/** Tabla del ranking (top 10) marcando al jugador; si está más abajo, se añade su fila. */
function table(ranking, userId) {
  const row = ([id, pts], i) => `${id === userId ? '👉 ' : ''}${MEDALS[i] ?? `\`#${i + 1}\``} <@${id}> · **${fmt(pts)}**`;
  const lines = ranking.slice(0, 10).map(row);
  const pos = ranking.findIndex(([id]) => id === userId);
  if (pos >= 10) lines.push('…', row(ranking[pos], pos));
  return lines.join('\n') || '—';
}

/**
 * @param guild servidor
 * @param game partida ya terminada
 * @param before { ranking, top3 } tal y como estaban antes del resultado
 * @returns número de jugadores a los que no se pudo escribir (MD cerrados)
 */
async function notifyPlayers(guild, game, before) {
  const ranking = db.getRanking(guild.id);
  const { top3Role } = db.getConfig(guild.id);
  const top3Now = db.getTop3Holders(guild.id);
  // En los MD las menciones de rol no se ven, así que va el nombre en texto
  const roleName = `**${guild.roles.cache.get(top3Role)?.name ?? 'TOP 3 🏆'}**`;
  const winnerIdx = game.result[0] > game.result[1] ? 0 : 1;
  let failed = 0;

  for (const id of game.teams.flat()) {
    const won = game.teams[winnerIdx].includes(id);
    const change = game.pointChanges?.[id] ?? 0;
    const now = db.getPoints(guild.id, id);
    const pos = ranking.findIndex(([u]) => u === id) + 1;
    const oldPos = before.ranking.findIndex(([u]) => u === id) + 1;
    const move = !oldPos ? '🆕' : pos < oldPos ? `🔼 subes ${oldPos - pos}` : pos > oldPos ? `🔽 bajas ${pos - oldPos}` : '➖ te mantienes';
    const s = streaks(db.playerHistory(guild.id, id));
    const bonus = game.streaks?.[id];
    const myTeam = game.teams[0].includes(id) ? 0 : 1;
    const score = `${game.result[myTeam]} - ${game.result[1 - myTeam]}`;

    const embed = new EmbedBuilder()
      .setColor(won ? 0x57f287 : 0xed4245)
      .setAuthor({ name: guild.name, iconURL: guild.iconURL() ?? undefined })
      .setTitle(won ? `🏆 ¡Victoria! ${score}` : `💀 Follao ${score}`)
      .setDescription(
        `Partida **#${game.id}** · ${game.format}s · Team ${myTeam + 1}\n` +
        (won ? `Has ganado **${signed(change)}** puntos 🤑` : `Has perdido **${fmt(Math.abs(change))}** puntos 📉`),
      )
      .addFields(
        { name: '💰 Puntos', value: `${fmt(now - change)} → **${fmt(now)}**`, inline: true },
        { name: '📊 Puesto', value: `**#${pos}** de ${ranking.length}\n${move}`, inline: true },
        { name: '🔥 Racha', value: `${streakText(s)}${bonus ? `\n*+${fmt(db.getConfig(guild.id).streakBonus)} de bonus por racha*` : ''}`, inline: true },
      );

    if (top3Role) {
      const had = before.top3.includes(id);
      const has = top3Now.includes(id);
      if (!had && has) embed.addFields({ name: '🎉 ¡Rol nuevo!', value: `Has entrado en el TOP 3 y te llevas el rol ${roleName} 🎉` });
      if (had && !has) embed.addFields({ name: '😢 Rol perdido', value: `Has salido del TOP 3 y pierdes el rol ${roleName}` });
    }

    const fresh = newFromGame(guild.id, id, game.id);
    if (fresh.length) {
      embed.addFields({ name: fresh.length === 1 ? '🏅 ¡Logro desbloqueado!' : '🏅 ¡Logros desbloqueados!', value: fresh.map((a) => `${a.emoji} **${a.name}** · *${a.desc}*`).join('\n') });
    }

    embed
      .addFields({ name: '📋 Tabla', value: table(ranking, id) })
      .setImage(won ? GIF : LOSS_GIF)
      .setFooter({ text: 'Usa /perfil en el servidor para ver todas tus estadísticas' });

    await guild.client.users
      .send(id, { embeds: [embed] })
      .catch(() => { failed++; });
  }
  return failed;
}

module.exports = { notifyPlayers, GIF, LOSS_GIF };
