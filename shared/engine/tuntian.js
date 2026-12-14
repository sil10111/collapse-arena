// 吞天之兽机制：炼化资源、蓄力震退、舌袭→眩晕→吞噬→炼化→吐出、炼狱吐息
// 仅通过 w.fx.dealDamage 结算伤害，避免与 skillRunner 循环依赖
import { DT, emit, norm, angleDiff, segPointDist, getUnit, enemiesOf, clamp, augVal } from './core.js';
import { applyStatus, recompute, hasStatus } from './statusSystem.js';
import { resolveStatic, inBounds } from './physics.js';
import { HEROES } from '../config/heroes/index.js';

const TAU = Math.PI * 2;
const r2 = v => Math.round(v * 100) / 100;
const lerp = (a, b, k) => a + (b - a) * k;
const lerpArr = (arr, k) => lerp(arr[0], arr[1], k);
export const refineOf = u => (HEROES[u.heroId] && HEROES[u.heroId].refine) || null;
const skill = (u, slot) => HEROES[u.heroId].skills.find(s => s.slot === slot);
const passive = u => HEROES[u.heroId].passives.find(p => p.id === u.passiveId) || null;
export const isRefineFull = u => { const r = refineOf(u); return !!r && u.resource >= r.max - 1e-6; };
export const isSwallowed = u => !!(u.devouredById || u.spitFlight);

// ---------------- 炼化 ----------------
export function refineTick(w, u, dt) {
  const R = refineOf(u);
  if (!R || u.dead) return;
  if (u.devouredTargetId) return;                    // 吞噬期间由 updateTuntian 消耗
  const was = u.resource;
  u.resource = Math.min(R.max, u.resource + R.regen * augVal(u, 'refineBoost', 'regenMult', 1) * dt);
  if (was < R.max - 1e-6 && u.resource >= R.max - 1e-6) { u.resource = R.max; emit(w, { e: 'refineFull', u: u.id }); }
}

// ---------------- 安全落点 ----------------
export function safeAt(map, x, y, r) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  if (!inBounds(map, x, y, r)) return false;
  for (const p of map.pillars) if (Math.hypot(x - p.x, y - p.y) < p.r + r + 0.5) return false;
  return true;
}
/** 沿方向从远到近找第一个安全点；找不到则环绕搜索；保证返回安全点 */
export function safeLanding(map, x0, y0, dir, dist, r, minD) {
  for (let s = dist; s >= minD; s -= 6) { const x = x0 + dir.x * s, y = y0 + dir.y * s; if (safeAt(map, x, y, r)) return { x, y }; }
  const a0 = Math.atan2(dir.y, dir.x);
  for (const s of [dist, (dist + minD) / 2, minD, minD * 0.5, 0]) {
    for (let i = 1; i <= 16; i++) {
      const a = a0 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * TAU / 16;
      const x = x0 + Math.cos(a) * s, y = y0 + Math.sin(a) * s;
      if (safeAt(map, x, y, r)) return { x, y };
    }
  }
  const tmp = { x: x0, y: y0, radius: r }; resolveStatic(map, tmp);
  return { x: tmp.x, y: tmp.y };
}

