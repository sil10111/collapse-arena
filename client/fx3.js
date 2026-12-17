// v1.11 霜牙 / 星律 / 灵汐 + 野区BUFF：区域、预警、造型、投射物、事件特效与音效（纯 Canvas 几何）
import { HEROES } from '../shared/config/heroes/index.js';
import { pointDist } from './fx2.js';

const TAU = Math.PI * 2;
const MOBILE = (typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches) || (typeof innerWidth !== 'undefined' && innerWidth < 1000);
const MAXP = MOBILE ? 220 : 600;
const Q = n => Math.max(1, Math.round(n * (MOBILE ? 0.5 : 1)));
const ICE = '#7dd3fc', ICE2 = '#e0f2fe', CRIM = '#ef4444', BLOOD = '#991b1b';
const GOLD = '#fcd34d', CYAN = '#22d3ee', STAR = '#f0f9ff', PRISM = '#a5f3fc';
const TEAL = '#2dd4bf', PEARL = '#ccfbf1', AQUA = '#38bdf8';
const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + Math.max(0, Math.min(1, a)).toFixed(3) + ')'; };
const SK = (h, slot) => HEROES[h].skills.find(s => s.slot === slot);
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp01 = v => Math.max(0, Math.min(1, v));
const easeOut = k => 1 - (1 - k) * (1 - k);
export const HERO3 = new Set(['shuangya', 'xinglv', 'lingxi']);

const fxs = [], parts = [];
let lastT = 0;
const F = (f, delay = 0) => { f.t0 = performance.now() + delay; fxs.push(f); if (fxs.length > 140) fxs.shift(); };
const P = p => { if (parts.length >= MAXP) parts.shift(); p.t0 = performance.now(); p.z = p.z || 0; parts.push(p); };
function burst(x, y, n, col, spd = 160, life = 600, size = 3, kind = 'spark') {
  for (let i = 0; i < Q(n); i++) { const a = Math.random() * TAU, v = rnd(spd * 0.3, spd); P({ kind, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: rnd(20, 90), life: rnd(life * 0.6, life), size: rnd(size * 0.6, size), col }); }
}
function poly(ctx, x, y, r, n, rot) { ctx.beginPath(); for (let i = 0; i <= n; i++) { const a = rot + i * TAU / n; i ? ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r) : ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } ctx.closePath(); }
function star(ctx, x, y, r1, r2, n, rot) { ctx.beginPath(); for (let i = 0; i < n * 2; i++) { const a = rot + i * Math.PI / n, rr = i % 2 ? r2 : r1; i ? ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr) : ctx.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } ctx.closePath(); }
function glow(ctx, x, y, r, col, a) { const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, rgba(col, a)); g.addColorStop(1, rgba(col, 0)); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); }

// —— 野区 BUFF 光环（脚下几何） ——
export function drawAura3(R, u, t, p, y, r, st) {
  const ctx = R.ctx, s = R.cam.s;
  if (st.redBuff) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    glow(ctx, p.x, y, r + 22 * s, CRIM, 0.22);
    ctx.strokeStyle = rgba('#f87171', 0.75); ctx.lineWidth = 2;
    poly(ctx, p.x, y, r + 13 * s, 3, t * 0.0016); ctx.stroke();
    poly(ctx, p.x, y, r + 13 * s, 3, -t * 0.0016 + Math.PI); ctx.strokeStyle = rgba('#fb923c', 0.55); ctx.stroke();
    ctx.restore();
  }
  if (st.blueBuff) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    glow(ctx, p.x, y, r + 22 * s, '#3b82f6', 0.2);
    ctx.strokeStyle = rgba('#93c5fd', 0.75); ctx.lineWidth = 2;
    poly(ctx, p.x, y, r + 12 * s, 6, -t * 0.0012); ctx.stroke();
    for (let i = 0; i < 3; i++) { const a = t * 0.002 + i * TAU / 3; ctx.beginPath(); ctx.arc(p.x + Math.cos(a) * (r + 16 * s), y + Math.sin(a) * (r + 16 * s), 2.6 * Math.max(0.8, s), 0, TAU); ctx.fillStyle = '#bfdbfe'; ctx.fill(); }
    ctx.restore();
  }
  if (st.preyMark) {   // 猎物印记：三道爪痕环
    ctx.save(); ctx.strokeStyle = rgba(CRIM, 0.85 + 0.15 * Math.sin(t * 0.02)); ctx.lineWidth = 2.2;
    for (let i = 0; i < 3; i++) { const a = i * TAU / 3 + t * 0.001; ctx.beginPath(); ctx.arc(p.x, y, r + 8 * s, a, a + 0.8); ctx.stroke(); }
    ctx.restore();
  }
  if (st.starDust) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 5; i++) { const a = t * 0.003 + i * TAU / 5; star(ctx, p.x + Math.cos(a) * (r + 6 * s), y + Math.sin(a) * (r + 6 * s) * 0.6, 3.5 * Math.max(0.8, s), 1.4 * Math.max(0.8, s), 4, a); ctx.fillStyle = rgba(GOLD, 0.85); ctx.fill(); }
    ctx.restore();
  }
}

