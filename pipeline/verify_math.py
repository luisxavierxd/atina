#!/usr/bin/env python3
"""Filtro automático de Matemáticas (CI): SymPy evalúa cada reactivo y confirma
una sola clave correcta y distractores falsos; reglas de rejilla para respuesta abierta.

Uso: python pipeline/verify_math.py [--promote] [--skill alg-lineales]
  --promote  draft que pasa → review; review que falla → draft con flags.
Sale con código 1 si algún reactivo publicado falla.
"""
import json
import re
import sys
from fractions import Fraction
from pathlib import Path

import sympy as sp
from sympy.parsing.sympy_parser import parse_expr, standard_transformations, implicit_multiplication_application

ROOT = Path(__file__).resolve().parent.parent
ITEMS = ROOT / "content" / "items"
MATH_PREFIXES = ("ari-", "alg-", "geo-", "dat-")

ALLOWED_NAMES = {
    "Rational", "sqrt", "pi", "sin", "cos", "tan", "log", "exp", "factorial", "binomial",
    "Abs", "E", "x", "y", "z", "n", "a", "b", "t", "k", "m", "Integer", "Float", "oo", "root",
    "Eq", "S", "floor", "ceiling", "Interval", "Union", "FiniteSet", "Min", "Max",
}
SAFE = re.compile(r"^[0-9A-Za-z_+\-*/^().,<>=\[\] ]+$")
X = sp.symbols("x y z n a b t k m")
LOCALS = {str(s): s for s in X}
TRANSFORMS = standard_transformations + (implicit_multiplication_application,)


def safe_parse(expr: str):
    """parse_expr evalúa código: sólo se aceptan caracteres y nombres de una lista blanca."""
    if not SAFE.match(expr):
        raise ValueError(f"caracteres no permitidos en {expr!r}")
    for name in re.findall(r"[A-Za-z_]+", expr):
        if name not in ALLOWED_NAMES:
            raise ValueError(f"nombre no permitido {name!r} en {expr!r}")
    # Evita que una expresión enorme (10^10^10, factorial(10^9)) cuelgue la verificación.
    if len(expr) > 200 or re.search(r"(\^|\*\*)\s*\(?\s*\d{4,}", expr) or len(re.findall(r"\^|\*\*", expr)) > 4 \
            or re.search(r"(\^|\*\*)[^+\-*/(),]*(\^|\*\*)", expr) or re.search(r"factorial\(\s*\d{3,}", expr):
        raise ValueError(f"expresión demasiado grande para verificar: {expr!r}")
    return parse_expr(expr.replace("^", "**"), local_dict=LOCALS, transformations=TRANSFORMS, evaluate=True)


def same(a, b) -> bool:
    try:
        if isinstance(a, sp.Basic) and isinstance(b, sp.Basic) and (isinstance(a, sp.Set) or isinstance(b, sp.Set)):
            return a == b
        d = sp.simplify(a - b)
        return d == 0
    except Exception:
        return a == b


def grid_ok(ans: str):
    """Reglas PAA de rejilla: positivo, ≤4 columnas, entero/decimal/fracción."""
    if not re.fullmatch(r"(\d+(\.\d+)?|\.\d+|\d+/\d+)", ans):
        return False, "formato de rejilla inválido"
    if len(ans) > 4:
        return False, "no cabe en 4 columnas"
    if "/" in ans and ans.split("/")[1].strip("0") == "":
        return False, "denominador cero"
    return True, ""


def to_fraction(s: str) -> Fraction:
    return Fraction(s) if "/" in s else Fraction(s)


def verify(item: dict) -> list[str]:
    problems: list[str] = []
    chk = item.get("check")
    if not chk:
        return ["sin check"]
    try:
        key = safe_parse(chk["answer"])
    except Exception as e:  # noqa: BLE001
        return [f"check.answer: {e}"]

    if item["type"] == "mc":
        opts = chk.get("options")
        if not opts:
            return ["mc sin check.options"]
        vals = []
        for i, o in enumerate(opts):
            if o is None:
                vals.append(None)
                continue
            try:
                vals.append(safe_parse(o))
            except Exception as e:  # noqa: BLE001
                problems.append(f"opción {i}: {e}")
                vals.append(None)
        a = item["answer"]
        if vals[a] is None:
            problems.append("la clave no es verificable (opción no numérica)")
        elif not same(vals[a], key):
            problems.append(f"la clave {opts[a]} ≠ check.answer {chk['answer']}")
        for i, v in enumerate(vals):
            if i != a and v is not None and same(v, key):
                problems.append(f"el distractor {i} también es correcto")
        numeric = [v for v in vals if v is not None]
        for i in range(len(numeric)):
            for j in range(i + 1, len(numeric)):
                if same(numeric[i], numeric[j]):
                    problems.append("opciones repetidas")
        if len(set(item["options"])) != 4:
            problems.append("texto de opciones repetido")
    elif item["type"] == "grid":
        ok, why = grid_ok(item["answer"])
        if not ok:
            problems.append(why)
        else:
            if not same(sp.Rational(to_fraction(item["answer"])), key):
                problems.append(f"answer {item['answer']} ≠ check.answer {chk['answer']}")
            for alt in item.get("accept", []):
                ok2, why2 = grid_ok(alt)
                if ok2 and to_fraction(alt) != to_fraction(item["answer"]):
                    # Decimales de precisión máxima los acepta el validador; aquí sólo equivalentes exactos.
                    if "." not in alt:
                        problems.append(f"accept {alt} no es equivalente")
                elif not ok2:
                    problems.append(f"accept {alt}: {why2}")
        try:
            if key.is_number and key <= 0:
                problems.append("la rejilla no admite respuestas ≤ 0")
        except TypeError:
            problems.append("check.answer no es un número comparable")
    return problems


