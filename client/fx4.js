// v1.13 时砂（黄铜时计）/ 折纸（宣纸朱砂）/ 傀匠（赛博故障霓虹）：区域、预警、造型、投射物、事件特效（纯 Canvas 几何）
import { HEROES } from '../shared/config/heroes/index.js';
import { pointDist } from './fx2.js';

const TAU = Math.PI * 2;
const MOBILE = (typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches) || (typeof innerWidth !== 'undefined' && innerWidth < 1000);
const MAXP = MOBILE ? 200 : 520;
const Q = n => Math.max(1, Math.round(n * (MOBILE ? 0.5 : 1)));
const BRASS = '#f59e0b', AMBER = '#fde68a', COPPER = '#78350f', COPPER2 = '#451a03';
const PAPER = '#f8fafc', CINN = '#ef4444', CINN2 = '#b91c1c', INK = '#1e293b';
const NEON = '#22d3ee', ACID = '#a3e635', CARBON = '#090d16';
const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + Math.max(0, Math.min(1, a)).toFixed(3) + ')'; };
const SK = (h, slot) => HEROES[h].skills.find(s => s.slot === slot);
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp01 = v => Math.max(0, Math.min(1, v));
const easeOut = k => 1 - (1 - k) * (1 - k);
export const HERO4 = new Set(['shisha', 'zhezhi', 'kuijiang']);
const HCOL = { shisha: BRASS, zhezhi: CINN, kuijiang: NEON };

const fxs = [], parts = [];
let lastT = 0;
const F = (f, delay = 0) => { f.t0 = performance.now() + delay; fxs.push(f); if (fxs.length > 140) fxs.shift(); };
const P = p => { if (parts.length >= MAXP) parts.shift(); p.t0 = performance.now(); p.z = p.z || 0; parts.push(p); };
function burst(x, y, n, col, spd = 160, life = 600, size = 3, kind = 'spark') {
  for (let i = 0; i < Q(n); i++) { const a = Math.random() * TAU, v = rnd(spd * 0.3, spd); P({ kind, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: rnd(20, 90), life: rnd(life * 0.6, life), size: rnd(size * 0.6, size), col }); }
}
function poly(ctx, x, y, r, n, rot) { ctx.beginPath(); for (let i = 0; i <= n; i++) { const a = rot + i * TAU / n; i ? ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r) : ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } ctx.closePath(); }
function glow(ctx, x, y, r, col, a) { const g = ctx.createRadialGradient(x, y, 0, x, y, Math.max(1, r)); g.addColorStop(0, rgba(col, a)); g.addColorStop(1, rgba(col, 0)); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, Math.max(1, r), 0, TAU); ctx.fill(); }
/** 表盘：外圈 + 刻度 */
function dial(ctx, x, y, r, col, a, ticks = 12, rot = 0, lw = 2) {
  ctx.beginPath(); ctx.arc(x, y, Math.max(1, r), 0, TAU); ctx.strokeStyle = rgba(col, a); ctx.lineWidth = lw; ctx.stroke();
  ctx.beginPath();
  for (let i = 0; i < ticks; i++) { const an = rot + i * TAU / ticks, l = i % 3 === 0 ? 0.2 : 0.11; ctx.moveTo(x + Math.cos(an) * r * (1 - l), y + Math.sin(an) * r * (1 - l)); ctx.lineTo(x + Math.cos(an) * r * 0.97, y + Math.sin(an) * r * 0.97); }
  ctx.strokeStyle = rgba(col, a * 0.9); ctx.lineWidth = Math.max(1, lw * 0.7); ctx.stroke();
}
function gear(ctx, x, y, r, teeth, rot) {
  ctx.beginPath();
  for (let i = 0; i < teeth * 2; i++) { const a = rot + i * Math.PI / teeth, rr = i % 2 ? r : r * 0.8; i ? ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr) : ctx.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  ctx.closePath();
}
function crane(ctx, x, y, a, q, body, wing, flap) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(a);
  const wf = 0.55 + 0.45 * Math.sin(flap);
  ctx.beginPath(); ctx.moveTo(q * 1.3, 0); ctx.lineTo(q * 0.2, -q * 0.35); ctx.lineTo(-q * 0.9 * wf, -q * 1.25 * wf); ctx.lineTo(-q * 0.35, -q * 0.2); ctx.lineTo(-q * 1.1, 0); ctx.lineTo(-q * 0.35, q * 0.2); ctx.lineTo(-q * 0.9 * wf, q * 1.25 * wf); ctx.lineTo(q * 0.2, q * 0.35); ctx.closePath();
  ctx.fillStyle = body; ctx.fill(); ctx.strokeStyle = wing; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(q * 1.3, 0); ctx.lineTo(-q * 1.1, 0); ctx.strokeStyle = rgba(wing, 0.7); ctx.lineWidth = 1; ctx.stroke();
  ctx.restore();
}
const z4map = state => { const m = new Map(); if (state && state.z4) for (const z of state.z4) m.set(z[0], z); return m; };

