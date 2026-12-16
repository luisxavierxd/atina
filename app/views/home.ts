// Inicio: puntaje estimado con banda, cuenta regresiva, botón único “Sesión de hoy”,
// 10 burbujas de dominio, racha y meta semanal.
import { MASTERY_LABEL } from '../../engine/mastery';
import { store } from '../store';
import { esc } from '../md';
import { ICON, bubble, daysUntil, secOfSubscore, topbar } from '../ui';
import type { ScoreBand } from '../../engine/scoring';
import { BADGES } from '../../engine/gamification';

export function bandHtml(b: ScoreBand, scale: [number, number], label: string) {
  const pct = (v: number) => ((v - scale[0]) / (scale[1] - scale[0])) * 100;
  return `<div class="score">
    <div class="score__label">${esc(label)}</div>
    <div class="row" style="align-items:baseline;gap:12px"><span class="score__big">${b.score}</span><span class="muted mono">intervalo 90 %: ${b.lo}–${b.hi}</span></div>
    <div class="band" role="img" aria-label="Puntaje estimado ${b.score}, entre ${b.lo} y ${b.hi}">
      <span class="band__range" style="left:${pct(b.lo)}%;right:${100 - pct(b.hi)}%"></span>
      <span class="band__mid" style="left:${pct(b.score)}%"></span>
    </div>
    <div class="band__scale"><span>${scale[0]}</span><span>${scale[1]}</span></div>
  </div>`;
}

export function homeView(root: HTMLElement) {
  const c = store.content;
  const d = store.derived;
  const p = c.profile;
  const days = daysUntil(store.settings.examDate);
  const answered = d.student.answers;
  const subs = c.bank.subscores.filter((s) => d.subscoreLevel[s.id]);
  const weekPct = Math.min(100, Math.round((d.weekAnswers / d.weeklyGoal) * 100));
  const diagDone = store.events.some((e) => e.kind === 'session' && e.mode === 'diagnostic' && e.phase === 'end');

  const firstTime = answered === 0 && !diagDone;
  root.innerHTML = `${topbar()}
  <main id="contenido" class="shell stack">
    <h1 class="visually-hidden">Inicio</h1>
    ${firstTime ? `<section class="panel stack welcome" aria-labelledby="h-welcome"><h2 id="h-welcome" style="margin:0">Así empiezas</h2>
      <ol class="welcome__steps"><li><b>Diagnóstico (opcional, ≈20 min).</b> Recorre todas las habilidades y calcula tu primer puntaje estimado.</li><li><b>Sesión de hoy (≈25 min).</b> Práctica adaptada a tu nivel; con 10 reactivos al día ya cuenta tu racha.</li></ol>
      <div><a class="btn btn--ghost" href="#/sesion?modo=hoy">Prefiero empezar con la sesión de hoy</a></div></section>` : ''}
    <section class="panel stack" aria-labelledby="h-score">
      <div class="spread"><h2 id="h-score" style="margin:0">Puntaje estimado</h2>
        ${days !== null ? `<span class="chip">${days > 0 ? `Faltan ${days} días` : days === 0 ? 'Hoy es el examen' : 'Examen pasado'}</span>` : `<a class="chip" href="#/ajustes">Agrega la fecha del examen</a>`}</div>
      ${answered === 0 ? `<p class="muted">Todavía no hay datos: 1000 es sólo el punto medio de la escala. Tu puntaje estimado aparece, con su intervalo, en cuanto respondas.</p>` : ''}
      ${bandHtml(d.estimate.total, p.total, `Total ${p.total[0]}–${p.total[1]} · estimación, no puntaje oficial`)}
      <div class="parts">${p.sections
        .map((s) => {
          const b = d.estimate.sections[s.id];
          const sec = s.id === 'mat' ? 'mat' : 'lectura';
          return `<div class="part-score" data-sec="${sec}"><div class="small muted">${esc(s.name)}</div><b>${b.score}</b> <span class="small muted mono">${b.lo}–${b.hi}</span></div>`;
        })
        .join('')}</div>
      <p class="small muted" style="margin:0">La tabla oficial de equiparación no es pública: este número es una estimación a partir de tu nivel por habilidad. <a href="#/progreso">Ver evolución</a></p>
    </section>

    ${!diagDone && answered >= 1 && answered < 10 ? `<section class="notice notice--info stack"><b>Empieza con el diagnóstico</b><span>Unos 20 minutos que recorren todas las habilidades para ajustar tu plan. Es opcional.</span><div><a class="btn btn--ghost btn--small" href="#/sesion?modo=diagnostico">Hacer diagnóstico</a></div></section>` : ''}

    <section class="stack" aria-labelledby="h-dom">
      <div class="spread"><h2 id="h-dom" style="margin:0">Dominio por subparte</h2><a href="#/tema" class="small">Por tema ${ICON.chev.replace('<svg', '<svg style="width:14px;height:14px;vertical-align:-2px"')}</a></div>
      <ul class="bubbles">${subs
        .map((s) => {
          const sec = secOfSubscore(s.id);
          const lvl = d.subscoreLevel[s.id];
          return `<li><a class="bubble-card" href="#/tema?sub=${s.id}" data-sec="${sec}">${bubble(lvl, sec)}<span class="bubble-card__txt">${esc(s.name)}<small>${MASTERY_LABEL[lvl]}</small></span></a></li>`;
        })
        .join('')}</ul>
    </section>

    <section class="stats" id="constancia" aria-label="Constancia">
      <div class="stat"><small>${ICON.fire.replace('<svg', '<svg style="width:16px;height:16px;vertical-align:-3px"')} Racha</small><b>${d.streak.current} ${d.streak.current === 1 ? 'día' : 'días'}</b><small>${d.streak.todayDone ? 'Hoy ya cuenta' : `Hoy llevas ${d.streak.today.answers} de 10 reactivos (o 10 min)`} · mejor: ${d.streak.best} · ${d.streak.freezeAvailableThisWeek ? 'comodín disponible' : 'comodín usado'}</small></div>
      <div class="stat"><small>Meta semanal</small><b>${d.weekAnswers} / ${d.weeklyGoal}</b><div class="meter"><span style="width:${weekPct}%"></span></div></div>
      <div class="stat"><small>Reactivos respondidos</small><b>${answered}</b><small>${d.badges.length} ${d.badges.length === 1 ? 'insignia' : 'insignias'}</small></div>
    </section>

    ${d.badges.length ? `<ul class="badges" aria-label="Insignias">${d.badges.map((b) => `<li class="badge is-on" title="${esc(BADGES[b].desc)}">${ICON.medal}${esc(BADGES[b].name)}</li>`).join('')}</ul>` : ''}

    <nav class="row" aria-label="Más modos">
      <a class="btn btn--ghost" href="#/tema">Por tema</a>
      <a class="btn btn--ghost" href="#/simulacro">Simulacro</a>
      <a class="btn btn--ghost" href="#/progreso">Progreso</a>
    </nav>
  </main>
  <div class="thumb-bar"><div class="thumb-bar__in">${firstTime ? `<a class="btn btn--primary" href="#/sesion?modo=diagnostico" autofocus>Hacer el diagnóstico · ≈20 min</a>` : `<a class="btn btn--primary" href="#/sesion?modo=hoy" autofocus>Sesión de hoy · ≈25 min</a>`}</div></div>`;
}
