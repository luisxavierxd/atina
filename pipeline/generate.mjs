#!/usr/bin/env node
// Generación masiva de reactivos con Antigravity CLI (agy) — sólo fuera de línea.
// Uso: node pipeline/generate.mjs --skill alg-lineales --type mc --n 10 [--model gemini-4-neon-high]
//      node pipeline/generate.mjs --plan mat --per-skill 40   (genera lo que falte por habilidad)
// Todo sale con status "draft"; publicar requiere verificación + revisión.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';
import { askJson, batchId, bTargets, parseArgs, pool } from './agy.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = parseArgs(process.argv.slice(2));
const MODEL = args.model ?? 'gemini-4-neon-high';
const CONCURRENCY = Number(args.concurrency ?? 4);
const skills = YAML.parse(readFileSync(join(ROOT, 'content/skills.yaml'), 'utf8')).skills;

const SHAPES = {
  mc: `{"type":"mc","b":0.5,"stem":"...","options":["...","...","...","..."],"answer":2,"explanations":["...","...","...","..."],"solution":"...","hint":"...","check":{"answer":"Rational(3,4)","options":["Rational(1,2)","Rational(2,3)","Rational(3,4)","1"]}}`,
  grid: `{"type":"grid","b":0.5,"stem":"...","answer":"7/3","accept":["14/6"],"solution":"...","hint":"...","check":{"answer":"Rational(7,3)"}}`,
};
const TYPE_DESC = {
  mc: 'opción múltiple (mc) con 4 opciones',
  grid: 'respuesta abierta (grid): el alumno escribe el número en una rejilla de 4 columnas',
};

function itemsDir(skill) {
  const d = join(ROOT, 'content/items', skill);
  mkdirSync(d, { recursive: true });
  return d;
}
function existing(skill) {
  const d = join(ROOT, 'content/items', skill);
  if (!existsSync(d)) return [];
  return readdirSync(d).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(d, f), 'utf8')));
}
function nextNumber(skill) {
  const nums = existing(skill).map((it) => Number(it.id.slice(-4)));
  return nums.length ? Math.max(...nums) + 1 : 1;
}

async function generate(skillId, type, n, batch) {
  const skill = skills.find((s) => s.id === skillId);
  if (!skill) throw new Error(`habilidad desconocida: ${skillId}`);
  const bs = bTargets(n);
  const prompt = readFileSync(join(ROOT, 'pipeline/prompts/math.md'), 'utf8')
    .replaceAll('{{N}}', String(n))
    .replaceAll('{{SKILL_ID}}', skill.id)
    .replaceAll('{{SKILL_NAME}}', skill.name)
    .replaceAll('{{SKILL_DESC}}', skill.description)
    .replaceAll('{{TYPE_DESC}}', TYPE_DESC[type])
    .replaceAll('{{B_LIST}}', bs.join(', '))
    .replaceAll('{{SHAPE}}', SHAPES[type]);
  const raw = await askJson(prompt, MODEL, '[');
  const dir = itemsDir(skillId);
  let num = nextNumber(skillId);
  let saved = 0;
  for (const r of raw) {
    const id = `${skillId}-${String(num++).padStart(4, '0')}`;
    const item = {
      id,
      version: 1,
      type,
      skills: [{ id: skillId, w: 1 }],
      b: typeof r.b === 'number' ? Math.max(-3, Math.min(3, r.b)) : 0,
      status: 'draft',
      source: { model: MODEL, batch },
      ...(type === 'mc'
        ? { stem: r.stem, options: r.options, answer: r.answer, explanations: r.explanations, solution: r.solution, hint: r.hint, check: r.check }
        : { stem: r.stem, answer: String(r.answer), accept: (r.accept ?? []).map(String), solution: r.solution, hint: r.hint, check: r.check }),
    };
    writeFileSync(join(dir, `${id}.json`), JSON.stringify(item, null, 2) + '\n');
    saved++;
  }
  return saved;
}

const batch = batchId();

if (args.plan) {
  const perSkill = Number(args['per-skill'] ?? 40);
  const gridShare = Number(args['grid-share'] ?? 0.25);
  const chunk = Number(args.chunk ?? 10);
  const tasks = [];
  for (const s of skills.filter((s) => s.section === args.plan)) {
    const have = existing(s.id).filter((it) => it.status !== 'retired');
    const haveGrid = have.filter((it) => it.type === 'grid').length;
    const needGrid = Math.max(0, Math.round(perSkill * gridShare) - haveGrid);
    const needMc = Math.max(0, perSkill - have.length - needGrid);
    for (const [type, need] of [['mc', needMc], ['grid', needGrid]]) {
      for (let left = need; left > 0; left -= chunk) {
        const n = Math.min(chunk, left);
        tasks.push(async () => {
          const got = await generate(s.id, type, n, batch);
          console.log(`  ✓ ${s.id} ${type} +${got}`);
          return got;
        });
      }
    }
  }
  console.log(`lote ${batch}: ${tasks.length} solicitudes con ${MODEL}, ${CONCURRENCY} en paralelo`);
  const got = await pool(tasks, CONCURRENCY);
  console.log(`listo: ${got.reduce((a, b) => a + b, 0)} reactivos en draft`);
} else {
  const n = Number(args.n ?? 10);
  const got = await generate(args.skill, args.type ?? 'mc', n, batch);
  console.log(`${got} reactivos en content/items/${args.skill} (draft, lote ${batch})`);
}
