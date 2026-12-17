// Categorías privadas que crean los "Jefes" desde #crear-calls.
// Cada una tiene: una categoría con un chat y dos salas de voz, y tres roles propios:
//   👑 dueño (quien la crea), 🎟️ acceso (entra a las salas y escribe) y 👀 lectura (solo lee el chat).
// Al cerrarla se borran los canales y los tres roles.
const {
  ChannelType, PermissionFlagsBits: P, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, UserSelectMenuBuilder,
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
      topic: `Categoría privada de ${owner.displayName}. Solo el dueño puede dar acceso, mover gente y cerrarla.`,
      permissionOverwrites: zoneOverwrites(guild, roles, 'text'),
    }));
    const voices = [];
    for (const n of [1, 2]) {
      voices.push(await mk(guild.channels.create({ name: `🔊 Sala ${n}`, type: ChannelType.GuildVoice, parent: category.id, permissionOverwrites: zoneOverwrites(guild, roles, 'voice'), reason })));
    }
    await guild.members.addRole({ user: owner.id, role: roles.owner, reason });

    const zone = db.createZone({
      guildId: guild.id, ownerId: owner.id, name, roles,
      categoryId: category.id, textId: text.id, voiceIds: voices.map((v) => v.id), createdAt: Date.now(),
    });
    const access = await text.send(accessView(zone));
    const calls = await text.send(callsView(zone));
    await access.pin().catch(() => {});
    db.updateZone(zone.id, { panel: { access: access.id, calls: calls.id } });
    return zone;
  } catch (err) {
    for (const x of made.reverse()) await x.delete?.().catch(() => {});
    throw err;
  }
}

/** Borra canales, categoría y roles de la categoría privada. */
async function closeZone(guild, zone) {
  const { category, text, voices } = channelsOf(guild, zone);
  const reason = 'Categoría privada cerrada';
  for (const ch of [...voices, text, category]) if (ch) await ch.delete(reason).catch(() => {});
  for (const id of Object.values(zone.roles)) await guild.roles.cache.get(id)?.delete(reason).catch(() => {});
  db.deleteZone(zone.id);
}

// ---------------------------------------------------------------- Paneles dentro del chat de la categoría

const list = (ids) => (ids.length ? ids.map((id) => `<@${id}>`).join(' ') : '*Nadie*');
const userSelect = (id, placeholder) => new ActionRowBuilder().addComponents(
  new UserSelectMenuBuilder().setCustomId(id).setPlaceholder(placeholder).setMinValues(1).setMaxValues(10),
);

function accessView(zone, note) {
  const embed = new EmbedBuilder()
    .setColor(0xe8c66a)
    .setTitle(`🎟️ Acceso a ${zone.name}`)
    .setDescription(`Solo <@${zone.ownerId}> puede usar estos menús.${note ? `\n\n${note}` : ''}`)
    .addFields(
      { name: '👑 Dueño', value: `<@${zone.ownerId}>`, inline: true },
      { name: '🎟️ Con acceso (salas + chat)', value: list(zone.guests), inline: true },
      { name: '👀 Solo leen el chat', value: list(zone.readers), inline: true },
    );
  return {
    embeds: [embed],
    components: [
      userSelect(`call:dar:${zone.id}`, '🎟️ Dar acceso (salas + chat)…'),
      userSelect(`call:lector:${zone.id}`, '👀 Dar solo lectura del chat…'),
      userSelect(`call:quitar:${zone.id}`, '🚫 Quitar acceso…'),
    ],
    allowedMentions: { parse: [] },
  };
}

function callsView(zone, note) {
  const embed = new EmbedBuilder()
    .setColor(0x5865f2)
    .setTitle(`🔊 Salas de ${zone.name}`)
    .setDescription(
      'Mete a gente en tus salas, muévela de una a otra o échala.\n'
      + 'Para meter a alguien tiene que estar conectado a alguna llamada. Si no tenía acceso, se lo doy.'
      + (note ? `\n\n${note}` : ''),
    )
    .addFields(
      { name: 'Sala 1', value: `<#${zone.voiceIds[0]}>`, inline: true },
      { name: 'Sala 2', value: `<#${zone.voiceIds[1]}>`, inline: true },
    )
    .setFooter({ text: 'Al cerrar la categoría se borran sus canales y sus roles' });
  return {
    embeds: [embed],
    components: [
      userSelect(`call:sala1:${zone.id}`, '➡️ Meter / mover a la Sala 1…'),
      userSelect(`call:sala2:${zone.id}`, '➡️ Meter / mover a la Sala 2…'),
      userSelect(`call:echar:${zone.id}`, '👢 Echar de las salas…'),
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`call:cerrar:${zone.id}`).setLabel('Cerrar categoría').setEmoji('🗑️').setStyle(ButtonStyle.Danger),
      ),
    ],
    allowedMentions: { parse: [] },
  };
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
      + '• Puedes meter, mover y echar gente de tus salas.\n'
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

module.exports = { createZone, closeZone, zoneAlive, channelsOf, accessView, callsView, createPanel, zoneOverwrites };
