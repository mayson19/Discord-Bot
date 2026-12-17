// Plantillas HTML de la web. Todo el texto que viene de Discord pasa por esc() para evitar inyecciones.
const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Estilo inspirado en el logo: negro, plata y corona, con mayúsculas clásicas.
const CSS = `
:root{--bg:#0a0a0b;--panel:#121214;--panel2:#18181b;--line:#26262b;--text:#f4f4f5;--muted:#9c9ca3;--silver:#d4d4d8;--accent:#e4e4e7;
--ok:#4ade80;--bad:#f87171;--gold:#e8c66a;--silv:#c9cdd3;--bronze:#c88a5a;--serif:"Cinzel","Trajan Pro",Georgia,"Times New Roman",serif}
*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:var(--bg);color:var(--text);line-height:1.5;
background-image:radial-gradient(ellipse at top,#1b1b1f 0,transparent 60%)}
header{border-bottom:1px solid var(--line);background:rgba(10,10,11,.85);backdrop-filter:blur(8px);position:sticky;top:0;z-index:5}
.bar{max-width:900px;margin:0 auto;padding:12px 16px;display:flex;align-items:center;gap:14px;flex-wrap:wrap}
.brand{display:flex;align-items:center;gap:12px;flex:1;text-decoration:none;color:var(--text)}
.brand img,.brand .logo{width:44px;height:44px;border-radius:12px;border:1px solid #3a3a40;background:#000;display:grid;place-items:center}
.brand b{font-family:var(--serif);font-size:20px;letter-spacing:.12em;text-transform:uppercase}
nav a{color:var(--muted);text-decoration:none;font-size:14px;margin-left:16px}nav a:hover{color:var(--text)}
main{max-width:900px;margin:28px auto;padding:0 16px}
section{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:22px;margin-bottom:22px}
h2,h3{font-family:var(--serif);letter-spacing:.08em;text-transform:uppercase;font-weight:700}
h2{margin:0 0 16px;font-size:16px;color:var(--silver)}h3{font-size:13px;color:var(--muted);margin:20px 0 6px}
.hero{text-align:center;margin:8px 0 26px}.hero h1{font-family:var(--serif);font-size:34px;letter-spacing:.16em;text-transform:uppercase;margin:6px 0 0}
.hero p{color:var(--muted);margin:4px 0 0;letter-spacing:.2em;text-transform:uppercase;font-size:12px}
.crown{width:34px;height:34px;color:var(--silver)}
.podium{display:grid;grid-template-columns:1fr 1.15fr 1fr;gap:14px;align-items:end;margin-bottom:22px}
.pod{background:var(--panel2);border:1px solid var(--line);border-radius:14px;padding:18px 10px;text-align:center;position:relative}
.pod img{width:64px;height:64px;border-radius:50%;border:2px solid var(--c);display:block;margin:6px auto 10px;background:#000}
.pod .name{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.pod .pts{font-size:22px;font-weight:800;font-variant-numeric:tabular-nums}
.pod .place{font-family:var(--serif);color:var(--c);font-size:13px;letter-spacing:.15em}
.pod.p1{--c:var(--gold);padding-top:26px;box-shadow:0 0 0 1px rgba(232,198,106,.25),0 10px 40px -10px rgba(232,198,106,.25)}.pod.p2{--c:var(--silv)}.pod.p3{--c:var(--bronze)}
.pod .crown{color:var(--gold);position:absolute;top:-18px;left:50%;transform:translateX(-50%)}
table{width:100%;border-collapse:collapse}th,td{padding:10px;text-align:left}th{color:var(--muted);font-size:12px;font-weight:600;letter-spacing:.1em;text-transform:uppercase}
tbody tr{border-top:1px solid var(--line)}tbody tr:hover{background:#151518}.num{text-align:right;font-variant-numeric:tabular-nums}
.player{display:flex;align-items:center;gap:10px}.player img{width:32px;height:32px;border-radius:50%;background:#000}
.pos{width:52px;font-family:var(--serif);font-weight:700;color:var(--muted)}.pos-1{color:var(--gold)}.pos-2{color:var(--silv)}.pos-3{color:var(--bronze)}
.pos-val{color:var(--ok)}.neg-val{color:var(--bad)}.muted{color:var(--muted)}.empty{color:var(--muted);text-align:center;padding:24px}
.game{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:12px 0;border-top:1px solid var(--line);flex-wrap:wrap}.game:first-of-type{border-top:0}
.score{font-weight:800;white-space:nowrap;background:var(--panel2);border:1px solid var(--line);border-radius:8px;padding:4px 12px;font-variant-numeric:tabular-nums}.win{color:var(--text);font-weight:600}.lose{color:var(--muted)}
form.inline{display:inline}label{display:block;margin:6px 0}
.roles{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:6px 12px;margin:8px 0 16px}
.roles label{display:flex;align-items:center;gap:8px;margin:0}.dot{width:10px;height:10px;border-radius:50%;display:inline-block}
.grid3{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}@media(max-width:600px){.grid3{grid-template-columns:1fr}.podium{gap:8px}.pod img{width:48px;height:48px}.hero h1{font-size:26px}}
input[type=number],input[type=text]{width:100%;padding:9px;border-radius:8px;border:1px solid var(--line);background:#0b0b0d;color:var(--text)}
input:focus{outline:2px solid #52525b;outline-offset:1px}input[type=checkbox]{accent-color:#e4e4e7}
button,.btn{background:var(--accent);color:#0a0a0b;border:0;border-radius:8px;padding:9px 18px;font-weight:700;cursor:pointer;text-decoration:none;display:inline-block}
button:hover,.btn:hover{background:#fff}button.danger{background:transparent;color:var(--bad);border:1px solid #5b2626}button.danger:hover{background:#2a1212}
button.small{padding:5px 12px;font-size:13px}
.flash{background:#10241a;border:1px solid #1f5135;padding:10px 14px;border-radius:10px;margin-bottom:18px}.flash.error{background:#2a1212;border-color:#5b2626}
.hint{color:var(--muted);font-size:14px;margin:0 0 8px}
`;

