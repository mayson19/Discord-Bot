const {
  SlashCommandBuilder, InteractionContextType, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags,
} = require('discord.js');
const db = require('../../db');
const { canCreateGame, canOpenSettings, isJefe } = require('../../permissions');
const { makeTeams } = require('../../teams');
const { newGame } = require('./game');

const FORMATS = [2, 4, 6, 8, 10];
const MODE_LABEL = { aleatorio: '🎲 Equipos aleatorios', equilibrado: '⚖️ Equipos equilibrados' };

function queueMessage(q) {
  const slots = Array.from({ length: q.format }, (_, i) => (q.players[i] ? `\`${i + 1}.\` <@${q.players[i]}>` : `\`${i + 1}.\` ·····`));
  const embed = new EmbedBuilder()
    .setColor(q.status === 'abierta' ? 0xd4d4d8 : q.status === 'completa' ? 0x4ade80 : 0x3f3f46)
    .setTitle(`🎮 Cola ${q.format}s · ${q.players.length}/${q.format}`)
    .setDescription(`${MODE_LABEL[q.mode]}\n\n${slots.join('\n')}`);

  if (q.status === 'abierta') {
    embed.setFooter({ text: 'Pulsa «Unirme» para entrar. Cuando se llene, se crea la partida sola.' });
    return {
      embeds: [embed],
      components: [new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`cola:unirme:${q.id}`).setLabel('Unirme').setEmoji('✅').setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`cola:salir:${q.id}`).setLabel('Salir').setEmoji('🚪').setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(`cola:cerrar:${q.id}`).setLabel('Cerrar cola').setStyle(ButtonStyle.Danger),
      )],
      allowedMentions: { parse: [] },
    };
  }
  embed.setFooter({ text: q.status === 'completa' ? `Cola completa → partida #${q.gameId}` : 'Cola cerrada' });
  return { embeds: [embed], components: [], allowedMentions: { parse: [] } };
}

const ephemeral = (interaction, content) => interaction.reply({ content, flags: MessageFlags.Ephemeral });

module.exports = {
  data: new SlashCommandBuilder()
    .setName('cola')
    .setDescription('Abre una cola: la gente se apunta con un botón y al llenarse se crea la partida')
    .setContexts(InteractionContextType.Guild)
    .addIntegerOption((o) => o.setName('formato').setDescription('Número total de jugadores').setRequired(true)
      .addChoices(...FORMATS.map((n) => ({ name: `${n}s (${n / 2} vs ${n / 2})`, value: n }))))
    .addStringOption((o) => o.setName('equipos').setDescription('Cómo repartir los equipos (por defecto, aleatorios)')
      .addChoices({ name: '🎲 Aleatorios', value: 'aleatorio' }, { name: '⚖️ Equilibrados por puntos', value: 'equilibrado' }))
    .addBooleanOption((o) => o.setName('apuntarme').setDescription('¿Entras tú en la cola? (por defecto, sí)')),

  async execute(interaction) {
    if (!canCreateGame(interaction.member, interaction.guildId)) return ephemeral(interaction, '❌ No tienes un rol que permita crear partidas.');
    const join = interaction.options.getBoolean('apuntarme') ?? true;
    const q = db.createQueue({
      guildId: interaction.guildId,
      creatorId: interaction.user.id,
      format: interaction.options.getInteger('formato'),
      mode: interaction.options.getString('equipos') ?? 'aleatorio',
      players: join ? [interaction.user.id] : [],
      status: 'abierta',
      createdAt: Date.now(),
    });
    await interaction.reply(queueMessage(q));
  },

  async handleButton(interaction, [action, id]) {
    const q = db.getQueue(id);
    if (!q || q.status !== 'abierta') return ephemeral(interaction, '❌ Esta cola ya está cerrada.');
    const uid = interaction.user.id;

    if (action === 'unirme') {
      if (q.players.includes(uid)) return ephemeral(interaction, 'Ya estás en la cola 👍');
      const players = [...q.players, uid];
      if (players.length < q.format) {
        db.updateQueue(id, { players });
        return interaction.update(queueMessage(db.getQueue(id)));
      }
      // ¡Llena! Se crea la partida
      const teams = makeTeams(players, { mode: q.mode, guildId: q.guildId });
      const { game, payload } = newGame(interaction, { creatorId: q.creatorId, format: q.format, teams, mode: q.mode });
      db.updateQueue(id, { players, status: 'completa', gameId: game.id });
      await interaction.update(queueMessage(db.getQueue(id)));
      return interaction.followUp({ content: `🎮 ¡Cola completa! ${players.map((p) => `<@${p}>`).join(' ')}`, ...payload });
    }

    if (action === 'salir') {
      if (!q.players.includes(uid)) return ephemeral(interaction, 'No estás en la cola.');
      db.updateQueue(id, { players: q.players.filter((p) => p !== uid) });
      return interaction.update(queueMessage(db.getQueue(id)));
    }

    if (action === 'cerrar') {
      if (uid !== q.creatorId && !canOpenSettings(interaction.member, interaction.guildId) && !isJefe(interaction.member, interaction.guildId)) {
        return ephemeral(interaction, '❌ Solo quien abrió la cola o el staff pueden cerrarla.');
      }
      db.updateQueue(id, { status: 'cerrada' });
      return interaction.update(queueMessage(db.getQueue(id)));
    }
  },
};
