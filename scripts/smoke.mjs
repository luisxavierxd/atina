// Prueba de humo en navegador real (Playwright): recorre onboarding → inicio → sesión →
// resumen → por tema → simulacro, en celular (390 px) y escritorio (1280 px), claro y pizarrón.
// Uso: node scripts/smoke.mjs [url] [carpeta-capturas]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const URL = process.argv[2] ?? 'http://localhost:5179/';
const OUT = process.argv[3] ?? 'smoke-out';
mkdirSync(OUT, { recursive: true });
const errors = [];

async function run(name, viewport, theme) {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport, colorScheme: theme, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`[${name}] pageerror: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`[${name}] console: ${m.text()}`));
  const shot = (s) => page.screenshot({ path: `${OUT}/${name}-${s}.png`, fullPage: true });
  // Salir del simulacro a medias pide confirmación: la prueba la acepta.
  page.on('dialog', (d) => d.accept());

  await page.goto(URL);
  await page.waitForSelector('h1');
  await shot('01-onboarding');
  await page.fill('#date', '2027-03-15');
  await page.click('[data-next]');
  await shot('01b-diagnostico');
  await page.click('[data-diag="0"]'); // saltar diagnóstico: debe llevar al paso de telemetría, no al diagnóstico
  await shot('02-telemetria');
  await page.click('[data-finish="home"]');
  await page.waitForSelector('.score__big');
  await shot('03-inicio');

  // Sesión de hoy: responde 6 reactivos (o preguntas de un set)
  await page.click('a[href="#/sesion?modo=hoy"]');
  await page.waitForSelector('.q-stem');
  await shot('04-reactivo');
  for (let i = 0; i < 6; i++) {
    const grid = await page.$('.grid-cells');
    if (grid) {
      await page.click('.keypad button[data-k="1"]');
      await page.click('.keypad button[data-k="2"]');
    } else {
      await page.click('.opt__main >> nth=1');
    }
    await page.click('[data-main]');
    await page.waitForSelector('.feedback');
    if (i === 0) {
      await shot('05-retro');
      if (!(await page.$('.report, .fb-slot a[href^="mailto"], .report-done'))) throw new Error('falta “Reportar un problema” en la retroalimentación');
    }
    await page.click('[data-main]');
    await page.waitForTimeout(150);
  }
  await page.click('[data-end]');
  await page.waitForSelector('text=Resumen de la sesión');
  await shot('06-resumen');

  await page.goto(URL + '#/tema');
  await page.waitForSelector('.tree');
  await page.click('.tree__sub >> nth=6'); // abre una subparte de Matemáticas
  await shot('07-por-tema');

  await page.goto(URL + '#/simulacro');
  await page.waitForSelector('h1');
  await shot('08-simulacro');
  await page.goto(URL + '#/simulacro?iniciar=1&p=mat&escala=0.5'.replace('&escala=0.5', ''));
  await page.click('[data-next]'); // empezar
  await page.waitForSelector('.q-stem');
  await page.click('[data-grid]');
  await shot('09-simulacro-pregunta');

  await page.goto(URL + '#/progreso');
  await page.waitForSelector('h1');
  await shot('10-progreso');
  await page.goto(URL + '#/ajustes');
  await page.waitForSelector('h1');
  await shot('11-ajustes');
  await page.click('a[href="#/privacidad"]');
  await page.waitForSelector('.privacy h1');
  await shot('12-privacidad');
  await browser.close();
}

await run('cel-claro', { width: 390, height: 844 }, 'light');
await run('esc-oscuro', { width: 1280, height: 860 }, 'dark');
console.log(errors.length ? `ERRORES:\n${errors.join('\n')}` : 'sin errores de consola');
