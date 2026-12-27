// /castigo: manda a alguien a la call «⛓️ Castigo» un tiempo (solo admins y la corona).
const {
  SlashCommandBuilder, InteractionContextType, MessageFlags, PermissionFlagsBits, EmbedBuilder,
} = require('discord.js');
const { isAdmin, isCrown } = require('../../permissions');
const castigo = require('../../punish');

const error = (interaction, msg) => interaction.reply({ content: `❌ ${msg}`, flags: MessageFlags.Ephemeral });

module.exports = {
  data: new SlashCommandBuilder()
    .setName('castigo')
    .setDescription('Manda a alguien a la call de castigo un tiempo: escucha pero no habla, y no se puede ir a otra call')
    .setContexts(InteractionContextType.Guild)
    .setDefaultMemberPermissions(PermissionFlagsBits.MoveMembers)
    .addSubcommand((s) => s.setName('poner').setDescription('Castiga a alguien')
      .addUserOption((o) => o.setName('usuario').setDescription('La persona').setRequired(true))
      .addStringOption((o) => o.setName('tiempo').setDescription('Cuánto: 30s, 10m, 2h, 1d… (un número solo = minutos; máximo 24 h)').setRequired(true).setMaxLength(20))
      .addStringOption((o) => o.setName('motivo').setDescription('Por qué (sale en el chat de la call)').setMaxLength(200)))
    .addSubcommand((s) => s.setName('quitar').setDescription('Quita el castigo antes de tiempo')
      .addUserOption((o) => o.setName('usuario').setDescription('La persona').setRequired(true)))
    .addSubcommand((s) => s.setName('lista').setDescription('Ver quién está castigado y cuánto le queda')),

  async execute(interaction) {
    const me = interaction.member;
    if (!isAdmin(me) && !isCrown(me, interaction.guildId)) return error(interaction, 'Solo los **admins** pueden castigar.');
    const { guild } = interaction;
    const sub = interaction.options.getSubcommand();

    if (sub === 'lista') {
      const now = Date.now();
      const entries = Object.entries(castigo.list(guild.id)).filter(([, e]) => e.until > now);
      const embed = new EmbedBuilder().setColor(0xf87171).setTitle(`⛓️ Castigados (${entries.length})`)
        .setDescription(entries.length ? entries.map(([id, e]) => `<@${id}> · le quedan **${castigo.human(e.until - now)}**${e.reason ? ` · *${e.reason}*` : ''}`).join('\n') : 'No hay nadie castigado.');
      return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
    }

    const user = interaction.options.getUser('usuario');
    if (sub === 'quitar') {
      const entry = await castigo.release(guild, user.id, me);
      if (!entry) return error(interaction, `**${user.username}** no está castigado.`);
      return interaction.reply({ content: `🔓 <@${user.id}> ya no está castigado.`, flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
    }

    // poner
    if (user.bot) return error(interaction, 'No se castiga a un bot.');
    const ms = castigo.parseTime(interaction.options.getString('tiempo'));
    if (!ms) return error(interaction, 'Tiempo no válido. Pon algo como **30s**, **10m**, **2h** o **1d** (entre 10 segundos y 24 horas).');
    const member = guild.members.cache.get(user.id) ?? await guild.members.fetch(user.id).catch(() => null);
    if (!member) return error(interaction, `**${user.username}** no está en el servidor.`);
    const r = await castigo.punish(guild, member, { ms, reason: interaction.options.getString('motivo'), by: me }).catch((err) => ({ error: err.message }));
    if (r.error) return error(interaction, `No he podido crear la call de castigo (¿me falta **Gestionar canales**?): ${r.error}`);
    const where = r.moved ? 'Ya está en la call de castigo.'
      : member.voice?.channelId ? '⚠️ No he podido moverle: me falta el permiso **Mover miembros**.'
      : 'Ahora no está en ninguna call: en cuanto entre en una, irá directo al castigo.';
    return interaction.reply({ content: `⛓️ <@${user.id}> castigado **${castigo.human(ms)}** en <#${r.channel.id}>. ${where}\nPara quitárselo antes: \`/castigo quitar\`.`, flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
  },
};
