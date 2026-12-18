// v1.13 新英雄：黄铜时计师「时砂」/ 朱砂折纸师「折纸」/ 霓虹傀儡师「傀匠」——技能、被动、弹道、位移与区域逻辑
import { DT, emit, norm, segPointDist, enemiesOf, getUnit, clamp } from './core.js';
import { applyStatus, addShield } from './statusSystem.js';
import { resolveStatic, inBounds, pillarsNear } from './physics.js';
import { brushAt } from '../config/maps.js';
import { HEROES } from '../config/heroes/index.js';

export const HERO4_KINDS = new Set(['pendulum', 'rewind', 'stasisField', 'foldScreen', 'paperGlide', 'thousandCranes', 'deployPuppet', 'tripwire', 'puppetOverload']);
export const BASIC4 = new Set(['timeDart', 'paperBlade', 'arcPulse']);
export const PROJ4 = new Set(['tdart', 'pend', 'pblade', 'crane', 'gcrane']);
export const ZONE4 = new Set(['stasis', 'screen', 'trip', 'puppet', 'overload']);
export const HERO4_IDS = new Set(['shisha', 'zhezhi', 'kuijiang']);
const SK = (h, slot) => HEROES[h].skills.find(s => s.slot === slot);
const PAS = (h, id) => HEROES[h].passives.find(p => p.id === id);
const r2 = v => Math.round(v * 100) / 100;
const R = v => Math.round(v);
const d2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const foes = (w, u) => enemiesOf(w, u).filter(e => !e.dead && !e.flags.untargetable && !e.structure);
const allyHeroes = (w, team) => w.units.filter(o => !o.dead && !o.npc && o.teamId === team);
const dmgType = u => (u.heroId === 'zhezhi' ? 'phys' : 'magic');
const hit = (w, src, t, a, slot) => w.fx.dealDamage(w, src, t, a, dmgType(src), { kind: slot === 'basic' ? 'basic' : 'skill', slot });
function safeSpot(map, x, y, r) { return inBounds(map, x, y, r) && !resolveStatic(map, { x, y, radius: r }); }
function landSafe(w, u, dirX, dirY) {
  if (safeSpot(w.map, u.x, u.y, u.radius)) return;
  const n = norm(dirX, dirY);
  for (let s = 6; s <= 640; s += 6) {
    for (const sg of [1, -1]) { const x = u.x + n.x * s * sg, y = u.y + n.y * s * sg; if (safeSpot(w.map, x, y, u.radius)) { u.x = x; u.y = y; return; } }
  }
  resolveStatic(w.map, u);
}
function zone(w, z) { z.id = w.nextId++; z.t = 0; z.pt = 0; w.zones.push(z); return z; }
const screensOf = (w, team) => w.zones.filter(z => z.k === 'screen' && z.team === team && !z.gone);
const puppetOf = (w, u) => w.zones.find(z => z.k === 'puppet' && z.owner === u.id && !z.gone) || null;
/** 线段相交：返回交点参数（沿 a→b 的比例），不相交返回 -1 */
function segHit(ax, ay, bx, by, cx, cy, dx, dy) {
  const r1x = bx - ax, r1y = by - ay, r2x = dx - cx, r2y = dy - cy, den = r1x * r2y - r1y * r2x;
  if (Math.abs(den) < 1e-9) return -1;
  const t = ((cx - ax) * r2y - (cy - ay) * r2x) / den, s = ((cx - ax) * r1y - (cy - ay) * r1x) / den;
  return t >= 0 && t <= 1 && s >= 0 && s <= 1 ? t : -1;
}
const screenEnds = z => { const px = -z.ay, py = z.ax, h = z.len / 2; return [z.x - px * h, z.y - py * h, z.x + px * h, z.y + py * h]; };

// ---------------- 施法入口 ----------------
/** 释放技能时的英雄被动（傀匠过载电容 / 折纸纸翼轻身）；skillRunner 在其他英雄施法后调用 */
export function hero4CastPassive(w, u) {
  if (u.npc || u.dead) return;
  if (u.heroId === 'kuijiang' && u.passiveId === 'overcharge') { const p = PAS('kuijiang', 'overcharge'); addShield(w, u, p.shield, p.dur, 'overcharge'); }
  if (u.heroId === 'zhezhi' && u.passiveId === 'paperStep') { const p = PAS('zhezhi', 'paperStep'); applyStatus(w, u, { type: 'haste', key: 'paperH', pct: p.ms, dur: p.dur, src: u.id, quiet: true }); }
}
export function startHero4(w, u, slot, sk, dir, rawX, rawY, cd) {
  const k = sk.kind;
  if (k === 'paperGlide' && !u.flags.canDash) return false;
  let dist = 0;
  if (sk.aim === 'point') {
    const m = Math.hypot(rawX || 0, rawY || 0);
    if (m > 1e-3) dist = sk.minRange + (sk.range - sk.minRange) * clamp((m - 0.25) / 0.75, 0, 1);
    else {
      let best = null, bd = sk.range + 80;
      for (const e of foes(w, u)) { if (e.npc && !e.neutral) continue; const d = d2(e, u) + (e.npc ? 400 : 0); if (d < bd) { bd = d; best = e; } }
      dist = best ? clamp(d2(best, u), sk.minRange, sk.range) : (k === 'foldScreen' || k === 'puppetOverload' || k === 'deployPuppet' ? Math.min(sk.range, 260) : sk.range * 0.7);
    }
  }
  if (u.heroId === 'kuijiang') hero4CastPassive(w, u);
  u.cds[slot] = w.debug.infiniteCd ? 0 : cd; u.cdMax[slot] = cd;
  const moveMult = k === 'paperGlide' ? 0 : (k === 'rewind' || k === 'tripwire') ? 1 : 0.3;
  u.cast = { slot, kind: k, phase: 'windup', t: 0, windup: sk.windup || 0, ax: dir.x, ay: dir.y, dist, moveMult, hit: [], refunded: false, countered: false };
  emit(w, { e: 'cast', u: u.id, slot, ax: r2(dir.x), ay: r2(dir.y), d: R(dist) });
  hero4CastPassive(w, u);
  return true;
}