// —— 区域 ——
export function drawZones4(R, state, me, t) {
  if (!state.z) return;
  const ctx = R.ctx, s = R.cam.s, Z4 = z4map(state);
  for (const [id, k, team, x, y, r, zt, dur] of state.z) {
    if (k !== 'stasis' && k !== 'screen' && k !== 'trip' && k !== 'puppet' && k !== 'overload') continue;
    const p = R.ws(x, y), rr = r * s, enemy = team !== me.team, ex = Z4.get(id) || [id];
    const fade = Math.min(1, (dur - zt) / 0.3, zt / 0.1 + 0.2);
    ctx.save();
    if (k === 'stasis') {
      const sk = SK('shisha', 's3'), warn = zt < sk.warn, prog = warn ? zt / sk.warn : (zt - sk.warn) / sk.dur;
      ctx.beginPath(); ctx.arc(p.x, p.y, rr, 0, TAU); ctx.fillStyle = rgba(warn ? COPPER : enemy ? '#7f1d1d' : COPPER2, warn ? 0.12 : 0.28); ctx.fill();
      dial(ctx, p.x, p.y, rr, warn ? AMBER : BRASS, 0.9 * fade, 24, 0, warn ? 2 : 3);
      dial(ctx, p.x, p.y, rr * 0.86, AMBER, 0.35 * fade, 12, 0, 1);
      // 指针：预警期快速扫过；生效后从 12 点走向归零
      const ha = -Math.PI / 2 + (warn ? prog * TAU * 2 : prog * TAU);
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + Math.cos(ha) * rr * 0.8, p.y + Math.sin(ha) * rr * 0.8); ctx.strokeStyle = rgba(AMBER, 0.95); ctx.lineWidth = 3; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + Math.cos(ha * 0.3) * rr * 0.5, p.y + Math.sin(ha * 0.3) * rr * 0.5); ctx.strokeStyle = rgba(BRASS, 0.8); ctx.lineWidth = 4.5; ctx.stroke();
      if (!warn) {   // 凝滞：缓慢反向旋转的齿轮纹
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(-t * 0.0003); gear(ctx, 0, 0, rr * 0.62, 16, 0); ctx.strokeStyle = rgba(BRASS, 0.28); ctx.lineWidth = 1.5; ctx.stroke(); ctx.restore();
        for (let i = 0; i < 12; i++) { const a = i * TAU / 12; ctx.beginPath(); ctx.moveTo(p.x + Math.cos(a) * rr * 0.2, p.y + Math.sin(a) * rr * 0.2); ctx.lineTo(p.x + Math.cos(a) * rr * 0.26, p.y + Math.sin(a) * rr * 0.26); ctx.strokeStyle = rgba(AMBER, 0.4); ctx.stroke(); }
      } else {
        ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1, rr * prog), 0, TAU); ctx.strokeStyle = rgba(AMBER, 0.5); ctx.lineWidth = 2; ctx.setLineDash([10, 8]); ctx.stroke(); ctx.setLineDash([]);
      }
      ctx.beginPath(); ctx.arc(p.x, p.y, 5 * s, 0, TAU); ctx.fillStyle = AMBER; ctx.fill();
    } else if (k === 'screen') {
      const sk = SK('zhezhi', 's1'), ang = ex[1] || 0, px = -Math.sin(ang), py = Math.cos(ang), hl = sk.len / 2 * s, th = sk.thick / 2 * s;
      const a = { x: p.x - px * hl, y: p.y - py * hl }, b = { x: p.x + px * hl, y: p.y + py * hl };
      const nx = Math.cos(ang) * th, ny = Math.sin(ang) * th;
      // 折纸屏风：沿长度的锯齿折痕
      const folds = 8;
      ctx.beginPath();
      for (let i = 0; i <= folds; i++) { const f = i / folds, q = i % 2 ? 1 : -1; const X = a.x + (b.x - a.x) * f + nx * q, Y = a.y + (b.y - a.y) * f + ny * q; i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
      for (let i = folds; i >= 0; i--) { const f = i / folds, q = i % 2 ? 1 : -1; ctx.lineTo(a.x + (b.x - a.x) * f + nx * q * 0.2 - nx * 0.0, a.y + (b.y - a.y) * f + ny * q * 0.2); }
      ctx.closePath(); ctx.fillStyle = rgba(enemy ? '#fecaca' : PAPER, 0.55 * fade); ctx.fill();
      ctx.beginPath();
      for (let i = 0; i <= folds; i++) { const f = i / folds, q = i % 2 ? 1 : -1; const X = a.x + (b.x - a.x) * f + nx * q, Y = a.y + (b.y - a.y) * f + ny * q; i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
      ctx.strokeStyle = rgba(CINN, 0.95 * fade); ctx.lineWidth = 3; ctx.lineJoin = 'round'; ctx.stroke();
      ctx.beginPath(); for (let i = 1; i < folds; i++) { const f = i / folds, q = i % 2 ? 1 : -1; ctx.moveTo(a.x + (b.x - a.x) * f + nx * q, a.y + (b.y - a.y) * f + ny * q); ctx.lineTo(a.x + (b.x - a.x) * f - nx * q, a.y + (b.y - a.y) * f - ny * q); }
      ctx.strokeStyle = rgba(INK, 0.35 * fade); ctx.lineWidth = 1; ctx.stroke();
      // 两端朱红立柱 + 印章
      for (const e of [a, b]) { ctx.beginPath(); ctx.arc(e.x, e.y, 6 * s, 0, TAU); ctx.fillStyle = rgba(CINN2, 0.9 * fade); ctx.fill(); }
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(ang); ctx.strokeStyle = rgba(CINN, 0.8 * fade); ctx.lineWidth = 1.5; ctx.strokeRect(-7 * s, -7 * s, 14 * s, 14 * s); ctx.restore();
      // 剩余时间
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(a.x + (b.x - a.x) * (1 - zt / dur), a.y + (b.y - a.y) * (1 - zt / dur)); ctx.strokeStyle = rgba(CINN2, 0.5 * fade); ctx.lineWidth = 1.5; ctx.stroke();
    } else if (k === 'trip') {
      const q = R.ws(ex[1] ?? x, ex[2] ?? y), warn = !!ex[3];
      ctx.lineCap = 'round';
      if (warn) {
        ctx.setLineDash([10, 8]); ctx.lineDashOffset = -t * 0.05; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.strokeStyle = rgba(ACID, 0.8); ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]);
      } else {
        ctx.globalCompositeOperation = 'lighter';
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.strokeStyle = rgba(NEON, 0.35); ctx.lineWidth = 16 * s; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.strokeStyle = rgba(NEON, 0.95); ctx.lineWidth = 4 * s; ctx.stroke();
        ctx.strokeStyle = '#ecfeff'; ctx.lineWidth = 1.5 * s; ctx.stroke();
        // 沿线流动的电弧节点
        for (let i = 0; i < 5; i++) { const f = ((t * 0.0012 + i / 5) % 1); const X = p.x + (q.x - p.x) * f, Y = p.y + (q.y - p.y) * f + Math.sin(t * 0.03 + i) * 3 * s; ctx.beginPath(); ctx.arc(X, Y, 3 * s, 0, TAU); ctx.fillStyle = ACID; ctx.fill(); }
      }
      const mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2;
      ctx.globalCompositeOperation = 'source-over';
      poly(ctx, mx, my, 8 * s, 4, Math.PI / 4 + t * 0.002); ctx.strokeStyle = rgba(warn ? ACID : NEON, 0.9); ctx.lineWidth = 1.5; ctx.stroke();
    } else if (k === 'puppet') {
      const owner = state.u.find(o => o.tm === team && o.h === 'kuijiang' && !o.dead);
      const q0 = 22 * Math.max(0.8, s), bob = Math.sin(t * 0.005 + id) * 3 * s;
      if (owner) {   // 微光引导线
        const o = R.ws(owner.x, owner.y);
        ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.lineTo(p.x, p.y); ctx.strokeStyle = rgba(team === me.team ? NEON : '#f87171', 0.35); ctx.lineWidth = 1.2; ctx.setLineDash([3, 7]); ctx.lineDashOffset = -t * 0.04; ctx.stroke(); ctx.setLineDash([]);
      }
      ctx.beginPath(); ctx.ellipse(p.x, p.y + 12 * s, q0 * 0.9, q0 * 0.3, 0, 0, TAU); ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fill();
      const gl = Math.sin(t * 0.02 + id) > 0.92 ? 3 * s : 0;   // 故障错位
      for (const [ox, col, al] of [[-gl, '#f472b6', gl ? 0.6 : 0], [gl, NEON, gl ? 0.6 : 0], [0, NEON, 0.95]]) {
        if (al <= 0) continue;
        ctx.save(); ctx.translate(p.x + ox, p.y - 6 * s + bob); ctx.rotate(t * 0.001);
        poly(ctx, 0, 0, q0, 6, 0); ctx.fillStyle = rgba(CARBON, 0.9); ctx.fill(); ctx.strokeStyle = rgba(col, al); ctx.lineWidth = 2; ctx.stroke();
        ctx.restore();
      }
      ctx.beginPath(); ctx.arc(p.x, p.y - 6 * s + bob, q0 * 0.35, 0, TAU); ctx.fillStyle = rgba(ACID, 0.9); ctx.fill();
      if (team === me.team) { const vr = HEROES.kuijiang.trait.vision * s; ctx.beginPath(); ctx.arc(p.x, p.y, vr, 0, TAU); ctx.strokeStyle = rgba(NEON, 0.12); ctx.lineWidth = 1; ctx.setLineDash([4, 10]); ctx.stroke(); ctx.setLineDash([]); }
      if (ex[1]) { ctx.globalCompositeOperation = 'lighter'; glow(ctx, p.x, p.y, q0 * 2, NEON, 0.5); }
    } else if (k === 'overload') {
      const prog = clamp01(zt / dur);
      ctx.beginPath(); ctx.arc(p.x, p.y, rr, 0, TAU); ctx.fillStyle = rgba(NEON, 0.06 + 0.12 * prog); ctx.fill();
      ctx.setLineDash([14, 8]); ctx.lineDashOffset = t * 0.08; ctx.strokeStyle = rgba(NEON, 0.9); ctx.lineWidth = 2.5; ctx.stroke(); ctx.setLineDash([]);
      ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1, rr * (1 - prog * 0.85)), 0, TAU); ctx.strokeStyle = rgba(ACID, 0.85); ctx.lineWidth = 3; ctx.stroke();
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(t * 0.004); poly(ctx, 0, 0, rr * 0.5, 6, 0); ctx.strokeStyle = rgba(NEON, 0.5); ctx.lineWidth = 1.5; ctx.stroke(); ctx.restore();
      if (!MOBILE || Math.random() < 0.5) { const a = Math.random() * TAU; P({ kind: 'inward', x: x + Math.cos(a) * r, y: y + Math.sin(a) * r, cx: x, cy: y, life: 450, size: 2.5, col: Math.random() < 0.5 ? NEON : ACID }); }
    }
    ctx.restore();
  }
}

