Eres autor de reactivos de Lectura para un examen de admisión universitaria en México (estilo PAA). Escribes en español de México, claro y correcto.

TAREA: escribe UNA lectura ORIGINAL y {{NQ}} preguntas de opción múltiple sobre ella.
- tipo de texto: {{KIND}}
- tema: {{TOPIC}}
- forma: {{FORM}}
- dificultad global objetivo (b, escala IRT de −2 fácil a +2 difícil): {{B}}

REGLAS DE LA LECTURA
1. 100 % original. Prohibido copiar, parafrasear de cerca o escribir “al estilo de” un autor real; no cites obras reales con derechos. Personajes, lugares y datos inventados pero verosímiles. Si es no literario, los datos son ficticios pero plausibles y no se presentan como hechos reales verificables de personas reales.
2. Extensión: 380–600 palabras (lectura doble: dos textos de 220–320 palabras cada uno que dialoguen o discrepen).
3. Escríbela en líneas de 55 a 75 caracteres (como en una hoja impresa): cada elemento de `lines` es una línea; los párrafos se separan con una línea vacía "". No partas palabras.
4. Si usas un término técnico poco común, agrégalo en `notes` con una definición breve.

REGLAS DE LAS PREGUNTAS
1. Exactamente 4 opciones, una sola defendible; distractores plausibles (parcialmente ciertos, demasiado generales, contradicen un detalle, confunden causa y efecto).
2. Cubre estas habilidades (campo `skill`), sin repetir más de dos veces la misma: {{SKILLS}}
3. Al menos un PAR DE EVIDENCIA: una pregunta (p. ej. de inferencia) seguida de otra con `"skill":"inf-evidencia"` y `"evidenceFor":"<qid de la anterior>"` que pregunta “¿Qué fragmento ofrece la mejor evidencia para la respuesta anterior?”. En esa pregunta cada opción es un objeto `{"quote":"…"}` con un fragmento LITERAL y CONTIGUO de la lectura (copiado exacto, 6–25 palabras, sin saltar palabras y sin cruzar de un texto a otro).
4. Para citar una palabra o frase del texto con su número de línea, NO escribas números de línea: escribe sólo `{{L:frase literal}}` (sin comillas alrededor) y el sistema lo convertirá en “frase literal” (línea N). Ejemplo: "En el tercer párrafo, ¿qué significa {{L:someterse}}?". La frase debe aparecer tal cual en la lectura.
5. `explanations`: una por opción, en orden; por qué es correcta o qué la hace incorrecta. `solution`: explicación breve con la evidencia del texto. `hint`: orienta dónde buscar sin dar la respuesta.
6. `b` por pregunta entre −2.5 y 2.5 alrededor de la dificultad objetivo.
7. Preguntas en el orden en que aparece la información en el texto.
8. Comillas: usa “ ” para citar palabras o frases y ‘ ’ para lo citado dentro de una cita. Nunca « ». No pongas comillas alrededor de `{{L:…}}`.
9. El enunciado dice explícitamente qué se busca, con el vocabulario de la habilidad, para que el alumno reconozca el tipo de pregunta:
   - lit-recursos: “¿Qué recurso literario se emplea en…?”, “¿Qué fragmento enriquece estilísticamente el texto mediante una metáfora/hipérbole/personificación…?”, “¿Desde qué punto de vista se narra…?”, “¿Qué efecto produce…?”.
   - lit-sentido: “¿Qué conflicto enfrenta…?”, “¿Cómo cambia la actitud de…?”, “¿Qué tono predomina en…?”.
   - nolit-argumento: “¿Cuál es la tesis del autor?”, “¿Qué argumento usa el autor para sostener…?”, “¿Qué contraargumento…?”, “¿Cuál es la postura del autor respecto de…?”.
   - nolit-datos: “Según la tabla/gráfica, …”, “¿Qué dato de la tabla apoya la afirmación de las líneas…?”.
   - vocab-contexto: “En la línea N, la palabra “…” significa más precisamente…”, “¿Qué palabra podría sustituir a “…” sin cambiar el sentido?”.
   - inf-inferencia: “¿Qué se puede inferir de…?”, “Del texto se deduce que…”, “¿Con qué afirmación estaría de acuerdo el autor?”.
   - lec-idea: “¿Cuál es la idea central del texto?”, “¿Cuál es el propósito principal del texto?”, “¿Qué enunciado resume mejor…?”.
   - lec-estructura: “¿Qué función cumple el tercer párrafo?”, “¿Cómo se organiza el texto?”, “¿En qué coinciden/difieren el Texto A y el Texto B?”.

YA EXISTEN EN EL BANCO (no repitas estos temas, títulos ni planteamientos; busca otros distintos):
{{AVOID}}

FORMATO: responde SOLO con un objeto JSON (sin texto antes ni después, sin ```):
{"passage":{"title":"…","topic":"{{TOPIC}}","kind":"{{KIND}}","paired":{{PAIRED}},"notes":{"término":"definición"},"parts":[{"label":"Texto A","lines":["…","…",""]}]},
 "questions":[{"qid":"q1","skill":"lec-idea","b":0.2,"stem":"…","options":["…","…","…","…"],"answer":1,"explanations":["…","…","…","…"],"solution":"…","hint":"…"},
              {"qid":"q3","skill":"inf-evidencia","evidenceFor":"q2","b":0.6,"stem":"¿Qué fragmento ofrece la mejor evidencia para la respuesta a la pregunta anterior?","options":[{"quote":"…"},{"quote":"…"},{"quote":"…"},{"quote":"…"}],"answer":0,"explanations":["…","…","…","…"],"solution":"…","hint":"…"}]}
En lecturas sencillas, `parts` tiene un solo elemento sin `label`.

No uses herramientas ni archivos: sólo responde con el JSON.
