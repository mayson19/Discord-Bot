// /mote: motes fijos (solo admins y la corona). Si la persona se lo cambia, el bot se lo vuelve a poner.
const {
  SlashCommandBuilder, InteractionContextType, MessageFlags, PermissionFlagsBits, EmbedBuilder,
} = require('discord.js');
const { isAdmin, isCrown } = require('../../permissions');
const motes = require('../../nicknames');

const error = (interaction, msg) => interaction.reply({ content: `❌ ${msg}`, flags: MessageFlags.Ephemeral });

module.exports = {
  data: new SlashCommandBuilder()
    .setName('mote')
    .setDescription('Pon un mote fijo a alguien: si se lo cambia, el bot se lo vuelve a poner')
    .setContexts(InteractionContextType.Guild)
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageNicknames)
    .addSubcommand((s) => s.setName('poner').setDescription('Pone un mote fijo a alguien')
      .addUserOption((o) => o.setName('usuario').setDescription('La persona').setRequired(true))
      .addStringOption((o) => o.setName('mote').setDescription('El mote (máximo 32 caracteres)').setRequired(true).setMaxLength(32)))
    .addSubcommand((s) => s.setName('quitar').setDescription('Quita el mote fijo (vuelve a su nombre y ya se lo puede cambiar)')
      .addUserOption((o) => o.setName('usuario').setDescription('La persona').setRequired(true)))
    .addSubcommand((s) => s.setName('lista').setDescription('Ver quién tiene mote fijo')),

  async execute(interaction) {
    const me = interaction.member;
    if (!isAdmin(me) && !isCrown(me, interaction.guildId)) return error(interaction, 'Solo los **admins** pueden poner motes.');
    const { guild } = interaction;
    const sub = interaction.options.getSubcommand();

    if (sub === 'lista') {
      const entries = Object.entries(motes.list(guild.id));
      const embed = new EmbedBuilder().setColor(0xe8c66a).setTitle(`🏷️ Motes fijos (${entries.length})`)
        .setDescription(entries.length ? entries.map(([id, e]) => `<@${id}> → **${e.nick}**`).join('\n').slice(0, 4000) : 'Nadie tiene mote fijo.');
      return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
    }

    const user = interaction.options.getUser('usuario');
    if (sub === 'quitar') {
      const entry = await motes.remove(guild, user.id, me);
      if (!entry) return error(interaction, `**${user.username}** no tiene mote fijo.`);
      return interaction.reply({ content: `✅ Quitado el mote **${entry.nick}** a <@${user.id}>. Vuelve a su nombre y ya se lo puede cambiar.`, flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
    }

    // poner
    if (user.bot) return error(interaction, 'No se le pone mote a un bot.');
    const nick = interaction.options.getString('mote').trim();
    if (!nick) return error(interaction, 'El mote no puede estar vacío.');
    const member = guild.members.cache.get(user.id) ?? await guild.members.fetch(user.id).catch(() => null);
    if (!member) return error(interaction, `**${user.username}** no está en el servidor.`);
    if (member.id !== me.id && me.id !== guild.ownerId && member.roles.highest.comparePositionTo(me.roles.highest) >= 0) {
      return error(interaction, `**${user.username}** tiene un rol igual o más alto que el tuyo.`);
    }
    const r = await motes.set(member, nick, me);
    if (r.error) return error(interaction, r.error);
    const watch = interaction.client.membersIntent
      ? 'Si se lo cambia, se lo vuelvo a poner al momento.'
      : '⚠️ Falta activar **Server Members Intent** en el Developer Portal: sin eso no me entero de cuándo se lo cambia (solo se lo vuelvo a poner al reiniciar el bot).';
    return interaction.reply({ content: `🏷️ Ahora <@${user.id}> se llama **${nick}**. ${watch}\nPara quitárselo: \`/mote quitar\`.`, flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
  },
};
