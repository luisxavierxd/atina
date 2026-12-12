#!/usr/bin/env node
// Ingesta de reactivos escritos fuera de agy (p. ej. por agentes de Claude Code) en .inbox/*.json.
// Cada archivo trae una entrada o un arreglo de entradas, con la misma forma cruda que devuelven
// los prompts de pipeline/prompts/:
//   { "kind": "math",    "skill": "dat-conteo", "type": "mc"|"grid", "items": [ … ] }
//   { "kind": "lrmc",    "skill": "red-cohesion", "items": [ … ] }
//   { "kind": "passage", "data": { "passage": { … }, "questions": [ … ] } }
//   { "kind": "segment", "data": { "segment": { … }, "questions": [ … ] } }
// Asigna ids, calcula números de línea desde las citas y deja todo en draft; luego corre los
// filtros automáticos. Los archivos procesados pasan a .runs/inbox-hecho/.
// Uso: node pipeline/ingest.mjs [--model claude-sonnet-5-5] [--no-verify]
import { readFileSync, readdirSync, renameSync, mkdirSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { batchId, parseArgs } from './agy.mjs';
import { acquire } from './lock.mjs';
import { saveMath } from './generate.mjs';
import { saveMcItems, savePassage, saveSegment } from './generate-lr.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const INBOX = join(ROOT, '.inbox');
const DONE = join(ROOT, '.runs', 'inbox-hecho');
const args = parseArgs(process.argv.slice(2));
const source = { model: args.model ?? 'claude-sonnet-5-5', batch: `${batchId()}-cc` };

if (!existsSync(INBOX) || !readdirSync(INBOX).some((f) => f.endsWith('.json'))) {
  console.log('bandeja vacía');
  process.exit(0);
}
if (!(await acquire(30 * 60_000))) {
  console.log('el banco está ocupado (corrida diaria); reintenta después');
  process.exit(0);
}
mkdirSync(DONE, { recursive: true });

const count = { math: 0, lrmc: 0, passage: 0, segment: 0, errores: 0 };
for (const f of readdirSync(INBOX).filter((f) => f.endsWith('.json')).sort()) {
  const path = join(INBOX, f);
  let entries;
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8'));
    entries = Array.isArray(parsed) ? parsed : [parsed];
  } catch (e) {
    console.log(`✗ ${f}: JSON inválido (${e.message.slice(0, 80)})`);
    count.errores++;
    continue;
  }
  for (const e of entries) {
    try {
      if (e.kind === 'math') count.math += saveMath(e.skill, e.type ?? 'mc', e.items, source);
      else if (e.kind === 'lrmc') {
        saveMcItems(e.skill ?? 'red-cohesion', e.items, source);
        count.lrmc += e.items.length;
      } else if (e.kind === 'passage') {
        console.log('  ', savePassage(e.data, {}, source));
        count.passage++;
      } else if (e.kind === 'segment') {
        console.log('  ', saveSegment(e.data, source));
        count.segment++;
      } else throw new Error(`kind desconocido: ${e.kind}`);
    } catch (err) {
      console.log(`✗ ${f}: ${String(err.message).slice(0, 160)}`);
      count.errores++;
    }
  }
  renameSync(path, join(DONE, `${Date.now()}-${f}`));
}
console.log(`ingesta ${source.batch}:`, JSON.stringify(count));

if (!args['no-verify']) {
  const run = (cmd, a) => (spawnSync(cmd, a, { cwd: ROOT, encoding: 'utf8', shell: process.platform === 'win32' }).stdout ?? '').trim().split('\n').pop();
  console.log(run('python', ['-X', 'utf8', 'pipeline/verify_math.py', '--promote']));
  console.log(run('npx', ['vite-node', 'pipeline/verify-lr.ts', '--', '--promote']));
}