// —— 前摇预警 ——
export function drawTele4(R, u, me, t) {
  const c = u.c; if (!c || !HERO4.has(u.h) || c.s === 'basic' || c.k === 'basic') return false;
  const sk = SK(u.h, c.s); if (!sk) return false;
  if (c.p !== 'windup') return true;
  const ctx = R.ctx, s = R.cam.s, p = R.ws(u.x, u.y), ang = Math.atan2(c.ay, c.ax), enemy = u.tm !== me.team;
  const k = sk.windup ? clamp01(c.t / sk.windup) : 1, col = enemy ? '#fb7185' : HCOL[u.h];
  if (sk.kind === 'pendulum') { R.lineRect(p, ang, sk.range * s, sk.width * s, col, k); const q = R.ws(u.x + c.ax * sk.range, u.y + c.ay * sk.range); dial(ctx, q.x, q.y, 16 * s, col, 0.8, 8, t * 0.004, 1.5); }
  else if (sk.kind === 'paperGlide') R.lineRect(p, ang, sk.dist * s, u.r * 2 * s, col, k);
  else if (sk.kind === 'thousandCranes') { const fan = sk.fan * Math.PI / 180; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.arc(p.x, p.y, sk.range * s * 0.6, ang - fan / 2, ang + fan / 2); ctx.closePath(); ctx.fillStyle = rgba(col, 0.08 + 0.1 * k); ctx.fill(); ctx.strokeStyle = rgba(col, 0.8); ctx.lineWidth = 2; ctx.stroke(); }
  else if (sk.aim === 'point') {
    const d = c.d || 0, q = R.ws(u.x + c.ax * d, u.y + c.ay * d);
    if (sk.kind === 'foldScreen') {
      const px = -c.ay, py = c.ax, hl = sk.len / 2;
      const a = R.ws(u.x + c.ax * d - px * hl, u.y + c.ay * d - py * hl), b = R.ws(u.x + c.ax * d + px * hl, u.y + c.ay * d + py * hl);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.strokeStyle = rgba(col, 0.35 + 0.55 * k); ctx.lineWidth = sk.thick * s; ctx.lineCap = 'butt'; ctx.stroke();
      ctx.strokeStyle = rgba(PAPER, 0.8); ctx.lineWidth = 1.5; ctx.stroke();
    } else {
      const rr = (sk.radius || 40) * s;
      ctx.beginPath(); ctx.arc(q.x, q.y, rr, 0, TAU); ctx.fillStyle = rgba(col, 0.08 + 0.12 * k); ctx.fill(); ctx.strokeStyle = rgba(col, 0.85); ctx.lineWidth = 2; ctx.stroke();
      if (sk.kind === 'stasisField') dial(ctx, q.x, q.y, rr * k, AMBER, 0.8, 24, 0, 1.5);
      else ctx.beginPath(), ctx.arc(q.x, q.y, Math.max(1, rr * k), 0, TAU), ctx.strokeStyle = rgba(col, 0.6), ctx.stroke();
    }
  } else if (sk.kind === 'rewind') { const e = u.ec; if (e) { const q = R.ws(e[0], e[1]); ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.setLineDash([6, 6]); ctx.strokeStyle = rgba(AMBER, 0.8); ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]); } }
  return true;
}

