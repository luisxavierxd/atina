import { describe, it, expect } from 'vitest';
import { join } from 'node:path';
import { loadContent, katexErrors } from '../pipeline/content-lib';

const c = loadContent(join(__dirname, '..'));

describe('contenido', () => {
  it('todo valida contra los esquemas y referencias', () => expect(c.errors).toEqual([]));
  it('hay 10 subpartes y cada una tiene habilidades', () => {
    expect(c.skills.subscores).toHaveLength(10);
    for (const s of c.skills.subscores) expect(c.skills.skills.some((k) => k.subscore === s.id)).toBe(true);
  });
  it('el perfil PAA-Tec suma 400–1600', () => {
    const paa = c.exams.find((e) => e.id === 'paa-tec')!;
    expect(paa.total).toEqual([400, 1600]);
    expect(paa.sections.map((s) => s.id)).toEqual(['lr', 'mat']);
  });
  it('detecta LaTeX roto', () => {
    expect(katexErrors('vale $\\frac{1}{2}$')).toEqual([]);
    expect(katexErrors('roto $\\frac{1}{2$')).toHaveLength(1);
  });
  it('ningún reactivo publicado conserva banderas sin resolver', () => {
    for (const it of c.items) if (it.status === 'published') expect(it.flags ?? []).toEqual([]);
  });
});