// —— 区域 ——
export function drawZones3(R, state, me, t) {
  const ctx = R.ctx, s = R.cam.s;
  if (state.z) for (const [id, k, team, x, y, r, zt, dur] of state.z) {
    if (k !== 'moon' && k !== 'prism' && k !== 'lock' && k !== 'nova' && k !== 'sanctum' && k !== 'crab') continue;
    const p = R.ws(x, y), rr = r * s, life = clamp01(zt / dur), fade = Math.min(1, (dur - zt) / 0.35, zt / 0.12), enemy = team !== me.team;
    ctx.save();
    if (k === 'moon') {
      const sk = SK('shuangya', 's2'), r1 = sk.r1 * s;
      ctx.globalCompositeOperation = 'lighter';
      glow(ctx, p.x, p.y, rr, BLOOD, 0.18 * fade);
      for (const [rad, dir, col, n] of [[r1, 1, CRIM, 10], [rr, -1, ICE, 14]]) {
        const rot = dir * t * 0.006;
        ctx.beginPath();
        for (let i = 0; i <= n * 2; i++) { const a = rot + i * Math.PI / n, q = i % 2 ? rad * 0.86 : rad; i ? ctx.lineTo(p.x + Math.cos(a) * q, p.y + Math.sin(a) * q) : ctx.moveTo(p.x + Math.cos(a) * q, p.y + Math.sin(a) * q); }
        ctx.closePath(); ctx.strokeStyle = rgba(col, 0.85 * fade); ctx.lineWidth = 2.5; ctx.stroke();
        for (let i = 0; i < 3; i++) { const a = rot * 1.6 + i * TAU / 3; ctx.beginPath(); ctx.arc(p.x, p.y, rad * 0.93, a, a + 0.5); ctx.strokeStyle = rgba(i % 2 ? ICE2 : col, 0.9 * fade); ctx.lineWidth = 5; ctx.stroke(); }
      }
      if (enemy) { ctx.beginPath(); ctx.arc(p.x, p.y, rr + 3, 0, TAU); ctx.strokeStyle = rgba('#fb7185', 0.5 * fade); ctx.lineWidth = 1.5; ctx.stroke(); }
    } else if (k === 'prism') {
      const bob = Math.sin(t * 0.004 + id) * 5 * s, q = 18 * Math.max(0.8, s), rot = t * 0.002 + id;
      ctx.beginPath(); ctx.ellipse(p.x, p.y + 10 * s, q * 0.9, q * 0.35, 0, 0, TAU); ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fill();
      ctx.globalCompositeOperation = 'lighter';
      glow(ctx, p.x, p.y - 8 * s + bob, q * 2.4, CYAN, 0.35 * fade);
      const cx = p.x, cy = p.y - 14 * s + bob;
      ctx.beginPath(); ctx.moveTo(cx, cy - q * 1.3); ctx.lineTo(cx + q * 0.75 * Math.cos(rot), cy); ctx.lineTo(cx, cy + q * 1.1); ctx.lineTo(cx - q * 0.75 * Math.cos(rot), cy); ctx.closePath();
      ctx.fillStyle = rgba(enemy ? '#fda4af' : PRISM, 0.35 * fade); ctx.fill(); ctx.strokeStyle = rgba(GOLD, 0.95 * fade); ctx.lineWidth = 2; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx, cy - q * 1.3); ctx.lineTo(cx, cy + q * 1.1); ctx.moveTo(cx - q * 0.75 * Math.cos(rot), cy); ctx.lineTo(cx + q * 0.75 * Math.cos(rot), cy); ctx.strokeStyle = rgba(STAR, 0.7 * fade); ctx.lineWidth = 1; ctx.stroke();
      poly(ctx, cx, cy, q * 1.6, 4, -rot * 0.7); ctx.strokeStyle = rgba(CYAN, 0.35 * fade); ctx.stroke();
      // 剩余时间弧
      ctx.beginPath(); ctx.arc(p.x, p.y + 10 * s, q, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - life)); ctx.strokeStyle = rgba(GOLD, 0.6); ctx.lineWidth = 2; ctx.stroke();
    } else if (k === 'lock') {
      const rot = t * 0.0025;
      ctx.beginPath(); ctx.arc(p.x, p.y, rr, 0, TAU); ctx.fillStyle = rgba(enemy ? '#be123c' : '#0e7490', 0.1 + 0.12 * life); ctx.fill();
      ctx.setLineDash([12, 8]); ctx.lineDashOffset = -t * 0.06; ctx.strokeStyle = rgba(enemy ? '#fb7185' : CYAN, 0.9); ctx.lineWidth = 2.5; ctx.stroke(); ctx.setLineDash([]);
      ctx.globalCompositeOperation = 'lighter';
      star(ctx, p.x, p.y, rr * 0.9, rr * 0.38, 8, rot); ctx.strokeStyle = rgba(GOLD, 0.5); ctx.lineWidth = 1.5; ctx.stroke();
      for (let i = 0; i < 8; i++) { const a = rot + i * TAU / 8; ctx.beginPath(); ctx.arc(p.x + Math.cos(a) * rr * 0.9, p.y + Math.sin(a) * rr * 0.9, 3 * Math.max(0.8, s), 0, TAU); ctx.fillStyle = STAR; ctx.fill(); }
      ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(2, rr * (1 - life)), 0, TAU); ctx.strokeStyle = rgba(GOLD, 0.9); ctx.lineWidth = 3; ctx.stroke();
    } else if (k === 'nova') {
      const sh = 1 - life;
      ctx.beginPath(); ctx.arc(p.x, p.y, rr, 0, TAU); ctx.fillStyle = rgba(enemy ? '#7f1d1d' : '#164e63', 0.12 + 0.2 * life); ctx.fill();
      ctx.strokeStyle = rgba(enemy ? '#fb7185' : GOLD, 0.9); ctx.lineWidth = 2.5; ctx.setLineDash([16, 10]); ctx.lineDashOffset = t * 0.05; ctx.stroke(); ctx.setLineDash([]);
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.ellipse(p.x, p.y, rr * (0.25 + 0.7 * sh), rr * (0.1 + 0.25 * sh), t * 0.003 * (i % 2 ? -1 : 1) + i * 1.05, 0, TAU); ctx.strokeStyle = rgba(i === 1 ? CYAN : GOLD, 0.75); ctx.lineWidth = 2; ctx.stroke(); }
      glow(ctx, p.x, p.y, rr * (0.2 + 0.4 * life), '#fef3c7', 0.5 + 0.4 * life);
      if (!MOBILE || Math.random() < 0.5) { const a = Math.random() * TAU; P({ kind: 'inward', x: x + Math.cos(a) * r, y: y + Math.sin(a) * r, cx: x, cy: y, life: 500, size: 2.5, col: Math.random() < 0.5 ? GOLD : CYAN }); }
    } else if (k === 'sanctum') {
      const rot = t * 0.0012;
      ctx.beginPath(); ctx.arc(p.x, p.y, rr, 0, TAU); ctx.fillStyle = rgba(enemy ? '#9f1239' : '#0f766e', 0.12 * fade); ctx.fill();
      ctx.strokeStyle = rgba(enemy ? '#fb7185' : TEAL, 0.85 * fade); ctx.lineWidth = 2.5; ctx.stroke();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 12; i++) { const a = rot + i * TAU / 12; ctx.beginPath(); ctx.ellipse(p.x + Math.cos(a) * rr * 0.55, p.y + Math.sin(a) * rr * 0.55, rr * 0.3, rr * 0.08, a, 0, TAU); ctx.strokeStyle = rgba(PEARL, 0.35 * fade); ctx.lineWidth = 1.5; ctx.stroke(); }
      star(ctx, p.x, p.y, rr * 0.42, rr * 0.24, 6, -rot * 1.5); ctx.strokeStyle = rgba(AQUA, 0.6 * fade); ctx.lineWidth = 2; ctx.stroke();
      const wv = (t * 0.0008) % 1; ctx.beginPath(); ctx.arc(p.x, p.y, rr * wv, 0, TAU); ctx.strokeStyle = rgba(PEARL, 0.5 * (1 - wv) * fade); ctx.lineWidth = 3; ctx.stroke();
      ctx.beginPath(); ctx.arc(p.x, p.y, rr * 0.92, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - life)); ctx.strokeStyle = rgba(PEARL, 0.8); ctx.lineWidth = 3; ctx.stroke();
      if (Math.random() < (MOBILE ? 0.25 : 0.6)) { const a = Math.random() * TAU, d = Math.random() * r; P({ kind: 'mote', x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, vx: 0, vy: 0, vz: rnd(25, 50), life: 900, size: rnd(1.5, 3), col: PEARL }); }
    } else if (k === 'crab') {
      ctx.beginPath(); ctx.arc(p.x, p.y, rr, 0, TAU); ctx.fillStyle = rgba(TEAL, 0.08 * fade); ctx.fill();
      ctx.setLineDash([6, 8]); ctx.lineDashOffset = -t * 0.03; ctx.strokeStyle = rgba(TEAL, 0.6 * fade); ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]);
      for (let i = 0; i < 6; i++) { const a = i * TAU / 6 + t * 0.0006, q = rr * 0.7; ctx.save(); ctx.translate(p.x + Math.cos(a) * q, p.y + Math.sin(a) * q); ctx.rotate(a + Math.PI / 2); ctx.beginPath(); ctx.moveTo(-6 * s, 3 * s); ctx.lineTo(0, -3 * s); ctx.lineTo(6 * s, 3 * s); ctx.strokeStyle = rgba(PEARL, 0.6 * fade); ctx.lineWidth = 2; ctx.stroke(); ctx.restore(); }
    }
    ctx.restore();
  }
  // 弦音链接：灵汐 → 绑定目标 的潮汐丝带
  for (const u of state.u) {
    if (u.h !== 'lingxi' || !u.lk || u.dead) continue;
    const tg = state.u.find(o => o.id === u.lk[0]); if (!tg || tg.dead) continue;
    const a = R.ws(u.x, u.y), b = R.ws(tg.x, tg.y);
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    if (tg.id === u.id) { ctx.beginPath(); ctx.arc(a.x, a.y, u.r * s + 12 * s, 0, TAU); ctx.strokeStyle = rgba(TEAL, 0.6 + 0.3 * Math.sin(t * 0.01)); ctx.lineWidth = 2.5; ctx.setLineDash([8, 6]); ctx.lineDashOffset = -t * 0.03; ctx.stroke(); ctx.setLineDash([]); ctx.restore(); continue; }
    const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
    for (const [amp, col, lw, ph] of [[9, TEAL, 3, 0], [6, PEARL, 1.6, 2]]) {
      ctx.beginPath();
      for (let i = 0; i <= 24; i++) { const f = i / 24, w = Math.sin(f * Math.PI) * amp * s * Math.sin(f * 14 - t * 0.012 + ph); const x = a.x + dx * f + nx * w, y = a.y + dy * f + ny * w; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
      ctx.strokeStyle = rgba(col, 0.8); ctx.lineWidth = lw; ctx.stroke();
    }
    const f = (t * 0.0012) % 1; glow(ctx, a.x + dx * f, a.y + dy * f, 10 * s, PEARL, 0.9);
    ctx.restore();
  }
}

