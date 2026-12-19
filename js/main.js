// App shell: hash router, bottom navigation, autosave indicator, service worker.
import { h, clear } from './ui/dom.js';
import { ensureCurrentProject, flushSave, onSaveState } from './core/store.js';
import * as dashboard from './views/dashboard.js';
import * as create from './views/create.js';
import * as claude from './views/claude.js';
import * as settings from './views/settings.js';
import { characters, environments, pendingView } from './views/studios.js';

const ROUTES = [
  { id: 'dashboard', label: 'Dashboard', icon: '▦', main: true, view: dashboard.render },
  { id: 'create', label: 'Create Anime', icon: '✦', main: true, view: create.render },
  { id: 'claude', label: 'Claude Assistant', icon: '✧', main: true, view: claude.render },
  { id: 'characters', label: 'Character Studio', icon: '☺', main: true, view: characters },
  { id: 'rendering', label: 'Rendering Studio', icon: '▶', main: true, view: pendingView('rendering') },
  { id: 'story', label: 'Story Generator', view: pendingView('story') },
  { id: 'environments', label: 'Environment Studio', view: environments },
  { id: 'storyboard', label: 'Storyboard Studio', view: pendingView('storyboard') },
  { id: 'animation', label: 'Animation Studio', view: pendingView('animation') },
  { id: 'audio', label: 'Audio Studio', view: pendingView('audio') },
  { id: 'editor', label: 'Episode Editor', view: pendingView('editor') },
  { id: 'assets', label: 'Asset Library', view: pendingView('assets') },
  { id: 'export', label: 'Export Center', view: pendingView('export') },
  { id: 'settings', label: 'Settings', view: settings.render },
];

const viewEl = document.getElementById('view');
const titleEl = document.getElementById('title');
const saveEl = document.getElementById('savestate');
const navEl = document.getElementById('nav');
const moreEl = document.getElementById('more');

let cleanup = null;
let renderToken = 0;

const routeFromHash = () => {
  const id = location.hash.replace(/^#\//, '') || 'dashboard';
  return ROUTES.find((r) => r.id === id) || ROUTES[0];
};

async function show() {
  const token = ++renderToken;
  const route = routeFromHash();
  await flushSave(); // never navigate away from unsaved edits
  if (cleanup) { try { cleanup(); } catch (e) { console.error(e); } cleanup = null; }
  titleEl.textContent = route.label;
  buildNav(route);
  moreEl.hidden = true;
  clear(viewEl);
  try {
    const project = await ensureCurrentProject();
    if (token !== renderToken) return; // a newer navigation started meanwhile
    const ctx = { project, refresh: show };
    const res = await route.view(viewEl, ctx);
    if (typeof res === 'function') cleanup = res;
    window.scrollTo(0, 0);
  } catch (e) {
    console.error(e);
    viewEl.append(h('div', { class: 'card' }, h('h3', { text: 'Something went wrong' }), h('pre', { class: 'mono small', text: String(e && e.stack || e) })));
  }
}

function buildNav(active) {
  clear(navEl);
  for (const r of ROUTES.filter((x) => x.main)) {
    navEl.append(h('a', { href: '#/' + r.id, class: 'navbtn' + (r.id === active.id ? ' active' : '') },
      h('span', { class: 'ic', text: r.icon }), h('span', { text: r.label.replace(' Studio', '').replace(' Anime', '').replace(' Assistant', '') })));
  }
  navEl.append(h('button', { class: 'navbtn' + (!active.main ? ' active' : ''), onclick: () => { moreEl.hidden = !moreEl.hidden; } },
    h('span', { class: 'ic', text: '☰' }), h('span', { text: 'More' })));
  clear(moreEl);
  for (const r of ROUTES.filter((x) => !x.main)) {
    moreEl.append(h('a', { href: '#/' + r.id, class: 'morelink' + (r.id === active.id ? ' active' : ''), text: r.label }));
  }
}

onSaveState((state) => {
  saveEl.textContent = state === 'dirty' ? 'Saving…' : state === 'saved' ? 'Saved' : 'Save failed';
  saveEl.className = state.startsWith('error') ? 'bad' : '';
  if (state.startsWith('error')) saveEl.title = state;
});

window.addEventListener('hashchange', show);
show();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('Service worker registration failed', e));
  });
}
