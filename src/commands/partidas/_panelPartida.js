// Mensaje fijo de #crear-partida: los Jefes crean partidas con botones, sin escribir /game.
// customId: "game:panel:<formato>", "game:panelmodo:<formato>", "game:paneljug:<formato>:<modo>"
const {
  EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder, UserSelectMenuBuilder, MessageFlags,
} = require('discord.js');
const db = require('../../db');
const { canCreateCalls: isJefe } = require('../../permissions');
const { makeTeams } = require('../../teams');

const FORMATS = [2, 4, 6, 8, 10];
const MODES = {
  aleatorio: { label: 'Equipos aleatorios', emoji: '🎲' },
  equilibrado: { label: 'Equipos equilibrados por puntos', emoji: '⚖️' },
};

function panelMessage(guild) {
  const roles = db.getConfig(guild.id).callRoles ?? [];
  const embed = new EmbedBuilder()
    .setColor(0xe8c66a)
    .setTitle('🎮 Crear partida')
    .setDescription(
      'Pulsa el formato, elige si los equipos van **🎲 aleatorios** o **⚖️ equilibrados** y marca a los jugadores.\n'
      + 'La partida se publica aquí con sus botones de resultado, mover a las calls y cancelar.',
    )
    .addFields({ name: 'Quién puede crear', value: roles.length ? roles.map((id) => `<@&${id}>`).join(' ') : '*Solo admins*' });
  const row = new ActionRowBuilder().addComponents(FORMATS.map((n) =>
    new ButtonBuilder().setCustomId(`game:panel:${n}`).setLabel(`${n}s · ${n / 2} vs ${n / 2}`).setStyle(ButtonStyle.Primary)));
  return { embeds: [embed], components: [row], allowedMentions: { parse: [] } };
}

function pickerView(format, mode, note) {
  const embed = new EmbedBuilder()
    .setColor(0xd4d4d8)
    .setTitle(`🎮 Nueva partida ${format}s`)
    .setDescription(`${MODES[mode].emoji} ${MODES[mode].label}\nMarca a los **${format} jugadores** en el menú de abajo y se crea al momento.${note ? `\n\n${note}` : ''}`);
  return {
    content: '',
    embeds: [embed],
    components: [
      new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId(`game:panelmodo:${format}`)
        .addOptions(Object.entries(MODES).map(([value, m]) => ({ value, label: m.label, emoji: m.emoji, default: value === mode })))),
      new ActionRowBuilder().addComponents(new UserSelectMenuBuilder().setCustomId(`game:paneljug:${format}:${mode}`)
        .setPlaceholder(`👥 Elige a los ${format} jugadores…`).setMinValues(format).setMaxValues(format)),
    ],
  };
}

const deny = (interaction) => interaction.reply({ content: '❌ Solo los **Jefes** pueden crear partidas desde aquí.', flags: MessageFlags.Ephemeral });

async function handleButton(interaction, format) {
  if (!isJefe(interaction.member, interaction.guildId)) return deny(interaction);
  const n = Number(format);
  if (!FORMATS.includes(n)) return;
  return interaction.reply({ ...pickerView(n, 'aleatorio'), flags: MessageFlags.Ephemeral });
}

async function handleSelect(interaction, [action, format, mode], newGame) {
  if (!isJefe(interaction.member, interaction.guildId)) return deny(interaction);
  const n = Number(format);
  if (action === 'panelmodo') return interaction.update(pickerView(n, interaction.values[0]));

  // paneljug: crear la partida
  const ids = interaction.values;
  const error = ids.some((id) => interaction.users.get(id)?.bot) ? '❌ Los bots no pueden jugar.'
    : ids.length !== n ? `❌ Para un ${n}s hacen falta **${n}** jugadores.`
    : null;
  if (error) return interaction.update(pickerView(n, mode, error));

  const { game, payload } = newGame(interaction, { creatorId: interaction.user.id, format: n, mode, teams: makeTeams(ids, { mode, guildId: interaction.guildId }) });
  await interaction.update({ content: `✅ Partida **#${game.id}** creada.`, embeds: [], components: [] });
  await interaction.channel.send({ content: `🎮 Partida creada por <@${interaction.user.id}>: ${ids.map((id) => `<@${id}>`).join(' ')}`, ...payload });
}

module.exports = { panelMessage, handleButton, handleSelect };
