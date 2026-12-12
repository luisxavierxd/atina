// Muestra humana y publicación por lote (paso del dueño del proyecto).
//   muestra:  vite-node pipeline/publish.ts -- sample --batch 2026-12-12-eti2 --n 20 > muestra.md
//   publicar: vite-node pipeline/publish.ts -- publish --batch 2026-12-12-eti2 [--reject id1,id2]
//             (usa el tamaño real de la muestra guardada en .muestras/<lote>.json)
//   lotes:    vite-node pipeline/publish.ts -- batches
// Sólo se publica lo que pasó los filtros automáticos y la revisión de otro modelo (status
// review, con reviewer y sin banderas). Si la muestra tiene demasiados errores, no se publica
// el lote: se rechazan los reactivos señalados y se regenera.
import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const cmd = argv[0];
const arg = (k: string, d?: string) => (argv.includes(`--${k}`) ? argv[argv.indexOf(`--${k}`) + 1] : d);
/** Umbral del spec: si la tasa de error de la muestra lo supera, el lote completo se rechaza. */
const MAX_ERROR_RATE = 0.1;

type Json = Record<string, any>;
const all: { file: string; it: Json }[] = [];
for (const dir of readdirSync(join(ROOT, 'content/items')))
  for (const f of readdirSync(join(ROOT, 'content/items', dir))) {
    const file = join(ROOT, 'content/items', dir, f);
    all.push({ file, it: JSON.parse(readFileSync(file, 'utf8')) });
  }
/** La muestra se guarda (fuera del repo) para que publish use su tamaño real. */
const SAMPLES = join(ROOT, '.muestras');
function shuffle<T>(xs: T[]): T[] {
  const a = xs.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const ready = (it: Json) => it.status === 'review' && it.source?.reviewer && !(it.flags ?? []).length;

if (cmd === 'batches') {
  const by = new Map<string, Record<string, number>>();
  for (const { it } of all) {
    const b = by.get(it.source.batch) ?? {};
    b[it.status] = (b[it.status] ?? 0) + 1;
    if (ready(it)) b['listos'] = (b['listos'] ?? 0) + 1;
    by.set(it.source.batch, b);
  }
  for (const [b, c] of by) console.log(b, JSON.stringify(c));
} else if (cmd === 'sample') {
  const batch = arg('batch');
  const n = Number(arg('n', '20'));
  if (!batch) throw new Error('falta --batch');
  const pool = all.filter(({ it }) => ready(it) && it.source.batch === batch);
  const pick = shuffle(pool).slice(0, n);
  mkdirSync(SAMPLES, { recursive: true });
  writeFileSync(join(SAMPLES, `${batch}.json`), JSON.stringify(pick.map(({ it }) => it.id)));
  const L = 'ABCD';
  console.log(`# Muestra humana · lote ${batch ?? 'todos'} · ${pick.length} de ${pool.length}\n\nMarca los que tengan errores y publica con --reject id1,id2. Si fallan más del ${MAX_ERROR_RATE * 100} %, no publiques el lote.\n`);
  for (const { it } of pick) {
    const qs = it.questions ?? [it];
    console.log(`## ${it.id} (${it.type})\n`);
    for (const q of qs) {
      console.log(`${q.qid ? `**${q.qid}.** ` : ''}${q.stem}\n`);
      if (q.options) q.options.forEach((o: string, i: number) => console.log(`- ${i === q.answer ? '**' : ''}${L[i]}) ${o}${i === q.answer ? '** ✓' : ''}`));
      else console.log(`Respuesta: **${q.answer}**`);
      console.log(`\n> ${q.solution.replace(/\n+/g, ' ').slice(0, 500)}\n`);
    }
  }
} else if (cmd === 'publish') {
  const batch = arg('batch');
  if (!batch) throw new Error('falta --batch');
  const reject = new Set((arg('reject', '') ?? '').split(',').filter(Boolean));
  const sampleFile = join(SAMPLES, `${batch}.json`);
  if (!existsSync(sampleFile)) throw new Error(`no hay muestra del lote ${batch}: corre primero "sample --batch ${batch}"`);
  const sampled: string[] = JSON.parse(readFileSync(sampleFile, 'utf8'));
  for (const id of reject) if (!sampled.includes(id)) console.warn(`⚠ ${id} no estaba en la muestra; se rechaza igual`);
  const sampleSize = sampled.length;
  if (reject.size / Math.max(1, sampleSize) > MAX_ERROR_RATE) {
    console.error(`✗ ${reject.size} de ${sampleSize} con errores (> ${MAX_ERROR_RATE * 100} %): el lote ${batch} no se publica.`);
    process.exit(1);
  }
  let pub = 0, rej = 0;
  for (const { file, it } of all) {
    if (it.source.batch !== batch) continue;
    if (reject.has(it.id)) {
      it.status = 'draft';
      it.flags = [...(it.flags ?? []), 'humano: rechazado en la muestra'];
      rej++;
    } else if (ready(it)) {
      it.status = 'published';
      it.source.reviewer = `${it.source.reviewer} + dueño`;
      pub++;
    } else continue;
    writeFileSync(file, JSON.stringify(it, null, 2) + '\n');
  }
  console.log(`lote ${batch}: ${pub} publicados, ${rej} rechazados`);
} else {
  console.log('uso: publish.ts batches | sample --batch B --n 20 | publish --batch B [--reject a,b]');
}
