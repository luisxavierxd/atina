// Lectura con números de línea y Redacción con enunciados numerados.
// Celular: pestañas Texto · Preguntas + panel deslizable con lo citado. Escritorio: dos columnas.
import type { PassageData, SegmentData } from '../content';
import { esc } from '../md';
import { ICON } from '../ui';

export interface ReadingLayout {
  root: HTMLElement;
  qPane: HTMLElement;
  cite: (refs: number[]) => void;
  showQuestions: () => void;
  destroy: () => void;
}

/**
 * Texto corrido que se adapta a cualquier ancho: cada línea fuente es un <span> en línea y su
 * número (cada 5) va en el margen, a la altura del renglón visual donde empieza esa línea.
 */
function passageHtml(p: PassageData): string {
  let n = 0;
  const parts = p.parts
    .map((part) => {
      const paras: string[][] = [[]];
      for (const l of part.lines) {
        if (l.trim() === '') {
          if (paras[paras.length - 1].length) paras.push([]);
          continue;
        }
        n++;
        const mark = n === 1 || n % 5 === 0 ? ` data-mark="${n}"` : '';
        paras[paras.length - 1].push(`<span class="ln" data-n="${n}"${mark}>${esc(l.trim())}</span>`);
      }
      const body = paras.filter((x) => x.length).map((x) => `<p class="numbered">${x.join(' ')}</p>`).join('');
      return `${part.label ? `<p class="reading__label">${esc(part.label)}</p>` : ''}${body}`;
    })
    .join('');
  const notes = Object.entries(p.notes ?? {});
  return `<h2 class="reading__title">${esc(p.title)}</h2>${parts}${notes.length ? `<dl class="notes">${notes.map(([k, v]) => `<div><dt>${esc(k)}:</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : ''}`;
}

function segmentHtml(s: SegmentData): string {
  return `<h2 class="reading__title">${esc(s.title)}</h2><ol class="sentences">${s.sentences.map((t, i) => `<li class="sentence" data-n="${i + 1}"><b>(${i + 1})</b>${esc(t)}</li>`).join('')}</ol>`;
}

export function readingLayout(container: HTMLElement, src: { passage?: PassageData; segment?: SegmentData }, sec: string): ReadingLayout {
  const root = document.createElement('div');
  root.className = 'reading';
  root.dataset.sec = sec;
  root.dataset.tab = 'qs';
  const isSeg = !!src.segment;
  root.innerHTML = `
    <div class="reading__tabs" role="tablist">
      <button type="button" role="tab" data-tab="text" aria-selected="false">${isSeg ? 'Segmento' : 'Texto'}</button>
      <button type="button" role="tab" data-tab="qs" aria-selected="true">Preguntas</button>
    </div>
    <section class="reading__pane--text panel reading__text" aria-label="${isSeg ? 'Segmento' : 'Lectura'}">${src.passage ? passageHtml(src.passage) : segmentHtml(src.segment!)}</section>
    <section class="reading__pane--qs stack" aria-label="Preguntas"><button type="button" class="btn btn--ghost btn--small peek-btn" hidden>${ICON.eye}Ver lo citado</button></section>
    <div class="peek" role="dialog" aria-label="Fragmento citado"><div class="peek__head"><b>Fragmento citado</b><button type="button" class="icon-btn" data-close aria-label="Cerrar">${ICON.close}</button></div><div class="peek__body reading__text"></div></div>`;
  container.append(root);
  const qPane = root.querySelector<HTMLElement>('.reading__pane--qs')!;
  const textPane = root.querySelector<HTMLElement>('.reading__pane--text')!;
  const peek = root.querySelector<HTMLElement>('.peek')!;
  const peekBtn = root.querySelector<HTMLButtonElement>('.peek-btn')!;
  const qHost = document.createElement('div');
  qHost.className = 'stack';
  qPane.append(qHost);

  const setTab = (t: 'text' | 'qs') => {
    root.dataset.tab = t;
    root.querySelectorAll<HTMLButtonElement>('[role="tab"]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === t)));
    peek.classList.remove('is-open');
  };
  root.querySelector('.reading__tabs')!.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-tab]');
    if (b) setTab(b.dataset.tab as 'text' | 'qs');
  });
  peekBtn.addEventListener('click', () => peek.classList.add('is-open'));
  peek.querySelector('[data-close]')!.addEventListener('click', () => peek.classList.remove('is-open'));

  const cite = (refs: number[]) => {
    textPane.querySelectorAll('.is-cited').forEach((x) => x.classList.remove('is-cited'));
    const els = refs.map((n) => textPane.querySelector(`[data-n="${n}"]`)).filter((x): x is HTMLElement => !!x);
    els.forEach((x) => x.classList.add('is-cited'));
    peekBtn.hidden = els.length === 0;
    if (els.length) {
      peek.querySelector('.peek__body')!.innerHTML = isSeg
        ? `<ol class="sentences">${els.map((x) => x.outerHTML).join('')}</ol>`
        : `<p class="numbered">${els.map((x) => x.outerHTML.replace(/ data-mark="\d+"/, '') .replace('class="ln', `data-mark="${x.dataset.n}" class="ln`)).join(' ')}</p>`;
      if (matchMedia('(min-width: 900px)').matches) els[0].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  };

  return {
    root,
    qPane: qHost,
    cite,
    showQuestions: () => setTab('qs'),
    destroy: () => root.remove(),
  };
}
