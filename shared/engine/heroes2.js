import { ZONE4, updateZone4 } from './heroes4.js';
import { ZONE5, updateZone5 } from './heroes5.js';
// v1.9 新英雄：暗影刺客「夜梭」与坦克「磐岳」的技能 / 被动 / 区域逻辑
import { DT, emit, norm, angleDiff, segPointDist, enemiesOf, getUnit, clamp } from './core.js';
import { applyStatus, addShield, removeStatusKey, recompute } from './statusSystem.js';
import { resolveStatic, inBounds, sweepMove } from './physics.js';
import { HEROES } from '../config/heroes/index.js';
import { ZONE3, updateZone3 } from './heroes3.js';

export const HERO2_KINDS = new Set(['shuttle', 'shadowDart', 'abyss', 'groundRam', 'quakeSlam', 'skyfall']);
const SK = (h, slot) => HEROES[h].skills.find(s => s.slot === slot);
const PAS = (h, id) => HEROES[h].passives.find(p => p.id === id);
const r2 = v => Math.round(v * 100) / 100;
const R = v => Math.round(v);
const dmg = (w, src, t, a, type, slot) => w.fx.dealDamage(w, src, t, a, type, { kind: 'skill', slot });
const foes = (w, u) => enemiesOf(w, u).filter(e => !e.dead && !e.flags.untargetable && !e.structure);
export function safeSpot(map, x, y, r) {
  if (!inBounds(map, x, y, r)) return false;
  const tmp = { x, y, radius: r };
  return !resolveStatic(map, tmp);
}
function zone(w, z) { z.id = w.nextId++; z.t = 0; z.pt = 0; w.zones.push(z); return z; }

// ---------------- 施法入口（tryStart 内调用；冷却已由调用方算好） ----------------
export function startHero2(w, u, slot, sk, dir, rawX, rawY, cd) {
  const k = sk.kind;
  if ((k === 'shuttle' || k === 'groundRam' || k === 'skyfall') && !u.flags.canDash) return false;
  let dist = 0;
  if (sk.aim === 'point') {
    const m = Math.hypot(rawX || 0, rawY || 0);
    if (m > 1e-3) dist = sk.minRange + (sk.range - sk.minRange) * clamp((m - 0.25) / 0.75, 0, 1);
    else {
      let best = null, bd = sk.range + 80;
      for (const e of foes(w, u)) { if (e.npc) continue; const d = Math.hypot(e.x - u.x, e.y - u.y); if (d < bd) { bd = d; best = e; } }
      dist = best ? clamp(bd, sk.minRange, sk.range) : sk.range * 0.7;
    }
  }
  if (k === 'shuttle') {
    if (u.charges <= 0) return false;
    u.charges--; if (u.chargeT <= 0) u.chargeT = cd;
    u.lockT = sk.lockout; u.cdMax.s1 = cd;
  } else { u.cds[slot] = w.debug.infiniteCd ? 0 : cd; u.cdMax[slot] = cd; }
  const moveMult = (k === 'shuttle' || k === 'groundRam' || k === 'skyfall') ? 0 : k === 'quakeSlam' ? 0.15 : 0.3;
  u.cast = { slot, kind: k, phase: 'windup', t: 0, windup: sk.windup || 0, ax: dir.x, ay: dir.y, dist, moveMult, hit: [], refunded: false, countered: false };
  emit(w, { e: 'cast', u: u.id, slot, ax: r2(dir.x), ay: r2(dir.y), d: R(dist) });
  return true;
}

/** 前摇 / 后摇推进（updateCasts 的 default 分支之前调用）；返回 true 表示已处理 */
export function updateCast2(w, u, c, sk) {
  if (!HERO2_KINDS.has(c.kind)) return false;
  if (c.phase === 'windup' && c.t >= c.windup - 1e-9) {
    c.phase = 'recovery';
    switch (c.kind) {
      case 'shuttle': doShuttle(w, u, c, sk); u.cast = null; return true;
      case 'shadowDart': throwDart(w, u, c, sk); break;
      case 'abyss': castAbyss(w, u, c, sk); break;
      case 'groundRam': c.phase = 'active'; u.dash = { kind: 's1', dirX: c.ax, dirY: c.ay, speed: sk.speed, remaining: sk.dist, sweep: true, cast: c, ram: true };
        emit(w, { e: 'ram', u: u.id, x: R(u.x), y: R(u.y), ax: r2(c.ax), ay: r2(c.ay) }); return true;
      case 'quakeSlam': doSlam(w, u, c, sk); break;
      case 'skyfall': c.phase = 'active'; startSkyfall(w, u, c, sk); return true;
    }
  } else if (c.phase === 'active') { if (!u.dash) u.cast = null; }
  else if (c.phase === 'recovery' && c.t >= c.windup + (sk.recovery || 0.1) - 1e-9) u.cast = null;
  return true;
}

