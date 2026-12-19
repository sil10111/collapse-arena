import { BOSS_LAB } from '../config/bossLab.js';
// Boss 讨伐模式核心引擎：3/5/7人(5/7/11分) Boss 缩放、多层充能、定时双端增益、3+3 专属战术小技能、防连控/防秒杀/阶段爆气、核心胜负判定
import {
  BOSS_MODE, BOSS_EXT, isBossMode, bossTierOf,
  BOSS_BUFFS, SLAYER_BUFFS, BOSS_BUFF_BY_ID, SLAYER_BUFF_BY_ID,
  TACTICAL_BY_ID, DEFAULT_BOSS_TAC, DEFAULT_CLEANER_TAC,
} from '../config/bossMode.js';
import { HEROES } from '../config/heroes/index.js';
import { DT, emit, clamp, norm, enemiesOf } from './core.js';
import { applyStatus, recompute, addShield, cleanse, shieldTotal } from './statusSystem.js';
import { cleanupUnit } from './tuntian.js';
import {
  initBossMapState, spawnBossMapEntities, spawnWallEntity, updateBossMap, bossMapSnap,
  inSanctuary, inSanctuaryOrGate, inWindTunnel,
  switchReconDrone, descendBoss, onCrystalDestroyed, onWallDestroyed,
} from './bossMap.js';

export {
  isBossMode, bossTierOf,
  spawnBossMapEntities, inSanctuary, inSanctuaryOrGate, inWindTunnel,
  switchReconDrone, descendBoss, onCrystalDestroyed, onWallDestroyed,
};

export const rScale = u => (u && u.rangeScale) || 1;
export const bossCdrMult = u => 1 + ((u && u.bb && u.bb.cdrPct) || 0) + (u && u.isBossHero && u.bossTier ? (u.bossTier.cdrBonus || 0) : 0) + (u && u.inWind ? BOSS_MODE.windCdrBonus : 0);
export const bossAsMult = (u, t = 0) => 1 + ((u && u.bb && u.bb.asPct) || 0) + (u && u.overclockUntil && t <= u.overclockUntil ? 0.30 : 0);
export const bossHaste = (u, t = 0) =>
  ((u && u.bb && u.bb.msPct) || 0) +
  (u && u.isBossHero && u.bossTier ? (u.bossTier.msBonus || 0) : 0) +
  (u && u.overclockUntil && t <= u.overclockUntil ? 0.22 : 0) +
  (u && u.reapUntil && t <= u.reapUntil ? BOSS_EXT.reapMsPct : 0) +
  (u && u.inWind ? BOSS_MODE.windMsBonus : 0);
export const bossTenacity = u => (u && u.isBossHero ? (u.bossTenacity || 0) : 0);

function rndInt(w, n) {
  w.rng = (Math.imul(w.rng, 1664525) + 1013904223) >>> 0;
  return w.rng % n;
}

export function initBossMatch(w, opts = {}) {
  const tier = bossTierOf(w.match.mode);
  const humanCount = w.players.filter(p => !p.isAI).length;
  const buffInt = opts.buffInterval ?? tier.buffInterval ?? BOSS_MODE.buffInterval;
  w.boss = {
    tier,
    nextBuffAt: buffInt,
    buffInterval: buffInt,
    buffRound: 0,
    offers: {},
    paused: false,
    offline: opts.offline !== undefined ? !!opts.offline : humanCount <= 1,
    peakAI: !!opts.peakAI,
    phase: 1,
    scanUntil: 0,
    ...initBossMapState(w, tier, opts),
  };
  for (const p of w.players) {
    p.bossBuffs = [];
    p.revealed = p.teamId === 0; // 开局清除者身份未揭露
    p.tacId = p.tacId && TACTICAL_BY_ID[p.tacId] ? p.tacId : (p.teamId === 0 ? DEFAULT_BOSS_TAC : DEFAULT_CLEANER_TAC);
  }
}

/** 出生点：Boss 在中心偏北 (0, -320)，清除者均匀分布在外环（复活则在图外安全庇护所内） */
export function bossSpawnFor(w, p, idx, teamCount, isRespawn = false) {
  if (p.teamId === 0) return { x: 0, y: -320 };
  if (isRespawn) {
    const s = (w.boss && w.boss.sanctuary) || w.map.sanctuary || BOSS_MODE.sanctuary;
    const ang = (idx * 1.1) % (Math.PI * 2);
    return { x: Math.round(s.x + Math.cos(ang) * 90), y: Math.round(s.y + Math.sin(ang) * 90) };
  }
  if (w.boss && w.boss.isLab) {
    const sp = BOSS_LAB.slayerSpawns[idx % BOSS_LAB.slayerSpawns.length];
    return { x: sp.x, y: sp.y };
  }
  const n = Math.max(1, teamCount || (w.boss ? w.boss.tier.slayers : 4));
  const ang = -Math.PI / 2 + (idx * Math.PI * 2) / n;
  const R = BOSS_MODE.slayerSpawnR;
  return { x: Math.round(Math.cos(ang) * R), y: Math.round(Math.sin(ang) * R) };
}

