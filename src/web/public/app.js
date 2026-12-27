'use strict';
// Panel web de Plebeyos. Una sola página que cambia de pantalla con el #hash de la dirección.

const COIN = '<svg class="coin" viewBox="0 0 24 24" aria-label="fichas"><circle cx="12" cy="12" r="10" fill="#f2b84b"/><circle cx="12" cy="12" r="7" fill="none" stroke="#b97d1f" stroke-width="1.6"/><path d="M12 8.2v7.6M9.6 10.2h4.8M9.6 13.8h4.8" stroke="#8a5a12" stroke-width="1.6" stroke-linecap="round"/><circle cx="8.4" cy="7.6" r="1.6" fill="#fff3cf" opacity=".7"/></svg>';
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n) => Number(n ?? 0).toLocaleString('es-ES');
const signed = (n) => (n > 0 ? `+${fmt(n)}` : fmt(n));
const date = (ms) => (ms ? new Date(ms).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const ago = (ms) => {
  const s = Math.round((Date.now() - ms) / 1000);
  if (s < 60) return 'ahora mismo';
  if (s < 3600) return `hace ${Math.round(s / 60)} min`;
  if (s < 86400) return `hace ${Math.round(s / 3600)} h`;
  return `hace ${Math.round(s / 86400)} d`;
};
const until = (ms) => {
  const d = Math.max(0, Math.round((ms - Date.now()) / 86400000));
  return d === 0 ? 'hoy' : d === 1 ? 'mañana' : `en ${d} días`;
};
/** Texto de Discord (**negrita**, <@id>) a HTML seguro. */
const md = (s) => esc(s).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/&lt;@&amp;?\d+&gt;/g, '@alguien').replace(/&lt;#\d+&gt;/g, '#canal');

const av = (p, cls = '') => (p?.avatar ? `<img class="${cls}" src="${esc(p.avatar)}" alt="" loading="lazy">` : `<span class="noav ${cls}">${esc((p?.name ?? '?')[0]?.toUpperCase())}</span>`);
const star = (n, color) => `<svg viewBox="0 0 24 24"><path fill="${color}" d="M12 1.8l2.9 6.2 6.8.8-5 4.7 1.3 6.7L12 16.9l-6 3.3 1.3-6.7-5-4.7 6.8-.8z"/></svg><span>${n}</span>`;

const ICONS = {
  home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  tabla: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>',
  partidas: '<rect x="2" y="7" width="20" height="11" rx="5"/><path d="M7 11v3M5.5 12.5h3M15 12h.01M18 13h.01"/>',
  temporadas: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  fichas: '<circle cx="12" cy="12" r="9"/><path d="M12 7v10M9 9.5c0-1 1.3-1.8 3-1.8s3 .8 3 1.8-1.3 1.7-3 1.7-3 .8-3 1.8 1.3 1.8 3 1.8 3-.8 3-1.8"/>',
  perfil: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
  torneos: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  admin: '<path d="M12 2l8 4v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6z"/><path d="M9 12l2 2 4-4"/>',
};

const state = { me: null, pub: null };

// ------------------------------------------------------------ API

async function call(path, opts = {}) {
  const res = await fetch(path, { credentials: 'same-origin', ...opts, headers: { 'Content-Type': 'application/json', ...(opts.headers ?? {}) } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error ?? 'Error'), { status: res.status });
  return data;
}
const get = (p) => call(p);
async function act(action, body = {}, base = '/api/admin/do') {
  try {
    const r = await call(`${base}/${action}`, { method: 'POST', body: JSON.stringify(body) });
    toast(`✅ ${r.ok}${r.warn ? `\n⚠️ ${r.warn.replace(/\*\*/g, '')}` : ''}`, !!r.warn);
    return r;
  } catch (e) {
    toast(`❌ ${e.message}`, true);
    throw e;
  }
}

/** Lo que puede hacer cualquier miembro (crear partidas y votar resultados). */
const actMe = (action, body) => act(action, body, '/api/do');

let toastTimer;
function toast(text, err = false) {
  const t = $('#toast');
  t.textContent = text;
  t.className = `toast${err ? ' err' : ''}`;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 4200);
}

/** Ventana de confirmación. Devuelve true si se acepta. */
function confirmBox(title, text, okLabel = 'Sí, hacerlo', danger = true) {
  return new Promise((resolve) => {
    const m = $('#modal');
    m.innerHTML = `<div class="modal-box"><h3>${esc(title)}</h3><p>${md(text)}</p><div class="btns"><button class="btn ${danger ? 'danger' : 'main'}" data-ok>${esc(okLabel)}</button><button class="btn" data-no>Cancelar</button></div></div>`;
    m.hidden = false;
    const close = (v) => { m.hidden = true; m.innerHTML = ''; resolve(v); };
    $('[data-ok]', m).onclick = () => close(true);
    $('[data-no]', m).onclick = () => close(false);
    m.onclick = (e) => { if (e.target === m) close(false); };
  });
}

// ------------------------------------------------------------ Marco

function renderNav(route) {
  const items = [['#/', 'home', 'Inicio'], ['#/tabla', 'tabla', 'Tabla'], ['#/partidas', 'partidas', 'Partidas'], ['#/temporadas', 'temporadas', 'Temporadas'], ['#/fichas', 'fichas', 'Fichas'], ['#/torneos', 'torneos', 'Torneos'], [`#/perfil/${state.me.user.id}`, 'perfil', 'Mi perfil']];
  if (state.me.isAdmin) items.push(['#/admin', 'admin', 'Administración']);
  $('#nav').innerHTML = items.map(([href, icon, tip]) => {
    const on = route === icon || (icon === 'home' && route === '');
    return `<a class="nav${on ? ' on' : ''}" href="${href}" aria-label="${tip}"><svg viewBox="0 0 24 24">${ICONS[icon]}</svg><span class="tip">${tip}</span></a>`;
  }).join('');
  $('#logo').style.backgroundImage = state.me.guild.icon ? `url("${state.me.guild.icon}")` : '';
  $('#side').hidden = false;
}

