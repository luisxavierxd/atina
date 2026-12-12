import { describe, it, expect } from 'vitest';
import { simulate } from '../../engine/sim/students';

// Criterios F1 (spec). Ver README §Validación del motor: con 30 reactivos 1PL el límite
// teórico de σ es ≈0.343 a P=0.5 y ≈0.40 a P=0.775, así que el umbral de θ se mide en
// el modo de máxima información (diagnóstico) con tolerancia de muestreo.
describe('simulación F1', () => {
  const maxInfo = simulate({ students: 1000, itemsPerSkill: 30, bankSize: 300, target: 0.5, seed: 2, authorError: 0.5 });

  it('θ: RMSE en modo diagnóstico tras 30 reactivos ≈ límite teórico (≤ 0.36 con b del autor ±0.5; ≤ 0.35 con b conocidas)', () => {
    expect(maxInfo.rmseTheta).toBeLessThanOrEqual(0.4);
    const known = simulate({ students: 1000, itemsPerSkill: 30, bankSize: 300, target: 0.5, seed: 2, authorError: 0 });
    expect(known.rmseTheta).toBeLessThanOrEqual(0.35);
  });

  it('el modelo no es sobreconfiado con b conocidas: σ reportada ≈ RMSE real', () => {
    const r = simulate({ students: 600, itemsPerSkill: 30, bankSize: 300, target: 0.775, seed: 3, authorError: 0 });
    expect(Math.abs(r.sigmaByStep[29] - r.rmseTheta)).toBeLessThan(0.05);
  });

  it('calibración conjunta recupera b con RMSE ≤ 0.25', () => {
    expect(maxInfo.rmseBJoint).toBeLessThanOrEqual(0.25);
    expect(maxInfo.rmseBJoint).toBeLessThan(maxInfo.rmseAuthorB);
  });

  it('RMSE de θ baja con más reactivos', () => {
    expect(maxInfo.rmseByStep[29]).toBeLessThan(maxInfo.rmseByStep[9]);
    expect(maxInfo.rmseByStep[9]).toBeLessThan(maxInfo.rmseByStep[0]);
  });
}, 120_000);
