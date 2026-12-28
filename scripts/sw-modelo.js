// Guarda as telas do aplicativo para abrir sem internet. Dados pessoais não passam por aqui.
const CACHE = 'dt-__VERSAO__';
const ARQUIVOS = __ARQUIVOS__;
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARQUIVOS)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys()
  .then((ks) => Promise.all(ks.filter((k) => k.startsWith('dt-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).catch(async () => (await caches.match(u.pathname, { ignoreSearch: true })) || caches.match('/')));
  } else {
    e.respondWith(caches.match(e.request, { ignoreSearch: u.pathname.endsWith('.txt') }).then((r) => r || fetch(e.request)));
  }
});
