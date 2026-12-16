// AI 对手（1v1 训练）：按反应间隔做决策，保持在安全区内、追击/拉扯/格挡
import { DT, mulberry32, norm } from './core.js';
import { HEROES, HERO_LIST } from '../config/heroes/index.js';
import { setPrep, pickAugment } from './matchFlow.js';
import { SPELL_LIST } from '../config/spells.js';
import { LANE } from '../config/lane.js';
import { ECONOMY } from '../config/economy.js';
import { RECOMMENDED, ITEM_BY_ID, priceFor, MAX_ITEMS } from '../config/items.js';
import { fountainOf, buyItem, canShop } from './lane.js';
import { reachOf } from './shengshe.js';
import { AI_PEAK } from '../config/aiPeak.js';

export const AI_LEVELS = {
  easy:   { id: 'easy',   name: '入门', reaction: 0.45, aimErr: 0.30, blockChance: 0.25, dodgeChance: 0.20, aggression: 0.55 },
  normal: { id: 'normal', name: '标准', reaction: 0.22, aimErr: 0.14, blockChance: 0.55, dodgeChance: 0.50, aggression: 0.75 },
  hard:   { id: 'hard',   name: '进阶', reaction: 0.10, aimErr: 0.05, blockChance: 0.85, dodgeChance: 0.80, aggression: 0.95 },
};

export function createAI(levelId, slot, seed = 1, opts = {}) {
  return { lv: AI_LEVELS[levelId] || AI_LEVELS.normal, slot, rng: mulberry32(seed), timer: 0, seq: 100000, heroId: opts.heroId || null, peak: !!opts.peak, heroPicked: false, chargeT: 0,
    input: { mx: 0, my: 0, ax: 1, ay: 0, acts: [] }, strafe: 1, strafeT: 0, prepDelay: 1.2, augDelay: 1.5 };
}

export function aiThink(ai, w) {
  const m = w.match, p = w.players[ai.slot];
  const out = { mx: ai.input.mx, my: ai.input.my, ax: ai.input.ax, ay: ai.input.ay, acts: [] };
  if (m.phase === 'prep') {
    ai.prepDelay -= DT;
    if (!ai.heroPicked) {                       // AI 可使用任意英雄：指定或随机
      ai.heroPicked = true;
      const hid = HEROES[ai.heroId] ? ai.heroId : HERO_LIST[Math.floor(ai.rng() * HERO_LIST.length)].id;
      setPrep(w, ai.slot, { heroId: hid });
    }
    if (!p.ready && ai.prepDelay <= 0) {
      const h = HEROES[p.heroId];
      setPrep(w, ai.slot, { passiveId: h.passives[Math.floor(ai.rng() * h.passives.length)].id, spellId: SPELL_LIST[Math.floor(ai.rng() * SPELL_LIST.length)].id, ready: true });
    }
    return out;
  }
  if (m.phase === 'augment') {
    ai.augDelay -= DT;
    if (!p.picked && ai.augDelay <= 0 && p.offer.length) pickAugment(w, ai.slot, p.offer[Math.floor(ai.rng() * p.offer.length)]);
    return out;
  }
  ai.augDelay = 1.5;
  if (m.phase !== 'round') { out.mx = 0; out.my = 0; ai.input = out; return out; }
  const me = w.units.find(u => !u.npc && u.playerSlot === ai.slot);
  if (m.mode === '3v3' && (m.phase === 'round' || m.phase === 'countdown')) (ai.peak ? peakShop : autoShop)(ai, w);
  if (!me || me.dead) return out;
  // 吞天之兽：蓄力按住计时（不受反应间隔影响，按时松手）
  if (me.cast && me.cast.kind === 'chargeBlast') {
    ai.chargeT -= DT;
    if (ai.chargeT <= 0) out.acts.push({ slot: 's1', ax: 0, ay: 0, seq: ++ai.seq, ph: 'up' });
  }
  ai.timer -= DT;
  if (ai.timer > 0) return out;
  const lv = ai.lv, rng = ai.rng;
  ai.timer = lv.reaction * (0.8 + 0.4 * rng());
  let en = null, bd = Infinity;
  for (const u of w.units) if (!u.dead && !u.npc && u.teamId !== me.teamId && !u.flags.untargetable) { const d = Math.hypot(u.x - me.x, u.y - me.y); if (d < bd) { bd = d; en = u; } }
  if (m.mode === '3v3') return ai.peak ? peakThink(ai, w, me, en, out) : laneThink(ai, w, me, en, out);
  if (!en) { out.mx = 0; out.my = 0; ai.input = out; return out; }
  return fight(ai, w, me, en, out);
}

