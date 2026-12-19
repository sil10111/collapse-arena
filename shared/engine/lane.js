import { puppetVision4 } from './heroes4.js';
import { webVision5 } from './heroes5.js';
// 3v3 双线战场：小兵 / 防御塔 / 水晶 / 泉水 / 经济 / 商店 / 复活 / 回城（30Hz 权威模拟，保持轻量）
import { DT, emit, norm, getUnit } from './core.js';
import { recompute } from './statusSystem.js';
import { LANE } from '../config/lane.js';
import { laneCfg, laneCfgOf, teamSize, isLaneMode, stealthCfg } from './mode.js';
import { brushAt } from '../config/maps.js';
import { ECONOMY } from '../config/economy.js';
import { ITEM_BY_ID, MAX_ITEMS, itemStats, priceFor } from '../config/items.js';
import { LEVELS, xpToNext } from '../config/levels.js';
import { initJungle, updateJungle, thinkNeutral, neutralKilled, JCODE } from './jungle.js';

export const MINION_CODE = { melee: 0, ranged: 1, siege: 2, tower: 3, crystal: 4, ...JCODE };
// 坐标按模式变换：3v3 队伍 1 为 x 镜像；5v5 队伍 1 为 (x,y)→(y,x)
const cfgOf = w => (w && w.match ? laneCfg(w) : LANE);
export const fountainOf = (t, w) => { const L = cfgOf(w); return L.xf(t, L.fountain); };
export const pathOf = (t, lane, w) => { const L = cfgOf(w); return L.paths[lane].map(p => L.xf(t, p)); };
export const isLane = w => !!w.match && isLaneMode(w.match.mode);
const d2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export function npc(w, kind, team, x, y, o) {
  return {
    id: w.nextId++, kind, npc: true, playerSlot: -1, teamId: team, heroId: null, passiveId: null, spellId: null, augments: [],
    x, y, facing: team === 0 ? 0 : Math.PI, radius: o.r, maxHp: o.hp, hp: o.hp, baseSpeed: o.speed || 0, baseTenacity: 0,
    statuses: [], shields: [], flags: {}, cds: { basic: 0, s1: 0, s2: 0, s3: 0, sp: 0 }, cdMax: { basic: 1, s1: 1, s2: 1, s3: 1, sp: 1 },
    cast: null, dash: null, forced: null, combo: { idx: 0, timer: 0 }, move: { x: 0, y: 0 }, aim: { x: 1, y: 0 }, buffer: null, bufQ: [],
    windStacks: 0, windTimer: 0, lastDamagedAt: -99, stillArmed: false, dr: { count: 0, timer: 0 }, ironIcd: 0, nextBasicSlow: false,
    dead: false, stats: { dmg: 0 }, resist: 0, aegis: null, holyHits: {},
    resource: 0, devouredById: 0, devouredTargetId: 0, devourT: 0, digestT: 0, spitFlight: null, latch: null,
    tg: 0, atkT: -1, fired: false, cdT: 0, rethink: (w.nextId % 9) * DT, ...o.extra,
  };
}

/** 开局：英雄放到泉水，生成防御塔与水晶 */
export function initLane(w) {
  const m = w.match;
  const LC = laneCfg(w);
  m.kills = [0, 0]; m.wave = 0; m.nextWave = LC.firstWave; m.goldT = 0;
  w.fx.onKill = onKill;
  for (const t of [0, 1]) {
    for (const tw of LC.towers) {
      const T = LC.tower, q = LC.xf(t, tw);
      const u = npc(w, 'tower', t, q.x, q.y, { r: T.r, hp: T.hp[tw.tier - 1], extra: { structure: true, fixed: true, lane: tw.lane, tier: tw.tier, streak: 0, streakId: 0, cfg: T } });
      w.units.push(u);
    }
    const C = LC.crystalStats, cq = LC.xf(t, LC.crystal);
    w.units.push(npc(w, 'crystal', t, cq.x, cq.y, { r: C.r, hp: C.hp, extra: { structure: true, fixed: true, streak: 0, streakId: 0, cfg: C } }));
  }
  updateProtection(w);
  initJungle(w);
  for (const u of w.units) recompute(w, u);
}

