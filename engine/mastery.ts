import { pCorrect } from './irt';
import type { SkillState } from './types';

export type Mastery = 'nuevo' | 'progreso' | 'competente' | 'dominado';
export const MASTERY_ORDER: Mastery[] = ['nuevo', 'progreso', 'competente', 'dominado'];
export const MASTERY_LABEL: Record<Mastery, string> = {
  nuevo: 'Nuevo',
  progreso: 'En progreso',
  competente: 'Competente',
  dominado: 'Dominado',
};

/** Umbrales iniciales del spec (G1); se ajustan con simulación y datos reales. */
export const MASTERY_RULES = { minAnswers: 5, competentP: 0.7, competentSigma: 0.5, masterP: 0.85, masterSigma: 0.35 };

export function masteryLevel(s: SkillState, typicalB: number, rules = MASTERY_RULES): Mastery {
  if (s.n < rules.minAnswers) return 'nuevo';
  const p = pCorrect(s.mu, typicalB);
  const passed = s.challengePassedAt !== undefined && (s.challengeFailedAt === undefined || s.challengePassedAt > s.challengeFailedAt);
  if (p >= rules.masterP && s.sigma <= rules.masterSigma && passed) return 'dominado';
  if (p >= rules.competentP && s.sigma <= rules.competentSigma) return 'competente';
  return 'progreso';
}
