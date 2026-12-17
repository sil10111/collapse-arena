// v1.9 夜梭 / 磐岳：区域、预警、英雄造型、粒子与事件特效（纯 Canvas 几何 + 发光 + 粒子）
import { HEROES } from '../shared/config/heroes/index.js';

const TAU = Math.PI * 2;
const MOBILE = (typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches) || (typeof innerWidth !== 'undefined' && innerWidth < 1000);
const MAXP = MOBILE ? 260 : 720;
const Q = n => Math.max(1, Math.round(n * (MOBILE ? 0.5 : 1)));
const VIO = '#7c3aed', VIO2 = '#a78bfa', VIO3 = '#c4b5fd', INK = '#1e0b3a', GOLD = '#d6a84f', GOLD2 = '#fcd34d', ROCK = '#8a6a3b';
const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + Math.max(0, Math.min(1, a)).toFixed(3) + ')'; };
const SK = (h, slot) => HEROES[h].skills.find(s => s.slot === slot);
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp01 = v => Math.max(0, Math.min(1, v));
const easeOut = k => 1 - (1 - k) * (1 - k);

const parts = [];      // 粒子（世界坐标，z 为离地高度）
const fxs = [];        // 定时特效
const crackCache = new Map();
const prevAir = new Map();
const trails = new Map();   // 冲撞裂痕 / 击退滑痕
let lastT = 0;

function P(o) { if (parts.length >= MAXP) parts.splice(0, parts.length - MAXP + 1); o.t0 = performance.now(); o.z = o.z || 0; o.vz = o.vz || 0; parts.push(o); }
function F(o) { o.t0 = performance.now() + (o.delay || 0); fxs.push(o); if (fxs.length > 90) fxs.shift(); }

/** 弧线裂纹（种子化，保证同一区域每帧形状一致） */
function makeCracks(seed, n, len, spread = TAU, base = 0) {
  let s = (Math.abs(Math.floor(seed)) % 233280) + 1; const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const out = [];
  for (let i = 0; i < n; i++) {
    const a0 = base - spread / 2 + spread * (i + r() * 0.6) / n;
    const pts = [[0, 0]]; let a = a0, x = 0, y = 0;
    const segs = 5 + Math.floor(r() * 3), L = len * (0.65 + r() * 0.35);
    for (let k = 0; k < segs; k++) { a += (r() - 0.5) * 0.7; x += Math.cos(a) * L / segs; y += Math.sin(a) * L / segs; pts.push([x, y]); }
    out.push(pts);
    if (r() < 0.7) { const j = 2 + Math.floor(r() * 3), [bx, by] = pts[j]; const ba = a0 + (r() < 0.5 ? 0.7 : -0.7); const bp = [[bx, by]]; let cx = bx, cy = by;
      for (let k = 0; k < 3; k++) { cx += Math.cos(ba + (r() - 0.5) * 0.6) * L * 0.12; cy += Math.sin(ba + (r() - 0.5) * 0.6) * L * 0.12; bp.push([cx, cy]); } out.push(bp); }
  }
  return out;
}
function strokeCracks(ctx, R, cx, cy, s, cracks, prog, col, glow, alpha) {
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const pass of [0, 1]) {
    ctx.strokeStyle = pass ? rgba(col, alpha) : rgba(glow, alpha * 0.35);
    ctx.lineWidth = (pass ? 2.2 : 7) * Math.max(0.6, s);
    ctx.beginPath();
    for (const pts of cracks) {
      const n = Math.max(1, Math.floor(pts.length * prog));
      ctx.moveTo(cx + pts[0][0] * s, cy + pts[0][1] * s);
      for (let i = 1; i < n; i++) ctx.lineTo(cx + pts[i][0] * s, cy + pts[i][1] * s);
    }
    ctx.stroke();
  }
}

// ======================= 区域（粘影池 / 暗渊 / 裂地） =======================
export function drawZones(R, state, me, t) {
  if (!state.z || !state.z.length) return;
  const ctx = R.ctx, s = R.cam.s;
  for (const [id, k, team, x, y, r, zt, dur] of state.z) {
    const p = R.ws(x, y), rr = r * s, life = zt / dur, fade = Math.min(1, (dur - zt) / 0.45, zt / 0.15);
    ctx.save();
    if (k === 'pool') {
      // 蠕动的深紫粘团 + 冒泡边缘
      const N = 30; ctx.beginPath();
      for (let i = 0; i <= N; i++) { const a = i / N * TAU, w = 1 + 0.07 * Math.sin(a * 5 + t * 0.004 + id) + 0.05 * Math.sin(a * 3 - t * 0.006); const px = p.x + Math.cos(a) * rr * w, py = p.y + Math.sin(a) * rr * w * 0.96; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
      const g = ctx.createRadialGradient(p.x, p.y, rr * 0.1, p.x, p.y, rr * 1.05);
      g.addColorStop(0, rgba('#2e1065', 0.75 * fade)); g.addColorStop(0.7, rgba('#4c1d95', 0.55 * fade)); g.addColorStop(1, rgba(VIO, 0.3 * fade));
      ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = rgba(VIO2, 0.65 * fade); ctx.lineWidth = 2; ctx.stroke();
      for (let i = 0; i < 9; i++) { const a = i * 0.7 + t * 0.0007 * (i % 2 ? 1 : -1), ph = (t * 0.002 + i * 0.37) % 1; ctx.beginPath(); ctx.arc(p.x + Math.cos(a) * rr * 0.93, p.y + Math.sin(a) * rr * 0.93, (2 + 4 * Math.sin(ph * Math.PI)) * s, 0, TAU); ctx.strokeStyle = rgba(VIO3, 0.6 * fade * (1 - ph)); ctx.lineWidth = 1.4; ctx.stroke(); }
      if (Math.random() < (MOBILE ? 0.25 : 0.5)) { const a = Math.random() * TAU, d = Math.sqrt(Math.random()) * r * 0.9; P({ kind: 'mote', x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, vx: 0, vy: 0, vz: rnd(30, 60), life: 900, size: rnd(2, 4), col: '#4c1d95' }); }
      drawStrands(R, state, team, x, y, r, t, fade, false);
    } else if (k === 'abyss') {
      const sk = SK('yesuo', 's3'), end = zt > dur - 0.3 ? (zt - (dur - 0.3)) / 0.3 : 0, rr2 = rr * (1 - 0.85 * easeOut(end));
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, rr2);
      g.addColorStop(0, rgba('#000000', 0.85 * fade)); g.addColorStop(0.35, rgba('#1e0b3a', 0.7 * fade)); g.addColorStop(0.85, rgba('#4c1d95', 0.35 * fade)); g.addColorStop(1, rgba(VIO, 0.12 * fade));
      ctx.beginPath(); ctx.arc(p.x, p.y, rr2, 0, TAU); ctx.fillStyle = g; ctx.fill();
      ctx.strokeStyle = rgba(VIO2, 0.8 * fade); ctx.lineWidth = 2.5; ctx.setLineDash([14 * s, 8 * s]); ctx.lineDashOffset = t * 0.05; ctx.stroke(); ctx.setLineDash([]);
      // 向内流动的同心环
      for (let i = 0; i < 4; i++) { const ph = (t * 0.0009 + i / 4) % 1; ctx.beginPath(); ctx.arc(p.x, p.y, rr2 * (1 - ph), 0, TAU); ctx.strokeStyle = rgba(VIO3, 0.45 * ph * fade); ctx.lineWidth = 1.5 + 2 * ph; ctx.stroke(); }
      // 旋转漩涡臂
      ctx.globalCompositeOperation = 'lighter';
      const rot = t * 0.004 * (1 + 3 * end);
      for (let i = 0; i < 5; i++) { ctx.beginPath(); for (let j = 0; j <= 16; j++) { const f = j / 16, a = rot + i * TAU / 5 + f * 2.6, d = rr2 * (1 - f * 0.95); const px = p.x + Math.cos(a) * d, py = p.y + Math.sin(a) * d; j ? ctx.lineTo(px, py) : ctx.moveTo(px, py); } ctx.strokeStyle = rgba(i % 2 ? VIO : '#8b5cf6', 0.55 * fade); ctx.lineWidth = (3 - i * 0.3) * Math.max(0.7, s); ctx.stroke(); }
      ctx.globalCompositeOperation = 'source-over';
      if (Math.random() < (MOBILE ? 0.35 : 0.8)) { const a = Math.random() * TAU; P({ kind: 'swirl', cx: x, cy: y, a, d: r * rnd(0.6, 1), w: rnd(2.5, 4.5), life: 700, size: rnd(1.6, 3), col: VIO3, x, y, vx: 0, vy: 0 }); }
      drawStrands(R, state, team, x, y, r, t, fade, true);
      // 坍缩倒计时环
      ctx.beginPath(); ctx.arc(p.x, p.y, rr + 6 * s, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - life)); ctx.strokeStyle = rgba('#e9d5ff', 0.7 * fade); ctx.lineWidth = 3; ctx.stroke();
    } else if (k === 'crack') {
      if (!crackCache.has(id)) { crackCache.set(id, makeCracks(id, 11, r * 1.05)); if (crackCache.size > 20) crackCache.delete(crackCache.keys().next().value); }
      const grow = clamp01(zt / 0.35), glow = 0.55 + 0.45 * Math.sin(t * 0.008);
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, rr);
      g.addColorStop(0, rgba('#78350f', 0.45 * fade)); g.addColorStop(0.6, rgba('#451a03', 0.25 * fade)); g.addColorStop(1, rgba('#451a03', 0));
      ctx.beginPath(); ctx.arc(p.x, p.y, rr, 0, TAU); ctx.fillStyle = g; ctx.fill();
      ctx.beginPath(); ctx.arc(p.x, p.y, rr, 0, TAU); ctx.strokeStyle = rgba(GOLD, 0.35 * fade); ctx.lineWidth = 1.5; ctx.setLineDash([5, 9]); ctx.stroke(); ctx.setLineDash([]);
      ctx.globalCompositeOperation = 'lighter';
      strokeCracks(ctx, rr, p.x, p.y, s, crackCache.get(id), grow, GOLD2, '#f59e0b', fade * glow);
      ctx.globalCompositeOperation = 'source-over';
      if (Math.random() < (MOBILE ? 0.2 : 0.45)) { const a = Math.random() * TAU, d = Math.random() * r; P({ kind: 'smoke', x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, vx: rnd(-8, 8), vy: rnd(-8, 8), vz: rnd(14, 26), life: 1300, size: rnd(8, 16), col: '#a8a29e' }); }
    }
    ctx.restore();
  }
}
/** 粘丝：区域内敌人脚下（暗渊：连向中心） */
function drawStrands(R, state, team, x, y, r, t, fade, toCenter) {
  const ctx = R.ctx, s = R.cam.s, c = R.ws(x, y);
  for (const u of state.u) {
    if (u.dead || u.tm === team || Math.hypot(u.x - x, u.y - y) > r + u.r * 0.5) continue;
    const p = R.ws(u.x, u.y);
    ctx.lineCap = 'round';
    if (toCenter) {
      for (let i = 0; i < 3; i++) { const off = (i - 1) * 7 * s, wob = Math.sin(t * 0.01 + i * 2) * 14 * s; const mx = (p.x + c.x) / 2 - (c.y - p.y) * 0.08 + wob, my = (p.y + c.y) / 2 + (c.x - p.x) * 0.08 - wob;
        ctx.beginPath(); ctx.moveTo(p.x + off, p.y); ctx.quadraticCurveTo(mx, my, c.x, c.y); ctx.strokeStyle = rgba(i === 1 ? VIO3 : VIO, (0.35 + 0.3 * Math.sin(t * 0.012 + i)) * fade); ctx.lineWidth = (i === 1 ? 1.6 : 2.6) * Math.max(0.7, s); ctx.stroke(); }
    }
    for (let i = 0; i < 5; i++) { const a = i * TAU / 5 + t * 0.0012, L = (u.r + 10 + 6 * Math.sin(t * 0.006 + i)) * s; ctx.beginPath(); ctx.moveTo(p.x + Math.cos(a) * u.r * 0.6 * s, p.y + Math.sin(a) * u.r * 0.6 * s); ctx.quadraticCurveTo(p.x + Math.cos(a + 0.5) * L * 0.8, p.y + Math.sin(a + 0.5) * L * 0.8, p.x + Math.cos(a + 0.2) * L, p.y + Math.sin(a + 0.2) * L); ctx.strokeStyle = rgba('#6d28d9', 0.7 * fade); ctx.lineWidth = 2 * Math.max(0.7, s); ctx.stroke(); }
  }
}

