// Muteo de la llamada de Among Us (mute de servidor: no pueden hablar en ningún canal de voz).
const { PermissionFlagsBits } = require('discord.js');
const db = require('./db');
const { isAdmin, isJefe } = require('./permissions');

const CHANNEL_MATCH = 'among us'; // se busca un canal de voz cuyo nombre contenga esto

// Quién ha muteado el bot (para desmutearles al salir de la llamada) y si está "todos muteados"
const mutedByBot = new Set(); // `${guildId}:${userId}`
const allMuted = new Set(); // guildIds
const key = (guildId, userId) => `${guildId}:${userId}`;

const findChannel = (guild) =>
  guild.channels.cache.find((c) => c.isVoiceBased() && c.name.toLowerCase().includes(CHANNEL_MATCH));

function canMute(member, guildId) {
  const { staffRoles } = db.getConfig(guildId);
  return isAdmin(member)
    || isJefe(member, guildId)
    || Boolean(member?.permissions?.has(PermissionFlagsBits.MuteMembers))
    || staffRoles.some((id) => member?.roles?.cache?.has(id));
}

async function setMute(member, mute, by) {
  await member.voice.setMute(mute, `${mute ? 'Muteado' : 'Desmuteado'} con /mute por ${by}`);
  if (mute) mutedByBot.add(key(member.guild.id, member.id));
  else mutedByBot.delete(key(member.guild.id, member.id));
}

/** Mutea o desmutea a todos los de la llamada. Devuelve { channel, done, failed } o null si no hay canal. */
async function setMuteAll(guild, mute, by) {
  const channel = findChannel(guild);
  if (!channel) return null;
  if (mute) allMuted.add(guild.id);
  else allMuted.delete(guild.id);

  const members = [...channel.members.values()].filter((m) => !m.user.bot);
  let done = 0;
  let failed = 0;
  await Promise.all(members.map((m) => setMute(m, mute, by).then(() => done++, () => failed++)));
  return { channel, done, failed };
}

/** Se llama cada vez que alguien entra, sale o cambia de canal de voz. */
async function onVoiceStateUpdate(oldState, newState) {
  const channel = findChannel(newState.guild);
  if (!channel || newState.member?.user.bot) return;
  const wasIn = oldState.channelId === channel.id;
  const isIn = newState.channelId === channel.id;
  const k = key(newState.guild.id, newState.id);

  // Sale de la llamada estando muteado por el bot → se le desmutea para que pueda hablar en otros canales
  if (wasIn && !isIn && newState.channelId && mutedByBot.has(k) && newState.serverMute) {
    await newState.setMute(false, 'Ha salido de la llamada de Among Us').catch(() => {});
    mutedByBot.delete(k);
  }
  // Entra mientras están todos muteados → se le mutea también
  if (!wasIn && isIn && allMuted.has(newState.guild.id) && !newState.serverMute) {
    await newState.setMute(true, 'Todos muteados en Among Us').catch(() => {});
    mutedByBot.add(k);
  }
}

/** Si alguien se desconectó de voz estando muteado por el bot, al volver a entrar en otro canal se le desmutea. */
async function onJoinElsewhere(oldState, newState) {
  const channel = findChannel(newState.guild);
  const k = key(newState.guild.id, newState.id);
  if (channel && !oldState.channelId && newState.channelId && newState.channelId !== channel.id && mutedByBot.has(k) && newState.serverMute) {
    await newState.setMute(false, 'Ya no está en Among Us').catch(() => {});
    mutedByBot.delete(k);
  }
}

module.exports = { findChannel, canMute, setMute, setMuteAll, onVoiceStateUpdate, onJoinElsewhere, isAllMuted: (g) => allMuted.has(g) };
