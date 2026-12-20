require('dotenv').config({ quiet: true });
const fs = require('node:fs');
const path = require('node:path');
const { Client, Collection, GatewayIntentBits } = require('discord.js');
const { loadCommands } = require('./loadCommands');

if (!process.env.DISCORD_TOKEN) {
  console.error('Falta DISCORD_TOKEN en el archivo .env');
  process.exit(1);
}

process.on('unhandledRejection', (err) => console.error('Error no controlado:', err));

const DISALLOWED_INTENTS = 4014;
// GuildModeration: para enterarse cuando quitan un ban (lista negra)
const BASE = [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates, GatewayIntentBits.GuildModeration];

/**
 * Arranca el bot. Para las bienvenidas hace falta "Server Members Intent" (Developer Portal → Bot).
 * Si no está activado, Discord rechaza la conexión: entonces arranca sin bienvenidas y lo avisa.
 */
async function start(withMembers) {
  const client = new Client({ intents: withMembers ? [...BASE, GatewayIntentBits.GuildMembers] : BASE });
  client.membersIntent = withMembers;
  client.commands = new Collection();
  for (const command of loadCommands()) client.commands.set(command.data.name, command);

  const eventsDir = path.join(__dirname, 'events');
  for (const file of fs.readdirSync(eventsDir).filter((f) => f.endsWith('.js'))) {
    const event = require(path.join(eventsDir, file));
    const handler = (...args) => event.execute(...args, client);
    if (event.once) client.once(event.name, handler);
    else client.on(event.name, handler);
  }

  // Discord cierra con el código 4014 si el intent no está activado en el portal
  let retried = false;
  const fallback = async () => {
    if (!withMembers || retried) return;
    retried = true;
    console.warn('⚠️  Las bienvenidas están desactivadas: activa «Server Members Intent» en el Developer Portal (Bot → Privileged Gateway Intents) y reinicia el bot.');
    await client.destroy().catch(() => {});
    start(false).catch((err) => {
      console.error('❌ No he podido conectarme a Discord:', err.message);
      process.exit(1);
    });
  };
  client.on('shardDisconnect', (event) => { if (event.code === DISALLOWED_INTENTS) fallback(); });
  client.on('error', (err) => { if (/disallowed intents/i.test(err.message)) fallback(); });

  try {
    await client.login(process.env.DISCORD_TOKEN);
  } catch (err) {
    if (withMembers && (/disallowed intents/i.test(err.message) || err.code === 'DisallowedIntents')) return fallback();
    throw err;
  }
}

start(true).catch((err) => {
  console.error('❌ No he podido conectarme a Discord:', err.message);
  process.exit(1);
});