// ======================= 施法预警 =======================
export function drawTele2(R, u, me, t) {
  const c = u.c; if (!c || (u.h !== 'yesuo' && u.h !== 'panyue')) return false;
  const ctx = R.ctx, s = R.cam.s, p = R.ws(u.x, u.y), ang = Math.atan2(c.ay, c.ax);
  const sk = c.s === 'basic' ? null : SK(u.h, c.s);
  if (c.k === 'basic') return false;
  const k = sk && sk.windup ? clamp01(c.t / sk.windup) : 1;
  const enemy = u.tm !== me.team;
  if (c.k === 'shuttle' && c.p === 'windup') R.lineRect(p, ang, sk.dist * s, sk.width * s, VIO2, k);
  else if (c.k === 'shadowDart' && c.p === 'windup') R.lineRect(p, ang, sk.range * s, sk.width * s, VIO, k);
  else if (c.k === 'abyss' && c.p === 'windup') {
    const q = R.ws(u.x + c.ax * (c.d || sk.range), u.y + c.ay * (c.d || sk.range)), rr = sk.radius * s;
    ctx.beginPath(); ctx.arc(q.x, q.y, rr, 0, TAU); ctx.fillStyle = rgba(enemy ? '#be123c' : VIO, 0.08 + 0.12 * k); ctx.fill();
    ctx.setLineDash([10, 8]); ctx.lineDashOffset = -t * 0.05; ctx.strokeStyle = rgba(VIO2, 0.85); ctx.lineWidth = 2.5; ctx.stroke(); ctx.setLineDash([]);
    ctx.beginPath(); ctx.arc(q.x, q.y, rr * k, 0, TAU); ctx.strokeStyle = rgba('#e9d5ff', 0.6); ctx.lineWidth = 2; ctx.stroke();
  } else if (c.k === 'groundRam' && c.p === 'windup') {
    R.lineRect(p, ang, sk.dist * s, sk.width * s, GOLD, k);
    for (let i = 0; i < 2; i++) { const a = Math.random() * TAU; P({ kind: 'dust', x: u.x + Math.cos(a) * u.r, y: u.y + Math.sin(a) * u.r, vx: -c.ax * rnd(40, 90), vy: -c.ay * rnd(40, 90), vz: 10, life: 400, size: rnd(5, 9), col: '#a8a29e' }); }
  } else if (c.k === 'quakeSlam' && c.p === 'windup') {
    R.cone(p, ang, sk.radius * s, sk.coneDeg, GOLD, 0.08 + 0.18 * k, 0.8);
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(ang); ctx.beginPath(); ctx.arc(0, 0, sk.radius * s * k, -sk.coneDeg * Math.PI / 360, sk.coneDeg * Math.PI / 360); ctx.strokeStyle = rgba(GOLD2, 0.9); ctx.lineWidth = 3; ctx.stroke(); ctx.restore();
  } else if (c.k === 'skyfall' && c.p === 'windup') {
    const q = R.ws(u.x + c.ax * (c.d || sk.range), u.y + c.ay * (c.d || sk.range));
    ctx.beginPath(); ctx.arc(q.x, q.y, sk.radius * s, 0, TAU); ctx.fillStyle = rgba(GOLD, 0.1 * k); ctx.fill(); ctx.strokeStyle = rgba(GOLD2, 0.6); ctx.lineWidth = 2; ctx.setLineDash([10, 8]); ctx.stroke(); ctx.setLineDash([]);
    gatherRing(R, u.x, u.y, u.r, k, t);
  }
  return true;
}
function gatherRing(R, x, y, r, k, t) {
  const ctx = R.ctx, s = R.cam.s, p = R.ws(x, y);
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 3; i++) { const rr = (r + 70 * (1 - ((k + i / 3) % 1))) * s; ctx.beginPath(); ctx.arc(p.x, p.y, rr, 0, TAU); ctx.strokeStyle = rgba(GOLD2, 0.25 + 0.4 * ((k + i / 3) % 1)); ctx.lineWidth = 3; ctx.stroke(); }
  for (let i = 0; i < 8; i++) { const a = t * 0.006 + i * TAU / 8, d = (r + 30 + 10 * Math.sin(t * 0.01 + i)) * s; ctx.beginPath(); ctx.arc(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, 2.5 * Math.max(0.8, s), 0, TAU); ctx.fillStyle = rgba(GOLD2, 0.85); ctx.fill(); }
  ctx.restore();
}

