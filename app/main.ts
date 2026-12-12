import 'katex/dist/katex.min.css';
import '@fontsource/atkinson-hyperlegible/400.css';
import '@fontsource/atkinson-hyperlegible/700.css';
import '@fontsource/atkinson-hyperlegible/400-italic.css';
import '@fontsource/source-serif-4/400.css';
import '@fontsource/source-serif-4/600.css';
import '@fontsource/source-serif-4/400-italic.css';
import '@fontsource/ibm-plex-mono/500.css';
import '@fontsource/ibm-plex-mono/700.css';
import '@fontsource/archivo/700.css';
import '@fontsource/archivo/800.css';
import '@fontsource/kalam/400.css';
import '@fontsource/kalam/700.css';
import '@fontsource/opendyslexic/400.css';
import '@fontsource/opendyslexic/700.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/theme.css';
import './styles/quiz.css';
import './styles/app.css';

import { route, start } from './router';
import { store } from './store';
import { homeView } from './views/home';
import { onboardingView } from './views/onboarding';
import { sessionView } from './views/session';
import { topicsView } from './views/topics';
import { summaryView } from './views/summary';
import { settingsView } from './views/settings';
import { progressView } from './views/progress';
import { examView, examResultView } from './views/exam';
import { flushOutbox } from './telemetry';

const app = document.getElementById('app')!;
app.innerHTML = '<div class="loading" role="status">Cargando…</div>';

route('/', homeView);
route('/bienvenida', onboardingView);
route('/sesion', sessionView);
route('/tema', topicsView);
route('/resumen', summaryView);
route('/ajustes', settingsView);
route('/progreso', progressView);
route('/simulacro', examView);
route('/resultado', examResultView);

store
  .init()
  .then(() => {
    start(app, (r) => (!store.settings.onboarded && r.path !== '/bienvenida' ? '/bienvenida' : null));
    void flushOutbox();
  })
  .catch((e) => {
    app.innerHTML = `<main class="shell"><h1>No se pudo iniciar</h1><p>${String((e as Error).message)}</p><p>Revisa tu conexión y recarga la página.</p></main>`;
  });
