// 世界与 30Hz 确定性权威帧（7 阶段）
import { isLaneMode, isBossMode } from './mode.js';
import { updateBossMode, bossSnap } from './bossMode.js';
import { updateBossHeroes, zoneBossSnap, snapBossHero } from './bossHeroes.js';
import { MAPS, DEFAULT_MAP } from '../config/maps.js';
import { normBossMap } from '../config/bossLab.js';
import { DT, TICK_RATE, mulberry32, emit } from './core.js';
import { updateStatuses, recompute, shieldTotal } from './statusSystem.js';
import { arbiter } from './physics.js';
import { consumeInputs, tickUnitTimers, updateCasts, updateProjectiles, processPending, dealDamage, dashSweep, onDashEnd, onWallSlam } from './skillRunner.js';
import { spellAura } from './spells.js';
import { updateTuntian } from './tuntian.js';
import { holyStacksOn } from './shengshe.js';
import { initMatch, updatePhase, updateRound } from './matchFlow.js';
import { laneThink, updateLane, MINION_CODE } from './lane.js';
import { xpToNext } from '../config/levels.js';
import { updateZones, zoneSnap, markStacks } from './heroes2.js';
import { jungleSnap } from './jungle.js';
import { snap3 } from './heroes3.js';
import { clockN, snap4, zone4Snap, updateHeroes4 } from './heroes4.js';
import { snap5, zone5Snap } from './heroes5.js';

export { DT, TICK_RATE };

export function createWorld(opts = {}) {
  const seed = (opts.seed ?? 1) >>> 0;
  const bossMapId = isBossMode(opts.mode) ? normBossMap(opts.bossMapId) : null;
  const baseMap = MAPS[opts.mapId || (opts.mode === '5v5' ? 'rift' : opts.mode === '3v3' ? 'twinLanes' : isBossMode(opts.mode) ? (bossMapId === 'lab' ? 'bossLab' : 'bossArena') : DEFAULT_MAP)];
  const mapInst = isBossMode(opts.mode) ? { ...baseMap, pillars: baseMap.pillars.map(p => ({ ...p })), ...(baseMap.rectWalls ? { rectWalls: baseMap.rectWalls.map(rw => ({ ...rw })) } : null) } : baseMap;
  const w = {
    map: mapInst, seed, rng: mulberry32(seed), tick: 0, time: 0,
    units: [], projectiles: [], zones: [], events: [], pending: [], nextId: 1, players: [], inputs: [],
    debug: { infiniteCd: false }, match: null,
    fx: { dealDamage, dashSweep, onDashEnd, onWallSlam },
  };
  initMatch(w, opts);
  return w;
}

/** 设置某玩家的输入：{ mx, my, ax, ay, acts:[{slot, ax, ay, seq}] }；acts 会累积到被消费为止 */
export function setInput(w, slot, input) {
  if (!input || slot < 0 || slot >= w.players.length) return;
  const prev = w.inputs[slot];
  const acts = (prev && prev.acts ? prev.acts : []).concat(Array.isArray(input.acts) ? input.acts : []).slice(-8);
  w.inputs[slot] = { mx: +input.mx || 0, my: +input.my || 0, ax: +input.ax || 0, ay: +input.ay || 0, acts };
}

export function drainEvents(w) { const e = w.events; w.events = []; return e; }

/** 一帧：1 输入 -> 2 状态/派生标记 -> 3 前摇 -> 4 位移仲裁 -> 5 弹道/命中 -> 6 缩圈/判定 -> 7 快照（由调用方取） */
export function tick(w) {
  const m = w.match;
  if (m.phase === 'round') {
    if (w.boss && w.boss.paused) return;
    consumeInputs(w);                                   // 1
    for (const u of w.units) {                          // 2
      if (u.dead) continue;
      updateStatuses(w, u, DT);
      if (u.dead) continue;
      if (u.npc) { recompute(w, u); continue; }
      tickUnitTimers(w, u, DT);
      spellAura(w, u);
      recompute(w, u);
    }
    updateCasts(w);                                     // 3
    const lane = isLaneMode(m.mode);
    if (lane) laneThink(w);                             // 3b 小兵 / 建筑决策
    arbiter(w);                                         // 4
    updateTuntian(w);                                   // 4b 吞噬/吐出位置
    updateProjectiles(w);                               // 5
    updateZones(w);                                     // 5b 粘影池 / 暗渊 / 裂地
    updateHeroes4(w);                                   // 5c 时砂时钟爆裂
    updateBossHeroes(w, DT);                            // 5d Boss 模式专属技能/召唤/区域
    processPending(w);
    if (lane) updateLane(w); else if (isBossMode(m.mode)) { m.roundTicks++; m.roundTime = m.roundTicks * DT; updateBossMode(w, DT); } else updateRound(w);       // 6
  } else {
    updatePhase(w);
  }
  w.tick++;
  w.time = w.tick * DT;
}

const r1 = v => Math.round(v * 10) / 10;
const r2 = v => Math.round(v * 100) / 100;