/** 为 Boss 模式单位初始化 Boss 强化属性 / 多层技能储存 / 战术小技能 */
export function applyBossUnit(w, u, p) {
  if (!isBossMode(w.match.mode)) return;
  const tier = w.boss ? w.boss.tier : bossTierOf(w.match.mode);
  u.bb = {};
  u.thornIcd = 0;
  u.auraHealT = 0;
  u.wardShieldT = 0;
  u.dmgWin = [];
  u.tacId = p.tacId || (p.teamId === 0 ? DEFAULT_BOSS_TAC : DEFAULT_CLEANER_TAC);
  u.cds.tac = 0;
  u.cdMax.tac = (TACTICAL_BY_ID[u.tacId] && TACTICAL_BY_ID[u.tacId].cd) || 16;

  if (p.teamId === 0) {
    u.isBossHero = true;
    u.bossTier = tier;
    u.bossScale = tier.sizeMult;
    u.rangeScale = tier.rangeMult;
    u.baseRangeScale = tier.rangeMult;
    u.bossArmor = tier.armor;
    u.bossMr = tier.mr;
    u.bossTenacity = tier.tenacity;
    u.baseBossHp = Math.round(u.baseMaxHp * tier.hpMult);
    u.maxHp = u.baseBossHp;
    u.hp = u.maxHp;
    u.radius = Math.round(u.radius * tier.sizeMult);
    const h = HEROES[u.heroId];
    u.bossCharges = {};
    for (const sk of h.skills) {
      const max = sk.kind === 'taijiShift' ? 1 : tier.charges;
      u.bossCharges[sk.slot] = { cur: max, max, t: 0, maxCd: sk.cd };
    }
  } else {
    u.isBossHero = false;
    u.bossScale = BOSS_EXT.cleanerSizeMult;
    if (!u._msBoosted) { u._msBoosted = true; u.baseSpeed = Math.round(u.baseSpeed * (BOSS_EXT.cleanerMsMult || 1)); }
    u.radius = Math.max(14, Math.round(u.radius * BOSS_EXT.cleanerSizeMult));
    u.rangeScale = 1;
    u.baseRangeScale = 1;
    u.baseBossHp = u.baseMaxHp;
  }
  recalcBossBuffs(w, u, p, { initial: true });
}

