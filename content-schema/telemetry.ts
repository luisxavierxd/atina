// Paquete anónimo de telemetría (un POST por sesión). Lo comparten el cliente y el Worker.
// Sin ID persistente de usuario ni de dispositivo; sólo fecha (nunca hora); sin texto libre.
import { z } from 'zod';

export const MAX_RESPONSES = 200;

export const telemetryResponse = z
  .object({
    i: z.string().regex(/^[a-z0-9-]+(:q\d+)?$/).max(64), // id del reactivo (o set:pregunta)
    iv: z.number().int().min(1).max(10_000), // versión del reactivo
    c: z.union([z.literal(0), z.literal(1)]), // acierto
    t: z.number().int().min(0).max(3600), // segundos
    sol: z.union([z.literal(0), z.literal(1)]), // vio la solución
    th: z.number().min(-6).max(6), // nivel estimado local en la habilidad principal
    se: z.number().min(0).max(3), // su incertidumbre
  })
  .strict();

export const telemetryPacket = z
  .object({
    s: z.string().uuid(), // UUID aleatorio por sesión, descartado al terminar
    v: z.string().regex(/^content@[\w.+-]+$/).max(64),
    d: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    r: z.array(telemetryResponse).min(1).max(MAX_RESPONSES),
  })
  .strict();

export type TelemetryPacket = z.infer<typeof telemetryPacket>;
