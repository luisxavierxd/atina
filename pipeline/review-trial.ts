// Prueba de un revisor nuevo SIN tocar el banco: le da a resolver a ciegas reactivos de una familia
// que ya revisó otro modelo y reporta cuántos coinciden con la clave.
// Uso: vite-node pipeline/review-trial.ts -- --model copilot:auto --family claude --n 20
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
// @ts-expect-error módulo JS del pipeline
import { askJson, parseArgs, pool } from './agy.mjs';
import { loadContent } from './content-lib';
import { HEADER, family, judgeItem, setQuestions, setText, singleBlock, type Json } from './review-lib';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = parseArgs(process.argv.slice(2)) as Record<string, string>;
const MODEL = args.model ?? 'copilot:auto';
const N = Number(args.n ?? 20);
const content = loadContent(ROOT);
const NO_TOOLS = '\nNo uses herramientas ni archivos.';

const done = content.items.filter((it) => it.source.reviewer && family(it.source.model) === (args.family ?? 'claude'));
// Mitad sueltos (Matemáticas / cohesión) y mitad un set de lectura o segmento, contando preguntas.
const singles = done.filter((it) => it.type === 'mc' || it.type === 'grid').sort(() => Math.random() - 0.5).slice(0, Math.ceil(N / 2)) as Json[];
const sets: Json[] = [];
for (const s of done.filter((it) => 'questions' in it).sort(() => Math.random() - 0.5) as Json[]) {
  if (sets.reduce((a, x) => a + x.questions.length, 0) >= N / 2) break;
  sets.push(s);
}

let ok = 0, bad = 0;
const problems: string[] = [];
const tally = (it: Json, res: Json[]) => {
  const probs = judgeItem(it, res).filter((p) => !p.includes('nota:'));
  const total = 'questions' in it ? it.questions.length : 1;
  const wrong = 'questions' in it ? new Set(probs.map((p) => p.split(':')[0])).size : probs.length ? 1 : 0;
  bad += wrong;
  ok += total - wrong;
  for (const p of probs) problems.push(`${it.id} ${p}`);
};
const tasks = [
  ...Array.from({ length: Math.ceil(singles.length / 8) }, (_, i) => async () => {
    const b = singles.slice(i * 8, i * 8 + 8);
    const res: Json[] = await askJson(`${HEADER}${NO_TOOLS}\n\n${b.map(singleBlock).join('\n\n')}`, MODEL, '[');
    for (const it of b) tally(it, res);
    return `sueltos ${i + 1}`;
  }),
  ...sets.map((it) => async () => {
    tally(it, await askJson(`${HEADER}${NO_TOOLS}\n\n${setText(it as never, content)}\n\nPREGUNTAS:\n\n${setQuestions(it)}`, MODEL, '['));
    return it.id;
  }),
];
await pool(tasks.map((t) => async () => console.log('  ✓', await t())), 2);
console.log(`${MODEL}: ${ok} coinciden, ${bad} no (sobre preguntas ya aprobadas por otro revisor)`);
for (const p of problems) console.log('  ·', p.slice(0, 220));
