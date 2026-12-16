# Atina

Plataforma web estática de práctica adaptativa para exámenes de admisión universitaria. La v1
cubre la **PAA del Tec de Monterrey** (Lectura y Redacción + Matemáticas, escala 400–1600).
Proyecto no oficial: no está afiliado al Tec ni a College Board.

- Estima tu nivel por habilidad (IRT 1PL) y predice tu puntaje **con intervalo de 90 %**.
- Elige el siguiente reactivo según ese nivel: sesión diaria, práctica por tema y simulacros.
- Sin servidor de aplicación, sin cuentas y sin datos personales; celular primero; funciona sin conexión (PWA).

## Cómo correrlo

```bash
npm install
pip install sympy            # sólo para verificar reactivos de Matemáticas
npm run content              # valida content/ y arma public/content/bank.json (incluye lo que está en revisión)
npm run dev                  # http://localhost:5173
npm test                     # motor, contenido, telemetría y Worker (Vitest)
npm run build                # build de producción (sólo contenido publicado; INCLUDE_REVIEW=1 agrega lo revisado)
```

Pruebas en navegador real (Playwright, con el servidor de desarrollo corriendo en el puerto 5179):

```bash
node scripts/smoke.mjs        # onboarding → sesión → resumen → por tema → simulacro → progreso → ajustes
node scripts/smoke-lr.mjs     # lectura con par de evidencia y segmento de redacción, celular y escritorio
node scripts/a11y.mjs         # auditoría WCAG 2.1 AA (axe-core), tema claro y pizarrón
```

## Estructura

```
engine/          TypeScript puro, sin DOM: modelo IRT, bitácora, selector, FSRS, puntaje, simulacro, rejilla, calibración
content/         skills.yaml, exams/*.json, items/<habilidad>/*.json, passages/*.md, segments/*.md
content-schema/  esquemas zod (contenido y paquete de telemetría)
app/             UI sin framework (como el Cuaderno del Borrego, del que hereda tokens, base y pizarrón)
pipeline/        generación (agy), verificación SymPy, filtros de Lectura, revisión de otro modelo, publicación, calibración
worker/          Cloudflare Worker + D1 de telemetría anónima
scripts/         pruebas en navegador, accesibilidad, íconos
```

## Motor adaptativo

- **Modelo del alumno:** por habilidad, nivel θ ~ N(μ, σ²) con actualización bayesiana aproximada
  (filtro de Kalman extendido escalar sobre Rasch/1PL). El estado se deriva re-jugando la bitácora.
  “Ver solución” o abandonar = fallo; una pista no cuenta.
- **Selector:** sesión de hoy 70 % habilidades débiles (P de acierto 0.70–0.85), 20 % repaso FSRS,
  10 % reto. Un reactivo no se repite antes de su fecha FSRS ni más de 2 veces por semana. Las
  lecturas y segmentos entran completos y los pares de evidencia nunca se separan.
- **Puntaje:** composición por subparte y sección con correlación entre habilidades (ρ = 0.7), mapeo
  lineal θ → 200–800 (centro 500, pendiente 110, editable en el perfil) e intervalo de 90 %. La
  tabla oficial de equiparación no es pública: la UI siempre dice “puntaje estimado”.

## Validación del motor (F1)

![Convergencia](docs/convergence.svg)

1,000 alumnos simulados con dificultades conocidas (`npm run sim`):

| Modo de selección | RMSE de θ a 30 reactivos | Reactivos para RMSE ≤ 0.35 | RMSE de b (calibración conjunta) |
| --- | --- | --- | --- |
| Diagnóstico (P ≈ 0.50) | 0.36 | 33 | 0.19 |
| Zona de aprendizaje (P ≈ 0.775) | 0.41 | 47 | 0.20 |

**Hallazgo para el dueño:** el criterio “RMSE ≤ 0.35 tras 30 reactivos” está en el límite teórico
del modelo 1PL. La información de un reactivo es p(1−p): a P = 0.5 vale 0.25 y tras 30 reactivos
σ ≥ 0.34; a P = 0.775 vale 0.17 y σ ≥ 0.40, con cualquier estimador (la EAP exacta da lo mismo
que el filtro de Kalman). Opciones: aceptar 0.42 en la zona de aprendizaje, pedir ~47 reactivos,
o medir el criterio en el modo diagnóstico. La calibración sí cumple (≤ 0.25).

## Contenido: del generador al alumno

1. **Generación** (`pipeline/generate.mjs`, `generate-lr.mjs`) con Antigravity CLI (Gemini), plantillas
   por tipo y habilidad con b objetivo. Todo sale en `draft`. En Lectura, el modelo cita fragmentos
   literales y el script calcula los números de línea (los modelos cuentan mal las líneas).
2. **Filtros automáticos**: esquema zod, render KaTeX, reparación de escapes LaTeX, SymPy confirma
   una sola clave y distractores falsos, reglas de rejilla, pares de evidencia, similitud por
   n-gramas (con textos de control locales vía `CONTROL_TEXTS`, fuera del repo). Pasa → `review`.
3. **Revisión de otro modelo** (`pipeline/review-llm.ts`): un modelo distinto resuelve cada reactivo
   a ciegas; si no coincide o reporta ambigüedad, vuelve a `draft` con bandera para Claude Code.
