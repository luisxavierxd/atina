import type { ExamProfile, Normal, ScoreLine, SkillId, SkillState, Skill } from './types';

export interface ScoreBand { score: number; lo: number; hi: number }

const Z90 = 1.645;
const clamp = (x: number, [lo, hi]: [number, number]) => Math.min(hi, Math.max(lo, x));

function band(n: Normal, line: ScoreLine, scale: [number, number], step: number): ScoreBand {
  const r = (x: number) => Math.round(x / step) * step;
  const mid = line.center + line.slope * n.mu;
  const half = Z90 * line.slope * n.sigma;
  return { score: clamp(r(mid), scale), lo: clamp(r(mid - half), scale), hi: clamp(r(mid + half), scale) };
}

/** Puntaje estimado de sección (200–800, múltiplos de 10) con intervalo de 90 %. */
export const sectionScore = (n: Normal, line: ScoreLine, scale: [number, number]) => band(n, line, scale, 10);
/** Subpuntaje (10–40, enteros) con intervalo de 90 %. */
export const subscoreScore = (n: Normal, line: ScoreLine, scale: [number, number]) => band(n, line, scale, 1);

/**
 * Combina habilidades en un nivel compuesto: media ponderada de μ y σ de la media
 * (suponiendo independencia), con piso para no prometer más precisión de la real.
 */
export function composite(states: { s: SkillState; w: number }[], floor = 0.15): Normal {
  const W = states.reduce((a, x) => a + x.w, 0);
  if (W === 0) return { mu: 0, sigma: 1 };
  const mu = states.reduce((a, x) => a + x.w * x.s.mu, 0) / W;
  const v = states.reduce((a, x) => a + (x.w * x.s.sigma) ** 2, 0) / (W * W);
  return { mu, sigma: Math.max(floor, Math.sqrt(v)) };
}

export interface ExamEstimate {
  total: ScoreBand;
  sections: Record<string, ScoreBand & { theta: Normal }>;
  subscores: Record<string, ScoreBand & { theta: Normal }>;
}

/** Puntaje estimado del examen completo desde el estado por habilidad. */
export function estimateExam(profile: ExamProfile, skills: Skill[], state: Record<SkillId, SkillState>): ExamEstimate {
  const sections: ExamEstimate['sections'] = {};
  const subscores: ExamEstimate['subscores'] = {};
  const fallback: SkillState = { mu: 0, sigma: 1, n: 0, correct: 0, lastSeen: 0 };
  for (const sec of profile.sections) {
    const subParts: { s: SkillState; w: number }[] = [];
    for (const sub of sec.subscores) {
      const members = skills.filter((k) => k.subscore === sub);
      const th = composite(members.map((k) => ({ s: state[k.id] ?? fallback, w: 1 })));
      subscores[sub] = { ...subscoreScore(th, profile.scoreMap.subscore, profile.subscoreScale), theta: th };
      subParts.push({ s: { ...fallback, mu: th.mu, sigma: th.sigma }, w: profile.subscoreWeights[sub] ?? 1 });
    }
    const th = composite(subParts);
    sections[sec.id] = { ...sectionScore(th, profile.scoreMap.section, sec.scale), theta: th };
  }
  const parts = Object.values(sections);
  const total: ScoreBand = {
    score: parts.reduce((a, p) => a + p.score, 0),
    // Las partes son independientes: el intervalo total suma en cuadratura.
    lo: 0,
    hi: 0,
  };
  const halfSq = parts.reduce((a, p) => a + ((p.hi - p.lo) / 2) ** 2, 0);
  const half = Math.round(Math.sqrt(halfSq) / 10) * 10;
  total.lo = Math.max(profile.total[0], total.score - half);
  total.hi = Math.min(profile.total[1], total.score + half);
  return { total, sections, subscores };
}
