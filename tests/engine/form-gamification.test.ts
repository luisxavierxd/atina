import { describe, it, expect } from 'vitest';
import { apportion, buildExamForm } from '../../engine/exam-form';
import { buildUnits } from '../../engine/selector';
import { streak, suggestedWeeklyGoal, weekKey } from '../../engine/gamification';
import { mulberry32 } from '../../engine/rng';
import type { AnswerEvent, EngineItem } from '../../engine/types';

const profile = {
  sections: [
    { id: 'lr', name: 'LR', items: 20, minutes: 30, scale: [200, 800] as [number, number], subscores: ['lit', 'red'] },
    { id: 'mat', name: 'M', items: 12, minutes: 20, scale: [200, 800] as [number, number], subscores: ['alg', 'geo'] },
  ],
  subscoreWeights: { lit: 1, red: 1, alg: 2, geo: 1 },
};
const subOf = { 'lit-a': 'lit', 'red-a': 'red', 'alg-a': 'alg', 'geo-a': 'geo' };

function items(): EngineItem[] {
  const out: EngineItem[] = [];
  for (const s of Object.keys(subOf))
    for (let i = 0; i < 30; i++) out.push({ id: `${s}-${i}`, version: 1, skills: [{ id: s, w: 1 }], b: (i - 15) / 6, unit: `${s}-${i}`, order: 0 });
  for (let p = 0; p < 4; p++)
    for (let q = 0; q < 4; q++) out.push({ id: `p${p}-q${q}`, version: 1, skills: [{ id: 'lit-a', w: 1 }], b: 2 - q, unit: `p${p}`, order: q });
  return out;
}

describe('simulacro', () => {
  it('reparte por peso', () => expect(apportion(12, { alg: 2, geo: 1 })).toEqual({ alg: 8, geo: 4 }));

  it('respeta conteos por sección y no parte sets', () => {
    const form = buildExamForm(profile, buildUnits(items()), subOf, mulberry32(1));
    expect(form.map((p) => p.questions)).toEqual([20, 12]);
    for (const p of form) {
      for (const u of p.units) if (u.id.startsWith('p')) expect(u.items.map((i) => i.order)).toEqual([0, 1, 2, 3]);
      expect(p.reduced).toBe(false);
    }
  });

  it('ordena de fácil a difícil', () => {
    const [, mat] = buildExamForm(profile, buildUnits(items()), subOf, mulberry32(2));
    const bs = mat.units.map((u) => u.items[0].b);
    expect(bs).toEqual([...bs].sort((a, b) => a - b));
  });

  it('marca forma reducida si el banco no alcanza', () => {
    const few = buildUnits(items().filter((i) => !i.id.startsWith('geo')));
    const [, mat] = buildExamForm(profile, few, subOf, mulberry32(3));
    expect(mat.reduced).toBe(true);
  });

  it('forma corta proporcional', () => {
    const form = buildExamForm(profile, buildUnits(items()), subOf, mulberry32(4), { sections: ['mat'], scale: 0.5 });
    expect(form).toHaveLength(1);
    expect(form[0].questions).toBe(6);
  });
});

const at = (y: number, m: number, d: number, h = 18) => new Date(y, m - 1, d, h).getTime();
const day = (t: number, n = 10): AnswerEvent[] =>
  Array.from({ length: n }, (_, i) => ({ kind: 'answer', t: t + i, itemId: `i${i}`, itemVersion: 1, skills: [{ id: 'a', w: 1 }], b: 0, correct: true, usedSolution: false, hintUsed: false, ms: 20_000, mode: 'today', sessionId: 's' }));

describe('racha', () => {
  it('cuenta días consecutivos', () => {
    // mié 2, jue 3, vie 4 de dic 2026
    const ev = [...day(at(2026, 12, 2)), ...day(at(2026, 12, 3)), ...day(at(2026, 12, 4))];
    expect(streak(ev, at(2026, 12, 4, 20)).current).toBe(3);
  });
  it('hoy sin actividad todavía no rompe', () => {
    const ev = [...day(at(2026, 12, 2)), ...day(at(2026, 12, 3))];
    const s = streak(ev, at(2026, 12, 4, 9));
    expect(s.current).toBe(2);
    expect(s.todayDone).toBe(false);
  });
  it('un hueco en la semana usa el comodín', () => {
    const ev = [...day(at(2026, 12, 1)), ...day(at(2026, 12, 3)), ...day(at(2026, 12, 4))];
    const s = streak(ev, at(2026, 12, 4, 20));
    expect(s.current).toBe(3);
    expect(s.freezeAvailableThisWeek).toBe(false);
  });
  it('dos huecos en la misma semana la rompen', () => {
    const ev = [...day(at(2026, 12, 1)), ...day(at(2026, 12, 4))];
    expect(streak(ev, at(2026, 12, 4, 20)).current).toBe(1);
  });
  it('menos de 10 reactivos y menos de 10 min no cuenta', () => {
    expect(streak(day(at(2026, 12, 4), 5), at(2026, 12, 4, 20)).current).toBe(0);
  });
  it('semana inicia en lunes', () => expect(weekKey(at(2026, 12, 6))).toBe('2026-11-30'));
  it('mejor racha recuerda el pasado', () => {
    const ev = [1, 2, 3, 4, 5, 6, 7, 8].flatMap((d) => day(at(2026, 11, d)));
    expect(streak(ev, at(2026, 12, 4)).best).toBe(8);
  });
});

describe('meta semanal', () => {
  it('reparte lo restante entre semanas', () => {
    const now = at(2026, 12, 1);
    expect(suggestedWeeklyGoal(400, now, now + 10 * 7 * 86_400_000)).toBe(40);
    expect(suggestedWeeklyGoal(0, now, null)).toBe(30);
  });
});

describe('racha: comodín sin día previo no se gasta', () => {
  it('dos huecos dejan el comodín disponible', () => {
    const ev = [...day(at(2026, 12, 1)), ...day(at(2026, 12, 4))];
    expect(streak(ev, at(2026, 12, 4, 20)).freezeAvailableThisWeek).toBe(true);
  });
});

describe('racha: comodín antes de practicar hoy', () => {
  it('ayer sin práctica y hoy aún no: el comodín mantiene la racha visible', () => {
    // practicó lun 30 nov y mar 1 dic; mié 2 nada; jue 3 por la mañana aún nada
    const ev = [...day(at(2026, 11, 30)), ...day(at(2026, 12, 1))];
    const s = streak(ev, at(2026, 12, 3, 9));
    expect(s.current).toBe(2);
    expect(s.freezesUsed).toEqual(['2026-12-02']);
  });
});
