// Boss 模式 6 名专属角色技能引擎：渊核 / 骸皇 / 灾厄（Boss 专属）+ 猎核 / 圣律 / 铁壁（清除者专属）
import { DT, emit, norm, angleDiff, segPointDist, enemiesOf, clamp } from './core.js';
import { applyStatus, recompute, addShield, cleanse } from './statusSystem.js';
import { rScale, bossTierOf } from './bossMode.js';

export const BOSS_HERO_KINDS = new Set([
  // 渊核
  'corePulse', 'crossLaser', 'ringBarrage', 'collapseStorm',
  // 骸皇
  'boneScythe', 'summonGuard', 'boneCage', 'soulDrain',
  // 灾厄
  'rendClaw', 'rampageCharge', 'wrathRoar', 'doomLeap',
  // 猎核
  'pierceShot', 'weakMark', 'tacRoll', 'orbitalPierce',
  // 圣律
  'healBolt', 'redeemPulse', 'aegisDome', 'holyRevive',
  // 铁壁
  'shieldBash', 'emTaunt', 'interceptWall', 'ironBastion',
]);

export const BASIC_BOSS = new Set(['corePulse', 'boneScythe', 'rendClaw', 'pierceShot', 'healBolt', 'shieldBash']);
export const PROJ_BOSS = new Set(['corePulse', 'ringBarrage', 'pierceShot', 'weakMark', 'healBolt']);

const r1 = v => Math.round(v * 10) / 10;
const r2 = v => Math.round(v * 100) / 100;

/** 铁壁力场拦截盾：判定敌方弹道是否撞上盾面（撞上直接拦截消散） */
export function checkInterceptWall(w, p, x0, y0) {
  for (const u of w.units) {
    if (u.dead || u.teamId === p.team || !u.shieldWall || w.time > u.shieldWall.until) continue;
    const sw = u.shieldWall;
    const cx = u.x + sw.ax * sw.dist, cy = u.y + sw.ay * sw.dist;
    const px = -sw.ay * sw.hw, py = sw.ax * sw.hw;
    const ax = cx - px, ay = cy - py, bx = cx + px, by = cy + py;
    // 线段 (x0,y0)-(p.x,p.y) 或终点到盾面线段距离 <= p.width + 14
    const d1 = segPointDist(p.x, p.y, ax, ay, bx, by);
    const d2 = segPointDist((x0 + p.x) * 0.5, (y0 + p.y) * 0.5, ax, ay, bx, by);
    if (Math.min(d1, d2) <= (p.width || 12) + 14) {
      emit(w, { e: 'wallBlock', u: u.id, x: Math.round(p.x), y: Math.round(p.y) });
      return true;
    }
  }
  return false;
}

/** 启动 6 名专属角色的普攻/技能 */
export function startBossHero(w, u, slot, sk, dir, ax, ay, cd) {
  const kind = sk.kind;
  const rs = rScale(u);
  u.cds[slot] = w.debug.infiniteCd ? 0 : cd;
  u.cdMax[slot] = cd;

  // 瞬发类技能
  if (kind === 'tacRoll') {
    const dist = sk.dist * rs;
    const rollCd = u.passiveId === 'tacticalReload' ? Math.max(2, cd - 1.2) : cd;
    u.cds[slot] = w.debug.infiniteCd ? 0 : rollCd;
    u.cdMax[slot] = rollCd;
    u.dash = { kind: 'tacRoll', dirX: dir.x, dirY: dir.y, speed: sk.speed, dist, remaining: dist, traveled: 0, ghost: true, hit: [], dmg: 0, width: u.radius };
    u.empowerUntil = w.time + sk.empowerDur;
    u.empowerMult = u.passiveId === 'tacticalReload' ? 2.1 : sk.empowerMult;
    emit(w, { e: 'cast', u: u.id, slot, ax: r2(dir.x), ay: r2(dir.y) });
    emit(w, { e: 'tacRoll', u: u.id, x: Math.round(u.x), y: Math.round(u.y) });
    return true;
  }

  if (kind === 'interceptWall') {
    const dur = u.passiveId === 'titanShield' ? 3.2 : sk.dur;
    u.shieldWall = { ax: dir.x, ay: dir.y, dist: sk.dist * rs, hw: sk.halfWidth * rs, until: w.time + dur };
    emit(w, { e: 'cast', u: u.id, slot, ax: r2(dir.x), ay: r2(dir.y) });
    emit(w, { e: 'shieldWall', u: u.id, ax: r2(dir.x), ay: r2(dir.y) });
    return true;
  }

  if (kind === 'ironBastion') {
    addShield(w, u, sk.shield, sk.dur + 0.5, 'ironBastion');
    applyStatus(w, u, { type: 'unstoppable', key: 'bastion_u', dur: sk.dur, src: u.id });
    u.bastionUntil = w.time + sk.dur;
    u.bastionTaken = 0;
    u.bastionSk = sk;
    emit(w, { e: 'cast', u: u.id, slot, ax: r2(dir.x), ay: r2(dir.y) });
    emit(w, { e: 'ironBastion', u: u.id, r: Math.round(sk.burstRadius * rs) });
    return true;
  }

  // 常规前摇施法（支持闪现改向不打断）
  const dist = Math.hypot(ax, ay) > 40 ? Math.min(Math.hypot(ax, ay), (sk.range || 520) * rs) : (sk.range || 420) * 0.65 * rs;
  u.cast = {
    slot, kind, phase: 'windup', t: 0, windup: sk.windup || 0.14,
    ax: dir.x, ay: dir.y, dist, moveMult: sk.castMoveMult ?? 0.45,
    hit: [], refunded: false, countered: false,
  };
  emit(w, { e: 'cast', u: u.id, slot, ax: r2(dir.x), ay: r2(dir.y) });
  return true;
}

