const V = 'sergio-os-v28';
const FILES = ['./', './index.html', './app-update.js', './google-calendar-read.js', './google-calendar-edit.js', './agenda-voice.js', './assistente.js', './manifest.json', './icon-180.png', './icon-192.png', './icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('sergio-os-') && k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== self.location.origin) return; // só os arquivos do próprio site
  const html = e.request.mode === 'navigate' || /\/(index\.html)?(\?|$)/.test(new URL(e.request.url).pathname + '?');
  e.respondWith((html ? fetch(e.request.url, { cache: 'no-store', credentials: 'same-origin' }) : fetch(e.request, { cache: 'no-cache' })).then(r => { const cp = r.clone(); caches.open(V).then(c => c.put(e.request, cp)); return r; }).catch(() => caches.match(e.request).then(r => r || caches.match('./index.html'))));
});
