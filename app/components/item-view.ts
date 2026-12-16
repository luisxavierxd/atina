// Un reactivo por pantalla. Modo práctica: retroalimentación al responder. Modo examen: sin
// retroalimentación, sólo registra la respuesta. Opciones como burbujas A–D, tachar, marcar,
// pista y ver solución (que cuenta como fallo, D6).
import { checkGrid, isValidGridEntry } from '../../engine/grid';
import type { Question } from '../content';
import { md, esc } from '../md';
import { ICON, LETTERS, announce } from '../ui';
import { APP } from '../brand';
import { REPORT_REASONS, alreadyReported, reportQuestion, telemetryConfigured, type ReportReason } from '../telemetry';
import { gridInput, type GridInput } from './grid-input';

export interface AnswerResult { correct: boolean; usedSolution: boolean; hintUsed: boolean; response: string; ms: number }

export interface ItemViewOptions {
  question: Question;
  mode: 'practice' | 'exam';
  /** Respuesta previa (examen: navegar de ida y vuelta). */
  initial?: string;
  marked?: boolean;
  onAnswer?: (r: AnswerResult) => void;
  onChange?: (response: string) => void;
  onMark?: (marked: boolean) => void;
  /** Resalta líneas (lectura) o enunciados (redacción) citados. */
  onCite?: (refs: number[]) => void;
}

const body = (q: Question) => q.q;

/** Números de línea o de enunciado citados en un texto. */
export function citedRefs(text: string): number[] {
  const out = new Set<number>();
  for (const m of text.matchAll(/[Ll][íi]neas?\s+(\d+)(?:\s*[–-]\s*(\d+))?/g)) {
    const a = Number(m[1]), b = Number(m[2] ?? m[1]);
    for (let i = a; i <= b && i - a < 40; i++) out.add(i);
  }
  for (const m of text.matchAll(/\((\d{1,2})\)/g)) out.add(Number(m[1]));
  return [...out];
}

