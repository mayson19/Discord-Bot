// Captura de la tabla de la web (la misma que se ve en «Leaderboard»), para subirla al salón de la fama.
// Abre la web en un navegador invisible dentro del propio servidor, le hace la foto y lo cierra.
// Si el navegador no está instalado, devuelve null (y lo dice en el registro del bot).

let warned = false;

/** Devuelve la imagen PNG de la tabla del servidor, o null si no se puede hacer. */
async function tableShot(guild) {
  let chromium;
  try {
    ({ chromium } = require('playwright-core'));
  } catch {
    return null;
  }
  const { createServer, newCaptureKey } = require('./web/server');
  const server = createServer(guild.client);
  let browser;
  try {
    await new Promise((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok));
    const { port } = server.address();
    browser = await chromium.launch({
      executablePath: process.env.CHROMIUM_PATH || undefined,
      args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
    });
    const page = await browser.newPage({ viewport: { width: 900, height: 900 }, deviceScaleFactor: 2 });
    await page.goto(`http://127.0.0.1:${port}/?captura=${newCaptureKey(guild.id)}`, { timeout: 20000 });
    await page.waitForFunction(() => document.body.dataset.listo, null, { timeout: 20000 });
    if (await page.evaluate(() => document.body.dataset.listo) !== '1') throw new Error('la página de la captura dio error');
    return await page.locator('#main').screenshot({ type: 'png' });
  } catch (e) {
    if (!warned || !/Executable doesn't exist|install/i.test(e.message)) console.error('❌ [captura tabla]', e.message.split('\n')[0], '→ vuelve a ejecutar el comando de actualizar el bot.');
    warned = true;
    return null;
  } finally {
    await browser?.close().catch(() => {});
    try { server.close(); } catch { /* no llegó a arrancar */ }
  }
}

module.exports = { tableShot };
