// 离线缓存：App 外壳和图片缓存在设备上，没网也能打开；汇率、文字识别引擎走网络。
const V = 'pcs-v8';
const SHELL = ['./', 'index.html', 'scene3d.js', 'manifest.webmanifest',
  'img/cell.jpg', 'img/office.jpg',
  'img/p_sgd.png', 'img/p_sgd_big.png', 'img/p_myr.png', 'img/p_myr_big.png',
  'img/o_insp.png', 'img/o_inv.png', 'img/o_acct.png', 'img/o_expc.png', 'img/o_depc.png', 'img/o_vault.png', 'img/w_pr_sgd.png', 'img/w_pr_myr.png', 'img/w_cop.png', 'img/c1.png', 'img/c2.png', 'img/c3.png', 'img/c4.png', 'img/c5.png', 'img/c6.png', 'img/c7.png', 'img/c8.png',
  'icons/icon-96.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V && k !== 'pcs-state').map(k => caches.delete(k)))).then(() => self.clients.claim())); });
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

// 后台提醒（Android 上已安装的 App 支持）：读出上次打开 App 时存下的预算状况，推送到通知栏
self.addEventListener('periodicsync', e => {
  if (e.tag !== 'pcs-daily') return;
  e.waitUntil(caches.open('pcs-state').then(c => c.match('state.json')).then(r => r && r.json()).then(st => {
    if (!st || !st.on) return;
    const d = new Date(), td = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const gap = st.lastLog ? Math.floor((Date.now() - st.lastLog) / 864e5) : 0;
    const ask = st.noSpend === td ? '' : gap >= 2 ? `\n📝 你已经 ${gap} 天没记账了，今天的开销记了吗？` : '\n📝 今天的开销记了吗？截图丢给我就好。';
    const body = (st.warn ? '⚠ ' + st.warn + '\n' : '') + st.brief.replace(/ ?(⚠ 你已经|今天的开销记了吗|今天零开销).*$/, '') + (st.pend ? `\n⛓ 还有 ${st.pend} 名犯人等你批准。` : '') + ask;
    return self.registration.showNotification('小小派出所 · 金库守卫报告', { body, tag: 'daily', icon: 'icons/icon-192.png', badge: 'icons/icon-96.png' });
  }).catch(() => {}));
});
// 点通知 → 打开 App
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => { for (const c of cs) if ('focus' in c) return c.focus(); return self.clients.openWindow('./'); }));
});
