// Planificador del banco: compara content/ con content/targets.yaml y devuelve las tareas que
// faltan, ordenadas por mayor déficit relativo (habilidad × tipo × intervalo de dificultad).
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => YAML.parse(readFileSync(join(ROOT, p), 'utf8'));

function items(dir) {
  const d = join(ROOT, 'content/items', dir);
  if (!existsSync(d)) return [];
  return readdirSync(d)
    .filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(readFileSync(join(d, f), 'utf8')))
    .filter((it) => it.status !== 'retired' && !(it.flags ?? []).some((f) => f.startsWith('humano:')));
}

const binOf = (bins, b) => Math.max(0, bins.findIndex((x) => b >= x.range[0] && b <= x.range[1]));
const randIn = ([lo, hi]) => +(lo + Math.random() * (hi - lo)).toFixed(1);

/** Situación del banco frente a las metas. */
export function status() {
  const t = read('content/targets.yaml');
  const skills = read('content/skills.yaml').skills;
  const rows = [];
  for (const s of skills.filter((s) => s.section === 'mat')) {
    const have = items(s.id);
    for (const type of ['mc', 'grid']) {
      const share = type === 'grid' ? t.matematicas.grid_share : 1 - t.matematicas.grid_share;
      const target = Math.round(t.matematicas.per_skill * share);
      const ofType = have.filter((it) => it.type === type);
      const byBin = t.b_bins.map((bin, i) => ({ bin: i, target: Math.round(target * bin.share), have: ofType.filter((it) => binOf(t.b_bins, it.b) === i).length }));
      rows.push({ kind: 'math', skill: s.id, type, target, have: ofType.length, byBin });
    }
  }
  rows.push({ kind: 'passage', target: t.lectura.passages, have: items('lecturas').length });
  rows.push({ kind: 'segment', target: t.lectura.segments, have: items('segmentos').length });
  rows.push({ kind: 'lrmc', skill: 'red-cohesion', target: t.lectura.cohesion_items, have: items('red-cohesion').length });
  return { rows, bins: t.b_bins };
}

/**
 * Hasta `max` tareas. Matemáticas y reactivos sueltos: lotes de `chunk` con las dificultades de
 * los intervalos más faltantes. Lecturas y segmentos: una unidad por tarea.
 */
export function plan(max = 12, chunk = 10) {
  const { rows, bins } = status();
  const deficit = (r) => (r.target - r.have) / Math.max(1, r.target);
  const open = rows.filter((r) => r.have < r.target).sort((a, b) => deficit(b) - deficit(a));
  const tasks = [];
  // Reparte por turnos para que una sola habilidad no acapare la corrida.
  const queue = open.map((r) => ({ r, left: r.target - r.have, bins: r.byBin?.map((x) => ({ ...x, left: Math.max(0, x.target - x.have) })) }));
  while (tasks.length < max && queue.some((q) => q.left > 0)) {
    for (const q of queue) {
      if (tasks.length >= max || q.left <= 0) continue;
      const r = q.r;
      if (r.kind === 'passage' || r.kind === 'segment') {
        tasks.push({ kind: r.kind, b: randIn([-1.5, 1.5]) });
        q.left -= 1;
        continue;
      }
      const n = Math.min(chunk, q.left);
      const bs = [];
      for (let k = 0; k < n; k++) {
        // Sorteo proporcional a lo que falta en cada intervalo (o a su proporción meta, si la
        // fila no lleva conteo por intervalo): cada lote cubre la escala, no un solo punto.
        const pool = q.bins ?? bins.map((b, i) => ({ bin: i, left: b.share }));
        const total = pool.reduce((a, x) => a + x.left, 0);
        let r = Math.random() * (total || 1);
        const pickBin = pool.find((x) => (r -= x.left) <= 0) ?? pool[pool.length - 1];
        bs.push(randIn(bins[pickBin.bin].range));
        if (q.bins) pickBin.left = Math.max(0, pickBin.left - 1);
      }
      tasks.push({ kind: r.kind, skill: r.skill, type: r.type ?? 'mc', bs: bs.sort((a, b) => a - b) });
      q.left -= n;
    }
  }
  return tasks;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { rows } = status();
  let have = 0, target = 0;
  for (const r of rows) {
    have += Math.min(r.have, r.target);
    target += r.target;
    console.log(`${(r.skill ?? r.kind).padEnd(18)} ${String(r.type ?? '').padEnd(4)} ${String(r.have).padStart(4)} / ${r.target}`);
  }
  console.log(`\navance: ${have} / ${target} (${Math.round((100 * have) / target)} %)`);
}
