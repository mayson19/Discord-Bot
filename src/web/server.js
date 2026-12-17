const express = require('express');
const db = require('../db');
const { isAdmin } = require('../permissions');
const { createAuth } = require('./auth');
const views = require('./views');

const MAX_POINTS = 1_000_000_000;

/** Arranca la web (ranking público + panel de admin) usando el cliente del bot ya conectado. */
function startWeb(client) {
  const port = Number(process.env.PORT) || 3000;
  const baseUrl = (process.env.WEB_URL || `http://localhost:${port}`).replace(/\/$/, '');
  const guildId = process.env.GUILD_ID;
  const auth = createAuth({ clientId: process.env.CLIENT_ID, clientSecret: process.env.CLIENT_SECRET, baseUrl });

  const app = express();
  app.disable('x-powered-by');
  app.use(express.urlencoded({ extended: false, limit: '20kb' }));
  app.use(auth.session);

  const getGuild = () => client.guilds.cache.get(guildId);

  /** Nombre y avatar de cada usuario (miembros del servidor si es posible). */
  async function resolveNames(guild, ids) {
    const names = {};
    await Promise.all([...new Set(ids)].map(async (id) => {
      const member = guild && (await guild.members.fetch(id).catch(() => null));
      const user = member?.user ?? (await client.users.fetch(id).catch(() => null));
      names[id] = {
        name: member?.displayName ?? user?.globalName ?? user?.username ?? `Usuario ${id}`,
        avatar: (member ?? user)?.displayAvatarURL({ size: 64 }) ?? 'https://cdn.discordapp.com/embed/avatars/0.png',
      };
    }));
    return names;
  }

  // ---------- Página pública ----------
  app.get('/', async (req, res, next) => {
    try {
      const guild = getGuild();
      const ranking = db.getRanking(guildId).slice(0, 100);
      const games = db.recentGames(guildId, 10);
      const names = await resolveNames(guild, [...ranking.map(([id]) => id), ...games.flatMap((g) => g.teams.flat())]);
      res.send(views.rankingPage({ guild, user: req.user, ranking, games, names }));
    } catch (err) { next(err); }
  });

  // ---------- Inicio de sesión ----------
  app.get('/login', auth.login);
  app.get('/auth/callback', auth.callback);
  app.get('/logout', auth.logout);

  // ---------- Panel admin ----------
  async function requireAdmin(req, res, next) {
    const guild = getGuild();
    if (!req.user) {
      return res.send(views.messagePage({
        guild, title: 'Panel admin',
        message: auth.enabled ? 'Inicia sesión con tu cuenta de Discord para entrar.' : 'El inicio de sesión no está configurado: añade <code>CLIENT_SECRET</code> al archivo <code>.env</code>.',
        action: auth.enabled ? '<a class="btn" href="/login">Iniciar sesión con Discord</a>' : '',
      }));
    }
    const member = guild && (await guild.members.fetch({ user: req.user.id, force: true }).catch(() => null));
    if (!isAdmin(member)) {
      return res.status(403).send(views.messagePage({
        guild, user: req.user, title: 'Sin permiso',
        message: 'Necesitas el permiso <b>Gestionar servidor</b> en el servidor para usar el panel.',
      }));
    }
    req.guild = guild;
    next();
  }

  // Protección extra contra envíos de formularios desde otras webs
  function sameOrigin(req, res, next) {
    const origin = req.get('origin');
    if (origin && origin !== baseUrl) return res.status(403).send('Origen no permitido.');
    next();
  }

  const flashes = new Map(); // userId -> mensaje que se muestra una vez tras guardar
  const done = (req, res, text, error = false) => {
    flashes.set(req.user.id, { text, error });
    res.redirect(303, '/admin');
  };

  app.get('/admin', requireAdmin, async (req, res, next) => {
    try {
      const guild = req.guild;
      const ranking = db.getRanking(guildId);
      const roles = [...guild.roles.cache.values()]
        .filter((r) => r.id !== guild.id && !r.managed)
        .sort((a, b) => b.position - a.position);
      const names = await resolveNames(guild, ranking.map(([id]) => id));
      const flash = flashes.get(req.user.id);
      flashes.delete(req.user.id);
      res.send(views.adminPage({ guild, user: req.user, config: db.getConfig(guildId), roles, ranking, names, flash }));
    } catch (err) { next(err); }
  });

  const asArray = (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
  const toInt = (v, min, max) => {
    const n = Number(v);
    return Number.isInteger(n) && n >= min && n <= max ? n : null;
  };

  app.post('/admin/config', sameOrigin, requireAdmin, (req, res) => {
    const validRole = (id) => req.guild.roles.cache.has(id) && id !== req.guild.id;
    const playerRoles = asArray(req.body.playerRoles).filter(validRole);
    const managerRoles = asArray(req.body.managerRoles).filter(validRole);
    const winPoints = toInt(req.body.winPoints, 0, 1_000_000);
    const lossPoints = toInt(req.body.lossPoints, 0, 1_000_000);
    const roundPoints = toInt(req.body.roundPoints, 0, 1_000_000);
    if ([winPoints, lossPoints, roundPoints].includes(null)) return done(req, res, 'Los puntos tienen que ser números enteros entre 0 y 1.000.000.', true);

    db.setConfig(guildId, { playerRoles, managerRoles, winPoints, lossPoints, roundPoints });
    console.log(`[web] ${req.user.name} cambió la configuración`);
    done(req, res, '✅ Configuración guardada.');
  });

  app.post('/admin/points', sameOrigin, requireAdmin, (req, res) => {
    const { userId } = req.body;
    const points = toInt(req.body.points, -MAX_POINTS, MAX_POINTS);
    if (!/^\d{5,25}$/.test(userId ?? '') || points === null) return done(req, res, 'Datos no válidos.', true);
    db.setPoints(guildId, userId, points);
    console.log(`[web] ${req.user.name} puso ${points} puntos a ${userId}`);
    done(req, res, '✅ Puntos actualizados.');
  });

  app.post('/admin/remove', sameOrigin, requireAdmin, (req, res) => {
    db.removePlayer(guildId, String(req.body.userId ?? ''));
    console.log(`[web] ${req.user.name} quitó a ${req.body.userId} del ranking`);
    done(req, res, '✅ Jugador quitado del ranking.');
  });

  app.post('/admin/reset', sameOrigin, requireAdmin, (req, res) => {
    db.resetPoints(guildId);
    console.log(`[web] ${req.user.name} reinició el ranking`);
    done(req, res, '✅ Ranking reiniciado.');
  });

  app.use((err, req, res, _next) => {
    console.error('[web] Error:', err);
    res.status(500).send('Error interno.');
  });

  app.listen(port, () => {
    console.log(`🌐 Web en ${baseUrl}`);
    if (!auth.enabled) console.log('   (Panel admin desactivado: falta CLIENT_SECRET en .env)');
    else console.log(`   Redirect URL para el Developer Portal: ${auth.redirectUri}`);
  });
}

module.exports = { startWeb };
