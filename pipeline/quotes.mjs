// Cambia las comillas angulares por comillas inglesas, como se usan en México y en la PAA:
// «…» → “…”, y lo citado dentro de una cita → ‘…’. Cada cadena del JSON (o cada archivo .md) se procesa
// por separado; si las comillas no cuadran, se reporta y no se toca.
// Uso: node pipeline/quotes.mjs [--write]
import fs from 'node:fs';
import path from 'node:path';

const write = process.argv.includes('--write');
let files = 0;
let strings = 0;
const bad = [];

function convert(s, where) {
  if (!/[«»]/.test(s)) return s;
  let depth = 0;
  let out = '';
  for (const ch of s) {
    if (ch === '«' || (ch === '“' && depth > 0)) out += depth++ === 0 ? '“' : '‘';
    else if (ch === '»' || (ch === '”' && depth > 1)) {
      if (depth === 0) return bad.push(where), s;
      out += --depth === 0 ? '”' : '’';
    } else out += ch;
  }
  if (depth !== 0) return bad.push(where), s;
  strings++;
  return out;
}

const walk = (v, where) =>
  typeof v === 'string' ? convert(v, where) : Array.isArray(v) ? v.map((x) => walk(x, where)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, where)])) : v;

function* all(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* all(p);
    else yield p;
  }
}

for (const file of all('content')) {
  const raw = fs.readFileSync(file, 'utf8');
  if (!/[«»]/.test(raw)) continue;
  let next;
  if (file.endsWith('.json')) next = JSON.stringify(walk(JSON.parse(raw), file), null, 2) + (raw.endsWith('\n') ? '\n' : '');
  else next = convert(raw, file);
  if (next !== raw) {
    files++;
    if (write) fs.writeFileSync(file, next);
  }
}
console.log(`archivos: ${files}; cadenas: ${strings}; sin cuadrar: ${bad.length}`);
for (const b of [...new Set(bad)]) console.log('  ✗', b);
if (!write) console.log('(simulación; --write para guardar)');
