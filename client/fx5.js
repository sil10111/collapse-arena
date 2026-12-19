// v1.14 律动（黑胶合成波）/ 墨蛛（哥特彩绘玻璃）/ 两仪（极简黑白太极）：区域、预警、造型、投射物、事件特效与音效（纯 Canvas 几何）
import { HEROES } from '../shared/config/heroes/index.js';
import { pointDist } from './fx2.js';

const TAU = Math.PI * 2;
const MOBILE = (typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches) || (typeof innerWidth !== 'undefined' && innerWidth < 1000);
const MAXP = MOBILE ? 200 : 520;
const Q = n => Math.max(1, Math.round(n * (MOBILE ? 0.5 : 1)));
const VINYL = '#0f0a1e', PINK = '#ff2a85', CYAN = '#00f0ff';
const GOTH = '#1a0b14', CRIM = '#e11d48', GLASS = '#fde047', SILK = '#e2e8f0';
const YANG = '#f8fafc', YIN = '#09090b', GOLD = '#fbbf24';
const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + Math.max(0, Math.min(1, a)).toFixed(3) + ')'; };
const SK = (h, slot) => HEROES[h].skills.find(s => s.slot === slot);
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp01 = v => Math.max(0, Math.min(1, v));
const easeOut = k => 1 - (1 - k) * (1 - k);
export const HERO5 = new Set(['lvdong', 'mozhu', 'liangyi']);
const HCOL = { lvdong: PINK, mozhu: CRIM, liangyi: GOLD };

const fxs = [], parts = [];
let lastT = 0;
const F = (f, delay = 0) => { f.t0 = performance.now() + delay; fxs.push(f); if (fxs.length > 140) fxs.shift(); };
const P = p => { if (parts.length >= MAXP) parts.shift(); p.t0 = performance.now(); p.z = p.z || 0; parts.push(p); };
function burst(x, y, n, col, spd = 160, life = 550, size = 3, kind = 'spark') {
  for (let i = 0; i < Q(n); i++) { const a = Math.random() * TAU, v = rnd(spd * 0.3, spd); P({ kind, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: rnd(20, 80), life: rnd(life * 0.6, life), size: rnd(size * 0.6, size), col }); }
}
function poly(ctx, x, y, r, n, rot) { ctx.beginPath(); for (let i = 0; i <= n; i++) { const a = rot + i * TAU / n; i ? ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r) : ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } ctx.closePath(); }
function glow(ctx, x, y, r, col, a) { const g = ctx.createRadialGradient(x, y, 0, x, y, Math.max(1, r)); g.addColorStop(0, rgba(col, a)); g.addColorStop(1, rgba(col, 0)); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, Math.max(1, r), 0, TAU); ctx.fill(); }
const z5map = state => { const m = new Map(); if (state && state.z5) for (const z of state.z5) m.set(z[0], z); return m; };