export function updateCast4(w, u, c, sk) {
  if (!HERO4_KINDS.has(c.kind)) return false;
  if (c.phase === 'windup' && c.t >= c.windup - 1e-9) {
    c.phase = 'recovery';
    switch (c.kind) {
      case 'paperGlide': {
        c.phase = 'active';
        spawnCrane(w, u, u.x, u.y, c.ax, c.ay, 'gcrane');
        u.dash = { kind: 's2', dirX: c.ax, dirY: c.ay, speed: sk.speed, remaining: sk.dist, cast: c, glide: true };
        emit(w, { e: 'glide', u: u.id, ax: r2(c.ax), ay: r2(c.ay) });
        return true;
      }
      case 'pendulum':
        w.projectiles.push({ id: w.nextId++, kind: 'pend', slot: 's1', team: u.teamId, owner: u.id, x: u.x, y: u.y, dirX: c.ax, dirY: c.ay, speed: sk.speed, range: sk.range, width: sk.width, travel: 0, hit: [], phase: 'out', hover: 0 });
        emit(w, { e: 'pendulum', u: u.id, ax: r2(c.ax), ay: r2(c.ay) });
        break;
      case 'rewind': rewind(w, u, sk); break;
      case 'stasisField': { const x = u.x + c.ax * c.dist, y = u.y + c.ay * c.dist; zone(w, { k: 'stasis', team: u.teamId, owner: u.id, x, y, r: sk.radius, dur: sk.warn + sk.dur, warn: sk.warn, lag: {} }); emit(w, { e: 'stasisCast', u: u.id, x: R(x), y: R(y) }); break; }
      case 'foldScreen': {
        const x = u.x + c.ax * c.dist, y = u.y + c.ay * c.dist;
        for (const o of screensOf(w, u.teamId)) if (o.owner === u.id) o.gone = true;
        zone(w, { k: 'screen', team: u.teamId, owner: u.id, x, y, ax: c.ax, ay: c.ay, r: sk.len / 2, len: sk.len, thick: sk.thick, dur: sk.dur, inside: [] });
        emit(w, { e: 'screenUp', u: u.id, x: R(x), y: R(y) });
        break;
      }
      case 'thousandCranes': {
        const base = Math.atan2(c.ay, c.ax), fan = sk.fan * Math.PI / 180;
        for (let i = 0; i < sk.count; i++) { const a = base + (i / (sk.count - 1) - 0.5) * fan; spawnCrane(w, u, u.x + Math.cos(a) * u.radius, u.y + Math.sin(a) * u.radius, Math.cos(a), Math.sin(a), 'crane'); }
        emit(w, { e: 'cranes', u: u.id, ax: r2(c.ax), ay: r2(c.ay) });
        break;
      }
      case 'deployPuppet': deployPuppet(w, u, u.x + c.ax * c.dist, u.y + c.ay * c.dist, sk); break;
      case 'tripwire': tripwire(w, u, sk); break;
      case 'puppetOverload': {
        let p = puppetOf(w, u);
        if (!p) { deployPuppet(w, u, u.x + c.ax * c.dist, u.y + c.ay * c.dist, SK('kuijiang', 's1'), true); p = puppetOf(w, u); }
        if (p) { zone(w, { k: 'overload', team: u.teamId, owner: u.id, x: p.x, y: p.y, r: sk.radius, dur: sk.warn, pid: p.id }); emit(w, { e: 'overloadWarn', u: u.id, x: R(p.x), y: R(p.y) }); }
        break;
      }
    }
  } else if (c.phase === 'active') { if (!u.dash) u.cast = null; }
  else if (c.phase === 'recovery' && c.t >= c.windup + (sk.recovery || 0.1) - 1e-9) u.cast = null;
  return true;
}

