// Utilidades compartidas para llamar a Antigravity CLI (agy) en modo no interactivo.
import { spawn } from 'node:child_process';
import { mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

export function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) continue;
    const next = argv[i + 1];
    out[argv[i].slice(2)] = next === undefined || next.startsWith('--') ? true : next;
  }
  return out;
}

/** Ejecuta un prompt en agy (sin shell; el prompt va como argumento) y devuelve stdout. */
export function runAgy(prompt, model) {
  return new Promise((resolve, reject) => {
    const cwd = join(tmpdir(), 'agy-gen');
    mkdirSync(cwd, { recursive: true });
    const exe = process.platform === 'win32' ? join(process.env.LOCALAPPDATA ?? '', 'agy/bin/agy.exe') : 'agy';
    const p = spawn(existsSync(exe) ? exe : 'agy', ['-p', prompt, '--model', model, '--print-timeout', '900s'], { cwd });
    let out = '', err = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err += d));
    p.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(`agy salió con ${code}: ${err.slice(0, 500)}`))));
    p.stdin.end();
  });
}

/** Extrae el primer valor JSON (objeto o arreglo) de la salida del modelo. */
export function extractJson(text, open = '[') {
  const close = open === '[' ? ']' : '}';
  const start = text.indexOf(open);
  const end = text.lastIndexOf(close);
  if (start < 0 || end < start) throw new Error('sin JSON en la salida');
  return JSON.parse(text.slice(start, end + 1));
}

/** runAgy + extractJson con reintentos. */
export async function askJson(prompt, model, open = '[', attempts = 3) {
  for (let a = 1; ; a++) {
    try {
      return extractJson(await runAgy(prompt, model), open);
    } catch (e) {
      if (a >= attempts) throw e;
      console.warn(`  reintento ${a}: ${e.message}`);
    }
  }
}

/** Ejecuta tareas asíncronas con k en paralelo; los errores se registran y no detienen el resto. */
export async function pool(tasks, k) {
  const results = [];
  let i = 0;
  await Promise.all(
    Array.from({ length: k }, async () => {
      while (i < tasks.length) {
        const t = tasks[i++];
        try {
          results.push(await t());
        } catch (e) {
          console.error('  ✗', e.message);
        }
      }
    }),
  );
  return results;
}

export const batchId = () => `${new Date().toISOString().slice(0, 10)}-${Math.random().toString(36).slice(2, 6)}`;

/** Dificultades repartidas entre −2 y 2 con algo de ruido. */
export function bTargets(n) {
  return Array.from({ length: n }, (_, i) => +(-2 + (4 * (i + 0.5)) / n + (Math.random() - 0.5) * 0.4).toFixed(1));
}
