// Carga y valida todo content/. Lo usan el build (build-content.ts) y los tests.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, basename } from 'node:path';
import YAML from 'yaml';
import katex from 'katex';
import {
  item as itemSchema, skillsFile, examProfile, passageMeta, segmentMeta,
  type Item, type SkillsFile, type ExamProfileDef,
} from '../content-schema/schema';

export interface Passage { id: string; meta: ReturnType<typeof passageMeta.parse>; parts: { label?: string; lines: string[] }[] }
export interface Segment { id: string; meta: ReturnType<typeof segmentMeta.parse>; sentences: string[] }

export interface Content {
  skills: SkillsFile;
  exams: ExamProfileDef[];
  items: Item[];
  passages: Record<string, Passage>;
  segments: Record<string, Segment>;
  errors: string[];
  /** Errores de render (KaTeX) por reactivo: bloquean si está publicado; si está en revisión, se excluye. */
  renderErrors: Map<string, string[]>;
}

const readJson = (p: string) => JSON.parse(readFileSync(p, 'utf8'));

function frontmatter(src: string): { data: unknown; body: string } {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(src);
  if (!m) throw new Error('falta frontmatter');
  return { data: YAML.parse(m[1]), body: m[2] };
}

/** Todos los fragmentos $…$ y $$…$$ de un texto. */
export function mathFragments(text: string): { tex: string; display: boolean }[] {
  const out: { tex: string; display: boolean }[] = [];
  const re = /\$\$([\s\S]+?)\$\$|\$((?:\\\$|[^$])+?)\$/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) out.push(m[1] !== undefined ? { tex: m[1], display: true } : { tex: m[2], display: false });
  return out;
}

export function katexErrors(text: string): string[] {
  const errs: string[] = [];
  for (const f of mathFragments(text)) {
    try {
      katex.renderToString(f.tex, { throwOnError: true, displayMode: f.display, strict: 'ignore' });
    } catch (e) {
      errs.push(`KaTeX: ${(e as Error).message.split('\n')[0]} en «${f.tex.slice(0, 60)}»`);
    }
  }
  return errs;
}

function texts(it: Item): string[] {
  if (it.type === 'mc') return [it.stem, ...it.options, ...it.explanations, it.solution, it.hint];
  if (it.type === 'grid') return [it.stem, it.solution, it.hint];
  return it.questions.flatMap((q) => [q.stem, ...q.options, ...q.explanations, q.solution, q.hint]);
}

