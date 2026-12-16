// Sesiones de práctica: hoy (70/20/10), por tema, diagnóstico y reto de cierre.
import { pickChallengeSet, pickDiagnostic, pickToday, pickTopic, type SelectContext, type Unit } from '../../engine/selector';
import type { AnswerEvent, SessionMode } from '../../engine/types';
import type { Route } from '../router';
import { go } from '../router';
import { store } from '../store';
import { renderItem, type ItemHandle } from '../components/item-view';
import { readingLayout, type ReadingLayout } from '../components/passage';
import { fmtDuration, plural, secOfSkill, secTag, topbar, uuid } from '../ui';
import { esc } from '../md';

const MIN = 60_000;
/** Un reactivo visto al menos este tiempo y sin responder cuenta como abandono (= fallo, D6). */
const ABANDON_MS = 10_000;

interface Plan { mode: SessionMode; title: string; maxQuestions: number; maxMs: number; allowed?: Set<string>; challengeSkill?: string }

function planFrom(r: Route): Plan {
  const m = r.params.get('modo') ?? 'hoy';
  const skills = (r.params.get('h') ?? '').split(',').filter(Boolean);
  if (m === 'tema') {
    const n = Number(r.params.get('n') ?? 10);
    const minutes = Number(r.params.get('min') ?? 0);
    const name = skills.length === 1 ? store.content.skillById.get(skills[0])?.name ?? 'Tema' : 'Por tema';
    return { mode: 'topic', title: name, maxQuestions: minutes ? 999 : n, maxMs: minutes ? minutes * MIN : 90 * MIN, allowed: new Set(skills) };
  }
  if (m === 'diagnostico') {
    const p = store.content.profile as unknown as { diagnostic: { minutes: number } };
    return { mode: 'diagnostic', title: 'Diagnóstico', maxQuestions: 60, maxMs: p.diagnostic.minutes * MIN };
  }
  if (m === 'reto') return { mode: 'challenge', title: `Reto: ${store.content.skillById.get(skills[0])?.name ?? ''}`, maxQuestions: 99, maxMs: 60 * MIN, challengeSkill: skills[0] };
  return { mode: 'today', title: 'Sesión de hoy', maxQuestions: 35, maxMs: 25 * MIN };
}

