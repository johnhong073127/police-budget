// 3D 派出所：真人动画角色在整层警局里自由走动，警察押送犯人进出监狱
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';

const HEIGHT = 2.05;          // 角色显示身高（米，略放大方便看清）

/* ---------------- 平面布局（单位：米，x 向右，z 向镜头） ---------------- */
const X0 = -12, X1 = 12, Z0 = -8, Z1 = 8;
const CELL_EDGES = [-11.6, -7.0, -2.4, 2.2, 6.8];
const CELL_FRONT = -4.2;
const ZONES = {};
['MYR-need', 'MYR-want', 'SGD-need', 'SGD-want'].forEach((k, i) => {
  const x0 = CELL_EDGES[i], x1 = CELL_EDGES[i + 1], cx = (x0 + x1) / 2;
  ZONES[k] = { k, x0, x1, cx, rect: [x0 + 0.5, -6.7, x1 - 0.5, CELL_FRONT - 0.6], door: [cx, CELL_FRONT + 0.75], gate: [cx, CELL_FRONT - 0.7], cur: k.slice(0, 3), need: k.slice(4) };
});
ZONES.vault = { k: 'vault', rect: [8.6, -6.4, 11.4, -2.5], door: [7.2, -3.55], gate: [8.7, -3.55] };
const VAULT_DOOR = [10, -7.25];
const ENTRY_OUT = [-13.6, 5.2], ENTRY_IN = [-11.2, 5.2];
const DESKS = {
  insp: [-8.6, 0.9], inv: [-4.6, 0.9], acct: [-0.6, 0.9], expc: [3.4, 0.9], depc: [6.6, 3.4],
};
const OFFICERS = [
  { k: 'insp', img: 'o_insp', name: '盘查员', home: [-8.6, 0.05],  },
  { k: 'inv', img: 'o_inv', name: '调查员', home: [-4.6, 0.05],  },
  { k: 'acct', img: 'o_acct', name: '会计', home: [-0.6, 0.05],  },
  { k: 'expc', img: 'o_expc', name: '开销书记', home: [3.4, 0.05],  },
  { k: 'depc', img: 'o_depc', name: '存款书记', home: [6.6, 2.55],  },
  { k: 'vault', img: 'o_vault', name: '金库守卫', home: [7.3, -1.9],  },
];
const INTAKE = [-8.6, 2.3];

/* ---------------- 寻路网格 ---------------- */
const RES = 0.25, COLS = Math.round((X1 - X0) / RES), ROWS = Math.round((Z1 - Z0) / RES);
const grid = new Uint8Array(COLS * ROWS);
const OBST = [];
function block(x0, z0, x1, z1) { OBST.push([x0, z0, x1, z1]); }
// 监狱隔墙、铁栏
block(X0, Z0, CELL_EDGES[0], CELL_FRONT);
CELL_EDGES.forEach(x => block(x - 0.08, Z0, x + 0.08, CELL_FRONT));
Object.values(ZONES).forEach(z => { if (z.k === 'vault') return; block(z.x0, CELL_FRONT - 0.08, z.cx - 0.62, CELL_FRONT + 0.08); block(z.cx + 0.62, CELL_FRONT - 0.08, z.x1, CELL_FRONT + 0.08); block(z.cx - 1.6, -7.95, z.cx + 1.6, -7.45); });
// 金库房
block(7.92, Z0, 8.08, -4.3); block(7.92, -2.8, 8.08, -1.8); block(8, -1.88, X1, -1.72); block(9, -8, 11, -7.6);
// 办公桌
Object.values(DESKS).forEach(([x, z]) => block(x - 0.85, z - 0.42, x + 0.85, z + 0.42));
// 摆设
block(-11.9, -3.6, -11.2, -1.4); block(11.2, 0.2, 11.9, 3.2); block(-11.8, 7.0, -11.0, 7.8); block(11.0, 7.0, 11.8, 7.8); block(6.95, -7.8, 7.75, -7.0);
(function buildGrid() {
  const inf = 0.26;
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const x = X0 + (c + 0.5) * RES, z = Z0 + (r + 0.5) * RES;
    let b = x < X0 + 0.3 || x > X1 - 0.3 || z < Z0 + 0.3 || z > Z1 - 0.3;
    for (const [a0, b0, a1, b1] of OBST) if (!b && x > a0 - inf && x < a1 + inf && z > b0 - inf && z < b1 + inf) b = true;
    grid[r * COLS + c] = b ? 1 : 0;
  }
})();
const cOf = x => Math.max(0, Math.min(COLS - 1, Math.floor((x - X0) / RES)));
const rOf = z => Math.max(0, Math.min(ROWS - 1, Math.floor((z - Z0) / RES)));
const free = (c, r) => c >= 0 && r >= 0 && c < COLS && r < ROWS && !grid[r * COLS + c];
function nearestFree(c, r) {
  if (free(c, r)) return [c, r];
  for (let d = 1; d < 30; d++) for (let dc = -d; dc <= d; dc++) for (const dr of [-d, d]) { if (free(c + dc, r + dr)) return [c + dc, r + dr]; if (free(c + dr, r + dc)) return [c + dr, r + dc]; }
  return [c, r];
}
function los(ax, az, bx, bz) {
  const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / 0.1);
  for (let i = 1; i < n; i++) { const t = i / n; if (!free(cOf(ax + (bx - ax) * t), rOf(az + (bz - az) * t))) return false; }
  return true;
}
function findPath(ax, az, bx, bz) {
  const [sc, sr] = nearestFree(cOf(ax), rOf(az)), [ec, er] = nearestFree(cOf(bx), rOf(bz));
  const N = COLS * ROWS, g = new Float32Array(N).fill(1e9), from = new Int32Array(N).fill(-1), closed = new Uint8Array(N);
  const heap = [], push = (i, f) => { heap.push([f, i]); let k = heap.length - 1; while (k) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
  const s = sr * COLS + sc, e = er * COLS + ec, h = (c, r) => { const dx = Math.abs(c - ec), dz = Math.abs(r - er); return dx + dz - 0.586 * Math.min(dx, dz); };
  g[s] = 0; push(s, h(sc, sr));
  while (heap.length) {
    const [, i] = pop(); if (closed[i]) continue; closed[i] = 1; if (i === e) break;
    const c = i % COLS, r = (i / COLS) | 0;
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      if (!dc && !dr) continue; const nc = c + dc, nr = r + dr; if (!free(nc, nr)) continue;
      if (dc && dr && (!free(c + dc, r) || !free(c, r + dr))) continue;
      const j = nr * COLS + nc, ng = g[i] + (dc && dr ? 1.414 : 1);
      if (ng < g[j]) { g[j] = ng; from[j] = i; push(j, ng + h(nc, nr)); }
    }
  }
  if (from[e] < 0 && s !== e) return [[bx, bz]];
  const pts = []; for (let i = e; i >= 0; i = from[i]) { pts.push([X0 + (i % COLS + 0.5) * RES, Z0 + (((i / COLS) | 0) + 0.5) * RES]); if (i === s) break; }
  pts.reverse(); pts[pts.length - 1] = free(cOf(bx), rOf(bz)) ? [bx, bz] : pts[pts.length - 1];
  // 拉直路径
  const out = []; let cur = [ax, az], k = 0;
  while (k < pts.length) { let far = k; for (let j = pts.length - 1; j > k; j--) if (los(cur[0], cur[1], pts[j][0], pts[j][1])) { far = j; break; } out.push(pts[far]); cur = pts[far]; k = far + 1; }
  return out;
}
function randIn(rect) {
  for (let t = 0; t < 40; t++) { const x = rect[0] + Math.random() * (rect[2] - rect[0]), z = rect[1] + Math.random() * (rect[3] - rect[1]); if (free(cOf(x), rOf(z))) return [x, z]; }
  return [(rect[0] + rect[2]) / 2, (rect[1] + rect[3]) / 2];
}

