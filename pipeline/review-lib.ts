// Lógica compartida de la revisión a ciegas: armado del examen sin clave, juicio y aplicación.
// La usan review-llm.ts (modelos vía agy) y review-files.ts (agentes de Claude Code vía archivos).
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { checkGrid } from '../engine/grid';
import type { Content } from './content-lib';

export type Json = Record<string, any>;
export const L = ['A', 'B', 'C', 'D'];

export const HEADER = `Eres revisor experto de reactivos de un examen de admisión universitaria en México. Resuelve cada reactivo por tu cuenta, con cuidado, como lo haría el mejor alumno (sin calculadora). No conoces la clave.
Para cada reactivo informa:
- "answer": la letra (A–D) de la opción correcta; en respuesta abierta, el número exacto como fracción o decimal.
- "ambiguous": true si hay más de una opción defendible, ninguna correcta, datos faltantes o el enunciado se presta a dos lecturas.
- "issues": problemas concretos (errores de español, de notación, de datos, distractor igual a la clave) o "" si no hay.
Responde SOLO con un arreglo JSON: [{"id":"…","answer":"B","ambiguous":false,"issues":""}].`;

export const family = (m: string) => (/claude/i.test(m) ? 'claude' : /gemini/i.test(m) ? 'gemini' : m);

/** Rutas de todos los reactivos por id, con lectura y escritura. */
export function itemStore(root: string) {
  const files = new Map<string, string>();
  for (const dir of readdirSync(join(root, 'content/items'))) for (const f of readdirSync(join(root, 'content/items', dir))) files.set(f.replace(/\.json$/, ''), join(root, 'content/items', dir, f));
  return {
    load: (id: string): Json => JSON.parse(readFileSync(files.get(id)!, 'utf8')),
    save: (it: Json) => writeFileSync(files.get(it.id)!, JSON.stringify(it, null, 2) + '\n'),
  };
}

export const mcBlock = (id: string, stem: string, options: string[]) => `### ${id}\n${stem}\n${options.map((o, i) => `${L[i]}) ${o}`).join('\n')}`;
export const singleBlock = (it: Json) => (it.type === 'grid' ? `### ${it.id} (respuesta abierta: escribe el número)\n${it.stem}` : mcBlock(it.id, it.stem, it.options));

/** Texto de la lectura (líneas numeradas como en la UI) o del segmento, sin clave. */
export function setText(it: Json, content: Content): string {
  if (it.type === 'passage-set') {
    const p = content.passages[it.passageId];
    let n = 0;
    return `LECTURA «${p.meta.title}» (líneas numeradas):\n` + p.parts.map((part) => (part.label ? `[${part.label}]\n` : '') + part.lines.map((l) => (l.trim() ? `${++n}  ${l}` : '')).join('\n')).join('\n');
  }
  const s = content.segments[it.segmentId];
  return `SEGMENTO «${s.meta.title}»:\n` + s.sentences.map((x, i) => `(${i + 1}) ${x}`).join('\n');
}
export const setQuestions = (it: Json) => it.questions.map((q: Json) => mcBlock(`${it.id}:${q.qid}`, q.stem, q.options)).join('\n\n');

/** Problemas de un reactivo dada la respuesta del revisor. Las "nota:" no detienen el reactivo. */
export function judge(keyLetter: string | null, gridKey: [string, string[]] | null, r: Json | undefined): string[] {
  if (!r) return ['sin respuesta del revisor'];
  const out: string[] = [];
  if (gridKey) {
    const ans = String(r.answer ?? '').trim();
    if (!checkGrid(ans, gridKey[0], gridKey[1]).correct && ans !== gridKey[0]) out.push(`el revisor obtiene ${ans}; clave ${gridKey[0]}`);
  } else if (String(r.answer ?? '').trim().toUpperCase().charAt(0) !== keyLetter) out.push(`el revisor elige ${r.answer}; clave ${keyLetter}`);
  if (r.ambiguous) out.push('ambiguo según el revisor');
  if (r.issues && String(r.issues).trim()) out.push(`nota: ${String(r.issues).trim().slice(0, 300)}`);
  return out;
}

/** Problemas de un reactivo completo (suelto o set) a partir de las respuestas por id. */
export function judgeItem(it: Json, answers: Json[]): string[] {
  const find = (id: string) => answers.find((x) => x.id === id);
  if (it.type === 'mc') return judge(L[it.answer], null, find(it.id));
  if (it.type === 'grid') return judge(null, [it.answer, it.accept ?? []], find(it.id));
  return it.questions.flatMap((q: Json) => judge(L[q.answer], null, find(`${it.id}:${q.qid}`)).map((p) => `${q.qid}: ${p}`));
}

/** Registra la revisión: desacuerdo o ambigüedad → draft con banderas "llm:"; si no, notas. Devuelve true si marcó. */
export function applyReview(it: Json, probs: string[], reviewer: string): boolean {
  const hard = probs.filter((p) => !p.includes('nota:'));
  it.source = { ...it.source, reviewer };
  if (hard.length) {
    it.flags = [...(it.flags ?? []).filter((f: string) => !f.startsWith('llm:')), ...probs.map((p) => `llm: ${p}`)];
    it.status = 'draft';
    return true;
  }
  const notes = probs.map((p) => `llm: ${p}`);
  if (notes.length) it.source.notes = notes.join(' | ').slice(0, 500);
  return false;
}