/** 释放 Boss / 清除者专属战术小技能（slot: 'tac'，快捷键 F） */
export function castBossTactical(w, u) {
  if (!isBossMode(w.match.mode) || !u || u.dead || u.reconHidden) return false;
  if ((u.cds.tac || 0) > 1e-6 && !w.debug.infiniteCd) return false;
  const tac = TACTICAL_BY_ID[u.tacId];
  if (!tac) return false;
  u.cds.tac = w.debug.infiniteCd ? 0 : tac.cd;
  u.cdMax.tac = tac.cd;
  const b = w.boss;

  if (tac.id === 'fortify_wall') {
    // 加固 950 内未碎墙体（回血 45% + 8s 减伤 50%），已碎墙体无英雄重叠则就地以 60% 血量重构
    let affected = 0;
    for (const wl of b.walls) {
      if (wl.seal) continue;
      if (Math.hypot(wl.x - u.x, wl.y - u.y) > tac.radius) continue;
      if (!wl.broken && wl.uid) {
        const wu = w.units.find(x => x.id === wl.uid && !x.dead);
        if (wu) {
          wu.hp = Math.min(wu.maxHp, wu.hp + Math.round(wu.maxHp * tac.healPct));
          wl.hp = Math.round(wu.hp);
          wl.fortifiedUntil = w.time + tac.shieldDur;
          affected++;
        }
      } else if (wl.broken) {
        const overlap = w.units.some(x => !x.dead && !x.npc && Math.hypot(x.x - wl.x, x.y - wl.y) < wl.r + x.radius + 8);
        if (!overlap) {
          spawnWallEntity(w, wl, Math.round(wl.maxHp * tac.rebuildPct));
          wl.fortifiedUntil = w.time + tac.shieldDur;
          affected++;
        }
      }
    }
    emit(w, { e: 'tacCast', u: u.id, k: tac.id, x: Math.round(u.x), y: Math.round(u.y), r: tac.radius, n: affected });
    return true;
  }

  if (tac.id === 'rift_quake') {
    // 击退减速周围清除者 + 对范围内边缘深渊封印墙造成 900 破封重伤
    for (const e of enemiesOf(w, u)) {
      if (e.inSafe) continue;
      const d = Math.hypot(e.x - u.x, e.y - u.y);
      if (e.kind === 'wall' && e.seal && d <= tac.radius + e.radius) {
        w.fx.dealDamage(w, u, e, tac.sealDmg, 'true', { kind: 'tac' });
      } else if (!e.npc && d <= 340 + e.radius) {
        w.fx.dealDamage(w, u, e, tac.dmg, 'magic', { kind: 'tac' });
        const nd = norm(e.x - u.x, e.y - u.y);
        applyStatus(w, e, { type: 'knockback', dur: 0.25, src: u.id, data: { dirX: nd.x || 1, dirY: nd.y, dist: tac.knockDist } });
        applyStatus(w, e, { type: 'slow', key: 'riftSlow', dur: tac.slowDur, pct: tac.slowPct, src: u.id });
      }
    }
    emit(w, { e: 'tacCast', u: u.id, k: tac.id, x: Math.round(u.x), y: Math.round(u.y), r: 340 });
    return true;
  }

  if (tac.id === 'titan_surge') {
    cleanse(w, u);
    applyStatus(w, u, { type: 'unstoppable', key: 'titanSurgeU', dur: tac.dur, src: u.id });
    applyStatus(w, u, { type: 'haste', key: 'titanSurgeH', dur: tac.dur, pct: tac.haste, src: u.id });
    addShield(w, u, Math.round(u.maxHp * tac.shieldPct), tac.dur + 1, 'titanSurge');
    emit(w, { e: 'tacCast', u: u.id, k: tac.id, x: Math.round(u.x), y: Math.round(u.y) });
    return true;
  }

  if (tac.id === 'wall_breaker') {
    u.wallBreakUntil = w.time + tac.dur;
    emit(w, { e: 'tacCast', u: u.id, k: tac.id, x: Math.round(u.x), y: Math.round(u.y) });
    return true;
  }

  if (tac.id === 'field_medic') {
    const sh = Math.round(u.maxHp * tac.selfPct);
    u.hp = Math.min(u.maxHp, u.hp + sh);
    emit(w, { e: 'heal', u: u.id, a: sh });
    for (const a of w.units) {
      if (a.dead || a.npc || a.teamId !== u.teamId || a.id === u.id) continue;
      if (Math.hypot(a.x - u.x, a.y - u.y) <= tac.radius) {
        const ah = Math.round(a.maxHp * tac.allyPct);
        a.hp = Math.min(a.maxHp, a.hp + ah);
        applyStatus(w, a, { type: 'haste', key: 'medicHaste', dur: tac.hasteDur, pct: tac.haste, src: u.id });
        emit(w, { e: 'heal', u: a.id, a: ah });
      }
    }
    emit(w, { e: 'tacCast', u: u.id, k: tac.id, x: Math.round(u.x), y: Math.round(u.y), r: tac.radius });
    return true;
  }

  if (tac.id === 'tactical_scan') {
    b.scanUntil = Math.max(b.scanUntil || 0, w.time + tac.revealDur);
    const bossU = w.units.find(x => x.isBossHero && !x.dead);
    if (bossU) {
      bossU.exposedUntil = Math.max(bossU.exposedUntil || 0, w.time + tac.exposeDur);
      bossU.exposedPct = tac.exposePct;
    }
    emit(w, { e: 'tacCast', u: u.id, k: tac.id, x: Math.round(u.x), y: Math.round(u.y) });
    return true;
  }
  return false;
}

/** 消耗 Boss 多层技能储存并设置 0.25s 防误触或充能等待 */
export function consumeBossCharge(w, u, slot, cd) {
  if (!u || !u.bossCharges || !u.bossCharges[slot]) return false;
  const ch = u.bossCharges[slot];
  if (w.debug && w.debug.infiniteCd) {
    ch.cur = ch.max; ch.t = 0; u.cds[slot] = 0; u.cdMax[slot] = cd;
    return true;
  }
  ch.cur = Math.max(0, ch.cur - 1);
  ch.maxCd = Math.max(0.5, cd);
  if (ch.cur < ch.max && ch.t <= 1e-6) ch.t = ch.maxCd;
  if (ch.cur > 0) {
    u.cds[slot] = BOSS_MODE.chargeChainDelay;
    u.cdMax[slot] = BOSS_MODE.chargeChainDelay;
  } else {
    u.cds[slot] = ch.t;
    u.cdMax[slot] = ch.maxCd;
  }
  return true;
}

