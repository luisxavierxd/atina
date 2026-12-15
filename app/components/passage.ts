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

type Cell = { text: string; start: number };
const cellsOf = (l: string): Cell[] => [...l.trimEnd().matchAll(/\S+(?: \S+)*/g)].map((m) => ({ text: m[0], start: m.index! }));

/** Un párrafo es cuadro si sus líneas van en columnas alineadas con espacios (las que no, son
 *  continuaciones sangradas de la celda de arriba). */
function isTable(lines: string[]): boolean {
  const multi = lines.filter((l) => cellsOf(l).length >= 2).length;
  return multi >= 2 && lines.every((l) => cellsOf(l).length >= 2 || /^ {4,}\S/.test(l));
}

/** Cuadro con columnas tomadas de la fila más completa; cada fila conserva su número de línea. */
function tableHtml(rows: { l: string; n: number }[]): string {
  const widest = rows.map((r) => cellsOf(r.l)).reduce((a, c) => (c.length > a.length ? c : a));
  const starts = widest.map((c) => c.start);
  const col = (c: Cell) => {
    const mid = c.start + c.text.length / 2;
    let k = 0;
    for (let i = 0; i < starts.length; i++) if (mid >= starts[i] - 1) k = i;
    return k;
  };
  const grid: { n: number; cells: string[]; also: number[] }[] = [];
  for (const r of rows) {
    const cells = Array<string>(starts.length).fill('');
    for (const c of cellsOf(r.l)) cells[col(c)] = cells[col(c)] ? `${cells[col(c)]} ${c.text}` : c.text;
    // Continuación sangrada sin rótulo: se suma a la celda de la fila anterior.
    if (grid.length && !cells[0] && cells.filter(Boolean).length < starts.length - 1) {
      const prev = grid[grid.length - 1];
      cells.forEach((t, i) => t && (prev.cells[i] = `${prev.cells[i]} ${t}`.trim()));
      prev.also.push(r.n);
      continue;
    }
    grid.push({ n: r.n, cells, also: [] });
  }
  const tr = (g: (typeof grid)[number], head: boolean) => {
    const mark = g.n === 1 || g.n % 5 === 0 ? String(g.n) : '';
    const cell = (t: string, i: number) => (head ? `<th scope="col">${esc(t)}</th>` : i === 0 ? `<th scope="row">${esc(t)}</th>` : `<td>${esc(t)}</td>`);
    return `<tr class="ln" data-n="${g.n}"${g.also.length ? ` data-also="${g.also.join(' ')}"` : ''}><td class="ptable__n" aria-hidden="true">${mark}</td>${g.cells.map(cell).join('')}</tr>`;
  };
  // Primera fila de una sola celda = título del cuadro; si no, encabezado de columnas.
  const titled = grid.length > 2 && grid[0].cells.filter(Boolean).length === 1;
  const title = titled ? `<caption class="ln" data-n="${grid[0].n}">${esc(grid[0].cells.find(Boolean)!)}</caption>` : '';
  const head = titled ? '' : `<thead>${tr(grid[0], true)}</thead>`;
  const body = grid.slice(1).map((g) => tr(g, false)).join('');
  return `<div class="ptable"><table>${title}${head}<tbody>${body}</tbody></table></div>`;
}

/**
 * Texto corrido que se adapta a cualquier ancho: cada línea fuente es un <span> en línea y su
 * número (cada 5) va en el margen, a la altura del renglón visual donde empieza esa línea.
 * Los cuadros (columnas alineadas con espacios) se dibujan como tabla.
 */
export function passageHtml(p: PassageData): string {
  let n = 0;
  const parts = p.parts
    .map((part) => {
      const paras: { l: string; n: number }[][] = [[]];
      for (const l of part.lines) {
        if (l.trim() === '') {
          if (paras[paras.length - 1].length) paras.push([]);
          continue;
        }
        paras[paras.length - 1].push({ l, n: ++n });
      }
      const span = ({ l, n }: { l: string; n: number }) => `<span class="ln" data-n="${n}"${n === 1 || n % 5 === 0 ? ` data-mark="${n}"` : ''}>${esc(l.trim())}</span>`;
      const body = paras
        .filter((x) => x.length)
        .map((x) => (isTable(x.map((r) => r.l)) ? tableHtml(x) : `<p class="numbered">${x.map(span).join(' ')}</p>`))
        .join('');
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
    const els = refs.map((n) => textPane.querySelector(`[data-n="${n}"], [data-also~="${n}"]`)).filter((x, i, a): x is HTMLElement => !!x && a.indexOf(x) === i);
    els.forEach((x) => x.classList.add('is-cited'));
    peekBtn.hidden = els.length === 0;
    if (els.length) {
      const rows = els.filter((x) => x.tagName === 'TR');
      const spans = els.filter((x) => x.tagName !== 'TR');
      const tableRows = rows.map((x) => {
        const r = x.cloneNode(true) as HTMLElement;
        r.querySelector('.ptable__n')!.textContent = x.dataset.n!;
        return r.outerHTML;
      });
      peek.querySelector('.peek__body')!.innerHTML = isSeg
        ? `<ol class="sentences">${els.map((x) => x.outerHTML).join('')}</ol>`
        : (spans.length ? `<p class="numbered">${spans.map((x) => x.outerHTML.replace(/ data-mark="\d+"/, '').replace('class="ln', `data-mark="${x.dataset.n}" class="ln`)).join(' ')}</p>` : '') +
          (rows.length ? `<div class="ptable"><table><tbody>${tableRows.join('')}</tbody></table></div>` : '');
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
