// Validador de respuesta abierta (rejilla de 4 columnas, reglas PAA):
// sólo positivos; entero, decimal o fracción (impropia sí, mixta no); sin radicales;
// si la clave no cabe exacta en 4 columnas, el decimal debe usar la precisión máxima
// (2/3 acepta .666 y .667, no .66 ni .67).

export const GRID_COLUMNS = 4;

interface Rat { n: bigint; d: bigint }

const gcd = (a: bigint, b: bigint): bigint => (b === 0n ? (a < 0n ? -a : a) : gcd(b, a % b));
const norm = ({ n, d }: Rat): Rat => {
  const g = gcd(n, d) || 1n;
  return { n: n / g, d: d / g };
};
const eq = (a: Rat, b: Rat) => a.n * b.d === b.n * a.d;

function parseRational(s: string): Rat | null {
  if (/^\d+\/\d+$/.test(s)) {
    const [a, b] = s.split('/');
    const d = BigInt(b);
    return d === 0n ? null : norm({ n: BigInt(a), d });
  }
  if (/^\d*\.?\d*$/.test(s) && /\d/.test(s)) {
    const [i, f = ''] = s.split('.');
    const d = 10n ** BigInt(f.length);
    return norm({ n: BigInt(i || '0') * d + BigInt(f || '0'), d });
  }
  return null;
}

export interface GridValidity { ok: boolean; reason?: string }

/** Validación en vivo de lo que el alumno escribe en la rejilla. */
export function isValidGridEntry(raw: string): GridValidity {
  const s = raw.trim();
  if (s === '') return { ok: false, reason: 'Escribe una respuesta.' };
  if (s.includes('-')) return { ok: false, reason: 'La rejilla no admite negativos.' };
  if (/\s/.test(s)) return { ok: false, reason: 'No se admiten números mixtos: usa fracción impropia (3/2).' };
  if (/[√^]|sqrt/i.test(s)) return { ok: false, reason: 'No se admiten radicales: usa decimal o fracción.' };
  if (!/^[0-9./]+$/.test(s)) return { ok: false, reason: 'Sólo dígitos, punto y diagonal.' };
  if (s.length > GRID_COLUMNS) return { ok: false, reason: `Máximo ${GRID_COLUMNS} columnas.` };
  const dots = s.split('.').length - 1;
  const slashes = s.split('/').length - 1;
  if (dots + slashes > 1) return { ok: false, reason: 'Usa un solo punto o una sola diagonal.' };
  if (slashes === 1 && !/^\d+\/\d+$/.test(s)) return { ok: false, reason: 'Fracción incompleta.' };
  if (dots === 1 && !/\d/.test(s)) return { ok: false, reason: 'Decimal incompleto.' };
  if (parseRational(s) === null) return { ok: false, reason: 'No se puede dividir entre cero.' };
  return { ok: true };
}

/** Decimal exacto de r sin cero inicial, o null si no termina en pocas cifras. */
function exactDecimal(r: Rat): string | null {
  let d = r.d;
  let twos = 0, fives = 0;
  while (d % 2n === 0n) { d /= 2n; twos++; }
  while (d % 5n === 0n) { d /= 5n; fives++; }
  if (d !== 1n) return null;
  const k = Math.max(twos, fives);
  const scaled = (r.n * 10n ** BigInt(k)) / r.d;
  const str = scaled.toString().padStart(k + 1, '0');
  const ip = str.slice(0, str.length - k);
  const fp = str.slice(str.length - k);
  const intPart = ip === '0' ? '' : ip;
  return k === 0 ? ip : `${intPart}.${fp}`;
}

/** ¿El decimal escrito es una aproximación de precisión máxima de la clave? */
function isMaxPrecisionDecimal(entry: string, key: Rat): boolean {
  const [ipRaw, fp = ''] = entry.split('.');
  const ip = ipRaw === '0' ? '' : ipRaw;
  const keyInt = key.n / key.d;
  const keyIntStr = keyInt === 0n ? '' : keyInt.toString();
  if (ip !== keyIntStr) return false;
  const maxDec = GRID_COLUMNS - keyIntStr.length - 1;
  if (maxDec < 1 || fp.length !== maxDec || ipRaw.length + 1 + fp.length > GRID_COLUMNS) return false;
  const p = 10n ** BigInt(maxDec);
  const scaled = key.n * p;
  const trunc = scaled / key.d;
  const round = (2n * scaled + key.d) / (2n * key.d);
  const got = BigInt((ip || '0') + fp) - keyInt * p;
  const base = keyInt * p;
  return base + got === trunc || base + got === round;
}

export interface GridResult { correct: boolean; valid: boolean; reason?: string }

/** Califica una respuesta de rejilla contra la clave y sus equivalentes aceptados. */
export function checkGrid(entry: string, answer: string, accept: string[] = []): GridResult {
  const v = isValidGridEntry(entry);
  if (!v.ok) return { correct: false, valid: false, reason: v.reason };
  const s = entry.trim();
  const val = parseRational(s)!;
  for (const keyStr of [answer, ...accept]) {
    const key = parseRational(keyStr.trim());
    if (!key) continue;
    if (eq(val, key)) return { correct: true, valid: true };
    if (s.includes('.')) {
      const exact = exactDecimal(key);
      const fits = exact !== null && exact.length <= GRID_COLUMNS;
      if (!fits && isMaxPrecisionDecimal(s, key)) return { correct: true, valid: true };
    }
  }
  return { correct: false, valid: true };
}
