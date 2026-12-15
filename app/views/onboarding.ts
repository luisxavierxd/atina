// Onboarding en 3 pasos saltables: examen y fecha → diagnóstico (opcional) → telemetría.
import { store } from '../store';
import { go } from '../router';
import { esc } from '../md';
import { ICON } from '../ui';
import { APP } from '../brand';
import { CONSENT_VERSION } from '../telemetry';

export function onboardingView(root: HTMLElement) {
  let step = 0;
  let examId = store.settings.examId;
  let date = store.settings.examDate ?? '';
  let telemetry = store.settings.telemetry;
  // Elección del paso 2: se aplica al terminar el paso 3 (telemetría).
  let wantDiagnostic = false;

  const finish = async (diagnostic: boolean) => {
    await store.updateSettings({ examId, examDate: date || null, telemetry, telemetryConsent: telemetry ? CONSENT_VERSION : null, onboarded: true });
    go(diagnostic ? '#/sesion?modo=diagnostico' : '#/');
  };

  const draw = () => {
    const exams = store.content.bank.exams;
    const nav =
      step === 0
        ? `<button type="button" class="btn btn--ghost" data-skip>Saltar todo</button><button type="button" class="btn btn--primary" data-next>Siguiente</button>`
        : step === 1
          ? `<button type="button" class="btn btn--ghost" data-back>Atrás</button>`
          : `<button type="button" class="btn btn--ghost" data-back>Atrás</button><button type="button" class="btn btn--primary" data-finish="${wantDiagnostic ? 'diag' : 'home'}">${wantDiagnostic ? 'Empezar diagnóstico' : 'Ir al inicio'}</button>`;
    root.innerHTML = `<main id="contenido" class="shell stack onboard">
      <div class="row onboard__brand">${ICON.logo}<b>${esc(APP.name)}</b></div>
      <div class="steps" role="img" aria-label="Paso ${step + 1} de 3">${[0, 1, 2].map((i) => `<span class="${i <= step ? 'is-on' : ''}"></span>`).join('')}</div>
      ${
        step === 0
          ? `<h1 tabindex="-1">¿Para qué examen te preparas?</h1>
        <div class="field"><label for="exam">Examen</label><select id="exam">${exams.map((e) => `<option value="${e.id}" ${e.id === examId ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</select>
        <small class="muted">Por ahora: Lectura y Redacción + Matemáticas (Inglés es un examen aparte).</small></div>
        <div class="field"><label for="date">Fecha del examen <span class="muted">(opcional)</span></label><input type="date" id="date" value="${esc(date)}">
        <small class="muted">Con la fecha armamos tu meta semanal y la cuenta regresiva.</small></div>`
          : step === 1
            ? `<h1 tabindex="-1">¿Quieres empezar con un diagnóstico?</h1>
        <p class="lead">Son unos 20 minutos con preguntas de todas las habilidades, sin retroalimentación. Sirven para estimar tu nivel y tu puntaje desde el primer día.</p>
        <p class="muted">Si prefieres, sáltalo: el sistema también aprende de tus sesiones diarias y puedes hacerlo después desde el inicio.</p>
        <div class="stack onboard__choice">
          <button type="button" class="btn btn--primary btn--block" data-diag="1">Sí, hacer el diagnóstico</button>
          <button type="button" class="btn btn--ghost btn--block" data-diag="0">Saltar diagnóstico por ahora</button>
        </div>`
            : `<h1 tabindex="-1">Ayúdanos a calibrar las preguntas</h1>
        <p>Si lo activas, al terminar cada sesión se envía un paquete <b>anónimo</b>: qué reactivos respondiste, si acertaste, cuánto tardaste y tu nivel estimado. Sirve para ajustar la dificultad de cada pregunta.</p>
        <ul class="small"><li>Sin nombre, correo, cuenta ni identificador de tu dispositivo.</li><li>Sólo la fecha, nunca la hora. Nada de lo que escribes sale del navegador.</li><li>Puedes cambiarlo cuando quieras en Ajustes; la práctica funciona igual sin esto.</li></ul>
        <label class="switch"><input type="checkbox" id="tel" ${telemetry ? 'checked' : ''}><span><b>Enviar telemetría anónima</b><br><small class="muted">Desactivado por defecto. Tengo 18 años o más, o mi madre, padre o tutor está de acuerdo. Leí el <a href="#/privacidad">aviso de privacidad</a>.</small></span></label>`
      }
      <div class="row onboard__nav">${nav}</div>
    </main>`;
    root.querySelector<HTMLSelectElement>('#exam')?.addEventListener('change', (e) => (examId = (e.target as HTMLSelectElement).value));
    root.querySelector<HTMLInputElement>('#date')?.addEventListener('change', (e) => (date = (e.target as HTMLInputElement).value));
    root.querySelector<HTMLInputElement>('#tel')?.addEventListener('change', (e) => (telemetry = (e.target as HTMLInputElement).checked));
    root.querySelector('[data-next]')?.addEventListener('click', () => { step++; draw(); });
    root.querySelector('[data-back]')?.addEventListener('click', () => { step--; draw(); });
    root.querySelectorAll<HTMLElement>('[data-diag]').forEach((b) =>
      b.addEventListener('click', () => {
        wantDiagnostic = b.dataset.diag === '1';
        step = 2;
        draw();
      }),
    );
    root.querySelector('[data-skip]')?.addEventListener('click', () => void finish(false));
    root.querySelectorAll<HTMLElement>('[data-finish]').forEach((b) => b.addEventListener('click', () => void finish(b.dataset.finish === 'diag')));
    root.querySelector<HTMLElement>('h1')?.focus();
  };
  draw();
}
