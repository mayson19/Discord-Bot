// Plantillas HTML de la web. Todo el texto que viene de Discord pasa por esc() para evitar inyecciones.
const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const CSS = `
:root{--bg:#1e1f22;--panel:#2b2d31;--row:#313338;--text:#f2f3f5;--muted:#b5bac1;--accent:#5865f2;--ok:#57f287;--bad:#ed4245;--gold:#fee75c}
*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:var(--bg);color:var(--text);line-height:1.5}
header{background:var(--panel);padding:14px 24px;display:flex;align-items:center;gap:16px;flex-wrap:wrap}
header h1{font-size:20px;margin:0;flex:1}header a{color:var(--muted);text-decoration:none}header a:hover{color:var(--text)}
main{max-width:860px;margin:24px auto;padding:0 16px}
section{background:var(--panel);border-radius:10px;padding:20px;margin-bottom:20px}
h2{margin:0 0 14px;font-size:18px}
table{width:100%;border-collapse:collapse}th,td{padding:9px 10px;text-align:left}th{color:var(--muted);font-size:13px;font-weight:600}
tbody tr{border-top:1px solid #3f4147}.num{text-align:right;font-variant-numeric:tabular-nums}
.player{display:flex;align-items:center;gap:10px}.player img{width:32px;height:32px;border-radius:50%}
.pos{width:48px;font-weight:700}.pos-1{color:var(--gold)}.pos-2{color:#c0c0c0}.pos-3{color:#cd7f32}
.pos-val{color:var(--ok)}.neg-val{color:var(--bad)}.muted{color:var(--muted)}.empty{color:var(--muted);text-align:center;padding:24px}
.game{display:flex;justify-content:space-between;gap:12px;padding:10px 0;border-top:1px solid #3f4147;flex-wrap:wrap}.game:first-of-type{border-top:0}
.score{font-weight:700;white-space:nowrap}.win{color:var(--ok)}
form.inline{display:inline}label{display:block;margin:6px 0}
.roles{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:4px 12px;margin:8px 0 16px}
.roles label{display:flex;align-items:center;gap:6px;margin:0}.dot{width:10px;height:10px;border-radius:50%;display:inline-block}
.grid3{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}@media(max-width:600px){.grid3{grid-template-columns:1fr}}
input[type=number],input[type=text]{width:100%;padding:8px;border-radius:6px;border:1px solid #1e1f22;background:#1e1f22;color:var(--text)}
button,.btn{background:var(--accent);color:#fff;border:0;border-radius:6px;padding:8px 16px;font-weight:600;cursor:pointer;text-decoration:none;display:inline-block}
button.danger{background:var(--bad)}button.small{padding:4px 10px;font-size:13px}
.flash{background:#248046;padding:10px 14px;border-radius:8px;margin-bottom:16px}.flash.error{background:var(--bad)}
.hint{color:var(--muted);font-size:14px;margin:0 0 8px}
`;

function layout({ title, guild, user, body }) {
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><style>${CSS}</style></head><body>
<header><h1>🏆 ${esc(guild?.name ?? 'Ranking')}</h1><a href="/">Ranking</a>
${user ? `<a href="/admin">Panel admin</a><a href="/logout">Salir (${esc(user.name)})</a>` : '<a href="/admin">Panel admin</a>'}</header>
<main>${body}</main></body></html>`;
}

const signed = (n) => `<span class="${n >= 0 ? 'pos-val' : 'neg-val'}">${n >= 0 ? '+' : ''}${n}</span>`;

function rankingPage({ guild, user, ranking, games, names }) {
  const rows = ranking.length
    ? ranking.map(([id, pts], i) => `<tr><td class="pos pos-${i + 1}">#${i + 1}</td>
        <td><div class="player"><img src="${esc(names[id].avatar)}" alt=""><span>${esc(names[id].name)}</span></div></td>
        <td class="num"><b>${pts}</b></td></tr>`).join('')
    : '<tr><td colspan="3" class="empty">Todavía no se ha jugado ninguna partida.</td></tr>';

  const team = (ids, won) => `<span class="${won ? 'win' : ''}">${ids.map((id) => esc(names[id]?.name ?? id)).join(', ')}</span>`;
  const gameList = games.length
    ? games.map((g) => {
        const [r1, r2] = g.result;
        return `<div class="game"><div><span class="muted">#${g.id} · ${g.format}s</span><br>${team(g.teams[0], r1 > r2)} <span class="muted">vs</span> ${team(g.teams[1], r2 > r1)}</div>
          <div class="score">${r1} - ${r2}</div></div>`;
      }).join('')
    : '<p class="empty">Sin partidas todavía.</p>';

  return layout({
    title: `Ranking · ${guild?.name ?? ''}`, guild, user,
    body: `<section><h2>Clasificación</h2><table><thead><tr><th>Pos.</th><th>Jugador</th><th class="num">Puntos</th></tr></thead><tbody>${rows}</tbody></table></section>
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
