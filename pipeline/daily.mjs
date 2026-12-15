#!/usr/bin/env node
// Corrida diaria del banco: genera lo que falte (según content/targets.yaml) mientras quede cuota
// de Gemini, verifica, pasa la revisión a ciegas si queda cuota de Claude y reconstruye el banco.
// Pensada para correr cada pocas horas (Programador de tareas / cron); si no hay cuota, no hace nada.
//
// Uso: node pipeline/daily.mjs [--reserve 15] [--review-reserve 20] [--max-tasks 60]
//                              [--model gemini-4-neon-high] [--reviewer claude-sonnet-5-5-medium]
//                              [--concurrency 3] [--commit]
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { batchId, parseArgs } from './agy.mjs';
import { acquire } from './lock.mjs';
import { plan, status } from './plan.mjs';
import { generateMath } from './generate.mjs';
import { makeMc, makePassage, makeSegment, setRun } from './generate-lr.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = parseArgs(process.argv.slice(2));
const RESERVE = Number(args.reserve ?? 15);
const REVIEW_RESERVE = Number(args['review-reserve'] ?? 20);
const MAX_TASKS = Number(args['max-tasks'] ?? 60);
const MODEL = args.model ?? 'gemini-4-neon-high';
const REVIEWER = args.reviewer ?? 'claude-sonnet-5-5-medium';
const GEMINI_REVIEWER = args['gemini-reviewer'] ?? 'gemini-4-hydrogen-medium';
/** Respaldo de la revisión de lo de Claude cuando Gemini no tiene cuota (Copilot CLI; --copilot-reviewer none lo apaga). */
const COPILOT_REVIEWER = args['copilot-reviewer'] === 'none' ? null : (args['copilot-reviewer'] ?? 'copilot:auto');
const CONC = Number(args.concurrency ?? 3);
const RUNS = join(ROOT, '.runs');
mkdirSync(RUNS, { recursive: true });
const log = (...a) => console.log(`[${new Date().toISOString().slice(11, 16)}]`, ...a);

// --- Candado: nunca dos escrituras del banco a la vez (corrida diaria o ingesta).
if (!(await acquire(0))) {
  log('ya hay una corrida o ingesta en curso; salgo');
  process.exit(0);
}

/** % restante de la ventana de 5 h y de la semana para un grupo de modelos de `agy usage`. */
function usage(group) {
  const agy = process.platform === 'win32' ? join(process.env.LOCALAPPDATA ?? '', 'agy/bin/agy.exe') : 'agy';
  let out = '';
  try {
    out = execFileSync(existsSync(agy) ? agy : 'agy', ['usage'], { encoding: 'utf8', timeout: 60_000 });
  } catch {
    return { five: 0, week: 0 };
  }
  const pct = (kind) => Number(new RegExp(`${group}[^\\n]*${kind} Limit Remaining\\s+(\\d+)%`).exec(out)?.[1] ?? 0);
  return { five: pct('Five Hour'), week: pct('Weekly') };
}

const quotaError = (e) => /RESOURCE_EXHAUSTED|quota|429|usage limit/i.test(String(e?.message ?? e));

async function generateRound(tasks, batch) {
  let stop = false, done = 0, items = 0;
  let i = 0;
  await Promise.all(
    Array.from({ length: CONC }, async () => {
      while (!stop && i < tasks.length) {
        const t = tasks[i++];
        try {
          if (t.kind === 'math') items += await generateMath(t.skill, t.type, t.bs, batch, MODEL);
          else if (t.kind === 'lrmc') {
            await makeMc(t.skill, t.bs);
            items += t.bs.length;
          } else if (t.kind === 'passage') {
            await makePassage(t.b);
            items += 1;
          } else {
            await makeSegment(t.b);
            items += 1;
          }
          done++;
          log('  ✓', t.kind, t.skill ?? '', t.type ?? '');
        } catch (e) {
          if (quotaError(e)) {
            log('  cuota agotada: detengo la generación');
            stop = true;
          } else log('  ✗', t.kind, t.skill ?? '', String(e.message).slice(0, 160));
        }
      }
    }),
  );
  return { done, items, stop };
}

