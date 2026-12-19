// 状态/控制系统：优先级、韧性、递减、净化，以及每帧从零重算的派生能力标记
import { emit, clamp, hasAug } from './core.js';
import { AUGMENT_BY_ID } from '../config/augments.js';
import { HEROES } from '../config/heroes/index.js';
import { MAPS } from '../config/maps.js';
import { SPELLS } from '../config/spells.js';
import { JUNGLE } from '../config/jungle.js';
import { stoneOnCC } from './heroes2.js';
import { hasteOf3 } from './heroes3.js';
import { hasteOf5 } from './heroes5.js';
import { bossHaste, bossTenacity } from './bossMode.js';
import { BOSS_MODE } from '../config/bossMode.js';

/** 控制优先级：P5 净化/不可选中 > P4 霸体 > P3 击退/击飞 > P2 眩晕/牵引 > P1 沉默/定身/缴械 > P0 减速/易伤/持续伤害 */
export const PRIORITY = {
  untargetable: 5, cleanseGrace: 5, unstoppable: 4, knockback: 3, knockup: 3, stun: 2, pull: 2,
  silence: 1, root: 1, disarm: 1, slow: 0, amp: 0, dot: 0, haste: 0, frenzy: 0, weakenAura: 0, weakened: 0, sprint: 0, dmgReduce: 0, tenacity: 0, rune: 0, holyMark: 0, dartMark: 0, quakeMark: 0, dragon: 0, redBuff: 0, blueBuff: 0, herald: 0, preyMark: 0, starDust: 0,
};
export const NEGATIVE = new Set(['knockback', 'knockup', 'stun', 'pull', 'silence', 'root', 'disarm', 'slow', 'amp', 'dot', 'weakened', 'holyMark', 'dartMark', 'quakeMark', 'preyMark', 'starDust']);
export const HARD_CC = new Set(['knockback', 'knockup', 'stun', 'pull']);
export const BLOCKED_BY_UNSTOPPABLE = new Set(['knockback', 'knockup', 'stun', 'pull', 'silence', 'root', 'disarm']);
const TENACITY_TYPES = new Set(['stun', 'silence', 'root', 'disarm', 'slow', 'knockup']);

export const CC_RULES = {
  minStun: 0.15,          // 递减/韧性后的最短眩晕
  minSlowSpeed: 120,      // 减速后的最低移速
  maxTenacity: 0.8,
  drWindow: 6,            // 眩晕递减窗口（秒）
  drMults: [1, 0.65, 0.4, 0.25],
  cleanseGrace: 0.2,      // 净化后免控时间
};

export function hasStatus(u, type) {
  for (const s of u.statuses) if (s.type === type) return true;
  return false;
}

export function shieldTotal(u) {
  let t = 0;
  for (const s of u.shields) t += s.amt;
  return t;
}
export function addShield(w, u, amt, dur, src) {
  if (u.dead || amt <= 0) return;
  const ex = u.shields.find(s => s.src === src);
  if (ex) { ex.amt = Math.max(ex.amt, amt); ex.max = Math.max(ex.max, amt); ex.remaining = Math.max(ex.remaining, dur); }
  else u.shields.push({ amt, max: amt, remaining: dur, src });
  emit(w, { e: 'shield', u: u.id, a: amt, src });
}
/** 吸收伤害：先消耗最早过期的护盾；返回实际吸收量 */
export function absorbShield(u, amt) {
  u.shields.sort((a, b) => a.remaining - b.remaining);
  let left = amt;
  for (const s of u.shields) {
    if (left <= 0) break;
    const take = Math.min(s.amt, left);
    s.amt -= take; left -= take;
  }
  u.shields = u.shields.filter(s => s.amt > 1e-6);
  return amt - left;
}

/**
 * 施加状态。st: { type, dur, key?, pct?, src?, data? }
 * 同 key 刷新为较长持续时间（不叠加），派生标记立即重算。
 */