/** 对英雄作战（1v1 与 3v3 团战共用） */
function fight(ai, w, me, en, out) {
  const lv = ai.lv, rng = ai.rng, m = w.match;
  const dir = norm(en.x - me.x, en.y - me.y);
  const d = dir.d;
  const aimA = Math.atan2(dir.y, dir.x) + (rng() - 0.5) * 2 * lv.aimErr;
  const ax = Math.cos(aimA), ay = Math.sin(aimA);
  ai.strafeT -= lv.reaction;
  if (ai.strafeT <= 0) { ai.strafe = rng() < 0.5 ? 1 : -1; ai.strafeT = 0.8 + rng() * 1.6; }
  let mx = 0, my = 0;
  const zr = m.zoneR, myR = Math.hypot(me.x, me.y);
  if (myR > zr - 70) { const c = norm(-me.x, -me.y); mx = c.x; my = c.y; }
  else {
    const want = me.cds.basic < 0.2 ? 100 : 175;
    const radial = d > want + 15 ? 1 : (d < want - 35 ? -0.7 : 0);
    const tang = d < 320 ? 0.6 : 0.25;
    mx = dir.x * radial - dir.y * ai.strafe * tang;
    my = dir.y * radial + dir.x * ai.strafe * tang;
  }
  const act = (slot, x, y, ph) => out.acts.push(ph ? { slot, ax: x, ay: y, seq: ++ai.seq, ph } : { slot, ax: x, ay: y, seq: ++ai.seq });
  const ready = s => me.cds[s] <= 0 && !me.cast && !me.dash;
  const tt = me.heroId === 'tuntian', ss = me.heroId === 'shengshe', ys = me.heroId === 'yesuo', py = me.heroId === 'panyue';
  if (ys) thinkYesuo(ai, w, me, en, { dir, d, ax, ay, act, ready });
  if (py) thinkPanyue(ai, w, me, en, { dir, d, ax, ay, act, ready });
  if (ss && myR <= zr - 70) { const k = thinkShengshe(ai, w, me, en, { dir, d, ax, ay, act, ready }); mx = k.mx; my = k.my; }
  if (tt) { thinkTuntian(ai, w, me, en, { dir, d, ax, ay, act, ready }); if (me.devouredTargetId) { mx = dir.x * 0.3; my = dir.y * 0.3; } }
  const ec = en.cast;
  const threat = ec && (ec.phase === 'windup' || ec.phase === 'active') && ec.kind !== 'counterStance' &&
    d < (ec.slot === 's3' ? (en.heroId === 'shengshe' ? 1150 : 560) : ec.slot === 's1' ? 400 : en.heroId === 'shengshe' ? 700 : 175);
  const enInStance = ec && ec.kind === 'counterStance';
  if (tt || ss || ys || py) { /* 吞天之兽 / 神圣射手技能已在各自的 think 中决策 */ }
  else if (threat && ready('s2') && me.flags.canCast && rng() < lv.blockChance) act('s2', 0, 0);
  else if (threat && ec.slot === 's3' && rng() < lv.dodgeChance) { mx = -dir.y * ai.strafe; my = dir.x * ai.strafe; }
  else if (enInStance && rng() < lv.aggression) { mx = -dir.x; my = -dir.y; }   // 不打架势中的对手
  else if (me.flags.canCast || me.flags.canAttack) {
    const enCC = en.flags.stunned || en.flags.airborne;
    if (d <= 150 && ready('basic')) act('basic', ax, ay);
    else if (d > 170 && d < 330 && ready('s1') && rng() < lv.aggression) act('s1', ax, ay);
    else if (d < 470 && ready('s3') && (enCC || rng() < 0.4 * lv.aggression)) act('s3', ax, ay);
  }
  // 小技能
  if (out.acts.length) { /* 本帧已出招 */ }
  else if (me.cds.sp <= 0 && !me.flags.stunned || (me.cds.sp <= 0 && me.spellId === 'cleanse')) {
    const sid = me.spellId, hpf = me.hp / me.maxHp;
    if (sid === 'flash') {
      if (threat && rng() < lv.dodgeChance * 0.7) act('sp', -dir.y * ai.strafe, dir.x * ai.strafe);             // 侧闪躲避
      else if (d > 480 && rng() < 0.5 * lv.aggression) act('sp', ax, ay);                                      // 闪现追击
      else if (hpf < 0.3 && d < 200 && rng() < 0.5) act('sp', -dir.x, -dir.y);                                  // 残血拉开
      else if (me.cast && me.cast.phase === 'windup' && me.cast.slot === 's3' && d > 520 && rng() < 0.35 * lv.aggression) act('sp', ax, ay);  // 剑气闪
    } else if (sid === 'frenzy') { if (d < 260 && rng() < 0.6 * lv.aggression) act('sp', 0, 0); }
    else if (sid === 'weaken') { if (d < 330 && rng() < 0.6 * lv.aggression) act('sp', 0, 0); }
    else if (sid === 'cleanse') { if ((me.flags.stunned || me.flags.slowPct > 0.2) && rng() < lv.blockChance) act('sp', 0, 0); }
    else if (sid === 'sprint') { if ((d > 420 || (hpf < 0.35 && d < 260)) && rng() < 0.5) act('sp', 0, 0); }
  }
  out.mx = mx; out.my = my; out.ax = ax; out.ay = ay;
  ai.input = { mx, my, ax, ay, acts: [] };
  return out;
}


