// 小技能执行：闪现（含技能改向）、狂暴、弱化、净化、疾跑
import { emit, norm, enemiesOf, augVal } from './core.js';
import { SPELLS } from '../config/spells.js';
import { applyStatus, cleanse, hasStatus, recompute } from './statusSystem.js';
import { resolveStatic, inBounds, hitsRectWall } from './physics.js';

export const spellOf = u => SPELLS[u.spellId] || SPELLS.flash;
const r2 = v => Math.round(v * 100) / 100;

export function castSpell(w, u, ax, ay) {
  if (u.dead || u.devouredById || u.spitFlight) return false;        // 体内 / 吐出飞行中不能使用任何技能
  const sp = spellOf(u), f = u.flags;
  if (u.cds.sp > 1e-6 && !w.debug.infiniteCd) return false;
  if (f.stunned && sp.id !== 'cleanse') return false;               // 硬控中仅净化可用
  if (sp.id !== 'flash' && sp.id !== 'cleanse' && !f.canCast) return false;
  let ok = false;
  switch (sp.id) {
    case 'flash': ok = doFlash(w, u, sp, ax, ay); break;
    case 'frenzy': applyStatus(w, u, { type: 'frenzy', key: 'frenzy', dur: sp.dur, src: u.id }); ok = true; break;
    case 'weaken':
      applyStatus(w, u, { type: 'weakenAura', key: 'weakenAura', dur: sp.dur, src: u.id });
      spellAura(w, u); ok = true; break;
    case 'cleanse':
      cleanse(w, u);
      applyStatus(w, u, { type: 'unstoppable', key: 'sp_unstop', dur: sp.unstoppable, src: u.id });
      applyStatus(w, u, { type: 'haste', key: 'cleanseHaste', pct: sp.speed, dur: sp.speedDur, src: u.id });
      ok = true; break;
    case 'sprint':
      applyStatus(w, u, { type: 'sprint', key: 'sprint', dur: sp.dur, src: u.id });
      u.statuses = u.statuses.filter(s => s.type !== 'slow'); recompute(w, u);
      ok = true; break;
  }
  if (!ok) return false;
  const spCd = sp.cd * augVal(u, 'spellMaster', 'cdMult', 1);
  u.cds.sp = w.debug.infiniteCd ? 0 : spCd; u.cdMax.sp = spCd;
  emit(w, { e: 'spell', u: u.id, id: sp.id, x: Math.round(u.x), y: Math.round(u.y) });
  return true;
}

/** 在 (x,y) 站立是否安全（不在石柱内、不越出外墙） */
function safeAt(map, x, y, r) {
  if (!inBounds(map, x, y, r)) return false;
  for (const p of map.pillars) if (Math.hypot(x - p.x, y - p.y) < p.r + r + 0.5) return false;
  if (hitsRectWall(map, x, y, r + 0.5)) return false;
  return true;
}

function doFlash(w, u, sp, ax, ay) {
  let dir = norm(ax, ay);
  const explicit = dir.d > 0;
  if (!explicit) {
    const mv = norm(u.move.x, u.move.y);
    dir = mv.d > 0 ? mv : { x: Math.cos(u.facing), y: Math.sin(u.facing), d: 1 };
  }
  // 从最远处向回找第一个安全落点（可越过石柱，但绝不落在石柱内/墙外）
  let s = sp.range;
  while (s >= sp.minRange && !safeAt(w.map, u.x + dir.x * s, u.y + dir.y * s, u.radius)) s -= 6;
  if (s < sp.minRange) return false;
  const x0 = u.x, y0 = u.y;
  u.x += dir.x * s; u.y += dir.y * s;
  resolveStatic(w.map, u);                       // 兜底
  emit(w, { e: 'flash', u: u.id, x0: Math.round(x0), y0: Math.round(y0), x1: Math.round(u.x), y1: Math.round(u.y), ax: r2(dir.x), ay: r2(dir.y) });
  // —— 改变技能朝向：不打断技能，出手点即新位置 ——
  const c = u.cast;
  let aim = dir;
  if (!explicit) {
    let best = null, bd = sp.redirectRange;
    for (const e of enemiesOf(w, u)) { if (e.flags.untargetable) continue; const d = Math.hypot(e.x - u.x, e.y - u.y); if (d < bd) { bd = d; best = e; } }
    if (best) aim = norm(best.x - u.x, best.y - u.y);
  }
  const redirectable = c && (c.phase === 'windup' || c.kind === 'counterStance' || c.kind === 'flameBreath');
  if (redirectable) {
    c.ax = aim.x; c.ay = aim.y; c.redirected = true; u.facing = Math.atan2(aim.y, aim.x);
    if (c.kind === 'flameBreath') u.aim = { x: aim.x, y: aim.y };
    emit(w, { e: 'redirect', u: u.id, slot: c.slot, ax: r2(aim.x), ay: r2(aim.y), x: Math.round(u.x), y: Math.round(u.y), x0: Math.round(x0), y0: Math.round(y0) });
  } else if (u.dash && (u.dash.kind === 's1' || u.dash.kind === 'leap')) {   // 突进 / 跃迁途中：改沿新方向
    u.dash.dirX = aim.x; u.dash.dirY = aim.y; u.facing = Math.atan2(aim.y, aim.x);
    if (u.dash.cast) { u.dash.cast.ax = aim.x; u.dash.cast.ay = aim.y; }
    emit(w, { e: 'redirect', u: u.id, slot: u.dash.kind === 'leap' ? 's2' : 's1', ax: r2(aim.x), ay: r2(aim.y), x: Math.round(u.x), y: Math.round(u.y), x0: Math.round(x0), y0: Math.round(y0) });
  } else if (u.dash && u.dash.kind === 'lunge') {      // 普攻第三段前踏中：前踏改沿新方向
    u.dash.dirX = aim.x; u.dash.dirY = aim.y; u.facing = Math.atan2(aim.y, aim.x);
    emit(w, { e: 'redirect', u: u.id, slot: 'basic', ax: r2(aim.x), ay: r2(aim.y), x: Math.round(u.x), y: Math.round(u.y), x0: Math.round(x0), y0: Math.round(y0) });
  } else if (!c) u.facing = Math.atan2(dir.y, dir.x);
  return true;
}

/** 弱化光环：持续刷新范围内敌人的「弱化」与减速（静默刷新，不刷事件） */
export function spellAura(w, u) {
  if (u.dead || !u.statuses.some(s => s.type === 'weakenAura')) return;
  const sp = SPELLS.weaken;
  for (const e of enemiesOf(w, u)) {
    if (e.flags.untargetable || Math.hypot(e.x - u.x, e.y - u.y) > sp.radius + e.radius) continue;
    const ex = e.statuses.find(s => s.key === 'weakened');
    const sl = e.statuses.find(s => s.key === 'slow_weaken');
    if (!ex || ex.remaining < 0.3) applyStatus(w, e, { type: 'weakened', key: 'weakened', dur: 0.5, src: u.id, quiet: ex ? true : false });
    if (!sl || sl.remaining < 0.15) applyStatus(w, e, { type: 'slow', key: 'slow_weaken', pct: sp.slow, dur: 0.5, src: u.id, quiet: true });
  }
}
