#!/usr/bin/env node
// Generación de Lectura y Redacción con agy (fuera de línea; todo sale en draft).
// Uso: node pipeline/generate-lr.mjs --passages 30 --segments 20 --mc 40 [--model …] [--concurrency 4]
// Las referencias a líneas y los fragmentos de evidencia los calcula este script a partir de
// citas literales: el modelo nunca cuenta líneas.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import YAML from 'yaml';
import { askJson, batchId, bTargets, parseArgs, pool } from './agy.mjs';
import { avoidList } from './generate.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let MODEL = 'gemini-4-neon-high';
let BATCH = batchId();
/** Modelo y lote de esta corrida (lo llama daily.mjs o el CLI). */
export function setRun({ model, batch }) {
  if (model) MODEL = model;
  if (batch) BATCH = batch;
}

/** Títulos ya usados (lecturas o segmentos), para que el modelo no repita temas. */
function usedTitles(dir) {
  const d = join(ROOT, 'content', dir);
  if (!existsSync(d)) return '(ninguno todavía)';
  const titles = readdirSync(d)
    .filter((f) => f.endsWith('.md'))
    .map((f) => /^title:\s*"?(.+?)"?\s*$/m.exec(readFileSync(join(d, f), 'utf8'))?.[1])
    .filter(Boolean);
  for (let i = titles.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [titles[i], titles[j]] = [titles[j], titles[i]];
  }
  return titles.length ? titles.slice(0, 60).map((t) => `- ${t}`).join('\n') : '(ninguno todavía)';
}
const skills = YAML.parse(readFileSync(join(ROOT, 'content/skills.yaml'), 'utf8')).skills;
const skillIds = new Set(skills.map((s) => s.id));

const TOPICS = ['ciencias naturales', 'ciencias sociales', 'historia', 'humanidades', 'tecnología'];
const LIT_SKILLS = ['lit-sentido', 'lit-recursos', 'vocab-contexto', 'inf-inferencia', 'inf-evidencia', 'lec-idea', 'lec-estructura'];
const NOLIT_SKILLS = ['nolit-argumento', 'nolit-datos', 'vocab-contexto', 'inf-inferencia', 'inf-evidencia', 'lec-idea', 'lec-estructura'];
const SEG_TOPICS = ['el agua en la Ciudad de México', 'los ajolotes', 'la energía solar en casa', 'el maíz nativo', 'las bibliotecas públicas', 'el transporte en bicicleta', 'los volcanes de México', 'la música de banda', 'el reciclaje de electrónicos', 'las abejas sin aguijón', 'la lectura en voz alta', 'los mercados sobre ruedas', 'la astronomía maya', 'el sueño en adolescentes', 'los huertos escolares', 'la migración de la mariposa monarca', 'los videojuegos educativos', 'la sal de mar artesanal', 'los murales de la escuela', 'el voluntariado juvenil', 'los arrecifes de coral', 'la cocina de la abuela', 'las redes sociales y la atención', 'el cuidado de los perros callejeros'];

const pick = (xs) => xs[Math.floor(Math.random() * xs.length)];
const fill = (tpl, vars) => Object.entries(vars).reduce((s, [k, v]) => s.replaceAll(`{{${k}}}`, String(v)), tpl);

function nextNum(dir, prefix) {
  if (!existsSync(dir)) return 1;
  const nums = readdirSync(dir).filter((f) => f.startsWith(prefix)).map((f) => Number(f.match(/(\d{4})\.\w+$/)?.[1] ?? 0));
  return nums.length ? Math.max(...nums) + 1 : 1;
}

