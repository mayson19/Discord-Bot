// Castigo: durante un tiempo, la persona solo puede estar en la call «⛓️ Castigo» (escucha pero no habla).
// Si se mete en otra call, el bot la devuelve al castigo. Al acabar, vuelve a la call en la que estaba.
const { ChannelType, PermissionFlagsBits } = require('discord.js');
const db = require('./db');
const { log } = require('./log');

const key = (guildId) => `castigos:${guildId}`;
const MAX = 24 * 3600e3;
const timers = new Map();

/** { userId: { until, reason, by, at, from } } */
const list = (guildId) => db.getMeta(key(guildId)) ?? {};
const save = (guildId, all) => db.setMeta(key(guildId), all);
const active = (guildId, userId) => {
  const e = list(guildId)[userId];
  return e && e.until > Date.now() ? e : null;
};

/** «10m», «2h», «30s», «1d» o un número (minutos). Devuelve milisegundos o null. */
function parseTime(text) {
  const m = String(text ?? '').trim().toLowerCase().replace(',', '.').match(/^(\d+(?:\.\d+)?)\s*(s|seg|segundos?|m|min|minutos?|h|horas?|d|dias?|días?)?$/);
  if (!m) return null;
  const n = Number(m[1]);
  const unit = (m[2] ?? 'm')[0];
  const ms = n * { s: 1e3, m: 60e3, h: 3600e3, d: 86400e3 }[unit];
  return ms >= 10e3 && ms <= MAX ? Math.round(ms) : null;
}

/** «1 h 30 min», «45 s»… */
function human(ms) {
  const s = Math.max(1, Math.round(ms / 1000));
  const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const r = s % 60;
  return [h && `${h} h`, m && `${m} min`, !h && r && `${r} s`].filter(Boolean).join(' ');
}

/** La call del castigo: la ve todo el mundo, se puede entrar a mirar, pero ahí no habla nadie. */
async function ensureCastigoChannel(guild) {
  const { castigoChannel } = db.getConfig(guild.id);
  let channel = guild.channels.cache.get(castigoChannel)
    ?? guild.channels.cache.find((c) => c.type === ChannelType.GuildVoice && /castigo$/i.test(c.name));
  if (!channel) {
    channel = await guild.channels.create({
      name: '⛓️ Castigo',
      type: ChannelType.GuildVoice,
      permissionOverwrites: [
        { id: guild.roles.everyone.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect], deny: [PermissionFlagsBits.Speak, PermissionFlagsBits.Stream, PermissionFlagsBits.UseSoundboard] },
        { id: guild.members.me.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect, PermissionFlagsBits.MoveMembers, PermissionFlagsBits.SendMessages] },
      ],
      reason: 'Castigos del bot',
    });
  }
  if (channel.id !== castigoChannel) db.setConfig(guild.id, { castigoChannel: channel.id });
  return channel;
}

/** Aviso en el chat de la call del castigo. */
const announce = (channel, content) => channel?.send?.({ content, allowedMentions: { users: [] } }).catch(() => {});

function schedule(guild, userId, until) {
  clearTimeout(timers.get(userId));
  // setTimeout no admite esperas tan largas como 24 h de golpe en todos los casos: se revisa cada 6 h como mucho
  const wait = Math.min(Math.max(0, until - Date.now()), 6 * 3600e3);
  timers.set(userId, setTimeout(() => {
    const e = list(guild.id)[userId];
    if (!e) return;
    if (e.until > Date.now() + 1000) schedule(guild, userId, e.until);
    else release(guild, userId, null).catch((err) => console.error('[castigo]', err.message));
  }, wait));
}

async function punish(guild, member, { ms, reason, by }) {
  const channel = await ensureCastigoChannel(guild);
  const prev = list(guild.id)[member.id];
  const from = member.voice?.channelId && member.voice.channelId !== channel.id ? member.voice.channelId : prev?.from ?? null;
  const entry = { until: Date.now() + ms, reason: reason || null, by: by.id, at: Date.now(), from };
  save(guild.id, { ...list(guild.id), [member.id]: entry });
  schedule(guild, member.id, entry.until);
  let moved = false;
  if (member.voice?.channelId && member.voice.channelId !== channel.id) moved = await member.voice.setChannel(channel, 'Castigo').then(() => true, () => false);
  announce(channel, `⛓️ <@${member.id}> está castigado **${human(ms)}**${reason ? `: *${reason}*` : ''}. Aquí escucha, pero no habla.`);
  log(guild, { title: '⛓️ Castigo', text: `<@${member.id}> · ${human(ms)}${reason ? `\n**Motivo:** ${reason}` : ''}`, user: by, type: 'warn' });
  return { entry, channel, moved };
}

/** Acaba el castigo (por tiempo o porque lo quita un admin). Le devuelve a la call en la que estaba. */
async function release(guild, userId, by) {
  const all = list(guild.id);
  const entry = all[userId];
  clearTimeout(timers.get(userId));
  timers.delete(userId);
  if (!entry) return null;
  delete all[userId];
  save(guild.id, all);
  const channel = guild.channels.cache.get(db.getConfig(guild.id).castigoChannel);
  const member = guild.members.cache.get(userId) ?? await guild.members.fetch(userId).catch(() => null);
  if (member?.voice?.channelId && member.voice.channelId === channel?.id) {
    const back = entry.from && guild.channels.cache.get(entry.from);
    if (back) await member.voice.setChannel(back, 'Fin del castigo').catch(() => {});
  }
  announce(channel, `🔓 <@${userId}> ya no está castigado${by ? '' : ' (se acabó el tiempo)'}.`);
  log(guild, { title: '🔓 Castigo terminado', text: `<@${userId}>${by ? '' : ' · se acabó el tiempo'}`, user: by ?? undefined, type: 'info' });
  return entry;
}

/** Si un castigado entra en otra call, se le devuelve al castigo. */
async function onVoice(oldState, newState) {
  const { guild } = newState;
  if (!newState.channelId || newState.member?.user.bot) return;
  const entry = active(guild.id, newState.id);
  if (!entry) return;
  const channel = guild.channels.cache.get(db.getConfig(guild.id).castigoChannel) ?? await ensureCastigoChannel(guild).catch(() => null);
  if (!channel || newState.channelId === channel.id) return;
  // Se guarda la última call en la que quería estar, para devolverle ahí al final
  save(guild.id, { ...list(guild.id), [newState.id]: { ...entry, from: newState.channelId } });
  await newState.setChannel(channel, 'Sigue castigado').catch(() => {});
  announce(channel, `😤 <@${newState.id}> ha intentado escaparse. Le quedan **${human(entry.until - Date.now())}**.`);
}

/** Al arrancar: se vuelven a poner los temporizadores, y los que ya acabaron se liberan. */
async function resume(guild) {
  for (const [userId, e] of Object.entries(list(guild.id))) {
    if (e.until <= Date.now()) await release(guild, userId, null).catch(() => {});
    else schedule(guild, userId, e.until);
  }
}

module.exports = { parseTime, human, list, active, ensureCastigoChannel, punish, release, onVoice, resume };
