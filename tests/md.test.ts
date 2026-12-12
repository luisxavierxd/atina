import { describe, it, expect } from 'vitest';
import { md } from '../app/md';

describe('md', () => {
  it('escapa HTML', () => expect(md('<script>x</script>')).not.toContain('<script>'));
  it('renderiza KaTeX en línea', () => expect(md('vale $\\frac{1}{2}$')).toContain('katex'));
  it('no interpreta * dentro de la fórmula', () => expect(md('$a*b*c$ y **x**')).toContain('<strong>x</strong>'));
  it('listas numeradas', () => expect(md('1. uno\n2. dos')).toContain('<ol>'));
  it('párrafos', () => expect(md('a\n\nb').match(/<p>/g)).toHaveLength(2));
  it('modo en línea no crea párrafos', () => expect(md('a\n\nb', { inline: true })).not.toContain('<p>'));
  it('signo de pesos escapado no abre fórmula', () => {
    const h = md('cuesta \\$50');
    expect(h).not.toContain('katex');
    expect(h).toContain('cuesta $50');
  });
});