function header(title) {
  const h = new Date().getHours();
  const hi = h < 6 ? 'Buenas noches' : h < 14 ? 'Buenos días' : h < 21 ? 'Buenas tardes' : 'Buenas noches';
  const m = state.me;
  return `<div class="top">
    <p class="hello">${title ? `<b>${esc(title)}</b>` : `${hi}, <b>${esc(m.member.name)}</b>`}</p>
    <div class="grow"></div>
    <span class="chip">🏅 <b>${fmt(m.points)}</b> pts${m.position ? ` · #${m.position}` : ''}</span>
    <span class="chip">${COIN} <b>${fmt(m.chips)}</b></span>
    <a href="#/perfil/${m.user.id}">${m.member.avatar ? `<img class="me-av" src="${esc(m.member.avatar)}" alt="">` : av(m.member, 'me-av')}</a>
  </div>`;
}

// ------------------------------------------------------------ Pantallas

function loginView(pub) {
  $('#side').hidden = true;
  $('#main').innerHTML = `<div class="login"><div class="box">
    ${pub?.guildIcon || pub?.botAvatar ? `<img class="bot" src="${esc(pub.guildIcon || pub.botAvatar)}" alt="">` : ''}
    <h1>${esc(pub?.guild ?? 'Plebeyos')}</h1>
    <p>La tabla, las partidas, los MVP y las temporadas del servidor.<br>Inicia sesión con tu cuenta de Discord para entrar.</p>
    <a class="discord" href="/auth/login"><svg viewBox="0 0 24 24"><path d="M20.3 4.4A19.8 19.8 0 0 0 15.4 3l-.6 1.3a18.4 18.4 0 0 0-5.6 0L8.6 3a19.7 19.7 0 0 0-4.9 1.4C.6 9 -.3 13.6.1 18.1a19.9 19.9 0 0 0 6 3l1.3-2a13 13 0 0 1-2-1l.5-.4a14.2 14.2 0 0 0 12.2 0l.5.4c-.6.4-1.3.7-2 1l1.3 2a19.8 19.8 0 0 0 6-3c.5-5.2-.8-9.8-3.6-13.7zM8 15.4c-1.2 0-2.2-1.1-2.2-2.4S6.8 10.6 8 10.6s2.2 1.1 2.2 2.4-1 2.4-2.2 2.4zm8 0c-1.2 0-2.2-1.1-2.2-2.4s1-2.4 2.2-2.4 2.2 1.1 2.2 2.4-1 2.4-2.2 2.4z"/></svg>Entrar con Discord</a>
  </div></div>`;
}

function notMemberView() {
  $('#side').hidden = true;
  $('#main').innerHTML = `<div class="login"><div class="box">
    ${state.me.guild?.icon || state.me.bot.avatar ? `<img class="bot" src="${esc(state.me.guild?.icon || state.me.bot.avatar)}" alt="">` : ''}
    <h1>No estás en ${esc(state.me.guild.name)}</h1>
    <p>Has entrado como <b>${esc(state.me.user.name)}</b>, pero esta cuenta no está en el servidor.<br>Entra en el servidor de Discord y vuelve a esta página.</p>
    <a class="btn" href="/auth/logout">Usar otra cuenta</a>
  </div></div>`;
}

/** Podio del 1º al 3º; prizes = premio de cada puesto (5€, 3€, 2€). */
function podium(rows, prizes = []) {
  const colors = ['#f2b84b', '#4d8dff', '#ff3d9a'];
  const order = [1, 0, 2];
  const prize = (i) => (prizes[i] ? `<div class="prize">💶 ${esc(prizes[i])}</div>` : '');
  return `<div class="podium">${order.map((i) => {
    const r = rows[i];
    if (!r) return '<div></div>';
    return `<a class="pod p${i + 1}" href="#/perfil/${r.id}">
      <div class="star">${star(i + 1, colors[i])}</div>
      ${av(r)}
      <div class="name">${esc(r.name)}</div>
      <div class="user">@${esc(r.username ?? '')}</div>
      <div class="pts">${fmt(r.points)} pts</div>
      <div class="rec">${r.wins}V · ${r.losses}D${r.streak >= 3 ? ` · 🔥${r.streak}` : ''}</div>
      ${prize(i)}
    </a>`;
  }).join('')}</div>`;
}

function row(r, max, extra = '', meId) {
  const pct = max > 0 ? Math.max(4, Math.round((Math.max(r.value, 0) / max) * 100)) : 0;
  return `<a class="row${r.id === meId ? ' me' : ''}" href="#/perfil/${r.id}">
    <div class="num">${star(r.pos, r.id === meId ? '#e8775f' : '#8b7bff')}</div>
    ${av(r)}
    <div class="who"><b>${esc(r.name)}${extra}</b><small>@${esc(r.username ?? '')}</small></div>
    <div class="right"><b>${fmt(r.value)} ${r.unit ?? 'pts'}</b><div class="bar"><i style="width:${pct}%"></i></div></div>
  </a>`;
}

function gameCard(g) {
  const w = g.result ? (g.result[0] > g.result[1] ? 0 : 1) : -1;
  const p = (x) => `<div class="p">${av(x)}<span class="${w >= 0 && g.teams[w].includes(x) ? 'win' : ''}">${esc(x.name)}</span>${x.change != null && g.status === 'terminada' ? `<span class="ch">${signed(x.change)}</span>` : ''}${g.mvp.includes(x.id) ? ' ⭐' : ''}</div>`;
  const label = { abierta: '🟢 En juego', terminada: '✅ Terminada', anulada: '🚫 Anulada', cancelada: '✖ Cancelada' }[g.status];
  return `<div class="game"><div class="gh"><span>#${g.id} · ${g.format}s${g.mode === 'equilibrado' ? ' · ⚖️' : ''}${g.past ? ' · 📝 añadida a mano' : ''}</span><span>${label} · ${ago(g.finishedAt ?? g.createdAt)}</span></div>
    <div class="teams"><div class="t">${g.teams[0].map(p).join('')}</div><div class="score">${g.result ? `${g.result[0]} - ${g.result[1]}` : 'vs'}</div><div class="t">${g.teams[1].map(p).join('')}</div></div>${g.teamSkill && g.status === 'abierta' ? `<div class="lvl"><span>Nivel ${g.teamSkill[0]}</span><span>Nivel ${g.teamSkill[1]}</span></div>` : ''}${g.unlisted?.length ? `<div class="lvlwarn">⚠️ Sin nivel (cuentan 0): <b>${g.unlisted.map(esc).join(', ')}</b>. Añádelos en Admin → ⚖️ Niveles.</div>` : ''}${voteBox(g)}</div>`;
}

/** Votación del resultado: uno de cada equipo tiene que poner lo mismo. */
function voteBox(g) {
  if (g.status === 'abierta' && g.waiting) {
    const meId = state.me?.user.id;
    const myTeam = g.teams.findIndex((t) => t.some((x) => x.id === meId));
    const adminCreator = g.creatorId === meId && state.me?.isStaff;
    const can = adminCreator || (myTeam >= 0 && !g.teamsReady[myTeam]);
    const button = can ? `<button class="btn main sm" data-ready="${g.id}">✅ Listo</button>` : '';
    return `<div class="vote"><span>⏳ Para empezar, alguien de cada equipo tiene que darle a <b>Listo</b> (${g.teamsReady.filter(Boolean).length}/2)</span>${button}</div>`;
  }
  if (g.status !== 'abierta' || !g.voted) return '';
  if (g.dispute) {
    const say = (r, i) => (r ? `Equipo ${i + 1}${r.by ? ` (${esc(r.by)})` : ''} dice <b>${r.r1} - ${r.r2}</b>` : '');
    return `<div class="vote bad"><span>⚠️ <b>En disputa.</b> ${g.dispute.map(say).filter(Boolean).join(' · ')}. El resultado lo pone un admin.</span></div>`;
  }
  const meId = state.me?.user.id;
  const myTeam = g.teams.findIndex((t) => t.some((x) => x.id === meId));
  const info = g.voted.some(Boolean) ? `🗳️ ${g.voted.map((v, i) => (v ? `Equipo ${i + 1} ya votó` : `falta el equipo ${i + 1}`)).join(' · ')}` : '🗳️ Cuando acabéis, uno de cada equipo pone el resultado.';
  const button = myTeam >= 0 && !g.voted[myTeam] ? `<button class="btn main sm" data-report="${g.id}">Poner resultado</button>` : '';
  return `<div class="vote"><span>${info}</span>${button}</div>`;
}

/** Ventana para votar el resultado de una partida. */
function reportBox(g) {
  const meId = state.me.user.id;
  const myTeam = g.teams.findIndex((t) => t.some((x) => x.id === meId));
  const names = (t) => g.teams[t].map((x) => esc(x.name)).join(', ');
  const m = $('#modal');
  m.innerHTML = `<div class="modal-box"><h3>Resultado de la partida #${g.id}</h3>
    <p class="sub">Pon las rondas de cada equipo. Alguien del otro equipo tiene que poner <b>lo mismo</b>; si no coincide, la partida queda en disputa y lo decide un admin.<br>Se juega a <b>5</b> (5-0 … 5-3). Si llegáis a <b>4-4</b>, se gana por <b>2</b> de diferencia: 6-4, 7-5, 8-6…</p>
    <div class="form two"><label class="f">Equipo 1${myTeam === 0 ? ' (el tuyo)' : ''}<small>${names(0)}</small><input class="in" type="number" min="0" max="999" id="rr1"></label>
    <label class="f">Equipo 2${myTeam === 1 ? ' (el tuyo)' : ''}<small>${names(1)}</small><input class="in" type="number" min="0" max="999" id="rr2"></label></div>
    <div class="btns"><button class="btn main" data-ok>Enviar</button><button class="btn" data-no>Cancelar</button></div></div>`;
  m.hidden = false;
  const close = () => { m.hidden = true; m.innerHTML = ''; };
  $('[data-no]', m).onclick = close;
  $('#rr1', m).focus();
  $('[data-ok]', m).onclick = () => {
    const r1 = $('#rr1', m).value;
    const r2 = $('#rr2', m).value;
    if (r1 === '' || r2 === '') return toast('Pon el resultado de los dos equipos.', true);
    actMe('gameReport', { gameId: g.id, r1: Number(r1), r2: Number(r2) }).then(() => { close(); reload(); }, () => {});
  };
}

/** Engancha los botones «Poner resultado» de una lista de partidas. */
function bindReports(root, games) {
  $$('[data-report]', root).forEach((b) => { b.onclick = () => reportBox(games.find((g) => g.id === Number(b.dataset.report))); });
  $$('[data-ready]', root).forEach((b) => { b.onclick = () => actMe('gameReady', { gameId: Number(b.dataset.ready) }).then(() => route(), () => {}); });
}

/** Formulario del admin para añadir una partida que ya se jugó. */
function pastGameForm(el) {
  const pad = (n) => String(n).padStart(2, '0');
  const d = new Date();
  const local = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  el.innerHTML = `<div class="pastg">
      <div class="pt"><b>🔵 Team 1</b><div data-s="0"></div><div class="picked" data-p="0"></div></div>
      <div class="pt"><b>🔴 Team 2</b><div data-s="1"></div><div class="picked" data-p="1"></div></div>
    </div>
    <div class="form two" style="margin-top:14px">
      <label class="f">Resultado<span class="pscore"><input class="in" type="number" min="0" id="pr1" placeholder="T1"><b>-</b><input class="in" type="number" min="0" id="pr2" placeholder="T2"></span></label>
      <label class="f">Cuándo se jugó<input class="in" type="datetime-local" id="pwhen" value="${local}" max="${local}"></label>
    </div>
    <p class="sub" id="psum" style="margin:12px 0"></p>
    <button class="btn main" id="padd">Añadir partida</button>`;
  const teams = [[], []];
  const draw = () => {
    [0, 1].forEach((i) => {
      const box = $(`[data-p="${i}"]`, el);
      box.innerHTML = teams[i].map((m) => `<span data-id="${m.id}" title="Quitar">${esc(m.name)} ✕</span>`).join('') || '<small class="sub">Nadie todavía</small>';
      $$('span', box).forEach((sp) => { sp.onclick = () => { teams[i] = teams[i].filter((x) => x.id !== sp.dataset.id); draw(); }; });
    });
    const r1 = $('#pr1', el).value; const r2 = $('#pr2', el).value;
    const n = `${teams[0].length} contra ${teams[1].length}`;
    const win = r1 !== '' && r2 !== '' && Number(r1) !== Number(r2) ? (Number(r1) > Number(r2) ? 0 : 1) : -1;
    $('#psum', el).innerHTML = `${n}${win >= 0 && teams[win].length ? ` · gana <b>${teams[win].map((m) => esc(m.name)).join(', ')}</b>` : ''}`;
  };
  [0, 1].forEach((i) => memberSearch($(`[data-s="${i}"]`, el), (m) => {
    if (teams.some((t) => t.some((x) => x.id === m.id))) return toast(`${m.name} ya está en un equipo.`, true);
    if (teams[i].length >= 5) return toast('Como mucho 5 por equipo.', true);
    teams[i].push(m); draw();
  }, `Añadir al Team ${i + 1}…`));
  $('#pr1', el).oninput = draw; $('#pr2', el).oninput = draw;
  draw();
  $('#padd', el).onclick = async () => {
    const when = $('#pwhen', el).value;
    const body = { teams: teams.map((t) => t.map((m) => m.id)), r1: Number($('#pr1', el).value), r2: Number($('#pr2', el).value), playedAt: when ? new Date(when).getTime() : null };
    if ($('#pr1', el).value === '' || $('#pr2', el).value === '') return toast('Pon el resultado.', true);
    if (!(await confirmBox('Añadir partida ya jugada', `**${teams[0].map((m) => m.name).join(', ') || '—'}** ${body.r1} - ${body.r2} **${teams[1].map((m) => m.name).join(', ') || '—'}**\nSe suman y restan los puntos ahora.`, 'Añadir', false))) return;
    act('gamePast', body).then(reload, () => {});
  };
}

/** Formulario para crear una partida (miembros y admins). */
function createGameForm(el, { addMe, onCreate }) {
  el.innerHTML = `<div class="form two"><label class="f">Formato<select class="in" id="gf">${[2, 4, 6, 8, 10].map((n) => `<option value="${n}" ${n === 4 ? 'selected' : ''}>${n}s · ${n / 2} vs ${n / 2}</option>`).join('')}</select></label>
    <label class="f">Equipos<select class="in" id="gm"><option value="aleatorio">🎲 Aleatorios</option><option value="equilibrado">⚖️ Equilibrados por nivel</option></select></label></div>
    <div class="btns" style="margin-top:14px"><button class="btn" id="gv">🔊 Añadir a los que están en la call</button></div><small class="sub" id="gvn"></small>
    <div id="gs" style="margin-top:10px"></div><div class="picked" id="gp" style="margin:12px 0"></div><button class="btn main" id="gc">Crear partida</button>`;
  let players = addMe ? [{ id: state.me.user.id, name: state.me.member.name, me: true }] : [];
  const draw = () => {
    // El formato sigue al número de jugadores cuando es par (2, 4, 6, 8 o 10)
    if (players.length >= 2 && players.length <= 10 && players.length % 2 === 0) $('#gf', el).value = String(players.length);
    $('#gp', el).innerHTML = `${players.map((m) => `<span data-id="${m.id}" title="Quitar">${esc(m.name)}${m.me ? ' (tú)' : ' ✕'}</span>`).join('')}<small class="sub" style="margin:6px">${players.length}/${$('#gf', el).value}</small>`;
    $$('#gp span', el).forEach((sp) => { sp.onclick = () => { players = players.filter((x) => x.me || x.id !== sp.dataset.id); draw(); }; });
  };
  draw();
  $('#gf', el).onchange = draw;
  $('#gv', el).onclick = async () => {
    const v = await get('/api/voice').catch(() => null);
    if (!v) return;
    const fresh = v.members.filter((m) => !players.some((x) => x.id === m.id));
    players.push(...fresh);
    $('#gvn', el).textContent = v.members.length
      ? `${v.channel ? `En 🔊 ${v.channel}` : 'En las calls'} hay ${v.members.length}. ${fresh.length ? `Añadidos ${fresh.length}.` : 'Ya estaban todos.'} Pulsa en un nombre para quitarlo si no juega.`
      : 'No hay nadie en las calls ahora mismo.';
    draw();
  };
  memberSearch($('#gs', el), (m) => { if (!players.some((x) => x.id === m.id)) players.push(m); draw(); }, 'Añadir jugador…');
  $('#gc', el).onclick = () => onCreate({ format: Number($('#gf', el).value), mode: $('#gm', el).value, players: players.map((m) => m.id) }).then(reload, () => {});
}

async function homeView() {
  const [lb, games] = await Promise.all([get('/api/leaderboard'), get('/api/games?limit=4')]);
  const m = state.me;
  const myProf = await get(`/api/profile/${m.user.id}`);
  const total = myProf.wins + myProf.losses;
  const pct = total ? myProf.wins / total : 0;
  const C = 2 * Math.PI * 88;
  const unlocked = myProf.achievements.filter((a) => a.unlocked).length;
  $('#main').innerHTML = `${header()}
  <div class="grid g-home">
    <div class="grid" style="align-content:start">
      <section class="hero">
        <div class="tags"><span class="tag">🔥 Temporada ${lb.season.number}</span><span class="tag dark">${fmt(m.guild.members)} miembros</span></div>
        <h1>${esc(m.guild.name)}</h1>
        <p>Partidas de 2s a 10s, apuestas con fichas, MVP de cada partida y de la semana, logros y una temporada nueva cada mes. Todo lo que pasa en el Discord, aquí.</p>
        <div class="stats"><span>🎮 <b>${fmt(lb.games)}</b> partidas</span><span>👥 <b>${fmt(lb.rows.length)}</b> jugadores</span>${lb.season.endsAt ? `<span>⏳ Acaba <b>${until(lb.season.endsAt)}</b></span>` : ''}</div>
        ${m.guild.icon || m.bot.avatar ? `<img class="bot" src="${esc(m.guild.icon || m.bot.avatar)}" alt="">` : ''}
      </section>
      <section class="card"><h2>🏆 Top de la temporada <a href="#/tabla">Ver tabla →</a></h2>${lb.rows.length ? podium(lb.rows, lb.prizes) : '<div class="empty">Todavía no hay nadie en la tabla.</div>'}</section>
      <section><h2 style="font-size:19px;margin:6px 0 14px;display:flex;justify-content:space-between">Últimas partidas <a class="see" href="#/partidas">Ver todas</a></h2>
        <div class="games">${games.map(gameCard).join('') || '<div class="empty">Sin partidas todavía.</div>'}</div></section>
    </div>
    <div class="grid" style="align-content:start">
      <section class="card ring-card"><h2>Tu estadística <a href="#/perfil/${m.user.id}">→</a></h2>
        <div class="ring"><svg viewBox="0 0 200 200"><defs><linearGradient id="rg" x1="0" x2="1"><stop offset="0" stop-color="#ffd1a6"/><stop offset=".5" stop-color="#e8775f"/><stop offset="1" stop-color="#8b7bff"/></linearGradient></defs>
          <circle cx="100" cy="100" r="88" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="16"/>
          <circle cx="100" cy="100" r="88" fill="none" stroke="url(#rg)" stroke-width="16" stroke-linecap="round" stroke-dasharray="${C * pct} ${C}"/></svg>
          <div class="in"><small>Victorias</small><b>${Math.round(pct * 100)}%</b><small>${myProf.wins}V · ${myProf.losses}D</small></div></div>
        <div class="trio">
          <div><span class="e" style="background:#c4524a">🏅</span><b>${myProf.position ? `#${myProf.position}` : '—'}</b><small>puesto</small></div>
          <div><span class="e" style="background:#f2e2b0">⭐</span><b>${myProf.mvp}</b><small>MVP</small></div>
          <div><span class="e" style="background:#8b7bff">🔥</span><b>${myProf.streak.best}</b><small>mejor racha</small></div>
        </div>
      </section>
      <div class="mini">
        <a href="#/temporadas"><span class="ic">🗓️</span><span class="t">Temporada ${lb.season.number}<small>${lb.season.endsAt ? `Se cierra ${until(lb.season.endsAt)}` : 'Cierre manual'}</small></span><span class="arr">›</span></a>
        <a href="${lb.weekly ? `#/perfil/${lb.weekly.id}` : '#/temporadas'}"><span class="ic">⭐</span><span class="t">MVP de la semana<small>${lb.weekly ? `${esc(lb.weekly.name)} · +${fmt(lb.weekly.points)}` : 'Se elige el domingo a las 21:00'}</small></span><span class="arr">›</span></a>
        <a href="#/perfil/${m.user.id}"><span class="ic">🏅</span><span class="t">Tus logros<small>${unlocked} de ${myProf.achievements.length} conseguidos</small></span><span class="arr">›</span></a>
        <a href="#/fichas"><span class="ic">${COIN}</span><span class="t">Tus fichas<small>${fmt(myProf.chips.balance)} · ${myProf.chips.won} apuestas ganadas</small></span><span class="arr">›</span></a>
      </div>
    </div>
  </div>`;
  bindReports($("#main"), games);
}

async function tableView(mode = 'puntos') {
  const meId = state.me.user.id;
  let rows;
  let title;
  let prizes = [];
  if (mode === 'fichas') {
    rows = (await get('/api/chips')).map((r) => ({ ...r, value: r.balance, unit: COIN, points: r.balance, wins: 0, losses: 0 }));
    title = 'Los más ricos en fichas';
  } else {
    const lb = await get('/api/leaderboard');
    if (mode === 'puntos') prizes = lb.prizes ?? [];
    rows = lb.rows.map((r) => ({ ...r, value: mode === 'semana' ? r.week : r.points }));
    if (mode === 'semana') rows = rows.filter((r) => r.week !== 0).sort((a, b) => b.week - a.week).map((r, i) => ({ ...r, pos: i + 1, points: r.week }));
    title = mode === 'semana' ? 'Puntos ganados en los últimos 7 días' : `Temporada ${lb.season.number}`;
  }
  const max = Math.max(...rows.map((r) => r.value), 1);
  const mine = rows.find((r) => r.id === meId);
  const extra = (r) => (mode === 'puntos' && r.streak >= 3 ? `<span class="pill up">🔥 ${r.streak}</span>` : mode === 'puntos' && r.week ? `<span class="pill ${r.week > 0 ? 'up' : 'down'}">${signed(r.week)} esta semana</span>` : '');
  $('#main').innerHTML = `${header()}
    <h1 class="title">🏆 Leaderboard</h1><p class="sub">${esc(title)}</p>
    <div class="tabs">${[['puntos', 'Temporada'], ['semana', 'Esta semana'], ['fichas', 'Fichas']].map(([k, l]) => `<button data-t="${k}" class="${k === mode ? 'on' : ''}">${l}</button>`).join('')}</div>
    ${rows.length ? podium(rows, prizes) : '<div class="empty">Todavía no hay nadie aquí.</div>'}
    <div class="rows">${rows.slice(3).map((r) => row(r, max, extra(r), meId)).join('')}</div>
    ${mine && mine.pos > 3 ? `<div class="sticky-me">${row(mine, max, '', meId)}</div>` : ''}`;
  $$('.tabs button').forEach((b) => { b.onclick = () => tableView(b.dataset.t).catch(showError); });
}

/** Solo la usa el bot: la tabla de la temporada tal cual, para hacerle la captura que sube al salón de la fama. */
async function captureView(token) {
  document.body.classList.add('captura');
  const lb = await get(`/api/captura?t=${encodeURIComponent(token)}`);
  const rows = lb.rows.slice(0, 10).map((r) => ({ ...r, value: r.points }));
  const max = Math.max(...rows.map((r) => r.value), 1);
  const extra = (r) => (r.streak >= 3 ? `<span class="pill up">🔥 ${r.streak}</span>` : r.week ? `<span class="pill ${r.week > 0 ? 'up' : 'down'}">${signed(r.week)} esta semana</span>` : '');
  $('#main').innerHTML = `<h1 class="title">🏆 Leaderboard</h1><p class="sub">Temporada ${esc(lb.season.number)}</p>
    ${rows.length ? podium(rows, lb.prizes) : '<div class="empty">Todavía no hay nadie aquí.</div>'}
    <div class="rows">${rows.slice(3).map((r) => row(r, max, extra(r))).join('')}</div>`;
  // Espera a que carguen las fotos y las letras antes de avisar de que ya se puede hacer la captura
  await Promise.all([...document.images].map((img) => (img.complete ? 0 : new Promise((ok) => { img.onload = ok; img.onerror = ok; }))));
  await document.fonts.ready;
  document.body.dataset.listo = '1';
}

async function gamesView() {
  const games = await get('/api/games?limit=60');
  const meId = state.me.user.id;
  const mine = games.filter((g) => g.status === 'abierta' && g.teams.flat().some((x) => x.id === meId));
  const rest = games.filter((g) => !mine.includes(g));
  $('#main').innerHTML = `${header()}<h1 class="title">🎮 Partidas</h1><p class="sub">Crea una partida, y cuando acabéis, uno de cada equipo pone el resultado. Si los dos ponen lo mismo, cuenta al momento.</p>
    ${mine.length ? `<h2 class="sec">🟢 Tus partidas abiertas</h2><div class="games">${mine.map(gameCard).join('')}</div>` : ''}
    ${state.me.canCreate && !mine.length ? '<section class="card" style="margin-bottom:22px"><h2>➕ Crear partida</h2><p class="sub">Se publica en Discord con sus botones, igual que con /game. Tú ya estás dentro.</p><div id="newg"></div></section>' : ''}
    <h2 class="sec">📜 Últimas partidas</h2><div class="games">${rest.map(gameCard).join('') || '<div class="empty">Sin partidas todavía.</div>'}</div>`;
  if ($('#newg')) createGameForm($('#newg'), { addMe: true, onCreate: (b) => actMe('gameCreate', b) });
  bindReports($('#main'), games);
}

/** Reduce una foto a 1600 px como mucho (para que suba rápido). Los GIF se dejan igual. */
async function shrinkImage(file) {
  if (file.type === 'image/gif') return file;
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) throw new Error('No se puede leer esa imagen.');
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  if (k === 1 && file.size < 1.5 * 1024 * 1024) return file;
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  const webp = await new Promise((ok) => c.toBlob(ok, 'image/webp', 0.88));
  return webp && webp.type === 'image/webp' ? webp : new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.88));
}
const blobToBase64 = (blob) => new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = ko; r.readAsDataURL(blob); });

// ------------------------------------------------------------ Tournament tracker

const T_STATUS = { pendiente: ['⏳ Pendiente', ''], aprobado: ['✅ Aprobado', 'up'], rechazado: ['❌ Rechazado', 'down'] };

/** Tarjeta de un resultado de torneo. */
function tCard(t, { review = false } = {}) {
  const [label, cls] = T_STATUS[t.status];
  return `<div class="game tres">
    ${t.image ? `<a class="tpic" href="/api/torneo-foto/${t.id}" target="_blank" rel="noopener"><img src="/api/torneo-foto/${t.id}" alt="Captura" loading="lazy"></a>` : ''}
    <div class="tinfo">
      <div class="gh"><span>#${t.id} · ${esc(t.type)} <b class="mult">×${t.mult.toFixed(1)}</b></span><span class="pill ${cls}">${label}</span></div>
      <div class="tplace">Top ${fmt(t.placement)} <span class="tpts">+${fmt(t.points)} pts</span></div>
      ${t.name ? `<div class="sub" style="margin:0">${esc(t.name)}</div>` : ''}
      <div class="tplayers">${t.players.map((x) => `<span>${av(x)}${esc(x.name)}</span>`).join('')}</div>
      ${t.reason ? `<div class="sub" style="margin:6px 0 0">Motivo: ${esc(t.reason)}</div>` : ''}
      ${review ? `<div class="btns" style="margin-top:10px"><button class="btn main sm" data-tok="${t.id}">✅ Aprobar</button><button class="btn danger sm" data-tno="${t.id}">✖ Rechazar</button></div>` : ''}
    </div></div>`;
}

async function tournamentsView() {
  const d = await get('/api/tournaments');
  const meId = state.me.user.id;
  const mine = d.ranking.find((r) => r.id === meId);
  const max = Math.max(...d.ranking.map((r) => r.points), 1);
  const typeOptions = d.tiers.map((t) => `<optgroup label="×${t.mult.toFixed(1)}">${t.types.map((x) => `<option value="${x.id}">${esc(x.name)} (×${t.mult.toFixed(1)})</option>`).join('')}</optgroup>`).join('');
  $('#main').innerHTML = `${header()}
    <h1 class="title">🏁 Tournament tracker</h1>
    <p class="sub">Sube tu puesto en torneos de Fortnite con una captura. Cuando el staff lo aprueba, suma puntos a este ranking. Los torneos importantes valen más.</p>
    ${mine ? `<div class="chips-row"><span class="chip">🏁 <b>${fmt(mine.points)}</b> pts de torneo · #${mine.pos}</span><span class="chip">📋 ${mine.results} resultado(s)</span><span class="chip">⭐ Mejor: ${esc(mine.best.type)} top ${fmt(mine.best.placement)}</span></div>` : ''}
    <h2 class="sec" style="margin-top:0">🏆 Ranking de torneos</h2>
    ${d.ranking.length ? `${podium(d.ranking.map((r) => ({ ...r, wins: r.results, losses: 0 })))}<div class="rows">${d.ranking.slice(3).map((r) => row({ ...r, value: r.points }, max, '', meId)).join('')}</div>` : '<div class="empty">Todavía no hay resultados aprobados. ¡Sube el primero!</div>'}
    ${d.canReview && d.pending.length ? `<section class="card warnbox" style="margin-top:26px"><h2>🛡️ Pendientes de revisar (${d.pending.length})</h2><div class="games tgames">${d.pending.map((t) => tCard(t, { review: true })).join('')}</div></section>` : ''}
    <div class="grid g-torneos" style="margin-top:26px">
      <section class="card"><h2>📤 ${d.canReview ? 'Añadir resultado' : 'Subir resultado'}</h2>
        ${d.canReview ? '<p class="sub" style="margin-top:0">Eres staff: puedes ponerlo para cualquier jugador, <b>sin captura</b>, y queda aprobado directamente.</p>' : ''}
        <div class="form two">
          <label class="f">Torneo<select class="in" id="tt">${typeOptions}</select></label>
          <label class="f">Puesto<input class="in" type="number" min="1" max="${d.maxPlace}" id="tp" placeholder="Ej: 37"></label>
        </div>
        <label class="f" style="margin-top:12px">Nombre o fecha (opcional)<input class="in" id="tn" maxlength="80" placeholder="Ej: Cash Cup 18/12"></label>
        <div style="margin-top:12px"><small class="sub" style="margin:0">${d.canReview ? 'Jugadores (hasta 4)' : 'Compañeros (dúos, tríos o squads)'}</small><div id="tms" style="margin-top:6px"></div><div class="picked" id="tmp" style="margin:10px 0 0"></div></div>
        <div class="tdrop" id="tdrop" tabindex="0">📸 <b>Pega (Ctrl+V), arrastra o pulsa</b> para poner la captura del resultado${d.canReview ? ' <i>(opcional)</i>' : ''}<input type="file" accept="image/*" id="tfile" hidden></div>
        <div class="tprev" id="tprev" hidden></div>
        <p class="sub" id="tcalc" style="margin:12px 0"></p>
        <button class="btn main" id="tsend">${d.canReview ? 'Añadir y aprobar' : 'Enviar al staff'}</button>
      </section>
      <section class="card"><h2>⚡ Cómo se puntúa</h2>
        <p class="sub" style="margin-top:0">Puntos = <b>puntos del puesto × multiplicador del torneo</b>. En dúos, tríos y squads cada uno se lleva los puntos.</p>
        <table class="ttable"><thead><tr><th>Multiplicador</th><th>Torneos</th></tr></thead><tbody>${d.tiers.map((t) => `<tr><td>×${t.mult.toFixed(1)}</td><td>${t.types.map((x) => esc(x.name)).join(' · ')}</td></tr>`).join('')}</tbody></table>
        <table class="ttable" style="margin-top:14px"><thead><tr><th>Puesto</th><th>Puntos base</th></tr></thead><tbody>${d.brackets.map((b) => `<tr><td>${esc(b.label)}</td><td>${fmt(b.points)}</td></tr>`).join('')}</tbody></table>
        <p class="sub" style="margin-bottom:0">A partir del puesto ${fmt(d.maxPlace)} no puntúa.</p>
      </section>
    </div>
    ${d.mine.length ? `<h2 class="sec">📋 Tus resultados</h2><div class="games tgames">${d.mine.map((t) => tCard(t)).join('')}</div>` : ''}
    <h2 class="sec">🕑 Últimos resultados</h2><div class="games tgames">${d.recent.map((t) => tCard(t)).join('') || '<div class="empty">Sin resultados todavía.</div>'}</div>`;

  // Podio: en vez de «V · D» pone cuántos resultados lleva
  $$('.podium .rec').forEach((el, k) => { const r = d.ranking[[1, 0, 2][k]]; if (r) el.textContent = `${r.results} resultado(s)`; });

  // Formulario
  const bracket = (p) => d.brackets.find((b) => p <= b.upTo);
  const calc = () => {
    const p = Number($('#tp').value);
    const tier = d.tiers.find((t) => t.types.some((x) => x.id === $('#tt').value));
    const b = p >= 1 ? bracket(p) : null;
    $('#tcalc').innerHTML = !p ? 'Pon el puesto para ver cuántos puntos da.' : !b ? `❌ A partir del puesto ${fmt(d.maxPlace)} no puntúa.` : `Este resultado da <b>${fmt(b.points)} × ${tier.mult.toFixed(1)} = ${fmt(Math.round(b.points * tier.mult))} puntos</b>${d.canReview ? '' : ' (cuando lo apruebe el staff)'}.`;
  };
  $('#tp').oninput = calc; $('#tt').onchange = calc; calc();
  // Staff: lista de jugadores (empieza con él, se puede quitar). Resto: sus compañeros.
  let mates = d.canReview ? [{ id: meId, name: state.me.member.name }] : [];
  const limit = d.canReview ? 4 : 3;
  const drawMates = () => {
    $('#tmp').innerHTML = mates.map((m) => `<span data-id="${m.id}">${esc(m.name)}${m.id === meId ? ' (tú)' : ''} ✕</span>`).join('');
    $$('#tmp span').forEach((sp) => { sp.onclick = () => { mates = mates.filter((x) => x.id !== sp.dataset.id); drawMates(); }; });
  };
  drawMates();
  memberSearch($('#tms'), (m) => { if ((d.canReview || m.id !== meId) && !mates.some((x) => x.id === m.id) && mates.length < limit) mates.push(m); drawMates(); }, d.canReview ? 'Añadir jugador…' : 'Añadir compañero…');
  let pic = null;
  const setPic = async (file) => {
    if (!file || !file.type.startsWith('image/')) return toast('Eso no es una imagen.', true);
    try {
      const blob = await shrinkImage(file);
      if (blob.size > 8 * 1024 * 1024) return toast('La captura pesa demasiado (máximo 8 MB).', true);
      pic = { type: blob.type, data: await blobToBase64(blob) };
      $('#tprev').hidden = false;
      $('#tprev').innerHTML = `<img src="${URL.createObjectURL(blob)}" alt=""><button class="btn sm" id="tdel">Quitar</button>`;
      $('#tdel').onclick = () => { pic = null; $('#tprev').hidden = true; $('#tprev').innerHTML = ''; };
    } catch (e) { toast(e.message, true); }
  };
  const drop = $('#tdrop');
  drop.onclick = () => $('#tfile').click();
  $('#tfile').onchange = (e) => setPic(e.target.files[0]);
  drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('on'); };
  drop.ondragleave = () => drop.classList.remove('on');
  drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('on'); setPic(e.dataTransfer.files[0]); };
  document.onpaste = (e) => {
    if (location.hash !== '#/torneos') return;
    const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith('image/'));
    if (f) { e.preventDefault(); setPic(f); }
  };
  $('#tsend').onclick = () => {
    const placement = Number($('#tp').value);
    if (!placement) return toast('Pon el puesto en el que quedaste.', true);
    if (!pic && !d.canReview) return toast('Falta la captura del resultado.', true);
    if (d.canReview && !mates.length) return toast('Elige al menos un jugador.', true);
    const who = d.canReview ? { players: mates.map((m) => m.id) } : { teammates: mates.map((m) => m.id) };
    actMe('tournamentSubmit', { type: $('#tt').value, placement, name: $('#tn').value, ...who, ...(pic ? { image: pic } : {}) })
      .then(() => tournamentsView(), () => {});
  };

  // Revisar (staff)
  $$('[data-tok]').forEach((b) => { b.onclick = () => actMe('tournamentReview', { id: Number(b.dataset.tok), approve: true }).then(() => tournamentsView(), () => {}); });
  $$('[data-tno]').forEach((b) => {
    b.onclick = () => {
      const reason = prompt('Motivo del rechazo (le llega al jugador). Puedes dejarlo vacío.');
      if (reason === null) return;
      actMe('tournamentReview', { id: Number(b.dataset.tno), approve: false, reason }).then(() => tournamentsView(), () => {});
    };
  });
}

async function seasonsView() {
  const s = await get('/api/seasons');
  const medal = ['🥇', '🥈', '🥉'];
  $('#main').innerHTML = `${header()}<h1 class="title">🗓️ Temporadas</h1>
    <p class="sub">Temporada ${s.number} · empezó el ${date(s.startedAt)}${s.endsAt ? ` · se cierra ${until(s.endsAt)}` : ''}. Al cerrar, el podio se guarda aquí y la tabla vuelve a 0.</p>
    <div class="grid g-home">
      <section class="card"><h2>👑 Campeones</h2>${s.history.length ? `<div class="list">${s.history.map((h) => `<div class="li"><b style="width:44px">T${h.number}</b><div class="grow">${h.podium.map((p, i) => `<a href="#/perfil/${p.id}">${medal[i]} <b>${esc(p.name)}</b> <small style="display:inline">${fmt(p.points)} pts</small></a>`).join('  ·  ')}<small>${date(h.startedAt)} → ${date(h.endedAt)} · ${fmt(h.games)} partidas</small></div></div>`).join('')}</div>` : '<div class="empty">Esta es la primera temporada. ¡A por ella!</div>'}</section>
      <section class="card"><h2>⭐ MVP de la semana</h2>${s.weekly.length ? `<div class="list">${s.weekly.map((w) => `<a class="li" href="#/perfil/${w.player.id}">${av(w.player)}<div class="grow"><b>${esc(w.player.name)}</b><small>${date(w.at)}</small></div><b>+${fmt(w.points)}</b></a>`).join('')}</div>` : '<div class="empty">Se elige cada domingo a las 21:00.</div>'}</section>
    </div>`;
}

async function profileView(id) {
  const p = await get(`/api/profile/${id}`);
  const total = p.wins + p.losses;
  const medal = ['👑', '🥈', '🥉'];
  $('#main').innerHTML = `${header()}<div class="prof">
    <section class="card who">${av(p.player)}<h2>${esc(p.player.name)}</h2><p class="sub">@${esc(p.player.username ?? '')}${p.player.inServer ? '' : ' · ya no está en el servidor'}</p>
      ${p.titles.length ? `<div class="picked" style="justify-content:center">${p.titles.map((t) => `<span>${medal[t.place - 1]} T${t.season}</span>`).join('')}</div>` : ''}
      <div class="kv" style="margin-top:18px"><div><small>Puntos</small><b>${fmt(p.points)}</b></div><div><small>Puesto</small><b>${p.position ? `#${p.position}` : '—'}</b></div></div>
    </section>
    <div class="grid">
      <section class="card"><h2>📊 Estadísticas</h2><div class="kv">
        <div><small>Récord</small><b>${p.wins}V · ${p.losses}D</b></div>
        <div><small>Victorias</small><b>${total ? Math.round((p.wins / total) * 100) : 0}%</b></div>
        <div><small>Racha actual</small><b>${p.streak.current ? `${p.streak.won ? '🔥' : '💀'} ${p.streak.current}` : '—'}</b></div>
        <div><small>Mejor racha</small><b>${p.streak.best}</b></div>
        <div><small>MVP</small><b>⭐ ${p.mvp}</b></div>
        <div><small>MVP semanal</small><b>📅 ${p.weekly}</b></div>
        <div><small>Fichas</small><b>${COIN} ${fmt(p.chips.balance)}</b></div>
        <div><small>Apuestas</small><b>${p.chips.won}✅ ${p.chips.lost}❌</b></div>
      </div></section>
      <section class="card"><h2>🏅 Logros · ${p.achievements.filter((a) => a.unlocked).length}/${p.achievements.length}</h2>
        <div class="ach">${p.achievements.map((a) => `<div class="${a.unlocked ? '' : 'off'}"><span class="em">${a.emoji}</span><span><b>${esc(a.name)}</b><small>${esc(a.desc)}</small></span></div>`).join('')}</div></section>
      <section class="card"><h2>📜 Últimas partidas</h2>${p.last.length ? `<div class="list">${p.last.map((g) => `<div class="li"><b style="width:28px">${g.won ? '✅' : '❌'}</b><div class="grow"><b>${g.score[0]} - ${g.score[1]}</b> · ${g.format}s${g.mvp ? ' · ⭐ MVP' : ''}<small>#${g.id} · ${ago(g.at)}</small></div><b class="${g.change > 0 ? 'win' : ''}">${g.change != null ? signed(g.change) : ''}</b></div>`).join('')}</div>` : '<div class="empty">Esta temporada todavía no ha jugado.</div>'}</section>
    </div></div>`;
}

// ------------------------------------------------------------ Administración

const admin = { tab: 'resumen', data: null, picked: [] };

/** Buscador de miembros. onPick(miembro) */
function memberSearch(container, onPick, placeholder = 'Buscar jugador por nombre…') {
  container.innerHTML = `<input class="in" placeholder="${esc(placeholder)}"><div class="list search-res" style="margin-top:8px"></div>`;
  const input = $('input', container);
  const res = $('.search-res', container);
  let timer;
  input.oninput = () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      if (!input.value.trim()) { res.innerHTML = ''; return; }
      const list = await get(`/api/members?q=${encodeURIComponent(input.value.trim())}`).catch(() => []);
      res.innerHTML = list.map((m) => `<button class="li btn" style="text-align:left" data-id="${m.id}">${av(m)}<span class="grow"><b>${esc(m.name)}</b><small>@${esc(m.username)} · ${fmt(m.points)} pts</small></span></button>`).join('') || '<div class="empty">Nadie con ese nombre.</div>';
      $$('button', res).forEach((b) => { b.onclick = () => { onPick(list.find((m) => m.id === b.dataset.id)); input.value = ''; res.innerHTML = ''; }; });
    }, 250);
  };
}

const opt = (list, selected, none) => `${none ? `<option value="">${esc(none)}</option>` : ''}${list.map((x) => `<option value="${x.id}" ${[].concat(selected).includes(x.id) ? 'selected' : ''}>${esc(x.parent ? `${x.parent} › ` : '')}${esc(x.name)}</option>`).join('')}`;

async function adminView(tab = admin.tab) {
  admin.tab = tab;
  admin.data = await get('/api/admin/state');
  const d = admin.data;
  const tabs = [['resumen', '📋 Resumen'], ['jugadores', '👥 Jugadores'], ['partidas', '🎮 Partidas'], ['puntos', '🎯 Puntos'], ['extras', '✨ Temporadas y extras'], ['roles', '🛡️ Roles y canales'], ['niveles', '⚖️ Niveles'], ['anuncios', '📣 Anuncios'], ['categorias', '🔒 Categorías'], ['copias', '💾 Copias']];
  $('#main').innerHTML = `${header()}<h1 class="title">🛡️ Administración</h1><p class="sub">Todo lo del bot y de <b>/settings</b>, desde aquí. Lo que cambies se aplica al momento en Discord y queda en el registro.</p>
    <div class="tabs">${tabs.map(([k, l]) => `<button data-t="${k}" class="${k === tab ? 'on' : ''}">${l}</button>`).join('')}</div><div id="adm"></div>`;
  $$('.tabs button').forEach((b) => { b.onclick = () => adminView(b.dataset.t).catch(showError); });
  await Promise.resolve(ADMIN_TABS[tab]($('#adm'), d)).catch(showError);
}

const reload = () => adminView(admin.tab).catch(showError);

const ADMIN_TABS = {
  niveles(el, d) {
    // Lista de mejor a peor. Cada fila es un nivel; varios en la misma fila están igual de buenos.
    let tiers = d.skill.tiers.map((t, i) => ({ value: d.skill.values[i], people: t.map((p) => ({ id: p.id, name: p.name })) }));
    const draw = () => {
      $('#tl', el).innerHTML = tiers.map((t, i) => `<div class="li tier"><b class="tn">${i + 1}</b><div class="grow picked">${t.people.map((p) => `<span data-i="${i}" data-id="${p.id}" title="Quitar">${esc(p.name)} ✕</span>`).join('')}</div>
        <label class="tv" title="Cuánto vale cada jugador de este nivel">Vale <input class="in" type="number" min="0" max="100000" data-v="${i}" value="${t.value}"></label>
        <div class="btns"><button class="btn sm" data-up="${i}" ${i ? '' : 'disabled'} title="Subir">↑</button><button class="btn sm" data-down="${i}" ${i < tiers.length - 1 ? '' : 'disabled'} title="Bajar">↓</button>${i ? `<button class="btn sm" data-join="${i}" title="Mismo nivel que el de arriba">= arriba</button>` : ''}${t.people.length > 1 ? `<button class="btn sm" data-split="${i}" title="Separar en niveles distintos">Separar</button>` : ''}</div></div>`).join('')
        || '<div class="empty">La lista está vacía: los equipos equilibrados saldrán al azar.</div>';
      $$('#tl [data-v]', el).forEach((inp) => { inp.oninput = () => { tiers[Number(inp.dataset.v)].value = Number(inp.value); }; });
      $$('#tl span', el).forEach((sp) => { sp.onclick = () => { const i = Number(sp.dataset.i); tiers[i].people = tiers[i].people.filter((p) => p.id !== sp.dataset.id); tiers = tiers.filter((t) => t.people.length); draw(); }; });
      const swap = (a, b) => { [tiers[a], tiers[b]] = [tiers[b], tiers[a]]; draw(); };
      $$('[data-up]', el).forEach((b) => { b.onclick = () => swap(Number(b.dataset.up), Number(b.dataset.up) - 1); });
      $$('[data-down]', el).forEach((b) => { b.onclick = () => swap(Number(b.dataset.down), Number(b.dataset.down) + 1); });
      $$('[data-join]', el).forEach((b) => { b.onclick = () => { const i = Number(b.dataset.join); tiers[i - 1].people.push(...tiers[i].people); tiers.splice(i, 1); draw(); }; });
      $$('[data-split]', el).forEach((b) => { b.onclick = () => { const i = Number(b.dataset.split); tiers.splice(i, 1, ...tiers[i].people.map((p) => ({ value: tiers[i].value, people: [p] }))); draw(); }; });
    };
    el.innerHTML = `<section class="card"><h2>⚖️ Niveles de los jugadores</h2>
      <p class="sub">Los <b>equipos equilibrados</b> se hacen con esta lista: arriba el mejor, abajo el peor. <b>«Vale»</b> es lo que cuenta cada jugador de esa fila: el bot reparte para que los dos equipos sumen lo más parecido posible. Deja más hueco entre valores cuanto más lejos esté uno del otro. Si dos están en la misma fila, cuentan igual. Quien no esté en la lista vale 0.</p>
      ${d.skill.missing.length ? `<div class="warnbox">⚠️ No encontré en el servidor a: <b>${d.skill.missing.map(esc).join(', ')}</b>. Búscalos abajo y añádelos.</div>` : ''}
      <div class="list" id="tl" style="margin:14px 0"></div>
      <div id="ts"></div>
      <div class="btns" style="margin-top:16px"><button class="btn main" id="tsv">Guardar niveles</button></div></section>`;
    draw();
    memberSearch($('#ts', el), (m) => { if (!tiers.some((t) => t.people.some((p) => p.id === m.id))) tiers.push({ value: Math.max(0, (tiers.at(-1)?.value ?? 10) - 5), people: [{ id: m.id, name: m.name }] }); draw(); }, 'Añadir jugador al final de la lista…');
    $('#tsv', el).onclick = () => act('skillTiers', { tiers: tiers.map((t) => t.people.map((p) => p.id)), values: tiers.map((t) => t.value) }).then(reload, () => {});
  },

  resumen(el, d) {
    const colors = { info: '#c49a95', ok: '#4ade80', warn: '#f2b84b', danger: '#ff6b6b' };
    el.innerHTML = `<div class="grid g-home">
      <section class="card"><h2>🕑 Últimas acciones</h2><div class="list act">${d.activity.map((a) => `<div class="li"><span class="dot" style="background:${colors[a.type]}"></span><div class="grow"><b>${md(a.title)}</b>${a.text ? `<small>${md(a.text).replace(/\n/g, '<br>')}</small>` : ''}<small>${ago(a.at)}${a.by ? ` · ${esc(a.by)}` : ''}</small></div></div>`).join('') || '<div class="empty">Todavía no hay nada.</div>'}</div></section>
      <div class="grid" style="align-content:start">
        <section class="card"><h2>⚡ Rápido</h2><div class="btns">
          <button class="btn" data-a="top3Sync">🏆 Repartir TOP 3</button>
          <button class="btn" data-a="panelsRefresh">🔧 Revisar canales y paneles</button>
          <button class="btn" data-a="backupSend">💾 Copia ahora</button>
        </div></section>
        <section class="card"><h2>ℹ️ Estado</h2><div class="list">
          <div class="li"><div class="grow">Temporada</div><b>${d.season}</b></div>
          <div class="li"><div class="grow">Partidas abiertas</div><b>${d.open.length}</b></div>${d.open.some((g) => g.dispute) ? `<a class="li" href="#/admin" data-goto="partidas" style="color:var(--red)"><div class="grow">⚠️ Partidas en disputa</div><b>${d.open.filter((g) => g.dispute).length}</b></a>` : ""}
          <div class="li"><div class="grow">Categorías privadas</div><b>${d.zones.length}</b></div>
          <div class="li"><div class="grow">Última copia</div><b>${d.lastBackupAt ? ago(d.lastBackupAt) : '—'}</b></div>
          <div class="li"><div class="grow">Bienvenidas</div><b>${d.membersIntent ? '🟢' : '⚠️ falta el intent'}</b></div>
        </div></section>
      </div></div>`;
    $$('[data-a]', el).forEach((b) => { b.onclick = () => act(b.dataset.a).then(reload, () => {}); });
  },

  jugadores(el) {
    el.innerHTML = `<div class="grid g-home">
      <section class="card"><h2>✏️ Editar a un jugador</h2><div id="ps"></div><div id="pe" style="margin-top:16px"></div></section>
      <section class="card"><h2>🔄 Reiniciar a varios</h2><p class="sub">Pone a 0 sus puntos y estadísticas de esta temporada (los logros y el historial se mantienen). Antes se hace una copia.</p>
        <div id="ms"></div><div class="picked" id="picked" style="margin:12px 0"></div><button class="btn danger" id="rp">Reiniciar a los elegidos</button></section></div>`;
    memberSearch($('#ps', el), async (m) => {
      const prof = await get(`/api/profile/${m.id}`);
      $('#pe', el).innerHTML = `<div class="li">${av(m)}<div class="grow"><b>${esc(m.name)}</b><small>${fmt(prof.points)} pts · ${prof.wins}V ${prof.losses}D · ${COIN} ${fmt(prof.chips.balance)}</small></div></div>
        <div class="form two" style="margin-top:14px">
          <label class="f">Puntos exactos<input class="in" type="number" id="pv" value="${prof.points}"></label>
          <label class="f">Sumar o restar<input class="in" type="number" id="pd" placeholder="Ej: 200 o -200"></label>
          <label class="f">Fichas<input class="in" type="number" id="cv" value="${prof.chips.balance}" min="0"></label>
        </div>
        <div class="btns" style="margin-top:14px"><button class="btn main" id="sv">Guardar puntos</button><button class="btn" id="sc">Guardar fichas</button><button class="btn danger" id="rm">Quitar de la tabla</button><a class="btn" href="#/perfil/${m.id}">Ver perfil</a></div>`;
      $('#sv', el).onclick = () => {
        const delta = $('#pd', el).value.trim();
        act('points', delta ? { userId: m.id, delta: Number(delta) } : { userId: m.id, value: Number($('#pv', el).value) }).catch(() => {});
      };
      $('#sc', el).onclick = () => act('chips', { userId: m.id, value: Number($('#cv', el).value) }).catch(() => {});
      $('#rm', el).onclick = async () => { if (await confirmBox('Quitar de la tabla', `Se quitará a **${m.name}** del ranking y perderá sus puntos.`)) act('removePlayer', { userId: m.id }).catch(() => {}); };
    });
    const picked = [];
    const draw = () => { $('#picked', el).innerHTML = picked.map((m, i) => `<span data-i="${i}">${esc(m.name)} ✕</span>`).join('') || '<small class="sub">Nadie elegido</small>'; $$('#picked span', el).forEach((s) => { s.onclick = () => { picked.splice(Number(s.dataset.i), 1); draw(); }; }); };
    draw();
    memberSearch($('#ms', el), (m) => { if (!picked.some((x) => x.id === m.id)) picked.push(m); draw(); }, 'Añadir jugador…');
    $('#rp', el).onclick = async () => {
      if (!picked.length) return toast('Elige a alguien primero.', true);
      if (await confirmBox(`Reiniciar a ${picked.length}`, `Puntos y estadísticas a 0 para: **${picked.map((m) => m.name).join(', ')}**`)) act('resetPlayers', { userIds: picked.map((m) => m.id) }).then(() => { picked.length = 0; draw(); }, () => {});
    };
  },

  async partidas(el, d) {
    const recent = (await get('/api/games?limit=25')).filter((g) => g.status !== 'abierta');
    const disputeBtns = (g) => (g.dispute ? `<div class="btns" style="margin-top:10px">${g.dispute.map((r, i) => (r ? `<button class="btn main sm" data-pick="${g.id}:${r.r1}:${r.r2}">Dar por bueno lo del equipo ${i + 1}: ${r.r1} - ${r.r2}</button>` : '')).join('')}</div>` : '');
    const resultForm = (g) => `${disputeBtns(g)}<div class="btns" style="margin-top:10px"><input class="in" style="width:80px" type="number" min="0" data-r1="${g.id}" value="${g.result?.[0] ?? ''}" placeholder="T1"><input class="in" style="width:80px" type="number" min="0" data-r2="${g.id}" value="${g.result?.[1] ?? ''}" placeholder="T2">
      <button class="btn main sm" data-res="${g.id}">${g.status === 'abierta' ? 'Poner resultado' : g.status === 'anulada' ? 'Restaurar' : 'Corregir'}</button>
      ${g.status === 'abierta' ? `<button class="btn danger sm" data-cancel="${g.id}">Cancelar</button>` : ''}${g.status === 'terminada' ? `<button class="btn danger sm" data-void="${g.id}">Anular</button>` : ''}</div>`;
    const disputes = d.open.filter((g) => g.dispute);
    const others = d.open.filter((g) => !g.dispute);
    el.innerHTML = `${disputes.length ? `<h2 style="margin:0 0 14px">⚠️ En disputa (${disputes.length})</h2><p class="sub">Los dos equipos han puesto resultados distintos. Elige cuál vale o pon el correcto a mano.</p><div class="games">${disputes.map((g) => gameCard(g).replace(/<\/div>$/, `${resultForm(g)}</div>`)).join('')}</div>` : ''}
      <section class="card" ${disputes.length ? 'style="margin-top:26px"' : ''}><h2>➕ Crear partida</h2><p class="sub">Se publica en #crear-partida con sus botones, igual que si la creas en Discord.</p><div id="newg"></div></section>
      <section class="card" style="margin-top:20px"><h2>📝 Añadir partida ya jugada</h2><p class="sub">Para una partida que ya se jugó y no se apuntó: eliges los dos equipos, el resultado y cuándo fue. Los puntos se suman y restan igual que en una partida normal (sin apuestas ni MVP) y queda en el registro. Si te equivocas, la puedes corregir o anular abajo, en «Terminadas».</p><div id="pastg"></div></section>
      <h2 style="margin:26px 0 14px">🟢 Abiertas</h2><div class="games">${others.map((g) => gameCard(g).replace(/<\/div>$/, `${resultForm(g)}</div>`)).join('') || '<div class="empty">No hay partidas abiertas.</div>'}</div>
      <h2 style="margin:26px 0 14px">📜 Terminadas (corregir o anular)</h2><div class="games">${recent.map((g) => gameCard(g).replace(/<\/div>$/, `${resultForm(g)}</div>`)).join('') || '<div class="empty">Sin partidas.</div>'}</div>`;
    createGameForm($('#newg', el), { addMe: false, onCreate: (b) => act('gameCreate', b) });
    pastGameForm($('#pastg', el));
    bindReports(el, d.open);
    $$('[data-pick]', el).forEach((b) => { b.onclick = () => { const [id, r1, r2] = b.dataset.pick.split(':').map(Number); act('gameResult', { gameId: id, r1, r2 }).then(reload, () => {}); }; });
    $$('[data-res]', el).forEach((b) => { b.onclick = () => act('gameResult', { gameId: Number(b.dataset.res), r1: Number($(`[data-r1="${b.dataset.res}"]`, el).value), r2: Number($(`[data-r2="${b.dataset.res}"]`, el).value) }).then(reload, () => {}); });
    $$('[data-cancel]', el).forEach((b) => { b.onclick = async () => { if (await confirmBox('Cancelar partida', 'Se cancela y se devuelven las fichas apostadas.')) act('gameCancel', { gameId: Number(b.dataset.cancel) }).then(reload, () => {}); }; });
    $$('[data-void]', el).forEach((b) => { b.onclick = async () => { if (await confirmBox('Anular partida', 'Se devuelven los puntos, el bonus del MVP y las fichas, y deja de contar.')) act('gameVoid', { gameId: Number(b.dataset.void) }).then(reload, () => {}); }; });
  },

  puntos(el, d) {
    const c = d.config;
    const f = (k, l) => `<label class="f">${l}<input class="in" type="number" data-k="${k}" value="${c[k]}"></label>`;
    el.innerHTML = `<section class="card"><h2>🎯 Valores de puntos</h2><div class="form two">
      ${f('winPoints', 'Por ganar')}${f('lossPoints', 'Se restan por perder')}${f('roundPoints', 'Por cada ronda de diferencia')}
      ${f('streakFrom', 'Racha: victorias seguidas para el bonus')}${f('streakBonus', 'Racha: puntos extra (0 = no)')}${f('mvpBonus', 'Bonus del MVP de la partida')}</div>
      <div class="btns" style="margin-top:16px"><button class="btn main" id="sp">Guardar</button></div></section>
      <section class="card" style="margin-top:20px"><h2>⚠️ Reiniciar toda la tabla</h2><p class="sub">Todos los puntos y estadísticas de la temporada a 0. Los logros y el historial se mantienen. Antes se hace una copia.</p><button class="btn danger" id="ra">Reiniciar toda la tabla</button></section>`;
    $('#sp', el).onclick = () => act('config', { changes: Object.fromEntries($$('[data-k]', el).map((i) => [i.dataset.k, Number(i.value)])) }).then(reload, () => {});
    $('#ra', el).onclick = async () => { if (await confirmBox('Reiniciar toda la tabla', 'Se pondrán a 0 los puntos y estadísticas de **todos**.')) act('resetAll').then(reload, () => {}); };
  },

  extras(el, d) {
    const c = d.config;
    const sw = (k, t, s) => `<label class="switch"><span><b>${t}</b><small>${s}</small></span><input type="checkbox" data-sw="${k}" ${c[k] ? 'checked' : ''}></label>`;
    el.innerHTML = `<div class="grid g-home"><section class="card"><h2>✨ Activar y desactivar</h2><div class="list">
      ${sw('chivatoEnabled', '🕵️ Chivato', 'Publica en #🕵️-chivato quién se cambia la foto o el nombre')}
      ${sw('seasonsAuto', '🗓️ Temporada mensual', 'El día 1 de cada mes se guarda el podio y la tabla vuelve a 0')}
      ${sw('betsEnabled', '🎰 Apuestas con fichas', 'Botones de apostar en cada partida')}
      ${sw('welcomeEnabled', '👋 Bienvenidas con imagen', d.membersIntent ? 'Cuando entra alguien nuevo' : '⚠️ Falta activar Server Members Intent en el Developer Portal')}</div>
      <label class="f" style="margin-top:14px">Canal de bienvenidas<select class="in" id="wc">${opt(d.channels, c.welcomeChannel, '— ninguno —')}</select></label></section>
      <div class="grid" style="align-content:start"><section class="card"><h2>🏁 Temporada ${d.season}</h2><p class="sub">Cerrarla ahora: se guarda el podio, se anuncia en el salón de la fama, el primero se lleva el rol de campeón y la tabla vuelve a 0.</p><button class="btn danger" id="cs">Cerrar temporada ahora</button></section>
      <section class="card"><h2>⭐ MVP de la semana</h2><p class="sub">Se elige solo cada domingo a las 21:00. Con este botón lo eliges ya (cuentan los últimos 7 días).</p><button class="btn" id="wa">Elegir MVP de la semana ya</button></section></div></div>`;
    $$('[data-sw]', el).forEach((i) => { i.onchange = () => act('config', { changes: { [i.dataset.sw]: i.checked } }).catch(() => { i.checked = !i.checked; }); });
    $('#wc', el).onchange = (e) => act('config', { changes: { welcomeChannel: e.target.value || null } }).catch(() => {});
    $('#cs', el).onclick = async () => { if (await confirmBox(`Cerrar la temporada ${d.season}`, 'Se guarda el podio y **toda la tabla vuelve a 0**.')) act('seasonClose').then(reload, () => {}); };
    $('#wa', el).onclick = () => act('weeklyAward').then(reload, () => {});
  },

  roles(el, d) {
    const c = d.config;
    const multi = (k, l, s) => `<label class="f">${l}<select class="in" multiple data-multi="${k}">${opt(d.roles, c[k] ?? [])}</select><small>${s}</small></label>`;
    const one = (k, l, list, none) => `<label class="f">${l}<select class="in" data-one="${k}">${opt(list, c[k], none)}</select></label>`;
    el.innerHTML = `<section class="card"><h2>🛡️ Roles</h2><p class="sub">Mantén pulsado Ctrl (o Cmd) para elegir varios.</p><div class="form two">
      ${multi('staffRoles', 'Staff', 'Abren /settings (sin tocar puntos)')}${multi('callRoles', 'Jefes', 'Todos los comandos menos /settings')}
      ${multi('playerRoles', 'Crean partidas', 'Vacío = todo el mundo')}${multi('managerRoles', 'Gestionan cualquier partida', 'Resultados, cancelar, revanchas')}
      ${one('top3Role', '🏆 Rol TOP 3', d.roles, '— desactivado —')}${one('crownRole', '👑 Corona (solo el dueño)', d.roles, '— solo el dueño —')}</div>
      <div class="btns" style="margin-top:16px"><button class="btn main" id="sr">Guardar roles</button></div></section>
      <section class="card" style="margin-top:20px"><h2>📺 Canales</h2><div class="form two">
      ${one('gamesChannel', '🎮 #crear-partida', d.channels)}${one('hallChannel', '🏆 Salón de la fama', d.channels)}
      ${one('logChannel', '📋 Registro (privado)', d.channels)}${one('backupChannel', '💾 Copias (privado)', d.channels)}</div>
      <div class="btns" style="margin-top:16px"><button class="btn main" id="sch">Guardar canales</button></div></section>`;
    const values = (sel) => Object.fromEntries($$(sel, el).map((s) => [s.dataset.multi ?? s.dataset.one, s.multiple ? $$('option:checked', s).map((o) => o.value) : (s.value || null)]));
    $('#sr', el).onclick = () => {
      const changes = values('[data-multi], [data-one="top3Role"], [data-one="crownRole"]');
      if (changes.crownRole === c.crownRole) delete changes.crownRole;
      act('config', { changes }).then(reload, () => {});
    };
    $('#sch', el).onclick = () => act('config', { changes: values('[data-one$="Channel"]') }).then(reload, () => {});
  },

  anuncios(el, d) {
    const TEMPLATES = {
      blanco: { label: '✏️ En blanco', color: '#e8c66a', title: '', text: '', fields: [], reactions: '', mention: 'none' },
      aviso: { label: '📢 Aviso', color: '#4d8dff', title: '📢 Aviso', text: 'Escribe aquí lo que tengas que contar.', fields: [], reactions: '', mention: 'none' },
      torneo: { label: '🏆 Torneo', color: '#f2b84b', title: '🏆 ¡TORNEO ESTE SÁBADO!', text: '**Apúntate** reaccionando con ✅ y prepárate para darlo todo.', fields: [['📅 Cuándo', 'Sábado a las 20:00'], ['👥 Formato', '4 contra 4'], ['🎁 Premio', '+2000 puntos y 5000 fichas']], reactions: '✅ ❌', mention: 'everyone', thumb: true },
      evento: { label: '🎉 Evento', color: '#ff3d9a', title: '🎉 ¡Evento especial!', text: 'Esta noche hay **noche de partidas** en las llamadas. ¡No faltéis!', fields: [['🕘 Hora', '22:00'], ['📍 Dónde', 'Llamadas de Plebeyos']], reactions: '🔥 🎉', mention: 'here', thumb: true },
      importante: { label: '⚠️ Importante', color: '#ff6b6b', title: '⚠️ IMPORTANTE', text: 'Leed esto, por favor.', fields: [], reactions: '👀', mention: 'everyone' },
      sorteo: { label: '🎁 Sorteo', color: '#8b7bff', title: '🎁 ¡SORTEO!', text: 'Reacciona con 🎉 para participar. El ganador se anuncia el domingo.', fields: [['🎁 Premio', '10.000 fichas'], ['⏰ Termina', 'Domingo']], reactions: '🎉', mention: 'everyone', thumb: true },
      votacion: { label: '🗳️ Votación', color: '#4ade80', title: '🗳️ Votación', text: '¿Qué preferís?\n\n1️⃣ Opción uno\n2️⃣ Opción dos', fields: [], reactions: '1️⃣ 2️⃣', mention: 'none' },
    };
    const COLORS = ['#e8c66a', '#f2b84b', '#e8775f', '#ff6b6b', '#ff3d9a', '#8b7bff', '#4d8dff', '#4ade80', '#ffffff'];
    const g = state.me.guild;
    el.innerHTML = `<section class="card"><h2>📣 Publicar como el bot</h2>
      <p class="muted">Elige una plantilla, cámbiala a tu gusto y mira a la derecha cómo quedará en Discord.</p>
      <div class="tpls">${Object.entries(TEMPLATES).map(([k, t]) => `<button class="btn sm" data-tpl="${k}">${esc(t.label)}</button>`).join('')}</div>
      <div class="ann">
        <div class="form">
          <label class="f">Canal<select class="in" id="ac">${opt(d.channels, d.config.gamesChannel)}</select></label>
          <label class="f">Título<input class="in" id="at" maxlength="256" placeholder="Ej: 🏆 ¡Torneo este sábado!"></label>
          <label class="f">Texto <small>Pega fotos con Ctrl+V (o arrástralas) donde quieras que salgan</small><textarea class="in" id="ax" maxlength="4000" rows="6" placeholder="**negrita**, *cursiva*, __subrayado__, ~~tachado~~"></textarea></label>
          <div class="photos"><div class="pstrip" id="apics"></div><label class="btn sm pick">📷 Añadir foto<input type="file" id="afile" accept="image/png,image/jpeg,image/gif,image/webp" multiple hidden></label><small id="asize"></small></div>
          <div class="f"><span>Color</span><div class="swatches">${COLORS.map((c) => `<button type="button" class="sw" data-col="${c}" style="background:${c}" aria-label="Color ${c}"></button>`).join('')}<input class="in" type="color" id="acol" value="#e8c66a" aria-label="Otro color"></div></div>
          <div class="f"><span>Datos destacados <small>Salen en cajitas, como «📅 Cuándo: sábado»</small></span><div id="afl"></div><button type="button" class="btn sm" id="afadd">+ Añadir dato</button></div>
          <label class="f">Imagen grande <small>Enlace https de una imagen o GIF (opcional)</small><input class="in" id="aimg" placeholder="https://…/imagen.png"></label>
          <div class="form two">
            <label class="f">Botón: texto<input class="in" id="abl" maxlength="80" placeholder="Ej: Ver la tabla"></label>
            <label class="f">Botón: enlace<input class="in" id="abu" placeholder="https://bot.droppilotcalc.com"></label>
          </div>
          <label class="f">Reacciones automáticas <small>Hasta 5 emojis separados por espacios, el bot las pone solo</small><input class="in" id="arx" placeholder="✅ ❌"></label>
          <div class="form two">
            <label class="f">Avisar a<select class="in" id="amen"><option value="none">Nadie</option><option value="here">@here (los conectados)</option><option value="everyone">@everyone (todos)</option><option value="role">Un rol…</option></select></label>
            <label class="f" id="arolew" hidden>Rol<select class="in" id="arole">${opt(d.roles, null)}</select></label>
          </div>
          <div class="form two">
            <label class="switch"><span><b>Logo del servidor</b><small>Arriba a la derecha</small></span><input type="checkbox" id="athumb"></label>
            <label class="switch"><span><b>Nombre del servidor</b><small>Encima del título</small></span><input type="checkbox" id="aauth" checked></label>
          </div>
          <div class="btns"><button class="btn main" id="as">📣 Publicar</button></div>
        </div>
        <div class="dc-wrap"><div class="dc-label">Vista previa</div><div class="dc" id="aprev"></div></div>
      </div></section>`;

    const dcmd = (s) => esc(s)
      .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/__([^_]+)__/g, '<u>$1</u>')
      .replace(/\*([^*]+)\*/g, '<i>$1</i>').replace(/~~([^~]+)~~/g, '<s>$1</s>')
      .replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\n/g, '<br>');
    let color = '#e8c66a';
    let pics = []; // { id, type, data (base64), url (para verla), size }
    let nextPic = 1;
    const MAX_PICS = 6;
    const MAX_TOTAL = 9 * 1024 * 1024;
    const kb = (n) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`);
    const toBase64 = blobToBase64;
    // Fotos grandes: se reducen a 1600 px para que pesen poco. Los GIF se dejan tal cual (si no, perderían la animación).
    const shrink = shrinkImage;
    const insertAtCursor = (ta, txt) => {
      const a = ta.selectionStart ?? ta.value.length, b = ta.selectionEnd ?? a;
      const before = ta.value.slice(0, a), after = ta.value.slice(b);
      const pre = before && !before.endsWith('\n') ? '\n' : '';
      const post = after.startsWith('\n') ? '' : '\n';
      ta.value = before + pre + txt + post + after;
      const pos = (before + pre + txt + post).length;
      ta.setSelectionRange(pos, pos);
    };
    const addPics = async (list) => {
      const ta = $('#ax', el);
      for (const file of list) {
        if (!/^image\/(png|jpeg|gif|webp)$/.test(file.type)) { toast('Solo fotos PNG, JPG, GIF o WEBP.', true); continue; }
        if (pics.length >= MAX_PICS) { toast(`Máximo ${MAX_PICS} fotos por anuncio.`, true); break; }
        try {
          const blob = await shrink(file);
          const used = pics.reduce((n, x) => n + x.size, 0);
          if (blob.size > 8 * 1024 * 1024 || used + blob.size > MAX_TOTAL) { toast('Esa foto pesa demasiado (máximo 9 MB entre todas).', true); continue; }
          const id = nextPic++;
          pics.push({ id, type: blob.type, data: await toBase64(blob), url: URL.createObjectURL(blob), size: blob.size });
          insertAtCursor(ta, `[foto ${id}]`);
        } catch (e) { toast(e.message || 'No se puede leer esa imagen.', true); }
      }
      drawPics(); draw();
    };
    const removePic = (id) => {
      const p = pics.find((x) => x.id === id);
      if (p) URL.revokeObjectURL(p.url);
      pics = pics.filter((x) => x.id !== id);
      const ta = $('#ax', el);
      ta.value = ta.value.replace(new RegExp(`\\n?\\[foto ${id}\\]\\n?`, 'g'), '\n').replace(/^\n+/, '');
      drawPics(); draw();
    };
    const drawPics = () => {
      $('#apics', el).innerHTML = pics.map((p) => `<div class="pic"><img src="${p.url}" alt=""><span>foto ${p.id}</span><button type="button" data-rm="${p.id}" aria-label="Quitar foto ${p.id}">✕</button></div>`).join('');
      $$('[data-rm]', el).forEach((b) => { b.onclick = () => removePic(Number(b.dataset.rm)); });
      const used = pics.reduce((n, x) => n + x.size, 0);
      $('#asize', el).textContent = pics.length ? `${pics.length}/${MAX_PICS} fotos · ${kb(used)} de 9 MB` : '';
    };
    const fieldRow = (n = '', v = '') => {
      const row = document.createElement('div');
      row.className = 'frow';
      row.innerHTML = `<input class="in" maxlength="256" placeholder="📅 Cuándo" value="${esc(n)}"><input class="in" maxlength="1024" placeholder="Sábado a las 20:00" value="${esc(v)}"><button type="button" class="btn sm" aria-label="Quitar">✕</button>`;
      row.querySelector('button').onclick = () => { row.remove(); draw(); };
      $$('input', row).forEach((i) => { i.oninput = draw; });
      $('#afl', el).append(row);
    };
    const fields = () => $$('#afl .frow', el).map((r) => { const [a, b] = $$('input', r); return { name: a.value, value: b.value }; }).filter((f) => f.name.trim() || f.value.trim());
    const reacts = () => $('#arx', el).value.split(/\s+/).filter(Boolean).slice(0, 5);
    const body = () => ({
      channelId: $('#ac', el).value, title: $('#at', el).value, text: $('#ax', el).value, color,
      mention: $('#amen', el).value, roleId: $('#arole', el).value, image: $('#aimg', el).value.trim(),
      thumb: $('#athumb', el).checked, author: $('#aauth', el).checked, fields: fields(),
      button: { label: $('#abl', el).value, url: $('#abu', el).value.trim() }, reactions: reacts(),
      images: pics.map(({ id, type, data }) => ({ id, type, data })),
    });
    // Texto con [foto N] → trozos de texto y fotos, en orden
    const pieces = (text) => text.split(/(\[foto \d{1,2}\])/).map((part) => {
      const m = part.match(/^\[foto (\d{1,2})\]$/);
      const p = m && pics.find((x) => x.id === Number(m[1]));
      if (p) return `<img class="dc-img" src="${p.url}" alt="">`;
      return part.trim() ? `<div class="dc-desc">${dcmd(part.trim())}</div>` : '';
    }).join('') + pics.filter((p) => !text.includes(`[foto ${p.id}]`)).map((p) => `<img class="dc-img" src="${p.url}" alt="">`).join('');
    const draw = () => {
      const b = body();
      $('#arolew', el).hidden = b.mention !== 'role';
      $$('.sw', el).forEach((s) => s.classList.toggle('on', s.dataset.col === color));
      const role = d.roles.find((r) => r.id === b.roleId);
      const ping = b.mention === 'everyone' ? '@everyone' : b.mention === 'here' ? '@here' : b.mention === 'role' && role ? `@${role.name}` : '';
      const img = /^https:\/\//.test(b.image) ? `<img class="dc-img" src="${esc(b.image)}" alt="" onerror="this.style.display='none'">` : '';
      $('#aprev', el).innerHTML = `
        <div class="dc-msg">${g.icon || state.me.bot.avatar ? `<img class="dc-av" src="${esc(state.me.bot.avatar || g.icon)}" alt="">` : '<span class="dc-av"></span>'}
        <div class="dc-body"><div class="dc-head"><b>${esc(state.me.bot.name || 'Bot')}</b><span class="dc-tag">APP</span><small>hoy a las ${new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}</small></div>
        ${ping ? `<div class="dc-ping"><span>${esc(ping)}</span></div>` : ''}
        <div class="dc-embed" style="border-color:${esc(color)}"><div class="dc-main">
          ${b.author ? `<div class="dc-author">${g.icon ? `<img src="${esc(g.icon)}" alt="">` : ''}${esc(g.name)}</div>` : ''}
          ${b.title ? `<div class="dc-title">${dcmd(b.title)}</div>` : ''}
          ${pieces(b.text)}
          ${b.fields.length ? `<div class="dc-fields">${b.fields.map((f) => `<div><b>${dcmd(f.name)}</b><span>${dcmd(f.value)}</span></div>`).join('')}</div>` : ''}
          ${img}
          <div class="dc-foot">Publicado por ${esc(state.me.user.name)} · hoy</div></div>
          ${b.thumb && g.icon ? `<img class="dc-thumb" src="${esc(g.icon)}" alt="">` : ''}</div>
        ${b.button.url || b.button.label ? `<div class="dc-btns"><span class="dc-btn">${esc(b.button.label || 'Abrir')} ↗</span></div>` : ''}
        ${b.reactions.length ? `<div class="dc-reacts">${b.reactions.map((r) => `<span>${esc(r)} <b>1</b></span>`).join('')}</div>` : ''}
        </div></div>`;
    };
    const apply = (k) => {
      const t = TEMPLATES[k];
      pics.forEach((p) => URL.revokeObjectURL(p.url)); pics = []; drawPics();
      color = t.color; $('#acol', el).value = t.color;
      $('#at', el).value = t.title; $('#ax', el).value = t.text;
      $('#afl', el).innerHTML = ''; t.fields.forEach(([n, v]) => fieldRow(n, v));
      $('#arx', el).value = t.reactions; $('#amen', el).value = t.mention; $('#athumb', el).checked = !!t.thumb;
      $$('[data-tpl]', el).forEach((b) => b.classList.toggle('on', b.dataset.tpl === k));
      draw();
    };
    $$('[data-tpl]', el).forEach((b) => { b.onclick = () => apply(b.dataset.tpl); });
    $$('.sw', el).forEach((s) => { s.onclick = () => { color = s.dataset.col; $('#acol', el).value = color; draw(); }; });
    $('#acol', el).oninput = (e) => { color = e.target.value; draw(); };
    $('#afadd', el).onclick = () => { if ($$('#afl .frow', el).length < 6) fieldRow(); };
    const ta = $('#ax', el);
    ta.addEventListener('paste', (e) => {
      const files = [...(e.clipboardData?.items ?? [])].filter((i) => i.kind === 'file' && i.type.startsWith('image/')).map((i) => i.getAsFile()).filter(Boolean);
      if (files.length) { e.preventDefault(); addPics(files); }
    });
    ta.addEventListener('dragover', (e) => { if ([...(e.dataTransfer?.types ?? [])].includes('Files')) { e.preventDefault(); ta.classList.add('drop'); } });
    ta.addEventListener('dragleave', () => ta.classList.remove('drop'));
    ta.addEventListener('drop', (e) => {
      const files = [...(e.dataTransfer?.files ?? [])].filter((f) => f.type.startsWith('image/'));
      ta.classList.remove('drop');
      if (files.length) { e.preventDefault(); ta.focus(); addPics(files); }
    });
    $('#afile', el).onchange = (e) => { addPics([...e.target.files]); e.target.value = ''; };
    $$('input, textarea, select', el).forEach((i) => { i.addEventListener('input', draw); i.addEventListener('change', draw); });
    apply('blanco');

    $('#as', el).onclick = async () => {
      const b = body();
      if (b.mention === 'everyone' || b.mention === 'here') {
        if (!(await confirmBox('¿Avisar a todos?', `Se mencionará a **@${b.mention}**.`, 'Publicar', false))) return;
      }
      act('announce', b).then(() => apply('blanco'), () => {});
    };
  },

  categorias(el, d) {
    el.innerHTML = `<section class="card"><h2>🔒 Categorías privadas (#crear-calls)</h2>${d.zones.length ? `<div class="list">${d.zones.map((z) => `<div class="li">${av(z.owner)}<div class="grow"><b>${esc(z.name)}</b><small>De ${esc(z.owner.name)} · ${z.guests} con acceso · ${z.readers} lectores</small></div><button class="btn danger sm" data-z="${z.id}">Cerrar y borrar</button></div>`).join('')}</div>` : '<div class="empty">No hay ninguna abierta.</div>'}</section>`;
    $$('[data-z]', el).forEach((b) => { b.onclick = async () => { if (await confirmBox('Cerrar categoría', 'Se borran sus canales y sus roles.')) act('zoneClose', { zoneId: b.dataset.z }).then(reload, () => {}); }; });
  },

  copias(el, d) {
    el.innerHTML = `<div class="grid g-home"><section class="card"><h2>💾 Copias de seguridad</h2><p class="sub">El bot hace una copia al día en el canal de copias. Última: ${d.lastBackupAt ? ago(d.lastBackupAt) : 'ninguna'}.</p>
      <div class="btns"><a class="btn main" href="/api/admin/backup">⬇️ Descargar copia ahora</a><button class="btn" id="bs">Mandar copia al canal</button></div></section>
      <section class="card"><h2>♻️ Restaurar</h2><p class="sub">Sube un archivo de copia. Se sustituyen los puntos, partidas y ajustes por los de la copia (antes se guarda una copia de lo actual).</p>
      <input class="in" type="file" id="rf" accept=".json,application/json"><div class="btns" style="margin-top:12px"><button class="btn danger" id="rr">Restaurar</button></div></section></div>`;
    $('#bs', el).onclick = () => act('backupSend').then(reload, () => {});
    $('#rr', el).onclick = async () => {
      const file = $('#rf', el).files[0];
      if (!file) return toast('Elige un archivo primero.', true);
      let data;
      try { data = JSON.parse(await file.text()); } catch { return toast('❌ Ese archivo no es una copia válida.', true); }
      const games = Object.keys(data.games ?? {}).length;
      if (await confirmBox('Restaurar copia', `La copia tiene **${games} partidas**. Se sustituirá todo lo actual.`)) act('restore', { data }).then(reload, () => {});
    };
  },
};