/* ---------------- 场景 ---------------- */
let renderer, labelRenderer, scene, camera, controls, clock, base, clips, host;
const actors = new Map();   // 犯人 id -> Actor
const cops = {};            // 警员 k -> Actor
const signs = {};
let alarmOn = false, hot = new Set(), sirenLights = [];
const API = { onPick: null, onOfficer: null };

function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
const box = (w, h, d, mat, x, y, z, parent = scene) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m; };
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0.05, ...o });

function buildRoom() {
  // 地板
  const floorTex = canvasTex(512, 512, (g, w, h) => { g.fillStyle = '#d9dde3'; g.fillRect(0, 0, w, h); g.strokeStyle = '#b9bfc8'; g.lineWidth = 3; for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 128, 0); g.lineTo(i * 128, h); g.stroke(); g.beginPath(); g.moveTo(0, i * 128); g.lineTo(w, i * 128); g.stroke(); } for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.04})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); } });
  floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping; floorTex.repeat.set(12, 8);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(X1 - X0, Z1 - Z0), std(0xffffff, { map: floorTex, roughness: 0.35 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  // 外面的地面
  const out = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), std(0x1a2238)); out.rotation.x = -Math.PI / 2; out.position.y = -0.02; scene.add(out);
  // 墙
  const wall = std(0xc9d0da), wallDark = std(0x2b3f74), concrete = std(0x8a9099, { roughness: 0.9 });
  box(X1 - X0 + 0.2, 3.2, 0.2, wall, 0, 1.6, Z0 - 0.1);
  box(X1 - X0 + 0.2, 1.0, 0.22, wallDark, 0, 0.5, Z0 - 0.09);
  box(0.2, 3.2, 12.2, wall, X0 - 0.1, 1.6, -1.9); box(0.2, 3.2, 1.8, wall, X0 - 0.1, 1.6, 7.1); box(0.2, 0.8, 2.0, wall, X0 - 0.1, 2.8, 5.2);
  box(0.22, 1.0, 12.2, wallDark, X0 - 0.09, 0.5, -1.9);
  // 监狱
  const cellFloor = std(0x7c828a, { roughness: 0.6 });
  const barMat = std(0xb8c0ca, { metalness: 0.85, roughness: 0.3 });
  const barGeo = new THREE.CylinderGeometry(0.028, 0.028, 2.7, 8);
  let barCount = 0; const barPos = [];
  Object.values(ZONES).forEach(z => {
    if (z.k === 'vault') return;
    const f = new THREE.Mesh(new THREE.PlaneGeometry(z.x1 - z.x0, CELL_FRONT - Z0), cellFloor); f.rotation.x = -Math.PI / 2; f.position.set(z.cx, 0.005, (CELL_FRONT + Z0) / 2); f.receiveShadow = true; scene.add(f);
    const stripe = new THREE.Mesh(new THREE.PlaneGeometry(z.x1 - z.x0 - 0.2, 0.25), std(z.cur === 'SGD' ? 0xf28c28 : 0x2f7fd8, { emissive: z.cur === 'SGD' ? 0x5a2a00 : 0x0a2a5a })); stripe.rotation.x = -Math.PI / 2; stripe.position.set(z.cx, 0.01, CELL_FRONT + 0.25); scene.add(stripe);
    box(3.2, 0.08, 0.45, std(0x9aa3ad, { metalness: 0.7, roughness: 0.35 }), z.cx, 0.45, -7.7); box(0.06, 0.45, 0.06, barMat, z.cx - 1.4, 0.22, -7.7); box(0.06, 0.45, 0.06, barMat, z.cx + 1.4, 0.22, -7.7);
    for (let x = z.x0 + 0.12; x < z.x1 - 0.05; x += 0.2) { if (Math.abs(x - z.cx) < 0.62) continue; barPos.push([x, CELL_FRONT]); barCount++; }
    box(z.x1 - z.x0, 0.1, 0.12, barMat, z.cx, 2.72, CELL_FRONT); box(z.cx - 0.62 - z.x0, 0.07, 0.07, barMat, (z.x0 + z.cx - 0.62) / 2, 1.1, CELL_FRONT); box(z.x1 - z.cx - 0.62, 0.07, 0.07, barMat, (z.x1 + z.cx + 0.62) / 2, 1.1, CELL_FRONT); box(z.x1 - z.x0, 0.07, 0.12, barMat, z.cx, 0.05, CELL_FRONT);
    // 打开的铁门
    const door = new THREE.Group(); door.position.set(z.cx - 0.62, 0, CELL_FRONT); door.rotation.y = -1.9; scene.add(door);
    for (let i = 0; i < 6; i++) { const b = new THREE.Mesh(barGeo, barMat); b.position.set(0.1 + i * 0.2, 1.35, 0); b.castShadow = true; door.add(b); }
    box(1.2, 0.08, 0.06, barMat, 0.6, 2.6, 0, door); box(1.2, 0.08, 0.06, barMat, 0.6, 1.1, 0, door); box(1.2, 0.08, 0.06, barMat, 0.6, 0.12, 0, door);
    // 牌子
    const sg = makeSign(z); sg.mesh.position.set(z.cx, 3.15, CELL_FRONT + 0.02); scene.add(sg.mesh); signs[z.k] = sg;
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 12), std(0x444b57, { emissive: 0x000000 })); beacon.position.set(z.cx + 1.95, 3.15, CELL_FRONT + 0.1); scene.add(beacon); sg.beacon = beacon;
  });
  const bars = new THREE.InstancedMesh(barGeo, barMat, barCount); const m4 = new THREE.Matrix4();
  barPos.forEach(([x, z], i) => { m4.makeTranslation(x, 1.35, z); bars.setMatrixAt(i, m4); }); bars.castShadow = true; scene.add(bars);
  CELL_EDGES.forEach(x => box(0.16, 3.2, CELL_FRONT - Z0, concrete, x, 1.6, (CELL_FRONT + Z0) / 2));
  box(CELL_EDGES[0] - X0, 3.2, CELL_FRONT - Z0, concrete, (X0 + CELL_EDGES[0]) / 2, 1.6, (CELL_FRONT + Z0) / 2);
  // 金库房
  const vf = new THREE.Mesh(new THREE.PlaneGeometry(4, 6.2), std(0x3a3122, { roughness: 0.5 })); vf.rotation.x = -Math.PI / 2; vf.position.set(10, 0.006, -4.9); vf.receiveShadow = true; scene.add(vf);
  box(0.16, 3.2, 3.7, wall, 8, 1.6, -6.15); box(0.16, 3.2, 1.0, wall, 8, 1.6, -2.3); box(0.16, 0.6, 1.5, wall, 8, 2.9, -3.55);
  box(0.2, 3.2, 6.4, wall, X1 + 0.1, 1.6, -4.9);
  const glass = new THREE.Mesh(new THREE.BoxGeometry(4, 2.6, 0.06), new THREE.MeshStandardMaterial({ color: 0xbfe3ff, transparent: true, opacity: 0.16, roughness: 0.05, metalness: 0.2 })); glass.position.set(10, 1.3, -1.8); scene.add(glass);
  box(4, 0.08, 0.1, std(0x9aa3ad, { metalness: 0.7 }), 10, 2.62, -1.8);
  const steel = std(0xaab3bd, { metalness: 0.9, roughness: 0.28 });
  const vd = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 0.35, 48), steel); vd.rotation.x = Math.PI / 2; vd.position.set(10, 1.45, -7.82); vd.castShadow = true; scene.add(vd);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.2, 24), std(0xd4af37, { metalness: 0.9, roughness: 0.25 })); hub.rotation.x = Math.PI / 2; hub.position.set(10, 1.45, -7.55); scene.add(hub);
  for (let i = 0; i < 3; i++) { const s = box(1.2, 0.07, 0.07, std(0xd4af37, { metalness: 0.9, roughness: 0.25 }), 10, 1.45, -7.5); s.rotation.z = i * Math.PI / 3; }
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.08, 12, 48), std(0x6b737c, { metalness: 0.9, roughness: 0.3 })); ring.position.set(10, 1.45, -7.68); scene.add(ring);
  const gold = std(0xe6b422, { metalness: 0.95, roughness: 0.22, emissive: 0x3a2800 });
  for (let i = 0; i < 9; i++) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.05, 20), gold); c.position.set(11.3 - (i % 3) * 0.36, 0.03 + Math.floor(i / 3) * 0.05, -6.9 + (i % 2) * 0.1); c.castShadow = true; scene.add(c); }
  box(0.7, 0.45, 0.45, gold, 11.25, 0.23, -5.8);
  const vs = makeSign({ k: 'vault' }); vs.mesh.position.set(10, 3.15, -1.76); scene.add(vs.mesh); signs.vault = vs;
  // 办公桌
  const deskTop = std(0xe4e7ec, { roughness: 0.45 }), deskBody = std(0x3d4656), screen = std(0x0b1220, { emissive: 0x1b3a7a, emissiveIntensity: 0.9 }), chairMat = std(0x1d2230);
  Object.entries(DESKS).forEach(([k, [x, z]]) => {
    box(1.7, 0.06, 0.84, deskTop, x, 0.76, z); box(1.66, 0.72, 0.06, deskBody, x, 0.38, z + 0.38); box(0.06, 0.72, 0.8, deskBody, x - 0.8, 0.38, z); box(0.06, 0.72, 0.8, deskBody, x + 0.8, 0.38, z);
    box(0.6, 0.38, 0.04, screen, x - 0.25, 1.12, z + 0.18); box(0.06, 0.18, 0.06, deskBody, x - 0.25, 0.88, z + 0.2); box(0.4, 0.02, 0.15, std(0x222831), x - 0.25, 0.8, z - 0.05);
    box(0.3, 0.04, 0.22, std(0xf5f5f5), x + 0.45, 0.8, z - 0.05);
    box(0.5, 0.08, 0.5, chairMat, x + 0.62, 0.48, z - 0.95); box(0.5, 0.55, 0.07, chairMat, x + 0.62, 0.8, z - 1.2); box(0.08, 0.45, 0.08, chairMat, x + 0.62, 0.22, z - 0.95);
    const tag = new CSS2DObject(Object.assign(document.createElement('div'), { className: 's3-desk', textContent: { insp: '🔍 入监盘查', inv: '🕵 调查分类', acct: '🧮 会计', expc: '🚨 开销登记', depc: '💰 存款登记' }[k] }));
    tag.position.set(x, 0.85, z + 0.5); scene.add(tag);
  });
  // 摆设：盆栽、柜子、饮水机、公告板、警徽
  const pot = std(0x6b4a2f), leaf = std(0x2f7d46, { roughness: 0.9 });
  [[-11.4, 7.4], [11.4, 7.4], [7.35, -7.4]].forEach(([x, z]) => { box(0.5, 0.5, 0.5, pot, x, 0.25, z); const p = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10), leaf); p.position.set(x, 1.0, z); p.scale.y = 1.4; p.castShadow = true; scene.add(p); });
  const cab = std(0x5c6675, { metalness: 0.4, roughness: 0.5 });
  for (let i = 0; i < 3; i++) box(0.6, 1.35, 0.7, cab, -11.55, 0.68, -3.2 + i * 0.75);
  box(0.6, 1.1, 2.9, cab, 11.55, 0.55, 1.7);
  box(0.4, 1.1, 0.4, std(0xe8eef5), 11.5, 0.55, 3.8); const jug = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.42, 16), new THREE.MeshStandardMaterial({ color: 0x7cc4ff, transparent: true, opacity: 0.6 })); jug.position.set(11.5, 1.32, 3.8); scene.add(jug);
  const logo = canvasTex(1024, 256, (g, w, h) => { g.fillStyle = '#16244d'; g.fillRect(0, 0, w, h); g.fillStyle = '#f2c94c'; g.font = 'bold 120px "Microsoft YaHei",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('🚔 小小派出所', w / 2, h / 2 + 6); });
  const lg = new THREE.Mesh(new THREE.PlaneGeometry(4, 1), new THREE.MeshBasicMaterial({ map: logo })); lg.rotation.y = Math.PI / 2; lg.position.set(X0 + 0.02, 2.4, 1.5); scene.add(lg);
  const board = canvasTex(512, 320, (g, w, h) => { g.fillStyle = '#7a5a3a'; g.fillRect(0, 0, w, h); g.fillStyle = '#b08a5c'; g.fillRect(14, 14, w - 28, h - 28); const cs = ['#fff', '#ffe58a', '#ffc2c7', '#bde4ff']; for (let i = 0; i < 9; i++) { g.fillStyle = cs[i % 4]; g.fillRect(34 + (i % 3) * 150, 30 + Math.floor(i / 3) * 92, 120, 76); g.fillStyle = '#d33'; g.beginPath(); g.arc(94 + (i % 3) * 150, 36 + Math.floor(i / 3) * 92, 6, 0, 7); g.fill(); } });
  const bd = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.4), new THREE.MeshBasicMaterial({ map: board })); bd.rotation.y = Math.PI / 2; bd.position.set(X0 + 0.02, 1.7, -2.3); scene.add(bd);
  const mat = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 2), std(0x2a2f3a)); mat.rotation.x = -Math.PI / 2; mat.position.set(-11.1, 0.008, 5.2); scene.add(mat);
  const exitTex = canvasTex(256, 96, (g, w, h) => { g.fillStyle = '#0d7a3a'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.font = 'bold 50px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('入口 / 出口', w / 2, h / 2); });
  const ex = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.5), new THREE.MeshBasicMaterial({ map: exitTex })); ex.rotation.y = Math.PI / 2; ex.position.set(X0 + 0.02, 3.0, 5.2); scene.add(ex);
}
function makeSign(z) {
  const c = document.createElement('canvas'); c.width = 768; c.height = 128;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(z.k === 'vault' ? 3.6 : 4.0, 0.66), new THREE.MeshBasicMaterial({ map: tex }));
  const draw = (sub, flash) => {
    const g = c.getContext('2d'), w = c.width, h = c.height;
    const vault = z.k === 'vault', cur = z.cur, need = z.need === 'need';
    g.fillStyle = flash ? '#7a0f18' : '#0e1630'; g.fillRect(0, 0, w, h);
    g.fillStyle = vault ? '#d4af37' : cur === 'SGD' ? '#f28c28' : '#2f7fd8'; g.fillRect(0, 0, 26, h);
    g.fillStyle = '#fff'; g.font = 'bold 54px "Microsoft YaHei","PingFang SC",sans-serif'; g.textBaseline = 'middle';
    g.fillText(vault ? '💰 存款候审室' : `${cur === 'MYR' ? '马币' : '新币'} · ${need ? '必要' : '不必要'}`, 50, h / 2);
    if (!vault) { g.fillStyle = need ? '#1f9d63' : '#c3303b'; const tw = 150; g.fillRect(w - tw - 190, 30, tw, 68); g.fillStyle = '#fff'; g.font = 'bold 40px sans-serif'; g.fillText(need ? '必要' : '不必要', w - tw - 180 + (need ? 30 : 6), h / 2); }
    g.fillStyle = '#f2c94c'; g.font = 'bold 40px sans-serif'; g.textAlign = 'right'; g.fillText(sub || '', w - 22, h / 2); g.textAlign = 'left';
    tex.needsUpdate = true;
  };
  draw('');
  return { mesh, draw, sub: '', flash: false };
}

