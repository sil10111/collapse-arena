import { hitsRectWall } from './physics.js';
// 技能执行器：输入消费、施法前摇/打断回滚、命中管线、弹道、被动与强化钩子
import { DT, emit, norm, angleDiff, segPointDist, enemiesOf, getUnit, hasAug, augVal, clamp } from './core.js';
import { applyStatus, recompute, addShield, absorbShield, shieldTotal, removeStatusKey } from './statusSystem.js';
import { HEROES } from '../config/heroes/index.js';
import { AUGMENT_BY_ID } from '../config/augments.js';
import { RULES } from '../protocol.js';
import { castSpell } from './spells.js';
import { SPELLS } from '../config/spells.js';
import { fireArrow, stepLight, castAegis, aegisTick, aegisCheck, startLeap, fireBeam, splitDistOf, reachOf, cleanupArcher } from './shengshe.js';
import { startRecall } from './lane.js';
import { neutralHit } from './jungle.js';
import { JUNGLE } from '../config/jungle.js';
import { JUNGLE5 } from '../config/rift.js';
import { HERO2_KINDS, startHero2, updateCast2, stepDart, dartJump, ramSweep, skyLand, ramSlamExtra, tickHero2, afterimageBonus, consumeAfterimage } from './heroes2.js';
import { HERO3_KINDS, BASIC3, PROJ3, startHero3, updateCast3, pounceSweep, pounceLand, basicBonus3, basicAfter3, basicCdMult3, dmgMult3, onKill3, fireBasic3, stepProj3, tickHero3 } from './heroes3.js';
import { HERO4_KINDS, BASIC4, PROJ4, startHero4, updateCast4, fireBasic4, stepProj4, tickHero4, dashEnd4, hero4CastPassive, projSpeedMult4, onDamaged4, updateHeroes4 } from './heroes4.js';
import { HERO5_KINDS, BASIC5, PROJ5, webSwing5, startHero5, updateCast5, fireBasic5, stepProj5, tickHero5, dashSweep5, dashEnd5, basicCdMult5, dmgMult5, onKill5 } from './heroes5.js';
import { rScale, consumeBossCharge, tickBossCharges, bossCdrMult, bossAsMult, bossDamageMult, bossAfterDamage, onCrystalDestroyed, onWallDestroyed, castBossTactical, switchReconDrone, inSanctuary, onBossReap } from './bossMode.js';
import { BOSS_HERO_KINDS, BASIC_BOSS, PROJ_BOSS, startBossHero, updateCastBoss, stepProjBoss, checkInterceptWall, dashSweepBoss, dashWallBoss } from './bossHeroes.js';
import { isRefineFull, refineTick, releaseBlast, cancelCharge, launchTongue, stepTongue, doSpit, flameTick, flameSteer, cleanupUnit, isSwallowed } from './tuntian.js';

export const SLOTS = ['basic', 's1', 's2', 's3', 'sp'];
export const heroOf = u => HEROES[u.heroId];
export function skillOf(u, slot) {
  const h = heroOf(u);
  return slot === 'basic' ? h.basic : h.skills.find(s => s.slot === slot) || null;
}
const passiveOf = u => heroOf(u).passives.find(p => p.id === u.passiveId) || null;

// ---------------- 阶段 1：按序号消费输入 ----------------
export function consumeInputs(w) {
  for (const u of w.units) {
    if (u.dead || u.npc) continue;
    const p = w.players[u.playerSlot];
    const inp = w.inputs[u.playerSlot];
    if (inp) {
      const m = norm(Number(inp.mx) || 0, Number(inp.my) || 0);
      const mag = Math.min(1, m.d);
      u.move = { x: m.x * mag, y: m.y * mag };
      const a = norm(Number(inp.ax) || 0, Number(inp.ay) || 0);
      if (a.d > 0) u.aim = { x: a.x, y: a.y };
      if (Array.isArray(inp.acts) && inp.acts.length) {
        const acts = inp.acts.slice().sort((x, y) => (x.seq | 0) - (y.seq | 0));
        for (const act of acts) {
          const seq = act.seq | 0;
          if (seq <= p.lastSeq) continue;
          p.lastSeq = seq;
          if (act.slot === 'rc') { startRecall(w, u); continue; }   // 3v3 回城
          if (act.slot === 'tac') { castBossTactical(w, u); continue; }
          if (act.slot === 'dtab' && u.isBossHero) { switchReconDrone(w, 'next'); continue; }
          if (/^d[0-4]$/.test(act.slot) && u.isBossHero) { switchReconDrone(w, +act.slot[1]); continue; }
          if (!SLOTS.includes(act.slot)) continue;
          const ph = act.ph === 'down' || act.ph === 'up' || act.ph === 'cancel' ? act.ph : undefined;
          if (ph === 'up' || ph === 'cancel') { chargeSignal(w, u, act.slot, ph); continue; }
          u.bufQ.push({ slot: act.slot, ax: Number(act.ax) || 0, ay: Number(act.ay) || 0, ttl: RULES.inputBuffer, ph });
          if (u.bufQ.length > 6) u.bufQ.shift();
        }
        inp.acts = [];
      }
    }
    // 缓冲队列：按顺序尝试；失败的指令保留等待（如技能前摇中），但不阻塞其后的小技能（闪现可在前摇中释放）
    if (u.bufQ.length) {
      const keep = [];
      for (const b of u.bufQ) {
        if (tryStart(w, u, b.slot, b.ax, b.ay, b.ph)) continue;
        b.ttl -= DT;
        if (b.ttl > 0) keep.push(b);
      }
      u.bufQ = keep;
    }
    u.buffer = u.bufQ[0] || null;
  }
}