// ------------------------------------------------------------ Rutas

function showError(e) {
  if (e.status === 401) return loginView(state.pub);
  $('#main').innerHTML = `<div class="empty">❌ ${esc(e.message)}</div>`;
}

async function route() {
  const [, page, arg] = location.hash.replace(/^#\/?/, '/').split('/');
  window.scrollTo(0, 0);
  renderNav(page || '');
  if (page === 'perfil' && arg === state.me.user.id) renderNav('perfil');
  try {
    if (!page) return await homeView();
    if (page === 'tabla') return await tableView();
    if (page === 'fichas') return await tableView('fichas');
    if (page === 'partidas') return await gamesView();
    if (page === 'temporadas') return await seasonsView();
    if (page === 'torneos') return await tournamentsView();
    if (page === 'perfil') return await profileView(arg || state.me.user.id);
    if (page === 'admin' && state.me.isAdmin) return await adminView();
    location.hash = '#/';
  } catch (e) {
    showError(e);
  }
}

(async () => {
  const captura = new URLSearchParams(location.search).get('captura');
  if (captura) return captureView(captura).catch((e) => { document.body.dataset.listo = 'error'; showError(e); });
  state.pub = await get('/api/public').catch(() => null);
  try {
    state.me = await get('/api/me');
  } catch (e) {
    return e.status === 401 ? loginView(state.pub) : showError(e);
  }
  if (!state.me.inServer) return notMemberView();
  window.addEventListener('hashchange', route);
  route();
})();