/* ---------------- 角色（真人照片 + 真人走路动画，始终面向镜头） ---------------- */
const TEX = {};
const PLANE = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
const BQ = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ');
let SHADOW_MAT;
function texFor(key) { const t = TEX[key].clone(); t.needsUpdate = true; return t; }
class Actor {
  constructor({ kind, cur, idle, label, scale = 1, wide = 1 }) {
    this.kind = kind; this.path = []; this.speed = 1.4; this.busy = false; this.trail = []; this.follow = null; this.wanderT = 1 + Math.random() * 4; this.dead = false;
    this.walkKey = kind === 'prisoner' ? 'w_pr_' + cur.toLowerCase() : 'w_cop';
    this.idleKey = idle || this.walkKey;
    this.walkTex = texFor(this.walkKey); this.idleTex = this.idleKey === this.walkKey ? this.walkTex : texFor(this.idleKey);
    this.h = HEIGHT * scale; this.wide = wide; this.ft = Math.random() * 8; this.bt = Math.random() * 6; this.state = '';
    this.mat = new THREE.MeshBasicMaterial({ map: this.idleTex, alphaTest: 0.45, side: THREE.DoubleSide, color: 0xf4f4f4 });
    this.body = new THREE.Mesh(PLANE, this.mat);
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(0.42 * wide, 24), SHADOW_MAT); this.shadow.rotation.x = -Math.PI / 2; this.shadow.position.y = 0.012; this.shadow.scale.y = 0.6;
    const hit = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, this.h, 8), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.y = this.h / 2; hit.userData.actor = this; this.hit = hit;
    this.root = new THREE.Group(); this.root.add(this.body, this.shadow, hit); scene.add(this.root);
    this.el = document.createElement('div'); this.el.className = 's3-lbl ' + kind; this.el.innerHTML = `<div class="s3-bub"></div><div class="s3-tag"></div>`;
    this.el.querySelector('.s3-tag').innerHTML = label || '';
    this.lbl = new CSS2DObject(this.el); this.lbl.position.y = this.h + 0.3; this.root.add(this.lbl);
    this.el.addEventListener('pointerdown', ev => ev.stopPropagation());
    this.el.addEventListener('click', ev => { ev.stopPropagation(); this.onClick && this.onClick(); });
    this.show('idle', 0);
  }
  get x() { return this.root.position.x; } get z() { return this.root.position.z; }
  place(x, z) { this.root.position.set(x, 0, z); this.trail = [[x, z]]; }
  show(st, dt) {
    const walk = st === 'walk', key = walk ? this.walkKey : this.idleKey, t = walk ? this.walkTex : this.idleTex;
    const n = TEX[key].userData.frames, fi = walk ? Math.floor(this.ft) % n : 0;
    t.repeat.set(1 / n, 1); t.offset.set(fi / n, 0);
    if (this.mat.map !== t) { this.mat.map = t; this.mat.needsUpdate = true; }
    this.bt += dt; const breath = walk ? 1 : 1 + Math.sin(this.bt * 1.8) * 0.008;
    this.body.scale.set(this.h * TEX[key].userData.aspect * this.wide, this.h * breath, 1);
    this.body.quaternion.copy(BQ);
  }
  walkTo(x, z, speed = 1.4) { this.path = findPath(this.x, this.z, x, z); this.speed = speed; return new Promise(r => (this.arrive = r)); }
  walkLine(pts, speed = 1.4) { this.path = pts.map(p => [...p]); this.speed = speed; return new Promise(r => (this.arrive = r)); }
  face() {} faceTo() {}
  say(txt, ms = 3200) { const b = this.el.querySelector('.s3-bub'); b.textContent = txt; b.classList.add('on'); clearTimeout(this.sayT); this.sayT = setTimeout(() => b.classList.remove('on'), ms); }
  update(dt) {
    let moving = false, sp = this.speed;
    if (this.follow) {
      const L = this.follow, tr = L.trail; let need = 1.0, px = L.x, pz = L.z;
      for (let i = tr.length - 1; i > 0 && need > 0; i--) { const d = Math.hypot(tr[i][0] - tr[i - 1][0], tr[i][1] - tr[i - 1][1]); if (d >= need) { const t = need / d; px = tr[i][0] + (tr[i - 1][0] - tr[i][0]) * t; pz = tr[i][1] + (tr[i - 1][1] - tr[i][1]) * t; need = 0; } else { need -= d; px = tr[i - 1][0]; pz = tr[i - 1][1]; } }
      const dx = px - this.x, dz = pz - this.z, d = Math.hypot(dx, dz);
      if (d > 0.08) { sp = L.speed * 1.25 + 0.3; const st = Math.min(d, sp * dt); this.root.position.x += dx / d * st; this.root.position.z += dz / d * st; moving = true; }
    } else if (this.path.length) {
      const [tx, tz] = this.path[0], dx = tx - this.x, dz = tz - this.z, d = Math.hypot(dx, dz);
      if (d < 0.06) { this.path.shift(); if (!this.path.length && this.arrive) { const a = this.arrive; this.arrive = null; a(); } }
      else { const st = Math.min(d, this.speed * dt); this.root.position.x += dx / d * st; this.root.position.z += dz / d * st; moving = true; }
    }
    if (moving) { this.ft += dt * 9 * Math.min(1.4, sp / 1.3); const l = this.trail[this.trail.length - 1]; if (!l || Math.hypot(l[0] - this.x, l[1] - this.z) > 0.12) { this.trail.push([this.x, this.z]); if (this.trail.length > 60) this.trail.shift(); } }
    this.show(moving ? 'walk' : 'idle', dt);
  }
  remove() { this.dead = true; scene.remove(this.root); this.lbl.element.remove(); this.walkTex.dispose(); if (this.idleTex !== this.walkTex) this.idleTex.dispose(); this.mat.dispose(); }
}

