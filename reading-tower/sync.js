// 手机和电脑同步：记录先在本机用同步密码加密（AES-GCM），再存进用户自己 GitHub 账号的私密 Gist。
// GitHub 和拿到链接的人都只看得到密文。这里只负责加密和收发，合并规则在 index.html。
window.Cloud = (() => {
  const API = 'https://api.github.com', FILE = 'yedu-sync.json', E = new TextEncoder(), IT = 310000;
  const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
  const un = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const fail = (code, msg) => Object.assign(new Error(msg), { code });
  const keys = new Map();
  const key = (pw, salt) => { const k = pw + '|' + b64(salt); if (!keys.has(k)) keys.set(k, crypto.subtle.importKey('raw', E.encode(pw), 'PBKDF2', false, ['deriveKey']).then(m => crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: IT }, m, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']))); return keys.get(k); };
  const seal = async (pw, data, salt = crypto.getRandomValues(new Uint8Array(16))) => {
    const iv = crypto.getRandomValues(new Uint8Array(12)), d = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(pw, salt), E.encode(JSON.stringify(data)));
    return JSON.stringify({ v: 1, s: b64(salt), i: b64(iv), d: b64(new Uint8Array(d)) });
  };
  const open = async (pw, text) => {
    let o; try { o = JSON.parse(text); if (o.v !== 1) throw 0; } catch { throw fail('data', '云端的内容读不懂。'); }
    const salt = un(o.s);
    try { return { salt, data: JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: un(o.i) }, await key(pw, salt), un(o.d)))) }; }
    catch { throw fail('pw', '同步密码不对。两台设备要用同一个密码。'); }
  };
  async function call(tok, path, method = 'GET', body) {
    let r;
    try { r = await fetch(API + path, { method, cache: 'no-store', referrerPolicy: 'no-referrer', headers: { Authorization: 'Bearer ' + tok, Accept: 'application/vnd.github+json' }, ...(body ? { body: JSON.stringify(body) } : {}) }); }
    catch { throw fail('net', '现在连不上网络，连上后会自动再试。'); }
    if (r.status === 401) throw fail('tok', '钥匙失效或过期了，请重新建一把。');
    if (r.status === 403 || r.status === 429) throw fail('busy', 'GitHub 暂时拒绝了，稍后会自动再试。');
    if (!r.ok) throw fail(r.status === 404 ? 'none' : 'http', `GitHub 出错（${r.status}），稍后会自动再试。`);
    return r;
  }
  // 钥匙只能有 gist 权限，多了少了都不收
  async function check(tok) {
    const s = ((await call(tok, '/user')).headers.get('x-oauth-scopes') || '').split(',').map(x => x.trim()).filter(Boolean);
    if (!s.includes('gist')) throw fail('scope', '这把钥匙没有勾选 gist，请用上面的链接重新建。');
    if (s.length > 1) throw fail('scope', '这把钥匙的权限太大，只需要 gist 一项。请用上面的链接重新建。');
  }
  async function find(tok) {
    const hit = []; for (let p = 1; p < 11; p++) { const L = await (await call(tok, `/gists?per_page=100&page=${p}`)).json(); hit.push(...L.filter(g => g.files?.[FILE] && !g.public)); if (L.length < 100) break; }
    return hit.sort((a, b) => a.created_at < b.created_at ? -1 : 1)[0]?.id || '';
  }
  async function pull(tok, id) {
    const f = (await (await call(tok, '/gists/' + id)).json()).files?.[FILE]; if (!f) throw fail('none', '云端的存档不见了。');
    if (!f.truncated) return f.content;
    try { const r = await fetch(f.raw_url, { cache: 'no-store', referrerPolicy: 'no-referrer' }); if (!r.ok) throw 0; return await r.text(); } catch { throw fail('net', '现在读不到云端存档，稍后会自动再试。'); }
  }
  const save = async (tok, id, text) => (await (await call(tok, id ? '/gists/' + id : '/gists', id ? 'PATCH' : 'POST', { ...(id ? {} : { public: false, description: '夜读塔同步存档（已加密）' }), files: { [FILE]: { content: text } } })).json()).id;
  return { seal, open, check, find, pull, save, link: 'https://github.com/settings/tokens/new?scopes=gist&description=yedu-sync' };
})();
