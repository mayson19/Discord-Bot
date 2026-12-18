const {
  SlashCommandBuilder, InteractionContextType, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle,
  ModalBuilder, TextInputBuilder, TextInputStyle, MessageFlags,
} = require('discord.js');
const db = require('../../db');
const { canCreateGame, canManageGame } = require('../../permissions');
const { setResult, parseResult, waitingReady, markReady, teamsReady, NOT_STARTED } = require('../../games');
const { syncTop3 } = require('../../top3');
const { makeTeams, sumPoints } = require('../../teams');
const skill = require('../../skill');
const { log } = require('../../log');
const { notifyPlayers } = require('../../notify');
const panel = require('./_panelPartida');
const bets = require('../../bets');
const mvp = require('../../mvp');
// move.js se carga al usarlo para evitar dependencias circulares
const cleanup = (guild, id) => require('./move').cleanupTeamChannels(guild, id).catch((e) => console.error('[move]', e));

const FORMATS = [2, 4, 6, 8, 10];
const MAX_PLAYERS = Math.max(...FORMATS);

const builder = new SlashCommandBuilder()
  .setName('game')
  .setDescription('Crea una partida (equipos aleatorios o equilibrados)')
  .setContexts(InteractionContextType.Guild)
  .addIntegerOption((o) =>
    o.setName('formato').setDescription('Número total de jugadores').setRequired(true)
      .addChoices(...FORMATS.map((n) => ({ name: `${n}s (${n / 2} vs ${n / 2})`, value: n }))),
  );
// Discord exige que las opciones obligatorias vayan antes que las opcionales
for (let i = 1; i <= MAX_PLAYERS; i++) {
  builder.addUserOption((o) => o.setName(`jugador${i}`).setDescription(`Jugador ${i}`).setRequired(i <= 2));
  if (i === 2) {
    builder.addStringOption((o) =>
      o.setName('equipos').setDescription('Cómo repartir los equipos (por defecto, aleatorios)')
        .addChoices({ name: '🎲 Aleatorios', value: 'aleatorio' }, { name: '⚖️ Equilibrados por nivel', value: 'equilibrado' }),
    );
  }
}

const mentionList = (ids, game) => ids.map((id) => (waitingReady(game) ? `${game.ready.includes(id) ? '✅' : '⏳'} <@${id}>` : `<@${id}>`)).join('\n');
const signed = (n) => (n >= 0 ? `+${n}` : `${n}`);

function gameEmbed(game) {
  const balanced = game.mode === 'equilibrado';
  const lvl = (i) => (balanced && game.teamSkill ? `\n*Nivel ${game.teamSkill[i]}*` : '');
  const embed = new EmbedBuilder()
    .setTitle(`🎮 Partida #${game.id} · ${game.format}s${balanced ? ' · ⚖️ Equilibrada por nivel' : ''}`)
    .addFields(
      { name: '🔵 Team 1', value: mentionList(game.teams[0], game) + lvl(0), inline: true },
      { name: '🔴 Team 2', value: mentionList(game.teams[1], game) + lvl(1), inline: true },
    );
  if (balanced && game.unlisted?.length && game.status === 'abierta') {
    embed.addFields({ name: '⚠️ No están en la lista de niveles (cuentan 0)', value: `${game.unlisted.map((id) => `<@${id}>`).join(' ')}\nAñádelos en la web → Admin → ⚖️ Niveles.` });
  }
  if (waitingReady(game)) {
    embed.setColor(0xf2b84b)
      .setDescription('⏳ **Para empezar, alguien de cada equipo tiene que darle a ✅ Listo.**\nSe juega a **5** rondas. Si llegáis a **4-4**, se gana por **2** de diferencia (6-4, 7-5, 8-6…).')
      .setFooter({ text: `Equipos listos: ${teamsReady(game).filter(Boolean).length}/2` });
  } else if (game.status === 'abierta') embed.setColor(0xd4d4d8).setFooter({ text: 'Esperando resultado…' });
  if (game.status === 'cancelada') embed.setColor(0x3f3f46).setFooter({ text: 'Partida cancelada' });
  if (game.status === 'anulada') embed.setColor(0x3f3f46).setFooter({ text: 'Partida anulada por el staff' });
  if (game.status === 'terminada') {
    const [r1, r2] = game.result;
    embed.setColor(0x57f287).setDescription(`**Resultado: Team 1 ${r1} - ${r2} Team 2**`).setFooter({ text: 'Partida terminada' });
  }
  const betField = bets.betsField(game);
  if (betField) embed.addFields(betField);
  return embed;
}

