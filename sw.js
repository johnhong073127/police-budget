// 离线缓存：App 外壳和图片缓存在设备上，没网也能打开；汇率、文字识别引擎走网络。
const V = 'pcs-v2';
const SHELL = ['./', 'index.html', 'manifest.webmanifest',
  'img/cell.jpg', 'img/office.jpg',
  'img/p_sgd.png', 'img/p_sgd_big.png', 'img/p_myr.png', 'img/p_myr_big.png',
  'img/o_insp.png', 'img/o_inv.png', 'img/o_acct.png', 'img/o_expc.png', 'img/o_depc.png', 'img/o_vault.png',
  'icons/icon-96.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  // 页面：先网络（拿到最新版），失败用缓存；图片：先缓存
  if (e.request.mode === 'navigate' || u.pathname.endsWith('.html')) {
    e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(V).then(x => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request).then(r => r || caches.match('index.html'))));
  } else {
    e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(res => { const c = res.clone(); caches.open(V).then(x => x.put(e.request, c)); return res; })));
  }
});
