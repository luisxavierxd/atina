import type { Unit } from './selector';
import type { ExamProfile, SkillId } from './types';

export interface FormPart {
  sectionId: string;
  minutes: number;
  units: Unit[];
  /** Número de preguntas (los sets cuentan cada pregunta). */
  questions: number;
  target: number;
  /** El banco no alcanzó para la forma completa. */
  reduced: boolean;
}

const size = (u: Unit) => u.items.length;
const meanB = (u: Unit) => u.items.reduce((a, it) => a + it.b, 0) / u.items.length;

function shuffle<T>(xs: T[], rng: () => number): T[] {
  const a = xs.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Reparte n entre subpartes según su peso (método del mayor residuo). */
export function apportion(n: number, weights: Record<string, number>): Record<string, number> {
  const keys = Object.keys(weights);
  const W = keys.reduce((a, k) => a + weights[k], 0);
  const raw = keys.map((k) => ({ k, x: (n * weights[k]) / W }));
  const out: Record<string, number> = Object.fromEntries(raw.map((r) => [r.k, Math.floor(r.x)]));
  let left = n - Object.values(out).reduce((a, b) => a + b, 0);
  for (const r of raw.sort((a, b) => (b.x % 1) - (a.x % 1))) {
    if (left-- <= 0) break;
    out[r.k]++;
  }
  return out;
}

/**
 * Arma un simulacro desde el perfil: por sección, conteo balanceado por subparte,
 * sets completos, orden de fácil a difícil (los sets conservan el orden del texto).
 * `scale` < 1 arma una forma corta proporcional (p. ej. 0.5 = media sección).
 */
export function buildExamForm(
  profile: Pick<ExamProfile, 'sections' | 'subscoreWeights'>,
  units: Unit[],
  subscoreOf: Record<SkillId, string>,
  rng: () => number,
  opts: { sections?: string[]; scale?: number } = {},
): FormPart[] {
  const scale = opts.scale ?? 1;
  const parts: FormPart[] = [];
  for (const sec of profile.sections) {
    if (opts.sections && !opts.sections.includes(sec.id)) continue;
    const target = Math.max(1, Math.round(sec.items * scale));
    const weights = Object.fromEntries(sec.subscores.map((s) => [s, profile.subscoreWeights[s] ?? 1]));
    const quota = apportion(target, weights);
    const chosen: Unit[] = [];
    let reduced = false;
    for (const sub of sec.subscores) {
      let need = quota[sub];
      const pool = shuffle(units.filter((u) => subscoreOf[u.skill] === sub), rng);
      // Estratifica por dificultad: alterna entre tercios para cubrir la escala.
      pool.sort((a, b) => meanB(a) - meanB(b));
      const thirds = [pool.filter((_, i) => i % 3 === 0), pool.filter((_, i) => i % 3 === 1), pool.filter((_, i) => i % 3 === 2)].map((t) => shuffle(t, rng));
      let k = 0;
      while (need > 0 && thirds.some((t) => t.length)) {
        const t = thirds[k++ % 3];
        const idx = t.findIndex((u) => size(u) <= need);
        if (idx < 0) {
          t.length = 0;
          continue;
        }
        const [u] = t.splice(idx, 1);
        chosen.push(u);
        need -= size(u);
      }
      if (need > 0) reduced = true;
    }
    chosen.sort((a, b) => meanB(a) - meanB(b));
    parts.push({
      sectionId: sec.id,
      minutes: Math.max(5, Math.round(sec.minutes * scale)),
      units: chosen,
      questions: chosen.reduce((a, u) => a + size(u), 0),
      target,
      reduced,
    });
  }
  return parts;
}