// ======================= 时砂 =======================
function echoOf(u) {
  const H = u.hist || [];
  const want = 2.5;
  for (let i = H.length - 1; i >= 0; i--) if (H[i].age >= want - 1e-6) return H[i];
  return H.length ? H[0] : null;
}
function shock(w, u, x, y, r, dmg, slot, ev) {
  const ids = [];
  for (const t of foes(w, u)) if (d2(t, { x, y }) <= r + t.radius) { ids.push(t.id); hit(w, u, t, dmg, slot); }
  emit(w, { e: ev, u: u.id, x: R(x), y: R(y), r, ids });
}
function rewind(w, u, sk) {
  const e = echoOf(u), x0 = u.x, y0 = u.y;
  shock(w, u, x0, y0, sk.radius, sk.dmg, 's2', 'rewindWave');
  if (e) { u.x = e.x; u.y = e.y; landSafe(w, u, e.x - x0, e.y - y0); }
  const lost = (u.loss || []).filter(l => w.time - l.t <= 2.5 + 1e-6).reduce((s, l) => s + l.a, 0);
  const heal = lost * sk.healPct;
  if (heal > 0 && !u.dead) { const b = u.hp; u.hp = Math.min(u.maxHp, u.hp + heal); if (u.hp - b >= 1) emit(w, { e: 'heal', u: u.id, a: R(u.hp - b) }); }
  u.loss = [];
  shock(w, u, u.x, u.y, sk.radius, sk.dmg, 's2', 'rewindWave');
  if (u.passiveId === 'chronoLoop') { const c = PAS('shisha', 'chronoLoop').cdr; u.cds.s1 = Math.max(0, u.cds.s1 - c); u.cds.s3 = Math.max(0, u.cds.s3 - c); }
  emit(w, { e: 'rewind', u: u.id, x0: R(x0), y0: R(y0), x: R(u.x), y: R(u.y) });
}
function clockMark(w, u, t) {
  if (t.dead || t.structure) return;
  const b = HEROES.shisha.basic, s = t.statuses.find(x => x.key === 'clockMark' && x.src === u.id);
  let n;
  if (s) { s.data.n++; s.remaining = b.markDur; n = s.data.n; }
  else { applyStatus(w, t, { type: 'clockMark', key: 'clockMark', dur: b.markDur, src: u.id, data: { n: 1 }, quiet: true }); n = 1; }
  if (n >= b.stacks) {
    const m = t.statuses.find(x => x.key === 'clockMark' && x.src === u.id); if (m) m.data.n = 0;
    (w.clockBombs || (w.clockBombs = [])).push({ owner: u.id, tid: t.id, at: w.time + b.delay });
    emit(w, { e: 'clockArm', u: u.id, t: t.id, x: R(t.x), y: R(t.y), d: b.delay });
  }
}
function updateClockBombs(w) {
  if (!w.clockBombs || !w.clockBombs.length) return;
  const b = HEROES.shisha.basic, keep = [];
  for (const cb of w.clockBombs) {
    if (w.time < cb.at) { keep.push(cb); continue; }
    const u = getUnit(w, cb.owner), t = getUnit(w, cb.tid);
    if (!u || !t || t.dead) continue;
    const ids = [];
    for (const o of foes(w, u)) if (d2(o, t) <= b.burstR + o.radius) { ids.push(o.id); hit(w, u, o, b.burst, 'basic'); }
    emit(w, { e: 'clockBurst', u: u.id, x: R(t.x), y: R(t.y), r: b.burstR, ids });
  }
  w.clockBombs = keep;
}
/** 停摆钟域：敌方弹道在圈内减速（由 updateProjectiles 调用，返回速度倍率） */
export function projSpeedMult4(w, p) {
  if (!w.zones) return 1;
  for (const z of w.zones) if (z.k === 'stasis' && !z.gone && z.team !== p.team && z.t >= z.warn && Math.hypot(p.x - z.x, p.y - z.y) <= z.r) return SK('shisha', 's3').projSlow;
  return 1;
}
/** 停摆钟域：记录滞后伤害（dealDamage 调用） */
export function onDamaged4(w, t, dealt, opt = {}) {
  if (!(dealt > 0) || opt.lagSettle) return;
  if (t.heroId === 'shisha') (t.loss || (t.loss = [])).push({ t: w.time, a: dealt });
  if (!w.zones || t.npc && t.structure) return;
  for (const z of w.zones) {
    if (z.k !== 'stasis' || z.gone || z.team === t.teamId || z.t < z.warn) continue;
    if (d2(t, z) <= z.r + t.radius) { z.lag[t.id] = (z.lag[t.id] || 0) + dealt * SK('shisha', 's3').lag; break; }
  }
}

// ======================= 折纸 =======================
/** 折纸的弹道穿过己方屏风：折光增幅 */
function screenAmp(w, p) {
  if (p.amped) return;
  for (const z of screensOf(w, p.team)) {
    const [ax, ay, bx, by] = screenEnds(z);
    if (segHit(p.px, p.py, p.x, p.y, ax, ay, bx, by) >= 0 || segPointDist(p.x, p.y, ax, ay, bx, by) <= z.thick / 2) {
      const sk = SK('zhezhi', 's1');
      p.amped = true; p.range *= sk.rangeMult; p.speed *= sk.speedMult;
      emit(w, { e: 'screenAmp', id: p.id, x: R(p.x), y: R(p.y) });
      return;
    }
  }
}
function ampMult(p) { return p.amped ? 1 + SK('zhezhi', 's1').amp : 1; }
function spawnCrane(w, u, x, y, dx, dy, kind) {
  const sk = kind === 'crane' ? SK('zhezhi', 's3') : SK('zhezhi', 's2');
  const p = { id: w.nextId++, kind, slot: kind === 'crane' ? 's3' : 's2', team: u.teamId, owner: u.id, x, y, dirX: dx, dirY: dy, speed: kind === 'crane' ? sk.speed : sk.craneSpeed, range: kind === 'crane' ? sk.range : sk.craneSpeed * sk.craneLife, width: kind === 'crane' ? sk.width : 36, travel: 0, hit: [], bounce: 0, px: x, py: y };
  w.projectiles.push(p);
  if (kind === 'gcrane') emit(w, { e: 'gcrane', u: u.id, x: R(x), y: R(y) });
  return p;
}