// ---------------- 3v3 巅峰人机：团队大脑 + 完整出装 ----------------
function peakBuild(w, p) {
  const T = AI_PEAK, base = (T.builds[p.heroId] || T.builds.duanfeng).slice();
  const foes = w.players.filter(q => q.teamId !== p.teamId);
  const magic = foes.filter(q => T.dmgType[q.heroId] === 'magic').length, phys = foes.length - magic;
  const move = (id, to) => { const i = base.indexOf(id); if (i > to) { base.splice(i, 1); base.splice(to, 0, id); } };
  if (magic >= T.vsMagicBoots) move('swiftTreads', 0);
  if (phys >= T.vsPhysArmor && base.includes('guardianPlate')) move('guardianPlate', 1);
  return base;
}
/** 按出装顺序（含重复项）找下一件未完成的成装 */
function peakNext(w, p) {
  const left = p.items.slice();
  for (const id of peakBuild(w, p)) { const i = left.indexOf(id); if (i >= 0) { left.splice(i, 1); continue; } return id; }
  return null;
}
function peakShop(ai, w) {
  const p = w.players[ai.slot];
  if (!canShop(w, ai.slot)) return;
  for (let i = 0; i < 6; i++) {
    const id = peakNext(w, p);
    if (!id) return;
    const { cost, use } = priceFor(p.items, id);
    if (p.gold >= cost && p.items.length - use.length < MAX_ITEMS) { if (!buyItem(w, ai.slot, id)) return; continue; }
    // 钱不够成装：先买还缺的组件（不占满栏位）
    const owned = p.items.slice(); let bought = false;
    for (const c of ITEM_BY_ID[id].from || []) {
      const k = owned.indexOf(c); if (k >= 0) { owned.splice(k, 1); continue; }
      if (p.gold >= ITEM_BY_ID[c].cost && p.items.length < MAX_ITEMS - 1) { bought = buyItem(w, ai.slot, c); break; }
    }
    if (!bought) return;
  }
}
const isCC = u => u.flags.stunned || u.flags.airborne || u.flags.rooted;
const roleOf = u => AI_PEAK.roles[u.heroId] || 'bruiser';
/** 团队大脑：集火目标、是否已开团、打龙 / 推进 / 分工（每 brainEvery tick 刷新一次，同队 AI 共享） */
function brain(w, team) {
  const T = AI_PEAK;
  w._brain = w._brain || {};
  let B = w._brain[team];
  if (B && w.tick - B.tick < T.brainEvery) return B;
  const heroes = w.units.filter(u => !u.npc);
  const mine = heroes.filter(u => u.teamId === team && !u.dead), foes = heroes.filter(u => u.teamId !== team && !u.dead);
  const fwd = team === 0 ? 1 : -1;
  const enemyTowers = w.units.filter(u => u.structure && !u.dead && u.teamId !== team);
  let focus = null, fs = -Infinity;
  for (const e of foes) {
    if (e.flags.untargetable) continue;
    const dn = Math.min(...mine.map(a => dist(a, e)));
    if (dn > T.fightRange) continue;
    const W = T.focusWeights, under = enemyTowers.some(tw => dist(tw, e) < tw.cfg.range);
    const sc = W.lowHp * (1 - e.hp / e.maxHp) + (roleOf(e) === 'carry' || roleOf(e) === 'assassin' ? W.carry : 0) + (isCC(e) ? W.cc : 0) + (under ? W.underTower : 0) + W.near * (1 - dn / T.fightRange);
    if (sc > fs) { fs = sc; focus = e; }
  }
  const engaged = !!focus && (isCC(focus) || focus.hp / focus.maxHp < 0.45 || mine.some(a => (roleOf(a) === 'tank' || roleOf(a) === 'bruiser') && dist(a, focus) < 260));
  const avgHp = mine.length ? mine.reduce((s, u) => s + u.hp / u.maxHp, 0) / mine.length : 0;
  const dragon = w.units.find(u => u.kind === 'dragon' && !u.dead) || null;
  const dragonFoe = dragon && dragon.aggroId && foes.some(f => f.id === dragon.aggroId);
  const goDragon = !!dragon && mine.length >= T.dragonGroup && mine.length >= foes.length && (avgHp > T.dragonHp || dragonFoe) && !focus;
  // 推进线路：己方最靠前的小兵所在路
  let pushLane = null, best = -Infinity;
  for (const u of w.units) if (u.kind === 'minion' && !u.dead && u.teamId === team) { const pr = u.x * fwd + (u.wp >= 3 ? 2000 : 0); if (pr > best) { best = pr; pushLane = u.lane; } }
  // 守线：敌方小兵逼近己方防御塔的那条路
  let defendLane = null, dmin = 1e9, threat = null;
  const myStructs = w.units.filter(u => u.structure && !u.dead && u.teamId === team);
  for (const u of w.units) if (u.kind === 'minion' && !u.dead && u.teamId !== team) for (const s of myStructs) { const d = dist(u, s); if (d < AI_PEAK.defendRange && d < dmin) { dmin = d; defendLane = u.lane; threat = u; } }
  const defender = threat ? (mine.filter(a => !a.recall).sort((a, b) => dist(a, threat) - dist(b, threat))[0] || null) : null;
  const crystal = myStructs.find(s => s.kind === 'crystal');
  const baseThreat = !!crystal && w.units.some(u => !u.dead && u.teamId !== team && !u.neutral && (u.kind === 'minion' || !u.npc) && dist(u, crystal) < 900);
  const tankU = mine.find(u => roleOf(u) === 'tank') || mine.find(u => roleOf(u) === 'bruiser') || null;
  const jungler = w.players.filter(q => q.teamId === team).map(q => q.slot).slice(-1)[0];
  // 宏观：两条路各自的压力（逼近己方建筑的敌方小兵 / 英雄）与己方波次，据此分路、定防守人数
  const mySlots = w.players.filter(q => q.teamId === team).map(q => q.slot);
  const laneInfo = {};
  for (const L of ['top', 'bot']) {
    const mineS = myStructs.filter(u => u.lane === L || u.kind === 'crystal');
    let pressure = 0, threatPt = null, td = 1e9;
    for (const u of w.units) {
      if (u.dead || u.teamId === team || u.neutral || !(u.kind === 'minion' || !u.npc)) continue;
      if (!u.npc && u.flags.untargetable) continue;
      for (const st of mineS) {
        const d = dist(u, st);
        if (d < T.defendRadius + (u.npc ? 0 : 80)) { pressure += u.npc ? 1 : 2.5; if (d < td) { td = d; threatPt = st; } break; }
      }
    }
    const wave = w.units.filter(u => u.kind === 'minion' && !u.dead && u.teamId === team && u.lane === L);
    let front = -1e9; for (const u of wave) front = Math.max(front, u.x * fwd);
    const foeT = enemyTowers.filter(u => u.kind === 'tower' && u.lane === L).sort((a, b) => a.x * fwd - b.x * fwd)[0]
      || enemyTowers.find(u => u.kind === 'crystal') || null;
    laneInfo[L] = { pressure, threatPt, wave: wave.length, front, foeTower: foeT, assigned: 0 };
  }
  const assign = {};
  const free = mySlots.slice();
  const take = (slot, L) => { assign[slot] = L; laneInfo[L].assigned++; free.splice(free.indexOf(slot), 1); };
  const slotUnit = slot => heroes.find(u => u.playerSlot === slot);
  const nearSlot = (pt, pool) => pool.slice().sort((a, b) => { const ua = slotUnit(a), ub = slotUnit(b); return (ua ? dist(ua, pt) : 1e9) - (ub ? dist(ub, pt) : 1e9); })[0];
  for (const L of ['top', 'bot'].sort((a, b) => laneInfo[b].pressure - laneInfo[a].pressure)) {
    const li = laneInfo[L]; if (li.pressure <= 0) continue;
    const want = Math.min(free.length, li.pressure >= 5 || baseThreat ? 3 : li.pressure >= 2.5 ? 2 : 1);
    for (let k = 0; k < want && free.length; k++) take(nearSlot(li.threatPt, free), L);
  }
  const adv = mine.length - foes.length;
  const pushPick = ['top', 'bot'].sort((a, b) => (laneInfo[b].front + laneInfo[b].wave * 150) - (laneInfo[a].front + laneInfo[a].wave * 150))[0];
  while (free.length) {
    const slot = free[0];
    let L;
    if (adv > 0 && !laneInfo.top.pressure && !laneInfo.bot.pressure) L = pushPick;
    else {
      const score = X => laneInfo[X].wave * 2 + laneInfo[X].front / 400 - laneInfo[X].assigned * 3;
      L = score('top') >= score('bot') ? 'top' : 'bot';
      if (laneInfo[L].wave === 0 && laneInfo[L === 'top' ? 'bot' : 'top'].wave > 0) L = L === 'top' ? 'bot' : 'top';
    }
    take(slot, L);
  }
  B = w._brain[team] = { tick: w.tick, focus, engaged, goDragon, dragon, advantage: mine.length - foes.length, pushLane, defendLane, defender: defender ? defender.id : 0, baseThreat, avgHp, tank: tankU ? tankU.id : 0, jungler, mine, foes, laneInfo, assign, pushPick };
  return B;
}
function power(list) { return list.reduce((s, u) => s + u.hp * (1 + 0.08 * ((u.istat && u.istat.ad) || 0) * 10), 0); }