// ---------------- 1 技能：蓄力震退 ----------------
export function releaseBlast(w, u, c) {
  const sk = skill(u, c.slot);
  const k = clamp(c.t / sk.chargeTime, 0, 1);
  const R = lerpArr(sk.radius, k), dist = lerpArr(sk.knockDist, k), dur = lerpArr(sk.knockDur, k), dmg = lerpArr(sk.dmg, k);
  const pas = passive(u);
  const slamDmg = lerpArr(sk.slamDmg, k) * (pas && pas.slamBonus ? 1 + pas.slamBonus : 1) * augVal(u, 'roarMight', 'slamMult', 1), slamStun = lerpArr(sk.slamStun, k);
  u.cast = null;
  const cdv = Math.max(0.5, sk.cd - augVal(u, 'roarMight', 'cdReduce'));
  u.cds[c.slot] = w.debug.infiniteCd ? 0 : cdv; u.cdMax[c.slot] = cdv;
  emit(w, { e: 'roar', u: u.id, x: Math.round(u.x), y: Math.round(u.y), r: Math.round(R), k: r2(k) });
  let n = 0;
  for (const e of enemiesOf(w, u)) {
    if (e.flags.untargetable) continue;
    const d = Math.hypot(e.x - u.x, e.y - u.y);
    if (d > R + e.radius) continue;
    n++;
    w.fx.dealDamage(w, u, e, dmg, 'phys', { kind: 'skill', slot: c.slot });
    if (e.dead) continue;
    const dir = d > 1e-6 ? { x: (e.x - u.x) / d, y: (e.y - u.y) / d } : { x: Math.cos(u.facing), y: Math.sin(u.facing) };
    applyStatus(w, e, { type: 'knockback', key: 'knockback', dur, src: u.id, data: { dirX: dir.x, dirY: dir.y, dist, slam: { dmg: slamDmg, stun: slamStun } } });
  }
  return n;
}
export function cancelCharge(w, u, c) {
  const sk = skill(u, c.slot);
  u.cast = null;
  u.cds[c.slot] = w.debug.infiniteCd ? 0 : sk.cancelCd; u.cdMax[c.slot] = sk.cd;
  emit(w, { e: 'chargeCancel', u: u.id });
}

// ---------------- 2 技能：舌袭 / 吞噬 / 吐出 ----------------
export function launchTongue(w, u, c) {
  const sk = skill(u, c.slot);
  w.projectiles.push({ id: w.nextId++, kind: 'tongue', slot: c.slot, team: u.teamId, owner: u.id, x: u.x, y: u.y, dirX: c.ax, dirY: c.ay, speed: sk.speed, range: sk.range, width: sk.width, travel: 0, hit: [] });
  emit(w, { e: 'tongue', u: u.id, ax: r2(c.ax), ay: r2(c.ay) });
}

/** 舌头弹道推进；返回 true 表示继续存在 */
export function stepTongue(w, p) {
  const owner = getUnit(w, p.owner);
  if (!owner || owner.dead || isSwallowed(owner)) { emit(w, { e: 'projEnd', id: p.id, x: Math.round(p.x), y: Math.round(p.y), b: 1 }); return false; }
  let len = Math.min(p.speed * DT, p.range - p.travel);
  const x0 = p.x, y0 = p.y;
  let blocked = false;
  for (const pl of w.map.pillars) {
    if (segPointDist(pl.x, pl.y, x0, y0, x0 + p.dirX * len, y0 + p.dirY * len) <= pl.r) {
      let s = 0; while (s < len && Math.hypot(x0 + p.dirX * s - pl.x, y0 + p.dirY * s - pl.y) > pl.r) s += 4;
      len = Math.min(len, s); blocked = true;
    }
  }
  const x1 = x0 + p.dirX * len, y1 = y0 + p.dirY * len;
  let best = null, bt = Infinity;
  for (const t of enemiesOf(w, owner)) {
    if (t.flags.untargetable || isSwallowed(t)) continue;
    if (segPointDist(t.x, t.y, x0, y0, x1, y1) <= p.width / 2 + t.radius) {
      const along = (t.x - x0) * p.dirX + (t.y - y0) * p.dirY;
      if (along < bt) { bt = along; best = t; }
    }
  }
  if (best) {
    const travel = p.travel + clamp(bt, 0, len);
    p.x = x0 + p.dirX * clamp(bt, 0, len); p.y = y0 + p.dirY * clamp(bt, 0, len);
    emit(w, { e: 'projEnd', id: p.id, x: Math.round(p.x), y: Math.round(p.y), b: 0 });
    onTongueHit(w, owner, best, travel);
    return false;
  }
  p.x = x1; p.y = y1; p.travel += len;
  if (blocked || p.travel >= p.range - 1e-6 || Math.hypot(x1, y1) > w.map.radius) { emit(w, { e: 'projEnd', id: p.id, x: Math.round(x1), y: Math.round(y1), b: blocked ? 1 : 0 }); return false; }
  return true;
}