// ---------------- 夜梭 ----------------
function doShuttle(w, u, c, sk) {
  let s = sk.dist;
  while (s >= 40 && !safeSpot(w.map, u.x + c.ax * s, u.y + c.ay * s, u.radius)) s -= 6;
  if (s < 40) s = 0;
  const x0 = u.x, y0 = u.y, x1 = u.x + c.ax * s, y1 = u.y + c.ay * s;
  zone(w, { k: 'pool', team: u.teamId, owner: u.id, x: x0, y: y0, r: sk.poolR, dur: sk.poolDur });
  u.x = x1; u.y = y1; resolveStatic(w.map, u);
  u.facing = Math.atan2(c.ay, c.ax);
  emit(w, { e: 'shuttle', u: u.id, x0: R(x0), y0: R(y0), x1: R(u.x), y1: R(u.y) });
  for (const t of foes(w, u)) {
    if (segPointDist(t.x, t.y, x0, y0, u.x, u.y) <= sk.width / 2 + t.radius) {
      dmg(w, u, t, sk.dmg, 'phys', 's1'); shadowStack(w, u, t);
    }
  }
  armAfterimage(w, u);
}
function armAfterimage(w, u) {
  if (u.passiveId !== 'afterimage') return;
  u.afterUntil = w.time + PAS('yesuo', 'afterimage').window;
  emit(w, { e: 'afterArm', u: u.id });
}
/** 残影：普攻命中时调用，返回额外伤害 */
export function afterimageBonus(w, u) {
  if (u.passiveId !== 'afterimage' || !(w.time <= (u.afterUntil ?? -1))) return 0;
  return PAS('yesuo', 'afterimage').bonusDmg;
}
export function consumeAfterimage(w, u) {
  if (u.passiveId !== 'afterimage' || !(w.time <= (u.afterUntil ?? -1))) return;
  u.afterUntil = -1;
  const p = PAS('yesuo', 'afterimage');
  // 退还冷却最长的技能 0.5 秒（穿梭以充能计时计）
  const s1 = u.charges < SK('yesuo', 's1').charges ? u.chargeT : 0;
  const list = [['s1', s1], ['s2', u.cds.s2], ['s3', u.cds.s3]].sort((a, b) => b[1] - a[1]);
  const [slot, v] = list[0];
  if (v > 0) { if (slot === 's1') u.chargeT = Math.max(0.01, u.chargeT - p.refund); else u.cds[slot] = Math.max(0, u.cds[slot] - p.refund); }
  emit(w, { e: 'afterHit', u: u.id, slot });
}
/** 影缚：技能命中叠加粘影，3 层引爆定身 */
export function shadowStack(w, u, t) {
  if (!u || u.passiveId !== 'shadowBind' || t.dead || t.structure) return;
  const p = PAS('yesuo', 'shadowBind');
  const s = t.statuses.find(x => x.key === 'shadowMark');
  const n = Math.min(p.maxStacks, (s && s.data ? s.data.n : 0) + 1);
  if (n >= p.maxStacks) {
    removeStatusKey(w, t, 'shadowMark');
    emit(w, { e: 'markBurst', u: t.id, s: u.id, x: R(t.x), y: R(t.y) });
    applyStatus(w, t, { type: 'root', key: 'shadowRoot', dur: p.rootDur, src: u.id });
    w.fx.dealDamage(w, u, t, p.burstDmg, 'magic', { kind: 'burst' });
  } else {
    applyStatus(w, t, { type: 'slow', key: 'shadowMark', pct: n * p.slowPerStack, dur: p.stackDur, src: u.id, data: { n }, quiet: true });
    emit(w, { e: 'mark', u: t.id, n });
  }
}
export const markStacks = u => { const s = u.statuses.find(x => x.key === 'shadowMark'); return s && s.data ? s.data.n : 0; };

