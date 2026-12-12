import { describe, it, expect } from 'vitest';
import { pCorrect, kalmanUpdate } from '../../engine/irt';
import { replay, DEFAULT_PRIOR } from '../../engine/student';
import { composite, sectionScore, subscoreScore } from '../../engine/scoring';
import { masteryLevel } from '../../engine/mastery';
import type { AnswerEvent } from '../../engine/types';

const ans = (over: Partial<AnswerEvent> = {}): AnswerEvent => ({
  kind: 'answer', t: 1, itemId: 'x', itemVersion: 1, skills: [{ id: 'a', w: 1 }], b: 0,
  correct: true, usedSolution: false, hintUsed: false, ms: 1000, mode: 'today', sessionId: 's', ...over,
});

describe('irt', () => {
  it('P = 0.5 cuando θ = b', () => expect(pCorrect(0, 0)).toBeCloseTo(0.5));
  it('P crece con θ', () => expect(pCorrect(1, 0)).toBeGreaterThan(pCorrect(0, 0)));
  it('acierto sube μ y baja σ; fallo baja μ', () => {
    const s = { mu: 0, sigma: 1 };
    const up = kalmanUpdate(s, 0, 1);
    const down = kalmanUpdate(s, 0, 0);
    expect(up.mu).toBeGreaterThan(0);
    expect(down.mu).toBeLessThan(0);
    expect(up.sigma).toBeLessThan(1);
    expect(down.sigma).toBeCloseTo(up.sigma);
  });
  it('peso 0 no cambia nada', () => expect(kalmanUpdate({ mu: 0.3, sigma: 0.8 }, 1, 1, 0)).toEqual({ mu: 0.3, sigma: 0.8 }));
  it('σ decrece monótonamente', () => {
    let s = { mu: 0, sigma: 1 };
    for (let i = 0; i < 20; i++) {
      const n = kalmanUpdate(s, 0, (i % 2) as 0 | 1);
      expect(n.sigma).toBeLessThan(s.sigma);
      s = n;
    }
  });
});

describe('student.replay', () => {
  it('bitácora vacía = priors', () => {
    const st = replay([], ['a']);
    expect(st.skills.a).toMatchObject({ mu: DEFAULT_PRIOR.mu, sigma: DEFAULT_PRIOR.sigma, n: 0 });
  });
  it('ver solución cuenta como fallo (D6)', () => {
    const withSol = replay([ans({ correct: true, usedSolution: true })], ['a']);
    const wrong = replay([ans({ correct: false })], ['a']);
    expect(withSol.skills.a.mu).toBeCloseTo(wrong.skills.a.mu);
    expect(withSol.skills.a.correct).toBe(0);
  });
  it('pista no cambia el modelo', () => {
    expect(replay([ans({ hintUsed: true })], ['a']).skills.a.mu).toBeCloseTo(replay([ans()], ['a']).skills.a.mu);
  });
  it('multi-habilidad actualiza cada una según su peso', () => {
    const st = replay([ans({ skills: [{ id: 'a', w: 1 }, { id: 'b', w: 0.5 }] })], ['a', 'b']);
    expect(st.skills.a.mu).toBeGreaterThan(st.skills.b.mu);
    expect(st.skills.b.mu).toBeGreaterThan(0);
  });
  it('es determinista', () => {
    const ev = [ans(), ans({ correct: false, t: 2 }), ans({ t: 3 })];
    expect(replay(ev, ['a'])).toEqual(replay(ev, ['a']));
  });
  it('habilidad desconocida se crea al vuelo', () => {
    expect(replay([ans({ skills: [{ id: 'z', w: 1 }] })], []).skills.z.n).toBe(1);
  });
});

describe('scoring', () => {
  const line = { center: 500, slope: 110 };
  it('θ = 0 → 500', () => expect(sectionScore({ mu: 0, sigma: 0.3 }, line, [200, 800]).score).toBe(500));
  it('recorta a la escala', () => {
    expect(sectionScore({ mu: 10, sigma: 0.3 }, line, [200, 800]).score).toBe(800);
    expect(sectionScore({ mu: -10, sigma: 0.3 }, line, [200, 800]).score).toBe(200);
  });
  it('el intervalo se angosta al bajar σ', () => {
    const wide = sectionScore({ mu: 0, sigma: 1 }, line, [200, 800]);
    const narrow = sectionScore({ mu: 0, sigma: 0.2 }, line, [200, 800]);
    expect(narrow.hi - narrow.lo).toBeLessThan(wide.hi - wide.lo);
    expect(narrow.lo).toBeLessThanOrEqual(500);
    expect(narrow.hi).toBeGreaterThanOrEqual(500);
  });
  it('subpuntaje en 10–40, redondeado', () => {
    const s = subscoreScore({ mu: 0.5, sigma: 0.4 }, { center: 25, slope: 5.5 }, [10, 40]);
    expect(s.score).toBe(28);
  });
  it('puntajes múltiplos de 10 en sección', () => {
    expect(sectionScore({ mu: 0.123, sigma: 0.3 }, line, [200, 800]).score % 10).toBe(0);
  });
});

describe('mastery', () => {
  const base = { mu: 0, sigma: 1, n: 0, correct: 0, lastSeen: 0 };
  it('Nuevo con menos de 5 respuestas', () => expect(masteryLevel({ ...base, n: 4, mu: 3, sigma: 0.1 }, 0)).toBe('nuevo'));
  it('En progreso por defecto', () => expect(masteryLevel({ ...base, n: 10, mu: 0, sigma: 0.6 }, 0)).toBe('progreso'));
  it('Competente: P ≥ 0.70 y σ ≤ 0.5', () => expect(masteryLevel({ ...base, n: 10, mu: 0.9, sigma: 0.5 }, 0)).toBe('competente'));
  it('σ alta impide Competente', () => expect(masteryLevel({ ...base, n: 10, mu: 0.9, sigma: 0.51 }, 0)).toBe('progreso'));
  it('Dominado necesita reto aprobado', () => {
    const s = { ...base, n: 30, mu: 1.8, sigma: 0.3 };
    expect(masteryLevel(s, 0)).toBe('competente');
    expect(masteryLevel({ ...s, challengePassedAt: 5 }, 0)).toBe('dominado');
  });
});

describe('scoring: compuesto con correlación', () => {
  it('sin datos, el intervalo del compuesto no se angosta por promediar muchas habilidades', () => {
    const s = { mu: 0, sigma: 1, n: 0, correct: 0, lastSeen: 0 };
    const c20 = composite(Array.from({ length: 20 }, () => ({ s, w: 1 })));
    expect(c20.sigma).toBeGreaterThan(0.8);
  });
  it('con ρ = 0 se recupera la independencia', () => {
    const s = { mu: 0, sigma: 1, n: 0, correct: 0, lastSeen: 0 };
    expect(composite([{ s, w: 1 }, { s, w: 1 }, { s, w: 1 }, { s, w: 1 }], 0, 0).sigma).toBeCloseTo(0.5);
  });
});