/* ---------------- 行为 ---------------- */
const sleep = ms => new Promise(r => setTimeout(r, ms));
function freeCop(keys) { return keys.map(k => cops[k]).filter(c => c && !c.busy).sort((a, b) => a.patrolling - b.patrolling)[0]; }
async function waitCop(keys, maxMs = 6000) { const t0 = performance.now(); for (;;) { const c = freeCop(keys); if (c) return c; if (performance.now() - t0 > maxMs) return null; await sleep(300); } }
async function goHome(c) { await c.walkTo(...c.home, 1.5); c.face(0); c.busy = false; }
async function escort(p, c, zone) {
  // 警员先走到犯人身边，再由犯人带头、警员跟在后面押送
  c.busy = true; c.patrolling = 0;
  await c.walkTo(p.x + 0.7, p.z + 0.5, 2.0); c.faceTo(p.x, p.z); c.say(pick(['走，跟我来！', '这边走！', '别乱动，带你进去。']), 2000); await sleep(500);
  c.follow = p; p.busy = true;
  await p.walkTo(...zone.door, 1.25);
  c.follow = null; c.faceTo(...zone.gate); await sleep(200);
  await p.walkTo(...zone.gate, 1.1);
  const [x, z] = randIn(zone.rect); await p.walkTo(x, z, 1.0); p.face(0); p.busy = false; p.wanderT = 3 + Math.random() * 4;
  c.say(zone.k === 'vault' ? '存款候审中，等所长批准。' : '关好了！', 1600); await sleep(600);
  await goHome(c);
}
const pick = a => a[Math.floor(Math.random() * a.length)];
// 入狱流程：犯人每 1.3 秒从门口进来一个，排在盘查台前；盘查员盘查、调查员判定，再由空闲警员押送
let nextStart = 0, slotN = 0;
const INTAKE_SLOTS = [[-8.6, 2.3], [-9.7, 2.7], [-7.5, 2.7], [-9.2, 3.7], [-8.0, 3.7], [-10.3, 3.9], [-6.9, 3.8], [-8.6, 4.7]];
function intake(p, zone) {
  p.busy = true; p.place(...ENTRY_OUT); p.root.visible = false;
  const now = performance.now(), start = Math.max(now, nextStart); nextStart = start + 1300;
  const slot = INTAKE_SLOTS[slotN++ % INTAKE_SLOTS.length];
  return sleep(start - now).then(async () => {
    if (p.dead) return;
    p.root.visible = true;
    await p.walkLine([ENTRY_IN], 1.4);
    await p.walkTo(slot[0] + (Math.random() - 0.5) * 0.3, slot[1] + (Math.random() - 0.5) * 0.3, 1.4);
    const insp = cops.insp; if (insp && !insp.busy) insp.say(p.isInc ? '💰 存款犯人，登记！' : `🔍 盘查：${p.tagText}`, 1600);
    await sleep(700);
    if (cops.inv && !cops.inv.busy) cops.inv.say(`🕵 判定：${p.zoneTitle}`, 1600);
    const keys = p.isInc ? ['depc', 'acct', 'insp', 'vault'] : ['expc', 'insp', 'acct', 'inv'];
    const c = await waitCop(keys, 20000);
    if (p.dead) return;
    if (c) await escort(p, c, ZONES[p.zone]);
    else { const z = ZONES[p.zone]; await p.walkTo(...z.door, 1.2); await p.walkTo(...z.gate, 1.1); const [x, y] = randIn(z.rect); await p.walkTo(x, y); p.busy = false; }
  });
}
async function moveZone(p, zone) {
  p.busy = true; const old = ZONES[p.zone]; p.zone = zone.k;
  const c = await waitCop(['inv', 'expc', 'insp', 'acct'], 4000);
  await p.walkTo(...old.gate, 1.1); await p.walkTo(...old.door, 1.1);
  if (c) { c.say('换监狱！跟我走。', 1800); await escort(p, c, zone); }
  else { await p.walkTo(...zone.door); await p.walkTo(...zone.gate); const [x, z] = randIn(zone.rect); await p.walkTo(x, z); p.busy = false; }
}
async function release(p) {
  p.busy = true; p.leaving = true; const zone = ZONES[p.zone];
  p.say(p.isInc ? '💰 入金库！' : '✅ 获释！', 2500);
  await p.walkTo(...zone.gate, 1.2);
  if (p.isInc) {
    const g = cops.vault; if (g) { g.say('存款入库 ✔', 2000); }
    await p.walkTo(...VAULT_DOOR, 1.2); sparkle(p.x, p.z); await sleep(250); p.remove();
  } else {
    await p.walkTo(...zone.door, 1.3); await p.walkTo(...ENTRY_IN, 1.6); await p.walkLine([ENTRY_OUT], 1.6); p.remove();
  }
}
function sparkle(x, z) {
  const geo = new THREE.BufferGeometry(), n = 60, pos = new Float32Array(n * 3), vel = [];
  for (let i = 0; i < n; i++) { pos[i * 3] = x; pos[i * 3 + 1] = 1; pos[i * 3 + 2] = z; vel.push([(Math.random() - 0.5) * 2, Math.random() * 3 + 1, (Math.random() - 0.5) * 2]); }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffd34d, size: 0.12 })); scene.add(pts);
  let t = 0; const step = () => { t += 0.016; for (let i = 0; i < n; i++) { pos[i * 3] += vel[i][0] * 0.016; pos[i * 3 + 1] += (vel[i][1] -= 6 * 0.016) * 0.016; pos[i * 3 + 2] += vel[i][2] * 0.016; } geo.attributes.position.needsUpdate = true; pts.material.opacity = 1 - t; pts.material.transparent = true; if (t < 1) requestAnimationFrame(step); else scene.remove(pts); }; step();
}
function wander(dt) {
  for (const p of actors.values()) {
    if (p.busy || p.dead || p.path.length) continue;
    p.wanderT -= dt; if (p.wanderT > 0) continue;
    p.wanderT = 4 + Math.random() * 7;
    if (Math.random() < 0.35) { p.face(Math.random() * Math.PI * 2 - Math.PI); continue; }
    const [x, z] = randIn(ZONES[p.zone].rect); p.walkTo(x, z, 0.6).then(() => p.face(Math.random() < 0.6 ? 0 : (Math.random() - 0.5) * 2));
  }
  for (const c of Object.values(cops)) {
    if (c.busy) continue; c.wanderT -= dt; if (c.wanderT > 0) continue;
    c.wanderT = 18 + Math.random() * 30; if (c.k === 'vault' && Math.random() < 0.5) continue;
    c.busy = true; c.patrolling = 1;
    const spots = c.k === 'vault' ? [[7.3, -3.0], [7.3, -0.6], [6.4, -1.5]] : [[-10, 3.5], [-6, 4.6], [-2, 3.6], [2, 4.8], [5, -2.6], [-2, -2.8], [-7, -2.6], [9.5, 5.5], [0, 6.5]];
    const s = pick(spots);
    c.walkTo(s[0] + Math.random() - 0.5, s[1] + Math.random() - 0.5, 1.0).then(() => sleep(1500 + Math.random() * 2500)).then(() => goHome(c)).then(() => { c.patrolling = 0; });
  }
}