function gameButtons(game) {
  if (waitingReady(game)) {
    return [new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`game:listo:${game.id}`).setLabel(`Listo (${teamsReady(game).filter(Boolean).length}/2)`).setEmoji('✅').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`game:cancelar:${game.id}`).setLabel('Cancelar').setStyle(ButtonStyle.Danger),
    )];
  }
  const rows = [new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`game:resultado:${game.id}`).setLabel('Poner resultado').setEmoji('📝').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`game:mover:${game.id}`).setLabel('Mover a las calls').setEmoji('🔊').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`game:cancelar:${game.id}`).setLabel('Cancelar').setStyle(ButtonStyle.Danger),
  )];
  if (bets.isOpen(game)) {
    rows.push(new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`game:apostar:${game.id}:0`).setLabel('Apostar Team 1').setEmoji('🔵').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`game:apostar:${game.id}:1`).setLabel('Apostar Team 2').setEmoji('🔴').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('game:fichas').setLabel('Mis fichas').setEmoji('🪙').setStyle(ButtonStyle.Secondary),
    ));
  }
  return rows;
}
const gamePayload = (game) => ({ embeds: [gameEmbed(game)], components: game.status === 'abierta' ? gameButtons(game) : [] });

function rematchButtons(game) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`game:revancha:${game.id}`).setLabel('Revancha').setEmoji('🔁').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`game:rebarajar:${game.id}`).setLabel('Rebarajar equipos').setEmoji('🔀').setStyle(ButtonStyle.Secondary),
  );
}

