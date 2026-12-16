// Simulacro: forma desde el perfil (partes, conteos, tiempos, balance por subparte),
// fácil→difícil (lecturas en orden del texto), cronómetro por parte, cuadrícula de navegación,
// banderas y sin retroalimentación hasta el final.
import { buildExamForm, type FormPart } from '../../engine/exam-form';
import { replay } from '../../engine/student';
import { estimateExam, type ScoreBand } from '../../engine/scoring';
import type { AnswerEvent } from '../../engine/types';
import type { Route } from '../router';
import { go, setLeaveGuard } from '../router';
import { store } from '../store';
import { renderItem, type ItemHandle } from '../components/item-view';
import { readingLayout, type ReadingLayout } from '../components/passage';
import { checkGrid } from '../../engine/grid';
import { esc } from '../md';
import { ICON, fmtDuration, secOfSkill, secTag, topbar, uuid } from '../ui';

interface ExamResult {
  parts: { sectionId: string; band: ScoreBand; questions: number; correct: number; reduced: boolean; ms: number }[];
  subscores: Record<string, ScoreBand>;
  total?: ScoreBand;
  items: { id: string; skill: string; correct: boolean; answered: boolean; ms: number }[];
}

export function examView(root: HTMLElement, r: Route) {
  if (r.params.get('iniciar')) return runExam(root, r);
  const c = store.content;
  const preview = (sections?: string[], scale = 1) => buildExamForm(c.profile, c.units, c.subscoreOf, Math.random, { sections, scale });
  const fullForm = preview();
  const note = (form: FormPart[]) => (form.some((p) => p.reduced) ? `<br><small>Versión un poco más corta: hoy hay ${form.map((p) => `${p.questions} de ${p.target}`).join(' y ')} preguntas disponibles.</small>` : '');
  const opt = (label: string, desc: string, href: string, form: FormPart[]) =>
    `<a class="card stack" style="text-decoration:none;color:inherit" href="${href}"><b style="font:800 1.1rem var(--font-display)">${label}</b><span class="small muted">${desc}${note(form)}</span></a>`;
  root.innerHTML = `${topbar({ back: '#/', title: 'Inicio' })}
  <main id="contenido" class="shell stack">
    <h1>Simulacro</h1>
    <p>Como el examen real: cronómetro por parte, sin retroalimentación hasta el final y preguntas de fácil a difícil. Al terminar verás tu puntaje estimado por parte y subparte con su intervalo.</p>
    <div class="stack">
      ${c.profile.sections.map((s) => opt(`Sólo ${esc(s.name)}`, `${s.items} preguntas · ${s.minutes} min`, `#/simulacro?iniciar=1&p=${s.id}`, preview([s.id]))).join('')}
      ${opt('Simulacro completo', `${c.profile.sections.map((s) => `${esc(s.name)} ${s.minutes} min`).join(' + ')} · escala ${c.profile.total[0]}–${c.profile.total[1]}`, '#/simulacro?iniciar=1', fullForm)}
      ${opt('Medio simulacro', 'La mitad de preguntas y de tiempo en cada parte, para practicar el ritmo.', '#/simulacro?iniciar=1&escala=0.5', preview(undefined, 0.5))}
    </div>
    <p class="small muted">Recomendación del plan: un simulacro cada 2–3 semanas; en las últimas 2 semanas, sólo simulacros y repaso.</p>
  </main>`;
}

function runExam(root: HTMLElement, r: Route) {
  const c = store.content;
  const sections = r.params.get('p') ? [r.params.get('p')!] : undefined;
  const scale = Number(r.params.get('escala') ?? 1);
  const form = buildExamForm(c.profile, c.units, c.subscoreOf, Math.random, { sections, scale });
  const sessionId = uuid();
  const responses = new Map<string, string>();
  const flags = new Set<string>();
  const times = new Map<string, number>();
  let partIdx = 0;
  let qIdx = 0;
  let partEndsAt = 0;
  let enteredAt = 0;
  let handle: ItemHandle | null = null;
  let layout: { unit: string; l: ReadingLayout } | null = null;
  let finished = false;

  void store.record({ kind: 'session', t: Date.now(), sessionId, mode: 'exam', phase: 'start' });
  const qList = (p: FormPart) => p.units.flatMap((u) => u.items.map((it) => ({ it, unit: u })));

  root.innerHTML = `${topbar({ back: '#/', title: 'Salir', focus: true })}<main id="contenido" class="shell shell--wide stack" data-stage></main>
    <div class="thumb-bar"><div class="thumb-bar__in"><button type="button" class="btn btn--ghost" data-prev>Anterior</button><button type="button" class="btn btn--primary" data-next>Siguiente</button></div></div>`;
  const stage = root.querySelector<HTMLElement>('[data-stage]')!;
  const prevBtn = root.querySelector<HTMLButtonElement>('[data-prev]')!;
  const nextBtn = root.querySelector<HTMLButtonElement>('[data-next]')!;
  const thumb = root.querySelector<HTMLElement>('.thumb-bar')!;

  const leaveQuestion = () => {
    const p = form[partIdx];
    const q = qList(p)[qIdx];
    if (q && enteredAt) times.set(q.it.id, (times.get(q.it.id) ?? 0) + (Date.now() - enteredAt));
    enteredAt = 0;
    handle?.destroy();
    handle = null;
  };

  const tick = setInterval(() => {
    const clock = root.querySelector<HTMLElement>('[data-clock]');
    if (!clock || !partEndsAt) return;
    const left = partEndsAt - Date.now();
    clock.textContent = fmtDuration(left);
    clock.classList.toggle('is-low', left < 5 * 60_000);
    if (left <= 0) endPart(true);
  }, 500);

  function intro() {
    thumb.hidden = false;
    const p = form[partIdx];
    const sec = c.profile.sections.find((s) => s.id === p.sectionId)!;
    stage.innerHTML = `<p class="eyebrow" style="margin:0">Parte ${partIdx + 1} de ${form.length}</p><h1>${esc(sec.name)}</h1>
      <p class="lead">${p.questions} preguntas · ${p.minutes} minutos.</p>
      ${p.reduced ? `<p class="notice">Hoy hay ${p.questions} de las ${p.target} preguntas de la versión completa; el puntaje se estima igual, con un intervalo un poco más amplio.</p>` : ''}
      <ul class="small"><li>No verás si aciertas hasta el final.</li><li>Puedes moverte entre preguntas y marcar con bandera las que quieras revisar.</li><li>Sin penalización por error: responde todas.</li>${c.profile.calculator ? '' : '<li>Sin calculadora.</li>'}</ul>`;
    prevBtn.hidden = true;
    nextBtn.textContent = 'Empezar';
    nextBtn.onclick = () => {
      partEndsAt = Date.now() + p.minutes * 60_000;
      prevBtn.hidden = false;
      qIdx = 0;
      showQ();
    };
  }

  function showQ() {
    const p = form[partIdx];
    const list = qList(p);
    const { it, unit } = list[qIdx];
    const q = c.questions.get(it.id)!;
    const skill = it.skills[0].id;
    const sec = secOfSkill(skill);
    if (!layout || layout.unit !== unit.id) {
      layout?.l.destroy();
      layout = null;
      stage.innerHTML = '';
      stage.insertAdjacentHTML('beforeend', `<div class="exam-bar"><span class="clock-pill" data-clock>${fmtDuration(partEndsAt - Date.now())}</span><span class="q-progress" data-qn></span><span style="margin-left:auto"></span><button type="button" class="btn btn--ghost btn--small" data-grid>Preguntas</button><button type="button" class="btn btn--ghost btn--small" data-endpart>Terminar parte</button></div><div class="navgrid" data-nav hidden></div><div data-qhost class="stack"></div>`);
      stage.querySelector('[data-grid]')!.addEventListener('click', () => {
        const nav = stage.querySelector<HTMLElement>('[data-nav]')!;
        nav.hidden = !nav.hidden;
        drawNav();
      });
      stage.querySelector('[data-endpart]')!.addEventListener('click', () => endPart(false));
      if (q.kind === 'set') {
        const set = q.item;
        layout = { unit: unit.id, l: readingLayout(stage.querySelector<HTMLElement>('[data-qhost]')!, set.type === 'passage-set' ? { passage: c.bank.passages[set.passageId] } : { segment: c.bank.segments[set.segmentId] }, set.type === 'segment-set' ? 'redaccion' : 'lectura') };
      }
    }
    stage.querySelector<HTMLElement>('[data-qn]')!.textContent = `Pregunta ${qIdx + 1} de ${list.length}`;
    const host = layout ? layout.l.qPane : stage.querySelector<HTMLElement>('[data-qhost]')!;
    host.innerHTML = `<div class="q-head" data-sec="${sec}">${secTag(sec)}${flags.has(it.id) ? `<span class="q-tag" style="color:var(--warn)">${ICON.flag}Con bandera</span>` : ''}</div>`;
    const wrap = document.createElement('div');
    wrap.dataset.sec = sec;
    host.append(wrap);
    layout?.l.showQuestions();
    handle = renderItem(wrap, {
      question: q,
      mode: 'exam',
      initial: responses.get(it.id),
      marked: flags.has(it.id),
      onCite: layout?.l.cite,
      onChange: (v) => {
        if (v === '') responses.delete(it.id);
        else responses.set(it.id, v);
        drawNav();
      },
      onMark: (m) => {
        m ? flags.add(it.id) : flags.delete(it.id);
        drawNav();
      },
    });
    enteredAt = Date.now();
    prevBtn.disabled = qIdx === 0;
    nextBtn.textContent = qIdx === list.length - 1 ? 'Terminar parte' : 'Siguiente';
    nextBtn.onclick = () => (qIdx === list.length - 1 ? endPart(false) : move(qIdx + 1));
    prevBtn.onclick = () => qIdx > 0 && move(qIdx - 1);
    drawNav();
    window.scrollTo({ top: 0 });
  }

  function drawNav() {
    const nav = stage.querySelector<HTMLElement>('[data-nav]');
    if (!nav || nav.hidden) return;
    const list = qList(form[partIdx]);
    nav.innerHTML = list.map(({ it }, i) => `<button type="button" data-go="${i}" class="${responses.has(it.id) ? 'is-answered' : ''} ${i === qIdx ? 'is-current' : ''} ${flags.has(it.id) ? 'is-flagged' : ''}" aria-label="Pregunta ${i + 1}${responses.has(it.id) ? ', respondida' : ''}${flags.has(it.id) ? ', con bandera' : ''}">${i + 1}</button>`).join('');
    nav.onclick = (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-go]');
      if (b) move(Number(b.dataset.go));
    };
  }

  function move(i: number) {
    leaveQuestion();
    qIdx = i;
    showQ();
  }

  function endPart(timeUp: boolean) {
    if (!partEndsAt) return;
    const list = qList(form[partIdx]);
    const missing = list.filter(({ it }) => !responses.has(it.id)).length;
    if (!timeUp && !confirm(missing ? `Te faltan ${missing} preguntas sin responder. ¿Terminar la parte?` : '¿Terminar esta parte?')) return;
    leaveQuestion();
    layout?.l.destroy();
    layout = null;
    partEndsAt = 0;
    if (partIdx < form.length - 1) {
      partIdx++;
      if (timeUp) alert('Se acabó el tiempo de esta parte.');
      intro();
    } else void finish();
  }

  async function finish() {
    if (finished) return;
    finished = true;
    clearInterval(tick);
    const t = Date.now();
    const answers: AnswerEvent[] = [];
    const items: ExamResult['items'] = [];
    const parts: ExamResult['parts'] = [];
    for (const p of form) {
      let correct = 0, ms = 0;
      for (const { it } of qList(p)) {
        const q = c.questions.get(it.id)!;
        const resp = responses.get(it.id);
        const ok = resp !== undefined && (q.kind === 'grid' ? checkGrid(resp, q.q.answer, q.q.accept).correct : Number(resp) === (q.q as { answer: number }).answer);
        const tms = times.get(it.id) ?? 0;
        correct += ok ? 1 : 0;
        ms += tms;
        items.push({ id: it.id, skill: it.skills[0].id, correct: ok, answered: resp !== undefined, ms: tms });
        // Todas cuentan para el puntaje del simulacro (en blanco = incorrecta); a la bitácora sólo
        // van las respondidas, para no bajar el nivel ni la racha por preguntas nunca vistas.
        answers.push({ kind: 'answer', t, itemId: it.id, itemVersion: it.version, skills: it.skills, b: it.b, correct: ok, usedSolution: false, hintUsed: false, ms: tms, mode: 'exam', sessionId });
      }
      parts.push({ sectionId: p.sectionId, band: { score: 0, lo: 0, hi: 0 }, questions: p.questions, correct, reduced: p.reduced, ms });
    }
    // Puntaje del simulacro: sólo con sus respuestas, desde el prior (no mezcla la práctica).
    const st = replay(answers, c.skills.map((s) => s.id), undefined, c.bOf);
    const est = estimateExam(c.profile, c.skills as never, st.skills);
    for (const p of parts) p.band = est.sections[p.sectionId];
    const subs = Object.fromEntries(form.flatMap((p) => c.profile.sections.find((s) => s.id === p.sectionId)!.subscores).map((s) => [s, est.subscores[s]]));
    const result: ExamResult = { parts, subscores: subs, total: form.length === c.profile.sections.length && scale === 1 ? est.total : undefined, items };
    setLeaveGuard(null);
    const answeredIds = new Set(items.filter((x) => x.answered).map((x) => x.id));
    for (const a of answers) if (answeredIds.has(a.itemId)) await store.record(a);
    await store.record({ kind: 'session', t: Date.now(), sessionId, mode: 'exam', phase: 'end', result });
    go(`#/resultado?s=${sessionId}`);
  }

  const beforeUnload = (e: BeforeUnloadEvent) => {
    if (!finished) e.preventDefault();
  };
  window.addEventListener('beforeunload', beforeUnload);

  if (form.every((p) => p.questions === 0)) stage.innerHTML = '<p class="notice">Todavía no hay reactivos publicados para armar un simulacro.</p>';
  else {
    setLeaveGuard(() => finished || confirm('Si sales ahora, este simulacro se pierde. ¿Salir?'));
    intro();
  }

  return () => {
    clearInterval(tick);
    handle?.destroy();
    window.removeEventListener('beforeunload', beforeUnload);
    setLeaveGuard(null);
    // Salida confirmada a medias: cierra la sesión (sin resultado) para no dejarla huérfana.
    if (!finished) void store.record({ kind: 'session', t: Date.now(), sessionId, mode: 'exam', phase: 'end' });
  };
}