export function renderItem(container: HTMLElement, o: ItemViewOptions) {
  const q = body(o.question);
  const started = performance.now();
  let selected: number | null = o.initial !== undefined && o.question.kind !== 'grid' ? Number(o.initial) : null;
  const struck = new Set<number>();
  let hintUsed = false;
  let locked = false;
  let marked = !!o.marked;
  let grid: GridInput | null = null;
  const isGrid = o.question.kind === 'grid';

  const el = document.createElement('div');
  el.className = 'stack item';
  el.innerHTML = `
    <div class="q-stem">${md(q.stem)}</div>
    ${isGrid ? '<div class="grid-slot"></div>' : `<ol class="options" role="list"></ol>`}
    <div class="q-tools">
      <button type="button" class="btn btn--ghost" data-act="mark" aria-pressed="${marked}">${ICON.flag}${o.mode === 'exam' ? 'Bandera' : 'Marcar'}</button>
      ${o.mode === 'practice' ? `<button type="button" class="btn btn--ghost" data-act="hint">${ICON.bulb}Pista</button>
      <button type="button" class="btn btn--ghost" data-act="solution">${ICON.eye}Ver solución</button>` : ''}
    </div>
    <div class="hint-slot"></div>
    <div class="fb-slot" tabindex="-1"></div>`;
  container.append(el);
  const optsEl = el.querySelector<HTMLOListElement>('.options');
  const fbSlot = el.querySelector<HTMLElement>('.fb-slot')!;

  if (o.onCite) o.onCite(citedRefs(q.stem));

  const drawOptions = () => {
    if (!optsEl || isGrid) return;
    const mc = q as { options: string[]; answer: number; explanations: string[] };
    optsEl.innerHTML = mc.options
      .map((txt, i) => {
        const cls = ['opt'];
        if (selected === i) cls.push('is-selected');
        if (struck.has(i)) cls.push('is-struck');
        if (locked) {
          cls.push('is-locked');
          if (o.mode === 'practice' && i === mc.answer) cls.push('is-correct');
          if (o.mode === 'practice' && selected === i && i !== mc.answer) cls.push('is-wrong');
        }
        const why = locked && o.mode === 'practice' && (i === mc.answer || i === selected) ? `<div class="opt__why">${md(mc.explanations[i])}</div>` : '';
        const state = locked && o.mode === 'practice' ? (i === mc.answer ? ' (respuesta correcta)' : selected === i ? ' (tu respuesta, incorrecta)' : '') : selected === i ? ' (elegida)' : '';
        return `<li><div class="${cls.join(' ')}" data-i="${i}">
          <button type="button" class="opt__main" ${locked ? 'disabled' : ''} aria-pressed="${selected === i}">
            <span class="opt__letter" aria-hidden="true">${LETTERS[i]}</span><span class="visually-hidden">Opción ${LETTERS[i]}${struck.has(i) ? ', tachada' : ''}: </span><span class="opt__text">${md(txt, { inline: true })}</span><span class="visually-hidden">${state}</span>
          </button>
          ${locked ? '' : `<button type="button" class="opt__strike" data-strike="${i}" aria-label="${struck.has(i) ? 'Quitar tachado de' : 'Tachar'} opción ${LETTERS[i]}" aria-pressed="${struck.has(i)}">${ICON.strike}</button>`}
        </div>${why}</li>`;
      })
      .join('');
  };

  const gridOk = () => !!grid && isValidGridEntry(grid.value()).ok;
  /** Redibujar reemplaza los botones: devuelve el foco al equivalente para no perderlo. */
  const refocus = (sel: string) => optsEl?.querySelector<HTMLElement>(sel)?.focus();
  const responseNow = () => (isGrid ? grid!.value() : selected === null ? '' : String(selected));

  const finish = (usedSolution: boolean) => {
    if (locked) return;
    locked = true;
    const ms = Math.round(performance.now() - started);
    let correct = false;
    if (isGrid) {
      const g = q as { answer: string; accept: string[] };
      correct = !usedSolution && checkGrid(grid!.value(), g.answer, g.accept).correct;
      grid!.disable();
    } else {
      correct = !usedSolution && selected === (q as { answer: number }).answer;
    }
    drawOptions();
    el.querySelectorAll<HTMLButtonElement>('[data-act="hint"],[data-act="solution"]').forEach((b) => (b.disabled = true));
    if (o.mode === 'practice') showFeedback(correct, usedSolution);
    o.onAnswer?.({ correct, usedSolution, hintUsed, response: responseNow(), ms });
  };

  const showFeedback = (correct: boolean, usedSolution: boolean) => {
    const mc = q as { options?: string[]; answer: number | string; explanations?: string[] };
    const others = !isGrid && mc.explanations
      ? mc.explanations.map((ex, i) => (i === mc.answer || i === selected ? '' : `<li><b>${LETTERS[i]}.</b> ${md(ex, { inline: true })}</li>`)).filter(Boolean).join('')
      : '';
    const title = usedSolution ? 'Solución' : correct ? 'Correcta' : 'Incorrecta';
    const keyLine = isGrid ? `<p>Respuesta: <b class="mono">${esc(String(mc.answer))}</b>${(q as { accept: string[] }).accept.length ? ` (también ${(q as { accept: string[] }).accept.map(esc).join(', ')})` : ''}</p>` : '';
    fbSlot.innerHTML = `<div class="feedback ${correct ? 'feedback--ok' : 'feedback--bad'}" role="status">
      <div class="feedback__title">${correct ? ICON.ok : ICON.bad}${title}</div>
      ${usedSolution ? '<p class="small muted">Ver la solución cuenta como fallo para tu nivel; vuelve a intentarlo más adelante.</p>' : ''}
      ${keyLine}
      <div class="solution">${md(q.solution)}</div>
      ${others ? `<details class="distractors"><summary>¿Por qué fallan las demás opciones?</summary><ul>${others}</ul></details>` : ''}
    </div>
    ${reportHtml()}`;
    wireReport();
    announce(`${title}.`);
    fbSlot.focus({ preventScroll: true });
    fbSlot.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  const reportHtml = () => {
    const id = o.question.id;
    if (alreadyReported(id)) return '<p class="small muted report-done">Ya reportaste esta pregunta. Gracias.</p>';
    if (!telemetryConfigured())
      return `<p class="small"><a href="mailto:${esc(APP.contact)}?subject=${encodeURIComponent(`Reporte de pregunta ${id}`)}">${ICON.flag}Reportar un problema con esta pregunta</a></p>`;
    return `<details class="report"><summary>${ICON.flag}Reportar un problema con esta pregunta</summary>
      <form class="stack report__form"><fieldset><legend class="small">¿Qué está mal?</legend>
        ${REPORT_REASONS.map(([k, label]) => `<label class="report__opt"><input type="radio" name="why" value="${k}" required> ${label}</label>`).join('')}
      </fieldset>
      <p class="small muted">Sólo se envía cuál pregunta es y el motivo; nada sobre ti.</p>
      <button type="submit" class="btn btn--small">Enviar reporte</button><p class="small report__msg" role="status"></p></form></details>`;
  };
  const wireReport = () => {
    const form = fbSlot.querySelector<HTMLFormElement>('.report__form');
    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const why = new FormData(form).get('why') as ReportReason | null;
      if (!why) return;
      const btn = form.querySelector<HTMLButtonElement>('button')!;
      btn.disabled = true;
      const sent = await reportQuestion(o.question.id, o.question.item.version, why);
      const msg = form.querySelector<HTMLElement>('.report__msg')!;
      if (sent) form.closest('details')!.outerHTML = '<p class="small muted report-done" role="status">Gracias, lo revisaremos.</p>';
      else {
        msg.textContent = 'No se pudo enviar. Revisa tu conexión e inténtalo otra vez.';
        btn.disabled = false;
      }
    });
  };

  if (isGrid) {
    // Una entrada inválida (p. ej. “1/”) no cuenta como respuesta: no se registra ni se califica.
    grid = gridInput((v, ok) => o.onChange?.(ok ? v : ''), () => {
      if (o.mode === 'practice' && gridOk()) finish(false);
    }, o.initial ?? '');
    el.querySelector('.grid-slot')!.append(grid.el);
  } else drawOptions();

  el.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const strike = t.closest<HTMLElement>('[data-strike]');
    if (strike && !locked) {
      const i = Number(strike.dataset.strike);
      struck.has(i) ? struck.delete(i) : struck.add(i);
      if (selected === i) selected = null;
      drawOptions();
      refocus(`[data-strike="${i}"]`);
      return;
    }
    const opt = t.closest<HTMLElement>('.opt');
    if (opt && t.closest('.opt__main') && !locked) {
      const i = Number(opt.dataset.i);
      selected = i;
      struck.delete(i);
      drawOptions();
      refocus(`[data-i="${i}"] .opt__main`);
      o.onChange?.(String(i));
      const mc = q as { options: string[] };
      if (o.onCite) o.onCite(citedRefs(q.stem + ' ' + mc.options[i]));
      return;
    }
    const act = t.closest<HTMLElement>('[data-act]')?.dataset.act;
    if (act === 'mark') {
      marked = !marked;
      t.closest('[data-act]')!.setAttribute('aria-pressed', String(marked));
      o.onMark?.(marked);
    } else if (act === 'hint' && !locked) {
      hintUsed = true;
      el.querySelector('.hint-slot')!.innerHTML = `<div class="hint" role="note"><b>Pista.</b> ${md(q.hint, { inline: true })}</div>`;
      (t.closest('button') as HTMLButtonElement).disabled = true;
    } else if (act === 'solution' && !locked) {
      if (confirm('Ver la solución cuenta como fallo para tu nivel. ¿Verla?')) finish(true);
    }
  });

  // Teclado: A–D o 1–4 eligen, Enter responde.
  const onKey = (e: KeyboardEvent) => {
    if (locked || isGrid || e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key.toLowerCase();
    const idx = ['a', 'b', 'c', 'd'].indexOf(k) >= 0 ? ['a', 'b', 'c', 'd'].indexOf(k) : ['1', '2', '3', '4'].indexOf(k);
    if (idx >= 0) {
      selected = idx;
      struck.delete(idx);
      drawOptions();
      o.onChange?.(String(idx));
    }
  };
  document.addEventListener('keydown', onKey);

  return {
    el,
    /** Práctica: confirma la respuesta elegida. */
    submit: () => {
      if (isGrid ? !gridOk() : selected === null) return false;
      finish(false);
      return true;
    },
    hasResponse: () => (isGrid ? gridOk() : selected !== null),
    isLocked: () => locked,
    destroy: () => document.removeEventListener('keydown', onKey),
  };
}

export type ItemHandle = ReturnType<typeof renderItem>;
