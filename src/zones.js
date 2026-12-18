// Categorías privadas que crean los "Jefes" desde #crear-calls.
// Cada una tiene: una categoría con un chat y dos salas de voz, y tres roles propios:
//   👑 dueño (quien la crea), 🎟️ acceso (entra a las salas y escribe) y 👀 lectura (solo lee el chat).
// Al cerrarla se borran los canales y los tres roles.
const {
  ChannelType, PermissionFlagsBits: P, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, UserSelectMenuBuilder,
  StringSelectMenuBuilder,
} = require('discord.js');
const db = require('./db');

const GUEST = [P.ViewChannel, P.Connect, P.Speak, P.Stream, P.UseVAD, P.SendMessages, P.ReadMessageHistory, P.AttachFiles, P.EmbedLinks, P.AddReactions, P.UseApplicationCommands];
const OWNER = [...GUEST, P.MoveMembers, P.MuteMembers, P.DeafenMembers, P.PrioritySpeaker, P.ManageMessages];
const BOT = [P.ViewChannel, P.SendMessages, P.EmbedLinks, P.ReadMessageHistory, P.Connect, P.MoveMembers, P.ManageChannels];

/** El bot solo puede dar en un canal permisos que él mismo tiene: se quitan los que no. */
const usable = (guild, perms) => perms.filter((p) => guild.members.me.permissions.has(p));

/** Permisos de cada canal. kind: 'category' | 'text' | 'voice' */
function zoneOverwrites(guild, roles, kind) {
  const reader = kind === 'voice'
    ? { id: roles.reader, deny: usable(guild, [P.ViewChannel, P.Connect]) }
    : { id: roles.reader, allow: usable(guild, [P.ViewChannel, P.ReadMessageHistory]), deny: usable(guild, [P.SendMessages, P.AddReactions, P.Connect]) };
  return [
    { id: guild.roles.everyone.id, deny: [P.ViewChannel] },
    { id: guild.members.me.id, allow: usable(guild, BOT) },
    { id: roles.owner, allow: usable(guild, OWNER) },
    { id: roles.guest, allow: usable(guild, GUEST) },
    reader,
  ];
}

const channelsOf = (guild, zone) => ({
  category: guild.channels.cache.get(zone.categoryId),
  text: guild.channels.cache.get(zone.textId),
  voices: zone.voiceIds.map((id) => guild.channels.cache.get(id)),
});

/** ¿Sigue existiendo? (por si alguien borró la categoría a mano) */
const zoneAlive = (guild, zone) => Boolean(zone && guild.channels.cache.get(zone.categoryId));