export function examResultView(root: HTMLElement, r: Route) {
  const c = store.content;
  const ev = store.events.find((e) => e.kind === 'session' && e.sessionId === r.params.get('s') && e.phase === 'end');
  const res = (ev as { result?: ExamResult } | undefined)?.result;
  if (!res) {
    location.hash = '#/';
    return;
  }
  const secName = (id: string) => c.profile.sections.find((s) => s.id === id)?.name ?? id;
  const subName = (id: string) => c.bank.subscores.find((s) => s.id === id)?.name ?? id;
  root.innerHTML = `${topbar({ back: '#/', title: 'Inicio' })}
  <main id="contenido" class="shell stack">
    <p class="eyebrow" style="margin:0">Simulacro</p><h1>Resultados</h1>
    ${res.total ? `<section class="panel"><div class="score__label">Total estimado</div><div class="row" style="align-items:baseline;gap:12px"><span class="score__big">${res.total.score}</span><span class="muted mono">intervalo 90 %: ${res.total.lo}–${res.total.hi}</span></div></section>` : ''}
    <div class="parts">${res.parts.map((p) => `<div class="panel part-score" data-sec="${p.sectionId === 'mat' ? 'mat' : 'lectura'}"><div class="small muted">${esc(secName(p.sectionId))}</div><b>${p.band.score}</b> <span class="small muted mono">${p.band.lo}–${p.band.hi}</span><div class="small">${p.correct} de ${p.questions} correctas · ${fmtDuration(p.ms)}${p.reduced ? ' · forma reducida' : ''}</div></div>`).join('')}</div>
    <section class="panel stack"><h2 style="margin:0">Subpartes (10–40)</h2><table class="simple"><thead><tr><th>Subparte</th><th class="num">Estimado</th><th class="num">Intervalo 90 %</th></tr></thead><tbody>
      ${Object.entries(res.subscores).map(([id, b]) => `<tr><td>${esc(subName(id))}</td><td class="num">${b.score}</td><td class="num">${b.lo}–${b.hi}</td></tr>`).join('')}</tbody></table></section>
    <section class="panel stack"><h2 style="margin:0">Tiempo por reactivo</h2>
      <details><summary class="small">Ver las ${res.items.length} preguntas</summary><table class="simple"><thead><tr><th>#</th><th>Habilidad</th><th>Resultado</th><th class="num">Tiempo</th></tr></thead><tbody>
      ${res.items.map((it, i) => `<tr><td class="num">${i + 1}</td><td>${esc(c.skillById.get(it.skill)?.name ?? it.skill)}</td><td class="${it.correct ? 'up' : 'down'}">${it.correct ? 'Correcta' : it.answered ? 'Incorrecta' : 'Sin responder'}</td><td class="num">${fmtDuration(it.ms)}</td></tr>`).join('')}</tbody></table></details></section>
    <p class="small muted">Estimación a partir del modelo IRT; la tabla oficial de equiparación no es pública.</p>
  </main>
  <div class="thumb-bar"><div class="thumb-bar__in"><a class="btn btn--ghost" href="#/progreso">Progreso</a><a class="btn btn--primary" href="#/">Inicio</a></div></div>`;
}
