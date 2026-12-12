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

/** Markdown a HTML seguro (el contenido se escapa antes de dar formato). */
export function md(src: string, opts: { inline?: boolean } = {}): string {
  const math: string[] = [];
  const hold = (html: string) => `\u0000${math.push(html) - 1}\u0000`;
  let s = src
    .replace(/\$\$([\s\S]+?)\$\$/g, (_, t) => hold(renderMath(t, true)))
    .replace(/\$((?:\\\$|[^$\n])+?)\$/g, (_, t) => hold(renderMath(t, false)));
  s = esc(s).replace(/\\\$/g, '$');
  let html: string;
  if (opts.inline) html = inline(s.replace(/\n+/g, ' '));
  else {
    const blocks = s.split(/\n{2,}/);
    html = blocks
      .map((b) => {
        const lines = b.split('\n').filter((l) => l.trim() !== '');
        if (lines.length && lines.every((l) => /^\s*[-*]\s+/.test(l))) return `<ul>${lines.map((l) => `<li>${inline(l.replace(/^\s*[-*]\s+/, ''))}</li>`).join('')}</ul>`;
        if (lines.length && lines.every((l) => /^\s*\d+[.)]\s+/.test(l))) return `<ol>${lines.map((l) => `<li>${inline(l.replace(/^\s*\d+[.)]\s+/, ''))}</li>`).join('')}</ol>`;
        const only = b.trim();
        if (/^\u0000\d+\u0000$/.test(only)) return only;
        return `<p>${inline(lines.join('<br>'))}</p>`;
      })
      .join('');
  }
  return html.replace(/\u0000(\d+)\u0000/g, (_, i) => math[Number(i)]);
}

export { esc };
