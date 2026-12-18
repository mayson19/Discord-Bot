// Mensaje fijo de #crear-partida: los Jefes crean partidas con botones, sin escribir /game.
// customId: "game:panel:<formato>", "game:panelmodo:<formato>", "game:paneljug:<formato>:<modo>"
// Desde la call: "game:panelcall" (abre la lista), "game:callquita", "game:callmodo" (menús), "game:callok", "game:callre" (botones)
const {
  EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder, UserSelectMenuBuilder, MessageFlags,
} = require('discord.js');
const db = require('../../db');
const { canCreateCalls: isJefe } = require('../../permissions');
const { makeTeams } = require('../../teams');
const { voicePlayers } = require('../../voicePlayers');
const skill = require('../../skill');

const FORMATS = [2, 4, 6, 8, 10];
const MODES = {
  aleatorio: { label: 'Equipos aleatorios', emoji: '🎲' },
  equilibrado: { label: 'Equipos equilibrados por nivel', emoji: '⚖️' },
};

function panelMessage(guild) {
  const roles = db.getConfig(guild.id).callRoles ?? [];
  const embed = new EmbedBuilder()
    .setColor(0xe8c66a)
    .setTitle('🎮 Crear partida')
    .setDescription(
      'Pulsa **🔊 Con la gente de la call** y el bot añade a los que están en la call; quitas a quien no juegue y listo.\n'
      + 'O pulsa el formato, elige si los equipos van **🎲 aleatorios** o **⚖️ equilibrados por nivel** y marca a los jugadores.\n'
      + 'La partida se publica aquí con sus botones de resultado, mover a las calls y cancelar.',
    )
    .addFields({ name: 'Quién puede crear', value: roles.length ? roles.map((id) => `<@&${id}>`).join(' ') : '*Solo admins*' });
  const row = new ActionRowBuilder().addComponents(FORMATS.map((n) =>
    new ButtonBuilder().setCustomId(`game:panel:${n}`).setLabel(`${n}s · ${n / 2} vs ${n / 2}`).setStyle(ButtonStyle.Primary)));
  const callRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('game:panelcall').setLabel('Con la gente de la call').setEmoji('🔊').setStyle(ButtonStyle.Success));
  return { embeds: [embed], components: [callRow, row], allowedMentions: { parse: [] } };
}

// ------------------------------------------------------------ Crear con la gente de la call
// Lo que lleva elegido cada Jefe (se borra a los 15 minutos)
const sessions = new Map();
const MAX_OPTIONS = 25; // Discord no deja más opciones en un menú

function readCall(interaction, mode = 'equilibrado') {
  const { channel, members } = voicePlayers(interaction.guild, interaction.member);
  const people = members.slice(0, MAX_OPTIONS).map((m) => ({ id: m.id, name: m.displayName }));
  const s = { guildId: interaction.guildId, people, picked: people.map((p) => p.id), mode, channel, at: Date.now() };
  sessions.set(interaction.user.id, s);
  for (const [k, v] of sessions) if (Date.now() - v.at > 15 * 60 * 1000) sessions.delete(k);
  return s;
}

const callProblem = (n) => (n < 2 ? 'Hacen falta al menos **2** jugadores.'
  : n > 10 ? `Sois **${n}**: el máximo es **10**. Quita a ${n - 10}.`
  : n % 2 ? `Sois **${n}**: tiene que ser un número par para hacer dos equipos iguales. Quita a alguien.`
  : null);

