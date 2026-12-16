import { describe, it, expect } from 'vitest';
import { handle, type Env } from '../src/index';

const ORIGIN = 'https://ejemplo.github.io';
function env(fail = false) {
  const rows: unknown[][] = [];
  const e: Env = {
    ALLOWED_ORIGIN: ORIGIN,
    DB: { prepare: () => ({ bind: (...v: unknown[]) => ({ run: async () => { if (fail) throw new Error('limite'); rows.push(v); } }) }) },
  };
  return { e, rows };
}
const packet = {
  s: '3b241101-e2bb-4255-8caf-4136c566a962',
  v: 'content@2026-12-11+10',
  d: '2026-12-11',
  r: [{ i: 'mat-alg-0123', iv: 2, c: 1, t: 48, sol: 0, th: 0.42, se: 0.31 }],
};
const post = (body: unknown, headers: Record<string, string> = {}) =>
  new Request('https://w.example/v1/sessions', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers: { origin: ORIGIN, 'content-type': 'application/json', 'cf-connecting-ip': '1.2.3.4', ...headers } });

describe('Worker de telemetría', () => {
  it('acepta un paquete válido y guarda sólo el paquete', async () => {
    const { e, rows } = env();
    const res = await handle(post(packet), e);
    expect(res.status).toBe(202);
    expect(rows).toHaveLength(1);
    const stored = JSON.stringify(rows[0]);
    expect(stored).not.toContain('1.2.3.4');
    expect(JSON.parse(rows[0][4] as string)).toEqual(packet);
  });
  it('rechaza campos fuera del esquema', async () => {
    const { e, rows } = env();
    expect((await handle(post({ ...packet, ip: 'x' }), e)).status).toBe(400);
    expect((await handle(post({ ...packet, r: [{ ...packet.r[0], nombre: 'Ana' }] }), e)).status).toBe(400);
    expect(rows).toHaveLength(0);
  });
  it('rechaza más de 200 respuestas', async () => {
    const { e } = env();
    const res = await handle(post({ ...packet, r: Array.from({ length: 201 }, () => packet.r[0]) }), e);
    expect(res.status).toBe(400);
  });
  it('rechaza otro origen', async () => {
    const { e } = env();
    expect((await handle(post(packet, { origin: 'https://malo.example' }), e)).status).toBe(403);
  });
  it('responde 503 si D1 rechaza (límite diario) para que el cliente reintente', async () => {
    const { e } = env(true);
    expect((await handle(post(packet), e)).status).toBe(503);
  });
  it('preflight CORS restringido al dominio', async () => {
    const { e } = env();
    const res = await handle(new Request('https://w.example/v1/sessions', { method: 'OPTIONS', headers: { origin: ORIGIN } }), e);
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-origin')).toBe(ORIGIN);
  });
  it('borra una sesión por su UUID (cancelación) sin revelar si existía', async () => {
    const { e, rows } = env();
    const del = (path: string, origin = ORIGIN) => handle(new Request(`https://w.example${path}`, { method: 'DELETE', headers: { origin } }), e);
    expect((await del(`/v1/sessions/${packet.s}`)).status).toBe(200);
    expect(rows).toEqual([[packet.s]]);
    expect((await del('/v1/sessions/no-es-uuid')).status).toBe(404);
    expect((await del(`/v1/sessions/${packet.s}`, 'https://malo.example')).status).toBe(403);
    expect(rows).toHaveLength(1);
  });
  it('guarda un reporte válido con fecha y sin texto libre', async () => {
    const { e, rows } = env();
    const rep = (body: unknown, origin = ORIGIN) => handle(new Request('https://w.example/v1/reports', { method: 'POST', body: JSON.stringify(body), headers: { origin, 'content-type': 'application/json' } }), e);
    const ok = { i: 'lectura-0012:q3', iv: 2, v: 'content@2026-12-15+2772', why: 'clave' };
    expect((await rep(ok)).status).toBe(202);
    expect(rows[0].slice(0, 4)).toEqual(['lectura-0012:q3', 2, 'content@2026-12-15+2772', 'clave']);
    expect(rows[0][4]).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect((await rep({ ...ok, why: 'me cae mal' })).status).toBe(400);
    expect((await rep({ ...ok, nota: 'Soy Ana' })).status).toBe(400);
    expect((await rep({ ...ok, i: 'x; DROP TABLE' })).status).toBe(400);
    expect((await rep(ok, 'https://otro.example')).status).toBe(403);
    expect(rows).toHaveLength(1);
  });
  it('rechaza cuerpos enormes', async () => {
    const { e } = env();
    expect((await handle(post('x'.repeat(40_000)), e)).status).toBe(413);
  });
});
