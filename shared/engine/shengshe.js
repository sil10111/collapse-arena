// 神圣射手：圣光箭分裂、圣盾庇佑、光翼跃迁圣印、天穹裁决光束、圣痕连射
// 仅通过 w.fx.dealDamage 结算伤害，避免与 skillRunner 循环依赖
import { DT, emit, norm, segPointDist, getUnit, augVal } from './core.js';
import { applyStatus, addShield, removeStatusKey } from './statusSystem.js';
import { HEROES } from '../config/heroes/index.js';

const SS = () => HEROES.shengshe;
const r2 = v => Math.round(v * 100) / 100;
const pasOf = u => (HEROES[u.heroId] ? HEROES[u.heroId].passives.find(p => p.id === u.passiveId) : null) || null;

export const isArcher = u => u.heroId === 'shengshe';
export const aegisUp = u => !!u.aegis;
export function splitDistOf(u) {
  const b = SS().basic, p = pasOf(u);
  return b.splitDist + (u.aegis ? SS().skills[0].rangeBonus : 0) - (p && p.splitReduce ? p.splitReduce : 0);
}
export const reachOf = u => splitDistOf(u) + SS().basic.shardRange;

/** 线段在石柱处被截断：返回可前进的长度 */
function clipPillars(w, x0, y0, dx, dy, len) {
  let out = len, blocked = false;
  for (const pl of w.map.pillars) {
    if (segPointDist(pl.x, pl.y, x0, y0, x0 + dx * len, y0 + dy * len) <= pl.r) {
      let s = 0;
      while (s < len && Math.hypot(x0 + dx * s - pl.x, y0 + dy * s - pl.y) > pl.r) s += 4;
      if (s < out) { out = s; blocked = true; }
    }
  }
  return { len: Math.max(0, out), blocked };
}

// ---------------- 普攻：圣光箭 ----------------
export function fireArrow(w, u, c) {
  const b = SS().basic;
  const vol = { hit: [], counted: [] };          // 本轮齐射：已命中目标（主箭+碎片共享）、已计入圣痕的目标
  w.projectiles.push({ id: w.nextId++, kind: 'arrow', slot: 'basic', team: u.teamId, owner: u.id, x: u.x, y: u.y, dirX: c.ax, dirY: c.ay,
    speed: b.speed, range: splitDistOf(u), width: b.width, travel: 0, hit: [], vol });
  emit(w, { e: 'arrow', u: u.id, ax: r2(c.ax), ay: r2(c.ay) });
}

function split(w, owner, p) {
  const b = SS().basic, pas = pasOf(owner);
  const n = ((pas && pas.shards) || b.shards) + augVal(owner, 'shardSplit', 'extraShards'), fan = ((pas && pas.fanDeg) || b.shardFanDeg) * Math.PI / 180;
  const base = Math.atan2(p.dirY, p.dirX);
  for (let i = 0; i < n; i++) {
    const a = base - fan + (2 * fan * i) / (n - 1);
    w.projectiles.push({ id: w.nextId++, kind: 'shard', slot: 'basic', team: p.team, owner: p.owner, x: p.x, y: p.y, dirX: Math.cos(a), dirY: Math.sin(a),
      speed: b.shardSpeed, range: b.shardRange, width: b.shardWidth, travel: 0, hit: [], vol: p.vol });
  }
  emit(w, { e: 'split', u: owner.id, x: Math.round(p.x), y: Math.round(p.y), n });
}

