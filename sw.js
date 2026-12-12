// 离线缓存：App 外壳和图片缓存在设备上，没网也能打开；汇率、文字识别引擎走网络。
const V = 'pcs-v5';
const SHELL = ['./', 'index.html', 'scene3d.js', 'manifest.webmanifest',
  'img/cell.jpg', 'img/office.jpg',
  'img/p_sgd.png', 'img/p_sgd_big.png', 'img/p_myr.png', 'img/p_myr_big.png',
  'img/o_insp.png', 'img/o_inv.png', 'img/o_acct.png', 'img/o_expc.png', 'img/o_depc.png', 'img/o_vault.png', 'img/w_pr_sgd.png', 'img/w_pr_myr.png', 'img/w_cop.png',
  'icons/icon-96.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  // 3D 引擎和人物模型（jsDelivr CDN）：先用缓存，没网也能显示 3D 警局
  if (u.hostname === 'cdn.jsdelivr.net' && /three|Soldier/.test(u.pathname)) {
    e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(res => { if (res.ok) { const c = res.clone(); caches.open(V).then(x => x.put(e.request, c)); } return res; })));
    return;
  }
  if (u.origin !== location.origin) return;
  // 页面：先网络（拿到最新版），失败用缓存；图片：先缓存
  if (e.request.mode === 'navigate' || /\.(html|js)$/.test(u.pathname)) {
    e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(V).then(x => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request).then(r => r || caches.match('index.html'))));
  } else {
    e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(res => { const c = res.clone(); caches.open(V).then(x => x.put(e.request, c)); return res; })));
  }
});
