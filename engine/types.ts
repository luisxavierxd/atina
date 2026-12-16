// Tipos del motor. El motor no conoce ningún examen: todo lo específico llega del perfil.

export type SkillId = string;
export type ItemType = 'mc' | 'grid' | 'passage-set' | 'segment-set';
export type ItemStatus = 'draft' | 'review' | 'published' | 'retired';

export interface SkillWeight { id: SkillId; w: number }

/** Reactivo tal como lo ve el motor (una pregunta respondible). */
export interface EngineItem {
  id: string;
  version: number;
  skills: SkillWeight[];
  b: number;
  /** Unidad indivisible a la que pertenece (sets); igual a id si es suelto. */
  unit: string;
  /** Orden dentro de la unidad (orden del texto). */
  order: number;
  /** Pregunta de evidencia: id de la pregunta que justifica. */
  evidenceFor?: string;
}

export interface Skill {
  id: SkillId;
  name: string;
  section: string;
  subscore: string;
  prereqs: SkillId[];
}

export interface SectionProfile {
  id: string;
  name: string;
  items: number;
  minutes: number;
  scale: [number, number];
  subscores: string[];
}

export interface ScoreLine { center: number; slope: number }

export interface ExamProfile {
  id: string;
  name: string;
  short?: string;
  lang: string;
  sections: SectionProfile[];
  subscoreScale: [number, number];
  total: [number, number];
  options: number;
  penalty: number;
  calculator: boolean;
  order: string;
  itemTypes: ItemType[];
  /** Peso de cada subparte dentro de su sección (proporción de reactivos). */
  subscoreWeights: Record<string, number>;
  scoreMap: { section: ScoreLine; subscore: ScoreLine };
  /** Dificultad típica de un reactivo de examen (para dominio). */
  typicalB: number;
}

export type SessionMode = 'today' | 'topic' | 'exam' | 'challenge' | 'diagnostic';

export interface AnswerEvent {
  kind: 'answer';
  t: number;
  itemId: string;
  itemVersion: number;
  skills: SkillWeight[];
  b: number;
  correct: boolean;
  usedSolution: boolean;
  hintUsed: boolean;
  ms: number;
  mode: SessionMode;
  sessionId: string;
}

export interface ChallengeEvent {
  kind: 'challenge';
  t: number;
  skill: SkillId;
  passed: boolean;
  score: number;
}

export interface SessionEvent {
  kind: 'session';
  t: number;
  sessionId: string;
  mode: SessionMode;
  phase: 'start' | 'end';
  /** Sólo simulacro: puntajes al terminar. */
  result?: unknown;
}

export type EngineEvent = AnswerEvent | ChallengeEvent | SessionEvent;

export interface SkillState {
  mu: number;
  sigma: number;
  n: number;
  correct: number;
  lastSeen: number;
  challengePassedAt?: number;
  challengeFailedAt?: number;
}

export interface Normal { mu: number; sigma: number }