// —— 前摇预警 ——
export function drawTele3(R, u, me, t) {
  const c = u.c; if (!c || !HERO3.has(u.h) || c.k === 'basic' || c.s === 'basic') return false;
  const sk = SK(u.h, c.s); if (!sk) return false;
  const ctx = R.ctx, s = R.cam.s, p = R.ws(u.x, u.y), ang = Math.atan2(c.ay, c.ax), enemy = u.tm !== me.team;
  const k = sk.windup ? clamp01(c.t / sk.windup) : 1;
  if (c.p !== 'windup') return true;
  if (sk.kind === 'pounce') R.lineRect(p, ang, sk.dist * s, sk.width * s, enemy ? CRIM : ICE, k);
  else if (sk.kind === 'tideWave') R.lineRect(p, ang, sk.range * s, sk.width * s, enemy ? '#fb7185' : TEAL, k);
  else if (sk.aim === 'point') {
    const d = c.d || sk.range, q = R.ws(u.x + c.ax * d, u.y + c.ay * d), rr = (sk.radius || 60) * s, col = enemy ? '#fb7185' : (u.h === 'shuangya' ? CRIM : u.h === 'xinglv' ? GOLD : TEAL);
    ctx.beginPath(); ctx.arc(q.x, q.y, rr, 0, TAU); ctx.fillStyle = rgba(col, 0.08 + 0.14 * k); ctx.fill(); ctx.strokeStyle = rgba(col, 0.85); ctx.lineWidth = 2; ctx.stroke();
    ctx.beginPath(); ctx.arc(q.x, q.y, rr * k, 0, TAU); ctx.strokeStyle = rgba(col, 0.6); ctx.stroke();
    if (sk.kind === 'huntFinale') { ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(ang + Math.PI / 4); ctx.strokeStyle = rgba(CRIM, 0.4 + 0.5 * k); ctx.lineWidth = 4; for (const a of [0, Math.PI / 2]) { ctx.beginPath(); ctx.moveTo(-rr * Math.cos(a), -rr * Math.sin(a)); ctx.lineTo(rr * Math.cos(a), rr * Math.sin(a)); ctx.stroke(); } ctx.restore(); }
  }
  return true;
}