/* ---------------- 初始化 ---------------- */
async function init(el) {
  host = el;
  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75)); renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  el.appendChild(renderer.domElement);
  labelRenderer = new CSS2DRenderer(); labelRenderer.domElement.className = 's3-labels'; el.appendChild(labelRenderer.domElement);
  scene = new THREE.Scene(); scene.background = new THREE.Color(0x0b1226); scene.fog = new THREE.Fog(0x0b1226, 45, 90);
  camera = new THREE.PerspectiveCamera(34, 1, 0.1, 200);
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true; controls.minPolarAngle = 0.25; controls.maxPolarAngle = 1.3; controls.minDistance = 6; controls.maxDistance = 55; controls.screenSpacePanning = false;
  controls.addEventListener('change', () => { const t = controls.target; t.x = Math.max(-12, Math.min(12, t.x)); t.z = Math.max(-8, Math.min(8, t.z)); t.y = 0.5; });
  scene.add(new THREE.HemisphereLight(0xeef3ff, 0x3a4156, 1.25));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(8, 20, 12); sun.castShadow = true;
  const sm = innerWidth < 820 ? 1024 : 2048; sun.shadow.mapSize.set(sm, sm); Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 12, bottom: -12, near: 1, far: 60 }); sun.shadow.bias = -0.0004; scene.add(sun);
  const fill = new THREE.DirectionalLight(0x9db7ff, 0.5); fill.position.set(-10, 8, 6); scene.add(fill);
  ['#ff2d3a', '#2d5bff'].forEach((c, i) => { const l = new THREE.PointLight(c, 0, 14, 1.6); l.position.set(i ? 4 : -6, 3.3, -3.2); scene.add(l); sirenLights.push(l); });
  buildRoom(); renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true; // 房间是静态的：阴影只算一次，人物用脚下的圆形影子
  const tl = new THREE.TextureLoader();
  await Promise.all(['w_pr_sgd', 'w_pr_myr', 'w_cop', ...OFFICERS.map(o => o.img)].map(async k => {
    const t = await tl.loadAsync('img/' + k + '.png'); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    const frames = k.startsWith('w_') ? 8 : 1; t.userData = { frames, aspect: t.image.width / frames / t.image.height }; TEX[k] = t;
  }));
  SHADOW_MAT = new THREE.MeshBasicMaterial({ map: canvasTex(64, 64, (g, w, h) => { const r = g.createRadialGradient(32, 32, 2, 32, 32, 32); r.addColorStop(0, 'rgba(0,0,0,.55)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, w, h); }), transparent: true, depthWrite: false });
  OFFICERS.forEach(o => {
    const a = new Actor({ kind: 'cop', idle: o.img, label: `<b>${o.name}</b>` });
    a.k = o.k; a.home = o.home; a.patrolling = 0; a.place(...o.home); a.wanderT = 8 + Math.random() * 20;
    a.onClick = () => API.onOfficer && API.onOfficer(o.k); cops[o.k] = a;
  });
  // 点击角色身体
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(); let down = null;
  renderer.domElement.addEventListener('pointerdown', e => (down = [e.clientX, e.clientY]));
  renderer.domElement.addEventListener('pointerup', e => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
    const r = renderer.domElement.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hits = ray.intersectObjects([...actors.values(), ...Object.values(cops)].filter(a => !a.dead).map(a => a.hit), false);
    if (hits[0]) hits[0].object.userData.actor.onClick && hits[0].object.userData.actor.onClick();
  });
  const resize = () => { const w = el.clientWidth, h = el.clientHeight; renderer.setSize(w, h); labelRenderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); };
  new ResizeObserver(resize).observe(el); resize(); resetView();
  clock = new THREE.Clock(); let blink = 0;
  renderer.setAnimationLoop(() => {
    const dt = Math.min(0.25, clock.getDelta()); blink += dt;
    { const cp = camera.position, t = controls.target, az = Math.atan2(cp.x - t.x, cp.z - t.z), pitch = Math.atan2(cp.y - t.y, Math.hypot(cp.x - t.x, cp.z - t.z)); _e.set(-pitch * 0.55, az, 0); BQ.setFromEuler(_e); }
    wander(dt);
    for (const a of actors.values()) a.update(dt);
    for (const c of Object.values(cops)) c.update(dt);
    const ph = Math.floor(blink * 3) % 2;
    sirenLights.forEach((l, i) => (l.intensity = alarmOn ? (ph === i ? 60 : 4) : 0));
    for (const [k, s] of Object.entries(signs)) if (s.beacon) { const on = hot.has(k); s.beacon.material.emissive.set(on ? (ph ? 0xff2d3a : 0x2d5bff) : 0x000000); if (on !== s.flash) { s.flash = on; s.draw(s.sub, on); } }
    controls.update(); renderer.render(scene, camera); labelRenderer.render(scene, camera);
  });
}
function resetView() {
  const asp = camera.aspect, narrow = asp < 1.1;
  controls.target.set(narrow ? 0 : 0.4, 0.5, narrow ? -2.0 : -2.2);
  const d = narrow ? 33 / Math.max(0.7, asp) : 24.5;
  camera.position.set(controls.target.x + d * 0.2, d * 0.76, controls.target.z + d * 0.62);
  controls.update();
}

/* ---------------- 对外接口 ---------------- */
const MAXZ = 8;
function sync(list, spawn) {
  const want = new Map(), perZone = {}, over = {};
  list.forEach(it => { perZone[it.zone] = (perZone[it.zone] || 0) + 1; if (perZone[it.zone] <= MAXZ || spawn.has(it.id) || actors.has(it.id)) want.set(it.id, it); else over[it.zone] = (over[it.zone] || 0) + 1; });
  for (const [id, a] of actors) if (!want.has(id) && !a.leaving) { a.remove(); actors.delete(id); }
  for (const it of want.values()) {
    let a = actors.get(it.id); const zone = ZONES[it.zone];
    if (a && a.leaving) continue;
    const label = `<span>${it.tag}</span><small>${it.amt}</small>`;
    let prev = null;
    if (a && !a.busy && (a.cur !== it.cur || a.strong !== it.strong || Math.abs(a.s - it.s) > 0.05)) { prev = { x: a.x, z: a.z, zone: a.zone }; a.remove(); actors.delete(it.id); a = null; }
    if (!a) {
      const hs = 0.94 + 0.1 * Math.min(1, it.s - 1), wd = it.strong ? 1.32 : 1 + 0.22 * Math.min(1, it.s - 1);
      a = new Actor({ kind: 'prisoner', cur: it.cur, label, scale: hs, wide: wd });
      Object.assign(a, { id: it.id, zone: it.zone, cur: it.cur, strong: it.strong, s: it.s, isInc: it.inc, tagText: it.tag, zoneTitle: it.zoneTitle });
      a.onClick = () => API.onPick && API.onPick(it.id); a.el.title = it.title;
      actors.set(it.id, a);
      if (prev) { a.place(prev.x, prev.z); a.zone = prev.zone; if (prev.zone !== it.zone) moveZone(a, zone); }
      else if (spawn.has(it.id)) intake(a, zone);
      else { const [x, z] = randIn(zone.rect); a.place(x, z); }
    } else {
      a.el.querySelector('.s3-tag').innerHTML = label; a.el.title = it.title; a.tagText = it.tag; a.zoneTitle = it.zoneTitle;
      if (a.zone !== it.zone && !a.busy) moveZone(a, zone); else if (a.zone !== it.zone) a.zone = it.zone;
    }
  }
  for (const k of Object.keys(ZONES)) { const n = perZone[k] || 0, o = over[k] || 0; const sub = n ? `${n} 名${o ? ` (+${o} 在走廊)` : ''}` : (k === 'vault' ? '空' : '空 ✔'); if (signs[k] && signs[k].sub !== sub) { signs[k].sub = sub; signs[k].draw(sub, signs[k].flash); } }
}
window.Scene3D = {
  sync, resetView: () => resetView(), _dbg: { actors, cops, findPath, free: (x, z) => free(cOf(x), rOf(z)) },
  speak(k, txt, ms) { const c = cops[k] || cops.acct; if (c) c.say(txt, ms); },
  release(id) { const a = actors.get(id); if (a && !a.leaving) release(a); },
  setAlarm(on, hotList) { alarmOn = on; hot = new Set(hotList); },
  set onPick(f) { API.onPick = f; }, set onOfficer(f) { API.onOfficer = f; },
};
const elHost = document.getElementById('scene3d');
init(elHost).then(() => { elHost.classList.add('ready'); window.__onSceneReady && window.__onSceneReady(); })
  .catch(err => { console.error(err); const m = document.getElementById('sceneMsg'); if (m) m.innerHTML = '⚠ 3D 警局载入失败：' + (err && err.message || err) + '<br>第一次打开需要联网下载 3D 模型（约 3MB）。账本功能不受影响。'; });
