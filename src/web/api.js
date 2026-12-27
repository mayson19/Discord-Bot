// API del panel web. Todo pasa por aquí: lo que se ve (tabla, perfiles, partidas…) y lo que puede cambiar la corona.
const { EmbedBuilder, ChannelType, ActionRowBuilder, ButtonBuilder, ButtonStyle, AttachmentBuilder } = require('discord.js');
const db = require('../db');
const { isCrown, canOpenSettings, isJefe } = require('../permissions');
const { setResult, voidGame, scoreProblem, waitingReady, markReady, teamsReady, NOT_STARTED } = require('../games');
const { syncTop3 } = require('../top3');
const { log } = require('../log');
const { sendBackup } = require('../backup');
const { streaks } = require('../stats');
const { ACHIEVEMENTS, playerSummary } = require('../achievements');
const hall = require('../hall');
const bets = require('../bets');

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, message) => { throw new HttpError(status, message); };

// ------------------------------------------------------------ Nombres y fotos

const people = new Map(); // id -> { data, at }
const avatarOf = (user, member) => member?.displayAvatarURL?.({ size: 128, extension: 'png' }) ?? user?.displayAvatarURL?.({ size: 128, extension: 'png' }) ?? null;

async function who(guild, id) {
  const hit = people.get(id);
  if (hit && Date.now() - hit.at < 10 * 60 * 1000) return hit.data;
  const member = guild.members.cache.get(id) ?? await guild.members.fetch(id).catch(() => null);
  const user = member?.user ?? await guild.client.users.fetch(id).catch(() => null);
  const data = {
    id,
    name: member?.displayName ?? user?.globalName ?? user?.username ?? 'Ex-miembro',
    username: user?.username ?? null,
    avatar: avatarOf(user, member),
    inServer: Boolean(member),
    color: member?.displayHexColor && member.displayHexColor !== '#000000' ? member.displayHexColor : null,
  };
  people.set(id, { data, at: Date.now() });
  return data;
}
const whoMany = (guild, ids) => Promise.all([...new Set(ids)].map((id) => who(guild, id)));
const byId = (list) => Object.fromEntries(list.map((p) => [p.id, p]));

// ------------------------------------------------------------ Datos públicos (para miembros del servidor)