/** 内塔受外塔保护（逐级）；水晶在任一路最内塔被摧毁后才可被攻击 */
export function updateProtection(w) {
  const LC = laneCfg(w);
  const alive = (t, lane, tier) => w.units.some(u => u.kind === 'tower' && !u.dead && u.teamId === t && u.lane === lane && u.tier === tier);
  for (const u of w.units) {
    if (!u.structure || u.dead) continue;
    const was = !!u.invuln;
    if (u.kind === 'tower') u.invuln = u.tier > 1 && alive(u.teamId, u.lane, u.tier - 1);
    else u.invuln = LC.lanes.every(L => alive(u.teamId, L, LC.tiers));
    if (was !== u.invuln) recompute(w, u);
  }
}

export function minionScale(w) { const min = w.match.roundTime / 60; return { hp: 1 + laneCfg(w).minionScalePerMin.hp * min, dmg: 1 + laneCfg(w).minionScalePerMin.dmg * min }; }

function spawnWave(w) {
  const m = w.match;
  m.wave++;
  const alive = w.units.reduce((n, u) => n + (u.kind === 'minion' && !u.dead ? 1 : 0), 0);
  const LC = laneCfg(w);
  if (alive >= LC.maxMinions) return;
  const sc = minionScale(w);
  const types = ['melee', 'melee', 'melee', 'ranged', 'ranged'];
  if (m.wave % laneCfg(w).siegeEvery === 0) types.push('siege');
  for (const t of [0, 1]) for (const lane of LC.lanes) {
    const path = pathOf(t, lane, w), p0 = path[0], dir = norm(path[1].x - p0.x, path[1].y - p0.y);
    types.forEach((mt, i) => {
      const c = laneCfg(w).minion[mt];
      const back = i * 34, lat = (i % 2 ? 1 : -1) * 14;
      const u = npc(w, 'minion', t, p0.x - dir.x * back - dir.y * lat, p0.y - dir.y * back + dir.x * lat, { r: c.r, hp: Math.round(c.hp * sc.hp), speed: c.speed, extra: { mt, lane, wp: 1, path, dmg: c.dmg * sc.dmg, cfg: c } });
      recompute(w, u);
      w.units.push(u);
    });
  }
  emit(w, { e: 'wave', n: m.wave });
}

const canHit = (u, t) => t && !t.dead && t.teamId !== u.teamId && !t.flags.untargetable;

/** 小兵与建筑决策（在位移仲裁之前调用） */
export function laneThink(w) {
  const now = w.time;
  const heroes = w.units.filter(u => !u.npc && !u.dead);
  for (const u of w.units) {
    if (!u.npc || u.dead) continue;
    if (u.kind === 'minion') thinkMinion(w, u, heroes, now);
    else if (u.neutral) thinkNeutral(w, u, attackTick);
    else thinkStructure(w, u, heroes, now);
  }
}

function attackTick(w, u, t, range, onFire) {
  // 攻击：前摇 -> 结算 -> 冷却；被眩晕则中断
  const c = u.cfg;
  if (u.atkT >= 0) {
    if (!u.flags.canAttack) { u.atkT = -1; return; }
    u.atkT += DT;
    if (!u.fired && u.atkT >= c.windup) {
      u.fired = true;
      const tt = getUnit(w, u.tg);
      if (canHit(u, tt) && d2(u, tt) <= range + tt.radius + u.radius + 60) onFire(tt);
    }
    if (u.atkT >= c.cd) u.atkT = -1;
    return;
  }
  if (t && u.flags.canAttack && d2(u, t) <= range + t.radius + u.radius) { u.atkT = 0; u.fired = false; u.facing = Math.atan2(t.y - u.y, t.x - u.x); }
}

