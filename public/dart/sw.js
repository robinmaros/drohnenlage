// Offline-Fähigkeit: Netz zuerst, sonst Zwischenspeicher.
const CACHE = 'dart-v4';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'board.js', 'engine.js', 'coach.js', 'store.js', 'camera.js', 'vision.js', 'track.js', 'vision-worker.js', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'fonts/oswald-latin-600-normal.woff2', 'fonts/inter-latin-wght-normal.woff2'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('dart-') && n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(k => k.put(e.request, c)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
