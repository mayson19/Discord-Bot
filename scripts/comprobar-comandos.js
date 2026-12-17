// Comprueba las reglas que Discord exige al registrar comandos (si falla una, no se registra NINGUNO).
// Uso: node scripts/comprobar-comandos.js
const { loadCommands } = require('../src/loadCommands');

const problems = [];
const check = (where, options = []) => {
  let optionalSeen = false;
  const names = new Set();
  if (options.length > 25) problems.push(`${where}: más de 25 opciones`);
  for (const o of options) {
    if (names.has(o.name)) problems.push(`${where}: opción repetida "${o.name}"`);
    names.add(o.name);
    if (!/^[-_\p{Ll}\p{N}]{1,32}$/u.test(o.name)) problems.push(`${where}: nombre no válido "${o.name}"`);
    if (!o.description || o.description.length > 100) problems.push(`${where}: descripción de "${o.name}" vacía o de más de 100 letras`);
    if (o.type === 1 || o.type === 2) { check(`${where} ${o.name}`, o.options); continue; } // subcomandos
    if (o.required && optionalSeen) problems.push(`${where}: "${o.name}" es obligatoria y va después de una opcional`);
    if (!o.required) optionalSeen = true;
  }
};
const commands = loadCommands().map((c) => c.data.toJSON());
const seen = new Set();
for (const c of commands) {
  if (seen.has(c.name)) problems.push(`/${c.name}: comando repetido`);
  seen.add(c.name);
  if (!c.description || c.description.length > 100) problems.push(`/${c.name}: descripción vacía o de más de 100 letras`);
  check(`/${c.name}`, c.options);
}
if (problems.length) {
  console.error(`❌ ${problems.length} problema(s):\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log(`✅ ${commands.length} comandos correctos: ${commands.map((c) => c.name).join(', ')}`);