/** 推进前摇结束后的技能释放 */
export function updateCastBoss(w, u, c, sk) {
  const rs = rScale(u);
  const k = (sk && sk.kind) || c.kind;
  const dir = { x: c.ax, y: c.ay };
  const ang0 = Math.atan2(dir.y, dir.x);

  // ---- 渊核 ----
  if (k === 'corePulse') {
    const rng = sk.range * rs * (u.passiveId === 'abyssCore' ? 1.12 : 1);
    for (let i = -1; i <= 1; i++) {
      const a = ang0 + i * sk.spread;
      w.projectiles.push({
        id: w.nextId++, kind: 'corePulse', owner: u.id, team: u.teamId,
        x: u.x + Math.cos(a) * (u.radius + 8), y: u.y + Math.sin(a) * (u.radius + 8),
        dirX: Math.cos(a), dirY: Math.sin(a), speed: sk.speed, range: rng, travel: 0,
        width: sk.width * rs, dmg: sk.dmg, slow: u.passiveId === 'abyssCore',
      });
    }
    emit(w, { e: 'corePulse', u: u.id, ax: r2(dir.x), ay: r2(dir.y) });
  } else if (k === 'crossLaser') {
    const dmgMult = u.passiveId === 'collapseEcho' ? 1.12 : 1;
    w.zones.push({
      id: w.nextId++, kind: 'crossLaser', owner: u.id, team: u.teamId,
      x: u.x, y: u.y, ang0, rot: sk.rotRad, len: sk.length * rs, width: sk.width * rs,
      warn: sk.warn, dur: sk.dur, t: 0, tick: sk.tick, tickT: 0, dmg: sk.tickDmg * dmgMult,
    });
    emit(w, { e: 'crossLaser', u: u.id, x: Math.round(u.x), y: Math.round(u.y) });
  } else if (k === 'ringBarrage') {
    const rng = sk.range * rs * (u.passiveId === 'abyssCore' ? 1.12 : 1);
    for (let i = 0; i < sk.count; i++) {
      const a = ang0 + (i * Math.PI * 2) / sk.count;
      w.projectiles.push({
        id: w.nextId++, kind: 'ringBarrage', owner: u.id, team: u.teamId,
        x: u.x + Math.cos(a) * (u.radius + 6), y: u.y + Math.sin(a) * (u.radius + 6),
        dirX: Math.cos(a), dirY: Math.sin(a), speed: sk.speed, range: rng, travel: 0,
        width: sk.width * rs, dmg: sk.dmg, slow: u.passiveId === 'abyssCore',
      });
    }
    const kr = sk.knockR * rs;
    for (const e of enemiesOf(w, u)) {
      const d = Math.hypot(e.x - u.x, e.y - u.y);
      if (d <= kr + e.radius) {
        const nd = norm(e.x - u.x, e.y - u.y);
        applyStatus(w, e, { type: 'knockback', dur: 0.25, src: u.id, data: { dirX: nd.x || 1, dirY: nd.y, dist: sk.knockDist } });
        applyStatus(w, e, { type: 'slow', key: 'ringSlow', dur: sk.slowDur, pct: sk.slowPct, src: u.id });
      }
    }
    emit(w, { e: 'ringBarrage', u: u.id, x: Math.round(u.x), y: Math.round(u.y), r: Math.round(kr) });
  } else if (k === 'collapseStorm') {
    const dmgMult = u.passiveId === 'collapseEcho' ? 1.12 : 1;
    const foes = enemiesOf(w, u).filter(e => !e.npc);
    const targets = foes.length ? foes : [{ x: u.x + dir.x * 260, y: u.y + dir.y * 260 }];
    for (let wave = 0; wave < sk.waves; wave++) {
      for (const f of targets) {
        const ox = wave === 0 ? 0 : Math.cos(wave * 2.1 + f.id) * 55;
        const oy = wave === 0 ? 0 : Math.sin(wave * 2.1 + f.id) * 55;
        w.zones.push({
          id: w.nextId++, kind: 'collapseStrike', owner: u.id, team: u.teamId,
          x: f.x + ox, y: f.y + oy, r: sk.radius * rs,
          delay: wave * sk.waveGap, warn: sk.warn, t: 0, fired: false, dmg: sk.dmg * dmgMult,
        });
      }
    }
    emit(w, { e: 'collapseStorm', u: u.id, n: targets.length });
  }

  // ---- 骸皇 ----
  else if (k === 'boneScythe') {
    const reach = sk.range * rs;
    const healAmt = sk.healPerHit * (u.passiveId === 'frostSiphon' ? 1.35 : 1);
    let hits = 0;
    for (const e of enemiesOf(w, u)) {
      const d = Math.hypot(e.x - u.x, e.y - u.y);
      if (d > reach + e.radius) continue;
      if (d > 10 && Math.abs(angleDiff(ang0, Math.atan2(e.y - u.y, e.x - u.x))) > sk.arc * 0.5) continue;
      w.fx.dealDamage(w, u, e, sk.dmg, 'phys', { kind: 'basic' });
      hits++;
    }
    if (hits > 0 && !u.dead) {
      const h = Math.round(healAmt * hits);
      u.hp = Math.min(u.maxHp, u.hp + h);
      emit(w, { e: 'heal', u: u.id, a: h });
    }
    emit(w, { e: 'boneScythe', u: u.id, ax: r2(dir.x), ay: r2(dir.y), r: Math.round(reach) });
  } else if (k === 'summonGuard') {
    const tier = bossTierOf(w.match.mode);
    const scale = u.isBossHero ? tier.buffScale : 1;
    const hpMult = (u.passiveId === 'boneLegion' ? 1.25 : 1) * scale;
    const dmgMult = u.passiveId === 'boneLegion' ? 1.2 : 1;
    // 超出上限移除最早的骸骨守卫
    const existing = w.units.filter(x => x.kind === 'guard' && x.ownerId === u.id && !x.dead);
    while (existing.length + sk.count > sk.maxGuards && existing.length) {
      const old = existing.shift();
      old.dead = true; old.hp = 0;
    }
    for (let i = 0; i < sk.count; i++) {
      const a = ang0 + (i === 0 ? -0.6 : 0.6);
      const gx = u.x + Math.cos(a) * (u.radius + 54), gy = u.y + Math.sin(a) * (u.radius + 54);
      const hp = Math.round(sk.guardHp * hpMult);
      const g = {
        id: w.nextId++, kind: 'guard', npc: true, ownerId: u.id, teamId: u.teamId, heroId: 'guard',
        x: gx, y: gy, facing: ang0, radius: 19, maxHp: hp, hp, baseMaxHp: hp,
        baseSpeed: sk.guardSpeed, baseTenacity: 0, statuses: [], shields: [], flags: { canMove: true, moveSpeed: sk.guardSpeed, damageTakenMult: 1 },
        cds: { basic: 0, s1: 0, s2: 0, s3: 0, sp: 0 }, cdMax: { basic: 1, s1: 1, s2: 1, s3: 1, sp: 1 },
        cast: null, dash: null, forced: null, combo: { idx: 0, timer: 0 }, move: { x: 0, y: 0 }, aim: { x: dir.x, y: dir.y },
        bufQ: [], dr: { count: 0, timer: 0 }, dead: false, stats: { dmg: 0 }, augments: [],
        guardDmg: Math.round(sk.guardDmg * dmgMult), guardUntil: w.time + sk.guardDur, atkCd: 0.4,
      };
      recompute(w, g);
      w.units.push(g);
    }
    emit(w, { e: 'summonGuard', u: u.id, x: Math.round(u.x), y: Math.round(u.y) });
  } else if (k === 'boneCage') {
    const tx = u.x + dir.x * Math.min(c.dist, sk.range * rs);
    const ty = u.y + dir.y * Math.min(c.dist, sk.range * rs);
    const slowPct = u.passiveId === 'frostSiphon' ? 0.65 : sk.slowPct;
    w.zones.push({
      id: w.nextId++, kind: 'boneCage', owner: u.id, team: u.teamId,
      x: tx, y: ty, r: sk.radius * rs, warn: sk.warn, dur: sk.dur, t: 0, tick: sk.tick, tickT: 0, dmg: sk.tickDmg, slowPct,
    });
    emit(w, { e: 'boneCage', u: u.id, x: Math.round(tx), y: Math.round(ty), r: Math.round(sk.radius * rs) });
  } else if (k === 'soulDrain') {
    w.zones.push({
      id: w.nextId++, kind: 'soulDrain', owner: u.id, team: u.teamId,
      x: u.x, y: u.y, r: sk.radius * rs, warn: sk.warn, t: 0, fired: false,
      dmg: sk.dmg, shieldPer: sk.shieldPerTarget, shieldDur: sk.shieldDur, healPer: sk.healPerTarget,
    });
    emit(w, { e: 'soulDrain', u: u.id, x: Math.round(u.x), y: Math.round(u.y), r: Math.round(sk.radius * rs) });
  }

  // ---- 灾厄 ----
  else if (k === 'rendClaw') {
    const reach = sk.range * rs;
    u.clawCnt = ((u.clawCnt || 0) + 1) % 3;
    const isQuake = u.clawCnt === 0;
    const qMult = u.passiveId === 'quakeFury' ? 1.18 : 1;
    for (const e of enemiesOf(w, u)) {
      const d = Math.hypot(e.x - u.x, e.y - u.y);
      if (d > reach + e.radius) continue;
      if (d > 10 && Math.abs(angleDiff(ang0, Math.atan2(e.y - u.y, e.x - u.x))) > sk.arc * 0.5) continue;
      w.fx.dealDamage(w, u, e, sk.dmg, 'phys', { kind: 'basic' });
    }
    if (isQuake) {
      const qr = sk.quakeRadius * rs;
      for (const e of enemiesOf(w, u)) {
        if (Math.hypot(e.x - u.x, e.y - u.y) <= qr + e.radius) {
          w.fx.dealDamage(w, u, e, sk.quakeDmg * qMult, 'phys', { kind: 'quake' });
          applyStatus(w, e, { type: 'slow', key: 'clawQuake', dur: 1.2, pct: 0.3, src: u.id });
        }
      }
      emit(w, { e: 'clawQuake', u: u.id, x: Math.round(u.x), y: Math.round(u.y), r: Math.round(qr) });
    } else {
      emit(w, { e: 'rendClaw', u: u.id, ax: r2(dir.x), ay: r2(dir.y), r: Math.round(reach) });
    }
  } else if (k === 'rampageCharge') {
    const dist = sk.dist * rs;
    const qMult = u.passiveId === 'quakeFury' ? 1.18 : 1;
    applyStatus(w, u, { type: 'unstoppable', key: 'rampage_u', dur: dist / sk.speed + 0.15, src: u.id });
    u.dash = {
      kind: 'rampageCharge', dirX: dir.x, dirY: dir.y, speed: sk.speed, dist, remaining: dist, traveled: 0,
      throughWalls: false, sweep: true, hit: [], dmg: sk.dmg * qMult, width: sk.width * rs,
      knockDist: sk.knockDist, slamRadius: sk.slamRadius * rs, slamDmg: sk.slamDmg * qMult, slamStun: sk.slamStun,
    };
    emit(w, { e: 'rampageCharge', u: u.id, ax: r2(dir.x), ay: r2(dir.y) });
  } else if (k === 'wrathRoar') {
    cleanse(w, u);
    const sh = sk.shield * (u.passiveId === 'moltenArmor' ? 1.3 : 1);
    addShield(w, u, sh, sk.shieldDur, 'wrathRoar');
    const rad = sk.radius * rs;
    for (const e of enemiesOf(w, u)) {
      const d = Math.hypot(e.x - u.x, e.y - u.y);
      if (d <= rad + e.radius) {
        w.fx.dealDamage(w, u, e, sk.dmg, 'magic', { kind: 'wrathRoar' });
        const nd = norm(e.x - u.x, e.y - u.y);
        applyStatus(w, e, { type: 'knockback', dur: 0.25, src: u.id, data: { dirX: nd.x || 1, dirY: nd.y, dist: sk.knockDist } });
        applyStatus(w, e, { type: 'slow', key: 'wrathSlow', dur: sk.slowDur, pct: sk.slowPct, src: u.id });
      }
    }
    emit(w, { e: 'wrathRoar', u: u.id, x: Math.round(u.x), y: Math.round(u.y), r: Math.round(rad) });
  } else if (k === 'doomLeap') {
    const tx = u.x + dir.x * Math.min(c.dist, sk.range * rs);
    const ty = u.y + dir.y * Math.min(c.dist, sk.range * rs);
    const scorchDur = sk.scorchDur + (u.passiveId === 'moltenArmor' ? 1.5 : 0);
    w.zones.push({
      id: w.nextId++, kind: 'doomLeap', owner: u.id, team: u.teamId,
      x: tx, y: ty, r: sk.radius * rs, warn: sk.warn, t: 0, landed: false,
      dmg: sk.dmg, stunDur: sk.stunDur, scorchDur, tick: sk.scorchTick, tickT: 0, scorchDmg: sk.scorchDmg,
    });
    emit(w, { e: 'doomLeapWarn', u: u.id, x: Math.round(tx), y: Math.round(ty), r: Math.round(sk.radius * rs) });
  }

  // ---- 猎核 ----
  else if (k === 'pierceShot') {
    const emp = u.empowerUntil && w.time <= u.empowerUntil ? (u.empowerMult || 1.8) : 1;
    if (emp > 1) u.empowerUntil = 0;
    const cap = u.passiveId === 'weakSpot' ? 230 : sk.bossPctCap;
    w.projectiles.push({
      id: w.nextId++, kind: 'pierceShot', owner: u.id, team: u.teamId,
      x: u.x + dir.x * (u.radius + 8), y: u.y + dir.y * (u.radius + 8),
      dirX: dir.x, dirY: dir.y, speed: sk.speed, range: sk.range * rs, travel: 0,
      width: sk.width * rs, dmg: sk.dmg * emp, bossPctHp: sk.bossPctHp, bossPctCap: cap, emp: emp > 1,
    });
    emit(w, { e: 'pierceShot', u: u.id, ax: r2(dir.x), ay: r2(dir.y), emp: emp > 1 ? 1 : 0 });
  } else if (k === 'weakMark') {
    const markDur = u.passiveId === 'weakSpot' ? 6.5 : sk.markDur;
    w.projectiles.push({
      id: w.nextId++, kind: 'weakMark', owner: u.id, team: u.teamId,
      x: u.x + dir.x * (u.radius + 8), y: u.y + dir.y * (u.radius + 8),
      dirX: dir.x, dirY: dir.y, speed: sk.speed, range: sk.range * rs, travel: 0,
      width: sk.width * rs, dmg: sk.dmg, markDur, shredPct: sk.shredPct, trueBonus: sk.trueBonus,
    });
    emit(w, { e: 'weakMark', u: u.id, ax: r2(dir.x), ay: r2(dir.y) });
  } else if (k === 'orbitalPierce') {
    const len = sk.length * rs, hw = sk.width * rs;
    const x2 = u.x + dir.x * len, y2 = u.y + dir.y * len;
    for (const e of enemiesOf(w, u)) {
      if (segPointDist(e.x, e.y, u.x, u.y, x2, y2) <= hw + e.radius) {
        const missingPct = clamp(1 - e.hp / Math.max(1, e.maxHp), 0, 1);
        const dmg = sk.dmg + sk.execBonusMax * missingPct;
        w.fx.dealDamage(w, u, e, dmg, 'phys', { kind: 'orbitalPierce', ignoreArmor: sk.ignoreArmor });
      }
    }
    emit(w, { e: 'orbitalPierce', u: u.id, x1: Math.round(u.x), y1: Math.round(u.y), x2: Math.round(x2), y2: Math.round(y2), w: Math.round(hw) });
  }

  // ---- 圣律 ----
  else if (k === 'healBolt') {
    const healMult = u.passiveId === 'graceFlow' ? 1.2 : 1;
    w.projectiles.push({
      id: w.nextId++, kind: 'healBolt', owner: u.id, team: u.teamId,
      x: u.x + dir.x * (u.radius + 8), y: u.y + dir.y * (u.radius + 8),
      dirX: dir.x, dirY: dir.y, speed: sk.speed, range: sk.range * rs, travel: 0,
      width: sk.width * rs, dmg: sk.dmg, healLowest: sk.healLowest * healMult, healRange: sk.healRange,
    });
    emit(w, { e: 'healBolt', u: u.id, ax: r2(dir.x), ay: r2(dir.y) });
  } else if (k === 'redeemPulse') {
    const rad = sk.radius * rs;
    const healMult = u.passiveId === 'graceFlow' ? 1.2 : 1;
    for (const a of w.units) {
      if (a.dead || a.npc || a.teamId !== u.teamId) continue;
      if (Math.hypot(a.x - u.x, a.y - u.y) <= rad + a.radius) {
        const h = Math.round(sk.heal * healMult);
        a.hp = Math.min(a.maxHp, a.hp + h);
        cleanse(w, a);
        emit(w, { e: 'heal', u: a.id, a: h });
      }
    }
    for (const e of enemiesOf(w, u)) {
      if (Math.hypot(e.x - u.x, e.y - u.y) <= rad + e.radius) {
        w.fx.dealDamage(w, u, e, sk.dmg, 'magic', { kind: 'redeemPulse' });
      }
    }
    emit(w, { e: 'redeemPulse', u: u.id, x: Math.round(u.x), y: Math.round(u.y), r: Math.round(rad) });
  } else if (k === 'aegisDome') {
    const tx = u.x + dir.x * Math.min(c.dist, sk.range * rs);
    const ty = u.y + dir.y * Math.min(c.dist, sk.range * rs);
    const dur = u.passiveId === 'sanctuary' ? 4.5 : sk.dur;
    const dmgReduce = u.passiveId === 'sanctuary' ? 0.48 : sk.dmgReduce;
    const shMult = u.passiveId === 'graceFlow' ? 1.2 : 1;
    w.zones.push({
      id: w.nextId++, kind: 'aegisDome', owner: u.id, team: u.teamId,
      x: tx, y: ty, r: sk.radius * rs, dur, t: 0, dmgReduce, tick: sk.tick, tickT: 0, tickShield: Math.round(sk.tickShield * shMult),
    });
    emit(w, { e: 'aegisDome', u: u.id, x: Math.round(tx), y: Math.round(ty), r: Math.round(sk.radius * rs) });
  } else if (k === 'holyRevive') {
    const rad = sk.radius * rs;
    const mult = u.passiveId === 'graceFlow' ? 1.2 : 1;
    for (const a of w.units) {
      if (a.npc || a.teamId !== u.teamId) continue;
      if (a.dead && a.respawnAt && a.respawnAt > 0) {
        a.respawnAt = Math.max(w.time + 0.2, a.respawnAt - sk.reviveCut);
        emit(w, { e: 'reviveBoost', u: a.id });
      } else if (!a.dead && Math.hypot(a.x - u.x, a.y - u.y) <= rad) {
        const h = Math.round(sk.heal * mult);
        a.hp = Math.min(a.maxHp, a.hp + h);
        addShield(w, a, Math.round(sk.shield * mult), sk.shieldDur, 'holyRevive');
        applyStatus(w, a, { type: 'haste', key: 'holyReviveHaste', dur: sk.hasteDur, pct: sk.hastePct, src: u.id });
        emit(w, { e: 'heal', u: a.id, a: h });
      }
    }
    emit(w, { e: 'holyRevive', u: u.id, x: Math.round(u.x), y: Math.round(u.y), r: Math.round(rad) });
  }

  // ---- 铁壁 ----
  else if (k === 'shieldBash') {
    const reach = sk.range * rs;
    const sh = sk.hitShield * (u.passiveId === 'titanShield' ? 1.25 : 1);
    let hit = false;
    for (const e of enemiesOf(w, u)) {
      const d = Math.hypot(e.x - u.x, e.y - u.y);
      if (d > reach + e.radius) continue;
      if (d > 10 && Math.abs(angleDiff(ang0, Math.atan2(e.y - u.y, e.x - u.x))) > sk.arc * 0.5) continue;
      w.fx.dealDamage(w, u, e, sk.dmg, 'phys', { kind: 'basic' });
      hit = true;
    }
    if (hit) addShield(w, u, sh, sk.shieldDur, 'shieldBash');
    emit(w, { e: 'shieldBash', u: u.id, ax: r2(dir.x), ay: r2(dir.y), r: Math.round(reach) });
  } else if (k === 'emTaunt') {
    const reach = sk.range * rs;
    const sh = sk.shield * (u.passiveId === 'titanShield' ? 1.25 : 1);
    addShield(w, u, sh, sk.shieldDur, 'emTaunt');
    for (const e of enemiesOf(w, u)) {
      const d = Math.hypot(e.x - u.x, e.y - u.y);
      if (d > reach + e.radius) continue;
      if (d > 10 && Math.abs(angleDiff(ang0, Math.atan2(e.y - u.y, e.x - u.x))) > sk.arc * 0.5) continue;
      w.fx.dealDamage(w, u, e, sk.dmg, 'magic', { kind: 'emTaunt' });
      e.tauntBy = u.id; e.tauntUntil = w.time + sk.tauntDur; e.tauntWeak = sk.weakOtherPct;
      emit(w, { e: 'taunted', u: e.id, by: u.id });
    }
    emit(w, { e: 'emTaunt', u: u.id, ax: r2(dir.x), ay: r2(dir.y), r: Math.round(reach) });
  }
  c.phase = 'recovery'; c.t = 0; c.windup = sk.recovery || 0.14;
}

