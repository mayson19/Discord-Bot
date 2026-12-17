const fs = require('node:fs');
const path = require('node:path');

/** Recorre src/commands/<categoría>/*.js y devuelve los comandos válidos. */
function loadCommands() {
  const commands = [];
  const root = path.join(__dirname, 'commands');
  for (const category of fs.readdirSync(root)) {
    const dir = path.join(root, category);
    if (!fs.statSync(dir).isDirectory()) continue;
    for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.js') && !f.startsWith('_'))) {
      const command = require(path.join(dir, file));
      if (command.data && typeof command.execute === 'function') {
        command.category = category;
        commands.push(command);
      } else {
        console.warn(`[AVISO] ${category}/${file} no exporta "data" y "execute".`);
      }
    }
  }
  return commands;
}

module.exports = { loadCommands };