// ======================= 傀匠 =======================
function deployPuppet(w, u, tx, ty, sk, instant = false) {
  let p = puppetOf(w, u);
  const from = p ? { x: p.x, y: p.y } : { x: u.x, y: u.y };
  if (!p) p = zone(w, { k: 'puppet', team: u.teamId, owner: u.id, x: u.x, y: u.y, r: 26, dur: sk.life });
  p.dur = Math.max(p.dur, p.t + sk.life);
  p.mv = instant ? null : { x0: from.x, y0: from.y, x1: tx, y1: ty, hit: [] };
  if (instant) { p.x = tx; p.y = ty; }
  if (!safeSpot(w.map, tx, ty, 20)) { /* 落点在岩壁内：飞行结束时修正 */ }
  emit(w, { e: 'puppetThrow', u: u.id, x0: R(from.x), y0: R(from.y), x: R(tx), y: R(ty) });
}
function tripwire(w, u, sk) {
  const p = puppetOf(w, u);
  const allies = allyHeroes(w, u.teamId);
  if (!p) {
    const a = u.facing || 0;
    deployPuppet(w, u, u.x + Math.cos(a + Math.PI / 2) * 90, u.y + Math.sin(a + Math.PI / 2) * 90, SK('kuijiang', 's1'), true);
    for (const h of allies) if (d2(h, u) <= sk.allyR) addShield(w, h, sk.shield, sk.shieldDur, 'tripwire');
    emit(w, { e: 'tripShield', u: u.id });
    return;
  }
  zone(w, { k: 'trip', team: u.teamId, owner: u.id, x: u.x, y: u.y, x2: p.x, y2: p.y, pid: p.id, r: sk.width / 2, dur: sk.warn + sk.dur, warn: sk.warn, hit: [], shielded: false });
  emit(w, { e: 'tripCast', u: u.id });
}

// ---------------- 普攻 ----------------
export function fireBasic4(w, u, c) {
  const b = HEROES[u.heroId].basic;
  if (b.kind === 'arcPulse') { arcPulse(w, u, c, b); return; }
  const kind = b.kind === 'timeDart' ? 'tdart' : 'pblade';
  const x = u.x + c.ax * u.radius, y = u.y + c.ay * u.radius;
  w.projectiles.push({ id: w.nextId++, kind, slot: 'basic', team: u.teamId, owner: u.id, x, y, dirX: c.ax, dirY: c.ay, speed: b.speed, range: b.range, width: b.width, travel: 0, hit: [], px: x, py: y });
  emit(w, { e: kind === 'tdart' ? 'timeDart' : 'paperBlade', u: u.id, ax: r2(c.ax), ay: r2(c.ay) });
}
function arcTo(w, src, from, t, dmg, sub) {
  hit(w, src, t, dmg, 'basic');
  emit(w, { e: sub ? 'subArc' : 'arcPulse', u: src.id, t: t.id, x0: R(from.x), y0: R(from.y), x: R(t.x), y: R(t.y) });
}
function arcPulse(w, u, c, b) {
  let best = null, bd = b.range;
  for (const t of foes(w, u)) { const d = d2(t, u) - t.radius; if (d > bd) continue; const a = Math.atan2(t.y - u.y, t.x - u.x) - Math.atan2(c.ay, c.ax); if (Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) > 0.9 && d > 80) continue; if (d < bd) { bd = d; best = t; } }
  emit(w, { e: 'arcCast', u: u.id, ax: r2(c.ax), ay: r2(c.ay) });
  if (best) arcTo(w, u, u, best, b.dmg, false);
  const p = puppetOf(w, u);
  if (!p) return;
  const amp = u.passiveId === 'relayCore' ? 1 + PAS('kuijiang', 'relayCore').subAmp : 1;
  let sb = null, sd = b.subRange;
  for (const t of foes(w, u)) { if (t === best && foes(w, u).length > 1) continue; const d = d2(t, p); if (d < sd) { sd = d; sb = t; } }
  if (!sb && best && d2(best, p) <= b.subRange + 120) sb = best;
  if (!sb) {                                        // 同方向：傀儡前方的线段
    let bt = b.subRange;
    for (const t of foes(w, u)) { const along = (t.x - p.x) * c.ax + (t.y - p.y) * c.ay; if (along > 0 && along < bt && segPointDist(t.x, t.y, p.x, p.y, p.x + c.ax * b.subRange, p.y + c.ay * b.subRange) < b.width / 2 + t.radius) { bt = along; sb = t; } }
  }
  if (sb) arcTo(w, u, p, sb, b.subDmg * amp, true);
}

