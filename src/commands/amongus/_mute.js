// Código común de /mute y /unmute.
const {
  SlashCommandBuilder, InteractionContextType, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags,
  UserSelectMenuBuilder,
} = require('discord.js');
const voice = require('../../voice');
const db = require('../../db');

const buttons = () => new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId('mute:all:on').setLabel('Mutear a todos').setEmoji('🔇').setStyle(ButtonStyle.Danger),
  new ButtonBuilder().setCustomId('mute:all:off').setLabel('Desmutear a todos').setEmoji('🔊').setStyle(ButtonStyle.Success),
);

function allEmbed(result, mute, user) {
  const { channel, done, failed } = result;
  return new EmbedBuilder()
    .setColor(mute ? 0xf87171 : 0x4ade80)
    .setTitle(mute ? '🔇 Todos muteados' : '🔊 Todos desmuteados')
    .setDescription(
      `${done} ${done === 1 ? 'persona' : 'personas'} en ${channel}${failed ? ` · ⚠️ ${failed} no se pudieron cambiar` : ''}`
      + (mute ? '\n*Quien entre ahora a la llamada se muteará solo.*' : ''),
    )
    .setFooter({ text: `Por ${user.displayName ?? user.username}` });
}

const ephemeral = (interaction, content) => interaction.reply({ content, flags: MessageFlags.Ephemeral });

function build(mute) {
  const name = mute ? 'mute' : 'unmute';
  const verb = mute ? 'Mutea' : 'Desmutea';
  return new SlashCommandBuilder()
    .setName(name)
    .setDescription(`${verb} en la llamada de Among Us`)
    .setContexts(InteractionContextType.Guild)
    .addSubcommand((s) => s.setName('todos').setDescription(`${verb} a todos los de la llamada Among Us`))
    .addSubcommand((s) => s.setName('usuario').setDescription(`${verb} a una persona`)
      .addUserOption((o) => o.setName('usuario').setDescription('Persona').setRequired(true)));
}

async function run(interaction, mute) {
  if (!voice.canMute(interaction.member, interaction.guildId)) {
    return ephemeral(interaction, '❌ No tienes permiso para mutear.');
  }
  const by = interaction.user.tag;

  if (interaction.options.getSubcommand() === 'todos') {
    const result = await voice.setMuteAll(interaction.guild, mute, by);
    if (!result) return ephemeral(interaction, '❌ No encuentro ningún canal de voz que se llame **Among Us**.');
    return interaction.reply({ embeds: [allEmbed(result, mute, interaction.member)], components: [buttons()] });
  }

  const target = interaction.options.getMember('usuario');
  if (!target?.voice?.channelId) return ephemeral(interaction, '❌ Esa persona no está en ningún canal de voz.');
  try {
    await voice.setMute(target, mute, by);
  } catch {
    return ephemeral(interaction, '❌ No he podido. ¿Tengo el permiso **Silenciar miembros** y mi rol está por encima del suyo?');
  }
  return interaction.reply({ content: `${mute ? '🔇' : '🔊'} ${target} ${mute ? 'muteado' : 'desmuteado'}.`, allowedMentions: { parse: [] } });
}

/** Mensaje fijo del canal #amongus. `note` = lo último que se ha hecho. */
function panelView(guild, note) {
  const channel = voice.findChannel(guild);
  const embed = new EmbedBuilder()
    .setColor(0xf87171)
    .setTitle('🔇 Among Us · muteo')
    .setDescription(
      `Llamada: ${channel ? `${channel}` : '⚠️ *No hay ningún canal de voz que se llame «Among Us»*'}\n\n`
      + '• **Mutear a todos**: mutea a todos los de la llamada. Quien entre después se mutea solo.\n'
      + '• **Desmutear a todos**: les devuelve la voz.\n'
      + '• En el menú eliges a alguien: si está muteado se desmutea, y si no, se mutea.',
    )
    .setFooter({ text: 'Lo pueden usar los admins, el staff y quien tenga «Silenciar miembros»' });
  if (note) embed.addFields({ name: 'Última acción', value: note });
  const select = new ActionRowBuilder().addComponents(
    new UserSelectMenuBuilder().setCustomId('mute:user').setPlaceholder('🎙️ Mutear / desmutear a alguien…').setMinValues(1).setMaxValues(10),
  );
  return { embeds: [embed], components: [buttons(), select], allowedMentions: { parse: [] } };
}

const isPanel = (interaction) => interaction.message?.id && interaction.message.id === db.getConfig(interaction.guildId).panels?.amongus;
const byName = (interaction) => interaction.member.displayName ?? interaction.user.username;

/** Botones "Mutear/Desmutear a todos" (del mensaje de /mute o del panel fijo). */
async function handleAllButton(interaction, mute) {
  if (!voice.canMute(interaction.member, interaction.guildId)) return ephemeral(interaction, '❌ No tienes permiso para mutear.');
  const result = await voice.setMuteAll(interaction.guild, mute, interaction.user.tag);
  if (!result) return ephemeral(interaction, '❌ No encuentro ningún canal de voz que se llame **Among Us**.');
  if (isPanel(interaction)) {
    const { done, failed } = result;
    const note = `${mute ? '🔇 Todos muteados' : '🔊 Todos desmuteados'} (${done} ${done === 1 ? 'persona' : 'personas'}${failed ? `, ⚠️ ${failed} sin cambiar` : ''}) · por ${byName(interaction)}`;
    return interaction.update(panelView(interaction.guild, note));
  }
  return interaction.update({ embeds: [allEmbed(result, mute, interaction.member)], components: [buttons()] });
}

/** Menú del panel: mutea o desmutea (lo contrario de como esté) a las personas elegidas. */
async function handleUserSelect(interaction) {
  if (!voice.canMute(interaction.member, interaction.guildId)) return ephemeral(interaction, '❌ No tienes permiso para mutear.');
  const lines = [];
  for (const id of interaction.values) {
    const m = await interaction.guild.members.fetch(id).catch(() => null);
    if (!m?.voice?.channelId) { lines.push(`⚠️ <@${id}> no está en llamada`); continue; }
    const mute = !m.voice.serverMute;
    await voice.setMute(m, mute, interaction.user.tag)
      .then(() => lines.push(`${mute ? '🔇' : '🔊'} <@${id}> ${mute ? 'muteado' : 'desmuteado'}`), () => lines.push(`❌ <@${id}>: no he podido`));
  }
  return interaction.update(panelView(interaction.guild, `${lines.join('\n')}\n*por ${byName(interaction)}*`));
}

module.exports = { build, run, handleAllButton, handleUserSelect, panelView };
