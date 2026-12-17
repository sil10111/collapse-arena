// 5v5「星陨峡谷」渲染：离屏瓦片缓存（静态多层地形，只绘制可见瓦片）+ 动态层（河道波纹 / 风吹草丛 / 泉水光环 / 能量核心与激光锁定）
// + 精绘野怪与史诗 Boss + 预警技能 + 精细小地图。全部为纯矢量几何。
import { MAPS } from '../shared/config/maps.js';
import { RIFT, LANE5, JUNGLE5 } from '../shared/config/rift.js';
import { CAMPS5 } from '../shared/engine/jungle.js';
import { HEROES } from '../shared/config/heroes/index.js';

const TAU = Math.PI * 2, MAP = MAPS.rift, HW = RIFT.hw;
const TILE = 512, MAXT = 40, BUILD_PER_FRAME = 5;
const ALLY = '#38bdf8', ENEMY = '#f87171', BLUE = '#38bdf8', RED = '#fb7185';
const hexA = (hex, a) => { const n = parseInt(hex.slice(1), 16); return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')'; };
const mkRng = seed => { let s = (seed >>> 0) || 1; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };
const segD = (p, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy || 1; const k = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L)); return Math.hypot(p.x - a.x - dx * k, p.y - a.y - dy * k); };
const polyD = (p, pts) => { let d = Infinity; for (let i = 0; i < pts.length - 1; i++) d = Math.min(d, segD(p, pts[i], pts[i + 1])); return d; };
const PATHS = LANE5.lanes.map(L => LANE5.paths[L]);
const BASES = [0, 1].map(t => ({ t, c: LANE5.xf(t, RIFT.crystal), f: LANE5.xf(t, RIFT.fountain) }));
const TOWERS = [0, 1].flatMap(t => LANE5.towers.map(tw => ({ ...LANE5.xf(t, tw), t, lane: tw.lane, tier: tw.tier })));
const sideCol = p => (p.y > p.x ? 0 : 1);
const inBrush = (x, y) => MAP.brush.some(b => { const a = -b.a * Math.PI / 180, dx = x - b.x, dy = y - b.y, u = dx * Math.cos(a) - dy * Math.sin(a), v = dx * Math.sin(a) + dy * Math.cos(a); return (u / (b.rx + 60)) ** 2 + (v / (b.ry + 60)) ** 2 <= 1; });

// ---------- 静态装饰：沿崖壁的暗林树冠、苔藓、碎石 ----------
const TREES = [], MOSS = [];
{
  const R = mkRng(9173);
  for (let x = -2500; x <= 2500; x += 120) for (let y = -2500; y <= 2500; y += 120) {
    const p = { x: x + (R() - 0.5) * 90, y: y + (R() - 0.5) * 90 };
    if (Math.abs(p.x - p.y) * Math.SQRT1_2 < 300) continue;                         // 河道
    if (PATHS.some(P => polyD(p, P) < 250)) continue;                                // 兵线
    if (BASES.some(b => Math.hypot(p.x - b.c.x, p.y - b.c.y) < 1080)) continue;       // 高地
    if (CAMPS5.some(c => Math.hypot(p.x - c.x, p.y - c.y) < 230)) continue;          // 营地空地
    if (Math.hypot(p.x - RIFT.pits.dragon.x, p.y - RIFT.pits.dragon.y) < 470 || Math.hypot(p.x - RIFT.pits.herald.x, p.y - RIFT.pits.herald.y) < 470) continue;
    if (inBrush(p.x, p.y)) continue;
    const dw = Math.min(...MAP.walls.map(w => polyD(p, w.pts) - w.r), ...MAP.rocks.map(r => Math.hypot(p.x - r.x, p.y - r.y) - r.r));
    if (dw < 150 && dw > 8) TREES.push({ ...p, r: 34 + R() * 30, h: R(), s: (R() * 1e6) | 0 });
    else if (R() < 0.33) MOSS.push({ ...p, rx: 40 + R() * 70, ry: 20 + R() * 40, a: R() * Math.PI, h: R() });
  }
}
// 草丛叶片（确定性）
const BLADES = MAP.brush.map((b, i) => {
  const R = mkRng(777 + i * 31), n = Math.round(b.rx * b.ry / 300), a = b.a * Math.PI / 180, out = [];
  for (let k = 0; k < n; k++) { const rr = Math.sqrt(R()), th = R() * TAU, u = Math.cos(th) * rr * b.rx, v = Math.sin(th) * rr * b.ry; out.push({ x: b.x + u * Math.cos(a) - v * Math.sin(a), y: b.y + u * Math.sin(a) + v * Math.cos(a), h: 22 + R() * 26, ph: R() * TAU, c: R() < 0.5 ? 0 : 1 }); }
  out.sort((p, q) => p.y - q.y); return out;
});

let BRICK = null;
function brickPattern(g) {
  if (BRICK) return g.createPattern(BRICK, 'repeat');
  const c = document.createElement('canvas'); c.width = 96; c.height = 48; const x = c.getContext('2d');
  x.fillStyle = '#3b3946'; x.fillRect(0, 0, 96, 48);
  x.strokeStyle = 'rgba(10,10,16,0.55)'; x.lineWidth = 2.5;
  x.beginPath(); x.moveTo(0, 24); x.lineTo(96, 24); x.moveTo(0, 0.5); x.lineTo(96, 0.5);
  for (const [bx, y0] of [[0, 0], [48, 0], [24, 24], [72, 24]]) { x.moveTo(bx + 0.5, y0); x.lineTo(bx + 0.5, y0 + 24); }
  x.stroke();
  const R = mkRng(42);
  for (let i = 0; i < 8; i++) { x.fillStyle = 'rgba(' + (R() < 0.5 ? '255,255,255,0.05' : '0,0,0,0.12') + ')'; const bx = Math.floor(R() * 4) * 24, by = Math.floor(R() * 2) * 24; x.fillRect(bx + 2, by + 2, 44, 20); }
  x.strokeStyle = 'rgba(255,255,255,0.07)'; x.lineWidth = 1; x.beginPath(); x.moveTo(0, 2.5); x.lineTo(96, 2.5); x.moveTo(0, 26.5); x.lineTo(96, 26.5); x.stroke();
  BRICK = c; return g.createPattern(c, 'repeat');
}
const strokePts = (g, pts, ox = 0, oy = 0) => { g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p.x + ox, p.y + oy) : g.moveTo(p.x + ox, p.y + oy))); };
function rockPoly(r) { const R = mkRng(r.seed), n = 7 + (r.seed % 3), out = []; for (let i = 0; i < n; i++) { const a = i / n * TAU + R() * 0.3; const k = 0.82 + R() * 0.3; out.push({ x: Math.cos(a) * r.r * k, y: Math.sin(a) * r.r * k }); } return out; }
const ROCKP = MAP.rocks.map(rockPoly);
const fillPoly = (g, pts, cx, cy, k = 1, ox = 0, oy = 0) => { g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(cx + p.x * k + ox, cy + p.y * k + oy) : g.moveTo(cx + p.x * k + ox, cy + p.y * k + oy))); g.closePath(); };

