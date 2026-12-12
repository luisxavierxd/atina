// Prueba de humo de Lectura y Redacción: set de lectura con par de evidencia y segmento de redacción.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const URL = process.argv[2] ?? 'http://localhost:5179/';
const OUT = process.argv[3] ?? 'smoke-out';
mkdirSync(OUT, { recursive: true });
const errors = [];

async function run(name, viewport, theme) {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport, colorScheme: theme })).newPage();
  page.on('pageerror', (e) => errors.push(`[${name}] ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`[${name}] console: ${m.text()}`));
  const shot = (s) => page.screenshot({ path: `${OUT}/${name}-${s}.png` });
  await page.goto(URL);
  await page.waitForSelector('[data-skip]');
  await page.click('[data-skip]');
  await page.waitForSelector('.score__big');

  await page.goto(URL + '#/sesion?modo=tema&h=inf-evidencia&n=10');
  await page.waitForSelector('.reading');
  await shot('lr-01-lectura');
  if (viewport.width < 900) {
    await page.click('[role="tab"][data-tab="text"]');
    await shot('lr-02-texto');
    await page.click('[role="tab"][data-tab="qs"]');
  }
  // Avanza hasta la pregunta de evidencia y elige una opción para ver el resaltado
  for (let i = 0; i < 6; i++) {
    const isEvidence = await page.$('.opt__text >> text=/Líneas? \\d+/');
    if (isEvidence) {
      await page.click('.opt__main >> nth=0');
      await shot('lr-03-evidencia');
      if (viewport.width < 900 && (await page.isVisible('.peek-btn'))) {
        await page.click('.peek-btn');
        await page.waitForTimeout(300);
        await shot('lr-04-citado');
      }
      break;
    }
    await page.click('.opt__main >> nth=0');
    await page.click('[data-main]');
    await page.waitForSelector('.feedback');
    await page.click('[data-main]');
    await page.waitForTimeout(150);
  }

  await page.goto(URL + '#/sesion?modo=tema&h=red-operaciones&n=10');
  await page.waitForSelector('.sentences', { state: 'attached' });
  await page.click('.opt__main >> nth=1');
  await shot('lr-05-redaccion');
  await page.click('[data-main]');
  await page.waitForSelector('.feedback');
  await page.screenshot({ path: `${OUT}/${name}-lr-06-redaccion-retro.png`, fullPage: true });
  await browser.close();
}

await run('cel', { width: 390, height: 844 }, 'light');
await run('esc', { width: 1280, height: 860 }, 'dark');
console.log(errors.length ? `ERRORES:\n${errors.join('\n')}` : 'sin errores de consola');