/** 推进 Boss 多层技能充能与战术小技能冷却 */
export function tickBossCharges(w, u, dt, rate) {
  if (!u) return;
  if (u.cds && u.cds.tac > 0) u.cds.tac = Math.max(0, u.cds.tac - dt * rate);
  if (!u.bossCharges) return;
  for (const slot of ['s1', 's2', 's3']) {
    const ch = u.bossCharges[slot];
    if (!ch) continue;
    if (ch.cur < ch.max) {
      ch.t -= dt * rate;
      while (ch.t <= 1e-6 && ch.cur < ch.max) {
        ch.cur++;
        if (ch.cur < ch.max) ch.t += ch.maxCd;
        else ch.t = 0;
      }
    }
    if (ch.cur === 0) {
      u.cds[slot] = Math.max(0, ch.t);
      u.cdMax[slot] = ch.maxCd;
    }
  }
}

/** 重算单位所有已选 Boss 模式增益（Boss 增益按人数 buffScale 缩放） */
export function recalcBossBuffs(w, u, p, opts = {}) {
  if (!u || !p) return;
  const tier = w.boss ? w.boss.tier : bossTierOf(w.match.mode);
  const scale = u.isBossHero ? tier.buffScale : 1;
  const bb = {
    hpPct: 0, dmgPct: 0, arPct: 0, cdrPct: 0, rangePct: 0, msPct: 0, lsPct: 0,
    thornDmg: 0, tenPct: 0, cataPct: 0,
    vsBossPct: 0, piercePct: 0, execPct: 0, frostSlow: 0, frostWeak: 0, asPct: 0, healAura: 0, wardShield: 0,
  };
  for (const id of (p.bossBuffs || [])) {
    if (u.isBossHero) {
      const b = BOSS_BUFF_BY_ID[id];
      if (!b) continue;
      const v = b.scale(scale);
      if (v.hpPct) bb.hpPct += v.hpPct;
      if (v.dmgPct) bb.dmgPct += v.dmgPct;
      if (v.arPct) bb.arPct += v.arPct;
      if (v.cdrPct) bb.cdrPct += v.cdrPct;
      if (v.rangePct) bb.rangePct += v.rangePct;
      if (v.msPct) bb.msPct += v.msPct;
      if (v.lsPct) bb.lsPct += v.lsPct;
      if (v.thornDmg) bb.thornDmg += v.thornDmg;
      if (v.tenPct) bb.tenPct += v.tenPct;
      if (v.cataPct) bb.cataPct += v.cataPct;
    } else {
      const b = SLAYER_BUFF_BY_ID[id];
      if (!b) continue;
      if (b.vsBossPct) bb.vsBossPct += b.vsBossPct;
      if (b.msPct) bb.msPct += b.msPct;
      if (b.cdrPct) bb.cdrPct += b.cdrPct;
      if (b.lsPct) bb.lsPct += b.lsPct;
      if (b.healAura) bb.healAura += b.healAura;
      if (b.shieldAmt) bb.wardShield += 180;
      if (b.piercePct) bb.piercePct += b.piercePct;
      if (b.hpPct) bb.hpPct += b.hpPct;
      if (b.execPct) bb.execPct += b.execPct;
      if (b.frostSlow) { bb.frostSlow = Math.max(bb.frostSlow, b.frostSlow); bb.frostWeak = Math.max(bb.frostWeak, b.frostWeak); }
      if (b.asPct) bb.asPct += b.asPct;
      if (b.dmgPct) bb.dmgPct += b.dmgPct;
    }
  }
  u.bb = bb;
  const oldMax = u.maxHp;
  const newMax = Math.round((u.baseBossHp || u.baseMaxHp) * (1 + bb.hpPct));
  u.maxHp = newMax;
  if (opts.initial) u.hp = newMax;
  else if (newMax > oldMax && !u.dead) u.hp = Math.min(newMax, u.hp + (newMax - oldMax));
  if (u.isBossHero) {
    u.bossArmor = clamp(tier.armor + bb.arPct, 0, BOSS_MODE.maxArmor);
    u.bossMr = clamp(tier.mr + bb.arPct, 0, BOSS_MODE.maxArmor);
    u.bossTenacity = clamp(tier.tenacity + bb.tenPct, 0, BOSS_MODE.maxTenacity);
    u.rangeScale = +(tier.rangeMult * (1 + bb.rangePct)).toFixed(3);
  }
  recompute(w, u);
}

