// Gamificación ligera (G3–G5): todo se deriva de la bitácora; repetir fáciles o ver
// soluciones no avanza nada porque el dominio y el puntaje salen del modelo del alumno.
import type { EngineEvent } from './types';

const DAY = 86_400_000;

/** Clave de día local AAAA-MM-DD. */
export function dayKey(t: number): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Lunes (local) de la semana del instante t, como clave de día. */
export function weekKey(t: number): string {
  const d = new Date(t);
  const dow = (d.getDay() + 6) % 7; // 0 = lunes
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - dow);
  return dayKey(d.getTime());
}

const addDays = (t: number, n: number) => {
  const d = new Date(t);
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + n);
  return d.getTime();
};

export interface DayActivity { answers: number; ms: number }

export function activityByDay(events: readonly EngineEvent[]): Map<string, DayActivity> {
  const m = new Map<string, DayActivity>();
  for (const ev of events) {
    if (ev.kind !== 'answer') continue;
    const k = dayKey(ev.t);
    const a = m.get(k) ?? { answers: 0, ms: 0 };
    a.answers++;
    a.ms += Math.min(ev.ms, 10 * 60_000); // un reactivo abandonado no infla minutos
    m.set(k, a);
  }
  return m;
}

export const STREAK_RULE = { answers: 10, minutes: 10 };
const qualifies = (a?: DayActivity) => !!a && (a.answers >= STREAK_RULE.answers || a.ms >= STREAK_RULE.minutes * 60_000);

export interface Streak {
  current: number;
  best: number;
  todayDone: boolean;
  /** Días cubiertos por comodín en la racha actual. */
  freezesUsed: string[];
  freezeAvailableThisWeek: boolean;
  /** Lo hecho hoy y qué tanto falta para que cuente (0–1). */
  today: DayActivity;
  todayProgress: number;
}

/**
 * Racha (G3): días con ≥ 10 reactivos o ≥ 10 min. Un comodín por semana se usa solo
 * en el primer día fallido de esa semana. Hoy todavía no rompe la racha.
 */
export function streak(events: readonly EngineEvent[], now: number): Streak {
  const act = activityByDay(events);
  const days = [...act.keys()].filter((k) => qualifies(act.get(k))).sort();
  const today = act.get(dayKey(now)) ?? { answers: 0, ms: 0 };
  const todayDone = qualifies(today);
  const todayProgress = Math.min(1, Math.max(today.answers / STREAK_RULE.answers, today.ms / (STREAK_RULE.minutes * 60_000)));

  // Camina hacia atrás; un comodín sólo se confirma si más atrás hay otro día con racha.
  const walk = (from: number) => {
    let n = 0;
    const freezes: string[] = [];
    let pending: { day: string; week: string } | null = null;
    let t = from;
    for (let guard = 0; guard < 3660; guard++) {
      const k = dayKey(t);
      if (qualifies(act.get(k))) {
        n++;
        if (pending) freezes.push(pending.day);
        pending = null;
      } else {
        const w = weekKey(t);
        const weekTaken = freezes.some((f) => weekKey(new Date(f + 'T12:00').getTime()) === w);
        if (pending || weekTaken) break;
        pending = { day: k, week: w };
      }
      t = addDays(t, -1);
    }
    return { n, freezes };
  };

  const cur = walk(todayDone ? now : addDays(now, -1));
  let best = cur.n;
  for (const k of days) best = Math.max(best, walk(new Date(k + 'T12:00').getTime()).n);
  const thisWeek = weekKey(now);
  return {
    current: cur.n,
    best,
    todayDone,
    freezesUsed: cur.freezes,
    freezeAvailableThisWeek: !cur.freezes.some((f) => weekKey(new Date(f + 'T12:00').getTime()) === thisWeek),
    today,
    todayProgress,
  };
}

/** Meta semanal sugerida (G4): reactivos restantes del plan ÷ semanas al examen. */
export function suggestedWeeklyGoal(remainingItems: number, now: number, examDate: number | null): number {
  const weeks = examDate ? Math.max(1, Math.ceil((examDate - now) / (7 * DAY))) : 8;
  return Math.min(400, Math.max(30, Math.ceil(remainingItems / weeks / 5) * 5));
}

export function answersThisWeek(events: readonly EngineEvent[], now: number): number {
  const w = weekKey(now);
  return events.filter((e) => e.kind === 'answer' && weekKey(e.t) === w).length;
}

export type BadgeId = 'primer-simulacro' | 'mas-100' | 'subparte-dominada' | 'racha-7' | 'racha-30' | 'diez-competente';

export const BADGES: Record<BadgeId, { name: string; desc: string }> = {
  'primer-simulacro': { name: 'Primer simulacro', desc: 'Terminaste un simulacro completo de una parte.' },
  'mas-100': { name: '+100 puntos', desc: 'Tu puntaje estimado subió 100 puntos desde el diagnóstico.' },
  'subparte-dominada': { name: 'Subparte dominada', desc: 'Todas las habilidades de una subparte en Dominado.' },
  'racha-7': { name: '7 días', desc: 'Racha de 7 días.' },
  'racha-30': { name: '30 días', desc: 'Racha de 30 días.' },
  'diez-competente': { name: 'Diez burbujas', desc: 'Las 10 subpartes en Competente o más.' },
};

export interface BadgeInput {
  events: readonly EngineEvent[];
  bestStreak: number;
  scoreGain: number;
  subscoreAllMastered: boolean;
  allSubscoresCompetent: boolean;
}

export function earnedBadges(i: BadgeInput): BadgeId[] {
  const out: BadgeId[] = [];
  if (i.events.some((e) => e.kind === 'session' && e.mode === 'exam' && e.phase === 'end')) out.push('primer-simulacro');
  if (i.scoreGain >= 100) out.push('mas-100');
  if (i.subscoreAllMastered) out.push('subparte-dominada');
  if (i.bestStreak >= 7) out.push('racha-7');
  if (i.bestStreak >= 30) out.push('racha-30');
  if (i.allSubscoresCompetent) out.push('diez-competente');
  return out;
}