function throwDart(w, u, c, sk) {
  w.projectiles.push({ id: w.nextId++, kind: 'dart', slot: 's2', team: u.teamId, owner: u.id, x: u.x, y: u.y, dirX: c.ax, dirY: c.ay, speed: sk.speed, range: sk.range, width: sk.width, travel: 0, hit: [] });
  emit(w, { e: 'dart', u: u.id, ax: r2(c.ax), ay: r2(c.ay) });
}
export function stepDart(w, p) {
  const owner = getUnit(w, p.owner);
  if (!owner || owner.dead) return false;
  const sk = SK('yesuo', 's2');
  let len = Math.min(p.speed * DT, p.range - p.travel), end = false;
  const x0 = p.x, y0 = p.y;
  for (let s = 6; s <= len + 1e-6; s += 6) {
    const x = x0 + p.dirX * Math.min(s, len), y = y0 + p.dirY * Math.min(s, len);
    if (!safeSpot(w.map, x, y, 4)) { len = Math.max(0, Math.min(s, len) - 6); end = true; break; }
  }
  const x1 = x0 + p.dirX * len, y1 = y0 + p.dirY * len;
  let best = null, bt = 1e9;
  for (const t of foes(w, owner)) {
    if (segPointDist(t.x, t.y, x0, y0, x1, y1) > p.width / 2 + t.radius) continue;
    const along = (t.x - x0) * p.dirX + (t.y - y0) * p.dirY;
    if (along < bt) { bt = along; best = t; }
  }
  if (best) {
    owner.dart = { tid: best.id, x: best.x, y: best.y, until: w.time + sk.stickDur };
    applyStatus(w, best, { type: 'dartMark', key: 'dartMark', dur: sk.stickDur, src: owner.id, quiet: true });
    emit(w, { e: 'dartHit', u: owner.id, t: best.id, x: R(best.x), y: R(best.y) });
    shadowStack(w, owner, best);
    return false;
  }
  p.x = x1; p.y = y1; p.travel += len;
  if (end || p.travel >= p.range - 1e-6) {
    owner.dart = { tid: 0, x: p.x, y: p.y, until: w.time + sk.stickDur };
    emit(w, { e: 'dartLand', u: owner.id, x: R(p.x), y: R(p.y) });
    return false;
  }
  return true;
}
/** 影遁二段：瞬移到影镖旁 */
export function dartJump(w, u) {
  const d = u.dart; if (!d) return false;
  if (!u.flags.canCast || !u.flags.canMove || u.dash || u.forced) return false;
  if (u.cast) { if (u.cast.slot === 'basic' && u.cast.phase === 'recovery') u.cast = null; else return false; }
  const sk = SK('yesuo', 's2');
  const t = d.tid ? getUnit(w, d.tid) : null;
  let px = d.x, py = d.y;
  if (d.tid) { if (!t || t.dead || t.flags.untargetable) { u.dart = null; removeStatusKey(w, t || u, 'dartMark'); return false; } px = t.x; py = t.y; }
  const x0 = u.x, y0 = u.y;
  let placed = false;
  if (t) {
    const base = Math.atan2(u.y - t.y, u.x - t.x), off = t.radius + u.radius + 6;
    for (const da of [0, 0.6, -0.6, 1.3, -1.3, Math.PI]) {
      const x = t.x + Math.cos(base + da) * off, y = t.y + Math.sin(base + da) * off;
      if (safeSpot(w.map, x, y, u.radius)) { u.x = x; u.y = y; placed = true; break; }
    }
  }
  if (!placed) { u.x = px; u.y = py; resolveStatic(w.map, u); }
  u.dart = null;
  emit(w, { e: 'dartJump', u: u.id, x0: R(x0), y0: R(y0), x1: R(u.x), y1: R(u.y), t: t ? t.id : 0 });
  if (t) {
    u.facing = Math.atan2(t.y - u.y, t.x - u.x);
    removeStatusKey(w, t, 'dartMark');
    dmg(w, u, t, sk.jumpDmg, 'phys', 's2');
    applyStatus(w, t, { type: 'slow', key: 'slow_dart', pct: sk.jumpSlow, dur: sk.jumpSlowDur, src: u.id });
    shadowStack(w, u, t);
  }
  armAfterimage(w, u);
  return true;
}