// ---------------- 弹道推进 ----------------
function wallBlock(w, p, x0, y0, len) {
  for (const pl of pillarsNear(w.map, x0, y0)) {
    if (segPointDist(pl.x, pl.y, x0, y0, x0 + p.dirX * len, y0 + p.dirY * len) <= pl.r) {
      let s = 0; while (s < len && Math.hypot(x0 + p.dirX * s - pl.x, y0 + p.dirY * s - pl.y) > pl.r) s += 3;
      return { s, nx: 0, ny: 0, pl };
    }
  }
  return null;
}
function firstTarget(w, p, x0, y0, x1, y1, extra) {
  let best = null, bt = 1e9;
  for (const t of w.units) {
    if (t.dead || t.teamId === p.team || t.flags.untargetable || p.hit.includes(t.id)) continue;
    if (extra && !extra(t)) continue;
    if (segPointDist(t.x, t.y, x0, y0, x1, y1) > p.width / 2 + t.radius) continue;
    const along = (t.x - x0) * p.dirX + (t.y - y0) * p.dirY;
    if (along < bt) { bt = along; best = t; }
  }
  return best;
}
export function stepProj4(w, p) {
  const owner = getUnit(w, p.owner);
  if (!owner) return false;
  p.px = p.x; p.py = p.y;
  if (p.kind === 'pend') return stepPendulum(w, p, owner);
  const sm = projSpeedMult4(w, p);
  if (p.kind === 'gcrane') {                                   // 追踪千纸鹤
    let best = null, bd = SK('zhezhi', 's2').seekR;
    for (const t of foes(w, owner)) { const d = d2(t, p); if (d < bd && !(t.hid)) { bd = d; best = t; } }
    if (best) { const n = norm(best.x - p.x, best.y - p.y), k = 0.18; const m = norm(p.dirX * (1 - k) + n.x * k, p.dirY * (1 - k) + n.y * k); p.dirX = m.x; p.dirY = m.y; }
  }
  let len = Math.min(p.speed * sm * DT, p.range - p.travel);
  const x0 = p.x, y0 = p.y;
  const crane = p.kind === 'crane';
  const wb = crane ? wallAhead(w, p, x0, y0, len) : wallBlock(w, p, x0, y0, len);
  let bounceAt = null;
  if (wb) { len = Math.min(len, wb.s); bounceAt = wb; }
  if (crane && p.bounce < SK('zhezhi', 's3').maxBounce) {    // 屏风反弹（敌我屏风均可）
    for (const z of w.zones) {
      if (z.k !== 'screen' || z.gone) continue;
      const [ax, ay, bx, by] = screenEnds(z);
      const tt = segHit(x0, y0, x0 + p.dirX * len, y0 + p.dirY * len, ax, ay, bx, by);
      if (tt >= 0 && tt * len > 1) { len = tt * len; bounceAt = { screen: z }; }
    }
  }
  const x1 = x0 + p.dirX * len, y1 = y0 + p.dirY * len;
  const tgt = firstTarget(w, p, x0, y0, x1, y1);
  if (tgt) {
    p.x = tgt.x; p.y = tgt.y;
    if (p.kind === 'tdart') { hit(w, owner, tgt, HEROES.shisha.basic.dmg, 'basic'); clockMark(w, owner, tgt); emit(w, { e: 'tdartHit', u: owner.id, t: tgt.id, x: R(tgt.x), y: R(tgt.y) }); return false; }
    if (p.kind === 'pblade') {
      p.x = tgt.x; p.y = tgt.y; screenAmp(w, p);
      const b = HEROES.zhezhi.basic;
      hit(w, owner, tgt, b.dmg * ampMult(p), 'basic');
      emit(w, { e: 'pbladeHit', u: owner.id, t: tgt.id, x: R(tgt.x), y: R(tgt.y) });
      let nb = null, nd = b.bounceR;
      for (const o of foes(w, owner)) { if (o === tgt || o.hid) continue; const d = d2(o, tgt); if (d < nd) { nd = d; nb = o; } }
      if (nb) {
        const mult = owner.passiveId === 'origamiEdge' ? PAS('zhezhi', 'origamiEdge').bounceDmg : b.bounceDmg;
        hit(w, owner, nb, b.dmg * mult * ampMult(p), 'basic');
        emit(w, { e: 'pbladeBounce', u: owner.id, x0: R(tgt.x), y0: R(tgt.y), x: R(nb.x), y: R(nb.y), t: nb.id });
      }
      return false;
    }
    // 千纸鹤：穿透（每个目标只命中一次）
    p.hit.push(tgt.id);
    const dmg = p.kind === 'crane' ? SK('zhezhi', 's3').dmg : SK('zhezhi', 's2').dmg;
    if (p.kind === 'gcrane') {
      for (const o of foes(w, owner)) if (d2(o, tgt) <= SK('zhezhi', 's2').craneR + o.radius) hit(w, owner, o, dmg * ampMult(p), 's2');
      emit(w, { e: 'craneBoom', u: owner.id, x: R(tgt.x), y: R(tgt.y), r: SK('zhezhi', 's2').craneR });
      return false;
    }
    hit(w, owner, tgt, dmg * ampMult(p), 's3');
    emit(w, { e: 'craneHit', u: owner.id, t: tgt.id, x: R(tgt.x), y: R(tgt.y) });
  }
  p.x = x1; p.y = y1; p.travel += len;
  if (p.kind === 'pblade') screenAmp(w, p);
  if (crane && p.kind === 'crane') screenAmp(w, p);
  if (bounceAt && crane) {                                   // 真实物理反弹
    let nx, ny;
    if (bounceAt.screen) { nx = bounceAt.screen.ax; ny = bounceAt.screen.ay; }
    else { nx = bounceAt.nx; ny = bounceAt.ny; }
    const dot = p.dirX * nx + p.dirY * ny;
    p.dirX -= 2 * dot * nx; p.dirY -= 2 * dot * ny;
    if (p.dirX * nx + p.dirY * ny < 0) { p.dirX *= -1; p.dirY *= -1; }   // 保证离开表面
    p.x += p.dirX * 3; p.y += p.dirY * 3;
    p.bounce++; p.hit = [];
    p.range += SK('zhezhi', 's3').speed * SK('zhezhi', 's3').bounceExt;
    emit(w, { e: 'craneBounce', id: p.id, x: R(p.x), y: R(p.y), n: p.bounce });
    return true;
  }
  if ((wb && !crane) || p.travel >= p.range - 1e-6) {
    if (p.kind === 'gcrane') { for (const o of foes(w, owner)) if (d2(o, p) <= SK('zhezhi', 's2').craneR + o.radius) hit(w, owner, o, SK('zhezhi', 's2').dmg * ampMult(p), 's2'); emit(w, { e: 'craneBoom', u: owner.id, x: R(p.x), y: R(p.y), r: SK('zhezhi', 's2').craneR }); }
    else emit(w, { e: 'projEnd', id: p.id, x: R(p.x), y: R(p.y), b: wb ? 1 : 0, k: p.kind });
    return false;
  }
  if (wb && crane) return false;                              // 反弹次数用尽
  if (!inBounds(w.map, p.x, p.y, 0)) return false;
  return true;
}
/** 墙体 / 地图边界：返回碰撞距离与反弹法线 */
function wallAhead(w, p, x0, y0, len) {
  let best = null;
  for (const pl of pillarsNear(w.map, x0, y0)) {
    if (segPointDist(pl.x, pl.y, x0, y0, x0 + p.dirX * len, y0 + p.dirY * len) > pl.r) continue;
    let s = 0; while (s < len && Math.hypot(x0 + p.dirX * s - pl.x, y0 + p.dirY * s - pl.y) > pl.r) s += 3;
    if (!best || s < best.s) { const n = norm(x0 + p.dirX * s - pl.x, y0 + p.dirY * s - pl.y); best = { s, nx: n.x || 1, ny: n.y }; }
  }
  const x1 = x0 + p.dirX * len, y1 = y0 + p.dirY * len, m = w.map.rect;
  if (m) {
    if (Math.abs(x1) > m.hw - 6 && (!best || len < best.s)) best = { s: Math.max(0, len - 3), nx: x1 > 0 ? -1 : 1, ny: 0 };
    if (Math.abs(y1) > m.hh - 6 && (!best || len < best.s)) best = { s: Math.max(0, len - 3), nx: 0, ny: y1 > 0 ? -1 : 1 };
  } else if (Math.hypot(x1, y1) > w.map.radius - 6 && (!best || len < best.s)) {
    const n = norm(-x1, -y1); best = { s: Math.max(0, len - 3), nx: n.x, ny: n.y };
  }
  return best;
}
function stepPendulum(w, p, owner) {
  const sk = SK('shisha', 's1');
  if (p.phase === 'hover') {
    p.hover += DT;
    if (p.hover >= sk.hover) { p.phase = 'back'; p.hit = []; emit(w, { e: 'pendBack', id: p.id, x: R(p.x), y: R(p.y) }); }
    return true;
  }
  let dx = p.dirX, dy = p.dirY, step = sk.speed * (p.phase === 'back' ? 1.25 : 1) * DT;
  if (p.phase === 'back') { const n = norm(owner.x - p.x, owner.y - p.y); dx = n.x; dy = n.y; p.dirX = dx; p.dirY = dy; if (n.d <= step + owner.radius) { emit(w, { e: 'pendEnd', x: R(owner.x), y: R(owner.y) }); return false; } }
  const x0 = p.x, y0 = p.y;
  p.x += dx * step; p.y += dy * step;
  if (p.phase === 'out') { p.travel += step; if (p.travel >= p.range) { p.phase = 'hover'; p.hover = 0; } }
  for (const t of foes(w, owner)) {
    if (p.hit.includes(t.id)) continue;
    if (segPointDist(t.x, t.y, x0, y0, p.x, p.y) > p.width / 2 + t.radius) continue;
    p.hit.push(t.id);
    hit(w, owner, t, p.phase === 'back' ? sk.backDmg : sk.dmg, 's1');
    if (p.phase === 'back' && !t.dead && !t.structure) applyStatus(w, t, { type: 'slow', key: 'slow_pend', pct: sk.slowPct, dur: sk.slowDur, src: owner.id });
    emit(w, { e: 'pendHit', u: owner.id, t: t.id, x: R(t.x), y: R(t.y), b: p.phase === 'back' ? 1 : 0 });
  }
  return true;
}