export function onTongueHit(w, u, t, travel) {
  const sk = skill(u, 's2');
  const k = clamp(travel / sk.range, 0, 1);
  const stun = lerp(sk.stunMin, sk.stunMax, k) + augVal(u, 'nimbleTongue', 'stunBonus');
  w.fx.dealDamage(w, u, t, sk.dmg, 'phys', { kind: 'skill', slot: 's2' });
  emit(w, { e: 'tongueHit', u: u.id, t: t.id, k: r2(k), x: Math.round(t.x), y: Math.round(t.y) });
  if (t.dead || u.dead) return;
  // CC 优先级：P5 不可选中 / P4 霸体 —— 只造成伤害、不吞入
  if (t.flags.untargetable || t.flags.unstoppable || hasStatus(t, 'cleanseGrace')) { emit(w, { e: 'immune', u: t.id, st: 'devour' }); return; }
  const s = applyStatus(w, t, { type: 'stun', key: 'tongueStun', dur: stun, src: u.id });
  if (!s || t.npc) return;            // 3v3：舌袭对小兵只造成伤害与眩晕，不会牵引/吞噬
  u.latch = { tid: t.id, t: 0, dur: s.remaining };
}

function devour(w, u, t) {
  if (t.devouredTargetId) releaseDevour(w, t, 'safe');
  if (t.cast) { emit(w, { e: 'interrupt', u: t.id, slot: t.cast.slot, ph: t.cast.phase }); t.cast = null; }
  t.dash = null; t.forced = null; t.latch = null; t.bufQ = []; t.buffer = null;
  t.statuses = t.statuses.filter(s => s.type !== 'knockback' && s.type !== 'pull');
  t.devouredById = u.id; u.devouredTargetId = t.id; u.devourT = 0; u.digestT = 0;
  t.x = u.x; t.y = u.y;
  recompute(w, t); recompute(w, u);
  emit(w, { e: 'devour', u: u.id, t: t.id });
}

function unlink(w, u, t) {
  u.devouredTargetId = 0; u.devourT = 0; u.digestT = 0;
  if (t) { t.devouredById = 0; recompute(w, t); }
  recompute(w, u);
}

/** 安全释放（施法者死亡 / 回合结束 / 异常）：立即放到身边安全点，无伤害 */
export function releaseDevour(w, u, reason = 'safe') {
  const t = getUnit(w, u.devouredTargetId);
  if (!t) { unlink(w, u, null); return; }
  const a = w.rng() * TAU;
  const p = safeLanding(w.map, u.x, u.y, { x: Math.cos(a), y: Math.sin(a) }, u.radius + t.radius + 24, t.radius, u.radius + t.radius + 2);
  t.x = p.x; t.y = p.y;
  unlink(w, u, t);
  emit(w, { e: 'spit', u: u.id, t: t.id, x0: Math.round(u.x), y0: Math.round(u.y), x1: Math.round(p.x), y1: Math.round(p.y), m: reason });
}

function startSpit(w, u, dir, dist, mode) {
  const t = getUnit(w, u.devouredTargetId);
  const sk = skill(u, 's2');
  if (!t || t.dead) { unlink(w, u, t); return false; }
  const p = safeLanding(w.map, u.x, u.y, dir, dist, t.radius, u.radius + t.radius + 4);
  t.x = u.x; t.y = u.y;
  t.spitFlight = { x0: u.x, y0: u.y, x1: p.x, y1: p.y, t: 0, dur: sk.spitFlight, src: u.id };
  unlink(w, u, t);
  recompute(w, t);
  emit(w, { e: 'spit', u: u.id, t: t.id, x0: Math.round(u.x), y0: Math.round(u.y), x1: Math.round(p.x), y1: Math.round(p.y), m: mode });
  return true;
}