/** 专属角色弹道命中判定 */
export function stepProjBoss(w, p, owner) {
  for (const e of enemiesOf(w, owner)) {
    if (e.flags.untargetable) continue;
    if (Math.hypot(e.x - p.x, e.y - p.y) > p.width + e.radius) continue;
    if (p.kind === 'corePulse' || p.kind === 'ringBarrage') {
      w.fx.dealDamage(w, owner, e, p.dmg, 'magic', { kind: p.kind });
      if (p.slow) applyStatus(w, e, { type: 'slow', key: 'abyssSlow', dur: 1.2, pct: 0.25, src: owner.id });
      return true;
    }
    if (p.kind === 'pierceShot') {
      let dmg = p.dmg;
      if (e.isBossHero) dmg += Math.min(p.bossPctCap || 180, e.hp * (p.bossPctHp || 0.025));
      w.fx.dealDamage(w, owner, e, dmg, 'phys', { kind: 'basic' });
      return true;
    }
    if (p.kind === 'weakMark') {
      w.fx.dealDamage(w, owner, e, p.dmg, 'magic', { kind: 'weakMark' });
      e.weakMarkUntil = w.time + p.markDur; e.weakShred = p.shredPct; e.weakTrue = p.trueBonus;
      emit(w, { e: 'weakMarked', u: e.id, d: p.markDur });
      return true;
    }
    if (p.kind === 'healBolt') {
      w.fx.dealDamage(w, owner, e, p.dmg, 'magic', { kind: 'basic' });
      let best = null, bestRatio = 2;
      for (const a of w.units) {
        if (a.dead || a.npc || a.teamId !== owner.teamId) continue;
        if (Math.hypot(a.x - owner.x, a.y - owner.y) > (p.healRange || 520)) continue;
        const ratio = a.hp / Math.max(1, a.maxHp);
        if (ratio < bestRatio) { bestRatio = ratio; best = a; }
      }
      if (best) { const h = Math.round(p.healLowest || 46); best.hp = Math.min(best.maxHp, best.hp + h); emit(w, { e: 'heal', u: best.id, a: h }); }
      return true;
    }
  }
  return false;
}

