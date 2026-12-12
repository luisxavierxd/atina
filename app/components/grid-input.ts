// Rejilla de respuesta abierta: 4 columnas como la hoja real, teclado numérico con “/” y “.”,
// validación en vivo con las reglas PAA.
import { GRID_COLUMNS, isValidGridEntry } from '../../engine/grid';

export interface GridInput { value: () => string; set: (v: string) => void; disable: () => void; el: HTMLElement }

export function gridInput(onChange: (v: string, ok: boolean) => void, onSubmit: () => void, initial = ''): GridInput {
  let value = initial;
  let disabled = false;
  const el = document.createElement('div');
  el.className = 'grid-entry';
  el.innerHTML = `
    <div class="grid-cells" tabindex="0" role="textbox" aria-label="Respuesta en la rejilla de 4 columnas. Escribe dígitos, punto o diagonal."></div>
    <p class="grid-status" aria-live="polite"></p>
    <div class="keypad" role="group" aria-label="Teclado de la rejilla">
      ${['7', '8', '9', '/', '4', '5', '6', '.', '1', '2', '3', '⌫'].map((k) => `<button type="button" data-k="${k}" aria-label="${k === '⌫' ? 'Borrar' : k === '/' ? 'Diagonal' : k === '.' ? 'Punto' : k}">${k}</button>`).join('')}
      <button type="button" data-k="0">0</button><button type="button" class="wide" data-k="clear">Limpiar</button><span></span>
    </div>`;
  const cells = el.querySelector<HTMLElement>('.grid-cells')!;
  const status = el.querySelector<HTMLElement>('.grid-status')!;

  const draw = () => {
    cells.innerHTML = Array.from({ length: GRID_COLUMNS }, (_, i) => `<span class="grid-cell${i === value.length && !disabled ? ' is-caret' : ''}">${value[i] ?? ''}</span>`).join('');
    const v = isValidGridEntry(value);
    status.className = 'grid-status' + (value && !v.ok ? ' is-bad' : '');
    status.textContent = value === '' ? 'Escribe tu respuesta (hasta 4 columnas).' : v.ok ? `Respuesta: ${value}` : v.reason ?? '';
    onChange(value, v.ok);
  };
  const press = (k: string) => {
    if (disabled) return;
    if (k === '⌫' || k === 'Backspace') value = value.slice(0, -1);
    else if (k === 'clear' || k === 'Delete') value = '';
    else if (k === 'Enter') return onSubmit();
    else if (/^[0-9./]$/.test(k) && value.length < GRID_COLUMNS) value += k;
    else return;
    draw();
  };
  el.querySelector('.keypad')!.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (b) press(b.dataset.k!);
  });
  cells.addEventListener('keydown', (e) => {
    if (/^[0-9./]$/.test(e.key) || ['Backspace', 'Delete', 'Enter'].includes(e.key)) {
      e.preventDefault();
      press(e.key);
    }
  });
  draw();
  return {
    el,
    value: () => value,
    set: (v) => { value = v.slice(0, GRID_COLUMNS); draw(); },
    disable: () => { disabled = true; el.querySelectorAll('button').forEach((b) => (b.disabled = true)); draw(); },
  };
}
