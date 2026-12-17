const { Events } = require('discord.js');
const { registerCommands } = require('../registerCommands');
const { ensureStaffChannels } = require('../staffChannels');
const { scheduleBackups } = require('../backup');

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
      console.error('❌ No se pudieron registrar los comandos (¿GUILD_ID correcto y el bot está en ese servidor?):', err.message);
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
    scheduleBackups(guild);
  },
};