function run(cmd, cmdArgs) {
  const r = spawnSync(cmd, cmdArgs, { cwd: ROOT, encoding: 'utf8', shell: process.platform === 'win32' });
  const out = (r.stdout ?? '') + (r.stderr ?? '');
  return out.trim().split('\n').slice(-3).join('\n');
}

const batch = batchId();
setRun({ model: MODEL, batch });
const before = status().rows.reduce((a, r) => a + Math.min(r.have, r.target), 0);
let generated = 0;

// --- 1. Generación por rondas mientras quede cuota de Gemini.
for (let round = 1, budget = MAX_TASKS; budget > 0; round++) {
  const g = usage('Gemini Models');
  if (g.five <= RESERVE || g.week <= RESERVE) {
    log(`cuota de Gemini: ${g.five} % (5 h), ${g.week} % (semana); reserva ${RESERVE} %: no genero más`);
    break;
  }
  const tasks = plan(Math.min(budget, CONC * 3));
  if (!tasks.length) {
    log('el banco ya alcanzó las metas de content/targets.yaml');
    break;
  }
  log(`ronda ${round}: ${tasks.length} tareas (Gemini ${g.five} %)`);
  const r = await generateRound(tasks, batch);
  generated += r.items;
  budget -= tasks.length;
  if (r.stop) break;
}

// --- 2. Filtros automáticos.
log('verificación de Matemáticas:', run('python', ['-X', 'utf8', 'pipeline/verify_math.py', '--promote']).split('\n').pop());
log('filtros de Lectura:', run('npx', ['vite-node', 'pipeline/verify-lr.ts', '--', '--promote']).split('\n').pop());

// --- 3. Revisión a ciegas, cruzada por familias: lo de Gemini lo revisa Claude y viceversa.
//     Cada mitad corre sólo si la familia revisora tiene cuota.
const review = (family, reviewer) =>
  log(run('npx', ['vite-node', 'pipeline/review-llm.ts', '--', '--model', reviewer, '--only-family', family, '--concurrency', String(CONC), '--limit', '400']).split('\n').pop());
const cl = usage('Claude and GPT models');
if (cl.five > REVIEW_RESERVE && cl.week > REVIEW_RESERVE) {
  log(`revisión de lo generado por Gemini con ${REVIEWER} (Claude ${cl.five} %)`);
  review('gemini', REVIEWER);
} else log(`revisión de lo generado por Gemini pospuesta: Claude ${cl.five} % (5 h), ${cl.week} % (semana)`);
const gm = usage('Gemini Models');
if (gm.five > REVIEW_RESERVE && gm.week > REVIEW_RESERVE) {
  log(`revisión de lo generado por Claude con ${GEMINI_REVIEWER} (Gemini ${gm.five} %)`);
  review('claude', GEMINI_REVIEWER);
} else if (COPILOT_REVIEWER) {
  log(`Gemini sin cuota (${gm.five} % / ${gm.week} %): revisión de lo generado por Claude con ${COPILOT_REVIEWER}`);
  review('claude', COPILOT_REVIEWER);
} else log(`revisión de lo generado por Claude pospuesta: Gemini ${gm.five} % (5 h), ${gm.week} % (semana)`);

// --- 4. Banco y reporte.
log(run('npm', ['run', 'content']).split('\n').pop());
const after = status().rows.reduce((a, r) => a + Math.min(r.have, r.target), 0);
const total = status().rows.reduce((a, r) => a + r.target, 0);
const report = { date: new Date().toISOString(), batch, generated, progress: `${after} / ${total}`, delta: after - before };
writeFileSync(join(RUNS, 'last.json'), JSON.stringify(report, null, 2));
log(`listo: +${generated} generados en el lote ${batch}; avance ${after} / ${total} (${Math.round((100 * after) / total)} %)`);

// --- 5. Commit opcional (sólo a nombre del dueño, sin atribución a agentes: regla P1).
if (args.commit) {
  run('git', ['add', 'content']);
  const msg = generated > 0 ? `contenido: lote ${batch} (+${generated} reactivos en draft/review)` : `contenido: revisión a ciegas (${batch})`;
  const r = spawnSync('git', ['commit', '-q', '-m', msg], { cwd: ROOT, encoding: 'utf8' });
  log(r.status === 0 ? 'commit hecho' : `sin commit: ${(r.stderr || r.stdout).trim().slice(0, 120)}`);
}
