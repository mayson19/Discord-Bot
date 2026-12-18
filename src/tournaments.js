// Tournament tracker: cada jugador sube su puesto en un torneo de Fortnite con una captura,
// el staff lo aprueba y suma puntos a un ranking aparte. Los torneos importantes valen más (multiplicador).
const fs = require('node:fs');
const path = require('node:path');
const { ChannelType, PermissionFlagsBits, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, AttachmentBuilder } = require('discord.js');
const db = require('./db');
const { log } = require('./log');

/** Tipos de torneo y su multiplicador de poder. */
const TIERS = [
  { mult: 0.4, types: [['shop', 'Shop Cup'], ['ranked', 'Ranked Cup'], ['og', 'OG Cup']] },
  { mult: 1.0, types: [['cash', 'Cash Cup'], ['victory', 'Victory Cup'], ['div', 'Div Cup'], ['ssqual', 'Solo Series Qual'], ['ps', 'PS Cup'], ['resopen', 'RES Opens / PI / Heats']] },
  { mult: 1.2, types: [['divfinal', 'Div Cup Final'], ['resqualfinal', 'RES Qual Final'], ['fncsheats', 'FNCS Heats'], ['ssfinal', 'Solo Series Final']] },
  { mult: 1.4, types: [['fncsmajor', 'FNCS Major Final'], ['reschamps', 'RES Champs'], ['summitublb', 'Summit UB/LB']] },
  { mult: 1.6, types: [['summitfinal', 'Summit Final'], ['globalchamps', 'Global Champs']] },
];
const TYPES = Object.fromEntries(TIERS.flatMap((t) => t.types.map(([id, name]) => [id, { id, name, mult: t.mult }])));

/** Puntos base según el puesto (hasta qué puesto → puntos). Después se multiplican por el del torneo. */
const BRACKETS = [[1, 10000], [3, 7500], [10, 5000], [25, 3000], [50, 2000], [100, 1000], [250, 600], [500, 400], [1000, 250], [2500, 120], [5000, 50]];
const MAX_PLACE = BRACKETS.at(-1)[0];

const basePoints = (place) => BRACKETS.find(([upTo]) => place <= upTo)?.[1] ?? 0;
const pointsFor = (type, place) => Math.round(basePoints(place) * (TYPES[type]?.mult ?? 0));
const fmt = (n) => n.toLocaleString('es-ES');
const bracketLabel = (i) => (i === 0 ? 'Top 1' : `Top ${fmt(BRACKETS[i][0])}`);

// --- Capturas: se guardan en el disco del bot (data/torneos/ID.ext)
const PICS = () => path.join(process.env.DATA_DIR || path.join(__dirname, '..', 'data'), 'torneos');
const EXT = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };
function imageKind(buf) {
  const m = buf.subarray(0, 12).toString('latin1');
  return m.startsWith('\x89PNG') ? 'png' : m.startsWith('\xff\xd8\xff') ? 'jpg' : m.startsWith('GIF8') ? 'gif' : m.startsWith('RIFF') && m.slice(8, 12) === 'WEBP' ? 'webp' : null;
}
function picPath(t) {
  return t?.image ? path.join(PICS(), t.image) : null;
}
const picFile = (t) => {
  const p = picPath(t);
  return p && fs.existsSync(p) ? new AttachmentBuilder(p, { name: `captura.${path.extname(p).slice(1)}` }) : null;
};

// --- Canales
async function ensureTournamentsChannel(guild) {
  const { tournamentsChannel } = db.getConfig(guild.id);
  let channel = guild.channels.cache.get(tournamentsChannel)
    ?? guild.channels.cache.find((c) => c.type === ChannelType.GuildText && /torneos$/.test(c.name) && !/revisar/.test(c.name));
  if (!channel) {
    channel = await guild.channels.create({
      name: '🏁-torneos',
      type: ChannelType.GuildText,
      topic: 'Resultados de torneos de Fortnite. Sube el tuyo con /torneo subir o desde la web.',
      permissionOverwrites: [
        { id: guild.roles.everyone.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory], deny: [PermissionFlagsBits.SendMessages] },
        { id: guild.members.me.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks, PermissionFlagsBits.AttachFiles] },
      ],
      reason: 'Tournament tracker del bot',
    });
  }
  if (channel.id !== tournamentsChannel) db.setConfig(guild.id, { tournamentsChannel: channel.id });
  return channel;
}

async function reviewChannel(guild) {
  let channel = guild.channels.cache.get(db.getConfig(guild.id).tournamentReviewChannel);
  if (!channel) {
    await require('./staffChannels').ensureStaffChannels(guild).catch(() => {});
    channel = guild.channels.cache.get(db.getConfig(guild.id).tournamentReviewChannel);
  }
  return channel ?? null;
}

