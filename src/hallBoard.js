// Clasificación en #🏆-salón-de-la-fama: una imagen de la tabla (como una captura) y debajo el top 3 etiquetado.
// Se actualiza sola cada vez que cambian los puntos: se editan los mismos dos mensajes, sin avisar a nadie.
const { AttachmentBuilder } = require('discord.js');
const db = require('./db');
const { canvas } = require('./welcome');

const W = 1200;
const MEDALS = ['🥇', '🥈', '🥉'];
const PODIUM = [
  { color: '#f2b84b', dark: '#7a5212', label: '1º' },
  { color: '#c9d3e0', dark: '#55606e', label: '2º' },
  { color: '#e0915a', dark: '#6e3a17', label: '3º' },
];
const ROWS = 7; // puestos 4 a 10
const fmt = (n) => n.toLocaleString('es-ES');

/** Premio de cada puesto del podio (en la configuración: por defecto 5€, 3€ y 2€). */
const prizes = (guildId) => db.getConfig(guildId).prizes ?? [];

/** Quita lo que la fuente no puede dibujar (emojis…) para que no salgan cuadraditos. */
const clean = (name) => String(name ?? '').replace(/[^\p{Script=Latin}\p{N}\p{P}\p{Zs}]/gu, '').replace(/\s+/g, ' ').trim() || 'Jugador';

function fit(ctx, text, maxWidth, size, family) {
  let s = size;
  ctx.font = `${s}px "${family}"`;
  while (ctx.measureText(text).width > maxWidth && s > 14) {
    s -= 2;
    ctx.font = `${s}px "${family}"`;
  }
  return s;
}