/** 再次按下 2 技能：吐到指定位置（方向 + 拖动幅度决定距离） */
export function doSpit(w, u, ax, ay) {
  if (!u.devouredTargetId || !u.flags.canCast) return false;
  const sk = skill(u, 's2');
  const d = norm(ax, ay);
  let dir = d, dist = sk.spitRange;
  if (d.d === 0) dir = { x: Math.cos(u.facing), y: Math.sin(u.facing) };
  else if (d.d < 0.999) dist = lerp(sk.spitMin, sk.spitRange, clamp(d.d, 0, 1));
  return startSpit(w, u, dir, dist, 'aim');
}

function autoSpit(w, u) {
  const sk = skill(u, 's2');
  const a = w.rng() * TAU;
  return startSpit(w, u, { x: Math.cos(a), y: Math.sin(a) }, sk.autoSpitDist, 'auto');
}

function landSpit(w, t) {
  const f = t.spitFlight;
  t.spitFlight = null;
  t.x = f.x1; t.y = f.y1; resolveStatic(w.map, t);
  recompute(w, t);
  const src = getUnit(w, f.src);
  const sk = src ? skill(src, 's2') : HEROES.tuntian.skills.find(s => s.slot === 's2');
  emit(w, { e: 'spitLand', u: t.id, s: f.src, x: Math.round(t.x), y: Math.round(t.y), r: sk.spitRing });
  w.fx.dealDamage(w, src, t, sk.spitDmg, 'phys', { kind: 'skill', slot: 's2' });
  if (!t.dead) applyStatus(w, t, { type: 'stun', key: 'spitStun', dur: sk.spitStun + augVal(src, 'acidStomach', 'spitStun'), src: f.src });
}

/** 阶段 4 之后：舌头牵连 -> 吞噬、体内炼化、位置跟随、吐出飞行 */
export function updateTuntian(w) {
  for (const u of w.units) {
    if (u.latch) {
      const L = u.latch, t = getUnit(w, L.tid);
      if (u.dead || u.flags.stunned || isSwallowed(u) || !t || t.dead || isSwallowed(t)) { u.latch = null; emit(w, { e: 'tongueBreak', u: u.id }); }
      else {
        L.t += DT;
        if (L.t >= L.dur - 1e-9) {
          u.latch = null;
          if (t.flags.untargetable || t.flags.unstoppable || hasStatus(t, 'cleanseGrace') || u.devouredTargetId) emit(w, { e: 'tongueBreak', u: u.id });
          else devour(w, u, t);
        }
      }
    }
    if (u.devouredTargetId) {
      const t = getUnit(w, u.devouredTargetId);
      if (!t || t.dead || t.devouredById !== u.id) { unlink(w, u, t && !t.dead && t.devouredById === u.id ? t : null); continue; }
      if (u.dead) { releaseDevour(w, u, 'safe'); continue; }
      const sk = skill(u, 's2'), pas = passive(u);
      u.devourT += DT;
      u.resource = Math.max(0, u.resource - sk.drain * DT);
      recompute(w, u);
      u.digestT += DT;
      t.x = u.x; t.y = u.y;
      while (u.digestT >= sk.digestTick - 1e-9 && !t.dead) {
        u.digestT -= sk.digestTick;
        const amt = w.fx.dealDamage(w, u, t, sk.digestDps * sk.digestTick * (pas && pas.digestBonus ? 1 + pas.digestBonus : 1) * augVal(u, 'acidStomach', 'digestMult', 1), 'phys', { kind: 'devour', bypass: true });
        if (pas && pas.digestHeal && amt > 0 && !u.dead) {
          const before = u.hp; u.hp = Math.min(u.maxHp, u.hp + amt * pas.digestHeal);
          if (u.hp - before >= 1) emit(w, { e: 'heal', u: u.id, a: Math.round(u.hp - before) });
        }
      }
      if (u.devouredTargetId && (t.dead || u.devouredById)) { if (t.dead) unlink(w, u, null); else releaseDevour(w, u, 'safe'); continue; }
      if (u.devouredTargetId && ((u.resource <= 1e-6 && u.devourT >= sk.minHold - 1e-9) || u.devourT >= sk.maxHold - 1e-9)) autoSpit(w, u);
    }
  }
  for (const t of w.units) {
    if (!t.spitFlight) continue;
    if (t.dead) { t.spitFlight = null; continue; }
    const f = t.spitFlight;
    f.t += DT;
    const k = clamp(f.t / f.dur, 0, 1);
    t.x = lerp(f.x0, f.x1, k); t.y = lerp(f.y0, f.y1, k);
    if (k >= 1 - 1e-9) landSpit(w, t);
  }
}

