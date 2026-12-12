// Revisión a ciegas por archivos, para agentes que no se llaman vía agy (p. ej. Claude Code).
//   export: escribe .review/<lote>.md con reactivos SIN clave, explicaciones ni solución.
//   import: lee .review/<lote>.answers.json ([{id, answer, ambiguous, issues}]) y aplica el juicio.
// Uso: vite-node pipeline/review-files.ts -- export --family gemini --n 80 --name lote1
//      vite-node pipeline/review-files.ts -- import --name lote1 --reviewer claude-sonnet-5-5-code
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadContent } from './content-lib';
// @ts-expect-error módulo JS del pipeline
import { acquire } from './lock.mjs';
import { HEADER, applyReview, family, itemStore, judgeItem, setQuestions, setText, singleBlock, type Json } from './review-lib';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIR = join(ROOT, '.review');
const argv = process.argv.slice(2);
const cmd = argv[0];
const arg = (k: string, d?: string) => (argv.includes(`--${k}`) ? argv[argv.indexOf(`--${k}`) + 1] : d);
const name = arg('name', `lote-${Date.now()}`)!;
mkdirSync(DIR, { recursive: true });
const content = loadContent(ROOT);
const store = itemStore(ROOT);

if (cmd === 'export') {
  const fam = arg('family', 'gemini')!;
  const n = Number(arg('n', '80'));
  // Excluye lo ya exportado en otros lotes pendientes de importar.
  const taken = new Set<string>();
  for (const f of existsSync(DIR) ? (await import('node:fs')).readdirSync(DIR) : [])
    if (f.endsWith('.ids.json')) for (const id of JSON.parse(readFileSync(join(DIR, f), 'utf8'))) taken.add(id);
  const pick = content.items.filter((it) => it.status === 'review' && !it.source.reviewer && family(it.source.model) === fam && !taken.has(it.id));
  // Cuenta preguntas, no unidades: un set de lectura vale por sus 5–6 preguntas.
  const chosen: typeof pick = [];
  let q = 0;
  for (const it of pick) {
    if (q >= n) break;
    chosen.push(it);
    q += 'questions' in it ? it.questions.length : 1;
  }
  const body = chosen
    .map((it) => (it.type === 'mc' || it.type === 'grid' ? singleBlock(it) : `${setText(it, content)}\n\nPREGUNTAS:\n\n${setQuestions(it)}`))
    .join('\n\n---\n\n');
  writeFileSync(join(DIR, `${name}.md`), `${HEADER}\nEscribe la respuesta en .review/${name}.answers.json. Para preguntas de lectura o segmento, el id es "<set>:<qid>" tal como aparece en su encabezado.\n\n${body}\n`);
  writeFileSync(join(DIR, `${name}.ids.json`), JSON.stringify(chosen.map((it) => it.id)));
  console.log(`${name}: ${chosen.length} unidades (${q} preguntas) → .review/${name}.md`);
} else if (cmd === 'import') {
  if (!(await acquire(30 * 60_000))) throw new Error('el banco está ocupado (corrida diaria); reintenta después');
  const reviewer = arg('reviewer', 'claude-sonnet-5-5-code')!;
  const ids: string[] = JSON.parse(readFileSync(join(DIR, `${name}.ids.json`), 'utf8'));
  const answers: Json[] = JSON.parse(readFileSync(join(DIR, `${name}.answers.json`), 'utf8'));
  let ok = 0, flagged = 0, skipped = 0;
  for (const id of ids) {
    const it = store.load(id);
    // Si alguien lo cambió o revisó mientras tanto, no se pisa.
    if (it.status !== 'review' || it.source.reviewer) {
      skipped++;
      continue;
    }
    applyReview(it, judgeItem(it, answers), reviewer) ? flagged++ : ok++;
    store.save(it);
  }
  for (const ext of ['md', 'ids.json', 'answers.json']) renameSync(join(DIR, `${name}.${ext}`), join(DIR, `${name}.${ext}.hecho`));
  console.log(`${name}: ${ok} coinciden, ${flagged} marcados, ${skipped} omitidos`);
} else console.log('uso: review-files.ts export|import --name <lote> [--family gemini --n 80] [--reviewer …]');
