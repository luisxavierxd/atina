// Ajustes: examen, tema, tamaño de letra, fuente para dislexia, exportar/importar,
// telemetría, IA local (próximamente).
import { store } from '../store';
import { exportJson, importJson, resetAll } from '../db';
import { esc } from '../md';
import { topbar } from '../ui';

const setRootAttr = (key: string, attr: string, v: string | null) => {
  const r = document.documentElement;
  if (v) r.setAttribute(attr, v);
  else r.removeAttribute(attr);
  try {
    if (v) localStorage.setItem(key, v);
    else localStorage.removeItem(key);
  } catch {
    /* almacenamiento bloqueado: sólo esta visita */
  }
};

export function settingsView(root: HTMLElement) {
  const s = store.settings;
  const theme = document.documentElement.getAttribute('data-theme') ?? 'light';
  const size = document.documentElement.getAttribute('data-size') ?? 'm';
  const font = document.documentElement.getAttribute('data-font') ?? 'normal';
  const seg = (name: string, cur: string, opts: [string, string][]) =>
    `<div class="seg" role="group" aria-label="${name}">${opts.map(([v, l]) => `<button type="button" data-${name}="${v}" aria-pressed="${v === cur}">${l}</button>`).join('')}</div>`;

  root.innerHTML = `${topbar({ back: '#/', title: 'Inicio' })}
  <main id="contenido" class="shell stack" style="max-width:640px">
    <h1>Ajustes</h1>
    <section class="panel stack">
      <h2 style="margin:0">Tu examen</h2>
      <div class="field"><label for="exam">Examen</label><select id="exam">${store.content.bank.exams.map((e) => `<option value="${e.id}" ${e.id === s.examId ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</select></div>
      <div class="field"><label for="date">Fecha del examen</label><input type="date" id="date" value="${esc(s.examDate ?? '')}"></div>
      <div class="field"><label for="goal">Meta semanal (reactivos)</label><input type="text" inputmode="numeric" id="goal" placeholder="Sugerida: ${store.derived.weeklyGoal}" value="${s.weeklyGoal ?? ''}"><small class="muted">Vacío = sugerida a partir de la fecha del examen.</small></div>
    </section>
    <section class="panel stack">
      <h2 style="margin:0">Lectura y apariencia</h2>
      <div class="field"><span class="label">Tema</span>${seg('theme', theme, [['light', 'Hoja de examen'], ['dark', 'Pizarrón']])}</div>
      <div class="field"><span class="label">Tamaño de letra</span>${seg('size', size, [['s', 'A−'], ['m', 'A'], ['l', 'A+'], ['xl', 'A++']])}</div>
      <div class="field"><span class="label">Fuente</span>${seg('font', font, [['normal', 'Atkinson Hyperlegible'], ['dyslexia', 'OpenDyslexic']])}</div>
    </section>
    <section class="panel stack">
      <h2 style="margin:0">Privacidad</h2>
      <label class="switch"><input type="checkbox" id="tel" ${s.telemetry ? 'checked' : ''}><span><b>Telemetría anónima</b><br><small class="muted">Al terminar cada sesión envía qué reactivos respondiste, si acertaste, el tiempo y tu nivel estimado, sin ningún dato personal ni identificador. Sirve para calibrar la dificultad de las preguntas.</small></span></label>
      <h3 style="margin:8px 0 0">Tu progreso</h3>
      <p class="small muted" style="margin:0">No hay cuentas: tu progreso vive en este navegador. Exporta un respaldo para pasarlo a otro dispositivo.</p>
      <div class="row"><button type="button" class="btn btn--ghost" data-export>Exportar progreso</button>
      <label class="btn btn--ghost">Importar progreso<input type="file" accept="application/json,.json" data-import hidden></label></div>
      <p class="small" data-msg role="status"></p>
      <details><summary class="small">Borrar todo mi progreso…</summary><p class="small">Borra tu progreso y tus ajustes de este navegador. No se puede deshacer.</p><button type="button" class="btn btn--ghost" data-reset style="border-color:var(--bad);color:var(--bad)">Borrar todo mi progreso</button></details>
    </section>
    <section class="panel stack">
      <h2 style="margin:0">IA en el navegador</h2>
      <p class="small muted" style="margin:0">Pistas socráticas y búsqueda de temas con modelos que corren en tu dispositivo. Próximamente; la práctica completa funciona sin IA.</p>
    </section>
  </main>`;

  const msg = root.querySelector<HTMLElement>('[data-msg]')!;
  root.querySelector<HTMLSelectElement>('#exam')!.onchange = (e) => store.updateSettings({ examId: (e.target as HTMLSelectElement).value });
  root.querySelector<HTMLInputElement>('#date')!.onchange = (e) => store.updateSettings({ examDate: (e.target as HTMLInputElement).value || null });
  root.querySelector<HTMLInputElement>('#goal')!.onchange = (e) => {
    const n = parseInt((e.target as HTMLInputElement).value, 10);
    void store.updateSettings({ weeklyGoal: Number.isFinite(n) && n > 0 ? n : null });
  };
  root.querySelector<HTMLInputElement>('#tel')!.onchange = (e) => store.updateSettings({ telemetry: (e.target as HTMLInputElement).checked });
  // Asignación (no addEventListener): #app vive toda la app y cada re-render sumaría otro listener.
  root.onclick = async (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!b) return;
    if (b.dataset.theme) {
      setRootAttr('pa-theme', 'data-theme', b.dataset.theme);
      settingsView(root);
    } else if (b.dataset.size) {
      setRootAttr('pa-size', 'data-size', b.dataset.size === 'm' ? null : b.dataset.size);
      settingsView(root);
    } else if (b.dataset.font) {
      setRootAttr('pa-font', 'data-font', b.dataset.font === 'normal' ? null : b.dataset.font);
      settingsView(root);
    } else if (b.hasAttribute('data-export')) {
      const blob = new Blob([await exportJson()], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `progreso-admision-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
      msg.textContent = 'Respaldo descargado.';
    } else if (b.hasAttribute('data-reset')) {
      if (!confirm('¿Borrar todo tu progreso? No se puede deshacer.')) return;
      await resetAll();
      location.hash = '#/';
      location.reload();
    }
  };
  root.querySelector<HTMLInputElement>('[data-import]')!.onchange = async (e) => {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (!f) return;
    if (!confirm('Importar reemplaza tu progreso actual en este navegador. ¿Continuar?')) return;
    try {
      const n = await importJson(await f.text());
      await store.reload();
      msg.textContent = `Listo: ${n} eventos importados.`;
    } catch (err) {
      msg.textContent = (err as Error).message;
    }
  };
}