// —— 瞄准预览 ——
export function drawAim4(R, u, aim) {
  if (!HERO4.has(u.h) || aim.slot === 'sp') return false;
  const ctx = R.ctx, s = R.cam.s, p = R.ws(u.x, u.y), ang = Math.atan2(aim.dy, aim.dx);
  const col = aim.cancel ? '#94a3b8' : HCOL[u.h];
  if (aim.slot === 'basic') { const b = HEROES[u.h].basic; R.lineRect(p, ang, b.range * s, (b.width || 30) * s, col, 0); return true; }
  const sk = SK(u.h, aim.slot); if (!sk) return false;
  if (sk.kind === 'pendulum') { R.lineRect(p, ang, sk.range * s, sk.width * s, col, 0); return true; }
  if (sk.kind === 'paperGlide') { R.lineRect(p, ang, sk.dist * s, u.r * 2 * s, col, 0); return true; }
  if (sk.kind === 'thousandCranes') { const fan = sk.fan * Math.PI / 180; for (let i = 0; i < sk.count; i++) { const a = ang + (i / (sk.count - 1) - 0.5) * fan; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + Math.cos(a) * sk.range * 0.7 * s, p.y + Math.sin(a) * sk.range * 0.7 * s); ctx.strokeStyle = rgba(col, 0.55); ctx.lineWidth = 2; ctx.stroke(); } return true; }
  if (sk.kind === 'rewind') { const e = u.ec; if (e) { const q = R.ws(e[0], e[1]); dial(ctx, q.x, q.y, u.r * s + 8 * s, AMBER, 0.95, 12, 0, 2); ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.setLineDash([6, 6]); ctx.strokeStyle = rgba(AMBER, 0.7); ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]); } return true; }
  if (sk.kind === 'tripwire') { ctx.beginPath(); ctx.arc(p.x, p.y, sk.allyR * s, 0, TAU); ctx.strokeStyle = rgba(col, 0.5); ctx.setLineDash([6, 6]); ctx.stroke(); ctx.setLineDash([]); return true; }
  if (sk.aim === 'point') {
    const d = pointDist(sk, aim.dist), q = R.ws(u.x + aim.dx * d, u.y + aim.dy * d);
    ctx.beginPath(); ctx.arc(p.x, p.y, sk.range * s, 0, TAU); ctx.strokeStyle = rgba(col, 0.25); ctx.lineWidth = 1.5; ctx.setLineDash([6, 6]); ctx.stroke(); ctx.setLineDash([]);
    if (sk.kind === 'foldScreen') {
      const px = -aim.dy, py = aim.dx, hl = sk.len / 2;
      const a = R.ws(u.x + aim.dx * d - px * hl, u.y + aim.dy * d - py * hl), b = R.ws(u.x + aim.dx * d + px * hl, u.y + aim.dy * d + py * hl);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.strokeStyle = rgba(col, 0.35); ctx.lineWidth = sk.thick * s; ctx.stroke();
      ctx.strokeStyle = rgba(PAPER, 0.85); ctx.lineWidth = 1.5; ctx.stroke();
      return true;
    }
    if (sk.kind === 'deployPuppet') { ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.strokeStyle = rgba(col, 0.45); ctx.lineWidth = 2; ctx.setLineDash([8, 6]); ctx.stroke(); ctx.setLineDash([]); poly(ctx, q.x, q.y, 16 * s, 6, 0); ctx.strokeStyle = rgba(col, 0.9); ctx.lineWidth = 2; ctx.stroke(); return true; }
    const rr = (sk.radius || 60) * s;
    ctx.beginPath(); ctx.arc(q.x, q.y, rr, 0, TAU); ctx.fillStyle = rgba(col, 0.1); ctx.fill(); ctx.strokeStyle = rgba(col, 0.9); ctx.lineWidth = 2; ctx.stroke();
    if (sk.kind === 'stasisField') dial(ctx, q.x, q.y, rr, AMBER, 0.7, 24, 0, 1.5);
    return true;
  }
  return true;
}

// —— 残影 / 印记 ——
export function drawAura4(R, u, t, p, y, r, st) {
  const ctx = R.ctx, s = R.cam.s;
  if (st && st.ck) {   // 时钟印记层数
    const n = st.ck;
    for (let i = 0; i < 3; i++) { const xx = p.x + (i - 1) * 9 * s, yy = y - r - 22 * s; ctx.beginPath(); ctx.arc(xx, yy, 3.2 * s, 0, TAU); ctx.strokeStyle = rgba(AMBER, 0.9); ctx.lineWidth = 1.2; ctx.stroke(); if (i < n) { ctx.fillStyle = BRASS; ctx.fill(); } }
  }
}

