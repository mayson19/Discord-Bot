const {
  SlashCommandBuilder, InteractionContextType, ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, PermissionFlagsBits,
} = require('discord.js');
const db = require('../../db');
const { isCrown } = require('../../permissions');
const { sendBackup } = require('../../backup');
const { syncTop3 } = require('../../top3');
const { log } = require('../../log');

const pending = new Map(); // userId -> datos de la copia esperando confirmación

module.exports = {
  data: new SlashCommandBuilder()
    .setName('restaurar')
    .setDescription('Restaura una copia de seguridad de los puntos (solo la corona)')
    .setContexts(InteractionContextType.Guild)
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addAttachmentOption((o) => o.setName('archivo').setDescription('El archivo .json del canal de copias').setRequired(true)),

  async execute(interaction) {
    if (!isCrown(interaction.member, interaction.guildId)) return interaction.reply({ content: '❌ Solo la **corona** puede restaurar copias.', flags: MessageFlags.Ephemeral });
    const file = interaction.options.getAttachment('archivo');
    let data;
    try {
      if (file.size > 20 * 1024 * 1024) throw new Error('El archivo es demasiado grande.');
      const res = await fetch(file.url);
      data = JSON.parse(await res.text());
      if (!data.games || !data.points) throw new Error('El archivo no es una copia del bot.');
    } catch (err) {
      return interaction.reply({ content: `❌ No puedo leer esa copia: ${err.message}`, flags: MessageFlags.Ephemeral });
    }
    pending.set(interaction.user.id, data);
    const players = Object.keys(data.points[interaction.guildId] ?? {}).length;
    const games = Object.values(data.games).filter((g) => g.guildId === interaction.guildId && g.status === 'terminada').length;
    return interaction.reply({
      content: `⚠️ **¿Restaurar esta copia?** Tiene **${players} jugadores** y **${games} partidas**.\nSe sustituirán los puntos y la configuración actuales (antes se guarda una copia de lo actual, por si acaso).`,
      components: [new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('restaurar:si').setLabel('Sí, restaurar').setStyle(ButtonStyle.Danger),
        new ButtonBuilder().setCustomId('restaurar:no').setLabel('Cancelar').setStyle(ButtonStyle.Secondary),
      )],
      flags: MessageFlags.Ephemeral,
    });
  },

  async handleButton(interaction, [action]) {
    const data = pending.get(interaction.user.id);
    pending.delete(interaction.user.id);
    if (action === 'no' || !data) return interaction.update({ content: 'Restauración cancelada.', components: [] });
    if (!isCrown(interaction.member, interaction.guildId)) return interaction.update({ content: '❌ Solo la **corona** puede restaurar copias.', components: [] });

    await interaction.update({ content: '⏳ Restaurando…', components: [] });
    await sendBackup(interaction.guild, 'Copia antes de restaurar otra');
    // Se conservan los canales privados actuales para que el registro y las copias sigan funcionando
    // Los canales del bot y las categorías privadas que existen ahora se mantienen
    const { logChannel, backupChannel, settingsChannel, amongusChannel, callsChannel, gamesChannel, panels, hallChannel, welcomeChannel, weeklyRole, championRole } = db.getConfig(interaction.guildId);
    const zones = { ...db.allZones() };
    const nextZoneId = db.getMeta('nextZoneId');
    const board = db.getMeta(`hallBoard:${interaction.guildId}`); // mensajes de la tabla del salón de la fama (para no repetirlos)
    db.importAll({ ...data, zones });
    db.setMeta('nextZoneId', nextZoneId);
    if (board) db.setMeta(`hallBoard:${interaction.guildId}`, board);
    db.setConfig(interaction.guildId, { logChannel, backupChannel, settingsChannel, amongusChannel, callsChannel, gamesChannel, panels, hallChannel, welcomeChannel, weeklyRole, championRole });
    await syncTop3(interaction.guild);
    log(interaction.guild, { title: '♻️ Copia de seguridad restaurada', user: interaction.member, type: 'danger' });
    return interaction.editReply('✅ Copia restaurada. Ya están los puntos y la configuración de esa copia.');
  },
};
