#!/usr/bin/env node
// Generación masiva de reactivos de Matemáticas con Antigravity CLI (agy) — sólo fuera de línea.
// Uso: node pipeline/generate.mjs --skill alg-lineales --type mc --n 10 [--model gemini-4-neon-high]
// (Para el banco grande, usa pipeline/daily.mjs: genera por déficit de habilidad y dificultad.)
// Todo sale con status "draft"; publicar requiere verificación + revisión.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import YAML from 'yaml';
import { askJson, batchId, bTargets, parseArgs } from './agy.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const DEFAULT_MODEL = 'gemini-4-neon-high';
const skills = YAML.parse(readFileSync(join(ROOT, 'content/skills.yaml'), 'utf8')).skills;

const SHAPES = {
  mc: `{"type":"mc","b":0.5,"stem":"...","options":["...","...","...","..."],"answer":2,"explanations":["...","...","...","..."],"solution":"...","hint":"...","check":{"answer":"Rational(3,4)","options":["Rational(1,2)","Rational(2,3)","Rational(3,4)","1"]}}`,
  grid: `{"type":"grid","b":0.5,"stem":"...","answer":"7/3","accept":["14/6"],"solution":"...","hint":"...","check":{"answer":"Rational(7,3)"}}`,
};
const TYPE_DESC = {
  mc: 'opción múltiple (mc) con 4 opciones',
  grid: 'respuesta abierta (grid): el alumno escribe el número en una rejilla de 4 columnas',
};

export function existing(skill) {
  const d = join(ROOT, 'content/items', skill);
  if (!existsSync(d)) return [];
  return readdirSync(d).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(d, f), 'utf8')));
}

/** Muestra de enunciados existentes para que el modelo no repita planteamientos. */
export function avoidList(items, n = 25, len = 110) {
  const pool = items.filter((it) => it.stem).map((it) => it.stem.replace(/\s+/g, ' ').slice(0, len));
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.length ? pool.slice(0, n).map((s) => `- ${s}…`).join('\n') : '(ninguno todavía)';
}

/** Genera reactivos de una habilidad con las dificultades pedidas (una por reactivo). */
export async function generateMath(skillId, type, bs, batch, model = DEFAULT_MODEL) {
  const skill = skills.find((s) => s.id === skillId);
  if (!skill) throw new Error(`habilidad desconocida: ${skillId}`);
  const have = existing(skillId);
  const prompt = readFileSync(join(ROOT, 'pipeline/prompts/math.md'), 'utf8')
    .replaceAll('{{N}}', String(bs.length))
    .replaceAll('{{SKILL_ID}}', skill.id)
    .replaceAll('{{SKILL_NAME}}', skill.name)
    .replaceAll('{{SKILL_DESC}}', skill.description)
    .replaceAll('{{TYPE_DESC}}', TYPE_DESC[type])
    .replaceAll('{{B_LIST}}', bs.join(', '))
    .replaceAll('{{AVOID}}', avoidList(have.filter((it) => it.type === type)))
    .replaceAll('{{SHAPE}}', SHAPES[type]);
  const raw = await askJson(prompt, model, '[');
  return saveMath(skillId, type, raw, { model, batch });
}

/** Guarda reactivos de Matemáticas (salida cruda de un modelo) con ids nuevos, en draft. */
export function saveMath(skillId, type, raw, source) {
  const dir = join(ROOT, 'content/items', skillId);
  mkdirSync(dir, { recursive: true });
  // El número se calcula justo antes de escribir (sin await entre medio): seguro con tareas en paralelo.
  const nums = existing(skillId).map((it) => Number(it.id.slice(-4)));
  let num = nums.length ? Math.max(...nums) + 1 : 1;
  for (const r of raw) {
    const id = `${skillId}-${String(num++).padStart(4, '0')}`;
    const item = {
      id,
      version: 1,
      type,
      skills: [{ id: skillId, w: 1 }],
      b: typeof r.b === 'number' ? Math.max(-3, Math.min(3, r.b)) : 0,
      status: 'draft',
      source,
      ...(type === 'mc'
        ? { stem: r.stem, options: r.options, answer: r.answer, explanations: r.explanations, solution: r.solution, hint: r.hint, check: r.check }
        : { stem: r.stem, answer: String(r.answer), accept: (r.accept ?? []).map(String), solution: r.solution, hint: r.hint, check: r.check }),
    };
    writeFileSync(join(dir, `${id}.json`), JSON.stringify(item, null, 2) + '\n');
  }
  return raw.length;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = parseArgs(process.argv.slice(2));
  const n = Number(args.n ?? 10);
  const got = await generateMath(args.skill, args.type ?? 'mc', bTargets(n), batchId(), args.model ?? DEFAULT_MODEL);
  console.log(`${got} reactivos en content/items/${args.skill} (draft)`);
}