/** 玩家/AI 选择定时增益 */
export function pickBossBuff(w, slot, buffId) {
  if (!w.boss || !w.boss.offers[slot]) return false;
  const offer = w.boss.offers[slot];
  if (!offer.ids.includes(buffId)) return false;
  const p = w.players[slot];
  if (!p) return false;
  p.bossBuffs = p.bossBuffs || [];
  p.bossBuffs.push(buffId);
  delete w.boss.offers[slot];
  const u = w.units.find(x => x.playerSlot === slot && !x.npc);
  if (u) {
    recalcBossBuffs(w, u, p);
    const scale = u.isBossHero ? w.boss.tier.buffScale : 1;
    if (u.isBossHero && buffId === 'unyielding' && !u.dead) {
      const v = BOSS_BUFF_BY_ID.unyielding.scale(scale);
      addShield(w, u, Math.round(u.maxHp * v.shieldPct), 6, 'bossBuff');
    } else if (!u.isBossHero && buffId === 'aegisWard' && !u.dead) {
      addShield(w, u, SLAYER_BUFF_BY_ID.aegisWard.shieldAmt, 8, 'bossBuff');
    } else if (!u.isBossHero && buffId === 'vitalSpark' && !u.dead) {
      const heal = Math.round(u.maxHp * SLAYER_BUFF_BY_ID.vitalSpark.healPct);
      u.hp = Math.min(u.maxHp, u.hp + heal);
      emit(w, { e: 'heal', u: u.id, a: heal });
    }
  }
  emit(w, { e: 'bossBuffPick', s: slot, id: buffId, boss: offer.isBoss ? 1 : 0 });
  if (w.boss.paused && Object.keys(w.boss.offers).length === 0) w.boss.paused = false;
  return true;
}

/** 触发一轮全员定时增益选择 */
export function triggerBossBuffRound(w) {
  if (!w.boss) return;
  w.boss.buffRound++;
  w.boss.nextBuffAt = w.match.roundTime + w.boss.buffInterval;
  let humanOffered = false;
  for (const p of w.players) {
    const isBoss = p.teamId === 0;
    const pool = (isBoss ? BOSS_BUFFS : SLAYER_BUFFS).map(b => b.id);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = rndInt(w, i + 1);
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const ids = pool.slice(0, 3);
    w.boss.offers[p.slot] = { ids, until: w.time + BOSS_MODE.onlineBuffTimeout, round: w.boss.buffRound, isBoss };
    if (p.isAI) pickBossBuff(w, p.slot, ids[rndInt(w, ids.length)]);
    else humanOffered = true;
  }
  if (humanOffered && w.boss.offline) w.boss.paused = true;
  emit(w, { e: 'bossBuffOffer', rd: w.boss.buffRound });
}

