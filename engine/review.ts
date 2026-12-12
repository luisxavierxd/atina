import { createEmptyCard, fsrs, Rating, type Card } from 'ts-fsrs';
import type { EngineEvent } from './types';

const DAY = 86_400_000;
const WEEK = 7 * DAY;
const scheduler = fsrs({ enable_fuzz: false });

export interface ReviewState {
  cards: Map<string, Card>;
  /** Marcas de tiempo de cada respuesta por reactivo (para el límite semanal). */
  seen: Map<string, number[]>;
}

/** Cola de repaso FSRS derivada de la bitácora: acierto → Good; fallo o ver solución → Again. */
export function buildReview(events: readonly EngineEvent[]): ReviewState {
  const cards = new Map<string, Card>();
  const seen = new Map<string, number[]>();
  for (const ev of events) {
    if (ev.kind !== 'answer') continue;
    const now = new Date(ev.t);
    const card = cards.get(ev.itemId) ?? createEmptyCard(now);
    const grade = ev.correct && !ev.usedSolution ? Rating.Good : Rating.Again;
    cards.set(ev.itemId, scheduler.next(card, now, grade).card);
    const list = seen.get(ev.itemId) ?? [];
    list.push(ev.t);
    seen.set(ev.itemId, list);
  }
  return { cards, seen };
}

export const MAX_PER_WEEK = 2;

/** Control de exposición: no antes de su fecha FSRS ni más de 2 veces por semana. */
export function isBlocked(rs: ReviewState, itemId: string, now: number): boolean {
  const card = rs.cards.get(itemId);
  if (!card) return false;
  if (card.due.getTime() > now) return true;
  const recent = (rs.seen.get(itemId) ?? []).filter((t) => now - t < WEEK).length;
  return recent >= MAX_PER_WEEK;
}

/** Reactivos vencidos (vistos antes y con fecha FSRS cumplida), del más atrasado al menos. */
export function dueItems(rs: ReviewState, now: number): string[] {
  return [...rs.cards.entries()]
    .filter(([id, c]) => c.due.getTime() <= now && !isBlocked(rs, id, now))
    .sort((a, b) => a[1].due.getTime() - b[1].due.getTime())
    .map(([id]) => id);
}