/** Crea una partida nueva. Devuelve la partida y el mensaje con los equipos listo para enviar. */
function newGame(interaction, { creatorId, format, teams, previousGameId, mode = 'aleatorio' }) {
  const game = db.createGame({
    guildId: interaction.guildId,
    channelId: interaction.channelId,
    creatorId,
    format,
    teams,
    mode,
    teamPoints: teams.map((t) => sumPoints(interaction.guildId, t)),
    ...(mode === 'equilibrado' ? {
      teamSkill: teams.map((t) => skill.teamSkill(interaction.guildId, t)),
      unlisted: skill.unlisted(interaction.guildId, teams.flat()),
    } : {}),
    previousGameId,
    status: 'abierta',
    ready: [], // la partida empieza cuando todos los jugadores le dan a «Listo»
    createdAt: Date.now(),
  });
  return { game, payload: gamePayload(game) };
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

/**
 * Pone el resultado de una partida abierta y hace todo lo que viene después: mensaje de resultados,
 * votación del MVP, rol TOP 3, borrar las llamadas de equipo, mensajes privados y registro.
 * Se usa desde el botón de Discord y desde el panel web.
 * @param editGameMessage función para cambiar el mensaje original de la partida (opcional)
 */
async function finishGame(guild, channel, game, [r1, r2], byMember, editGameMessage) {
  const before = { ranking: db.getRanking(game.guildId), top3: db.getTop3Holders(game.guildId) };
  const { changes, winnerIdx, diff, streaks, bets: betResult } = setResult(game, r1, r2);
  game = db.getGame(game.id);
  const winners = game.teams[winnerIdx];
  const losers = game.teams[1 - winnerIdx];
  if (editGameMessage) await editGameMessage({ embeds: [gameEmbed(game)], components: [] }).catch(() => {});

  const line = (uid) => `<@${uid}> **${signed(changes[uid])}** → ${db.getPoints(game.guildId, uid)} pts${streaks[uid] ? ` · 🔥 racha de ${streaks[uid]}` : ''}`;
  const results = new EmbedBuilder()
    .setColor(0xe8c66a)
    .setTitle(`🏆 Gana el Team ${winnerIdx + 1} (${r1} - ${r2})`)
    .addFields(
      { name: '✅ Ganadores', value: winners.map(line).join('\n') },
      { name: '❌ Perdedores', value: losers.map(line).join('\n') },
    )
    .setFooter({ text: `Partida #${game.id} · diferencia de ${diff} ronda(s)` });
  if (betResult.winners.length || betResult.losers.length) {
    const fmtc = (n) => n.toLocaleString('es-ES');
    const won = betResult.winners.map(([u, a]) => `<@${u}> +${fmtc(a)}`).join(', ');
    results.addFields({ name: '🎰 Apuestas', value: `${won ? `🤑 Acertaron: ${won}` : '🤑 Nadie acertó'}\n💸 Fallaron: ${betResult.losers.length}` });
  }
  if (channel) {
    await channel.send({ embeds: [results], components: [rematchButtons(game)] });
    // Votación del MVP de la partida
    mvp.startVote(channel, game).catch((e) => console.error('[mvp]', e));
  }
  await syncTop3(guild);
  cleanup(guild, game.id);
  // Mensaje privado a cada jugador (sin hacer esperar al resto)
  notifyPlayers(guild, db.getGame(game.id), before)
    .then((failed) => failed && console.log(`[md] ${failed} jugador(es) con los MD cerrados en la partida #${game.id}`))
    .catch((e) => console.error('[md]', e));
  log(guild, {
    title: `🏁 Resultado partida #${game.id} · ${r1} - ${r2}`,
    text: `**Ganadores:** ${winners.map((u) => `<@${u}> ${signed(changes[u])}`).join(', ')}\n**Perdedores:** ${losers.map((u) => `<@${u}> ${signed(changes[u])}`).join(', ')}`,
    user: byMember,
    type: 'ok',
  });
  return { changes, winnerIdx };
}

/** Busca el mensaje de Discord de una partida (para actualizarlo desde la web). */
async function gameMessage(guild, game) {
  try {
    const channel = guild.channels.cache.get(game.channelId);
    if (!channel?.messages) return null;
    if (game.messageId) return await channel.messages.fetch(game.messageId);
    const recent = await channel.messages.fetch({ limit: 100 });
    const msg = recent.find((m) => m.author.id === guild.client.user.id && m.embeds[0]?.title?.startsWith(`🎮 Partida #${game.id} `)) ?? null;
    if (msg) db.updateGame(game.id, { messageId: msg.id });
    return msg;
  } catch {
    return null; // sin permiso o el mensaje ya no existe
  }
}

module.exports = {
  data: builder,
  gameMessage,
  finishGame,
  gameEmbed,
  newGame,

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

    const mode = interaction.options.getString('equipos') ?? 'aleatorio';
    const { payload } = newGame(interaction, { creatorId: interaction.user.id, format, mode, teams: makeTeams(ids, { mode, guildId: interaction.guildId }) });
    await interaction.reply(payload);
  },

  gamePayload,

  // Menús del mensaje fijo de #crear-partida y votación del MVP
  handleSelect(interaction, args) {
    if (args[0] === 'mvp') return mvp.handleVote(interaction, args[1]);
    return panel.handleSelect(interaction, args, newGame);
  },

  async handleButton(interaction, [action, id, extra]) {
    if (['panel', 'panelcall', 'callok', 'callre'].includes(action)) return panel.handleButton(interaction, id, action, newGame);
    if (action === 'fichas') {
      const c = db.chips(interaction.guildId, interaction.user.id);
      return interaction.reply({ content: `🪙 Tienes **${c.balance.toLocaleString('es-ES')}** fichas · ${c.betsWon} apuestas ganadas, ${c.betsLost} perdidas.
Con \`/fichas\` reclamas **${bets.DAILY}** gratis al día y ves el ranking.`, flags: MessageFlags.Ephemeral });
    }
    const game = db.getGame(id);

    if (action === 'apostar') {
      const problem = bets.betProblem(game, interaction.user.id);
      if (problem) {
        // Si se han cerrado por tiempo, se quitan los botones de apostar del mensaje
        if (game?.status === 'abierta' && !bets.isOpen(game)) {
          await interaction.update(gamePayload(game));
          return interaction.followUp({ content: `❌ ${problem}`, flags: MessageFlags.Ephemeral });
        }
        return interaction.reply({ content: `❌ ${problem}`, flags: MessageFlags.Ephemeral });
      }
      const team = Number(extra);
      const { balance } = db.chips(game.guildId, interaction.user.id);
      return interaction.showModal(new ModalBuilder()
        .setCustomId(`game:apuesta:${game.id}:${team}`)
        .setTitle(`Apostar al Team ${team + 1} · partida #${game.id}`)
        .addComponents(new ActionRowBuilder().addComponents(
          new TextInputBuilder().setCustomId('cantidad').setLabel(`¿Cuántas fichas? (tienes ${balance.toLocaleString('es-ES')})`)
            .setStyle(TextInputStyle.Short).setPlaceholder(`Mínimo ${bets.MIN_BET}. Si aciertas, te llevas el doble`).setMaxLength(9).setRequired(true),
        )));
    }

    if (action === 'revancha' || action === 'rebarajar') {
      const error = !game ? 'Esa partida no existe.'
        : game.nextGameId ? `Ya se creó la partida #${game.nextGameId} a partir de esta.`
        : !canManage(interaction, game) ? NO_PERMISSION
        : null;
      if (error) return interaction.reply({ content: `❌ ${error}`, flags: MessageFlags.Ephemeral });

      const mode = game.mode ?? 'aleatorio';
      const teams = action === 'revancha' ? game.teams : makeTeams(game.teams.flat(), { mode, guildId: game.guildId, previous: game.teams });
      const { game: next, payload } = newGame(interaction, {
        creatorId: game.creatorId, format: game.format, teams, mode, previousGameId: game.id,
      });
      db.updateGame(game.id, { nextGameId: next.id });

      // Quita los botones del mensaje de resultados para que no se creen partidas duplicadas
      await interaction.update({ components: [] });
      return interaction.followUp({
        content: action === 'revancha' ? `🔁 **Revancha** con los mismos equipos (partida #${next.id})` : `🔀 **Equipos rebarajados** (partida #${next.id})`,
        ...payload,
      });
    }

    if (action === 'listo') {
      const r = markReady(game, interaction.member);
      if (r.error) return interaction.reply({ content: `❌ ${r.error}`, flags: MessageFlags.Ephemeral });
      db.updateGame(game.id, { messageId: interaction.message.id });
      await interaction.update(gamePayload(r.game));
      if (r.started) {
        await interaction.followUp({ content: `🟢 **¡Empieza la partida #${game.id}!** ${r.game.teams.flat().map((u) => `<@${u}>`).join(' ')}`, allowedMentions: { users: r.game.teams.flat() } });
      }
      return;
    }

    if (action === 'mover') {
      if (!game || game.status !== 'abierta') return interaction.reply({ content: '❌ Esa partida ya está cerrada.', flags: MessageFlags.Ephemeral });
      if (waitingReady(game)) return interaction.reply({ content: `❌ ${NOT_STARTED}`, flags: MessageFlags.Ephemeral });
      return require('./move').moveTeams(interaction, game);
    }

    if (!(await checkOpenGame(interaction, game))) return;

    if (action === 'cancelar') {
      db.updateGame(game.id, { status: 'cancelada' });
      bets.settleBets(game); // se devuelven las fichas
      cleanup(interaction.guild, game.id);
      log(interaction.guild, { title: `🗑️ Partida #${game.id} cancelada`, user: interaction.member, type: 'warn' });
      return interaction.update({ embeds: [gameEmbed(game)], components: [] });
    }

    if (action === 'resultado') {
      if (waitingReady(game)) return interaction.reply({ content: `❌ ${NOT_STARTED}`, flags: MessageFlags.Ephemeral });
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

  async handleModal(interaction, [action, id, extra]) {
    const game = db.getGame(id);
    if (action === 'apuesta') {
      const raw = interaction.fields.getTextInputValue('cantidad').trim().replace(/[.\s]/g, '');
      const amount = /^\d+$/.test(raw) ? Number(raw) : NaN;
      const team = Number(extra);
      const problem = bets.placeBet(game, interaction.user.id, team, amount);
      if (problem) return interaction.reply({ content: `❌ ${problem}`, flags: MessageFlags.Ephemeral });
      if (interaction.isFromMessage()) await interaction.update(gamePayload(db.getGame(game.id)));
      const left = db.chips(game.guildId, interaction.user.id).balance.toLocaleString('es-ES');
      const msg = { content: `🎰 Has apostado **${amount.toLocaleString('es-ES')}** fichas al **Team ${team + 1}**. Si gana te llevas **${(amount * 2).toLocaleString('es-ES')}**.\nTe quedan ${left} fichas.`, flags: MessageFlags.Ephemeral };
      return interaction.isFromMessage() ? interaction.followUp(msg) : interaction.reply(msg);
    }
    if (!(await checkOpenGame(interaction, game))) return;
    if (waitingReady(game)) return interaction.reply({ content: `❌ ${NOT_STARTED}`, flags: MessageFlags.Ephemeral });

    const parsed = parseResult(interaction.fields.getTextInputValue('team1'), interaction.fields.getTextInputValue('team2'));
    if (typeof parsed === 'string') return interaction.reply({ content: `❌ ${parsed}`, flags: MessageFlags.Ephemeral });
    // Actualiza el mensaje original de la partida (sin botones) y publica el resultado
    await interaction.deferUpdate();
    await finishGame(interaction.guild, interaction.channel, game, parsed, interaction.member, (payload) => interaction.editReply(payload));
  },
};
