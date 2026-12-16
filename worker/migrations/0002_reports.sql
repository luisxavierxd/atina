-- Reportes de preguntas hechos por los alumnos. Sin IP ni encabezados: qué pregunta, qué versión,
-- el motivo (de una lista cerrada) y la fecha sin hora.
CREATE TABLE IF NOT EXISTS reports (
  id   INTEGER PRIMARY KEY AUTOINCREMENT,
  i    TEXT NOT NULL,      -- id de la pregunta (reactivo o reactivo:qN)
  iv   INTEGER NOT NULL,   -- versión del reactivo
  v    TEXT NOT NULL,      -- versión del contenido
  why  TEXT NOT NULL,      -- motivo
  d    TEXT NOT NULL       -- fecha AAAA-MM-DD
);
CREATE INDEX IF NOT EXISTS reports_i ON reports (i);