const CROWN = `<svg class="crown" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M2.5 7.5l5 4 4.5-7 4.5 7 5-4-2 11h-15z"/><rect x="4.5" y="19.5" width="15" height="2" rx="1"/></svg>`;

const guildIcon = (guild) => guild?.iconURL?.({ size: 128 }) ?? null;

function layout({ title, guild, user, body }) {
  const icon = guildIcon(guild);
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>${icon ? `<link rel="icon" href="${esc(icon)}">` : ''}
<link rel="preconnect" href="https://fonts.gstatic.com"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cinzel:wght@600;700&display=swap">
<style>${CSS}</style></head><body>
<header><div class="bar"><a class="brand" href="/">${icon ? `<img src="${esc(icon)}" alt="">` : `<span class="logo">${CROWN}</span>`}<b>${esc(guild?.name ?? 'Ranking')}</b></a>
<nav><a href="/">Ranking</a><a href="/admin">Panel admin</a>${user ? `<a href="/logout">Salir (${esc(user.name)})</a>` : ''}</nav></div></header>
<main>${body}</main></body></html>`;
}

const signed = (n) => `<span class="${n >= 0 ? 'pos-val' : 'neg-val'}">${n >= 0 ? '+' : ''}${n}</span>`;

function rankingPage({ guild, user, ranking, games, names }) {
  const podium = ranking.length >= 3
    ? `<div class="podium">${[1, 0, 2].map((i) => {
        const [id, pts] = ranking[i];
        return `<div class="pod p${i + 1}">${i === 0 ? CROWN : ''}<div class="place">${['I', 'II', 'III'][i]}</div>
          <img src="${esc(names[id].avatar)}" alt=""><div class="name">${esc(names[id].name)}</div><div class="pts">${pts}</div></div>`;
      }).join('')}</div>`
    : '';

  const rows = ranking.length
    ? ranking.map(([id, pts], i) => `<tr><td class="pos pos-${i + 1}">#${i + 1}</td>
        <td><div class="player"><img src="${esc(names[id].avatar)}" alt=""><span>${esc(names[id].name)}</span></div></td>
        <td class="num"><b>${pts}</b></td></tr>`).join('')
    : '<tr><td colspan="3" class="empty">Todavía no se ha jugado ninguna partida.</td></tr>';

  const team = (ids, won) => `<span class="${won ? 'win' : 'lose'}">${won ? '👑 ' : ''}${ids.map((id) => esc(names[id]?.name ?? id)).join(', ')}</span>`;
  const gameList = games.length
    ? games.map((g) => {
        const [r1, r2] = g.result;
        return `<div class="game"><div><span class="muted">#${g.id} · ${g.format}s</span><br>${team(g.teams[0], r1 > r2)} <span class="muted">vs</span> ${team(g.teams[1], r2 > r1)}</div>
          <div class="score">${r1} - ${r2}</div></div>`;
      }).join('')
    : '<p class="empty">Sin partidas todavía.</p>';

  return layout({
    title: `Ranking · ${guild?.name ?? ''}`, guild, user,
    body: `<div class="hero">${CROWN}<h1>${esc(guild?.name ?? 'Ranking')}</h1><p>Clasificación oficial</p></div>
${podium}<section><h2>Clasificación</h2><table><thead><tr><th>Pos.</th><th>Jugador</th><th class="num">Puntos</th></tr></thead><tbody>${rows}</tbody></table></section>
<section><h2>Últimas partidas</h2>${gameList}</section>`,
  });
}

function messagePage({ guild, user, title, message, action }) {
  return layout({ title, guild, user, body: `<section><h2>${esc(title)}</h2><p>${message}</p>${action ?? ''}</section>` });
}

function adminPage({ guild, user, config, roles, ranking, names, flash }) {
  const roleBoxes = (field) => roles.length
    ? `<div class="roles">${roles.map((r) => `<label><input type="checkbox" name="${field}" value="${r.id}" ${config[field].includes(r.id) ? 'checked' : ''}>
        <span class="dot" style="background:${r.color ? `#${r.color.toString(16).padStart(6, '0')}` : '#99aab5'}"></span>${esc(r.name)}</label>`).join('')}</div>`
    : '<p class="muted">El servidor no tiene roles.</p>';

  const playerRows = ranking.length
    ? ranking.map(([id, pts]) => `<tr><td><div class="player"><img src="${esc(names[id].avatar)}" alt=""><span>${esc(names[id].name)}</span></div></td>
        <td class="num"><form class="inline" method="post" action="/admin/points"><input type="hidden" name="userId" value="${esc(id)}">
          <input type="number" name="points" value="${pts}" step="1" style="width:110px"> <button class="small">Guardar</button></form></td>
        <td class="num"><form class="inline" method="post" action="/admin/remove" onsubmit="return confirm('¿Quitar a este jugador del ranking?')">
          <input type="hidden" name="userId" value="${esc(id)}"><button class="small danger">Quitar</button></form></td></tr>`).join('')
    : '<tr><td colspan="3" class="empty">No hay jugadores con puntos.</td></tr>';

  return layout({
    title: 'Panel admin', guild, user,
    body: `${flash ? `<div class="flash ${flash.error ? 'error' : ''}">${esc(flash.text)}</div>` : ''}
<section><h2>⚙️ Configuración</h2><form method="post" action="/admin/config">
  <h3>Roles que pueden crear partidas (/game)</h3>
  <p class="hint">Si no marcas ninguno, puede crear partidas todo el mundo. Los admins (Gestionar servidor) siempre pueden.</p>
  ${roleBoxes('playerRoles')}
  <h3>Roles que pueden gestionar partidas</h3>
  <p class="hint">Pueden poner el resultado, cancelar y crear revanchas de cualquier partida (además de quien la creó y los admins).</p>
  ${roleBoxes('managerRoles')}
  <h3>Puntos</h3>
  <div class="grid3">
    <label>Por ganar<input type="number" name="winPoints" min="0" max="1000000" value="${config.winPoints}" required></label>
    <label>Por perder (se restan)<input type="number" name="lossPoints" min="0" max="1000000" value="${config.lossPoints}" required></label>
    <label>Por cada ronda de diferencia<input type="number" name="roundPoints" min="0" max="1000000" value="${config.roundPoints}" required></label>
  </div>
  <p class="hint">Ganador: +${config.winPoints} + ${config.roundPoints} × diferencia · Perdedor: −${config.lossPoints} − ${config.roundPoints} × diferencia</p>
  <button>Guardar configuración</button>
</form></section>
<section><h2>👥 Puntos de los jugadores</h2><table><thead><tr><th>Jugador</th><th class="num">Puntos</th><th></th></tr></thead><tbody>${playerRows}</tbody></table></section>
<section><h2>⚠️ Zona peligrosa</h2><p class="hint">Pone a cero el ranking de todo el servidor. No se puede deshacer.</p>
<form method="post" action="/admin/reset" onsubmit="return confirm('¿Seguro que quieres borrar TODOS los puntos?')"><button class="danger">Reiniciar ranking</button></form></section>`,
  });
}

module.exports = { esc, rankingPage, adminPage, messagePage };
