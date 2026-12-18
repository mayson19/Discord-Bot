const {
  SlashCommandBuilder, InteractionContextType, EmbedBuilder, MessageFlags, ModalBuilder, ActionRowBuilder, TextInputBuilder, TextInputStyle,
} = require('discord.js');
const tt = require('../../tournaments');
const { canOpenSettings } = require('../../permissions');

const MEDALS = ['🥇', '🥈', '🥉'];
const fmt = (n) => n.toLocaleString('es-ES');
const ephemeral = (interaction, content) => interaction.reply({ content, flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });

module.exports = {
  data: new SlashCommandBuilder()
    .setName('torneo')
    .setDescription('Tournament tracker: sube tus resultados de torneos de Fortnite y mira el ranking')
    .setContexts(InteractionContextType.Guild)
    .addSubcommand((s) => s.setName('subir').setDescription('Sube tu puesto en un torneo (lo revisa el staff)')
      .addStringOption((o) => o.setName('tipo').setDescription('Tipo de torneo').setRequired(true)
        .addChoices(...Object.values(tt.TYPES).map((t) => ({ name: `${t.name} (×${t.mult.toFixed(1)})`, value: t.id }))))
      .addIntegerOption((o) => o.setName('puesto').setDescription('Puesto en el que quedaste (1 = ganador)').setRequired(true).setMinValue(1).setMaxValue(100000))
      .addAttachmentOption((o) => o.setName('captura').setDescription('Captura del resultado (obligatoria, menos para el staff)'))
      .addUserOption((o) => o.setName('jugador').setDescription('Solo staff: subir el resultado de otro jugador (sin captura y aprobado directamente)'))
      .addUserOption((o) => o.setName('compañero1').setDescription('Compañero (dúos, tríos o squads)'))
      .addUserOption((o) => o.setName('compañero2').setDescription('Compañero'))
      .addUserOption((o) => o.setName('compañero3').setDescription('Compañero'))
      .addStringOption((o) => o.setName('nombre').setDescription('Nombre o fecha del torneo (opcional), p. ej. «Cash Cup 18/12»').setMaxLength(80)))
    .addSubcommand((s) => s.setName('ranking').setDescription('Ranking de puntos de torneos'))
    .addSubcommand((s) => s.setName('puntos').setDescription('Cómo se calculan los puntos de torneo')),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const guild = interaction.guild;

    if (sub === 'puntos') {
      const { tiers, places } = tt.rulesText();
      const embed = new EmbedBuilder().setColor(0x8b7bff).setTitle('🏁 Tournament tracker · puntos')
        .setDescription(`Puntos = **puntos del puesto × multiplicador del torneo**.\nSube tu resultado con \`/torneo subir\` y una captura; cuenta cuando lo aprueba el staff. En dúos, tríos y squads cada uno se lleva los puntos.`)
        .addFields({ name: '⚡ Multiplicador según el torneo', value: tiers }, { name: '🎯 Puntos según el puesto', value: places });
      return interaction.reply({ embeds: [embed] });
    }

    if (sub === 'ranking') {
      const rows = tt.ranking(interaction.guildId);
      const lines = rows.slice(0, 15).map((r, i) => `${MEDALS[i] ?? `\`#${i + 1}\``} <@${r.id}> — **${fmt(r.points)}** pts · ${r.results} resultado(s) · mejor: ${r.best.type} top ${fmt(r.best.placement)}`);
      const embed = new EmbedBuilder().setColor(0x8b7bff).setTitle('🏁 Ranking de torneos')
        .setDescription(lines.join('\n') || 'Todavía no hay resultados aprobados. Sube el tuyo con `/torneo subir`.')
        .setFooter({ text: '/torneo puntos para ver cómo se calculan' });
      return interaction.reply({ embeds: [embed], allowedMentions: { parse: [] } });
    }

    // subir
    const file = interaction.options.getAttachment('captura');
    const staff = canOpenSettings(interaction.member, interaction.guildId);
    const forUser = interaction.options.getUser('jugador');
    const mates = ['compañero1', 'compañero2', 'compañero3'].map((n) => interaction.options.getUser(n)).filter(Boolean);
    if ([forUser, ...mates].some((u) => u?.bot)) return ephemeral(interaction, '❌ Los bots no juegan torneos.');
    if (forUser && !staff) return ephemeral(interaction, '❌ Solo el staff puede subir resultados de otros jugadores.');
    if (!file && !staff) return ephemeral(interaction, '❌ Falta la captura del resultado.');
    if (file && !file.contentType?.startsWith('image/')) return ephemeral(interaction, '❌ La captura tiene que ser una imagen.');
    if (file && file.size > 8 * 1024 * 1024) return ephemeral(interaction, '❌ La captura pesa demasiado (máximo 8 MB).');
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    let image = null;
    if (file) {
      try {
        image = Buffer.from(await (await fetch(file.url)).arrayBuffer());
      } catch {
        return interaction.editReply('❌ No he podido descargar la captura. Prueba otra vez.');
      }
    }
    try {
      const t = await tt.submit(guild, {
        by: interaction.user.id, teammates: mates.map((u) => u.id), players: forUser ? [forUser.id, ...mates.map((u) => u.id)] : null,
        type: interaction.options.getString('tipo'), placement: interaction.options.getInteger('puesto'), name: interaction.options.getString('nombre'), image,
        staff: staff ? interaction.member : null,
      });
      if (staff) return interaction.editReply(`✅ Resultado #${t.id} añadido y aprobado: **${tt.TYPES[t.type].name} · Top ${fmt(t.placement)}** → **+${fmt(t.points)}** para ${t.players.map((p) => `<@${p}>`).join(' ')}.`);
      return interaction.editReply(`✅ Resultado #${t.id} enviado: **${tt.TYPES[t.type].name} · Top ${fmt(t.placement)}** → **+${fmt(t.points)}** puntos cuando lo apruebe el staff. Te aviso por MD.`);
    } catch (e) {
      if (e.user) return interaction.editReply(`❌ ${e.message}`);
      throw e;
    }
  },

  // Botones del canal de revisión del staff
  async handleButton(interaction, [action, id]) {
    if (!canOpenSettings(interaction.member, interaction.guildId)) return ephemeral(interaction, '❌ Solo el staff puede revisar resultados.');
    if (action === 'rechazar') {
      return interaction.showModal(new ModalBuilder().setCustomId(`torneo:rechazo:${id}`).setTitle(`Rechazar resultado #${id}`)
        .addComponents(new ActionRowBuilder().addComponents(
          new TextInputBuilder().setCustomId('motivo').setLabel('Motivo (le llega al jugador)').setStyle(TextInputStyle.Short)
            .setPlaceholder('Ej: la captura no se ve bien').setMaxLength(200).setRequired(false),
        )));
    }
    if (action === 'aprobar') {
      await interaction.deferUpdate();
      try {
        await tt.review(interaction.guild, id, interaction.member, true);
      } catch (e) {
        if (e.user) return interaction.followUp({ content: `❌ ${e.message}`, flags: MessageFlags.Ephemeral });
        throw e;
      }
    }
  },

  async handleModal(interaction, [action, id]) {
    if (action !== 'rechazo') return;
    if (!canOpenSettings(interaction.member, interaction.guildId)) return ephemeral(interaction, '❌ Solo el staff puede revisar resultados.');
    await interaction.deferUpdate();
    try {
      await tt.review(interaction.guild, id, interaction.member, false, interaction.fields.getTextInputValue('motivo'));
    } catch (e) {
      if (e.user) return interaction.followUp({ content: `❌ ${e.message}`, flags: MessageFlags.Ephemeral });
      throw e;
    }
  },
};
