import { describe, it, expect } from 'vitest';
import { buildPacket } from '../app/telemetry-packet';
import { telemetryPacket } from '../content-schema/telemetry';
import type { EngineEvent } from '../engine/types';

const SID = 'sesion-local';
const PID = '3b241101-e2bb-4255-8caf-4136c566a962';
const ev: EngineEvent[] = [
  { kind: 'session', t: Date.UTC(2026, 11, 11, 15), sessionId: SID, mode: 'today', phase: 'start' },
  { kind: 'answer', t: Date.UTC(2026, 11, 11, 15, 1), itemId: 'alg-lineales-0001', itemVersion: 2, skills: [{ id: 'alg-lineales', w: 1 }], b: 0.3, correct: true, usedSolution: false, hintUsed: true, ms: 48_400, mode: 'today', sessionId: SID },
  { kind: 'answer', t: Date.UTC(2026, 11, 11, 15, 2), itemId: 'lectura-0001:q2', itemVersion: 1, skills: [{ id: 'inf-inferencia', w: 1 }], b: 0, correct: true, usedSolution: true, hintUsed: false, ms: 30_000, mode: 'today', sessionId: SID },
  { kind: 'session', t: Date.UTC(2026, 11, 11, 15, 3), sessionId: SID, mode: 'today', phase: 'end' },
];

describe('paquete de telemetría', () => {
  const p = buildPacket(ev, SID, 'content@2026-12-11+10', ['alg-lineales', 'inf-inferencia'], PID)!;

  it('cumple el esquema estricto (ningún campo fuera)', () => {
    expect(() => telemetryPacket.parse(p)).not.toThrow();
    expect(Object.keys(p).sort()).toEqual(['d', 'r', 's', 'v']);
    expect(Object.keys(p.r[0]).sort()).toEqual(['c', 'i', 'iv', 'se', 'sol', 't', 'th']);
  });
  it('usa un UUID nuevo, no el id local de sesión', () => expect(p.s).toBe(PID));
  it('sólo fecha, nunca hora', () => {
    expect(p.d).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(JSON.stringify(p)).not.toMatch(/T\d{2}:/);
  });
  it('ver solución = fallo y sol = 1', () => expect(p.r[1]).toMatchObject({ c: 0, sol: 1 }));
  it('th/se es el nivel antes de responder', () => expect(p.r[0]).toMatchObject({ th: 0, se: 1, t: 48 }));
  it('el esquema rechaza campos extra', () => {
    expect(telemetryPacket.safeParse({ ...p, ip: '1.2.3.4' }).success).toBe(false);
    expect(telemetryPacket.safeParse({ ...p, r: [{ ...p.r[0], nombre: 'x' }] }).success).toBe(false);
  });
});
