const {
  SlashCommandBuilder, InteractionContextType, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle,
  StringSelectMenuBuilder, RoleSelectMenuBuilder, UserSelectMenuBuilder, ChannelSelectMenuBuilder, ModalBuilder, TextInputBuilder,
  TextInputStyle, MessageFlags, ChannelType, AttachmentBuilder,
} = require('discord.js');
const db = require('../../db');
const { canOpenSettings, isAdmin, isCrown } = require('../../permissions');
const { setResult, voidGame, parseResult } = require('../../games');
const { syncTop3, top3Problem } = require('../../top3');
const { log } = require('../../log');
const { sendBackup } = require('../../backup');
const { ensureStaffChannels } = require('../../staffChannels');

// Panel de administración privado (solo lo ve quien lo abre). Todo va en un único mensaje que se
// actualiza al navegar. Los customId tienen la forma "settings:acción:dato".

const COLOR = 0xd4d4d8;
const GOLD = 0xe8c66a;
const RED = 0xf87171;
const fmt = (n) => n.toLocaleString('es-ES');
const signed = (n) => (n >= 0 ? `+${fmt(n)}` : `−${fmt(-n)}`);
const roleList = (ids) => (ids.length ? ids.map((id) => `<@&${id}>`).join(' ') : '*Ninguno*');

const SECTIONS = [
  { value: 'inicio', label: 'Inicio', emoji: '🏠', description: 'Resumen de la configuración' },
  { value: 'roles', label: 'Roles y permisos', emoji: '🛡️', description: 'Staff, quién crea y quién gestiona partidas' },
  { value: 'top3', label: 'Rol TOP 3', emoji: '🏆', description: 'Rol automático para los tres primeros' },
  { value: 'puntos', label: 'Puntos', emoji: '🎯', description: 'Puntos por ganar/perder y reiniciar ranking' },
  { value: 'jugadores', label: 'Jugadores', emoji: '👥', description: 'Cambiar puntos o quitar a alguien de la tabla' },
  { value: 'partidas', label: 'Partidas', emoji: '🎮', description: 'Corregir o anular resultados recientes' },
  { value: 'canales', label: 'Registro y copias', emoji: '📋', description: 'Canales privados del staff y copias de seguridad' },
  { value: 'extras', label: 'Extras', emoji: '✨', description: 'Temporadas, MVP, apuestas y bienvenidas' },
];

function navRow(current) {
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId('settings:nav')
      .setPlaceholder('Elige una sección…')
      .addOptions(SECTIONS.map((s) => ({ ...s, default: s.value === current }))),
  );
}

const button = (id, label, style = ButtonStyle.Secondary, emoji) => {
  const b = new ButtonBuilder().setCustomId(`settings:${id}`).setLabel(label).setStyle(style);
  return emoji ? b.setEmoji(emoji) : b;
};
const backButton = (section) => button(`nav-to:${section}`, 'Volver', ButtonStyle.Secondary, '⬅️');

function baseEmbed(title, color = COLOR) {
  return new EmbedBuilder().setColor(color).setTitle(title).setFooter({ text: 'Panel de administración · solo tú ves este mensaje' });
}

// ---------------------------------------------------------------- Vistas

function homeView(guild, member) {
  const c = db.getConfig(guild.id);
  const crown = isCrown(member, guild.id);
  const embed = baseEmbed('⚙️ Panel de administración')
    .setDescription(`Configuración del bot en **${guild.name}**.\nUsa el menú de abajo para cambiar cada apartado.`)
    .setThumbnail(guild.iconURL({ size: 128 }))
    .addFields(
      { name: '🛡️ Staff', value: roleList(c.staffRoles), inline: true },
      { name: '🎮 Crean partidas', value: c.playerRoles.length ? roleList(c.playerRoles) : '*Todo el mundo*', inline: true },
      { name: '📝 Gestionan partidas', value: roleList(c.managerRoles), inline: true },
      { name: '🏆 Rol TOP 3', value: c.top3Role ? `<@&${c.top3Role}>` : '*Sin configurar*', inline: true },
      { name: '🎯 Puntos', value: `Ganar **+${fmt(c.winPoints)}** · Perder **−${fmt(c.lossPoints)}**\nPor ronda **±${fmt(c.roundPoints)}**`, inline: true },
      { name: '📊 Datos', value: `${db.getRanking(guild.id).length} jugadores · ${db.countGames(guild.id)} partidas`, inline: true },
      { name: '👑 Corona', value: `${c.crownRole ? `<@&${c.crownRole}>` : '*Solo el dueño del servidor*'}\n*Los únicos que pueden cambiar puntos, corregir o anular resultados, reiniciar el ranking y restaurar copias.*${crown ? '' : '\n🔒 Solo la corona puede cambiar este rol.'}` },
    );
  return { embeds: [embed], components: [navRow('inicio'), roleSelect('crownRole', '👑 Rol de la corona…', guild, 1, !crown)] };
}

function roleSelect(field, placeholder, guild, max = 25, disabled = false) {
  const value = db.getConfig(guild.id)[field];
  const selected = (Array.isArray(value) ? value : value ? [value] : []).filter((id) => guild.roles.cache.has(id));
  const menu = new RoleSelectMenuBuilder()
    .setCustomId(`settings:role:${field}`)
    .setPlaceholder(placeholder)
    .setMinValues(0)
    .setMaxValues(max)
    .setDisabled(disabled);
  if (selected.length) menu.setDefaultRoles(...selected);
  return new ActionRowBuilder().addComponents(menu);
}

