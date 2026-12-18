const {
  SlashCommandBuilder, InteractionContextType, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags,
} = require('discord.js');
const db = require('../../db');
const { claimDaily, DAILY } = require('../../bets');

const MEDALS = ['🥇', '🥈', '🥉'];
const fmt = (n) => n.toLocaleString('es-ES');

function view(guildId, userId, note) {
  const c = db.chips(guildId, userId);
  const ranking = db.chipsRanking(guildId);
  const pos = ranking.findIndex(([id]) => id === userId);
  const embed = new EmbedBuilder()
    .setColor(0xfacc15)
    .setTitle('🪙 Fichas de apuestas')
    .setDescription(`${note ? `${note}\n\n` : ''}Tienes **${fmt(c.balance)}** fichas${pos >= 0 ? ` · puesto #${pos + 1}` : ''}\n🎰 Apuestas: **${c.betsWon}** ganadas · **${c.betsLost}** perdidas\n\nSe apuesta con los botones 🔵/🔴 de cada partida. Si aciertas, te llevas **el doble**.\nLas fichas no tienen nada que ver con los puntos de la tabla.`)
    .addFields({ name: '🏦 Los más ricos', value: ranking.slice(0, 10).map(([id, b], i) => `${MEDALS[i] ?? `\`#${i + 1}\``} <@${id}> · **${fmt(b)}** 🪙`).join('\n') || '*Todavía nadie ha apostado*' });
  const next = c.lastDaily + 20 * 60 * 60 * 1000;
  const ready = Date.now() >= next;
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('fichas:diario').setLabel(ready ? `Reclamar ${DAILY} gratis` : 'Diario ya reclamado').setEmoji('🎁')
      .setStyle(ready ? ButtonStyle.Success : ButtonStyle.Secondary).setDisabled(!ready),
  );
  return { embeds: [embed], components: [row], allowedMentions: { parse: [] } };
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('fichas')
    .setDescription('Tus fichas de apuestas, el ranking de fichas y las fichas gratis del día')
    .setContexts(InteractionContextType.Guild),

  async execute(interaction) {
    await interaction.reply({ ...view(interaction.guildId, interaction.user.id), flags: MessageFlags.Ephemeral });
  },

  async handleButton(interaction) {
    const { ok, next } = claimDaily(interaction.guildId, interaction.user.id);
    const note = ok ? `🎁 **+${DAILY}** fichas. Vuelve <t:${Math.floor(next / 1000)}:R> a por más.` : `⏳ Ya las has reclamado. Vuelve <t:${Math.floor(next / 1000)}:R>.`;
    await interaction.update(view(interaction.guildId, interaction.user.id, note));
  },
};
