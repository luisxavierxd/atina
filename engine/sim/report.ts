// npm run sim → docs/convergence.svg + docs/simulation.json (gráfica de convergencia para el README).
import { writeFileSync, mkdirSync } from 'node:fs';
import { simulate } from './students';

const runs = [
  { label: 'Diagnóstico (P≈0.50)', target: 0.5, color: '#1f53b8' },
  { label: 'Zona de aprendizaje (P≈0.775)', target: 0.775, color: '#1d7a4b' },
];
const N = 60;
const results = runs.map((r) => ({ ...r, res: simulate({ students: 1000, itemsPerSkill: N, bankSize: 400, target: r.target, seed: 11, authorError: 0 }) }));

const W = 640, H = 360, L = 56, R = 16, T = 28, B = 48;
const x = (k: number) => L + ((k - 1) / (N - 1)) * (W - L - R);
const y = (v: number) => T + (1 - v / 1) * (H - T - B);
const path = (vs: number[]) => vs.map((v, i) => `${i ? 'L' : 'M'}${x(i + 1).toFixed(1)},${y(v).toFixed(1)}`).join('');

const grid = [0, 0.25, 0.35, 0.5, 0.75, 1]
  .map((v) => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="${v === 0.35 ? '#b3352b' : '#d5dbe2'}" stroke-dasharray="${v === 0.35 ? '4 4' : ''}"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="#6c737c">${v.toFixed(2)}</text>`)
  .join('');
const xt = [1, 10, 20, 30, 40, 50, 60].map((k) => `<text x="${x(k)}" y="${H - B + 18}" text-anchor="middle" font-size="11" fill="#6c737c">${k}</text>`).join('');
const lines = results.map((r) => `<path d="${path(r.res.rmseByStep)}" fill="none" stroke="${r.color}" stroke-width="2.2"/>`).join('');
const labels = results
  .map((r, i) => `<text x="${W - R - 4}" y="${T + 14 + i * 16}" text-anchor="end" font-size="12" fill="${r.color}">${r.label}: ${r.res.rmseByStep[29].toFixed(3)} a 30</text>`)
  .join('');

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" font-family="system-ui, sans-serif">
<rect width="100%" height="100%" fill="#fbfcfe"/>
<text x="${L}" y="18" font-size="13" font-weight="700" fill="#1f2530">RMSE de θ por número de reactivos (1,000 alumnos simulados)</text>
${grid}${xt}${lines}${labels}
<text x="${(W + L) / 2}" y="${H - 10}" text-anchor="middle" font-size="11" fill="#6c737c">reactivos respondidos en la habilidad</text>
<text x="${W - R}" y="${y(0.35) - 5}" text-anchor="end" font-size="11" fill="#b3352b">criterio F1: 0.35</text>
</svg>`;

mkdirSync('docs', { recursive: true });
writeFileSync('docs/convergence.svg', svg);
const summary = results.map((r) => ({
  mode: r.label,
  rmseAt30: +r.res.rmseByStep[29].toFixed(3),
  itemsToReach035: r.res.rmseByStep.findIndex((v) => v <= 0.35) + 1 || null,
  rmseBJoint: +r.res.rmseBJoint.toFixed(3),
}));
writeFileSync('docs/simulation.json', JSON.stringify(summary, null, 2));
console.log(summary);