/** 蓄力技能：松手 / 取消。若蓄力尚未开始（仍在缓冲中），把缓冲的按下标记为点按或移除 */
function chargeSignal(w, u, slot, ph) {
  const c = u.cast;
  if (c && c.kind === 'chargeBlast' && c.slot === slot) {
    if (ph === 'cancel') cancelCharge(w, u, c); else c.release = true;
    return;
  }
  const i = u.bufQ.findIndex(b => b.slot === slot && b.ph === 'down');
  if (i >= 0) { if (ph === 'cancel') u.bufQ.splice(i, 1); else u.bufQ[i].ph = 'tap'; }
}

function autoTarget(w, u, maxD) {
  let best = null, bd = maxD;
  for (const e of enemiesOf(w, u)) {
    if (e.flags.untargetable) continue;
    const d = Math.hypot(e.x - u.x, e.y - u.y);
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}

export function cooldownFor(u, slot, sk) {
  let cd = sk.cd;
  if (slot === 'basic') cd *= augVal(u, 'swiftBlade', 'basicCdMult', 1) * augVal(u, 'rapidShot', 'basicCdMult', 1);
  if (slot === 's1') cd = Math.max(0.5, cd - augVal(u, 'agility', 's1CdReduce') - augVal(u, 'roarMight', 'cdReduce'));
  if (slot === 's2') cd = Math.max(0.5, cd - augVal(u, 'stanceMaster', 'cdReduce') - augVal(u, 'nimbleTongue', 'cdReduce'));
  if (slot === 's3') cd = Math.max(0.5, cd - augVal(u, 'beamMaster', 'cdReduce'));
  if (slot === 'basic' && u.aegis) cd /= 1 + heroOf(u).skills[0].atkSpeed;
  if (slot === 'basic' && u.istat && u.istat.as) cd /= 1 + u.istat.as;
  if (slot === 'basic') cd = cd * basicCdMult3(u) * basicCdMult5(u) / bossAsMult(u, u.lastTime || 0);                                    // 噬血利爪：低血攻速           // 装备攻速     // 圣盾未破：攻速 +35%
  return cd;
}

/** 尝试开始一次施法；成功返回 true */
export function tryStart(w, u, slot, ax, ay, ph) {
  if (u.dead || u.reconHidden || isSwallowed(u)) return false;
  if (slot === 'tac') return castBossTactical(w, u);
  if (slot === 'sp') return castSpell(w, u, ax, ay);      // 小技能不占用施法槽，可在技能前摇中释放
  const sk = skillOf(u, slot);
  if (!sk) return false;
  const f = u.flags;
  if (sk.kind === 'tongue' && u.devouredTargetId) return doSpit(w, u, ax, ay);   // 二段：吐出
  if (sk.kind === 'shadowDart' && u.dart) return dartJump(w, u);
  if (sk.kind === 'webAnchor' && u.webAnchor && w.time <= u.webAnchor.recastUntil) return webSwing5(w, u);             // 影遁二段：瞬移到影镖
  if (u.dash) return false;
  if (u.cast) {
    // 技能可以取消普攻后摇
    if (!(u.cast.slot === 'basic' && u.cast.phase === 'recovery' && slot !== 'basic')) return false;
    u.cast = null;
  }
  const bCh = u.bossCharges && u.bossCharges[slot];
  if (bCh) { if ((bCh.cur <= 0 || u.cds[slot] > 1e-6) && !w.debug.infiniteCd) return false; }
  else if (u.cds[slot] > 1e-6 && !w.debug.infiniteCd) return false;
  if (slot === 'basic' ? !f.canAttack : !f.canCast) return false;
  if ((sk.kind === 'dashStrike' || sk.kind === 'leap') && !f.canDash) return false;
  if (sk.kind === 'flameBreath' && !(u.resource >= sk.cost - 1e-6)) return false;   // 炼化不足 1 格
  let dir = norm(ax, ay);
  if (dir.d === 0) {
    const t = autoTarget(w, u, slot === 'basic' ? (sk.kind === 'lightArrow' ? reachOf(u) : BASIC3.has(sk.kind) ? sk.range : 420) : (sk.kind === 'holyBeam' ? sk.length : 720));
    if (t) dir = norm(t.x - u.x, t.y - u.y);
    if (dir.d === 0) dir = { x: Math.cos(u.facing), y: Math.sin(u.facing) };
  }
  u.facing = Math.atan2(dir.y, dir.x);
  const cd = cooldownFor(u, slot, sk);
  const kind = slot === 'basic' ? 'basic' : sk.kind;
  if (BOSS_HERO_KINDS.has(kind)) { const ok = startBossHero(w, u, slot, sk, dir, ax, ay, cd); if (ok && bCh) consumeBossCharge(w, u, slot, u.cdMax[slot] || cd); return ok; }
  if (HERO2_KINDS.has(kind)) { const ok = startHero2(w, u, slot, sk, dir, ax, ay, cd); if (ok && bCh) consumeBossCharge(w, u, slot, u.cdMax[slot] || cd); return ok; }
  if (HERO3_KINDS.has(kind)) { const ok = startHero3(w, u, slot, sk, dir, ax, ay, cd); if (ok && bCh) consumeBossCharge(w, u, slot, u.cdMax[slot] || cd); return ok; }
  if (HERO4_KINDS.has(kind)) { const ok = startHero4(w, u, slot, sk, dir, ax, ay, cd); if (ok && bCh) consumeBossCharge(w, u, slot, u.cdMax[slot] || cd); return ok; }
  if (HERO5_KINDS.has(kind)) { const ok = startHero5(w, u, slot, sk, dir, ax, ay, cd); if (ok && bCh) consumeBossCharge(w, u, slot, u.cdMax[slot] || cd); return ok; }
  if (bCh) consumeBossCharge(w, u, slot, cd);
  else { if (kind !== 'chargeBlast') { u.cds[slot] = w.debug.infiniteCd ? 0 : cd; } u.cdMax[slot] = cd; }
  if (kind === 'chargeBlast') {
    u.cast = { slot, kind, phase: 'charge', t: 0, windup: 0, ax: dir.x, ay: dir.y, moveMult: sk.chargeMoveMult, hit: [], refunded: false, countered: false, release: ph !== 'down' };
    emit(w, { e: 'cast', u: u.id, slot, ax: round2(dir.x), ay: round2(dir.y) });
    return true;
  }
  if (kind === 'flameBreath') {
    const R = u.resource;
    const wide = R < heroOf(u).refine.max - 1e-6;          // 释放瞬间（消耗前）炼化未满 -> 宽焰
    u.resource = Math.max(0, R - sk.cost);
    u.cast = { slot, kind, phase: 'active', t: 0, windup: 0, ax: dir.x, ay: dir.y, moveMult: sk.castMoveMult, hit: [], refunded: false, countered: false, wide, tickT: sk.tick };
    u.aim = { x: dir.x, y: dir.y };   // 触屏无持续瞄准时，火焰保持释放方向（仅随之后的瞄准输入转向）
    emit(w, { e: 'cast', u: u.id, slot, ax: round2(dir.x), ay: round2(dir.y), wd: wide ? 1 : 0 });
    return true;
  }
  if (kind === 'holyShield') {
    castAegis(w, u);
    emit(w, { e: 'cast', u: u.id, slot, ax: round2(dir.x), ay: round2(dir.y) });
    return true;
  }
  const moveMult = kind === 'basic' ? sk.castMoveMult : (kind === 'dashStrike' || kind === 'leap') ? 0 : kind === 'counterStance' ? sk.moveMult : kind === 'tongue' ? 0.3 : (sk.castMoveMult ?? 0.2);
  u.cast = { slot, kind, phase: kind === 'counterStance' ? 'active' : 'windup', t: 0, windup: sk.windup || 0, ax: dir.x, ay: dir.y, moveMult, hit: [], refunded: false, countered: false };
  emit(w, { e: 'cast', u: u.id, slot, ax: round2(dir.x), ay: round2(dir.y) });
  if (kind === 'counterStance') {
    applyStatus(w, u, { type: 'unstoppable', key: 'stance_u', dur: sk.stance, src: u.id });
    applyStatus(w, u, { type: 'dmgReduce', key: 'stance_dr', pct: sk.dmgReduction, dur: sk.stance, src: u.id });
  }
  return true;
}
const round2 = v => Math.round(v * 100) / 100;

// ---------------- 阶段 2 辅助：冷却/连段/被动计时 ----------------
export function tickUnitTimers(w, u, dt) {
  let rate = 1;
  if (hasAug(u, 'desperate') && u.hp / u.maxHp < AUGMENT_BY_ID.desperate.hpThreshold) rate = 1 / (1 - AUGMENT_BY_ID.desperate.cdr);
  if (hasAug(u, 'quickCast')) rate *= 1 + AUGMENT_BY_ID.quickCast.rate;
  if (u.istat && u.istat.cdr) rate *= 1 + u.istat.cdr;                    // 装备技能急速
  if (u.statuses.some(s => s.type === 'blueBuff')) rate *= 1 + JUNGLE.buffs.blueBuff.haste;   // 秘法共鸣：技能急速
  rate *= bossCdrMult(u);
  const fr = u.statuses.some(s => s.type === 'frenzy') ? 1 + SPELLS.frenzy.haste : 1;   // 狂暴：冷却加速
  for (const s of SLOTS) {
    if (s === 'basic') u.cds[s] = Math.max(0, u.cds[s] - dt * fr);
    else u.cds[s] = Math.max(0, u.cds[s] - dt * rate * fr);
  }
  if (u.heroId === 'yesuo' || u.heroId === 'panyue') tickHero2(w, u, dt, rate * fr, u.heroId === 'yesuo' ? cooldownFor(u, 's1', skillOf(u, 's1')) : 0);
  tickHero3(w, u);
  tickHero4(w, u);
  u.lastTime = w.time;
  tickHero5(w, u, dt);
  tickBossCharges(w, u, dt, rate * fr);
  refineTick(w, u, dt);
  aegisTick(w, u, dt);
  if (u.combo.timer > 0) { u.combo.timer -= dt; if (u.combo.timer <= 0) { u.combo.timer = 0; u.combo.idx = 0; } }
  if (u.passiveId === 'stillWater' && u.stillArmed) {
    const p = passiveOf(u);
    if (w.time - u.lastDamagedAt >= p.outOfCombat - 1e-9) { grantStillWater(w, u, 'idle'); u.stillArmed = false; }
  }
}

function grantStillWater(w, u, reason) {
  const p = heroOf(u).passives.find(x => x.id === 'stillWater');
  if (!p || u.passiveId !== 'stillWater') return;
  addShield(w, u, p.shield, p.shieldDur, 'stillWater');
  applyStatus(w, u, { type: 'tenacity', key: 'stillTen', pct: p.tenacity, dur: p.tenacityDur, src: u.id });
  emit(w, { e: 'stillWater', u: u.id, r: reason });
}
export const stillWaterShielded = u => u.passiveId === 'stillWater' && u.shields.some(s => s.src === 'stillWater');

// ---------------- 阶段 3：前摇 / 引导 / 打断回滚 ----------------
export function updateCasts(w) {
  for (const u of w.units) {
    if (u.dead || !u.cast) continue;
    const c = u.cast, f = u.flags;
    const sk = skillOf(u, c.slot);
    const interrupted = f.stunned || (c.slot === 'basic' ? f.disarmed : (f.silenced || ((c.kind === 'dashStrike' || c.kind === 'leap' || c.kind === 'groundRam' || c.kind === 'skyfall' || c.kind === 'shuttle' || c.kind === 'pounce') && f.rooted)));
    if (interrupted) {
      if (c.phase === 'windup') { u.cds[c.slot] = 0; if (c.kind === 'shuttle') { u.charges++; u.lockT = 0; } }            // 前摇被打断：冷却回滚
      if (c.kind === 'chargeBlast') u.cds[c.slot] = Math.min(u.cds[c.slot], 1);
      if (c.kind === 'counterStance') endStance(w, u, false);
      if (u.dash && u.dash.cast === c) u.dash = null;
      u.cast = null;
      emit(w, { e: 'interrupt', u: u.id, slot: c.slot, ph: c.phase });
      continue;
    }
    c.t += DT;
    switch (c.kind) {
      case 'basic':
        if (c.phase === 'windup' && c.t >= c.windup - 1e-9) { doBasicHit(w, u, c); c.phase = 'recovery'; }
        else if (c.phase === 'recovery' && c.t >= c.windup + sk.recovery - 1e-9) u.cast = null;
        break;
      case 'dashStrike':
        if (c.phase === 'windup' && c.t >= c.windup - 1e-9) {
          c.phase = 'active';
          u.dash = { kind: 's1', dirX: c.ax, dirY: c.ay, speed: sk.speed, remaining: sk.dist, sweep: true, cast: c };
          emit(w, { e: 'dash', u: u.id });
        } else if (c.phase === 'active' && !u.dash) u.cast = null;
        break;
      case 'leap':
        if (c.phase === 'windup' && c.t >= c.windup - 1e-9) { c.phase = 'active'; startLeap(w, u, c); }
        else if (c.phase === 'active' && !u.dash) u.cast = null;
        break;
      case 'holyBeam':
        if (c.phase === 'windup' && c.t >= c.windup - 1e-9) { c.phase = 'recovery'; fireBeam(w, u, c); }
        else if (c.phase === 'recovery' && c.t >= c.windup + (sk.recovery || 0.1) - 1e-9) u.cast = null;
        break;
      case 'counterStance':
        if (c.t >= sk.stance - 1e-9) endStance(w, u, true);
        break;
      case 'piercingWave':
        if (c.phase === 'windup' && c.t >= c.windup - 1e-9) {
          c.phase = 'recovery';
          w.projectiles.push({ id: w.nextId++, kind: 'wave', slot: c.slot, team: u.teamId, owner: u.id, x: u.x, y: u.y, dirX: c.ax, dirY: c.ay, speed: sk.speed, range: (sk.range + augVal(u, 'swordQi', 'rangeBonus')) * rScale(u), width: sk.width * rScale(u), travel: 0, hit: [] });
          emit(w, { e: 'wave', u: u.id });
        } else if (c.phase === 'recovery' && c.t >= c.windup + (sk.recovery || 0.1) - 1e-9) u.cast = null;
        break;
      case 'chargeBlast':
        if (c.release || c.t >= sk.maxHold - 1e-9) releaseBlast(w, u, c);
        break;
      case 'tongue':
        if (c.phase === 'windup' && c.t >= c.windup - 1e-9) { c.phase = 'recovery'; launchTongue(w, u, c); }
        else if (c.phase === 'recovery' && c.t >= c.windup + sk.recovery - 1e-9) u.cast = null;
        break;
      case 'flameBreath': {
        const a = norm(u.aim.x, u.aim.y);
        if (a.d > 0) flameSteer(u, c, sk);
        c.tickT += DT;
        while (c.tickT >= sk.tick - 1e-9 && u.cast === c) { c.tickT -= sk.tick; flameTick(w, u, c); }
        if (u.cast === c && c.t >= sk.dur - 1e-9) { u.cast = null; emit(w, { e: 'flameEnd', u: u.id }); }
        break;
      }
      default: if (BOSS_HERO_KINDS.has(c.kind)) { if (c.phase === 'windup' && c.t >= c.windup - 1e-9) updateCastBoss(w, u, c, sk); else if (c.phase === 'recovery' && c.t >= c.windup - 1e-9) u.cast = null; } else if (!updateCast2(w, u, c, sk) && !updateCast3(w, u, c, sk) && !updateCast4(w, u, c, sk) && !updateCast5(w, u, c, sk)) u.cast = null;
    }
  }
}

function coneTargets(w, u, ax, ay, range, coneDeg) {
  const out = [];
  const a = Math.atan2(ay, ax);
  for (const e of enemiesOf(w, u)) {
    if (e.flags.untargetable) continue;
    const dx = e.x - u.x, dy = e.y - u.y;
    const d = Math.hypot(dx, dy);
    if (d > range + e.radius) continue;
    if (d > u.radius + e.radius && angleDiff(Math.atan2(dy, dx), a) > (coneDeg * Math.PI / 180) / 2) continue;
    out.push(e);
  }
  return out;
}

function doBasicHit(w, u, c) {
  const b = heroOf(u).basic;
  if (b.kind === 'lightArrow') { fireArrow(w, u, c); return; }
  if (BASIC3.has(b.kind)) { fireBasic3(w, u, c); return; }
  if (BASIC4.has(b.kind)) { fireBasic4(w, u, c); return; }
  if (BASIC5.has(b.kind)) { fireBasic5(w, u, c); return; }
  if (BASIC_BOSS.has(b.kind)) { updateCastBoss(w, u, c, b); return; }
  const nh = b.hits.length, idx = u.combo.idx % nh, last = idx === nh - 1;
  const pas = passiveOf(u);
  const range = (b.range + (stillWaterShielded(u) ? pas.rangeBonus : 0) + augVal(u, 'bladeDance', 'rangeBonus')) * rScale(u);
  let dmg = b.hits[idx] * (1 + augVal(u, 'bladeDance', 'basicDmg'));
  if (last && hasAug(u, 'swiftBlade')) dmg += AUGMENT_BY_ID.swiftBlade.thirdBonus;
  const aiBonus = afterimageBonus(w, u);
  const targets = coneTargets(w, u, c.ax, c.ay, range, b.coneDeg);
  emit(w, { e: 'swing', u: u.id, cb: idx, ax: round2(c.ax), ay: round2(c.ay), r: range, n: targets.length });
  for (const t of targets) {
    const dealt = dealDamage(w, u, t, dmg + aiBonus + basicBonus3(w, u, t), 'phys', { kind: 'basic', combo: idx });
    basicAfter3(w, u, t, dealt);
    if (last && b.thirdShadow && !t.dead) dealDamage(w, u, t, b.thirdShadow, 'magic', { kind: 'basic', combo: idx });
    if (last && b.thirdSlowPct) applyStatus(w, t, { type: 'slow', key: 'slow_basic3', pct: b.thirdSlowPct, dur: b.thirdSlowDur, src: u.id });
    if (u.nextBasicSlow) {
      const a = AUGMENT_BY_ID.blinkStep;
      applyStatus(w, t, { type: 'slow', key: 'slow_blink', pct: a.slowPct, dur: a.slowDur, src: u.id });
    }
    onHeroHit(w, u, t, { third: last, skill: false });
  }
  if (targets.length) { u.nextBasicSlow = false; if (aiBonus) consumeAfterimage(w, u); }
  if (last && b.thirdStep > 0 && u.flags.canMove) u.dash = { kind: 'lunge', dirX: c.ax, dirY: c.ay, speed: b.thirdStep / b.thirdStepTime, remaining: b.thirdStep, sweep: false };
  u.combo.idx = (idx + 1) % nh;
  u.combo.timer = b.comboWindow;
}

function endStance(w, u, natural) {
  const c = u.cast;
  const sk = skillOf(u, 's2');
  removeStatusKey(w, u, 'stance_u');
  removeStatusKey(w, u, 'stance_dr');
  if (natural && c && !c.countered) {
    const dir = { x: Math.cos(u.facing), y: Math.sin(u.facing) };
    const ts = coneTargets(w, u, dir.x, dir.y, sk.counterRadius, sk.counterConeDeg);
    emit(w, { e: 'slash', u: u.id, ax: round2(dir.x), ay: round2(dir.y), r: sk.counterRadius, k: 'miss' });
    for (const t of ts) { dealDamage(w, u, t, sk.missDmg, 'phys', { kind: 'skill', slot: 's2' }); onHeroHit(w, u, t, { skill: true }); }
  }
  if (u.cast === c) u.cast = null;
}

/** 命中英雄后的被动钩子（乘风破势） */
function onHeroHit(w, u, t, { third = false, skill = false } = {}) {
  if (u.passiveId !== 'windMomentum' || u.dead) return;
  const p = passiveOf(u);
  if (u.windStacks >= p.maxStacks) {
    u.windStacks = 0; u.windTimer = 0;
    emit(w, { e: 'windBurst', u: u.id, t: t.id });
    if (!t.dead) dealDamage(w, u, t, p.burstTrue, 'true', { kind: 'burst' });
    for (const s of ['s1', 's2', 's3']) u.cds[s] = Math.max(0, u.cds[s] - p.cdReduce);
    recompute(w, u);
  } else if (skill || third) {
    u.windStacks = Math.min(p.maxStacks, u.windStacks + 1);
    u.windTimer = p.stackDur;
    emit(w, { e: 'windStack', u: u.id, n: u.windStacks });
    recompute(w, u);
  }
}

function damageMultOf(w, src, t) {
  let m = 1;
  if (src.statuses.some(s => s.type === 'frenzy')) m += SPELLS.frenzy.dmg;
  if (src.statuses.some(s => s.type === 'rune')) m += w.map.rune.dmgBonus;
  if (src.statuses.some(s => s.type === 'dragon')) m += JUNGLE.dragon.reward.dmg;
  if (t.structure && src.statuses.some(s => s.type === 'herald')) m += JUNGLE5.herald.reward.siege;   // 先锋破塔
  m += dmgMult3(src, t) + dmgMult5(src, t);                                                       // 霜牙：对野怪 / 狩猎印记
  if (hasAug(src, 'fullPower') && isRefineFull(src)) m += AUGMENT_BY_ID.fullPower.dmg;
  if (hasAug(src, 'honedEdge')) m += AUGMENT_BY_ID.honedEdge.dmg;
  if (hasAug(src, 'collapseAdapt') && Math.abs(Math.hypot(src.x, src.y) - w.match.zoneR) <= AUGMENT_BY_ID.collapseAdapt.edgeDist) m += AUGMENT_BY_ID.collapseAdapt.dmg;
  if (hasAug(src, 'shieldBreaker') && shieldTotal(t) > 0) m += AUGMENT_BY_ID.shieldBreaker.shieldedBonus;
  for (const s of t.statuses) if ((s.type === 'holyMark' || s.type === 'quakeMark') && s.src === src.id) { m += s.pct; break; }   // 圣痕：仅放大施加者的伤害
  if (src.statuses.some(s => s.type === 'weakened')) m *= 1 - SPELLS.weaken.enemyDmgDown;
  return m;
}

// ---------------- 阶段 5：命中管线 ----------------
/** 可选中判定 -> 伤害倍率/承伤倍率 -> 护盾吸收 -> 扣血 -> (调用方施加状态) -> 被动/强化钩子 */
export function dealDamage(w, src, t, base, type, opt = {}) {
  if (!t || t.dead) return 0;
  if (src && !src.npc && opt.kind !== 'dot' && opt.kind !== 'zone') src.lastAtk = w.time;   // 草丛：攻击 / 施法显形
  if (t.flags.untargetable && !opt.bypass) { if (opt.kind !== 'dot' && opt.kind !== 'zone') emit(w, { e: 'immune', u: t.id, st: 'dmg' }); return 0; }
  let amt = Number.isFinite(base) ? base : 0;
  if (src) amt *= damageMultOf(w, src, t);
  if (src && src.istat) amt *= 1 + (type === 'magic' ? src.istat.ap : type === 'phys' ? src.istat.ad : 0);   // 装备伤害
  amt = bossDamageMult(w, src, t, amt, type, opt);
  if (type !== 'true') amt *= t.flags.damageTakenMult;
  if (type === 'phys' && t.istat) amt *= 1 - t.istat.armor;            // 装备护甲
  if (type === 'magic') amt *= 1 - clamp((t.resist || 0) + (t.istat ? t.istat.mr : 0), 0, 0.9);      // 法术伤害：法抗减免
  amt = Math.max(0, amt);
  let absorbed = 0;
  const sh = shieldTotal(t);
  const hadStone = t.passiveId === 'stoneBody' && t.shields.some(s => s.src === 'stoneBody');
  if (src && !src.npc && src.teamId !== t.teamId) t.lastHeroDmgAt = w.time;
  if (t.neutral) neutralHit(w, t, src);
  if (sh > 0 && amt > 0) {
    const brk = hasAug(src, 'shieldBreaker') ? AUGMENT_BY_ID.shieldBreaker.vsShieldMult : 1;
    const raw = Math.min(sh, amt * brk);
    absorbShield(t, raw);
    absorbed = raw;
    amt = Math.max(0, amt - raw / brk);
    aegisCheck(w, t);                                       // 圣盾被打破：立即失去增益
    if (hadStone && !t.shields.some(s => s.src === 'stoneBody')) emit(w, { e: 'rockBreak', u: t.id, x: Math.round(t.x), y: Math.round(t.y) });
  }
  t.hp = Math.max(0, t.hp - amt);
  onDamaged4(w, t, amt + absorbed, opt);
  bossAfterDamage(w, src, t, amt + absorbed, type, opt);
  t.lastDamagedAt = w.time;
  t.stillArmed = true;
  if (src) src.stats.dmg += amt + absorbed;
  if (src && !src.npc && !t.npc && src.teamId !== t.teamId) { (t.hitBy || (t.hitBy = {}))[src.id] = w.time; src.heroAggroT = w.time; }   // 助攻 / 防御塔与小兵转火
  if (src && !src.dead && amt > 0 && src.istat && src.istat.ls && opt.kind !== 'dot' && opt.kind !== 'zone') {   // 装备吸血
    const before = src.hp; src.hp = Math.min(src.maxHp, src.hp + amt * src.istat.ls);
    if (src.hp - before >= 3 && !t.npc) emit(w, { e: 'heal', u: src.id, a: Math.round(src.hp - before) });
  }
  if (src && !src.dead && amt > 0 && opt.kind !== 'zone' && src.statuses.some(s => s.type === 'frenzy')) {   // 狂暴吸血
    let heal = amt * SPELLS.frenzy.lifesteal;
    if (hasAug(src, 'desperate')) heal *= AUGMENT_BY_ID.desperate.healMult;
    const before = src.hp; src.hp = Math.min(src.maxHp, src.hp + heal);
    if (src.hp - before >= 1) emit(w, { e: 'heal', u: src.id, a: Math.round(src.hp - before) });
  }
  if (src && !src.dead && amt > 0 && opt.kind !== 'zone' && hasAug(src, 'vampirism')) {   // 嗜血本能
    const before = src.hp; src.hp = Math.min(src.maxHp, src.hp + amt * AUGMENT_BY_ID.vampirism.lifesteal);
    if (src.hp - before >= 1) emit(w, { e: 'heal', u: src.id, a: Math.round(src.hp - before) });
  }
  const k = opt.kind === 'zone' ? 'zone' : opt.kind === 'devour' ? 'devour' : opt.kind === 'dot' ? 'burn' : opt.slam ? 'slam' : opt.exec ? 'exec' : type === 'true' ? 'true' : type === 'magic' ? 'magic' : 'phys';
  if (!t.npc || (src && !src.npc)) emit(w, { e: 'dmg', u: t.id, s: src ? src.id : 0, a: Math.round(amt), ab: Math.round(absorbed), k, x: Math.round(t.x), y: Math.round(t.y) });   // 小兵/塔之间的伤害不广播
  if (t.hp <= 1e-6) { kill(w, t, src); return amt; }
  if (t.istat && t.istat.guard && t.hp < t.maxHp * 0.3 && !(w.time - (t.guardAt ?? -99) < 30)) { t.guardAt = w.time; addShield(w, t, t.istat.guard, 3, 'itemGuard'); }
  if (src && opt.kind === 'basic' && !t.structure && src.statuses && src.statuses.some(s => s.type === 'redBuff')) {   // 猩红灼烧（红 BUFF）
    const B = JUNGLE.buffs.redBuff;
    applyStatus(w, t, { type: 'dot', key: 'redBurn', pct: B.burnDps, dur: B.burnDur, src: src.id, quiet: true });
    applyStatus(w, t, { type: 'slow', key: 'slow_red', pct: B.slowPct, dur: B.slowDur, src: src.id, quiet: true });
  }
  if (src && src.istat && src.istat.burn && opt.kind === 'basic') applyStatus(w, t, { type: 'dot', key: 'itemBurn', pct: src.istat.burn, dur: 2, src: src.id, quiet: true });
  if (src && src.teamId !== t.teamId && t.cast && t.cast.kind === 'counterStance' && !t.cast.countered && opt.kind !== 'zone' && opt.kind !== 'dot') {
    w.pending.push({ type: 'counter', uid: t.id, src: src.id });
  }
  return amt;
}

function kill(w, t, src) {
  t.hp = 0; t.dead = true; t.cast = null; t.dash = null; t.forced = null; t.dart = null;
  cleanupUnit(w, t);
  cleanupArcher(t);
  t.statuses = []; t.shields = []; t.windStacks = 0;
  recompute(w, t);
  if (t.npc) emit(w, { e: 'ndeath', k: t.mt || t.kind, tm: t.teamId, x: Math.round(t.x), y: Math.round(t.y) });
  else emit(w, { e: 'death', u: t.id, s: src ? src.id : 0, x: Math.round(t.x), y: Math.round(t.y) });
  onKill3(w, t, src); onKill5(w, src, t);
  if (t.kind === 'crystal') onCrystalDestroyed(w, t, src);
  if (t.kind === 'wall') onWallDestroyed(w, t, src);
  onBossReap(w, t, src);
  if (w.fx.onKill) w.fx.onKill(w, t, src);
}

/** S1 突进路径命中 */
export function dashSweep(w, u, x0, y0, x1, y1, d) {
  if (d.ram) { ramSweep(w, u, x0, y0, x1, y1, d); return; }
  if (d.pounce) { pounceSweep(w, u, x0, y0, x1, y1, d); return; }
  if (d.kind === 'rampageCharge') { dashSweepBoss(w, u, d); return; }
  if (d.swing || d.yinDash) { dashSweep5(w, u, x0, y0, x1, y1, d); return; }
  const c = d.cast;
  if (!c) return;
  const sk = skillOf(u, 's1');
  for (const t of enemiesOf(w, u)) {
    if (c.hit.includes(t.id) || t.flags.untargetable) continue;
    if (segPointDist(t.x, t.y, x0, y0, x1, y1) <= sk.width / 2 + t.radius) {
      c.hit.push(t.id);
      dealDamage(w, u, t, sk.dmg * augVal(u, 'thrustHunter', 'dmgMult', 1), 'phys', { kind: 'skill', slot: 's1' });
      applyStatus(w, t, { type: 'slow', key: 'slow_s1', pct: sk.slowPct, dur: sk.slowDur, src: u.id });
      if (!c.refunded) { c.refunded = true; u.cds.s1 = Math.max(0, u.cds.s1 - sk.refundOnHeroHit); emit(w, { e: 'refund', u: u.id, slot: 's1' }); }
      onHeroHit(w, u, t, { skill: true });
    }
  }
}

export function onDashEnd(w, u, interrupted, d) {
  if (d.kind === 'leap' && u.cast && u.cast === d.cast) u.cast = null;
  if (d.sky) skyLand(w, u, d);
  if (d.pounce) pounceLand(w, u, d);
  if (d.glide) { dashEnd4(w, u, d); if (u.cast && u.cast === d.cast) u.cast = null; }
  if (d.kind === 'rampageCharge' && d.hitWall) dashWallBoss(w, u, d);
  if (d.slide || d.swing || d.yinDash) dashEnd5(w, u, d);
  if (d.kind === 's1') {
    if (u.cast && u.cast === d.cast) u.cast = null;
    if (!interrupted && hasAug(u, 'blinkStep')) {
      const a = AUGMENT_BY_ID.blinkStep;
      applyStatus(w, u, { type: 'haste', key: 'blink', pct: a.speed, dur: a.dur, src: u.id });
      u.nextBasicSlow = true;
    }
  }
  emit(w, { e: 'dashEnd', u: u.id, k: d.kind, i: interrupted ? 1 : 0 });
}

/** 撞墙（石柱或外墙），每次击退只触发一次 */
export function onWallSlam(w, u, f, h, speed) {
  const src = f.src != null ? getUnit(w, f.src) : null;
  emit(w, { e: 'wallSlam', u: u.id, x: Math.round(h.x), y: Math.round(h.y), k: h.kind, v: Math.round(speed) });
  let stun = 0;
  if (f.slam) { dealDamage(w, src, u, f.slam.dmg, 'phys', { kind: 'skill', slam: true }); stun += f.slam.stun || 0; if (f.slam.extra && !u.dead) ramSlamExtra(w, u, f); }
  if (hasAug(src, 'aftershock') && !u.dead) {
    const a = AUGMENT_BY_ID.aftershock;
    dealDamage(w, src, u, u.maxHp * a.slamMaxHpPct, 'true', { kind: 'skill', slam: true });
    stun += a.slamExtraStun;
  }
  if (stun > 0 && !u.dead) applyStatus(w, u, { type: 'stun', key: 'stun', dur: stun, src: src ? src.id : null });
}

// ---------------- 弹道 ----------------
export function updateProjectiles(w) {
  const keep = [];
  for (const p of w.projectiles) {
    // 图外安全庇护所：Boss 阵营弹道进入安全区立即消散
    if (w.map.sanctuary && p.team === 0 && inSanctuary(p.x, p.y, w.map.sanctuary)) { emit(w, { e: 'projEnd', id: p.id, x: Math.round(p.x), y: Math.round(p.y), b: 1 }); continue; }
    // 铁壁力场拦截盾：拦截所有敌方弹道
    if (checkInterceptWall(w, p, p.x, p.y)) { emit(w, { e: 'projEnd', id: p.id, x: Math.round(p.x), y: Math.round(p.y), b: 1 }); continue; }
    if (PROJ_BOSS.has(p.kind)) {
      const owner = getUnit(w, p.owner);
      const step = p.speed * DT;
      const x0 = p.x, y0 = p.y;
      p.x += p.dirX * step; p.y += p.dirY * step; p.travel += step;
      let dead = p.travel >= p.range - 1e-6 || checkInterceptWall(w, p, x0, y0);
      if (!dead) { for (const pl of w.map.pillars) if (Math.hypot(p.x - pl.x, p.y - pl.y) <= pl.r) { if (pl.wallId !== undefined && owner) { const wu = w.units.find(x => x.kind === 'wall' && x.wallId === pl.wallId && !x.dead); if (wu) dealDamage(w, owner, wu, p.dmg || 60, 'phys', { kind: 'proj' }); } dead = true; break; } }
      if (!dead && w.map.rectWalls) { const rw = hitsRectWall(w.map, p.x, p.y, 4); if (rw) { if (rw.wallId !== undefined && owner) { const wu = w.units.find(x => x.kind === 'wall' && x.wallId === rw.wallId && !x.dead); if (wu) dealDamage(w, owner, wu, p.dmg || 60, 'phys', { kind: 'proj' }); } dead = true; } }
      if (!dead && owner && stepProjBoss(w, p, owner)) dead = true;
      if (dead) emit(w, { e: 'projEnd', id: p.id, x: Math.round(p.x), y: Math.round(p.y), b: 1 });
      else keep.push(p);
      continue;
    }
    if (p.kind === 'dart') { if (stepDart(w, p)) keep.push(p); continue; }
    if (PROJ3.has(p.kind)) { if (stepProj3(w, p)) keep.push(p); continue; }
    if (PROJ4.has(p.kind)) { if (stepProj4(w, p)) keep.push(p); continue; }
    if (PROJ5.has(p.kind)) { if (stepProj5(w, p)) keep.push(p); continue; }
    if (p.kind === 'tongue') { if (stepTongue(w, p)) keep.push(p); continue; }
    if (p.kind === 'arrow' || p.kind === 'shard' || p.kind === 'sigil') { if (stepLight(w, p)) keep.push(p); continue; }
    const owner = getUnit(w, p.owner);
    const step = p.speed * projSpeedMult4(w, p) * DT;
    let len = Math.min(step, p.range - p.travel);
    const x0 = p.x, y0 = p.y;
    let dead = false;
    // 矩形长墙/铁门/可破坏门阻挡
    if (w.map.rectWalls && w.map.rectWalls.length) { const rw = hitsRectWall(w.map, x0 + p.dirX * len, y0 + p.dirY * len, 4); if (rw) { if (rw.wallId !== undefined && owner) { const wu = w.units.find(x => x.kind === 'wall' && x.wallId === rw.wallId && !x.dead); if (wu) dealDamage(w, owner, wu, p.dmg || 60, 'phys', { kind: 'proj' }); } dead = true; } }
    // 石柱阻挡（弹道中心线进入石柱即消散）
    for (const pl of w.map.pillars) {
      if (segPointDist(pl.x, pl.y, x0, y0, x0 + p.dirX * len, y0 + p.dirY * len) <= pl.r) {
        let s = 0;
        while (s < len && Math.hypot(x0 + p.dirX * s - pl.x, y0 + p.dirY * s - pl.y) > pl.r) s += 4;
        len = Math.min(len, s); dead = true;
      }
    }
    const x1 = x0 + p.dirX * len, y1 = y0 + p.dirY * len;
    if (owner) {
      for (const t of w.units) {
        if (t.dead || t.teamId === p.team || p.hit.includes(t.id) || t.flags.untargetable) continue;
        if (segPointDist(t.x, t.y, x0, y0, x1, y1) <= p.width / 2 + t.radius) {
          p.hit.push(t.id);
          const sk = skillOf(owner, p.slot);
          const exec = t.hp / t.maxHp < sk.executeThreshold;
          dealDamage(w, owner, t, sk.dmg * (exec ? 1 + sk.executeBonus : 1), 'phys', { kind: 'skill', slot: p.slot, exec });
          applyStatus(w, t, { type: 'knockup', key: 'knockup', dur: sk.knockup, src: owner.id });
          applyStatus(w, t, { type: 'amp', key: 'shred', pct: sk.shredPct + augVal(owner, 'swordQi', 'shredBonus'), dur: sk.shredDur, src: owner.id });
          onHeroHit(w, owner, t, { skill: true });
        }
      }
    }
    p.x = x1; p.y = y1; p.travel += len;
    if (dead || p.travel >= p.range - 1e-6) emit(w, { e: 'projEnd', id: p.id, x: Math.round(x1), y: Math.round(y1), b: dead ? 1 : 0 });
    else keep.push(p);
  }
  w.projectiles = keep;
}

/** 处理延迟结算（反斩），防止递归 */
export function processPending(w) {
  for (let iter = 0; iter < 6 && w.pending.length; iter++) {
    const list = w.pending; w.pending = [];
    for (const it of list) {
      if (it.type !== 'counter') continue;
      const u = getUnit(w, it.uid), src = getUnit(w, it.src);
      if (!u || u.dead || !u.cast || u.cast.kind !== 'counterStance' || u.cast.countered) continue;
      const c = u.cast; c.countered = true;
      const sk = skillOf(u, 's2');
      // 架势中闪现改向过：反斩沿闪现指定的方向，而不是自动朝向攻击者
      const dir = c.redirected ? { x: c.ax, y: c.ay, d: 1 } : src ? norm(src.x - u.x, src.y - u.y) : { x: Math.cos(u.facing), y: Math.sin(u.facing), d: 1 };
      if (dir.d > 0) u.facing = Math.atan2(dir.y, dir.x);
      const fx = Math.cos(u.facing), fy = Math.sin(u.facing);
      emit(w, { e: 'slash', u: u.id, ax: round2(fx), ay: round2(fy), r: sk.counterRadius, k: 'counter' });
      const ts = coneTargets(w, u, fx, fy, sk.counterRadius, sk.counterConeDeg);
      endStance(w, u, false);
      for (const t of ts) {
        dealDamage(w, u, t, sk.counterDmg + augVal(u, 'stanceMaster', 'counterDmg'), 'phys', { kind: 'skill', slot: 's2' });
        if (t.dead) continue;
        const kd = norm(t.x - u.x, t.y - u.y);
        const kx = kd.d > 0 ? kd.x : fx, ky = kd.d > 0 ? kd.y : fy;
        applyStatus(w, t, { type: 'knockback', key: 'knockback', dur: sk.knockbackDur, src: u.id, data: { dirX: kx, dirY: ky, dist: sk.knockbackDist, slam: { dmg: sk.slamDmg, stun: sk.slamStun } } });
        onHeroHit(w, u, t, { skill: true });
      }
      emit(w, { e: 'counter', u: u.id, n: ts.length });
      grantStillWater(w, u, 'block');
    }
  }
}