/** 推进一支圣光箭 / 碎片 / 圣印；返回是否保留 */
export function stepLight(w, p) {
  if (p.kind === 'sigil') return stepSigil(w, p);
  const owner = getUnit(w, p.owner);
  const b = SS().basic;
  const x0 = p.x, y0 = p.y;
  const c = clipPillars(w, x0, y0, p.dirX, p.dirY, Math.min(p.speed * DT, p.range - p.travel));
  const x1 = x0 + p.dirX * c.len, y1 = y0 + p.dirY * c.len;
  let hitT = null, best = Infinity;
  if (owner) {
    for (const t of w.units) {
      if (t.dead || t.teamId === p.team || t.flags.untargetable || p.vol.hit.includes(t.id)) continue;
      if (segPointDist(t.x, t.y, x0, y0, x1, y1) <= p.width / 2 + t.radius) {
        const along = (t.x - x0) * p.dirX + (t.y - y0) * p.dirY;
        if (along < best) { best = along; hitT = t; }
      }
    }
  }
  if (hitT) {                                    // 不穿透：命中第一个目标即消失（主箭命中则不分裂）
    p.vol.hit.push(hitT.id);
    const parry = hitT.cast && hitT.cast.kind === 'counterStance' && !hitT.cast.countered;
    const hx = x0 + p.dirX * Math.max(0, best), hy = y0 + p.dirY * Math.max(0, best);
    w.fx.dealDamage(w, owner, hitT, p.kind === 'arrow' ? b.dmg : b.shardDmg * augVal(owner, 'shardPower', 'shardMult', 1), 'magic', { kind: 'basic', shard: p.kind === 'shard' });
    if (parry) emit(w, { e: 'parry', u: hitT.id, s: owner.id, k: p.kind });
    onVolleyHit(w, owner, hitT, p.vol);
    emit(w, { e: 'projEnd', id: p.id, x: Math.round(hx), y: Math.round(hy), b: 0, h: 1 });
    return false;
  }
  p.x = x1; p.y = y1; p.travel += c.len;
  if (c.blocked) { emit(w, { e: 'projEnd', id: p.id, x: Math.round(x1), y: Math.round(y1), b: 1 }); return false; }
  if (Math.hypot(p.x, p.y) > w.map.radius) { emit(w, { e: 'projEnd', id: p.id, x: Math.round(p.x), y: Math.round(p.y), b: 1 }); return false; }
  if (p.travel >= p.range - 1e-6) {
    if (p.kind === 'arrow' && owner) split(w, owner, p);
    emit(w, { e: 'projEnd', id: p.id, x: Math.round(p.x), y: Math.round(p.y), b: 0 });
    return false;
  }
  return true;
}

/** 被动「圣痕连射」：同一轮齐射对同一目标只计 1 次，满 3 次引爆 */
function onVolleyHit(w, u, t, vol) {
  if (u.passiveId !== 'holyChain' || vol.counted.includes(t.id)) return;
  vol.counted.push(t.id);
  if (t.dead) return;
  const p = pasOf(u);
  if (!t.holyHits) t.holyHits = {};
  const n = (t.holyHits[u.id] || 0) + 1;
  if (n >= p.hits) {
    t.holyHits[u.id] = 0;
    emit(w, { e: 'holyBurst', u: t.id, s: u.id, x: Math.round(t.x), y: Math.round(t.y) });
    w.fx.dealDamage(w, u, t, p.burstTrue, 'true', { kind: 'burst' });
    if (!t.dead) applyStatus(w, t, { type: 'slow', key: 'slow_holy', pct: p.slowPct, dur: p.slowDur, src: u.id });
  } else {
    t.holyHits[u.id] = n;
    emit(w, { e: 'holyStack', u: t.id, s: u.id, n });
  }
}
export const holyStacksOn = t => { let m = 0; if (t.holyHits) for (const k in t.holyHits) m = Math.max(m, t.holyHits[k]); return m; };

