// Categorías privadas: botones de #crear-calls y paneles del chat de cada categoría.
// customId: "call:acción[:idCategoría]"
const {
  SlashCommandBuilder, InteractionContextType, ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder,
  TextInputBuilder, TextInputStyle, MessageFlags,
} = require('discord.js');
const db = require('../../db');
const { isAdmin, canCreateCalls } = require('../../permissions');
const { createZone, closeZone, zoneAlive, channelsOf, accessView, callsView } = require('../../zones');
const { log } = require('../../log');

const ephemeral = (interaction, content, extra = {}) => {
  const msg = { content, flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] }, ...extra };
  return interaction.replied || interaction.deferred ? interaction.followUp(msg) : interaction.reply(msg);
};

/** Categoría de esta persona, limpiando el registro si alguien la borró a mano. */
async function ownZone(guild, userId) {
  const zone = db.zoneOf(guild.id, userId);
  if (zone && !zoneAlive(guild, zone)) {
    await closeZone(guild, zone);
    return null;
  }
  return zone;
}

function confirmClose(zone) {
  return {
    content: `⚠️ ¿Seguro que quieres cerrar **${zone.name}**? Se borrarán el chat, las dos salas y sus roles. **No se puede deshacer.**`,
    components: [new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`call:cerrar-si:${zone.id}`).setLabel('Sí, cerrar').setStyle(ButtonStyle.Danger),
    )],
  };
}

/** Actualiza el panel de acceso del chat (cuando se da acceso desde el panel de salas). */
async function refreshAccess(guild, zone) {
  const text = guild.channels.cache.get(zone.textId);
  const msg = await text?.messages.fetch(zone.panel?.access).catch(() => null);
  await msg?.edit(accessView(zone)).catch(() => {});
}

const without = (list, id) => list.filter((x) => x !== id);

