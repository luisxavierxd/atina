import { pCorrect } from './irt';
import { dueItems, isBlocked, type ReviewState } from './review';
import type { EngineItem, SkillId, SkillState } from './types';

/** Unidad indivisible para el motor: un reactivo suelto o un set completo (lectura/segmento). */
export interface Unit {
  id: string;
  items: EngineItem[];
  /** Habilidad principal (la de mayor peso del primer reactivo). */
  skill: SkillId;
}

export type Bucket = 'weak' | 'review' | 'challenge' | 'topic' | 'diagnostic';

export const TARGET = { lo: 0.7, hi: 0.85, mid: 0.775, challenge: 0.55, closing: 0.5 } as const;
export const MIX = { weak: 0.7, review: 0.2, challenge: 0.1 } as const;

export interface SelectContext {
  units: Unit[];
  state: Record<SkillId, SkillState>;
  review: ReviewState;
  /** Peso de cada habilidad en el examen. */
  skillWeight: Record<SkillId, number>;
  now: number;
  rng: () => number;
  /** Unidades ya usadas en esta sesión. */
  used: Set<string>;
  /** Por tema: habilidades permitidas. */
  allowed?: Set<SkillId>;
}

/** Agrupa reactivos en unidades; los sets conservan el orden del texto. */
export function buildUnits(items: EngineItem[]): Unit[] {
  const byUnit = new Map<string, EngineItem[]>();
  for (const it of items) {
    const list = byUnit.get(it.unit) ?? [];
    list.push(it);
    byUnit.set(it.unit, list);
  }
  return [...byUnit.entries()].map(([id, list]) => {
    list.sort((a, b) => a.order - b.order);
    const first = list[0].skills.reduce((a, b) => (b.w > a.w ? b : a));
    return { id, items: list, skill: first.id };
  });
}

const muOf = (ctx: SelectContext, id: SkillId) => ctx.state[id]?.mu ?? 0;

/** Probabilidad media de acierto del alumno en la unidad. */
export function unitP(ctx: Pick<SelectContext, 'state'>, u: Unit): number {
  let s = 0;
  for (const it of u.items) {
    const primary = it.skills.reduce((a, b) => (b.w > a.w ? b : a));
    s += pCorrect(ctx.state[primary.id]?.mu ?? 0, it.b);
  }
  return s / u.items.length;
}

/** Todas las habilidades que evalúa una unidad (en un set, las de cada pregunta). */
export const unitSkills = (u: Unit): Set<SkillId> => new Set(u.items.flatMap((it) => it.skills.map((s) => s.id)));
const hasSkill = (u: Unit, s: SkillId) => u.items.some((it) => it.skills.some((k) => k.id === s));

function eligible(ctx: SelectContext, u: Unit): boolean {
  if (ctx.used.has(u.id)) return false;
  if (ctx.allowed && ![...unitSkills(u)].some((s) => ctx.allowed!.has(s))) return false;
  return !u.items.some((it) => isBlocked(ctx.review, it.id, ctx.now));
}

function weightedPick<T>(xs: T[], w: (x: T) => number, rng: () => number): T | undefined {
  const ws = xs.map(w);
  const total = ws.reduce((a, b) => a + b, 0);
  if (!(total > 0)) return xs[0];
  let r = rng() * total;
  for (let i = 0; i < xs.length; i++) {
    r -= ws[i];
    if (r <= 0) return xs[i];
  }
  return xs[xs.length - 1];
}

/** Habilidad débil: probabilidad ∝ peso en el examen · e^(−μ/τ). */
function pickSkill(ctx: SelectContext, candidates: Unit[], tau = 0.6): SkillId | undefined {
  let skills = [...new Set(candidates.flatMap((u) => [...unitSkills(u)]))];
  if (ctx.allowed) skills = skills.filter((s) => ctx.allowed!.has(s));
  return weightedPick(skills, (s) => (ctx.skillWeight[s] ?? 1) * Math.exp(-muOf(ctx, s) / tau), ctx.rng);
}

