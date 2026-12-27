// Quitar «Administrador» sin quitar poder: los roles con Administrador pasan a tener todos los demás permisos,
// así que pueden hacer lo mismo, pero ya NO se saltan los permisos de los canales.
// Con eso, la call privada (MegaSigmaPriv67) les queda cerrada. Todo se guarda para poder deshacerlo.
const { ChannelType, PermissionFlagsBits: P, PermissionsBitField } = require('discord.js');
const db = require('./db');
const { log } = require('./log');

const PRIVATE_NAME = 'MegaSigmaPriv67';
const key = (guildId) => `exadmins:${guildId}`;
const state = (guildId) => db.getMeta(key(guildId)) ?? null;
const save = (guildId, s) => db.setMeta(key(guildId), s);

const ALL = PermissionsBitField.All;
const ADMIN = P.Administrator;
/** Lo que el bot puede dar: si es admin, todo; si no, solo lo que tiene. */
const botBits = (guild) => (guild.members.me.permissions.has(ADMIN) ? ALL : guild.members.me.permissions.bitfield);
const OWNER_PERMS = [P.ViewChannel, P.Connect, P.Speak, P.Stream, P.UseVAD, P.MoveMembers, P.MuteMembers, P.DeafenMembers, P.PrioritySpeaker, P.ManageChannels, P.SendMessages, P.ReadMessageHistory];

/**
 * Roles con Administrador: los que el bot puede cambiar y los que no (están por encima de él).
 * El rol de la corona y los roles que solo tienes tú se quedan como están (son tuyos).
 */
function adminRoles(guild, byId) {
  const top = guild.members.me.roles.highest;
  // Solo se salta un rol si lo tienes únicamente tú (aunque sea el 👑: si lo comparte más gente, se cambia)
  const yours = (r) => r.members.size > 0 && [...r.members.keys()].every((id) => id === guild.ownerId || id === byId);
  const withAdmin = [...guild.roles.cache.values()].filter((r) => r.id !== guild.id && r.permissions.has(ADMIN));
  const roles = withAdmin.filter((r) => !r.managed && !yours(r));
  return {
    ok: roles.filter((r) => r.comparePositionTo(top) < 0),
    blocked: roles.filter((r) => r.comparePositionTo(top) >= 0),
    kept: withAdmin.filter((r) => !r.managed && yours(r)),
    bots: withAdmin.filter((r) => r.managed),
  };
}

/** Personas que tienen Administrador por algún rol (sin el dueño ni bots). */
const adminMembers = (guild, roles) => [...new Set(roles.flatMap((r) => [...r.members.values()]))].filter((m) => !m.user.bot && m.id !== guild.ownerId);

/** Canales que se dejan como están: la call privada y la del castigo. */
function skipped(guild, s) {
  return new Set([s?.privateChannel, db.getConfig(guild.id).castigoChannel].filter(Boolean));
}

/**
 * En cada canal donde @everyone tiene algo denegado (canales privados, canales donde solo escribe el bot…),
 * se da a los ex-admins justo eso, para que sigan pudiendo lo mismo que con Administrador.
 * Guarda cómo estaba cada canal antes de tocarlo. Se puede repetir sin problema.
 */
async function openChannels(guild, s, channels = [...guild.channels.cache.values()]) {
  const skip = skipped(guild, s);
  const can = botBits(guild);
  let changed = 0;
  for (const ch of channels) {
    if (!ch.permissionOverwrites || skip.has(ch.id) || ch.isThread?.()) continue;
    const denied = ch.permissionOverwrites.cache.get(guild.id)?.deny?.bitfield ?? 0n;
    const want = denied & can & ~ADMIN;
    if (!want) continue;
    for (const roleId of Object.keys(s.roles)) {
      const ow = ch.permissionOverwrites.cache.get(roleId);
      const has = ow?.allow?.bitfield ?? 0n;
      if ((has & want) === want && !((ow?.deny?.bitfield ?? 0n) & want)) continue;
      s.channels[ch.id] ??= {};
      if (!(roleId in s.channels[ch.id])) s.channels[ch.id][roleId] = ow ? { allow: String(ow.allow.bitfield), deny: String(ow.deny.bitfield) } : null;
      const allow = has | want;
      const deny = (ow?.deny?.bitfield ?? 0n) & ~want;
      await ch.permissionOverwrites.edit(roleId, Object.fromEntries([
        ...new PermissionsBitField(allow).toArray().map((f) => [f, true]),
        ...new PermissionsBitField(deny).toArray().map((f) => [f, false]),
      ]), { reason: 'Ex-admins: mismo acceso que con Administrador' }).then(() => changed++, () => {});
    }
  }
  return changed;
}

/** Crea (o ajusta) la call privada: cerrada a los ex-admins, abierta para quien la pidió. */
async function ensurePrivateChannel(guild, s, ownerId) {
  let ch = guild.channels.cache.get(s.privateChannel) ?? guild.channels.cache.find((c) => c.type === ChannelType.GuildVoice && c.name === PRIVATE_NAME);
  const overwrites = [
    { id: guild.members.me.id, allow: [P.ViewChannel, P.Connect, P.MoveMembers, P.ManageChannels] },
    { id: ownerId, allow: OWNER_PERMS },
    ...Object.keys(s.roles).map((id) => ({ id, deny: [P.ViewChannel, P.Connect] })),
    ...s.members.filter((id) => id !== ownerId).map((id) => ({ id, deny: [P.ViewChannel, P.Connect] })),
  ];
  if (!ch) ch = await guild.channels.create({ name: PRIVATE_NAME, type: ChannelType.GuildVoice, permissionOverwrites: overwrites, reason: 'Call privada' });
  else await ch.permissionOverwrites.set(overwrites, 'Call privada');
  s.privateChannel = ch.id;
  return ch;
}