// —— 英雄造型 ——
export function drawHero4(R, u, me, t, p, y, r, col, state) {
  const ctx = R.ctx, s = R.cam.s;
  const f = u.c && u.c.ax !== undefined ? Math.atan2(u.c.ay, u.c.ax) : u.f;
  const cast = u.c && u.c.s !== 'basic' ? Math.sin(clamp01(u.c.t / 0.25) * Math.PI) : 0;
  if (u.h === 'shisha') {
    // 2.5 秒前的金色空心表盘残影
    if (u.ec && !u.dead) {
      const q = R.ws(u.ec[0], u.ec[1]), er = r * 1.05;
      ctx.save();
      dial(ctx, q.x, q.y, er, AMBER, 0.55 + 0.15 * Math.sin(t * 0.006), 12, -t * 0.0008, 1.8);
      ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.arc(q.x, q.y, er * 0.62, 0, TAU); ctx.strokeStyle = rgba(BRASS, 0.45); ctx.lineWidth = 1.2; ctx.stroke(); ctx.setLineDash([]);
      const ha = t * 0.001 - Math.PI / 2; ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(q.x + Math.cos(ha) * er * 0.55, q.y + Math.sin(ha) * er * 0.55); ctx.strokeStyle = rgba(AMBER, 0.5); ctx.lineWidth = 1.5; ctx.stroke();
      if (u.id === me.unitId || u.tm === me.team) {   // 残影血量弧
        ctx.beginPath(); ctx.arc(q.x, q.y, er + 4 * s, -Math.PI / 2, -Math.PI / 2 + TAU * clamp01(u.ec[2])); ctx.strokeStyle = rgba(BRASS, 0.7); ctx.lineWidth = 2; ctx.stroke();
      }
      ctx.restore();
    }
    ctx.save(); ctx.translate(p.x, y);
    ctx.globalCompositeOperation = 'lighter'; glow(ctx, 0, 0, r * 1.8, BRASS, 0.22); ctx.globalCompositeOperation = 'source-over';
    // 外圈齿轮
    ctx.save(); ctx.rotate(t * 0.0009); gear(ctx, 0, 0, r * 1.22, 12, 0); ctx.fillStyle = COPPER; ctx.fill(); ctx.strokeStyle = BRASS; ctx.lineWidth = 1.8; ctx.stroke(); ctx.restore();
    ctx.save(); ctx.rotate(-t * 0.0014); gear(ctx, 0, 0, r * 0.42, 8, 0); ctx.strokeStyle = rgba(AMBER, 0.5); ctx.lineWidth = 1.2; ctx.stroke(); ctx.restore();
    // 表盘
    ctx.beginPath(); ctx.arc(0, 0, r * 0.98, 0, TAU); ctx.fillStyle = COPPER2; ctx.fill();
    dial(ctx, 0, 0, r * 0.98, BRASS, 1, 12, 0, 2.4);
    dial(ctx, 0, 0, r * 0.72, AMBER, 0.35, 0, 0, 1);
    // 指针：时针随时间旋转，分针指向朝向
    const hh = t * 0.0006 - Math.PI / 2;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(hh) * r * 0.45, Math.sin(hh) * r * 0.45); ctx.strokeStyle = AMBER; ctx.lineWidth = 3.2 * Math.max(0.8, s); ctx.stroke();
    const mh = f + cast * 0.6;
    ctx.beginPath(); ctx.moveTo(-Math.cos(mh) * r * 0.2, -Math.sin(mh) * r * 0.2); ctx.lineTo(Math.cos(mh) * r * 0.82, Math.sin(mh) * r * 0.82); ctx.strokeStyle = '#fff7d6'; ctx.lineWidth = 2 * Math.max(0.8, s); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, 3 * Math.max(0.8, s), 0, TAU); ctx.fillStyle = BRASS; ctx.fill();
    ctx.restore();
    if (u.id === me.unitId) { ctx.beginPath(); ctx.arc(p.x, y + r + 7 * s, 2.5 * s, 0, TAU); ctx.fillStyle = rgba(AMBER, 0.8); ctx.fill(); }
    return;
  }
  if (u.h === 'zhezhi') {
    ctx.save(); ctx.translate(p.x, y);
    // 朱红印章光环
    ctx.save(); ctx.rotate(t * 0.0007); ctx.strokeStyle = rgba(CINN, 0.55); ctx.lineWidth = 1.6; const q = r * 1.35; ctx.strokeRect(-q, -q, q * 2, q * 2);
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { ctx.beginPath(); ctx.moveTo(sx * q, sy * q * 0.7); ctx.lineTo(sx * q, sy * q); ctx.lineTo(sx * q * 0.7, sy * q); ctx.strokeStyle = rgba(CINN, 0.9); ctx.lineWidth = 2.4; ctx.stroke(); }
    ctx.restore();
    const glide = u.mv === 's2';
    ctx.rotate(f);
    if (glide) { crane(ctx, 0, 0, 0, r * 1.1, PAPER, CINN, t * 0.03); ctx.restore(); return; }
    // 折纸鹤形躯体（多边形折面）
    ctx.beginPath(); ctx.moveTo(r * 1.25, 0); ctx.lineTo(r * 0.25, -r * 0.45); ctx.lineTo(-r * 0.35, -r * 1.05); ctx.lineTo(-r * 0.55, -r * 0.3); ctx.lineTo(-r * 1.15, 0); ctx.lineTo(-r * 0.55, r * 0.3); ctx.lineTo(-r * 0.35, r * 1.05); ctx.lineTo(r * 0.25, r * 0.45); ctx.closePath();
    ctx.fillStyle = PAPER; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 1.8; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(r * 1.25, 0); ctx.lineTo(-r * 1.15, 0); ctx.lineTo(-r * 0.35, -r * 1.05); ctx.closePath(); ctx.fillStyle = rgba('#e2e8f0', 0.9); ctx.fill();
    ctx.beginPath(); ctx.moveTo(r * 0.25, -r * 0.45); ctx.lineTo(-r * 0.55, -r * 0.3); ctx.lineTo(-r * 0.35, -r * 1.05); ctx.closePath(); ctx.fillStyle = rgba(CINN, 0.85); ctx.fill();
    ctx.beginPath(); ctx.moveTo(r * 0.25, r * 0.45); ctx.lineTo(-r * 0.55, r * 0.3); ctx.lineTo(-r * 0.35, r * 1.05); ctx.closePath(); ctx.fillStyle = rgba(CINN2, 0.75); ctx.fill();
    ctx.beginPath(); ctx.moveTo(r * 1.25, 0); ctx.lineTo(r * 0.75, -r * 0.18); ctx.lineTo(r * 0.75, r * 0.18); ctx.closePath(); ctx.fillStyle = CINN; ctx.fill();
    ctx.restore();
    return;
  }
  // —— 傀匠 ——
  ctx.save(); ctx.translate(p.x, y);
  const glitch = Math.sin(t * 0.017 + u.id) > 0.9 || Math.sin(t * 0.031) > 0.95;
  const off = glitch ? 4 * s : 1.5 * s;
  ctx.globalCompositeOperation = 'lighter'; glow(ctx, 0, 0, r * 1.7, NEON, 0.2); ctx.globalCompositeOperation = 'source-over';
  // 错位霓虹线框
  ctx.save(); ctx.rotate(Math.PI / 6 + t * 0.0004);
  poly(ctx, -off, off * 0.5, r * 1.08, 6, 0); ctx.strokeStyle = rgba('#f472b6', glitch ? 0.7 : 0.3); ctx.lineWidth = 1.5; ctx.stroke();
  poly(ctx, off, -off * 0.5, r * 1.08, 6, 0); ctx.strokeStyle = rgba(ACID, glitch ? 0.7 : 0.3); ctx.lineWidth = 1.5; ctx.stroke();
  ctx.restore();
  ctx.rotate(f);
  poly(ctx, 0, 0, r, 6, 0); ctx.fillStyle = CARBON; ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 2.4; ctx.stroke();
  poly(ctx, 0, 0, r * 0.7, 3, 0); ctx.strokeStyle = rgba(NEON, 0.8); ctx.lineWidth = 1.4; ctx.stroke();
  // 扫描线
  const sy = ((t * 0.002) % 1) * r * 2 - r;
  ctx.save(); poly(ctx, 0, 0, r, 6, 0); ctx.clip(); ctx.beginPath(); ctx.moveTo(-r, sy); ctx.lineTo(r, sy); ctx.strokeStyle = rgba(ACID, 0.7); ctx.lineWidth = 1.5; ctx.stroke(); ctx.restore();
  ctx.beginPath(); ctx.arc(r * 0.35, 0, 3.2 * Math.max(0.8, s), 0, TAU); ctx.fillStyle = ACID; ctx.fill();
  ctx.restore();
}

