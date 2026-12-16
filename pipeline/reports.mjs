// Reportes de preguntas que mandaron los alumnos, agrupados por pregunta (los más reportados primero).
// Uso: node pipeline/reports.mjs [--days 30]
// Lee D1 con wrangler (sesión de Cloudflare iniciada). Revisa cada pregunta en content/items y corrígela
// o devuélvela a draft; los reportes se pueden limpiar con:
//   npx wrangler d1 execute admision-telemetria --remote --command "DELETE FROM reports WHERE i = '<id>'"
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const days = Number(process.argv.includes('--days') ? process.argv[process.argv.indexOf('--days') + 1] : 30);
const since = new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
const sql = `SELECT i, MAX(iv) AS iv, why, COUNT(*) AS n, MAX(d) AS last FROM reports WHERE d >= '${since}' GROUP BY i, why ORDER BY n DESC, last DESC`;
const out = execFileSync('npx', ['wrangler', 'd1', 'execute', 'admision-telemetria', '--remote', '--json', `--command="${sql}"`], {
  cwd: path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'worker'),
  encoding: 'utf8',
  shell: true,
});
const rows = JSON.parse(out)[0].results;
const WHY = { clave: 'clave equivocada', varias: 'más de una correcta', confusa: 'confusa', dibujo: 'se ve mal', otro: 'otro' };
if (!rows.length) console.log(`sin reportes desde ${since}`);
const by = new Map();
for (const r of rows) by.set(r.i, [...(by.get(r.i) ?? []), r]);
for (const [i, rs] of by)
  console.log(`${String(rs.reduce((s, r) => s + r.n, 0)).padStart(3)}  ${i} (v${rs[0].iv})  ${rs.map((r) => `${WHY[r.why] ?? r.why} ×${r.n}`).join(', ')}  · último ${rs[0].last}`);
