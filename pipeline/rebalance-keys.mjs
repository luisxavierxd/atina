// Reparte la clave de Matemáticas en A–D al 25 % cada una. Sólo mueve reactivos cuyas opciones no son
// numéricas (las numéricas van en orden ascendente): intercambia la opción correcta con la de la posición
// destino junto con su explicación y su valor en check. El enunciado, la clave y los distractores no cambian.
// Uso: node pipeline/rebalance-keys.mjs [--write]
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT = 'content/items';
const MATH = /^(alg|ari|dat|geo)/;
const LETTER_REF = /opci[oó]n [A-D]\b|inciso [A-D]\b|\([A-D]\)/;
const write = process.argv.includes('--write');

const items = [];
for (const d of fs.readdirSync(ROOT).filter((d) => MATH.test(d)))
  for (const f of fs.readdirSync(path.join(ROOT, d))) {
    const file = path.join(ROOT, d, f);
    const j = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (j.type === 'mc') items.push({ file, j });
  }

const count = [0, 0, 0, 0];
for (const { j } of items) count[j.answer]++;
const goal = Math.round(items.length / 4);
const need = count.map((c) => goal - c); // + falta, − sobra

const numeric = (j) => (j.check?.options ?? []).length > 0 && j.check.options.every((x) => !isNaN(Number(x)));
// Orden estable pero revuelto, para repartir los cambios entre habilidades.
const key = (id) => crypto.createHash('sha1').update(id).digest('hex');
const movable = items
  .filter(({ j }) => !numeric(j) && !LETTER_REF.test(JSON.stringify([j.stem, j.explanations, j.solution])))
  .sort((a, b) => key(a.j.id).localeCompare(key(b.j.id)));

const swap = (arr, a, b) => arr && ([arr[a], arr[b]] = [arr[b], arr[a]]);
const changed = [];
for (const it of movable) {
  const from = it.j.answer;
  if (need[from] >= 0) continue;
  const to = need.findIndex((n) => n > 0);
  if (to < 0) break;
  swap(it.j.options, from, to);
  swap(it.j.explanations, from, to);
  swap(it.j.check?.options, from, to);
  it.j.answer = to;
  it.j.version = (it.j.version ?? 1) + 1;
  need[from]++;
  need[to]--;
  changed.push(it);
}

const after = [0, 0, 0, 0];
for (const { j } of items) after[j.answer]++;
console.log(`reactivos de opción múltiple: ${items.length}; movibles: ${movable.length}; cambiados: ${changed.length}`);
console.log(`antes  A–D: ${count.join(' / ')}`);
console.log(`después A–D: ${after.join(' / ')}`);
if (write) {
  for (const { file, j } of changed) fs.writeFileSync(file, JSON.stringify(j, null, 2) + '\n');
  console.log('escrito');
} else console.log('(simulación; --write para guardar)');
