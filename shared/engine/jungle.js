// 3v3 野区与龙王：中立野怪营地（刷新 / 仇恨 / 脱战回位）与龙王 Boss（预警技能 / 击杀团队增益）
import { DT, emit, norm, getUnit } from './core.js';
import { recompute, applyStatus } from './statusSystem.js';
import { JUNGLE } from '../config/jungle.js';
import { npc } from './lane.js';

export const NEUTRAL = 2;
export const JCODE = { red: 5, wolf: 6, chick: 7, dragon: 8, blue: 9, alpha: 10, raptorKing: 11, crab: 12 };
/** 双方营地（队伍 1 一侧为 x 镜像）+ 河道中立营地（side 2） */
export const CAMPS = [];
for (const sd of [1, -1]) for (const c of JUNGLE.camps) CAMPS.push({ key: c.id + (sd > 0 ? 0 : 1), id: c.id, name: c.name, side: sd > 0 ? 0 : 1, x: c.x * sd, y: c.y, respawn: c.respawn || JUNGLE.respawn, mobs: c.mobs.map(([t, dx, dy]) => [t, c.x * sd + dx * sd, c.y + dy]) });
JUNGLE.river.forEach((c, i) => CAMPS.push({ key: c.id + i, id: c.id, name: c.name, side: 2, x: c.x, y: c.y, respawn: c.respawn || JUNGLE.respawn, patrol: c.patrol || 0, mobs: c.mobs.map(([t, dx, dy]) => [t, c.x + dx, c.y + dy]) }));
export const isBigMonster = u => !!u && (u.kind === 'dragon' || JUNGLE.bigTypes.includes(u.mt));
const d2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const scale = w => w.match.roundTime / 60;

export function initJungle(w) {
  const m = w.match;
  m.jg = CAMPS.map(() => ({ ids: [], respawnAt: JUNGLE.firstSpawn }));
  m.dragon = { id: 0, state: 'pending', at: JUNGLE.dragon.firstSpawn, warned: false };
  m.dbuff = [-1, -1];
  w.jcasts = [];
}

function spawnCamp(w, i) {
  const c = CAMPS[i], S = JUNGLE.scalePerMin, mn = scale(w), st = w.match.jg[i];
  st.ids = [];
  for (const [type, x, y] of c.mobs) {
    const M = JUNGLE.monsters[type];
    const u = npc(w, 'monster', NEUTRAL, x, y, { r: M.r, hp: Math.round(M.hp * (1 + S.hp * mn)), speed: M.speed,
      extra: { mt: type, neutral: true, home: { x, y }, camp: i, cfg: M, dmg: M.dmg * (1 + S.dmg * mn), aggroId: 0, aggroT: -99, returning: false,
        ...(c.patrol ? { patrol: { x0: x - c.patrol, x1: x + c.patrol, dir: (i % 2) ? -1 : 1 } } : null) } });
    recompute(w, u); w.units.push(u); st.ids.push(u.id);
  }
  emit(w, { e: 'campSpawn', i, x: c.x, y: c.y });
}
function spawnDragon(w) {
  const D = JUNGLE.dragon, mn = scale(w), m = w.match;
  const u = npc(w, 'dragon', NEUTRAL, D.x, D.y, { r: D.r, hp: Math.round(D.hp * (1 + D.hpPerMin * mn)),
    extra: { neutral: true, boss: true, fixed: true, home: { x: D.x, y: D.y }, cfg: D.bite, dmg: D.bite.dmg * (1 + JUNGLE.scalePerMin.dmg * mn), aggroId: 0, aggroT: -99, breathT: D.breath.every, roarT: D.roar.every, istat: null } });
  recompute(w, u); w.units.push(u);
  m.dragon = { id: u.id, state: 'alive', at: 0, warned: true };
  emit(w, { e: 'dragonSpawn', x: D.x, y: D.y });
}