// —— 瞄准预览 ——
export function drawAim3(R, u, aim) {
  if (!HERO3.has(u.h) || aim.slot === 'sp') return false;
  if (aim.slot === 'basic' && u.h === 'shuangya') return false;
  const ctx = R.ctx, s = R.cam.s, p = R.ws(u.x, u.y), ang = Math.atan2(aim.dy, aim.dx);
  const base = u.h === 'shuangya' ? ICE : u.h === 'xinglv' ? GOLD : TEAL, col = aim.cancel ? '#94a3b8' : base;
  if (aim.slot === 'basic') { const b = HEROES[u.h].basic; R.lineRect(p, ang, b.range * s, b.width * s, col, 0); return true; }
  const sk = SK(u.h, aim.slot); if (!sk) return false;
  if (sk.kind === 'pounce') { R.lineRect(p, ang, sk.dist * s, sk.width * s, col, 0); const q = R.ws(u.x + aim.dx * sk.dist, u.y + aim.dy * sk.dist); ctx.beginPath(); ctx.arc(q.x, q.y, u.r * s, 0, TAU); ctx.strokeStyle = rgba(col, 0.9); ctx.lineWidth = 2; ctx.stroke(); return true; }
  if (sk.kind === 'tideWave') { R.lineRect(p, ang, sk.range * s, sk.width * s, col, 0); return true; }
  if (sk.aim === 'point') {
    const d = pointDist(sk, aim.dist), q = R.ws(u.x + aim.dx * d, u.y + aim.dy * d);
    ctx.beginPath(); ctx.arc(p.x, p.y, sk.range * s, 0, TAU); ctx.strokeStyle = rgba(col, 0.25); ctx.lineWidth = 1.5; ctx.setLineDash([6, 6]); ctx.stroke(); ctx.setLineDash([]);
    if (sk.kind === 'prism') {
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.strokeStyle = rgba(col, 0.7); ctx.lineWidth = 3; ctx.stroke();
      const n = sk.beams + (u.pa === 'refractResonance' ? 1 : 0), fan = sk.beamFan * Math.PI / 180;
      for (let i = 0; i < n; i++) { const a = ang + (n > 1 ? (i / (n - 1) - 0.5) * 2 * fan : 0); ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(q.x + Math.cos(a) * sk.beamLen * s, q.y + Math.sin(a) * sk.beamLen * s); ctx.strokeStyle = rgba(aim.cancel ? col : CYAN, 0.45); ctx.lineWidth = 2; ctx.setLineDash([8, 6]); ctx.stroke(); ctx.setLineDash([]); }
      poly(ctx, q.x, q.y, 14 * s, 4, Math.PI / 4); ctx.strokeStyle = rgba(col, 0.9); ctx.lineWidth = 2; ctx.stroke();
      return true;
    }
    const rr = (sk.radius || 60) * s;
    ctx.beginPath(); ctx.arc(q.x, q.y, rr, 0, TAU); ctx.fillStyle = rgba(col, 0.1); ctx.fill(); ctx.strokeStyle = rgba(col, 0.9); ctx.lineWidth = 2; ctx.stroke();
    if (sk.kind === 'supernova') { ctx.beginPath(); ctx.arc(q.x, q.y, sk.echoR * s, 0, TAU); ctx.strokeStyle = rgba(col, 0.35); ctx.setLineDash([4, 6]); ctx.stroke(); ctx.setLineDash([]); }
    return true;
  }
  return true;
}

