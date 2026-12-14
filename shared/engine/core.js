// 引擎基础工具：时间步长、确定性随机数、几何、事件
import { AUGMENT_BY_ID } from '../config/augments.js';
export const TICK_RATE = 30;
export const DT = 1 / TICK_RATE;

/** 确定性随机数（mulberry32） */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function emit(w, ev) {
  ev.tick = w.tick;
  w.events.push(ev);
  if (w.events.length > 600) w.events.splice(0, w.events.length - 600);
}

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const finite = (v, d = 0) => (Number.isFinite(v) ? v : d);

export function norm(x, y) {
  const d = Math.hypot(x, y);
  return d > 1e-9 ? { x: x / d, y: y / d, d } : { x: 0, y: 0, d: 0 };
}
export function angleDiff(a, b) {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}
export function segPointDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  let t = l2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  t = clamp(t, 0, 1);
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}
export function getUnit(w, id) {
  for (const u of w.units) if (u.id === id) return u;
  return null;
}
export function enemiesOf(w, u) {
  return w.units.filter(o => o.teamId !== u.teamId && !o.dead);
}
/** 是否拥有某强化（英雄专属强化只对其所属英雄生效） */
export function hasAug(u, id) {
  if (!u || !u.augments.includes(id)) return false;
  const a = AUGMENT_BY_ID[id];
  return !a || a.heroes === 'all' || a.heroes.includes(u.heroId);
}
/** 取强化配置里的数值；未拥有时返回默认值 */
export function augVal(u, id, key, def = 0) { return hasAug(u, id) ? AUGMENT_BY_ID[id][key] : def; }