function callView(s, note) {
  const list = skill.skillList(s.guildId);
  const lvlName = (id) => (list.tiers.some((t) => t.includes(id)) ? `nivel ${skill.skillOf(s.guildId, id, list)}` : 'sin nivel (cuenta 0)');
  const n = s.picked.length;
  const problem = callProblem(n);
  const where = s.channel ? `en **🔊 ${s.channel}**` : 'en las calls del servidor';
  const embed = new EmbedBuilder()
    .setColor(problem ? 0xf2b84b : 0x57f287)
    .setTitle(`🔊 Partida con la gente de la call${n >= 2 && !problem ? ` · ${n}s` : ''}`)
    .setDescription(s.people.length
      ? `Están ${where}. **Desmarca en el menú a quien no juegue.**\n\n`
        + s.people.map((p) => `${s.picked.includes(p.id) ? '✅' : '❌'} ${p.name}${s.mode === 'equilibrado' ? ` · *${lvlName(p.id)}*` : ''}`).join('\n')
        + `\n\n${MODES[s.mode].emoji} ${MODES[s.mode].label}${problem ? `\n\n⚠️ ${problem}` : ''}${note ? `\n\n${note}` : ''}`
      : `No hay nadie ${where}. Entrad en una call y pulsa **🔄 Volver a leer la call**.`);
  const components = [];
  if (s.people.length) {
    components.push(new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId('game:callquita')
      .setPlaceholder('Marca solo a los que juegan').setMinValues(0).setMaxValues(s.people.length)
      .addOptions(s.people.map((p) => ({ value: p.id, label: p.name.slice(0, 100), default: s.picked.includes(p.id) })))));
    components.push(new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId('game:callmodo')
      .addOptions(Object.entries(MODES).map(([value, m]) => ({ value, label: m.label, emoji: m.emoji, default: value === s.mode })))));
  }
  components.push(new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('game:callok').setLabel(problem ? 'Crear partida' : `Crear partida ${n}s`).setEmoji('✅').setStyle(ButtonStyle.Success).setDisabled(Boolean(problem)),
    new ButtonBuilder().setCustomId('game:callre').setLabel('Volver a leer la call').setEmoji('🔄').setStyle(ButtonStyle.Secondary),
  ));
  return { content: '', embeds: [embed], components };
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

async function handleButton(interaction, format, action = 'panel', newGame) {
  if (!isJefe(interaction.member, interaction.guildId)) return deny(interaction);
  if (action === 'panelcall') return interaction.reply({ ...callView(readCall(interaction)), flags: MessageFlags.Ephemeral });
  if (action === 'callre') return interaction.update(callView(readCall(interaction, sessions.get(interaction.user.id)?.mode)));
  if (action === 'callok') {
    const s = sessions.get(interaction.user.id);
    if (!s) return interaction.update(callView(readCall(interaction), '⏱️ Había pasado mucho rato: he vuelto a leer la call.'));
    const problem = callProblem(s.picked.length);
    if (problem) return interaction.update(callView(s));
    const ids = s.picked;
    sessions.delete(interaction.user.id);
    const { game, payload } = newGame(interaction, { creatorId: interaction.user.id, format: ids.length, mode: s.mode, teams: makeTeams(ids, { mode: s.mode, guildId: interaction.guildId }) });
    await interaction.update({ content: `✅ Partida **#${game.id}** creada.`, embeds: [], components: [] });
    return interaction.channel.send({ content: `🎮 Partida creada por <@${interaction.user.id}> con la gente de la call: ${ids.map((id) => `<@${id}>`).join(' ')}`, ...payload });
  }
  const n = Number(format);
  if (!FORMATS.includes(n)) return;
  return interaction.reply({ ...pickerView(n, 'aleatorio'), flags: MessageFlags.Ephemeral });
}

async function handleSelect(interaction, [action, format, mode], newGame) {
  if (!isJefe(interaction.member, interaction.guildId)) return deny(interaction);
  if (action === 'callquita' || action === 'callmodo') {
    const s = sessions.get(interaction.user.id) ?? readCall(interaction);
    if (action === 'callquita') s.picked = s.people.map((p) => p.id).filter((id) => interaction.values.includes(id));
    else s.mode = interaction.values[0];
    s.at = Date.now();
    return interaction.update(callView(s));
  }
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
