// 野区与史诗 Boss（3v3 双线 / 5v5 峡谷通用）：营地刷新 / 仇恨 / 脱战回位；龙王（5v5 风暴龙王含狂暴阶段）、裂谷先锋；
// 预警技能 jcasts：breath 吐息 / roar 咆哮 / spit 毒囊 / scorch 灼地 / charge 冲撞扇形 / pulse 奥术脉冲
import { DT, emit, norm, getUnit } from './core.js';
import { recompute, applyStatus } from './statusSystem.js';
import { JUNGLE } from '../config/jungle.js';
import { JUNGLE5, LANE5 } from '../config/rift.js';
import { npc } from './lane.js';

export const NEUTRAL = 2;
export const JCODE = { red: 5, wolf: 6, chick: 7, dragon: 8, blue: 9, alpha: 10, raptorKing: 11, crab: 12, beetle: 13, beetling: 14, frog: 15, herald: 16 };
export const JCAST_CODE = { breath: 0, roar: 1, spit: 2, scorch: 3, charge: 4, pulse: 5 };
function buildCamps(J, xf) {
  const out = [];
  for (const side of [0, 1]) for (const c of J.camps) {
    const p = xf(side, c);
    out.push({ key: c.id + side, id: c.id, name: c.name, side, x: p.x, y: p.y, respawn: c.respawn || J.respawn,
      mobs: c.mobs.map(([t, dx, dy]) => { const q = xf(side, { x: c.x + dx, y: c.y + dy }); return [t, q.x, q.y]; }) });
  }
  J.river.forEach((c, i) => out.push({ key: c.id + i, id: c.id, name: c.name, side: 2, x: c.x, y: c.y, respawn: c.respawn || J.respawn, patrol: c.patrol || 0, axis: c.axis || { x: 1, y: 0 }, mobs: c.mobs.map(([t, dx, dy]) => [t, c.x + dx, c.y + dy]) }));
  return out;
}
/** 3v3 营地（队伍 1 一侧为 x 镜像）/ 5v5 营地（红方为 x↔y 交换）；河道中立营地 side 2 */
export const CAMPS = buildCamps(JUNGLE, (t, p) => (t === 0 ? { x: p.x, y: p.y } : { x: -p.x, y: p.y }));
export const CAMPS5 = buildCamps(JUNGLE5, LANE5.xf);
export const campsOfMode = mode => (mode === '5v5' ? CAMPS5 : CAMPS);
export const campsOf = w => campsOfMode(w.match.mode);
const JC = w => (w.match.mode === '5v5' ? JUNGLE5 : JUNGLE);
export const bossKeysOf = mode => (mode === '5v5' ? ['dragon', 'herald'] : ['dragon']);
export const isBigMonster = u => !!u && (u.boss || JUNGLE5.bigTypes.includes(u.mt));
const d2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const scale = w => w.match.roundTime / 60;
const five = w => w.match.mode === '5v5';

export function initJungle(w) {
  const m = w.match, J = JC(w);
  m.jg = campsOf(w).map(() => ({ ids: [], respawnAt: J.firstSpawn }));
  m.dragon = { id: 0, state: 'pending', at: J.dragon.firstSpawn, warned: false };
  if (J.herald) m.herald = { id: 0, state: 'pending', at: J.herald.firstSpawn, warned: false };
  m.dbuff = [-1, -1]; m.hbuff = [-1, -1];
  w.jcasts = [];
}

function mob(w, type, x, y, i, extra) {
  const J = JC(w), S = J.scalePerMin, mn = scale(w), M = J.monsters[type];
  const u = npc(w, 'monster', NEUTRAL, x, y, { r: M.r, hp: Math.round(M.hp * (1 + S.hp * mn)), speed: M.speed,
    extra: { mt: type, neutral: true, home: { x, y }, camp: i, cfg: M, dmg: M.dmg * (1 + S.dmg * mn), aggroId: 0, aggroT: -99, returning: false, hits: 0, ...extra } });
  recompute(w, u); w.units.push(u); return u;
}
function spawnCamp(w, i) {
  const c = campsOf(w)[i], st = w.match.jg[i];
  st.ids = [];
  for (const [type, x, y] of c.mobs) {
    const ax = c.axis || { x: 1, y: 0 }, dir = (i % 2) ? -1 : 1;
    const u = mob(w, type, x, y, i, c.patrol ? { patrol: { x0: x - ax.x * c.patrol, y0: y - ax.y * c.patrol, x1: x + ax.x * c.patrol, y1: y + ax.y * c.patrol, dir } } : null);
    st.ids.push(u.id);
  }
  emit(w, { e: 'campSpawn', i, x: c.x, y: c.y });
}
function spawnBoss(w, key) {
  const J = JC(w), D = J[key], mn = scale(w), m = w.match;
  const u = npc(w, key, NEUTRAL, D.x, D.y, { r: D.r, hp: Math.round(D.hp * (1 + D.hpPerMin * mn)),
    extra: { neutral: true, boss: true, fixed: true, home: { x: D.x, y: D.y }, cfg: D.bite, bcfg: D, dmg: D.bite.dmg * (1 + J.scalePerMin.dmg * mn), aggroId: 0, aggroT: -99,
      breathT: D.breath ? D.breath.every : 0, roarT: D.roar ? D.roar.every : 0, chargeT: D.charge ? D.charge.every * 0.6 : 0, istat: null, enraged: false } });
  recompute(w, u); w.units.push(u);
  m[key] = { id: u.id, state: 'alive', at: 0, warned: true };
  emit(w, { e: key + 'Spawn', x: D.x, y: D.y });
}

