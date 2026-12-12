-- Una fila por sesión. Sin IP, sin encabezados, sin hora: sólo el paquete validado.
CREATE TABLE IF NOT EXISTS sessions (
  s    TEXT PRIMARY KEY,   -- UUID aleatorio por sesión (descartado por el cliente)
  d    TEXT NOT NULL,      -- fecha AAAA-MM-DD
  v    TEXT NOT NULL,      -- versión del contenido
  n    INTEGER NOT NULL,   -- número de respuestas
  body TEXT NOT NULL       -- paquete JSON validado
);
CREATE INDEX IF NOT EXISTS sessions_d ON sessions (d);