/** Boss 模式每帧主更新：增益三选一、阶段爆气、清除者安全区复活(12~18s)、地图机关、核心/Boss 胜负判定 */
export function updateBossMode(w, dt) {
  if (!isBossMode(w.match.mode) || !w.boss) return;
  const m = w.match;
  const b = w.boss;

  if (!b.offline) {
    for (const [k, off] of Object.entries(b.offers)) {
      if (w.time >= off.until) pickBossBuff(w, +k, off.ids[0]);
    }
  }
  if (m.roundTime >= b.nextBuffAt - 1e-6 && Object.keys(b.offers).length === 0) {
    triggerBossBuffRound(w);
    if (b.paused) return;
  }

  // 地图全部交互机关更新（侦察机器人/身份迷雾/稳定核心/9破译台/4炮台/4四角锚点/弹射/风道/传送门/圣坛/晶柱/墙体/庇护所）
  updateBossMap(w, dt);

  const bossU = w.units.find(u => u.isBossHero && !u.npc);
  const slayers = w.units.filter(u => u.teamId === 1 && !u.npc);

  // Boss 阶段切换（66% -> Phase 2，33% -> Phase 3）：自动触发阶段爆气（清控 + 击退 380 + 10% 护盾 6s）
  if (bossU && !bossU.dead && !bossU.reconHidden) {
    const ratio = bossU.hp / Math.max(1, bossU.maxHp);
    const nextPh = ratio <= 0.33 ? 3 : ratio <= 0.66 ? 2 : 1;
    if (nextPh > b.phase) {
      b.phase = nextPh;
      cleanse(w, bossU);
      addShield(w, bossU, Math.round(bossU.maxHp * BOSS_MODE.phaseShieldPct), BOSS_MODE.phaseShieldDur, 'phaseBurst');
      for (const s of slayers) {
        if (s.dead || s.inSafe) continue;
        if (Math.hypot(s.x - bossU.x, s.y - bossU.y) <= BOSS_MODE.phaseKnockR + s.radius) {
          const nd = norm(s.x - bossU.x, s.y - bossU.y);
          applyStatus(w, s, { type: 'knockback', dur: 0.28, src: bossU.id, data: { dirX: nd.x || 1, dirY: nd.y, dist: 240 } });
        }
      }
      emit(w, { e: 'bossPhase', ph: nextPh, x: Math.round(bossU.x), y: Math.round(bossU.y) });
    }
    if (bossU.thornIcd > 0) bossU.thornIcd = Math.max(0, bossU.thornIcd - dt);
  }

  // 清除者阵亡后等待 12s~18s（随局时微增），满血复活在图外安全庇护所内
  const respDur = clamp(BOSS_EXT.respawnBase + Math.floor(m.roundTime / 90), BOSS_EXT.respawnBase, BOSS_EXT.respawnMax);
  for (const u of slayers) {
    if (u.dead) {
      if (u.respawnAt === undefined) {
        u.respawnAt = w.time + respDur;
      } else if (w.time >= u.respawnAt) {
        const p = w.players[u.playerSlot];
        const idx = Math.max(0, slayers.indexOf(u));
        const sp = bossSpawnFor(w, p, idx, slayers.length, true);
        u.dead = false; u.respawnAt = undefined;
        u.x = sp.x; u.y = sp.y;
        u.statuses = []; u.shields = []; u.cast = null; u.dash = null; u.forced = null;
        u.cds = { basic: 0, s1: 0, s2: 0, s3: 0, sp: 0, tac: u.cds.tac || 0 };
        cleanupUnit(w, u);
        recalcBossBuffs(w, u, p, { initial: true });
        emit(w, { e: 'respawn', u: u.id, x: Math.round(u.x), y: Math.round(u.y) });
      }
    } else if (u.bb) {
      if (u.bb.healAura > 0) {
        u.auraHealT = (u.auraHealT || 0) + dt;
        if (u.auraHealT >= 6) {
          u.auraHealT = 0;
          for (const ally of slayers) {
            if (ally.dead || Math.hypot(ally.x - u.x, ally.y - u.y) > 420) continue;
            const before = ally.hp;
            ally.hp = Math.min(ally.maxHp, ally.hp + u.bb.healAura);
            if (ally.hp - before >= 2) emit(w, { e: 'heal', u: ally.id, a: Math.round(ally.hp - before) });
          }
        }
      }
      if (u.bb.wardShield > 0) {
        u.wardShieldT = (u.wardShieldT || 0) + dt;
        if (u.wardShieldT >= 12) {
          u.wardShieldT = 0;
          addShield(w, u, u.bb.wardShield, 6, 'bossWard');
        }
      }
    }
  }

  // 正式胜负判定：
  // 1) 清除者胜利：任意时刻 Boss 死亡
  if (!bossU || bossU.dead) {
    finishBossMatch(w, 1, 'bossSlain');
    return;
  }
  // 2) Boss 胜利：解锁并摧毁地图中心稳定核心
  const coreU = b.core.uid ? w.units.find(u => u.id === b.core.uid) : null;
  if (!coreU || coreU.dead || coreU.hp <= 0) {
    b.core.hp = 0;
    finishBossMatch(w, 0, 'coreDestroyed');
  }
}

export function finishBossMatch(w, winTeam, reason) {
  const m = w.match;
  if (m.phase === 'matchEnd') return;
  m.winner = winTeam; m.lastWinner = winTeam; m.endReason = reason;
  m.wins[winTeam] = 1; m.phase = 'matchEnd'; m.phaseT = 0;
  if (w.boss) { w.boss.paused = false; w.boss.offers = {}; }
  for (const u of w.units) { u.cast = null; u.dash = null; cleanupUnit(w, u); }
  w.zones = [];
  emit(w, { e: 'matchEnd', win: winTeam, r: reason });
}