// ======================= 瞄准预览 =======================
export function pointDist(sk, aimDist) { return sk.minRange + (sk.range - sk.minRange) * clamp01(((aimDist || 0) - 16) / 90); }
export function drawAim2(R, u, aim) {
  if (u.h !== 'yesuo' && u.h !== 'panyue') return false;
  if (aim.slot === 'basic' || aim.slot === 'sp') return false;
  const sk = SK(u.h, aim.slot); if (!sk) return false;
  const ctx = R.ctx, s = R.cam.s, p = R.ws(u.x, u.y), ang = Math.atan2(aim.dy, aim.dx);
  const col = aim.cancel ? '#94a3b8' : (u.h === 'yesuo' ? VIO2 : GOLD2);
  if (sk.kind === 'shuttle' || sk.kind === 'groundRam') { R.lineRect(p, ang, sk.dist * s, sk.width * s, col, 0); const q = R.ws(u.x + aim.dx * sk.dist, u.y + aim.dy * sk.dist); ctx.beginPath(); ctx.arc(q.x, q.y, u.r * s, 0, TAU); ctx.strokeStyle = rgba(col, 0.9); ctx.lineWidth = 2; ctx.stroke(); }
  else if (sk.kind === 'shadowDart') { if (u.dk) { const q = R.ws(u.dk[1], u.dk[2]); ctx.setLineDash([6, 6]); ctx.strokeStyle = rgba(col, 0.8); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke(); ctx.setLineDash([]); } else R.lineRect(p, ang, sk.range * s, sk.width * s, col, 0); }
  else if (sk.kind === 'quakeSlam') R.cone(p, ang, sk.radius * s, sk.coneDeg, col, 0.12, 0.7);
  else if (sk.aim === 'point') {
    const d = pointDist(sk, aim.dist), q = R.ws(u.x + aim.dx * d, u.y + aim.dy * d);
    ctx.beginPath(); ctx.arc(p.x, p.y, sk.range * s, 0, TAU); ctx.strokeStyle = rgba(col, 0.2); ctx.lineWidth = 1; ctx.stroke();
    ctx.setLineDash([6, 6]); ctx.strokeStyle = rgba(col, 0.7); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke(); ctx.setLineDash([]);
    ctx.beginPath(); ctx.arc(q.x, q.y, sk.radius * s, 0, TAU); ctx.fillStyle = rgba(col, 0.14); ctx.fill(); ctx.strokeStyle = rgba(col, 0.9); ctx.lineWidth = 2; ctx.stroke();
  }
  if (aim.cancel) { ctx.fillStyle = '#e2e8f0'; ctx.font = '700 13px system-ui'; ctx.textAlign = 'center'; ctx.fillText('松手取消', p.x, p.y - 60 * s); }
  return true;
}

// ======================= 标记（所有单位） =======================
export function drawMarks2(R, u, me, t, p, y, r) {
  const ctx = R.ctx, s = R.cam.s;
  // 粘影层数：脚下粘团 + 环绕紫滴
  if (u.mk > 0) {
    ctx.beginPath(); ctx.ellipse(p.x, p.y + r * 0.6, r * (0.9 + 0.15 * u.mk), r * 0.35 * (1 + 0.1 * u.mk), 0, 0, TAU); ctx.fillStyle = rgba('#4c1d95', 0.35 + 0.12 * u.mk); ctx.fill();
    for (let i = 0; i < u.mk; i++) { const a = t * 0.004 + i * TAU / 3; const px = p.x + Math.cos(a) * (r + 9 * s), py = y + Math.sin(a) * (r + 9 * s) * 0.6;
      ctx.beginPath(); ctx.moveTo(px, py - 6 * s); ctx.quadraticCurveTo(px + 5 * s, py + 1 * s, px, py + 4 * s); ctx.quadraticCurveTo(px - 5 * s, py + 1 * s, px, py - 6 * s); ctx.fillStyle = u.mk >= 2 ? VIO2 : VIO; ctx.fill(); }
  }
  // 震地余威：金色裂纹环
  if (u.st && u.st.some(x => x[0] === 'quakeMark')) { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(t * 0.002); ctx.setLineDash([4 * s, 5 * s]); ctx.beginPath(); ctx.arc(0, 0, r + 6 * s, 0, TAU); ctx.strokeStyle = rgba(GOLD2, 0.75); ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]); ctx.restore(); }
  // 击飞落地：冲击环 + 扬尘
  const air = !!(u.st && u.st.some(x => x[0] === 'knockup'));
  if (air) { const k = u.st.find(x => x[0] === 'knockup'); const h = Math.sin(Math.PI * clamp01(1 - k[1] / Math.max(0.01, k[2])));
    ctx.beginPath(); ctx.ellipse(p.x, p.y + r * 0.35, r * (1 - 0.45 * h), r * 0.42 * (1 - 0.45 * h), 0, 0, TAU); ctx.strokeStyle = 'rgba(250,204,21,' + (0.3 + 0.4 * h).toFixed(2) + ')'; ctx.lineWidth = 1.5; ctx.stroke(); }
  if (prevAir.get(u.id) && !air) { F({ type: 'shock', x: u.x, y: u.y, r0: u.r, r1: u.r + 55, col: '#e7e5e4', lw: 3, dur: 380 }); for (let i = 0; i < Q(8); i++) { const a = Math.random() * TAU; P({ kind: 'dust', x: u.x + Math.cos(a) * u.r, y: u.y + Math.sin(a) * u.r, vx: Math.cos(a) * rnd(50, 110), vy: Math.sin(a) * rnd(50, 110), vz: 6, life: 500, size: rnd(5, 9), col: '#a8a29e' }); } }
  prevAir.set(u.id, air);
  // 被冲撞击退：滑痕 + 扬尘
  if (u.mv === 'forced') { addTrail('skid' + u.id, u.x, u.y, '#78716c'); if (Math.random() < 0.6) P({ kind: 'dust', x: u.x, y: u.y, vx: rnd(-30, 30), vy: rnd(-30, 30), vz: 8, life: 450, size: rnd(5, 10), col: '#a8a29e' }); }
}

/** 影镖：附着目标的旋转暗影环 + 倒计时环；落地影镖 */
export function drawDarts(R, state, me, t) {
  const ctx = R.ctx, s = R.cam.s;
  for (const u of state.u) {
    if (u.h !== 'yesuo' || !u.dk || u.dead) continue;
    const [tid, x, y, rem] = u.dk, tg = tid ? state.u.find(v => v.id === tid) : null;
    const px = tg ? tg.x : x, py = tg ? tg.y : y, p = R.ws(px, py), rr = ((tg ? tg.r : 14) + 14) * s, frac = rem / SK('yesuo', 's2').stickDur;
    ctx.save(); ctx.translate(p.x, p.y);
    ctx.rotate(t * 0.005);
    for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(0, 0, rr, i * TAU / 3, i * TAU / 3 + 1.4); ctx.strokeStyle = rgba(VIO2, 0.85); ctx.lineWidth = 3; ctx.stroke(); }
    ctx.rotate(-t * 0.005);
    ctx.beginPath(); ctx.arc(0, 0, rr + 6 * s, -Math.PI / 2, -Math.PI / 2 + TAU * frac); ctx.strokeStyle = rgba('#e9d5ff', 0.9); ctx.lineWidth = 2.2; ctx.stroke();
    if (!tg) { ctx.rotate(Math.PI / 4); ctx.beginPath(); ctx.moveTo(0, -12 * s); ctx.lineTo(5 * s, 0); ctx.lineTo(0, 12 * s); ctx.lineTo(-5 * s, 0); ctx.closePath(); ctx.fillStyle = INK; ctx.fill(); ctx.strokeStyle = VIO2; ctx.lineWidth = 1.5; ctx.stroke(); }
    ctx.restore();
    if (u.id === me.unitId) { ctx.fillStyle = rgba('#e9d5ff', 0.9); ctx.font = '700 ' + Math.round(11 * Math.max(0.9, s)) + 'px system-ui'; ctx.textAlign = 'center'; ctx.fillText('再按影遁传送', p.x, p.y - rr - 10); }
  }
}

