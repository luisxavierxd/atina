// Banco de contenido en el navegador: carga bank.json (+ calibration.json opcional)
// y lo traduce a lo que entiende el motor.
import type { Item, McItem, GridItem, PassageSet, SegmentSet, SetQuestion, SkillDef, ExamProfileDef } from '../content-schema/schema';
import type { EngineItem, ExamProfile, SkillId } from '../engine/types';
import { buildUnits, type Unit } from '../engine/selector';

export interface PassageData { id: string; title: string; topic: string; kind: string; notes: Record<string, string>; parts: { label?: string; lines: string[] }[] }
export interface SegmentData { id: string; title: string; sentences: string[] }

export interface Bank {
  version: string;
  sections: { id: 'lr' | 'mat'; name: string }[];
  subscores: { id: string; name: string; section: 'lr' | 'mat' }[];
  skills: SkillDef[];
  exams: ExamProfileDef[];
  items: Item[];
  passages: Record<string, PassageData>;
  segments: Record<string, SegmentData>;
}

/** Una pregunta respondible, ya sea suelta o dentro de un set. */
export type Question =
  | { kind: 'mc'; id: string; item: McItem; q: McItem }
  | { kind: 'grid'; id: string; item: GridItem; q: GridItem }
  | { kind: 'set'; id: string; item: PassageSet | SegmentSet; q: SetQuestion; index: number };

export interface Content {
  bank: Bank;
  profile: ExamProfile;
  skills: SkillDef[];
  skillById: Map<SkillId, SkillDef>;
  subscoreOf: Record<SkillId, string>;
  skillWeight: Record<SkillId, number>;
  engineItems: EngineItem[];
  units: Unit[];
  questions: Map<string, Question>;
  bOf: (id: string) => number | undefined;
}

export const questionId = (setId: string, qid: string) => `${setId}:${qid}`;

export function buildContent(bank: Bank, examId: string, calibration: Record<string, { b: number }> = {}): Content {
  const def = bank.exams.find((e) => e.id === examId) ?? bank.exams[0];
  const profile = def as unknown as ExamProfile;
  const sectionIds = new Set(def.sections.map((s) => s.id));
  const subIds = new Set(def.sections.flatMap((s) => s.subscores));
  const skills = bank.skills.filter((s) => sectionIds.has(s.section) && subIds.has(s.subscore));
  const skillById = new Map(skills.map((s) => [s.id, s]));
  const subscoreOf: Record<SkillId, string> = Object.fromEntries(skills.map((s) => [s.id, s.subscore]));
  const perSub = new Map<string, number>();
  for (const s of skills) perSub.set(s.subscore, (perSub.get(s.subscore) ?? 0) + 1);
  const skillWeight: Record<SkillId, number> = Object.fromEntries(skills.map((s) => [s.id, (def.subscoreWeights[s.subscore] ?? 1) / perSub.get(s.subscore)!]));

  const cal = (id: string, fallback: number) => calibration[id]?.b ?? fallback;
  const engineItems: EngineItem[] = [];
  const questions = new Map<string, Question>();
  for (const it of bank.items) {
    if (it.type === 'mc' || it.type === 'grid') {
      if (!it.skills.some((s) => skillById.has(s.id))) continue;
      engineItems.push({ id: it.id, version: it.version, skills: it.skills, b: cal(it.id, it.b), unit: it.id, order: 0 });
      questions.set(it.id, it.type === 'mc' ? { kind: 'mc', id: it.id, item: it, q: it } : { kind: 'grid', id: it.id, item: it, q: it });
    } else {
      it.questions.forEach((q, index) => {
        const id = questionId(it.id, q.qid);
        engineItems.push({
          id, version: it.version, skills: q.skills, b: cal(id, q.b), unit: it.id, order: index,
          evidenceFor: q.evidenceFor ? questionId(it.id, q.evidenceFor) : undefined,
        });
        questions.set(id, { kind: 'set', id, item: it, q, index });
      });
    }
  }
  const bById = new Map(engineItems.map((e) => [e.id, e.b]));
  return {
    bank, profile, skills, skillById, subscoreOf, skillWeight, engineItems,
    units: buildUnits(engineItems), questions, bOf: (id) => bById.get(id),
  };
}

export async function fetchBank(): Promise<{ bank: Bank; calibration: Record<string, { b: number }> }> {
  const res = await fetch('content/bank.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error(`No se pudo cargar el banco (${res.status})`);
  const bank = (await res.json()) as Bank;
  let calibration: Record<string, { b: number }> = {};
  try {
    const c = await fetch('content/calibration.json', { cache: 'no-cache' });
    if (c.ok) calibration = (await c.json()).items ?? {};
  } catch {
    /* sin calibración publicada todavía */
  }
  return { bank, calibration };
}
