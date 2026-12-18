// Mensaje de bienvenida con una imagen personalizada (foto, nombre y número de miembro).
const path = require('node:path');
const { AttachmentBuilder, ChannelType, PermissionFlagsBits } = require('discord.js');
const db = require('./db');

let canvasLib = null;
function canvas() {
  if (canvasLib) return canvasLib;
  canvasLib = require('@napi-rs/canvas');
  const fonts = path.join(__dirname, '..', 'assets', 'fonts');
  canvasLib.GlobalFonts.registerFromPath(path.join(fonts, 'montserrat-latin-800-normal.woff2'), 'Montserrat Black');
  canvasLib.GlobalFonts.registerFromPath(path.join(fonts, 'montserrat-latin-500-normal.woff2'), 'Montserrat');
  return canvasLib;
}

const W = 1100;
const H = 420;

/** Reduce la letra hasta que el texto quepa. */
function fitText(ctx, text, maxWidth, size, family) {
  let s = size;
  do {
    ctx.font = `${s}px "${family}"`;
    s -= 2;
  } while (ctx.measureText(text).width > maxWidth && s > 20);
}

/** Quita lo que la fuente no puede dibujar (emojis, letras raras) para que no salgan cuadraditos. */
const clean = (name) => name.replace(/[^\p{Script=Latin}\p{N}\p{P}\p{Zs}]/gu, '').replace(/\s+/g, ' ').trim() || 'Nuevo miembro';

/**
 * Dibuja la tarjeta.
 * @param {object} o { name, avatar (Buffer|null), guildName, count }
 */
async function welcomeCard({ name, avatar, guildName, count }) {
  const { createCanvas, loadImage } = canvas();
  const c = createCanvas(W, H);
  const ctx = c.getContext('2d');

  // Fondo: degradado oscuro con brillos dorados
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#0f0f14');
  bg.addColorStop(1, '#1c1a24');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  for (const [x, y, r, a] of [[180, 60, 260, 0.18], [980, 380, 300, 0.14], [700, -40, 200, 0.08]]) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(232,198,106,${a})`);
    g.addColorStop(1, 'rgba(232,198,106,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  // Marco
  ctx.strokeStyle = 'rgba(232,198,106,0.55)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(18, 18, W - 36, H - 36, 28);
  ctx.stroke();

  // Foto redonda con anillo dorado
  const cx = 230;
  const cy = H / 2;
  const r = 125;
  const ring = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  ring.addColorStop(0, '#f5d98b');
  ring.addColorStop(1, '#b8893a');
  ctx.fillStyle = ring;
  ctx.beginPath();
  ctx.arc(cx, cy, r + 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  const img = avatar ? await loadImage(avatar).catch(() => null) : null;
  if (img) ctx.drawImage(img, cx - r, cy - r, r * 2, r * 2);
  else {
    ctx.fillStyle = '#2a2833';
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    ctx.fillStyle = '#e8c66a';
    ctx.font = '110px "Montserrat Black"';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(clean(name)[0]?.toUpperCase() ?? '?', cx, cy + 6);
  }
  ctx.restore();

  // Textos
  const x = 420;
  const maxW = W - x - 60;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#e8c66a';
  ctx.font = '30px "Montserrat"';
  ctx.fillText('B I E N V E N I D @   A', x, 130);
  ctx.fillStyle = '#ffffff';
  fitText(ctx, clean(guildName).toUpperCase(), maxW, 64, 'Montserrat Black');
  ctx.fillText(clean(guildName).toUpperCase(), x, 200);

  ctx.fillStyle = '#ffffff';
  fitText(ctx, clean(name), maxW, 54, 'Montserrat Black');
  ctx.shadowColor = 'rgba(232,198,106,0.6)';
  ctx.shadowBlur = 18;
  ctx.fillText(clean(name), x, 285);
  ctx.shadowBlur = 0;

  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.font = '28px "Montserrat"';
  ctx.fillText(`Eres el miembro #${count.toLocaleString('es-ES')}`, x, 335);

  return c.encode('png');
}

/** Canal de bienvenidas: el que esté elegido, el canal de sistema del servidor, o crea #👋-bienvenida. */
async function ensureWelcomeChannel(guild) {
  const { welcomeChannel } = db.getConfig(guild.id);
  let channel = guild.channels.cache.get(welcomeChannel)
    ?? guild.channels.cache.find((c) => c.type === ChannelType.GuildText && /bienvenid/i.test(c.name))
    ?? guild.systemChannel;
  if (!channel) {
    channel = await guild.channels.create({
      name: '👋-bienvenida',
      type: ChannelType.GuildText,
      topic: 'Bienvenidas a la gente nueva',
      permissionOverwrites: [
        { id: guild.roles.everyone.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AddReactions], deny: [PermissionFlagsBits.SendMessages] },
        { id: guild.members.me.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.AttachFiles, PermissionFlagsBits.EmbedLinks] },
      ],
      reason: 'Canal de bienvenidas del bot',
    });
  }
  if (channel.id !== welcomeChannel) db.setConfig(guild.id, { welcomeChannel: channel.id });
  return channel;
}

async function fetchAvatar(member) {
  try {
    const res = await fetch(member.displayAvatarURL({ extension: 'png', size: 256, forceStatic: true }));
    return res.ok ? Buffer.from(await res.arrayBuffer()) : null;
  } catch {
    return null;
  }
}

/** Manda la bienvenida de un miembro nuevo. */
async function welcome(member) {
  const { welcomeEnabled } = db.getConfig(member.guild.id);
  if (!welcomeEnabled || member.user.bot) return;
  const channel = await ensureWelcomeChannel(member.guild);
  const png = await welcomeCard({
    name: member.displayName,
    avatar: await fetchAvatar(member),
    guildName: member.guild.name,
    count: member.guild.memberCount,
  });
  await channel.send({
    content: `👋 ¡Bienvenid@ <@${member.id}> a **${member.guild.name}**!${db.getConfig(member.guild.id).gamesChannel ? ` Pásate por <#${db.getConfig(member.guild.id).gamesChannel}> para echar unas partidas 🎮` : ''}`,
    files: [new AttachmentBuilder(png, { name: 'bienvenida.png' })],
    allowedMentions: { users: [member.id] },
  });
}

module.exports = { welcome, welcomeCard, ensureWelcomeChannel, canvas };
