// Revisión de otro modelo: resuelve cada reactivo A CIEGAS (sin clave ni explicaciones) con un
// modelo distinto al generador. Si no coincide con la clave o reporta ambigüedad, el reactivo
// vuelve a draft con una bandera "llm:" para revisión de Claude Code / del dueño.
// Uso: vite-node pipeline/review-llm.ts [--model claude-sonnet-5-5-medium] [--limit 200] [--concurrency 4]
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
// @ts-expect-error módulo JS del pipeline
import { askJson, parseArgs, pool } from './agy.mjs';
import { checkGrid } from '../engine/grid';
import { loadContent } from './content-lib';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = parseArgs(process.argv.slice(2)) as Record<string, string>;
const MODEL = args.model ?? 'claude-sonnet-5-5-medium';
/** Revisor alterno: un reactivo nunca lo revisa la misma familia de modelos que lo generó. */
const ALT = args['alt-model'] ?? 'gemini-4-hydrogen-medium';
const family = (m: string) => (/claude/i.test(m) ? 'claude' : /gemini/i.test(m) ? 'gemini' : m);
const reviewerFor = (generator: string) => (family(generator) === family(MODEL) ? ALT : MODEL);
const LIMIT = Number(args.limit ?? 10_000);
const CONC = Number(args.concurrency ?? 4);
const L = ['A', 'B', 'C', 'D'];

type Json = Record<string, any>;
const files = new Map<string, string>();
for (const dir of readdirSync(join(ROOT, 'content/items'))) for (const f of readdirSync(join(ROOT, 'content/items', dir))) files.set(f.replace(/\.json$/, ''), join(ROOT, 'content/items', dir, f));
const load = (id: string): Json => JSON.parse(readFileSync(files.get(id)!, 'utf8'));
const save = (it: Json) => writeFileSync(files.get(it.id)!, JSON.stringify(it, null, 2) + '\n');

const content = loadContent(ROOT);
const pending = content.items.filter((it) => it.status === 'review' && !it.source.reviewer).slice(0, LIMIT);

const HEADER = `Eres revisor experto de reactivos de un examen de admisión universitaria en México. Resuelve cada reactivo por tu cuenta, con cuidado, como lo haría el mejor alumno (sin calculadora). No conoces la clave.
Para cada reactivo informa:
- "answer": la letra (A–D) de la opción correcta; en respuesta abierta, el número exacto como fracción o decimal.
- "ambiguous": true si hay más de una opción defendible, ninguna correcta, datos faltantes o el enunciado se presta a dos lecturas.
- "issues": problemas concretos (errores de español, de notación, de datos, distractor igual a la clave) o "" si no hay.
Responde SOLO con un arreglo JSON: [{"id":"…","answer":"B","ambiguous":false,"issues":""}]. No uses herramientas ni archivos.`;

function mcBlock(id: string, stem: string, options: string[]) {
  return `### ${id}\n${stem}\n${options.map((o, i) => `${L[i]}) ${o}`).join('\n')}`;
}

async function reviewSingles(batch: Json[], model: string) {
  const body = batch.map((it) => (it.type === 'grid' ? `### ${it.id} (respuesta abierta: escribe el número)\n${it.stem}` : mcBlock(it.id, it.stem, it.options))).join('\n\n');
  const res: Json[] = await askJson(`${HEADER}\n\n${body}`, model, '[');
  return res;
}

async function reviewSet(it: Json, model: string) {
  let text = '';
  if (it.type === 'passage-set') {
    const p = content.passages[it.passageId];
    let n = 0;
    text = `LECTURA «${p.meta.title}» (líneas numeradas):\n` + p.parts.map((part) => (part.label ? `[${part.label}]\n` : '') + part.lines.map((l) => (l.trim() ? `${++n}  ${l}` : '')).join('\n')).join('\n');
  } else {
    const s = content.segments[it.segmentId];
    text = `SEGMENTO «${s.meta.title}»:\n` + s.sentences.map((x, i) => `(${i + 1}) ${x}`).join('\n');
  }
  const qs = it.questions.map((q: Json) => mcBlock(`${it.id}:${q.qid}`, q.stem, q.options)).join('\n\n');
  const res: Json[] = await askJson(`${HEADER}\n\n${text}\n\nPREGUNTAS:\n\n${qs}`, model, '[');
  return res;
}