export function dashSweepBoss(w, u, d) {
  if (d.kind !== 'rampageCharge') return;
  for (const e of enemiesOf(w, u)) {
    if (d.hit.includes(e.id) || e.flags.untargetable) continue;
    if (Math.hypot(e.x - u.x, e.y - u.y) <= d.width + e.radius) {
      d.hit.push(e.id);
      w.fx.dealDamage(w, u, e, d.dmg, 'phys', { kind: 'rampageCharge' });
      applyStatus(w, e, { type: 'knockback', dur: 0.25, src: u.id, data: { dirX: d.dirX, dirY: d.dirY, dist: d.knockDist } });
    }
  }
}

export function dashWallBoss(w, u, d) {
  if (d.kind !== 'rampageCharge') return;
  for (const e of enemiesOf(w, u)) {
    if (Math.hypot(e.x - u.x, e.y - u.y) <= d.slamRadius + e.radius) {
      w.fx.dealDamage(w, u, e, d.slamDmg, 'phys', { kind: 'rampageSlam' });
      applyStatus(w, e, { type: 'stun', dur: d.slamStun, src: u.id });
    }
  }
  emit(w, { e: 'rampageSlam', u: u.id, x: Math.round(u.x), y: Math.round(u.y), r: Math.round(d.slamRadius) });
}