/** 每帧（updateLane 内）：刷新计时、龙王增益、预警技能结算 */
export function updateJungle(w) {
  const m = w.match, t = m.roundTime;
  m.jg.forEach((st, i) => {
    if (st.ids.length) {
      if (st.ids.every(id => { const u = getUnit(w, id); return !u || u.dead; })) { st.ids = []; st.respawnAt = t + CAMPS[i].respawn; emit(w, { e: 'campClear', i }); }
    } else if (t >= st.respawnAt - 1e-9) spawnCamp(w, i);
  });
  const D = JUNGLE.dragon, dg = m.dragon;
  if (dg.state !== 'alive') {
    if (!dg.warned && t >= dg.at - D.warnBefore) { dg.warned = true; emit(w, { e: 'dragonSoon', s: D.warnBefore }); }
    if (t >= dg.at - 1e-9) spawnDragon(w);
  }
  // 龙王增益：全队存活英雄（复活后自动重新获得）
  for (const u of w.units) {
    if (u.npc || u.dead || !(m.dbuff[u.teamId] > w.time)) continue;
    const s = u.statuses.find(x => x.key === 'dragon');
    if (!s || Math.abs(s.remaining - (m.dbuff[u.teamId] - w.time)) > 0.5) applyStatus(w, u, { type: 'dragon', key: 'dragon', dur: m.dbuff[u.teamId] - w.time, quiet: true });
    if (u.hp < u.maxHp) u.hp = Math.min(u.maxHp, u.hp + u.maxHp * D.reward.regen * DT);
  }
  // 秘法共鸣（蓝 BUFF）：每秒回复最大生命比例
  const BR = JUNGLE.buffs.blueBuff.regenPct;
  for (const u of w.units) if (!u.npc && !u.dead && u.hp < u.maxHp && u.statuses.some(s => s.type === 'blueBuff')) u.hp = Math.min(u.maxHp, u.hp + u.maxHp * BR * DT);
  // 龙王预警技能
  if (w.jcasts.length) {
    const keep = [];
    const boss = getUnit(w, dg.id);
    for (const c of w.jcasts) {
      c.t += DT;
      if (!boss || boss.dead) continue;
      if (c.t < c.T - 1e-9) { keep.push(c); continue; }
      emit(w, { e: 'dragonBlast', k: c.k, x: Math.round(c.x), y: Math.round(c.y), r: c.r });
      for (const o of w.units) if (!o.dead && !o.neutral && !o.structure && !o.flags.untargetable && d2(o, c) <= c.r + o.radius) w.fx.dealDamage(w, boss, o, c.dmg, 'magic', { kind: 'skill' });
    }
    w.jcasts = keep;
  }
}

/** 野怪 / 龙王决策（laneThink 内，位移仲裁之前） */
export function thinkNeutral(w, u, attackTick) {
  const J = JUNGLE, home = u.home, boss = u.kind === 'dragon';
  if (u.patrol) {                                            // 河道灵蟹：缓慢巡逻，不主动攻击；受击后短暂加速
    const P = u.patrol, tx = P.dir > 0 ? P.x1 : P.x0;
    if (Math.abs(tx - u.x) < 12) P.dir = -P.dir;
    const fast = w.time - u.aggroT < 1.5 ? u.cfg.fleeMult : 1;
    const n = norm(tx - u.x, home.y - u.y);
    u.move = { x: n.x * fast, y: n.y * fast }; u.tg = 0;
    return;
  }
  const leash = boss ? J.dragon.leashRadius : J.leash;
  if (u.returning) {
    const n = norm(home.x - u.x, home.y - u.y);
    u.retT = (u.retT || 0) + DT;
    if (u.retT > 6) { u.x = home.x; u.y = home.y; n.d = 0; }          // 被岩壁卡住：直接归位
    if (n.d < 24) {
      u.retT = 0; u.returning = false; u.invuln = false; u.hp = u.maxHp; u.move = { x: 0, y: 0 }; recompute(w, u); emit(w, { e: 'leash', u: u.id, x: Math.round(u.x), y: Math.round(u.y) }); }
    else u.move = { x: n.x * J.returnSpeedMult, y: n.y * J.returnSpeedMult };
    return;
  }
  let t = getUnit(w, u.aggroId);
  const bad = o => !o || o.dead || o.npc || o.flags.untargetable || d2(o, home) > leash + 150;
  if (bad(t) || w.time - u.aggroT > 7) t = null;
  if (!t) {                                                  // 龙王守巢：英雄进入巢穴会被攻击
    let bd = boss ? J.dragon.aggroRadius : 0;
    for (const o of w.units) if (!o.npc && !o.dead && !o.flags.untargetable && d2(o, u) - o.radius < bd) { bd = d2(o, u) - o.radius; t = o; }
    if (t) { u.aggroId = t.id; u.aggroT = w.time; }
  }
  if (!boss && d2(u, home) > leash) t = null;
  if (!t) {
    u.aggroId = 0; u.tg = 0;
    if (!boss && d2(u, home) > 30) { u.returning = true; u.invuln = true; u.atkT = -1; recompute(w, u); }
    else u.move = { x: 0, y: 0 };
    if (boss && u.hp < u.maxHp) u.hp = Math.min(u.maxHp, u.hp + u.maxHp * J.dragon.regenOutOfCombat * DT);
    if (boss) { u.breathT = J.dragon.breath.every; u.roarT = J.dragon.roar.every; }
    return;
  }
  u.tg = t.id;
  const c = u.cfg, reach = c.range + t.radius + u.radius;
  if (!boss && d2(u, t) > reach - 4 && u.atkT < 0) { const n = norm(t.x - u.x, t.y - u.y); u.move = { x: n.x, y: n.y }; } else u.move = { x: 0, y: 0 };
  attackTick(w, u, t, c.range, tt => { w.fx.dealDamage(w, u, tt, u.dmg, 'phys', { kind: 'minion' }); u.aggroT = w.time; });
  if (boss) {
    const D = J.dragon, mn = scale(w), k = 1 + J.scalePerMin.dmg * mn;
    u.breathT -= DT; u.roarT -= DT;
    if (u.breathT <= 0) {
      u.breathT = D.breath.every;
      const heroes = w.units.filter(o => !o.npc && !o.dead && !o.flags.untargetable && d2(o, u) <= D.breath.range);
      const tgt = heroes.length ? heroes[(w.tick * 7) % heroes.length] : t;
      w.jcasts.push({ k: 'breath', x: tgt.x, y: tgt.y, r: D.breath.radius, t: 0, T: D.breath.windup, dmg: D.breath.dmg * k });
      emit(w, { e: 'dragonCast', k: 'breath', x: Math.round(tgt.x), y: Math.round(tgt.y) });
    }
    if (u.roarT <= 0) {
      u.roarT = D.roar.every;
      w.jcasts.push({ k: 'roar', x: u.x, y: u.y, r: D.roar.radius, t: 0, T: D.roar.windup, dmg: D.roar.dmg * k });
      emit(w, { e: 'dragonCast', k: 'roar', x: Math.round(u.x), y: Math.round(u.y) });
    }
  }
}

