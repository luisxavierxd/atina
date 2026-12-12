// Revisión de otro modelo: resuelve cada reactivo A CIEGAS (sin clave ni explicaciones) con un
// modelo distinto al generador. Si no coincide con la clave o reporta ambigüedad, el reactivo
// vuelve a draft con una bandera "llm:" para revisión de Claude Code / del dueño.
// Uso: vite-node pipeline/review-llm.ts [--model claude-sonnet-5-5-medium] [--alt-model …] [--limit 200] [--concurrency 4] [--only-family gemini]
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
// @ts-expect-error módulo JS del pipeline
import { askJson, parseArgs, pool } from './agy.mjs';
import { loadContent } from './content-lib';
import { HEADER, applyReview, family, itemStore, judgeItem, setQuestions, setText, singleBlock, type Json } from './review-lib';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = parseArgs(process.argv.slice(2)) as Record<string, string>;
const MODEL = args.model ?? 'claude-sonnet-5-5-medium';
/** Revisor alterno: un reactivo nunca lo revisa la misma familia de modelos que lo generó. */
const ALT = args['alt-model'] ?? 'gemini-4-hydrogen-medium';
const reviewerFor = (generator: string) => (family(generator) === family(MODEL) ? ALT : MODEL);
const LIMIT = Number(args.limit ?? 10_000);
const CONC = Number(args.concurrency ?? 4);
const store = itemStore(ROOT);
const NO_TOOLS = '\nNo uses herramientas ni archivos.';

const content = loadContent(ROOT);
const pending = content.items
  .filter((it) => it.status === 'review' && !it.source.reviewer)
  // --only-family: sólo lo que generó esa familia (p. ej. para no gastar la cuota de la otra).
  .filter((it) => !args['only-family'] || family(it.source.model) === args['only-family'])
  .slice(0, LIMIT);

const singles = pending.filter((it) => it.type === 'mc' || it.type === 'grid');
const sets = pending.filter((it) => it.type === 'passage-set' || it.type === 'segment-set');
const tasks: (() => Promise<string>)[] = [];
let flagged = 0, ok = 0;
const record = (it: Json, answers: Json[], reviewer: string) => {
  applyReview(it, judgeItem(it, answers), reviewer) ? flagged++ : ok++;
  store.save(it);
};

// Lotes de 8 agrupados por revisor (según la familia del generador).
const byReviewer = new Map<string, typeof singles>();
for (const it of singles) {
  const r = reviewerFor(it.source.model);
  byReviewer.set(r, [...(byReviewer.get(r) ?? []), it]);
}
for (const [reviewer, group] of byReviewer)
  for (let i = 0; i < group.length; i += 8) {
    const batch = group.slice(i, i + 8).map((x) => store.load(x.id));
    tasks.push(async () => {
      const res: Json[] = await askJson(`${HEADER}${NO_TOOLS}\n\n${batch.map(singleBlock).join('\n\n')}`, reviewer, '[');
      for (const it of batch) record(it, res, reviewer);
      return `${reviewer} lote ${i / 8 + 1}`;
    });
  }
for (const s of sets) {
  tasks.push(async () => {
    const it = store.load(s.id);
    const reviewer = reviewerFor(it.source.model);
    const res: Json[] = await askJson(`${HEADER}${NO_TOOLS}\n\n${setText(it, content)}\n\nPREGUNTAS:\n\n${setQuestions(it)}`, reviewer, '[');
    record(it, res, reviewer);
    return `${it.id} (${reviewer})`;
  });
}

console.log(`revisando ${singles.length} sueltos y ${sets.length} sets (revisor ${MODEL}; alterno ${ALT} para lo que generó su misma familia)…`);
await pool(tasks.map((t) => async () => console.log('  ✓', await t())), CONC);
console.log(`listo: ${ok} coinciden, ${flagged} marcados para revisión`);