// ======================= 英雄造型 =======================
export function drawHero2(R, u, me, t, p, y, r, col, state) {
  const ctx = R.ctx, s = R.cam.s;
  const f = u.c && u.c.ax !== undefined ? Math.atan2(u.c.ay, u.c.ax) : u.f;
  if (u.h === 'yesuo') {
    // 残影待发：紫色闪烁轮廓
    if (u.ai) { ctx.beginPath(); ctx.arc(p.x, y, r + (5 + 2 * Math.sin(t * 0.03)) * s, 0, TAU); ctx.strokeStyle = rgba(VIO3, 0.8); ctx.lineWidth = 2; ctx.stroke(); }
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(p.x, y, r * 0.3, p.x, y, r * 2);
    g.addColorStop(0, rgba(VIO, 0.35 + 0.1 * Math.sin(t * 0.006))); g.addColorStop(1, rgba(VIO, 0));
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, y, r * 2, 0, TAU); ctx.fill(); ctx.restore();
    ctx.save(); ctx.translate(p.x, y); ctx.rotate(f);
    // 披风尾摆
    for (const sg of [-1, 1]) { ctx.beginPath(); ctx.moveTo(-r * 0.4, sg * r * 0.5); ctx.quadraticCurveTo(-r * 1.4, sg * (r * 0.8 + Math.sin(t * 0.012 + sg) * 5 * s), -r * 1.9, sg * r * 0.25 + Math.sin(t * 0.01) * 4 * s); ctx.lineTo(-r * 0.6, 0); ctx.closePath(); ctx.fillStyle = '#2e1065'; ctx.fill(); }
    // 身体（兜帽泪滴）
    ctx.beginPath(); ctx.moveTo(r * 1.15, 0); ctx.quadraticCurveTo(r * 0.6, -r, -r * 0.6, -r * 0.85); ctx.arc(-r * 0.2, 0, r * 0.88, -Math.PI * 0.72, Math.PI * 0.72, true); ctx.quadraticCurveTo(r * 0.6, r, r * 1.15, 0);
    ctx.fillStyle = u.tm === me.team ? '#1b0f33' : '#2a0f1f'; ctx.fill(); ctx.lineWidth = 2.6; ctx.strokeStyle = col; ctx.stroke();
    // 面具眼光
    ctx.fillStyle = '#e9d5ff'; ctx.beginPath(); ctx.ellipse(r * 0.45, -r * 0.22, 3 * s, 1.6 * s, 0.3, 0, TAU); ctx.ellipse(r * 0.45, r * 0.22, 3 * s, 1.6 * s, -0.3, 0, TAU); ctx.fill();
    // 双刃
    const swing = u.c && u.c.k === 'basic' ? Math.sin(Math.min(1, u.c.t / 0.12) * Math.PI) * 0.6 : 0;
    for (const sg of [-1, 1]) { ctx.save(); ctx.translate(r * 0.2, sg * r * 0.8); ctx.rotate(sg * (0.5 - swing)); ctx.beginPath(); ctx.moveTo(0, -2 * s); ctx.quadraticCurveTo(r * 0.9, -sg * 6 * s - 2 * s, r * 1.5, -sg * 3 * s); ctx.quadraticCurveTo(r * 0.8, 2 * s, 0, 2 * s); ctx.closePath(); ctx.fillStyle = '#ddd6fe'; ctx.fill(); ctx.strokeStyle = VIO; ctx.lineWidth = 1.2; ctx.stroke(); ctx.restore(); }
    ctx.restore();
    if (u.id === me.unitId) { ctx.beginPath(); ctx.arc(p.x, y, r * 0.3, 0, TAU); ctx.fillStyle = rgba(VIO2, 0.6); ctx.fill(); }
    // 充能点
    const n = u.ch ?? 0; for (let i = 0; i < 2; i++) { ctx.beginPath(); ctx.arc(p.x - 6 * s + i * 12 * s, p.y + r + 8 * s, 3.2 * Math.max(0.8, s), 0, TAU); ctx.fillStyle = i < n ? VIO2 : 'rgba(100,116,139,0.5)'; ctx.fill(); }
    // 移动中的暗影拖尾粒子
    if (u.ms > 0 && Math.random() < (MOBILE ? 0.2 : 0.45)) P({ kind: 'mote', x: u.x + rnd(-r, r) * 0.6, y: u.y + rnd(-r, r) * 0.6, vx: 0, vy: 0, vz: rnd(10, 30), life: 500, size: rnd(1.5, 3), col: VIO });
    return;
  }
  // —— 磐岳 ——
  let lift = 0;
  if (u.mv === 'leap') { const sf = skyState.get(u.id); if (sf) { const k = clamp01((performance.now() - sf.t0) / (sf.T * 1000)); lift = Math.sin(Math.PI * k); } }
  if (lift > 0) { ctx.beginPath(); ctx.ellipse(p.x, p.y + r * 0.2, r * (1 - 0.4 * lift), r * 0.45 * (1 - 0.4 * lift), 0, 0, TAU); ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.fill(); gatherRing(R, u.x, u.y - lift * 40, u.r, (performance.now() * 0.002) % 1, t); }
  const yy = y - lift * 46 * s, sc = 1 + 0.35 * lift;
  ctx.save(); ctx.translate(p.x, yy); ctx.scale(sc, sc); ctx.rotate(f);
  // 肩甲巨石
  for (const sg of [-1, 1]) { ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = i * TAU / 6 + 0.3, d = r * 0.42 * (0.85 + 0.15 * ((i * 7) % 3) / 2); const px = -r * 0.05 + Math.cos(a) * d, py = sg * r * 0.78 + Math.sin(a) * d; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); } ctx.closePath(); ctx.fillStyle = '#57452a'; ctx.fill(); ctx.strokeStyle = '#2b2112'; ctx.lineWidth = 2; ctx.stroke(); }
  // 身体（八边岩体）
  ctx.beginPath(); for (let i = 0; i < 8; i++) { const a = i * TAU / 8 + TAU / 16; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath();
  ctx.fillStyle = u.tm === me.team ? '#2b2112' : '#331414'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = col; ctx.stroke();
  ctx.strokeStyle = rgba(GOLD, 0.55); ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(-r * 0.5, -r * 0.4); ctx.lineTo(r * 0.1, -r * 0.1); ctx.lineTo(-r * 0.2, r * 0.45); ctx.moveTo(r * 0.1, -r * 0.1); ctx.lineTo(r * 0.55, 0); ctx.stroke();
  // 重锤
  const swing = u.c && u.c.k === 'basic' ? (u.c.p === 'windup' ? -0.9 * clamp01(u.c.t / 0.2) : 0.7) : 0;
  ctx.save(); ctx.rotate(swing); ctx.fillStyle = '#6b5a3e'; ctx.fillRect(r * 0.2, -3 * s, r * 1.25, 6 * s);
  ctx.translate(r * 1.45, 0); ctx.beginPath(); ctx.rect(-8 * s, -r * 0.55, 16 * s, r * 1.1); ctx.fillStyle = '#a8875a'; ctx.fill(); ctx.strokeStyle = GOLD2; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = rgba(GOLD2, 0.5); ctx.fillRect(-2 * s, -r * 0.5, 4 * s, r); ctx.restore();
  ctx.restore();
  if (u.id === me.unitId) { ctx.beginPath(); ctx.arc(p.x, yy, r * 0.28, 0, TAU); ctx.fillStyle = rgba(GOLD2, 0.55); ctx.fill(); }
  // 岩甲护盾轮廓
  if (u.ss) { ctx.save(); ctx.translate(p.x, yy); const N = 10; for (let i = 0; i < N; i++) { const a0 = i * TAU / N + 0.05, a1 = (i + 1) * TAU / N - 0.08, R0 = (r + 4) * s / s * sc, R1 = R0 + 7 * s;
      ctx.beginPath(); ctx.arc(0, 0, R1, a0, a1); ctx.arc(0, 0, R0, a1, a0, true); ctx.closePath(); ctx.fillStyle = rgba('#a8875a', 0.55); ctx.fill(); ctx.strokeStyle = rgba(GOLD2, 0.5 + 0.3 * Math.sin(t * 0.004 + i)); ctx.lineWidth = 1.2; ctx.stroke(); } ctx.restore(); }
  else if (u.sh > 0) { ctx.beginPath(); ctx.arc(p.x, yy, r + 4 * s, 0, TAU); ctx.strokeStyle = 'rgba(226,232,240,0.65)'; ctx.lineWidth = 1.5; ctx.stroke(); }
  // 冲撞中：碎石扬尘 + 裂痕轨迹
  if (u.mv === 's1') {
    addTrail('ram' + u.id, u.x, u.y, GOLD);
    const a = u.f + Math.PI;
    for (let i = 0; i < (MOBILE ? 1 : 3); i++) { const sp = a + rnd(-0.7, 0.7); P({ kind: Math.random() < 0.5 ? 'rock' : 'dust', x: u.x + Math.cos(a) * r, y: u.y + Math.sin(a) * r, vx: Math.cos(sp) * rnd(80, 200), vy: Math.sin(sp) * rnd(80, 200), vz: rnd(60, 160), life: 650, size: rnd(3, 7), col: Math.random() < 0.5 ? ROCK : '#a8a29e', rot: rnd(0, 6), vr: rnd(-8, 8) }); }
  }
}
const skyState = new Map();