// —— 区域（舞池 / 彩绘三角蛛网 / 收网预警 / 阴形态月痕） ——
export function drawZones5(R, state, me, t) {
  if (!state.z) return;
  const ctx = R.ctx, s = R.cam.s, Z5 = z5map(state);
  const wnodes = new Map();
  for (const [id, k, team, x, y, r, zt, dur] of state.z) {
    if (k !== 'encore' && k !== 'wnode' && k !== 'webSnap' && k !== 'yinTrail') continue;
    const p = R.ws(x, y), rr = r * s, enemy = team !== me.team, ex = Z5.get(id) || [id];
    const fade = Math.min(1, (dur - zt) / 0.3, zt / 0.1 + 0.25);
    ctx.save();
    if (k === 'encore') {
      // 霓虹频谱舞池：深黑底 + 霓虹透视格 + 动态均衡器柱状波形
      ctx.beginPath(); ctx.arc(p.x, p.y, rr, 0, TAU); ctx.fillStyle = rgba(VINYL, 0.35 * fade); ctx.fill();
      ctx.save(); ctx.clip();
      const step = Math.max(18, 44 * s);
      ctx.strokeStyle = rgba(CYAN, 0.14 * fade); ctx.lineWidth = 1;
      for (let gx = -rr; gx <= rr; gx += step) { ctx.beginPath(); ctx.moveTo(p.x + gx, p.y - rr); ctx.lineTo(p.x + gx, p.y + rr); ctx.stroke(); }
      for (let gy = -rr; gy <= rr; gy += step) { ctx.beginPath(); ctx.moveTo(p.x - rr, p.y + gy); ctx.lineTo(p.x + rr, p.y + gy); ctx.stroke(); }
      ctx.restore();
      ctx.globalCompositeOperation = 'lighter';
      const bars = MOBILE ? 24 : 36;
      for (let i = 0; i < bars; i++) {
        const a = i * TAU / bars + t * 0.0005;
        const h = (0.08 + 0.14 * Math.abs(Math.sin(t * 0.008 + i * 0.7))) * rr;
        ctx.beginPath(); ctx.moveTo(p.x + Math.cos(a) * (rr - h), p.y + Math.sin(a) * (rr - h)); ctx.lineTo(p.x + Math.cos(a) * rr, p.y + Math.sin(a) * rr);
        ctx.strokeStyle = rgba(i % 2 ? PINK : CYAN, 0.85 * fade); ctx.lineWidth = Math.max(2, 4 * s); ctx.stroke();
      }
      ctx.beginPath(); ctx.arc(p.x, p.y, rr, 0, TAU); ctx.strokeStyle = rgba(enemy ? '#fb7185' : PINK, 0.9 * fade); ctx.lineWidth = 3; ctx.stroke();
      const pulse = (t * 0.0018) % 1;
      ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1, rr * pulse), 0, TAU); ctx.strokeStyle = rgba(CYAN, (1 - pulse) * 0.5 * fade); ctx.lineWidth = 2; ctx.stroke();
    } else if (k === 'wnode') {
      const ownId = ex[1] || team;
      let arr = wnodes.get(ownId); if (!arr) wnodes.set(ownId, arr = []);
      arr.push({ x, y, p, team, fade });
      // 琉璃蛛丝节点
      const q = 11 * Math.max(0.8, s);
      poly(ctx, p.x, p.y, q, 4, t * 0.0015 + id); ctx.fillStyle = rgba(GOTH, 0.9 * fade); ctx.fill();
      ctx.strokeStyle = rgba(enemy ? '#fb7185' : GLASS, 0.95 * fade); ctx.lineWidth = 2; ctx.stroke();
      ctx.beginPath(); ctx.arc(p.x, p.y, q * 0.35, 0, TAU); ctx.fillStyle = rgba(CRIM, 0.9 * fade); ctx.fill();
    } else if (k === 'webSnap') {
      const prog = clamp01(zt / dur);
      ctx.beginPath(); ctx.arc(p.x, p.y, rr, 0, TAU); ctx.fillStyle = rgba(CRIM, (0.08 + 0.18 * prog)); ctx.fill();
      ctx.strokeStyle = rgba(GLASS, 0.9); ctx.lineWidth = 2.5; ctx.setLineDash([10, 6]); ctx.lineDashOffset = t * 0.08; ctx.stroke(); ctx.setLineDash([]);
      ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(2, rr * (1 - prog * 0.85)), 0, TAU); ctx.strokeStyle = rgba(CRIM, 0.95); ctx.lineWidth = 3.5; ctx.stroke();
      for (let i = 0; i < 6; i++) { const a = i * TAU / 6 + prog * 0.4; ctx.beginPath(); ctx.moveTo(p.x + Math.cos(a) * rr, p.y + Math.sin(a) * rr); ctx.lineTo(p.x + Math.cos(a) * rr * (1 - prog * 0.8), p.y + Math.sin(a) * rr * (1 - prog * 0.8)); ctx.strokeStyle = rgba(SILK, 0.85); ctx.lineWidth = 1.6; ctx.stroke(); }
    } else if (k === 'yinTrail') {
      const q = R.ws(ex[1] ?? x, ex[2] ?? y);
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y);
      ctx.strokeStyle = rgba(YIN, 0.65 * fade); ctx.lineWidth = 46 * s; ctx.stroke();
      ctx.strokeStyle = rgba(YANG, 0.55 * fade); ctx.lineWidth = 3 * s; ctx.setLineDash([12, 10]); ctx.lineDashOffset = -t * 0.04; ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.restore();
  }
  // 彩绘三角蛛网领域（3 个节点两两 ≤ 780）
  for (const [, ns] of wnodes) {
    if (ns.length < 3) continue;
    const [a, b, c] = ns, mx = HEROES.mozhu.trait.maxEdge;
    if (Math.hypot(a.x - b.x, a.y - b.y) > mx || Math.hypot(b.x - c.x, b.y - c.y) > mx || Math.hypot(c.x - a.x, c.y - a.y) > mx) continue;
    const cx = (a.p.x + b.p.x + c.p.x) / 3, cy = (a.p.y + b.p.y + c.p.y) / 3, enemy = a.team !== me.team;
    ctx.save();
    ctx.beginPath(); ctx.moveTo(a.p.x, a.p.y); ctx.lineTo(b.p.x, b.p.y); ctx.lineTo(c.p.x, c.p.y); ctx.closePath();
    ctx.fillStyle = rgba(enemy ? '#9f1239' : CRIM, 0.16); ctx.fill();
    ctx.strokeStyle = rgba(SILK, 0.9); ctx.lineWidth = 2.4; ctx.stroke();
    // 彩绘玻璃放射丝 + 同心三角网纹
    ctx.strokeStyle = rgba(GLASS, 0.45); ctx.lineWidth = 1.2;
    for (const v of [a.p, b.p, c.p]) { ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(v.x, v.y); ctx.stroke(); }
    for (const f of [0.33, 0.66]) {
      ctx.beginPath();
      ctx.moveTo(cx + (a.p.x - cx) * f, cy + (a.p.y - cy) * f);
      ctx.lineTo(cx + (b.p.x - cx) * f, cy + (b.p.y - cy) * f);
      ctx.lineTo(cx + (c.p.x - cx) * f, cy + (c.p.y - cy) * f);
      ctx.closePath(); ctx.strokeStyle = rgba(SILK, 0.42); ctx.lineWidth = 1.1; ctx.stroke();
    }
    ctx.restore();
  }
  // 墨蛛锚丝连线
  for (const u of state.u) {
    if (u.h !== 'mozhu' || !u.wa || u.dead) continue;
    const a = R.ws(u.x, u.y), b = R.ws(u.wa[0], u.wa[1]);
    ctx.save();
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = rgba(SILK, 0.9); ctx.lineWidth = 2.2; ctx.stroke();
    poly(ctx, b.x, b.y, 9 * Math.max(0.8, s), 4, t * 0.005); ctx.fillStyle = CRIM; ctx.fill(); ctx.strokeStyle = GLASS; ctx.lineWidth = 2; ctx.stroke();
    ctx.restore();
  }
}

