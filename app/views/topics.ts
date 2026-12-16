// Por tema: Sección › Subparte › Habilidad con burbujas; elegir largo; aviso de prerrequisito.
// Nada se bloquea: sólo se recomienda el prerrequisito.
import { MASTERY_LABEL, MASTERY_ORDER } from '../../engine/mastery';
import type { Route } from '../router';
import { store } from '../store';
import { esc } from '../md';
import { ICON, bubble, plural, secOfSkill, secOfSubscore, topbar } from '../ui';

const HOUR = 3_600_000;

export function topicsView(root: HTMLElement, r: Route) {
  const skillId = r.params.get('h');
  if (skillId) return skillDetail(root, skillId);
  const c = store.content;
  const d = store.derived;
  const openSub = r.params.get('sub');
  root.innerHTML = `${topbar({ back: '#/', title: 'Inicio' })}
  <main id="contenido" class="shell stack">
    <h1>Por tema</h1>
    <div class="tree">${c.profile.sections
      .map((sec) => {
        const subs = c.bank.subscores.filter((s) => sec.subscores.includes(s.id));
        return `<section class="tree__section stack"><h2>${esc(sec.name)}</h2>${subs
          .map((s) => {
            const vs = secOfSubscore(s.id);
            const skills = c.skills.filter((k) => k.subscore === s.id);
            return `<details class="tree__sub" data-sec="${vs}" ${openSub === s.id ? 'open' : ''}>
              <summary>${bubble(d.subscoreLevel[s.id], vs)}<span>${esc(s.name)}<br><small class="muted">${MASTERY_LABEL[d.subscoreLevel[s.id]]} · ${plural(skills.length, 'habilidad', 'habilidades')}</small></span><span class="chev" aria-hidden="true">${ICON.chev}</span></summary>
              <ul class="tree__skills">${skills
                .map((k) => `<li><a class="skill-row" href="#/tema?h=${k.id}">${bubble(d.skillLevel[k.id], vs)}<span>${esc(k.name)}<small>${MASTERY_LABEL[d.skillLevel[k.id]]} · ${plural(d.student.skills[k.id].n, 'respuesta', 'respuestas')}</small></span><span class="go">Practicar${ICON.chev}</span></a></li>`)
                .join('')}</ul></details>`;
          })
          .join('')}</section>`;
      })
      .join('')}</div>
  </main>`;
}

function skillDetail(root: HTMLElement, id: string) {
  const c = store.content;
  const d = store.derived;
  const k = c.skillById.get(id);
  if (!k) {
    location.hash = '#/tema';
    return;
  }
  const sec = secOfSkill(id);
  const lvl = d.skillLevel[id];
  const st = d.student.skills[id];
  const weakPre = k.prereqs.filter((p) => MASTERY_ORDER.indexOf(d.skillLevel[p]) < 2);
  const available = c.units.filter((u) => u.items.some((it) => it.skills.some((s) => s.id === id))).reduce((a, u) => a + u.items.filter((it) => it.skills.some((s) => s.id === id)).length, 0);
  const failedRecently = st.challengeFailedAt && Date.now() - st.challengeFailedAt < 48 * HOUR && !(st.challengePassedAt && st.challengePassedAt > st.challengeFailedAt);
  const canChallenge = MASTERY_ORDER.indexOf(lvl) >= 2 && lvl !== 'dominado';
  root.innerHTML = `${topbar({ back: '#/tema', title: 'Por tema' })}
  <main id="contenido" class="shell stack" data-sec="${sec}">
    <div class="row" style="gap:12px">${bubble(lvl, sec)}<div><p class="eyebrow" style="margin:0">${esc(c.bank.subscores.find((s) => s.id === k.subscore)?.name ?? '')}</p><h1 style="margin:0">${esc(k.name)}</h1></div></div>
    <p class="lead">${esc(k.description)}</p>
    <p class="small muted">Estado: <b>${MASTERY_LABEL[lvl]}</b> · ${plural(st.n, 'respuesta', 'respuestas')} · ${plural(available, 'pregunta', 'preguntas')} en el banco</p>
    ${weakPre.length ? `<div class="notice"><b>Te recomendamos repasar antes:</b> ${weakPre.map((p) => `<a href="#/tema?h=${p}">${esc(c.skillById.get(p)?.name ?? p)}</a>`).join(', ')}. Puedes practicar este tema de todos modos.</div>` : ''}
    <h2>¿Cuánto quieres practicar?</h2>
    <div class="lengths">
      <a class="btn btn--ghost" href="#/sesion?modo=tema&h=${id}&n=10"><span>10</span><small>reactivos</small></a>
      <a class="btn btn--ghost" href="#/sesion?modo=tema&h=${id}&n=20"><span>20</span><small>reactivos</small></a>
      <a class="btn btn--ghost" href="#/sesion?modo=tema&h=${id}&min=15"><span>15</span><small>minutos</small></a>
    </div>
    <section class="panel stack">
      <h2 style="margin:0">Reto de cierre</h2>
      <p class="small" style="margin:0">5 preguntas difíciles; con 4 de 5 la habilidad pasa a <b>Dominado</b>. Se habilita al llegar a Competente.</p>
      ${lvl === 'dominado' ? `<p class="up" style="margin:0">Ya dominas esta habilidad.</p>` : canChallenge ? (failedRecently ? `<p class="muted" style="margin:0">Podrás reintentarlo 48 h después del último intento.</p>` : `<div><a class="btn btn--primary" href="#/sesion?modo=reto&h=${id}">Intentar el reto</a></div>`) : `<p class="muted" style="margin:0">Llega a Competente para desbloquearlo.</p>`}
    </section>
  </main>`;
}