function helpTarget(w, u, heroes, now, range) {
  // 敌方英雄近期攻击了我方英雄：转火
  let best = null, bd = range;
  for (const h of heroes) {
    if (h.teamId === u.teamId || h.flags.untargetable || h.hid || !(now - (h.heroAggroT ?? -99) <= laneCfg(w).helpWindow)) continue;
    const d = d2(u, h) - h.radius;
    if (d < bd) { bd = d; best = h; }
  }
  return best;
}

function thinkMinion(w, u, heroes, now) {
  const c = u.cfg;
  u.rethink -= DT;
  let t = getUnit(w, u.tg);
  if (!canHit(u, t) || d2(u, t) > laneCfg(w).leash) { t = null; u.tg = 0; }
  if (u.rethink <= 0 && u.atkT < 0) {
    u.rethink = 0.3;
    let nt = helpTarget(w, u, heroes, now, laneCfg(w).aggro);
    if (!nt && !(t && t.kind === 'minion')) {
      let bm = null, bmd = laneCfg(w).aggro, bs = null, bsd = laneCfg(w).aggro, bh = null, bhd = laneCfg(w).aggro;
      for (const o of w.units) {
        if (o.dead || o.teamId === u.teamId || o.flags.untargetable || o.neutral || o.hid) continue;
        const d = d2(u, o) - o.radius;
        if (d > laneCfg(w).aggro) continue;
        if (o.kind === 'minion') { if (d < bmd) { bmd = d; bm = o; } }
        else if (o.structure) { if (d < bsd) { bsd = d; bs = o; } }
        else if (d < bhd) { bhd = d; bh = o; }
      }
      nt = bm || bs || bh;
    }
    if (nt) { t = nt; u.tg = nt.id; }
  }
  let mx = 0, my = 0;
  if (t) {
    const dd = d2(u, t), reach = c.range + t.radius + u.radius;
    if (dd > reach - 4 && u.atkT < 0) { const n = norm(t.x - u.x, t.y - u.y); mx = n.x; my = n.y; }
  } else {
    let p = u.path[u.wp];
    if (p && Math.hypot(p.x - u.x, p.y - u.y) < 50 && u.wp < u.path.length - 1) { u.wp++; p = u.path[u.wp]; }
    if (p && Math.hypot(p.x - u.x, p.y - u.y) > 30) { const n = norm(p.x - u.x, p.y - u.y); mx = n.x; my = n.y; }
  }
  u.move = { x: mx, y: my };
  attackTick(w, u, t, c.range, tt => {
    const dmg = u.dmg * (tt.structure ? (c.structMult || 1) : 1);
    w.fx.dealDamage(w, u, tt, dmg, 'phys', { kind: 'minion' });
  });
}

function thinkStructure(w, u, heroes, now) {
  const c = u.cfg;
  let t = getUnit(w, u.tg);
  const inRange = o => o && !o.dead && o.teamId !== u.teamId && !o.neutral && !o.flags.untargetable && !o.hid && d2(u, o) <= c.range + o.radius;
  if (!inRange(t)) { t = null; u.tg = 0; }
  if (u.atkT < 0) {
    const help = helpTarget(w, u, heroes, now, c.range);
    if (help && inRange(help)) t = help;
    else if (!t || !t.npc) {                       // 优先小兵：未被转火时每次出手前重新挑选
      let bm = null, bmd = Infinity, bh = null, bhd = Infinity;
      for (const o of w.units) {
        if (!inRange(o) || o.structure) continue;
        const d = d2(u, o);
        if (o.kind === 'minion') { if (d < bmd) { bmd = d; bm = o; } }
        else if (d < bhd) { bhd = d; bh = o; }
      }
      t = bm || (t && !t.npc ? t : bh);
    }
    u.tg = t ? t.id : 0;
  }
  attackTick(w, u, t, c.range, tt => {
    let dmg;
    if (tt.npc) { dmg = c.vsMinion; u.streak = 0; u.streakId = 0; }
    else {
      u.streak = u.streakId === tt.id ? u.streak + 1 : 0; u.streakId = tt.id;
      dmg = c.dmg * (1 + Math.min(c.rampMax, c.ramp * u.streak));
    }
    emit(w, { e: 'tshot', u: u.id, t: tt.id, x0: Math.round(u.x), y0: Math.round(u.y), x1: Math.round(tt.x), y1: Math.round(tt.y), h: tt.npc ? 0 : 1 });
    w.fx.dealDamage(w, u, tt, dmg, 'phys', { kind: 'tower' });
  });
}

