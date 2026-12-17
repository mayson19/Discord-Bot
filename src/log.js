// Registro de acciones en el canal privado #📋-registro.
const { EmbedBuilder } = require('discord.js');
const db = require('./db');

const COLORS = { info: 0xd4d4d8, ok: 0x4ade80, warn: 0xfbbf24, danger: 0xf87171 };

/**
 * @param guild servidor
 * @param {object} o { title, text, user (quien lo hizo), type: 'info'|'ok'|'warn'|'danger' }
 */
async function log(guild, { title, text, user, type = 'info' }) {
  const channel = guild?.channels.cache.get(db.getConfig(guild.id).logChannel);
  if (!channel) return;
  const embed = new EmbedBuilder().setColor(COLORS[type]).setTitle(title).setTimestamp();
  if (text) embed.setDescription(text);
  if (user) embed.setFooter({ text: `Por ${user.displayName ?? user.globalName ?? user.username ?? user.tag}`, iconURL: user.displayAvatarURL?.() });
  await channel.send({ embeds: [embed], allowedMentions: { parse: [] } }).catch((e) => console.error('[log]', e.message));
}

module.exports = { log };
