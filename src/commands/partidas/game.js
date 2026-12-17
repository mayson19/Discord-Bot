const {
  SlashCommandBuilder, InteractionContextType, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle,
  ModalBuilder, TextInputBuilder, TextInputStyle, MessageFlags,
} = require('discord.js');
const db = require('../../db');
const { canCreateGame, canManageGame } = require('../../permissions');

const FORMATS = [2, 4, 6, 8, 10];
const MAX_PLAYERS = Math.max(...FORMATS);

const builder = new SlashCommandBuilder()
  .setName('game')
  .setDescription('Crea una partida con equipos aleatorios')
  .setContexts(InteractionContextType.Guild)
  .addIntegerOption((o) =>
    o.setName('formato').setDescription('Número total de jugadores').setRequired(true)
      .addChoices(...FORMATS.map((n) => ({ name: `${n}s (${n / 2} vs ${n / 2})`, value: n }))),
  );
for (let i = 1; i <= MAX_PLAYERS; i++) {
  builder.addUserOption((o) => o.setName(`jugador${i}`).setDescription(`Jugador ${i}`).setRequired(i <= 2));
}

function shuffle(array) {
  const a = [...array];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Reparte a los jugadores en dos equipos al azar. Si se pasan equipos anteriores, intenta no repetirlos. */
function randomTeams(ids, previous) {
  const key = (teams) => teams.map((t) => [...t].sort().join(',')).sort().join('|');
  let teams;
  for (let tries = 0; tries < 20; tries++) {
    const s = shuffle(ids);
    teams = [s.slice(0, ids.length / 2), s.slice(ids.length / 2)];
    if (!previous || key(teams) !== key(previous)) break; // en 2s no hay otra combinación posible
  }
  return teams;
}

const mentionList = (ids) => ids.map((id) => `<@${id}>`).join('\n');
const signed = (n) => (n >= 0 ? `+${n}` : `${n}`);

function gameEmbed(game) {
  const embed = new EmbedBuilder()
    .setTitle(`🎮 Partida #${game.id} · ${game.format}s`)
    .addFields(
      { name: '🔵 Team 1', value: mentionList(game.teams[0]), inline: true },
      { name: '🔴 Team 2', value: mentionList(game.teams[1]), inline: true },
    );
  if (game.status === 'abierta') embed.setColor(0xd4d4d8).setFooter({ text: 'Esperando resultado…' });
  if (game.status === 'cancelada') embed.setColor(0x3f3f46).setFooter({ text: 'Partida cancelada' });
  if (game.status === 'terminada') {
    const [r1, r2] = game.result;
    embed.setColor(0x57f287).setDescription(`**Resultado: Team 1 ${r1} - ${r2} Team 2**`).setFooter({ text: 'Partida terminada' });
  }
  return embed;
}

function gameButtons(game) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`game:resultado:${game.id}`).setLabel('Poner resultado').setEmoji('📝').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`game:cancelar:${game.id}`).setLabel('Cancelar').setStyle(ButtonStyle.Danger),
  );
}

function rematchButtons(game) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`game:revancha:${game.id}`).setLabel('Revancha').setEmoji('🔁').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`game:rebarajar:${game.id}`).setLabel('Rebarajar equipos').setEmoji('🔀').setStyle(ButtonStyle.Secondary),
  );
}

/** Crea una partida nueva. Devuelve la partida y el mensaje con los equipos listo para enviar. */
function newGame(interaction, { creatorId, format, teams, previousGameId }) {
  const game = db.createGame({
    guildId: interaction.guildId,
    channelId: interaction.channelId,
    creatorId,
    format,
    teams,
    previousGameId,
    status: 'abierta',
    createdAt: Date.now(),
  });
  return { game, payload: { embeds: [gameEmbed(game)], components: [gameButtons(game)] } };
}

const NO_PERMISSION = 'Solo quien creó la partida, un admin o los roles autorizados pueden hacer esto.';
const canManage = (interaction, game) => canManageGame(interaction.member, game);

async function checkOpenGame(interaction, game) {
  const error = !game ? 'Esa partida no existe.'
    : game.status !== 'abierta' ? 'Esa partida ya está cerrada.'
    : !canManage(interaction, game) ? NO_PERMISSION
    : null;
  if (error) await interaction.reply({ content: `❌ ${error}`, flags: MessageFlags.Ephemeral });
  return !error;
}

