// Copia de seguridad diaria de data/db.json en el canal privado #💾-copias.
const { AttachmentBuilder, EmbedBuilder } = require('discord.js');
const db = require('./db');

const DAY = 24 * 60 * 60 * 1000;

/** Manda una copia ahora. Devuelve null si fue bien o un texto con el problema. */
async function sendBackup(guild, reason = 'Copia diaria') {
  const channel = guild.channels.cache.get(db.getConfig(guild.id).backupChannel);
  if (!channel) return 'No encuentro el canal de copias.';
  const date = new Date().toISOString().slice(0, 16).replace('T', '_').replace(':', '-');
  const file = new AttachmentBuilder(Buffer.from(db.exportAll()), { name: `copia-bot_${date}.json` });
  const embed = new EmbedBuilder()
    .setColor(0xd4d4d8)
    .setTitle(`💾 ${reason}`)
    .setDescription(`${db.getRanking(guild.id).length} jugadores · ${db.countGames(guild.id)} partidas\nPara restaurarla: \`/restaurar\` y adjunta este archivo.`)
    .setTimestamp();
  try {
    await channel.send({ embeds: [embed], files: [file] });
    db.setMeta('lastBackupAt', Date.now());
    return null;
  } catch (err) {
    console.error('[backup]', err.message);
    return 'No he podido mandar la copia.';
  }
}

/** Programa la copia diaria. Si la última fue hace más de un día (o nunca), hace una al arrancar. */
function scheduleBackups(guild) {
  const check = () => {
    const last = db.getMeta('lastBackupAt') ?? 0;
    if (Date.now() - last >= DAY) sendBackup(guild);
  };
  setTimeout(check, 60 * 1000); // un minuto después de arrancar
  setInterval(check, 60 * 60 * 1000); // y se comprueba cada hora
}

module.exports = { sendBackup, scheduleBackups };