// —— 英雄造型 ——
export function drawHero3(R, u, me, t, p, y, r, col, state) {
  const ctx = R.ctx, s = R.cam.s;
  const f = u.c && u.c.ax !== undefined ? Math.atan2(u.c.ay, u.c.ax) : u.f;
  const swing = u.c && u.c.k === 'basic' ? Math.sin(clamp01(u.c.t / 0.2) * Math.PI) : 0;
  ctx.save();
  if (u.h === 'shuangya') {
    ctx.translate(p.x, y); ctx.rotate(f);
    ctx.globalCompositeOperation = 'lighter'; glow(ctx, 0, 0, r * 1.7, u.hu >= 4 ? CRIM : ICE, 0.22); ctx.globalCompositeOperation = 'source-over';
    // 狼首楔形躯体
    ctx.beginPath(); ctx.moveTo(r * 1.25, 0); ctx.lineTo(r * 0.2, -r * 0.8); ctx.lineTo(-r * 0.15, -r * 1.15); ctx.lineTo(-r * 0.35, -r * 0.6); ctx.lineTo(-r * 0.95, -r * 0.45); ctx.lineTo(-r * 0.7, 0); ctx.lineTo(-r * 0.95, r * 0.45); ctx.lineTo(-r * 0.35, r * 0.6); ctx.lineTo(-r * 0.15, r * 1.15); ctx.lineTo(r * 0.2, r * 0.8); ctx.closePath();
    ctx.fillStyle = '#0c2a3f'; ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(r * 1.0, 0); ctx.lineTo(r * 0.1, -r * 0.45); ctx.lineTo(-r * 0.3, 0); ctx.lineTo(r * 0.1, r * 0.45); ctx.closePath(); ctx.fillStyle = rgba(ICE, 0.5); ctx.fill();
    for (const sg of [-1, 1]) { ctx.beginPath(); ctx.arc(r * 0.45, sg * r * 0.22, 2.6 * Math.max(0.8, s), 0, TAU); ctx.fillStyle = CRIM; ctx.fill(); }
    // 双爪
    for (const sg of [-1, 1]) { ctx.save(); ctx.translate(r * 0.3, sg * r * 0.9); ctx.rotate(sg * (0.4 - swing * 0.9)); ctx.strokeStyle = swing > 0 ? ICE2 : ICE; ctx.lineWidth = 2; for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.moveTo(0, i * 3 * s); ctx.quadraticCurveTo(r * 0.5, i * 3 * s - sg * 3 * s, r * (0.85 + swing * 0.4), i * 4 * s - sg * 6 * s); ctx.stroke(); } ctx.restore(); }
    ctx.restore();
    if (u.id === me.unitId) { ctx.beginPath(); ctx.arc(p.x, y, r * 0.25, 0, TAU); ctx.fillStyle = rgba(ICE2, 0.6); ctx.fill(); }
    const n = u.hu || 0, mx = HEROES.shuangya.trait.maxHunt;
    for (let i = 0; i < mx; i++) { const xx = p.x + (i - (mx - 1) / 2) * 9 * s, yy = p.y + r + 9 * s; ctx.beginPath(); ctx.moveTo(xx, yy - 4 * s); ctx.lineTo(xx + 3 * s, yy + 3 * s); ctx.lineTo(xx - 3 * s, yy + 3 * s); ctx.closePath(); ctx.fillStyle = i < n ? CRIM : 'rgba(100,116,139,0.5)'; ctx.fill(); }
    if (u.ms > 0 && Math.random() < (MOBILE ? 0.15 : 0.35)) P({ kind: 'mote', x: u.x + rnd(-r, r) * 0.5, y: u.y + rnd(-r, r) * 0.5, vx: 0, vy: 0, vz: rnd(10, 25), life: 450, size: rnd(1.5, 2.5), col: ICE });
    return;
  }
  if (u.h === 'xinglv') {
    ctx.translate(p.x, y);
    ctx.globalCompositeOperation = 'lighter'; glow(ctx, 0, 0, r * 1.8, CYAN, 0.2); ctx.globalCompositeOperation = 'source-over';
    poly(ctx, 0, 0, r, 6, t * 0.001); ctx.fillStyle = '#0b2530'; ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 2.5; ctx.stroke();
    star(ctx, 0, 0, r * 0.75, r * 0.32, 3, -t * 0.0016); ctx.fillStyle = rgba(GOLD, 0.85); ctx.fill();
    star(ctx, 0, 0, r * 0.75, r * 0.32, 3, -t * 0.0016 + Math.PI / 3); ctx.strokeStyle = rgba(CYAN, 0.9); ctx.lineWidth = 1.5; ctx.stroke();
    ctx.beginPath(); ctx.arc(Math.cos(f) * r * 0.55, Math.sin(f) * r * 0.55, 3.5 * Math.max(0.8, s), 0, TAU); ctx.fillStyle = STAR; ctx.fill();
    // 环绕的小棱晶
    const np = state && state.z ? state.z.filter(z => z[1] === 'prism' && state.u.some(o => o.id === u.id && o.tm === z[2])).length : 0;
    for (let i = 0; i < 3; i++) { const a = t * 0.0025 + i * TAU / 3, d = r + 9 * s; ctx.save(); ctx.translate(Math.cos(a) * d, Math.sin(a) * d * 0.7); ctx.rotate(a); poly(ctx, 0, 0, 4.5 * Math.max(0.8, s), 4, 0); ctx.fillStyle = i < 3 - Math.min(2, np) ? GOLD : 'rgba(100,116,139,0.6)'; ctx.fill(); ctx.restore(); }
    ctx.restore();
    if (u.id === me.unitId) { ctx.beginPath(); ctx.arc(p.x, y, r * 0.2, 0, TAU); ctx.fillStyle = rgba(STAR, 0.7); ctx.fill(); }
    return;
  }
  // —— 灵汐 ——
  ctx.translate(p.x, y);
  ctx.globalCompositeOperation = 'lighter'; glow(ctx, 0, 0, r * 1.8, u.sg ? AQUA : TEAL, u.sg ? 0.35 : 0.2); ctx.globalCompositeOperation = 'source-over';
  ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fillStyle = '#0b2b2a'; ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 2.5; ctx.stroke();
  for (let i = 0; i < 2; i++) { const k = ((t * 0.0009) + i * 0.5) % 1; ctx.beginPath(); ctx.arc(0, 0, r * (0.3 + 0.6 * k), 0, TAU); ctx.strokeStyle = rgba(PEARL, 0.55 * (1 - k)); ctx.lineWidth = 1.5; ctx.stroke(); }
  ctx.rotate(f);
  ctx.beginPath(); ctx.arc(r * 0.1, 0, r * 0.62, -1.2, 1.2); ctx.arc(r * 0.35, 0, r * 0.45, 1.1, -1.1, true); ctx.closePath(); ctx.fillStyle = rgba(PEARL, 0.85); ctx.fill();
  for (const sg of [-1, 1]) { ctx.beginPath(); ctx.moveTo(-r * 0.6, sg * r * 0.5); ctx.quadraticCurveTo(-r * 1.3, sg * r * (0.9 + 0.2 * Math.sin(t * 0.008)), -r * 1.7, sg * r * 0.4); ctx.strokeStyle = rgba(TEAL, 0.75); ctx.lineWidth = 2; ctx.stroke(); }
  ctx.restore();
  if (u.id === me.unitId) { ctx.beginPath(); ctx.arc(p.x, y, r * 0.2, 0, TAU); ctx.fillStyle = rgba('#0f172a', 0.6); ctx.fill(); }
}

// —— 投射物 ——
export function drawProj3(R, pr, t) {
  if (pr.k !== 'star' && pr.k !== 'orb' && pr.k !== 'tide') return false;
  const ctx = R.ctx, s = R.cam.s, p = R.ws(pr.x, pr.y), a = Math.atan2(pr.dy, pr.dx);
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  if (pr.k === 'star') {
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - pr.dx * 60 * s, p.y - pr.dy * 60 * s); ctx.strokeStyle = rgba(GOLD, 0.5); ctx.lineWidth = 4 * s; ctx.stroke();
    glow(ctx, p.x, p.y, 18 * s, GOLD, 0.7);
    star(ctx, p.x, p.y, 10 * s, 3.5 * s, 4, t * 0.012); ctx.fillStyle = STAR; ctx.fill();
  } else if (pr.k === 'orb') {
    glow(ctx, p.x, p.y, 20 * s, TEAL, 0.6);
    ctx.beginPath(); ctx.arc(p.x, p.y, 8 * s, 0, TAU); ctx.fillStyle = rgba(PEARL, 0.9); ctx.fill();
    ctx.beginPath(); ctx.arc(p.x, p.y, (11 + 2 * Math.sin(t * 0.02)) * s, 0, TAU); ctx.strokeStyle = rgba(AQUA, 0.8); ctx.lineWidth = 1.5; ctx.stroke();
    for (let i = 1; i <= 3; i++) { ctx.beginPath(); ctx.arc(p.x - pr.dx * i * 14 * s, p.y - pr.dy * i * 14 * s, (6 - i * 1.4) * s, 0, TAU); ctx.fillStyle = rgba(TEAL, 0.5 - i * 0.12); ctx.fill(); }
  } else {
    const hw = pr.w / 2 * s; ctx.translate(p.x, p.y); ctx.rotate(a);
    for (let i = 0; i < 3; i++) { const o = -i * 16 * s; ctx.beginPath(); ctx.moveTo(o - 10 * s, -hw); ctx.quadraticCurveTo(o + 22 * s, 0, o - 10 * s, hw); ctx.strokeStyle = rgba(i ? TEAL : PEARL, 0.9 - i * 0.25); ctx.lineWidth = (5 - i) * Math.max(0.8, s); ctx.stroke(); }
    ctx.globalCompositeOperation = 'source-over';
    ctx.beginPath(); ctx.moveTo(-30 * s, -hw); ctx.quadraticCurveTo(14 * s, 0, -30 * s, hw); ctx.lineTo(-40 * s, hw * 0.6); ctx.quadraticCurveTo(-4 * s, 0, -40 * s, -hw * 0.6); ctx.closePath(); ctx.fillStyle = rgba(TEAL, 0.25); ctx.fill();
  }
  ctx.restore();
  return true;
}