// ---------------- 每帧 ----------------
export function tickHero4(w, u) {
  if (u.heroId === 'shisha' && !u.dead) {
    const H = u.hist || (u.hist = []);
    H.push({ x: u.x, y: u.y, hp: u.hp, age: 0 });
    for (const h of H) h.age += DT;
    while (H.length > 2 && H[1].age > 2.6) H.shift();
    if (u.loss && u.loss.length) u.loss = u.loss.filter(l => w.time - l.t <= 3);
    if (u.passiveId === 'hourglassGuard') {
      const p = PAS('shisha', 'hourglassGuard');
      if (u.hp / u.maxHp < p.hpPct && w.time >= (u.hgAt ?? -99)) { u.hgAt = w.time + p.cd; applyStatus(w, u, { type: 'dmgReduce', key: 'hourglass', pct: p.reduce, dur: p.dur, src: u.id }); emit(w, { e: 'hourglass', u: u.id }); }
    }
  }
}
export function dashEnd4(w, u, d) { if (d.glide) landSafe(w, u, d.dirX, d.dirY); }
/** 傀儡视野：傀儡周围 / 傀儡所在草丛中的隐身敌人显形（lane.updateBrush 之后调用） */
export function puppetVision4(w) {
  const ps = (w.zones || []).filter(z => z.k === 'puppet' && !z.gone);
  if (!ps.length) return;
  const heroes = w.units.filter(u => !u.npc && !u.dead && u.hid);
  for (const h of heroes) {
    for (const p of ps) {
      if (p.team === h.teamId) continue;
      const owner = getUnit(w, p.owner);
      const vr = HEROES.kuijiang.trait.vision * (owner && owner.passiveId === 'relayCore' ? 1.2 : 1);
      const pb = w.map.brush ? brushAt(w.map, p.x, p.y) : -1;
      if (d2(h, p) < vr || (pb >= 0 && h.bush === pb)) { h.hid = false; break; }
    }
  }
}
export function updateHeroes4(w) { updateClockBombs(w); }