/** 7：紧凑快照 */
export function snapshot(w) {
  const m = w.match;
  return {
    t: w.tick, ph: m.phase, pt: r2(m.phaseT), rd: m.round, rt: r2(m.roundTime), wins: m.wins.slice(),
    win: m.winner, lw: m.lastWinner, er: m.endReason, zr: Math.round(m.zoneR), mode: m.mode, bo: m.bo,
    rune: m.rune.state === 'active' ? { x: m.rune.x, y: m.rune.y } : null, rs: m.rune.state,
    pl: w.players.map(p => ({ s: p.slot, tm: p.teamId, n: p.name, h: p.heroId, pa: p.passiveId, sp: p.spellId, rd: p.ready, au: p.augments.slice(), of: p.offer.slice(), rr: p.rerolls, pk: p.picked, ai: p.isAI, ...(isBossMode(m.mode) ? { rev: p.revealed ? 1 : 0, tac: p.tacId } : null),
      ...(isLaneMode(m.mode) ? { g: Math.floor(p.gold), it: p.items.slice(), k: p.k, d: p.d, a: p.a, lv: p.lv, xp: Math.floor(p.xp), xn: Number.isFinite(xpToNext(p.lv)) ? xpToNext(p.lv) : 0 } : null) })),
    ...(isLaneMode(m.mode) ? {
      kills: m.kills ? m.kills.slice() : [0, 0], gt: r1(m.roundTime), jg: jungleSnap(w),
      // 小兵 / 建筑：[id, 类型, 队伍, x, y, hp, maxHp, 目标id, 攻击进度(-1 空闲), 无敌]
      n: w.units.filter(u => u.npc && !u.dead).map(u => [u.id, MINION_CODE[u.mt || u.kind], u.teamId, Math.round(u.x), Math.round(u.y), Math.round(u.hp), Math.round(u.maxHp), u.tg || 0, u.atkT >= 0 ? r2(Math.min(1, u.atkT / u.cfg.windup)) : -1, u.invuln ? 1 : 0]),
    } : null),
    ...(isBossMode(m.mode) ? { bm: bossSnap(w) } : null),
    u: w.units.filter(u => !u.npc || u.kind === 'guard' || u.kind === 'riftFiend' || u.kind === 'reconDrone').map(u => ({
      id: u.id, s: u.playerSlot, tm: u.teamId, h: u.heroId, pa: u.passiveId, sp: u.spellId, x: r1(u.x), y: r1(u.y), f: r2(u.facing),
      ag: u.aegis ? r2(Math.max(0, u.aegis.dur - u.aegis.t)) : 0, hm: holyStacksOn(u),
      rs: r2(u.resource || 0), dv: u.devouredById || 0, dt: u.devouredTargetId || 0, dT: r2(u.devourT || 0),
      sf: u.spitFlight ? [r1(u.spitFlight.x1), r1(u.spitFlight.y1), r2(u.spitFlight.t / u.spitFlight.dur)] : null,
      lt: u.latch ? [u.latch.tid, r2(Math.max(0, u.latch.dur - u.latch.t))] : null,
      hp: Math.round(u.hp), mhp: Math.round(u.maxHp), sh: Math.round(shieldTotal(u)),
      st: u.statuses.map(s => [s.type, r2(s.remaining), r2(s.dur)]),
      c: u.cast ? { s: u.cast.slot, k: u.cast.kind, p: u.cast.phase, t: r2(u.cast.t), ax: r2(u.cast.ax), ay: r2(u.cast.ay), wd: u.cast.wide ? 1 : 0, ...(u.cast.dist ? { d: Math.round(u.cast.dist) } : null) } : null,
      cd: { basic: r2(u.cds.basic), s1: r2(u.cds.s1), s2: r2(u.cds.s2), s3: r2(u.cds.s3), sp: r2(u.cds.sp), ...(u.tacId ? { tac: r2(u.cds.tac || 0) } : null) },
      cm: { basic: r2(u.cdMax.basic), s1: r2(u.cdMax.s1), s2: r2(u.cdMax.s2), s3: r2(u.cdMax.s3), sp: r2(u.cdMax.sp), ...(u.tacId ? { tac: r2(u.cdMax.tac || 16) } : null) },
      ...(u.heroId === 'yesuo' ? { ch: u.charges, dk: u.dart ? [u.dart.tid, Math.round(u.dart.x), Math.round(u.dart.y), r2(Math.max(0, u.dart.until - w.time))] : null, ai: w.time <= (u.afterUntil ?? -1) ? 1 : 0 } : null),
      ...snap3(w, u),
      ...snap4(w, u),
      ...snap5(w, u),
      ...snapBossHero(w, u),
      ...(u.inSafe ? { safe: 1 } : null), ...(u.reconHidden ? { rh: 1 } : null), ...(u.kind === 'riftFiend' ? { rf: 1 } : null), ...(u.kind === 'reconDrone' ? { dr: u.droneId } : null), ...(u.tacId ? { tac: u.tacId } : null),
      ...(u.hid ? { hd: 1 } : null), mk: markStacks(u), ...(clockN(u) ? { ck: clockN(u) } : null), ss: u.shields.some(s => s.src === 'stoneBody') ? 1 : 0,
      ws: u.windStacks, cb: u.combo.idx, dead: u.dead, mv: u.dash ? u.dash.kind : (u.forced ? 'forced' : null),
      ms: Math.round(u.flags.moveSpeed || 0), cmv: u.flags.canMove ? 1 : 0, r: u.radius,
      ...(u.respawnAt !== undefined && u.dead ? { rp: r1(Math.max(0, u.respawnAt - w.time)) } : null), ...(isLaneMode(m.mode) && w.players[u.playerSlot] ? { lv: w.players[u.playerSlot].lv } : null), ...(u.recall ? { rc: r2(Math.min(1, (w.time - u.recall.t0) / 4)) } : null),
    })),
    z: zoneSnap(w), z4: zone4Snap(w), z5: zone5Snap(w), zb: zoneBossSnap(w),
    pr: w.projectiles.map(p => ({ id: p.id, k: p.kind, o: p.owner, x: r1(p.x), y: r1(p.y), dx: r2(p.dirX), dy: r2(p.dirY), w: p.width, tm: p.team, tr: r1(p.travel), rg: p.range })),
  };
}
