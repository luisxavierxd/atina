// Genera los íconos PNG de la PWA a partir de public/favicon.svg.
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
const svg = readFileSync('public/favicon.svg', 'utf8');
const browser = await chromium.launch();
for (const size of [192, 512]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  // Ícono "maskable": el contenido queda dentro de la zona segura (80 %) sobre fondo lleno.
  await page.setContent(`<body style="margin:0;background:#7a2a3a;display:grid;place-items:center;height:100vh">${svg.replace('<svg ', `<svg width="${size * 0.86}" height="${size * 0.86}" `)}</body>`);
  await page.screenshot({ path: `public/icon-${size}.png` });
  await page.close();
}
await browser.close();
console.log('íconos listos');