/** 每帧：刷兵、被动收入、泉水、回城、复活、清理、胜负 */
export function updateLane(w) {
  const m = w.match;
  m.roundTicks++;
  m.roundTime = m.roundTicks * DT;
  m.phaseT = Math.max(0, ECONOMY.timeLimit - m.roundTime);
  if (m.roundTime >= m.nextWave - 1e-9) { spawnWave(w); m.nextWave += laneCfg(w).waveInterval; }
  for (const p of w.players) { p.gold += ECONOMY.passivePerSec * DT; giveXp(w, p, LEVELS.passivePerSec * DT); }
  updateJungle(w);
  let anyDead = false;
  for (const u of w.units) {
    if (u.npc) { if (u.dead) anyDead = true; continue; }
    const p = w.players[u.playerSlot];
    if (u.dead) {
      if (w.time >= u.respawnAt) respawn(w, u);
      continue;
    }
    const f = fountainOf(u.teamId, w), df = d2(u, f);
    if (df <= ECONOMY.fountainRadius && u.hp < u.maxHp) u.hp = Math.min(u.maxHp, u.hp + u.maxHp * ECONOMY.fountainHeal * DT);
    const ef = fountainOf(1 - u.teamId, w);
    if (d2(u, ef) <= ECONOMY.fountainCore && m.roundTicks % 15 === 0) w.fx.dealDamage(w, null, u, ECONOMY.fountainLaser * 0.5, 'true', { kind: 'zone' });
    if (u.recall) {
      const r = u.recall;
      const moving = u.move && (u.move.x || u.move.y);
      if (moving || u.cast || u.dash || u.flags.stunned || u.lastDamagedAt > r.t0 + 1e-9 || u.devouredById) { u.recall = null; emit(w, { e: 'recallStop', u: u.id }); }
      else if (w.time - r.t0 >= ECONOMY.recallTime - 1e-9) {
        u.recall = null; const o = spawnOff(w, p.slot); u.x = f.x + o.x; u.y = f.y + o.y;
        emit(w, { e: 'recallDone', u: u.id, x: Math.round(u.x), y: Math.round(u.y) });
      }
    }
  }
  if (anyDead) w.units = w.units.filter(u => !(u.npc && u.dead));
  if (w.map.brush) updateBrush(w);
  puppetVision4(w);
  webVision5(w);
  if (m.winner < 0 && m.roundTime >= ECONOMY.timeLimit) {
    const score = [0, 1].map(t => w.units.filter(u => u.structure && u.teamId === t).reduce((s, u) => s + u.hp, 0));
    endLane(w, score[0] >= score[1] ? 0 : 1, 'time');
  }
}

export function startRecall(w, u) {
  if (u.dead || u.npc || u.recall || !isLane(w) || w.match.phase !== 'round') return false;
  u.recall = { t0: w.time };
  emit(w, { e: 'recall', u: u.id, d: ECONOMY.recallTime });
  return true;
}

export function respawnTime(w) { const R = ECONOMY.respawn; return Math.min(R.max, R.base + R.perMin * w.match.roundTime / 60); }

/** 泉水内的站位偏移（3v3 纵向排开；5v5 沿对角线排开） */
function spawnOff(w, slot) {
  const n = teamSize(w.match.mode), k = (slot % n) - (n - 1) / 2;
  return w.match.mode === '5v5' ? { x: k * 55, y: -k * 55 } : { x: 0, y: k * 60 };
}
/** 草丛隐身：在草中且近 1 秒未攻击 / 施法；敌方英雄同草或贴近时可见 */
function updateBrush(w) {
  const S = stealthCfg(), heroes = w.units.filter(u => !u.npc && !u.dead);
  for (const u of heroes) u.bush = brushAt(w.map, u.x, u.y);
  for (const u of heroes) {
    let hid = u.bush >= 0 && !(u.cast && (u.lastAtk = w.time)) && !u.dash && !u.recall && w.time - (u.lastAtk ?? -99) > S.reveal;
    if (hid) for (const o of heroes) if (o.teamId !== u.teamId && (o.bush === u.bush || d2(o, u) < S.near)) { hid = false; break; }
    if (u.hid !== hid) { u.hid = hid; emit(w, { e: hid ? 'brushIn' : 'brushOut', u: u.id }); }
  }
  for (const u of w.units) if (u.dead && u.hid) u.hid = false;
}

