const fs = require('node:fs');
const path = require('node:path');

/** Carga todos los comandos de src/commands (también en subcarpetas). */
function loadCommands(dir = path.join(__dirname, 'commands')) {
  const commands = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) commands.push(...loadCommands(full));
    else if (entry.name.endsWith('.js') && !entry.name.startsWith('_')) {
      const command = require(full);
      if (command.data && typeof command.execute === 'function') commands.push(command);
      else console.warn(`[AVISO] ${entry.name} no exporta "data" y "execute".`);
    }
  }
  return commands;
}

module.exports = { loadCommands };
