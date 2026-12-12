import { describe, it, expect } from 'vitest';
import { buildUnits, pickChallengeSet, pickToday, pickTopic, unitP, type SelectContext } from '../../engine/selector';
import { buildReview, isBlocked } from '../../engine/review';
import { mulberry32 } from '../../engine/rng';
import type { AnswerEvent, EngineItem } from '../../engine/types';

const DAY = 86_400_000;

function bank(): EngineItem[] {
  const items: EngineItem[] = [];
  for (const s of ['a', 'b', 'c']) {
    for (let i = 0; i < 60; i++) {
      const id = `${s}-${i}`;
      items.push({ id, version: 1, skills: [{ id: s, w: 1 }], b: -2.5 + (5 * i) / 60, unit: id, order: 0 });
    }
  }
  // Un set de lectura con par de evidencia
  for (let q = 0; q < 4; q++) {
    items.push({ id: `p1-q${q}`, version: 1, skills: [{ id: 'a', w: 1 }], b: 0, unit: 'p1', order: q, evidenceFor: q === 2 ? 'p1-q1' : undefined });
  }
  return items;
}

const ans = (itemId: string, t: number, correct = true): AnswerEvent => ({
  kind: 'answer', t, itemId, itemVersion: 1, skills: [{ id: 'a', w: 1 }], b: 0, correct,
  usedSolution: false, hintUsed: false, ms: 1, mode: 'today', sessionId: 's',
});

function ctx(over: Partial<SelectContext> = {}): SelectContext {
  return {
    units: buildUnits(bank()),
    state: { a: { mu: 0, sigma: 0.5, n: 10, correct: 7, lastSeen: 0 }, b: { mu: 1, sigma: 0.5, n: 10, correct: 7, lastSeen: 0 }, c: { mu: -1, sigma: 0.5, n: 10, correct: 7, lastSeen: 0 } },
    review: buildReview([]),
    skillWeight: { a: 1, b: 1, c: 1 },
    now: 100 * DAY,
    rng: mulberry32(7),
    used: new Set(),
    ...over,
  };
}

describe('selector', () => {
  it('mezcla aproximada 70/30 débil vs reto sin cola de repaso', () => {
    const c = ctx();
    const counts = { weak: 0, challenge: 0, review: 0 } as Record<string, number>;
    for (let i = 0; i < 2000; i++) counts[pickToday(c)!.bucket]++;
    // sin vencidos, el 20 % de repaso cae a débil
    expect(counts.weak / 2000).toBeGreaterThan(0.85);
    expect(counts.weak / 2000).toBeLessThan(0.95);
    expect(counts.challenge / 2000).toBeGreaterThan(0.05);
  });

  it('con vencidos, ≈20 % sale de repaso', () => {
    const events = bank().filter((i) => i.unit === i.id).slice(0, 150).map((i, k) => ans(i.id, 10 * DAY + k, false));
    const c = ctx({ review: buildReview(events) });
    let review = 0;
    for (let i = 0; i < 2000; i++) if (pickToday(c)!.bucket === 'review') review++;
    expect(review / 2000).toBeGreaterThan(0.15);
    expect(review / 2000).toBeLessThan(0.25);
  });

  it('las débiles salen más', () => {
    const c = ctx();
    const n: Record<string, number> = { a: 0, b: 0, c: 0 };
    for (let i = 0; i < 3000; i++) {
      const p = pickToday(c)!;
      if (p.bucket === 'weak') n[p.unit.skill]++;
    }
    expect(n.c).toBeGreaterThan(n.a);
    expect(n.a).toBeGreaterThan(n.b);
  });

  it('respeta la zona de P 0.70–0.85 en débil', () => {
    const c = ctx();
    for (let i = 0; i < 300; i++) {
      const p = pickToday(c)!;
      if (p.bucket !== 'weak') continue;
      const pr = unitP(c, p.unit);
      expect(pr).toBeGreaterThan(0.66);
      expect(pr).toBeLessThan(0.89);
    }
  });

  it('un set nunca se parte', () => {
    const units = buildUnits(bank());
    const p1 = units.find((u) => u.id === 'p1')!;
    expect(p1.items.map((i) => i.id)).toEqual(['p1-q0', 'p1-q1', 'p1-q2', 'p1-q3']);
  });

  it('control de exposición: 2 veces en la semana bloquea', () => {
    const now = 100 * DAY;
    const rs = buildReview([ans('a-1', now - 3 * DAY), ans('a-1', now - 2 * DAY)]);
    expect(isBlocked(rs, 'a-1', now + 60 * DAY)).toBe(false); // fuera de la semana
    const rs2 = buildReview([ans('a-1', now - 3 * DAY, false), ans('a-1', now - 1 * DAY, false)]);
    // fallos recientes: FSRS lo vence pronto, pero ya van 2 en la semana
    expect(isBlocked(rs2, 'a-1', now)).toBe(true);
  });

  it('no repite antes de su fecha FSRS', () => {
    const now = 100 * DAY;
    const rs = buildReview([ans('a-1', now - 1000)]);
    expect(isBlocked(rs, 'a-1', now)).toBe(true);
  });

  it('por tema sólo da habilidades permitidas', () => {
    const c = ctx({ allowed: new Set(['b']) });
    for (let i = 0; i < 100; i++) expect(pickTopic(c)!.unit.skill).toBe('b');
  });

  it('no repite unidades dentro de la sesión', () => {
    const c = ctx();
    const seen = new Set<string>();
    for (let i = 0; i < 100; i++) {
      const p = pickToday(c)!;
      expect(seen.has(p.unit.id)).toBe(false);
      seen.add(p.unit.id);
      c.used.add(p.unit.id);
    }
  });
});

