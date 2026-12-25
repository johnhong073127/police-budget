// 先网络后缓存：有网拿最新版，没网也能打开。只管理自己名下的缓存。
const V = 'ydt-v15';
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(['./', 'icon.png', 'pdfjs/pdf.min.mjs', 'pdfjs/pdf.worker.min.mjs', 'quiz.json', 'mirror.js', 'big5.js', 'sync.js', 'ask.html', 'notes.json', 'art/tower.jpg', 'art/desk.jpg', ...Array.from({ length: 9 }, (_, i) => [`art/g${i + 1}.jpg`, `art/r${i + 1}.jpg`]).flat()])).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('ydt-') && x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  const font = /^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname);
  if (e.request.method !== 'GET' || !(font || u.origin === location.origin) || u.pathname.endsWith('.apk')) return;
  const save = r => { if (r.ok || r.type === 'opaque') { const c = r.clone(); caches.open(V).then(x => x.put(e.request, c)); } return r; };
  e.respondWith(font ? caches.match(e.request).then(r => r || fetch(e.request).then(save))
    : fetch(e.request).then(save).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || Response.error())));
});