// —— 前摇预警 ——
export function drawTele5(R, u, me, t) {
  const c = u.c; if (!c || !HERO5.has(u.h) || c.s === 'basic' || c.k === 'basic') return false;
  const sk = SK(u.h, c.s); if (!sk) return false;
  if (c.p !== 'windup') return true;
  const ctx = R.ctx, s = R.cam.s, p = R.ws(u.x, u.y), ang = Math.atan2(c.ay, c.ax), enemy = u.tm !== me.team;
  const k = sk.windup ? clamp01(c.t / sk.windup) : 1, col = enemy ? '#fb7185' : HCOL[u.h];
  if (sk.kind === 'bassSlide') R.lineRect(p, ang, sk.dist * s, 56 * s, col, k);
  else if (sk.kind === 'webAnchor') R.lineRect(p, ang, sk.range * s, sk.width * s, enemy ? '#fb7185' : SILK, k);
  else if (sk.kind === 'taijiS1') {
    if ((u.fm || 0) === 0) { const hw = sk.coneDeg * Math.PI / 360; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.arc(p.x, p.y, sk.range * s, ang - hw, ang + hw); ctx.closePath(); ctx.fillStyle = rgba(GOLD, 0.14 + 0.14 * k); ctx.fill(); ctx.strokeStyle = rgba(YANG, 0.9); ctx.lineWidth = 2; ctx.stroke(); }
    else R.lineRect(p, ang, sk.yinRange * s, sk.yinWidth * s, enemy ? '#fb7185' : YANG, k);
  } else if (sk.kind === 'taijiS2') {
    if ((u.fm || 0) === 0) {
      const d = c.d || 0, q = R.ws(u.x + c.ax * d, u.y + c.ay * d), rr = sk.radius * s;
      ctx.beginPath(); ctx.arc(q.x, q.y, rr, 0, TAU); ctx.fillStyle = rgba(GOLD, 0.1 + 0.16 * k); ctx.fill(); ctx.strokeStyle = rgba(YANG, 0.9); ctx.lineWidth = 2.2; ctx.stroke();
      ctx.beginPath(); ctx.arc(q.x, q.y, Math.max(1, rr * k), 0, TAU); ctx.strokeStyle = rgba(GOLD, 0.85); ctx.lineWidth = 2; ctx.stroke();
    } else R.lineRect(p, ang, sk.yinDist * s, 50 * s, YANG, k);
  } else if (sk.aim === 'point') {
    const d = c.d || 0, q = R.ws(u.x + c.ax * d, u.y + c.ay * d), rr = (sk.radius || 80) * s;
    ctx.beginPath(); ctx.arc(q.x, q.y, rr, 0, TAU); ctx.fillStyle = rgba(col, 0.1 + 0.14 * k); ctx.fill(); ctx.strokeStyle = rgba(col, 0.85); ctx.lineWidth = 2; ctx.stroke();
  }
  return true;
}

