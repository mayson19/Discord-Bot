// Mensajes fijos con botones en sus canales: ⚙️-settings, #amongus, #crear-calls y #crear-partida.
// El bot crea los canales si faltan y, al arrancar, actualiza el mensaje (o lo vuelve a mandar si se borró).
const { ChannelType, PermissionFlagsBits: P } = require('discord.js');
const db = require('./db');
const { overwrites: staffOverwrites, CATEGORY_NAME } = require('./staffChannels');

const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const findText = (guild, wanted) => guild.channels.cache.find((c) => c.type === ChannelType.GuildText && norm(c.name) === norm(wanted));
const BOT_ALLOW = [P.ViewChannel, P.SendMessages, P.EmbedLinks, P.ReadMessageHistory];

/** Rol de quienes pueden crear calls: si no hay ninguno configurado, se usa el rol "Jefes" (o se crea). */
async function ensureCallRoles(guild) {
  const { callRoles } = db.getConfig(guild.id);
  if (callRoles !== null) return callRoles;
  const role = guild.roles.cache.find((r) => /jefe/i.test(r.name))
    ?? await guild.roles.create({ name: 'Jefes', color: 0xe8c66a, reason: 'Rol que puede crear categorías privadas en #crear-calls' });
  db.setConfig(guild.id, { callRoles: [role.id] });
  return [role.id];
}

/** #crear-calls: lo ven los Jefes, el staff y los admins. Solo escribe el bot. */
function callsOverwrites(guild) {
  const { callRoles, staffRoles } = db.getConfig(guild.id);
  const see = [...new Set([...(callRoles ?? []), ...staffRoles])].filter((id) => guild.roles.cache.has(id));
  return [
    { id: guild.roles.everyone.id, deny: [P.ViewChannel, P.SendMessages] },
    { id: guild.members.me.id, allow: BOT_ALLOW },
    ...see.map((id) => ({ id, allow: [P.ViewChannel, P.ReadMessageHistory], deny: [P.SendMessages] })),
  ];
}

/** #amongus (si lo crea el bot): staff y Jefes, que también pueden mutear. */
function amongusOverwrites(guild) {
  const jefes = (db.getConfig(guild.id).callRoles ?? []).filter((id) => guild.roles.cache.has(id));
  return [...staffOverwrites(guild), ...jefes.map((id) => ({ id, allow: [P.ViewChannel, P.ReadMessageHistory], deny: [P.SendMessages] }))];
}

/** Publica o actualiza el mensaje fijo de un panel. */
async function upsertPanel(guild, key, channel, payload) {
  const { panels } = db.getConfig(guild.id);
  const old = panels?.[key] ? await channel.messages.fetch(panels[key]).catch(() => null) : null;
  if (old) {
    await old.edit(payload);
    return;
  }
  const msg = await channel.send(payload);
  db.setConfig(guild.id, { panels: { ...db.getConfig(guild.id).panels, [key]: msg.id } });
}

async function ensurePanels(guild) {
  // Se cargan aquí para evitar dependencias circulares
  const settings = require('./commands/partidas/settings');
  const mute = require('./commands/amongus/_mute');
  const { createPanel, migrateZones, sweepEmptyCategories } = require('./zones');
  const errors = [];
  const step = (name, fn) => fn().catch((e) => errors.push(`${name}: ${e.message}`));

  // Primero el rol de los Jefes: lo usan #amongus, #crear-calls y #crear-partida
  await step('jefes', () => ensureCallRoles(guild));

  // ⚙️-settings (lo crea ensureStaffChannels dentro de la categoría privada)
  await step('settings', async () => {
    const ch = guild.channels.cache.get(db.getConfig(guild.id).settingsChannel);
    if (ch) await upsertPanel(guild, 'settings', ch, settings.panelMessage(guild));
  });

  // #amongus: si ya existe uno se usa tal cual; si no, se crea privado para el staff
  await step('amongus', async () => {
    let ch = guild.channels.cache.get(db.getConfig(guild.id).amongusChannel) ?? findText(guild, 'amongus');
    if (!ch) {
      const parent = guild.channels.cache.find((c) => c.type === ChannelType.GuildCategory && c.name === CATEGORY_NAME);
      ch = await guild.channels.create({
        name: 'amongus', type: ChannelType.GuildText, parent: parent?.id, topic: 'Panel para mutear la llamada de Among Us',
        permissionOverwrites: amongusOverwrites(guild), reason: 'Panel de Among Us',
      });
    } else if (ch.parent?.name === CATEGORY_NAME) {
      await ch.permissionOverwrites.set(amongusOverwrites(guild)); // el que creó el bot: staff y Jefes
    }
    db.setConfig(guild.id, { amongusChannel: ch.id });
    await upsertPanel(guild, 'amongus', ch, mute.panelView(guild));
  });

  // #crear-calls: solo para los Jefes
  await step('crear-calls', async () => {
    await ensureCallRoles(guild);
    let ch = guild.channels.cache.get(db.getConfig(guild.id).callsChannel) ?? findText(guild, 'crear-calls');
    if (!ch) {
      ch = await guild.channels.create({
        name: 'crear-calls', type: ChannelType.GuildText, topic: 'Crea tu categoría privada con dos salas de voz y un chat',
        permissionOverwrites: callsOverwrites(guild), reason: 'Canal para crear categorías privadas',
      });
    } else {
      await ch.permissionOverwrites.set(callsOverwrites(guild));
    }
    db.setConfig(guild.id, { callsChannel: ch.id });
    await upsertPanel(guild, 'calls', ch, createPanel(guild));
  });

  // #crear-partida: lo ve todo el mundo (ahí salen las partidas), solo escribe el bot y solo los Jefes crean
  await step('crear-partida', async () => {
    let ch = guild.channels.cache.get(db.getConfig(guild.id).gamesChannel) ?? findText(guild, 'crear-partida');
    if (!ch) {
      ch = await guild.channels.create({
        name: 'crear-partida', type: ChannelType.GuildText, topic: 'Los Jefes crean aquí las partidas con botones',
        permissionOverwrites: [
          { id: guild.roles.everyone.id, allow: [P.ViewChannel, P.ReadMessageHistory], deny: [P.SendMessages] },
          { id: guild.members.me.id, allow: BOT_ALLOW },
        ],
        reason: 'Canal para crear partidas',
      });
    }
    db.setConfig(guild.id, { gamesChannel: ch.id });
    await upsertPanel(guild, 'games', ch, require('./commands/partidas/_panelPartida').panelMessage(guild));
  });

  // Paneles de las categorías privadas que ya existen (pasa las antiguas a un solo mensaje)
  await step('categorías', () => migrateZones(guild));
  await step('limpieza', () => sweepEmptyCategories(guild));
  await step('salón de la fama', () => require('./hall').ensureHallChannel(guild));
  // El canal de bienvenidas solo hace falta si Discord nos avisa de quién entra
  if (guild.client?.membersIntent && db.getConfig(guild.id).welcomeEnabled) await step('bienvenida', () => require('./welcome').ensureWelcomeChannel(guild));

  if (errors.length) throw new Error(errors.join(' · '));
}

module.exports = { ensurePanels };