/** 死亡/回合结束清理：绝不残留吞噬/不可选中状态 */
export function cleanupUnit(w, u) {
  if (u.devouredTargetId) releaseDevour(w, u, 'safe');
  if (u.devouredById) {
    const c = getUnit(w, u.devouredById);
    if (c && c.devouredTargetId === u.id) { c.devouredTargetId = 0; c.devourT = 0; recompute(w, c); }
    u.devouredById = 0;
  }
  if (u.spitFlight) { const f = u.spitFlight; u.spitFlight = null; if (!u.dead) { u.x = f.x1; u.y = f.y1; resolveStatic(w.map, u); } }
  u.latch = null;
  recompute(w, u);
}

// ---------------- 3 技能：炼狱吐息 ----------------
export function flameParams(sk, wide) {
  return wide ? { range: sk.wide.range, cone: sk.wide.coneDeg } : { range: sk.range, cone: sk.coneDeg };
}
function losClear(w, x0, y0, x1, y1) {
  for (const p of w.map.pillars) if (segPointDist(p.x, p.y, x0, y0, x1, y1) < p.r - 4) return false;
  return true;
}
export function flameTick(w, u, c) {
  const sk = skill(u, c.slot);
  const P = flameParams(sk, c.wide);
  const a = Math.atan2(c.ay, c.ax), half = P.cone * Math.PI / 360;
  let n = 0;
  for (const e of enemiesOf(w, u)) {
    if (e.flags.untargetable) continue;
    const dx = e.x - u.x, dy = e.y - u.y, d = Math.hypot(dx, dy);
    if (d > P.range + e.radius) continue;
    if (d > u.radius + e.radius && angleDiff(Math.atan2(dy, dx), a) > half + Math.asin(Math.min(1, e.radius / Math.max(d, 1)))) continue;
    if (!losClear(w, u.x, u.y, e.x, e.y)) continue;
    n++;
    w.fx.dealDamage(w, u, e, sk.tickDmg + augVal(u, 'moltenBreath', 'tickDmg'), 'phys', { kind: 'skill', slot: c.slot });
    if (e.dead) continue;
    const burning = e.statuses.some(s => s.key === 'burn');
    applyStatus(w, e, { type: 'dot', key: 'burn', pct: sk.burnDps * augVal(u, 'moltenBreath', 'burnMult', 1), dur: sk.burnDur + augVal(u, 'moltenBreath', 'burnDur'), src: u.id, quiet: burning });
    if (c.wide) {
      const sl = e.statuses.some(s => s.key === 'slow_flame');
      applyStatus(w, e, { type: 'slow', key: 'slow_flame', pct: sk.wide.slowPct, dur: sk.wide.slowDur, src: u.id, quiet: sl });
    }
  }
  return n;
}
/** 引导期间朝玩家瞄准方向缓慢转向 */
export function flameSteer(u, c, sk) {
  const want = Math.atan2(u.aim.y, u.aim.x), cur = Math.atan2(c.ay, c.ax);
  let d = want - cur; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU;
  const step = clamp(d, -sk.turnRate * DT, sk.turnRate * DT);
  const na = cur + step;
  c.ax = Math.cos(na); c.ay = Math.sin(na); u.facing = na;
}
