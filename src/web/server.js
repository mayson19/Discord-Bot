// Panel web del bot: tabla, perfiles, partidas y panel de administración para la corona.
// Se activa poniendo DISCORD_CLIENT_SECRET y WEB_URL en el .env.
const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const auth = require('./auth');
const api = require('./api');
const { isCrown } = require('../permissions');

const PUBLIC = path.join(__dirname, 'public');
const FONTS = path.join(__dirname, '..', '..', 'assets', 'fonts');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml' };
const SECURITY = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' https: data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; form-action 'self'",
};

function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', ...SECURITY });
  res.end(type.startsWith('application/json') ? JSON.stringify(body) : body);
}

const VERSION = Date.now().toString(36);

function serveFile(res, dir, rel) {
  const file = path.join(dir, path.normalize(rel).replace(/^(\.\.[/\\])+/, ''));
  if (!file.startsWith(dir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return false;
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache', ...SECURITY });
  if (path.basename(file) === 'index.html') {
    // Cada vez que el bot arranca (tras actualizar), app.js y style.css llevan un número nuevo: el navegador no usa copias viejas
    res.end(fs.readFileSync(file, 'utf8').replace(/(\/(?:app\.js|style\.css))"/g, `$1?v=${VERSION}"`));
    return true;
  }
  fs.createReadStream(file).pipe(res);
  return true;
}

function readBody(req, limit = 8 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(new api.HttpError(413, 'Demasiado grande.')); req.destroy(); } else chunks.push(c);
    });
    req.on('end', () => {
      try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {}); } catch { reject(new api.HttpError(400, 'JSON no válido.')); }
    });
    req.on('error', reject);
  });
}

/** Webs que pueden preguntar si alguien está en el servidor (para el botón de droppilotcalc.com). */
const SITES = () => (process.env.SITE_ORIGINS || 'https://droppilotcalc.com,https://www.droppilotcalc.com').split(',').map((x) => x.trim()).filter(Boolean);
const memberCache = new Map(); // id -> { member, at }
async function isMember(guild, id) {
  const hit = memberCache.get(id);
  if (hit && Date.now() - hit.at < 5 * 60 * 1000) return hit.member;
  const member = Boolean(guild.members.cache.get(id) ?? await guild.members.fetch(id).catch(() => null));
  if (memberCache.size > 5000) memberCache.clear();
  memberCache.set(id, { member, at: Date.now() });
  return member;
}

/** Las peticiones que cambian algo tienen que venir de la propia web (evita que otra página las haga por ti). */
function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try { return new URL(origin).host === req.headers.host || new URL(origin).host === new URL(process.env.WEB_URL).host; } catch { return false; }
}

/** Llaves de un solo uso para que el bot abra la página de la captura de la tabla (nadie más puede). */
const captureKeys = new Map(); // llave -> id del servidor
function newCaptureKey(guildId) {
  const key = crypto.randomBytes(24).toString('hex');
  captureKeys.set(key, guildId);
  setTimeout(() => captureKeys.delete(key), 60 * 1000).unref();
  return key;
}

function createServer(client) {
  const guildId = process.env.GUILD_ID;
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const p = url.pathname;
    try {
      // --- Inicio de sesión
      if (p === '/auth/login') return auth.startLogin(res, client.application?.id ?? process.env.CLIENT_ID);
      if (p === '/auth/callback') {
        await auth.finishLogin(req, res, client.application?.id ?? process.env.CLIENT_ID);
        res.writeHead(302, { Location: '/' }).end();
        return;
      }
      if (p === '/auth/logout') {
        auth.logout(res);
        res.writeHead(302, { Location: '/' }).end();
        return;
      }

      // --- Datos públicos para la pantalla de entrar (nombre y foto, nada más)
      if (p === '/api/public') {
        const guild = client.guilds.cache.get(guildId);
        return send(res, 200, { guild: guild?.name ?? null, guildIcon: guild?.iconURL({ size: 256, extension: 'png' }) ?? null, botAvatar: client.user?.displayAvatarURL({ size: 256, extension: 'png' }) ?? null });
      }

      // --- Datos de la tabla para la captura del salón de la fama (solo con la llave que crea el propio bot)
      if (p === '/api/captura') {
        const key = url.searchParams.get('t');
        const forGuild = key && captureKeys.get(key);
        if (!forGuild) return send(res, 404, { error: 'No encontrado.' });
        captureKeys.delete(key);
        const guild = client.guilds.cache.get(forGuild);
        if (!guild) return send(res, 503, { error: 'El bot todavía está arrancando.' });
        return send(res, 200, await api.leaderboard({ guild }));
      }

      // --- ¿Está esta persona en el servidor? Solo dice sí o no, y solo a las webs de SITE_ORIGINS.
      const asks = p.match(/^\/api\/miembro\/(\d{1,25})$/);
      if (asks) {
        const origin = req.headers.origin;
        const cors = SITES().includes(origin) ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {};
        if (req.method === 'OPTIONS') { res.writeHead(204, { ...cors, 'Access-Control-Allow-Methods': 'GET', 'Access-Control-Max-Age': '86400' }).end(); return; }
        const guild = client.guilds.cache.get(guildId);
        const body = { member: guild ? await isMember(guild, asks[1]) : false, url: process.env.WEB_URL ?? null, name: guild?.name ?? null, icon: guild?.iconURL({ size: 256, extension: 'png' }) ?? null };
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, max-age=60', ...SECURITY, ...cors });
        res.end(JSON.stringify(body));
        return;
      }

      // --- API
      if (p.startsWith('/api/')) {
        const user = auth.sessionUser(req);
        if (!user) return send(res, 401, { error: 'Inicia sesión con Discord.' });
        const guild = client.guilds.cache.get(guildId);
        if (!guild) return send(res, 503, { error: 'El bot todavía está arrancando. Prueba en unos segundos.' });
        const member = guild.members.cache.get(user.id) ?? await guild.members.fetch(user.id).catch(() => null);
        const ctx = { guild, user, member };
        if (p === '/api/me') return send(res, 200, await api.me(ctx));
        if (!member) return send(res, 403, { error: 'No estás en el servidor.' });

        if (req.method === 'GET') {
          if (p === '/api/leaderboard') return send(res, 200, await api.leaderboard(ctx));
          if (p === '/api/games') return send(res, 200, await api.games(ctx, Number(url.searchParams.get('limit')) || 30));
          if (p === '/api/seasons') return send(res, 200, await api.seasons(ctx));
          if (p === '/api/chips') return send(res, 200, await api.chipsRanking(ctx));
          const prof = p.match(/^\/api\/profile\/(\d+)$/);
          if (prof) return send(res, 200, await api.profile(ctx, prof[1]));
          if (p === '/api/members') return send(res, 200, await api.searchMembers(ctx, url.searchParams.get('q')));
          if (p === '/api/voice') return send(res, 200, api.voiceMembers(ctx));
          if (p === '/api/tournaments') return send(res, 200, await api.tournaments(ctx));
          const pic = p.match(/^\/api\/torneo-foto\/(\d+)$/);
          if (pic) {
            const { file, type } = api.tournamentPic(ctx, pic[1]);
            res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'private, max-age=86400', ...SECURITY });
            return fs.createReadStream(file).pipe(res);
          }
        }

        // --- Lo que puede hacer cualquier miembro: crear partidas y votar su resultado
        const mine = p.match(/^\/api\/do\/(\w+)$/)?.[1];
        if (req.method === 'POST' && mine && Object.hasOwn(api.MEMBER_ACTIONS, mine)) {
          if (!sameOrigin(req) || !String(req.headers['content-type']).includes('application/json')) return send(res, 403, { error: 'Petición no permitida.' });
          const body = await readBody(req, mine === 'tournamentSubmit' ? 12 * 1024 * 1024 : 64 * 1024);
          return send(res, 200, await api.MEMBER_ACTIONS[mine](ctx, body));
        }

        // --- Administración: solo la corona (rol más alto) y el dueño del servidor
        if (p.startsWith('/api/admin/')) {
          if (!isCrown(member, guild.id)) return send(res, 403, { error: 'Solo la 👑 corona puede usar el panel de administración.' });
          if (req.method === 'GET' && p === '/api/admin/state') return send(res, 200, await api.adminState(ctx));
          if (req.method === 'GET' && p === '/api/admin/voice') return send(res, 200, api.voiceMembers(ctx));
          if (req.method === 'GET' && p === '/api/admin/members') return send(res, 200, await api.searchMembers(ctx, url.searchParams.get('q')));
          if (req.method === 'GET' && p === '/api/admin/backup') {
            res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Disposition': `attachment; filename="copia-bot_${new Date().toISOString().slice(0, 10)}.json"`, 'Cache-Control': 'no-store', ...SECURITY });
            return res.end(require('../db').exportAll());
          }
          const action = p.match(/^\/api\/admin\/do\/(\w+)$/)?.[1];
          if (req.method === 'POST' && action && Object.hasOwn(api.ACTIONS, action)) {
            if (!sameOrigin(req) || !String(req.headers['content-type']).includes('application/json')) return send(res, 403, { error: 'Petición no permitida.' });
            const body = await readBody(req);
            return send(res, 200, await api.ACTIONS[action](ctx, body));
          }
        }
        return send(res, 404, { error: 'No encontrado.' });
      }

      // --- Archivos de la web
      if (p.startsWith('/fonts/') && serveFile(res, FONTS, p.slice(7))) return;
      if (p !== '/' && serveFile(res, PUBLIC, p.slice(1))) return;
      return serveFile(res, PUBLIC, 'index.html') || send(res, 404, 'No encontrado', 'text/plain');
    } catch (err) {
      if (err instanceof api.HttpError) return send(res, err.status, { error: err.message });
      console.error('[web]', err);
      if (p.startsWith('/auth/')) return send(res, 400, `<meta charset="utf-8"><p style="font-family:sans-serif">❌ ${String(err.message).replace(/</g, '&lt;')}</p><a href="/">Volver</a>`, 'text/html; charset=utf-8');
      return send(res, 500, { error: 'Ha fallado algo en el bot.' });
    }
  });
}

/** Arranca la web si está configurada. Escucha solo en el propio servidor: se publica con el túnel de Cloudflare. */
function startWeb(client) {
  if (!process.env.DISCORD_CLIENT_SECRET || !process.env.WEB_URL) {
    console.log('🌐 Panel web desactivado (falta DISCORD_CLIENT_SECRET o WEB_URL en el .env).');
    return null;
  }
  const port = Number(process.env.WEB_PORT) || 3000;
  const server = createServer(client);
  server.listen(port, process.env.WEB_HOST || '127.0.0.1', () => console.log(`🌐 Panel web en ${process.env.WEB_URL} (puerto ${port})`));
  server.on('error', (e) => console.error('❌ Panel web:', e.message));
  return server;
}

module.exports = { startWeb, createServer, newCaptureKey };
