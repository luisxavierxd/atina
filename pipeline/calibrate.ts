// Calibración desde la telemetría (GitHub Action).
//   nocturna: b de cada reactivo por regresión logística contra th (el nivel local enviado).
//   mensual:  recalibración conjunta (alterna θ por sesión y b) agrupando por s.
// Entrada: JSON exportado de D1 (`wrangler d1 execute … --json`): filas con columna body.
// Salida: content/calibration.json (b y su error) + retiro automático a review.
// Uso: vite-node pipeline/calibrate.ts -- --mode nightly|monthly --in sesiones.json [--min 30]
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { telemetryPacket, type TelemetryPacket } from '../content-schema/telemetry';
import { calibrateItems, jointCalibrate, pointBiserial, type Response } from '../engine/calibrate';
import { loadContent } from './content-lib';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const arg = (k: string, d?: string) => (argv.includes(`--${k}`) ? argv[argv.indexOf(`--${k}`) + 1] : d);
const mode = arg('mode', 'nightly');
const MIN_N = Number(arg('min', '30'));
const OUT = join(ROOT, 'content/calibration.json');

function readPackets(path: string): TelemetryPacket[] {
  const raw = JSON.parse(readFileSync(path, 'utf8'));
  // wrangler devuelve [{ results: [...] }]; también se acepta una lista plana de paquetes.
  const rows: unknown[] = Array.isArray(raw) && raw[0]?.results ? raw.flatMap((x: { results: unknown[] }) => x.results) : raw;
  const out: TelemetryPacket[] = [];
  for (const row of rows) {
    const body = typeof (row as { body?: unknown }).body === 'string' ? JSON.parse((row as { body: string }).body) : row;
    const p = telemetryPacket.safeParse(body);
    if (p.success) out.push(p.data);
  }
  return out;
}

const content = loadContent(ROOT);
const authorB = new Map<string, number>();
const version = new Map<string, number>();
for (const it of content.items) {
  if (it.type === 'mc' || it.type === 'grid') {
    authorB.set(it.id, it.b);
    version.set(it.id, it.version);
  } else
    for (const q of it.questions) {
      authorB.set(`${it.id}:${q.qid}`, q.b);
      version.set(`${it.id}:${q.qid}`, it.version);
    }
}
const prev: Record<string, { b: number; se: number; n: number }> = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')).items ?? {} : {};
const priorB = (id: string) => prev[id]?.b ?? authorB.get(id) ?? 0;

const packets = readPackets(arg('in')!);
// Sólo respuestas a la versión vigente del reactivo (si cambió el texto, su dificultad se reinicia).
// Ver la solución es fallo para el modelo del alumno, pero no dice nada de la dificultad: se excluye.
const responses: (Response & { s: string })[] = packets.flatMap((p) =>
  p.r.filter((r) => version.get(r.i) === r.iv && r.sol === 0).map((r) => ({ itemId: r.i, theta: r.th, y: r.c as 0 | 1, s: p.s })),
);

const cal =
  mode === 'monthly'
    ? jointCalibrate(responses.map((r) => ({ session: r.s, itemId: r.itemId, y: r.y })), priorB)
    : calibrateItems(responses, priorB);

const items: Record<string, { b: number; se: number; n: number }> = { ...prev };
for (const [id, c] of cal) if (c.n >= MIN_N) items[id] = { b: +c.b.toFixed(3), se: +c.se.toFixed(3), n: c.n };

// Retiro automático: discriminación negativa o tasa de acierto anómala → review con bandera.
const byItem = new Map<string, Response[]>();
for (const r of responses) byItem.set(r.itemId, [...(byItem.get(r.itemId) ?? []), r]);
const retire: string[] = [];
for (const [id, rs] of byItem) {
  if (rs.length < 50) continue;
  const rpb = pointBiserial(rs);
  const p = rs.reduce((a, r) => a + r.y, 0) / rs.length;
  if (rpb < 0 || p < 0.03 || p > 0.99) retire.push(`${id.split(':')[0]}|discriminación ${rpb.toFixed(2)}, acierto ${(p * 100).toFixed(0)} %`);
}
const files = new Map<string, string>();
for (const dir of readdirSync(join(ROOT, 'content/items'))) for (const f of readdirSync(join(ROOT, 'content/items', dir))) files.set(f.replace(/\.json$/, ''), join(ROOT, 'content/items', dir, f));
for (const line of retire) {
  const [id, why] = line.split('|');
  const f = files.get(id);
  if (!f) continue;
  const it = JSON.parse(readFileSync(f, 'utf8'));
  if (it.status !== 'published') continue;
  it.status = 'review';
  it.flags = [...(it.flags ?? []), `calib: ${why}`];
  writeFileSync(f, JSON.stringify(it, null, 2) + '\n');
}

writeFileSync(OUT, JSON.stringify({ mode, updated: new Date().toISOString().slice(0, 10), sessions: packets.length, items }, null, 2) + '\n');
console.log(`${mode}: ${packets.length} sesiones, ${responses.length} respuestas, ${Object.keys(items).length} reactivos calibrados, ${retire.length} enviados a revisión`);
