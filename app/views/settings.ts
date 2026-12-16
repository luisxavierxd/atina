// Ajustes: examen, tema, tamaño de letra, fuente para dislexia, exportar/importar,
// telemetría, IA local (próximamente).
import { store } from '../store';
import { exportJson, importJson, resetAll } from '../db';
import { esc } from '../md';
import { ICON, topbar } from '../ui';
import { CONSENT_VERSION, deleteSent, sentPackets, telemetryConfigured } from '../telemetry';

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
      <label class="switch"><input type="checkbox" id="tel" ${s.telemetry && s.telemetryConsent === CONSENT_VERSION ? 'checked' : ''}><span><b>Telemetría anónima</b><br><small class="muted">Al terminar cada sesión envía qué reactivos respondiste, si acertaste, el tiempo y tu nivel estimado, sin ningún dato personal. Sirve para calibrar la dificultad de las preguntas. Al activarla confirmas: Tengo 18 años o más, o mi madre, padre o tutor está de acuerdo. Leí el <a href="#/privacidad">aviso de privacidad</a>.</small></span></label>
      <div class="stack" data-sent hidden>
        <h3 style="margin:8px 0 0">Tus datos enviados</h3>
        <p class="small muted" style="margin:0" data-sent-count></p>
        <div class="row"><button type="button" class="btn btn--ghost" data-sent-dl>Descargar lo que envié</button><button type="button" class="btn btn--ghost" data-sent-del>Borrar del servidor lo que envié</button></div>
      </div>
      <p class="small" style="margin:0"><a href="#/privacidad">Aviso de privacidad y tus derechos ARCO</a></p>
      <h3 style="margin:8px 0 0">Tu progreso</h3>
      <p class="small muted" style="margin:0">No hay cuentas: tu progreso vive en este navegador. Exporta un respaldo para pasarlo a otro dispositivo.</p>
      <div class="row"><button type="button" class="btn btn--ghost" data-export>Exportar progreso</button>
      <label class="btn btn--ghost">Importar progreso<input type="file" accept="application/json,.json" data-import hidden></label></div>
      <p class="small" data-msg role="status"></p>
      <div class="danger-zone stack">
        <h3>Borrar todo</h3>
        <p class="small">Borra tu progreso y tus ajustes de este navegador. Te pediremos confirmación; no se puede deshacer.</p>
        <div><button type="button" class="btn btn--danger" data-reset>${ICON.trash}Borrar todo mi progreso</button></div>
      </div>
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
  root.querySelector<HTMLInputElement>('#tel')!.onchange = (e) => {
    const on = (e.target as HTMLInputElement).checked;
    void store.updateSettings({ telemetry: on, telemetryConsent: on ? CONSENT_VERSION : null });
  };
  // Derechos de acceso y cancelación sobre lo enviado desde este navegador.
  const sentBox = root.querySelector<HTMLElement>('[data-sent]')!;
  const refreshSent = async () => {
    const sent = await sentPackets();
    sentBox.hidden = !telemetryConfigured() && sent.length === 0;
    root.querySelector<HTMLElement>('[data-sent-count]')!.textContent = sent.length
      ? `Desde este navegador se han enviado ${sent.length} ${sent.length === 1 ? 'sesión' : 'sesiones'}. Puedes descargarlas tal cual o pedir que se borren.`
      : 'Desde este navegador no se ha enviado nada.';
    root.querySelector<HTMLButtonElement>('[data-sent-dl]')!.disabled = sent.length === 0;
    root.querySelector<HTMLButtonElement>('[data-sent-del]')!.disabled = sent.length === 0;
  };
  void refreshSent();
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
    } else if (b.hasAttribute('data-sent-dl')) {
      const sent = await sentPackets();
      const blob = new Blob([JSON.stringify(sent.map((p) => ({ enviado: new Date(p.sentAt).toISOString().slice(0, 10), paquete: JSON.parse(p.body) })), null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `datos-enviados-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
      msg.textContent = 'Descargaste una copia de lo que se envió.';
    } else if (b.hasAttribute('data-sent-del')) {
      if (!confirm('¿Borrar del servidor todas las sesiones que se enviaron desde este navegador?')) return;
      b.disabled = true;
      const failed = await deleteSent();
      msg.textContent = failed ? `No se pudieron borrar ${failed}; revisa tu conexión e inténtalo de nuevo.` : 'Listo: se borraron del servidor.';
      await refreshSent();
    } else if (b.hasAttribute('data-reset')) {
      const sent = (await sentPackets()).length;
      if (!confirm(sent ? `¿Borrar todo tu progreso? También se pedirá borrar del servidor las ${sent} sesiones enviadas. No se puede deshacer.` : '¿Borrar todo tu progreso? No se puede deshacer.')) return;
      // Primero el servidor: después de borrar el navegador ya no habría forma de saber qué sesiones eran tuyas.
      if (sent && (await deleteSent())) {
        if (!confirm('Algunas sesiones no se pudieron borrar del servidor (¿sin conexión?). Si continúas, ya no se podrán borrar después. ¿Continuar de todos modos?')) return;
      }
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
