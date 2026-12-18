// Inicio de sesión con Discord (OAuth2) y sesiones con cookie firmada.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', '..', 'data');
const COOKIE = 'plebeyos_sesion';
const MAX_AGE = 30 * 24 * 60 * 60; // 30 días

/** Clave para firmar las cookies: SESSION_SECRET del .env o una aleatoria guardada en data/ (no se sube a GitHub). */
function secret() {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  const file = path.join(DATA_DIR, '.session-secret');
  if (!fs.existsSync(file)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(file, crypto.randomBytes(32).toString('hex'), { mode: 0o600 });
  }
  return fs.readFileSync(file, 'utf8').trim();
}
let SECRET = null;
const key = () => (SECRET ??= secret());

const b64 = (s) => Buffer.from(s).toString('base64url');
const sign = (data) => crypto.createHmac('sha256', key()).update(data).digest('base64url');

/** Crea el valor de la cookie con los datos de la sesión. */
function seal(payload) {
  const data = b64(JSON.stringify({ ...payload, exp: Date.now() + MAX_AGE * 1000 }));
  return `${data}.${sign(data)}`;
}

/** Lee y comprueba la cookie. Devuelve los datos o null si no es válida. */
function unseal(value) {
  if (!value || !value.includes('.')) return null;
  const [data, mac] = value.split('.');
  const good = sign(data);
  if (mac.length !== good.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(good))) return null;
  try {
    const payload = JSON.parse(Buffer.from(data, 'base64url').toString());
    return payload.exp > Date.now() ? payload : null;
  } catch {
    return null;
  }
}

function cookies(req) {
  return Object.fromEntries((req.headers.cookie ?? '').split(';').map((c) => c.trim().split('=')).filter(([k]) => k).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))]));
}

const secure = () => (process.env.WEB_URL ?? '').startsWith('https://');
const setCookie = (res, name, value, maxAge) => {
  const prev = res.getHeader('Set-Cookie') ?? [];
  res.setHeader('Set-Cookie', [...[].concat(prev), `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure() ? '; Secure' : ''}`]);
};

/** Usuario de la sesión actual ({ id, username, globalName, avatar }) o null. */
const sessionUser = (req) => unseal(cookies(req)[COOKIE]);
const login = (res, user) => setCookie(res, COOKIE, seal(user), MAX_AGE);
const logout = (res) => setCookie(res, COOKIE, '', 0);

// ------------------------------------------------------------ OAuth2 con Discord

const redirectUri = () => `${process.env.WEB_URL.replace(/\/$/, '')}/auth/callback`;

/** Manda al usuario a Discord para que acepte. Se guarda un "state" para evitar ataques. */
function startLogin(res, clientId) {
  const state = crypto.randomBytes(16).toString('hex');
  setCookie(res, 'oauth_state', state, 600);
  const url = new URL('https://discord.com/oauth2/authorize');
  url.search = new URLSearchParams({ client_id: clientId, response_type: 'code', redirect_uri: redirectUri(), scope: 'identify', state, prompt: 'none' });
  res.writeHead(302, { Location: url.toString() }).end();
}

/** Vuelta de Discord: cambia el código por el usuario y abre la sesión. */
async function finishLogin(req, res, clientId) {
  const url = new URL(req.url, 'http://x');
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  if (!code || !state || state !== cookies(req).oauth_state) throw new Error('El inicio de sesión ha caducado. Vuelve a intentarlo.');
  setCookie(res, 'oauth_state', '', 0);

  const tokenRes = await fetch('https://discord.com/api/oauth2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: clientId, client_secret: process.env.DISCORD_CLIENT_SECRET, grant_type: 'authorization_code', code, redirect_uri: redirectUri() }),
  });
  if (!tokenRes.ok) throw new Error(`Discord no ha aceptado el inicio de sesión (${tokenRes.status}). ¿Está bien el DISCORD_CLIENT_SECRET y la Redirect URL?`);
  const { access_token: token } = await tokenRes.json();
  const meRes = await fetch('https://discord.com/api/users/@me', { headers: { Authorization: `Bearer ${token}` } });
  if (!meRes.ok) throw new Error('No he podido leer tu usuario de Discord.');
  const me = await meRes.json();
  login(res, { id: me.id, username: me.username, globalName: me.global_name, avatar: me.avatar });
}

module.exports = { sessionUser, login, logout, startLogin, finishLogin, seal, COOKIE };