function castAbyss(w, u, c, sk) {
  const x = u.x + c.ax * c.dist, y = u.y + c.ay * c.dist;
  zone(w, { k: 'abyss', team: u.teamId, owner: u.id, x, y, r: sk.radius, dur: sk.dur });
  emit(w, { e: 'abyss', u: u.id, x: R(x), y: R(y) });
}

// ---------------- 磐岳 ----------------
/** 震地余威：眩晕/击飞后的增伤标记 + 护盾 */
function quake(w, u, t) {
  if (u.passiveId !== 'quakeAftermath' || t.dead || t.structure) return;
  const p = PAS('panyue', 'quakeAftermath');
  applyStatus(w, t, { type: 'quakeMark', key: 'quakeMark', pct: p.amp, dur: p.dur, src: u.id, quiet: true });
  if (!t.npc) addShield(w, u, p.shield, p.shieldDur, 'quake');
  emit(w, { e: 'quakeMark', u: t.id, s: u.id });
}
/** 裂地冲撞路径判定（dashSweep 分流） */
export function ramSweep(w, u, x0, y0, x1, y1, d) {
  const c = d.cast; if (!c) return;
  const sk = SK('panyue', 's1');
  let first = null, ba = 1e9;
  for (const t of foes(w, u)) {
    if (c.hit.includes(t.id)) continue;
    if (segPointDist(t.x, t.y, x0, y0, x1, y1) > sk.width / 2 + t.radius) continue;
    if (t.npc) { c.hit.push(t.id); dmg(w, u, t, sk.dmg, 'phys', 's1'); continue; }
    const along = (t.x - x0) * d.dirX + (t.y - y0) * d.dirY;
    if (along < ba) { ba = along; first = t; }
  }
  if (!first) return;
  const t = first; c.hit.push(t.id);
  // 停在目标身前
  const back = Math.max(0, (u.radius + t.radius + 2) - Math.hypot(t.x - u.x, t.y - u.y));
  if (back > 0) { u.x -= d.dirX * back; u.y -= d.dirY * back; resolveStatic(w.map, u); }
  emit(w, { e: 'ramHit', u: u.id, t: t.id, x: R(t.x), y: R(t.y), ax: r2(d.dirX), ay: r2(d.dirY) });
  dmg(w, u, t, sk.dmg, 'phys', 's1');
  if (!t.dead) {
    const kb = applyStatus(w, t, { type: 'knockback', key: 'knockback', dur: sk.knockDur, src: u.id, data: { dirX: d.dirX, dirY: d.dirY, dist: sk.knockback, slam: { dmg: sk.slamDmg, extra: sk.slamStun, ram: true } } });
    const st = applyStatus(w, t, { type: 'stun', key: 'stun', dur: sk.stun + (kb ? sk.knockDur : 0), src: u.id });
    if (st || kb) quake(w, u, t);
  }
  u.dash = null; w.fx.onDashEnd(w, u, false, d);
}
function doSlam(w, u, c, sk) {
  const a = Math.atan2(c.ay, c.ax), half = sk.coneDeg * Math.PI / 360;
  emit(w, { e: 'quakeSlam', u: u.id, x: R(u.x), y: R(u.y), ax: r2(c.ax), ay: r2(c.ay) });
  for (const t of foes(w, u)) {
    const dx = t.x - u.x, dy = t.y - u.y, d = Math.hypot(dx, dy);
    if (d > sk.radius + t.radius) continue;
    if (d > u.radius + t.radius && angleDiff(Math.atan2(dy, dx), a) > half) continue;
    dmg(w, u, t, sk.dmg, 'phys', 's2');
    if (t.dead) continue;
    const s = applyStatus(w, t, { type: 'knockup', key: 'knockup', dur: sk.knockup, src: u.id, data: { pin: true } });
    if (s) quake(w, u, t);
  }
}
function startSkyfall(w, u, c, sk) {
  let s = c.dist;
  while (s > 0 && !safeSpot(w.map, u.x + c.ax * s, u.y + c.ay * s, u.radius)) s -= 8;
  s = Math.max(0, s);
  applyStatus(w, u, { type: 'unstoppable', key: 'sky_u', dur: sk.airTime + 0.1, src: u.id, quiet: true });
  u.dash = { kind: 'leap', dirX: c.ax, dirY: c.ay, speed: Math.max(1, s) / sk.airTime, remaining: Math.max(1, s), sweep: false, cast: c, air: true, sky: true, T: sk.airTime };
  emit(w, { e: 'skyfall', u: u.id, x0: R(u.x), y0: R(u.y), x1: R(u.x + c.ax * s), y1: R(u.y + c.ay * s), T: sk.airTime });
}
export function skyLand(w, u, d) {
  const sk = SK('panyue', 's3');
  resolveStatic(w.map, u);
  removeStatusKey(w, u, 'sky_u');
  emit(w, { e: 'skyLand', u: u.id, x: R(u.x), y: R(u.y), r: sk.radius });
  zone(w, { k: 'crack', team: u.teamId, owner: u.id, x: u.x, y: u.y, r: sk.radius, dur: sk.crackDur });
  for (const t of foes(w, u)) {
    if (Math.hypot(t.x - u.x, t.y - u.y) > sk.radius + t.radius) continue;
    dmg(w, u, t, sk.dmg, 'phys', 's3');
    if (t.dead) continue;
    const s = applyStatus(w, t, { type: 'knockup', key: 'knockup', dur: sk.knockup, src: u.id, data: { pin: true } });
    if (s) quake(w, u, t);
  }
}
/** 撞墙附加：冲撞击退撞上障碍时追加眩晕 */
export function ramSlamExtra(w, u, f) {
  if (!f.slam || !f.slam.extra) return false;
  const s = u.statuses.find(x => x.key === 'stun');
  if (s) { s.remaining += f.slam.extra; s.dur += f.slam.extra; }
  else applyStatus(w, u, { type: 'stun', key: 'stun', dur: f.slam.extra, src: f.src });
  emit(w, { e: 'ramSlam', u: u.id, x: R(u.x), y: R(u.y) });
  recompute(w, u);
  return true;
}