function addTrail(key, x, y, col) {
  let tr = trails.get(key); const now = performance.now();
  if (!tr || now - tr.last > 400) { tr = { pts: [], col, last: now }; trails.set(key, tr); F({ type: 'trail', tr, dur: 1600 }); }
  const lp = tr.pts[tr.pts.length - 1];
  if (!lp || Math.hypot(lp[0] - x, lp[1] - y) > 10) tr.pts.push([x + rnd(-3, 3), y + rnd(-3, 3)]);
  tr.last = now;
}

// ======================= 弹道 =======================
export function drawDart(R, pr, t) {
  const ctx = R.ctx, s = R.cam.s, p = R.ws(pr.x, pr.y), a = Math.atan2(pr.dy, pr.dx);
  ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(a); ctx.globalCompositeOperation = 'lighter';
  const L = 110 * s;
  for (const [ph, cl, lw] of [[0, VIO, 3.2], [Math.PI, VIO2, 2], [Math.PI / 2, '#4c1d95', 4]]) { ctx.beginPath(); for (let i = 0; i <= 14; i++) { const f = i / 14, x = -f * L, yy = Math.sin(f * 9 - t * 0.03 + ph) * 7 * s * f; i ? ctx.lineTo(x, yy) : ctx.moveTo(x, yy); } ctx.strokeStyle = rgba(cl, 0.85); ctx.lineWidth = lw * Math.max(0.7, s); ctx.stroke(); }
  ctx.globalCompositeOperation = 'source-over';
  ctx.beginPath(); ctx.moveTo(16 * s, 0); ctx.lineTo(-4 * s, -6 * s); ctx.lineTo(-1 * s, 0); ctx.lineTo(-4 * s, 6 * s); ctx.closePath(); ctx.fillStyle = INK; ctx.fill(); ctx.strokeStyle = '#e9d5ff'; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.restore();
  if (Math.random() < 0.5) P({ kind: 'mote', x: pr.x, y: pr.y, vx: rnd(-20, 20), vy: rnd(-20, 20), vz: 10, life: 350, size: 2.4, col: VIO2 });
}

// ======================= 定时特效 + 粒子 =======================
export function drawFx2(R, t) {
  const ctx = R.ctx, s = R.cam.s, now = performance.now();
  const dt = Math.min(0.05, Math.max(0, (now - (lastT || now)) / 1000)); lastT = now;
  for (let i = fxs.length - 1; i >= 0; i--) {
    const f = fxs[i], age = now - f.t0;
    if (age < 0) continue;
    const k = age / f.dur;
    if (k >= 1) { fxs.splice(i, 1); continue; }
    const p = f.x !== undefined ? R.ws(f.x, f.y) : null;
    ctx.save();
    switch (f.type) {
      case 'shock': { const rr = (f.r0 + (f.r1 - f.r0) * easeOut(k)) * s; ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1, rr), 0, TAU); ctx.strokeStyle = rgba(f.col, (1 - k) * 0.9); ctx.lineWidth = (f.lw || 4) * (1 - k * 0.6) * Math.max(0.7, s); ctx.stroke();
        if (f.fill) { ctx.fillStyle = rgba(f.col, (1 - k) * f.fill); ctx.fill(); } break; }
      case 'flash': { ctx.globalCompositeOperation = 'lighter'; const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, f.r * s); g.addColorStop(0, rgba(f.col, (1 - k) * 0.9)); g.addColorStop(1, rgba(f.col, 0)); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, f.r * s, 0, TAU); ctx.fill(); break; }
      case 'rift': { ctx.globalCompositeOperation = 'lighter'; const h = f.r * s * (k < 0.2 ? k / 0.2 : 1) , w2 = h * 0.28 * (1 - k); ctx.translate(p.x, p.y); ctx.rotate(f.a + Math.PI / 2);
        ctx.beginPath(); ctx.ellipse(0, 0, w2 + 6 * s, h, 0, 0, TAU); ctx.fillStyle = rgba(VIO, 0.35 * (1 - k)); ctx.fill();
        ctx.beginPath(); ctx.moveTo(0, -h); for (let j = 1; j <= 8; j++) ctx.lineTo((j % 2 ? 1 : -1) * w2 * 0.6, -h + j * h / 4); ctx.strokeStyle = rgba('#f5f3ff', 0.9 * (1 - k)); ctx.lineWidth = 2; ctx.stroke(); break; }
      case 'ghost': { const a = (1 - k) * (f.a0 ?? 0.55); ctx.translate(p.x, p.y); ctx.rotate(f.ang); ctx.beginPath(); ctx.moveTo(f.r * 1.15 * s, 0); ctx.quadraticCurveTo(f.r * 0.6 * s, -f.r * s, -f.r * 0.6 * s, -f.r * 0.85 * s); ctx.arc(-f.r * 0.2 * s, 0, f.r * 0.88 * s, -Math.PI * 0.72, Math.PI * 0.72, true); ctx.quadraticCurveTo(f.r * 0.6 * s, f.r * s, f.r * 1.15 * s, 0);
        ctx.fillStyle = rgba(VIO, a * 0.6); ctx.fill(); ctx.strokeStyle = rgba(VIO3, a); ctx.lineWidth = 1.5; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-f.r * 0.6 * s, 0); ctx.lineTo(-f.r * 2.4 * s, 0); ctx.strokeStyle = rgba(VIO2, a * 0.6); ctx.lineWidth = f.r * 0.9 * s * (1 - k); ctx.stroke(); break; }
      case 'closeRing': { const rr = (f.r1 + (f.r0 - f.r1) * (1 - easeOut(k))) * s; ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1, rr), 0, TAU); ctx.strokeStyle = rgba(VIO2, 0.9 * (1 - k * 0.5)); ctx.lineWidth = 4 * (1 - k) + 1; ctx.stroke(); ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1, rr * 0.7), 0, TAU); ctx.fillStyle = rgba('#000000', 0.35 * (1 - k)); ctx.fill(); break; }
      case 'line': { ctx.globalCompositeOperation = 'lighter'; const a = R.ws(f.x0, f.y0), b = R.ws(f.x1, f.y1); for (const [lw, cl] of [[9, VIO], [3, '#f5f3ff']]) { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.strokeStyle = rgba(cl, (1 - k) * (lw > 5 ? 0.45 : 0.95)); ctx.lineWidth = lw * (1 - k * 0.5) * Math.max(0.7, s); ctx.stroke(); } break; }
      case 'cracks': { ctx.globalCompositeOperation = 'lighter'; strokeCracks(ctx, 0, p.x, p.y, s, f.cracks, clamp01(k * 4), GOLD2, '#f59e0b', 1 - k); break; }
      case 'warn': { const rr = f.r * s; ctx.beginPath(); ctx.arc(p.x, p.y, rr, 0, TAU); ctx.fillStyle = rgba(GOLD, 0.08 + 0.15 * k); ctx.fill(); ctx.setLineDash([10, 8]); ctx.lineDashOffset = -t * 0.06; ctx.strokeStyle = rgba(GOLD2, 0.9); ctx.lineWidth = 2.5; ctx.stroke(); ctx.setLineDash([]); ctx.beginPath(); ctx.arc(p.x, p.y, rr * k, 0, TAU); ctx.strokeStyle = rgba('#fef3c7', 0.85); ctx.lineWidth = 3; ctx.stroke(); break; }
      case 'trail': { const pts = f.tr.pts; if (pts.length < 2) break; const a = 1 - k; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        for (const [lw, cl, al] of [[8, '#1c1917', 0.5], [2, f.tr.col, 0.8]]) { ctx.beginPath(); pts.forEach(([x, y], j) => { const q = R.ws(x, y); j ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); }); ctx.strokeStyle = rgba(cl, al * a); ctx.lineWidth = lw * Math.max(0.6, s); ctx.stroke(); } break; }
      case 'implode': { const rr = f.r * s * (1 - easeOut(k)); ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1, rr), 0, TAU); ctx.strokeStyle = rgba(VIO3, 0.9); ctx.lineWidth = 3 + 6 * k; ctx.stroke(); break; }
    }
    ctx.restore();
  }
  // 粒子
  for (let i = parts.length - 1; i >= 0; i--) {
    const q = parts[i], age = now - q.t0;
    if (age >= q.life) { parts.splice(i, 1); continue; }
    const k = age / q.life;
    if (q.kind === 'swirl') { q.a += q.w * dt; q.d *= 1 - 1.2 * dt; q.x = q.cx + Math.cos(q.a) * q.d; q.y = q.cy + Math.sin(q.a) * q.d; }
    else { q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; const drag = q.kind === 'dust' || q.kind === 'smoke' ? 2.5 : 0.6; q.vx *= 1 - drag * dt; q.vy *= 1 - drag * dt;
      if (q.kind === 'rock' || q.kind === 'drop' || q.kind === 'shard') { q.vz -= 520 * dt; if (q.z < 0) { q.z = 0; q.vz *= -0.35; q.vx *= 0.6; q.vy *= 0.6; } } }
    const p = R.ws(q.x, q.y), sz = q.size * Math.max(0.6, s), yy = p.y - q.z * s;
    if (q.kind === 'rock') { ctx.save(); ctx.translate(p.x, yy); ctx.rotate((q.rot || 0) + (q.vr || 0) * age / 1000); ctx.fillStyle = rgba(q.col, 1 - k * k); ctx.beginPath(); ctx.moveTo(-sz, -sz * 0.6); ctx.lineTo(sz * 0.4, -sz); ctx.lineTo(sz, sz * 0.2); ctx.lineTo(-sz * 0.2, sz); ctx.closePath(); ctx.fill(); ctx.strokeStyle = rgba('#1c1917', 0.6 * (1 - k)); ctx.lineWidth = 1; ctx.stroke(); ctx.restore(); }
    else if (q.kind === 'shard') { ctx.save(); ctx.translate(p.x, yy); ctx.rotate(Math.atan2(q.vy, q.vx)); ctx.fillStyle = rgba(q.col, 1 - k); ctx.beginPath(); ctx.moveTo(sz * 1.6, 0); ctx.lineTo(0, -sz * 0.45); ctx.lineTo(-sz * 0.8, 0); ctx.lineTo(0, sz * 0.45); ctx.closePath(); ctx.fill(); ctx.restore(); }
    else if (q.kind === 'smoke' || q.kind === 'dust') { ctx.beginPath(); ctx.arc(p.x, yy, sz * (1 + k * 1.5), 0, TAU); ctx.fillStyle = rgba(q.col, (q.kind === 'smoke' ? 0.22 : 0.35) * (1 - k)); ctx.fill(); }
    else { ctx.beginPath(); ctx.arc(p.x, yy, sz * (1 - k * 0.5), 0, TAU); ctx.fillStyle = rgba(q.col, 0.9 * (1 - k)); ctx.fill(); }
  }
  for (const [key, tr] of trails) if (now - tr.last > 2000) trails.delete(key);
}

