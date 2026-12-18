// #🏆-salón-de-la-fama: MVP de la semana (cada domingo) y cierre de temporada (cada mes).
const { ChannelType, PermissionFlagsBits, EmbedBuilder } = require('discord.js');
const db = require('./db');
const { log } = require('./log');

const HALL_NAME = '🏆-salón-de-la-fama';
const WEEK = 7 * 24 * 60 * 60 * 1000;
const TZ = 'Europe/Madrid';
const WEEKLY_HOUR = 21; // domingo a las 21:00 (hora de España)
const MEDALS = ['🥇', '🥈', '🥉'];
const fmt = (n) => n.toLocaleString('es-ES');

/** Fecha y hora en España: { y, m, d, h, weekday (0 = domingo) } */
function madrid(date = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', weekday: 'short', hourCycle: 'h23',
  }).formatToParts(date).map((x) => [x.type, x.value]));
  return { y: p.year, m: p.month, d: p.day, h: Number(p.hour), weekday: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday) };
}
const monthKey = (date) => { const t = madrid(date); return `${t.y}-${t.m}`; };
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

// ------------------------------------------------------------ Canal

/** Crea (o reutiliza) el canal del salón de la fama: todos lo ven, solo escribe el bot. */
async function ensureHallChannel(guild) {
  const { hallChannel } = db.getConfig(guild.id);
  let channel = guild.channels.cache.get(hallChannel)
    ?? guild.channels.cache.find((c) => c.type === ChannelType.GuildText && /sal[oó]n-de-la-fama/.test(c.name));
  if (!channel) {
    channel = await guild.channels.create({
      name: HALL_NAME,
      type: ChannelType.GuildText,
      topic: 'MVP de la semana (cada domingo) y campeones de cada temporada (cada mes)',
      permissionOverwrites: [
        { id: guild.roles.everyone.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory], deny: [PermissionFlagsBits.SendMessages] },
        { id: guild.members.me.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks, PermissionFlagsBits.AttachFiles] },
      ],
      reason: 'Salón de la fama del bot',
    });
  }
  if (channel.id !== hallChannel) db.setConfig(guild.id, { hallChannel: channel.id });
  return channel;
}

async function announce(guild, payload) {
  const channel = guild.channels.cache.get(db.getConfig(guild.id).hallChannel) ?? await ensureHallChannel(guild).catch(() => null);
  await channel?.send(payload).catch((e) => console.error('[salón]', e.message));
}

// ------------------------------------------------------------ Roles especiales

/** Rol «⭐ MVP de la semana» / «👑 Campeón de temporada»: lo crea si no existe. */
async function ensureRole(guild, key, name, color) {
  const id = db.getConfig(guild.id)[key];
  if (id && guild.roles.cache.has(id)) return guild.roles.cache.get(id);
  const role = guild.roles.cache.find((r) => r.name === name)
    ?? await guild.roles.create({ name, color, hoist: true, reason: 'Rol automático del bot' });
  db.setConfig(guild.id, { [key]: role.id });
  return role;
}

/** Quita el rol a quien lo tenía y se lo da al nuevo. */
async function moveRole(guild, role, metaKey, userIds) {
  const before = db.getMeta(metaKey) ?? [];
  for (const id of before) if (!userIds.includes(id)) await guild.members.removeRole({ user: id, role }).catch(() => {});
  for (const id of userIds) await guild.members.addRole({ user: id, role }).catch((e) => console.error('[rol]', e.message));
  db.setMeta(metaKey, userIds);
}

// ------------------------------------------------------------ MVP de la semana

/** Puntos ganados por cada uno en los últimos 7 días (partidas + bonus de MVP). */
function weekPoints(guildId, now = Date.now()) {
  const pts = {};
  const wins = {};
  for (const g of db.games(guildId, (x) => x.status === 'terminada' && x.finishedAt >= now - WEEK)) {
    for (const [id, d] of Object.entries(g.pointChanges ?? {})) if (db.counts(g, id)) pts[id] = (pts[id] ?? 0) + d;
    for (const id of g.mvp ?? []) pts[id] = (pts[id] ?? 0) + (g.mvpBonus ?? 0);
    const w = g.result[0] > g.result[1] ? 0 : 1;
    for (const id of g.teams[w]) wins[id] = (wins[id] ?? 0) + 1;
  }
  return Object.entries(pts).map(([id, p]) => ({ id, points: p, wins: wins[id] ?? 0 }))
    .sort((a, b) => b.points - a.points || b.wins - a.wins);
}