module.exports = {
  data: builder,

  async execute(interaction) {
    if (!canCreateGame(interaction.member, interaction.guildId)) {
      return interaction.reply({ content: '❌ No tienes un rol que permita crear partidas.', flags: MessageFlags.Ephemeral });
    }
    const format = interaction.options.getInteger('formato');
    const users = [];
    for (let i = 1; i <= MAX_PLAYERS; i++) {
      const user = interaction.options.getUser(`jugador${i}`);
      if (user) users.push(user);
    }

    const ids = users.map((u) => u.id);
    const error = users.some((u) => u.bot) ? 'Los bots no pueden jugar.'
      : new Set(ids).size !== ids.length ? 'Hay jugadores repetidos.'
      : ids.length !== format ? `Para un ${format}s necesitas **${format}** jugadores y has puesto **${ids.length}**.`
      : null;
    if (error) return interaction.reply({ content: `❌ ${error}`, flags: MessageFlags.Ephemeral });

    const { payload } = newGame(interaction, { creatorId: interaction.user.id, format, teams: randomTeams(ids) });
    await interaction.reply(payload);
  },

  async handleButton(interaction, [action, id]) {
    const game = db.getGame(id);

    if (action === 'revancha' || action === 'rebarajar') {
      const error = !game ? 'Esa partida no existe.'
        : game.nextGameId ? `Ya se creó la partida #${game.nextGameId} a partir de esta.`
        : !canManage(interaction, game) ? NO_PERMISSION
        : null;
      if (error) return interaction.reply({ content: `❌ ${error}`, flags: MessageFlags.Ephemeral });

      const teams = action === 'revancha' ? game.teams : randomTeams(game.teams.flat(), game.teams);
      const { game: next, payload } = newGame(interaction, {
        creatorId: game.creatorId, format: game.format, teams, previousGameId: game.id,
      });
      db.updateGame(game.id, { nextGameId: next.id });

      // Quita los botones del mensaje de resultados para que no se creen partidas duplicadas
      await interaction.update({ components: [] });
      return interaction.followUp({
        content: action === 'revancha' ? `🔁 **Revancha** con los mismos equipos (partida #${next.id})` : `🔀 **Equipos rebarajados** (partida #${next.id})`,
        ...payload,
      });
    }

    if (!(await checkOpenGame(interaction, game))) return;

    if (action === 'cancelar') {
      db.updateGame(game.id, { status: 'cancelada' });
      return interaction.update({ embeds: [gameEmbed(game)], components: [] });
    }

    if (action === 'resultado') {
      const input = (team) =>
        new ActionRowBuilder().addComponents(
          new TextInputBuilder().setCustomId(`team${team}`).setLabel(`Rondas ganadas por el Team ${team}`)
            .setStyle(TextInputStyle.Short).setPlaceholder('Ej: 5').setMinLength(1).setMaxLength(3).setRequired(true),
        );
      const modal = new ModalBuilder()
        .setCustomId(`game:resultado:${game.id}`)
        .setTitle(`Resultado partida #${game.id}`)
        .addComponents(input(1), input(2));
      return interaction.showModal(modal);
    }
  },

  async handleModal(interaction, [, id]) {
    const game = db.getGame(id);
    if (!(await checkOpenGame(interaction, game))) return;

    const r1 = Number(interaction.fields.getTextInputValue('team1').trim());
    const r2 = Number(interaction.fields.getTextInputValue('team2').trim());
    if (![r1, r2].every((n) => Number.isInteger(n) && n >= 0)) {
      return interaction.reply({ content: '❌ Las rondas tienen que ser números enteros (0 o más).', flags: MessageFlags.Ephemeral });
    }
    if (r1 === r2) {
      return interaction.reply({ content: '❌ No puede haber empate: un equipo tiene que ganar.', flags: MessageFlags.Ephemeral });
    }

    const diff = Math.abs(r1 - r2);
    const winnerIdx = r1 > r2 ? 0 : 1;
    const winners = game.teams[winnerIdx];
    const losers = game.teams[1 - winnerIdx];
    const { winPoints, lossPoints, roundPoints } = db.getConfig(game.guildId);
    const winDelta = winPoints + roundPoints * diff;
    const lossDelta = -(lossPoints + roundPoints * diff);

    const changes = {};
    for (const uid of winners) changes[uid] = winDelta;
    for (const uid of losers) changes[uid] = lossDelta;
    db.addPoints(game.guildId, changes);
    db.updateGame(game.id, { status: 'terminada', result: [r1, r2], pointChanges: changes, finishedAt: Date.now() });

    // Actualiza el mensaje original de la partida y quita los botones
    await interaction.update({ embeds: [gameEmbed(game)], components: [] });

    const line = (uid) => `<@${uid}> **${signed(changes[uid])}** → ${db.getPoints(game.guildId, uid)} pts`;
    const results = new EmbedBuilder()
      .setColor(0xe8c66a)
      .setTitle(`🏆 Gana el Team ${winnerIdx + 1} (${r1} - ${r2})`)
      .addFields(
        { name: '✅ Ganadores', value: winners.map(line).join('\n') },
        { name: '❌ Perdedores', value: losers.map(line).join('\n') },
      )
      .setFooter({ text: `Partida #${game.id} · diferencia de ${diff} ronda(s)` });
    await interaction.followUp({ embeds: [results], components: [rematchButtons(game)] });
  },
};