// —— 瞄准预览 ——
export function drawAim5(R, u, aim) {
  if (!HERO5.has(u.h) || aim.slot === 'sp') return false;
  const ctx = R.ctx, s = R.cam.s, p = R.ws(u.x, u.y), ang = Math.atan2(aim.dy, aim.dx);
  const col = aim.cancel ? '#94a3b8' : HCOL[u.h];
  if (aim.slot === 'basic') {
    const b = HEROES[u.h].basic;
    const rng = (u.h === 'liangyi' && u.fm === 1) ? b.yinRange : b.range;
    R.lineRect(p, ang, rng * s, 36 * s, col, 0); return true;
  }
  const sk = SK(u.h, aim.slot); if (!sk) return false;
  if (sk.kind === 'bassSlide') { R.lineRect(p, ang, sk.dist * s, 56 * s, col, 0); return true; }
  if (sk.kind === 'webAnchor') { R.lineRect(p, ang, sk.range * s, sk.width * s, aim.cancel ? col : SILK, 0); return true; }
  if (sk.kind === 'taijiS1') {
    if ((u.fm || 0) === 0) { const hw = sk.coneDeg * Math.PI / 360; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.arc(p.x, p.y, sk.range * s, ang - hw, ang + hw); ctx.closePath(); ctx.fillStyle = rgba(GOLD, 0.12); ctx.fill(); ctx.strokeStyle = rgba(YANG, 0.85); ctx.lineWidth = 2; ctx.stroke(); }
    else R.lineRect(p, ang, sk.yinRange * s, sk.yinWidth * s, YANG, 0);
    return true;
  }
  if (sk.kind === 'taijiS2' && (u.fm || 0) === 1) { R.lineRect(p, ang, sk.yinDist * s, 50 * s, YANG, 0); return true; }
  if (sk.aim === 'point') {
    const d = pointDist(sk, aim.dist), q = R.ws(u.x + aim.dx * d, u.y + aim.dy * d), rr = (sk.radius || 80) * s;
    ctx.beginPath(); ctx.arc(p.x, p.y, sk.range * s, 0, TAU); ctx.strokeStyle = rgba(col, 0.25); ctx.lineWidth = 1.5; ctx.setLineDash([6, 6]); ctx.stroke(); ctx.setLineDash([]);
    ctx.beginPath(); ctx.arc(q.x, q.y, rr, 0, TAU); ctx.fillStyle = rgba(col, 0.1); ctx.fill(); ctx.strokeStyle = rgba(col, 0.9); ctx.lineWidth = 2; ctx.stroke();
    return true;
  }
  if (sk.radius) { ctx.beginPath(); ctx.arc(p.x, p.y, sk.radius * s, 0, TAU); ctx.strokeStyle = rgba(col, 0.55); ctx.lineWidth = 2; ctx.setLineDash([8, 6]); ctx.stroke(); ctx.setLineDash([]); }
  return true;
}

// —— 印记（两仪阳印/阴印） ——
export function drawAura5(R, u, t, p, y, r) {
  if (!u.tm5) return;
  const ctx = R.ctx, s = R.cam.s, yang = u.tm5 === 1, yy = y - r - 22 * s, q = 7 * Math.max(0.8, s);
  ctx.save(); ctx.translate(p.x, yy); ctx.rotate(t * 0.004 * (yang ? 1 : -1));
  ctx.beginPath(); ctx.arc(0, 0, q, -Math.PI / 2, Math.PI / 2); ctx.arc(0, 0, q * 0.45, Math.PI / 2, -Math.PI / 2, true); ctx.closePath();
  ctx.fillStyle = yang ? YANG : YIN; ctx.fill(); ctx.strokeStyle = yang ? GOLD : YANG; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.restore();
}

