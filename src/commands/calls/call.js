// Categorías privadas: botones de #crear-calls y el panel (un solo mensaje) del chat de cada categoría.
// customId: "call:acción[:idCategoría]"
const {
  SlashCommandBuilder, InteractionContextType, ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder,
  TextInputBuilder, TextInputStyle, MessageFlags,
} = require('discord.js');
const db = require('../../db');
const { isAdmin, canCreateCalls } = require('../../permissions');
const {
  createZone, closeZone, zoneAlive, channelsOf, zonePanel, peoplePicker, actions, refreshPanel, cleanName,
} = require('../../zones');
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

function renameModal(guild, zone) {
  const { category, text, voices } = channelsOf(guild, zone);
  const input = (id, label, value, max = 100, required = true) => new ActionRowBuilder().addComponents(
    new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(TextInputStyle.Short).setRequired(required).setMaxLength(max).setValue(String(value ?? '')),
  );
  return new ModalBuilder().setCustomId(`call:nombres:${zone.id}`).setTitle('Cambiar nombres').addComponents(
    input('categoria', 'Nombre de la categoría', zone.name, 25),
    input('chat', 'Chat de texto', text?.name ?? 'chat', 100),
    input('sala1', 'Sala de voz 1', voices[0]?.name ?? 'Sala 1', 100),
    input('sala2', 'Sala de voz 2', voices[1]?.name ?? 'Sala 2', 100),
    input('limite', 'Máximo de personas por sala (0 = sin límite)', voices[0]?.userLimit ?? 0, 2),
  );
}

/** Discord solo deja renombrar un canal 2 veces cada 10 minutos: si toca esperar, no se bloquea el panel. */
const withTimeout = (promise, ms = 4000) => Promise.race([promise.then(() => 'ok', () => 'error'), new Promise((ok) => setTimeout(() => ok('slow'), ms))]);

const without = (list, id) => list.filter((x) => x !== id);
const PEOPLE = ['dar', 'lector', 'quitar', 'sala1', 'sala2', 'echar'];