function judge(keyLetter: string | null, gridKey: [string, string[]] | null, r: Json | undefined): string[] {
  if (!r) return ['sin respuesta del revisor'];
  const out: string[] = [];
  if (gridKey) {
    const ans = String(r.answer ?? '').trim();
    if (!checkGrid(ans, gridKey[0], gridKey[1]).correct && ans !== gridKey[0]) out.push(`el revisor obtiene ${ans}; clave ${gridKey[0]}`);
  } else if (String(r.answer ?? '').trim().toUpperCase().charAt(0) !== keyLetter) out.push(`el revisor elige ${r.answer}; clave ${keyLetter}`);
  if (r.ambiguous) out.push('ambiguo según el revisor');
  if (r.issues && String(r.issues).trim()) out.push(`nota: ${String(r.issues).trim().slice(0, 300)}`);
  return out;
}

const singles = pending.filter((it) => it.type === 'mc' || it.type === 'grid');
const sets = pending.filter((it) => it.type === 'passage-set' || it.type === 'segment-set');
const tasks: (() => Promise<string>)[] = [];
let flagged = 0, ok = 0;

// Lotes de 8 agrupados por revisor (según la familia del generador).
const byReviewer = new Map<string, typeof singles>();
for (const it of singles) {
  const r = reviewerFor(it.source.model);
  byReviewer.set(r, [...(byReviewer.get(r) ?? []), it]);
}
for (const [reviewer, group] of byReviewer)
  for (let i = 0; i < group.length; i += 8) {
  const batch = group.slice(i, i + 8).map((x) => load(x.id));
  tasks.push(async () => {
    const res = await reviewSingles(batch, reviewer);
    for (const it of batch) {
      const r = res.find((x) => x.id === it.id);
      const probs = judge(it.type === 'mc' ? L[it.answer] : null, it.type === 'grid' ? [it.answer, it.accept ?? []] : null, r);
      apply(it, probs, reviewer);
    }
    return `${reviewer} lote ${i / 8 + 1}`;
  });
}
for (const s of sets) {
  tasks.push(async () => {
    const it = load(s.id);
    const reviewer = reviewerFor(it.source.model);
    const res = await reviewSet(it, reviewer);
    const probs = it.questions.flatMap((q: Json) => judge(L[q.answer], null, res.find((x) => x.id === `${it.id}:${q.qid}`)).map((p) => `${q.qid}: ${p}`));
    apply(it, probs, reviewer);
    return `${it.id} (${reviewer})`;
  });
}

function apply(it: Json, probs: string[], reviewer: string) {
  const hard = probs.filter((p) => !p.includes('nota:'));
  it.source = { ...it.source, reviewer };
  if (hard.length) {
    it.flags = [...(it.flags ?? []).filter((f: string) => !f.startsWith('llm:')), ...probs.map((p) => `llm: ${p}`)];
    it.status = 'draft';
    flagged++;
  } else {
    // Las notas sin desacuerdo quedan como observación, sin detener el reactivo.
    const notes = probs.map((p) => `llm: ${p}`);
    if (notes.length) it.source.notes = notes.join(' | ').slice(0, 500);
    ok++;
  }
  save(it);
}

console.log(`revisando ${singles.length} sueltos y ${sets.length} sets con ${MODEL}…`);
await pool(tasks.map((t) => async () => console.log('  ✓', await t())), CONC);
console.log(`listo: ${ok} coinciden, ${flagged} marcados para revisión`);