// —— 英雄造型 ——
export function drawHero5(R, u, me, t, p, y, r, col) {
  const ctx = R.ctx, s = R.cam.s;
  const f = u.c && u.c.ax !== undefined ? Math.atan2(u.c.ay, u.c.ax) : u.f;
  if (u.h === 'lvdong') {
    // 脚下匀速收缩的发光节拍环（0.75s 周期；舞池内变宽高亮）
    const ph = u.bp ?? 0, T = HEROES.lvdong.trait, per = u.bw ? T.encorePeriod : T.period, win = u.bw ? T.encoreWin : T.win;
    const inWin = Math.min(ph, 1 - ph) * per <= win;
    const rIn = r * 1.35, rOut = r * 2.55, rCur = rOut - ph * (rOut - rIn);
    ctx.save();
    ctx.beginPath(); ctx.arc(p.x, p.y, rIn, 0, TAU); ctx.strokeStyle = rgba(inWin ? '#fde047' : CYAN, inWin ? 0.95 : 0.4); ctx.lineWidth = inWin ? 3.2 : 1.6; ctx.stroke();
    ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1, rCur), 0, TAU); ctx.strokeStyle = rgba(inWin ? '#fde047' : PINK, inWin ? 0.95 : 0.75); ctx.lineWidth = inWin ? 3 : 2; ctx.stroke();
    ctx.restore();
    // 旋转几何黑胶唱片本体
    ctx.save(); ctx.translate(p.x, y);
    ctx.globalCompositeOperation = 'lighter'; glow(ctx, 0, 0, r * 1.8, u.tr ? PINK : CYAN, 0.25); ctx.globalCompositeOperation = 'source-over';
    ctx.beginPath(); ctx.arc(0, 0, r * 1.06, 0, TAU); ctx.fillStyle = VINYL; ctx.fill(); ctx.strokeStyle = u.tr ? PINK : CYAN; ctx.lineWidth = 2.4; ctx.stroke();
    ctx.save(); ctx.rotate(t * 0.004);
    for (const k of [0.85, 0.68, 0.52]) { ctx.beginPath(); ctx.arc(0, 0, r * k, 0, Math.PI * 1.4); ctx.strokeStyle = rgba(u.tr ? PINK : CYAN, 0.32); ctx.lineWidth = 1.2; ctx.stroke(); }
    ctx.restore();
    ctx.beginPath(); ctx.arc(0, 0, r * 0.36, 0, TAU); ctx.fillStyle = u.tr ? PINK : CYAN; ctx.fill();
    ctx.beginPath(); ctx.arc(0, 0, r * 0.12, 0, TAU); ctx.fillStyle = VINYL; ctx.fill();
    // 荧光唱针指向朝向
    ctx.rotate(f);
    ctx.beginPath(); ctx.moveTo(-r * 0.3, -r * 0.95); ctx.lineTo(r * 1.05, 0); ctx.strokeStyle = '#fde047'; ctx.lineWidth = 2.6; ctx.lineCap = 'round'; ctx.stroke();
    ctx.beginPath(); ctx.arc(r * 1.05, 0, 3 * Math.max(0.8, s), 0, TAU); ctx.fillStyle = PINK; ctx.fill();
    ctx.restore();
    // 连拍层数指示点
    const bs = u.bs || 0;
    for (let i = 0; i < bs; i++) { const xx = p.x + (i - (bs - 1) / 2) * 8 * s, yy = p.y + r + 10 * s; ctx.beginPath(); ctx.arc(xx, yy, 2.8 * s, 0, TAU); ctx.fillStyle = i % 2 ? CYAN : PINK; ctx.fill(); }
    return;
  }
  if (u.h === 'mozhu') {
    ctx.save(); ctx.translate(p.x, y); ctx.rotate(f);
    ctx.globalCompositeOperation = 'lighter'; glow(ctx, 0, 0, r * 1.65, u.wb ? GLASS : CRIM, 0.22); ctx.globalCompositeOperation = 'source-over';
    // 利落细长的对称几何节肢（6 条）
    ctx.strokeStyle = SILK; ctx.lineWidth = 1.8; ctx.lineCap = 'round';
    for (const sg of [-1, 1]) for (let i = -1; i <= 1; i++) {
      const a0 = sg * (1.05 + i * 0.42) + Math.sin(t * 0.008 + i * 2) * 0.08;
      const kx = Math.cos(a0) * r * 1.15, ky = Math.sin(a0) * r * 1.15;
      const tx = kx + Math.cos(a0 + sg * 0.35) * r * 0.65, ty = ky + Math.sin(a0 + sg * 0.35) * r * 0.65;
      ctx.beginPath(); ctx.moveTo(Math.cos(a0) * r * 0.5, Math.sin(a0) * r * 0.5); ctx.lineTo(kx, ky); ctx.lineTo(tx, ty); ctx.stroke();
    }
    // 八角菱形彩绘玻璃核
    poly(ctx, 0, 0, r * 1.02, 8, Math.PI / 8); ctx.fillStyle = GOTH; ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(r * 0.85, 0); ctx.lineTo(0, -r * 0.55); ctx.lineTo(-r * 0.75, 0); ctx.lineTo(0, r * 0.55); ctx.closePath();
    ctx.fillStyle = rgba(CRIM, 0.85); ctx.fill(); ctx.strokeStyle = GLASS; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(r * 0.85, 0); ctx.lineTo(-r * 0.75, 0); ctx.moveTo(0, -r * 0.55); ctx.lineTo(0, r * 0.55); ctx.strokeStyle = rgba(GLASS, 0.7); ctx.lineWidth = 1; ctx.stroke();
    ctx.restore();
    return;
  }
  // —— 两仪 ——
  const yin = (u.fm || 0) === 1;
  ctx.save(); ctx.translate(p.x, y);
  ctx.globalCompositeOperation = 'lighter'; glow(ctx, 0, 0, r * 1.75, yin ? YANG : GOLD, 0.24); ctx.globalCompositeOperation = 'source-over';
  // 咬合旋转的黑白半月太极几何体
  const rot = t * 0.002 * (yin ? -1 : 1);
  ctx.save(); ctx.rotate(rot);
  ctx.beginPath(); ctx.arc(0, 0, r * 1.04, -Math.PI / 2, Math.PI / 2); ctx.arc(0, r * 0.52, r * 0.52, Math.PI / 2, -Math.PI / 2, true); ctx.arc(0, -r * 0.52, r * 0.52, Math.PI / 2, -Math.PI / 2); ctx.closePath();
  ctx.fillStyle = yin ? '#18181b' : YANG; ctx.fill();
  ctx.beginPath(); ctx.arc(0, 0, r * 1.04, Math.PI / 2, -Math.PI / 2); ctx.arc(0, -r * 0.52, r * 0.52, -Math.PI / 2, Math.PI / 2, true); ctx.arc(0, r * 0.52, r * 0.52, -Math.PI / 2, Math.PI / 2); ctx.closePath();
  ctx.fillStyle = yin ? '#cbd5e1' : YIN; ctx.fill();
  ctx.beginPath(); ctx.arc(0, -r * 0.52, r * 0.16, 0, TAU); ctx.fillStyle = yin ? YANG : YIN; ctx.fill();
  ctx.beginPath(); ctx.arc(0, r * 0.52, r * 0.16, 0, TAU); ctx.fillStyle = yin ? YIN : YANG; ctx.fill();
  ctx.restore();
  ctx.beginPath(); ctx.arc(0, 0, r * 1.06, 0, TAU); ctx.strokeStyle = yin ? YANG : GOLD; ctx.lineWidth = 2.6; ctx.stroke();
  ctx.rotate(f);
  ctx.beginPath(); ctx.moveTo(r * 1.06, 0); ctx.lineTo(r * 1.38, 0); ctx.strokeStyle = yin ? YANG : GOLD; ctx.lineWidth = 2.4; ctx.lineCap = 'round'; ctx.stroke();
  ctx.restore();
}