4. **Muestra humana** (`pipeline/publish.ts sample|publish`): el dueño revisa una muestra por lote;
   si la tasa de error supera 10 %, el lote no se publica.
5. **Datos reales**: la calibración ajusta b y retira reactivos con discriminación negativa.

## Banco grande, día con día

`content/targets.yaml` fija las metas (hoy: 150 reactivos por habilidad de Matemáticas, 150 lecturas,
100 segmentos y 150 reactivos de cohesión, repartidos en 5 intervalos de dificultad).
`node pipeline/daily.mjs` genera lo que más falta mientras quede cuota de Gemini (deja una reserva),
pasa los filtros, hace la revisión a ciegas si queda cuota de Claude y reconstruye el banco; si no
hay cuota, no hace nada. Para que avance solo, prográmala cada 5 horas (Windows):

```powershell
schtasks /Create /TN "banco-admision" /SC HOURLY /MO 5 /TR "E:\proyectos\examen\scripts\daily.cmd"
```

Está registrada en esta máquina pero deshabilitada desde el 14 dic 2026 (el banco llegó a sus metas).
Para reactivarla: `schtasks /Change /TN "banco-admision" /ENABLE`. El registro queda en `.runs/daily.log`;
para quitarla: `schtasks /Delete /TN "banco-admision" /F`.

Si Gemini no tiene cuota, la revisión de lo generado por Claude usa como respaldo **Copilot CLI**
(`npm i -g @github/copilot` y una sesión iniciada; modelo `copilot:auto`, que descarta cualquier
respuesta de un modelo Claude). Cada llamada gasta una *premium request*; `--copilot-reviewer none`
lo apaga. Para probar un revisor sin tocar el banco:
`npx vite-node pipeline/review-trial.ts -- --model copilot:auto --family claude --n 20`.

`node pipeline/plan.mjs` muestra el avance contra las metas. El generador recibe una muestra de los
enunciados existentes para no repetirlos, y la verificación marca los casi duplicados.

## Telemetría anónima (opcional)

Desactivada por defecto. Si el alumno la activa, al cerrar cada sesión se envía un paquete con un
UUID aleatorio nuevo, la fecha (sin hora) y por respuesta: reactivo, versión, acierto, segundos,
si vio la solución y su nivel estimado. Sin la variable `VITE_TELEMETRY_URL` o sin el permiso del
alumno, ninguna petición sale del navegador. El Worker (`worker/`) valida el esquema estricto, no
guarda IP ni encabezados y escribe una fila por sesión en D1; `.github/workflows/calibrate.yml`
recalibra cada noche (y de forma conjunta cada mes).

**Privacidad (LFPDPPP 2025, derechos ARCO):** el aviso integral está en `#/privacidad` (`app/views/privacy.ts`;
el responsable y su contacto se configuran en `app/brand.ts`). Activar la telemetría exige confirmar mayoría de
edad o permiso de madre, padre o tutor; el consentimiento lleva versión (`CONSENT_VERSION` en
`app/telemetry.ts`): si cambia lo que se envía, súbela y la telemetría se apaga hasta que el alumno acepte de
nuevo. El navegador conserva una copia de cada paquete enviado, así el alumno puede verlo y descargarlo
(acceso) y pedir su borrado con `DELETE /v1/sessions/<uuid>` (cancelación); el UUID funciona como llave sin
identificar a nadie y el servidor no puede ligar sesiones entre sí. Borrar todo el progreso pide primero
borrar lo enviado.

**Reportar una pregunta:** tras responder en práctica, “Reportar un problema con esta pregunta” manda al Worker
(`POST /v1/reports`) sólo el id de la pregunta, su versión, la del banco y un motivo de una lista cerrada (sin texto
libre); no depende de la telemetría. `node pipeline/reports.mjs [--days 30]` lista las más reportadas. Sin
`VITE_TELEMETRY_URL`, el enlace abre un correo al contacto de `app/brand.ts`.

## Estado del banco (14 dic 2026)

Metas de `content/targets.yaml` cumplidas: 2,400 reactivos de Matemáticas, 150 lecturas, 100 segmentos y
150 reactivos de cohesión (~2,800 unidades, ~3,500 preguntas). Todo pasó los filtros automáticos.
Pendientes de calidad:
- **Revisión a ciegas de ~1,050 preguntas generadas por Sonnet**: la hace Gemini en las corridas
  programadas en cuanto se reinicie su cuota semanal (17 dic); hasta entonces no se publican.
- **Posición de la clave en Matemáticas**: resuelto (15 dic). `pipeline/rebalance-keys.mjs` dejó A–D en
  25 % cada una reordenando las opciones de 214 reactivos con expresiones (las numéricas conservan su orden
  ascendente); enunciados, claves y distractores no cambiaron. El prompt ya lo corrige para lo nuevo.

## Pendiente del dueño

- Dominio propio (hoy: GitHub Pages).
- Muestra humana de los lotes antes de publicar (`npx vite-node pipeline/publish.ts -- batches`).
- Validar el aviso de privacidad con la escuela.
- Conteo oficial vigente de reactivos por parte (70 / 55 viene de fuentes secundarias).

## Licencia

Código MIT. Los reactivos y lecturas son originales; ningún texto de guías oficiales entra al repo.
