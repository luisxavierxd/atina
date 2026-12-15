// Cloudflare Worker de telemetría anónima. POST /v1/sessions: valida el esquema estricto,
// rechaza > 200 respuestas, escribe una fila (JSON) por sesión en D1. No guarda IP ni
// encabezados; los logs del Worker van desactivados en wrangler.toml.
// DELETE /v1/sessions/<uuid>: borra esa sesión (derecho de cancelación). Sólo el navegador que la
// envió conoce el UUID, así que funciona como llave sin identificar a nadie.
import { telemetryPacket, MAX_RESPONSES } from '../../content-schema/telemetry';

export interface Env {
  DB: D1Like;
  ALLOWED_ORIGIN: string;
}

/** Subconjunto de la API de D1 que usamos (permite probar con un doble). */
export interface D1Like {
  prepare(sql: string): { bind(...v: unknown[]): { run(): Promise<unknown> } };
}

export const MAX_BODY_BYTES = 32 * 1024;

function cors(env: Env, origin: string | null): Record<string, string> {
  const allowed = origin && origin === env.ALLOWED_ORIGIN ? origin : env.ALLOWED_ORIGIN;
  return {
    'access-control-allow-origin': allowed,
    'access-control-allow-methods': 'POST, DELETE, OPTIONS',
    'access-control-allow-headers': 'content-type',
    'access-control-max-age': '86400',
    vary: 'origin',
  };
}

const json = (status: number, body: unknown, headers: Record<string, string>) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

export async function handle(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  const origin = req.headers.get('origin');
  const h = cors(env, origin);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
  if (origin && origin !== env.ALLOWED_ORIGIN) return json(403, { error: 'origin' }, h);
  const del = /^\/v1\/sessions\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(url.pathname);
  if (del) {
    if (req.method !== 'DELETE') return json(405, { error: 'method' }, h);
    try {
      await env.DB.prepare('DELETE FROM sessions WHERE s = ?1').bind(del[1].toLowerCase()).run();
    } catch {
      return json(503, { error: 'unavailable' }, { ...h, 'retry-after': '3600' });
    }
    // Mismo resultado exista o no: no revela qué UUID hay en la base.
    return json(200, { ok: true }, h);
  }
  if (url.pathname !== '/v1/sessions') return json(404, { error: 'not_found' }, h);
  if (req.method !== 'POST') return json(405, { error: 'method' }, h);

  const len = Number(req.headers.get('content-length') ?? 0);
  if (len > MAX_BODY_BYTES) return json(413, { error: 'too_large' }, h);
  const text = await req.text();
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) return json(413, { error: 'too_large' }, h);

  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return json(400, { error: 'json' }, h);
  }
  if (data && typeof data === 'object' && Array.isArray((data as { r?: unknown }).r) && (data as { r: unknown[] }).r.length > MAX_RESPONSES)
    return json(400, { error: 'too_many_responses' }, h);
  const parsed = telemetryPacket.safeParse(data);
  if (!parsed.success) return json(400, { error: 'schema' }, h);

  const p = parsed.data;
  try {
    // Sólo el paquete validado (re-serializado): nada de IP, encabezados ni hora del servidor.
    await env.DB.prepare('INSERT OR IGNORE INTO sessions (s, d, v, n, body) VALUES (?1, ?2, ?3, ?4, ?5)')
      .bind(p.s, p.d, p.v, p.r.length, JSON.stringify(p))
      .run();
  } catch {
    // D1 rechaza al exceder el límite diario del plan gratuito: el cliente reintenta.
    return json(503, { error: 'unavailable' }, { ...h, 'retry-after': '3600' });
  }
  return json(202, { ok: true }, h);
}

export default { fetch: handle };