/** 静态地形绘制（世界坐标，g 已设置变换）；bbox 用于裁剪装饰 */
function paintStatic(g, x0, y0, x1, y1) {
  const vis = (x, y, m) => x > x0 - m && x < x1 + m && y > y0 - m && y < y1 + m;
  g.fillStyle = '#04060b'; g.fillRect(x0, y0, x1 - x0, y1 - y0);
  g.save(); g.beginPath(); g.rect(-HW, -HW, HW * 2, HW * 2); g.clip();
  // 1) 冷石（蓝）/ 暖岩（红）地表渐变
  const gr = g.createLinearGradient(-2300, 2300, 2300, -2300);
  gr.addColorStop(0, '#1a2a40'); gr.addColorStop(0.42, '#151d2a'); gr.addColorStop(0.58, '#1f1a21'); gr.addColorStop(1, '#33201f');
  g.fillStyle = gr; g.fillRect(x0, y0, x1 - x0, y1 - y0);
  // 2) 地表纹理：碎石板 / 裂纹（按瓦片种子）
  const R = mkRng((Math.floor(x0) * 73856093) ^ (Math.floor(y0) * 19349663));
  for (let i = 0; i < 46; i++) {
    const x = x0 + 20 + R() * (x1 - x0 - 40), y = y0 + 20 + R() * (y1 - y0 - 40), s = 10 + R() * 26;
    g.fillStyle = R() < 0.5 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.12)';
    g.beginPath(); g.moveTo(x - s, y); g.lineTo(x - s * 0.3, y - s * 0.6); g.lineTo(x + s, y - s * 0.2); g.lineTo(x + s * 0.4, y + s * 0.6); g.closePath(); g.fill();
  }
  g.strokeStyle = 'rgba(0,0,0,0.18)'; g.lineWidth = 2;
  for (let i = 0; i < 6; i++) { let x = x0 + 30 + R() * (x1 - x0 - 60), y = y0 + 30 + R() * (y1 - y0 - 60); g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 4; k++) { x += (R() - 0.5) * 60; y += (R() - 0.5) * 60; g.lineTo(x, y); } g.stroke(); }
  // 3) 暗林野区底色 + 苔藓
  g.fillStyle = 'rgba(6,22,16,0.62)'; g.beginPath(); g.roundRect ? g.roundRect(-2470, -2470, 4940, 4940, 260) : g.rect(-2470, -2470, 4940, 4940); g.fill();
  for (const m of MOSS) if (vis(m.x, m.y, 120)) { g.fillStyle = m.h < 0.5 ? 'rgba(22,78,52,0.22)' : 'rgba(10,40,30,0.35)'; g.beginPath(); g.ellipse(m.x, m.y, m.rx, m.ry, m.a, 0, TAU); g.fill(); }
  // 营地空地（符石环）
  for (const c of CAMPS5) if (vis(c.x, c.y, 200)) {
    g.fillStyle = 'rgba(148,163,184,0.06)'; g.beginPath(); g.arc(c.x, c.y, 150, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(148,163,184,0.12)'; g.lineWidth = 3; g.setLineDash([14, 18]); g.beginPath(); g.arc(c.x, c.y, 135, 0, TAU); g.stroke(); g.setLineDash([]);
    for (let k = 0; k < 5; k++) { const a = k / 5 * TAU + c.x * 0.01, sx = c.x + Math.cos(a) * 160, sy = c.y + Math.sin(a) * 160; g.fillStyle = 'rgba(0,0,0,0.4)'; g.beginPath(); g.ellipse(sx + 5, sy + 7, 13, 8, 0, 0, TAU); g.fill(); g.fillStyle = '#475569'; g.beginPath(); g.moveTo(sx - 10, sy + 4); g.lineTo(sx - 6, sy - 12); g.lineTo(sx + 7, sy - 10); g.lineTo(sx + 10, sy + 4); g.closePath(); g.fill(); g.fillStyle = 'rgba(148,163,184,0.5)'; g.fillRect(sx - 2, sy - 7, 4, 6); }
  }
  // 4) 河床：浅滩渐层 + 深水
  const river = [{ x: -3400, y: -3400 }, { x: 3400, y: 3400 }];
  g.lineCap = 'butt';
  for (const [wd, col] of [[700, 'rgba(45,212,191,0.05)'], [600, 'rgba(14,116,144,0.20)'], [500, '#0d3140'], [410, '#0c3a50'], [300, '#0a3552'], [180, '#09304d']]) { g.strokeStyle = col; g.lineWidth = wd; strokePts(g, river); g.stroke(); }
  g.strokeStyle = 'rgba(165,243,252,0.10)'; g.lineWidth = 3;
  for (const o of [-245, 245]) { strokePts(g, river, o * Math.SQRT1_2, -o * Math.SQRT1_2); g.stroke(); }
  for (let i = 0; i < 26; i++) { const k = -3000 + R() * 6000, o = (R() - 0.5) * 380; if (!vis(k, k, 200)) continue; g.fillStyle = 'rgba(15,23,42,0.5)'; g.beginPath(); g.ellipse(k + o * Math.SQRT1_2, k - o * Math.SQRT1_2, 10 + R() * 16, 6 + R() * 8, R() * 3, 0, TAU); g.fill(); }
  // 史诗坑：风暴龙巢（下）/ 先锋巢（上）
  for (const [P, c1, c2, glyph] of [[RIFT.pits.dragon, '#1b1238', '#0b0a1a', '#a78bfa'], [RIFT.pits.herald, '#1d1530', '#0a0a18', '#c084fc']]) {
    if (!vis(P.x, P.y, P.r + 200)) continue;
    const rg = g.createRadialGradient(P.x, P.y, 20, P.x, P.y, P.r); rg.addColorStop(0, c1); rg.addColorStop(1, c2);
    g.fillStyle = rg; g.beginPath(); g.arc(P.x, P.y, P.r - 10, 0, TAU); g.fill();
    g.strokeStyle = hexA(glyph, 0.22); g.lineWidth = 4; g.beginPath(); g.arc(P.x, P.y, P.r * 0.62, 0, TAU); g.stroke();
    g.lineWidth = 2; g.beginPath(); for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; g.moveTo(P.x + Math.cos(a) * P.r * 0.3, P.y + Math.sin(a) * P.r * 0.3); g.lineTo(P.x + Math.cos(a) * P.r * 0.62, P.y + Math.sin(a) * P.r * 0.62); } g.stroke();
    g.strokeStyle = hexA(glyph, 0.12); g.beginPath(); g.arc(P.x, P.y, P.r * 0.3, 0, TAU); g.stroke();
  }
  // 5) 高地：符文基座（八边形平台 + 符文环）
  for (const B of BASES) {
    const col = B.t === 0 ? BLUE : RED, c = B.c;
    if (!vis(c.x, c.y, 1100)) continue;
    const hg = g.createRadialGradient(c.x, c.y, 100, c.x, c.y, 1000); hg.addColorStop(0, B.t === 0 ? '#1d3150' : '#43242a'); hg.addColorStop(1, B.t === 0 ? '#16243a' : '#2c1a1e');
    g.fillStyle = hg; g.beginPath(); g.arc(c.x, c.y, 990, 0, TAU); g.fill();
    // 六角石砖
    g.strokeStyle = 'rgba(0,0,0,0.22)'; g.lineWidth = 2;
    for (let ix = -8; ix <= 8; ix++) for (let iy = -8; iy <= 8; iy++) { const hx = c.x + ix * 120 + (iy & 1) * 60, hy = c.y + iy * 104; if (Math.hypot(hx - c.x, hy - c.y) > 940 || !vis(hx, hy, 80)) continue; g.beginPath(); for (let k = 0; k < 6; k++) { const a = k / 6 * TAU + Math.PI / 6; g.lineTo(hx + Math.cos(a) * 66, hy + Math.sin(a) * 66); } g.closePath(); g.stroke(); }
    const oct = (r, rot) => { g.beginPath(); for (let k = 0; k < 8; k++) { const a = k / 8 * TAU + rot; g.lineTo(c.x + Math.cos(a) * r, c.y + Math.sin(a) * r); } g.closePath(); };
    g.fillStyle = 'rgba(0,0,0,0.35)'; oct(470, Math.PI / 8); g.save(); g.translate(14, 20); g.fill(); g.restore();
    g.fillStyle = B.t === 0 ? '#2a3d5c' : '#4d2b33'; oct(470, Math.PI / 8); g.fill();
    g.fillStyle = B.t === 0 ? '#344a6e' : '#5c343c'; oct(430, Math.PI / 8); g.fill();
    g.strokeStyle = hexA(col, 0.35); g.lineWidth = 4; oct(360, Math.PI / 8); g.stroke();
    g.strokeStyle = hexA(col, 0.18); g.lineWidth = 3; g.beginPath(); g.arc(c.x, c.y, 250, 0, TAU); g.stroke();
    g.lineWidth = 2; g.beginPath(); for (let k = 0; k < 12; k++) { const a = k / 12 * TAU; g.moveTo(c.x + Math.cos(a) * 260, c.y + Math.sin(a) * 260); g.lineTo(c.x + Math.cos(a + 0.18) * 345, c.y + Math.sin(a + 0.18) * 345); } g.stroke();
    // 泉水平台
    const f = B.f; g.fillStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.arc(f.x + 10, f.y + 16, 300, 0, TAU); g.fill();
    g.fillStyle = B.t === 0 ? '#20334f' : '#41242b'; g.beginPath(); g.arc(f.x, f.y, 300, 0, TAU); g.fill();
    g.strokeStyle = hexA(col, 0.3); g.lineWidth = 5; g.beginPath(); g.arc(f.x, f.y, 280, 0, TAU); g.stroke();
    g.strokeStyle = hexA(col, 0.15); g.lineWidth = 2; g.beginPath(); for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; g.lineTo(f.x + Math.cos(a) * 200, f.y + Math.sin(a) * 200); } g.closePath(); g.stroke();
  }
  // 6) 砖石兵线（边缘描边 + 砖纹 + 中心标线）
  g.lineJoin = 'round'; g.lineCap = 'round';
  for (const P of PATHS) {
    g.strokeStyle = 'rgba(0,0,0,0.45)'; g.lineWidth = 350; strokePts(g, P, 8, 12); g.stroke();
    g.strokeStyle = '#24222c'; g.lineWidth = 340; strokePts(g, P); g.stroke();
    g.strokeStyle = brickPattern(g); g.lineWidth = 300; strokePts(g, P); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.05)'; g.lineWidth = 4; strokePts(g, P, -150 * 0.7, -150 * 0.7); g.stroke();
    g.setLineDash([46, 54]); g.strokeStyle = 'rgba(226,232,240,0.10)'; g.lineWidth = 8; strokePts(g, P); g.stroke(); g.setLineDash([]);
  }
  // 中路跨河石桥纹理
  g.strokeStyle = 'rgba(148,163,184,0.16)'; g.lineWidth = 6; for (const o of [-150, 150]) { g.beginPath(); g.moveTo(-260 + o * 0.7, 260 + o * 0.7); g.lineTo(260 + o * 0.7, -260 + o * 0.7); g.stroke(); }
  // 塔基
  for (const T of TOWERS) if (vis(T.x, T.y, 120)) {
    g.fillStyle = 'rgba(0,0,0,0.4)'; g.beginPath(); for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; g.lineTo(T.x + 10 + Math.cos(a) * 84, T.y + 14 + Math.sin(a) * 84); } g.fill();
    g.fillStyle = T.t === 0 ? '#2b3a52' : '#4a2c32'; g.beginPath(); for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; g.lineTo(T.x + Math.cos(a) * 84, T.y + Math.sin(a) * 84); } g.fill();
    g.strokeStyle = hexA(T.t === 0 ? BLUE : RED, 0.3); g.lineWidth = 3; g.stroke();
  }
  // 7) 草丛地面
  for (const b of MAP.brush) if (vis(b.x, b.y, 200)) { g.fillStyle = '#0d2a1a'; g.beginPath(); g.ellipse(b.x, b.y, b.rx + 10, b.ry + 8, b.a * Math.PI / 180, 0, TAU); g.fill(); g.fillStyle = '#123821'; g.beginPath(); g.ellipse(b.x, b.y, b.rx - 6, b.ry - 6, b.a * Math.PI / 180, 0, TAU); g.fill(); }
  // 8) 岩石（不规则多边形：阴影 / 侧面 / 顶面 / 高光棱）
  MAP.rocks.forEach((r, i) => {
    if (!vis(r.x, r.y, r.r + 60)) return;
    const P = ROCKP[i], warm = sideCol(r) === 1;
    g.fillStyle = 'rgba(0,0,0,0.5)'; fillPoly(g, P, r.x, r.y, 1.02, 16, 22); g.fill();
    g.fillStyle = warm ? '#3a2826' : '#252f3e'; fillPoly(g, P, r.x, r.y, 1); g.fill();
    g.fillStyle = warm ? '#5a3c36' : '#3a4a60'; fillPoly(g, P, r.x, r.y, 0.8, -6, -12); g.fill();
    g.fillStyle = warm ? '#6b4a40' : '#475a74'; fillPoly(g, P, r.x, r.y, 0.48, -10, -18); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.16)'; g.lineWidth = 3; g.beginPath(); const n = P.length; for (let k = Math.floor(n * 0.45); k < Math.floor(n * 0.85); k++) { const p = P[k]; g.lineTo(r.x + p.x * 0.8 - 6, r.y + p.y * 0.8 - 12); } g.stroke();
  });
  // 9) 斜面崖壁（厚度 / 阴影 / 顶面 / 高光棱）
  for (const wl of MAP.walls) {
    if (!wl.pts.some(p => vis(p.x, p.y, 200))) continue;
    const warm = sideCol(wl.pts[0]) === 1, k = wl.k, r = wl.r;
    const side = k === 'pit' ? '#1e1733' : k === 'base' ? (warm ? '#4a2228' : '#1c2c48') : warm ? '#35262a' : '#222b3a';
    const top = k === 'pit' ? '#3a2d5c' : k === 'base' ? (warm ? '#7a3a42' : '#2f4c78') : warm ? '#5a4040' : '#3a4760';
    const top2 = k === 'pit' ? '#4c3c74' : k === 'base' ? (warm ? '#8f4a52' : '#3d5d90') : warm ? '#6b4e4a' : '#4a5a76';
    g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = r * 2 + 16; strokePts(g, wl.pts, 18, 26); g.stroke();
    g.strokeStyle = side; g.lineWidth = r * 2 + 6; strokePts(g, wl.pts); g.stroke();
    g.strokeStyle = top; g.lineWidth = r * 2 - 14; strokePts(g, wl.pts, -5, -10); g.stroke();
    g.strokeStyle = top2; g.lineWidth = r - 6; strokePts(g, wl.pts, -8, -14); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.15)'; g.lineWidth = 3; strokePts(g, wl.pts, -12, -22); g.stroke();
    if (k === 'base') { g.strokeStyle = hexA(warm ? RED : BLUE, 0.35); g.lineWidth = 3; strokePts(g, wl.pts, -8, -14); g.stroke(); }
    if (k === 'pit') { g.strokeStyle = 'rgba(167,139,250,0.3)'; g.lineWidth = 2; strokePts(g, wl.pts, -8, -14); g.stroke(); }
  }
  // 10) 暗林树冠（三层叶团 + 阴影）
  for (const tr of TREES) if (vis(tr.x, tr.y, 90)) {
    const R2 = mkRng(tr.s), r = tr.r;
    g.fillStyle = 'rgba(0,0,0,0.42)'; g.beginPath(); g.arc(tr.x + 14, tr.y + 20, r, 0, TAU); g.fill();
    for (const [k, col, oy] of [[1, tr.h < 0.5 ? '#0b2a1f' : '#0f2a24', 0], [0.72, tr.h < 0.5 ? '#14402c' : '#173d33', -8], [0.42, tr.h < 0.5 ? '#1e5a3a' : '#22544a', -15]]) {
      g.fillStyle = col; g.beginPath();
      for (let j = 0; j < 5; j++) { const a = j / 5 * TAU + R2(), d = r * k * 0.45; g.moveTo(tr.x + Math.cos(a) * d + r * k * 0.6, tr.y + oy + Math.sin(a) * d); g.arc(tr.x + Math.cos(a) * d, tr.y + oy + Math.sin(a) * d, r * k * 0.6, 0, TAU); }
      g.fill();
    }
  }
  g.restore();
  // 地图外沿悬崖
  g.strokeStyle = '#0b1220'; g.lineWidth = 60; g.strokeRect(-HW - 30, -HW - 30, HW * 2 + 60, HW * 2 + 60);
  g.strokeStyle = 'rgba(148,163,184,0.28)'; g.lineWidth = 6; g.strokeRect(-HW, -HW, HW * 2, HW * 2);
}