// —— 一次性特效 + 粒子 ——
export function drawFx3(R, t) {
  const ctx = R.ctx, s = R.cam.s, now = performance.now();
  const dt = Math.min(0.05, Math.max(0, (now - (lastT || now)) / 1000)); lastT = now;
  for (let i = fxs.length - 1; i >= 0; i--) {
    const f = fxs[i], age = now - f.t0; if (age < 0) continue;
    const k = age / f.dur; if (k >= 1) { fxs.splice(i, 1); continue; }
    const p = f.x !== undefined ? R.ws(f.x, f.y) : null;
    ctx.save();
    switch (f.type) {
      case 'shock': { const rr = (f.r0 + (f.r1 - f.r0) * easeOut(k)) * s; ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1, rr), 0, TAU); ctx.strokeStyle = rgba(f.col, (1 - k) * 0.9); ctx.lineWidth = (f.lw || 4) * (1 - k * 0.6) * Math.max(0.7, s); ctx.stroke(); if (f.fill) { ctx.fillStyle = rgba(f.col, (1 - k) * f.fill); ctx.fill(); } break; }
      case 'flash': { ctx.globalCompositeOperation = 'lighter'; glow(ctx, p.x, p.y, f.r * s, f.col, (1 - k) * 0.9); break; }
      case 'beam': { const a = R.ws(f.x0, f.y0), b = R.ws(f.x1, f.y1); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.strokeStyle = rgba(f.col, 0.5 * (1 - k)); ctx.lineWidth = (f.w || 12) * s * (1 - k * 0.5); ctx.stroke(); ctx.strokeStyle = rgba(STAR, 0.95 * (1 - k)); ctx.lineWidth = (f.w || 12) * 0.3 * s; ctx.stroke(); break; }
      case 'cross': { ctx.globalCompositeOperation = 'lighter'; ctx.translate(p.x, p.y); ctx.rotate(f.a + Math.PI / 4); const L = f.r * s * Math.min(1, k * 4), w = 14 * s * (1 - k); ctx.lineCap = 'round';
        for (const a of [0, Math.PI / 2]) { ctx.beginPath(); ctx.moveTo(-L * Math.cos(a), -L * Math.sin(a)); ctx.lineTo(L * Math.cos(a), L * Math.sin(a)); ctx.strokeStyle = rgba(CRIM, 0.7 * (1 - k)); ctx.lineWidth = w + 6 * s; ctx.stroke(); ctx.strokeStyle = rgba(ICE2, 0.95 * (1 - k)); ctx.lineWidth = Math.max(1, w * 0.35); ctx.stroke(); } break; }
      case 'claw': { ctx.translate(p.x, p.y); ctx.rotate(f.a); ctx.strokeStyle = rgba(CRIM, 1 - k); ctx.lineWidth = 2.5; for (let j = -1; j <= 1; j++) { ctx.beginPath(); ctx.moveTo(-14 * s, j * 7 * s - 8 * s); ctx.lineTo(14 * s, j * 7 * s + 8 * s); ctx.stroke(); } break; }
      case 'ghost': { ctx.translate(p.x, p.y); ctx.rotate(f.a); const r = f.r * s, a = (1 - k) * 0.5; ctx.beginPath(); ctx.moveTo(r * 1.25, 0); ctx.lineTo(-r * 0.15, -r * 1.1); ctx.lineTo(-r * 0.7, 0); ctx.lineTo(-r * 0.15, r * 1.1); ctx.closePath(); ctx.fillStyle = rgba(ICE, a * 0.5); ctx.fill(); ctx.strokeStyle = rgba(ICE2, a); ctx.lineWidth = 1.5; ctx.stroke(); break; }
      case 'text': { const yy = p.y - 40 * s - k * 30; ctx.font = '800 ' + (f.size || 15) + 'px system-ui'; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(2,6,23,' + (1 - k) + ')'; ctx.strokeText(f.txt, p.x, yy); ctx.fillStyle = rgba(f.col, 1 - k); ctx.fillText(f.txt, p.x, yy); break; }
      case 'bubble': { const rr = f.r * s * (0.8 + 0.2 * easeOut(k)); ctx.beginPath(); ctx.arc(p.x, p.y, rr, 0, TAU); ctx.fillStyle = rgba(f.col, 0.16 * (1 - k)); ctx.fill(); ctx.strokeStyle = rgba(PEARL, 0.85 * (1 - k)); ctx.lineWidth = 2; ctx.stroke(); break; }
    }
    ctx.restore();
  }
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = parts.length - 1; i >= 0; i--) {
    const q = parts[i], age = now - q.t0, k = age / q.life;
    if (k >= 1) { parts.splice(i, 1); continue; }
    if (q.kind === 'inward') { const e = 1 - dt * 4; q.x = q.cx + (q.x - q.cx) * e; q.y = q.cy + (q.y - q.cy) * e; }
    else { q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 0.92; q.vy *= 0.92; q.z += (q.vz || 0) * dt; }
    const p = R.ws(q.x, q.y), sz = q.size * Math.max(0.7, s) * (1 - k * 0.6);
    ctx.fillStyle = rgba(q.col, (1 - k) * 0.95);
    if (q.kind === 'star') { star(ctx, p.x, p.y - q.z * s, sz * 1.6, sz * 0.6, 4, k * 3); ctx.fill(); }
    else { ctx.beginPath(); ctx.arc(p.x, p.y - q.z * s, sz, 0, TAU); ctx.fill(); }
  }
  ctx.restore();
}