/** 被英雄攻击：记录仇恨（dealDamage 调用） */
export function neutralHit(w, t, src) {
  if (!src || src.npc || t.returning) return;
  if (!t.aggroId || !getUnit(w, t.aggroId) || w.time - t.aggroT > 2.5) t.aggroId = src.id;
  if (t.aggroId === src.id) t.aggroT = w.time;
  t.lastHero = src.id;
}

/** 击杀奖励（lane.onKill 调用）；give/giveXp 由 lane 传入避免循环 */
export function neutralKilled(w, t, src, give, giveXp) {
  const m = w.match, J = JUNGLE;
  let killer = src && !src.npc ? src : getUnit(w, t.lastHero);
  if (!killer || killer.npc) return;
  const team = killer.teamId, P = u => w.players[u.playerSlot];
  if (t.kind === 'dragon') {
    const R = J.dragon.reward;
    for (const h of w.units) if (!h.npc && h.teamId === team) { give(w, P(h), R.gold, h.x, h.y, 'dragon'); giveXp(w, P(h), R.xp); }
    m.dbuff[team] = w.time + R.buffDur;
    m.dragon = { id: 0, state: 'dead', at: m.roundTime + J.dragon.respawn, warned: false };
    w.jcasts = [];
    emit(w, { e: 'dragonKill', tm: team, s: killer.id, x: Math.round(t.x), y: Math.round(t.y), d: R.buffDur });
    return;
  }
  const M = J.monsters[t.mt], g = M.gold * (1 + J.scalePerMin.gold * scale(w));
  give(w, P(killer), g, t.x, t.y, 'jungle');
  if (M.buff && !killer.dead) {                              // 红 / 蓝 BUFF：击杀者获得 60 秒增益
    applyStatus(w, killer, { type: M.buff, key: M.buff, dur: J.buffs.dur, src: killer.id });
    emit(w, { e: 'buffGet', u: killer.id, b: M.buff, d: J.buffs.dur });
  }
  if (t.mt === 'crab') {                                     // 灵蟹：原地留下短暂加速领域
    const Z = J.crabZone;
    w.zones.push({ id: w.nextId++, k: 'crab', team, owner: killer.id, x: t.x, y: t.y, r: Z.r, dur: Z.dur, t: 0, pt: 0 });
    emit(w, { e: 'crabZone', tm: team, x: Math.round(t.x), y: Math.round(t.y) });
  }
  for (const h of w.units) {
    if (h.npc || h.dead || h.teamId !== team || d2(h, t) > J.shareRadius) continue;
    giveXp(w, P(h), M.xp);
    if (h !== killer) give(w, P(h), g * J.shareGold, t.x, t.y, 'share');
  }
}

export function jungleSnap(w) {
  const m = w.match; if (!m.jg) return null;
  const t = m.roundTime;
  return {
    c: m.jg.map(st => (st.ids.length ? 0 : Math.max(1, Math.round(st.respawnAt - t)))),
    d: m.dragon.state === 'alive' ? 0 : Math.max(1, Math.round(m.dragon.at - t)),
    b: m.dbuff.map(x => Math.max(0, Math.round(x - w.time))),
    k: (w.jcasts || []).map(c => [Math.round(c.x), Math.round(c.y), c.r, Math.round(c.t / c.T * 100) / 100, c.k === 'roar' ? 1 : 0]),
  };
}
