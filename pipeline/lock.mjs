// Candado de escritura del banco: la corrida diaria y la ingesta nunca escriben a la vez
// (los ids se numeran leyendo el directorio). Un candado de más de 6 h se considera abandonado.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RUNS = join(dirname(fileURLToPath(import.meta.url)), '..', '.runs');
const LOCK = join(RUNS, 'daily.lock');
const STALE = 6 * 3600_000;

const held = () => existsSync(LOCK) && Date.now() - Number(readFileSync(LOCK, 'utf8')) < STALE;

/** Toma el candado; si está ocupado espera hasta `waitMs` (0 = no esperar). Devuelve false si no pudo. */
export async function acquire(waitMs = 0) {
  mkdirSync(RUNS, { recursive: true });
  const until = Date.now() + waitMs;
  while (held()) {
    if (Date.now() >= until) return false;
    await new Promise((r) => setTimeout(r, 30_000));
  }
  writeFileSync(LOCK, String(Date.now()));
  const release = () => rmSync(LOCK, { force: true });
  process.on('exit', release);
  process.on('SIGINT', () => process.exit(130));
  return true;
}