async function awardWeekly(guild, key = new Date().toISOString().slice(0, 10)) {
  db.setMeta(`weeklyDone:${guild.id}`, key);
  const ranking = weekPoints(guild.id).filter((r) => r.points > 0);
  const role = await ensureRole(guild, 'weeklyRole', '⭐ MVP de la semana', 0xfacc15).catch(() => null);
  const winner = ranking[0];
  if (role) await moveRole(guild, role, `weeklyHolder:${guild.id}`, winner ? [winner.id] : []);
  if (!winner) return null;

  db.addWeekly(guild.id, { week: key, userId: winner.id, points: winner.points, at: Date.now() });
  const member = await guild.members.fetch(winner.id).catch(() => null);
  const embed = new EmbedBuilder()
    .setColor(0xfacc15)
    .setTitle('⭐ MVP DE LA SEMANA ⭐')
    .setDescription(`**${member?.displayName ?? 'Alguien'}** <@${winner.id}> ha sido el que más puntos ha ganado esta semana 🔥\n\n**+${fmt(winner.points)}** puntos · ${winner.wins} ${winner.wins === 1 ? 'victoria' : 'victorias'}${role ? `\nSe lleva el rol ${role} hasta el domingo que viene.` : ''}`)
    .addFields({ name: '📊 Top de la semana', value: ranking.slice(0, 5).map((r, i) => `${MEDALS[i] ?? `\`#${i + 1}\``} <@${r.id}> · **+${fmt(r.points)}**`).join('\n') })
    .setFooter({ text: 'Cada domingo a las 21:00 · cuentan los puntos ganados en los últimos 7 días' });
  if (member) embed.setThumbnail(member.displayAvatarURL({ size: 256 }));
  await announce(guild, { content: `<@${winner.id}>`, embeds: [embed] });
  log(guild, { title: '⭐ MVP de la semana', text: `<@${winner.id}> · +${fmt(winner.points)} pts`, type: 'ok' });
  return winner;
}

// ------------------------------------------------------------ Temporadas

/** Cierra la temporada actual: guarda el podio, lo anuncia y pone la tabla a cero. */
async function closeSeason(guild, by) {
  const season = db.getSeason(guild.id);
  const ranking = db.getRanking(guild.id);
  const stats = db.playerStats(guild.id);
  const games = db.countGames(guild.id);
  const podium = ranking.slice(0, 3).map(([id, points]) => ({ id, points, ...(stats[id] ?? { wins: 0, losses: 0 }) }));
  const number = season.number;

  if (!ranking.length && !games) {
    // Temporada vacía: no se anuncia nada, solo se cambia de mes
    db.updateSeason(guild.id, { month: monthKey() });
    return null;
  }
  await require('./backup').sendBackup(guild, `Copia antes de cerrar la temporada ${number}`);
  db.updateSeason(guild.id, {
    history: [...season.history, { number, startedAt: season.startedAt, endedAt: Date.now(), podium, games, players: ranking.length }],
    number: number + 1,
    startedAt: Date.now(),
    month: monthKey(),
  });
  db.resetAll(guild.id);

  const role = await ensureRole(guild, 'championRole', '👑 Campeón de temporada', 0xf59e0b).catch(() => null);
  if (role && podium[0]) await moveRole(guild, role, `championHolder:${guild.id}`, [podium[0].id]);
  await require('./top3').syncTop3(guild);

  const line = (p, i) => `${MEDALS[i]} <@${p.id}> · **${fmt(p.points)}** pts · ${p.wins}V ${p.losses}D`;
  const embed = new EmbedBuilder()
    .setColor(0xf59e0b)
    .setTitle(`🏁 FIN DE LA TEMPORADA ${number}`)
    .setDescription(`${podium[0] ? `👑 **<@${podium[0].id}> es el campeón de la temporada ${number}**${role ? ` y se lleva el rol ${role}` : ''}\n\n` : ''}${podium.map(line).join('\n')}`)
    .addFields(
      { name: '🎮 Partidas', value: fmt(games), inline: true },
      { name: '👥 Jugadores', value: fmt(ranking.length), inline: true },
    )
    .setFooter({ text: `Empieza la temporada ${number + 1}: todos a 0 puntos. ¡Suerte!` })
    .setTimestamp();
  await announce(guild, { content: podium.map((p) => `<@${p.id}>`).join(' '), embeds: [embed] });
  log(guild, { title: `🏁 Temporada ${number} cerrada`, text: `${by ? `A mano por ${by}` : 'Automática (cambio de mes)'}. Podio: ${podium.map((p) => `<@${p.id}>`).join(', ') || '—'}. Tabla a cero.`, type: 'warn' });
  return { number, podium };
}

// ------------------------------------------------------------ Reloj

/** Comprueba cada 10 minutos si toca MVP de la semana o cambio de temporada. */
function scheduleHall(guild) {
  const season = db.getSeason(guild.id);
  if (!season.month) db.updateSeason(guild.id, { month: monthKey() });

  const check = async () => {
    const t = madrid();
    const today = `${t.y}-${t.m}-${t.d}`;
    if (t.weekday === 0 && t.h >= WEEKLY_HOUR && db.getMeta(`weeklyDone:${guild.id}`) !== today) {
      await awardWeekly(guild, today).catch((e) => console.error('[mvp semana]', e));
    }
    if (db.getConfig(guild.id).seasonsAuto && db.getSeason(guild.id).month !== monthKey()) {
      await closeSeason(guild).catch((e) => console.error('[temporada]', e));
    }
  };
  setTimeout(check, 90 * 1000);
  setInterval(check, 10 * 60 * 1000);
}

/** Texto «enero 2027» de un mes. */
const monthName = (date = new Date()) => { const t = madrid(date); return `${MONTHS[Number(t.m) - 1]} ${t.y}`; };

/** Cuándo acaba la temporada actual (1 del mes que viene, 00:00 en España, aprox.) */
function seasonEndsAt() {
  const t = madrid();
  const y = Number(t.y);
  const m = Number(t.m); // 1..12
  return Date.UTC(m === 12 ? y + 1 : y, m === 12 ? 0 : m, 1) - 60 * 60 * 1000;
}

module.exports = { ensureHallChannel, scheduleHall, awardWeekly, closeSeason, weekPoints, madrid, monthKey, monthName, seasonEndsAt };
