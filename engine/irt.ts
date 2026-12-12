import type { Normal } from './types';

/** Rasch / IRT 1PL. */
export const pCorrect = (theta: number, b: number): number => 1 / (1 + Math.exp(-(theta - b)));

/** Información de Fisher de un reactivo 1PL en θ. */
export const itemInfo = (theta: number, b: number): number => {
  const p = pCorrect(theta, b);
  return p * (1 - p);
};

/**
 * Actualización bayesiana aproximada (filtro de Kalman extendido escalar):
 * posterior ≈ N(μ + w·σ'²·(y − p), σ'²) con 1/σ'² = 1/σ² + w·p(1−p), p evaluada en μ.
 */
export function kalmanUpdate(s: Normal, b: number, y: 0 | 1, w = 1): Normal {
  if (w <= 0) return { mu: s.mu, sigma: s.sigma };
  const p = pCorrect(s.mu, b);
  const sigma2 = 1 / (1 / (s.sigma * s.sigma) + w * p * (1 - p));
  return { mu: s.mu + w * sigma2 * (y - p), sigma: Math.sqrt(sigma2) };
}

/** b que da probabilidad de acierto p a un alumno con nivel θ. */
export const bForP = (theta: number, p: number): number => theta - Math.log(p / (1 - p));
