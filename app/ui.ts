// Utilidades de interfaz: íconos, sección/color, burbujas y formato.
import { MASTERY_LABEL, type Mastery } from '../engine/mastery';
import { STREAK_RULE } from '../engine/gamification';
import { esc } from './md';
import { store } from './store';
import { APP } from './brand';

const svg = (d: string, extra = '') =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${d}</svg>`;

export const ICON = {
  lectura: svg('<path d="M3 5.5C5.5 4 9 4 12 6c3-2 6.5-2 9-.5V19c-2.5-1.5-6-1.5-9 .5-3-2-6.5-2-9-.5z"/><path d="M12 6v13.5"/>'),
  redaccion: svg('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>'),
  mat: svg('<path d="M18 5H7l6 7-6 7h11"/>'),
  back: svg('<path d="M15 18l-6-6 6-6"/>'),
  chev: svg('<path d="M9 6l6 6-6 6"/>'),
  trash: svg('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'),
  gear: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"/>'),
  strike: svg('<path d="M4 17l3.5-10L11 17M5.3 13.5h4.4M14 17V7h3a2.5 2.5 0 0 1 0 5h-3m0 0h3.5a2.5 2.5 0 0 1 0 5H14"/><path d="M2 12h20" stroke-width="2.2"/>'),
  flag: svg('<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>'),
  bulb: svg('<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>'),
  eye: svg('<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
  ok: svg('<circle cx="12" cy="12" r="9"/><path d="M8 12.5l3 3 5-6"/>'),
  bad: svg('<circle cx="12" cy="12" r="9"/><path d="M9 9l6 6M15 9l-6 6"/>'),
  close: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
  fire: svg('<path d="M12 3c1 4 5 5.5 5 10a5 5 0 0 1-10 0c0-2.5 1.5-3.5 2-5.5 1 1.5 1.5 2 2.5 2.5C11.5 8 11 6 12 3z"/>'),
  medal: svg('<circle cx="12" cy="15" r="5"/><path d="M8.5 10.5L6 3h4l2 5 2-5h4l-2.5 7.5"/>'),
  logo: `<svg class="logo" viewBox="0 0 32 32" aria-hidden="true"><rect x="3" y="3" width="26" height="26" rx="5" fill="none" stroke="currentColor" stroke-width="2"/><ellipse cx="11" cy="11" rx="3.4" ry="2.4" fill="currentColor"/><ellipse cx="21" cy="11" rx="3.4" ry="2.4" fill="none" stroke="currentColor" stroke-width="1.6"/><ellipse cx="11" cy="21" rx="3.4" ry="2.4" fill="none" stroke="currentColor" stroke-width="1.6"/><ellipse cx="21" cy="21" rx="3.4" ry="2.4" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>`,
};

export type SecKey = 'lectura' | 'redaccion' | 'mat';
export const SEC_NAME: Record<SecKey, string> = { lectura: 'Lectura', redaccion: 'Redacción', mat: 'Matemáticas' };

/** Sección visual (D2) de una subparte: Redacción violeta, resto de LR azul, Matemáticas verde. */
export function secOfSubscore(sub: string): SecKey {
  const s = store.content.bank.subscores.find((x) => x.id === sub);
  if (s?.section === 'mat') return 'mat';
  return sub === 'redaccion' ? 'redaccion' : 'lectura';
}
export const secOfSkill = (skillId: string): SecKey => secOfSubscore(store.content.subscoreOf[skillId] ?? '');

export const secTag = (sec: SecKey, extra = '') => `<span class="q-tag" data-sec="${sec}">${ICON[sec]}${SEC_NAME[sec]}${extra ? ` · ${esc(extra)}` : ''}</span>`;

export function bubble(level: Mastery, sec?: SecKey, up = false) {
  return `<span class="bubble${up ? ' is-up' : ''}" data-level="${level}" ${sec ? `data-sec="${sec}"` : ''} role="img" aria-label="${MASTERY_LABEL[level]}"></span>`;
}

export const LETTERS = ['A', 'B', 'C', 'D'];

/** “1 habilidad”, “2 habilidades”. */
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function fmtDuration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

export function daysUntil(date: string | null): number | null {
  if (!date) return null;
  const d = new Date(date + 'T00:00');
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((d.getTime() - today.getTime()) / 86_400_000);
}

/**
 * Racha en la barra: anillo con lo de hoy (10 reactivos o 10 min) y días seguidos. Gris mientras hoy no
 * cuenta. Sólo informa: nada de avisos que presionen.
 */
export function streakChip(): string {
  const s = store.derived?.streak;
  if (!s) return '';
  const r = 13, len = 2 * Math.PI * r;
  const left = Math.max(0, STREAK_RULE.answers - s.today.answers);
  const label = `Racha: ${plural(s.current, 'día', 'días')}. ${s.todayDone ? 'Hoy ya cuenta.' : `Hoy: ${s.today.answers} de ${STREAK_RULE.answers} reactivos.`}`;
  return `<a class="streak-chip${s.todayDone ? ' is-done' : ''}" href="#/" data-streak aria-label="${label}" title="${s.todayDone ? 'Hoy ya cuenta' : `Te faltan ${left} reactivos (o ${STREAK_RULE.minutes} min) para que hoy cuente`}">
    <span class="streak-chip__ring" aria-hidden="true"><svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="${r}" class="bg"/><circle cx="16" cy="16" r="${r}" class="fg" stroke-dasharray="${len.toFixed(1)}" stroke-dashoffset="${(len * (1 - s.todayProgress)).toFixed(1)}"/></svg>${ICON.fire}</span>
    <b aria-hidden="true">${s.current}</b></a>`;
}

// En Inicio, el chip lleva al detalle de constancia en lugar de recargar la misma pantalla.
document.addEventListener('click', (e) => {
  const a = (e.target as HTMLElement).closest?.('[data-streak]');
  const stats = document.getElementById('constancia');
  if (a && stats) {
    e.preventDefault();
    stats.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
});

/** `focus`: práctica y simulacro en curso, sin racha en la barra para no distraer. */
export function topbar(opts: { back?: string; title?: string; focus?: boolean } = {}) {
  return `<header class="topbar"><div class="topbar__in">
    ${opts.back ? `<a class="back" href="${opts.back}">${ICON.back}<span>${esc(opts.title ?? 'Volver')}</span></a><span style="margin-right:auto"></span>` : `<a class="topbar__brand" href="#/">${ICON.logo}<span>${esc(APP.name)}<small>${esc(store.content.profile.short ?? store.content.profile.name)} · no oficial</small></span></a>`}
    ${opts.focus ? '' : streakChip()}
    <a class="icon-btn" href="#/ajustes" aria-label="Ajustes">${ICON.gear}</a>
  </div></header>`;
}

/** Anuncia un mensaje a lectores de pantalla. */
export function announce(msg: string) {
  let el = document.getElementById('sr-live');
  if (!el) {
    el = document.createElement('div');
    el.id = 'sr-live';
    el.className = 'sr-live';
    el.setAttribute('aria-live', 'polite');
    document.body.append(el);
  }
  el.textContent = '';
  setTimeout(() => (el!.textContent = msg), 30);
}

export const uuid = () =>
  (crypto as Crypto & { randomUUID?: () => string }).randomUUID?.() ??
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