module.exports = {
  data: new SlashCommandBuilder()
    .setName('call')
    .setDescription('Tu categoría privada (se crea en #crear-calls)')
    .setContexts(InteractionContextType.Guild),

  async execute(interaction) {
    const zone = await ownZone(interaction.guild, interaction.user.id);
    if (zone) return ephemeral(interaction, `🔒 Tu categoría es **${zone.name}**: <#${zone.textId}>. Ahí tienes los menús para dar acceso y mover gente.`);
    const { callsChannel } = db.getConfig(interaction.guildId);
    return ephemeral(interaction, `No tienes ninguna categoría. Créala con el botón de ${callsChannel ? `<#${callsChannel}>` : '#crear-calls'}.`);
  },

  async handleButton(interaction, [action, id]) {
    const { guild, member } = interaction;

    if (action === 'crear') {
      if (!canCreateCalls(member, guild.id)) return ephemeral(interaction, '❌ Solo los **Jefes** pueden crear categorías privadas.');
      const zone = await ownZone(guild, member.id);
      if (zone) return ephemeral(interaction, `Ya tienes una: **${zone.name}** <#${zone.textId}>. Ciérrala antes de crear otra.`);
      return interaction.showModal(new ModalBuilder().setCustomId('call:crear').setTitle('Crear categoría privada').addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder().setCustomId('nombre').setLabel('Nombre de la categoría').setStyle(TextInputStyle.Short)
            .setPlaceholder(`Ej: Call de ${member.displayName}`.slice(0, 100)).setMinLength(1).setMaxLength(25).setRequired(true),
        ),
      ));
    }

    if (action === 'mia') {
      const zone = await ownZone(guild, member.id);
      return ephemeral(interaction, zone ? `🔒 Tu categoría: **${zone.name}** <#${zone.textId}>` : 'No tienes ninguna categoría. Pulsa **Crear mi categoría**.');
    }

    if (action === 'cerrar-mia') {
      const zone = await ownZone(guild, member.id);
      if (!zone) return ephemeral(interaction, 'No tienes ninguna categoría abierta.');
      return ephemeral(interaction, null, confirmClose(zone));
    }

    const zone = db.getZone(id);
    if (!zone) return ephemeral(interaction, '❌ Esta categoría ya no existe.');
    const allowed = member.id === zone.ownerId || isAdmin(member);
    if (!allowed) return ephemeral(interaction, `❌ Solo <@${zone.ownerId}> puede cerrar esta categoría.`);

    if (action === 'cerrar') return ephemeral(interaction, null, confirmClose(zone));

    if (action === 'cerrar-si') {
      await interaction.update({ content: `🗑️ Cerrando **${zone.name}**…`, components: [] });
      log(guild, { title: '🗑️ Categoría privada cerrada', text: `**${zone.name}** de <@${zone.ownerId}>`, user: member, type: 'warn' });
      await closeZone(guild, zone);
      // Si se cerró desde #crear-calls, el mensaje sigue existiendo: se avisa
      if (interaction.channelId !== zone.textId) await interaction.editReply({ content: `✅ **${zone.name}** cerrada: canales y roles borrados.` }).catch(() => {});
    }
  },

  async handleModal(interaction) {
    const { guild, member } = interaction;
    if (!canCreateCalls(member, guild.id)) return ephemeral(interaction, '❌ Solo los **Jefes** pueden crear categorías privadas.');
    if (await ownZone(guild, member.id)) return ephemeral(interaction, 'Ya tienes una categoría. Ciérrala antes de crear otra.');
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    try {
      const zone = await createZone(guild, member, interaction.fields.getTextInputValue('nombre'));
      log(guild, { title: '🔒 Categoría privada creada', text: `**${zone.name}** de <@${member.id}>`, user: member, type: 'ok' });
      return interaction.editReply(`✅ Lista: **${zone.name}** → <#${zone.textId}>\nAhí tienes los menús para dar acceso, meter gente en las salas y cerrarla.`);
    } catch (err) {
      console.error('[call] No pude crear la categoría:', err.message);
      return interaction.editReply('❌ No he podido crearla. Necesito los permisos **Gestionar roles** y **Gestionar canales**.');
    }
  },

  async handleSelect(interaction, [action, id]) {
    const { guild } = interaction;
    let zone = db.getZone(id);
    if (!zone) return ephemeral(interaction, '❌ Esta categoría ya no existe.');
    if (interaction.user.id !== zone.ownerId) return ephemeral(interaction, `❌ Solo <@${zone.ownerId}> (el dueño) puede usar estos menús.`);

    const { voices } = channelsOf(guild, zone);
    const voiceIds = new Set(zone.voiceIds);
    const ids = interaction.values.filter((u) => u !== zone.ownerId && !interaction.users.get(u)?.bot);
    if (!ids.length) return interaction.update(['dar', 'lector', 'quitar'].includes(action) ? accessView(zone) : callsView(zone, '⚠️ Elige a otras personas (ni a ti ni a bots).'));

    const { roles } = zone;
    let { guests, readers } = zone;
    const done = [];
    const problems = [];
    const member = (u) => guild.members.fetch(u).catch(() => null);
    const kickIfInside = async (m) => { if (voiceIds.has(m?.voice?.channelId)) await m.voice.setChannel(null, 'Sin acceso a la categoría').catch(() => {}); };

    for (const u of ids) {
      const m = await member(u);
      if (!m) { problems.push(`<@${u}> no está en el servidor`); continue; }
      try {
        if (action === 'dar') {
          await guild.members.addRole({ user: u, role: roles.guest });
          await guild.members.removeRole({ user: u, role: roles.reader }).catch(() => {});
          guests = [...without(guests, u), u]; readers = without(readers, u);
        } else if (action === 'lector') {
          await guild.members.addRole({ user: u, role: roles.reader });
          await guild.members.removeRole({ user: u, role: roles.guest }).catch(() => {});
          readers = [...without(readers, u), u]; guests = without(guests, u);
          await kickIfInside(m);
        } else if (action === 'quitar') {
          await guild.members.removeRole({ user: u, role: roles.guest }).catch(() => {});
          await guild.members.removeRole({ user: u, role: roles.reader }).catch(() => {});
          guests = without(guests, u); readers = without(readers, u);
          await kickIfInside(m);
        } else if (action === 'sala1' || action === 'sala2') {
          if (!m.voice?.channelId) { problems.push(`<@${u}> no está en ninguna llamada`); continue; }
          if (!guests.includes(u)) {
            await guild.members.addRole({ user: u, role: roles.guest });
            await guild.members.removeRole({ user: u, role: roles.reader }).catch(() => {});
            guests = [...guests, u]; readers = without(readers, u);
          }
          await m.voice.setChannel(voices[action === 'sala1' ? 0 : 1], `Movido por el dueño de ${zone.name}`);
        } else if (action === 'echar') {
          if (!voiceIds.has(m.voice?.channelId)) { problems.push(`<@${u}> no está en tus salas`); continue; }
          await m.voice.setChannel(null, `Echado por el dueño de ${zone.name}`);
        }
        done.push(`<@${u}>`);
      } catch {
        problems.push(`<@${u}>: no he podido (¿me faltan permisos?)`);
      }
    }

    const changedAccess = guests !== zone.guests || readers !== zone.readers;
    zone = db.updateZone(zone.id, { guests, readers });
    const verbs = { dar: '🎟️ Acceso dado a', lector: '👀 Solo lectura para', quitar: '🚫 Acceso quitado a', sala1: '➡️ A la Sala 1:', sala2: '➡️ A la Sala 2:', echar: '👢 Echados:' };
    const note = [done.length ? `${verbs[action]} ${done.join(' ')}` : null, ...problems.map((p) => `⚠️ ${p}`)].filter(Boolean).join('\n');

    if (['dar', 'lector', 'quitar'].includes(action)) return interaction.update(accessView(zone, note));
    await interaction.update(callsView(zone, note));
    if (changedAccess) await refreshAccess(guild, zone);
  },
};