/** Normaliza para buscar citas: espacios, comillas y guiones tipográficos. */
const norm = (s) => s.replace(/[«»“”"]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim().toLowerCase();

/** Línea global (1-based, numeración continua entre partes) donde empieza y termina un fragmento. */
function locate(parts, fragment) {
  const flat = [];
  let n = 0;
  // Como en la UI: sólo las líneas con texto llevan número (las vacías separan párrafos).
  for (const p of parts) for (const l of p.lines) if (l.trim() !== '') flat.push({ n: ++n, text: l });
  // Concatena con espacio y recuerda los desplazamientos de cada línea.
  let joined = '';
  const starts = [];
  for (const l of flat) {
    starts.push(joined.length);
    joined += norm(l.text) + ' ';
  }
  const idx = joined.indexOf(norm(fragment));
  if (idx < 0 || !norm(fragment)) return null;
  const end = idx + norm(fragment).length - 1;
  const lineAt = (pos) => flat[starts.findLastIndex((s) => s <= pos)].n;
  return { from: lineAt(idx), to: lineAt(end) };
}

const lineRef = ({ from, to }) => (from === to ? `línea ${from}` : `líneas ${from}–${to}`);

/**
 * Cambia cada {{L:fragmento}} por su línea. Si el marcador se usa como referencia («en la
 * {{L:…}}») queda «línea N»; si ocupa el lugar de la palabra evaluada («la expresión {{L:…}}
 * significa»), se conserva el texto: «fragmento» (línea N). Comillas alrededor del marcador se absorben.
 */
export function resolveRefs(text, parts, problems) {
  return text.replace(/([«“"]?)\{\{L:([^}]+)\}\}([»”"]?)/g, (_m, _open, frag, _close, offset, whole) => {
    const r = locate(parts, frag);
    if (!r) {
      problems.push(`referencia no encontrada: «${frag}»`);
      return '(línea ?)';
    }
    const before = whole.slice(Math.max(0, offset - 12), offset);
    if (/\b(en la|en las|la|las)\s*$/i.test(before) && !_open) return lineRef(r);
    return `«${frag.trim()}» (${lineRef(r)})`;
  });
}

function toQuestion(q, parts, problems) {
  const skill = skillIds.has(q.skill) ? q.skill : (problems.push(`habilidad desconocida ${q.skill}`), 'lec-idea');
  const options = q.options.map((o) => {
    if (o && typeof o === 'object' && 'quote' in o) {
      const r = parts ? locate(parts, o.quote) : null;
      if (!r) problems.push(`cita no encontrada: «${String(o.quote).slice(0, 50)}»`);
      const range = r ? (r.from === r.to ? `Línea ${r.from}` : `Líneas ${r.from}–${r.to}`) : 'Líneas ?';
      return `${range}: «${o.quote}»`;
    }
    return parts ? resolveRefs(String(o), parts, problems) : String(o);
  });
  const fix = (s) => (parts ? resolveRefs(String(s), parts, problems) : String(s));
  return {
    qid: q.qid,
    skills: [{ id: skill, w: 1 }],
    b: Math.max(-3, Math.min(3, Number(q.b) || 0)),
    stem: fix(q.stem),
    options,
    answer: q.answer,
    explanations: q.explanations.map(fix),
    solution: fix(q.solution),
    hint: fix(q.hint),
    ...(q.evidenceFor ? { evidenceFor: q.evidenceFor } : {}),
    ...(q.operation ? { operation: q.operation } : {}),
  };
}

/**
 * Si el generador omitió `evidenceFor` en una pregunta de evidencia que dice “la pregunta
 * anterior”, la relación es la pregunta inmediata anterior.
 */
export function inferEvidence(questions) {
  questions.forEach((q, i) => {
    if (!q.evidenceFor && i > 0 && q.skills[0]?.id === 'inf-evidencia' && /anterior/i.test(q.stem)) q.evidenceFor = questions[i - 1].qid;
  });
  return questions;
}

function yamlFront(obj) {
  return `---\n${YAML.stringify(obj).trimEnd()}\n---\n`;
}

export async function makePassage(bTarget) {
  const literary = Math.random() < 0.4;
  const paired = !literary && Math.random() < 0.3;
  const topic = literary ? pick(['humanidades', 'historia', 'ciencias sociales']) : pick(TOPICS);
  const b = bTarget ?? +(Math.random() * 3 - 1.5).toFixed(1);
  const nq = paired ? 6 : 5;
  const prompt = fill(readFileSync(join(ROOT, 'pipeline/prompts/passage.md'), 'utf8'), {
    NQ: nq,
    KIND: literary ? 'literario' : 'no literario',
    TOPIC: topic,
    FORM: paired ? 'lectura doble (Texto A y Texto B sobre el mismo asunto, con posturas o enfoques distintos)' : literary ? 'lectura sencilla: fragmento narrativo (cuento) o ensayo literario' : 'lectura sencilla: artículo de divulgación o de opinión',
    B: b,
    PAIRED: paired,
    SKILLS: (literary ? LIT_SKILLS : NOLIT_SKILLS).join(', '),
    AVOID: usedTitles('passages'),
  });
  const r = await askJson(prompt, MODEL, '{');
  return savePassage(r, { kind: literary ? 'literario' : 'no literario', paired, topic });
}

/**
 * Guarda una lectura y su set (salida cruda de un modelo). Calcula los números de línea a partir
 * de las citas literales. `fallback` da tipo, forma y tema si la salida no los trae.
 */
export function savePassage(r, fallback = {}, source = { model: MODEL, batch: BATCH }) {
  const kind = r.passage.kind === 'literario' || r.passage.kind === 'no literario' ? r.passage.kind : fallback.kind ?? 'no literario';
  const paired = typeof r.passage.paired === 'boolean' ? r.passage.paired : !!fallback.paired;
  const topic = fallback.topic ?? 'humanidades';
  const problems = [];
  const parts = r.passage.parts.map((p) => ({ label: p.label, lines: p.lines.map(String) }));
  const questions = r.questions.map((q) => toQuestion(q, parts, problems));
  inferEvidence(questions);
  if (!questions.some((q) => q.evidenceFor)) problems.push('sin par de evidencia');

  const pdir = join(ROOT, 'content/passages');
  const idir = join(ROOT, 'content/items/lecturas');
  mkdirSync(pdir, { recursive: true });
  mkdirSync(idir, { recursive: true });
  const num = String(nextNum(idir, 'lectura-')).padStart(4, '0');
  const id = `lectura-${num}`;
  const meta = { id, title: r.passage.title, topic: TOPICS.includes(r.passage.topic) ? r.passage.topic : topic, kind, paired, notes: r.passage.notes ?? {}, source };
  const body = parts.map((p) => (p.label ? `## ${p.label}\n${p.lines.join('\n')}` : p.lines.join('\n'))).join('\n\n');
  writeFileSync(join(pdir, `${id}.md`), yamlFront(meta) + body + '\n');
  const item = {
    id, version: 1, type: 'passage-set', skills: [questions[0].skills[0]],
    b: +(questions.reduce((a, q) => a + q.b, 0) / questions.length).toFixed(2),
    status: 'draft', source, passageId: id, questions,
    ...(problems.length ? { flags: problems.map((p) => `gen: ${p}`) } : {}),
  };
  writeFileSync(join(idir, `${id}.json`), JSON.stringify(item, null, 2) + '\n');
  return `${id} (${meta.kind}${paired ? ', doble' : ''}, ${questions.length} preguntas${problems.length ? `, ${problems.length} problemas` : ''})`;
}

export async function makeSegment(bTarget) {
  // Con un banco grande, la mitad de los temas los elige el modelo (evitando los ya usados).
  const topic = Math.random() < 0.5 ? pick(SEG_TOPICS) : 'un tema nuevo de tu elección (ciencia, sociedad, cultura o vida escolar en México)';
  const prompt = fill(readFileSync(join(ROOT, 'pipeline/prompts/segment.md'), 'utf8'), {
    NS: 6 + Math.floor(Math.random() * 3), NQ: 4, TOPIC: topic, B: bTarget ?? +(Math.random() * 3 - 1.5).toFixed(1),
    AVOID: usedTitles('segments'),
  });
  const r = await askJson(prompt, MODEL, '{');
  return saveSegment(r);
}

/** Guarda un segmento de Redacción y su set (salida cruda de un modelo). */
export function saveSegment(r, source = { model: MODEL, batch: BATCH }) {
  const problems = [];
  const questions = r.questions.map((q) => toQuestion(q, null, problems));
  const n = r.segment.sentences.length;
  for (const q of questions) for (const o of q.options) for (const m of o.matchAll(/\((\d+)\)/g)) if (Number(m[1]) > n) problems.push(`${q.qid} cita (${m[1]}) inexistente`);
  const sdir = join(ROOT, 'content/segments');
  const idir = join(ROOT, 'content/items/segmentos');
  mkdirSync(sdir, { recursive: true });
  mkdirSync(idir, { recursive: true });
  const id = `segmento-${String(nextNum(idir, 'segmento-')).padStart(4, '0')}`;
  const body = r.segment.sentences.map((s, i) => `(${i + 1}) ${s}`).join('\n');
  writeFileSync(join(sdir, `${id}.md`), yamlFront({ id, title: r.segment.title, source }) + body + '\n');
  const item = {
    id, version: 1, type: 'segment-set', skills: [{ id: 'red-operaciones', w: 1 }],
    b: +(questions.reduce((a, q) => a + q.b, 0) / questions.length).toFixed(2),
    status: 'draft', source, segmentId: id, questions,
    ...(problems.length ? { flags: problems.map((p) => `gen: ${p}`) } : {}),
  };
  writeFileSync(join(idir, `${id}.json`), JSON.stringify(item, null, 2) + '\n');
  return `${id} (${questions.length} preguntas${problems.length ? `, ${problems.length} problemas` : ''})`;
}

export async function makeMc(skillId, bs) {
  const skill = skills.find((s) => s.id === skillId);
  const n = bs.length;
  const prevDir = join(ROOT, 'content/items', skillId);
  const prev = existsSync(prevDir) ? readdirSync(prevDir).map((f) => JSON.parse(readFileSync(join(prevDir, f), 'utf8'))) : [];
  const prompt = fill(readFileSync(join(ROOT, 'pipeline/prompts/lr-mc.md'), 'utf8'), {
    N: n, SKILL_ID: skill.id, SKILL_NAME: skill.name, SKILL_DESC: skill.description, B_LIST: bs.join(', '),
    AVOID: avoidList(prev),
  });
  const raw = await askJson(prompt, MODEL, '[');
  return saveMcItems(skillId, raw);
}

/** Guarda reactivos sueltos de Lectura y Redacción (salida cruda de un modelo). */
export function saveMcItems(skillId, raw, source = { model: MODEL, batch: BATCH }) {
  const dir = join(ROOT, 'content/items', skillId);
  mkdirSync(dir, { recursive: true });
  let num = nextNum(dir, `${skillId}-`);
  for (const r of raw) {
    const id = `${skillId}-${String(num++).padStart(4, '0')}`;
    const item = { id, version: 1, type: 'mc', skills: [{ id: skillId, w: 1 }], b: Math.max(-3, Math.min(3, Number(r.b) || 0)), status: 'draft', source, stem: r.stem, options: r.options, answer: r.answer, explanations: r.explanations, solution: r.solution, hint: r.hint };
    writeFileSync(join(dir, `${id}.json`), JSON.stringify(item, null, 2) + '\n');
  }
  return `${skillId} +${raw.length}`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = parseArgs(process.argv.slice(2));
  setRun({ model: args.model });
  const CONCURRENCY = Number(args.concurrency ?? 4);
  const tasks = [];
  for (let i = 0; i < Number(args.passages ?? 0); i++) tasks.push(() => makePassage());
  for (let i = 0; i < Number(args.segments ?? 0); i++) tasks.push(() => makeSegment());
  for (let left = Number(args.mc ?? 0); left > 0; left -= 10) {
    const n = Math.min(10, left);
    tasks.push(() => makeMc('red-cohesion', bTargets(n)));
  }
  console.log(`lote ${BATCH}: ${tasks.length} solicitudes con ${MODEL}, ${CONCURRENCY} en paralelo`);
  const done = await pool(tasks.map((t) => async () => { const r = await t(); console.log('  ✓', r); return r; }), CONCURRENCY);
  console.log(`listo: ${done.length}/${tasks.length}`);
}