// ---------- 瓦片缓存 ----------
const cache = new Map();
let cacheQ = 0;
function tileOf(tx, ty, q, budget) {
  const key = tx + ',' + ty;
  let cv = cache.get(key);
  if (cv) { cache.delete(key); cache.set(key, cv); return cv; }
  if (budget.n <= 0) return null;
  budget.n--;
  cv = document.createElement('canvas'); const px = Math.ceil(TILE * q); cv.width = px; cv.height = px;
  const g = cv.getContext('2d'); g.setTransform(q, 0, 0, q, -tx * TILE * q, -ty * TILE * q);
  paintStatic(g, tx * TILE, ty * TILE, tx * TILE + TILE, ty * TILE + TILE);
  cache.set(key, cv);
  while (cache.size > MAXT) cache.delete(cache.keys().next().value);
  return cv;
}
export const riftStats = { tiles: 0, built: 0 };

/** 地形底层：只 blit 可见瓦片（首帧可能分批生成） */
export function drawRiftGround(r, st, t) {
  const ctx = r.ctx, s = r.cam.s, q = Math.min(1.25, Math.max(0.375, Math.round(s * r.dpr * 8) / 8));
  if (q !== cacheQ) { cache.clear(); cacheQ = q; }
  const vw = r.w / 2 / s, vh = r.h / 2 / s;
  const tx0 = Math.floor((r.cam.x - vw) / TILE), tx1 = Math.floor((r.cam.x + vw) / TILE), ty0 = Math.floor((r.cam.y - vh) / TILE), ty1 = Math.floor((r.cam.y + vh) / TILE);
  const budget = { n: r._riftWarm ? BUILD_PER_FRAME : 64 }; r._riftWarm = true;
  ctx.fillStyle = '#04060b'; ctx.fillRect(0, 0, r.w, r.h);
  let n = 0;
  for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
    const cv = tileOf(tx, ty, q, budget), p = r.ws(tx * TILE, ty * TILE), sz = TILE * s;
    if (cv) { ctx.drawImage(cv, Math.floor(p.x), Math.floor(p.y), Math.ceil(sz) + 1, Math.ceil(sz) + 1); n++; }
    else { ctx.fillStyle = '#141c28'; ctx.fillRect(p.x, p.y, sz + 1, sz + 1); }
  }
  riftStats.tiles = n; riftStats.built = cache.size;
  // 动态：河道波纹
  const R2 = Math.SQRT1_2;
  ctx.save(); ctx.lineCap = 'round';
  for (let i = 0; i < 5; i++) {
    const o = (i - 2) * 70, off = (t * 0.035 + i * 97) % 260;
    ctx.setLineDash([60 * s, 200 * s]); ctx.lineDashOffset = -off * s;
    ctx.strokeStyle = i % 2 ? 'rgba(125,211,252,0.13)' : 'rgba(165,243,252,0.09)'; ctx.lineWidth = Math.max(1, 3 * s);
    const a = r.ws(-3300 + o * R2, -3300 - o * R2), b = r.ws(3300 + o * R2, 3300 - o * R2);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  ctx.setLineDash([]);
  // 河面闪光
  for (let i = 0; i < 14; i++) { const k = ((i * 471 + t * 0.02) % 6000) - 3000, o = Math.sin(i * 3.1) * 150, p = r.ws(k + o * R2, k - o * R2); if (p.x < -20 || p.x > r.w + 20 || p.y < -20 || p.y > r.h + 20) continue; const a = 0.5 + 0.5 * Math.sin(t * 0.004 + i); ctx.fillStyle = 'rgba(186,230,253,' + (0.25 * a) + ')'; ctx.beginPath(); ctx.ellipse(p.x, p.y, 10 * s, 3 * s, Math.PI / 4, 0, TAU); ctx.fill(); }
  // 泉水能量光环
  for (const B of BASES) {
    const f = r.ws(B.f.x, B.f.y), col = B.t === r.myTeamDraw ? ALLY : ENEMY;
    if (f.x < -500 || f.x > r.w + 500 || f.y < -500 || f.y > r.h + 500) continue;
    const pu = 0.5 + 0.5 * Math.sin(t * 0.003);
    const gg = ctx.createRadialGradient(f.x, f.y, 10, f.x, f.y, 380 * s); gg.addColorStop(0, hexA(col, 0.28 + 0.1 * pu)); gg.addColorStop(1, hexA(col, 0));
    ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(f.x, f.y, 380 * s, 0, TAU); ctx.fill();
    ctx.strokeStyle = hexA(col, 0.5); ctx.lineWidth = 2; ctx.setLineDash([10, 8]); ctx.lineDashOffset = -t * 0.03; ctx.beginPath(); ctx.arc(f.x, f.y, 380 * s, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    ctx.save(); ctx.translate(f.x, f.y);
    for (let k = 0; k < 3; k++) { ctx.rotate(t * 0.0006 * (k % 2 ? -1 : 1) + k); ctx.strokeStyle = hexA(col, 0.55 - k * 0.12); ctx.lineWidth = 3 - k * 0.6; ctx.beginPath(); ctx.arc(0, 0, (80 + k * 45) * s, 0, TAU * 0.7); ctx.stroke(); }
    ctx.restore();
    ctx.fillStyle = hexA(col, 0.85); ctx.font = '700 11px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(B.t === r.myTeamDraw ? '泉水 · 商店' : '敌方泉水', f.x, f.y + 120 * s);
  }
  ctx.restore();
}

/** 草丛覆盖层（风吹叶片，画在单位之上；自己在草中时变淡） */
export function drawRiftBrush(r, st, me, t) {
  const ctx = r.ctx, s = r.cam.s, myU = st.u.find(u => u.id === me.unitId);
  ctx.save(); ctx.lineCap = 'round';
  MAP.brush.forEach((b, i) => {
    const c = r.ws(b.x, b.y);
    if (c.x < -260 || c.x > r.w + 260 || c.y < -260 || c.y > r.h + 260) return;
    const mine = myU && !myU.dead && ((myU.x - b.x) ** 2 + (myU.y - b.y) ** 2) < (b.rx + 30) ** 2 && (() => { const a = -b.a * Math.PI / 180, dx = myU.x - b.x, dy = myU.y - b.y, u = dx * Math.cos(a) - dy * Math.sin(a), v = dx * Math.sin(a) + dy * Math.cos(a); return (u / b.rx) ** 2 + (v / b.ry) ** 2 <= 1.1; })();
    ctx.globalAlpha = mine ? 0.42 : 0.92;
    const wind = Math.sin(t * 0.0013 + i) * 0.5;
    for (const pass of [0, 1]) {
      ctx.strokeStyle = pass ? '#3fa66a' : '#1f6b40'; ctx.lineWidth = Math.max(1.2, (pass ? 3 : 4.5) * s);
      ctx.beginPath();
      for (const bl of BLADES[i]) {
        if (bl.c !== pass) continue;
        const p = r.ws(bl.x, bl.y), sw = Math.sin(t * 0.004 + bl.ph) * 6 + wind * 10, h = bl.h * s;
        ctx.moveTo(p.x, p.y); ctx.quadraticCurveTo(p.x + sw * 0.4 * s, p.y - h * 0.6, p.x + sw * s, p.y - h);
      }
      ctx.stroke();
    }
    if (mine) { ctx.globalAlpha = 0.9; ctx.strokeStyle = 'rgba(134,239,172,0.55)'; ctx.lineWidth = 1.5; ctx.setLineDash([4, 5]); ctx.beginPath(); ctx.ellipse(c.x, c.y, b.rx * s, b.ry * s, b.a * Math.PI / 180, 0, TAU); ctx.stroke(); ctx.setLineDash([]); }
  });
  ctx.restore();
}

/** 防御塔 / 水晶：旋转能量核心 + 激光锁定线（叠加在通用建筑绘制之上） */
export function drawRiftStructFx(r, st, me, t) {
  const ctx = r.ctx, s = r.cam.s;
  for (const n of st.n || []) {
    if (n[1] !== 3 && n[1] !== 4) continue;
    const [id, k, tm, x, y, hp, mhp, tg, atk] = n, p = r.ws(x, y);
    if (p.x < -300 || p.x > r.w + 300 || p.y < -300 || p.y > r.h + 300) continue;
    const col = tm === me.team ? ALLY : ENEMY, cy = p.y - (k === 4 ? 0 : 42 * 1.6 * s);
    ctx.save(); ctx.translate(p.x, cy); ctx.rotate(t * 0.002 * (tm ? -1 : 1));
    ctx.strokeStyle = hexA(col, 0.8); ctx.lineWidth = 2;
    const R = (k === 4 ? 26 : 13) * s;
    ctx.beginPath(); for (let j = 0; j < 6; j++) { const a = j / 6 * TAU; ctx.lineTo(Math.cos(a) * R, Math.sin(a) * R); } ctx.closePath(); ctx.stroke();
    for (let j = 0; j < 3; j++) { const a = j / 3 * TAU; ctx.fillStyle = hexA(col, 0.9); ctx.beginPath(); ctx.arc(Math.cos(a) * R * 1.7, Math.sin(a) * R * 1.7, 2.5 * Math.max(0.7, s), 0, TAU); ctx.fill(); }
    ctx.restore();
    if (tg) {
      const tu = st.u.find(u => u.id === tg);
      if (tu && !tu.dead) {
        const q = r.ws(tu.x, tu.y), pulse = 0.5 + 0.5 * Math.sin(t * 0.02);
        ctx.strokeStyle = hexA(tm === me.team ? '#7dd3fc' : '#fca5a5', 0.25 + 0.35 * pulse); ctx.lineWidth = 1 + 2 * pulse;
        ctx.setLineDash([8, 6]); ctx.lineDashOffset = -t * 0.05; ctx.beginPath(); ctx.moveTo(p.x, cy); ctx.lineTo(q.x, q.y); ctx.stroke(); ctx.setLineDash([]);
        ctx.strokeStyle = hexA('#fecaca', 0.6); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(q.x, q.y, 26 * s + 4 * pulse, 0, TAU); ctx.stroke();
      }
    }
  }
}

// ---------- 野怪 / Boss ----------
const MCODE5 = { 5: 'red', 6: 'wolf', 7: 'chick', 8: 'dragon', 9: 'blue', 10: 'alpha', 11: 'raptorKing', 12: 'crab', 13: 'beetle', 14: 'beetling', 15: 'frog', 16: 'herald' };
const MNAME5 = { red: '炽焰树魔', blue: '秘法星灵巨像', alpha: '暗影狼王', raptorKing: '赤羽喙鸟王', crab: '河道灵蟹', beetle: '石甲虫', frog: '雷沼巨蛙', dragon: '风暴龙王', herald: '裂谷先锋' };
const NCOL = { red: '#f97316', blue: '#60a5fa', alpha: '#a78bfa', wolf: '#a78bfa', raptorKing: '#f43f5e', chick: '#fb7185', crab: '#5eead4', beetle: '#a3a3a3', beetling: '#a3a3a3', frog: '#a3e635', dragon: '#818cf8', herald: '#c084fc' };
const radiusOf = type => (type === 'dragon' ? JUNGLE5.dragon.r : type === 'herald' ? JUNGLE5.herald.r : (JUNGLE5.monsters[type] || {}).r || 22);
const prevPos = new Map();

function poly(ctx, n, R, rot = 0, sx = 1, sy = 1) { ctx.beginPath(); for (let i = 0; i < n; i++) { const a = i / n * TAU + rot; ctx.lineTo(Math.cos(a) * R * sx, Math.sin(a) * R * sy); } ctx.closePath(); }
function drawMob(ctx, type, R, t, id, enr) {
  const T = t * 0.001 + id * 0.37, b = Math.sin(T * 3) * 0.04;
  switch (type) {
    case 'red': {   // 炽焰树魔：焦黑树干 + 熔岩裂纹分节 + 胸腔熔核
      ctx.fillStyle = '#2a1410'; poly(ctx, 7, R * 1.05, 0.3, 1, 0.92); ctx.fill();
      ctx.strokeStyle = '#1a0c08'; ctx.lineWidth = R * 0.2; ctx.lineCap = 'round';
      for (const sd of [-1, 1]) { ctx.beginPath(); ctx.moveTo(sd * R * 0.6, -R * 0.2); ctx.lineTo(sd * R * 1.35, -R * (0.75 + b * 4)); ctx.lineTo(sd * R * 1.6, -R * 0.5); ctx.stroke(); }
      ctx.strokeStyle = '#fb923c'; ctx.lineWidth = R * 0.08;
      ctx.beginPath(); ctx.moveTo(-R * 0.5, -R * 0.6); ctx.lineTo(-R * 0.15, -R * 0.1); ctx.lineTo(-R * 0.45, R * 0.5); ctx.moveTo(R * 0.55, -R * 0.5); ctx.lineTo(R * 0.2, 0); ctx.lineTo(R * 0.5, R * 0.55); ctx.moveTo(-R * 0.1, R * 0.4); ctx.lineTo(R * 0.15, R * 0.85); ctx.stroke();
      ctx.strokeStyle = 'rgba(254,215,170,0.8)'; ctx.lineWidth = R * 0.03; ctx.stroke();
      const g = ctx.createRadialGradient(0, 0, 1, 0, 0, R * 0.45); g.addColorStop(0, '#fff7ed'); g.addColorStop(0.4, '#fb923c'); g.addColorStop(1, 'rgba(234,88,12,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, -R * 0.05, R * (0.42 + 0.06 * Math.sin(T * 5)), 0, TAU); ctx.fill();
      for (let k = 0; k < 3; k++) { const ph = (T * 0.8 + k / 3) % 1; ctx.fillStyle = 'rgba(253,186,116,' + (1 - ph) + ')'; ctx.beginPath(); ctx.arc(Math.sin(k * 2.1 + T) * R * 0.6, -R * (0.6 + ph * 1.2), R * 0.07, 0, TAU); ctx.fill(); }
      break;
    }
    case 'blue': {  // 秘法星灵巨像：漂浮石躯 + 旋转晶环 + 环绕晶片
      ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(0, R * 0.9, R * 0.8, R * 0.25, 0, 0, TAU); ctx.fill();
      ctx.save(); ctx.translate(0, -R * 0.15 + Math.sin(T * 2) * R * 0.08);
      ctx.fillStyle = '#1e2a4a'; poly(ctx, 8, R * 0.85, Math.PI / 8); ctx.fill(); ctx.fillStyle = '#2c3e6e'; poly(ctx, 8, R * 0.6, Math.PI / 8); ctx.fill();
      for (let k = 0; k < 2; k++) { ctx.save(); ctx.rotate(T * (k ? -0.9 : 1.2)); ctx.strokeStyle = k ? 'rgba(147,197,253,0.7)' : 'rgba(96,165,250,0.85)'; ctx.lineWidth = R * 0.07; ctx.beginPath(); ctx.ellipse(0, 0, R * (1.25 + k * 0.2), R * (0.45 - k * 0.1), 0, 0, TAU); ctx.stroke(); ctx.restore(); }
      for (let k = 0; k < 4; k++) { const a = T * 1.6 + k / 4 * TAU, x = Math.cos(a) * R * 1.3, y = Math.sin(a) * R * 0.5; ctx.fillStyle = '#bfdbfe'; ctx.beginPath(); ctx.moveTo(x, y - R * 0.16); ctx.lineTo(x + R * 0.08, y); ctx.lineTo(x, y + R * 0.16); ctx.lineTo(x - R * 0.08, y); ctx.closePath(); ctx.fill(); }
      const g = ctx.createRadialGradient(0, 0, 1, 0, 0, R * 0.4); g.addColorStop(0, '#e0f2fe'); g.addColorStop(0.5, '#38bdf8'); g.addColorStop(1, 'rgba(56,189,248,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, R * 0.4, 0, TAU); ctx.fill();
      ctx.restore(); break;
    }
    case 'beetle': case 'beetling': {  // 石甲虫：多边形甲壳 + 甲片缝 + 足
      const big = type === 'beetle';
      ctx.strokeStyle = '#27272a'; ctx.lineWidth = R * 0.1; ctx.lineCap = 'round';
      for (const sd of [-1, 1]) for (let k = -1; k <= 1; k++) { const a = Math.sin(T * 8 + k) * 0.2; ctx.beginPath(); ctx.moveTo(sd * R * 0.6, k * R * 0.4); ctx.lineTo(sd * R * 1.15, k * R * 0.55 + a * R); ctx.stroke(); }
      ctx.fillStyle = big ? '#57534e' : '#78716c'; poly(ctx, 6, R, Math.PI / 6, 0.85, 1.05); ctx.fill();
      ctx.fillStyle = big ? '#78716c' : '#a8a29e'; poly(ctx, 6, R * 0.7, Math.PI / 6, 0.85, 1.05); ctx.fill();
      ctx.strokeStyle = 'rgba(28,25,23,0.8)'; ctx.lineWidth = R * 0.06; ctx.beginPath(); ctx.moveTo(0, -R * 0.95); ctx.lineTo(0, R * 1.0); ctx.moveTo(-R * 0.75, -R * 0.15); ctx.lineTo(R * 0.75, -R * 0.15); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.18)'; poly(ctx, 3, R * 0.35, -Math.PI / 2 - 0.4); ctx.save(); ctx.translate(-R * 0.25, -R * 0.4); ctx.fill(); ctx.restore();
      ctx.fillStyle = '#fbbf24'; for (const sd of [-1, 1]) { ctx.beginPath(); ctx.arc(sd * R * 0.22, -R * 0.9, R * 0.09, 0, TAU); ctx.fill(); }
      break;
    }
    case 'alpha': case 'wolf': {   // 暗影三狼
      const big = type === 'alpha';
      ctx.fillStyle = big ? '#2e1065' : '#3b0764';
      ctx.beginPath(); ctx.ellipse(0, R * 0.1, R * 0.6, R * 0.95, 0, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.moveTo(0, -R * 1.35); ctx.lineTo(R * 0.45, -R * 0.55); ctx.lineTo(-R * 0.45, -R * 0.55); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-R * 0.35, -R * 0.7); ctx.lineTo(-R * 0.5, -R * 1.15); ctx.lineTo(-R * 0.15, -R * 0.85); ctx.moveTo(R * 0.35, -R * 0.7); ctx.lineTo(R * 0.5, -R * 1.15); ctx.lineTo(R * 0.15, -R * 0.85); ctx.fill();
      ctx.strokeStyle = big ? '#4c1d95' : '#581c87'; ctx.lineWidth = R * 0.22; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(0, R * 0.95); ctx.quadraticCurveTo(Math.sin(T * 6) * R * 0.5, R * 1.4, Math.sin(T * 6) * R * 0.2, R * 1.7); ctx.stroke();
      ctx.strokeStyle = 'rgba(196,181,253,0.35)'; ctx.lineWidth = R * 0.06; ctx.beginPath(); ctx.moveTo(-R * 0.3, -R * 0.2); ctx.lineTo(0, R * 0.2); ctx.lineTo(R * 0.3, -R * 0.2); ctx.stroke();
      ctx.fillStyle = '#e879f9'; for (const sd of [-1, 1]) { ctx.beginPath(); ctx.arc(sd * R * 0.17, -R * 0.85, R * (big ? 0.1 : 0.08), 0, TAU); ctx.fill(); }
      if (big) { ctx.strokeStyle = 'rgba(232,121,249,0.5)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(0, 0, R * 1.2, -2.2, -0.9); ctx.stroke(); }
      break;
    }
    case 'raptorKing': case 'chick': {   // 赤羽喙鸟群
      const big = type === 'raptorKing', fl = Math.sin(T * (big ? 7 : 11)) * 0.35;
      ctx.fillStyle = big ? '#9f1239' : '#be123c';
      for (const sd of [-1, 1]) { ctx.save(); ctx.scale(sd, 1); ctx.rotate(fl); ctx.beginPath(); ctx.moveTo(R * 0.3, 0); ctx.lineTo(R * 1.4, -R * 0.3); ctx.lineTo(R * 1.2, R * 0.1); ctx.lineTo(R * 1.35, R * 0.35); ctx.lineTo(R * 0.3, R * 0.45); ctx.closePath(); ctx.fill(); ctx.restore(); }
      ctx.fillStyle = big ? '#e11d48' : '#fb7185'; ctx.beginPath(); ctx.ellipse(0, 0, R * 0.5, R * 0.8, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#fbbf24'; ctx.beginPath(); ctx.moveTo(0, -R * 1.25); ctx.lineTo(R * 0.15, -R * 0.75); ctx.lineTo(-R * 0.15, -R * 0.75); ctx.closePath(); ctx.fill();
      if (big) { ctx.fillStyle = '#fda4af'; for (let k = -1; k <= 1; k++) { ctx.beginPath(); ctx.moveTo(k * R * 0.12, -R * 0.7); ctx.lineTo(k * R * 0.3, -R * 1.15); ctx.lineTo(k * R * 0.05, -R * 0.75); ctx.fill(); } }
      ctx.fillStyle = '#111'; for (const sd of [-1, 1]) { ctx.beginPath(); ctx.arc(sd * R * 0.15, -R * 0.55, R * 0.07, 0, TAU); ctx.fill(); }
      break;
    }
    case 'frog': {  // 雷沼巨蛙：发光毒囊
      ctx.fillStyle = '#1a2e05'; for (const sd of [-1, 1]) { ctx.beginPath(); ctx.ellipse(sd * R * 0.8, R * 0.55, R * 0.35, R * 0.22, sd * 0.6, 0, TAU); ctx.fill(); }
      ctx.fillStyle = '#3f6212'; ctx.beginPath(); ctx.ellipse(0, 0, R * 0.95, R * 0.85, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#4d7c0f'; ctx.beginPath(); ctx.ellipse(0, -R * 0.1, R * 0.7, R * 0.6, 0, 0, TAU); ctx.fill();
      const pu = 0.6 + 0.4 * Math.sin(T * 4);
      for (const sd of [-1, 1]) { const g = ctx.createRadialGradient(sd * R * 0.72, -R * 0.2, 1, sd * R * 0.72, -R * 0.2, R * 0.38); g.addColorStop(0, 'rgba(236,252,203,' + pu + ')'); g.addColorStop(0.5, 'rgba(163,230,53,' + (0.7 * pu) + ')'); g.addColorStop(1, 'rgba(101,163,13,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(sd * R * 0.72, -R * 0.2, R * 0.38 * (0.9 + 0.15 * pu), 0, TAU); ctx.fill(); }
      ctx.fillStyle = 'rgba(26,46,5,0.6)'; for (let k = 0; k < 5; k++) { ctx.beginPath(); ctx.arc(Math.cos(k * 2.3) * R * 0.45, Math.sin(k * 2.3) * R * 0.35, R * 0.08, 0, TAU); ctx.fill(); }
      ctx.fillStyle = '#facc15'; for (const sd of [-1, 1]) { ctx.beginPath(); ctx.arc(sd * R * 0.3, -R * 0.65, R * 0.12, 0, TAU); ctx.fill(); ctx.fillStyle = '#111'; ctx.fillRect(sd * R * 0.3 - R * 0.02, -R * 0.74, R * 0.04, R * 0.18); ctx.fillStyle = '#facc15'; }
      break;
    }
    case 'crab': {
      ctx.fillStyle = '#115e59'; for (const sd of [-1, 1]) { ctx.beginPath(); ctx.arc(sd * R * 1.05, -R * 0.45, R * 0.3, 0, TAU); ctx.fill(); }
      ctx.fillStyle = '#0f766e'; ctx.beginPath(); ctx.ellipse(0, 0, R, R * 0.7, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#2dd4bf'; ctx.beginPath(); ctx.ellipse(0, -R * 0.1, R * 0.7, R * 0.45, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(204,251,241,0.6)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(0, R * 0.2, R * 0.5, -2.6, -0.5); ctx.stroke();
      break;
    }
    case 'herald': {  // 裂谷先锋：独眼甲壳
      ctx.fillStyle = '#2e1065'; for (let k = -2; k <= 2; k++) { ctx.beginPath(); ctx.moveTo(k * R * 0.35, -R * 0.75); ctx.lineTo(k * R * 0.45, -R * 1.25 - Math.abs(k) * -R * 0.1); ctx.lineTo(k * R * 0.35 + R * 0.12, -R * 0.75); ctx.fill(); }
      ctx.fillStyle = '#3b0764'; ctx.beginPath(); ctx.ellipse(0, 0, R * 1.1, R * 0.95, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#581c87'; for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.ellipse(0, R * (0.55 - k * 0.3), R * (1.0 - k * 0.12), R * 0.22, 0, Math.PI, TAU); ctx.fill(); }
      ctx.strokeStyle = 'rgba(216,180,254,0.45)'; ctx.lineWidth = 2; for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.ellipse(0, R * (0.55 - k * 0.3), R * (1.0 - k * 0.12), R * 0.22, 0, Math.PI, TAU); ctx.stroke(); }
      const pu = 0.7 + 0.3 * Math.sin(T * 3), g = ctx.createRadialGradient(0, -R * 0.35, 1, 0, -R * 0.35, R * 0.45); g.addColorStop(0, '#fdf4ff'); g.addColorStop(0.35, enr ? '#f43f5e' : '#e879f9'); g.addColorStop(1, 'rgba(168,85,247,0)');
      ctx.fillStyle = '#0b0614'; ctx.beginPath(); ctx.ellipse(0, -R * 0.35, R * 0.42, R * 0.3, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, -R * 0.35, R * 0.32 * pu, 0, TAU); ctx.fill();
      ctx.fillStyle = '#0b0614'; ctx.beginPath(); ctx.ellipse(0, -R * 0.35, R * 0.05, R * 0.18, 0, 0, TAU); ctx.fill();
      break;
    }
    case 'dragon': {  // 风暴龙王：多层翼 + 能量核心
      const fl = Math.sin(T * 2.4) * 0.18, core = enr ? '#f43f5e' : '#818cf8';
      for (let L = 2; L >= 0; L--) for (const sd of [-1, 1]) {
        ctx.save(); ctx.scale(sd, 1); ctx.rotate(fl * (1 + L * 0.3) - 0.1);
        ctx.fillStyle = ['#1e1b4b', '#312e81', '#4338ca'][L]; ctx.globalAlpha = 0.95 - L * 0.12;
        const k = 1 + L * 0.28; ctx.beginPath(); ctx.moveTo(R * 0.3, -R * 0.2); ctx.quadraticCurveTo(R * 1.4 * k, -R * 1.3 * k, R * 2.3 * k, -R * 0.6 * k); ctx.lineTo(R * 1.9 * k, -R * 0.15 * k); ctx.lineTo(R * 2.1 * k, R * 0.3 * k); ctx.lineTo(R * 1.5 * k, R * 0.2 * k); ctx.lineTo(R * 1.4 * k, R * 0.65 * k); ctx.quadraticCurveTo(R * 0.8, R * 0.5, R * 0.3, R * 0.35); ctx.closePath(); ctx.fill();
        ctx.globalAlpha = 1; ctx.strokeStyle = 'rgba(165,180,252,0.35)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(R * 0.4, 0); ctx.lineTo(R * 2.0 * k, -R * 0.5 * k); ctx.moveTo(R * 0.4, R * 0.1); ctx.lineTo(R * 1.6 * k, R * 0.2 * k); ctx.stroke();
        ctx.restore();
      }
      ctx.fillStyle = '#1e1b4b'; ctx.beginPath(); ctx.moveTo(0, R * 1.6); ctx.quadraticCurveTo(R * 0.35, R * 0.9, R * 0.15, R * 0.6); ctx.lineTo(-R * 0.15, R * 0.6); ctx.quadraticCurveTo(-R * 0.35, R * 0.9, 0, R * 1.6); ctx.fill();
      ctx.fillStyle = '#312e81'; ctx.beginPath(); ctx.ellipse(0, 0, R * 0.55, R * 0.85, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#3730a3'; ctx.beginPath(); ctx.moveTo(0, -R * 1.45); ctx.lineTo(R * 0.4, -R * 0.55); ctx.lineTo(-R * 0.4, -R * 0.55); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#a5b4fc'; for (const sd of [-1, 1]) { ctx.beginPath(); ctx.moveTo(sd * R * 0.2, -R * 1.0); ctx.lineTo(sd * R * 0.55, -R * 1.45); ctx.lineTo(sd * R * 0.3, -R * 0.95); ctx.fill(); }
      const g = ctx.createRadialGradient(0, 0, 1, 0, 0, R * 0.5); g.addColorStop(0, '#eef2ff'); g.addColorStop(0.4, core); g.addColorStop(1, 'rgba(99,102,241,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, R * 0.05, R * (0.42 + 0.05 * Math.sin(T * 6)), 0, TAU); ctx.fill();
      ctx.strokeStyle = hexA(enr ? '#fda4af' : '#c7d2fe', 0.8); ctx.lineWidth = 1.5; ctx.beginPath(); for (let k = 0; k < 3; k++) { const a = T * 4 + k * 2.1; ctx.moveTo(Math.cos(a) * R * 0.15, Math.sin(a) * R * 0.15); ctx.lineTo(Math.cos(a + 0.4) * R * 0.5, Math.sin(a + 0.4) * R * 0.5); ctx.lineTo(Math.cos(a) * R * 0.7, Math.sin(a) * R * 0.7); } ctx.stroke();
      ctx.fillStyle = enr ? '#fb7185' : '#fde047'; for (const sd of [-1, 1]) { ctx.beginPath(); ctx.arc(sd * R * 0.14, -R * 1.05, R * 0.06, 0, TAU); ctx.fill(); }
      break;
    }
    default: ctx.fillStyle = '#64748b'; ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.fill();
  }
}

const JCOL = ['#f97316', '#ef4444', '#a3e635', '#fb923c', '#c084fc', '#60a5fa'];
/** 野怪 / Boss / 预警技能 / 营地计时 */
export function drawRiftNeutrals(r, st, me, t) {
  const ctx = r.ctx, s = r.cam.s, jg = st.jg, onS = (p, m) => p.x > -m && p.x < r.w + m && p.y > -m && p.y < r.h + m;
  // 预警技能
  for (const k of (jg && jg.k) || []) {
    const [x, y, R0, fr, code, ang, deg] = k, p = r.ws(x, y), R = R0 * s, col = JCOL[code] || '#f97316';
    if (!onS(p, R + 20)) continue;
    ctx.save();
    if (code === 4) {
      const a0 = ang - deg * Math.PI / 360, a1 = ang + deg * Math.PI / 360;
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.arc(p.x, p.y, R, a0, a1); ctx.closePath(); ctx.fillStyle = hexA(col, 0.14); ctx.fill(); ctx.strokeStyle = hexA(col, 0.8); ctx.lineWidth = 2; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.arc(p.x, p.y, R * fr, a0, a1); ctx.closePath(); ctx.fillStyle = hexA(col, 0.32); ctx.fill();
    } else {
      ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, TAU); ctx.fillStyle = hexA(col, 0.12); ctx.fill(); ctx.strokeStyle = hexA(col, 0.85); ctx.lineWidth = 2; ctx.setLineDash(code === 1 ? [10, 6] : []); ctx.stroke(); ctx.setLineDash([]);
      ctx.beginPath(); ctx.arc(p.x, p.y, R * fr, 0, TAU); ctx.fillStyle = hexA(col, 0.28); ctx.fill();
      if (code === 2) { const h = (1 - fr) * 160 * s; ctx.fillStyle = '#bef264'; ctx.beginPath(); ctx.arc(p.x, p.y - h, 7 * Math.max(0.7, s), 0, TAU); ctx.fill(); }
    }
    ctx.restore();
  }
  // 营地刷新计时 + Boss 坑计时
  if (jg) {
    CAMPS5.forEach((c, i) => {
      const left = jg.c[i]; if (!(left > 0) || c.id === 'crab') return;
      const p = r.ws(c.x, c.y); if (!onS(p, 60)) return;
      ctx.fillStyle = 'rgba(2,6,23,0.55)'; ctx.beginPath(); ctx.arc(p.x, p.y, 16, 0, TAU); ctx.fill();
      ctx.strokeStyle = hexA(NCOL[c.mobs[0][0]] || '#94a3b8', 0.7); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(p.x, p.y, 16, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, left / (c.respawn || 60))); ctx.stroke();
      ctx.fillStyle = '#e2e8f0'; ctx.font = '700 11px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(left), p.x, p.y);
    });
    for (const [key, left, P, nm] of [['d', jg.d, RIFT.pits.dragon, '风暴龙王'], ['h', jg.h, RIFT.pits.herald, '裂谷先锋']]) {
      if (!(left > 0)) continue;
      const p = r.ws(P.x, P.y); if (!onS(p, 120)) continue;
      ctx.font = '800 ' + Math.round(Math.max(12, 18 * s)) + 'px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = left <= 20 ? '#fde68a' : 'rgba(196,181,253,0.8)'; ctx.fillText(nm + ' ' + Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0'), p.x, p.y);
    }
  }
  // 单位
  for (const n of st.n || []) {
    if (n[1] < 5) continue;
    const [id, k, tm, x, y, hp, mhp, tg, atk] = n, type = MCODE5[k] || 'wolf', p = r.ws(x, y), R = radiusOf(type) * s;
    if (!onS(p, R * 3 + 40)) continue;
    let ang = 0; const tu = tg ? (st.u.find(u => u.id === tg) || null) : null;
    const pv = prevPos.get(id);
    if (tu) ang = Math.atan2(tu.y - y, tu.x - x) + Math.PI / 2;
    else if (pv && Math.hypot(x - pv.x, y - pv.y) > 0.5) ang = Math.atan2(y - pv.y, x - pv.x) + Math.PI / 2;
    else if (pv) ang = pv.a;
    prevPos.set(id, { x, y, a: ang });
    const boss = type === 'dragon' || type === 'herald', enr = boss && hp < mhp * 0.5 && type === 'dragon';
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(p.x + 4 * s, p.y + R * 0.7, R * 1.0, R * 0.45, 0, 0, TAU); ctx.fill();
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(boss ? (type === 'herald' ? ang : 0) : ang);
    if (atk >= 0) ctx.scale(1 + 0.08 * atk, 1 + 0.08 * atk);
    drawMob(ctx, type, R, t, id, enr);
    ctx.restore();
    if (enr) { ctx.strokeStyle = 'rgba(244,63,94,' + (0.3 + 0.3 * Math.sin(t * 0.01)) + ')'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(p.x, p.y, R * 1.9, 0, TAU); ctx.stroke(); }
    const big = boss || MNAME5[type];
    const bw = boss ? 130 : big ? 60 : 32, by = p.y - R * (boss ? 1.9 : 1.5) - 10;
    r.npcBar(p.x, by, bw, boss ? 8 : big ? 5 : 4, hp / mhp, NCOL[type] || '#fbbf24');
    if (big && s > 0.45) { ctx.font = (boss ? '800 ' : '700 ') + Math.round(Math.max(10, (boss ? 14 : 11) * s)) + 'px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.fillStyle = boss ? '#e9d5ff' : 'rgba(226,232,240,0.78)'; ctx.fillText(MNAME5[type] + (enr ? ' · 狂暴' : ''), p.x, by - 3); }
  }
  if (prevPos.size > 400) prevPos.clear();
  // 野怪攻击特效（羽箭 / 撕咬残影 / 碎甲）
  const now = performance.now();
  r.rfx = (r.rfx || []).filter(f => now - f.t0 < f.d);
  for (const f of r.rfx) {
    const k = (now - f.t0) / f.d;
    if (f.k === 'feather') { const x = f.x0 + (f.x1 - f.x0) * k, y = f.y0 + (f.y1 - f.y0) * k, p = r.ws(x, y), a = Math.atan2(f.y1 - f.y0, f.x1 - f.x0); ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(a); ctx.fillStyle = '#fb7185'; ctx.beginPath(); ctx.moveTo(10 * s, 0); ctx.lineTo(-10 * s, -4 * s); ctx.lineTo(-6 * s, 0); ctx.lineTo(-10 * s, 4 * s); ctx.closePath(); ctx.fill(); ctx.restore(); }
    else if (f.k === 'bite') { const p = r.ws(f.x1, f.y1), a = Math.atan2(f.y1 - f.y0, f.x1 - f.x0); ctx.strokeStyle = 'rgba(232,121,249,' + (1 - k) + ')'; ctx.lineWidth = 3; for (const o of [-0.5, 0, 0.5]) { ctx.beginPath(); ctx.arc(p.x, p.y, (18 + 10 * k) * s, a + o - 0.3, a + o + 0.3); ctx.stroke(); } const q = r.ws(f.x0, f.y0); ctx.strokeStyle = 'rgba(167,139,250,' + 0.5 * (1 - k) + ')'; ctx.lineWidth = 6 * s; ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(p.x, p.y); ctx.stroke(); }
    else if (f.k === 'burst') { const p = r.ws(f.x1, f.y1); ctx.strokeStyle = hexA(f.c || '#e2e8f0', 1 - k); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(p.x, p.y, (12 + 50 * k) * s * (f.R || 1), 0, TAU); ctx.stroke(); for (let j = 0; j < 6; j++) { const a = j / 6 * TAU; ctx.fillStyle = hexA(f.c || '#a8a29e', 1 - k); ctx.fillRect(p.x + Math.cos(a) * 40 * k * s, p.y + Math.sin(a) * 40 * k * s, 4, 4); } }
  }
}
/** 事件 → 野怪特效 */
export function riftEvent(r, e, st) {
  if (!st || !r) return;
  const find = id => { const n = (st.n || []).find(o => o[0] === id); if (n) return { x: n[3], y: n[4] }; const u = st.u.find(o => o.id === id); return u ? { x: u.x, y: u.y } : null; };
  r.rfx = r.rfx || [];
  if (e.e === 'mobAtk') {
    const a = find(e.u), b = find(e.t); if (!a || !b) return;
    if (e.mt === 'chick' || e.mt === 'raptorKing') r.rfx.push({ k: 'feather', x0: a.x, y0: a.y, x1: b.x, y1: b.y, t0: performance.now(), d: 260 });
    else if (e.mt === 'wolf' || e.mt === 'alpha') r.rfx.push({ k: 'bite', x0: a.x, y0: a.y, x1: b.x, y1: b.y, t0: performance.now(), d: 300 });
    else r.rfx.push({ k: 'burst', x1: b.x, y1: b.y, t0: performance.now(), d: 260, c: NCOL[e.mt], R: 0.5 });
  } else if (e.e === 'mobSplit') r.rfx.push({ k: 'burst', x1: e.x, y1: e.y, t0: performance.now(), d: 500, c: '#a8a29e', R: 1.4 });
  else if (e.e === 'bossEnrage') r.rfx.push({ k: 'burst', x1: e.x, y1: e.y, t0: performance.now(), d: 900, c: '#f43f5e', R: 4 });
  if (r.rfx.length > 80) r.rfx.splice(0, r.rfx.length - 80);
}

// ---------- 小地图 ----------
let mmCache = null;
function mmStatic(W, dpr) {
  const c = document.createElement('canvas'); c.width = Math.round(W * dpr); c.height = Math.round(W * dpr);
  const g = c.getContext('2d'), k = W * dpr / (HW * 2); g.setTransform(k, 0, 0, k, HW * k, HW * k);
  const gr = g.createLinearGradient(-HW, HW, HW, -HW); gr.addColorStop(0, '#16253a'); gr.addColorStop(0.5, '#121822'); gr.addColorStop(1, '#2a1a1c');
  g.fillStyle = gr; g.fillRect(-HW, -HW, HW * 2, HW * 2);
  g.fillStyle = 'rgba(6,30,20,0.7)'; g.fillRect(-2470, -2470, 4940, 4940);
  g.strokeStyle = '#0e4a66'; g.lineWidth = 420; g.beginPath(); g.moveTo(-HW, -HW); g.lineTo(HW, HW); g.stroke();
  for (const B of BASES) { g.fillStyle = B.t === 0 ? 'rgba(56,189,248,0.25)' : 'rgba(251,113,133,0.25)'; g.beginPath(); g.arc(B.c.x, B.c.y, 1000, 0, TAU); g.fill(); }
  g.lineJoin = 'round'; g.lineCap = 'round'; g.strokeStyle = 'rgba(203,213,225,0.42)'; g.lineWidth = 230;
  for (const P of PATHS) { strokePts(g, P); g.stroke(); }
  g.strokeStyle = 'rgba(15,23,42,0.95)';
  for (const wl of MAP.walls) { g.lineWidth = wl.r * 2.4; strokePts(g, wl.pts); g.stroke(); }
  g.fillStyle = 'rgba(15,23,42,0.95)'; for (const r of MAP.rocks) { g.beginPath(); g.arc(r.x, r.y, r.r * 1.1, 0, TAU); g.fill(); }
  g.fillStyle = 'rgba(74,222,128,0.5)'; for (const b of MAP.brush) { g.beginPath(); g.ellipse(b.x, b.y, b.rx, b.ry, b.a * Math.PI / 180, 0, TAU); g.fill(); }
  for (const P of [RIFT.pits.dragon, RIFT.pits.herald]) { g.strokeStyle = 'rgba(167,139,250,0.6)'; g.lineWidth = 60; g.beginPath(); g.arc(P.x, P.y, P.r, 0, TAU); g.stroke(); }
  return c;
}
export function riftMinimapRect(r) {
  const W = Math.round(Math.min(178, Math.max(100, Math.min(r.h * 0.3, r.w * 0.17))));
  return { x0: r.w - W - 10, y0: 46, W };
}
export function drawRiftMinimap(r, st, me, t) {
  const ctx = r.ctx, { x0, y0, W } = riftMinimapRect(r), dpr = r.dpr;
  if (!mmCache || mmCache.W !== W || mmCache.dpr !== dpr) mmCache = { W, dpr, c: mmStatic(W, dpr) };
  const mx = x => x0 + (x + HW) / (2 * HW) * W, my = y => y0 + (y + HW) / (2 * HW) * W;
  ctx.fillStyle = 'rgba(2,6,23,0.8)'; ctx.fillRect(x0 - 3, y0 - 3, W + 6, W + 6);
  ctx.drawImage(mmCache.c, x0, y0, W, W);
  ctx.strokeStyle = 'rgba(148,163,184,0.55)'; ctx.lineWidth = 1; ctx.strokeRect(x0 - 3, y0 - 3, W + 6, W + 6);
  // 友方视野
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  for (const u of st.u) if (!u.dead && u.tm === me.team) { ctx.beginPath(); ctx.arc(mx(u.x), my(u.y), 900 / (2 * HW) * W, 0, TAU); ctx.fill(); }
  // 防御塔：9 塔状态（存活 / 无敌保护 / 已摧毁）
  const alive = new Map(); for (const n of st.n || []) if (n[1] === 3 || n[1] === 4) alive.set(Math.round(n[3]) + ',' + Math.round(n[4]), n);
  for (const T of TOWERS) {
    const n = alive.get(Math.round(T.x) + ',' + Math.round(T.y)), x = mx(T.x), y = my(T.y), col = T.t === me.team ? ALLY : ENEMY;
    if (n) { ctx.fillStyle = col; ctx.fillRect(x - 3, y - 3, 6, 6); ctx.strokeStyle = n[9] ? 'rgba(226,232,240,0.6)' : '#0f172a'; ctx.lineWidth = 1; ctx.strokeRect(x - 3.5, y - 3.5, 7, 7); const f = n[5] / n[6]; if (f < 0.99) { ctx.fillStyle = '#0f172a'; ctx.fillRect(x - 3, y + 4, 6, 1.5); ctx.fillStyle = col; ctx.fillRect(x - 3, y + 4, 6 * f, 1.5); } }
    else { ctx.strokeStyle = hexA(col, 0.55); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(x - 3, y - 3); ctx.lineTo(x + 3, y + 3); ctx.moveTo(x + 3, y - 3); ctx.lineTo(x - 3, y + 3); ctx.stroke(); }
  }
  for (const B of BASES) { const n = alive.get(Math.round(B.c.x) + ',' + Math.round(B.c.y)), col = B.t === me.team ? ALLY : ENEMY; ctx.save(); ctx.translate(mx(B.c.x), my(B.c.y)); ctx.rotate(Math.PI / 4); ctx.fillStyle = n ? col : 'rgba(100,116,139,0.6)'; ctx.fillRect(-4.5, -4.5, 9, 9); ctx.restore(); }
  // 小兵
  for (const n of st.n || []) if (n[1] <= 2) { ctx.fillStyle = n[2] === me.team ? 'rgba(125,211,252,0.9)' : 'rgba(252,165,165,0.9)'; ctx.fillRect(mx(n[3]) - 1, my(n[4]) - 1, 2, 2); }
  // 营地
  if (st.jg) CAMPS5.forEach((c, i) => {
    const x = mx(c.x), y = my(c.y), live = !(st.jg.c[i] > 0), col = NCOL[c.mobs[0][0]] || '#fbbf24', big = c.id === 'red' || c.id === 'blue';
    if (c.id === 'crab') { if (live) { const n = (st.n || []).find(o => o[1] === 12 && Math.hypot(o[3] - c.x, o[4] - c.y) < 600); ctx.fillStyle = '#5eead4'; ctx.beginPath(); ctx.arc(n ? mx(n[3]) : x, n ? my(n[4]) : y, 2.4, 0, TAU); ctx.fill(); } return; }
    ctx.beginPath(); if (big) ctx.arc(x, y, 3.4, 0, TAU); else { ctx.moveTo(x, y - 2.8); ctx.lineTo(x + 2.8, y); ctx.lineTo(x, y + 2.8); ctx.lineTo(x - 2.8, y); ctx.closePath(); }
    if (live) { ctx.fillStyle = col; ctx.fill(); } else { ctx.strokeStyle = st.jg.c[i] <= 10 && Math.floor(t / 300) % 2 ? col : 'rgba(148,163,184,0.55)'; ctx.lineWidth = 1; ctx.stroke(); }
  });
  // 双坑 Boss 计时
  ctx.font = '700 9px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const [left, P, col, tag] of [[st.jg ? st.jg.d : 1, RIFT.pits.dragon, '#818cf8', '龙'], [st.jg ? st.jg.h : 1, RIFT.pits.herald, '#c084fc', '锋']]) {
    const x = mx(P.x), y = my(P.y);
    ctx.beginPath(); ctx.arc(x, y, 6, 0, TAU); ctx.fillStyle = left > 0 ? 'rgba(15,23,42,0.85)' : col; ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.fillStyle = left > 0 ? col : '#0f172a'; ctx.fillText(tag, x, y + 0.5);
    if (left > 0) { ctx.fillStyle = 'rgba(226,232,240,0.9)'; ctx.fillText(Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0'), x, y + 12); }
  }
  // 英雄（10 人头像点；草中敌人不显示）
  for (const u of st.u) {
    if (u.dead || (u.hd && u.tm !== me.team)) continue;
    const x = mx(u.x), y = my(u.y), mine = u.id === me.unitId, col = u.tm === me.team ? ALLY : ENEMY;
    ctx.beginPath(); ctx.arc(x, y, mine ? 6 : 5, 0, TAU); ctx.fillStyle = '#0f172a'; ctx.fill(); ctx.lineWidth = mine ? 2 : 1.5; ctx.strokeStyle = mine ? '#fff' : col; ctx.stroke();
    ctx.fillStyle = col; ctx.font = '800 7px system-ui'; ctx.fillText(((HEROES[u.h] && HEROES[u.h].name) || '?').slice(0, 1), x, y + 0.5);
  }
  // 视野框
  const vw = r.w / 2 / r.cam.s, vh = r.h / 2 / r.cam.s;
  ctx.strokeStyle = 'rgba(248,250,252,0.55)'; ctx.lineWidth = 1; ctx.strokeRect(mx(r.cam.x - vw), my(r.cam.y - vh), vw / HW * W, vh / HW * W);
}
