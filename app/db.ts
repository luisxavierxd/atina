// Persistencia local (IndexedDB vía Dexie). Nada sale del navegador salvo el paquete
// anónimo de telemetría, y sólo si el alumno lo activa.
import Dexie, { type Table } from 'dexie';
import type { EngineEvent } from '../engine/types';

export interface StoredEvent { id?: number; ev: EngineEvent }
export interface KV { key: string; value: unknown }
export interface Outbox { id?: number; body: string; tries: number; createdAt: number }
/** Copia local de cada paquete ya enviado: sólo este navegador la tiene. Permite ver lo enviado
 *  (acceso) y pedir que se borre del servidor (cancelación) sin identificar al alumno. */
export interface Sent { s: string; body: string; sentAt: number }

class Db extends Dexie {
  events!: Table<StoredEvent, number>;
  kv!: Table<KV, string>;
  outbox!: Table<Outbox, number>;
  sent!: Table<Sent, string>;
  constructor() {
    super('admision');
    this.version(1).stores({ events: '++id', kv: 'key', outbox: '++id' });
    this.version(2).stores({ events: '++id', kv: 'key', outbox: '++id', sent: 's' });
  }
}

export const db = new Db();

export interface Settings {
  examId: string;
  examDate: string | null;
  onboarded: boolean;
  telemetry: boolean;
  /** Versión del aviso aceptada al activar la telemetría; si cambia lo que se envía, se pide de nuevo. */
  telemetryConsent?: number | null;
  weeklyGoal: number | null;
  marked: string[];
}

export const DEFAULT_SETTINGS: Settings = {
  examId: 'paa-tec',
  examDate: null,
  onboarded: false,
  telemetry: false,
  weeklyGoal: null,
  marked: [],
};

export async function loadSettings(): Promise<Settings> {
  const row = await db.kv.get('settings');
  return { ...DEFAULT_SETTINGS, ...((row?.value as Partial<Settings>) ?? {}) };
}

export const saveSettings = (s: Settings) => db.kv.put({ key: 'settings', value: s });

export async function loadEvents(): Promise<EngineEvent[]> {
  return (await db.events.orderBy('id').toArray()).map((r) => r.ev);
}

export const appendEvent = (ev: EngineEvent) => db.events.add({ ev });

/** Exportación completa del progreso (reemplaza al login: A4). */
export async function exportJson(): Promise<string> {
  return JSON.stringify({ format: 'admision-progreso', v: 1, exportedAt: new Date().toISOString(), settings: await loadSettings(), events: await loadEvents() });
}

export async function importJson(text: string): Promise<number> {
  const data = JSON.parse(text);
  if (data?.format !== 'admision-progreso' || !Array.isArray(data.events)) throw new Error('El archivo no es un respaldo de progreso válido.');
  const events = data.events as EngineEvent[];
  for (const e of events) if (!e || typeof e.t !== 'number' || !['answer', 'challenge', 'session'].includes(e.kind)) throw new Error('El respaldo tiene eventos dañados.');
  await db.transaction('rw', db.events, db.kv, async () => {
    await db.events.clear();
    await db.events.bulkAdd(events.map((ev) => ({ ev })));
    await saveSettings({ ...DEFAULT_SETTINGS, ...data.settings, onboarded: true });
  });
  return events.length;
}

export async function resetAll() {
  await db.transaction('rw', db.events, db.kv, db.outbox, db.sent, async () => {
    await db.events.clear();
    await db.kv.clear();
    await db.outbox.clear();
    await db.sent.clear();
  });
}
