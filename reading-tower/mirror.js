// 「别人眼中的你」共用部分：题目、答题表单、回复码。index.html（自评、当面填）和 ask.html（对方用链接填）都用它。
window.Mirror = (() => {
  // s 简称  me 自评的说法  ot 别人看到的说法  t 明天可以试的一步  b 对应的书
  const Q = [
    { s: '听完再说', me: '别人讲话时，我会听完才回应', ot: '别人讲话时，会听完才回应', t: '对方说完后先停两秒，用自己的话复述一次，再讲你的看法。', b: '一本书读懂销售心理学' },
    { s: '容得下不同意见', me: '别人敢当面跟我说不同的意见', ot: '我敢当面说出不同的意见', t: '下次讨论先问：“这个想法哪里最可能行不通？”有人开口，先谢谢对方，不要马上解释。', b: '关键对话' },
    { s: '交代清楚', me: '交代事情时，我会讲清楚要什么、什么时候要', ot: '交代事情时，会讲清楚要什么、什么时候要', t: '交代完，请对方用自己的话说一遍要做什么、什么时候交。', b: '格鲁夫给经理人的第一课' },
    { s: '对事不对人', me: '指出错误时，我只说事情，不批评人', ot: '指出错误时，只说事情，不批评人', t: '只说看到的事实和影响，把“你总是”三个字拿掉。', b: '非暴力沟通' },
    { s: '说出肯定', me: '别人做得好，我会说出具体好在哪里', ot: '别人做得好，会说出具体好在哪里', t: '明天挑一个人，说出一件具体做得好的事，还有它帮到了谁。', b: '奇葩心理学' },
    { s: '稳住情绪', me: '生气或着急时，我说的话别人仍然听得进去', ot: '生气或着急时，说的话仍然让人听得进去', t: '火气上来时先说：“我想一下，十分钟后回你。”', b: '哈佛大学危机管理课' },
    { s: '承认错误', me: '判断错了，我会承认并改过来', ot: '判断错了，会承认并改过来', t: '这星期当着大家说一次：“这件事是我判断错了，我会这样改。”', b: '原则' },
    { s: '先问想法', me: '做决定前，我会先问别人的想法', ot: '做决定前，会先问别人的想法', t: '先问“你会怎么做？”，听完再说你的决定。', b: '奇葩心理学' }
  ];
  const L = ['几乎不会', '很少', '有时', '经常', '几乎总是'];
  // 回复码：把答案和随机编号打乱成 10 个字符。只是让人不能一眼看出答案，不是加密
  const N = Q.length, V = 5n ** BigInt(N) * BigInt(N + 1), M = V * 65536n, A = 123456789011n;
  const inv = (() => { let [a, b, x, y] = [A % M, M, 1n, 0n]; while (b) { const q = a / b; [a, b] = [b, a - q * b]; [x, y] = [y, x - q * y]; } return ((x % M) + M) % M; })();
  const hash = s => { let h = 7n; for (const c of s) h = (h * 131n + BigInt(c.charCodeAt(0))) % 1000000007n; return h; };
  const enc = (rid, a, p, id = Math.random() * 65536 | 0) => {
    let v = BigInt(p); for (const x of a) v = v * 5n + BigInt(x - 1);
    const n = BigInt(id) * V + v, h = hash(rid), c = ((n * A + h * 991n) % M).toString(36).padStart(8, '0') + ((n + h) % 1291n).toString(36).padStart(2, '0');
    return ('YD-' + c.slice(0, 5) + '-' + c.slice(5)).toUpperCase();
  };
  const dec = (rid, s) => {
    let c = 0n; for (const x of s.slice(0, 8).toLowerCase()) c = c * 36n + BigInt(parseInt(x, 36)); const h = hash(rid);
    if (c >= M) return null; const n = (((c - h * 991n) % M + M) % M) * inv % M;
    if (((n + h) % 1291n).toString(36).padStart(2, '0') !== s.slice(8).toLowerCase()) return null;
    let v = n % V; const a = []; for (let i = 0; i < N; i++) { a.unshift(Number(v % 5n) + 1); v /= 5n; } return { id: Number(n / V), a, p: Number(v) };
  };
  // 一段文字里可以有好几个码
  const read = (rid, text) => [...String(text).matchAll(/YD[-\s]?([0-9A-Z]{5})[-\s]?([0-9A-Z]{5})(?![0-9A-Z])/gi)].map(m => dec(rid, m[1] + m[2]));
  // 一题一屏的表单；done(答案, 最想看到改变的那一项)。自评没有最后一问
  function form(el, self, done) {
    const a = []; let i = 0;
    const btn = (t, f, on) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'mio'; b.textContent = t; if (on) b.setAttribute('aria-pressed', 'true'); b.onclick = f; return b; };
    const draw = () => {
      el.innerHTML = ''; const last = i === N, h = document.createElement('h3'), s = document.createElement('small');
      s.textContent = `第 ${i + 1} 题，共 ${self ? N : N + 1} 题`; h.tabIndex = -1;
      h.textContent = last ? '哪一项如果做得更好，对你帮助最大？' : (self ? '' : '请你填的这个人，') + (self ? Q[i].me : Q[i].ot.startsWith('我') ? '会让' + Q[i].ot : Q[i].ot) + (self ? '。' : '吗？');
      el.append(s, h);
      if (last) { Q.forEach((q, k) => el.append(btn(q.s, () => done(a, k)))); el.append(btn('没有特别的', () => done(a, N))); }
      else L.forEach((t, k) => el.append(btn(t, () => { a[i] = k + 1; if (++i === N && self) done(a); else draw(); }, a[i] === k + 1)));
      if (i) { const b = btn('上一题', () => { i--; draw(); }); b.className = 'mib'; el.append(b); }
      if (i || a.length) h.focus({ preventScroll: true });
    };
    draw();
  }
  return { Q, L, N, enc, read, form, url: 'https://johnhong073127.github.io/police-budget/reading-tower/ask.html#' };
})();