/** 伤害前修正：安全庇护所双向免疫、Boss 双抗/基础增伤、加固墙减伤、破壁 2.2x、防集火秒杀缓冲 */
export function bossDamageMult(w, src, t, amt, type, opt = {}) {
  if (!isBossMode(w.match.mode)) return amt;
  if (t && t.inSafe && src && src.teamId !== t.teamId) return 0;
  if (src && src.inSafe && t && !t.inSafe) return 0;
  if (t && t.kind === 'stabilityCore') {
    if (t.invuln || (src && src.teamId === 1)) return 0;
  }

  let out = amt;
  if (t && t.kind === 'stabilityCore' && src && src.teamId === 0) out *= 1 + BOSS_EXT.coreSiegePct;
  if (src && src.isBossHero && src.bossTier && src.bossTier.dmgBonus) out *= 1 + src.bossTier.dmgBonus;
  if (src && src.bb) {
    if (src.bb.dmgPct) out *= 1 + src.bb.dmgPct;
    if (!src.isBossHero && t && t.isBossHero) {
      if (src.bb.vsBossPct) out *= 1 + src.bb.vsBossPct;
      if (src.bb.execPct && t.hp / t.maxHp < 0.45) out *= 1 + src.bb.execPct;
    }
  }
  if (src && src.wallBreakUntil && w.time <= src.wallBreakUntil && t) {
    if (t.kind === 'wall' || (t.isBossHero && shieldTotal(t) > 0)) out *= 2.2;
  }
  if (t && t.kind === 'wall' && w.boss) {
    const wl = w.boss.walls.find(x => x.id === t.wallId);
    if (wl && wl.fortifiedUntil > w.time) out *= 0.50;
  }
  if (t && t.isBossHero && t.exposedUntil && w.time <= t.exposedUntil && src && src.teamId === 1) {
    out *= 1 + (t.exposedPct || 0.14);
  }
  if (src && src.tauntBy && w.time <= src.tauntUntil && t && t.id !== src.tauntBy) {
    out *= 1 - (src.tauntWeak || 0.30);
  }
  if (t && !t.isBossHero && w.zones) {
    for (const z of w.zones) {
      if (z.kind === 'aegisDome' && z.team === t.teamId && Math.hypot(t.x - z.x, t.y - z.y) <= z.r) {
        out *= 1 - (z.dmgReduce || 0.40);
        break;
      }
    }
  }
  if (t && t.isBossHero && type !== 'true') {
    let ar = type === 'phys' ? (t.bossArmor || 0) : (t.bossMr || 0);
    if (t.weakMarkUntil && w.time <= t.weakMarkUntil) ar *= (1 - (t.weakShred || 0.25));
    if (opt.ignoreArmor) ar *= (1 - opt.ignoreArmor);
    out *= 1 - clamp(ar, 0, BOSS_MODE.maxArmor);
  }
  if (t && t.isBossHero && t.bossTier && out > 0) {
    const win = t.dmgWin || (t.dmgWin = []);
    const cutoff = w.time - BOSS_MODE.burstWindow;
    while (win.length && win[0].t < cutoff) win.shift();
    let sum = 0; for (const x of win) sum += x.a;
    const cap = t.maxHp * (t.bossTier.burstCapPct || 0.14);
    if (sum + out > cap) {
      const normalPart = Math.max(0, cap - sum);
      const excessPart = out - normalPart;
      out = normalPart + excessPart * (1 - BOSS_MODE.burstExtraReduce);
      if (!t.lastGuardFx || w.time - t.lastGuardFx > 0.6) {
        t.lastGuardFx = w.time;
        emit(w, { e: 'bossGuard', u: t.id });
      }
    }
  }
  return out;
}

