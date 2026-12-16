// Service Worker Flugplan CGN: Seite offline bereithalten (Netz zuerst, Cache als Rückfall).
const CACHE = 'flugplan-cgn-v1';
const SHELL = ['./', 'index.html', 'flugplan.css', 'flugplan.js', 'manifest.webmanifest', 'icon.svg'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('flugplan-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((r) => {
    if (r.ok) { const c = r.clone(); const key = u.pathname.endsWith('board.json') ? 'board.json' : e.request; caches.open(CACHE).then((cc) => cc.put(key, c)); }
    return r;
  }).catch(() => caches.match(u.pathname.endsWith('board.json') ? 'board.json' : e.request, { ignoreSearch: true })));
});