/** Unidad con P más cercana al objetivo; desempata al azar entre las 3 mejores. */
function closestTo(ctx: SelectContext, units: Unit[], target: number): Unit | undefined {
  if (units.length === 0) return undefined;
  const scored = units.map((u) => ({ u, d: Math.abs(unitP(ctx, u) - target) })).sort((a, b) => a.d - b.d);
  const top = scored.filter((x) => x.d <= scored[0].d + 0.03).slice(0, 3);
  return top[Math.floor(ctx.rng() * top.length)].u;
}

export interface Selection { unit: Unit; bucket: Bucket }

/** Sesión de hoy: 70 % habilidades débiles, 20 % repaso FSRS, 10 % reto. */
export function pickToday(ctx: SelectContext): Selection | null {
  const pool = ctx.units.filter((u) => eligible(ctx, u));
  if (pool.length === 0) return null;
  const r = ctx.rng();
  if (r >= MIX.weak && r < MIX.weak + MIX.review) {
    const due = new Set(dueItems(ctx.review, ctx.now));
    const dueUnits = pool.filter((u) => u.items.some((it) => due.has(it.id)));
    if (dueUnits.length) return { unit: dueUnits[0], bucket: 'review' };
  }
  const challenge = r >= MIX.weak + MIX.review;
  const fresh = pool.filter((u) => !u.items.some((it) => ctx.review.cards.has(it.id)));
  const candidates = fresh.length ? fresh : pool;
  const skill = pickSkill(ctx, candidates)!;
  const target = challenge ? TARGET.challenge : TARGET.mid;
  const unit = closestTo(ctx, candidates.filter((u) => hasSkill(u, skill)), target)!;
  return { unit, bucket: challenge ? 'challenge' : 'weak' };
}

/** Por tema: sólo habilidades permitidas, P objetivo en la zona 0.70–0.85. */
export function pickTopic(ctx: SelectContext): Selection | null {
  const pool = ctx.units.filter((u) => eligible(ctx, u));
  if (pool.length === 0) return null;
  const fresh = pool.filter((u) => !u.items.some((it) => ctx.review.cards.has(it.id)));
  const candidates = fresh.length ? fresh : pool;
  const skill = pickSkill(ctx, candidates)!;
  return { unit: closestTo(ctx, candidates.filter((u) => hasSkill(u, skill)), TARGET.mid)!, bucket: 'topic' };
}

/** Diagnóstico: máxima información (P ≈ 0.5) en la habilidad más incierta (σ alta). */
export function pickDiagnostic(ctx: SelectContext): Selection | null {
  const pool = ctx.units.filter((u) => eligible(ctx, u));
  if (pool.length === 0) return null;
  const skills = [...new Set(pool.flatMap((u) => [...unitSkills(u)]))];
  const sigma = (s: SkillId) => ctx.state[s]?.sigma ?? 1;
  const maxSigma = Math.max(...skills.map(sigma));
  const top = skills.filter((s) => sigma(s) >= maxSigma - 1e-9);
  const skill = weightedPick(top, (s) => ctx.skillWeight[s] ?? 1, ctx.rng)!;
  // Prefiere reactivos sueltos (más rápidos); usa un set sólo si la habilidad no tiene sueltos.
  const withSkill = pool.filter((u) => hasSkill(u, skill));
  const singles = withSkill.filter((u) => u.items.length === 1);
  return { unit: closestTo(ctx, singles.length ? singles : withSkill, TARGET.closing)!, bucket: 'diagnostic' };
}

/**
 * Reto de cierre (G2): reactivos de b alto (P ≈ 0.5) hasta juntar `n` preguntas de la habilidad.
 * Los sets entran completos, pero sólo cuentan sus preguntas de esa habilidad.
 */
export function pickChallengeSet(ctx: SelectContext, skill: SkillId, n = 5): Unit[] {
  const ofSkill = (u: Unit) => u.items.filter((it) => it.skills.some((k) => k.id === skill));
  const pool = ctx.units
    .filter((u) => !ctx.used.has(u.id) && ofSkill(u).length > 0)
    .map((u) => ({ u, d: Math.abs(unitP(ctx, u) - TARGET.closing) + (u.items.length > 1 ? 0.05 : 0) }))
    .sort((a, b) => a.d - b.d);
  const out: Unit[] = [];
  let count = 0;
  for (const { u } of pool) {
    if (count >= n) break;
    const k = ofSkill(u).length;
    if (count + k > n + 2) continue;
    out.push(u);
    count += k;
  }
  return out;
}