// —— 事件 → 特效/音效 ——
export function onEvent3(R, e, v, s, audio) {
  const pos = id => v.u.find(u => u.id === id);
  const mine = id => { const u = pos(id); return !!u && u.s === s.mySlot; };
  const near = (x, y) => { const me = v.u.find(u => u.s === s.mySlot); return !me || Math.hypot(me.x - x, me.y - y) < 1300; };
  switch (e.e) {
    case 'pounce': { const u = pos(e.u), a = Math.atan2(e.ay, e.ax), d = SK('shuangya', 's1').dist;
      for (let i = 0; i < 6; i++) { const f = (i + 0.5) / 6; F({ type: 'ghost', x: e.x + e.ax * d * f, y: e.y + e.ay * d * f, a, r: u ? u.r : 21, dur: 380 }, i * 30); }
      F({ type: 'beam', x0: e.x, y0: e.y, x1: e.x + e.ax * d, y1: e.y + e.ay * d, col: ICE, w: 10, dur: 260 }); audio.sfx('s3pounce', 0, mine(e.u)); break; }
    case 'refund': { const u = pos(e.u); if (u && u.h === 'shuangya') { F({ type: 'shock', x: u.x, y: u.y, r0: 20, r1: 60, col: ICE, dur: 300 }); audio.sfx('s3refund', 0, mine(e.u)); } break; }
    case 'preyHit': F({ type: 'claw', x: e.x, y: e.y, a: rnd(0, TAU), dur: 380 }); burst(e.x, e.y, 6, CRIM, 140, 400, 2.5); break;
    case 'bloodMoon': { const u = pos(e.u); if (u) { F({ type: 'shock', x: u.x, y: u.y, r0: 30, r1: 250, col: CRIM, dur: 450, lw: 6 }); burst(u.x, u.y, 14, ICE, 220, 500, 2.5); } audio.sfx('s3moon', 0, mine(e.u)); break; }
    case 'moonTick': { const u = pos(e.u); if (u && Math.random() < 0.5) burst(u.x, u.y, 4, CRIM, 200, 300, 2); break; }
    case 'finale': F({ type: 'cross', x: e.x, y: e.y, r: e.r * 1.3, a: e.a, dur: 520 }); F({ type: 'shock', x: e.x, y: e.y, r0: 20, r1: e.r * 1.2, col: CRIM, dur: 420, lw: 6, fill: 0.15 }); burst(e.x, e.y, 22, ICE2, 320, 600, 3, 'star'); if (near(e.x, e.y)) R.shake = Math.max(R.shake || 0, 7); audio.sfx('s3finale', 0, mine(e.u)); break;
    case 'hunt': { const u = pos(e.u); if (u) F({ type: 'text', x: u.x, y: u.y, txt: '狩猎印记 ×' + e.n, col: '#fca5a5', dur: 1100 }); audio.sfx('s3hunt', 0, mine(e.u)); break; }
    case 'starBolt': if (mine(e.u)) audio.sfx('s3star', 0, true); break;
    case 'starHit': burst(e.x, e.y, 6, GOLD, 150, 450, 2.5, 'star'); F({ type: 'shock', x: e.x, y: e.y, r0: 6, r1: 38, col: GOLD, dur: 300, lw: 2 }); break;
    case 'prism': {
      F({ type: 'beam', x0: e.x0, y0: e.y0, x1: e.x, y1: e.y, col: CYAN, w: 16, dur: 380 });
      const n = e.bs ? e.bs.length : 0;
      for (const a of (e.bs || [])) F({ type: 'beam', x0: e.x, y0: e.y, x1: e.x + Math.cos(a) * e.bl, y1: e.y + Math.sin(a) * e.bl, col: GOLD, w: 10, dur: 360 }, 70);
      for (const nt of (e.nets || [])) F({ type: 'beam', x0: e.x, y0: e.y, x1: nt[0], y1: nt[1], col: PRISM, w: 6, dur: 420 }, 120);
      F({ type: 'flash', x: e.x, y: e.y, r: 70 + n * 8, col: PRISM, dur: 300 });
      audio.sfx('s3prism', 0, mine(e.u)); break; }
    case 'starLock': audio.sfx('s3lockWarn', 0, mine(e.u)); break;
    case 'lockSnap': F({ type: 'shock', x: e.x, y: e.y, r0: e.r, r1: 10, col: e.amp ? GOLD : CYAN, dur: 300, lw: 5 }); burst(e.x, e.y, e.amp ? 18 : 10, GOLD, 200, 500, 2.5, 'star'); audio.sfx('s3lock', 0, mine(e.u)); break;
    case 'novaCast': audio.sfx('s3novaCast', 0, mine(e.u)); break;
    case 'novaBoom': {
      F({ type: 'flash', x: e.x, y: e.y, r: e.r * 1.2, col: '#fef3c7', dur: 420 }); F({ type: 'shock', x: e.x, y: e.y, r0: 20, r1: e.r * 1.1, col: GOLD, dur: 520, lw: 8, fill: 0.12 }); F({ type: 'shock', x: e.x, y: e.y, r0: 10, r1: e.r * 0.8, col: CYAN, dur: 600, lw: 4 }, 80);
      burst(e.x, e.y, 30, GOLD, 380, 800, 3.5, 'star');
      (e.echoes || []).forEach((q, i) => { F({ type: 'beam', x0: e.x, y0: e.y, x1: q[0], y1: q[1], col: PRISM, w: 8, dur: 300 }, 200 + i * 120); F({ type: 'shock', x: q[0], y: q[1], r0: 10, r1: e.er, col: PRISM, dur: 450, lw: 6, fill: 0.15 }, 220 + i * 120); });
      if (near(e.x, e.y)) R.shake = Math.max(R.shake || 0, 9); audio.sfx('s3nova', 0, true); break; }
    case 'tideOrb': if (mine(e.u)) audio.sfx('s3orb', 0, true); break;
    case 'orbHit': F({ type: 'shock', x: e.x, y: e.y, r0: 6, r1: 40, col: TEAL, dur: 320, lw: 3 }); burst(e.x, e.y, 5, PEARL, 120, 400, 2.2); break;
    case 'orbHeal': { const u = pos(e.t); if (u) { F({ type: 'shock', x: u.x, y: u.y, r0: 40, r1: 12, col: '#4ade80', dur: 380, lw: 3 }); burst(u.x, u.y, 5, '#86efac', 60, 600, 2.2, 'mote'); } break; }
    case 'tideWave': audio.sfx('s3tide', 0, mine(e.u)); break;
    case 'tideAlly': { const u = pos(e.u); if (u) F({ type: 'bubble', x: u.x, y: u.y, r: u.r + 14, col: TEAL, dur: 700 }); break; }
    case 'link': { const u = pos(e.u), tg = pos(e.t); if (tg) F({ type: 'shock', x: tg.x, y: tg.y, r0: 10, r1: 70, col: TEAL, dur: 450, lw: 4 }); if (u && tg && u !== tg) F({ type: 'beam', x0: u.x, y0: u.y, x1: tg.x, y1: tg.y, col: PEARL, w: 8, dur: 300 }); audio.sfx('s3link', 0, mine(e.u)); break; }
    case 'echo': F({ type: 'shock', x: e.x, y: e.y, r0: 20, r1: SK('lingxi', 's2').echoR, col: AQUA, dur: 420, lw: 5, fill: 0.1 }); audio.sfx('s3echo', 0, mine(e.u)); break;
    case 'sanctum': F({ type: 'shock', x: e.x, y: e.y, r0: 10, r1: SK('lingxi', 's3').radius, col: PEARL, dur: 500, lw: 5 }); audio.sfx('s3sanct', 0, true); break;
    case 'sanctBurst': F({ type: 'flash', x: e.x, y: e.y, r: e.r, col: PEARL, dur: 400 }); F({ type: 'shock', x: e.x, y: e.y, r0: 20, r1: e.r * 1.25, col: TEAL, dur: 520, lw: 8, fill: 0.12 }); burst(e.x, e.y, 24, PEARL, 300, 700, 3); if (near(e.x, e.y)) R.shake = Math.max(R.shake || 0, 5); audio.sfx('s3burst', 0, true); break;
    case 'buffGet': { const u = pos(e.u); if (u) { const red = e.b === 'redBuff'; F({ type: 'text', x: u.x, y: u.y, txt: red ? '猩红灼烧' : '秘法共鸣', col: red ? '#fca5a5' : '#93c5fd', size: 16, dur: 1400 }); F({ type: 'shock', x: u.x, y: u.y, r0: 20, r1: 110, col: red ? CRIM : '#3b82f6', dur: 500, lw: 5 }); audio.sfx('s3buff', 0, mine(e.u)); } break; }
    case 'crabZone': F({ type: 'shock', x: e.x, y: e.y, r0: 20, r1: e.r || 220, col: TEAL, dur: 600, lw: 5 }); break;
  }
}

