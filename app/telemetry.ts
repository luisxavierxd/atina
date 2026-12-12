// Telemetría opcional (opt-in). Sin activarla, ninguna petición sale del navegador.
// Si el Worker rechaza (p. ej. límite diario de D1), el paquete queda en IndexedDB y se reintenta.
import { db } from './db';
import { store } from './store';
import { buildPacket } from './telemetry-packet';
import { uuid } from './ui';

const ENDPOINT: string | undefined = import.meta.env.VITE_TELEMETRY_URL;
const MAX_AGE = 14 * 86_400_000;

export function telemetryEnabled() {
  return !!ENDPOINT && store.settings?.telemetry === true;
}

let lastLen = 0;
store.subscribe(() => {
  const evs = store.events;
  if (evs.length === lastLen) return;
  const newOnes = evs.slice(lastLen);
  lastLen = evs.length;
  for (const ev of newOnes) if (ev.kind === 'session' && ev.phase === 'end') void enqueue(ev.sessionId);
});

async function enqueue(sessionId: string) {
  if (!telemetryEnabled()) return;
  const c = store.content;
  // El UUID del paquete es nuevo y no se guarda en ningún otro lado.
  const packet = buildPacket(store.events, sessionId, c.bank.version, c.skills.map((s) => s.id), uuid(), c.bOf);
  if (!packet) return;
  await db.outbox.add({ body: JSON.stringify(packet), tries: 0, createdAt: Date.now() });
  await flushOutbox();
}

export async function flushOutbox() {
  lastLen = store.events.length;
  if (!telemetryEnabled()) {
    // Si el alumno la desactivó, se descarta lo pendiente.
    if (store.settings && !store.settings.telemetry) await db.outbox.clear();
    return;
  }
  for (const row of await db.outbox.toArray()) {
    if (Date.now() - row.createdAt > MAX_AGE) {
      await db.outbox.delete(row.id!);
      continue;
    }
    try {
      const res = await fetch(`${ENDPOINT}/v1/sessions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: row.body, credentials: 'omit', referrerPolicy: 'no-referrer', keepalive: true });
      if (res.ok || res.status === 400) await db.outbox.delete(row.id!); // 400 = paquete inválido: no reintentar
      else await db.outbox.update(row.id!, { tries: row.tries + 1 });
    } catch {
      await db.outbox.update(row.id!, { tries: row.tries + 1 });
    }
  }
}

window.addEventListener('online', () => void flushOutbox());