function respawn(w, u) {
  const f = fountainOf(u.teamId, w), p = w.players[u.playerSlot];
  u.dead = false; u.hp = u.maxHp; u.statuses = []; u.shields = []; u.cast = null; u.dash = null; u.forced = null; u.bufQ = []; u.recall = null;
  const o = spawnOff(w, p ? p.slot : 0); u.x = f.x + o.x; u.y = f.y + o.y; u.hitBy = {};
  u.lastDamagedAt = w.time;
  recompute(w, u);
  emit(w, { e: 'respawn', u: u.id });
}

/** 经验与升级（服务器权威；升级时重算派生属性） */
export function giveXp(w, p, a) {
  if (!p || !(a > 0) || p.lv >= LEVELS.max) return;
  p.xp += a;
  let up = false;
  while (p.lv < LEVELS.max && p.xp >= xpToNext(p.lv)) { p.xp -= xpToNext(p.lv); p.lv++; up = true; }
  if (p.lv >= LEVELS.max) p.xp = 0;
  if (up) {
    applyItems(w, p);
    const u = heroUnitOf(w, p.slot);
    emit(w, { e: 'levelUp', s: p.slot, u: u ? u.id : 0, lv: p.lv });
  }
}

function give(w, p, a, x, y, why) {
  if (!p || a <= 0) return;
  p.gold += a; p.earned = (p.earned || 0) + a;
  emit(w, { e: 'gold', s: p.slot, a: Math.round(a), x: Math.round(x), y: Math.round(y), k: why });
}

function onKill(w, t, src) {
  const m = w.match, E = ECONOMY;
  const heroP = u => (u && !u.npc ? w.players[u.playerSlot] : null);
  if (t.neutral) { neutralKilled(w, t, src, give, giveXp); return; }
  if (t.kind === 'minion') {
    const killer = heroP(src);
    const reward = E.lastHit[t.mt] || 15;
    if (killer && src.teamId !== t.teamId) give(w, killer, reward, t.x, t.y, 'cs');
    for (const h of w.units) {
      if (h.npc || h.dead || h.teamId === t.teamId) continue;
      if (d2(h, t) <= LEVELS.minionRadius) giveXp(w, w.players[h.playerSlot], LEVELS.minionXp[t.mt] || 25);
      if (h === src) continue;
      if (d2(h, t) <= E.shareRadius) give(w, w.players[h.playerSlot], reward * E.shareRatio, t.x, t.y, 'share');
    }
  } else if (t.structure) {
    for (const h of w.units) if (!h.npc && h.teamId !== t.teamId) { give(w, w.players[h.playerSlot], E.towerTeam, h.x, h.y, 'tower'); giveXp(w, w.players[h.playerSlot], LEVELS.tower); }
    emit(w, { e: 'structDown', k: t.kind, tm: t.teamId, x: Math.round(t.x), y: Math.round(t.y) });
    if (t.kind === 'crystal') { endLane(w, 1 - t.teamId, 'crystal'); return; }
    updateProtection(w);
  } else {
    const vp = w.players[t.playerSlot];
    const recent = Object.entries(t.hitBy || {}).filter(([, tm]) => w.time - tm <= E.assistWindow).map(([id]) => getUnit(w, +id)).filter(h => h && h.teamId !== t.teamId);
    let killer = src && !src.npc && src.teamId !== t.teamId ? src : null;
    if (!killer && recent.length) killer = recent.sort((a, b) => t.hitBy[b.id] - t.hitBy[a.id])[0];
    m.kills[1 - t.teamId]++;
    if (vp) vp.d = (vp.d || 0) + 1;
    if (killer) { const kp = heroP(killer); kp.k = (kp.k || 0) + 1; give(w, kp, E.heroKill, t.x, t.y, 'kill'); giveXp(w, kp, LEVELS.heroKill + LEVELS.heroKillPerLevel * (vp ? vp.lv : 1)); }
    const assists = recent.filter(h => h !== killer);
    for (const h of assists) { const ap = heroP(h); ap.a = (ap.a || 0) + 1; give(w, ap, E.assistPool / assists.length, t.x, t.y, 'assist'); giveXp(w, ap, LEVELS.assist); }
    t.respawnAt = w.time + respawnTime(w);
    t.recall = null; t.hitBy = {};
    emit(w, { e: 'kill', u: t.id, s: killer ? killer.id : 0, tm: t.teamId, rt: Math.round(respawnTime(w)) });
  }
}

