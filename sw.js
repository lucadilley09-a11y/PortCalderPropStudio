// Offline support: the whole app is cached on first visit. Bump VERSION when files change.
const VERSION = 'pcps-v4.0.0';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'css/style.css',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png',
  'js/engine/core.js', 'js/engine/math.js', 'js/engine/geometry.js', 'js/engine/gl.js', 'js/engine/shaders.js', 'js/engine/scene.js',
  'js/engine/renderer.js', 'js/engine/input.js', 'js/engine/engine.js',
  'js/app/util.js', 'js/app/shapes.js', 'js/app/textures.js', 'js/app/materials.js', 'js/app/doc.js', 'js/app/queue-seed.js',
  'js/app/templates.js', 'js/app/cleanup.js', 'js/app/glb.js', 'js/app/thumbs.js', 'js/app/view.js', 'js/app/editor.js', 'js/app/main.js',
  'queue/fission-factory.json',
];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  // Request lists: try the network first so new requests arrive; app files: cache first, refresh in the background.
  if (req.url.includes('/queue/')) { e.respondWith(fetch(req).then((r) => { const c = r.clone(); caches.open(VERSION).then((x) => x.put(req, c)); return r; }).catch(() => caches.match(req))); return; }
  // Everything else: network first (so updates show up at once), cached copy when offline.
  e.respondWith(fetch(req).then((r) => { if (r.ok) { const c = r.clone(); caches.open(VERSION).then((x) => x.put(req, c)); } return r; })
    .catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || caches.match('index.html'))));
});