export function loadContent(root: string): Content {
  const errors: string[] = [];
  const dir = join(root, 'content');
  const skills = skillsFile.parse(YAML.parse(readFileSync(join(dir, 'skills.yaml'), 'utf8')));
  const skillIds = new Set(skills.skills.map((s) => s.id));
  const subIds = new Set(skills.subscores.map((s) => s.id));
  for (const s of skills.skills) {
    if (!subIds.has(s.subscore)) errors.push(`skill ${s.id}: subparte desconocida ${s.subscore}`);
    for (const p of s.prereqs) if (!skillIds.has(p)) errors.push(`skill ${s.id}: prerrequisito desconocido ${p}`);
  }

  const exams: ExamProfileDef[] = [];
  for (const f of readdirSync(join(dir, 'exams')).filter((f) => f.endsWith('.json'))) {
    const r = examProfile.safeParse(readJson(join(dir, 'exams', f)));
    if (!r.success) errors.push(`exams/${f}: ${r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
    else {
      exams.push(r.data);
      for (const sec of r.data.sections)
        for (const sub of sec.subscores) {
          if (!subIds.has(sub)) errors.push(`exams/${f}: subparte ${sub} no está en skills.yaml`);
          if (!skills.skills.some((k) => k.subscore === sub)) errors.push(`exams/${f}: subparte ${sub} sin habilidades`);
        }
    }
  }

  const passages: Record<string, Passage> = {};
  const pdir = join(dir, 'passages');
  if (existsSync(pdir))
    for (const f of readdirSync(pdir).filter((f) => f.endsWith('.md'))) {
      try {
        const { data, body } = frontmatter(readFileSync(join(pdir, f), 'utf8'));
        const meta = passageMeta.parse(data);
        if (meta.id !== basename(f, '.md')) errors.push(`passages/${f}: id no coincide con el archivo`);
        const parts: Passage['parts'] = [];
        let cur: Passage['parts'][number] = { lines: [] };
        for (const raw of body.replace(/\r/g, '').split('\n')) {
          const h = /^## (.+)$/.exec(raw);
          if (h) {
            if (cur.lines.length) parts.push(cur);
            cur = { label: h[1], lines: [] };
          } else if (raw.trim() !== '' || cur.lines.length) cur.lines.push(raw);
        }
        if (cur.lines.length) parts.push(cur);
        for (const p of parts) while (p.lines.length && p.lines[p.lines.length - 1].trim() === '') p.lines.pop();
        passages[meta.id] = { id: meta.id, meta, parts };
      } catch (e) {
        errors.push(`passages/${f}: ${(e as Error).message}`);
      }
    }

  const segments: Record<string, Segment> = {};
  const sdir = join(dir, 'segments');
  if (existsSync(sdir))
    for (const f of readdirSync(sdir).filter((f) => f.endsWith('.md'))) {
      try {
        const { data, body } = frontmatter(readFileSync(join(sdir, f), 'utf8'));
        const meta = segmentMeta.parse(data);
        const sentences = body
          .split('\n')
          .map((l) => /^\((\d+)\)\s*(.+)$/.exec(l.trim()))
          .filter((m): m is RegExpExecArray => !!m)
          .map((m, i) => {
            if (Number(m[1]) !== i + 1) errors.push(`segments/${f}: numeración rota en (${m[1]})`);
            return m[2];
          });
        if (sentences.length < 3) errors.push(`segments/${f}: menos de 3 enunciados`);
        segments[meta.id] = { id: meta.id, meta, sentences };
      } catch (e) {
        errors.push(`segments/${f}: ${(e as Error).message}`);
      }
    }

  const items: Item[] = [];
  const renderErrors = new Map<string, string[]>();
  const seen = new Set<string>();
  const idir = join(dir, 'items');
  if (existsSync(idir))
    for (const sk of readdirSync(idir)) {
      for (const f of readdirSync(join(idir, sk)).filter((f) => f.endsWith('.json'))) {
        const where = `items/${sk}/${f}`;
        const r = itemSchema.safeParse(readJson(join(idir, sk, f)));
        if (!r.success) {
          errors.push(`${where}: ${r.error.issues.slice(0, 3).map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
          continue;
        }
        const it = r.data;
        if (`${it.id}.json` !== f) errors.push(`${where}: id no coincide con el archivo`);
        if (seen.has(it.id)) errors.push(`${where}: id duplicado`);
        seen.add(it.id);
        const allSkills = it.type === 'passage-set' || it.type === 'segment-set' ? [...it.skills, ...it.questions.flatMap((q) => q.skills)] : it.skills;
        for (const s of allSkills) if (!skillIds.has(s.id)) errors.push(`${where}: habilidad desconocida ${s.id}`);
        if (it.type === 'passage-set' && !passages[it.passageId]) errors.push(`${where}: lectura ${it.passageId} no existe`);
        if (it.type === 'segment-set' && !segments[it.segmentId]) errors.push(`${where}: segmento ${it.segmentId} no existe`);
        if (it.type === 'passage-set' || it.type === 'segment-set') {
          const qids = new Set(it.questions.map((q) => q.qid));
          if (qids.size !== it.questions.length) errors.push(`${where}: qid repetido`);
          for (const q of it.questions) if (q.evidenceFor && !qids.has(q.evidenceFor)) errors.push(`${where}: ${q.qid}.evidenceFor apunta a ${q.evidenceFor} inexistente`);
          if (it.type === 'segment-set') for (const q of it.questions) if (!q.operation) errors.push(`${where}: ${q.qid} sin operación de redacción`);
        }
        if (it.status !== 'draft') {
          const errs = texts(it).flatMap(katexErrors);
          if (errs.length && it.status === 'published') errors.push(...errs.map((e) => `${where}: ${e}`));
          else if (errs.length) renderErrors.set(it.id, errs);
        }
        items.push(it);
      }
    }
  return { skills, exams, items, passages, segments, errors, renderErrors };
}