// ---------------- 计时 / 区域 ----------------
export function tickHero2(w, u, dt, rate, cdS1) {
  if (u.heroId === 'yesuo') {
    const s1 = SK('yesuo', 's1');
    u.lockT = Math.max(0, (u.lockT || 0) - dt);
    if (u.charges < s1.charges) {
      const inAbyss = w.zones.some(z => z.k === 'abyss' && z.owner === u.id && Math.hypot(u.x - z.x, u.y - z.y) <= z.r);
      u.chargeT -= dt * rate * (inAbyss ? SK('yesuo', 's3').s1RechargeMult : 1);
      if (u.chargeT <= 0) { u.charges++; u.chargeT = u.charges < s1.charges ? cdS1 : 0; emit(w, { e: 'charge', u: u.id, n: u.charges }); }
    } else u.chargeT = 0;
    if (w.debug.infiniteCd) { u.charges = s1.charges; u.chargeT = 0; }
    u.cds.s1 = u.charges > 0 ? u.lockT : Math.max(u.chargeT, u.lockT);
    if (u.charges <= 0) u.cdMax.s1 = cdS1;
    if (u.dart) {
      const t = u.dart.tid ? getUnit(w, u.dart.tid) : null;
      if (t && !t.dead) { u.dart.x = t.x; u.dart.y = t.y; }
      if (w.time > u.dart.until || (u.dart.tid && (!t || t.dead))) { u.dart = null; emit(w, { e: 'dartEnd', u: u.id }); }
    }
  } else if (u.passiveId === 'stoneBody') {
    const p = PAS('panyue', 'stoneBody');
    if (!u.shields.some(s => s.src === 'stoneBody') && w.time - (u.lastHeroDmgAt ?? -99) >= p.idle) {
      addShield(w, u, u.maxHp * p.shieldPct, 9999, 'stoneBody'); emit(w, { e: 'stoneUp', u: u.id, r: 'idle' });
    }
  }
}
/** 磐石之躯：受控时补满岩甲（每 12 秒一次） */
export function stoneOnCC(w, u) {
  if (u.passiveId !== 'stoneBody' || u.dead) return;
  const p = PAS('panyue', 'stoneBody');
  if (w.time < (u.stoneIcd ?? -99)) return;
  u.stoneIcd = w.time + p.icd;
  u.shields = u.shields.filter(s => s.src !== 'stoneBody');
  addShield(w, u, u.maxHp * p.shieldPct, 9999, 'stoneBody');
  emit(w, { e: 'stoneUp', u: u.id, r: 'cc' });
}

