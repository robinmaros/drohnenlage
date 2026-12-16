// Service Worker: hält die App-Dateien offline bereit (Netz zuerst, Cache als Rückfall).
const CACHE = 'drohnenlage-v17';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'manifest.webmanifest', 'icon.svg', 'icon-192.png',
  'vendor/leaflet/leaflet.css', 'vendor/leaflet/leaflet.js', 'vendor/firebase.js', 'config.js',
  'vendor/fonts/oswald-latin-600-normal.woff2', 'vendor/fonts/oswald-latin-700-normal.woff2', 'vendor/fonts/inter-latin-wght-normal.woff2',
  'vendor/fonts/jetbrains-mono-latin-500-normal.woff2', 'vendor/fonts/jetbrains-mono-latin-700-normal.woff2', 'vendor/keepawake.mp4'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  // cache: 'no-cache' = immer beim Server nachfragen (verhindert gemischte alte/neue Dateien nach einem Update)
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => {
    if (r.ok) { const c = r.clone(); caches.open(CACHE).then(cc => cc.put(e.request, c)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
