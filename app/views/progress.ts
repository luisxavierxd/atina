// G6: el “XP” es el puntaje estimado; gráfica de su evolución (punto medio + intervalo).
import { store } from '../store';
import { esc } from '../md';
import { topbar } from '../ui';
import { bandHtml } from './home';

export function scoreChart(points: { t: number; score: number; lo: number; hi: number }[], scale: [number, number]): string {
  if (points.length === 0) return '<p class="muted">La gráfica aparece al terminar tu primera sesión.</p>';
  const W = 640, H = 260, L = 44, R = 12, T = 12, B = 28;
  const lo = Math.max(scale[0], Math.floor((Math.min(...points.map((p) => p.lo)) - 50) / 100) * 100);
  const hi = Math.min(scale[1], Math.ceil((Math.max(...points.map((p) => p.hi)) + 50) / 100) * 100);
  const n = points.length;
  const x = (i: number) => (n === 1 ? (L + W - R) / 2 : L + (i / (n - 1)) * (W - L - R));
  const y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const ticks: number[] = [];
  for (let v = lo; v <= hi; v += (hi - lo) / 4) ticks.push(Math.round(v));
  const band = points.map((p, i) => `${x(i)},${y(p.hi)}`).join(' ') + ' ' + points.map((_, i) => `${x(n - 1 - i)},${y(points[n - 1 - i].lo)}`).join(' ');
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.score).toFixed(1)}`).join('');
  const fmt = (t: number) => new Date(t).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' });
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Puntaje estimado por sesión: de ${points[0].score} a ${points[n - 1].score}">
    ${ticks.map((v) => `<line class="gl" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join('')}
    <polygon class="band" points="${band}"/>
    <path class="ln" d="${line}"/>
    ${points.map((p, i) => `<circle class="pt" cx="${x(i)}" cy="${y(p.score)}" r="${n > 40 ? 2 : 3.5}"><title>${fmt(p.t)}: ${p.score} (${p.lo}–${p.hi})</title></circle>`).join('')}
    <text x="${L}" y="${H - 8}">${fmt(points[0].t)}</text><text x="${W - R}" y="${H - 8}" text-anchor="end">${fmt(points[n - 1].t)}</text>
  </svg>`;
}

export function progressView(root: HTMLElement) {
  const c = store.content;
  const d = store.derived;
  root.innerHTML = `${topbar({ back: '#/', title: 'Inicio' })}
  <main id="contenido" class="shell stack">
    <h1>Progreso</h1>
    ${d.student.answers === 0 ? `<div class="notice notice--info stack"><b>Aún no hay nada que mostrar</b><span>Estos números son el punto de partida. Se vuelven útiles después de tu primera sesión.</span><div><a class="btn btn--primary btn--small" href="#/sesion?modo=hoy">Hacer la sesión de hoy</a></div></div>` : ''}
    <section class="panel stack">${bandHtml(d.estimate.total, c.profile.total, 'Puntaje estimado actual')}</section>
    <section class="panel stack"><h2 style="margin:0">Evolución del puntaje estimado</h2>
      <p class="small muted" style="margin:0">Línea: punto medio al cierre de cada sesión. Banda: intervalo de 90 %.</p>
      ${scoreChart(d.history, c.profile.total)}</section>
    <section class="panel stack"><h2 style="margin:0">Subpuntajes (10–40)</h2>
      <table class="simple"><thead><tr><th>Subparte</th><th class="num">Estimado</th><th class="num">Intervalo</th></tr></thead><tbody>
      ${c.bank.subscores.filter((s) => d.estimate.subscores[s.id]).map((s) => { const b = d.estimate.subscores[s.id]; return `<tr><td>${esc(s.name)}</td><td class="num">${b.score}</td><td class="num">${b.lo}–${b.hi}</td></tr>`; }).join('')}
      </tbody></table></section>
  </main>`;
}