export function sessionView(root: HTMLElement, r: Route) {
  const c = store.content;
  const plan = planFrom(r);
  const sessionId = uuid();
  const t0 = Date.now();
  const used = new Set<string>();
  const skillsSeen = new Set<string>();
  let answered = 0;
  /** Pregunta mostrada y aún sin responder (para detectar abandono). */
  let current: { handle: ItemHandle; shownAt: number; qid: string } | null = null;
  /** Último reactivo dibujado, respondido o no: se destruye siempre al salir de él. */
  let activeHandle: ItemHandle | null = null;
  let layout: ReadingLayout | null = null;
  let ended = false;
  const challengeUnits = plan.challengeSkill ? pickChallengeSet(ctx(), plan.challengeSkill) : [];
  const challengeResults: boolean[] = [];
  const challengeTotal = challengeUnits.reduce((a, u) => a + u.items.filter((it) => it.skills.some((s) => s.id === plan.challengeSkill)).length, 0);

  function ctx(): SelectContext {
    const d = store.derived;
    return { units: c.units, state: d.student.skills, review: d.review, skillWeight: c.skillWeight, now: Date.now(), rng: Math.random, used, allowed: plan.allowed };
  }

  root.innerHTML = `${topbar({ back: '#/', title: 'Salir', focus: true })}
    <main id="contenido" class="shell shell--wide stack">
      <div class="spread"><h1 style="margin:0">${esc(plan.title)}</h1>
        <div class="row"><span class="q-progress mono" data-progress></span><span class="q-progress mono" data-clock></span>
        <button type="button" class="btn btn--ghost btn--small" data-end>Terminar</button></div></div>
      <div data-stage class="stack"></div>
    </main>
    <div class="thumb-bar"><div class="thumb-bar__in"><button type="button" class="btn btn--primary" data-main disabled>Responder</button></div></div>`;
  const stage = root.querySelector<HTMLElement>('[data-stage]')!;
  const main = root.querySelector<HTMLButtonElement>('[data-main]')!;
  const progress = root.querySelector<HTMLElement>('[data-progress]')!;
  const clock = root.querySelector<HTMLElement>('[data-clock]')!;
  // Al agotarse el tiempo no se corta a media unidad: nextUnit() deja de dar reactivos y la
  // sesión cierra cuando el alumno termina la lectura o el reactivo en curso.
  const tick = setInterval(() => (clock.textContent = fmtDuration(Date.now() - t0)), 1000);
  progress.textContent = plan.mode === 'challenge' ? `0 / ${challengeUnits.reduce((a, u) => a + u.items.length, 0)}` : '';

  void store.record({ kind: 'session', t: t0, sessionId, mode: plan.mode, phase: 'start' });

  const noFeedback = plan.mode === 'diagnostic' || plan.mode === 'challenge';

  async function recordAnswer(qid: string, correct: boolean, usedSolution: boolean, hintUsed: boolean, ms: number) {
    const ei = c.engineItems.find((e) => e.id === qid)!;
    const ev: AnswerEvent = { kind: 'answer', t: Date.now(), itemId: qid, itemVersion: ei.version, skills: ei.skills, b: ei.b, correct, usedSolution, hintUsed, ms, mode: plan.mode, sessionId };
    answered++;
    ei.skills.forEach((s) => skillsSeen.add(s.id));
    if (plan.challengeSkill && ei.skills.some((s) => s.id === plan.challengeSkill)) challengeResults.push(correct && !usedSolution);
    progress.textContent = plan.mode === 'challenge' ? `${answered} / ${challengeUnits.reduce((a, u) => a + u.items.length, 0)}` : plural(answered, 'respondida', 'respondidas');
    await store.record(ev);
  }

  function nextUnit(): Unit | null {
    if (plan.mode === 'challenge') return challengeUnits.find((u) => !used.has(u.id)) ?? null;
    const elapsed = Date.now() - t0;
    if (answered >= plan.maxQuestions || elapsed >= plan.maxMs) return null;
    if (plan.mode === 'diagnostic' && c.skills.every((s) => skillsSeen.has(s.id))) return null;
    const pick = plan.mode === 'today' ? pickToday(ctx()) : plan.mode === 'topic' ? pickTopic(ctx()) : pickDiagnostic(ctx());
    return pick?.unit ?? null;
  }

  function showUnit() {
    layout?.destroy();
    layout = null;
    stage.innerHTML = '';
    const unit = nextUnit();
    if (!unit) return end();
    used.add(unit.id);
    const first = c.questions.get(unit.items[0].id)!;
    if (first.kind === 'set') {
      const set = first.item;
      const sec = set.type === 'segment-set' ? 'redaccion' : 'lectura';
      layout = readingLayout(stage, set.type === 'passage-set' ? { passage: c.bank.passages[set.passageId] } : { segment: c.bank.segments[set.segmentId] }, sec);
      showQuestion(unit, 0);
    } else showQuestion(unit, 0);
  }

  function showQuestion(unit: Unit, idx: number) {
    const qid = unit.items[idx].id;
    const q = c.questions.get(qid)!;
    const host = layout ? layout.qPane : stage;
    host.innerHTML = '';
    activeHandle?.destroy();
    const skill = unit.items[idx].skills[0].id;
    const sec = secOfSkill(skill);
    const head = document.createElement('div');
    head.className = 'q-head';
    head.dataset.sec = sec;
    head.innerHTML = `${secTag(sec, c.skillById.get(skill)?.name ?? '')}${unit.items.length > 1 ? `<span class="q-progress">Pregunta ${idx + 1} de ${unit.items.length}</span>` : ''}`;
    host.append(head);
    const wrap = document.createElement('div');
    wrap.dataset.sec = sec;
    host.append(wrap);
    layout?.showQuestions();
    const isLast = idx === unit.items.length - 1;
    const advance = () => (isLast ? showUnit() : showQuestion(unit, idx + 1));

    const handle = renderItem(wrap, {
      question: q,
      mode: noFeedback ? 'exam' : 'practice',
      marked: store.settings.marked.includes(qid),
      onCite: layout ? layout.cite : undefined,
      onChange: (v) => (main.disabled = v === ''),
      onMark: (m) => void store.updateSettings({ marked: m ? [...store.settings.marked, qid] : store.settings.marked.filter((x) => x !== qid) }),
      onAnswer: async (res) => {
        current = null;
        if (noFeedback) {
          // El avance lo hace el botón; aquí sólo se registra.
          await recordAnswer(qid, res.correct, res.usedSolution, res.hintUsed, res.ms);
          return;
        }
        main.textContent = isLast ? 'Siguiente' : 'Siguiente pregunta';
        main.disabled = false;
        main.onclick = advance;
        main.focus({ preventScroll: true });
        await recordAnswer(qid, res.correct, res.usedSolution, res.hintUsed, res.ms);
      },
    });
    current = { handle, shownAt: Date.now(), qid };
    activeHandle = handle;
    main.disabled = !handle.hasResponse();
    if (noFeedback) {
      // Sin retroalimentación: “Siguiente” registra la respuesta; “No lo sé” cuenta como fallo.
      main.textContent = 'Siguiente';
      main.onclick = () => {
        if (!handle.hasResponse()) return;
        handle.submit();
        advance();
      };
      const skip = document.createElement('button');
      skip.type = 'button';
      skip.className = 'btn btn--ghost btn--small';
      skip.textContent = 'No lo sé';
      skip.onclick = () => {
        current = null;
        void recordAnswer(qid, false, false, false, 0);
        advance();
      };
      wrap.querySelector('.q-tools')?.append(skip);
    } else {
      main.textContent = 'Responder';
      main.onclick = () => handle.submit();
    }
  }

  /** Abandonar un reactivo ya leído cuenta como fallo (D6). */
  function abandonIfNeeded(): Promise<void> | void {
    if (!current || current.handle.isLocked() || Date.now() - current.shownAt < ABANDON_MS) return;
    const { qid, shownAt } = current;
    current = null;
    return recordAnswer(qid, false, false, false, Date.now() - shownAt);
  }

  async function end() {
    if (ended) return;
    ended = true;
    clearInterval(tick);
    await abandonIfNeeded();
    if (plan.challengeSkill) {
      const correct = challengeResults.filter(Boolean).length;
      const total = challengeResults.length;
      // Terminar antes de responder todo el reto no cuenta como intento (no revoca nada).
      if (total >= challengeTotal && total > 0) await store.record({ kind: 'challenge', t: Date.now(), skill: plan.challengeSkill, passed: total >= 5 && correct / total >= 0.8, score: correct });
    }
    await store.record({ kind: 'session', t: Date.now(), sessionId, mode: plan.mode, phase: 'end' });
    go(`#/resumen?s=${sessionId}`);
  }

  root.querySelector('[data-end]')!.addEventListener('click', () => {
    if (answered === 0 && !confirm('¿Terminar sin responder nada?')) return;
    void end();
  });

  // Enter responde / avanza.
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && !main.disabled && !(e.target instanceof HTMLButtonElement) && !(e.target as HTMLElement).closest?.('.grid-cells')) main.click();
  };
  document.addEventListener('keydown', onKey);

  if (c.units.length === 0) {
    stage.innerHTML = `<p class="notice">Todavía no hay reactivos publicados en el banco.</p>`;
  } else if (plan.challengeSkill && challengeUnits.length === 0) {
    stage.innerHTML = `<p class="notice">No hay suficientes reactivos difíciles para este reto todavía.</p>`;
  } else showUnit();

  return () => {
    clearInterval(tick);
    document.removeEventListener('keydown', onKey);
    activeHandle?.destroy();
    if (ended) return;
    // Salir a media sesión: registra el abandono y cierra la sesión.
    ended = true;
    void Promise.resolve(abandonIfNeeded()).then(() => {
      if (answered > 0) return store.record({ kind: 'session', t: Date.now(), sessionId, mode: plan.mode, phase: 'end' });
    });
  };
}
