// Código común de /mute y /unmute.
const {
  SlashCommandBuilder, InteractionContextType, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags,
} = require('discord.js');
const voice = require('../../voice');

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

/** Botones "Mutear/Desmutear a todos" del mensaje. */
async function handleAllButton(interaction, mute) {
  if (!voice.canMute(interaction.member, interaction.guildId)) return ephemeral(interaction, '❌ No tienes permiso para mutear.');
  const result = await voice.setMuteAll(interaction.guild, mute, interaction.user.tag);
  if (!result) return ephemeral(interaction, '❌ No encuentro ningún canal de voz que se llame **Among Us**.');
  return interaction.update({ embeds: [allEmbed(result, mute, interaction.member)], components: [buttons()] });
}

module.exports = { build, run, handleAllButton };