// —— 投射物 ——
export function drawProj4(R, pr, t) {
  if (pr.k !== 'tdart' && pr.k !== 'pend' && pr.k !== 'pblade' && pr.k !== 'crane' && pr.k !== 'gcrane') return false;
  const ctx = R.ctx, s = R.cam.s, p = R.ws(pr.x, pr.y), a = Math.atan2(pr.dy, pr.dx);
  ctx.save();
  if (pr.k === 'tdart') {
    ctx.globalCompositeOperation = 'lighter';
    ctx.translate(p.x, p.y); ctx.rotate(a);
    ctx.beginPath(); ctx.moveTo(-26 * s, 0); ctx.lineTo(-4 * s, 0); ctx.strokeStyle = rgba(BRASS, 0.45); ctx.lineWidth = 3 * s; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(14 * s, 0); ctx.lineTo(-6 * s, -4 * s); ctx.lineTo(-2 * s, 0); ctx.lineTo(-6 * s, 4 * s); ctx.closePath(); ctx.fillStyle = AMBER; ctx.fill();
    ctx.beginPath(); ctx.arc(-8 * s, 0, 3.5 * s, 0, TAU); ctx.strokeStyle = BRASS; ctx.lineWidth = 1.5; ctx.stroke();
  } else if (pr.k === 'pend') {
    ctx.globalCompositeOperation = 'lighter'; glow(ctx, p.x, p.y, 30 * s, BRASS, 0.5);
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(t * 0.02); gear(ctx, 0, 0, 17 * s, 10, 0); ctx.fillStyle = COPPER; ctx.fill(); ctx.strokeStyle = AMBER; ctx.lineWidth = 2; ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, 7 * s, 0, TAU); ctx.fillStyle = COPPER2; ctx.fill(); ctx.strokeStyle = BRASS; ctx.stroke(); ctx.restore();
  } else if (pr.k === 'pblade') {
    ctx.translate(p.x, p.y); ctx.rotate(a);
    ctx.beginPath(); ctx.moveTo(-20 * s, 0); ctx.lineTo(0, 0); ctx.strokeStyle = rgba(CINN, 0.4); ctx.lineWidth = 2 * s; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(12 * s, 0); ctx.lineTo(-6 * s, -6 * s); ctx.lineTo(-2 * s, 0); ctx.lineTo(-6 * s, 6 * s); ctx.closePath(); ctx.fillStyle = PAPER; ctx.fill(); ctx.strokeStyle = CINN; ctx.lineWidth = 1.5; ctx.stroke();
  } else {
    const big = pr.k === 'crane', q = (big ? 20 : 13) * Math.max(0.8, s);
    ctx.globalCompositeOperation = 'lighter'; glow(ctx, p.x, p.y, q * 2, CINN, 0.35);
    crane(ctx, p.x, p.y, a, q, big ? '#fecaca' : PAPER, big ? '#fca5a5' : CINN, t * 0.025 + pr.id);
    if (big) { ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - pr.dx * 40 * s, p.y - pr.dy * 40 * s); ctx.strokeStyle = rgba(CINN, 0.4); ctx.lineWidth = 3 * s; ctx.stroke(); }
  }
  ctx.restore();
  return true;
}