function rolesView(guild, member) {
  const c = db.getConfig(guild.id);
  const admin = isAdmin(member);
  const embed = baseEmbed('🛡️ Roles y permisos')
    .setDescription('Elige los roles en cada menú. Para quitar todos, ábrelo y desmárcalos.\nLos admins (**Gestionar servidor**) siempre pueden hacer todo.')
    .addFields(
      { name: '1️⃣ Staff · pueden abrir /settings', value: roleList(c.staffRoles) + (admin ? '' : '\n*Solo un admin puede cambiar esto*') },
      { name: '2️⃣ Pueden crear partidas con /game', value: c.playerRoles.length ? roleList(c.playerRoles) : '*Todo el mundo* (no hay ninguno marcado)' },
      { name: '3️⃣ Pueden gestionar cualquier partida', value: `${roleList(c.managerRoles)}\n*Poner resultados, cancelar y revanchas (además de quien la creó)*` },
      { name: '4️⃣ Jefes', value: `${roleList(c.callRoles ?? [])}\n*Crean categorías privadas en #crear-calls y partidas en #crear-partida (además de los admins)*` },
    );
  return {
    embeds: [embed],
    components: [
      navRow('roles'),
      roleSelect('staffRoles', '1️⃣ Roles de staff…', guild, 25, !admin),
      roleSelect('playerRoles', '2️⃣ Roles que pueden crear partidas…', guild),
      roleSelect('managerRoles', '3️⃣ Roles que pueden gestionar partidas…', guild),
      roleSelect('callRoles', '4️⃣ Roles de Jefes…', guild),
    ],
  };
}

function top3View(guild) {
  const c = db.getConfig(guild.id);
  const holders = db.getTop3Holders(guild.id);
  const embed = baseEmbed('🏆 Rol TOP 3', GOLD)
    .setDescription('Los **tres primeros** del ranking reciben este rol automáticamente, y se les quita al bajar del top 3.\n\n*Mi rol tiene que estar por encima de este rol en Ajustes del servidor → Roles.*')
    .addFields(
      { name: 'Rol actual', value: c.top3Role ? `<@&${c.top3Role}>` : '*Sin configurar*', inline: true },
      { name: 'Lo tienen ahora', value: holders.length ? holders.map((id) => `<@${id}>`).join('\n') : '*Nadie*', inline: true },
      { name: 'Estado', value: c.top3Role ? (top3Problem(guild) ? `⚠️ ${top3Problem(guild)}` : '✅ Puedo dar y quitar el rol sin problema') : '⏸️ Desactivado', inline: false },
    );
  const row = new ActionRowBuilder().addComponents(
    button('top3-create', 'Crear rol «TOP 3 🏆»', ButtonStyle.Success, '✨'),
    button('top3-off', 'Desactivar', ButtonStyle.Danger).setDisabled(!c.top3Role),
  );
  return { embeds: [embed], components: [navRow('top3'), roleSelect('top3Role', 'Elegir un rol existente…', guild, 1), row] };
}

function pointsView(guild) {
  const c = db.getConfig(guild.id);
  const ex = (r1, r2) => {
    const d = Math.abs(r1 - r2);
    return `**${r1}-${r2}** → ganadores **+${fmt(c.winPoints + c.roundPoints * d)}**, perdedores **−${fmt(c.lossPoints + c.roundPoints * d)}**`;
  };
  const embed = baseEmbed('🎯 Puntos')
    .addFields(
      { name: '✅ Por ganar', value: `+${fmt(c.winPoints)}`, inline: true },
      { name: '❌ Por perder', value: `−${fmt(c.lossPoints)}`, inline: true },
      { name: '➕ Por ronda de diferencia', value: `±${fmt(c.roundPoints)}`, inline: true },
      { name: '🔥 Rachas', value: c.streakBonus > 0 ? `**+${fmt(c.streakBonus)}** extra por victoria a partir de **${c.streakFrom}** victorias seguidas` : '*Desactivadas* (bonus a 0)' },
      { name: 'Ejemplos', value: `${ex(5, 1)}\n${ex(5, 4)}` },
    );
  const row = new ActionRowBuilder().addComponents(
    button('points-edit', 'Editar valores', ButtonStyle.Primary, '✏️'),
    button('reset', 'Reiniciar toda la tabla', ButtonStyle.Danger, '🔄'),
  );
  return { embeds: [embed], components: [navRow('puntos'), row] };
}

function playersView(guild) {
  const ranking = db.getRanking(guild.id);
  const lines = ranking.slice(0, 15).map(([id, pts], i) => `\`#${i + 1}\` <@${id}> — **${fmt(pts)}**`);
  const embed = baseEmbed('👥 Jugadores')
    .setDescription(`Elige un jugador en el primer menú para cambiar sus puntos o quitarlo de la tabla.\nEn el segundo puedes elegir **a varios a la vez** para reiniciar sus puntos y estadísticas.\n\n${lines.join('\n') || '*Todavía no hay nadie en la tabla.*'}${ranking.length > 15 ? `\n*…y ${ranking.length - 15} más*` : ''}`);
  const select = new ActionRowBuilder().addComponents(
    new UserSelectMenuBuilder().setCustomId('settings:player').setPlaceholder('🔎 Buscar jugador…'),
  );
  const multi = new ActionRowBuilder().addComponents(
    new UserSelectMenuBuilder().setCustomId('settings:reset-players').setPlaceholder('🔄 Reiniciar a varios a la vez…').setMinValues(1).setMaxValues(25),
  );
  return { embeds: [embed], components: [navRow('jugadores'), select, multi] };
}

