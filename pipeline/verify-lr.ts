// Filtros automáticos de Lectura y Redacción (CI):
// - citas y referencias de línea resueltas (sin banderas "gen:")
// - al menos un par de evidencia por lectura; la pregunta de evidencia va justo después
// - opciones distintas, clave en rango, operaciones de redacción presentes
// - similitud por n-gramas: contra las demás lecturas del banco y contra textos de control
//   locales (guías oficiales y textos publicados; fuera del repo, ruta en CONTROL_TEXTS).
// Uso: vite-node pipeline/verify-lr.ts [--promote]
import { readFileSync, writeFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadContent } from './content-lib';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const promote = process.argv.includes('--promote');
const c = loadContent(ROOT);
const N = 5;
export const SIMILARITY_MAX = 0.12;

const words = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zñ0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
function grams(s: string): Set<string> {
  const w = words(s);
  const out = new Set<string>();
  for (let i = 0; i + N <= w.length; i++) out.add(w.slice(i, i + N).join(' '));
  return out;
}
/** Fracción de n-gramas de `a` presentes en `b` (contención: detecta copia parcial). */
function containment(a: Set<string>, b: Set<string>) {
  if (a.size === 0) return 0;
  let k = 0;
  for (const g of a) if (b.has(g)) k++;
  return k / a.size;
}

const controls: { name: string; g: Set<string> }[] = [];
const ctrlDir = process.env.CONTROL_TEXTS;
if (ctrlDir && existsSync(ctrlDir))
  for (const f of readdirSync(ctrlDir)) {
    const p = join(ctrlDir, f);
    if (statSync(p).isFile() && /\.(txt|md)$/.test(f)) controls.push({ name: f, g: grams(readFileSync(p, 'utf8')) });
  }

const passText = (id: string) => c.passages[id]?.parts.flatMap((p) => p.lines).join(' ') ?? '';
const passGrams = new Map(Object.keys(c.passages).map((id) => [id, grams(passText(id))]));
const segGrams = new Map(Object.keys(c.segments).map((id) => [id, grams(c.segments[id].sentences.join(' '))]));

const files = new Map<string, string>();
for (const dir of readdirSync(join(ROOT, 'content/items'))) for (const f of readdirSync(join(ROOT, 'content/items', dir))) files.set(f.replace(/\.json$/, ''), join(ROOT, 'content/items', dir, f));

let pass = 0, fail = 0;
const report: string[] = [];
for (const it of c.items) {
  if (it.status === 'retired') continue;
  const isLr = it.type === 'passage-set' || it.type === 'segment-set' || (it.type === 'mc' && it.skills.some((s) => s.id.startsWith('red-') || s.id.startsWith('lit-') || s.id.startsWith('nolit-') || s.id.startsWith('lec-') || s.id.startsWith('inf-') || s.id.startsWith('vocab-')));
  if (!isLr) continue;
  const probs: string[] = [];
  const qs = it.type === 'passage-set' || it.type === 'segment-set' ? it.questions : [it];
  for (const q of qs) {
    const tag = 'qid' in q ? `${q.qid}: ` : '';
    if (new Set(q.options.map((o) => o.trim().toLowerCase())).size !== 4) probs.push(`${tag}opciones repetidas`);
    if (/línea \?|Líneas \?/.test([q.stem, ...q.options].join(' '))) probs.push(`${tag}referencia de línea sin resolver`);
    if (/\{\{/.test([q.stem, ...q.options, ...(q.explanations ?? []), q.solution ?? '', q.hint ?? ''].join(' '))) probs.push(`${tag}marcador {{…}} sin resolver`);
    if (/[«»]/.test([q.stem, ...q.options, ...(q.explanations ?? []), q.solution ?? ''].join(' '))) probs.push(`${tag}comillas angulares (usa “ ” y ‘ ’)`);
  }
  if (it.type === 'passage-set') {
    const ev = it.questions.filter((q) => q.evidenceFor);
    if (!ev.length) probs.push('sin par de evidencia');
    for (const q of ev) {
      const i = it.questions.indexOf(q);
      if (i === 0 || it.questions[i - 1].qid !== q.evidenceFor) probs.push(`${q.qid}: la evidencia no sigue a la pregunta que justifica`);
    }
    // Cada cita de evidencia debe estar exactamente en las líneas que anuncia (numeración de la UI:
    // sólo líneas con texto, continua entre Texto A y B).
    const lines = c.passages[it.passageId]?.parts.flatMap((p) => p.lines).filter((l) => l.trim() !== '') ?? [];
    const normq = (s: string) => s.replace(/[«»“”"‘’]/g, '"').replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim().toLowerCase();
    let joined = '';
    const starts: number[] = [];
    for (const l of lines) { starts.push(joined.length); joined += normq(l) + ' '; }
    const lineAt = (pos: number) => starts.findLastIndex((s) => s <= pos) + 1;
    for (const q of it.questions)
      for (const o of q.options) {
        const m = /^L[íi]neas? (\d+)(?:–(\d+))?: [«“](.+)[»”]$/s.exec(o);
        if (!m) continue;
        const i = joined.indexOf(normq(m[3]));
        if (i < 0) probs.push(`${q.qid}: la cita «${m[3].slice(0, 30)}…» no está en la lectura`);
        else {
          const from = lineAt(i), to = lineAt(i + normq(m[3]).length - 1);
          if (from !== Number(m[1]) || to !== Number(m[2] ?? m[1])) probs.push(`${q.qid}: la cita está en ${from}–${to}, no en ${m[1]}–${m[2] ?? m[1]}`);
        }
      }
    const g = passGrams.get(it.passageId)!;
    for (const [other, og] of passGrams) if (other !== it.passageId && containment(g, og) > SIMILARITY_MAX) probs.push(`similitud alta con ${other}`);
    for (const ctl of controls) if (containment(g, ctl.g) > SIMILARITY_MAX / 2) probs.push(`similitud con texto de control ${ctl.name}`);
  }
  if (it.type === 'segment-set') {
    if (new Set(it.questions.map((q) => q.operation)).size < 2) probs.push('menos de 2 operaciones distintas');
    const g = segGrams.get(it.segmentId)!;
    for (const [other, og] of segGrams) if (other !== it.segmentId && containment(g, og) > SIMILARITY_MAX) probs.push(`similitud alta con ${other}`);
  }
  const genFlags = (it.flags ?? []).filter((f) => f.startsWith('gen:'));
  if (genFlags.length) probs.push(...genFlags.map((f) => f.replace(/^gen: /, '')));

  if (probs.length) {
    fail++;
    report.push(`✗ ${it.id}: ${probs.join('; ')}`);
  } else pass++;
  if (promote) {
    const raw = JSON.parse(readFileSync(files.get(it.id)!, 'utf8'));
    const other = (raw.flags ?? []).filter((f: string) => !f.startsWith('lr:') && !f.startsWith('gen:'));
    const lrFlags = probs.map((p) => `lr: ${p}`);
    if (lrFlags.length || other.length) raw.flags = [...other, ...lrFlags];
    else delete raw.flags;
    if (raw.status === 'draft' && !lrFlags.length && !other.length) raw.status = 'review';
    if (raw.status === 'review' && lrFlags.length) raw.status = 'draft';
    writeFileSync(files.get(it.id)!, JSON.stringify(raw, null, 2) + '\n');
  }
}
console.log(report.join('\n'));
console.log(`Lectura y Redacción: ${pass} pasan, ${fail} fallan${controls.length ? ` · ${controls.length} textos de control` : ' · sin textos de control (CONTROL_TEXTS)'}`);