// ---------------- S1 圣盾庇佑 ----------------
export function castAegis(w, u) {
  const sk = SS().skills[0];
  u.shields = u.shields.filter(s => s.src !== 'aegis');
  const dur = sk.dur + augVal(u, 'aegisMaster', 'dur');
  addShield(w, u, sk.shield + augVal(u, 'aegisMaster', 'shield'), dur, 'aegis');
  applyStatus(w, u, { type: 'dmgReduce', key: 'aegis_dr', pct: sk.dmgReduce, dur, src: u.id });
  u.aegis = { t: 0, dur };
  emit(w, { e: 'aegis', u: u.id });
}
export function endAegis(w, u, ok) {
  if (!u.aegis) return;
  u.aegis = null;
  u.shields = u.shields.filter(s => s.src !== 'aegis');
  removeStatusKey(w, u, 'aegis_dr');
  if (ok) {
    const sk = SS().skills[0];
    u.cds.s1 = Math.max(0, u.cds.s1 - u.cdMax.s1 * sk.refundPct);
    emit(w, { e: 'aegisEnd', u: u.id, ok: 1 });
    emit(w, { e: 'refund', u: u.id, slot: 's1' });
  } else emit(w, { e: 'aegisBreak', u: u.id, x: Math.round(u.x), y: Math.round(u.y) });
}
/** 每帧（状态推进之后）：撑满 4 秒 -> 返还冷却；护盾已不在 -> 视为被打破 */
export function aegisTick(w, u, dt) {
  if (!u.aegis) return;
  u.aegis.t += dt;
  if (u.aegis.t >= u.aegis.dur - 1e-6) endAegis(w, u, true);
  else if (!u.shields.some(s => s.src === 'aegis')) endAegis(w, u, false);
}
/** 伤害结算后立即检查（护盾被打破的同一帧失去增益） */
export function aegisCheck(w, u) { if (u.aegis && !u.shields.some(s => s.src === 'aegis')) endAegis(w, u, false); }

// ---------------- S2 光翼跃迁 ----------------
export function startLeap(w, u, c) {
  const sk = SS().skills[1];
  w.projectiles.push({ id: w.nextId++, kind: 'sigil', slot: 's2', team: u.teamId, owner: u.id, x: u.x, y: u.y, dirX: 0, dirY: 0,
    speed: 0, range: sk.sigilDelay, width: (sk.sigilR + augVal(u, 'sigilMaster', 'radius')) * 2, travel: 0, hit: [] });
  u.dash = { kind: 'leap', dirX: c.ax, dirY: c.ay, speed: sk.speed, remaining: sk.dist, sweep: false, cast: c };
  emit(w, { e: 'leap', u: u.id, x: Math.round(u.x), y: Math.round(u.y), ax: r2(c.ax), ay: r2(c.ay) });
}
function stepSigil(w, p) {
  p.travel += DT;
  if (p.travel < p.range - 1e-9) return true;
  const sk = SS().skills[1], R = p.width / 2, own = getUnit(w, p.owner);
  let n = 0;
  for (const t of w.units) {
    if (t.dead || t.teamId === p.team || t.flags.untargetable) continue;
    if (Math.hypot(t.x - p.x, t.y - p.y) <= R + t.radius) {
      if (applyStatus(w, t, { type: 'root', key: 'sigil_root', dur: sk.rootDur + augVal(own, 'sigilMaster', 'rootBonus'), src: p.owner })) n++;
    }
  }
  emit(w, { e: 'sigil', u: p.owner, x: Math.round(p.x), y: Math.round(p.y), r: R, n });
  return false;
}

// ---------------- S3 天穹裁决 ----------------
export function fireBeam(w, u, c) {
  const sk = SS().skills[2];
  const cl = clipPillars(w, u.x, u.y, c.ax, c.ay, sk.length);
  const x1 = u.x + c.ax * cl.len, y1 = u.y + c.ay * cl.len;
  const hits = [];
  for (const t of w.units) {
    if (t.dead || t.teamId === u.teamId || t.flags.untargetable) continue;
    if (segPointDist(t.x, t.y, u.x, u.y, x1, y1) <= sk.width / 2 + t.radius) hits.push(t);
  }
  emit(w, { e: 'beam', u: u.id, x0: Math.round(u.x), y0: Math.round(u.y), x1: Math.round(x1), y1: Math.round(y1), n: hits.length, b: cl.blocked ? 1 : 0 });
  for (const t of hits) {
    w.fx.dealDamage(w, u, t, sk.dmg + augVal(u, 'beamMaster', 'dmg'), 'magic', { kind: 'skill', slot: 's3' });
    if (!t.dead) applyStatus(w, t, { type: 'holyMark', key: 'holyMark_' + u.id, pct: sk.markAmp + augVal(u, 'beamMaster', 'markAmp'), dur: sk.markDur, src: u.id });
  }
}

export function cleanupArcher(u) { u.aegis = null; }