export function applyStatus(w, u, st) {
  if (!u || u.dead) return null;
  const type = st.type;
  const f = u.flags;
  const quiet = !!st.quiet;
  if (u.structure || u.boss) return null;                                    // 防御塔 / 水晶：免疫一切状态
  if (type === 'slow' && hasStatus(u, 'sprint')) return null;     // 疾跑：免疫减速
  if (NEGATIVE.has(type)) {
    if (u.inSafe) return null;
    if (f.untargetable || hasStatus(u, 'cleanseGrace')) { if (!quiet) emit(w, { e: 'immune', u: u.id, st: type }); return null; }
    if (f.unstoppable && BLOCKED_BY_UNSTOPPABLE.has(type)) { if (!quiet) emit(w, { e: 'immune', u: u.id, st: type }); return null; }
  }
  // 磐岳击飞：滞空期间不会被击退 / 牵引打断
  if ((type === 'knockback' || type === 'pull') && u.statuses.some(x => x.type === 'knockup' && x.data && x.data.pin)) { if (!quiet) emit(w, { e: 'immune', u: u.id, st: type }); return null; }
  let dur = Math.max(0, Number.isFinite(st.dur) ? st.dur : 0);
  if (TENACITY_TYPES.has(type)) dur *= 1 - f.tenacity;
  if (u.isBossHero && u.bossTier && (HARD_CC.has(type) || type === 'root')) { dur = Math.min(dur, u.bossTier.ccCap || 0.65); u.bossCcActive = true; }
  if (type === 'stun') {
    const m = CC_RULES.drMults[Math.min(u.dr.count, CC_RULES.drMults.length - 1)];
    dur = Math.max(CC_RULES.minStun, dur * m);
    u.dr.count++;
    u.dr.timer = CC_RULES.drWindow;
  }
  if (dur <= 1e-6) return null;
  const key = st.key || type;
  let s = u.statuses.find(x => x.key === key);
  const forcedType = type === 'knockback' || type === 'pull';
  if (s) {
    if (forcedType) { s.remaining = dur; s.dur = dur; }
    else { s.remaining = Math.max(s.remaining, dur); s.dur = Math.max(s.remaining, s.dur); }
    if (st.pct !== undefined) s.pct = st.pct;
    s.src = st.src ?? s.src;
    if (st.data) s.data = st.data;
  } else {
    s = { type, key, dur, remaining: dur, pct: st.pct || 0, src: st.src ?? null, data: st.data || null, p: PRIORITY[type] ?? 0, tickT: 0 };
    u.statuses.push(s);
  }
  if (forcedType) {
    const d = st.data || {};
    // 单一强制位移：新的击退/牵引替换旧的（同帧多次击退以最后结算者为准，顺序确定）
    u.statuses = u.statuses.filter(x => !((x.type === 'knockback' || x.type === 'pull') && x !== s));
    u.forced = { type, dirX: d.dirX || 0, dirY: d.dirY || 0, dist: d.dist || 0, dur, t: 0, slammed: false, src: st.src ?? null, slam: d.slam || null };
  }
  if (HARD_CC.has(type)) u.dash = null;
  recompute(w, u);
  if (!quiet) emit(w, { e: 'status', u: u.id, st: type, d: Math.round(dur * 100) / 100 });
  if (HARD_CC.has(type)) onHardCC(w, u);
  return s;
}

function onHardCC(w, u) {
  stoneOnCC(w, u);
  if (hasAug(u, 'ironWill') && u.ironIcd <= 0) {
    const a = AUGMENT_BY_ID.ironWill;
    addShield(w, u, a.ccShield, a.ccShieldDur, 'ironWill');
    u.ironIcd = a.icd;
  }
}

export function removeStatusKey(w, u, key) {
  const n = u.statuses.length;
  u.statuses = u.statuses.filter(s => s.key !== key);
  if (u.statuses.length !== n) recompute(w, u);
}

/** 净化：移除全部负面状态与强制位移，并获得 0.2 秒免控 */
export function cleanse(w, u) {
  if (u.dead) return;
  u.statuses = u.statuses.filter(s => !NEGATIVE.has(s.type));
  u.forced = null;
  u.statuses.push({ type: 'cleanseGrace', key: 'cleanseGrace', dur: CC_RULES.cleanseGrace, remaining: CC_RULES.cleanseGrace, pct: 0, src: null, data: null, p: 5, tickT: 0 });
  recompute(w, u);
  emit(w, { e: 'cleanse', u: u.id });
}

/** 推进状态计时、持续伤害（0.5s 一跳）、护盾与杂项计时器 */
export function updateStatuses(w, u, dt) {
  for (const s of u.statuses) {
    s.remaining -= dt;
    if (s.type === 'dot') {
      s.tickT += dt;
      while (s.tickT >= 0.5 - 1e-9 && !u.dead) {
        s.tickT -= 0.5;
        const src = s.src != null ? w.units.find(x => x.id === s.src) || null : null;
        w.fx.dealDamage(w, src, u, s.pct * 0.5, 'true', { kind: 'dot' });
      }
    }
  }
  if (u.dead) return;
  u.statuses = u.statuses.filter(s => s.remaining > 1e-6);
  if (u.forced && !u.statuses.some(s => s.type === 'knockback' || s.type === 'pull')) u.forced = null;
  if (u.isBossHero && u.bossCcActive && !u.statuses.some(s => HARD_CC.has(s.type) || s.type === 'root')) {
    u.bossCcActive = false;
    u.statuses.push({ type: 'unstoppable', key: 'bossAntiCC', dur: BOSS_MODE.antiCcDur, remaining: BOSS_MODE.antiCcDur, pct: 0, src: u.id, data: null, p: 4, tickT: 0 });
    emit(w, { e: 'bossUnstop', u: u.id });
  }
  if (u.dr.timer > 0) { u.dr.timer -= dt; if (u.dr.timer <= 0) u.dr.count = 0; }
  for (const s of u.shields) s.remaining -= dt;
  u.shields = u.shields.filter(s => s.remaining > 1e-6 && s.amt > 1e-6);
  if (u.ironIcd > 0) u.ironIcd -= dt;
  if (u.windStacks > 0) { u.windTimer -= dt; if (u.windTimer <= 0) { u.windStacks = 0; u.windTimer = 0; } }
}

