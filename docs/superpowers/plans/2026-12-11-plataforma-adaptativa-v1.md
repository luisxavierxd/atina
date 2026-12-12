# Plataforma adaptativa de admisión — v1 funcional (F0–F4) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sitio estático, celular primero, que estima el nivel del alumno por habilidad (IRT 1PL), elige reactivos, corre sesiones (hoy / por tema / simulacro) y predice el puntaje PAA-Tec con intervalo, sin servidor ni cuentas.

**Spec:** Claude Doc "Spec sheet — Plataforma adaptativa de admisión" (https://claude.ai/artifact/Y3eA6888KrQ2nKQ2udDgep). Las decisiones A1–P1 están cerradas.

**Architecture:** Monorepo de un solo paquete. `engine/` es TypeScript puro sin DOM (modelo, selector, simulador, puntaje, dominio, FSRS) y no conoce ningún examen: todo llega de `content/exams/*.json`. `app/` es la UI en TS sin framework (el Cuaderno es HTML+JS sin framework; esto cierra la pregunta abierta “Framework”), reutiliza sus tokens/CSS y guarda una bitácora de eventos en IndexedDB (Dexie); el estado del alumno se deriva siempre re-jugando la bitácora. `content/` se valida con zod; `pipeline/` genera reactivos con Antigravity (`agy`, Gemini) y los verifica con sympy. `worker/` es el Cloudflare Worker de telemetría (código + tests; el deploy requiere la cuenta del dueño).

**Tech Stack:** Vite 7 + TypeScript, vite-plugin-pwa, KaTeX, Dexie, zod, ts-fsrs, Vitest, yaml; Python 3 + sympy para verificar reactivos; Cloudflare Worker + D1.

**Reglas de repo:** commits solo a nombre del dueño, sin `Co-Authored-By` ni “Generated with” (P1). Nada de texto de guías oficiales en el repo.

---

## Mapa de archivos

```
content/
  skills.yaml                 # 10 subpartes, ~26 habilidades, prereqs
  exams/paa-tec.json          # perfil (bloque del spec + scoreMap)
  items/<skill>/*.json        # reactivos (published/review/draft)
  passages/*.md  segments/*.md
engine/
  types.ts                    # Item, Skill, ExamProfile, Event, StudentState
  irt.ts                      # pCorrect, kalmanUpdate
  student.ts                  # replay(events) -> StudentState
  scoring.ts                  # θ -> 200–800 / 10–40 + IC 90 %
  mastery.ts                  # Nuevo/En progreso/Competente/Dominado
  review.ts                   # cola FSRS (ts-fsrs) + control de exposición
  selector.ts                 # sesión de hoy 70/20/10, por tema, reto
  exam-form.ts                # arma simulacro desde el perfil
  grid.ts                     # validador de respuesta abierta
  calibrate.ts                # b por regresión logística contra θ
  gamification.ts             # racha, meta semanal, insignias
  sim/students.ts             # simulación de alumnos (F1)
  index.ts
content-schema/schema.ts      # zod de reactivos, skills, perfil
app/                          # UI (index.html en raíz -> app/main.ts)
  main.ts router.ts store.ts db.ts content.ts
  styles/ (tokens.css, base.css, theme.css copiados del Cuaderno + app.css)
  views/ onboarding.ts home.ts topics.ts practice.ts exam.ts summary.ts settings.ts
  components/ bubble.ts item-view.ts grid-input.ts passage.ts chart.ts
pipeline/
  generate.mjs  prompts/*.md  verify_math.py  build-content.mjs  similarity.mjs
worker/ src/index.ts  schema.ts  wrangler.toml  test/
tests/ (vitest) engine/*.test.ts  content.test.ts
.github/workflows/ci.yml deploy.yml
```

---

### Task 1 (F0): Esqueleto Vite + TS + Vitest + PWA + tokens del Cuaderno

**Files:** `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `app/main.ts`, `app/styles/*`, `.gitignore`, `README.md`

- [ ] `npm init`, instalar: `vite typescript vitest vite-plugin-pwa katex dexie zod ts-fsrs yaml @types/node`.
- [ ] Copiar `tokens.css`, `base.css`, `theme.css` de `E:\Portfolio\cuaderno-src\shared\css` a `app/styles/` (referencia, no re-describir). Añadir en `app/styles/exam.css` el modo claro “hoja de examen” (papel blanco, retícula tenue, burbujas A–D) y la paleta D2: `--lr-lectura` azul, `--lr-redaccion` violeta, `--mat` verde, `--ing` ámbar, en claro y pizarrón, con contraste AA.
- [ ] Fuentes D3: Atkinson Hyperlegible (UI), Source Serif 4 (lecturas), OpenDyslexic opcional (Ajustes), IBM Plex Mono para números.
- [ ] `npm run build` y `npx vitest run` pasan con un test trivial. Commit `chore: esqueleto Vite + TS + PWA`.

### Task 2 (F1): `engine/irt.ts` — probabilidad y actualización bayesiana

Modelo: por habilidad, θ ~ N(μ, σ²). Respuesta y∈{0,1} a un reactivo de dificultad b con peso w (1 para la principal, 0.5 para secundarias). Paso de Kalman extendido (Laplace de un paso):

```ts
export const pCorrect = (theta: number, b: number) => 1 / (1 + Math.exp(-(theta - b)));
export function kalmanUpdate(s: {mu:number; sigma:number}, b: number, y: 0|1, w = 1) {
  const p = pCorrect(s.mu, b);
  const prec = 1 / (s.sigma ** 2) + w * p * (1 - p);
  const sigma2 = 1 / prec;
  return { mu: s.mu + w * sigma2 * (y - p), sigma: Math.sqrt(sigma2) };
}
```

- [ ] Tests: p(0,0)=0.5; acierto sube μ y baja σ; fallo baja μ; σ monótona decreciente; w=0 no cambia nada.
- [ ] Implementar, verde, commit.

### Task 3 (F1): `engine/student.ts` — estado derivado de la bitácora

`Event = {t:number; kind:'answer'; itemId; itemVersion; skills:{id,w}[]; b; correct; usedSolution; hintUsed; ms; mode} | {kind:'challenge', skill, passed}`. `replay(events, priors)` → `{skills: Record<id,{mu,sigma,n,lastSeen}>, ...}`. `usedSolution` ⇒ correct=0 (D6); `hintUsed` no cambia nada. Abandono se registra como answer con correct=0.

- [ ] Tests: replay de lista vacía = priors; ver solución cuenta como fallo; replay es determinista (mismo resultado dos veces); reactivo multi-habilidad actualiza ambas con su peso.

### Task 4 (F1): `engine/scoring.ts`

Perfil trae `scoreMap: { section: {center:500, slope:110}, subscore:{center:25, slope:5.5} }` (parámetros editables, recalibrables con puntajes de voluntarios). θ de sección = media ponderada (peso de examen) de μ de sus habilidades; σ de sección = sqrt(Σ w²σ²)/Σw con piso. Puntaje = clamp(center + slope·θ); IC90 = ±1.645·slope·σ, recortado a la escala. Total = suma de partes.

- [ ] Tests: θ=0 → 500; clamp en 200/800; IC se angosta al bajar σ; total = suma.

### Task 5 (F1): `engine/mastery.ts`

`b típico` = 0 (parámetro del perfil `typicalB`). Nuevo si n<5; Competente si P(θ,typicalB)≥0.70 y σ≤0.5; Dominado si P≥0.85, σ≤0.35 y reto aprobado; resto En progreso. Tests de cada frontera.

### Task 6 (F1): `engine/grid.ts` — validador de respuesta abierta

Reglas PAA: solo dígitos, `.`, `/`; ≤4 caracteres; sin negativos, mixtos ni radicales; fracción a/b (impropia ok) se compara exacta; decimal: si la clave cabe exacta en 4 columnas debe ser igual; si no, debe usar la precisión máxima (decimales = 4 − len(parte entera sin cero) − 1) y coincidir con truncado o redondeo. `accept[]` agrega equivalentes.

- [ ] Tests (criterio F2): 2/3 acepta `2/3`, `4/6`, `.666`, `.667`; rechaza `.66`, `.67`, `0.66`, `-2/3`, `1 1/2`, `√2`, `0.666` (5 columnas). 2.5 acepta `2.5`, `5/2`, `10/4`.

### Task 7 (F1): `engine/review.ts` + `engine/selector.ts`

- review: tarjeta FSRS por reactivo visto (ts-fsrs; acierto→Good, fallo/solución→Again). Exposición: no antes de su fecha FSRS y ≤2 veces por semana.
- selector `pickNext(ctx)`: elegible = publicado, no bloqueado por exposición. Sesión de hoy: cubeta por sorteo 70 % débil (habilidad ∝ peso_examen·softmax(−μ)), 20 % repaso vencido (si no hay, cae a débil), 10 % reto (P≈0.55). En débil: reactivo con P(μ,b) más cercano a 0.775 dentro de [0.70,0.85] si existe. Por tema: filtra habilidad/subparte/sección. Sets (passage/segment) entran completos: el selector devuelve una “unidad” (1 reactivo o set entero).
- [ ] Tests: con RNG semillado, 1000 selecciones dan ≈70/20/10 (±5 %); P objetivo respetada; reactivo visto hoy 2 veces esta semana no sale; un set nunca se parte.

### Task 8 (F1): `engine/calibrate.ts` + `engine/sim/students.ts` + reporte

- calibrate: para cada reactivo, b̂ que resuelve Σ(y − σ(θ−b)) = 0 por Newton, con error estándar 1/sqrt(Σp(1−p)).
- sim: N alumnos θ~N(0,1) por habilidad, banco de juguete con b conocidos ~N(0,1.2), responden con P real; corre el motor; mide RMSE de μ vs θ tras 30 reactivos por habilidad en modo objetivo-0.775 y en modo máxima información (P≈0.5). Calibración: con θ̂ de los alumnos, recupera b, RMSE vs b real.
- [ ] Test (criterio F1): RMSE de b ≤ 0.25; RMSE de θ reportado para ambos modos; el modo de máxima información ≤ 0.35. (Límite teórico: a P=0.775 la información por reactivo es 0.174 ⇒ tras 30, σ≈0.40; documentarlo en README como hallazgo para el dueño.)
- [ ] `npm run sim` escribe `docs/convergence.svg` (gráfica de convergencia para el README).

### Task 9: `engine/exam-form.ts` + `engine/gamification.ts`

- exam-form: desde el perfil, por sección: n reactivos balanceados por subparte (proporcional a `subscoreWeights`), sets completos, orden fácil→difícil salvo sets (orden del texto); devuelve partes con minutos. Si el banco no alcanza, forma reducida proporcional y bandera `reduced`.
- gamification: racha (día cuenta con ≥10 reactivos o ≥10 min; 1 comodín por semana ISO, automático), meta semanal = reactivos restantes del plan ÷ semanas al examen, insignias G5. Todo derivado de la bitácora.
- [ ] Tests: la forma respeta conteos y no parte sets; racha con un hueco de un día usa comodín; dos huecos la rompen.

### Task 10: Esquema de contenido + `skills.yaml` + perfil

- `content-schema/schema.ts` (zod): Item (mc/grid/passage-set/segment-set con campos del spec), Skill, ExamProfile.
- `content/skills.yaml`: 10 subpartes y habilidades con prereqs.
- `content/exams/paa-tec.json`: bloque del spec + `scoreMap`, `typicalB`, `subscoreWeights`, `sectionColors`.
- `pipeline/build-content.mjs`: lee `content/`, valida, emite `public/content/bank.json` (solo published) y falla con mensajes claros.
- [ ] Test `tests/content.test.ts`: todo archivo valida; ids únicos; cada skill de reactivo existe; cada subparte del perfil tiene habilidades.

### Task 11 (F2): Pipeline de generación de Matemáticas con `agy`

- `pipeline/prompts/mc-math.md`, `grid-math.md`: plantilla por habilidad con b objetivo, ≈10 reactivos por solicitud, JSON que cumple el esquema, `status:"draft"`, sin calculadora, español de México, originales; incluye `check` = expresión sympy de la clave y `optionValues` sympy por opción.
- `pipeline/generate.mjs --skill <id> --type mc|grid --n 10 --b -1,0,1`: llama `agy -p ... --model gemini-4-neon-high --output-format text`, extrae JSON, asigna ids estables, guarda en `content/items/<skill>/`.
- `pipeline/verify_math.py`: sympy evalúa `check`, confirma que la clave coincide y que ningún distractor coincide; grid: clave pasa el validador; KaTeX renderiza stem/opciones; dedupe por n-gramas. Pasa → `review`; falla → `draft` con motivo.
- Revisión: Claude revisa lo marcado + muestra 5–10 %; aprobados → `published`. Muestra humana queda para el dueño.
- [ ] Meta F2: ≥40 publicados por habilidad de Matemáticas.

### Task 12 (F3): Lectura y Redacción

- prompts passage-set (lectura original 350–700 palabras, topic, kind, 4–6 preguntas, pares de evidencia con rangos de líneas) y segment-set (enunciados numerados, operación ∈ {elisión, adición, generalización, integración, particularización}); preguntas sueltas de vocabulario/inferencia como mc.
- `pipeline/similarity.mjs`: n-gramas (5-gram Jaccard) contra el banco y lista de textos de control locales (fuera del repo, ruta por variable de entorno).
- [ ] Test de motor: 10,000 sesiones simuladas, ningún par de evidencia separado.

### Task 13: App — datos, router, onboarding, inicio

- `db.ts` (Dexie: `events`, `settings`, `outbox`), `store.ts` (replay en memoria; el motor corre en un Web Worker vía `engine.worker.ts`), `content.ts` (carga bank.json + calibration.json opcional).
- Onboarding 3 pasos saltables (examen+fecha → diagnóstico opcional → telemetría). Inicio: puntaje estimado con banda, cuenta regresiva, botón “Sesión de hoy” fijo abajo, 10 burbujas, racha y meta.

### Task 14: App — práctica, lectura, redacción, rejilla

- Un reactivo por pantalla; opciones-burbuja A–D; tachar opción; marcar; pista (texto de la solución parcial: primer paso); ver solución (=fallo). Retroalimentación con explicación por distractor. Lectura: líneas numeradas, pestañas Texto·Preguntas en celular, dos columnas en escritorio. Redacción: resaltado del enunciado citado. Rejilla de 4 columnas con validación en vivo y teclado numérico.

### Task 15: App — por tema, simulacro, resumen, ajustes, gráfica XP

- Árbol Sección›Subparte›Habilidad con burbujas y aviso de prerrequisito; largo 10/20/15 min. Simulacro: cronómetro por parte, cuadrícula de navegación, banderas, sin feedback hasta el final, resultados por parte/subparte/tiempo. Resumen de sesión. Ajustes: examen, tema, tamaño de letra, fuente dislexia, exportar/importar JSON, telemetría. Reto de cierre (5 difíciles, 4/5, reintento tras 48 h). Gráfica G6.

### Task 16 (F4): Telemetría + Worker

- Cliente: si opt-in, al cerrar sesión arma el paquete exacto del spec (`s`,`v`,`d`,`r[]`), lo pone en `outbox` y hace POST; reintenta. Sin opt-in: ninguna petición (test con fetch espiado).
- Worker: `POST /v1/sessions`, zod estricto (`.strict()`), ≤200 respuestas, una fila JSON en D1, sin IP/encabezados, CORS al dominio. Tests con Vitest (handler puro).
- `.github/workflows/calibrate.yml` nocturno (bajar D1 → calibrate → calibration.json) queda listo pero inactivo hasta tener secretos.

### Task 17: CI, PWA, accesibilidad, verificación final

- `ci.yml`: typecheck, vitest, build-content, build. `deploy.yml` a GitHub Pages (requiere que el dueño cree el repo remoto).
- Lighthouse PWA/a11y ≥90 localmente; navegación por teclado; nada solo por color.
- Prueba manual en navegador (Playwright/headless) de cada pantalla en 390 px y 1280 px, claro y pizarrón.