async function playerView(guild, userId) {
  const member = await guild.members.fetch(userId).catch(() => null);
  const user = member?.user ?? (await guild.client.users.fetch(userId).catch(() => null));
  const ranking = db.getRanking(guild.id);
  const pos = ranking.findIndex(([id]) => id === userId);
  const s = db.playerStats(guild.id)[userId] ?? { wins: 0, losses: 0 };
  const total = s.wins + s.losses;
  const embed = baseEmbed(`👤 ${member?.displayName ?? user?.username ?? 'Jugador'}`)
    .setThumbnail((member ?? user)?.displayAvatarURL({ size: 128 }) ?? null)
    .addFields(
      { name: 'Puntos', value: pos >= 0 ? `**${fmt(ranking[pos][1])}**` : '*No está en la tabla*', inline: true },
      { name: 'Puesto', value: pos >= 0 ? `#${pos + 1} de ${ranking.length}` : '—', inline: true },
      { name: 'Récord', value: total ? `${s.wins}V · ${s.losses}D (${Math.round((s.wins / total) * 100)}%)` : 'Sin partidas', inline: true },
    );
  const row = new ActionRowBuilder().addComponents(
    button(`player-points:${userId}`, 'Cambiar puntos', ButtonStyle.Primary, '✏️'),
    button(`player-remove:${userId}`, 'Quitar de la tabla', ButtonStyle.Danger, '🗑️').setDisabled(pos < 0),
    backButton('jugadores'),
  );
  return { embeds: [embed], components: [navRow('jugadores'), row] };
}

const gameLabel = (g) => `#${g.id} · ${g.format}s · ${g.result[0]}-${g.result[1]}${g.status === 'anulada' ? ' (anulada)' : ''}`;

function gamesView(guild) {
  const games = db.recentGames(guild.id, 10);
  const lines = games.map((g) => {
    const when = `<t:${Math.floor((g.finishedAt ?? g.createdAt) / 1000)}:R>`;
    const text = `\`#${g.id}\` ${g.format}s · Team 1 **${g.result[0]} - ${g.result[1]}** Team 2 · ${when}`;
    return g.status === 'anulada' ? `~~${text}~~ *anulada*` : text;
  });
  const embed = baseEmbed('🎮 Últimas partidas')
    .setDescription(games.length ? `Elige una partida para corregir el resultado o anularla.\n\n${lines.join('\n')}` : '*Todavía no hay partidas terminadas.*');
  const components = [navRow('partidas')];
  if (games.length) {
    components.push(new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId('settings:game')
        .setPlaceholder('🔎 Elegir partida…')
        .addOptions(games.map((g) => ({
          label: gameLabel(g),
          value: String(g.id),
          description: new Date(g.finishedAt ?? g.createdAt).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' }),
          emoji: g.status === 'anulada' ? '🚫' : '🎮',
        }))),
    ));
  }
  return { embeds: [embed], components };
}

function gameView(guild, gameId) {
  const g = db.getGame(gameId);
  const team = (i) => g.teams[i].map((id) => {
    const d = g.pointChanges?.[id];
    return `<@${id}>${d !== undefined ? ` · ${signed(d)}` : ''}`;
  }).join('\n');
  const winner = g.result[0] > g.result[1] ? 0 : 1;
  const embed = baseEmbed(`🎮 Partida #${g.id} · ${g.format}s`, g.status === 'anulada' ? RED : COLOR)
    .setDescription(g.status === 'anulada'
      ? `🚫 **Anulada.** No cuenta para el ranking.\nResultado que tenía: ${g.result[0]} - ${g.result[1]}`
      : `Resultado: **Team 1 ${g.result[0]} - ${g.result[1]} Team 2**`)
    .addFields(
      { name: `🔵 Team 1${g.status !== 'anulada' && winner === 0 ? ' 👑' : ''}`, value: team(0), inline: true },
      { name: `🔴 Team 2${g.status !== 'anulada' && winner === 1 ? ' 👑' : ''}`, value: team(1), inline: true },
    );
  const row = new ActionRowBuilder().addComponents(
    button(`game-edit:${g.id}`, g.status === 'anulada' ? 'Restaurar con resultado' : 'Cambiar resultado', ButtonStyle.Primary, '✏️'),
    button(`game-void:${g.id}`, 'Anular partida', ButtonStyle.Danger, '🚫').setDisabled(g.status === 'anulada'),
    backButton('partidas'),
  );
  return { embeds: [embed], components: [navRow('partidas'), row] };
}

function confirmView(title, text, confirmId, cancelSection) {
  const embed = baseEmbed(`⚠️ ${title}`, RED).setDescription(text);
  const row = new ActionRowBuilder().addComponents(
    button(confirmId, 'Sí, confirmar', ButtonStyle.Danger),
    button(`nav-to:${cancelSection}`, 'Cancelar'),
  );
  return { embeds: [embed], components: [row] };
}