// --- Mensajes
const who = (t) => t.players.map((id) => `<@${id}>`).join(' ');
const STATUS = { pendiente: ['⏳ Pendiente de revisar', 0xf2b84b], aprobado: ['✅ Aprobado', 0x4ade80], rechazado: ['❌ Rechazado', 0xf87171] };

function resultEmbed(t) {
  const type = TYPES[t.type];
  const [label, color] = STATUS[t.status];
  const e = new EmbedBuilder()
    .setColor(color)
    .setTitle(`🏁 ${type.name} · Top ${fmt(t.placement)}`)
    .addFields(
      { name: t.players.length > 1 ? '👥 Jugadores' : '👤 Jugador', value: who(t), inline: true },
      { name: '⚡ Multiplicador', value: `×${type.mult.toFixed(1)}`, inline: true },
      { name: '🏅 Puntos', value: `**+${fmt(t.points)}**${t.players.length > 1 ? ' cada uno' : ''}`, inline: true },
    )
    .setFooter({ text: `Resultado #${t.id} · ${label}` })
    .setTimestamp(t.createdAt);
  if (t.name) e.setDescription(`**${t.name}**`);
  if (t.image) e.setImage(`attachment://captura.${path.extname(t.image).slice(1)}`);
  return e;
}

function reviewPayload(t) {
  const e = resultEmbed(t);
  if (t.status === 'pendiente') e.addFields({ name: 'Subido por', value: `<@${t.by}>` });
  if (t.status !== 'pendiente') e.addFields({ name: t.status === 'aprobado' ? 'Aprobado por' : 'Rechazado por', value: `<@${t.reviewedBy}>${t.reason ? `\n> ${t.reason}` : ''}` });
  const components = t.status === 'pendiente' ? [new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`torneo:aprobar:${t.id}`).setLabel('Aprobar').setEmoji('✅').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`torneo:rechazar:${t.id}`).setLabel('Rechazar').setEmoji('✖️').setStyle(ButtonStyle.Danger),
  )] : [];
  return { embeds: [e], components, allowedMentions: { parse: [] } };
}

// --- Acciones

/**
 * Sube un resultado (queda pendiente hasta que el staff lo apruebe).
 * Si lo sube el staff (staff = su miembro), no hace falta captura, puede ponerlo para otros jugadores y queda aprobado directamente.
 * @param o { by, teammates[], players[] (solo staff), type, placement, name, image: Buffer, staff }
 * @returns el resultado creado, o lanza un Error con el motivo (texto para el jugador)
 */
async function submit(guild, { by, teammates = [], players: forPlayers, type, placement, name, image, staff = null }) {
  const problem = (msg) => { throw Object.assign(new Error(msg), { user: true }); };
  if (!TYPES[type]) problem('Ese tipo de torneo no existe.');
  if (!Number.isInteger(placement) || placement < 1) problem('El puesto tiene que ser un número (1 o más).');
  if (placement > MAX_PLACE) problem(`Solo puntúan los puestos hasta el **${fmt(MAX_PLACE)}**.`);
  const players = [...new Set(staff && forPlayers?.length ? forPlayers : [by, ...teammates])];
  if (players.length > 4) problem('Como mucho 4 jugadores por resultado.');
  const hasImage = Buffer.isBuffer(image) && image.length > 0;
  if (!hasImage && !staff) problem('Falta la captura del resultado.');
  if (hasImage && image.length > 8 * 1024 * 1024) problem('La captura pesa demasiado (máximo 8 MB).');
  const kind = hasImage ? imageKind(image) : null;
  if (hasImage && !kind) problem('La captura tiene que ser una imagen (PNG, JPG, GIF o WEBP).');
  name = String(name ?? '').trim().slice(0, 80) || null;

  const mine = db.tournaments(guild.id, (t) => t.by === by && t.status === 'pendiente');
  if (mine.length >= 5) problem('Tienes 5 resultados pendientes de revisar. Espera a que el staff los revise.');
  const dupe = db.tournaments(guild.id, (t) => t.status !== 'rechazado' && t.type === type && t.placement === placement
    && t.players.some((p) => players.includes(p)) && Date.now() - t.createdAt < 3 * 24 * 60 * 60 * 1000);
  if (dupe.length) problem(`Ese resultado ya está subido (resultado #${dupe[0].id}).`);

  const t = db.createTournament({ guildId: guild.id, by, players, type, placement, name, points: pointsFor(type, placement), status: 'pendiente', createdAt: Date.now() });
  if (hasImage) {
    fs.mkdirSync(PICS(), { recursive: true });
    fs.writeFileSync(path.join(PICS(), `${t.id}.${kind}`), image);
    db.updateTournament(t.id, { image: `${t.id}.${kind}` });
  }
  // Lo sube el staff: aprobado directamente (sin pasar por el canal de revisión)
  if (staff) return review(guild, t.id, staff, true);

  const channel = await reviewChannel(guild);
  if (channel) {
    const file = picFile(db.getTournament(t.id));
    const msg = await channel.send({ ...reviewPayload(db.getTournament(t.id)), files: file ? [file] : [] }).catch((e) => console.error('[torneos]', e.message));
    if (msg) db.updateTournament(t.id, { reviewMessage: { channelId: channel.id, messageId: msg.id } });
  }
  return db.getTournament(t.id);
}