function round(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** Foto redonda (o la inicial si no hay foto). */
function avatar(ctx, img, name, cx, cy, r, ring) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  if (img) ctx.drawImage(img, cx - r, cy - r, r * 2, r * 2);
  else {
    ctx.fillStyle = '#5a2a30';
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    ctx.fillStyle = '#f7e9e6';
    ctx.font = `${Math.round(r)}px "Montserrat Black"`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(clean(name)[0].toUpperCase(), cx, cy + 2);
  }
  ctx.restore();
  if (ring) {
    ctx.strokeStyle = ring;
    ctx.lineWidth = Math.max(3, r / 9);
    ctx.beginPath();
    ctx.arc(cx, cy, r + ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/**
 * Dibuja la tabla.
 * @param o { guildName, guildIcon (Buffer|null), season, players (los 10 primeros): [{ name, points, wins, losses, avatar (Buffer|null) }], total, prizes, games, updatedAt }
 */
async function boardImage({ guildName, guildIcon, season, players, total = players.length, prizes: money = [], games = 0, updatedAt = new Date() }) {
  const { createCanvas, loadImage } = canvas();
  const rest = players.slice(3, 3 + ROWS);
  const H = 330 + 330 + (players.length > 3 ? 40 + rest.length * 74 : 0) + 70;
  const c = createCanvas(W, H);
  const ctx = c.getContext('2d');
  const load = (buf) => (buf ? loadImage(buf).catch(() => null) : null);

  // Fondo: vino oscuro con manchas de color, como la web
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#1d0a0e');
  bg.addColorStop(1, '#14070a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  for (const [x, y, r, col] of [[120, 40, 520, 'rgba(196,82,74,0.55)'], [W - 80, H - 60, 560, 'rgba(139,58,122,0.45)'], [W * 0.62, 120, 340, 'rgba(232,160,79,0.25)']]) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, col);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  // Cabecera: logo, nombre del servidor y temporada
  const icon = await load(guildIcon);
  round(ctx, 50, 46, 96, 96, 26);
  ctx.save();
  ctx.clip();
  if (icon) ctx.drawImage(icon, 50, 46, 96, 96);
  else { ctx.fillStyle = '#3a1519'; ctx.fillRect(50, 46, 96, 96); }
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 2;
  round(ctx, 50, 46, 96, 96, 26);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#e8775f';
  ctx.font = '22px "Montserrat Black"';
  ctx.fillText(`CLASIFICACIÓN · TEMPORADA ${season}`, 172, 82);
  ctx.fillStyle = '#ffffff';
  fit(ctx, clean(guildName).toUpperCase(), 620, 52, 'Montserrat Black');
  ctx.fillText(clean(guildName).toUpperCase(), 170, 136);

  // Etiqueta "en directo" a la derecha
  ctx.font = '20px "Montserrat"';
  const when = `Actualizada ${updatedAt.toLocaleString('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`;
  const tw = ctx.measureText(when).width + 64;
  round(ctx, W - 50 - tw, 70, tw, 46, 23);
  ctx.fillStyle = 'rgba(255,240,236,0.1)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,235,228,0.22)';
  ctx.stroke();
  ctx.fillStyle = '#4ade80';
  ctx.beginPath();
  ctx.arc(W - 50 - tw + 26, 93, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f7e9e6';
  ctx.fillText(when, W - 50 - tw + 44, 100);

  // Podio: 2º, 1º, 3º
  const top = 190;
  const cardW = 340;
  const slots = [{ i: 1, x: 60, y: top + 40 }, { i: 0, x: (W - cardW) / 2, y: top }, { i: 2, x: W - 60 - cardW, y: top + 40 }];
  const avatars = await Promise.all(players.slice(0, 3).map((p) => load(p.avatar)));
  for (const { i, x, y } of slots) {
    const p = players[i];
    const st = PODIUM[i];
    const h = 400 - (y - top);
    // Tarjeta de cristal con el color del puesto
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, `${st.color}40`);
    g.addColorStop(1, 'rgba(255,240,236,0.04)');
    round(ctx, x, y, cardW, h, 30);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = `${st.color}88`;
    ctx.lineWidth = 2;
    ctx.stroke();
    const shine = ctx.createLinearGradient(x, y, x + cardW * 0.6, y + h * 0.5);
    shine.addColorStop(0, 'rgba(255,255,255,0.14)');
    shine.addColorStop(1, 'rgba(255,255,255,0)');
    round(ctx, x, y, cardW, h, 30);
    ctx.fillStyle = shine;
    ctx.fill();

    const cx = x + cardW / 2;
    // Medalla con el puesto
    ctx.fillStyle = st.color;
    ctx.beginPath();
    ctx.arc(cx, y, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = st.dark;
    ctx.font = '24px "Montserrat Black"';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(st.label, cx, y + 2);
    ctx.textBaseline = 'alphabetic';

    if (!p) {
      ctx.fillStyle = 'rgba(247,233,230,0.45)';
      ctx.font = '26px "Montserrat"';
      ctx.fillText('Libre', cx, y + 150);
      ctx.font = '18px "Montserrat"';
      ctx.fillText('¡Juega y ocupa este puesto!', cx, y + 186);
    } else {
      avatar(ctx, avatars[i], p.name, cx, y + 100, i === 0 ? 62 : 54, st.color);
      ctx.fillStyle = '#ffffff';
      fit(ctx, clean(p.name), cardW - 40, 30, 'Montserrat Black');
      ctx.fillText(clean(p.name), cx, y + 205);
      ctx.fillStyle = st.color;
      fit(ctx, `${fmt(p.points)} pts`, cardW - 40, 44, 'Montserrat Black');
      ctx.fillText(`${fmt(p.points)} pts`, cx, y + 258);
      ctx.fillStyle = 'rgba(247,233,230,0.7)';
      ctx.font = '19px "Montserrat"';
      ctx.fillText(`${p.wins}V · ${p.losses}D`, cx, y + 290);
    }
    // Premio
    if (money[i]) {
      const label = `PREMIO ${money[i]}`;
      ctx.font = '22px "Montserrat Black"';
      const pw = ctx.measureText(label).width + 40;
      round(ctx, cx - pw / 2, y + h - 62, pw, 42, 21);
      ctx.fillStyle = st.color;
      ctx.fill();
      ctx.fillStyle = st.dark;
      ctx.fillText(label, cx, y + h - 33);
    }
  }

  // Del 4º al 10º
  let y = top + 400 + 40;
  if (players.length > 3) {
    const rowAvatars = await Promise.all(rest.map((p) => load(p.avatar)));
    rest.forEach((p, k) => {
      const ry = y + k * 74;
      round(ctx, 60, ry, W - 120, 62, 18);
      ctx.fillStyle = 'rgba(255,240,236,0.07)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,235,228,0.14)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(247,233,230,0.55)';
      ctx.font = '24px "Montserrat Black"';
      ctx.fillText(`#${k + 4}`, 86, ry + 40);
      avatar(ctx, rowAvatars[k], p.name, 178, ry + 31, 21, null);
      ctx.fillStyle = '#ffffff';
      fit(ctx, clean(p.name), 520, 24, 'Montserrat Black');
      ctx.fillText(clean(p.name), 214, ry + 40);
      ctx.textAlign = 'right';
      ctx.fillStyle = 'rgba(247,233,230,0.6)';
      ctx.font = '19px "Montserrat"';
      ctx.fillText(`${p.wins}V · ${p.losses}D`, W - 270, ry + 39);
      ctx.fillStyle = '#f7e9e6';
      ctx.font = '26px "Montserrat Black"';
      ctx.fillText(`${fmt(p.points)} pts`, W - 86, ry + 41);
    });
    y += rest.length * 74;
  }

  // Pie
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(247,233,230,0.5)';
  ctx.font = '18px "Montserrat"';
  ctx.fillText(players.length
    ? `${fmt(total)} jugadores · ${fmt(games)} partidas · /leaderboard para verla entera`
    : 'Todavía nadie tiene puntos esta temporada · crea una partida con /game', W / 2, H - 34);

  return c.encode('png');
}

// ------------------------------------------------------------ Mensajes en el canal

const avatarBuffer = async (member) => {
  if (!member) return null;
  try {
    const res = await fetch(member.displayAvatarURL({ extension: 'png', size: 128, forceStatic: true }));
    return res.ok ? Buffer.from(await res.arrayBuffer()) : null;
  } catch {
    return null;
  }
};

/** Texto de debajo de la imagen: el top 3 etiquetado (sin avisarles) con su premio. */
function tagsText(guildId, top) {
  const money = prizes(guildId);
  if (!top.length) return '🏆 **TOP 3**\nTodavía no hay nadie. ¡Crea una partida con `/game` y entra en el podio!';
  return `🏆 **TOP 3 ahora mismo**\n${top.map(([id, pts], i) => `${MEDALS[i]} <@${id}> · **${fmt(pts)}** pts${money[i] ? ` · 💶 **${money[i]}**` : ''}`).join('\n')}`;
}

async function render(guild) {
  const ranking = db.getRanking(guild.id);
  const stats = db.playerStats(guild.id);
  const shown = ranking.slice(0, 3 + ROWS);
  const members = await Promise.all(shown.map(([id]) => guild.members.fetch(id).catch(() => null)));
  const players = await Promise.all(shown.map(async ([id, points], i) => ({
    name: members[i]?.displayName ?? 'Ex-miembro',
    points,
    wins: stats[id]?.wins ?? 0,
    losses: stats[id]?.losses ?? 0,
    avatar: await avatarBuffer(members[i]),
  })));
  const iconUrl = guild.iconURL({ extension: 'png', size: 256, forceStatic: true });
  const guildIcon = iconUrl ? await fetch(iconUrl).then((r) => (r.ok ? r.arrayBuffer() : null)).then((b) => (b ? Buffer.from(b) : null)).catch(() => null) : null;
  const png = await boardImage({
    guildName: guild.name, guildIcon, season: db.getSeason(guild.id).number, players, total: ranking.length,
    prizes: prizes(guild.id), games: db.countGames(guild.id),
  });
  return { png, tags: tagsText(guild.id, ranking.slice(0, 3)) };
}

const running = new Map(); // guildId -> promesa en curso
const pending = new Map(); // guildId -> temporizador

/** Pone (o actualiza) la imagen de la tabla en el salón de la fama. */
async function updateBoard(guild) {
  const hall = require('./hall');
  const channel = guild.channels.cache.get(db.getConfig(guild.id).hallChannel) ?? await hall.ensureHallChannel(guild).catch(() => null);
  if (!channel) return;
  const { png, tags } = await render(guild);
  const file = new AttachmentBuilder(png, { name: 'clasificacion.png', description: 'Tabla de la clasificación' });
  const key = `hallBoard:${guild.id}`;
  const saved = db.getMeta(key) ?? {};
  const quiet = { parse: [] }; // salen etiquetados, pero sin notificación
  const image = saved.image && await channel.messages.fetch(saved.image).catch(() => null);
  const text = saved.tags && await channel.messages.fetch(saved.tags).catch(() => null);
  if (image && text) {
    await image.edit({ content: '', files: [file], attachments: [] });
    await text.edit({ content: tags, allowedMentions: quiet });
    return;
  }
  // Primera vez (o alguien los borró): se mandan de nuevo
  await image?.delete().catch(() => {});
  await text?.delete().catch(() => {});
  const m1 = await channel.send({ files: [file] });
  const m2 = await channel.send({ content: tags, allowedMentions: quiet });
  db.setMeta(key, { image: m1.id, tags: m2.id });
}

/** Lo mismo, pero espera unos segundos para juntar varios cambios seguidos en una sola actualización. */
function scheduleBoard(guild, delay = 4000) {
  clearTimeout(pending.get(guild.id));
  pending.set(guild.id, setTimeout(() => {
    pending.delete(guild.id);
    const prev = running.get(guild.id) ?? Promise.resolve();
    const next = prev.then(() => updateBoard(guild)).catch((e) => console.error('[tabla salón]', e.message));
    running.set(guild.id, next);
  }, delay));
}

module.exports = { boardImage, updateBoard, scheduleBoard, tagsText, prizes };
