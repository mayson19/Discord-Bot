// /admins: quitar Administrador a todos (con todos los demás permisos) y crear la call privada. Solo la corona.
const {
  SlashCommandBuilder, InteractionContextType, MessageFlags, PermissionFlagsBits, ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder,
} = require('discord.js');
const { isCrown } = require('../../permissions');
const ex = require('../../exAdmins');

const deny = (interaction) => interaction.reply({ content: '❌ Solo la 👑 **corona** puede usar esto.', flags: MessageFlags.Ephemeral });
const buttons = (action, label) => new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId(`admins:${action}`).setLabel(label).setStyle(ButtonStyle.Danger),
  new ButtonBuilder().setCustomId('admins:no').setLabel('Cancelar').setStyle(ButtonStyle.Secondary),
);

module.exports = {
  data: new SlashCommandBuilder()
    .setName('admins')
    .setDescription('Quitar Administrador a todos sin quitarles poder, y crear la call privada MegaSigmaPriv67')
    .setContexts(InteractionContextType.Guild)
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((s) => s.setName('quitar').setDescription('Quita Administrador (les deja todo lo demás) y crea la call MegaSigmaPriv67 cerrada para ellos'))
    .addSubcommand((s) => s.setName('restaurar').setDescription('Les devuelve Administrador y deja los canales como estaban')),

  async execute(interaction) {
    if (!isCrown(interaction.member, interaction.guildId)) return deny(interaction);
    const { guild } = interaction;
    const sub = interaction.options.getSubcommand();

    if (sub === 'restaurar') {
      if (!ex.state(guild.id)) return interaction.reply({ content: 'ℹ️ No hay nada que restaurar: no se ha usado `/admins quitar`.', flags: MessageFlags.Ephemeral });
      return interaction.reply({ content: '⚠️ **¿Devolver Administrador** a los roles que lo tenían y dejar los canales como estaban?', components: [buttons('restaurar', 'Sí, devolverlo')], flags: MessageFlags.Ephemeral });
    }

    await guild.members.fetch().catch(() => {});
    const p = ex.preview(guild, interaction.user.id);
    if (!p.roles.length && !p.blocked.length) {
      const lines = [
        ...p.kept.map((r) => `• <@&${r.id}>: solo lo tienes tú, se queda como está.`),
        ...p.bots.map((r) => `• <@&${r.id}>: es el rol de un bot, no se puede cambiar.`),
      ];
      return interaction.reply({
        content: `ℹ️ No hay nadie más con **Administrador** por un rol.${lines.length ? `\nRoles con Administrador que he visto:\n${lines.join('\n')}` : ''}\n`
          + 'Si alguien entra igualmente en todo, puede ser porque es **el dueño del servidor** (ese siempre lo puede todo) o porque tiene un permiso concreto en esa call.',
        flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] },
      });
    }
    const embed = new EmbedBuilder().setColor(0xf87171).setTitle('🛡️ Quitar Administrador')
      .setDescription('Estos roles **pierden Administrador** y pasan a tener **todos los demás permisos**: pueden hacer lo mismo que ahora (banear, gestionar canales y roles, mover gente…), pero ya no se saltan los permisos de las calls.\n'
        + `Se crea la call **🔊 ${ex.PRIVATE_NAME}**, cerrada para ellos (y si entran de alguna forma, el bot les echa). Tú sí puedes entrar.\n`
        + 'En los canales privados y en los que solo escribe el bot se les da acceso, como tenían con Administrador.\n'
        + 'Los roles que solo tienes tú se quedan como están. Si el 👑 lo tiene más gente, también cambia (tú, como dueño, no pierdes nada).\n'
        + 'Se puede deshacer con `/admins restaurar`.')
      .addFields(
        { name: `Roles que cambian (${p.roles.length})`, value: p.roles.map((r) => `<@&${r.id}>`).join(' ') || '—' },
        { name: `Personas afectadas (${p.members.length})`, value: p.members.map((m) => `<@${m.id}>`).join(' ').slice(0, 1000) || '—' },
      );
    if (!p.isOwner && p.roles.some((r) => interaction.member.roles.cache.has(r.id))) {
      embed.addFields({ name: '⚠️ Tú también pierdes Administrador', value: 'No eres el dueño del servidor y tienes uno de estos roles. Te quedan todos los demás permisos y la call privada sigue abierta para ti.' });
    }
    if (p.blocked.length) embed.addFields({ name: '⚠️ No puedo cambiar estos (están por encima de mi rol)', value: `${p.blocked.map((r) => `<@&${r.id}>`).join(' ')}\nSube el rol del bot por encima de ellos en Ajustes del servidor → Roles y vuelve a usar el comando.` });
    if (!p.botIsAdmin) embed.addFields({ name: '⚠️ El bot no tiene Administrador', value: 'Solo puedo darles los permisos que yo tengo. Para que les quede todo, dale Administrador al rol del bot antes.' });
    return interaction.reply({ embeds: [embed], components: p.roles.length ? [buttons('si', 'Sí, quitar Administrador')] : [], flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
  },

  async handleButton(interaction, [action]) {
    if (!isCrown(interaction.member, interaction.guildId)) return deny(interaction);
    if (action === 'no') return interaction.update({ content: 'Cancelado. No se ha cambiado nada.', embeds: [], components: [] });
    await interaction.update({ content: '⏳ Haciendo cambios…', embeds: [], components: [] });
    if (action === 'si') {
      const r = await ex.apply(interaction.guild, interaction.member).catch((e) => ({ error: e.message }));
      if (r.error) return interaction.editReply(`❌ Algo ha fallado: ${r.error}\n¿Tiene el bot **Gestionar roles** y **Gestionar canales**, y su rol está por encima de los demás?`);
      return interaction.editReply(`✅ Hecho. **${r.roles.length}** rol(es) sin Administrador y con todo lo demás.\n🔊 Call privada: <#${r.channel.id}> (ellos no la ven ni pueden entrar).\n🔓 Canales privados abiertos para ellos: **${r.opened}**.${r.failed.length ? `\n⚠️ ${r.failed.join('\n')}` : ''}\nPara deshacerlo: \`/admins restaurar\`.`);
    }
    if (action === 'restaurar') {
      const r = await ex.restore(interaction.guild, interaction.member);
      return interaction.editReply(r ? `✅ Administrador devuelto a **${r.roles.length}** rol(es) y canales como estaban.${r.failed.length ? `\n⚠️ ${r.failed.join('\n')}` : ''}\nLa call **${ex.PRIVATE_NAME}** sigue ahí: bórrala a mano si ya no la quieres.` : 'No había nada que restaurar.');
    }
  },
};
