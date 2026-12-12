import { pCorrect } from './irt';

export interface Response { itemId: string; theta: number; y: 0 | 1 }
export interface Calibrated { b: number; se: number; n: number; pValue: number }

/**
 * Calibración nocturna: para cada reactivo, b̂ que resuelve Σ (y − σ(θ − b)) = 0
 * (regresión logística 1PL con θ estimado como covariable fija), por Newton.
 * Error estándar = 1 / sqrt(Σ p(1 − p)). Con pocas respuestas se encoge hacia `priorB`.
 */
export function calibrateItems(
  responses: Response[],
  priorB: (id: string) => number = () => 0,
  priorSigma = 1.5,
): Map<string, Calibrated> {
  const byItem = new Map<string, Response[]>();
  for (const r of responses) {
    const list = byItem.get(r.itemId) ?? [];
    list.push(r);
    byItem.set(r.itemId, list);
  }
  const out = new Map<string, Calibrated>();
  for (const [id, rs] of byItem) {
    const b0 = priorB(id);
    let b = b0;
    let info = 0;
    for (let iter = 0; iter < 50; iter++) {
      // log-posterior: Σ log-lik + N(b0, priorSigma²)
      let grad = -(b - b0) / priorSigma ** 2;
      info = 1 / priorSigma ** 2;
      for (const r of rs) {
        const p = pCorrect(r.theta, b);
        grad += p - r.y; // d/db de la log-verosimilitud
        info += p * (1 - p);
      }
      const step = grad / info;
      b += Math.max(-1, Math.min(1, step));
      if (Math.abs(step) < 1e-6) break;
    }
    const pValue = rs.reduce((a, r) => a + r.y, 0) / rs.length;
    out.set(id, { b, se: 1 / Math.sqrt(info), n: rs.length, pValue });
  }
  return out;
}

/**
 * Discriminación empírica (correlación punto-biserial entre acierto y θ).
 * Negativa ⇒ el reactivo pasa a `review` (retiro automático).
 */
export function pointBiserial(rs: Response[]): number {
  const n = rs.length;
  if (n < 3) return 0;
  const mt = rs.reduce((a, r) => a + r.theta, 0) / n;
  const my = rs.reduce((a, r) => a + r.y, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (const r of rs) {
    sxy += (r.theta - mt) * (r.y - my);
    sxx += (r.theta - mt) ** 2;
    syy += (r.y - my) ** 2;
  }
  return sxx === 0 || syy === 0 ? 0 : sxy / Math.sqrt(sxx * syy);
}

const GRID = Array.from({ length: 81 }, (_, i) => -4 + i * 0.1);
const PRIOR = GRID.map((t) => Math.exp(-0.5 * t * t));

/** θ por EAP en cuadrícula (prior N(0,1)) dadas respuestas y dificultades. */
export function eapTheta(resp: { b: number; y: 0 | 1 }[]): { mu: number; sigma: number } {
  const post = PRIOR.slice();
  for (const r of resp) {
    for (let g = 0; g < GRID.length; g++) {
      const p = pCorrect(GRID[g], r.b);
      post[g] *= r.y ? p : 1 - p;
    }
  }
  const z = post.reduce((a, x) => a + x, 0);
  const mu = post.reduce((a, x, g) => a + x * GRID[g], 0) / z;
  const v = post.reduce((a, x, g) => a + x * (GRID[g] - mu) ** 2, 0) / z;
  return { mu, sigma: Math.sqrt(v) };
}

export interface RawResponse { session: string; itemId: string; y: 0 | 1 }

/**
 * Recalibración mensual conjunta: alterna θ por sesión (EAP con las b actuales)
 * y b por reactivo (dado θ), agrupando por sesión. Corrige la circularidad de
 * calibrar contra θ estimado con b antiguas.
 */
export function jointCalibrate(
  raw: RawResponse[],
  initialB: (id: string) => number,
  iterations = 6,
): Map<string, Calibrated> {
  const bySession = new Map<string, RawResponse[]>();
  for (const r of raw) {
    const list = bySession.get(r.session) ?? [];
    list.push(r);
    bySession.set(r.session, list);
  }
  const b = new Map<string, number>();
  for (const r of raw) if (!b.has(r.itemId)) b.set(r.itemId, initialB(r.itemId));
  let cal = new Map<string, Calibrated>();
  for (let it = 0; it < iterations; it++) {
    const theta = new Map<string, number>();
    for (const [s, rs] of bySession) theta.set(s, eapTheta(rs.map((r) => ({ b: b.get(r.itemId)!, y: r.y }))).mu);
    cal = calibrateItems(raw.map((r) => ({ itemId: r.itemId, theta: theta.get(r.session)!, y: r.y })), initialB);
    // Fija la escala: media de b igual a la inicial (el modelo 1PL sólo identifica diferencias).
    const shift = mean([...cal.keys()].map((id) => initialB(id))) - mean([...cal.values()].map((c) => c.b));
    for (const [id, c] of cal) {
      c.b += shift;
      b.set(id, c.b);
    }
  }
  return cal;
}

const mean = (xs: number[]) => xs.reduce((a, x) => a + x, 0) / Math.max(1, xs.length);