// —— 特效 ——
export function drawFx4(R, t) {
  const ctx = R.ctx, s = R.cam.s, now = performance.now();
  const dt = Math.min(0.05, Math.max(0, (now - (lastT || now)) / 1000)); lastT = now;
  for (let i = fxs.length - 1; i >= 0; i--) {
    const f = fxs[i], age = now - f.t0; if (age < 0) continue;
    const k = age / f.dur; if (k >= 1) { fxs.splice(i, 1); continue; }
    const p = f.x !== undefined ? R.ws(f.x, f.y) : null;
    ctx.save();
    switch (f.type) {
      case 'shock': { const rr = (f.r0 + (f.r1 - f.r0) * easeOut(k)) * s; ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1, rr), 0, TAU); ctx.strokeStyle = rgba(f.col, (1 - k) * 0.9); ctx.lineWidth = (f.lw || 4) * (1 - k * 0.6) * Math.max(0.7, s); ctx.stroke(); if (f.fill) { ctx.fillStyle = rgba(f.col, (1 - k) * f.fill); ctx.fill(); } break; }
      case 'clock': {   // 时钟爆裂：扩散表盘 + 指针扫过
        const rr = f.r * (0.4 + 0.6 * easeOut(k)) * s; dial(ctx, p.x, p.y, rr, f.col, (1 - k) * 0.95, 12, 0, 3);
        const ha = -Math.PI / 2 + k * TAU * 2; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + Math.cos(ha) * rr * 0.85, p.y + Math.sin(ha) * rr * 0.85); ctx.strokeStyle = rgba(AMBER, 1 - k); ctx.lineWidth = 3; ctx.stroke(); break; }
      case 'arm': { const rr = (16 + 4 * Math.sin(k * 20)) * s; dial(ctx, p.x, p.y - 26 * s, rr, AMBER, 1 - k * 0.5, 8, k * 6, 2); break; }
      case 'beam': { const a = R.ws(f.x0, f.y0), b = R.ws(f.x1, f.y1); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
        if (f.zig) { const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L; ctx.beginPath(); ctx.moveTo(a.x, a.y); for (let j = 1; j < 7; j++) { const fr = j / 7, o = (j % 2 ? 1 : -1) * 7 * s * (1 - k); ctx.lineTo(a.x + dx * fr + nx * o, a.y + dy * fr + ny * o); } ctx.lineTo(b.x, b.y); }
        else { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); }
        ctx.strokeStyle = rgba(f.col, 0.55 * (1 - k)); ctx.lineWidth = (f.w || 10) * s * (1 - k * 0.5); ctx.stroke(); ctx.strokeStyle = rgba(f.core || '#ffffff', 0.95 * (1 - k)); ctx.lineWidth = (f.w || 10) * 0.3 * s; ctx.stroke(); break; }
      case 'flash': { ctx.globalCompositeOperation = 'lighter'; glow(ctx, p.x, p.y, f.r * s, f.col, (1 - k) * 0.9); break; }
      case 'paper': {   // 纸片飞散
        ctx.translate(p.x, p.y); ctx.rotate(f.a + k * 3); const q = f.r * s * (1 - k * 0.4); ctx.beginPath(); ctx.moveTo(-q, -q * 0.6); ctx.lineTo(q, -q * 0.3); ctx.lineTo(q * 0.6, q * 0.7); ctx.lineTo(-q * 0.8, q * 0.5); ctx.closePath(); ctx.fillStyle = rgba(f.col, (1 - k) * 0.9); ctx.fill(); break; }
      case 'seal': { ctx.translate(p.x, p.y); ctx.rotate(k * 0.6); const q = f.r * s * (0.6 + 0.4 * easeOut(k)); ctx.strokeStyle = rgba(CINN, (1 - k) * 0.9); ctx.lineWidth = 3; ctx.strokeRect(-q, -q, q * 2, q * 2); break; }
      case 'rewind': { const a = R.ws(f.x0, f.y0), b = R.ws(f.x1, f.y1); ctx.setLineDash([8, 6]); ctx.lineDashOffset = k * 40; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.strokeStyle = rgba(AMBER, (1 - k) * 0.9); ctx.lineWidth = 3; ctx.stroke(); ctx.setLineDash([]);
        for (let j = 1; j <= 3; j++) { const fr = ((j / 4) - k * 0.3 + 1) % 1; const X = b.x + (a.x - b.x) * fr, Y = b.y + (a.y - b.y) * fr; dial(ctx, X, Y, 10 * s, BRASS, (1 - k) * 0.6, 8, 0, 1.2); } break; }
      case 'glitch': { for (let j = 0; j < 5; j++) { const yy = p.y + rnd(-f.r, f.r) * s, w = rnd(10, f.r) * s; ctx.fillStyle = rgba(j % 2 ? NEON : ACID, (1 - k) * 0.7); ctx.fillRect(p.x - w / 2 + rnd(-8, 8) * s, yy, w, 2.5 * s); } break; }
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
    if (q.kind === 'paper') { ctx.save(); ctx.translate(p.x, p.y - q.z * s); ctx.rotate(k * 6 + q.x); ctx.fillRect(-sz, -sz * 0.6, sz * 2, sz * 1.2); ctx.restore(); }
    else if (q.kind === 'gear') { gear(ctx, p.x, p.y - q.z * s, sz * 1.5, 6, k * 5); ctx.fill(); }
    else { ctx.beginPath(); ctx.arc(p.x, p.y - q.z * s, sz, 0, TAU); ctx.fill(); }
  }
  ctx.restore();
}