/** 每帧（updateLane 内）：刷新计时、Boss 增益、预警技能结算 */
export function updateJungle(w) {
  const m = w.match, t = m.roundTime, J = JC(w), camps = campsOf(w);
  m.jg.forEach((st, i) => {
    if (st.ids.length) {
      if (st.ids.every(id => { const u = getUnit(w, id); return !u || u.dead; })) { st.ids = []; st.respawnAt = t + camps[i].respawn; emit(w, { e: 'campClear', i }); }
    } else if (t >= st.respawnAt - 1e-9) spawnCamp(w, i);
  });
  for (const key of bossKeysOf(m.mode)) {
    const D = J[key], bs = m[key];
    if (bs.state === 'alive') continue;
    if (!bs.warned && t >= bs.at - D.warnBefore) { bs.warned = true; emit(w, { e: key + 'Soon', s: D.warnBefore }); }
    if (t >= bs.at - 1e-9) spawnBoss(w, key);
  }
  // Boss 增益：全队存活英雄（复活后自动重新获得）
  for (const u of w.units) {
    if (u.npc || u.dead) continue;
    for (const [key, arr] of [['dragon', m.dbuff], ['herald', m.hbuff]]) {
      if (!(arr[u.teamId] > w.time)) continue;
      const s = u.statuses.find(x => x.key === key);
      if (!s || Math.abs(s.remaining - (arr[u.teamId] - w.time)) > 0.5) applyStatus(w, u, { type: key, key, dur: arr[u.teamId] - w.time, quiet: true });
      if (key === 'dragon' && u.hp < u.maxHp) u.hp = Math.min(u.maxHp, u.hp + u.maxHp * J.dragon.reward.regen * DT);
    }
  }
  // 秘法共鸣（蓝 BUFF）：每秒回复最大生命比例
  const BR = J.buffs.blueBuff.regenPct;
  for (const u of w.units) if (!u.npc && !u.dead && u.hp < u.maxHp && u.statuses.some(s => s.type === 'blueBuff')) u.hp = Math.min(u.maxHp, u.hp + u.maxHp * BR * DT);
  // 预警技能结算
  if (w.jcasts.length) {
    const keep = [];
    for (const c of w.jcasts) {
      c.t += DT;
      const src = getUnit(w, c.src);
      if (!src || src.dead || src.returning) continue;
      if (c.t < c.T - 1e-9) { keep.push(c); continue; }
      emit(w, { e: 'dragonBlast', k: c.k, x: Math.round(c.x), y: Math.round(c.y), r: c.r, ...(c.k === 'charge' ? { a: Math.round(c.ang * 100) / 100, dg: c.deg } : null) });
      const hit = o => {
        if (o.dead || o.neutral || o.structure || o.flags.untargetable) return false;
        const dd = d2(o, c);
        if (c.k !== 'charge') return dd <= c.r + o.radius;
        if (dd > c.r + o.radius) return false;
        let da = Math.atan2(o.y - c.y, o.x - c.x) - c.ang; da = Math.atan2(Math.sin(da), Math.cos(da));
        return Math.abs(da) <= c.deg * Math.PI / 360 || dd < o.radius + 40;
      };
      for (const o of w.units) {
        if (!hit(o)) continue;
        w.fx.dealDamage(w, src, o, c.dmg, 'magic', { kind: 'skill' });
        if (c.slow && !o.dead && !o.npc) applyStatus(w, o, { type: 'slow', key: 'jslow', dur: c.slowDur, pct: c.slow, src: src.id });
        if (c.k === 'charge' && !o.dead && !o.npc) applyStatus(w, o, { type: 'stun', key: 'hstun', dur: 0.5, src: src.id });
      }
      if (c.k === 'charge') {                                  // 先锋冲撞：顺势前冲（不出巢穴）
        const L = Math.min(c.r * 0.7, Math.max(0, src.bcfg.leashRadius * 0.6 - d2(src, src.home)));
        src.x += Math.cos(c.ang) * L; src.y += Math.sin(c.ang) * L;
      }
    }
    w.jcasts = keep;
  }
}

