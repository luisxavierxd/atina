// Resumen de sesión (1 pantalla): cambio de dominio por habilidad, burbujas que avanzaron, insignias.
import { masteryLevel, MASTERY_LABEL, MASTERY_ORDER } from '../../engine/mastery';
import { estimateExam } from '../../engine/scoring';
import { earnedBadges, streak, BADGES } from '../../engine/gamification';
import type { Route } from '../router';
import { store } from '../store';
import { esc } from '../md';
import { ICON, bubble, fmtDuration, secOfSkill, topbar } from '../ui';

export function summaryView(root: HTMLElement, r: Route) {
  const c = store.content;
  const sid = r.params.get('s');
  const evs = store.events;
  const startIdx = evs.findIndex((e) => e.kind === 'session' && e.sessionId === sid && e.phase === 'start');
  if (startIdx < 0) {
    location.hash = '#/';
    return;
  }
  const endIdx = evs.findIndex((e, i) => i > startIdx && e.kind === 'session' && e.sessionId === sid && e.phase === 'end');
  const upto = endIdx < 0 ? evs.length : endIdx + 1;
  const before = store.stateFrom(evs.slice(0, startIdx));
  const after = store.stateFrom(evs.slice(0, upto));
  const answers = evs.slice(startIdx, upto).filter((e) => e.kind === 'answer' && e.sessionId === sid);
  const challenge = evs.slice(startIdx, upto).find((e) => e.kind === 'challenge');
  const mode = (evs[startIdx] as { mode: string }).mode;
  const correct = answers.filter((a) => a.kind === 'answer' && a.correct && !a.usedSolution).length;
  const ms = answers.reduce((a, e) => a + (e.kind === 'answer' ? Math.min(e.ms, 600_000) : 0), 0);

  const touched = [...new Set(answers.flatMap((a) => (a.kind === 'answer' ? a.skills.filter((s) => s.w >= 1).map((s) => s.id) : [])))];
  const tb = c.profile.typicalB;
  const rows = touched
    .map((id) => {
      const lb = masteryLevel(before.skills[id] ?? { mu: 0, sigma: 1, n: 0, correct: 0, lastSeen: 0 }, tb);
      const la = masteryLevel(after.skills[id], tb);
      const dmu = after.skills[id].mu - (before.skills[id]?.mu ?? 0);
      return { id, lb, la, dmu, up: MASTERY_ORDER.indexOf(la) > MASTERY_ORDER.indexOf(lb) };
    })
    .sort((a, b) => Number(b.up) - Number(a.up) || b.dmu - a.dmu);

  const estB = estimateExam(c.profile, c.skills as never, before.skills).total;
  const estA = estimateExam(c.profile, c.skills as never, after.skills).total;
  // Insignias de constancia ganadas en esta sesión (las de puntaje y dominio se ven en Inicio).
  const eventBadges = (events: typeof evs) =>
    earnedBadges({ events, bestStreak: streak(events, Date.now()).best, scoreGain: 0, subscoreAllMastered: false, allSubscoresCompetent: false });
  const prev = eventBadges(evs.slice(0, startIdx));
  const shownBadges = eventBadges(evs.slice(0, upto)).filter((b) => !prev.includes(b));
  const diff = estA.score - estB.score;

  root.innerHTML = `${topbar({ back: '#/', title: 'Inicio' })}
  <main id="contenido" class="shell stack">
    <p class="eyebrow" style="margin:0">${mode === 'diagnostic' ? 'Diagnóstico' : mode === 'challenge' ? 'Reto de cierre' : mode === 'topic' ? 'Práctica por tema' : 'Sesión de hoy'}</p>
    <h1>Resumen de la sesión</h1>
    ${challenge && challenge.kind === 'challenge' ? `<div class="feedback ${challenge.passed ? 'feedback--ok' : 'feedback--bad'}"><div class="feedback__title">${challenge.passed ? ICON.ok : ICON.bad}${challenge.passed ? 'Reto aprobado' : 'Reto no aprobado'}</div><p style="margin:0">${challenge.score} correctas. ${challenge.passed ? 'Si tu nivel lo confirma, la habilidad pasa a Dominado.' : 'Puedes reintentarlo en 48 horas.'}</p></div>` : ''}
    <div class="stats">
      <div class="stat"><small>Respondidas</small><b>${answers.length}</b><small>${correct} correctas</small></div>
      <div class="stat"><small>Tiempo</small><b>${fmtDuration(ms)}</b><small>${answers.length ? `${Math.round(ms / answers.length / 1000)} s por reactivo` : ''}</small></div>
      <div class="stat"><small>Puntaje estimado</small><b>${estA.score}</b><small class="${diff > 0 ? 'up' : diff < 0 ? 'down' : ''}">${diff > 0 ? '+' : ''}${diff} · ${estA.lo}–${estA.hi}</small></div>
    </div>
    ${rows.length ? `<section class="panel stack"><h2 style="margin:0">Dominio por habilidad</h2>
      <table class="simple"><thead><tr><th>Habilidad</th><th>Antes</th><th>Ahora</th></tr></thead><tbody>
      ${rows.map((x) => { const sec = secOfSkill(x.id); return `<tr data-sec="${sec}"><td>${esc(c.skillById.get(x.id)?.name ?? x.id)}</td><td>${bubble(x.lb, sec)} <span class="small muted">${MASTERY_LABEL[x.lb]}</span></td><td>${bubble(x.la, sec, x.up)} <span class="small ${x.up ? 'up' : ''}">${MASTERY_LABEL[x.la]}</span></td></tr>`; }).join('')}
      </tbody></table></section>` : ''}
    ${shownBadges.length ? `<section class="stack"><h2 style="margin:0">Insignias nuevas</h2><ul class="badges">${shownBadges.map((b) => `<li class="badge is-on">${ICON.medal}${esc(BADGES[b].name)}</li>`).join('')}</ul></section>` : ''}
    <p class="small muted">Ver soluciones o repetir reactivos fáciles no sube el dominio: sólo cuenta lo que el modelo estima de tus respuestas.</p>
  </main>
  <div class="thumb-bar"><div class="thumb-bar__in"><a class="btn btn--ghost" href="#/">Inicio</a><a class="btn btn--primary" href="#/sesion?modo=hoy">Otra sesión</a></div></div>`;
}
