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
const HUB = [1.0, 5.6];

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
Object.values(DESKS).forEach(([x, z]) => { block(x - 0.85, z - 0.42, x + 0.85, z + 0.42); block(x - 1.6, z - 1.53, x + 1.6, z - 1.37); });
block(HUB[0] - 0.8, HUB[1] - 0.8, HUB[0] + 0.8, HUB[1] + 0.8); block(8.3, 6.7, 10.9, 7.9); block(9.1, 5.75, 10.1, 6.45);
// 摆设
block(-11.9, -3.6, -11.2, -1.4); block(-11.8, 2.2, -11.0, 3.0); block(11.2, 0.2, 11.9, 3.2); block(-11.8, 7.0, -11.0, 7.8); block(11.0, 7.0, 11.8, 7.8); block(6.95, -7.8, 7.75, -7.0);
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
let alarmOn = false, hot = new Set(), sirenLights = [];
const API = { onPick: null, onOfficer: null };

/* ---------------- 房间：夜景城市里的玻璃办公层 ---------------- */
// 每个场景（房间）：名称、颜色、标签位置、镜头对准点
const ROOMS = [
  { k: 'MYR-need', ic: '🟦', name: '马币 · 必要监狱', c: '#4f8cff', carpet: 0x1d3a86, at: [ZONES['MYR-need'].cx, 3.5, -6.1], look: [ZONES['MYR-need'].cx, -6.0], cop: 'inv' },
  { k: 'MYR-want', ic: '🟦', name: '马币 · 不必要监狱', c: '#b06cff', carpet: 0x4a2378, at: [ZONES['MYR-want'].cx, 3.5, -6.1], look: [ZONES['MYR-want'].cx, -6.0], cop: 'inv' },
  { k: 'SGD-need', ic: '🟧', name: '新币 · 必要监狱', c: '#f2a541', carpet: 0x7a4a1c, at: [ZONES['SGD-need'].cx, 3.5, -6.1], look: [ZONES['SGD-need'].cx, -6.0], cop: 'expc' },
  { k: 'SGD-want', ic: '🟧', name: '新币 · 不必要监狱', c: '#ff4d6d', carpet: 0x6e1a30, at: [ZONES['SGD-want'].cx, 3.5, -6.1], look: [ZONES['SGD-want'].cx, -6.0], cop: 'expc' },
  { k: 'vault', ic: '💰', name: '存款候审室 · 金库', c: '#f2c94c', carpet: 0x4a3a12, at: [10, 3.5, -4.9], look: [10, -4.9], cop: 'vault' },
  { k: 'insp', ic: '🔍', name: '盘查组', c: '#38d0c8', carpet: 0x124a4a, at: [-8.6, 2.6, -0.4], look: [-8.6, 0.6], cop: 'insp', desk: 1 },
  { k: 'inv', ic: '🕵', name: '调查分类组', c: '#8f7bff', carpet: 0x2c2470, at: [-4.6, 2.6, -0.4], look: [-4.6, 0.6], cop: 'inv', desk: 1 },
  { k: 'acct', ic: '🧮', name: '会计室', c: '#33c27f', carpet: 0x174a33, at: [-0.6, 2.6, -0.4], look: [-0.6, 0.6], cop: 'acct', desk: 1 },
  { k: 'expc', ic: '🚨', name: '开销登记处', c: '#ff6b70', carpet: 0x5a1c24, at: [3.4, 2.6, -0.4], look: [3.4, 0.6], cop: 'expc', desk: 1 },
  { k: 'depc', ic: '💵', name: '存款登记处', c: '#f2c94c', carpet: 0x4f3d10, at: [6.6, 2.6, 2.4], look: [6.6, 3.0], cop: 'depc', desk: 1 },
  { k: 'town', ic: '🏘', name: '外面的小区', c: '#7ee0a0', at: [-26.5, 4.6, -7.4], look: [-26.5, -2.2], cop: 'insp' },
  { k: 'hub', ic: '🚔', name: '所长指挥中枢', c: '#ffd166', at: [HUB[0], 3.4, HUB[1]], look: [HUB[0], HUB[1]], cop: 'acct' },
];
const roomEls = {};
let hubParts = null;