function endLane(w, team, reason) {
  const m = w.match;
  if (m.winner >= 0) return;
  m.wins[team] = 1; m.winner = team; m.lastWinner = team; m.endReason = reason;
  m.phase = 'roundEnd'; m.phaseT = 4;
  for (const u of w.units) { u.cast = null; u.dash = null; u.recall = null; }
  emit(w, { e: 'roundEnd', win: team, r: reason, wins: m.wins.slice() });
}

// ---------------- 商店 ----------------
export function heroUnitOf(w, slot) { return w.units.find(u => !u.npc && u.playerSlot === slot) || null; }
export function canShop(w, slot) {
  if (!isLane(w)) return false;
  const p = w.players[slot], u = heroUnitOf(w, slot);
  if (!p) return false;
  if (w.match.phase === 'countdown' || w.match.phase === 'prep') return true;
  if (w.match.phase !== 'round') return false;
  if (!u || u.dead) return true;
  return d2(u, fountainOf(u.teamId, w)) <= ECONOMY.shopRadius;
}
export function applyItems(w, p) {
  const u = heroUnitOf(w, p.slot);
  if (!u) return;
  const s = itemStats(p.items), n = Math.max(0, (p.lv || 1) - 1), G = LEVELS.growth;
  s.ad += G.dmg * n; s.ap += G.dmg * n; s.ms += G.ms * n;                     // 等级成长与装备叠加
  s.armor = Math.min(0.5, s.armor + G.armor * n); s.mr = Math.min(0.5, s.mr + G.mr * n);
  s.hp += Math.round(u.baseMaxHp * G.hpPct * n);
  u.istat = s;
  const old = u.maxHp;
  u.maxHp = u.baseMaxHp + u.istat.hp;
  if (!u.dead) u.hp = Math.max(1, Math.min(u.maxHp, u.hp + Math.max(0, u.maxHp - old)));
  recompute(w, u);
}
export function buyItem(w, slot, id) {
  const p = w.players[slot], it = ITEM_BY_ID[id];
  if (!p || !it || !canShop(w, slot)) return false;
  const { cost, use } = priceFor(p.items, id);
  if (p.gold + 1e-6 < cost) return false;
  const next = p.items.slice();
  for (const c of use) next.splice(next.indexOf(c), 1);
  if (next.length >= MAX_ITEMS) return false;
  next.push(id);
  p.gold -= cost; p.items = next;
  applyItems(w, p);
  emit(w, { e: 'buy', s: slot, id, c: cost });
  return true;
}
export function sellItem(w, slot, idx) {
  const p = w.players[slot];
  if (!p || !canShop(w, slot) || !(idx >= 0 && idx < p.items.length)) return false;
  const id = p.items[idx], back = Math.floor(ITEM_BY_ID[id].cost * ECONOMY.sellRatio);
  p.items = p.items.filter((_, i) => i !== idx);
  p.gold += back;
  applyItems(w, p);
  emit(w, { e: 'sell', s: slot, id, g: back });
  return true;
}