export function updateBossHeroes(w, dt) {
  for (const u of w.units) {
    if (u.dead || u.npc) continue;
    if (u.bastionUntil && w.time >= u.bastionUntil) {
      const sk = u.bastionSk, taken = u.bastionTaken || 0;
      u.bastionUntil = 0; u.bastionTaken = 0; u.bastionSk = null;
      if (sk) {
        const ratio = u.passiveId === 'vengeanceCore' ? 0.75 : sk.reflectRatio;
        const dmg = sk.baseBurst + taken * ratio;
        const rad = sk.burstRadius * rScale(u);
        for (const e of enemiesOf(w, u)) {
          if (Math.hypot(e.x - u.x, e.y - u.y) <= rad + e.radius) {
            w.fx.dealDamage(w, u, e, dmg, 'true', { kind: 'ironBastion' });
            if (u.passiveId === 'vengeanceCore') applyStatus(w, e, { type: 'stun', dur: 1.0, src: u.id });
          }
        }
        emit(w, { e: 'bastionBurst', u: u.id, x: Math.round(u.x), y: Math.round(u.y), r: Math.round(rad), d: Math.round(dmg) });
      }
    }
    if (u.shieldWall && w.time > u.shieldWall.until) u.shieldWall = null;
  }

  for (const g of w.units) {
    if (g.kind !== 'guard' || g.dead) continue;
    if (w.time >= g.guardUntil) { g.dead = true; g.hp = 0; continue; }
    let best = null, bd = 1e9;
    for (const e of enemiesOf(w, g)) {
      if (e.npc || e.inSafe) continue;
      const d = Math.hypot(e.x - g.x, e.y - g.y);
      if (d < bd) { bd = d; best = e; }
    }
    if (best) {
      const dir = norm(best.x - g.x, best.y - g.y);
      g.facing = Math.atan2(dir.y, dir.x);
      if (bd > g.radius + best.radius + 14) g.move = { x: dir.x, y: dir.y };
      else {
        g.move = { x: 0, y: 0 }; g.atkCd -= dt;
        if (g.atkCd <= 0) {
          g.atkCd = 0.95;
          const owner = w.units.find(x => x.id === g.ownerId) || g;
          w.fx.dealDamage(w, owner, best, g.guardDmg, 'phys', { kind: 'guardHit' });
          emit(w, { e: 'guardHit', u: g.id, x: Math.round(best.x), y: Math.round(best.y) });
        }
      }
    } else g.move = { x: 0, y: 0 };
  }
  w.units = w.units.filter(u => !(u.kind === 'guard' && u.dead));

  const keep = [];
  for (const z of w.zones) {
    const owner = w.units.find(u => u.id === z.owner);
    if (z.kind === 'crossLaser') {
      z.t += dt;
      if (owner && !owner.dead) { z.x = owner.x; z.y = owner.y; }
      if (z.t >= z.warn && z.t <= z.warn + z.dur && owner && !owner.dead) {
        z.tickT += dt;
        const frac = clamp((z.t - z.warn) / z.dur, 0, 1);
        const curAng = z.ang0 + z.rot * frac;
        if (z.tickT >= z.tick) {
          z.tickT -= z.tick;
          for (const e of enemiesOf(w, owner)) {
            for (let b = 0; b < 4; b++) {
              const a = curAng + b * Math.PI / 2;
              const x2 = z.x + Math.cos(a) * z.len, y2 = z.y + Math.sin(a) * z.len;
              if (segPointDist(e.x, e.y, z.x, z.y, x2, y2) <= z.width * 0.5 + e.radius) {
                w.fx.dealDamage(w, owner, e, z.dmg, 'magic', { kind: 'zone' });
                break;
              }
            }
          }
        }
      }
      if (z.t < z.warn + z.dur && owner && !owner.dead) keep.push(z);
    } else if (z.kind === 'collapseStrike') {
      z.t += dt;
      if (z.t >= z.delay + z.warn && !z.fired) {
        z.fired = true;
        if (owner && !owner.dead) {
          for (const e of enemiesOf(w, owner)) {
            if (Math.hypot(e.x - z.x, e.y - z.y) <= z.r + e.radius) w.fx.dealDamage(w, owner, e, z.dmg, 'magic', { kind: 'collapseStrike' });
          }
        }
        emit(w, { e: 'collapseBoom', x: Math.round(z.x), y: Math.round(z.y), r: Math.round(z.r) });
      }
      if (!z.fired) keep.push(z);
    } else if (z.kind === 'boneCage') {
      z.t += dt;
      if (z.t >= z.warn && z.t <= z.warn + z.dur && owner && !owner.dead) {
        z.tickT += dt;
        if (z.tickT >= z.tick) {
          z.tickT -= z.tick;
          for (const e of enemiesOf(w, owner)) {
            if (Math.hypot(e.x - z.x, e.y - z.y) <= z.r + e.radius) {
              w.fx.dealDamage(w, owner, e, z.dmg, 'magic', { kind: 'zone' });
              applyStatus(w, e, { type: 'slow', key: 'boneCageSlow', dur: z.tick + 0.3, pct: z.slowPct, src: owner.id, quiet: true });
            }
          }
        }
      }
      if (z.t < z.warn + z.dur) keep.push(z);
    } else if (z.kind === 'soulDrain') {
      z.t += dt;
      if (owner && !owner.dead) { z.x = owner.x; z.y = owner.y; }
      if (z.t >= z.warn && !z.fired) {
        z.fired = true;
        if (owner && !owner.dead) {
          let count = 0;
          for (const e of enemiesOf(w, owner)) {
            if (Math.hypot(e.x - z.x, e.y - z.y) <= z.r + e.radius) { w.fx.dealDamage(w, owner, e, z.dmg, 'magic', { kind: 'soulDrain' }); count++; }
          }
          for (const g of w.units) if (g.kind === 'guard' && g.ownerId === owner.id && !g.dead && Math.hypot(g.x - z.x, g.y - z.y) <= z.r) count++;
          if (count > 0) {
            addShield(w, owner, z.shieldPer * count, z.shieldDur, 'soulDrain');
            const h = Math.round(z.healPer * count);
            owner.hp = Math.min(owner.maxHp, owner.hp + h);
            emit(w, { e: 'heal', u: owner.id, a: h });
          }
          emit(w, { e: 'soulBurst', u: owner.id, x: Math.round(z.x), y: Math.round(z.y), r: Math.round(z.r) });
        }
      }
      if (!z.fired) keep.push(z);
    } else if (z.kind === 'doomLeap') {
      z.t += dt;
      if (z.t >= z.warn && !z.landed) {
        z.landed = true;
        if (owner && !owner.dead) {
          owner.x = z.x; owner.y = z.y;
          for (const e of enemiesOf(w, owner)) {
            if (Math.hypot(e.x - z.x, e.y - z.y) <= z.r + e.radius) {
              w.fx.dealDamage(w, owner, e, z.dmg, 'phys', { kind: 'doomLeap' });
              applyStatus(w, e, { type: 'stun', dur: z.stunDur, src: owner.id });
            }
          }
          emit(w, { e: 'doomLand', u: owner.id, x: Math.round(z.x), y: Math.round(z.y), r: Math.round(z.r) });
        }
      } else if (z.landed && owner && !owner.dead) {
        z.tickT += dt;
        if (z.tickT >= z.tick) {
          z.tickT -= z.tick;
          for (const e of enemiesOf(w, owner)) {
            if (Math.hypot(e.x - z.x, e.y - z.y) <= z.r + e.radius) w.fx.dealDamage(w, owner, e, z.scorchDmg, 'magic', { kind: 'zone' });
          }
        }
      }
      if (z.t < z.warn + z.scorchDur) keep.push(z);
    } else if (z.kind === 'aegisDome') {
      z.t += dt; z.tickT += dt;
      if (z.tickT >= z.tick) {
        z.tickT -= z.tick;
        for (const a of w.units) {
          if (a.dead || a.npc || a.teamId !== z.team) continue;
          if (Math.hypot(a.x - z.x, a.y - z.y) <= z.r + a.radius) addShield(w, a, z.tickShield, 2.0, 'aegisDome');
        }
      }
      if (z.t < z.dur) keep.push(z);
    } else keep.push(z);
  }
  w.zones = keep;
}