function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
const box = (w, h, d, mat, x, y, z, parent = scene) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m; };
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0.05, ...o });
let GLASS, FRAME;
// 玻璃墙：一片玻璃 + 上下框 + 竖框
function glassWall(x0, z0, x1, z1, h = 2.9, posts = 2) {
  const len = Math.hypot(x1 - x0, z1 - z0), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, ang = Math.atan2(z1 - z0, x1 - x0);
  const g = new THREE.Group(); g.position.set(cx, 0, cz); g.rotation.y = -ang; scene.add(g);
  const p = new THREE.Mesh(new THREE.BoxGeometry(len, h, 0.04), GLASS); p.position.y = h / 2; p.renderOrder = 2; g.add(p);
  box(len, 0.06, 0.08, FRAME, 0, h, 0, g).castShadow = false; box(len, 0.08, 0.1, FRAME, 0, 0.04, 0, g).castShadow = false;
  const n = Math.max(1, Math.round(len / posts));
  for (let i = 0; i <= n; i++) box(0.06, h, 0.08, FRAME, -len / 2 + (len * i) / n, h / 2, 0, g).castShadow = false;
  return g;
}
function carpet(x0, z0, x1, z1, color) {
  const col = new THREE.Color(color), lite = col.clone().lerp(new THREE.Color(0xffffff), 0.35);
  const tex = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#' + lite.getHexString(); g.fillRect(0, 0, w, h);
    g.fillStyle = '#' + col.getHexString(); g.fillRect(18, 18, w - 36, h - 36);
    g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = 3; g.strokeRect(30, 30, w - 60, h - 60);
    for (let i = 0; i < 1400; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.12})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), std(0xffffff, { map: tex, roughness: 0.95, emissive: col, emissiveIntensity: 0.12 }));
  m.rotation.x = -Math.PI / 2; m.position.set((x0 + x1) / 2, 0.008, (z0 + z1) / 2); m.receiveShadow = true; scene.add(m); return m;
}
function skyline() {
  // 远处的城市：亮着窗灯的大楼，镜头前方的楼都在地板以下，不挡视线
  const texs = [0, 1, 2, 3].map(s => { const t = canvasTex(64, 128, (g, w, h) => {
    g.fillStyle = ['#151a26', '#121722', '#191d2b', '#10141e'][s]; g.fillRect(0, 0, w, h);
    for (let r = 0; r < 16; r++) for (let c = 0; c < 6; c++) { const on = Math.random() < 0.38; g.fillStyle = on ? pick(['#ffd58a', '#ffe9b8', '#f6b860', '#bcd6ff']) : 'rgba(80,95,130,.25)'; g.fillRect(4 + c * 10, 4 + r * 7.8, 6, 4.4); }
  }); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; });
  const mats = texs.map(t => new THREE.MeshBasicMaterial({ map: t }));
  for (let i = 0; i < 120; i++) {
    const a = Math.random() * Math.PI * 2, r = 34 + Math.random() * 40, x = Math.cos(a) * r * 1.25, z = Math.sin(a) * r;
    const w = 3 + Math.random() * 6, d = 3 + Math.random() * 6;
    let top = z < -10 ? -6 + Math.random() * 34 : z < 4 ? -8 + Math.random() * 22 : -20 + Math.random() * 14;
    if (Math.abs(x) < 16 && z > 4) top = Math.min(top, -6);
    if (x > -52 && x < -8 && z > -20 && z < 22) top = Math.min(top, -3);   // 小区那一块不要被大楼挡住
    const h = top + 60;
    const geo = new THREE.BoxGeometry(w, h, d), uv = geo.attributes.uv;
    for (let j = 0; j < uv.count; j++) uv.setXY(j, uv.getX(j) * Math.max(1, Math.round(w / 3)), uv.getY(j) * Math.max(1, Math.round(h / 7)));
    const m = new THREE.Mesh(geo, mats[i % 4]); m.position.set(x, top - h / 2, z); scene.add(m);
  }
}
function buildRoom() {
  GLASS = new THREE.MeshStandardMaterial({ color: 0xa9cfff, transparent: true, opacity: 0.13, roughness: 0.05, metalness: 0.3, depthWrite: false });
  FRAME = std(0xc9ced8, { metalness: 0.7, roughness: 0.3 });
  skyline();
  // 漂浮的楼层：黑色亮面地板 + 金色边线
  const floorTex = canvasTex(512, 512, (g, w, h) => { g.fillStyle = '#1b1e26'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(255,255,255,.05)'; g.lineWidth = 2; for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 128, 0); g.lineTo(i * 128, h); g.stroke(); g.beginPath(); g.moveTo(0, i * 128); g.lineTo(w, i * 128); g.stroke(); } });
  floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping; floorTex.repeat.set(12, 8);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(X1 - X0, Z1 - Z0), std(0xffffff, { map: floorTex, roughness: 0.28, metalness: 0.35 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  box(X1 - X0 + 0.4, 0.6, Z1 - Z0 + 0.4, std(0x0d0f14, { roughness: 0.6 }), 0, -0.31, 0).receiveShadow = false;
  const goldLine = std(0xd4af37, { emissive: 0xb8860b, emissiveIntensity: 0.9, metalness: 0.8, roughness: 0.3 });
  box(X1 - X0 + 0.4, 0.05, 0.08, goldLine, 0, 0.02, Z1 + 0.2); box(X1 - X0 + 0.4, 0.05, 0.08, goldLine, 0, 0.02, Z0 - 0.2);
  box(0.08, 0.05, Z1 - Z0 + 0.4, goldLine, X0 - 0.2, 0.02, 0); box(0.08, 0.05, Z1 - Z0 + 0.4, goldLine, X1 + 0.2, 0.02, 0);
  // 走道金线：入口 → 指挥中枢 → 各部门
  [[-11.2, 5.2, HUB[0], 5.2], [-8.6, 2.0, -8.6, 5.2], [HUB[0], 5.2, 6.6, 5.2], [-6.6, -2.4, 9.0, -2.4]].forEach(([a, b, c, d]) => { const l = Math.hypot(c - a, d - b); const m = box(l, 0.012, 0.05, goldLine, (a + c) / 2, 0.006, (b + d) / 2); m.rotation.y = -Math.atan2(d - b, c - a); m.castShadow = m.receiveShadow = false; });
  // 外墙：玻璃幕墙（左边留入口）
  glassWall(X0, Z0, X1, Z0, 3.2, 2.4);
  glassWall(X0, Z0, X0, 4.3, 3.0, 2.4); glassWall(X0, 6.1, X0, Z1, 3.0, 2.4);
  glassWall(X1, -1.8, X1, Z1, 3.0, 2.4);
  // 监狱：彩色地毯 + 玻璃隔间 + 正面铁栏
  const barMat = std(0xd5dae2, { metalness: 0.85, roughness: 0.25 });
  const barGeo = new THREE.CylinderGeometry(0.026, 0.026, 2.7, 8);
  const barPos = [];
  ROOMS.slice(0, 4).forEach(R => {
    const z = ZONES[R.k];
    carpet(z.x0 + 0.08, Z0, z.x1 - 0.08, CELL_FRONT, R.carpet);
    const stripe = new THREE.Mesh(new THREE.PlaneGeometry(z.x1 - z.x0 - 0.2, 0.22), std(z.cur === 'SGD' ? 0xf28c28 : 0x2f7fd8, { emissive: z.cur === 'SGD' ? 0xf28c28 : 0x2f7fd8, emissiveIntensity: 0.6 })); stripe.rotation.x = -Math.PI / 2; stripe.position.set(z.cx, 0.012, CELL_FRONT + 0.25); scene.add(stripe);
    box(3.2, 0.08, 0.45, std(0x9aa3ad, { metalness: 0.7, roughness: 0.35 }), z.cx, 0.45, -7.7); box(0.06, 0.45, 0.06, barMat, z.cx - 1.4, 0.22, -7.7); box(0.06, 0.45, 0.06, barMat, z.cx + 1.4, 0.22, -7.7);
    for (let x = z.x0 + 0.12; x < z.x1 - 0.05; x += 0.22) { if (Math.abs(x - z.cx) < 0.62) continue; barPos.push([x, CELL_FRONT]); }
    box(z.x1 - z.x0, 0.08, 0.1, barMat, z.cx, 2.72, CELL_FRONT); box(z.cx - 0.62 - z.x0, 0.06, 0.06, barMat, (z.x0 + z.cx - 0.62) / 2, 1.1, CELL_FRONT); box(z.x1 - z.cx - 0.62, 0.06, 0.06, barMat, (z.x1 + z.cx + 0.62) / 2, 1.1, CELL_FRONT);
    const door = new THREE.Group(); door.position.set(z.cx - 0.62, 0, CELL_FRONT); door.rotation.y = -1.9; scene.add(door);
    for (let i = 0; i < 6; i++) { const b = new THREE.Mesh(barGeo, barMat); b.position.set(0.1 + i * 0.2, 1.35, 0); b.castShadow = true; door.add(b); }
    box(1.2, 0.08, 0.06, barMat, 0.6, 2.6, 0, door); box(1.2, 0.08, 0.06, barMat, 0.6, 1.1, 0, door);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(z.x1 - z.x0 - 0.6, 0.05, 0.16), new THREE.MeshBasicMaterial({ color: new THREE.Color(R.c) })); lamp.position.set(z.cx, 2.9, (CELL_FRONT + Z0) / 2); scene.add(lamp); R.lamp = lamp;
  });
  const bars = new THREE.InstancedMesh(barGeo, barMat, barPos.length); const m4 = new THREE.Matrix4();
  barPos.forEach(([x, z], i) => { m4.makeTranslation(x, 1.35, z); bars.setMatrixAt(i, m4); }); bars.castShadow = true; scene.add(bars);
  CELL_EDGES.forEach(x => glassWall(x, Z0, x, CELL_FRONT, 2.9, 1.9));
  // 金库房
  carpet(8.08, Z0, X1, -1.8, 0x4a3a12);
  const steelWall = std(0x2a2f3a, { metalness: 0.5, roughness: 0.45 });
  box(0.16, 3.0, 3.7, steelWall, 8, 1.5, -6.15); box(0.16, 3.0, 1.0, steelWall, 8, 1.5, -2.3); box(0.16, 0.5, 1.5, steelWall, 8, 2.75, -3.55);
  box(0.2, 3.0, 6.4, steelWall, X1 + 0.1, 1.5, -4.9);
  glassWall(8.0, -1.8, X1, -1.8, 2.7, 2);
  const steel = std(0xaab3bd, { metalness: 0.9, roughness: 0.28 });
  const vd = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 0.35, 48), steel); vd.rotation.x = Math.PI / 2; vd.position.set(10, 1.45, -7.82); vd.castShadow = true; scene.add(vd);
  const goldM = std(0xd4af37, { metalness: 0.9, roughness: 0.25, emissive: 0x3a2800 });
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.2, 24), goldM); hub.rotation.x = Math.PI / 2; hub.position.set(10, 1.45, -7.55); scene.add(hub);
  for (let i = 0; i < 3; i++) { const s = box(1.2, 0.07, 0.07, goldM, 10, 1.45, -7.5); s.rotation.z = i * Math.PI / 3; }
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.08, 12, 48), std(0x6b737c, { metalness: 0.9, roughness: 0.3 })); ring.position.set(10, 1.45, -7.68); scene.add(ring);
  const gold = std(0xe6b422, { metalness: 0.95, roughness: 0.22, emissive: 0x5a3c00 });
  for (let i = 0; i < 9; i++) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.05, 20), gold); c.position.set(11.3 - (i % 3) * 0.36, 0.03 + Math.floor(i / 3) * 0.05, -6.9 + (i % 2) * 0.1); c.castShadow = true; scene.add(c); }
  box(0.7, 0.45, 0.45, gold, 11.25, 0.23, -5.8);
  // 部门小隔间：彩色地毯 + 后面和两侧的矮玻璃 + 办公桌
  const deskTop = std(0xb88a5a, { roughness: 0.5 }), deskBody = std(0x2a2f3a), screen = std(0x0b1220, { emissive: 0x2a5ad0, emissiveIntensity: 1.1 }), chairMat = std(0x1d2230);
  ROOMS.filter(R => R.desk).forEach(R => {
    const [x, z] = DESKS[R.k], bz = z - 1.45;
    carpet(x - 1.6, bz, x + 1.6, z + 1.1, R.carpet);
    glassWall(x - 1.6, bz, x + 1.6, bz, 1.25, 1.6); glassWall(x - 1.6, bz, x - 1.6, bz + 0.85, 1.25, 1); glassWall(x + 1.6, bz, x + 1.6, bz + 0.85, 1.25, 1);
    box(1.7, 0.06, 0.84, deskTop, x, 0.76, z); box(1.66, 0.72, 0.06, deskBody, x, 0.38, z + 0.38); box(0.06, 0.72, 0.8, deskBody, x - 0.8, 0.38, z); box(0.06, 0.72, 0.8, deskBody, x + 0.8, 0.38, z);
    box(0.6, 0.38, 0.04, screen, x - 0.25, 1.12, z + 0.18); box(0.06, 0.18, 0.06, deskBody, x - 0.25, 0.88, z + 0.2); box(0.4, 0.02, 0.15, std(0x222831), x - 0.25, 0.8, z - 0.05);
    box(0.3, 0.04, 0.22, std(0xf5f5f5), x + 0.45, 0.8, z - 0.05);
    box(0.5, 0.08, 0.5, chairMat, x + 0.62, 0.48, z - 0.95); box(0.5, 0.55, 0.07, chairMat, x + 0.62, 0.8, z - 1.2); box(0.08, 0.45, 0.08, chairMat, x + 0.62, 0.22, z - 0.95);
  });
  // 指挥中枢：发光球 + 旋转光环 + 连到各个房间的光线
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.9, 0.25, 40), std(0x2a2f3a, { metalness: 0.8, roughness: 0.3 })); base.position.set(HUB[0], 0.12, HUB[1]); scene.add(base);
  const glowRing = new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.035, 8, 64), new THREE.MeshBasicMaterial({ color: 0xffc64d })); glowRing.rotation.x = Math.PI / 2; glowRing.position.set(HUB[0], 0.03, HUB[1]); scene.add(glowRing);
  const orb = new THREE.Mesh(new THREE.SphereGeometry(0.45, 32, 24), new THREE.MeshBasicMaterial({ color: 0xffe2a0 })); orb.position.set(HUB[0], 1.7, HUB[1]); scene.add(orb);
  const halo = new THREE.Mesh(new THREE.SphereGeometry(0.75, 24, 16), new THREE.MeshBasicMaterial({ color: 0xffb84d, transparent: true, opacity: 0.18, depthWrite: false })); halo.position.copy(orb.position); scene.add(halo);
  const spin = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.025, 8, 64), new THREE.MeshBasicMaterial({ color: 0xffd98a })); spin.position.copy(orb.position); scene.add(spin);
  const pl = new THREE.PointLight(0xffc670, 8, 9, 1.5); pl.position.set(HUB[0], 2.2, HUB[1]); scene.add(pl);
  const links = ROOMS.filter(R => R.k !== 'hub' && R.k !== 'town').map(R => {
    const a = orb.position.clone(), b = new THREE.Vector3(R.at[0], R.at[1] - 0.6, R.at[2]), mid = a.clone().lerp(b, 0.5); mid.y += 2.6;
    const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(40)), new THREE.LineBasicMaterial({ color: new THREE.Color(R.c), transparent: true, opacity: 0.38 })); scene.add(line);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(R.c) })); scene.add(dot);
    return { curve, dot, t: Math.random(), sp: 0.12 + Math.random() * 0.1, line };
  });
  hubParts = { orb, halo, spin, links };
  // 摆设
  const pot = std(0x3a3f4a), leaf = std(0x2f7d46, { roughness: 0.9 });
  [[-11.4, 7.4], [11.4, 7.4], [7.35, -7.4], [-11.4, 2.6]].forEach(([x, z]) => { box(0.5, 0.5, 0.5, pot, x, 0.25, z); const p = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10), leaf); p.position.set(x, 1.0, z); p.scale.y = 1.4; p.castShadow = true; scene.add(p); });
  const cab = std(0x3a414e, { metalness: 0.4, roughness: 0.5 });
  for (let i = 0; i < 3; i++) box(0.6, 1.35, 0.7, cab, -11.55, 0.68, -3.2 + i * 0.75);
  box(0.6, 1.1, 2.9, cab, 11.55, 0.55, 1.7);
  box(0.4, 1.1, 0.4, std(0xe8eef5), 11.5, 0.55, 3.8); const jug = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.42, 16), new THREE.MeshStandardMaterial({ color: 0x7cc4ff, transparent: true, opacity: 0.6 })); jug.position.set(11.5, 1.32, 3.8); scene.add(jug);
  // 沙发休息区（右前方）
  const sofa = std(0x22305a, { roughness: 0.8 });
  box(2.4, 0.45, 0.8, sofa, 9.6, 0.23, 7.2); box(2.4, 0.5, 0.2, sofa, 9.6, 0.6, 7.6); box(0.9, 0.42, 0.6, std(0xb88a5a), 9.6, 0.21, 6.1);
  const mat = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 2), std(0x2a2f3a)); mat.rotation.x = -Math.PI / 2; mat.position.set(-11.1, 0.009, 5.2); scene.add(mat);
  const exitTex = canvasTex(256, 96, (g, w, h) => { g.fillStyle = '#0d7a3a'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.font = 'bold 50px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('入口 / 出口', w / 2, h / 2); });
  const ex = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.5), new THREE.MeshBasicMaterial({ map: exitTex })); ex.rotation.y = Math.PI / 2; ex.position.set(X0 + 0.05, 2.75, 5.2); scene.add(ex);
  // 房间标签（点击 → 镜头飞过去看这个场景）
  ROOMS.forEach(R => {
    const el = document.createElement('div'); el.className = 's3-room'; el.style.setProperty('--c', R.c);
    el.innerHTML = `<div class="r1"><span>${R.ic}</span><b>${R.name}</b><span class="ck"></span></div><div class="bar"><i></i></div><div class="sub"></div>`;
    el.addEventListener('pointerdown', e => e.stopPropagation());
    el.addEventListener('click', e => { e.stopPropagation(); focus(R.k); });
    const o = new CSS2DObject(el); o.position.set(...R.at); scene.add(o); roomEls[R.k] = el;
  });
}