/** 从零重算派生能力标记（绝不使用引用计数 ++/--） */
export function recompute(w, u) {
  let stunned = false, rooted = false, silenced = false, disarmed = false, airborne = false;
  let unstoppable = false, untargetable = false, sprint = false;
  let slowPct = 0, haste = 0, amp = 0, dmgReduce = 0;
  let tenacity = u.baseTenacity;
  for (const s of u.statuses) {
    switch (s.type) {
      case 'stun': case 'pull': stunned = true; break;
      case 'knockback': stunned = true; break;
      case 'knockup': stunned = true; airborne = true; break;
      case 'root': rooted = true; break;
      case 'silence': silenced = true; break;
      case 'disarm': disarmed = true; break;
      case 'slow': slowPct = Math.max(slowPct, s.pct); break;     // 只取最高减速
      case 'haste': haste += s.pct; break;
      case 'rune': haste += MAPS[w.map.id].rune.speedBonus; break;
      case 'dragon': haste += JUNGLE.dragon.reward.ms; break;
      case 'amp': amp += s.pct; break;
      case 'dmgReduce': dmgReduce = Math.max(dmgReduce, s.pct); break;
      case 'tenacity': tenacity += s.pct; break;
      case 'unstoppable': unstoppable = true; break;
      case 'frenzy': haste += SPELLS.frenzy.speed; tenacity += SPELLS.frenzy.tenacity; break;
      case 'weakenAura': dmgReduce = Math.max(dmgReduce, SPELLS.weaken.selfReduce); break;
      case 'sprint': haste += SPELLS.sprint.speed; sprint = true; break;
      case 'untargetable': case 'cleanseGrace': if (s.type === 'untargetable') untargetable = true; break;
    }
  }
  // 霸体：清除已存在的硬控影响（防御性；正常情况下硬控在施加时已被拒绝）
  if (unstoppable) { stunned = false; rooted = false; silenced = false; disarmed = false; airborne = false; }
  if (hasAug(u, 'ironWill')) tenacity += AUGMENT_BY_ID.ironWill.tenacity;
  if (hasAug(u, 'agility')) haste += AUGMENT_BY_ID.agility.speed;
  if (hasAug(u, 'fleetfoot')) haste += AUGMENT_BY_ID.fleetfoot.speed;
  if (u.istat) { haste += u.istat.ms; tenacity += u.istat.ten; }       // 3v3 装备
  haste += hasteOf3(u) + hasteOf5(w, u) + bossHaste(u, w.time);
  tenacity += bossTenacity(u);                                              // 霜牙：狩猎印记
  if (u.invuln) untargetable = true;                                 // 受保护的建筑
  if (u.passiveId === 'windMomentum' && u.windStacks > 0) {
    const p = HEROES[u.heroId].passives.find(x => x.id === 'windMomentum');
    haste += u.windStacks * p.speedPerStack;
  }
  // 吞天之兽「炼化」：满格移速 +8%（熔岩甲壳：满格减伤）
  const hero = HEROES[u.heroId];
  if (hero && hero.refine && u.resource >= hero.refine.max - 1e-6) {
    haste += hero.refine.fullSpeed;
    const pas = hero.passives.find(x => x.id === u.passiveId);
    if (pas && pas.fullDmgReduce) dmgReduce = Math.max(dmgReduce, pas.fullDmgReduce);
  }
  // 被吞入体内 / 吐出飞行中：不能移动、施法、攻击，且不可被选中
  const swallowed = !!(u.devouredById || u.spitFlight);
  if (swallowed) untargetable = true;
  if (sprint) slowPct = 0;
  tenacity = clamp(tenacity, 0, CC_RULES.maxTenacity);
  const dead = u.dead;
  const canMove = !dead && !stunned && !rooted && !swallowed;
  const canCast = !dead && !stunned && !silenced && !swallowed;
  const canAttack = !dead && !stunned && !disarmed && !swallowed;
  let speed = u.baseSpeed * (1 + haste);
  if (slowPct > 0) speed = Math.max(speed * (1 - Math.min(slowPct, 0.95)), Math.min(CC_RULES.minSlowSpeed, speed));
  if (!canMove) speed = 0;
  u.flags = {
    stunned, rooted, silenced, disarmed, airborne, unstoppable, untargetable, swallowed,
    canMove, canCast, canAttack, canDash: canMove && canCast,
    moveSpeed: speed, slowPct, haste, tenacity,
    damageTakenMult: (1 + amp) * (1 - dmgReduce),
  };
  return u.flags;
}
