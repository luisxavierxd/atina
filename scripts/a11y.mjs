// Auditoría de accesibilidad (WCAG 2.1 AA) con axe-core en las pantallas principales, claro y pizarrón.
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';

const URL = process.argv[2] ?? 'http://localhost:5179/';
const routes = ['#/', '#/tema', '#/tema?h=alg-lineales', '#/sesion?modo=hoy', '#/sesion?modo=tema&h=inf-evidencia&n=10', '#/simulacro', '#/progreso', '#/ajustes', '#/privacidad'];
let total = 0;
for (const theme of ['light', 'dark']) {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: theme })).newPage();
  await page.goto(URL);
  await page.waitForSelector('[data-skip]');
  await page.click('[data-skip]');
  await page.waitForSelector('.score__big');
  for (const r of routes) {
    await page.goto(URL + r);
    await page.waitForTimeout(500);
    const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    for (const v of res.violations) {
      total++;
      console.log(`[${theme}] ${r} · ${v.id} (${v.impact}): ${v.help}\n   ${v.nodes.slice(0, 3).map((n) => n.target.join(' ') + ' → ' + (n.failureSummary ?? '').split('\n').slice(1, 2).join('')).join('\n   ')}`);
    }
  }
  await browser.close();
}
console.log(total ? `${total} violaciones` : 'sin violaciones WCAG 2.1 AA');
