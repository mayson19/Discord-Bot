const {
  SlashCommandBuilder, InteractionContextType, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle,
  ChannelType, MessageFlags,
} = require('discord.js');
const db = require('../../db');
const { canManageGame, canOpenSettings } = require('../../permissions');

const TEAM_NAMES = ['Team 1', 'Team 2'];
const origins = new Map(); // gameId -> { userId: canal de voz en el que estaba antes de moverle }

const canMove = (member, game) => canManageGame(member, game) || canOpenSettings(member, game.guildId);

/** Busca la llamada "Team N" o la crea (en la misma categoría que la llamada de quien usa el comando). */
async function getTeamChannel(guild, name, parent) {
  const existing = guild.channels.cache.find((c) => c.type === ChannelType.GuildVoice && c.name.toLowerCase() === name.toLowerCase());
  if (existing) return existing;
  return guild.channels.create({ name, type: ChannelType.GuildVoice, parent: parent ?? undefined, reason: 'Llamada de equipo para /move' });
}

/** Mueve a cada equipo a su llamada. Se usa desde /move y desde el botón de la partida. */
async function moveTeams(interaction, game) {
  const ephemeralError = (msg) => (interaction.deferred || interaction.replied ? interaction.followUp : interaction.reply)
    .call(interaction, { content: `❌ ${msg}`, flags: MessageFlags.Ephemeral });

  if (!canMove(interaction.member, game)) return ephemeralError('Solo quien creó la partida, un admin o el staff pueden mover a los equipos.');
  await interaction.deferReply();

  const { guild } = interaction;
  const parent = interaction.member.voice?.channel?.parentId ?? interaction.channel?.parentId ?? null;
  let channels;
  try {
    channels = [await getTeamChannel(guild, TEAM_NAMES[0], parent), await getTeamChannel(guild, TEAM_NAMES[1], parent)];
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

  const embed = new EmbedBuilder()
    .setColor(0xd4d4d8)
    .setTitle(`🔊 Equipos a sus llamadas · Partida #${game.id}`)
    .addFields(
      { name: '🔵 Team 1', value: `${channels[0]}\n${lines[0].join('\n')}`, inline: true },
      { name: '🔴 Team 2', value: `${channels[1]}\n${lines[1].join('\n')}`, inline: true },
    )
    .setFooter({ text: 'Pulsa «Volver a juntar» para devolver a cada uno a su llamada anterior' });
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
      return interaction.reply({ content: '❌ Solo quien creó la partida, un admin o el staff pueden hacer esto.', flags: MessageFlags.Ephemeral });
    }
    const from = origins.get(String(gameId)) ?? {};
    const teamIds = new Set(TEAM_NAMES.map((n) => interaction.guild.channels.cache.find((c) => c.type === ChannelType.GuildVoice && c.name.toLowerCase() === n.toLowerCase())?.id));
    let moved = 0;
    for (const id of game.teams.flat()) {
      const member = await interaction.guild.members.fetch(id).catch(() => null);
      const target = from[id];
      // Solo se devuelve a quien sigue en una llamada de equipo y sabemos de dónde venía
      if (!target || !teamIds.has(member?.voice?.channelId)) continue;
      await member.voice.setChannel(target, `Fin de la partida #${game.id}`).then(() => moved++, () => {});
    }
    origins.delete(String(gameId));
    await interaction.update({ components: [] });
    return interaction.followUp({ content: `↩️ ${moved} ${moved === 1 ? 'persona devuelta' : 'personas devueltas'} a su llamada.` });
  },
};
