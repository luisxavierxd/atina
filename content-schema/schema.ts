// Esquemas zod del contenido. El CI valida todo contenido contra estos esquemas.
import { z } from 'zod';

export const ITEM_ID = /^[a-z0-9]+(-[a-z0-9]+)*-\d{4}$/;

const skillWeight = z.object({ id: z.string().min(1), w: z.number().gt(0).max(1) }).strict();

const source = z
  .object({
    model: z.string().min(1),
    batch: z.string().min(1),
    reviewer: z.string().optional(),
    notes: z.string().optional(),
  })
  .strict();

const base = {
  id: z.string().regex(ITEM_ID),
  version: z.number().int().min(1),
  skills: z.array(skillWeight).min(1).max(3),
  b: z.number().min(-4).max(4),
  status: z.enum(['draft', 'review', 'published', 'retired']),
  source,
  flags: z.array(z.string()).optional(),
};

/** Expresiones sympy con las que el pipeline verifica clave y distractores. */
const check = z
  .object({
    answer: z.string().min(1),
    options: z.array(z.string().nullable()).length(4).optional(),
  })
  .strict();

const mcBody = {
  stem: z.string().min(5),
  options: z.array(z.string().min(1)).length(4),
  answer: z.number().int().min(0).max(3),
  /** Una explicación por opción: por qué es correcta o por qué falla. */
  explanations: z.array(z.string().min(3)).length(4),
  solution: z.string().min(5),
  hint: z.string().min(3),
};

export const mcItem = z.object({ ...base, type: z.literal('mc'), ...mcBody, check: check.optional() }).strict();

export const gridItem = z
  .object({
    ...base,
    type: z.literal('grid'),
    stem: z.string().min(5),
    answer: z.string().regex(/^(\d+(\.\d+)?|\.\d+|\d+\/\d+)$/),
    accept: z.array(z.string()).default([]),
    solution: z.string().min(5),
    hint: z.string().min(3),
    check: check.optional(),
  })
  .strict();

const setQuestion = z
  .object({
    qid: z.string().regex(/^q\d+$/),
    skills: z.array(skillWeight).min(1).max(3),
    b: z.number().min(-4).max(4),
    ...mcBody,
    /** Par de evidencia: qid de la pregunta cuya respuesta justifica esta. */
    evidenceFor: z.string().regex(/^q\d+$/).optional(),
    /** Redacción: operación textual evaluada. */
    operation: z.enum(['elisión', 'adición', 'generalización', 'integración', 'particularización']).optional(),
  })
  .strict();

export const passageSet = z
  .object({ ...base, type: z.literal('passage-set'), passageId: z.string().min(1), questions: z.array(setQuestion).min(2).max(8) })
  .strict();

export const segmentSet = z
  .object({ ...base, type: z.literal('segment-set'), segmentId: z.string().min(1), questions: z.array(setQuestion).min(2).max(8) })
  .strict();

export const item = z.discriminatedUnion('type', [mcItem, gridItem, passageSet, segmentSet]);
export type Item = z.infer<typeof item>;
export type McItem = z.infer<typeof mcItem>;
export type GridItem = z.infer<typeof gridItem>;
export type PassageSet = z.infer<typeof passageSet>;
export type SegmentSet = z.infer<typeof segmentSet>;
export type SetQuestion = z.infer<typeof setQuestion>;

export const skill = z
  .object({
    id: z.string().regex(/^[a-z]+(-[a-z0-9]+)*$/),
    name: z.string().min(3),
    section: z.enum(['lr', 'mat']),
    subscore: z.string().min(2),
    prereqs: z.array(z.string()).default([]),
    description: z.string().min(3),
    mapping: z.record(z.string(), z.string()).default({}),
  })
  .strict();
export type SkillDef = z.infer<typeof skill>;

export const subscore = z.object({ id: z.string(), name: z.string(), section: z.enum(['lr', 'mat']) }).strict();

export const skillsFile = z
  .object({ sections: z.array(z.object({ id: z.enum(['lr', 'mat']), name: z.string() }).strict()), subscores: z.array(subscore), skills: z.array(skill) })
  .strict();
export type SkillsFile = z.infer<typeof skillsFile>;

const scoreLine = z.object({ center: z.number(), slope: z.number().positive() }).strict();

export const examProfile = z
  .object({
    id: z.string(),
    name: z.string(),
    /** Nombre corto para la barra superior. */
    short: z.string().optional(),
    lang: z.string(),
    sections: z.array(
      z
        .object({
          id: z.string(),
          name: z.string(),
          items: z.number().int().positive(),
          minutes: z.number().positive(),
          scale: z.tuple([z.number(), z.number()]),
          subscores: z.array(z.string()).min(1),
        })
        .strict(),
    ),
    subscoreScale: z.tuple([z.number(), z.number()]),
    total: z.tuple([z.number(), z.number()]),
    options: z.number().int(),
    penalty: z.number(),
    calculator: z.boolean(),
    order: z.string(),
    experimental: z.object({ items: z.number(), minutes: z.number(), pool: z.array(z.string()), scored: z.boolean() }).strict().optional(),
    itemTypes: z.array(z.enum(['mc', 'grid', 'passage-set', 'segment-set'])),
    subscoreWeights: z.record(z.string(), z.number().positive()),
    scoreMap: z.object({ section: scoreLine, subscore: scoreLine }).strict(),
    typicalB: z.number(),
    diagnostic: z.object({ minutes: z.number(), itemsPerSkill: z.number().int() }).strict(),
    accent: z.string(),
  })
  .strict();
export type ExamProfileDef = z.infer<typeof examProfile>;

/** Lectura (.md con frontmatter). Cada línea del cuerpo es una línea numerada. */
export const passageMeta = z
  .object({
    id: z.string(),
    title: z.string(),
    topic: z.enum(['ciencias naturales', 'ciencias sociales', 'historia', 'humanidades', 'tecnología']),
    kind: z.enum(['literario', 'no literario']),
    /** Lectura doble: el cuerpo trae "## Texto A" y "## Texto B". */
    paired: z.boolean().default(false),
    notes: z.record(z.string(), z.string()).default({}),
    source: source,
  })
  .strict();

export const segmentMeta = z
  .object({ id: z.string(), title: z.string(), source: source })
  .strict();