// —— 事件 ——
export function onEvent4(R, e, v, s, audio) {
  const snd = n => { try { if (audio && audio.sfx) audio.sfx(n, 0, true); } catch {} };
  switch (e.e) {
    case 'tdartHit': F({ type: 'flash', x: e.x, y: e.y, r: 22, col: AMBER, dur: 220 }); burst(e.x, e.y, 5, BRASS, 120, 400, 2.5, 'gear'); break;
    case 'clockArm': F({ type: 'arm', x: e.x, y: e.y, dur: (e.d || 0.8) * 1000 }); snd('s_s4tick'); break;
    case 'clockBurst': F({ type: 'clock', x: e.x, y: e.y, r: e.r, col: BRASS, dur: 520 }); F({ type: 'shock', x: e.x, y: e.y, r0: 10, r1: e.r, col: AMBER, dur: 420 }); burst(e.x, e.y, 14, AMBER, 220, 600, 3, 'gear'); snd('s_s4chime'); break;
    case 'pendulum': snd('s_s4gear'); break;
    case 'pendHit': F({ type: 'flash', x: e.x, y: e.y, r: e.b ? 34 : 24, col: e.b ? AMBER : BRASS, dur: 240 }); burst(e.x, e.y, e.b ? 9 : 5, BRASS, 160, 450, 3, 'gear'); break;
    case 'pendBack': F({ type: 'shock', x: e.x, y: e.y, r0: 4, r1: 40, col: AMBER, dur: 300 }); break;
    case 'rewindWave': F({ type: 'clock', x: e.x, y: e.y, r: e.r, col: BRASS, dur: 600 }); F({ type: 'shock', x: e.x, y: e.y, r0: e.r, r1: 10, col: AMBER, dur: 450 }); burst(e.x, e.y, 12, AMBER, 180, 600, 3, 'gear'); break;
    case 'rewind': F({ type: 'rewind', x0: e.x0, y0: e.y0, x1: e.x, y1: e.y, dur: 650 }); snd('s_s4rewind'); break;
    case 'hourglass': { const u = v.u.find(o => o.id === e.u); if (u) F({ type: 'clock', x: u.x, y: u.y, r: 50, col: AMBER, dur: 600 }); break; }
    case 'stasisCast': snd('s_s4gear'); break;
    case 'stasisOn': F({ type: 'shock', x: e.x, y: e.y, r0: e.r * 1.1, r1: e.r, col: AMBER, dur: 350 }); snd('s_s4tick'); break;
    case 'stasisBoom': F({ type: 'clock', x: e.x, y: e.y, r: e.r, col: AMBER, dur: 750 }); F({ type: 'shock', x: e.x, y: e.y, r0: 20, r1: e.r * 1.1, col: BRASS, dur: 600, lw: 7 }); burst(e.x, e.y, 30, AMBER, 320, 800, 3.5, 'gear'); snd('s_s4chime'); if (R && R.shake !== undefined) R.shake = Math.max(R.shake, 4); break;
    case 'pbladeHit': F({ type: 'paper', x: e.x, y: e.y, r: 10, a: rnd(0, TAU), col: PAPER, dur: 300 }); burst(e.x, e.y, 5, PAPER, 120, 400, 3, 'paper'); break;
    case 'pbladeBounce': F({ type: 'beam', x0: e.x0, y0: e.y0, x1: e.x, y1: e.y, col: CINN, core: '#fecaca', w: 3, dur: 260 }); F({ type: 'paper', x: e.x, y: e.y, r: 9, a: rnd(0, TAU), col: CINN, dur: 300 }); break;
    case 'screenUp': F({ type: 'seal', x: e.x, y: e.y, r: 40, dur: 500 }); burst(e.x, e.y, 10, PAPER, 160, 500, 3.5, 'paper'); snd('s_s4paper'); break;
    case 'screenAmp': F({ type: 'flash', x: e.x, y: e.y, r: 26, col: '#fca5a5', dur: 220 }); break;
    case 'gcrane': F({ type: 'seal', x: e.x, y: e.y, r: 26, dur: 400 }); break;
    case 'glide': snd('s_s4paper'); break;
    case 'craneBoom': F({ type: 'shock', x: e.x, y: e.y, r0: 8, r1: e.r, col: CINN, dur: 420, fill: 0.2 }); F({ type: 'seal', x: e.x, y: e.y, r: e.r * 0.6, dur: 450 }); burst(e.x, e.y, 14, PAPER, 220, 600, 4, 'paper'); break;
    case 'cranes': snd('s_s4paper'); break;
    case 'craneHit': burst(e.x, e.y, 6, CINN, 140, 400, 3, 'paper'); break;
    case 'craneBounce': F({ type: 'shock', x: e.x, y: e.y, r0: 4, r1: 34, col: '#fca5a5', dur: 300 }); burst(e.x, e.y, 6, PAPER, 150, 400, 3, 'paper'); snd('s_s4paper'); break;
    case 'arcPulse': F({ type: 'beam', x0: e.x0, y0: e.y0, x1: e.x, y1: e.y, col: NEON, core: '#ecfeff', w: 8, zig: true, dur: 200 }); break;
    case 'subArc': F({ type: 'beam', x0: e.x0, y0: e.y0, x1: e.x, y1: e.y, col: ACID, core: '#f7fee7', w: 6, zig: true, dur: 200 }); break;
    case 'puppetThrow': F({ type: 'beam', x0: e.x0, y0: e.y0, x1: e.x, y1: e.y, col: NEON, w: 5, dur: 260 }); snd('s_s4zap'); break;
    case 'puppetLand': F({ type: 'shock', x: e.x, y: e.y, r0: 4, r1: 46, col: NEON, dur: 350 }); F({ type: 'glitch', x: e.x, y: e.y, r: 26, dur: 300 }); break;
    case 'tripCast': case 'tripOn': snd('s_s4zap'); break;
    case 'tripHit': F({ type: 'glitch', x: e.x, y: e.y, r: 30, dur: 350 }); F({ type: 'flash', x: e.x, y: e.y, r: 36, col: NEON, dur: 260 }); break;
    case 'tripShield': { const u = v.u.find(o => o.id === e.u); if (u) F({ type: 'shock', x: u.x, y: u.y, r0: 10, r1: 70, col: ACID, dur: 400 }); break; }
    case 'overloadWarn': F({ type: 'glitch', x: e.x, y: e.y, r: 40, dur: 400 }); snd('s_s4zap'); break;
    case 'overloadBoom': F({ type: 'shock', x: e.x, y: e.y, r0: e.r, r1: 20, col: NEON, dur: 500, lw: 6 }); F({ type: 'shock', x: e.x, y: e.y, r0: 10, r1: e.r * 1.05, col: ACID, dur: 550 }); F({ type: 'glitch', x: e.x, y: e.y, r: e.r * 0.7, dur: 500 }); burst(e.x, e.y, 26, NEON, 300, 700, 3, 'spark'); snd('s_s4overload'); if (R && R.shake !== undefined) R.shake = Math.max(R.shake, 5); break;
  }
}
export const SFX4 = {
  s_s4tick() { this.tone({ f: 1800, f2: 1500, dur: 0.05, vol: 0.05, type: 'square', lp: 3000 }); },
  s_s4chime() { this.bell(880, [1, 1.5, 2.4], 0.6, 0.06, 0, 'triangle'); this.tone({ f: 300, f2: 120, dur: 0.25, vol: 0.06, type: 'sawtooth', lp: 1400 }); },
  s_s4gear() { this.noise({ type: 'bandpass', f: 2200, f2: 900, q: 3, dur: 0.25, vol: 0.1 }); this.tone({ f: 1200, f2: 800, dur: 0.08, vol: 0.04, type: 'square', lp: 2500 }); },
  s_s4rewind() { this.tone({ f: 300, f2: 1400, dur: 0.35, vol: 0.07, type: 'triangle' }); this.bell(660, [1, 1.25], 0.4, 0.04, 0.1, 'sine'); },
  s_s4paper() { this.noise({ type: 'highpass', f: 3000, dur: 0.14, vol: 0.14 }); },
  s_s4zap() { this.tone({ f: 900, f2: 200, dur: 0.18, vol: 0.07, type: 'sawtooth', lp: 3200 }); this.noise({ type: 'bandpass', f: 3500, q: 2, dur: 0.1, vol: 0.1 }); },
  s_s4overload() { this.thump(0.8, 120, 30, 0.6, 0); this.tone({ f: 1400, f2: 80, dur: 0.5, vol: 0.1, type: 'sawtooth', lp: 2600 }); },
};