/** Lo que va a pasar (para enseñarlo antes de confirmar). */
function preview(guild, byId) {
  const { ok, blocked, kept, bots } = adminRoles(guild, byId);
  return { roles: ok, blocked, kept, bots, isOwner: byId === guild.ownerId, members: adminMembers(guild, ok), botIsAdmin: guild.members.me.permissions.has(ADMIN), done: Boolean(state(guild.id)) };
}

/** Hace el cambio. by = quien lo pide (se le deja entrar en la call privada). */
async function apply(guild, by) {
  const { ok } = adminRoles(guild, by.id);
  const s = state(guild.id) ?? { roles: {}, channels: {}, members: [], privateChannel: null, by: by.id, at: Date.now() };
  const can = botBits(guild);
  const failed = [];
  for (const role of ok) {
    if (!(role.id in s.roles)) s.roles[role.id] = String(role.permissions.bitfield);
    await role.setPermissions((ALL & can) & ~ADMIN, 'Sin Administrador, pero con todo lo demás').catch((e) => failed.push(`${role.name}: ${e.message}`));
  }
  s.members = [...new Set([...s.members, ...adminMembers(guild, ok).map((m) => m.id)])].filter((id) => id !== by.id);
  save(guild.id, s);
  const channel = await ensurePrivateChannel(guild, s, by.id);
  save(guild.id, s);
  const opened = await openChannels(guild, s);
  save(guild.id, s);
  // Si alguien de ellos ya está dentro, fuera
  for (const m of channel.members?.values?.() ?? []) if (isBlocked(guild, m)) await m.voice.disconnect('Call privada').catch(() => {});
  log(guild, {
    title: '🛡️ Administrador quitado (con todos los demás permisos)',
    text: `Roles: ${ok.map((r) => `<@&${r.id}>`).join(' ') || '—'}\nCall privada: <#${channel.id}>\nCanales privados abiertos para ellos: ${opened}${failed.length ? `\n⚠️ ${failed.join('\n')}` : ''}`,
    user: by, type: 'danger',
  });
  return { roles: ok, channel, opened, failed };
}

/** Lo deja todo como estaba antes. */
async function restore(guild, by) {
  const s = state(guild.id);
  if (!s) return null;
  const failed = [];
  for (const [roleId, bits] of Object.entries(s.roles)) {
    const role = guild.roles.cache.get(roleId);
    if (role) await role.setPermissions(BigInt(bits), 'Restaurar Administrador').catch((e) => failed.push(`${role.name}: ${e.message}`));
  }
  for (const [chId, roles] of Object.entries(s.channels)) {
    const ch = guild.channels.cache.get(chId);
    if (!ch) continue;
    for (const [roleId, before] of Object.entries(roles)) {
      if (!before) await ch.permissionOverwrites.delete(roleId, 'Restaurar').catch(() => {});
      else {
        await ch.permissionOverwrites.edit(roleId, Object.fromEntries([
          ...new PermissionsBitField(BigInt(before.allow)).toArray().map((f) => [f, true]),
          ...new PermissionsBitField(BigInt(before.deny)).toArray().map((f) => [f, false]),
        ]), { reason: 'Restaurar' }).catch(() => {});
      }
    }
  }
  db.setMeta(key(guild.id), null);
  log(guild, { title: '🛡️ Administrador devuelto', text: `Roles: ${Object.keys(s.roles).map((id) => `<@&${id}>`).join(' ')}${failed.length ? `\n⚠️ ${failed.join('\n')}` : ''}\nLa call privada se queda (bórrala a mano si quieres).`, user: by, type: 'warn' });
  return { roles: Object.keys(s.roles), failed, privateChannel: s.privateChannel };
}

/** ¿Esta persona no puede estar en la call privada? */
function isBlocked(guild, member) {
  const s = state(guild.id);
  if (!s || member.user?.bot || member.id === guild.ownerId || member.id === s.by) return false;
  return s.members.includes(member.id) || Object.keys(s.roles).some((id) => member.roles?.cache?.has(id));
}

/** Si uno de ellos entra en la call privada (por lo que sea), se le echa. */
async function onVoice(oldState, newState) {
  const s = state(newState.guild.id);
  if (!s || !newState.channelId || newState.channelId !== s.privateChannel) return;
  if (!newState.member || !isBlocked(newState.guild, newState.member)) return;
  await newState.disconnect('Call privada').catch(() => {});
  log(newState.guild, { title: '🚪 Echado de la call privada', text: `<@${newState.id}> intentó entrar en <#${s.privateChannel}>.`, type: 'warn' });
}

/** Canal nuevo: si está cerrado a @everyone, se abre a los ex-admins igual que los demás. */
async function onChannelCreate(channel) {
  const s = channel.guild && state(channel.guild.id);
  if (!s) return;
  if (await openChannels(channel.guild, s, [channel])) save(channel.guild.id, s);
}

/** Al arrancar: repasa los canales (algunos paneles del bot rehacen sus permisos al arrancar). */
async function resync(guild) {
  const s = state(guild.id);
  if (!s) return 0;
  const n = await openChannels(guild, s);
  save(guild.id, s);
  return n;
}

module.exports = { PRIVATE_NAME, state, preview, apply, restore, isBlocked, onVoice, onChannelCreate, resync };