function peakThink(ai, w, me, enNear, out) {
  const T = AI_PEAK, p = w.players[ai.slot], team = me.teamId, fwd = team === 0 ? 1 : -1, home = fountainOf(team);
  const hpf = me.hp / me.maxHp, B = brain(w, team), role = roleOf(me);
  const act = (slot, x, y) => out.acts.push({ slot, ax: x, ay: y, seq: ++ai.seq });
  const setMove = (x, y) => { const n = norm(x, y); out.mx = n.x; out.my = n.y; };
  const goTo = (pt, stopD = 30) => { if (dist(me, pt) > stopD) setMove(pt.x - me.x, pt.y - me.y); else { out.mx = 0; out.my = 0; } };
  const finish = () => { ai.input = { mx: out.mx, my: out.my, ax: out.ax, ay: out.ay, acts: [] }; return out; };
  const idx = w.players.filter(q => q.teamId === team).indexOf(p);
  ai.lane = B.assign[ai.slot] || ai.lane || (idx === 0 ? 'top' : 'bot');
  const pressured = !!(B.laneInfo.top.pressure || B.laneInfo.bot.pressure);
  const myLaneP = B.laneInfo[ai.lane] ? B.laneInfo[ai.lane].pressure : 0;
  const isDefender = myLaneP > 0;
  if (me.recall) { out.mx = 0; out.my = 0; return finish(); }
  const dHome = dist(me, home);
  if (dHome < ECONOMY.fountainRadius - 60 && hpf < T.fountainHealTo && !(B.baseThreat && hpf > 0.3)) { ai.st = 'heal'; out.mx = 0; out.my = 0; return finish(); }
  const near = R => B.foes.filter(e => dist(e, me) < R);
  const allies = B.mine.filter(a => dist(a, me) < 900);
  const foes9 = near(900);
  const enemyTowers = w.units.filter(u => u.structure && !u.dead && u.teamId !== team);
  const underTower = pt => enemyTowers.find(tw => dist(tw, pt) < tw.cfg.range + 40);
  const ownTower = () => w.units.filter(u => u.structure && !u.dead && u.teamId === team).sort((a, b) => dist(a, me) - dist(b, me))[0] || home;
  const fightWith = (en, hold) => {
    if (hold) {                                  // 等待前排开团：保持距离，只用普攻消耗
      const d = dist(me, en), n = norm(en.x - me.x, en.y - me.y);
      if (d < T.carryHoldDist - 60) setMove(-n.x, -n.y); else if (d > T.carryHoldDist + 60) setMove(n.x, n.y); else setMove(-n.y, n.x);
      out.ax = n.x; out.ay = n.y;
      if (d <= basicReach(me) && me.cds.basic <= 0 && !me.cast) act('basic', n.x, n.y);
      return finish();
    }
    const lv = ai.lv;
    if (isCC(en) || en.hp / en.maxHp < 0.3) ai.lv = { ...lv, aggression: 1 };   // 控制衔接 / 收割：技能全交
    fight(ai, w, me, en, out);
    ai.lv = lv;
    return out;
  };
  ai.st = 1;
  // 1) 回城：残血且安全 / 有钱且安全
  const nb = peakNext(w, p), need = nb ? priceFor(p.items, nb).cost : Infinity;
  const safe = !near(800).length;
  if (dHome > 1000 && safe && !me.cast && (hpf < T.recallHp || (p.gold >= need + T.recallGoldMargin && (hpf < 0.6 || p.gold >= need + 900) && !(B.goDragon && !pressured) && !(isDefender && myLaneP >= 2.5)))) { ai.st = 'rc'; act('rc', 0, 0); out.mx = 0; out.my = 0; return finish(); }
  if (hpf < T.recallHp && !safe) { ai.st = 'flee'; goTo(home); return finish(); }
  ai.st = 2;
  // 2) 局部战力：寡不敌众时撤退（可击杀目标除外）
  const killable = foes9.find(e => e.hp < basicDmgEst(me) * 4 && !underTower(e));
  if (foes9.length > allies.length && power(foes9) > power(allies) * T.outnumberRatio && !killable) { ai.st = 'out'; const tw = ownTower(); goTo({ x: tw.x - fwd * 120, y: tw.y }); return finish(); }
  ai.st = 3;
  // 3) 团战：集火目标；前排找时机开团，后排等开团后跟进；前排保护后排
  let target = B.focus && (dist(B.focus, me) < 560 || (B.engaged && dist(B.focus, me) < T.fightRange)) ? B.focus : null;
  const defPt = isDefender ? B.laneInfo[ai.lane].threatPt : null;
  if (target && defPt && dist(target, defPt) > 650 && dist(target, me) > 420) target = null;
  if (role === 'tank') {
    const carry = B.mine.find(a => a !== me && (roleOf(a) === 'carry' || roleOf(a) === 'assassin'));
    const diver = carry && B.foes.find(e => dist(e, carry) < T.peelRange && dist(e, me) < 700);
    if (diver) target = diver;
  }
  if (!target && killable) target = killable;
  const punish = B.foes.find(e => e.hp / e.maxHp < T.punishHp && dist(e, me) < 900 && (!underTower(e) || e.hp < basicDmgEst(me) * 3));
  if (!target && punish) target = punish;
  if (target) {
    const tw = underTower(target);
    if (!tw || target.hp / target.maxHp < 0.25 || (tw.tg && tw.tg !== me.id && B.advantage > 0)) {
      if (role === 'tank') {
        const support = B.mine.some(a => a !== me && dist(a, target) < T.engageAllyRange + 200) || allies.length >= foes9.length;
        const isolated = !B.foes.some(e => e !== target && dist(e, target) < 700);
        return fightWith(target, !(support || isolated || B.engaged) && dist(me, target) > 250);
      }
      const tankU = B.tank && B.tank !== me.id && B.mine.find(a => a.id === B.tank);
      let hold = !B.engaged && target.hp / target.maxHp > 0.45 && near(900).length >= 2 && tankU && dist(tankU, target) < 900;
      ai.holdT = hold ? (ai.holdT || 0) + 1 : 0;
      if (ai.holdT > 60) hold = false;                // 等太久：直接跟进
      return fightWith(target, hold);
    }
  }
  ai.st = 4;
  // 守家 / 守塔：水晶受威胁全员回防；外塔受威胁离得最近的人回防
  if (isDefender && hpf > 0.25) {
    ai.st = 'def';
    const pt = defPt || home;
    const foeHero = B.foes.find(e => defPt && dist(e, defPt) < 560 && dist(e, me) < 700);
    if (foeHero && (allies.length >= foes9.length || foeHero.hp / foeHero.maxHp < 0.4)) return fightWith(foeHero, false);
    if (dist(me, pt) > 560) { goTo(pt, 260); return finish(); }
    return laneThink(ai, w, me, null, out);
  }
  // 4) 支援：附近队友交战
  const helpAlly = B.mine.find(a => a !== me && dist(a, me) < T.helpRange && B.foes.some(e => dist(e, a) < 520));
  if (helpAlly && hpf > 0.45 && !pressured) { goTo(helpAlly, 120); return finish(); }
  ai.st = 'sg';
  if (B.advantage >= 1 && !pressured && hpf > 0.4) {
    const li = B.laneInfo[B.pushPick] || B.laneInfo[ai.lane];
    const tw = li && li.foeTower;
    if (tw) {
      const tanked = w.units.some(u => u.kind === 'minion' && !u.dead && u.teamId === team && dist(u, tw) < tw.cfg.range);
      if (dist(me, tw) > 900 || tanked || B.advantage >= 2 || (tw.tg && tw.tg !== me.id)) {
        ai.st = 'siege'; ai.lane = B.pushPick;
        const d = dist(me, tw) - tw.radius, n = norm(tw.x - me.x, tw.y - me.y);
        if (!tanked && B.advantage < 2 && !(tw.tg && tw.tg !== me.id)) { goTo({ x: tw.x - fwd * (tw.cfg.range + 60), y: tw.y }, 40); return finish(); }
        if (d > basicReach(me)) goTo(tw, 10); else { out.mx = 0; out.my = 0; }
        out.ax = n.x; out.ay = n.y;
        if (d <= basicReach(me) + 10 && me.cds.basic <= 0 && !me.cast && me.flags.canAttack) act('basic', n.x, n.y);
        return finish();
      }
    }
  }
  // 人数优势且附近无敌方英雄：直接拆塔（有兵抗塔，或多打少时由血量健康的英雄硬拆）
  if (B.advantage >= 1 && !near(1000).length) {
    const tw = enemyTowers.filter(t => dist(t, me) < 900).sort((a, b) => dist(a, me) - dist(b, me))[0];
    const tanked = tw && w.units.some(u => u.kind === 'minion' && !u.dead && u.teamId === team && dist(u, tw) < tw.cfg.range);
    if (tw && (tanked || (B.advantage >= 2 && hpf > 0.5) || (tw.tg && tw.tg !== me.id && hpf > 0.4))) {
      ai.st = 'siege';
      const d = dist(me, tw) - tw.radius, n = norm(tw.x - me.x, tw.y - me.y);
      if (d > basicReach(me)) goTo(tw, 10); else { out.mx = 0; out.my = 0; }
      out.ax = n.x; out.ay = n.y;
      if (d <= basicReach(me) + 10 && me.cds.basic <= 0 && !me.cast && me.flags.canAttack) act('basic', n.x, n.y);
      return finish();
    }
  }
  ai.st = 5;
  // 5) 龙王：人数 / 血量占优时集合打龙
  if (B.goDragon && !pressured) {
    const D = B.dragon, grouped = B.mine.filter(a => dist(a, D) < 800).length >= Math.min(T.dragonGroup, B.mine.length);
    if (grouped || D.hp / D.maxHp < 0.35) return fightWith(D, false);
    goTo({ x: D.x - fwd * 480, y: D.y + (idx - 1) * 90 }, 60); return finish();
  }
  ai.st = 6;
  // 6) 野区：打野位 / 线上无兵时清理己方野怪（被野怪攻击时反击）
  const mob = w.units.filter(u => u.kind === 'monster' && !u.dead && (u.aggroId === me.id || (u.x * fwd < 0 && (ai.slot === B.jungler || T.jungleWhenIdle)))).sort((a, b) => dist(a, me) - dist(b, me))[0];
  const laneHasWave = w.units.some(u => u.kind === 'minion' && !u.dead && u.teamId === team && u.lane === ai.lane && dist(u, me) < 1200);
  if (mob && (mob.aggroId === me.id || (!laneHasWave && !pressured && dist(mob, me) < 1200 && hpf > 0.4))) {
    const d = dist(me, mob) - mob.radius, n = norm(mob.x - me.x, mob.y - me.y);
    if (d > basicReach(me)) goTo(mob, 10); else { out.mx = 0; out.my = 0; }
    out.ax = n.x; out.ay = n.y;
    if (d <= basicReach(me) + 10 && me.cds.basic <= 0 && !me.cast && me.flags.canAttack) act('basic', n.x, n.y);
    else if (d < 300 && !me.cast && me.flags.canCast && mob.hp > 400) fight(ai, w, me, mob, out);
    return finish();
  }
  // 7) 推进：敌方有人阵亡 / 后期抱团走优势路；否则按分路补刀
  ai.lane = B.assign[ai.slot] || ai.lane;
  return laneThink(ai, w, me, null, out);
}

