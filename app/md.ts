// Markdown mínimo + KaTeX para enunciados, opciones y soluciones.
// Soporta: párrafos, **negritas**, *cursivas*, listas (- y 1.), $…$ y $$…$$.
import katex from 'katex';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function renderMath(tex: string, display: boolean): string {
  try {
    return katex.renderToString(tex, { displayMode: display, throwOnError: false, strict: 'ignore', output: 'htmlAndMathml' });
  } catch {
    return `<code>${esc(tex)}</code>`;
  }
}

function inline(s: string): string {
  return s
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*(?!\s)(.+?)\*(?!\*)/g, '$1<em>$2</em>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');
}

const UL = /^\s*[-*•]\s+/;
const OL = /^\s*\d+[.)]\s+/;
const HELD = /^\s*\u0000\d+\u0000\s*$/;
const kindOf = (l: string) => (UL.test(l) ? 'ul' : OL.test(l) ? 'ol' : 'p');

/** Un bloque puede mezclar renglones de párrafo con listas: se agrupan por rachas. */
function block(b: string): string {
  const lines = b.split('\n').filter((l) => l.trim() !== '');
  const out: string[] = [];
  let i = 0;
  while (i < lines.length) {
    const kind = kindOf(lines[i]);
    const run: string[] = [];
    while (i < lines.length && kindOf(lines[i]) === kind) run.push(lines[i++]);
    if (kind === 'p') {
      // Una fórmula en bloque sola en su renglón no va dentro de <p>.
      let para: string[] = [];
      const flush = () => {
        if (para.length) out.push(`<p>${inline(para.join('<br>'))}</p>`);
        para = [];
      };
      for (const l of run) {
        if (HELD.test(l)) {
          flush();
          out.push(l.trim());
        } else para.push(l);
      }
      flush();
    } else {
      const re = kind === 'ul' ? UL : OL;
      out.push(`<${kind}>${run.map((l) => `<li>${inline(l.replace(re, ''))}</li>`).join('')}</${kind}>`);
    }
  }
  return out.join('');
}

/** Markdown a HTML seguro (el contenido se escapa antes de dar formato). */
export function md(src: string, opts: { inline?: boolean } = {}): string {
  const math: string[] = [];
  const hold = (html: string) => `\u0000${math.push(html) - 1}\u0000`;
  let s = src
    .replace(/\$\$([\s\S]+?)\$\$/g, (_, t) => hold(renderMath(t, true)))
    .replace(/\$((?:\\\$|[^$\n])+?)\$/g, (_, t) => hold(renderMath(t, false)));
  s = esc(s).replace(/\\\$/g, '$');
  const html = opts.inline ? inline(s.replace(/\n+/g, ' ')) : s.split(/\n{2,}/).map(block).join('');
  return html.replace(/\u0000(\d+)\u0000/g, (_, i) => math[Number(i)]);
}

export { esc };
