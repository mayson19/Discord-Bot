// Registro de acciones en el canal privado #📋-registro.
const { EmbedBuilder } = require('discord.js');
const db = require('./db');

const COLORS = { info: 0xd4d4d8, ok: 0x4ade80, warn: 0xfbbf24, danger: 0xf87171 };

/**
 * @param guild servidor
 * @param {object} o { title, text, user (quien lo hizo), type: 'info'|'ok'|'warn'|'danger' }
 */
async function log(guild, { title, text, user, type = 'info' }) {
  // Historial para el panel web (últimas 100 acciones)
  if (guild?.id) {
    const key = `activity:${guild.id}`;
    const by = user ? (user.displayName ?? user.globalName ?? user.username ?? user.tag) : null;
    db.setMeta(key, [{ at: Date.now(), title, text: text ?? null, by, type }, ...(db.getMeta(key) ?? [])].slice(0, 100));
  }
  const channel = guild?.channels.cache.get(db.getConfig(guild.id).logChannel);
  if (!channel) return;
  const embed = new EmbedBuilder().setColor(COLORS[type]).setTitle(title).setTimestamp();
  if (text) embed.setDescription(text);
  if (user) {
    const icon = user.displayAvatarURL?.();
    embed.setFooter({ text: `Por ${user.displayName ?? user.globalName ?? user.username ?? user.tag}`, iconURL: /^https?:\/\//.test(icon ?? '') ? icon : undefined });
  }
  await channel.send({ embeds: [embed], allowedMentions: { parse: [] } }).catch((e) => console.error('[log]', e.message));
}

module.exports = { log };