// ---------------- 3v3 兵线 AI ----------------
function nextBuy(p) {
  const want = RECOMMENDED[p.heroId] || RECOMMENDED.duanfeng;
  for (const id of want) {
    if (p.items.includes(id)) continue;
    const it = ITEM_BY_ID[id];
    // 先买组件（价格更低），再合成
    for (const c of it.from || []) if (!p.items.includes(c)) return c;
    return id;
  }
  return null;
}
function autoShop(ai, w) {
  const p = w.players[ai.slot];
  if (!canShop(w, ai.slot)) return;
  for (let i = 0; i < 4; i++) {
    const id = nextBuy(p);
    if (!id) return;
    const { cost, use } = priceFor(p.items, id);
    if (p.gold < cost || p.items.length - use.length >= MAX_ITEMS) return;
    if (!buyItem(w, ai.slot, id)) return;
  }
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
function basicReach(me) {
  const h = HEROES[me.heroId];
  return me.heroId === 'shengshe' ? reachOf(me) - 40 : (h.basic.range || 150) - 10;
}
function basicDmgEst(me) {
  const b = HEROES[me.heroId].basic;
  const base = b.hits ? Math.min(...b.hits) : (b.dmg || 50);
  const it = me.istat ? 1 + (me.heroId === 'shengshe' ? me.istat.ap : me.istat.ad) : 1;
  return base * it;
}

function laneThink(ai, w, me, en, out) {
  const rng = ai.rng, p = w.players[ai.slot];
  const team = me.teamId, fwd = team === 0 ? 1 : -1;
  const home = fountainOf(team);
  const hpf = me.hp / me.maxHp;
  const act = (slot, x, y) => out.acts.push({ slot, ax: x, ay: y, seq: ++ai.seq });
  const setMove = (x, y) => { const n = norm(x, y); out.mx = n.x; out.my = n.y; };
  const goTo = (pt, stopD = 30) => { const dd = dist(me, pt); if (dd > stopD) setMove(pt.x - me.x, pt.y - me.y); else { out.mx = 0; out.my = 0; } };
  const finish = () => { ai.input = { mx: out.mx, my: out.my, ax: out.ax, ay: out.ay, acts: [] }; return out; };
  // 分路：每队第 1 人上路，其余下路；8 分钟后抱团走兵多的一路
  const idx = w.players.filter(q => q.teamId === team).indexOf(p);
  if (!ai.lane) ai.lane = idx === 0 ? 'top' : 'bot';
  if (me.recall) { out.mx = 0; out.my = 0; return finish(); }
  const dHome = dist(me, home);
  if (dHome < ECONOMY.fountainRadius - 60 && hpf < 0.92) { out.mx = 0; out.my = 0; return finish(); }   // 泉水回血
  const enemyTowers = w.units.filter(u => u.structure && !u.dead && u.teamId !== team);
  const underTower = pt => enemyTowers.find(tw => dist(tw, pt) < tw.cfg.range + 40);
  const enD = en ? dist(me, en) : Infinity;
  // 回城：残血或钱够买大件
  const nb = ai.peak ? peakNext(w, p) : nextBuy(p), need = nb ? priceFor(p.items, nb).cost : Infinity;
  if ((hpf < 0.28 || (p.gold >= need + 150 && hpf < 0.75 && ITEM_BY_ID[nb].tier === 2)) && dHome > 900) {
    if (enD > 750 && !me.cast) { act('rc', 0, 0); out.mx = 0; out.my = 0; return finish(); }
    goTo(home); return finish();
  }
  // 作战：附近有敌方英雄（不追进敌方塔下，除非对方残血）
  const allyFighting = w.units.some(a => !a.npc && !a.dead && a.teamId === team && a !== me && dist(a, me) < 1000 && en && dist(a, en) < 500);
  if (en && (enD < 560 || (allyFighting && enD < 900)) && (hpf > 0.35 || en.hp / en.maxHp < 0.3)) {
    const tw = underTower(en);
    if (!tw || en.hp / en.maxHp < 0.25 || (tw.tg && tw.tg !== me.id && hpf > 0.6)) return fight(ai, w, me, en, out);
  }
  // 兵线位置：最前方的己方小兵后方；没有小兵就守在己方最外侧防御塔
  if (!ai.peak) ai.lane = w.match.roundTime > 480 ? 'bot' : ai.lane;
  let front = null, fp = -Infinity;
  for (const u of w.units) if (u.kind === 'minion' && !u.dead && u.teamId === team && u.lane === ai.lane) { const pr = u.x * fwd + (u.wp >= 3 ? 2000 : 0); if (pr > fp) { fp = pr; front = u; } }
  let spot;
  if (front) spot = { x: front.x - fwd * 130, y: front.y + (ai.slot % 3 - 1) * 50 };
  else {
    const mine = w.units.filter(u => u.kind === 'tower' && !u.dead && u.teamId === team && u.lane === ai.lane).sort((a, b) => b.x * fwd - a.x * fwd)[0];
    spot = mine ? { x: mine.x + fwd * 120, y: mine.y } : { x: home.x + fwd * 400, y: 0 };
  }
  // 补刀 / 推线 / 拆塔
  const reach = basicReach(me), dmg = basicDmgEst(me);
  let target = null, killable = null, lowest = null, mobOn = null;
  for (const u of w.units) {
    if (u.dead || u.teamId === team || !u.npc || u.flags.untargetable || (u.neutral && u.aggroId !== me.id)) continue;
    const dd = dist(me, u) - u.radius;
    if (dd > reach + 260) continue;
    if (u.neutral) { mobOn = u; continue; }               // 被野怪攻击：反击
    if (u.kind === 'minion') {
      if (u.hp <= dmg * 1.05 && (!killable || u.hp < killable.hp)) killable = u;
      if (!lowest || u.hp < lowest.hp) lowest = u;
    } else if (!target && u.tg && u.tg !== me.id && w.units.some(o => o.id === u.tg && o.npc)) target = u;
  }
  const pick = mobOn || killable || target || (me.cds.basic <= 0 && rng() < 0.55 ? lowest : null);   // 有小兵抗塔时优先拆塔
  if (pick) {
    const dd = dist(me, pick) - pick.radius;
    const n = norm(pick.x - me.x, pick.y - me.y);
    if (dd > reach) goTo(pick, 10); else { out.mx = 0; out.my = 0; }
    if (dd <= reach + 10 && me.cds.basic <= 0 && !me.cast && me.flags.canAttack) act('basic', n.x, n.y);
    out.ax = n.x; out.ay = n.y;
  } else goTo(spot, 40);
  // 敌方塔：没有己方小兵抗塔或被塔锁定时后撤
  const tw = underTower(me);
  if (tw) {
    const tanked = w.units.some(u => u.kind === 'minion' && !u.dead && u.teamId === team && dist(u, tw) < tw.cfg.range);
    if (tw.tg === me.id || !tanked) setMove(me.x - tw.x - fwd * 200, me.y - tw.y);
  }
  // 防卡住：长时间几乎不动且想移动，随机侧移
  if (ai.lastPos && dist(ai.lastPos, me) < 3 && (out.mx || out.my)) { ai.stuck = (ai.stuck || 0) + 1; if (ai.stuck > 6) { setMove(-out.my + (rng() - 0.5), out.mx + (rng() - 0.5)); ai.stuck = 0; } }
  else ai.stuck = 0;
  ai.lastPos = { x: me.x, y: me.y };
  return finish();
}

/** 神圣射手 AI：保持距离风筝、受威胁开盾、被近身时向外跃迁、对手被控或对齐时放光束；返回移动向量 */
/** 夜梭：穿梭贴身 / 影镖追击 / 暗渊控场 */
function thinkYesuo(ai, w, me, en, { dir, d, ax, ay, act, ready }) {
  const rng = ai.rng, lv = ai.lv, free = !me.cast && !me.dash;
  if (!free || !me.flags.canCast) { if (d <= 125 && me.flags.canAttack && ready('basic')) act('basic', ax, ay); return; }
  const s3 = HEROES.yesuo.skills[2];
  if (me.dart && (me.dart.tid === en.id ? d > 140 : Math.hypot(me.dart.x - en.x, me.dart.y - en.y) < d - 120) && rng() < 0.5 + lv.aggression * 0.4) { act('s2', 0, 0); return; }
  if (d <= 125 && ready('basic')) { act('basic', ax, ay); return; }
  if (d < s3.range && me.cds.s3 <= 0 && rng() < 0.35 * lv.aggression + (en.flags.slowPct > 0.2 ? 0.3 : 0)) { const k = 0.25 + 0.75 * Math.max(0, Math.min(1, (d - s3.minRange) / (s3.range - s3.minRange))); act('s3', ax * k, ay * k); return; }
  if (!me.dart && d < 500 && me.cds.s2 <= 0 && rng() < 0.5 * lv.aggression) { act('s2', ax, ay); return; }
  if (me.charges > 0 && me.cds.s1 <= 0 && d > 140 && d < 330 && rng() < 0.45 * lv.aggression) { act('s1', ax, ay); return; }
  if (me.charges > 0 && me.cds.s1 <= 0 && me.hp / me.maxHp < 0.25 && d < 200 && rng() < 0.3) act('s1', -dir.x, -dir.y);
}
/** 磐岳：冲撞开团 / 近身击飞 / 天崩落地 */
function thinkPanyue(ai, w, me, en, { dir, d, ax, ay, act, ready }) {
  const rng = ai.rng, lv = ai.lv;
  if (me.cast || me.dash || !me.flags.canCast) { if (d <= 150 && me.flags.canAttack && ready('basic')) act('basic', ax, ay); return; }
  const s3 = HEROES.panyue.skills[2];
  if (d < 200 && ready('s2') && rng() < 0.55 * lv.aggression + 0.2) { act('s2', ax, ay); return; }
  if (d > 150 && d < 360 && ready('s1') && rng() < 0.5 * lv.aggression) { act('s1', ax, ay); return; }
  if (d > 160 && d < s3.range + 40 && ready('s3') && rng() < 0.35 * lv.aggression + (en.flags.stunned ? 0.3 : 0)) { const k = 0.25 + 0.75 * Math.max(0, Math.min(1, (Math.min(d, s3.range) - s3.minRange) / (s3.range - s3.minRange))); act('s3', ax * k, ay * k); return; }
  if (d <= 150 && ready('basic')) act('basic', ax, ay);
}

function thinkShengshe(ai, w, me, en, { dir, d, ax, ay, act, ready }) {
  const lv = ai.lv, rng = ai.rng, H = HEROES.shengshe;
  const reach = H.basic.splitDist + H.basic.shardRange + (me.aegis ? H.skills[0].rangeBonus : 0);
  const want = Math.min(reach - 60, 470);
  const radial = d > want + 40 ? 1 : d < want - 70 ? -1 : 0;
  const tang = 0.55;
  let mx = dir.x * radial - dir.y * ai.strafe * tang, my = dir.y * radial + dir.x * ai.strafe * tang;
  if (!(me.flags.canCast || me.flags.canAttack) || en.flags.untargetable) return { mx, my };
  const ec = en.cast;
  const threatened = d < 230 || (ec && ec.phase !== 'recovery' && d < 520) || me.hp / me.maxHp < 0.5 && d < 400;
  const enCC = en.flags.stunned || en.flags.rooted || en.flags.airborne || en.flags.slowPct > 0.25;
  const inStance = ec && ec.kind === 'counterStance';
  if (threatened && ready('s1') && rng() < lv.blockChance + 0.2) act('s1', 0, 0);
  else if (d < 200 && ready('s2') && rng() < lv.dodgeChance + 0.2) {
    // 向远离对手、尽量朝场地中心的方向跃迁（圣印留在原地定身追击者）
    const c = Math.hypot(me.x, me.y) > 1 ? { x: -me.x / Math.hypot(me.x, me.y), y: -me.y / Math.hypot(me.x, me.y) } : { x: 0, y: 0 };
    const v = norm(-dir.x + c.x * 0.6, -dir.y + c.y * 0.6);
    act('s2', v.d > 0 ? v.x : -dir.x, v.d > 0 ? v.y : -dir.y);
  } else if (d < H.skills[2].length - 80 && ready('s3') && !inStance && (enCC || en.flags.moveSpeed < 200 || rng() < 0.25 * lv.aggression)) act('s3', ax, ay);
  else if (d < reach - 30 && ready('basic') && !(inStance && rng() < lv.aggression)) act('basic', ax, ay);
  if (me.cast && me.cast.kind === 'holyBeam') { mx *= 0.3; my *= 0.3; }
  return { mx, my };
}

/** 吞天之兽 AI：蓄力震退（贴墙更优先）、舌袭吞噬 -> 朝外墙/石柱吐出、炼狱吐息 */
function thinkTuntian(ai, w, me, en, { dir, d, ax, ay, act, ready }) {
  const lv = ai.lv, rng = ai.rng, map = w.map;
  if (me.devouredTargetId) {
    // 吞噬中：炼化将尽或随机时机，把对手吐向最近的外墙方向（远离中心）
    const out = Math.hypot(me.x, me.y) > 1 ? { x: me.x / Math.hypot(me.x, me.y), y: me.y / Math.hypot(me.x, me.y) } : { x: 1, y: 0 };
    if (me.resource < 0.6 || me.devourT > 1.2 || rng() < 0.15 * lv.aggression) act('s2', out.x, out.y);
    if (d < 9999 && me.resource >= 1 && ready('s3') && rng() < 0.2) act('s3', ax, ay);
    return;
  }
  if (!(me.flags.canCast || me.flags.canAttack)) return;
  if (en.flags.untargetable) return;
  const nearWall = Math.hypot(en.x, en.y) > map.radius - 260 || map.pillars.some(p => Math.hypot(en.x - p.x, en.y - p.y) < p.r + 200);
  const sk1 = HEROES.tuntian.skills[0];
  if (d < sk1.radius[1] - 30 && ready('s1') && rng() < lv.aggression) {
    ai.chargeT = (nearWall ? 0.15 : 0.35) + rng() * 0.6 * (d < sk1.radius[0] ? 0.4 : 1);
    act('s1', 0, 0, 'down');
  } else if (d > 180 && d < 500 && ready('s2') && rng() < 0.7 * lv.aggression) act('s2', ax, ay);
  else if (me.resource >= 1 && d < 330 && ready('s3') && (me.resource < 2.95 || rng() < 0.35)) act('s3', ax, ay);
  else if (d <= 165 && ready('basic')) act('basic', ax, ay);
}