/* ---------------- 角色（真人照片 + 真人走路动画，始终面向镜头） ---------------- */
const TEX = {};
const PLANE = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
const BQ = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ');
let SHADOW_MAT;
function texFor(key) { const t = TEX[key].clone(); t.needsUpdate = true; return t; }
class Actor {
  constructor({ kind, cur, idle, label, scale = 1, wide = 1, still = false }) {
    this.kind = kind; this.path = []; this.speed = 1.4; this.busy = false; this.trail = []; this.follow = null; this.wanderT = 1 + Math.random() * 4; this.dead = false;
    this.walkKey = still ? idle : kind === 'prisoner' ? 'w_pr_' + cur.toLowerCase() : 'w_cop';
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
    if (n === 1) { this.body.position.y = walk ? Math.abs(Math.sin(this.ft * 0.6)) * 0.07 : 0; this.body.rotation.z = 0; }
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

/* ---------------- 外面的小区：商店、银行、住家、居民；获释的犯人在这里生活 ---------------- */
const TOWN = [-37, -6.6, -15.5, 8.6];         // 可以自由走动的广场（四周是房子、路边摆设）
const SHOPS = [
  { k: 'food', name: '🍜 食阁 · 咖啡店', c: '#ff9f43', cats: ['餐饮'] },
  { k: 'mart', name: '🛒 超市', c: '#33c27f', cats: ['日用超市'] },
  { k: 'mall', name: '🛍 购物商场', c: '#ff5fa2', cats: ['购物'] },
  { k: 'fun', name: '🎬 电影院 · 旅行社', c: '#b06cff', cats: ['娱乐旅行', '学习'] },
  { k: 'clinic', name: '💊 诊所 · 药房', c: '#4fd1ff', cats: ['医疗'] },
  { k: 'bank', name: '🏦 银行 · 汇款', c: '#f2c94c', cats: ['转账', '保险', '人情'] },
];
SHOPS.forEach((s, i) => { s.x = -36.2 + i * 3.9; s.door = [s.x, -6.4]; });
const HOUSES = [[-40.2, -3.0], [-40.2, 1.6], [-40.2, 6.2]].map(([x, z], i) => ({ x, z, door: [-37.3, z] }));
const BUS = [-30, 9.3];
const townies = new Map();   // 已释放的犯人 id -> Actor
const residents = [];
function doorFor(cat) {
  if (cat === '交通') return [BUS[0] + (Math.random() - 0.5) * 2, BUS[1] - 0.8];
  const s = SHOPS.find(s => s.cats.includes(cat)); if (s) return s.door;
  return pick(HOUSES).door;      // 住房、水电、其他……回家
}
function randTown() { return [TOWN[0] + Math.random() * (TOWN[2] - TOWN[0]), TOWN[1] + Math.random() * (TOWN[3] - TOWN[1])]; }
function buildTown() {
  // 地面：铺砖广场 + 马路
  const pave = canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#3a3d46'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 3; for (let i = 0; i <= 8; i++) { g.beginPath(); g.moveTo(i * 32, 0); g.lineTo(i * 32, h); g.stroke(); g.beginPath(); g.moveTo(0, i * 32); g.lineTo(w, i * 32); g.stroke(); } for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.04})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); } });
  pave.wrapS = pave.wrapT = THREE.RepeatWrapping; pave.repeat.set(16, 14);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(31.6, 28), std(0xffffff, { map: pave, roughness: 0.85 })); ground.rotation.x = -Math.PI / 2; ground.position.set(-28.6, -0.005, 1); ground.receiveShadow = true; scene.add(ground);
  box(31.6, 1.2, 28, std(0x0d0f14), -28.6, -0.62, 1).receiveShadow = false;
  const road = new THREE.Mesh(new THREE.PlaneGeometry(31.6, 3.2), std(0x1c1e24, { roughness: 0.9 })); road.rotation.x = -Math.PI / 2; road.position.set(-28.6, 0.004, 11.8); scene.add(road);
  for (let x = -43; x < -13; x += 2.4) { const d = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.12), new THREE.MeshBasicMaterial({ color: 0xe8e2c8 })); d.rotation.x = -Math.PI / 2; d.position.set(x, 0.008, 11.8); scene.add(d); }
  // 连接派出所入口的步道
  const walk = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 1.8), std(0x55505a)); walk.rotation.x = -Math.PI / 2; walk.position.set(-13.9, 0.006, 5.2); scene.add(walk);
  // 商店：一排店面，招牌会发光
  SHOPS.forEach(s => {
    const wallM = std(0x2a2e38, { roughness: 0.7 });
    box(3.6, 3.2, 3, wallM, s.x, 1.6, -8.4);
    const win = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 1.7), new THREE.MeshBasicMaterial({ color: new THREE.Color(s.c).lerp(new THREE.Color(0xfff4d6), 0.65) })); win.position.set(s.x, 1.25, -6.88); scene.add(win);
    const door = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.9), new THREE.MeshBasicMaterial({ color: 0x14161c })); door.position.set(s.x + 0.8, 0.95, -6.87); scene.add(door);
    const awn = box(3.7, 0.12, 0.9, std(new THREE.Color(s.c).getHex(), { emissive: new THREE.Color(s.c), emissiveIntensity: 0.25 }), s.x, 2.4, -6.5); awn.rotation.x = 0.25;
    const sign = canvasTex(512, 112, (g, w, h) => { g.fillStyle = '#0d0f16'; g.fillRect(0, 0, w, h); g.strokeStyle = s.c; g.lineWidth = 8; g.strokeRect(4, 4, w - 8, h - 8); g.fillStyle = '#fff'; g.font = 'bold 50px "Microsoft YaHei","PingFang SC",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s.name, w / 2, h / 2 + 2); });
    const sg = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 0.74), new THREE.MeshBasicMaterial({ map: sign })); sg.position.set(s.x, 2.95, -6.86); scene.add(sg);
  });
  // 住家：斜屋顶的小房子
  HOUSES.forEach((h, i) => {
    const col = [0xe9dcc4, 0xc9d8e6, 0xe6c9c9][i];
    box(3.2, 2.4, 3.6, std(col, { roughness: 0.8 }), h.x, 1.2, h.z);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(2.9, 1.5, 4), std(0x8a3b2a, { roughness: 0.7 })); roof.position.set(h.x, 3.15, h.z); roof.rotation.y = Math.PI / 4; roof.scale.set(1, 1, 1.15); roof.castShadow = true; scene.add(roof);
    const lit = new THREE.MeshBasicMaterial({ color: 0xffd58a });
    [-0.9, 0.9].forEach(dz => { const w = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.7), lit); w.rotation.y = Math.PI / 2; w.position.set(h.x + 1.61, 1.5, h.z + dz); scene.add(w); });
    const dr = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 1.6), std(0x5a3a22)); dr.rotation.y = Math.PI / 2; dr.position.set(h.x + 1.61, 0.8, h.z); scene.add(dr);
  });
  const homeSign = canvasTex(256, 80, (g, w, h) => { g.fillStyle = '#0d0f16'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffd58a'; g.font = 'bold 40px "Microsoft YaHei",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('🏠 住宅区', w / 2, h / 2 + 2); });
  const hs = new THREE.Mesh(new THREE.PlaneGeometry(2, 0.62), new THREE.MeshBasicMaterial({ map: homeSign })); hs.rotation.y = Math.PI / 2; hs.position.set(-38.4, 2.2, 8.4); scene.add(hs);
  // 巴士站、路灯、树、长椅
  const steel = std(0x9aa3ad, { metalness: 0.7, roughness: 0.35 });
  box(3, 0.08, 1.2, std(0x3a7bd5, { emissive: 0x1a3a7a, emissiveIntensity: 0.6 }), BUS[0], 2.3, BUS[1]); box(0.08, 2.3, 0.08, steel, BUS[0] - 1.4, 1.15, BUS[1] + 0.5); box(0.08, 2.3, 0.08, steel, BUS[0] + 1.4, 1.15, BUS[1] + 0.5);
  box(2.4, 0.08, 0.5, std(0x6b4a2f), BUS[0], 0.5, BUS[1] + 0.3);
  const busSign = canvasTex(256, 64, (g, w, h) => { g.fillStyle = '#3a7bd5'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.font = 'bold 36px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('🚌 巴士站', w / 2, h / 2); });
  const bsg = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.4), new THREE.MeshBasicMaterial({ map: busSign })); bsg.position.set(BUS[0], 2.6, BUS[1] - 0.62); scene.add(bsg);
  const lampHead = new THREE.MeshBasicMaterial({ color: 0xffe2a0 });
  [[-36, 9.6], [-24, 9.6], [-18, 9.6], [-38, -5.6], [-16, -5.6]].forEach(([x, z]) => { box(0.1, 3.2, 0.1, std(0x2a2e38, { metalness: 0.6 }), x, 1.6, z); const b = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), lampHead); b.position.set(x, 3.3, z); scene.add(b); });
  const leaf = std(0x2f7d46, { roughness: 0.9 }), trunk = std(0x5a3a22);
  [[-34, 9.8], [-27, 9.8], [-21, 9.8], [-15.5, 9.8], [-39, 9.5]].forEach(([x, z]) => { box(0.2, 1.2, 0.2, trunk, x, 0.6, z); const p = new THREE.Mesh(new THREE.SphereGeometry(0.9, 14, 10), leaf); p.position.set(x, 1.9, z); p.castShadow = true; scene.add(p); });
  [[-32.5, 9.4], [-19.5, 9.4]].forEach(([x, z]) => { box(1.6, 0.08, 0.45, std(0x6b4a2f), x, 0.45, z); box(1.6, 0.4, 0.06, std(0x6b4a2f), x, 0.7, z + 0.22); });
}
function spawnResidents() {
  for (let i = 1; i <= 8; i++) {
    const a = new Actor({ kind: 'resident', idle: 'c' + i, still: true, label: '' });
    const [x, z] = randTown(); a.place(x, z); a.home = pick(HOUSES).door; a.wanderT = Math.random() * 6; a.speed = 0.7;
    a.onClick = () => a.say(pick(['今天的咖啡又涨价了…', '我刚从超市出来！', '那些获释的家伙，都是你花掉的钱吧？', '存钱要趁早啊！', '巴士怎么还不来…', '周末去商场逛逛？还是算了，省点钱。']), 2600);
    residents.push(a);
  }
}
// 小区里的人：随机散步，或者走去对应的商店 / 回家，进门后消失一会儿再出来
function townWander(dt) {
  for (const a of [...residents, ...townies.values()]) {
    if (a.dead || a.busy || a.path.length || a.inside) continue;
    a.wanderT -= dt; if (a.wanderT > 0) continue;
    a.wanderT = 3 + Math.random() * 7;
    const r = Math.random(), goDoor = a.townCat ? r < 0.45 : r < 0.3;
    const t = goDoor ? (a.townCat ? doorFor(a.townCat) : (Math.random() < 0.5 ? pick(SHOPS).door : a.home)) : randTown();
    const sp = a.freed ? 1.0 : 0.7;
    a.walkLine([[t[0] + (Math.random() - 0.5) * 0.4, t[1] + (goDoor ? 0 : (Math.random() - 0.5) * 0.4)]], sp).then(() => {
      if (!goDoor || a.dead || Math.random() < 0.4) return;
      a.inside = true; a.root.visible = false;
      setTimeout(() => { if (a.dead) return; a.root.visible = true; a.inside = false; a.wanderT = 2 + Math.random() * 4; }, 3000 + Math.random() * 6000);
    });
  }
}
function makeTownie(it, from) {
  const a = from || new Actor({ kind: 'prisoner', cur: it.cur, label: '' });
  a.freed = true; a.townCat = it.cat; a.busy = false; a.leaving = false; a.id = it.id; a.cur = it.cur;
  a.el.classList.add('freed'); a.el.querySelector('.s3-tag').innerHTML = `<span>✅ ${it.tag}</span><small>${it.amt}</small>`; a.el.title = it.title;
  a.onClick = () => API.onPick && API.onPick(it.id);
  townies.set(it.id, a); return a;
}
function syncTown(town) {
  const want = new Map(town.map(it => [it.id, it]));
  for (const [id, a] of townies) if (!want.has(id)) { a.remove(); townies.delete(id); }
  for (const it of town) {
    const a = townies.get(it.id);
    if (a) { a.townCat = it.cat; a.el.querySelector('.s3-tag').innerHTML = `<span>✅ ${it.tag}</span><small>${it.amt}</small>`; continue; }
    const p = actors.get(it.id); if (p && p.leaving) continue;      // 正在走出警局的，等它自己走到小区
    const t = makeTownie(it); const [x, z] = randTown(); t.place(x, z);
  }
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
    await p.walkTo(...zone.door, 1.3); await p.walkTo(...ENTRY_IN, 1.6); await p.walkLine([ENTRY_OUT], 1.6);
    if (p.dead) return; actors.delete(p.id);
    if (pendingTown.has(p.id)) { const it = pendingTown.get(p.id); pendingTown.delete(p.id); makeTownie(it, p); p.walkLine([[-17, 5.2], doorFor(it.cat)], 1.2); p.say('自由了！去' + (SHOPS.find(s => s.cats.includes(it.cat)) || { name: '🏠 住家' }).name.replace(/^\S+ /, '') + '…', 2500); }
    else p.remove();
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
  scene = new THREE.Scene(); scene.background = new THREE.Color(0x05070d); scene.fog = new THREE.Fog(0x070a14, 48, 120);
  camera = new THREE.PerspectiveCamera(34, 1, 0.1, 260);
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true; controls.minPolarAngle = 0.25; controls.maxPolarAngle = 1.3; controls.minDistance = 6; controls.maxDistance = 60; controls.screenSpacePanning = false;
  controls.addEventListener('start', () => (tween = null));
  controls.addEventListener('change', () => { const t = controls.target; t.x = Math.max(-40, Math.min(12, t.x)); t.z = Math.max(-10, Math.min(12, t.z)); t.y = 0.5; });
  scene.add(new THREE.HemisphereLight(0xc8d6ff, 0x1a1d26, 1.1));
  const sun = new THREE.DirectionalLight(0xfff1dc, 1.9); sun.position.set(8, 20, 12); sun.castShadow = true;
  const sm = innerWidth < 820 ? 1024 : 2048; sun.shadow.mapSize.set(sm, sm); Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 12, bottom: -12, near: 1, far: 60 }); sun.shadow.bias = -0.0004; scene.add(sun);
  const fill = new THREE.DirectionalLight(0x7d9cff, 0.6); fill.position.set(-10, 8, 6); scene.add(fill);
  ['#ff2d3a', '#2d5bff'].forEach((c, i) => { const l = new THREE.PointLight(c, 0, 14, 1.6); l.position.set(i ? 4 : -6, 3.3, -3.2); scene.add(l); sirenLights.push(l); });
  buildRoom(); buildTown(); renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true; // 房间是静态的：阴影只算一次，人物用脚下的圆形影子
  const tl = new THREE.TextureLoader();
  await Promise.all(['w_pr_sgd', 'w_pr_myr', 'w_cop', ...OFFICERS.map(o => o.img), 'c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8'].map(async k => {
    const t = await tl.loadAsync('img/' + k + '.png'); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    const frames = k.startsWith('w_') ? 8 : 1; t.userData = { frames, aspect: t.image.width / frames / t.image.height }; TEX[k] = t;
  }));
  SHADOW_MAT = new THREE.MeshBasicMaterial({ map: canvasTex(64, 64, (g, w, h) => { const r = g.createRadialGradient(32, 32, 2, 32, 32, 32); r.addColorStop(0, 'rgba(0,0,0,.55)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, w, h); }), transparent: true, depthWrite: false });
  OFFICERS.forEach(o => {
    const a = new Actor({ kind: 'cop', idle: o.img, label: `<b>${o.name}</b>` });
    a.k = o.k; a.home = o.home; a.patrolling = 0; a.place(...o.home); a.wanderT = 8 + Math.random() * 20;
    a.onClick = () => API.onOfficer && API.onOfficer(o.k); cops[o.k] = a;
  });
  spawnResidents();
  // 点击角色身体
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(); let down = null;
  renderer.domElement.addEventListener('pointerdown', e => (down = [e.clientX, e.clientY]));
  renderer.domElement.addEventListener('pointerup', e => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
    const r = renderer.domElement.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hits = ray.intersectObjects([...actors.values(), ...Object.values(cops), ...townies.values(), ...residents].filter(a => !a.dead && a.root.visible).map(a => a.hit), false);
    if (hits[0]) hits[0].object.userData.actor.onClick && hits[0].object.userData.actor.onClick();
  });
  const resize = () => { const w = el.clientWidth, h = el.clientHeight; renderer.setSize(w, h); labelRenderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); };
  new ResizeObserver(resize).observe(el); resize(); resetView();
  clock = new THREE.Clock(); let blink = 0;
  renderer.setAnimationLoop(() => {
    const dt = Math.min(0.25, clock.getDelta()); blink += dt;
    { const cp = camera.position, t = controls.target, az = Math.atan2(cp.x - t.x, cp.z - t.z), pitch = Math.atan2(cp.y - t.y, Math.hypot(cp.x - t.x, cp.z - t.z)); _e.set(-pitch * 0.55, az, 0); BQ.setFromEuler(_e); }
    wander(dt); townWander(dt);
    for (const a of actors.values()) a.update(dt);
    for (const c of Object.values(cops)) c.update(dt);
    for (const t of townies.values()) if (!actors.has(t.id)) t.update(dt);
    for (const r of residents) r.update(dt);
    const ph = Math.floor(blink * 3) % 2;
    sirenLights.forEach((l, i) => (l.intensity = alarmOn ? (ph === i ? 60 : 4) : 0));
    for (const R of ROOMS) { const on = hot.has(R.k), el = roomEls[R.k]; if (el && el.classList.contains('hot') !== on) el.classList.toggle('hot', on); if (R.lamp) R.lamp.material.color.set(on ? (ph ? 0xff2d3a : 0x2d5bff) : R.c); }
    if (hubParts) { const t = blink; hubParts.spin.rotation.set(t * 0.7, t * 1.1, 0); hubParts.halo.scale.setScalar(1 + Math.sin(t * 2.2) * 0.08); for (const L of hubParts.links) { L.t = (L.t + dt * L.sp) % 1; L.dot.position.copy(L.curve.getPoint(L.t)); } }
    if (tween) { const k = Math.min(1, (performance.now() - tween.t0) / tween.ms), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; controls.target.lerpVectors(tween.ft, tween.tt, e); camera.position.lerpVectors(tween.fp, tween.tp, e); if (k >= 1) tween = null; }
    controls.update(); renderer.render(scene, camera); labelRenderer.render(scene, camera);
  });
}
let tween = null;
function flyTo(tx, tz, d, ms = 1100) {
  const tt = new THREE.Vector3(tx, 0.5, tz), tp = new THREE.Vector3(tx + d * 0.14, d * 0.8, tz + d * 0.58);
  if (!ms) { controls.target.copy(tt); camera.position.copy(tp); controls.update(); return; }
  tween = { t0: performance.now(), ms, ft: controls.target.clone(), fp: camera.position.clone(), tt, tp };
}
function overview(ms) {
  const asp = camera.aspect, narrow = asp < 1.1;
  flyTo(narrow ? 0.2 : 0.6, narrow ? -0.6 : -1.6, narrow ? 43 / Math.max(0.7, asp) : 30, ms);
}
function resetView() { overview(0); }
let focused = null;
function focus(k) {
  const R = ROOMS.find(r => r.k === k); if (!R) return;
  focused = k; const narrow = camera.aspect < 1.1;
  flyTo(R.look[0], R.look[1] + (R.desk ? -0.2 : 0.6), (k === 'town' ? 19 : R.desk || k === 'hub' ? 10 : 11.5) * (narrow ? 1.35 : 1));
  Object.entries(roomEls).forEach(([kk, el]) => el.classList.toggle('sel', kk === k));
  const c = cops[R.cop]; if (c && API.onRoom) API.onRoom(k);
}

/* ---------------- 对外接口 ---------------- */
const MAXZ = 8;
const pendingTown = new Map();
function sync(list, spawn, town = []) {
  const want = new Map(), perZone = {}, over = {};
  for (const it of town) { const p = actors.get(it.id); if (p && p.leaving) pendingTown.set(it.id, it); }
  for (const it of list) { const t = townies.get(it.id); if (t) { t.remove(); townies.delete(it.id); } }   // 重新关押：从小区带回来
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
  for (const k of Object.keys(ZONES)) { const n = perZone[k] || 0, o = over[k] || 0, el = roomEls[k]; if (el) el.querySelector('.ck').textContent = n ? `⛓ ${n}${o ? ' +' + o : ''}` : '✓ 空'; }
  syncTown(town); if (roomEls.town) roomEls.town.querySelector('.ck').textContent = `👥 ${townies.size + residents.length}`;
}
window.Scene3D = {
  sync, resetView: () => { focused = null; Object.values(roomEls).forEach(el => el.classList.remove('sel')); overview(); }, focus, rooms: () => ROOMS.map(({ k, ic, name, c }) => ({ k, ic, name, c })),
  setInfo(info) { for (const [k, v] of Object.entries(info)) { const el = roomEls[k]; if (!el) continue; if (v.ck != null) el.querySelector('.ck').textContent = v.ck; el.querySelector('.sub').textContent = v.sub || ''; const i = el.querySelector('.bar i'); i.style.width = Math.max(0, Math.min(100, (v.pct || 0) * 100)) + '%'; i.style.background = v.barC || ''; } },
  set onRoom(f) { API.onRoom = f; }, _dbg: { actors, cops, townies, residents, findPath, free: (x, z) => free(cOf(x), rOf(z)) },
  speak(k, txt, ms) { const c = cops[k] || cops.acct; if (c) c.say(txt, ms); },
  release(id) { const a = actors.get(id); if (a && !a.leaving) release(a); },
  setAlarm(on, hotList) { alarmOn = on; hot = new Set(hotList); },
  set onPick(f) { API.onPick = f; }, set onOfficer(f) { API.onOfficer = f; },
};
const elHost = document.getElementById('scene3d');
init(elHost).then(() => { elHost.classList.add('ready'); window.__onSceneReady && window.__onSceneReady(); })
  .catch(err => { console.error(err); const m = document.getElementById('sceneMsg'); if (m) m.innerHTML = '⚠ 3D 警局载入失败：' + (err && err.message || err) + '<br>第一次打开需要联网下载 3D 模型（约 3MB）。账本功能不受影响。'; });
