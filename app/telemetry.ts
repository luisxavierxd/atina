// Telemetría opcional (opt-in). Sin activarla, ninguna petición sale del navegador.
// Si el Worker rechaza (p. ej. límite diario de D1), el paquete queda en IndexedDB y se reintenta.
import { db } from './db';
import { store } from './store';
import { buildPacket } from './telemetry-packet';
import { uuid } from './ui';

const ENDPOINT: string | undefined = import.meta.env.VITE_TELEMETRY_URL;
const MAX_AGE = 14 * 86_400_000;
/** Súbela si cambia lo que contiene el paquete: la telemetría se apaga hasta que el alumno acepte otra vez. */
export const CONSENT_VERSION = 1;

export function telemetryEnabled() {
  return !!ENDPOINT && store.settings?.telemetry === true && store.settings.telemetryConsent === CONSENT_VERSION;
}

// Sólo sesiones que terminan en esta visita: importar un respaldo nunca sube sesiones viejas.
store.onRecord((ev) => {
  if (ev.kind === 'session' && ev.phase === 'end') void enqueue(ev.sessionId);
});

async function enqueue(sessionId: string) {
  if (!telemetryEnabled()) return;
  const c = store.content;
  // El UUID del paquete es nuevo por sesión; sólo este navegador lo conserva (tabla `sent`) para
  // poder mostrar y borrar lo enviado. El servidor no puede ligar sesiones entre sí.
  const packet = buildPacket(store.events, sessionId, c.bank.version, c.skills.map((s) => s.id), uuid(), c.bOf);
  if (!packet) return;
  await db.outbox.add({ body: JSON.stringify(packet), tries: 0, createdAt: Date.now() });
  await flushOutbox();
}

export async function flushOutbox() {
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
      if (res.ok) {
        await db.transaction('rw', db.outbox, db.sent, async () => {
          await db.sent.put({ s: JSON.parse(row.body).s, body: row.body, sentAt: Date.now() });
          await db.outbox.delete(row.id!);
        });
      } else if (res.status === 400) await db.outbox.delete(row.id!); // paquete inválido: no reintentar
      else await db.outbox.update(row.id!, { tries: row.tries + 1 });
    } catch {
      await db.outbox.update(row.id!, { tries: row.tries + 1 });
    }
  }
}

window.addEventListener('online', () => void flushOutbox());

/** ¿Hay servidor configurado? Sin él, nada sale del navegador. */
export const telemetryConfigured = () => !!ENDPOINT;

/** Derecho de acceso: lo que se envió desde este navegador, tal cual. */
export async function sentPackets() {
  return (await db.sent.orderBy('s').toArray()).sort((a, b) => a.sentAt - b.sentAt);
}

/**
 * Derecho de cancelación: pide al servidor borrar cada sesión enviada desde este navegador y descarta
 * lo pendiente. Devuelve cuántas quedaron sin borrar (sin conexión o servidor no disponible).
 */
export async function deleteSent(): Promise<number> {
  await db.outbox.clear();
  if (!ENDPOINT) return (await db.sent.count());
  let failed = 0;
  for (const p of await db.sent.toArray()) {
    try {
      const res = await fetch(`${ENDPOINT}/v1/sessions/${p.s}`, { method: 'DELETE', credentials: 'omit', referrerPolicy: 'no-referrer' });
      if (res.ok) await db.sent.delete(p.s);
      else failed++;
    } catch {
      failed++;
    }
  }
  return failed;
}

export const REPORT_REASONS = [
  ['clave', 'La respuesta marcada como correcta está mal'],
  ['varias', 'Hay más de una respuesta correcta'],
  ['confusa', 'La pregunta no se entiende o le falta información'],
  ['dibujo', 'Algo se ve mal (fórmula, tabla, texto)'],
  ['otro', 'Otro problema'],
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number][0];

const REPORTED = 'reportadas';
export function alreadyReported(id: string): boolean {
  try {
    return (JSON.parse(localStorage.getItem(REPORTED) ?? '[]') as string[]).includes(id);
  } catch {
    return false;
  }
}

/**
 * Reporte de una pregunta: es una acción explícita del alumno, así que no depende de la telemetría.
 * Sólo viaja el id de la pregunta, su versión, la del banco y un motivo de la lista; nada de texto libre.
 */
export async function reportQuestion(id: string, itemVersion: number, why: ReportReason): Promise<boolean> {
  if (!ENDPOINT) return false;
  try {
    const res = await fetch(`${ENDPOINT}/v1/reports`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ i: id, iv: itemVersion, v: store.content.bank.version, why }),
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
    if (!res.ok) return false;
    try {
      const list = JSON.parse(localStorage.getItem(REPORTED) ?? '[]') as string[];
      localStorage.setItem(REPORTED, JSON.stringify([...list, id].slice(-500)));
    } catch {
      /* sin almacenamiento: sólo se pierde el aviso de “ya reportada” */
    }
    return true;
  } catch {
    return false;
  }
}
