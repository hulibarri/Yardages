const CACHE = 'greens-1.9.8';
const FILES = ['./', 'index.html', 'style.css', 'app.js', '../apple-touch-icon.png',
  'data/index.json', 'data/no1.json', 'data/no2.json', 'data/no3.json', 'data/no4.json', 'data/no5.json',
  'data/no6.json', 'data/no7.json', 'data/no8.json', 'data/no10.json', 'data/cradle.json', 'data/practice.json'];
async function fill() {
  const c = await caches.open(CACHE);
  await Promise.all(FILES.map(async f => { if (!(await c.match(f))) { try { const r = await fetch(f, { cache: 'reload' }); if (r.ok) await c.put(f, r); } catch (e) {} } }));
}
self.addEventListener('install', e => { e.waitUntil(fill().then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('greens-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('message', e => { if (e.data === 'precache') e.waitUntil(fill()); });
// Course data: cache first (instant on the course, even with weak signal).
// App files: network first with a 3-second limit, then the cached copy.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const isData = new URL(e.request.url).pathname.includes('/data/');
  const save = res => { if (res.ok) { const cp = res.clone(); caches.open(CACHE).then(c => c.put(e.request, cp)); } return res; };
  if (isData) {
    e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request).then(save)));
    return;
  }
  e.respondWith(new Promise(resolve => {
    let done = false;
    const fallback = () => caches.match(e.request, { ignoreSearch: true }).then(r => { if (!done && r) { done = true; resolve(r); } return r; });
    const t = setTimeout(fallback, 3000);
    fetch(e.request).then(res => { clearTimeout(t); if (!done) { done = true; resolve(save(res)); } })
      .catch(() => { clearTimeout(t); fallback().then(r => { if (!done) { done = true; resolve(r || Response.error()); } }); });
  }));
});
