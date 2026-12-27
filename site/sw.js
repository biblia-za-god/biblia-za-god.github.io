// Оболочка приложения офлайн. Тексты книг кэширует js/offline.js — их версия меняется отдельно.
// __VERSION__ подставляется при публикации (см. .github/workflows/pages.yml).
const CACHE = 'shell-__VERSION__';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/archive.js', 'js/audio.js', 'js/backup.js', 'js/offline.js', 'js/plan.js', 'js/speech.js', 'js/store.js', 'data/index.js', 'data/news.js', 'data/online.js', 'data/times.json',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png', 'icons/parchment.jpg',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))));
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('shell-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('message', e => { if (e.data === 'update') self.skipWaiting(); });

self.addEventListener('fetch', e => {
  const { request } = e;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  if (new URL(request.url).pathname.startsWith('/kamin/')) return; // отдельная страница, не часть приложения
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(request.mode === 'navigate' ? './' : request);
    return hit || fetch(request);
  })());
});