// —— 投射物 ——
export function drawProj5(R, pr) {
  if (pr.k !== 'silk' && pr.k !== 'yinArc' && pr.k !== 'yinBlade') return false;
  const ctx = R.ctx, s = R.cam.s, p = R.ws(pr.x, pr.y), a = Math.atan2(pr.dy, pr.dx);
  ctx.save();
  if (pr.k === 'silk') {
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - pr.dx * 70 * s, p.y - pr.dy * 70 * s); ctx.strokeStyle = rgba(SILK, 0.9); ctx.lineWidth = 2.2; ctx.stroke();
    ctx.translate(p.x, p.y); ctx.rotate(a);
    ctx.beginPath(); ctx.moveTo(12 * s, 0); ctx.lineTo(-4 * s, -5 * s); ctx.lineTo(-4 * s, 5 * s); ctx.closePath(); ctx.fillStyle = GLASS; ctx.fill(); ctx.strokeStyle = CRIM; ctx.lineWidth = 1.4; ctx.stroke();
  } else {
    const big = pr.k === 'yinBlade', q = (big ? 22 : 16) * Math.max(0.8, s);
    ctx.translate(p.x, p.y); ctx.rotate(a);
    ctx.beginPath(); ctx.arc(0, 0, q, -Math.PI * 0.42, Math.PI * 0.42); ctx.arc(-q * 0.35, 0, q * 0.85, Math.PI * 0.38, -Math.PI * 0.38, true); ctx.closePath();
    ctx.fillStyle = YIN; ctx.fill(); ctx.strokeStyle = YANG; ctx.lineWidth = big ? 2.4 : 1.8; ctx.stroke();
  }
  ctx.restore();
  return true;
}

