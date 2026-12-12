// Construcción pura del paquete de telemetría a partir de la bitácora (testeable sin navegador).
import { kalmanUpdate } from '../engine/irt';
import { replay } from '../engine/student';
import type { EngineEvent, SkillId } from '../engine/types';
import { MAX_RESPONSES, telemetryPacket, type TelemetryPacket } from '../content-schema/telemetry';

const r2 = (x: number) => Math.round(x * 100) / 100;

/**
 * Paquete de una sesión: por respuesta, el nivel (th, se) en la habilidad principal
 * ANTES de responder, que es contra lo que se calibra la dificultad.
 */
export function buildPacket(
  events: readonly EngineEvent[],
  sessionId: string,
  contentVersion: string,
  skillIds: SkillId[],
  packetId: string,
  bOf?: (id: string) => number | undefined,
): TelemetryPacket | null {
  const start = events.findIndex((e) => e.kind === 'session' && e.sessionId === sessionId && e.phase === 'start');
  if (start < 0) return null;
  const state = replay(events.slice(0, start), skillIds, undefined, bOf).skills;
  const r: TelemetryPacket['r'] = [];
  let lastT = events[start].t;
  for (const ev of events.slice(start)) {
    if (ev.kind !== 'answer' || ev.sessionId !== sessionId) continue;
    lastT = ev.t;
    const primary = ev.skills.reduce((a, b) => (b.w > a.w ? b : a));
    const s = state[primary.id] ?? { mu: 0, sigma: 1 };
    r.push({ i: ev.itemId, iv: ev.itemVersion, c: ev.correct && !ev.usedSolution ? 1 : 0, t: Math.min(3600, Math.round(ev.ms / 1000)), sol: ev.usedSolution ? 1 : 0, th: r2(s.mu), se: r2(s.sigma) });
    const y: 0 | 1 = ev.correct && !ev.usedSolution ? 1 : 0;
    for (const { id, w } of ev.skills) {
      const cur = state[id] ?? { mu: 0, sigma: 1, n: 0, correct: 0, lastSeen: 0 };
      const next = kalmanUpdate(cur, bOf?.(ev.itemId) ?? ev.b, y, w);
      state[id] = { ...cur, mu: next.mu, sigma: next.sigma };
    }
    if (r.length >= MAX_RESPONSES) break;
  }
  if (r.length === 0) return null;
  const d = new Date(lastT);
  const packet = { s: packetId, v: contentVersion, d: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, r };
  return telemetryPacket.parse(packet);
}