async function me(ctx) {
  const { guild, user, member } = ctx;
  const bot = guild.members.me;
  const base = {
    user: { id: user.id, name: user.globalName ?? user.username, username: user.username, avatar: user.avatar ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=128` : null },
    guild: { name: guild.name, icon: guild.iconURL({ size: 256, extension: 'png' }), members: guild.memberCount },
    bot: { name: bot?.displayName ?? guild.client.user.username, avatar: guild.client.user.displayAvatarURL({ size: 256, extension: 'png' }) },
  };
  if (!member) return { ...base, inServer: false };
  const ranking = db.getRanking(guild.id);
  const pos = ranking.findIndex(([id]) => id === user.id);
  return {
    ...base,
    inServer: true,
    member: { name: member.displayName, avatar: avatarOf(member.user, member), color: member.displayHexColor, roles: member.roles.cache.filter((r) => r.id !== guild.id).sort((a, b) => b.position - a.position).map((r) => ({ name: r.name, color: r.hexColor })).slice(0, 6) },
    isAdmin: isCrown(member, guild.id),
    isStaff: canOpenSettings(member, guild.id),
    isJefe: isJefe(member, guild.id),
    canCreate: require('../permissions').canCreateGame(member, guild.id),
    points: pos >= 0 ? ranking[pos][1] : 0,
    position: pos >= 0 ? pos + 1 : null,
    chips: db.chips(guild.id, user.id).balance,
  };
}

async function leaderboard({ guild }) {
  const ranking = db.getRanking(guild.id);
  const stats = db.playerStats(guild.id);
  const week = byId(hall.weekPoints(guild.id).map((w) => ({ id: w.id, ...w })));
  const peopleList = byId(await whoMany(guild, ranking.map(([id]) => id)));
  const rows = ranking.map(([id, points], i) => {
    const s = stats[id] ?? { wins: 0, losses: 0 };
    const st = streaks(db.playerHistory(guild.id, id));
    return { pos: i + 1, ...peopleList[id], points, wins: s.wins, losses: s.losses, week: week[id]?.points ?? 0, streak: st.currentWon ? st.current : -st.current };
  });
  const season = db.getSeason(guild.id);
  const lastWeekly = db.getWeekly(guild.id).at(-1);
  return {
    rows,
    games: db.countGames(guild.id),
    season: { number: season.number, startedAt: season.startedAt, endsAt: db.getConfig(guild.id).seasonsAuto ? hall.seasonEndsAt() : null },
    weekly: lastWeekly ? { ...(await who(guild, lastWeekly.userId)), points: lastWeekly.points, at: lastWeekly.at } : null,
    top3: db.getTop3Holders(guild.id),
    prizes: db.getConfig(guild.id).prizes ?? [],
  };
}

async function profile({ guild }, id) {
  if (!/^\d{1,25}$/.test(id)) fail(400, 'Jugador no válido.');
  const ranking = db.getRanking(guild.id);
  const pos = ranking.findIndex(([u]) => u === id);
  const history = db.playerHistory(guild.id, id);
  const wins = history.filter((h) => h.won).length;
  const sum = playerSummary(guild.id, id);
  const got = new Set(ACHIEVEMENTS.filter((a) => a.test(sum)).map((a) => a.id));
  const season = db.getSeason(guild.id);
  const st = streaks(history);
  const chips = db.chips(guild.id, id);
  return {
    player: await who(guild, id),
    points: pos >= 0 ? ranking[pos][1] : 0,
    position: pos >= 0 ? pos + 1 : null,
    players: ranking.length,
    wins,
    losses: history.length - wins,
    streak: { current: st.current, won: st.currentWon, best: st.best },
    mvp: sum.mvp,
    weekly: sum.weekly,
    chips: { balance: chips.balance, won: chips.betsWon, lost: chips.betsLost },
    titles: season.history.flatMap((s) => s.podium.map((p, i) => (p.id === id ? { season: s.number, place: i + 1 } : null)).filter(Boolean)),
    achievements: ACHIEVEMENTS.map(({ id: aid, emoji, name, desc }) => ({ id: aid, emoji, name, desc, unlocked: got.has(aid) })),
    last: history.slice(0, 8).map(({ game, team, won }) => ({
      id: game.id, format: game.format, won, at: game.finishedAt,
      score: team === 0 ? game.result : [game.result[1], game.result[0]], change: game.pointChanges?.[id] ?? null, mvp: game.mvp?.includes(id) ?? false,
    })),
  };
}

async function gameView(guild, g) {
  const names = byId(await whoMany(guild, g.teams.flat()));
  return {
    id: g.id, format: g.format, mode: g.mode, status: g.status, result: g.result ?? null, createdAt: g.createdAt, finishedAt: g.finishedAt ?? null,
    teams: g.teams.map((t) => t.map((id) => ({ ...names[id], change: g.pointChanges?.[id] ?? null }))),
    mvp: g.mvp ?? [], bets: bets.totals(g),
    voted: [0, 1].map((t) => Boolean(g.reports?.[t])),
    waiting: waitingReady(g), ready: Array.isArray(g.ready) ? g.ready : [], teamsReady: teamsReady(g), creatorId: g.creatorId,
    teamSkill: g.teamSkill ?? null, past: Boolean(g.past),
    unlisted: g.mode === 'equilibrado' && g.status === 'abierta' ? (g.unlisted ?? []).map((id) => names[id]?.name ?? 'alguien') : [],
    dispute: g.status === 'abierta' && g.dispute ? [0, 1].map((t) => (g.reports?.[t] ? { by: names[g.reports[t].by]?.name ?? null, r1: g.reports[t].r1, r2: g.reports[t].r2 } : null)) : null,
  };
}

// ------------------------------------------------------------ Tournament tracker

const tt = require('../tournaments');
const tView = (t, names) => ({
  id: t.id, type: tt.TYPES[t.type].name, mult: tt.TYPES[t.type].mult, placement: t.placement, name: t.name, points: t.points,
  status: t.status, createdAt: t.createdAt, reason: t.reason ?? null, image: Boolean(t.image),
  players: t.players.map((id) => names[id] ?? { id, name: 'Ex-miembro' }), by: names[t.by]?.name ?? null,
});

async function tournaments({ guild, user, member }) {
  const rows = tt.ranking(guild.id);
  const all = db.tournaments(guild.id).sort((a, b) => b.id - a.id);
  const canReview = canOpenSettings(member, guild.id);
  const recent = all.filter((t) => t.status === 'aprobado').slice(0, 30);
  const mine = all.filter((t) => t.players.includes(user.id) || t.by === user.id).slice(0, 20);
  const pending = canReview ? all.filter((t) => t.status === 'pendiente') : [];
  const names = byId(await whoMany(guild, [...rows.map((r) => r.id), ...[...recent, ...mine, ...pending].flatMap((t) => [t.by, ...t.players])]));
  return {
    tiers: tt.TIERS.map((t) => ({ mult: t.mult, types: t.types.map(([id, name]) => ({ id, name })) })),
    brackets: tt.BRACKETS.map(([upTo, points], i) => ({ label: tt.bracketLabel(i), upTo, points })),
    maxPlace: tt.MAX_PLACE,
    ranking: rows.map((r, i) => ({ pos: i + 1, ...names[r.id], points: r.points, results: r.results, best: r.best })),
    recent: recent.map((t) => tView(t, names)),
    mine: mine.map((t) => tView(t, names)),
    pending: pending.map((t) => tView(t, names)),
    canReview,
  };
}

/** Captura de un resultado: las aprobadas las ve cualquiera; las otras, sus jugadores y el staff. */
function tournamentPic({ guild, user, member }, id) {
  const t = db.getTournament(Number(id));
  if (!t || t.guildId !== guild.id || !t.image) fail(404, 'No encontrado.');
  if (t.status !== 'aprobado' && t.by !== user.id && !t.players.includes(user.id) && !canOpenSettings(member, guild.id)) fail(404, 'No encontrado.');
  const file = tt.picPath(t);
  if (!require('node:fs').existsSync(file)) fail(404, 'No encontrado.');
  return { file, type: tt.EXT[require('node:path').extname(file).slice(1)] };
}

async function games({ guild }, limit = 30) {
  const list = db.games(guild.id, (g) => g.status !== 'cancelada').sort((a, b) => b.id - a.id).slice(0, Math.min(limit, 100));
  return Promise.all(list.map((g) => gameView(guild, g)));
}

async function seasons({ guild }) {
  const s = db.getSeason(guild.id);
  const ids = s.history.flatMap((h) => h.podium.map((p) => p.id));
  const names = byId(await whoMany(guild, ids));
  return {
    number: s.number, startedAt: s.startedAt, endsAt: db.getConfig(guild.id).seasonsAuto ? hall.seasonEndsAt() : null,
    history: [...s.history].reverse().map((h) => ({ ...h, podium: h.podium.map((p) => ({ ...p, ...names[p.id] })) })),
    weekly: await Promise.all(db.getWeekly(guild.id).slice(-10).reverse().map(async (w) => ({ ...w, player: await who(guild, w.userId) }))),
  };
}

async function chipsRanking({ guild }) {
  const r = db.chipsRanking(guild.id).slice(0, 25);
  const names = byId(await whoMany(guild, r.map(([id]) => id)));
  return r.map(([id, balance], i) => ({ pos: i + 1, ...names[id], balance }));
}

// ------------------------------------------------------------ Panel de administración (solo la corona)

const CONFIG_FIELDS = {
  winPoints: ['int', 0, 1e6], lossPoints: ['int', 0, 1e6], roundPoints: ['int', 0, 1e6], streakFrom: ['int', 2, 100], streakBonus: ['int', 0, 1e6],
  mvpBonus: ['int', 0, 1e6], betsEnabled: ['bool'], welcomeEnabled: ['bool'], seasonsAuto: ['bool'], chivatoEnabled: ['bool'],
  staffRoles: ['roles'], playerRoles: ['roles'], managerRoles: ['roles'], callRoles: ['roles'], top3Role: ['role'], crownRole: ['role'],
  welcomeChannel: ['channel'], logChannel: ['channel'], backupChannel: ['channel'], gamesChannel: ['channel'], hallChannel: ['channel'],
};

function checkValue(guild, field, value) {
  const [type, min, max] = CONFIG_FIELDS[field] ?? fail(400, `No se puede cambiar «${field}».`);
  if (type === 'int') return Number.isInteger(value) && value >= min && value <= max ? value : fail(400, `«${field}» tiene que ser un número entre ${min} y ${max}.`);
  if (type === 'bool') return typeof value === 'boolean' ? value : fail(400, `«${field}» tiene que ser sí o no.`);
  if (type === 'roles') return Array.isArray(value) && value.every((id) => guild.roles.cache.has(id)) ? value : fail(400, 'Hay algún rol que no existe.');
  if (type === 'role') return value === null || guild.roles.cache.has(value) ? value : fail(400, 'Ese rol no existe.');
  if (type === 'channel') return value === null || guild.channels.cache.get(value)?.type === ChannelType.GuildText ? value : fail(400, 'Ese canal no existe.');
  return fail(400, 'Valor no válido.');
}

async function adminState({ guild }) {
  const c = db.getConfig(guild.id);
  const zones = Object.values(db.allZones()).filter((z) => z.guildId === guild.id);
  const open = db.openGames(guild.id).sort((a, b) => b.id - a.id);
  const owners = byId(await whoMany(guild, zones.map((z) => z.ownerId)));
  return {
    config: Object.fromEntries(Object.keys(CONFIG_FIELDS).map((k) => [k, c[k]])),
    roles: guild.roles.cache.filter((r) => r.id !== guild.id && !r.managed).sort((a, b) => b.position - a.position).map((r) => ({ id: r.id, name: r.name, color: r.hexColor })),
    channels: guild.channels.cache.filter((ch) => ch.type === ChannelType.GuildText).sort((a, b) => a.rawPosition - b.rawPosition).map((ch) => ({ id: ch.id, name: ch.name, parent: ch.parent?.name ?? null })),
    zones: zones.map((z) => ({ id: z.id, name: guild.channels.cache.get(z.categoryId)?.name ?? '(borrada)', owner: owners[z.ownerId], guests: z.guests.length, readers: z.readers.length })),
    open: await Promise.all(open.map((g) => gameView(guild, g))),
    activity: await readableActivity(guild),
    lastBackupAt: db.getMeta('lastBackupAt') ?? null,
    membersIntent: Boolean(guild.client.membersIntent),
    season: db.getSeason(guild.id).number,
    skill: {
      tiers: await Promise.all((c.skillTiers ?? []).map((t) => whoMany(guild, t))),
      values: require('../skill').skillList(guild.id).values,
      missing: c.skillMissing ?? [],
    },
  };
}

/** Quién está ahora en la call de quien mira (o en todas las calls si no está en ninguna). */
function voiceMembers({ guild, member }) {
  const { channel, members } = require('../voicePlayers').voicePlayers(guild, member);
  return { channel, members: members.map((m) => ({ id: m.id, name: m.displayName, username: m.user.username, avatar: avatarOf(m.user, m), points: db.getPoints(guild.id, m.id) })) };
}

/** El registro con los <@id>, <#id> y <@&id> cambiados por nombres. */
async function readableActivity(guild) {
  const list = db.getMeta(`activity:${guild.id}`) ?? [];
  const ids = [...new Set(list.flatMap((a) => [...`${a.title} ${a.text ?? ''}`.matchAll(/<@!?(\d+)>/g)].map((m) => m[1])))];
  const names = byId(await whoMany(guild, ids));
  const fix = (t) => t && t
    .replace(/<@!?(\d+)>/g, (_, id) => `@${names[id]?.name ?? 'alguien'}`)
    .replace(/<@&(\d+)>/g, (_, id) => `@${guild.roles.cache.get(id)?.name ?? 'rol'}`)
    .replace(/<#(\d+|\w+)>/g, (_, id) => `#${guild.channels.cache.get(id)?.name ?? 'canal'}`);
  return list.map((a) => ({ ...a, title: fix(a.title), text: fix(a.text) }));
}

/** Busca miembros por nombre (para los buscadores del panel). */
async function searchMembers({ guild }, q) {
  q = String(q ?? '').trim();
  let found = [];
  if (q.length >= 1) {
    const res = await guild.members.search({ query: q, limit: 15 }).catch(() => null);
    found = res ? [...res.values()] : guild.members.cache.filter((m) => m.displayName.toLowerCase().includes(q.toLowerCase())).first(15);
  }
  return found.filter((m) => !m.user.bot).map((m) => ({ id: m.id, name: m.displayName, username: m.user.username, avatar: avatarOf(m.user, m), points: db.getPoints(guild.id, m.id) }));
}

const ids = (v) => (Array.isArray(v) && v.every((x) => /^\d{1,25}$/.test(x)) ? v : fail(400, 'Lista de jugadores no válida.'));
const oneId = (v) => (/^\d{1,25}$/.test(String(v)) ? String(v) : fail(400, 'Jugador no válido.'));
const int = (v, min, max, what) => (Number.isInteger(v) && v >= min && v <= max ? v : fail(400, `${what} no válido.`));
const fmt = (n) => n.toLocaleString('es-ES');

/** Acciones del panel. Cada una devuelve { ok: 'mensaje' } */
// ------------------------------------------------------------ Acciones de cualquier miembro

/** Partida abierta en la que ya juega esta persona (para no tener varias a la vez). */
const openGameOf = (guildId, userId) => db.games(guildId, (g) => g.status === 'abierta' && g.teams.flat().includes(userId))[0] ?? null;

const MEMBER_ACTIONS = {
  /** Crear una partida: quien la crea tiene que jugarla. */
  async gameCreate(ctx, body) {
    if (!require('../permissions').canCreateGame(ctx.member, ctx.guild.id)) fail(403, 'No tienes un rol de los que pueden crear partidas.');
    const players = ids(body?.players);
    if (!players.includes(ctx.member.id)) fail(400, 'Tienes que estar tú en la partida.');
    for (const id of players) {
      const busy = openGameOf(ctx.guild.id, id);
      if (busy) fail(400, `${(await who(ctx.guild, id)).name} ya está en la partida #${busy.id}, que sigue abierta.`);
    }
    return ACTIONS.gameCreate(ctx, body);
  },

  /** Darle a «Listo»: la partida empieza cuando lo hacen todos los jugadores. */
  async gameReady({ guild, member }, { gameId }) {
    const g = db.getGame(gameId);
    if (!g || g.guildId !== guild.id) fail(404, 'Esa partida no existe.');
    const r = markReady(g, member);
    if (r.error) fail(400, r.error);
    const game = require('../commands/partidas/game');
    const msg = await game.gameMessage(guild, r.game);
    await msg?.edit(game.gamePayload(r.game)).catch(() => {});
    if (r.started) {
      const channel = guild.channels.cache.get(r.game.channelId);
      await channel?.send({ content: `🟢 **¡Empieza la partida #${g.id}!** ${r.game.teams.flat().map((u) => `<@${u}>`).join(' ')}`, allowedMentions: { users: r.game.teams.flat() } }).catch(() => {});
      return { ok: '¡Listos! La partida empieza.' };
    }
    return { ok: 'Listo. Falta que le dé alguien del otro equipo.' };
  },

  /** Subir un resultado de torneo (queda pendiente hasta que lo apruebe el staff). */
  async tournamentSubmit({ guild, member }, { type, placement, name, teammates, players, image }) {
    const staff = canOpenSettings(member, guild.id);
    const mates = ids(teammates ?? []).filter((id) => id !== member.id);
    const forPlayers = staff && Array.isArray(players) ? ids(players) : null;
    if (staff && forPlayers && !forPlayers.length) fail(400, 'Elige al menos un jugador.');
    if (!staff && (!image || typeof image.data !== 'string')) fail(400, 'Falta la captura del resultado.');
    const buf = image && typeof image.data === 'string' ? Buffer.from(image.data, 'base64') : null;
    try {
      const t = await tt.submit(guild, { by: member.id, teammates: mates, players: forPlayers, type, placement: Number(placement), name, image: buf, staff: staff ? member : null });
      if (staff) return { ok: `Resultado #${t.id} añadido y aprobado: +${fmt(t.points)}.` };
      log(guild, { title: `🏁 Resultado de torneo subido · #${t.id}`, text: `${tt.TYPES[t.type].name} · Top ${fmt(t.placement)} · ${t.players.map((p) => `<@${p}>`).join(' ')} · +${fmt(t.points)} si se aprueba`, user: member });
      return { ok: `Resultado #${t.id} enviado: +${fmt(t.points)} puntos cuando lo apruebe el staff.` };
    } catch (e) {
      if (e.user) fail(400, e.message.replace(/\*\*/g, ''));
      throw e;
    }
  },

  /** Aprobar o rechazar un resultado de torneo (solo staff). */
  async tournamentReview({ guild, member }, { id, approve, reason }) {
    if (!canOpenSettings(member, guild.id)) fail(403, 'Solo el staff puede revisar resultados.');
    try {
      const t = await tt.review(guild, id, member, Boolean(approve), reason);
      return { ok: approve ? `Resultado #${t.id} aprobado: +${fmt(t.points)}.` : `Resultado #${t.id} rechazado.` };
    } catch (e) {
      if (e.user) fail(400, e.message);
      throw e;
    }
  },

  /** Votar el resultado: uno de cada equipo. Si coinciden se pone solo; si no, lo decide la corona. */
  async gameReport({ guild, member }, { gameId, r1, r2 }) {
    const g = db.getGame(gameId);
    if (!g || g.guildId !== guild.id) fail(404, 'Esa partida no existe.');
    if (g.status !== 'abierta') fail(400, 'Esa partida ya está cerrada.');
    const team = g.teams.findIndex((t) => t.includes(member.id));
    if (team < 0) fail(403, 'Solo pueden votar los jugadores de la partida.');
    if (waitingReady(g)) fail(400, NOT_STARTED.replace(/\*\*/g, ''));
    if (g.dispute) fail(400, 'Esta partida está en disputa: el resultado lo pone un admin.');
    r1 = int(r1, 0, 999, 'Resultado'); r2 = int(r2, 0, 999, 'Resultado');
    const bad = scoreProblem(r1, r2);
    if (bad) fail(400, bad.replace(/\*\*/g, ''));
    const reports = { ...(g.reports ?? {}) };
    if (reports[team]) fail(400, `Tu equipo ya votó (${reports[team].r1} - ${reports[team].r2}). Falta el otro equipo.`);
    reports[team] = { by: member.id, r1, r2, at: Date.now() };
    const other = reports[1 - team];
    if (!other) {
      db.updateGame(g.id, { reports });
      log(guild, { title: `🗳️ Resultado votado · partida #${g.id}`, text: `Equipo ${team + 1} dice **${r1} - ${r2}**. Falta el equipo ${2 - team}.`, user: member });
      return { ok: 'Voto guardado. Falta que vote alguien del otro equipo.' };
    }
    if (other.r1 === r1 && other.r2 === r2) {
      db.updateGame(g.id, { reports });
      const channel = guild.channels.cache.get(g.channelId) ?? guild.channels.cache.get(db.getConfig(guild.id).gamesChannel);
      await require('../commands/partidas/game').finishGame(guild, channel, db.getGame(g.id), [r1, r2], member);
      return { ok: `Los dos equipos coinciden: ${r1} - ${r2}. Resultado publicado en Discord.` };
    }
    db.updateGame(g.id, { reports, dispute: true });
    const t1 = reports[0], t2 = reports[1];
    log(guild, {
      title: `⚠️ Resultado en disputa · partida #${g.id}`,
      text: `Equipo 1 (<@${t1.by}>) dice **${t1.r1} - ${t1.r2}**\nEquipo 2 (<@${t2.by}>) dice **${t2.r1} - ${t2.r2}**\nLa corona tiene que poner el resultado a mano en la web.`,
      user: member, type: 'danger',
    });
    return { ok: 'No coincide con lo que votó el otro equipo. La partida queda en disputa y un admin pondrá el resultado.' };
  },
};

const ACTIONS = {
  /** Lista de niveles para los equipos equilibrados, de mejor a peor. */
  async skillTiers({ guild, member }, { tiers, values }) {
    const clean = require('../skill').cleanTiers(tiers, values) ?? fail(400, 'Lista de niveles no válida.');
    db.setConfig(guild.id, { skillTiers: clean.tiers, skillValues: clean.values, skillSeeded: true, skillMissing: [] });
    const names = await Promise.all(clean.tiers.map((t) => whoMany(guild, t)));
    log(guild, { title: '⚖️ Niveles cambiados (web)', text: names.map((t, i) => `**${i + 1}.** ${t.map((p) => p.name).join(' / ')} · ${clean.values[i]}`).join('\n') || '—', user: member });
    return { ok: 'Niveles guardados. Los equipos equilibrados ya usan esta lista.' };
  },
  async points({ guild, member }, { userId, value, delta }) {
    userId = oneId(userId);
    const before = db.getPoints(guild.id, userId);
    const next = delta !== undefined ? before + int(delta, -1e9, 1e9, 'Número') : int(value, -1e9, 1e9, 'Número');
    db.setPoints(guild.id, userId, next);
    log(guild, { title: '✏️ Puntos cambiados desde la web', text: `<@${userId}>: ${fmt(before)} → **${fmt(next)}**`, user: member, type: 'warn' });
    const warn = await syncTop3(guild);
    return { ok: `Puntos cambiados a ${fmt(next)}.`, warn };
  },
  async removePlayer({ guild, member }, { userId }) {
    userId = oneId(userId);
    log(guild, { title: '🗑️ Jugador quitado de la tabla (web)', text: `<@${userId}> (tenía ${fmt(db.getPoints(guild.id, userId))} pts)`, user: member, type: 'warn' });
    db.removePlayer(guild.id, userId);
    return { ok: 'Quitado de la tabla.', warn: await syncTop3(guild) };
  },
  async resetPlayers({ guild, member }, { userIds }) {
    userIds = ids(userIds);
    if (!userIds.length) fail(400, 'Elige a alguien.');
    await sendBackup(guild, `Copia antes de reiniciar a ${userIds.length} jugador(es) (web)`);
    db.resetPlayers(guild.id, userIds);
    log(guild, { title: '🔄 Jugadores reiniciados (web)', text: userIds.map((id) => `<@${id}>`).join(' '), user: member, type: 'danger' });
    return { ok: `${userIds.length} reiniciado(s).`, warn: await syncTop3(guild) };
  },
  async resetAll({ guild, member }) {
    await sendBackup(guild, 'Copia antes de reiniciar toda la tabla (web)');
    db.resetAll(guild.id);
    log(guild, { title: '🔄 Tabla reiniciada entera (web)', user: member, type: 'danger' });
    return { ok: 'Tabla reiniciada: todos a 0.', warn: await syncTop3(guild) };
  },
  async config({ guild, member }, { changes }) {
    if (!changes || typeof changes !== 'object') fail(400, 'Nada que cambiar.');
    const clean = Object.fromEntries(Object.entries(changes).map(([k, v]) => [k, checkValue(guild, k, v)]));
    if ('crownRole' in clean && member.id !== guild.ownerId) fail(403, 'Solo el dueño del servidor puede cambiar el rol de la corona desde la web.');
    const old = db.getConfig(guild.id);
    db.setConfig(guild.id, clean);
    if ('seasonsAuto' in clean && clean.seasonsAuto && !old.seasonsAuto) db.updateSeason(guild.id, { month: hall.monthKey() });
    log(guild, { title: '⚙️ Ajustes cambiados desde la web', text: Object.entries(clean).map(([k, v]) => `**${k}**: ${Array.isArray(v) ? v.map((r) => `<@&${r}>`).join(' ') || '—' : v}`).join('\n'), user: member });
    let warn = null;
    if ('top3Role' in clean && clean.top3Role !== old.top3Role) {
      db.setConfig(guild.id, { top3Disabled: !clean.top3Role });
      warn = await syncTop3(guild, old.top3Role);
    }
    if (['staffRoles', 'callRoles'].some((k) => k in clean)) {
      await require('../staffChannels').ensureStaffChannels(guild).catch(() => {});
      await require('../panels').ensurePanels(guild).catch(() => {});
    }
    return { ok: 'Ajustes guardados.', warn };
  },
  async gameResult({ guild, member }, { gameId, r1, r2 }) {
    const g = db.getGame(gameId) ?? fail(404, 'Esa partida no existe.');
    if (g.guildId !== guild.id) fail(404, 'Esa partida no existe.');
    r1 = int(r1, 0, 999, 'Resultado'); r2 = int(r2, 0, 999, 'Resultado');
    const bad = scoreProblem(r1, r2);
    if (bad) fail(400, bad.replace(/\*\*/g, ''));
    if (g.status === 'abierta') {
      if (g.dispute) log(guild, { title: `⚖️ Disputa resuelta · partida #${g.id}`, text: `Resultado puesto a mano: **${r1} - ${r2}**`, user: member, type: 'ok' });
      db.updateGame(g.id, { dispute: false, reports: {} });
      const channel = guild.channels.cache.get(g.channelId) ?? guild.channels.cache.get(db.getConfig(guild.id).gamesChannel);
      await require('../commands/partidas/game').finishGame(guild, channel, g, [r1, r2], member);
      return { ok: `Resultado puesto: ${r1} - ${r2}. Publicado en Discord.` };
    }
    if (g.status === 'cancelada') fail(400, 'Esa partida está cancelada.');
    const before = g.status === 'anulada' ? 'anulada' : `${g.result[0]} - ${g.result[1]}`;
    setResult(g, r1, r2);
    log(guild, { title: `✏️ Resultado corregido (web) · partida #${g.id}`, text: `${before} → **${r1} - ${r2}**`, user: member, type: 'warn' });
    return { ok: `Partida #${g.id} corregida a ${r1} - ${r2}.`, warn: await syncTop3(guild) };
  },
  /** Añadir a mano una partida que ya se jugó: equipos elegidos por el admin, resultado y cuándo fue. */
  async gamePast({ guild, member }, { teams, r1, r2, playedAt }) {
    if (!Array.isArray(teams) || teams.length !== 2) fail(400, 'Faltan los dos equipos.');
    const [t1, t2] = teams.map((t) => ids(t));
    if (!t1.length || !t2.length) fail(400, 'Cada equipo necesita al menos un jugador.');
    if (t1.length !== t2.length) fail(400, `Los equipos tienen que ser del mismo tamaño (ahora ${t1.length} contra ${t2.length}).`);
    if (t1.length > 5) fail(400, 'Como mucho 5 por equipo.');
    if (new Set([...t1, ...t2]).size !== t1.length * 2) fail(400, 'Hay un jugador repetido.');
    r1 = int(r1, 0, 999, 'Resultado'); r2 = int(r2, 0, 999, 'Resultado');
    const bad = scoreProblem(r1, r2);
    if (bad) fail(400, bad.replace(/\*\*/g, ''));
    const now = Date.now();
    const at = playedAt == null || playedAt === '' ? now : Number(playedAt);
    if (!Number.isFinite(at) || at > now + 60e3) fail(400, 'La fecha no puede ser en el futuro.');
    if (at < now - 90 * 864e5) fail(400, 'Solo se pueden añadir partidas de los últimos 90 días.');
    const g = db.createGame({
      guildId: guild.id, channelId: db.getConfig(guild.id).gamesChannel ?? null, creatorId: member.id,
      format: t1.length * 2, teams: [t1, t2], mode: 'aleatorio', past: true, status: 'abierta',
      createdAt: at, startedAt: at, finishedAt: at,
    });
    const { changes, winnerIdx } = setResult(g, r1, r2);
    const names = byId(await whoMany(guild, [...t1, ...t2]));
    const sign = (n) => (n >= 0 ? `+${fmt(n)}` : `-${fmt(-n)}`);
    const line = (t) => t.map((id) => `<@${id}> ${sign(changes[id] ?? 0)}`).join(', ');
    log(guild, {
      title: `📝 Partida ya jugada añadida (web) · #${g.id} · ${r1} - ${r2}`,
      text: `**Ganadores:** ${line(teams[winnerIdx])}\n**Perdedores:** ${line(teams[1 - winnerIdx])}\nJugada: <t:${Math.floor(at / 1000)}:f>`,
      user: member, type: 'warn',
    });
    const nameList = (t) => t.map((id) => `${names[id]?.name ?? 'alguien'} ${sign(changes[id] ?? 0)}`).join(', ');
    return { ok: `Partida #${g.id} añadida (${r1} - ${r2}). Ganan: ${nameList([t1, t2][winnerIdx])}. Pierden: ${nameList([t1, t2][1 - winnerIdx])}.`, warn: await syncTop3(guild) };
  },
  async gameVoid({ guild, member }, { gameId }) {
    const g = db.getGame(gameId);
    if (!g || g.guildId !== guild.id || g.status !== 'terminada') fail(400, 'Solo se pueden anular partidas terminadas.');
    voidGame(g);
    log(guild, { title: `🚫 Partida #${g.id} anulada (web)`, user: member, type: 'danger' });
    return { ok: `Partida #${g.id} anulada. Puntos y fichas devueltos.`, warn: await syncTop3(guild) };
  },
  async gameCancel({ guild, member }, { gameId }) {
    const g = db.getGame(gameId);
    if (!g || g.guildId !== guild.id || g.status !== 'abierta') fail(400, 'Esa partida no está abierta.');
    db.updateGame(g.id, { status: 'cancelada' });
    bets.settleBets(g);
    require('../commands/partidas/move').cleanupTeamChannels(guild, g.id).catch(() => {});
    log(guild, { title: `🗑️ Partida #${g.id} cancelada (web)`, user: member, type: 'warn' });
    return { ok: `Partida #${g.id} cancelada.` };
  },
  async gameCreate({ guild, member }, { format, mode, players }) {
    format = int(format, 2, 10, 'Formato');
    if (format % 2) fail(400, 'Formato no válido.');
    players = ids(players);
    if (new Set(players).size !== format || players.length !== format) fail(400, `Para un ${format}s hacen falta ${format} jugadores distintos.`);
    mode = mode === 'equilibrado' ? 'equilibrado' : 'aleatorio';
    const channel = guild.channels.cache.get(db.getConfig(guild.id).gamesChannel) ?? fail(400, 'No encuentro #crear-partida.');
    const { makeTeams } = require('../teams');
    const { newGame } = require('../commands/partidas/game');
    const { game, payload } = newGame({ guildId: guild.id, channelId: channel.id }, { creatorId: member.id, format, mode, teams: makeTeams(players, { mode, guildId: guild.id }) });
    await channel.send({ content: `🎮 Partida creada desde la web por <@${member.id}>: ${players.map((id) => `<@${id}>`).join(' ')}`, ...payload });
    return { ok: `Partida #${game.id} creada y publicada en #${channel.name}.` };
  },
  async chips({ guild, member }, { userId, value }) {
    userId = oneId(userId);
    value = int(value, 0, 1e9, 'Número');
    db.updateChips(guild.id, userId, (c) => { c.balance = value; });
    log(guild, { title: '🪙 Fichas cambiadas (web)', text: `<@${userId}> → ${fmt(value)}`, user: member, type: 'warn' });
    return { ok: `Fichas cambiadas a ${fmt(value)}.` };
  },
  async seasonClose({ guild, member }) {
    const r = await hall.closeSeason(guild, member.displayName);
    return { ok: r ? `Temporada ${r.number} cerrada. Empieza la ${r.number + 1}.` : 'La temporada estaba vacía.' };
  },
  async weeklyAward({ guild }) {
    const w = await hall.awardWeekly(guild);
    return w ? { ok: `MVP de la semana: ${(await who(guild, w.id)).name} (+${fmt(w.points)}).` } : { ok: 'Nadie ha ganado puntos estos 7 días.' };
  },
  async top3Sync({ guild }) {
    const warn = await syncTop3(guild);
    return { ok: 'Rol TOP 3 repartido.', warn };
  },
  async backupSend({ guild, member }) {
    const err = await sendBackup(guild, `Copia manual desde la web (por ${member.displayName})`);
    return err ? fail(500, err) : { ok: 'Copia enviada al canal de copias.' };
  },
  async restore({ guild, member }, { data }) {
    await sendBackup(guild, 'Copia antes de restaurar (web)');
    const keep = ['logChannel', 'backupChannel', 'settingsChannel', 'amongusChannel', 'callsChannel', 'gamesChannel', 'panels', 'hallChannel', 'welcomeChannel', 'weeklyRole', 'championRole'];
    const c = db.getConfig(guild.id);
    const kept = Object.fromEntries(keep.map((k) => [k, c[k]]));
    const zones = { ...db.allZones() };
    const nextZoneId = db.getMeta('nextZoneId');
    const board = db.getMeta(`hallBoard:${guild.id}`); // mensajes de la tabla del salón de la fama (para no repetirlos)
    try {
      db.importAll({ ...data, zones });
    } catch (e) {
      fail(400, e.message);
    }
    if (nextZoneId) db.setMeta('nextZoneId', nextZoneId);
    if (board) db.setMeta(`hallBoard:${guild.id}`, board);
    db.setConfig(guild.id, kept);
    log(guild, { title: '♻️ Copia restaurada desde la web', user: member, type: 'danger' });
    return { ok: 'Copia restaurada.', warn: await syncTop3(guild) };
  },
  async announce({ guild, member }, body) {
    const { channelId, title, text, color, mention, roleId, image, thumb, author, fields, button, reactions, images } = body ?? {};
    const channel = guild.channels.cache.get(channelId);
    if (!channel || channel.type !== ChannelType.GuildText) fail(400, 'Elige un canal de texto.');
    const str = (v, max) => String(v ?? '').trim().slice(0, max);
    const t = str(title, 256);
    const x = str(text, 4000);
    const https = (v, what) => {
      const u = str(v, 1000);
      if (!u) return null;
      let url;
      try { url = new URL(u); } catch { fail(400, `${what}: el enlace no es válido.`); }
      if (url.protocol !== 'https:') fail(400, `${what}: tiene que empezar por https://`);
      return url.href;
    };
    const hex = /^#[0-9a-f]{6}$/i.test(color ?? '') ? parseInt(color.slice(1), 16) : 0xe8c66a;

    // Fotos pegadas: se marcan en el texto como [foto 1], [foto 2]…
    const files = [];
    const photo = new Map(); // id -> nombre del archivo adjunto
    let total = 0;
    for (const im of (Array.isArray(images) ? images : []).slice(0, 6)) {
      const id = Number(im?.id);
      const ext = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' }[im?.type];
      if (!Number.isInteger(id) || id < 1 || id > 99 || !ext || typeof im.data !== 'string') fail(400, 'Una de las fotos no es válida.');
      const buf = Buffer.from(im.data, 'base64');
      const magic = buf.subarray(0, 12).toString('latin1');
      const real = magic.startsWith('\x89PNG') ? 'png' : magic.startsWith('\xff\xd8\xff') ? 'jpg' : magic.startsWith('GIF8') ? 'gif' : magic.startsWith('RIFF') && magic.slice(8, 12) === 'WEBP' ? 'webp' : null;
      if (real !== ext) fail(400, 'Una de las fotos no es una imagen.');
      total += buf.length;
      if (buf.length > 8 * 1024 * 1024 || total > 9 * 1024 * 1024) fail(400, 'Las fotos pesan demasiado (máximo 9 MB entre todas).');
      const name = `foto${id}.${ext}`;
      files.push(new AttachmentBuilder(buf, { name }));
      photo.set(id, name);
    }

    // El texto se corta en cada foto: texto, foto, texto, foto…
    const parts = [{ text: '', img: null }];
    for (const piece of x.split(/(\[foto \d{1,2}\])/)) {
      const m = piece.match(/^\[foto (\d{1,2})\]$/);
      if (m && photo.has(Number(m[1]))) {
        parts.at(-1).img = `attachment://${photo.get(Number(m[1]))}`;
        photo.delete(Number(m[1]));
        parts.push({ text: '', img: null });
      } else {
        parts.at(-1).text += piece;
      }
    }
    // Fotos sin marca y la imagen por enlace: al final (en el último bloque si aún no tiene foto)
    const tail = (url) => { if (parts.at(-1).img) parts.push({ text: '', img: url }); else parts.at(-1).img = url; };
    for (const name of photo.values()) tail(`attachment://${name}`);
    const img = https(image, 'Imagen');
    if (img) tail(img);
    const blocks = parts.map((b) => ({ text: b.text.trim(), img: b.img })).filter((b, i) => i === 0 || b.text || b.img);

    const embeds = blocks.map((b) => {
      const e = new EmbedBuilder().setColor(hex);
      if (b.text) e.setDescription(b.text);
      if (b.img) e.setImage(b.img);
      return e;
    });
    if (embeds.length > 10) fail(400, 'Demasiadas fotos y trozos de texto (máximo 10 bloques).');
    const first = embeds[0];
    const last = embeds.at(-1);
    if (t) first.setTitle(t);
    const icon = guild.iconURL({ size: 256 }) ?? undefined;
    if (author !== false) first.setAuthor({ name: guild.name, iconURL: icon });
    if (thumb && icon) first.setThumbnail(icon);
    const list = (Array.isArray(fields) ? fields : []).slice(0, 6)
      .map((f) => ({ name: str(f?.name, 256), value: str(f?.value, 1024), inline: f?.inline !== false }))
      .filter((f) => f.name || f.value)
      .map((f) => ({ name: f.name || '\u200b', value: f.value || '\u200b', inline: f.inline }));
    if (list.length) last.addFields(list);
    last.setFooter({ text: `Publicado por ${member.displayName}` }).setTimestamp();
    if (!t && !x.replace(/\[foto \d{1,2}\]/g, '').trim() && !files.length) fail(400, 'Escribe un título o un texto.');

    const components = [];
    const bLabel = str(button?.label, 80);
    const bUrl = https(button?.url, 'Botón');
    if (bLabel && !bUrl) fail(400, 'Botón: falta el enlace.');
    if (bUrl) {
      components.push(new ActionRowBuilder().addComponents(new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(bLabel || 'Abrir').setURL(bUrl)));
    }

    const emojis = (Array.isArray(reactions) ? reactions : []).map((e) => str(e, 16)).filter(Boolean).slice(0, 5);
    if (emojis.some((e) => !/^(\p{Extended_Pictographic}|\p{Regional_Indicator}|[0-9#*]\uFE0F?\u20E3)[\p{Extended_Pictographic}\p{Emoji_Modifier}\u200d\uFE0F\p{Regional_Indicator}]*$/u.test(e))) {
      fail(400, 'Reacciones: pon solo emojis normales (por ejemplo ✅ ❌ 🔥).');
    }

    let content;
    const allowedMentions = { parse: [] };
    if (mention === 'everyone' || mention === 'here') {
      content = `@${mention}`;
      allowedMentions.parse = ['everyone'];
    } else if (mention === 'role') {
      const role = guild.roles.cache.get(String(roleId ?? ''));
      if (!role || role.id === guild.id || role.managed) fail(400, 'Elige el rol al que avisar.');
      content = `<@&${role.id}>`;
      allowedMentions.roles = [role.id];
    }

    let msg;
    try {
      msg = await channel.send({ content, embeds, components, allowedMentions, files });
    } catch (e) {
      fail(400, `Discord no lo ha aceptado: ${e.message}`);
    }
    const failed = [];
    for (const e of emojis) await msg.react(e).catch(() => failed.push(e));
    log(guild, { title: '📣 Anuncio publicado desde la web', text: `En <#${channel.id}>: ${t || x.slice(0, 80)}${files.length ? ` · ${files.length} foto(s)` : ''}`, user: member });
    return { ok: `Publicado en #${channel.name}.`, warn: failed.length ? `No he podido poner estas reacciones: ${failed.join(' ')}` : undefined };
  },
  async zoneClose({ guild, member }, { zoneId }) {
    const z = db.getZone(zoneId);
    if (!z || z.guildId !== guild.id) fail(404, 'Esa categoría no existe.');
    await require('../zones').closeZone(guild, z);
    log(guild, { title: '🔒 Categoría privada cerrada desde la web', text: `De <@${z.ownerId}>`, user: member, type: 'warn' });
    return { ok: 'Categoría cerrada y borrada.' };
  },
  async panelsRefresh({ guild }) {
    await require('../panels').ensurePanels(guild);
    return { ok: 'Canales y mensajes fijos revisados.' };
  },
};

module.exports = {
  MEMBER_ACTIONS, HttpError, fail, me, leaderboard, tournaments, tournamentPic, profile, games, seasons, chipsRanking, adminState, searchMembers, voiceMembers, ACTIONS, CONFIG_FIELDS };
