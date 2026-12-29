const V = 'sergio-os-v30';
const FILES = ['./', './index.html', './app-update.js', './google-calendar-read.js', './google-calendar-edit.js', './agenda-voice.js', './assistente.js', './emoji.js', './manifest.json', './icon-180.png', './icon-192.png', './icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('sergio-os-') && k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
/* Rede corporativa: proxies e firewalls podem travar, bloquear (403) ou devolver uma página de aviso no lugar do app.
   Só aceita a resposta da rede se for o app de verdade; senão, abre o que já está guardado neste aparelho. */
const withTimeout = (p, ms) => new Promise((ok, no) => { const t = setTimeout(() => no(new Error('timeout')), ms); p.then(r => { clearTimeout(t); ok(r); }, e => { clearTimeout(t); no(e); }); });
const fromCache = (req, html) => caches.match(req, { ignoreSearch: true }).then(r => r || (html ? caches.match('./index.html') : undefined)).then(r => r || Response.error());
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== self.location.origin) return; // só os arquivos do próprio site
  const html = e.request.mode === 'navigate' || /\/(index\.html)?(\?|$)/.test(new URL(e.request.url).pathname + '?');
  const net = html ? fetch(e.request.url, { cache: 'no-store', credentials: 'same-origin' }) : fetch(e.request, { cache: 'no-cache' });
  e.respondWith(withTimeout(net, html ? 6000 : 8000).then(async r => {
    if (!r || !r.ok || (r.type !== 'basic' && r.type !== 'default')) return fromCache(e.request, html);
    if (html) { const txt = await r.clone().text(); if (!txt.includes('id="app"')) return fromCache(e.request, html); } // página de bloqueio do proxy
    const cp = r.clone(); caches.open(V).then(c => c.put(html ? './index.html' : e.request, cp)); return r;
  }).catch(() => fromCache(e.request, html)));
});