function jcast(w, u, k, x, y, r, T, dmg, extra) {
  w.jcasts.push({ k, src: u.id, x, y, r, t: 0, T, dmg, ...extra });
  emit(w, { e: 'dragonCast', k, x: Math.round(x), y: Math.round(y) });
}

/** 野怪 / Boss 决策（laneThink 内，位移仲裁之前） */
export function thinkNeutral(w, u, attackTick) {
  const J = JC(w), home = u.home, boss = !!u.boss, B = u.bcfg;
  if (u.patrol) {                                            // 河道灵蟹：沿河道缓慢巡逻，不主动攻击；受击后加速逃窜
    const P = u.patrol, tx = P.dir > 0 ? P.x1 : P.x0, ty = P.dir > 0 ? P.y1 : P.y0;
    if (Math.hypot(tx - u.x, ty - u.y) < 14) P.dir = -P.dir;
    const fast = w.time - u.aggroT < 1.5 ? u.cfg.fleeMult : 1;
    const n = norm(tx - u.x, ty - u.y);
    u.move = { x: n.x * fast, y: n.y * fast }; u.tg = 0;
    return;
  }
  const leash = boss ? B.leashRadius : J.leash;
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
  if (!t) {                                                  // Boss 守巢：英雄进入巢穴会被攻击
    let bd = boss ? B.aggroRadius : 0;
    for (const o of w.units) if (!o.npc && !o.dead && !o.flags.untargetable && !o.hid && d2(o, u) - o.radius < bd) { bd = d2(o, u) - o.radius; t = o; }
    if (t) { u.aggroId = t.id; u.aggroT = w.time; }
  }
  if (!boss && d2(u, home) > leash) t = null;
  if (boss && t && d2(u, home) > leash) t = null;
  if (!t) {
    u.aggroId = 0; u.tg = 0;
    if (d2(u, home) > 30 && (!boss || d2(u, home) > 60)) { u.returning = !boss; if (boss) { u.x = home.x; u.y = home.y; } else { u.invuln = true; u.atkT = -1; recompute(w, u); } }
    else u.move = { x: 0, y: 0 };
    if (boss && u.hp < u.maxHp) u.hp = Math.min(u.maxHp, u.hp + u.maxHp * B.regenOutOfCombat * DT);
    if (boss) { u.breathT = B.breath ? B.breath.every : 0; u.roarT = B.roar ? B.roar.every : 0; u.chargeT = B.charge ? B.charge.every * 0.6 : 0; }
    return;
  }
  u.tg = t.id;
  const c = u.cfg, reach = c.range + t.radius + u.radius, M = u.cfg;
  if (!boss && d2(u, t) > reach - 4 && u.atkT < 0) { const n = norm(t.x - u.x, t.y - u.y); u.move = { x: n.x, y: n.y }; } else u.move = { x: 0, y: 0 };
  attackTick(w, u, t, c.range, tt => {
    u.aggroT = w.time; u.hits = (u.hits || 0) + 1;
    if (five(w) && !boss) emit(w, { e: 'mobAtk', u: u.id, t: tt.id, mt: u.mt });
    if (M.spit) { jcast(w, u, 'spit', tt.x, tt.y, M.spit.r, M.spit.flight, u.dmg, { slow: M.spit.slow, slowDur: M.spit.slowDur }); return; }   // 雷沼巨蛙：抛射毒囊（落点预警）
    w.fx.dealDamage(w, u, tt, u.dmg, 'phys', { kind: 'minion' });
    if (M.scorch && u.hits % 3 === 0) jcast(w, u, 'scorch', tt.x, tt.y, M.scorch.r, M.scorch.windup, u.dmg * 1.3);                       // 炽焰树魔：灼地
    if (M.pulse && u.hits % 3 === 0) jcast(w, u, 'pulse', u.x, u.y, 170, 0.6, u.dmg * 1.1);                                              // 星灵巨像：奥术脉冲
  });
  if (boss) {
    const mn = scale(w), k = 1 + J.scalePerMin.dmg * mn;
    if (B.phase && !u.enraged && u.hp < u.maxHp * B.phase.hpPct) { u.enraged = true; emit(w, { e: 'bossEnrage', u: u.id, x: Math.round(u.x), y: Math.round(u.y) }); }
    const sp = u.enraged ? B.phase.speed : 1, dm = k * (u.enraged ? B.phase.dmg : 1);
    if (B.breath) {
      u.breathT -= DT * sp; u.roarT -= DT * sp;
      if (u.breathT <= 0) {
        u.breathT = B.breath.every;
        const heroes = w.units.filter(o => !o.npc && !o.dead && !o.flags.untargetable && d2(o, u) <= B.breath.range);
        const tgt = heroes.length ? heroes[(w.tick * 7) % heroes.length] : t;
        jcast(w, u, 'breath', tgt.x, tgt.y, B.breath.radius, B.breath.windup, B.breath.dmg * dm);
      }
      if (u.roarT <= 0) { u.roarT = B.roar.every; jcast(w, u, 'roar', u.x, u.y, B.roar.radius, B.roar.windup, B.roar.dmg * dm); }
    }
    if (B.charge) {
      u.chargeT -= DT;
      if (u.chargeT <= 0) { u.chargeT = B.charge.every; jcast(w, u, 'charge', u.x, u.y, B.charge.range, B.charge.windup, B.charge.dmg * dm, { ang: Math.atan2(t.y - u.y, t.x - u.x), deg: B.charge.deg }); }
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
  const m = w.match, J = JC(w);
  let killer = src && !src.npc ? src : getUnit(w, t.lastHero);
  if (t.mt && J.monsters[t.mt] && J.monsters[t.mt].split) splitMob(w, t, killer);
  if (!killer || killer.npc) return;
  const team = killer.teamId, P = u => w.players[u.playerSlot];
  if (t.boss) {
    const key = t.kind, R = J[key].reward;
    for (const h of w.units) if (!h.npc && h.teamId === team) { give(w, P(h), R.gold, h.x, h.y, key); giveXp(w, P(h), R.xp); }
    (key === 'dragon' ? m.dbuff : m.hbuff)[team] = w.time + R.buffDur;
    m[key] = { id: 0, state: 'dead', at: m.roundTime + J[key].respawn, warned: false };
    w.jcasts = w.jcasts.filter(c => c.src !== t.id);
    emit(w, { e: key + 'Kill', tm: team, s: killer.id, x: Math.round(t.x), y: Math.round(t.y), d: R.buffDur });
    return;
  }
  const M = J.monsters[t.mt], g = M.gold * (1 + J.scalePerMin.gold * scale(w));
  give(w, P(killer), g, t.x, t.y, 'jungle');
  if (M.buff && !killer.dead) {                              // 红 / 蓝 BUFF：击杀者获得增益
    applyStatus(w, killer, { type: M.buff, key: M.buff, dur: J.buffs.dur, src: killer.id });
    emit(w, { e: 'buffGet', u: killer.id, b: M.buff, d: J.buffs.dur });
  }
  if (t.mt === 'crab') {                                     // 灵蟹：原地留下视野 / 加速领域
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
/** 石甲虫：死亡分裂为小甲虫（继承营地与仇恨） */
function splitMob(w, t, killer) {
  const S = JC(w).monsters[t.mt].split, st = w.match.jg[t.camp];
  for (let i = 0; i < S.n; i++) {
    const a = i * Math.PI * 2 / S.n + 0.6, x = t.x + Math.cos(a) * 34, y = t.y + Math.sin(a) * 34;
    const u = mob(w, S.type, x, y, t.camp, { home: { x: t.home.x + Math.cos(a) * 40, y: t.home.y + Math.sin(a) * 40 }, aggroId: killer && !killer.npc ? killer.id : 0, aggroT: w.time, split: 1 });
    if (st) st.ids.push(u.id);
  }
  emit(w, { e: 'mobSplit', x: Math.round(t.x), y: Math.round(t.y) });
}

export function jungleSnap(w) {
  const m = w.match; if (!m.jg) return null;
  const t = m.roundTime;
  const bt = b => (b.state === 'alive' ? 0 : Math.max(1, Math.round(b.at - t)));
  return {
    c: m.jg.map(st => (st.ids.length ? 0 : Math.max(1, Math.round(st.respawnAt - t)))),
    d: bt(m.dragon),
    b: m.dbuff.map(x => Math.max(0, Math.round(x - w.time))),
    ...(m.herald ? { h: bt(m.herald), hb: m.hbuff.map(x => Math.max(0, Math.round(x - w.time))) } : null),
    k: (w.jcasts || []).map(c => [Math.round(c.x), Math.round(c.y), c.r, Math.round(c.t / c.T * 100) / 100, JCAST_CODE[c.k] ?? 0, ...(c.k === 'charge' ? [Math.round(c.ang * 100) / 100, c.deg] : [])]),
  };
}
