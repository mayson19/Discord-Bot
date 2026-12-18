// Quién está ahora en las calls del servidor (para crear partidas con la gente de la call).

/**
 * Si quien crea la partida está en una call, la gente de esa call. Si no, la de todas las calls (menos la de AFK).
 * Devuelve { channel: nombre de la call o null, members: [GuildMember] } sin bots.
 */
function voicePlayers(guild, member) {
  const own = member?.voice?.channelId ? guild.channels.cache.get(member.voice.channelId) : null;
  const states = [...guild.voiceStates.cache.values()]
    .filter((vs) => vs.channelId && (own ? vs.channelId === own.id : vs.channelId !== guild.afkChannelId));
  const seen = new Set();
  const members = [];
  for (const vs of states) {
    const m = vs.member ?? guild.members.cache.get(vs.id);
    if (!m || m.user.bot || seen.has(m.id)) continue;
    seen.add(m.id);
    members.push(m);
  }
  return { channel: own?.name ?? null, members };
}

module.exports = { voicePlayers };