// —— 一次性特效 + 粒子 ——
export function drawFx5(R) {
  const ctx = R.ctx, s = R.cam.s, now = performance.now();
  const dt = Math.min(0.05, Math.max(0, (now - (lastT || now)) / 1000)); lastT = now;
  for (let i = fxs.length - 1; i >= 0; i--) {
    const f = fxs[i], age = now - f.t0; if (age < 0) continue;
    const k = age / f.dur; if (k >= 1) { fxs.splice(i, 1); continue; }
    const p = f.x !== undefined ? R.ws(f.x, f.y) : null;
    ctx.save();
    switch (f.type) {
      case 'shock': { const rr = (f.r0 + (f.r1 - f.r0) * easeOut(k)) * s; ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1, rr), 0, TAU); ctx.strokeStyle = rgba(f.col, (1 - k) * 0.92); ctx.lineWidth = (f.lw || 4) * (1 - k * 0.55) * Math.max(0.7, s); ctx.stroke(); if (f.fill) { ctx.fillStyle = rgba(f.col, (1 - k) * f.fill); ctx.fill(); } break; }
      case 'cone': { const hw = (f.deg || 115) * Math.PI / 360, rr = f.r * (0.65 + 0.35 * easeOut(k)) * s; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.arc(p.x, p.y, Math.max(1, rr), f.a - hw, f.a + hw); ctx.closePath(); ctx.fillStyle = rgba(f.col, (1 - k) * 0.3); ctx.fill(); ctx.strokeStyle = rgba(f.col, (1 - k) * 0.95); ctx.lineWidth = 3; ctx.stroke(); break; }
      case 'beam': { const a = R.ws(f.x0, f.y0), b = R.ws(f.x1, f.y1); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.strokeStyle = rgba(f.col, (1 - k) * 0.9); ctx.lineWidth = (f.w || 6) * s * (1 - k * 0.5); ctx.stroke(); break; }
      case 'text': { const yy = p.y - 36 * s - k * 28; ctx.font = '900 ' + (f.size || 15) + 'px system-ui'; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(2,6,23,' + (1 - k) + ')'; ctx.strokeText(f.txt, p.x, yy); ctx.fillStyle = rgba(f.col, 1 - k); ctx.fillText(f.txt, p.x, yy); break; }
      case 'taiji': { const rr = f.r * (0.3 + 0.7 * easeOut(k)) * s; ctx.translate(p.x, p.y); ctx.rotate(k * 4); ctx.beginPath(); ctx.arc(0, 0, Math.max(1, rr), 0, Math.PI); ctx.strokeStyle = rgba(YANG, 1 - k); ctx.lineWidth = 5 * s; ctx.stroke(); ctx.beginPath(); ctx.arc(0, 0, Math.max(1, rr), Math.PI, TAU); ctx.strokeStyle = rgba(GOLD, 1 - k); ctx.lineWidth = 5 * s; ctx.stroke(); break; }
    }
    ctx.restore();
  }
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = parts.length - 1; i >= 0; i--) {
    const q = parts[i], age = now - q.t0, k = age / q.life;
    if (k >= 1) { parts.splice(i, 1); continue; }
    q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 0.92; q.vy *= 0.92; q.z += (q.vz || 0) * dt;
    const p = R.ws(q.x, q.y), sz = q.size * Math.max(0.7, s) * (1 - k * 0.6);
    ctx.fillStyle = rgba(q.col, (1 - k) * 0.95);
    ctx.beginPath(); ctx.arc(p.x, p.y - q.z * s, Math.max(0.5, sz), 0, TAU); ctx.fill();
  }
  ctx.restore();
}