export function updateZones(w) {
  if (!w.zones || !w.zones.length) return;
  const keep = [];
  for (const z of w.zones) {
    z.t += DT;
    const owner = getUnit(w, z.owner);
    if (ZONE4.has(z.k)) { if (!z.gone) updateZone4(w, z, owner); if (z.t < z.dur - 1e-9 && !z.gone) keep.push(z); continue; }
    if (ZONE5.has(z.k)) { if (!z.gone) updateZone5(w, z, owner); if (z.t < z.dur - 1e-9 && !z.gone) keep.push(z); continue; }
    if (ZONE3.has(z.k)) { if (!z.gone) updateZone3(w, z, owner); if (z.t < z.dur - 1e-9 && !z.gone) keep.push(z); continue; }
    const inside = owner ? foes(w, owner).filter(t => Math.hypot(t.x - z.x, t.y - z.y) <= z.r + t.radius * 0.5) : [];
    if (z.k === 'pool') {
      const sk = SK('yesuo', 's1');
      for (const t of inside) applyStatus(w, t, { type: 'slow', key: 'z_pool', pct: sk.poolSlow, dur: 0.2, src: z.owner, quiet: true });
      if (owner && !owner.dead && Math.hypot(owner.x - z.x, owner.y - z.y) <= z.r + owner.radius * 0.5) applyStatus(w, owner, { type: 'haste', key: 'z_poolH', pct: sk.poolHaste, dur: 0.2, src: owner.id, quiet: true });
    } else if (z.k === 'abyss') {
      const sk = SK('yesuo', 's3');
      for (const t of inside) applyStatus(w, t, { type: 'slow', key: 'z_abyss', pct: sk.slow, dur: 0.2, src: z.owner, quiet: true });
      z.pt += DT;
      if (z.pt >= sk.pullEvery - 1e-9 && z.t < z.dur - 1e-6) {
        z.pt -= sk.pullEvery;
        const ids = [];
        for (const t of inside) {
          if (t.fixed || t.flags.unstoppable || t.forced || t.dash) continue;
          const dx = z.x - t.x, dy = z.y - t.y, d = Math.hypot(dx, dy);
          if (d < 4) continue;
          const s = Math.min(sk.pullDist, d - 2);
          sweepMove(w.map, t, dx / d * s, dy / d * s);
          ids.push(t.id);
        }
        if (ids.length) emit(w, { e: 'abyssPull', z: z.id, x: R(z.x), y: R(z.y), ids });
      }
      if (z.t >= z.dur - 1e-9) {
        const ids = [];
        if (owner) for (const t of inside) {
          ids.push(t.id);
          dmg(w, owner, t, sk.collapseDmg, 'phys', 's3');
          if (!t.dead) { applyStatus(w, t, { type: 'stun', key: 'stun', dur: sk.stun, src: owner.id }); shadowStack(w, owner, t); }
        }
        emit(w, { e: 'abyssCollapse', u: z.owner, x: R(z.x), y: R(z.y), r: z.r, ids });
      }
    } else if (z.k === 'crack') {
      const sk = SK('panyue', 's3');
      for (const t of inside) applyStatus(w, t, { type: 'slow', key: 'z_crack', pct: sk.crackSlow, dur: 0.2, src: z.owner, quiet: true });
    }
    if (z.t < z.dur - 1e-9) keep.push(z);
  }
  w.zones = keep.filter(z => !z.gone);
}
export const zoneSnap = w => (w.zones || []).map(z => [z.id, z.k, z.team, R(z.x), R(z.y), z.r, r2(z.t), z.dur]);