function channelsView(guild) {
  const c = db.getConfig(guild.id);
  const last = db.getMeta('lastBackupAt');
  const ch = (id) => (id && guild.channels.cache.has(id) ? `<#${id}>` : '⚠️ *No existe*');
  const embed = baseEmbed('📋 Registro y copias de seguridad')
    .setDescription('Canales privados que solo ven los admins y el staff.')
    .addFields(
      { name: '📋 Registro', value: `${ch(c.logChannel)}
Resultados, cambios de puntos, ajustes y quién los hizo.`, inline: true },
      { name: '💾 Copias', value: `${ch(c.backupChannel)}
Una copia al día de todos los puntos.`, inline: true },
      { name: 'Última copia', value: last ? `<t:${Math.floor(last / 1000)}:R>` : '*Todavía ninguna*' },
      { name: 'Restaurar una copia', value: 'Usa `/restaurar` y adjunta el archivo de la copia (solo admins).' },
    );
  const row = new ActionRowBuilder().addComponents(
    button('backup-now', 'Hacer copia ahora', ButtonStyle.Primary, '💾'),
    button('channels-fix', 'Revisar canales', ButtonStyle.Secondary, '🔧'),
  );
  return { embeds: [embed], components: [navRow('canales'), row] };
}

function extrasView(guild) {
  const c = db.getConfig(guild.id);
  const season = db.getSeason(guild.id);
  const hall = require('../../hall');
  const lastWeekly = db.getWeekly(guild.id).at(-1);
  const onOff = (v) => (v ? '🟢 Activado' : '🔴 Desactivado');
  const members = guild.client.membersIntent;
  const embed = baseEmbed('✨ Extras')
    .addFields(
      { name: `🗓️ Temporada ${season.number}`, value: `Desde <t:${Math.floor(season.startedAt / 1000)}:D>\nCierre automático cada mes: **${onOff(c.seasonsAuto)}**${c.seasonsAuto ? `\nPróximo cierre <t:${Math.floor(hall.seasonEndsAt() / 1000)}:R>` : ''}\n*Al cerrar se guarda el podio, se anuncia en el salón de la fama y la tabla vuelve a 0.*` },
      { name: '⭐ MVP de la partida', value: `Al acabar cada partida votan los jugadores.\nBonus para el MVP: **${c.mvpBonus ? `+${fmt(c.mvpBonus)} puntos` : 'sin bonus'}**`, inline: true },
      { name: '📅 MVP de la semana', value: `Domingos a las 21:00 · rol ${c.weeklyRole ? `<@&${c.weeklyRole}>` : '*se crea solo*'}\nÚltimo: ${lastWeekly ? `<@${lastWeekly.userId}>` : '*todavía nadie*'}`, inline: true },
      { name: '🎰 Apuestas con fichas', value: onOff(c.betsEnabled), inline: true },
      { name: '👋 Bienvenidas con imagen', value: `${onOff(c.welcomeEnabled)} · ${c.welcomeChannel ? `<#${c.welcomeChannel}>` : '*sin canal*'}${members ? '' : '\n⚠️ Para que funcionen, activa **Server Members Intent** en el Developer Portal (Bot → Privileged Gateway Intents) y reinicia el bot.'}` },
      { name: '🏆 Salón de la fama', value: c.hallChannel ? `<#${c.hallChannel}>` : '*Se crea al arrancar*', inline: true },
    );
  return {
    embeds: [embed],
    components: [
      navRow('extras'),
      new ActionRowBuilder().addComponents(
        button('season-auto', c.seasonsAuto ? 'Desactivar cierre mensual' : 'Activar cierre mensual', ButtonStyle.Secondary, '🗓️'),
        button('season-close', 'Cerrar temporada ahora', ButtonStyle.Danger, '🏁'),
        button('mvp-bonus', 'Bonus del MVP', ButtonStyle.Primary, '⭐'),
      ),
      new ActionRowBuilder().addComponents(
        button('weekly-now', 'Elegir MVP semanal ya', ButtonStyle.Secondary, '📅'),
        button('bets-toggle', c.betsEnabled ? 'Desactivar apuestas' : 'Activar apuestas', ButtonStyle.Secondary, '🎰'),
      ),
      new ActionRowBuilder().addComponents(
        button('welcome-toggle', c.welcomeEnabled ? 'Desactivar bienvenidas' : 'Activar bienvenidas', ButtonStyle.Secondary, '👋'),
        button('welcome-test', 'Ver cómo queda', ButtonStyle.Secondary, '🖼️'),
      ),
      new ActionRowBuilder().addComponents(
        new ChannelSelectMenuBuilder().setCustomId('settings:welcome-channel').setPlaceholder('👋 Canal de bienvenidas…')
          .setChannelTypes(ChannelType.GuildText).setMinValues(1).setMaxValues(1),
      ),
    ],
  };
}

function sectionView(section, interaction) {
  const { guild, member } = interaction;
  switch (section) {
    case 'roles': return rolesView(guild, member);
    case 'top3': return top3View(guild);
    case 'puntos': return pointsView(guild);
    case 'jugadores': return playersView(guild);
    case 'partidas': return gamesView(guild);
    case 'canales': return channelsView(guild);
    case 'extras': return extrasView(guild);
    default: return homeView(guild, member);
  }
}

/** Actualiza el panel mostrando, si hay, un aviso arriba (✅ hecho / ⚠️ problema). */
const show = (interaction, view, notice) => interaction.update({ content: notice ?? '', ...view, allowedMentions: { parse: [] } });
const withWarning = (ok, warning) => (warning ? `${ok}\n⚠️ ${warning}` : ok);

// ---------------------------------------------------------------- Formularios

function textInput(id, label, value, placeholder) {
  const input = new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(12);
  if (value !== undefined) input.setValue(String(value));
  if (placeholder) input.setPlaceholder(placeholder);
  return new ActionRowBuilder().addComponents(input);
}

const toInt = (v, min, max) => {
  const n = Number(String(v).trim().replace(/[.\s]/g, ''));
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
};

// ---------------------------------------------------------------- Mensaje fijo de ⚙️-settings

/** Mensaje que se queda en el canal ⚙️-settings: cada botón abre el panel (solo para quien lo pulsa). */
function panelMessage(guild) {
  const embed = new EmbedBuilder()
    .setColor(COLOR)
    .setTitle('⚙️ Panel de administración')
    .setDescription('Pulsa un apartado y se abre el panel **solo para ti** (nadie más lo ve).\nEs lo mismo que `/settings`.')
    .setThumbnail(guild.iconURL({ size: 128 }));
  const open = (s) => new ButtonBuilder().setCustomId(`settings:open:${s.value}`).setLabel(s.label).setEmoji(s.emoji).setStyle(s.value === 'inicio' ? ButtonStyle.Primary : ButtonStyle.Secondary);
  return {
    embeds: [embed],
    components: [
      new ActionRowBuilder().addComponents(SECTIONS.slice(0, 4).map(open)),
      new ActionRowBuilder().addComponents(SECTIONS.slice(4).map(open)),
    ],
  };
}

// ---------------------------------------------------------------- Comando

// Todo lo que cambia puntos: solo la corona
const pendingReset = new Map(); // quién → jugadores elegidos para reiniciar (hasta que confirme)
const CROWN_ONLY = [
  'points', 'points-edit', 'reset', 'reset-confirm', 'reset-players-confirm', 'player-points', 'player-remove', 'player-remove-confirm',
  'game-edit', 'game-void', 'game-void-confirm',
  'season-auto', 'season-close', 'season-close-confirm', 'mvp-bonus', 'weekly-now',
];
async function crownOnly(interaction) {
  const msg = { content: '🔒 Solo la **👑 corona** puede cambiar puntos, corregir o anular resultados y reiniciar el ranking.', flags: MessageFlags.Ephemeral };
  return interaction.replied || interaction.deferred ? interaction.followUp(msg) : interaction.reply(msg);
}

async function denied(interaction) {
  const msg = { content: '❌ Solo el staff puede usar el panel de administración.', flags: MessageFlags.Ephemeral };
  return interaction.replied || interaction.deferred ? interaction.followUp(msg) : interaction.reply(msg);
}

module.exports = {
  panelMessage,
  data: new SlashCommandBuilder()
    .setName('settings')
    .setDescription('Panel de administración del bot (solo staff)')
    .setContexts(InteractionContextType.Guild),

  async execute(interaction) {
    if (!canOpenSettings(interaction.member, interaction.guildId)) return denied(interaction);
    await interaction.reply({ ...homeView(interaction.guild, interaction.member), flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
  },

  async handleSelect(interaction, [action, arg]) {
    if (!canOpenSettings(interaction.member, interaction.guildId)) return denied(interaction);
    const { guild } = interaction;

    if (action === 'nav') return show(interaction, sectionView(interaction.values[0], interaction));

    if (action === 'role') {
      if (arg === 'staffRoles' && !isAdmin(interaction.member)) return denied(interaction);
      if (arg === 'crownRole') {
        if (!isCrown(interaction.member, guild.id)) return crownOnly(interaction);
        const role = interaction.values[0] ?? null;
        db.setConfig(guild.id, { crownRole: role });
        log(guild, { title: '👑 Rol de la corona cambiado', text: role ? `<@&${role}>` : 'Ninguno (solo el dueño del servidor)', user: interaction.member, type: 'warn' });
        return show(interaction, homeView(guild, interaction.member), '✅ Rol de la corona guardado.');
      }
      if (arg === 'top3Role') {
        const old = db.getConfig(guild.id).top3Role;
        const role = interaction.values[0] ?? null;
        db.setConfig(guild.id, { top3Role: role, top3Disabled: !role });
        log(guild, { title: '🏆 Rol TOP 3 cambiado', text: role ? `<@&${role}>` : 'Desactivado', user: interaction.member });
        const warning = role !== old ? await syncTop3(guild, old) : null;
        return show(interaction, top3View(guild), withWarning(role ? '✅ Rol de TOP 3 guardado y repartido.' : '✅ Rol de TOP 3 desactivado.', warning));
      }
      db.setConfig(guild.id, { [arg]: interaction.values });
      const labels = { staffRoles: 'Staff', playerRoles: 'Crean partidas', managerRoles: 'Gestionan partidas', callRoles: 'Jefes' };
      log(guild, { title: `🛡️ Roles cambiados: ${labels[arg]}`, text: roleList(interaction.values), user: interaction.member });
      let warning = null;
      if (arg === 'staffRoles') await ensureStaffChannels(guild).catch(() => { warning = 'No pude actualizar quién ve los canales privados.'; });
      // Quién ve #crear-calls (y el texto de su mensaje) depende de estos roles
      if (arg === 'staffRoles' || arg === 'callRoles') await require('../../panels').ensurePanels(guild).catch(() => { warning = 'No pude actualizar #crear-calls.'; });
      return show(interaction, rolesView(guild, interaction.member), withWarning('✅ Roles guardados.', warning));
    }

    if (action === 'player') return show(interaction, await playerView(guild, interaction.values[0]));
    if (action === 'reset-players') {
      if (!isCrown(interaction.member, guild.id)) return crownOnly(interaction);
      const ids = interaction.values.filter((id) => !interaction.users?.get(id)?.bot);
      pendingReset.set(interaction.user.id, ids);
      return show(interaction, confirmView(
        `Reiniciar a ${ids.length} ${ids.length === 1 ? 'jugador' : 'jugadores'}`,
        `Se pondrán a cero los **puntos** y las **estadísticas** (victorias, derrotas, rachas y últimas partidas) de:\n${ids.map((id) => `<@${id}>`).join(' ')}\n\nAntes guardo una copia en el canal de copias, por si acaso.`,
        'reset-players-confirm', 'jugadores',
      ));
    }
    if (action === 'game') return show(interaction, gameView(guild, interaction.values[0]));
    if (action === 'welcome-channel') {
      db.setConfig(guild.id, { welcomeChannel: interaction.values[0] });
      log(guild, { title: '👋 Canal de bienvenidas cambiado', text: `<#${interaction.values[0]}>`, user: interaction.member });
      return show(interaction, extrasView(guild), '✅ Canal de bienvenidas guardado.');
    }
  },

  async handleButton(interaction, [action, arg]) {
    if (!canOpenSettings(interaction.member, interaction.guildId)) return denied(interaction);
    if (CROWN_ONLY.includes(action) && !isCrown(interaction.member, interaction.guildId)) return crownOnly(interaction);
    const { guild } = interaction;
    const c = db.getConfig(guild.id);

    switch (action) {
      case 'nav-to':
        return show(interaction, sectionView(arg, interaction));
      case 'open': // botones del mensaje fijo de ⚙️-settings
        return interaction.reply({ ...sectionView(arg, interaction), flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });

      // --- TOP 3
      case 'top3-create': {
        const role = await guild.roles.create({ name: 'TOP 3 🏆', color: GOLD, hoist: true, reason: `Creado desde /settings por ${interaction.user.tag}` })
          .catch(() => null);
        if (!role) return show(interaction, top3View(guild), '⚠️ No pude crear el rol. ¿Tengo el permiso **Gestionar roles**?');
        const old = c.top3Role;
        db.setConfig(guild.id, { top3Role: role.id, top3Disabled: false });
        log(guild, { title: '🏆 Rol TOP 3 creado', text: `${role}`, user: interaction.member });
        const warning = await syncTop3(guild, old);
        return show(interaction, top3View(guild), withWarning(`✅ He creado ${role} y se lo he dado al top 3.`, warning));
      }
      case 'top3-off': {
        const old = c.top3Role;
        db.setConfig(guild.id, { top3Role: null, top3Disabled: true });
        log(guild, { title: '🏆 Rol TOP 3 desactivado', user: interaction.member });
        const warning = await syncTop3(guild, old);
        return show(interaction, top3View(guild), withWarning('✅ Rol de TOP 3 desactivado y retirado.', warning));
      }

      // --- Registro y copias
      case 'backup-now': {
        const err = await sendBackup(guild, `Copia manual (por ${interaction.member.displayName})`);
        return show(interaction, channelsView(guild), err ? `⚠️ ${err} Pulsa «Revisar canales».` : '✅ Copia enviada al canal de copias.');
      }
      case 'channels-fix': {
        const ok = await ensureStaffChannels(guild).then(() => true, () => false);
        return show(interaction, channelsView(guild), ok ? '✅ Canales privados revisados (creados si faltaban y con los permisos al día).' : '⚠️ No pude crear los canales. ¿Tengo el permiso **Gestionar canales**?');
      }

      // --- Extras
      case 'season-auto': {
        db.setConfig(guild.id, { seasonsAuto: !c.seasonsAuto });
        if (!c.seasonsAuto) db.updateSeason(guild.id, { month: require('../../hall').monthKey() }); // empieza a contar desde este mes
        log(guild, { title: `🗓️ Cierre mensual de temporada ${c.seasonsAuto ? 'desactivado' : 'activado'}`, user: interaction.member });
        return show(interaction, extrasView(guild), `✅ Cierre automático ${c.seasonsAuto ? 'desactivado' : 'activado'}.`);
      }
      case 'season-close':
        return show(interaction, confirmView(`Cerrar la temporada ${db.getSeason(guild.id).number}`, 'Se guardará el **podio** (top 3), se anunciará en el salón de la fama, el primero se llevará el rol de campeón y **toda la tabla volverá a 0**.\n\nAntes guardo una copia en el canal de copias.', 'season-close-confirm', 'extras'));
      case 'season-close-confirm': {
        await interaction.deferUpdate();
        const res = await require('../../hall').closeSeason(guild, interaction.member.displayName);
        const view = extrasView(guild);
        return interaction.editReply({ content: res ? `✅ Temporada ${res.number} cerrada. Empieza la temporada ${res.number + 1}.` : '✅ La temporada estaba vacía: no había nada que anunciar.', ...view, allowedMentions: { parse: [] } });
      }
      case 'mvp-bonus':
        return interaction.showModal(new ModalBuilder().setCustomId('settings:mvp-bonus').setTitle('Bonus del MVP').addComponents(
          textInput('value', 'Puntos extra para el MVP (0 = sin bonus)', c.mvpBonus),
        ));
      case 'weekly-now': {
        await interaction.deferUpdate();
        const w = await require('../../hall').awardWeekly(guild);
        return interaction.editReply({ content: w ? `✅ MVP de la semana: <@${w.id}> (+${fmt(w.points)}). Anunciado en el salón de la fama.` : '⚠️ Nadie ha ganado puntos en los últimos 7 días.', ...extrasView(guild), allowedMentions: { parse: [] } });
      }
      case 'bets-toggle': {
        db.setConfig(guild.id, { betsEnabled: !c.betsEnabled });
        log(guild, { title: `🎰 Apuestas ${c.betsEnabled ? 'desactivadas' : 'activadas'}`, user: interaction.member });
        return show(interaction, extrasView(guild), `✅ Apuestas ${c.betsEnabled ? 'desactivadas' : 'activadas'}.`);
      }
      case 'welcome-toggle': {
        db.setConfig(guild.id, { welcomeEnabled: !c.welcomeEnabled });
        if (!c.welcomeEnabled && guild.client.membersIntent) await require('../../welcome').ensureWelcomeChannel(guild).catch(() => {});
        log(guild, { title: `👋 Bienvenidas ${c.welcomeEnabled ? 'desactivadas' : 'activadas'}`, user: interaction.member });
        return show(interaction, extrasView(guild), `✅ Bienvenidas ${c.welcomeEnabled ? 'desactivadas' : 'activadas'}.`);
      }
      case 'welcome-test': {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        const { welcomeCard } = require('../../welcome');
        const m = interaction.member;
        const avatar = await fetch(m.displayAvatarURL({ extension: 'png', size: 256, forceStatic: true })).then((r) => (r.ok ? r.arrayBuffer() : null)).then((b) => (b ? Buffer.from(b) : null)).catch(() => null);
        const png = await welcomeCard({ name: m.displayName, avatar, guildName: guild.name, count: guild.memberCount });
        return interaction.editReply({ content: '🖼️ Así se verá la bienvenida (con la foto y el nombre de quien entre):', files: [new AttachmentBuilder(png, { name: 'bienvenida.png' })] });
      }

      // --- Puntos
      case 'points-edit':
        return interaction.showModal(new ModalBuilder().setCustomId('settings:points').setTitle('Editar puntos').addComponents(
          textInput('win', 'Puntos por ganar', c.winPoints),
          textInput('loss', 'Puntos que se restan por perder', c.lossPoints),
          textInput('round', 'Puntos por cada ronda de diferencia', c.roundPoints),
          textInput('streakFrom', 'Racha: victorias seguidas para el bonus', c.streakFrom),
          textInput('streakBonus', 'Racha: puntos extra por victoria (0 = no)', c.streakBonus),
        ));
      case 'reset':
        return show(interaction, confirmView('Reiniciar toda la tabla', 'Se pondrá **toda la tabla a cero**: los **puntos** y las **estadísticas** (victorias, derrotas, rachas y últimas partidas) de **todos** los jugadores.\n\nAntes guardo una copia en el canal de copias, por si acaso.', 'reset-confirm', 'puntos'));
      case 'reset-confirm': {
        await sendBackup(guild, 'Copia antes de reiniciar toda la tabla');
        db.resetAll(guild.id);
        log(guild, { title: '🔄 Tabla reiniciada entera', text: 'Puntos y estadísticas de todos a cero. Hay una copia justo antes en el canal de copias.', user: interaction.member, type: 'danger' });
        const warning = await syncTop3(guild);
        return show(interaction, pointsView(guild), withWarning('✅ Tabla reiniciada: todos a cero.', warning));
      }
      case 'reset-players-confirm': {
        const ids = pendingReset.get(interaction.user.id) ?? [];
        pendingReset.delete(interaction.user.id);
        if (!ids.length) return show(interaction, playersView(guild), '⚠️ No hay nadie elegido. Vuelve a elegirlos.');
        await sendBackup(guild, `Copia antes de reiniciar a ${ids.length} jugador(es)`);
        db.resetPlayers(guild.id, ids);
        log(guild, { title: '🔄 Jugadores reiniciados', text: `Puntos y estadísticas a cero: ${ids.map((id) => `<@${id}>`).join(' ')}`, user: interaction.member, type: 'danger' });
        const warning = await syncTop3(guild);
        return show(interaction, playersView(guild), withWarning(`✅ ${ids.length} ${ids.length === 1 ? 'jugador reiniciado' : 'jugadores reiniciados'}.`, warning));
      }

      // --- Jugadores
      case 'player-points': {
        const current = db.getPoints(guild.id, arg);
        return interaction.showModal(new ModalBuilder().setCustomId(`settings:player-points:${arg}`).setTitle('Cambiar puntos').addComponents(
          textInput('value', 'Puntos nuevos (o +200 / -200 para sumar)', current, 'Ej: 1500, +200 o -200'),
        ));
      }
      case 'player-remove':
        return show(interaction, confirmView('Quitar de la tabla', `Se quitará a <@${arg}> del ranking y perderá sus puntos.\nSi vuelve a jugar, aparecerá otra vez.`, `player-remove-confirm:${arg}`, 'jugadores'));
      case 'player-remove-confirm': {
        log(guild, { title: '🗑️ Jugador quitado de la tabla', text: `<@${arg}> (tenía ${fmt(db.getPoints(guild.id, arg))} pts)`, user: interaction.member, type: 'warn' });
        db.removePlayer(guild.id, arg);
        const warning = await syncTop3(guild);
        return show(interaction, playersView(guild), withWarning(`✅ <@${arg}> quitado de la tabla.`, warning));
      }

      // --- Partidas
      case 'game-edit': {
        const g = db.getGame(arg);
        return interaction.showModal(new ModalBuilder().setCustomId(`settings:game-edit:${arg}`).setTitle(`Resultado partida #${g.id}`).addComponents(
          textInput('team1', 'Rondas ganadas por el Team 1', g.result[0]),
          textInput('team2', 'Rondas ganadas por el Team 2', g.result[1]),
        ));
      }
      case 'game-void':
        return show(interaction, confirmView(`Anular partida #${arg}`, 'Se **devolverán los puntos** que dio esta partida y dejará de contar en las estadísticas.\nPodrás restaurarla después poniendo un resultado.', `game-void-confirm:${arg}`, 'partidas'));
      case 'game-void-confirm': {
        const g = db.getGame(arg);
        if (g.status === 'terminada') {
          voidGame(g);
          log(guild, { title: `🚫 Partida #${arg} anulada`, text: `Tenía ${g.result[0]} - ${g.result[1]}. Puntos devueltos.`, user: interaction.member, type: 'danger' });
        }
        const warning = await syncTop3(guild);
        return show(interaction, gameView(guild, arg), withWarning(`✅ Partida #${arg} anulada y puntos devueltos.`, warning));
      }
    }
  },

  async handleModal(interaction, [action, arg]) {
    if (!canOpenSettings(interaction.member, interaction.guildId)) return denied(interaction);
    if (CROWN_ONLY.includes(action) && !isCrown(interaction.member, interaction.guildId)) return crownOnly(interaction);
    const { guild } = interaction;
    const error = (msg) => interaction.reply({ content: `❌ ${msg}`, flags: MessageFlags.Ephemeral });

    if (action === 'points') {
      const winPoints = toInt(interaction.fields.getTextInputValue('win'), 0, 1_000_000);
      const lossPoints = toInt(interaction.fields.getTextInputValue('loss'), 0, 1_000_000);
      const roundPoints = toInt(interaction.fields.getTextInputValue('round'), 0, 1_000_000);
      const streakFrom = toInt(interaction.fields.getTextInputValue('streakFrom'), 2, 100);
      const streakBonus = toInt(interaction.fields.getTextInputValue('streakBonus'), 0, 1_000_000);
      if (streakFrom === null) return error('Las victorias seguidas para la racha tienen que ser un número entre 2 y 100.');
      if ([winPoints, lossPoints, roundPoints, streakBonus].includes(null)) return error('Los puntos tienen que ser números enteros entre 0 y 1.000.000.');
      db.setConfig(guild.id, { winPoints, lossPoints, roundPoints, streakFrom, streakBonus });
      log(guild, {
        title: '🎯 Valores de puntos cambiados',
        text: `Ganar +${fmt(winPoints)} · Perder −${fmt(lossPoints)} · Ronda ±${fmt(roundPoints)}\nRacha: +${fmt(streakBonus)} desde ${streakFrom} victorias seguidas`,
        user: interaction.member,
      });
      return show(interaction, pointsView(guild), '✅ Puntos guardados. Se aplicarán a las próximas partidas.');
    }

    if (action === 'mvp-bonus') {
      const value = toInt(interaction.fields.getTextInputValue('value'), 0, 1_000_000);
      if (value === null) return error('Escribe un número entre 0 y 1.000.000.');
      db.setConfig(guild.id, { mvpBonus: value });
      log(guild, { title: '⭐ Bonus del MVP cambiado', text: `+${fmt(value)} puntos`, user: interaction.member });
      return show(interaction, extrasView(guild), '✅ Bonus del MVP guardado.');
    }

    if (action === 'player-points') {
      const raw = interaction.fields.getTextInputValue('value').trim();
      const relative = /^[+-]/.test(raw);
      const n = toInt(raw.replace(/^\+/, ''), -1_000_000_000, 1_000_000_000);
      if (n === null) return error('Escribe un número, por ejemplo 1500, +200 o -200.');
      const value = relative ? db.getPoints(guild.id, arg) + n : n;
      const before = db.getPoints(guild.id, arg);
      db.setPoints(guild.id, arg, value);
      log(guild, { title: '✏️ Puntos cambiados a mano', text: `<@${arg}>: ${fmt(before)} → **${fmt(value)}**`, user: interaction.member, type: 'warn' });
      const warning = await syncTop3(guild);
      return show(interaction, await playerView(guild, arg), withWarning(`✅ Puntos de <@${arg}> cambiados a **${fmt(value)}**.`, warning));
    }

    if (action === 'game-edit') {
      const parsed = parseResult(interaction.fields.getTextInputValue('team1'), interaction.fields.getTextInputValue('team2'));
      if (typeof parsed === 'string') return error(parsed);
      const g = db.getGame(arg);
      const before = g.status === 'anulada' ? 'anulada' : `${g.result[0]} - ${g.result[1]}`;
      setResult(g, ...parsed);
      log(guild, { title: `✏️ Resultado corregido · partida #${arg}`, text: `${before} → **${parsed[0]} - ${parsed[1]}** (puntos recalculados)`, user: interaction.member, type: 'warn' });
      const warning = await syncTop3(guild);
      return show(interaction, gameView(guild, arg), withWarning(`✅ Resultado de la partida #${arg} cambiado a **${parsed[0]} - ${parsed[1]}**. Puntos recalculados.`, warning));
    }
  },
};