// —— 事件 → 特效与音效 ——
export function onEvent5(R, e, v, s, audio) {
  const snd = n => { try { if (audio && audio.sfx) audio.sfx(n, 0, true); } catch {} };
  const pos = id => v.u.find(u => u.id === id);
  switch (e.e) {
    case 'beatPerfect': F({ type: 'shock', x: e.x, y: e.y, r0: 14, r1: 86, col: '#fde047', dur: 380, lw: 4 }); F({ type: 'text', x: e.x, y: e.y, txt: 'PERFECT', col: '#fde047', size: 15, dur: 650 }); burst(e.x, e.y, 10, PINK, 180, 480, 3); snd('s_s5perf'); break;
    case 'vinylSlash': { const u = pos(e.u); if (u) F({ type: 'cone', x: u.x, y: u.y, a: Math.atan2(e.ay, e.ax), r: e.r, deg: 115, col: e.tr ? PINK : CYAN, dur: 220 }); break; }
    case 'synthChain': F({ type: 'beam', x0: e.x0, y0: e.y0, x1: e.x, y1: e.y, col: CYAN, w: 6, dur: 220 }); break;
    case 'bassTremor': F({ type: 'shock', x: e.x, y: e.y, r0: 12, r1: e.r, col: PINK, dur: 320, fill: 0.16 }); break;
    case 'bassWave': F({ type: 'cone', x: e.x, y: e.y, a: Math.atan2(e.ay, e.ax), r: e.r, deg: 130, col: PINK, dur: 320 }); burst(e.x, e.y, 10, CYAN, 190, 450, 3); snd('s_s5bass'); break;
    case 'trackSwitch': F({ type: 'shock', x: e.x, y: e.y, r0: 16, r1: e.r, col: e.tr ? PINK : CYAN, dur: 380, lw: 5 }); burst(e.x, e.y, 14, e.tr ? PINK : CYAN, 220, 500, 3); snd('s_s5bass'); break;
    case 'encoreCast': F({ type: 'shock', x: e.x, y: e.y, r0: 30, r1: e.r, col: PINK, dur: 520, lw: 6 }); snd('s_s5encore'); break;
    case 'encorePulse': F({ type: 'shock', x: e.x, y: e.y, r0: 20, r1: e.r, col: CYAN, dur: 460, lw: 6 }); F({ type: 'shock', x: e.x, y: e.y, r0: 10, r1: e.r * 0.9, col: PINK, dur: 420, lw: 3 }); break;
    case 'spiderNeedle': { const u = pos(e.u); if (u) F({ type: 'cone', x: u.x, y: u.y, a: Math.atan2(e.ay, e.ax), r: e.r, deg: 100, col: CRIM, dur: 200 }); break; }
    case 'webRend': F({ type: 'shock', x: e.x, y: e.y, r0: 6, r1: 42, col: GLASS, dur: 280 }); burst(e.x, e.y, 8, CRIM, 160, 400, 3); break;
    case 'webPin': F({ type: 'shock', x: e.x, y: e.y, r0: 4, r1: 36, col: SILK, dur: 300 }); snd('s_s5silk'); break;
    case 'webSwing': F({ type: 'beam', x0: e.x0, y0: e.y0, x1: e.x, y1: e.y, col: SILK, w: 5, dur: 360 }); snd('s_s5silk'); break;
    case 'webNode': F({ type: 'shock', x: e.x, y: e.y, r0: 8, r1: 90, col: e.tri ? GLASS : CRIM, dur: 380 }); snd('s_s5silk'); break;
    case 'webSnap': F({ type: 'shock', x: e.x, y: e.y, r0: e.r, r1: 12, col: GLASS, dur: 420, lw: 6 }); F({ type: 'shock', x: e.x, y: e.y, r0: 12, r1: e.r, col: CRIM, dur: 520, lw: 5, fill: 0.18 }); burst(e.x, e.y, 24, GLASS, 280, 650, 3.5); snd('s_s5snap'); if (R && R.shake !== undefined) R.shake = Math.max(R.shake, 5); break;
    case 'yangSwing': { const u = pos(e.u); if (u) F({ type: 'cone', x: u.x, y: u.y, a: Math.atan2(e.ay, e.ax), r: e.r, deg: 130, col: YANG, dur: 220 }); break; }
    case 'yangPalm': { const u = pos(e.u); if (u) F({ type: 'cone', x: u.x, y: u.y, a: Math.atan2(e.ay, e.ax), r: e.r, deg: 120, col: GOLD, dur: 300 }); snd('s_s5palm'); break; }
    case 'yangSlam': F({ type: 'shock', x: e.x, y: e.y, r0: 14, r1: e.r, col: GOLD, dur: 440, lw: 6, fill: 0.18 }); burst(e.x, e.y, 18, YANG, 240, 520, 3.5); snd('s_s5palm'); break;
    case 'taijiShift': F({ type: 'taiji', x: e.x, y: e.y, r: e.r, dur: 420 }); snd('s_s5shift'); break;
    case 'taijiBurst': F({ type: 'taiji', x: e.x, y: e.y, r: 120, dur: 500 }); F({ type: 'text', x: e.x, y: e.y, txt: '湮灭', col: GOLD, size: 16, dur: 650 }); burst(e.x, e.y, 16, GOLD, 240, 560, 3.5); snd('s_s5burst'); break;
  }
}
export const SFX5 = {
  s_s5perf() { this.bell(1046, [1, 1.25, 1.5], 0.25, 0.06, 0, 'triangle'); },
  s_s5bass() { this.thump(0.7, 110, 38, 0.3, 0); this.tone({ f: 180, f2: 70, dur: 0.22, vol: 0.07, type: 'sawtooth', lp: 900 }); },
  s_s5encore() { this.thump(0.8, 130, 42, 0.4, 0); this.bell(523, [1, 1.25, 1.5, 2], 0.6, 0.05, 0.04, 'triangle'); },
  s_s5silk() { this.noise({ type: 'highpass', f: 2800, dur: 0.12, vol: 0.12 }); this.tone({ f: 1500, f2: 900, dur: 0.1, vol: 0.04, type: 'triangle' }); },
  s_s5snap() { this.thump(0.7, 140, 40, 0.45, 0); this.noise({ type: 'bandpass', f: 2600, q: 1.5, dur: 0.25, vol: 0.18 }); },
  s_s5palm() { this.thump(0.65, 130, 50, 0.3, 0); this.noise({ type: 'lowpass', f: 1200, dur: 0.16, vol: 0.18 }); },
  s_s5shift() { this.bell(660, [1, 1.5], 0.24, 0.05, 0, 'sine'); },
  s_s5burst() { this.thump(0.75, 150, 45, 0.38, 0); this.bell(880, [1, 1.5, 2], 0.45, 0.06, 0.02, 'triangle'); },
};
