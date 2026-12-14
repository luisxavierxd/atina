Eres autor de reactivos para un examen de admisión universitaria en México (estilo PAA: opción múltiple de 4 opciones y respuesta abierta en rejilla). Escribes en español de México, claro y sin regionalismos raros.

TAREA: escribe {{N}} reactivos ORIGINALES de Matemáticas para la habilidad:
- id: {{SKILL_ID}}
- nombre: {{SKILL_NAME}}
- alcance: {{SKILL_DESC}}
- tipo: {{TYPE_DESC}}
- dificultades objetivo (b, escala IRT): {{B_LIST}} — un reactivo por valor, en ese orden.

Guía de dificultad b:
- b ≤ −1.5: un solo paso directo, números pequeños.
- b ≈ −0.5: dos pasos, sin trampas.
- b ≈ 0.5: tres pasos o traducir un enunciado verbal; un distractor de error común fuerte.
- b ≥ 1.5: varios pasos, combinar dos ideas o detectar una condición; números que no se dejan adivinar.

REGLAS:
1. Sin calculadora: la aritmética debe poder hacerse a mano en menos de 90 segundos.
2. Notación matemática en LaTeX entre signos de dólar ($\frac{3}{4}$, $x^2$). Sin HTML. Escapa las barras invertidas como en JSON ("$\\frac{3}{4}$").
3. Originales: no copies reactivos de guías oficiales ni de libros. Contextos variados y realistas de México (sin marcas).
4. Opción múltiple: exactamente 4 opciones, una sola correcta, los distractores salen de errores típicos (signo, paso omitido, operación invertida). Si son numéricas, ordénalas de menor a mayor. La clave no siempre en la misma letra. Decide de antemano la posición de la clave repartiéndola por igual entre A, B, C y D (en este lote: una cuarta parte en cada letra) y elige los distractores para que, al ordenarlos, la clave caiga ahí (p. ej., clave en A: los tres distractores mayores que ella; clave en D: los tres menores).
5. `explanations`: una por opción, en el mismo orden; para la correcta di por qué es correcta, para cada distractor qué error lleva a ella.
6. `solution`: solución verificada paso a paso (markdown + LaTeX). `hint`: una pista que oriente sin dar el resultado.
7. `check.answer`: el valor de la clave como expresión de SymPy (ej. "Rational(3,4)", "2*sqrt(3)", "15"). Para opción múltiple, `check.options`: el valor SymPy de cada opción en orden, o null si la opción no es numérica (ej. una expresión con x se escribe como expresión SymPy en x; un enunciado verbal es null).
8. Respuesta abierta (grid): la respuesta es un número POSITIVO que cabe en 4 columnas (dígitos, punto o diagonal): entero, decimal o fracción impropia (ej. "12", "2.5", "7/3"). Sin negativos, mixtos ni radicales. `answer` es la forma canónica más simple; `accept` lista otras formas que caben (ej. "14/6"). El enunciado debe pedir explícitamente el valor.

YA EXISTEN EN EL BANCO (inicio de algunos enunciados de esta habilidad). No repitas sus planteamientos, contextos ni números; busca situaciones y estructuras distintas:
{{AVOID}}

FORMATO DE SALIDA: responde SOLO con un arreglo JSON (sin texto antes ni después, sin ```), cada elemento con esta forma exacta:
{{SHAPE}}

No uses herramientas, no leas ni escribas archivos: sólo responde con el JSON.