function burst(x, y, n, o) { for (let i = 0; i < Q(n); i++) { const a = (o.a ?? 0) + (o.spread ? rnd(-o.spread / 2, o.spread / 2) : Math.random() * TAU), v = rnd(o.v0, o.v1); P({ kind: o.kind, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: rnd(o.z0 || 0, o.z1 || 0), life: rnd(o.l0 || 500, o.l1 || 900), size: rnd(o.s0 || 2, o.s1 || 4), col: Array.isArray(o.col) ? o.col[i % o.col.length] : o.col, rot: rnd(0, 6), vr: rnd(-10, 10) }); } }

// ======================= 事件 -> 特效 / 音效 =======================
export function onEvent2(R, e, v, s, audio) {
  const pos = id => v.u.find(u => u.id === id);
  const mine = id => { const u = pos(id); return !!u && u.s === s.mySlot; };
  switch (e.e) {
    case 'cast': { const u = pos(e.u); if (!u) break;
      if (u.h === 'panyue' && e.slot === 's3') audio.sfx('skyCharge', 0, mine(e.u));
      else if (u.h === 'yesuo' && e.slot === 's3') audio.sfx('abyssCast', 0, mine(e.u));
      break; }
    case 'shuttle': {
      const a = Math.atan2(e.y1 - e.y0, e.x1 - e.x0), u = pos(e.u), r = u ? u.r : 21;
      F({ type: 'rift', x: e.x0, y: e.y0, a, r: 46, dur: 650 });
      const n = 6; for (let i = 0; i < n; i++) { const f = (i + 0.5) / n; F({ type: 'ghost', x: e.x0 + (e.x1 - e.x0) * f, y: e.y0 + (e.y1 - e.y0) * f, ang: a, r, dur: 380 + i * 60, a0: 0.35 + 0.08 * i }); }
      F({ type: 'line', x0: e.x0, y0: e.y0, x1: e.x1, y1: e.y1, dur: 220 });
      F({ type: 'closeRing', x: e.x1, y: e.y1, r0: 80, r1: 10, dur: 380 });
      for (let i = 0; i < Q(16); i++) { const f = Math.random(); P({ kind: 'mote', x: e.x0 + (e.x1 - e.x0) * f + rnd(-12, 12), y: e.y0 + (e.y1 - e.y0) * f + rnd(-12, 12), vx: rnd(-30, 30), vy: rnd(-30, 30), vz: rnd(20, 60), life: rnd(400, 800), size: rnd(1.5, 3.5), col: i % 2 ? VIO2 : VIO }); }
      R.shake = Math.max(R.shake, 3); audio.sfx('shuttle', 0, mine(e.u)); break; }
    case 'afterArm': { const u = pos(e.u); if (u) F({ type: 'shock', x: u.x, y: u.y, r0: 14, r1: 44, col: VIO3, lw: 2, dur: 260 }); break; }
    case 'afterHit': { const u = pos(e.u); if (u) { F({ type: 'flash', x: u.x, y: u.y, r: 80, col: VIO, dur: 260 }); burst(u.x, u.y, 12, { kind: 'shard', v0: 120, v1: 260, col: [VIO2, '#f5f3ff'], s0: 3, s1: 6, l0: 300, l1: 500 }); if (u.s === s.mySlot) R.addNum({ x: u.x, y: u.y, text: '残影', col: VIO3, size: 13, dur: 700, dx: 0, dy: -40 }); } audio.sfx('afterHit', 0, mine(e.u)); break; }
    case 'dart': { const u = pos(e.u); if (u) F({ type: 'flash', x: u.x + e.ax * 26, y: u.y + e.ay * 26, r: 40, col: VIO, dur: 200 }); audio.sfx('dartThrow', 0, mine(e.u)); break; }
    case 'dartHit': F({ type: 'shock', x: e.x, y: e.y, r0: 10, r1: 60, col: VIO2, lw: 3, dur: 320 }); burst(e.x, e.y, 10, { kind: 'shard', v0: 80, v1: 200, col: VIO2, s0: 2, s1: 4, l0: 250, l1: 450 }); audio.sfx('dartHit', 0, true); break;
    case 'dartLand': F({ type: 'shock', x: e.x, y: e.y, r0: 6, r1: 40, col: VIO, lw: 2, dur: 300 }); break;
    case 'dartJump': {
      F({ type: 'line', x0: e.x0, y0: e.y0, x1: e.x1, y1: e.y1, dur: 300 });
      F({ type: 'rift', x: e.x0, y: e.y0, a: Math.atan2(e.y1 - e.y0, e.x1 - e.x0), r: 34, dur: 420 });
      F({ type: 'closeRing', x: e.x1, y: e.y1, r0: 70, r1: 8, dur: 300 });
      const tg = e.t ? pos(e.t) : null;
      if (tg) { F({ type: 'flash', x: tg.x, y: tg.y, r: 90, col: VIO, dur: 260 }); burst(tg.x, tg.y, 26, { kind: 'shard', v0: 140, v1: 340, col: [VIO, VIO2, '#f5f3ff'], s0: 3, s1: 7, z0: 20, z1: 120, l0: 400, l1: 700 }); }
      R.shake = Math.max(R.shake, 5); audio.sfx('dartJump', 0, mine(e.u)); break; }
    case 'mark': { const u = pos(e.u); if (u) { F({ type: 'shock', x: u.x, y: u.y, r0: u.r + 12, r1: u.r, col: VIO2, lw: 2.5, dur: 240 }); } audio.sfx('mark', e.n, true); break; }
    case 'markBurst': {
      F({ type: 'flash', x: e.x, y: e.y, r: 110, col: VIO, dur: 300 }); F({ type: 'shock', x: e.x, y: e.y, r0: 20, r1: 110, col: VIO2, lw: 5, dur: 420 });
      burst(e.x, e.y, 22, { kind: 'drop', v0: 90, v1: 260, col: ['#4c1d95', VIO, '#2e1065'], s0: 3, s1: 6, z0: 60, z1: 200, l0: 600, l1: 1000 });
      burst(e.x, e.y, 12, { kind: 'shard', v0: 160, v1: 320, col: [VIO3, '#f5f3ff'], s0: 3, s1: 6, z0: 30, z1: 90, l0: 350, l1: 600 });
      R.shake = Math.max(R.shake, 6); R.addNum({ x: e.x, y: e.y, text: '影缚!', col: VIO3, size: 15, dur: 800, dx: 0, dy: -44 }); audio.sfx('markBurst', 0, true); break; }
    case 'abyss': F({ type: 'shock', x: e.x, y: e.y, r0: 40, r1: 240, col: VIO2, lw: 5, dur: 480 }); F({ type: 'flash', x: e.x, y: e.y, r: 200, col: '#4c1d95', dur: 380 }); audio.sfx('abyss', 0, true); R.shake = Math.max(R.shake, 4); break;
    case 'abyssPull': for (const id of e.ids) { const u = pos(id); if (u) for (let i = 0; i < Q(4); i++) { const a = Math.atan2(e.y - u.y, e.x - u.x) + rnd(-0.3, 0.3), vv = rnd(140, 240); P({ kind: 'mote', x: u.x, y: u.y, vx: Math.cos(a) * vv, vy: Math.sin(a) * vv, vz: 0, life: 450, size: rnd(2, 3.5), col: VIO3 }); } } audio.sfx('pull', 0, true); break;
    case 'abyssCollapse': {
      F({ type: 'implode', x: e.x, y: e.y, r: e.r, dur: 200 });
      F({ type: 'flash', x: e.x, y: e.y, r: 160, col: '#a855f7', dur: 380, delay: 160 });
      for (let i = 0; i < 3; i++) F({ type: 'shock', x: e.x, y: e.y, r0: 10, r1: e.r * (1.05 + i * 0.2), col: i ? VIO2 : '#f5f3ff', lw: 8 - i * 2, dur: 520 + i * 120, delay: 170 + i * 70, fill: i ? 0 : 0.18 });
      setTimeout(() => burst(e.x, e.y, 40, { kind: 'shard', v0: 200, v1: 520, col: [VIO, VIO2, VIO3, '#f5f3ff'], s0: 3, s1: 7, z0: 20, z1: 160, l0: 500, l1: 900 }), 170);
      setTimeout(() => { R.shake = Math.max(R.shake, 13); }, 170);
      audio.sfx('collapse', 0, true); break; }
    case 'ram': audio.sfx('ram', 0, mine(e.u)); F({ type: 'shock', x: e.x, y: e.y, r0: 20, r1: 70, col: GOLD, lw: 3, dur: 300 }); break;
    case 'ramHit': {
      F({ type: 'flash', x: e.x, y: e.y, r: 120, col: '#fef3c7', dur: 220 }); F({ type: 'shock', x: e.x, y: e.y, r0: 20, r1: 110, col: GOLD2, lw: 6, dur: 360 });
      burst(e.x, e.y, 18, { kind: 'rock', a: Math.atan2(e.ay, e.ax), spread: 2.2, v0: 160, v1: 380, col: [ROCK, '#57452a', '#a8875a'], s0: 3, s1: 8, z0: 80, z1: 240, l0: 600, l1: 1000 });
      burst(e.x, e.y, 10, { kind: 'dust', v0: 60, v1: 160, col: '#a8a29e', s0: 7, s1: 13, l0: 500, l1: 800 });
      R.shake = Math.max(R.shake, 12); audio.sfx('ramHit', 0, true); break; }
    case 'ramSlam': {
      F({ type: 'flash', x: e.x, y: e.y, r: 140, col: GOLD2, dur: 300 }); F({ type: 'cracks', x: e.x, y: e.y, cracks: makeCracks(e.x * 7 + e.y, 7, 90), dur: 1400 });
      burst(e.x, e.y, 26, { kind: 'rock', v0: 140, v1: 420, col: [ROCK, '#57452a', '#a8875a', '#78716c'], s0: 3, s1: 9, z0: 120, z1: 320, l0: 700, l1: 1200 });
      burst(e.x, e.y, 12, { kind: 'dust', v0: 80, v1: 200, col: '#a8a29e', s0: 8, s1: 15, l0: 600, l1: 1000 });
      R.shake = Math.max(R.shake, 16); R.addNum({ x: e.x, y: e.y, text: '撞墙!', col: GOLD2, size: 16, dur: 850, dx: 0, dy: -46 }); audio.sfx('ramSlam', 0, true); break; }
    case 'quakeSlam': {
      const a = Math.atan2(e.ay, e.ax), sk = SK('panyue', 's2');
      F({ type: 'cracks', x: e.x, y: e.y, cracks: makeCracks((e.x + e.y) | 0, Q(8) + 3, sk.radius, sk.coneDeg * Math.PI / 180, a), dur: 1100 });
      for (let i = 0; i < Q(18); i++) { const aa = a + rnd(-1.2, 1.2), d = rnd(40, sk.radius); P({ kind: 'rock', x: e.x + Math.cos(aa) * d, y: e.y + Math.sin(aa) * d, vx: Math.cos(aa) * rnd(10, 60), vy: Math.sin(aa) * rnd(10, 60), vz: rnd(160, 320), life: rnd(700, 1100), size: rnd(3, 8), col: i % 2 ? ROCK : '#a8875a', rot: rnd(0, 6), vr: rnd(-10, 10) }); }
      F({ type: 'shock', x: e.x, y: e.y, r0: 30, r1: sk.radius, col: GOLD, lw: 5, dur: 380 });
      R.shake = Math.max(R.shake, 8); audio.sfx('quakeSlam', 0, true); break; }
    case 'skyfall': { const sk = SK('panyue', 's3'); skyState.set(e.u, { t0: performance.now(), T: e.T }); F({ type: 'warn', x: e.x1, y: e.y1, r: sk.radius, dur: e.T * 1000 });
      burst(e.x0, e.y0, 12, { kind: 'dust', v0: 60, v1: 160, col: '#a8a29e', s0: 7, s1: 12, l0: 400, l1: 700 }); audio.sfx('skyfall', 0, mine(e.u)); break; }
    case 'skyLand': {
      skyState.delete(e.u);
      F({ type: 'flash', x: e.x, y: e.y, r: 300, col: '#fde68a', dur: 360 });
      for (let i = 0; i < 4; i++) F({ type: 'shock', x: e.x, y: e.y, r0: 20, r1: e.r * (0.8 + i * 0.28), col: i % 2 ? GOLD : '#fef3c7', lw: 10 - i * 2, dur: 520 + i * 140, delay: i * 90, fill: i ? 0 : 0.2 });
      burst(e.x, e.y, 44, { kind: 'rock', v0: 160, v1: 520, col: [ROCK, '#57452a', '#a8875a', '#78716c'], s0: 4, s1: 11, z0: 160, z1: 420, l0: 800, l1: 1400 });
      burst(e.x, e.y, 24, { kind: 'dust', v0: 120, v1: 320, col: '#a8a29e', s0: 10, s1: 20, l0: 700, l1: 1200 });
      R.shake = Math.max(R.shake, 24); audio.sfx('skyLand', 0, true); break; }
    case 'stoneUp': { const u = pos(e.u); if (u) { for (let i = 0; i < Q(10); i++) { const a = i * TAU / 10; P({ kind: 'rock', x: u.x + Math.cos(a) * 70, y: u.y + Math.sin(a) * 70, vx: -Math.cos(a) * 140, vy: -Math.sin(a) * 140, vz: 40, life: 420, size: rnd(3, 6), col: '#a8875a' }); } F({ type: 'shock', x: u.x, y: u.y, r0: 70, r1: u.r + 8, col: GOLD2, lw: 3, dur: 420 }); if (e.r === 'cc' && u.s === s.mySlot) R.addNum({ x: u.x, y: u.y, text: '磐石补满', col: GOLD2, size: 13, dur: 800, dx: 0, dy: -46 }); } audio.sfx('stoneUp', 0, mine(e.u)); break; }
    case 'rockBreak': { burst(e.x, e.y, 18, { kind: 'rock', v0: 120, v1: 300, col: ['#a8875a', ROCK, GOLD], s0: 3, s1: 8, z0: 60, z1: 220, l0: 600, l1: 1000 }); F({ type: 'shock', x: e.x, y: e.y, r0: 30, r1: 80, col: '#a8875a', lw: 4, dur: 360 }); audio.sfx('rockBreak', 0, true); break; }
    case 'quakeMark': { const u = pos(e.u); if (u) F({ type: 'shock', x: u.x, y: u.y, r0: u.r + 20, r1: u.r + 4, col: GOLD2, lw: 2.5, dur: 300 }); break; }
    case 'charge': if (mine(e.u)) { const u = pos(e.u); if (u) F({ type: 'shock', x: u.x, y: u.y, r0: u.r, r1: u.r + 24, col: VIO2, lw: 2, dur: 260 }); } break;
    case 'swing': { const u = pos(e.u); if (!u) break;
      if (u.h === 'panyue' && e.n > 0) { F({ type: 'shock', x: u.x + e.ax * 80, y: u.y + e.ay * 80, r0: 10, r1: 60, col: GOLD, lw: 3, dur: 260 }); burst(u.x + e.ax * 90, u.y + e.ay * 90, 6, { kind: 'dust', v0: 40, v1: 120, col: '#a8a29e', s0: 5, s1: 9, l0: 300, l1: 500 }); R.shake = Math.max(R.shake, e.cb ? 5 : 3); }
      if (u.h === 'yesuo' && e.cb === 2) burst(u.x + e.ax * 60, u.y + e.ay * 60, 10, { kind: 'shard', a: Math.atan2(e.ay, e.ax), spread: 1.6, v0: 120, v1: 260, col: [VIO, VIO2], s0: 2, s1: 5, l0: 250, l1: 450 });
      break; }
  }
}