export function zoneBossSnap(w) {
  const out = [];
  for (const z of w.zones) {
    if (z.kind === 'crossLaser') {
      const active = z.t >= z.warn ? 1 : 0;
      const frac = active ? clamp((z.t - z.warn) / z.dur, 0, 1) : 0;
      out.push({ k: 'crossLaser', x: Math.round(z.x), y: Math.round(z.y), a: r2(z.ang0 + z.rot * frac), l: Math.round(z.len), w: Math.round(z.width), ac: active, p: r2(active ? frac : z.t / z.warn), tm: z.team });
    } else if (z.kind === 'collapseStrike' && z.t >= z.delay) {
      out.push({ k: 'collapseStrike', x: Math.round(z.x), y: Math.round(z.y), r: Math.round(z.r), p: r2((z.t - z.delay) / z.warn), tm: z.team });
    } else if (z.kind === 'boneCage') {
      out.push({ k: 'boneCage', x: Math.round(z.x), y: Math.round(z.y), r: Math.round(z.r), ac: z.t >= z.warn ? 1 : 0, p: r2(z.t < z.warn ? z.t / z.warn : (z.t - z.warn) / z.dur), tm: z.team });
    } else if (z.kind === 'soulDrain') {
      out.push({ k: 'soulDrain', x: Math.round(z.x), y: Math.round(z.y), r: Math.round(z.r), p: r2(z.t / z.warn), tm: z.team });
    } else if (z.kind === 'doomLeap') {
      out.push({ k: 'doomLeap', x: Math.round(z.x), y: Math.round(z.y), r: Math.round(z.r), ac: z.landed ? 1 : 0, p: r2(z.landed ? (z.t - z.warn) / z.scorchDur : z.t / z.warn), tm: z.team });
    } else if (z.kind === 'aegisDome') {
      out.push({ k: 'aegisDome', x: Math.round(z.x), y: Math.round(z.y), r: Math.round(z.r), p: r2(z.t / z.dur), tm: z.team });
    }
  }
  return out;
}

export function snapBossHero(w, u) {
  const o = {};
  if (u.kind === 'guard') o.gd = 1;
  if (u.shieldWall && w.time <= u.shieldWall.until) o.sw = [r2(u.shieldWall.ax), r2(u.shieldWall.ay), Math.round(u.shieldWall.dist), Math.round(u.shieldWall.hw)];
  if (u.weakMarkUntil && w.time <= u.weakMarkUntil) o.wk = 1;
  if (u.tauntUntil && w.time <= u.tauntUntil) o.tn = 1;
  if (u.bastionUntil && w.time <= u.bastionUntil) o.bt = 1;
  if (u.empowerUntil && w.time <= u.empowerUntil) o.em = 1;
  if (u.isBossHero) {
    o.bh = 1; o.bs = r2(u.bossScale || 1); o.rs = r2(u.rangeScale || 1);
    if (u.bossCharges) {
      o.bc = {};
      for (const s of ['s1', 's2', 's3']) { const ch = u.bossCharges[s]; if (ch) o.bc[s] = [ch.cur, ch.max, r2(ch.t), r2(ch.maxCd)]; }
    }
  } else if (u.bossScale && u.bossScale !== 1) {
    o.bs = r2(u.bossScale);
  }
  return o;
}