/** Actualiza el mensaje de revisión del staff (por ejemplo si se aprueba desde la web). */
async function refreshReview(guild, t) {
  const { channelId, messageId } = t.reviewMessage ?? {};
  const channel = guild.channels.cache.get(channelId);
  await channel?.messages?.edit(messageId, reviewPayload(t)).catch(() => {});
}

const dm = (guild, id, content) => guild.client.users?.send?.(id, { content, allowedMentions: { parse: [] } })?.catch?.(() => {});

/** Aprueba o rechaza un resultado pendiente. Devuelve el resultado o lanza un Error con el motivo. */
async function review(guild, id, member, approve, reason = '') {
  const t = db.getTournament(Number(id));
  if (!t || t.guildId !== guild.id) throw Object.assign(new Error('Ese resultado no existe.'), { user: true });
  if (t.status !== 'pendiente') throw Object.assign(new Error(`Ese resultado ya está ${t.status}.`), { user: true });
  const done = db.updateTournament(t.id, { status: approve ? 'aprobado' : 'rechazado', reviewedBy: member.id, reviewedAt: Date.now(), reason: String(reason ?? '').trim().slice(0, 200) || null });
  await refreshReview(guild, done);
  const type = TYPES[done.type];
  if (approve) {
    const channel = guild.channels.cache.get(db.getConfig(guild.id).tournamentsChannel) ?? await ensureTournamentsChannel(guild).catch(() => null);
    const file = picFile(done);
    await channel?.send({ embeds: [resultEmbed(done)], files: file ? [file] : [], allowedMentions: { parse: [] } }).catch((e) => console.error('[torneos]', e.message));
    for (const p of done.players) dm(guild, p, `✅ Tu resultado en **${type.name}** (Top ${fmt(done.placement)}) ha sido aprobado: **+${fmt(done.points)}** puntos de torneo.`);
  } else {
    dm(guild, done.by, `❌ Tu resultado en **${type.name}** (Top ${fmt(done.placement)}) ha sido rechazado.${done.reason ? `\nMotivo: ${done.reason}` : ''}`);
  }
  log(guild, {
    title: `${approve ? '✅ Resultado de torneo aprobado' : '❌ Resultado de torneo rechazado'} · #${done.id}`,
    text: `${type.name} · Top ${fmt(done.placement)} · ${who(done)}${approve ? ` · +${fmt(done.points)}` : ''}${done.reason ? `\nMotivo: ${done.reason}` : ''}`,
    user: member, type: approve ? 'ok' : 'warn',
  });
  return done;
}

/** Ranking de torneos: [{ id, points, results, best }] de más a menos puntos. */
function ranking(guildId) {
  const by = {};
  for (const t of db.tournaments(guildId, (x) => x.status === 'aprobado')) {
    for (const p of t.players) {
      const r = (by[p] ??= { id: p, points: 0, results: 0, best: null });
      r.points += t.points;
      r.results += 1;
      if (!r.best || t.points > r.best.points) r.best = { type: TYPES[t.type].name, placement: t.placement, points: t.points };
    }
  }
  return Object.values(by).sort((a, b) => b.points - a.points);
}

/** Texto con el sistema de puntos (para /torneo puntos y la web). */
function rulesText() {
  const tiers = TIERS.map((t) => `**×${t.mult.toFixed(1)}** · ${t.types.map(([, n]) => n).join(' · ')}`).join('\n');
  const places = BRACKETS.map(([, pts], i) => `${bracketLabel(i)}: **${fmt(pts)}**`).join(' · ');
  return { tiers, places };
}

module.exports = {
  TIERS, TYPES, BRACKETS, MAX_PLACE, basePoints, pointsFor, bracketLabel, imageKind, picPath, EXT,
  ensureTournamentsChannel, submit, review, ranking, rulesText, reviewPayload,
};