export const SFX3 = {
  s_s3pounce() { this.noise({ type: 'bandpass', f: 900, f2: 4200, q: 2, dur: 0.16, vol: 0.2 }); this.tone({ f: 660, f2: 180, dur: 0.15, vol: 0.06, type: 'sawtooth', lp: 2400 }); },
  s_s3refund() { this.bell(990, [1, 1.5], 0.18, 0.04, 0, 'triangle'); },
  s_s3moon() { this.noise({ type: 'bandpass', f: 1400, f2: 500, q: 1.5, dur: 0.4, vol: 0.16 }); this.tone({ f: 220, f2: 330, dur: 0.3, vol: 0.06, type: 'sawtooth', lp: 1200 }); },
  s_s3finale() { this.noise({ type: 'highpass', f: 2500, dur: 0.12, vol: 0.2 }); this.tone({ f: 520, f2: 90, dur: 0.3, vol: 0.12, type: 'sawtooth', lp: 1600 }); this.thump(0.5, 110, 40, 0.3, 0.05); },
  s_s3hunt() { this.bell(440, [1, 1.5, 2], 0.4, 0.05, 0, 'triangle'); },
  s_s3star() { this.tone({ f: 1400, f2: 900, dur: 0.1, vol: 0.04, type: 'triangle' }); },
  s_s3prism() { this.tone({ f: 1800, f2: 600, dur: 0.25, vol: 0.06, type: 'sawtooth', lp: 3000 }); this.bell(880, [1, 1.26, 1.5], 0.35, 0.05, 0.05, 'sine'); },
  s_s3lockWarn() { this.tone({ f: 600, f2: 900, dur: 0.5, vol: 0.04, type: 'triangle' }); },
  s_s3lock() { this.bell(660, [1, 1.33, 2], 0.3, 0.06, 0, 'triangle'); this.noise({ type: 'bandpass', f: 3000, dur: 0.08, vol: 0.1 }); },
  s_s3novaCast() { this.tone({ f: 120, f2: 520, dur: 1.1, vol: 0.06, type: 'sine', det: 12 }); },
  s_s3nova() { this.thump(0.8, 140, 30, 0.7, 0); this.noise({ type: 'lowpass', f: 2000, f2: 150, dur: 0.7, vol: 0.35 }); this.bell(330, [1, 1.5, 2.5], 0.7, 0.07, 0.02); },
  s_s3orb() { this.tone({ f: 700, f2: 1000, dur: 0.1, vol: 0.04, type: 'sine' }); },
  s_s3tide() { this.noise({ type: 'lowpass', f: 1200, f2: 400, dur: 0.45, vol: 0.18 }); this.tone({ f: 300, f2: 500, dur: 0.3, vol: 0.05, type: 'sine' }); },
  s_s3link() { this.bell(523, [1, 1.5, 2], 0.5, 0.05, 0, 'sine'); this.bell(784, [1, 1.5], 0.4, 0.04, 0.08, 'sine'); },
  s_s3echo() { this.tone({ f: 420, f2: 260, dur: 0.18, vol: 0.07, type: 'triangle' }); },
  s_s3sanct() { this.bell(392, [1, 1.25, 1.5, 2], 0.9, 0.05, 0, 'sine'); },
  s_s3burst() { this.thump(0.5, 160, 60, 0.4, 0); this.noise({ type: 'lowpass', f: 1600, f2: 300, dur: 0.5, vol: 0.22 }); this.bell(587, [1, 1.5, 2], 0.5, 0.05, 0.03); },
  s_s3buff() { this.bell(494, [1, 1.26, 1.5], 0.6, 0.05, 0, 'triangle'); },
};
