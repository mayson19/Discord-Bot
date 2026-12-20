// Lista negra: gente que no puede volver a entrar al servidor.
// Se le banea; si alguien le quita el ban, el bot le vuelve a banear; y si aun así entra, se le echa al momento.
const fs = require('node:fs');
const path = require('node:path');
const { EmbedBuilder } = require('discord.js');
const db = require('./db');
const { log } = require('./log');

const key = (guildId) => `blacklist:${guildId}`;
// Los GIF se guardan en el disco: el enlace de Discord de un archivo subido caduca
const GIFS = () => path.join(process.env.DATA_DIR || path.join(__dirname, '..', 'data'), 'listanegra');
const MAX_GIF = 8 * 1024 * 1024;
const GIF_TYPES = { 'image/gif': 'gif', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'video/mp4': 'mp4' };

/** Descarga el GIF subido con el comando y lo guarda. Devuelve el nombre del archivo o un error. */
async function saveGif(userId, attachment) {
  const ext = GIF_TYPES[(attachment.contentType ?? '').split(';')[0]];
  if (!ext) return { error: 'El archivo tiene que ser un GIF, una imagen (PNG, JPG, WEBP) o un vídeo MP4.' };
  if (attachment.size > MAX_GIF) return { error: 'El GIF pesa demasiado (máximo 8 MB).' };
  const res = await fetch(attachment.url).catch(() => null);
  if (!res?.ok) return { error: 'No he podido descargar el GIF. Prueba otra vez.' };
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_GIF) return { error: 'El GIF pesa demasiado (máximo 8 MB).' };
  fs.mkdirSync(GIFS(), { recursive: true });
  const file = `${userId}.${ext}`;
  for (const old of fs.readdirSync(GIFS()).filter((f) => f.startsWith(`${userId}.`))) fs.rmSync(path.join(GIFS(), old), { force: true });
  fs.writeFileSync(path.join(GIFS(), file), buf);
  return { file };
}

/** Enlace válido (Tenor, Giphy o cualquier https). */
const cleanLink = (url) => {
  try {
    const u = new URL(String(url ?? '').trim());
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch { return null; }
};

/** { userId: { tag, reason, by, at } } */
const list = (guildId) => db.getMeta(key(guildId)) ?? {};
const isBlacklisted = (guildId, userId) => Boolean(list(guildId)[userId]);
const banReason = (entry) => `Lista negra${entry?.reason ? `: ${entry.reason}` : ''}`.slice(0, 500);

/** Mensaje privado a la persona. Devuelve true si le ha llegado. */
async function notify(user, guild, entry) {
  const embed = new EmbedBuilder()
    .setColor(0xb91c1c)
    .setTitle('🚫 Estás en la lista negra')
    .setDescription(`Te han mandao a tomar por culo de **${guild.name}**.\nNo puedes volver a entrar: si entras, se te volverá a echar al momento.`)
    .setTimestamp();
  if (entry.reason) embed.addFields({ name: 'Motivo', value: entry.reason.slice(0, 1000) });
  const payload = { embeds: [embed], files: [] };
  const gifPath = entry.gifFile && path.join(GIFS(), entry.gifFile);
  if (gifPath && fs.existsSync(gifPath)) {
    payload.files.push({ attachment: gifPath, name: entry.gifFile });
    if (!entry.gifFile.endsWith('.mp4')) embed.setImage(`attachment://${entry.gifFile}`);
  }
  const sent = await user.send(payload).then(() => true, () => false);
  // Un enlace de Tenor o Giphy se manda aparte para que Discord lo enseñe como GIF
  if (sent && entry.gifUrl) await user.send({ content: entry.gifUrl }).catch(() => {});
  return sent;
}

/** Añade a alguien: mensaje privado, ban y a la lista. */
async function add(guild, user, { reason, by, gif, gifUrl }) {
  const entry = { tag: user.tag ?? user.username, reason: reason || null, by: by.id, at: Date.now() };
  if (gif) entry.gifFile = gif;
  if (gifUrl) entry.gifUrl = gifUrl;
  db.setMeta(key(guild.id), { ...list(guild.id), [user.id]: entry });
  // El mensaje va antes del ban: después ya no comparte servidor con el bot y no le llegaría
  const dm = await notify(user, guild, entry);
  let banned = true;
  let banError = null;
  await guild.members.ban(user.id, { reason: banReason(entry), deleteMessageSeconds: 0 }).catch((err) => { banned = false; banError = err.message; });
  log(guild, {
    title: '🚫 Añadido a la lista negra',
    text: `<@${user.id}> (${entry.tag})${entry.reason ? `\n**Motivo:** ${entry.reason}` : ''}\n${banned ? '🔨 Baneado' : `⚠️ No se pudo banear: ${banError}`} · ${dm ? '📩 Mensaje enviado' : '📭 Tiene los MD cerrados'}`,
    user: by,
    type: 'danger',
  });
  return { dm, banned, banError };
}

/** Lo quita de la lista y le quita el ban (para que pueda volver). */
async function remove(guild, userId, { by, unban = true }) {
  const all = list(guild.id);
  const entry = all[userId];
  if (!entry) return null;
  delete all[userId];
  db.setMeta(key(guild.id), all);
  if (entry.gifFile) fs.rmSync(path.join(GIFS(), entry.gifFile), { force: true });
  let unbanned = false;
  if (unban) unbanned = await guild.bans.remove(userId, 'Quitado de la lista negra').then(() => true, () => false);
  log(guild, { title: '✅ Quitado de la lista negra', text: `<@${userId}> (${entry.tag})${unbanned ? ' · ban quitado' : ''}`, user: by, type: 'warn' });
  return { entry, unbanned };
}

/** Alguien de la lista ha entrado: se le avisa y se le banea otra vez. */
async function onJoin(member) {
  const entry = list(member.guild.id)[member.id];
  if (!entry) return false;
  await notify(member.user, member.guild, entry);
  const ok = await member.ban({ reason: banReason(entry), deleteMessageSeconds: 0 }).then(() => true, () => member.kick(banReason(entry)).then(() => true, () => false));
  log(member.guild, { title: '🚫 Alguien de la lista negra ha intentado entrar', text: `<@${member.id}> (${entry.tag}) · ${ok ? 'echado y baneado otra vez' : '⚠️ no he podido echarle (¿me falta el permiso de banear?)'}`, type: 'danger' });
  return true;
}

/** Le han quitado el ban a alguien de la lista: se le vuelve a banear. */
async function onUnban(ban) {
  const entry = list(ban.guild.id)[ban.user.id];
  if (!entry) return false;
  const ok = await ban.guild.members.ban(ban.user.id, { reason: banReason(entry), deleteMessageSeconds: 0 }).then(() => true, () => false);
  log(ban.guild, { title: '🚫 Le han quitado el ban a alguien de la lista negra', text: `<@${ban.user.id}> (${entry.tag}) · ${ok ? 'baneado otra vez' : '⚠️ no he podido banearle otra vez'}\nPara dejarle volver, usa \`/blacklist quitar\`.`, type: 'danger' });
  return true;
}

module.exports = { saveGif, cleanLink, list, isBlacklisted, add, remove, onJoin, onUnban };