/** 伤害后钩子 */
export function bossAfterDamage(w, src, t, dealt, type, opt = {}) {
  if (!isBossMode(w.match.mode) || dealt <= 0) return;
  if (t && t.isBossHero) (t.dmgWin || (t.dmgWin = [])).push({ t: w.time, a: dealt });
  if (t && t.bastionUntil && w.time <= t.bastionUntil) t.bastionTaken = (t.bastionTaken || 0) + dealt;
  if (!src || src.dead || opt.bossBonus) return;

  if (src.bb && src.bb.lsPct > 0 && !t.npc && opt.kind !== 'dot' && opt.kind !== 'zone') {
    const before = src.hp;
    src.hp = Math.min(src.maxHp, src.hp + dealt * src.bb.lsPct);
    if (src.hp - before >= 4) emit(w, { e: 'heal', u: src.id, a: Math.round(src.hp - before) });
  }
  if (!src.isBossHero && t && t.isBossHero && !t.dead && type !== 'true') {
    let extraTrue = 0;
    if (src.bb && src.bb.piercePct > 0) extraTrue += dealt * src.bb.piercePct;
    if (t.weakMarkUntil && w.time <= t.weakMarkUntil) extraTrue += dealt * (t.weakTrue || 0.12);
    if (extraTrue >= 2) w.fx.dealDamage(w, src, t, extraTrue, 'true', { kind: 'bossBonus', bossBonus: true });
  }
  if (src.isBossHero && src.bb && src.bb.cataPct > 0 && t && !t.dead && !t.npc && !t.inSafe && opt.kind !== 'basic' && opt.kind !== 'dot') {
    const extra = t.maxHp * src.bb.cataPct;
    if (extra >= 3) w.fx.dealDamage(w, src, t, extra, 'magic', { kind: 'bossBonus', bossBonus: true });
  }
  if (!src.isBossHero && src.bb && src.bb.frostSlow > 0 && t && t.isBossHero && !t.dead && opt.kind !== 'basic') {
    applyStatus(w, t, { type: 'slow', key: 'bossFrost', dur: 1.5, pct: src.bb.frostSlow, src: src.id, quiet: true });
    applyStatus(w, t, { type: 'weakened', key: 'bossFrostW', dur: 2.0, pct: src.bb.frostWeak, src: src.id, quiet: true });
  }
  if (t && t.isBossHero && !t.dead && t.bb && t.bb.thornDmg > 0 && (t.thornIcd || 0) <= 0) {
    t.thornIcd = 3.0;
    const rad = 240 * rScale(t);
    emit(w, { e: 'bossThorn', u: t.id, x: Math.round(t.x), y: Math.round(t.y), r: Math.round(rad) });
    for (const foe of enemiesOf(w, t)) {
      if (foe.inSafe) continue;
      if (Math.hypot(foe.x - t.x, foe.y - t.y) <= rad + foe.radius) {
        w.fx.dealDamage(w, t, foe, t.bb.thornDmg, 'magic', { kind: 'bossBonus', bossBonus: true });
        applyStatus(w, foe, { type: 'slow', key: 'thornSlow', dur: 1.4, pct: 0.25, src: t.id });
      }
    }
  }
}

/** 打包 Boss 模式快照给前端 HUD、小地图与三选一浮层 */
export function bossSnap(w) {
  if (!w.boss) return null;
  const b = w.boss;
  const bossU = w.units.find(u => u.isBossHero && !u.npc);
  const offers = {};
  for (const [k, off] of Object.entries(b.offers)) {
    offers[k] = { ids: off.ids, left: Math.max(0, Math.round((off.until - w.time) * 10) / 10), rd: off.round, boss: off.isBoss ? 1 : 0 };
  }
  return {
    tier: b.tier.id,
    players: b.tier.players,
    scale: b.tier.buffScale,
    nextBuff: Math.max(0, Math.round((b.nextBuffAt - w.match.roundTime) * 10) / 10),
    buffRd: b.buffRound,
    paused: b.paused ? 1 : 0,
    offline: b.offline ? 1 : 0,
    ph: b.phase,
    sc: b.scanUntil && w.time <= b.scanUntil ? 1 : 0,
    offers,
    ...bossMapSnap(w),
    boss: bossU ? {
      id: bossU.id, h: bossU.heroId, hp: Math.round(bossU.hp), mhp: Math.round(bossU.maxHp),
      ph: b.phase, hid: bossU.reconHidden ? 1 : 0,
      ar: Math.round((bossU.bossArmor || 0) * 100), mr: Math.round((bossU.bossMr || 0) * 100),
      ten: Math.round((bossU.bossTenacity || 0) * 100),
      wk: bossU.weakMarkUntil && w.time <= bossU.weakMarkUntil ? 1 : 0,
      tn: bossU.tauntUntil && w.time <= bossU.tauntUntil ? 1 : 0,
      ex: bossU.exposedUntil && w.time <= bossU.exposedUntil ? 1 : 0,
    } : null,
  };
}

/** v1.16.2 嗜血收割：Boss 击杀清除者 → 回血 8%、2.5s +20% 移速、全技能 CD -3s */
export function onBossReap(w, t, src) {
  if (!w || !w.match || !isBossMode(w.match.mode)) return;
  if (!src || !src.isBossHero || src.dead || !t || t.npc || t.teamId !== 1) return;
  const heal = Math.round(src.maxHp * BOSS_EXT.reapHealPct);
  src.hp = Math.min(src.maxHp, src.hp + heal);
  src.reapUntil = w.time + BOSS_EXT.reapMsDur;
  if (src.cds) for (const k of ['s1', 's2', 's3']) if (src.cds[k] > 0) src.cds[k] = Math.max(0, src.cds[k] - BOSS_EXT.reapCdCut);
  recompute(w, src);
  emit(w, { e: 'bossReap', u: src.id, h: heal, x: Math.round(src.x), y: Math.round(src.y) });
}