# Escapes JSON mal hechos por el generador: "\frac" escrito con una sola barra deja un
# salto de página (\x0c) + "rac"; igual \t(imes), \b(eta), \r(ight), \n(eq). Se reparan de
# forma determinista sólo cuando la letra siguiente forma un comando de LaTeX conocido.
CONTROL_FIX = {"\x0c": "\\f", "\x08": "\\b"}
LATEX_AFTER_TAB = re.compile("\t(?=(imes|ext|extbf|an|heta|riangle|o|op|ilde|frac)\\b|imes|ext|heta|riangle)")
LATEX_AFTER_NL = re.compile("\n(?=(eq|abla|ot|u|leq|geq|mid|parallel|subset|ewline)\\b)")
LATEX_AFTER_CR = re.compile("\r(?!\n)(?=ight|ho|angle|ceil|floor)")
MATH = re.compile(r"\$[^$]*\$")


def _fix_math(m):
    s = LATEX_AFTER_TAB.sub(lambda _: "\\t", m.group(0))
    s = LATEX_AFTER_NL.sub(lambda _: "\\n", s)
    return LATEX_AFTER_CR.sub(lambda _: "\\r", s)


def repair(value):
    if isinstance(value, str):
        # \f y \b nunca son legítimos; \t, \n y \r sólo se reparan dentro de fórmulas ($…$),
        # porque fuera de ellas un salto de línea (o "u otro") es texto normal.
        for bad, good in CONTROL_FIX.items():
            value = value.replace(bad, good)
        return MATH.sub(_fix_math, value)
    if isinstance(value, list):
        return [repair(v) for v in value]
    if isinstance(value, dict):
        return {k: repair(v) for k, v in value.items()}
    return value


def repair_all() -> int:
    fixed = 0
    for f in sorted(ITEMS.glob("*/*.json")):
        item = json.loads(f.read_text(encoding="utf-8"))
        new = repair(item)
        if new != item:
            fixed += 1
            f.write_text(json.dumps(new, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    return fixed


DUP_MAX = 0.8


def grams(text: str, n: int = 4) -> set:
    """4-gramas de palabras del enunciado (sin LaTeX ni puntuación) para detectar casi duplicados."""
    w = re.sub(r"[^a-záéíóúñü0-9 ]", " ", re.sub(r"\\[a-z]+", " ", text.lower())).split()
    return {" ".join(w[i:i + n]) for i in range(len(w) - n + 1)}


def main() -> int:
    promote = "--promote" in sys.argv
    if promote:
        n = repair_all()
        if n:
            print(f"escapes reparados en {n} archivos")
    only = sys.argv[sys.argv.index("--skill") + 1] if "--skill" in sys.argv else None
    total = passed = failed_published = 0
    report = []
    seen_by_skill: dict[str, list] = {}
    for f in sorted(ITEMS.glob("*/*.json")):
        if not f.parent.name.startswith(MATH_PREFIXES) or (only and f.parent.name != only):
            continue
        item = json.loads(f.read_text(encoding="utf-8"))
        if item["status"] == "retired" or item["type"] not in ("mc", "grid"):
            continue
        total += 1
        probs = verify(item)
        # Casi duplicado de un reactivo anterior de la misma habilidad (el más viejo se queda).
        g = grams(item["stem"])
        seen = seen_by_skill.setdefault(f.parent.name, [])
        for other_id, og in seen:
            if g and len(g & og) / len(g) > DUP_MAX:
                probs.append(f"casi idéntico a {other_id}")
                break
        seen.append((item["id"], g))
        flags = [p for p in item.get("flags", []) if not p.startswith("sympy:")]
        if probs:
            report.append(f"✗ {item['id']}: " + "; ".join(probs))
            if item["status"] == "published":
                failed_published += 1
            if promote:
                item["flags"] = flags + [f"sympy: {p}" for p in probs]
                if item["status"] == "review":
                    item["status"] = "draft"
        else:
            passed += 1
            if promote:
                if flags:
                    item["flags"] = flags
                else:
                    item.pop("flags", None)
                # Otras banderas (p. ej. de la revisión de otro modelo) siguen deteniendo el reactivo.
                if item["status"] == "draft" and not flags:
                    item["status"] = "review"
        if promote:
            f.write_text(json.dumps(item, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    print("\n".join(report))
    print(f"verificados {total}: {passed} pasan, {total - passed} fallan")
    return 1 if failed_published else 0


if __name__ == "__main__":
    sys.exit(main())