// ======================= 程序化音效 =======================
export const SFX2 = {
  s_shuttle() { this.noise({ type: 'bandpass', f: 600, f2: 3800, q: 2, dur: 0.18, vol: 0.22 }); this.tone({ f: 880, f2: 220, dur: 0.16, vol: 0.06, type: 'sawtooth', lp: 2200 }); this.tone({ f: 140, f2: 70, dur: 0.2, vol: 0.12, at: 0.1 }); },
  s_afterHit() { this.bell(740, [1, 1.33, 2.02], 0.25, 0.05, 0, 'triangle'); this.noise({ type: 'highpass', f: 4000, dur: 0.06, vol: 0.08 }); },
  s_dartThrow() { this.noise({ type: 'bandpass', f: 2600, f2: 900, q: 3, dur: 0.14, vol: 0.14 }); this.tone({ f: 1200, f2: 500, dur: 0.12, vol: 0.05, type: 'triangle' }); },
  s_dartHit() { this.tone({ f: 420, f2: 160, dur: 0.14, vol: 0.1, type: 'square', lp: 1500 }); this.noise({ f: 1800, dur: 0.05, vol: 0.1 }); },
  s_dartJump() { this.noise({ type: 'bandpass', f: 4200, f2: 500, q: 2.2, dur: 0.22, vol: 0.2 }); this.tone({ f: 200, f2: 60, dur: 0.25, vol: 0.18 }); this.bell(560, [1, 1.5, 2.7], 0.3, 0.05, 0.05, 'triangle'); },
  s_mark(n) { this.tone({ f: 300 + 90 * (n || 1), f2: 200, dur: 0.12, vol: 0.06, type: 'triangle' }); },
  s_markBurst() { this.tone({ f: 180, f2: 50, dur: 0.4, vol: 0.2 }); this.noise({ type: 'bandpass', f: 700, f2: 200, q: 1.5, dur: 0.3, vol: 0.2 }); this.bell(320, [1, 1.41, 2.3], 0.45, 0.06, 0.02, 'sine'); },
  s_abyssCast() { this.tone({ f: 90, f2: 160, dur: 0.3, vol: 0.12, type: 'sawtooth', lp: 600 }); },
  s_abyss() { this.tone({ f: 70, f2: 45, dur: 1.2, vol: 0.2, type: 'sawtooth', lp: 400 }); this.noise({ type: 'lowpass', f: 500, f2: 150, dur: 1.0, vol: 0.18 }); this.tone({ f: 330, f2: 110, dur: 0.8, vol: 0.05, type: 'sine', det: 15 }); },
  s_pull() { this.tone({ f: 260, f2: 120, dur: 0.12, vol: 0.05, type: 'triangle' }); },
  s_collapse() { this.tone({ f: 400, f2: 40, dur: 0.18, vol: 0.12, type: 'sawtooth', lp: 1200 }); this.thump(0.7, 120, 30, 0.6, 0.17); this.noise({ type: 'lowpass', f: 1600, f2: 120, dur: 0.6, vol: 0.4, at: 0.17 }); this.bell(260, [1, 1.5, 2.2], 0.6, 0.07, 0.17); },
  s_ram() { this.noise({ type: 'lowpass', f: 600, f2: 200, dur: 0.45, vol: 0.3 }); this.tone({ f: 70, f2: 50, dur: 0.4, vol: 0.2, type: 'sawtooth', lp: 300 }); },
  s_ramHit() { this.thump(0.8, 140, 40, 0.35); this.noise({ type: 'bandpass', f: 1200, f2: 300, q: 1, dur: 0.25, vol: 0.35 }); },
  s_ramSlam() { this.thump(0.9, 110, 30, 0.5); this.noise({ type: 'lowpass', f: 2400, f2: 150, dur: 0.6, vol: 0.45 }); this.tone({ f: 900, f2: 300, dur: 0.15, vol: 0.06, type: 'square', lp: 1800, at: 0.02 }); },
  s_quakeSlam() { this.thump(0.75, 100, 35, 0.45); this.noise({ type: 'lowpass', f: 1400, f2: 120, dur: 0.55, vol: 0.38 }); for (let i = 0; i < 4; i++) this.noise({ type: 'bandpass', f: 2200 - i * 300, q: 3, dur: 0.05, vol: 0.12, at: 0.08 + i * 0.06 }); },
  s_skyCharge() { this.tone({ f: 150, f2: 420, dur: 0.3, vol: 0.1, type: 'sawtooth', lp: 900 }); },
  s_skyfall() { this.noise({ type: 'bandpass', f: 300, f2: 1800, q: 1.2, dur: 0.5, vol: 0.22 }); this.tone({ f: 200, f2: 600, dur: 0.5, vol: 0.06, type: 'triangle' }); },
  s_skyLand() { this.thump(1, 90, 25, 0.9); this.thump(0.6, 160, 40, 0.4, 0.05); this.noise({ type: 'lowpass', f: 3000, f2: 80, dur: 1.2, vol: 0.55 }); this.bell(180, [1, 1.5, 2], 0.9, 0.08, 0.02); for (let i = 0; i < 6; i++) this.noise({ type: 'bandpass', f: 1500 + i * 250, q: 4, dur: 0.04, vol: 0.1, at: 0.15 + i * 0.07 }); },
  s_stoneUp() { this.noise({ type: 'bandpass', f: 900, f2: 400, q: 2, dur: 0.2, vol: 0.14 }); this.tone({ f: 220, f2: 330, dur: 0.2, vol: 0.06, type: 'triangle' }); },
  s_rockBreak() { this.noise({ type: 'bandpass', f: 1800, f2: 500, q: 1.2, dur: 0.3, vol: 0.3 }); this.thump(0.4, 180, 60, 0.2); for (let i = 0; i < 3; i++) this.noise({ type: 'bandpass', f: 2500 - i * 400, q: 5, dur: 0.04, vol: 0.12, at: 0.05 + i * 0.05 }); },
};
