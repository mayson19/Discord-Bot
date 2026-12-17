const crypto = require('node:crypto');

// Inicio de sesión con Discord (OAuth2). Las sesiones se guardan en memoria:
// al reiniciar el bot hay que volver a iniciar sesión.
const SESSION_MS = 7 * 24 * 60 * 60 * 1000;
const sessions = new Map(); // sid -> { user, expires }

function parseCookies(req) {
  const out = {};
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function setCookie(res, name, value, maxAgeMs, secure) {
  const attrs = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${Math.floor(maxAgeMs / 1000)}`];
  if (secure) attrs.push('Secure');
  res.append('Set-Cookie', attrs.join('; '));
}

function createAuth({ clientId, clientSecret, baseUrl }) {
  const redirectUri = `${baseUrl}/auth/callback`;
  const secure = baseUrl.startsWith('https://');
  const enabled = Boolean(clientId && clientSecret);

  /** Middleware: pone req.user si hay una sesión válida. */
  function session(req, res, next) {
    const sid = parseCookies(req).sid;
    const s = sid && sessions.get(sid);
    if (s && s.expires > Date.now()) req.user = s.user;
    else if (s) sessions.delete(sid);
    next();
  }

  function login(req, res) {
    if (!enabled) return res.status(503).send('El inicio de sesión no está configurado (falta CLIENT_SECRET en .env).');
    const state = crypto.randomBytes(16).toString('hex');
    setCookie(res, 'oauth_state', state, 10 * 60 * 1000, secure);
    const params = new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri, response_type: 'code', scope: 'identify', state, prompt: 'none' });
    res.redirect(`https://discord.com/oauth2/authorize?${params}`);
  }

  async function callback(req, res) {
    const { code, state } = req.query;
    const expected = parseCookies(req).oauth_state;
    setCookie(res, 'oauth_state', '', 0, secure);
    if (!code || !state || state !== expected) return res.status(400).send('Inicio de sesión no válido. <a href="/login">Reintentar</a>');

    try {
      const tokenRes = await fetch('https://discord.com/api/oauth2/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, grant_type: 'authorization_code', code, redirect_uri: redirectUri }),
      });
      if (!tokenRes.ok) throw new Error(`token ${tokenRes.status}: ${await tokenRes.text()}`);
      const { access_token: accessToken } = await tokenRes.json();

      const userRes = await fetch('https://discord.com/api/users/@me', { headers: { Authorization: `Bearer ${accessToken}` } });
      if (!userRes.ok) throw new Error(`user ${userRes.status}`);
      const u = await userRes.json();

      const sid = crypto.randomBytes(32).toString('hex');
      sessions.set(sid, { user: { id: u.id, name: u.global_name ?? u.username }, expires: Date.now() + SESSION_MS });
      setCookie(res, 'sid', sid, SESSION_MS, secure);
      res.redirect('/admin');
    } catch (err) {
      console.error('[web] Error en el inicio de sesión con Discord:', err.message);
      res.status(500).send('No se pudo iniciar sesión con Discord. Revisa CLIENT_SECRET y la Redirect URL en el Developer Portal.');
    }
  }

  function logout(req, res) {
    const sid = parseCookies(req).sid;
    if (sid) sessions.delete(sid);
    setCookie(res, 'sid', '', 0, secure);
    res.redirect('/');
  }

  return { enabled, redirectUri, session, login, callback, logout };
}

module.exports = { createAuth };
