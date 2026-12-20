// /blacklist: lista negra del servidor (solo admins y la corona).
const {
  SlashCommandBuilder, InteractionContextType, MessageFlags, PermissionFlagsBits, EmbedBuilder,
} = require('discord.js');
const { isAdmin, isCrown } = require('../../permissions');
const blacklist = require('../../blacklist');

const error = (interaction, msg) => interaction.reply({ content: `❌ ${msg}`, flags: MessageFlags.Ephemeral });

/** El usuario del comando: por la opción «usuario» o por su ID (para quien ya no está en el servidor). */
async function target(interaction) {
  const user = interaction.options.getUser('usuario');
  if (user) return user;
  const id = interaction.options.getString('id')?.replace(/\D/g, '');
  if (!id) return null;
  return interaction.client.users.fetch(id).catch(() => null);
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('blacklist')
    .setDescription('Lista negra: banea a alguien y no le deja volver a entrar aunque le quiten el ban')
    .setContexts(InteractionContextType.Guild)
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
    .addSubcommand((s) => s.setName('añadir').setDescription('Mete a alguien en la lista negra (le llega un mensaje privado y se le banea)')
      .addUserOption((o) => o.setName('usuario').setDescription('La persona'))
      .addStringOption((o) => o.setName('id').setDescription('O su ID de Discord, si ya no está en el servidor'))
      .addStringOption((o) => o.setName('motivo').setDescription('Se le dice en el mensaje privado').setMaxLength(500))
      .addAttachmentOption((o) => o.setName('gif').setDescription('Un GIF o imagen que le llega con el mensaje privado'))
      .addStringOption((o) => o.setName('enlace_gif').setDescription('O el enlace de un GIF (Tenor, Giphy…)').setMaxLength(500)))
    .addSubcommand((s) => s.setName('quitar').setDescription('Saca a alguien de la lista negra y le quita el ban')
      .addUserOption((o) => o.setName('usuario').setDescription('La persona'))
      .addStringOption((o) => o.setName('id').setDescription('O su ID de Discord')))
    .addSubcommand((s) => s.setName('lista').setDescription('Ver quién está en la lista negra')),

  async execute(interaction) {
    const me = interaction.member;
    if (!isAdmin(me) && !isCrown(me, interaction.guildId)) return error(interaction, 'Solo los **admins** pueden usar la lista negra.');
    const sub = interaction.options.getSubcommand();
    const { guild } = interaction;

    if (sub === 'lista') {
      const entries = Object.entries(blacklist.list(guild.id));
      const embed = new EmbedBuilder().setColor(0xb91c1c).setTitle(`🚫 Lista negra (${entries.length})`)
        .setDescription(entries.length
          ? entries.map(([id, e]) => `<@${id}> · ${e.tag}${e.reason ? ` · *${e.reason.slice(0, 80)}*` : ''} · <t:${Math.floor(e.at / 1000)}:d>`).join('\n').slice(0, 4000)
          : 'No hay nadie.');
      return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
    }

    const user = await target(interaction);
    if (!user) return error(interaction, 'Elige a la persona en **usuario** o pon su **ID**.');

    if (sub === 'quitar') {
      const r = await blacklist.remove(guild, user.id, { by: me });
      if (!r) return error(interaction, `**${user.username}** no está en la lista negra.`);
      return interaction.reply({ content: `✅ **${user.username}** ya no está en la lista negra${r.unbanned ? ' y le he quitado el ban' : ''}. Puede volver a entrar.`, flags: MessageFlags.Ephemeral });
    }

    // añadir
    if (user.id === me.id) return error(interaction, 'No puedes meterte a ti mismo.');
    if (user.id === interaction.client.user.id || user.bot) return error(interaction, 'No se puede meter a un bot.');
    if (user.id === guild.ownerId) return error(interaction, 'No se puede meter al dueño del servidor.');
    if (blacklist.isBlacklisted(guild.id, user.id)) return error(interaction, `**${user.username}** ya está en la lista negra.`);
    const member = guild.members.cache.get(user.id) ?? await guild.members.fetch(user.id).catch(() => null);
    if (member && me.id !== guild.ownerId && member.roles.highest.comparePositionTo(me.roles.highest) >= 0) {
      return error(interaction, `**${user.username}** tiene un rol igual o más alto que el tuyo.`);
    }
    if (member && !member.bannable) return error(interaction, `No puedo banear a **${user.username}**: su rol está por encima del mío o me falta el permiso **Banear miembros**.`);

    const linkText = interaction.options.getString('enlace_gif');
    const gifUrl = linkText ? blacklist.cleanLink(linkText) : null;
    if (linkText && !gifUrl) return error(interaction, 'El **enlace_gif** no es un enlace válido. Cópialo entero (empieza por https://).');
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    let gif = null;
    const attachment = interaction.options.getAttachment('gif');
    if (attachment) {
      const saved = await blacklist.saveGif(user.id, attachment);
      if (saved.error) return interaction.editReply(`❌ ${saved.error}`);
      gif = saved.file;
    }
    const reason = interaction.options.getString('motivo');
    const r = await blacklist.add(guild, user, { reason, by: me, gif, gifUrl });
    return interaction.editReply(`🚫 **${user.username}** está en la lista negra.\n`
      + `${r.banned ? '🔨 Baneado.' : `⚠️ No he podido banearle (${r.banError}). Si entra, le echaré igualmente.`}\n`
      + `${r.dm ? `📩 Le ha llegado el mensaje privado${gif || gifUrl ? ' con el GIF' : ''}.` : '📭 No le ha llegado el mensaje privado (tiene los MD cerrados o no comparte servidor con el bot).'}\n`
      + 'Si alguien le quita el ban, el bot le vuelve a banear. Para dejarle volver: `/blacklist quitar`.');
  },
};
