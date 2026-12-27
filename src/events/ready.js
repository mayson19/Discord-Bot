const { Events } = require('discord.js');
const { registerCommands } = require('../registerCommands');
const { ensureStaffChannels } = require('../staffChannels');
const { scheduleBackups } = require('../backup');
const { ensurePanels } = require('../panels');
const { ensureTop3Role, syncTop3 } = require('../top3');
const { ensureCrownRole } = require('../permissions');
const { scheduleHall } = require('../hall');
const { resumeVotes } = require('../mvp');
const { startWeb } = require('../web/server');

module.exports = {
  name: Events.ClientReady,
  once: true,
  async execute(client) {
    console.log(`🤖 Conectado como ${client.user.tag} en ${client.guilds.cache.size} servidor(es)`);

    const guildId = process.env.GUILD_ID;
    if (!guildId) {
      console.log('⚠️  Falta GUILD_ID: no se registran comandos.');
      return;
    }

    // Registra los comandos al arrancar, así no hace falta "npm run deploy"
    try {
      const n = await registerCommands({ token: process.env.DISCORD_TOKEN, clientId: client.application.id, guildId });
      console.log(`✅ ${n} comando(s) registrados en el servidor.`);
    } catch (err) {
      // Si Discord rechaza uno, no se registra ninguno: se muestra el motivo exacto
      const detail = err.rawError?.errors ? JSON.stringify(err.rawError.errors) : '';
      console.error(`❌ Discord no ha aceptado los comandos: ${err.message} ${detail}`);
      if (err.status === 404 || err.status === 403) console.error('   ¿GUILD_ID correcto y el bot está en ese servidor?');
    }

    const guild = client.guilds.cache.get(guildId);
    if (!guild) return;
    // Canales privados de staff (#📋-registro y #💾-copias) y copia de seguridad diaria
    try {
      await ensureStaffChannels(guild);
      console.log('🔒 Canales privados de staff listos.');
    } catch (err) {
      console.error('❌ No pude crear los canales privados (¿tengo Gestionar canales?):', err.message);
    }
    // Mensajes fijos de ⚙️-settings, #amongus y #crear-calls
    try {
      await ensurePanels(guild);
      console.log('📌 Paneles y canales (⚙️-settings, #amongus, #crear-calls, #crear-partida, salón de la fama) listos.');
    } catch (err) {
      console.error('❌ Algún panel no se pudo preparar:', err.message);
    }
    // Canal público #🏁-torneos (tournament tracker)
    await require('../tournaments').ensureTournamentsChannel(guild).catch((err) => console.error('❌ No pude crear #🏁-torneos:', err.message));
    // Lista de niveles para los equipos equilibrados: la primera vez se rellena buscando los nombres
    try {
      const missing = await require('../skill').seedSkill(guild);
      if (missing) console.log(missing.length ? `⚖️ Niveles listos. No encontré a: ${missing.join(', ')} (añádelos en la web → Admin → Niveles).` : '⚖️ Niveles de los jugadores listos.');
    } catch (err) {
      console.error('❌ No pude preparar los niveles:', err.message);
    }
    // #🕵️-chivato
    await require('../chivato').ensureChivatoChannel(guild).catch((err) => console.error('❌ No pude crear #🕵️-chivato:', err.message));
    // Castigos: la call y los temporizadores pendientes
    await require('../punish').ensureCastigoChannel(guild).catch((err) => console.error('❌ No pude crear la call de castigo:', err.message));
    await require('../punish').resume(guild).catch((err) => console.error('[castigo]', err.message));
    // Motes fijos: se ponen a quien se los haya cambiado con el bot apagado
    require('../nicknames').enforceAll(guild).then((n) => n && console.log(`🏷️ ${n} mote(s) fijo(s) puesto(s) otra vez.`)).catch((e) => console.error('[motes]', e.message));
    const crown = ensureCrownRole(guild);
    console.log(crown ? `👑 Corona (único que cambia puntos): ${crown.name}` : '👑 Sin rol de corona: solo el dueño del servidor cambia puntos.');

    // Rol TOP 3: se crea si no hay ninguno y se reparte al arrancar
    try {
      await ensureTop3Role(guild);
      const problem = await syncTop3(guild);
      console.log(problem ? `⚠️ Rol TOP 3: ${problem.replace(/\*\*/g, '')}` : '🏆 Rol TOP 3 repartido.');
    } catch (err) {
      console.error('❌ No pude preparar el rol de TOP 3:', err.message);
    }
    scheduleBackups(guild);
    // MVP de la semana (domingos) y temporadas (cada mes)
    scheduleHall(guild);
    resumeVotes(guild);
    // Panel web (si está configurado en el .env)
    if (!client.web) client.web = startWeb(client);
    console.log(client.membersIntent ? '👋 Bienvenidas activadas.' : '👋 Bienvenidas desactivadas (falta «Server Members Intent» en el Developer Portal).');
    // /admins quitar: los paneles rehacen sus permisos al arrancar; se vuelve a abrir el acceso a los ex-admins
    require('../exAdmins').resync(guild).catch((e) => console.error('[admins]', e.message));
  },
};
