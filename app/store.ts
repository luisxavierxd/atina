// Estado de la app: contenido + bitácora + estado derivado. El estado del alumno se
// recalcula re-jugando la bitácora (spec: si el modelo cambia, se recalcula desde cero).
import { replay, type StudentState } from '../engine/student';
import { buildReview, type ReviewState } from '../engine/review';
import { estimateExam, composite, type ExamEstimate } from '../engine/scoring';
import { masteryLevel, MASTERY_ORDER, type Mastery } from '../engine/mastery';
import { streak, suggestedWeeklyGoal, answersThisWeek, earnedBadges, type BadgeId, type Streak } from '../engine/gamification';
import type { EngineEvent, SkillId, SkillState } from '../engine/types';
import { appendEvent, loadEvents, loadSettings, saveSettings, type Settings } from './db';
import { buildContent, fetchBank, type Content } from './content';

/** Reactivos por habilidad que el plan considera suficientes (σ ≈ 0.35 en la simulación). */
export const PLAN_ITEMS_PER_SKILL = 40;

export interface Derived {
  student: StudentState;
  review: ReviewState;
  estimate: ExamEstimate;
  skillLevel: Record<SkillId, Mastery>;
  subscoreLevel: Record<string, Mastery>;
  subscoreState: Record<string, SkillState>;
  streak: Streak;
  weekAnswers: number;
  weeklyGoal: number;
  badges: BadgeId[];
  history: { t: number; score: number; lo: number; hi: number }[];
}

class Store {
  content!: Content;
  settings!: Settings;
  events: EngineEvent[] = [];
  private cache: Derived | null = null;
  private listeners = new Set<() => void>();
  private recordHooks = new Set<(ev: EngineEvent) => void>();

  /** Avisa de cada evento nuevo registrado en esta visita (no de los importados ni recargados). */
  onRecord(fn: (ev: EngineEvent) => void) {
    this.recordHooks.add(fn);
  }

  async init() {
    const [{ bank, calibration }, settings, events] = await Promise.all([fetchBank(), loadSettings(), loadEvents()]);
    this.settings = settings;
    this.events = events;
    this.content = buildContent(bank, settings.examId, calibration);
  }

  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private emit() {
    this.cache = null;
    for (const fn of this.listeners) fn();
  }

  async record(ev: EngineEvent) {
    this.events.push(ev);
    await appendEvent(ev);
    this.emit();
    for (const fn of this.recordHooks) fn(ev);
  }

  async updateSettings(patch: Partial<Settings>) {
    this.settings = { ...this.settings, ...patch };
    await saveSettings(this.settings);
    this.emit();
  }

  /** Estado del alumno re-jugando una bitácora (todas o un prefijo). */
  stateFrom(events: readonly EngineEvent[]): StudentState {
    return replay(events, this.content.skills.map((s) => s.id), undefined, this.content.bOf);
  }

  get derived(): Derived {
    if (this.cache) return this.cache;
    const c = this.content;
    const now = Date.now();
    const student = this.stateFrom(this.events);
    const review = buildReview(this.events);
    const estimate = estimateExam(c.profile, c.skills as never, student.skills);
    const skillLevel: Record<SkillId, Mastery> = {};
    for (const s of c.skills) skillLevel[s.id] = masteryLevel(student.skills[s.id], c.profile.typicalB);

    const subscoreLevel: Record<string, Mastery> = {};
    const subscoreState: Record<string, SkillState> = {};
    for (const sub of c.bank.subscores) {
      const members = c.skills.filter((s) => s.subscore === sub.id);
      if (!members.length) continue;
      const states = members.map((s) => student.skills[s.id]);
      const th = composite(states.map((s) => ({ s, w: 1 })), 0);
      const st: SkillState = { mu: th.mu, sigma: th.sigma, n: states.reduce((a, s) => a + s.n, 0), correct: states.reduce((a, s) => a + s.correct, 0), lastSeen: Math.max(...states.map((s) => s.lastSeen)) };
      subscoreState[sub.id] = st;
      const allMastered = members.every((s) => skillLevel[s.id] === 'dominado');
      let lvl = masteryLevel(st, c.profile.typicalB);
      if (lvl === 'competente' && allMastered) lvl = 'dominado';
      if (lvl === 'dominado' && !allMastered) lvl = 'competente';
      subscoreLevel[sub.id] = lvl;
    }

    const st = streak(this.events, now);
    const remaining = c.skills.reduce((a, s) => a + Math.max(0, PLAN_ITEMS_PER_SKILL - student.skills[s.id].n), 0);
    const examDate = this.settings.examDate ? new Date(this.settings.examDate + 'T09:00').getTime() : null;
    const weeklyGoal = this.settings.weeklyGoal ?? suggestedWeeklyGoal(remaining, now, examDate);
    const history = this.scoreHistory();
    const first = history[0]?.score ?? estimate.total.score;
    const badges = earnedBadges({
      events: this.events,
      bestStreak: st.best,
      scoreGain: estimate.total.score - first,
      subscoreAllMastered: c.bank.subscores.some((sub) => {
        const m = c.skills.filter((s) => s.subscore === sub.id);
        return m.length > 0 && m.every((s) => skillLevel[s.id] === 'dominado');
      }),
      allSubscoresCompetent: Object.values(subscoreLevel).length >= 10 && Object.values(subscoreLevel).every((l) => MASTERY_ORDER.indexOf(l) >= 2),
    });
    this.cache = { student, review, estimate, skillLevel, subscoreLevel, subscoreState, streak: st, weekAnswers: answersThisWeek(this.events, now), weeklyGoal, badges, history };
    return this.cache;
  }

  /** Puntaje estimado al cierre de cada sesión (G6: el XP es el puntaje). */
  private scoreHistory() {
    const c = this.content;
    const out: Derived['history'] = [];
    this.events.forEach((ev, i) => {
      if (ev.kind !== 'session' || ev.phase !== 'end') return;
      const prefix = this.events.slice(0, i + 1);
      if (!prefix.some((e) => e.kind === 'answer')) return;
      const est = estimateExam(c.profile, c.skills as never, this.stateFrom(prefix).skills);
      out.push({ t: ev.t, score: est.total.score, lo: est.total.lo, hi: est.total.hi });
    });
    return out;
  }

  async reload() {
    this.settings = await loadSettings();
    this.events = await loadEvents();
    this.emit();
  }
}

export const store = new Store();