module.exports = {
  data: new SlashCommandBuilder()
    .setName('call')
    .setDescription('Tu categoría privada (se crea en #crear-calls)')
    .setContexts(InteractionContextType.Guild),

  async execute(interaction) {
    const zone = await ownZone(interaction.guild, interaction.user.id);
    if (zone) return ephemeral(interaction, `🔒 Tu categoría es **${zone.name}**: <#${zone.textId}>. Ahí tienes el menú para gestionarla.`);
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
    if (member.id !== zone.ownerId && !isAdmin(member)) return ephemeral(interaction, `❌ Solo <@${zone.ownerId}> puede cerrar esta categoría.`);

    if (action === 'cerrar-si') {
      await interaction.update({ content: `🗑️ Cerrando **${zone.name}**…`, components: [] });
      log(guild, { title: '🗑️ Categoría privada cerrada', text: `**${zone.name}** de <@${zone.ownerId}>`, user: member, type: 'warn' });
      await closeZone(guild, zone);
      // Si se cerró desde #crear-calls, el mensaje sigue existiendo: se avisa
      if (interaction.channelId !== zone.textId) await interaction.editReply({ content: `✅ **${zone.name}** cerrada: canales y roles borrados.` }).catch(() => {});
    }
  },

  async handleModal(interaction, [action, id]) {
    const { guild, member } = interaction;

    if (action === 'nombres') {
      let zone = db.getZone(id);
      if (!zone || interaction.user.id !== zone.ownerId) return ephemeral(interaction, '❌ Solo el dueño puede cambiar los nombres.');
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const { category, text, voices } = channelsOf(guild, zone);
      const value = (k) => interaction.fields.getTextInputValue(k).trim();
      const name = cleanName(value('categoria')) || zone.name;
      const limit = Number(value('limite'));
      const userLimit = Number.isInteger(limit) && limit >= 0 && limit <= 99 ? limit : null;

      const jobs = [];
      const rename = (channel, newName) => {
        if (channel && newName && channel.name !== newName) jobs.push(withTimeout(channel.setName(newName.slice(0, 100), `Cambiado por ${member.user.tag}`)));
      };
      rename(category, `🔒 ${name}`);
      rename(text, value('chat'));
      rename(voices[0], value('sala1'));
      rename(voices[1], value('sala2'));
      if (userLimit !== null) for (const v of voices) if (v && v.userLimit !== userLimit) jobs.push(withTimeout(v.setUserLimit(userLimit)));
      if (name !== zone.name) {
        const roleName = { owner: '👑', guest: '🎟️', reader: '👀' };
        for (const [k, emoji] of Object.entries(roleName)) await guild.roles.cache.get(zone.roles[k])?.setName(`${emoji} ${name}`).catch(() => {});
        zone = db.updateZone(zone.id, { name });
      }
      const results = await Promise.all(jobs);

      const lines = ['✅ Cambios guardados.'];
      if (results.includes('slow')) lines.push('⏳ Discord solo deja cambiar el nombre de un canal **2 veces cada 10 minutos**: alguno se cambiará en un rato, solo.');
      if (results.includes('error')) lines.push('⚠️ Algún cambio no se pudo hacer (¿nombre no válido?).');
      if (userLimit === null) lines.push('⚠️ El límite tiene que ser un número entre 0 y 99: no lo he cambiado.');
      await refreshPanel(guild, zone, '✏️ Nombres actualizados');
      return interaction.editReply(lines.join('\n'));
    }

    // Crear categoría (formulario de #crear-calls)
    if (!canCreateCalls(member, guild.id)) return ephemeral(interaction, '❌ Solo los **Jefes** pueden crear categorías privadas.');
    if (await ownZone(guild, member.id)) return ephemeral(interaction, 'Ya tienes una categoría. Ciérrala antes de crear otra.');
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    try {
      const zone = await createZone(guild, member, interaction.fields.getTextInputValue('nombre'));
      log(guild, { title: '🔒 Categoría privada creada', text: `**${zone.name}** de <@${member.id}>`, user: member, type: 'ok' });
      return interaction.editReply(`✅ Lista: **${zone.name}** → <#${zone.textId}>\nAhí tienes el menú para dar acceso, meter gente en las salas, cambiar nombres y cerrarla.`);
    } catch (err) {
      console.error('[call] No pude crear la categoría:', err.message);
      return interaction.editReply('❌ No he podido crearla. Necesito los permisos **Gestionar roles** y **Gestionar canales**.');
    }
  },

  async handleSelect(interaction, [action, id]) {
    const { guild } = interaction;
    let zone = db.getZone(id);
    if (!zone) return ephemeral(interaction, '❌ Esta categoría ya no existe.');

    // Menú principal del panel
    if (action === 'menu') {
      const resetMenu = () => interaction.message?.edit(zonePanel(guild, zone)).catch(() => {});
      if (interaction.user.id !== zone.ownerId) {
        await ephemeral(interaction, `❌ Solo <@${zone.ownerId}> (el dueño) puede usar este menú.`);
        return resetMenu();
      }
      const choice = interaction.values[0];
      if (choice === 'nombres') await interaction.showModal(renameModal(guild, zone));
      else if (choice === 'cerrar') await ephemeral(interaction, null, confirmClose(zone));
      else if (PEOPLE.includes(choice)) await ephemeral(interaction, null, peoplePicker(guild, zone, choice));
      return resetMenu();
    }

    // Selector de personas (mensaje que solo ve el dueño)
    if (!PEOPLE.includes(action)) return;
    if (interaction.user.id !== zone.ownerId) return ephemeral(interaction, `❌ Solo <@${zone.ownerId}> (el dueño) puede hacer esto.`);

    const { voices } = channelsOf(guild, zone);
    const voiceIds = new Set(zone.voiceIds);
    const ids = interaction.values.filter((u) => u !== zone.ownerId && !interaction.users.get(u)?.bot);
    if (!ids.length) return interaction.update({ content: '⚠️ Elige a otras personas (ni a ti ni a bots).' });

    const { roles } = zone;
    let { guests, readers } = zone;
    const done = [];
    const problems = [];
    const kickIfInside = async (m) => { if (voiceIds.has(m?.voice?.channelId)) await m.voice.setChannel(null, 'Sin acceso a la categoría').catch(() => {}); };
    const giveAccess = async (u) => {
      await guild.members.addRole({ user: u, role: roles.guest });
      await guild.members.removeRole({ user: u, role: roles.reader }).catch(() => {});
      guests = [...without(guests, u), u]; readers = without(readers, u);
    };

    for (const u of ids) {
      const m = await guild.members.fetch(u).catch(() => null);
      if (!m) { problems.push(`<@${u}> no está en el servidor`); continue; }
      try {
        if (action === 'dar') {
          await giveAccess(u);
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
          if (!guests.includes(u)) await giveAccess(u);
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

    zone = db.updateZone(zone.id, { guests, readers });
    const note = [done.length ? `${actions(guild, zone)[action].done} ${done.join(' ')}` : null, ...problems.map((p) => `⚠️ ${p}`)].filter(Boolean).join('\n');
    await interaction.update({ content: note || 'Hecho.', components: [], allowedMentions: { parse: [] } });
    await refreshPanel(guild, zone, note);
  },
};
