import { APP } from './brand';
// Enrutador por hash (sitio estático sin servidor).
export interface Route { path: string; params: URLSearchParams }
export type View = (root: HTMLElement, route: Route) => void | (() => void) | Promise<void | (() => void)>;

const routes = new Map<string, View>();
let cleanup: (() => void) | void;

export const route = (path: string, view: View) => routes.set(path, view);

export function current(): Route {
  const raw = location.hash.replace(/^#/, '') || '/';
  const [path, query = ''] = raw.split('?');
  return { path, params: new URLSearchParams(query) };
}

export const go = (hash: string) => {
  if (location.hash === hash) render();
  else location.hash = hash;
};

let root: HTMLElement;
let guard: ((r: Route) => string | null) | null = null;
let leaveGuard: { hash: string; ask: () => boolean } | null = null;
let restoring = false;

/** Mientras esté activo, salir de la vista pide confirmación (p. ej. a media prueba). */
export function setLeaveGuard(ask: (() => boolean) | null) {
  leaveGuard = ask ? { hash: location.hash, ask } : null;
}

async function render() {
  if (restoring) {
    restoring = false;
    return;
  }
  if (leaveGuard && location.hash !== leaveGuard.hash) {
    if (!leaveGuard.ask()) {
      restoring = true;
      location.hash = leaveGuard.hash;
      return;
    }
    leaveGuard = null;
  }
  const r = current();
  const redirect = guard?.(r);
  if (redirect && redirect !== r.path) {
    location.replace('#' + redirect);
    return;
  }
  const view = routes.get(r.path) ?? routes.get('/')!;
  if (typeof cleanup === 'function') cleanup();
  cleanup = undefined;
  root.innerHTML = '';
  window.scrollTo(0, 0);
  cleanup = await view(root, r);
  const h1 = root.querySelector('h1');
  if (h1) document.title = `${h1.textContent} · ${APP.name}`;
  (root.querySelector('[autofocus]') as HTMLElement | null)?.focus();
}

export function start(el: HTMLElement, g: (r: Route) => string | null) {
  root = el;
  guard = g;
  window.addEventListener('hashchange', render);
  render();
}