const cleanName = (name) => name.replace(/[@#<>`*_~|]/g, '').replace(/\s+/g, ' ').trim().slice(0, 25);

/** Crea la categoría, los canales y los roles, y le da el rol de dueño a quien la crea. */
async function createZone(guild, owner, rawName) {
  const name = cleanName(rawName) || `Call de ${owner.displayName}`.slice(0, 25);
  const reason = `Categoría privada de ${owner.user?.tag ?? owner.id}`;
  const made = []; // para deshacer si algo falla a medias
  try {
    const mk = async (p) => { const x = await p; made.push(x); return x; };
    const roles = {
      owner: (await mk(guild.roles.create({ name: `👑 ${name}`, color: 0xe8c66a, reason }))).id,
      guest: (await mk(guild.roles.create({ name: `🎟️ ${name}`, color: 0x5865f2, reason }))).id,
      reader: (await mk(guild.roles.create({ name: `👀 ${name}`, color: 0x99aab5, reason }))).id,
    };
    const category = await mk(guild.channels.create({ name: `🔒 ${name}`, type: ChannelType.GuildCategory, permissionOverwrites: zoneOverwrites(guild, roles, 'category'), reason }));
    const text = await mk(guild.channels.create({
      name: '💬-chat', type: ChannelType.GuildText, parent: category.id, reason,
      topic: `Categoría privada de ${owner.displayName}. Solo el dueño puede dar acceso, mover gente, cambiar nombres y cerrarla.`,
      permissionOverwrites: zoneOverwrites(guild, roles, 'text'),
    }));
    const voices = [];
    for (const n of [1, 2]) {
      voices.push(await mk(guild.channels.create({ name: `Sala ${n}`, type: ChannelType.GuildVoice, parent: category.id, permissionOverwrites: zoneOverwrites(guild, roles, 'voice'), reason })));
    }
    await guild.members.addRole({ user: owner.id, role: roles.owner, reason });

    const zone = db.createZone({
      guildId: guild.id, ownerId: owner.id, name, roles,
      categoryId: category.id, textId: text.id, voiceIds: voices.map((v) => v.id), createdAt: Date.now(),
    });
    await refreshPanel(guild, zone);
    return db.getZone(zone.id);
  } catch (err) {
    for (const x of made.reverse()) await x.delete?.().catch(() => {});
    throw err;
  }
}

/** Borra canales, categoría y roles de la categoría privada. */
async function closeZone(guild, zone) {
  const reason = 'Categoría privada cerrada';
  await guild.channels.fetch?.().catch(() => {}); // lista al día (por si el dueño ha creado o movido canales)
  const ids = new Set([zone.textId, ...zone.voiceIds]);
  // Todo lo que haya dentro de la categoría (aunque lo haya creado el dueño) y los canales de la zona
  const inside = guild.channels.cache.filter((c) => c.parentId === zone.categoryId || ids.has(c.id));
  const failed = [];
  for (const ch of inside.values()) await deleteWithRetry(ch, reason).catch((e) => failed.push(`${ch.name}: ${e.message}`));
  const category = guild.channels.cache.get(zone.categoryId);
  if (category) await deleteWithRetry(category, reason).catch((e) => failed.push(`${category.name}: ${e.message}`));
  for (const id of Object.values(zone.roles)) await guild.roles.cache.get(id)?.delete(reason).catch((e) => failed.push(`rol: ${e.message}`));
  db.deleteZone(zone.id);
  if (failed.length) {
    console.error('[call] No pude borrar todo al cerrar la categoría:', failed.join(' · '));
    require('./log').log(guild, { title: '⚠️ No pude borrar todo de una categoría privada', text: failed.join('\n'), type: 'danger' });
  }
}

/** Borra un canal y, si falla, lo reintenta una vez (a veces Discord falla a la primera). */
async function deleteWithRetry(channel, reason) {
  try {
    await channel.delete(reason);
  } catch (err) {
    if (err.code === 10003) return; // ya no existe
    await new Promise((ok) => setTimeout(ok, 1500));
    await channel.delete(reason).catch((e) => { if (e.code !== 10003) throw e; });
  }
}

/** Al arrancar: borra categorías vacías que dejó el bot ("🔒 …" sin dueño y "six seven"). */
async function sweepEmptyCategories(guild) {
  const { CATEGORY_NAME } = require('./staffChannels');
  const used = new Set(Object.values(db.allZones()).map((z) => z.categoryId));
  const leftovers = guild.channels.cache.filter((c) => c.type === ChannelType.GuildCategory
    && !used.has(c.id) && c.name !== CATEGORY_NAME
    && (c.name.startsWith('🔒 ') || c.name.toLowerCase() === 'six seven')
    && !guild.channels.cache.some((x) => x.parentId === c.id));
  for (const c of leftovers.values()) await c.delete('Categoría vacía que dejó el bot').catch(() => {});
  return leftovers.size;
}

// ---------------------------------------------------------------- Panel dentro del chat de la categoría (un solo mensaje)

const list = (ids) => (ids.length ? ids.map((id) => `<@${id}>`).join(' ') : '*Nadie*');
const nameOf = (guild, id, fallback) => guild.channels.cache.get(id)?.name ?? fallback;

/** Acciones del menú. Las de personas abren un selector de usuarios (solo lo ve el dueño). */
function actions(guild, zone) {
  const [s1, s2] = zone.voiceIds.map((id, i) => nameOf(guild, id, `Sala ${i + 1}`));
  return {
    dar: { label: 'Dar acceso (salas + chat)', emoji: '🎟️', people: true, done: '🎟️ Acceso dado a' },
    lector: { label: 'Dar solo lectura del chat', emoji: '👀', people: true, done: '👀 Solo lectura para' },
    quitar: { label: 'Quitar acceso', emoji: '🚫', people: true, done: '🚫 Acceso quitado a' },
    sala1: { label: `Meter / mover a ${s1}`.slice(0, 100), emoji: '➡️', people: true, done: `➡️ A ${s1}:` },
    sala2: { label: `Meter / mover a ${s2}`.slice(0, 100), emoji: '➡️', people: true, done: `➡️ A ${s2}:` },
    echar: { label: 'Echar de las salas', emoji: '👢', people: true, done: '👢 Echados:' },
    nombres: { label: 'Cambiar nombres y límite de personas', emoji: '✏️' },
    cerrar: { label: 'Cerrar categoría', emoji: '🗑️', description: 'Borra los canales y los roles' },
  };
}

function zonePanel(guild, zone, note) {
  const voices = zone.voiceIds.map((id) => {
    const v = guild.channels.cache.get(id);
    return `<#${id}>${v?.userLimit ? ` · máx. ${v.userLimit}` : ''}`;
  });
  const embed = new EmbedBuilder()
    .setColor(0xe8c66a)
    .setTitle(`🔒 ${zone.name}`)
    .setDescription(`Panel de <@${zone.ownerId}>: solo el dueño puede usar el menú.${note ? `\n\n${note}` : ''}`)
    .addFields(
      { name: '👑 Dueño', value: `<@${zone.ownerId}>`, inline: true },
      { name: '🎟️ Con acceso (salas + chat)', value: list(zone.guests), inline: true },
      { name: '👀 Solo leen el chat', value: list(zone.readers), inline: true },
      { name: '💬 Chat', value: `<#${zone.textId}>`, inline: true },
      { name: '🔊 Salas', value: voices.join('\n'), inline: true },
    )
    .setFooter({ text: 'Para meter a alguien en una sala tiene que estar en alguna llamada · Al cerrar se borra todo' });
  const menu = new StringSelectMenuBuilder()
    .setCustomId(`call:menu:${zone.id}`)
    .setPlaceholder('⚙️ ¿Qué quieres hacer?')
    .addOptions(Object.entries(actions(guild, zone)).map(([value, a]) => ({ value, label: a.label, emoji: a.emoji, ...(a.description ? { description: a.description } : {}) })));
  return { content: '', embeds: [embed], components: [new ActionRowBuilder().addComponents(menu)], allowedMentions: { parse: [] } };
}

/** Selector de personas para una acción (mensaje que solo ve el dueño). */
function peoplePicker(guild, zone, action) {
  const a = actions(guild, zone)[action];
  return {
    content: `${a.emoji} **${a.label}**: elige a las personas (hasta 10).`,
    components: [new ActionRowBuilder().addComponents(
      new UserSelectMenuBuilder().setCustomId(`call:${action}:${zone.id}`).setPlaceholder('Elige a las personas…').setMinValues(1).setMaxValues(10),
    )],
  };
}

/** Vuelve a pintar el mensaje del panel (y lo crea si se borró). */
async function refreshPanel(guild, zone, note) {
  const text = guild.channels.cache.get(zone.textId);
  if (!text) return;
  const msg = zone.panel?.main ? await text.messages.fetch(zone.panel.main).catch(() => null) : null;
  if (msg) return msg.edit(zonePanel(guild, zone, note));
  const sent = await text.send(zonePanel(guild, zone, note));
  await sent.pin().catch(() => {});
  db.updateZone(zone.id, { panel: { main: sent.id } });
}

/** Al arrancar: pasa las categorías antiguas (dos mensajes) al panel de un solo mensaje. */
async function migrateZones(guild) {
  for (const zone of Object.values(db.allZones()).filter((z) => z.guildId === guild.id)) {
    if (!zoneAlive(guild, zone)) continue;
    const text = guild.channels.cache.get(zone.textId);
    const { access, calls, main } = zone.panel ?? {};
    if (access && !main) {
      db.updateZone(zone.id, { panel: { main: access } });
      if (calls) await (await text?.messages.fetch(calls).catch(() => null))?.delete().catch(() => {});
    }
    // Las salas antiguas se llamaban "🔊 Sala N" (Discord ya pone el icono): se quita el emoji repetido
    for (const v of zone.voiceIds.map((id) => guild.channels.cache.get(id))) {
      if (v && /^🔊 Sala \d$/.test(v.name)) v.setName(v.name.replace('🔊 ', '')).catch(() => {});
    }
    await refreshPanel(guild, db.getZone(zone.id)).catch(() => {});
  }
}

// ---------------------------------------------------------------- Panel fijo de #crear-calls

function createPanel(guild) {
  const roles = db.getConfig(guild.id).callRoles ?? [];
  const embed = new EmbedBuilder()
    .setColor(0xe8c66a)
    .setTitle('🔒 Crea tu categoría privada')
    .setDescription(
      'Pulsa **Crear mi categoría** y te monto una categoría con **💬 un chat** y **🔊 dos salas de voz** que solo ves tú.\n\n'
      + '• Te doy el rol **👑 dueño** con todos los permisos dentro.\n'
      + '• Desde el chat de tu categoría eliges quién entra (**🎟️ acceso**) o quién solo lee el chat (**👀 lectura**).\n'
      + '• Puedes meter, mover y echar gente de tus salas, y cambiar los nombres.\n'
      + '• Al **cerrarla** se borra todo: canales y roles.',
    )
    .addFields({ name: 'Quién puede crear', value: `${roles.length ? roles.map((id) => `<@&${id}>`).join(' ') : '*Solo admins*'} · una categoría por persona` });
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('call:crear').setLabel('Crear mi categoría').setEmoji('➕').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('call:mia').setLabel('Ir a la mía').setEmoji('🔎').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('call:cerrar-mia').setLabel('Cerrar la mía').setEmoji('🗑️').setStyle(ButtonStyle.Danger),
  );
  return { embeds: [embed], components: [row], allowedMentions: { parse: [] } };
}

module.exports = {
  createZone, closeZone, sweepEmptyCategories, zoneAlive, channelsOf, zonePanel, peoplePicker, actions, refreshPanel, migrateZones, createPanel, zoneOverwrites, cleanName,
};
