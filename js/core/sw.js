// Service worker: app-shell precache + runtime caching of Babylon.js.
// Bump VERSION whenever any shell file changes so clients refresh their cache.
const VERSION = 'v2';
const SHELL = `animeforge-shell-${VERSION}`;
const RUNTIME = `animeforge-runtime-${VERSION}`;

const SHELL_FILES = [
  './', './index.html', './manifest.webmanifest', './css/app.css',
  './js/main.js',
  './js/core/db.js', './js/core/store.js', './js/core/schema.js', './js/core/device.js', './js/core/assets.js',
  './js/engine/viewport.js',
  './js/ui/dom.js',
  './js/views/dashboard.js', './js/views/create.js', './js/views/claude.js', './js/views/studios.js',
  './js/views/settings.js', './js/views/viewport-panel.js',
  './schema/production-plan.schema.json',
  './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => ![SHELL, RUNTIME].includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

const isBabylon = (url) => url.hostname === 'cdn.babylonjs.com' || /\/vendor\/.*\.js$/.test(url.pathname);

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Babylon (CDN or vendored): cache-first — it is large and versioned by URL.
  if (isBabylon(url)) {
    e.respondWith(caches.open(RUNTIME).then(async (cache) => {
      const hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok || res.type === 'opaque') cache.put(req, res.clone());
      return res;
    }));
    return;
  }

  if (url.origin !== location.origin) return;

  // Same-origin: network-first for navigations (fresh updates), cache fallback offline;
  // stale-while-revalidate for everything else.
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).catch(() => caches.match('./index.html')));
    return;
  }
  e.respondWith(caches.open(SHELL).then(async (cache) => {
    const hit = await cache.match(req);
    const net = fetch(req).then((res) => { if (res.ok) cache.put(req, res.clone()); return res; }).catch(() => hit);
    return hit || net;
  }));
});