describe('selector: habilidades dentro de sets', () => {
  it('por tema encuentra una habilidad que sólo aparece en preguntas de un set', () => {
    const items = bank().map((i) => (i.id === 'p1-q2' ? { ...i, skills: [{ id: 'evid', w: 1 }] } : i));
    const c = ctx({ units: buildUnits(items), allowed: new Set(['evid']) });
    expect(pickTopic(c)!.unit.id).toBe('p1');
  });
  it('reto de cierre junta 5 preguntas de la habilidad', () => {
    const c = ctx();
    const units = pickChallengeSet(c, 'b');
    expect(units.reduce((a, u) => a + u.items.filter((i) => i.skills[0].id === 'b').length, 0)).toBe(5);
  });
});

describe('F3: pares de evidencia', () => {
  it('ningún par de evidencia se separa en 10,000 sesiones simuladas', () => {
    const items: EngineItem[] = [];
    for (let p = 0; p < 30; p++)
      for (let q = 0; q < 5; q++)
        items.push({ id: `s${p}:q${q}`, version: 1, skills: [{ id: ['a', 'b', 'c'][q % 3], w: 1 }], b: (p % 7) - 3 + q * 0.2, unit: `s${p}`, order: q, evidenceFor: q === 3 ? `s${p}:q2` : undefined });
    for (let i = 0; i < 60; i++) items.push({ id: `x${i}`, version: 1, skills: [{ id: 'a', w: 1 }], b: i / 20 - 1.5, unit: `x${i}`, order: 0 });
    const units = buildUnits(items);
    const rng = mulberry32(99);
    let served = 0;
    for (let s = 0; s < 10_000; s++) {
      const c = ctx({ units, rng, used: new Set(), state: { a: { mu: rng() * 2 - 1, sigma: 0.6, n: 5, correct: 3, lastSeen: 0 }, b: { mu: 0, sigma: 0.6, n: 5, correct: 3, lastSeen: 0 }, c: { mu: 0, sigma: 0.6, n: 5, correct: 3, lastSeen: 0 } } });
      const order: string[] = [];
      for (let k = 0; k < 6; k++) {
        const p = pickToday(c);
        if (!p) break;
        c.used.add(p.unit.id);
        order.push(...p.unit.items.map((it) => it.id));
      }
      for (const it of items.filter((x) => x.evidenceFor)) {
        const i = order.indexOf(it.id);
        if (i < 0) continue;
        served++;
        expect(order[i - 1]).toBe(it.evidenceFor);
      }
    }
    expect(served).toBeGreaterThan(1000);
  }, 60_000);
});
