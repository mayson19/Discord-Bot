const {
  SlashCommandBuilder, InteractionContextType, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle,
  ChannelType, MessageFlags,
} = require('discord.js');
const db = require('../../db');
const { canManageGame, canOpenSettings } = require('../../permissions');

const TEAM_NAMES = ['Team 1', 'Team 2'];
const origins = new Map(); // gameId -> { userId: canal de voz en el que estaba antes de moverle }

const canMove = (member, game) => canManageGame(member, game) || canOpenSettings(member, game.guildId);

/** Llamadas "Team 1"/"Team 2" de esta partida. Reutiliza las suyas, o unas sueltas que no use otra partida abierta, o las crea. */
async function getTeamChannels(guild, game, parent) {
  const isVoice = (c) => c && c.type === ChannelType.GuildVoice;
  const own = (game.voiceChannels ?? []).map((id) => guild.channels.cache.get(id));
  if (own.length === 2 && own.every(isVoice)) return own;
  const busy = new Set(db.openGames(guild.id).filter((g) => g.id !== game.id).flatMap((g) => g.voiceChannels ?? []));
  const channels = [];
  for (const name of TEAM_NAMES) {
    const free = guild.channels.cache.find((c) => isVoice(c) && c.name.toLowerCase() === name.toLowerCase() && !busy.has(c.id) && !channels.includes(c));
    channels.push(free ?? await guild.channels.create({ name, type: ChannelType.GuildVoice, parent: parent ?? undefined, reason: `Llamada de equipo de la partida #${game.id}` }));
  }
  db.updateGame(game.id, { voiceChannels: channels.map((c) => c.id) });
  return channels;
}

/** Devuelve a cada uno a su llamada de antes y borra las llamadas de equipo. Se usa al acabar o cancelar la partida. */
async function cleanupTeamChannels(guild, gameId) {
  const game = db.getGame(gameId);
  const ids = game?.voiceChannels ?? [];
  if (!ids.length) return 0;
  let moved = 0;
  const from = { ...(game.voiceOrigins ?? {}), ...origins.get(String(game.id)) };
  const fallback = Object.values(from).find((id) => !ids.includes(id) && guild.channels.cache.get(id));
  for (const id of ids) {
    const channel = guild.channels.cache.get(id);
    if (!channel) continue;
    for (const member of channel.members?.values?.() ?? []) {
      const target = [from[member.id], fallback].find((t) => t && !ids.includes(t) && guild.channels.cache.get(t));
      if (target) await member.voice.setChannel(target, `Fin de la partida #${game.id}`).then(() => moved++, () => {});
    }
    await channel.delete(`Fin de la partida #${game.id}`).catch((e) => console.error('[move] No pude borrar la llamada:', e.message));
  }
  origins.delete(String(game.id));
  db.updateGame(game.id, { voiceChannels: [] });
  return moved;
}

/** Mueve a cada equipo a su llamada. Se usa desde /move y desde el botón de la partida. */
async function moveTeams(interaction, game) {
  const ephemeralError = (msg) => (interaction.deferred || interaction.replied ? interaction.followUp : interaction.reply)
    .call(interaction, { content: `❌ ${msg}`, flags: MessageFlags.Ephemeral });

  if (!canMove(interaction.member, game)) return ephemeralError('Solo quien creó la partida, los Jefes, los admins o el staff pueden mover a los equipos.');
  await interaction.deferReply();

  // Al empezar la partida se cierran las apuestas (y se quitan sus botones del mensaje de la partida)
  const bets = require('../../bets');
  if (bets.isOpen(game)) {
    bets.closeBets(game);
    if (interaction.isButton?.() && interaction.customId.startsWith('game:mover')) {
      interaction.message.edit(require('./game').gamePayload(db.getGame(game.id))).catch(() => {});
    }
  }

  const { guild } = interaction;
  const parent = interaction.member.voice?.channel?.parentId ?? interaction.channel?.parentId ?? null;
  let channels;
  try {
    channels = await getTeamChannels(guild, game, parent);
  } catch {
    return interaction.editReply('❌ No he podido crear las llamadas. ¿Tengo el permiso **Gestionar canales**?');
  }

  const from = {};
  const lines = [[], []];
  for (const [i, team] of game.teams.entries()) {
    for (const id of team) {
      const member = await guild.members.fetch(id).catch(() => null);
      const current = member?.voice?.channelId;
      if (!current) {
        lines[i].push(`<@${id}> · ⚠️ no está en llamada`);
        continue;
      }
      try {
        if (current !== channels[i].id) {
          from[id] = current;
          await member.voice.setChannel(channels[i], `Partida #${game.id}`);
        }
        lines[i].push(`<@${id}> · ✅`);
      } catch {
        lines[i].push(`<@${id}> · ❌ no he podido moverle`);
      }
    }
  }
  origins.set(String(game.id), { ...origins.get(String(game.id)), ...from });
  db.updateGame(game.id, { voiceOrigins: { ...db.getGame(game.id).voiceOrigins, ...from } });

  const embed = new EmbedBuilder()
    .setColor(0xd4d4d8)
    .setTitle(`🔊 Equipos a sus llamadas · Partida #${game.id}`)
    .addFields(
      { name: '🔵 Team 1', value: `${channels[0]}\n${lines[0].join('\n')}`, inline: true },
      { name: '🔴 Team 2', value: `${channels[1]}\n${lines[1].join('\n')}`, inline: true },
    )
    .setFooter({ text: 'Al juntaros, poner el resultado o cancelar, os devuelvo a vuestra llamada y borro estas' });
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`move:back:${game.id}`).setLabel('Volver a juntar').setEmoji('↩️').setStyle(ButtonStyle.Secondary),
  );
  return interaction.editReply({ embeds: [embed], components: [row], allowedMentions: { parse: [] } });
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('move')
    .setDescription('Mueve a cada equipo de la partida a su llamada (Team 1 y Team 2)')
    .setContexts(InteractionContextType.Guild)
    .addIntegerOption((o) => o.setName('partida').setDescription('Número de partida (por defecto, la última sin resultado)').setMinValue(1)),

  moveTeams,
  cleanupTeamChannels,

  async execute(interaction) {
    const id = interaction.options.getInteger('partida');
    const game = id ? db.getGame(id) : db.latestOpenGame(interaction.guildId);
    if (!game || game.guildId !== interaction.guildId || game.status === 'cancelada') {
      return interaction.reply({
        content: id ? '❌ No encuentro esa partida.' : '❌ No hay ninguna partida abierta. Crea una con `/game`.',
        flags: MessageFlags.Ephemeral,
      });
    }
    return moveTeams(interaction, game);
  },

  async handleButton(interaction, [, gameId]) {
    const game = db.getGame(gameId);
    if (!game || !canMove(interaction.member, game)) {
      return interaction.reply({ content: '❌ Solo quien creó la partida, los Jefes, los admins o el staff pueden hacer esto.', flags: MessageFlags.Ephemeral });
    }
    // Devuelve a cada uno a su llamada y borra Team 1 y Team 2
    await interaction.deferUpdate(); // borrar puede tardar más de los 3 segundos que da Discord
    const moved = await cleanupTeamChannels(interaction.guild, gameId);
    await interaction.editReply({ components: [] });
    return interaction.followUp({ content: `↩️ ${moved} ${moved === 1 ? 'persona devuelta' : 'personas devueltas'} a su llamada. Llamadas de equipo borradas.` });
  },
};
