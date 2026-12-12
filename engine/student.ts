import { kalmanUpdate } from './irt';
import type { EngineEvent, Normal, SkillId, SkillState } from './types';

export const DEFAULT_PRIOR: Normal = { mu: 0, sigma: 1 };

export interface StudentState {
  skills: Record<SkillId, SkillState>;
  answers: number;
  lastT: number;
}

const fresh = (prior: Normal): SkillState => ({ mu: prior.mu, sigma: prior.sigma, n: 0, correct: 0, lastSeen: 0 });

/**
 * Deriva el estado del alumno re-jugando la bitácora completa (spec: si el modelo cambia,
 * se recalcula desde cero). Ver solución o abandonar = fallo (D6); una pista no cuenta.
 * `bOverride` permite usar dificultades recalibradas sin reescribir la bitácora.
 */
export function replay(
  events: readonly EngineEvent[],
  skillIds: readonly SkillId[],
  prior: Normal = DEFAULT_PRIOR,
  bOverride?: (itemId: string) => number | undefined,
): StudentState {
  const skills: Record<SkillId, SkillState> = {};
  for (const id of skillIds) skills[id] = fresh(prior);
  let answers = 0;
  let lastT = 0;
  for (const ev of events) {
    lastT = Math.max(lastT, ev.t);
    if (ev.kind === 'answer') {
      const y: 0 | 1 = ev.correct && !ev.usedSolution ? 1 : 0;
      const b = bOverride?.(ev.itemId) ?? ev.b;
      answers++;
      for (const { id, w } of ev.skills) {
        const s = (skills[id] ??= fresh(prior));
        const next = kalmanUpdate(s, b, y, w);
        s.mu = next.mu;
        s.sigma = next.sigma;
        if (w >= 1) {
          s.n++;
          s.correct += y;
        }
        s.lastSeen = ev.t;
      }
    } else if (ev.kind === 'challenge') {
      const s = (skills[ev.skill] ??= fresh(prior));
      if (ev.passed) s.challengePassedAt = ev.t;
      else s.challengeFailedAt = ev.t;
    }
  }
  return { skills, answers, lastT };
}