// ======================= 区域 =======================
export function updateZone4(w, z, owner) {
  const own = owner || null;
  const inside = (x, y, r) => (own ? foes(w, own) : w.units.filter(o => !o.dead && o.teamId !== z.team && !o.structure)).filter(t => d2(t, { x, y }) <= r + t.radius * 0.5);
  switch (z.k) {
    case 'stasis': {
      const sk = SK('shisha', 's3');
      if (z.t < z.warn) return;
      if (!z.on) { z.on = true; emit(w, { e: 'stasisOn', u: z.owner, x: R(z.x), y: R(z.y), r: z.r }); }
      const list = inside(z.x, z.y, z.r);
      if (z.t < z.dur - 1e-9) { for (const t of list) applyStatus(w, t, { type: 'slow', key: 'slow_stasis', pct: sk.slowPct, dur: 0.2, src: z.owner, quiet: true }); return; }
      const ids = [];
      if (own) for (const t of list) { ids.push(t.id); hit(w, own, t, sk.burst, 's3'); }
      if (own) for (const [id, amt] of Object.entries(z.lag)) { const t = getUnit(w, +id); if (t && !t.dead && amt > 0) { w.fx.dealDamage(w, own, t, amt, 'magic', { kind: 'zone', slot: 's3', lagSettle: true }); if (!ids.includes(t.id)) ids.push(t.id); } }
      emit(w, { e: 'stasisBoom', u: z.owner, x: R(z.x), y: R(z.y), r: z.r, ids });
      break;
    }
    case 'screen': {
      const sk = SK('zhezhi', 's1'), [ax, ay, bx, by] = screenEnds(z), now = [];
      for (const o of w.units) {
        if (o.dead || o.structure) continue;
        const near = segPointDist(o.x, o.y, ax, ay, bx, by) <= z.thick / 2 + o.radius;
        if (!near) continue;
        now.push(o.id);
        if (o.teamId === z.team && !o.npc) { if (!z.inside.includes(o.id)) applyStatus(w, o, { type: 'haste', key: 'screenH', pct: sk.allyHaste, dur: 1.2, src: z.owner, quiet: true }); }
        else if (o.teamId !== z.team) applyStatus(w, o, { type: 'slow', key: 'slow_screen', pct: sk.enemySlow, dur: 0.3, src: z.owner, quiet: true });
      }
      z.inside = now;
      break;
    }
    case 'puppet': {
      const T = HEROES.kuijiang.trait;
      if (!own || own.dead) { z.gone = true; return; }
      if (z.mv) {
        const M = z.mv, L = Math.hypot(M.x1 - M.x0, M.y1 - M.y0) || 1, sk = SK('kuijiang', 's1');
        M.s = Math.min(L, (M.s || 0) + sk.speed * DT);
        const px = z.x, py = z.y;
        z.x = M.x0 + (M.x1 - M.x0) * M.s / L; z.y = M.y0 + (M.y1 - M.y0) * M.s / L;
        for (const t of foes(w, own)) { if (M.hit.includes(t.id)) continue; if (segPointDist(t.x, t.y, px, py, z.x, z.y) <= 30 + t.radius) { M.hit.push(t.id); hit(w, own, t, sk.dmg, 's1'); if (!t.dead) applyStatus(w, t, { type: 'slow', key: 'slow_puppet', pct: sk.slowPct, dur: sk.slowDur, src: own.id }); } }
        if (M.s >= L) { z.mv = null; const o = { x: z.x, y: z.y, radius: 8 }; if (!safeSpot(w.map, z.x, z.y, 8)) { resolveStatic(w.map, o); z.x = o.x; z.y = o.y; } emit(w, { e: 'puppetLand', u: z.owner, x: R(z.x), y: R(z.y) }); }
      } else if (d2(z, own) > T.leash) {                       // 离主人太远：自动回收到身旁
        const n = norm(own.x - z.x, own.y - z.y); z.x += n.x * 600 * DT; z.y += n.y * 600 * DT;
      }
      break;
    }
    case 'trip': {
      const sk = SK('kuijiang', 's2'), pup = w.zones.find(q => q.id === z.pid && !q.gone);
      if (!own || own.dead || !pup) { z.gone = true; return; }
      z.x = own.x; z.y = own.y; z.x2 = pup.x; z.y2 = pup.y;
      if (z.t < z.warn) return;
      if (!z.shielded) {
        z.shielded = true;
        const mx = (z.x + z.x2) / 2, my = (z.y + z.y2) / 2;
        for (const h of allyHeroes(w, z.team)) if (h === own || segPointDist(h.x, h.y, z.x, z.y, z.x2, z.y2) <= sk.allyR || d2(h, { x: mx, y: my }) <= sk.allyR) addShield(w, h, sk.shield, sk.shieldDur, 'tripwire');
        emit(w, { e: 'tripOn', u: z.owner });
      }
      const mx = (z.x + z.x2) / 2, my = (z.y + z.y2) / 2;
      for (const t of foes(w, own)) {
        if (z.hit.includes(t.id) || segPointDist(t.x, t.y, z.x, z.y, z.x2, z.y2) > z.r + t.radius) continue;
        z.hit.push(t.id);
        hit(w, own, t, sk.dmg, 's2');
        if (t.dead) continue;
        applyStatus(w, t, { type: 'stun', key: 'stun', dur: sk.stun, src: own.id });
        if (!t.fixed) { const n = norm(mx - t.x, my - t.y); if (n.d > 10) applyStatus(w, t, { type: 'pull', key: 'pull', dur: 0.25, src: own.id, data: { dirX: n.x, dirY: n.y, dist: Math.min(n.d, 220) } }); }
        emit(w, { e: 'tripHit', u: z.owner, t: t.id, x: R(t.x), y: R(t.y) });
      }
      break;
    }
    case 'overload': {
      if (z.t < z.dur - 1e-9) {
        const pup = w.zones.find(q => q.id === z.pid && !q.gone); if (pup && !pup.mv) { z.x = pup.x; z.y = pup.y; }
        return;
      }
      const sk = SK('kuijiang', 's3'), pup = w.zones.find(q => q.id === z.pid && !q.gone), ids = [];
      for (const t of inside(z.x, z.y, z.r)) {
        ids.push(t.id);
        if (own) hit(w, own, t, sk.dmg, 's3');
        if (t.dead) continue;
        applyStatus(w, t, { type: 'stun', key: 'stun', dur: sk.stun, src: z.owner });
        if (!t.fixed) { const n = norm(z.x - t.x, z.y - t.y); if (n.d > 12) applyStatus(w, t, { type: 'pull', key: 'pull', dur: 0.3, src: z.owner, data: { dirX: n.x, dirY: n.y, dist: Math.min(n.d - 6, sk.pull) } }); }
      }
      for (const h of allyHeroes(w, z.team)) if (d2(h, z) <= z.r + h.radius) addShield(w, h, sk.shield, sk.shieldDur, 'puppetOverload');
      if (own && !own.dead && pup) {                           // 位置错位
        const ox = own.x, oy = own.y; own.x = pup.x; own.y = pup.y; pup.x = ox; pup.y = oy; landSafe(w, own, 0, 1);
      }
      emit(w, { e: 'overloadBoom', u: z.owner, x: R(z.x), y: R(z.y), r: z.r, ids });
      break;
    }
  }
}

/** 快照附加区域数据 z4：screen [id, 朝向角] / trip [id, x2, y2, 预警中] / stasis [id, 预警中] / puppet [id] / grenade 无 */
export const zone4Snap = w => (w.zones || []).filter(z => ZONE4.has(z.k)).map(z => z.k === 'screen' ? [z.id, r2(Math.atan2(z.ay, z.ax))]
  : z.k === 'trip' ? [z.id, R(z.x2), R(z.y2), z.t < z.warn ? 1 : 0]
  : z.k === 'stasis' || z.k === 'overload' ? [z.id, z.t < (z.k === 'stasis' ? z.warn : z.dur) ? 1 : 0]
  : [z.id, z.mv ? 1 : 0]);
/** 快照附加：时砂残影 [x, y, 血量比例] / 傀儡连线 */
export function snap4(w, u) {
  if (u.heroId === 'shisha') { const e = echoOf(u); return e ? { ec: [R(e.x), R(e.y), r2(e.hp / u.maxHp)] } : null; }
  return null;
}

/** 快照：时砂时钟印记层数 */
export const clockN = u => { let n = 0; for (const s of u.statuses) if (s.key === 'clockMark' && s.data) n = Math.max(n, s.data.n); return n; };
