// Canales privados del staff: registro de acciones y copias de seguridad. El bot los crea solo.
const { ChannelType, PermissionFlagsBits } = require('discord.js');
const db = require('./db');

const CATEGORY_NAME = '🔒 Bot · Staff';
const CHANNELS = {
  logChannel: { name: '📋-registro', topic: 'Todo lo que se hace con el bot: resultados, cambios de puntos, ajustes… (solo staff)' },
  backupChannel: { name: '💾-copias', topic: 'Copia diaria de los puntos y la configuración. Para restaurar: /restaurar (solo admins)' },
  settingsChannel: { name: '⚙️-settings', topic: 'Panel de administración del bot siempre a mano (solo staff)' },
  tournamentReviewChannel: { name: '🏁-revisar-torneos', topic: 'Resultados de torneos que suben los jugadores: aprobar o rechazar (solo staff)' },
};

/** Permisos: nadie ve los canales salvo el bot, los admins (Administrador) y los roles de staff. Solo el bot escribe. */
function overwrites(guild) {
  const { staffRoles } = db.getConfig(guild.id);
  return [
    { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
    { id: guild.members.me.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks, PermissionFlagsBits.AttachFiles, PermissionFlagsBits.ReadMessageHistory] },
    ...staffRoles.filter((id) => guild.roles.cache.has(id)).map((id) => ({
      id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory], deny: [PermissionFlagsBits.SendMessages],
    })),
  ];
}

/** Crea los canales que falten (o los recrea si se borraron) y deja sus permisos al día. */
async function ensureStaffChannels(guild) {
  const config = db.getConfig(guild.id);
  const existing = Object.keys(CHANNELS).map((k) => guild.channels.cache.get(config[k])).find(Boolean);
  let category = existing?.parent
    ?? guild.channels.cache.find((c) => c.type === ChannelType.GuildCategory && c.name === CATEGORY_NAME);
  if (!category) {
    category = await guild.channels.create({ name: CATEGORY_NAME, type: ChannelType.GuildCategory, permissionOverwrites: overwrites(guild), reason: 'Canales privados del bot' });
  } else {
    await category.permissionOverwrites.set(overwrites(guild));
  }
  const changes = {};
  for (const [key, def] of Object.entries(CHANNELS)) {
    let channel = guild.channels.cache.get(config[key]);
    if (!channel) {
      channel = await guild.channels.create({ name: def.name, type: ChannelType.GuildText, parent: category.id, topic: def.topic, permissionOverwrites: overwrites(guild), reason: 'Canales privados del bot' });
      changes[key] = channel.id;
    } else {
      await channel.permissionOverwrites.set(overwrites(guild));
    }
  }
  if (Object.keys(changes).length) db.setConfig(guild.id, changes);
}

module.exports = { ensureStaffChannels, overwrites, CATEGORY_NAME };
