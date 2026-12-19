// AI 对手（1v1 训练）：按反应间隔做决策，保持在安全区内、追击/拉扯/格挡
import { isLaneMode, isBossMode, prog, backPt, laneCfg } from './mode.js';
import { BOSS_ONLY_HEROES, CLEANER_ONLY_HEROES } from '../config/heroes/index.js';
import { switchReconDrone } from './bossMode.js';
import { navPoint } from './nav.js';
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
import { campsOf, isBigMonster } from './jungle.js';
import { SPELLS } from '../config/spells.js';

/** 巅峰 1-1-1 阵容：fixed 为已确定的英雄（如玩家所选），返回 3 个英雄 id（打野 / 前排辅助 / 核心输出各 1） */
export function peakLineup(fixed = [], variant = 0) {
  const L = AI_PEAK.lineup, slotOf = id => Object.keys(L).find(k => L[k].includes(id)) || 'carry';
  const out = fixed.filter(id => HEROES[id]).slice(0, 3), used = new Set(out.map(slotOf));
  for (const k of ['jungle', 'front', 'carry']) {
    if (out.length >= 3) break;
    if (used.has(k)) continue;
    const list = L[k], pick = list.slice(variant % list.length).concat(list).find(id => !out.includes(id));
    if (pick) { out.push(pick); used.add(k); }
  }
  for (const h of HERO_LIST) { if (out.length >= 3) break; if (!out.includes(h.id)) out.push(h.id); }
  return out;
}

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
      const kit = ai.peak && isLaneMode(w.match.mode) ? AI_PEAK.kit[p.heroId] : null;
      const pid = kit && h.passives.some(x => x.id === kit.passive) ? kit.passive : h.passives[Math.floor(ai.rng() * h.passives.length)].id;
      const sid = kit && SPELLS[kit.spell] ? kit.spell : SPELL_LIST[Math.floor(ai.rng() * SPELL_LIST.length)].id;
      setPrep(w, ai.slot, { passiveId: pid, spellId: sid, ready: true });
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
  if (isLaneMode(m.mode) && (m.phase === 'round' || m.phase === 'countdown')) (ai.peak ? peakShop : autoShop)(ai, w);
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
  for (const u of w.units) if (!u.dead && !u.npc && u.teamId !== me.teamId && !u.flags.untargetable && !u.hid) { const d = Math.hypot(u.x - me.x, u.y - me.y); if (d < bd) { bd = d; en = u; } }
  if (isBossMode(m.mode)) return bossThink(ai, w, me, en, out);
  if (isLaneMode(m.mode)) return ai.peak ? peakThink(ai, w, me, en, out) : laneThink(ai, w, me, en, out);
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
  const ccList = ai.peak ? AI_PEAK.ccSkills[me.heroId] || [] : [];
  const act = (slot, x, y, ph) => {
    if (ccList.includes(slot) && ccLeft(en) > AI_PEAK.ccChainGap) return;     // 控链衔接：目标仍在硬控中，延后下一个硬控
    out.acts.push(ph ? { slot, ax: x, ay: y, seq: ++ai.seq, ph } : { slot, ax: x, ay: y, seq: ++ai.seq });
  };
  const ready = s => me.cds[s] <= 0 && !me.cast && !me.dash;
  const tt = me.heroId === 'tuntian', ss = me.heroId === 'shengshe', ys = me.heroId === 'yesuo', py = me.heroId === 'panyue';
  if (ys) thinkYesuo(ai, w, me, en, { dir, d, ax, ay, act, ready });
  if (py) thinkPanyue(ai, w, me, en, { dir, d, ax, ay, act, ready });
  if (ss && myR <= zr - 70) { const k = thinkShengshe(ai, w, me, en, { dir, d, ax, ay, act, ready }); mx = k.mx; my = k.my; }
  if (tt) { thinkTuntian(ai, w, me, en, { dir, d, ax, ay, act, ready }); if (me.devouredTargetId) { mx = dir.x * 0.3; my = dir.y * 0.3; } }
  const sy = me.heroId === 'shuangya', xl = me.heroId === 'xinglv', lx = me.heroId === 'lingxi';
  const h4 = me.heroId === 'shisha' || me.heroId === 'zhezhi' || me.heroId === 'kuijiang';
  if (h4 && myR <= zr - 70) { const k = thinkHero4(ai, w, me, en, { dir, d, ax, ay, act, ready }); mx = k.mx; my = k.my; }
  const h5 = me.heroId === 'lvdong' || me.heroId === 'mozhu' || me.heroId === 'liangyi';
  if (h5 && myR <= zr - 70) { const k = thinkHero5(ai, w, me, en, { dir, d, ax, ay, act, ready }); mx = k.mx; my = k.my; }
  if (sy) thinkShuangya(ai, w, me, en, { dir, d, ax, ay, act, ready });
  if ((xl || lx) && myR <= zr - 70) { const k = (xl ? thinkXinglv : thinkLingxi)(ai, w, me, en, { dir, d, ax, ay, act, ready }); mx = k.mx; my = k.my; }
  const ec = en.cast;
  const threat = ec && (ec.phase === 'windup' || ec.phase === 'active') && ec.kind !== 'counterStance' &&
    d < (ec.slot === 's3' ? (en.heroId === 'shengshe' ? 1150 : 560) : ec.slot === 's1' ? 400 : en.heroId === 'shengshe' ? 700 : 175);
  const enInStance = ec && ec.kind === 'counterStance';
  if (tt || ss || ys || py || sy || xl || lx || h4 || h5) { /* 吞天之兽 / 神圣射手技能已在各自的 think 中决策 */ }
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
    } else if (sid === 'frenzy') {
      if (ai.peak && en.npc) { if (en.boss && d < 400 && en.hp / en.maxHp < 0.7) act('sp', 0, 0); }                // 巅峰：狂暴留给抢龙 / 团战
      else if (d < 260 && rng() < 0.6 * lv.aggression) act('sp', 0, 0);
    } else if (sid === 'weaken') {
      if (ai.peak) { if (!en.npc && d < 300 && (AI_PEAK.roles[en.heroId] === 'assassin' || AI_PEAK.roles[en.heroId] === 'bruiser' || hpf < 0.5)) act('sp', 0, 0); }   // 巅峰：弱化反刺客切入
      else if (d < 330 && rng() < 0.6 * lv.aggression) act('sp', 0, 0);
    }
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
  const divers = foes.filter(q => T.roles[q.heroId] === 'assassin').length, myRole = T.roles[p.heroId];
  if (divers >= T.vsDiveArmor && (myRole === 'carry' || myRole === 'support') && base.includes('guardianPlate')) move('guardianPlate', 1);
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
export function brain(w, team) {
  const T = AI_PEAK;
  w._brain = w._brain || {};
  let B = w._brain[team];
  if (B && w.tick - B.tick < T.brainEvery) return B;
  const heroes = w.units.filter(u => !u.npc);
  const mine = heroes.filter(u => u.teamId === team && !u.dead), foes = heroes.filter(u => u.teamId !== team && !u.dead && !u.hid);
  const LN = laneCfg(w).lanes, five = w.match.mode === '5v5';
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
  const dragon = w.units.find(u => u.kind === 'dragon' && !u.dead) || (five ? w.units.find(u => u.kind === 'herald' && !u.dead) : null) || null;   // 5v5：龙王优先，其次裂谷先锋
  const dragonFoe = dragon && dragon.aggroId && foes.some(f => f.id === dragon.aggroId);
  // 推进线路：己方最靠前的小兵所在路
  let pushLane = null, best = -Infinity;
  for (const u of w.units) if (u.kind === 'minion' && !u.dead && u.teamId === team) { const pr = prog(w, team, u) + (u.wp >= 3 ? 2000 : 0); if (pr > best) { best = pr; pushLane = u.lane; } }
  // 守线：敌方小兵逼近己方防御塔的那条路
  let defendLane = null, dmin = 1e9, threat = null;
  const myStructs = w.units.filter(u => u.structure && !u.dead && u.teamId === team);
  for (const u of w.units) if (u.kind === 'minion' && !u.dead && u.teamId !== team) for (const s of myStructs) { const d = dist(u, s); if (d < AI_PEAK.defendRange && d < dmin) { dmin = d; defendLane = u.lane; threat = u; } }
  const defender = threat ? (mine.filter(a => !a.recall).sort((a, b) => dist(a, threat) - dist(b, threat))[0] || null) : null;
  const crystal = myStructs.find(s => s.kind === 'crystal');
  const baseThreat = !!crystal && w.units.some(u => !u.dead && u.teamId !== team && !u.neutral && (u.kind === 'minion' || !u.npc) && dist(u, crystal) < 900);
  const tankU = mine.find(u => roleOf(u) === 'tank') || mine.find(u => roleOf(u) === 'bruiser') || null;
  const tp = w.players.filter(q => q.teamId === team);
  const jgP = tp.find(q => q.heroId === 'shuangya') || tp.find(q => AI_PEAK.lineup.jungle.includes(q.heroId) && q.isAI) || tp.slice(-1)[0];
  const jungler = jgP ? jgP.slot : -1;
  // 宏观：两条路各自的压力（逼近己方建筑的敌方小兵 / 英雄）与己方波次，据此分路、定防守人数
  const mySlots = w.players.filter(q => q.teamId === team).map(q => q.slot);
  const laneInfo = {};
  for (const L of LN) {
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
    let front = -1e9; for (const u of wave) front = Math.max(front, prog(w, team, u));
    const foeT = enemyTowers.filter(u => u.kind === 'tower' && u.lane === L).sort((a, b) => prog(w, team, a) - prog(w, team, b))[0]
      || enemyTowers.find(u => u.kind === 'crystal') || null;
    laneInfo[L] = { pressure, threatPt, wave: wave.length, front, foeTower: foeT, assigned: 0 };
  }
  const assign = {};
  const towerDanger = Math.max(...LN.map(L => laneInfo[L].pressure)) >= T.jungle.defendP;
  const free = mySlots.filter(sl => sl !== jungler || baseThreat || towerDanger);   // 打野不分路（塔 / 水晶告急时回防）
  const take = (slot, L) => { assign[slot] = L; laneInfo[L].assigned++; free.splice(free.indexOf(slot), 1); };
  const slotUnit = slot => heroes.find(u => u.playerSlot === slot);
  const nearSlot = (pt, pool) => pool.slice().sort((a, b) => { const ua = slotUnit(a), ub = slotUnit(b); return (ua ? dist(ua, pt) : 1e9) - (ub ? dist(ub, pt) : 1e9); })[0];
  for (const L of LN.slice().sort((a, b) => laneInfo[b].pressure - laneInfo[a].pressure)) {
    const li = laneInfo[L]; if (li.pressure <= 0) continue;
    const want = Math.min(free.length, five ? (li.pressure >= 5 || baseThreat ? 2 : 1) : (li.pressure >= 5 || baseThreat ? 3 : li.pressure >= 2.5 ? 2 : 1));
    for (let k = 0; k < want && free.length; k++) take(nearSlot(li.threatPt, free), L);
  }
  const adv = mine.length - foes.length;
  const pushPick = LN.slice().sort((a, b) => (laneInfo[b].front + laneInfo[b].wave * 150) - (laneInfo[a].front + laneInfo[a].wave * 150))[0];
  const roleLanes = ['top', 'mid', 'bot', 'bot'];                   // 5v5 分路职责：上单 / 中单 / 下路双人组（打野另算）
  const nonJg = mySlots.filter(sl => sl !== jungler);
  while (free.length) {
    const slot = free[0];
    let L;
    if (five) L = w.match.roundTime > 900 && adv > 0 && LN.every(X => !laneInfo[X].pressure) ? pushPick : (roleLanes[nonJg.indexOf(slot)] || 'mid');
    else if (adv > 0 && LN.every(X => !laneInfo[X].pressure)) L = pushPick;
    else {
      const score = X => laneInfo[X].wave * 2 + laneInfo[X].front / 400 - laneInfo[X].assigned * 3;
      L = score('top') >= score('bot') ? 'top' : 'bot';
      if (laneInfo[L].wave === 0 && laneInfo[L === 'top' ? 'bot' : 'top'].wave > 0) L = L === 'top' ? 'bot' : 'top';
    }
    take(slot, L);
  }
  // 精确窗口控龙：敌方阵亡 + 剩余复活时间 ≥ 预计击杀时间 + 赶路；两路无威胁；打野 / 队友就位
  const DG = T.dragon;
  let goDragon = false, dragonTTK = Infinity, dragonWindow = 0;
  if (dragon) {
    const deadFoes = heroes.filter(u => u.teamId !== team && u.dead);
    dragonWindow = deadFoes.length ? Math.min(...deadFoes.map(u => u.respawnAt - w.time)) : 0;
    const dps = mine.reduce((sum, u) => sum + estDps(u) * (1 - (dragon.armor || 0)), 0);
    dragonTTK = dragon.hp / Math.max(1, dps);
    const near = mine.filter(u => dist(u, dragon) < DG.gatherR).length;
    const jg = mine.find(u => u.playerSlot === jungler);
    const lanesSafe = LN.every(X => !laneInfo[X].pressure) && !baseThreat;
    const foesClose = foes.filter(f => dist(f, dragon) < 1500).length;
    const deathWin = deadFoes.length > 0 && dragonWindow > dragonTTK + DG.travel + DG.margin && mine.length > foes.length;
    const farWin = mine.length >= foes.length && dragonTTK < DG.maxTTK && foes.every(f => dist(f, dragon) > DG.farR);   // 敌方全员远离龙坑（推线 / 回城）
    const window = deathWin || farWin;
    const ready = avgHp > DG.minHp && (!jg || jg.dead === false);
    const finishing = dragon.hp / dragon.maxHp < 0.3 && near >= 1 && foesClose <= near;
    goDragon = !!(!focus && ((lanesSafe && window && ready) || finishing || (dragonFoe && mine.length >= foes.length)));
  }
  // 偷家预警：敌方英雄逼近己方水晶（大地图回防需要提前量）
  const BD = T.baseDefense, foesAtBase = crystal ? foes.filter(f => dist(f, crystal) < BD.r).length : 0;
  const baseDanger = foesAtBase >= 2 || (foesAtBase >= 1 && baseThreat);
  B = w._brain[team] = { tick: w.tick, focus, engaged, goDragon, baseDanger, crystal, dragon, dragonTTK, dragonWindow, advantage: mine.length - foes.length, pushLane, defendLane, defender: defender ? defender.id : 0, baseThreat, avgHp, tank: tankU ? tankU.id : 0, jungler, mine, foes, laneInfo, assign, pushPick };
  return B;
}
function estDps(u) {
  const b = HEROES[u.heroId].basic, base = b.hits ? b.hits.reduce((x, y) => x + y, 0) / b.hits.length : (b.dmg || 50);
  const it = u.istat ? 1 + (AI_PEAK.dmgType[u.heroId] === 'magic' ? u.istat.ap : u.istat.ad) : 1;
  return base / Math.max(0.3, b.cd || 0.6) * it * 1.5 * (u.heroId === 'shuangya' ? 1 + HEROES.shuangya.trait.monsterDmg : 1);
}
function power(list) { return list.reduce((s, u) => s + u.hp * (1 + 0.08 * ((u.istat && u.istat.ad) || 0) * 10), 0); }

function peakThink(ai, w, me, enNear, out) {
  const T = AI_PEAK, p = w.players[ai.slot], team = me.teamId, fwd = team === 0 ? 1 : -1, home = fountainOf(team, w);
  const hpf = me.hp / me.maxHp, B = brain(w, team), role = roleOf(me);
  const act = (slot, x, y) => out.acts.push({ slot, ax: x, ay: y, seq: ++ai.seq });
  const setMove = (x, y) => { const n = norm(x, y); out.mx = n.x; out.my = n.y; };
  const goTo = (pt, stopD = 30) => { if (dist(me, pt) > stopD) { const q = navPoint(w, ai, me, pt); setMove(q.x - me.x, q.y - me.y); } else { out.mx = 0; out.my = 0; } };
  const finish = () => { ai.input = { mx: out.mx, my: out.my, ax: out.ax, ay: out.ay, acts: [] }; return out; };
  const idx = w.players.filter(q => q.teamId === team).indexOf(p);
  ai.lane = B.assign[ai.slot] || ai.lane || (idx === 0 ? 'top' : 'bot');
  const pressured = Object.values(B.laneInfo).some(li => li.pressure > 0);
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
  const onDragon = B.goDragon && B.dragon && dist(me, B.dragon) < 1100 && hpf > T.dragon.noRecallHp;   // 打龙期间不乱回城（濒死除外）
  if (dHome > 1000 && safe && !me.cast && !onDragon && (hpf < T.recallHp || (p.gold >= need + T.recallGoldMargin && (hpf < 0.6 || p.gold >= need + 900) && !(B.goDragon && !pressured) && !(isDefender && myLaneP >= 2.5)))) { ai.st = 'rc'; act('rc', 0, 0); out.mx = 0; out.my = 0; return finish(); }
  if (hpf < T.recallHp && !safe && !onDragon) { ai.st = 'flee'; goTo(home); return finish(); }
  ai.st = 2;
  // 2) 局部战力：寡不敌众时撤退（可击杀目标除外）
  const killable = foes9.find(e => e.hp < basicDmgEst(me) * 4 && !underTower(e));
  if (foes9.length > allies.length && power(foes9) > power(allies) * T.outnumberRatio && !killable) { ai.st = 'out'; const tw = ownTower(); goTo(backPt(w, team, tw, 120)); return finish(); }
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
  if (role === 'support') {                       // 辅助：优先处理贴近我方核心的敌人
    const core = B.mine.find(a => a !== me && roleOf(a) === 'carry') || B.mine.find(a => a !== me && roleOf(a) === 'assassin');
    const diver = core && B.foes.find(e => dist(e, core) < T.peelRange && dist(e, me) < 650);
    if (diver) target = diver;
  }
  if (role === 'assassin' && target && roleOf(target) !== 'carry') {   // 打野 / 刺客：侧翼切后排
    const back = B.foes.find(e => e !== target && (roleOf(e) === 'carry' || roleOf(e) === 'support') && dist(e, target) < T.flankRange && dist(e, me) < 700 && !underTower(e));
    if (back && B.engaged) target = back;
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
  // 偷家预警：远离基地且身边无敌人 → 回城传送；否则直接赶回水晶
  if (B.baseDanger && B.crystal && dist(me, B.crystal) > T.baseDefense.r && hpf > 0.2) {
    ai.st = 'bdef';
    if (dist(me, home) > T.baseDefense.recallDist && !near(800).length && !me.cast) { act('rc', 0, 0); out.mx = 0; out.my = 0; return finish(); }
    if (!near(500).length) { goTo(B.crystal, 300); return finish(); }
  }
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
        if (!tanked && B.advantage < 2 && !(tw.tg && tw.tg !== me.id)) { goTo(backPt(w, team, tw, tw.cfg.range + 60), 40); return finish(); }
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
    const D = B.dragon, grouped = B.mine.filter(a => dist(a, D) < 800).length >= Math.min(T.dragon.group, B.mine.length);
    const contest = B.foes.find(e => dist(e, D) < T.dragon.contestR + 300);
    if (contest && (role === 'tank' || role === 'support' || role === 'bruiser') && dist(me, contest) < 900) { ai.st = 'dgBlock'; return fightWith(contest, false); }   // 前排卡位，输出收龙
    if (grouped || D.hp / D.maxHp < 0.35) { ai.st = 'dragon'; return fightWith(D, false); }
    const gp = backPt(w, team, D, 480); goTo({ x: gp.x, y: gp.y + ((idx % 3) - 1) * 90 }, 60); return finish();
  }
  ai.st = 6;
  if (ai.slot === B.jungler && !isDefender && hpf > T.jungle.minHp) { const r = jungleRoute(ai, w, me, B, out, { act, goTo, finish, fightWith, underTower, fwd }); if (r) return r; }
  if (role === 'support' && !isDefender) {        // 辅助贴身保核：跟随核心推进
    const core = B.mine.find(a => a !== me && roleOf(a) === 'carry' && !a.recall && dist(a, home) > 1200);
    if (core && (B.engaged || B.focus) && dist(core, me) > T.supportFollow && dist(core, me) < 2200) { ai.st = 'follow'; goTo(backPt(w, team, core, 120), 60); return finish(); }
  }
  // 6) 野区：打野位 / 线上无兵时清理己方野怪（被野怪攻击时反击）
  const mob = w.units.filter(u => u.kind === 'monster' && !u.dead && !u.patrol && (u.aggroId === me.id || prog(w, team, u) < 0)).sort((a, b) => dist(a, me) - dist(b, me))[0];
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
  const it = me.istat ? 1 + (AI_PEAK.dmgType[me.heroId] === 'magic' ? me.istat.ap : me.istat.ad) : 1;
  return base * it;
}

function laneThink(ai, w, me, en, out) {
  const rng = ai.rng, p = w.players[ai.slot];
  const team = me.teamId, fwd = team === 0 ? 1 : -1, five = w.match.mode === '5v5';
  const home = fountainOf(team, w);
  const hpf = me.hp / me.maxHp;
  const act = (slot, x, y) => out.acts.push({ slot, ax: x, ay: y, seq: ++ai.seq });
  const setMove = (x, y) => { const n = norm(x, y); out.mx = n.x; out.my = n.y; };
  const goTo = (pt, stopD = 30) => { const dd = dist(me, pt); if (dd > stopD) { const q = isLaneMode(w.match.mode) ? navPoint(w, ai, me, pt) : pt; setMove(q.x - me.x, q.y - me.y); } else { out.mx = 0; out.my = 0; } };
  const finish = () => { ai.input = { mx: out.mx, my: out.my, ax: out.ax, ay: out.ay, acts: [] }; return out; };
  // 分路：每队第 1 人上路，其余下路；8 分钟后抱团走兵多的一路
  const idx = w.players.filter(q => q.teamId === team).indexOf(p);
  if (!ai.lane) ai.lane = five ? (brain(w, team).assign[ai.slot] || 'mid') : idx === 0 ? 'top' : 'bot';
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
  if (!ai.peak && !five) ai.lane = w.match.roundTime > 480 ? 'bot' : ai.lane;
  if (!ai.peak && five && hpf > 0.4) {                          // 5v5 普通人机：打野位走野区路线；其余按分路职责
    const B = brain(w, team);
    if (B.jungler === ai.slot) { const r = jungleRoute(ai, w, me, B, out, { act, goTo, finish, fightWith: e => fight(ai, w, me, e, out), underTower, fwd }); if (r) return r; }
    else if (B.assign[ai.slot]) ai.lane = B.assign[ai.slot];
  }
  let front = null, fp = -Infinity;
  for (const u of w.units) if (u.kind === 'minion' && !u.dead && u.teamId === team && u.lane === ai.lane) { const pr = prog(w, team, u) + (u.wp >= 3 ? 2000 : 0); if (pr > fp) { fp = pr; front = u; } }
  let spot;
  if (front) { const b = backPt(w, team, front, 130); spot = { x: b.x, y: b.y + (ai.slot % 3 - 1) * 50 }; }
  else {
    const mine = w.units.filter(u => u.kind === 'tower' && !u.dead && u.teamId === team && u.lane === ai.lane).sort((a, b) => prog(w, team, b) - prog(w, team, a))[0];
    spot = mine ? backPt(w, team, mine, -120) : five ? backPt(w, team, home, -500) : { x: home.x + fwd * 400, y: 0 };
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
    if (tw.tg === me.id || !tanked) { const bb = backPt(w, team, { x: 0, y: 0 }, 200); setMove(me.x - tw.x + bb.x, me.y - tw.y + bb.y); }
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

/** 目标剩余硬控时间 */
export function ccLeft(u) {
  let m = 0;
  if (u && u.statuses) for (const st of u.statuses) if (st.type === 'stun' || st.type === 'knockup' || st.type === 'root' || st.type === 'pull' || st.type === 'knockback') m = Math.max(m, st.remaining);
  return m;
}
const pointK = (sk, d) => 0.25 + 0.75 * Math.max(0, Math.min(1, (Math.min(d, sk.range) - sk.minRange) / Math.max(1, sk.range - sk.minRange)));
/** 远程风筝：保持在 want 距离，侧向移动 */
function kite(ai, dir, d, want) {
  const radial = d > want + 40 ? 1 : d < want - 70 ? -1 : 0, tang = 0.5;
  return { mx: dir.x * radial - dir.y * ai.strafe * tang, my: dir.y * radial + dir.x * ai.strafe * tang };
}
/** 霜牙终结猎杀对野怪 / 龙王的预计伤害（抢龙斩杀线） */
export function finaleDmg(me, t) {
  const sk = HEROES.shuangya.skills[2], T = HEROES.shuangya.trait, ad = me.istat ? me.istat.ad : 0;
  return sk.dmg * (1 + T.monsterDmg + (me.hunt || 0) * T.huntDmg) * (1 + ad) * (1 - (t.armor || 0)) + sk.monsterTrue + t.maxHp * sk.monsterTruePct;
}
/** 霜牙：扑杀贴身（穿墙）/ 血月旋刃清怪 / 终结猎杀收割与抢龙 */
function thinkShuangya(ai, w, me, en, { dir, d, ax, ay, act, ready }) {
  const rng = ai.rng, lv = ai.lv;
  if (me.cast || me.dash || !me.flags.canCast) { if (d <= 125 && me.flags.canAttack && ready('basic')) act('basic', ax, ay); return; }
  const s3 = HEROES.shuangya.skills[2];
  const efrac = en.hp / en.maxHp;
  if (ready('s3') && d < s3.range + 60) {
    const fin = en.neutral ? en.hp <= finaleDmg(me, en) * AI_PEAK.dragon.stealHp && (en.boss || isBigMonster(en)) : (efrac < 0.4 || en.flags.stunned || en.flags.rooted);
    if (fin && (en.neutral || rng() < 0.5 + 0.5 * lv.aggression)) { const k = pointK(s3, d); act('s3', ax * k, ay * k); return; }
  }
  if (d < 230 && ready('s2') && (en.npc || rng() < 0.6 * lv.aggression + 0.2)) { act('s2', 0, 0); return; }
  if (d > 140 && d < 390 && ready('s1') && (en.npc ? !en.boss || d > 200 : rng() < 0.55 * lv.aggression)) { act('s1', ax, ay); return; }
  if (me.hp / me.maxHp < 0.22 && d < 220 && ready('s1') && !en.npc && rng() < 0.35) { act('s1', -dir.x, -dir.y); return; }
  if (d <= 125 && ready('basic')) act('basic', ax, ay);
}
/** 星律：最大射程拉扯，棱镜铺场 → 星轨禁锢 → 超新星连锁 */
function thinkXinglv(ai, w, me, en, { dir, d, ax, ay, act, ready }) {
  const rng = ai.rng, lv = ai.lv, H = HEROES.xinglv, [s1, s2, s3] = H.skills;
  const k = kite(ai, dir, d, H.basic.range - 90);
  if (!(me.flags.canCast || me.flags.canAttack) || en.flags.untargetable || me.cast || me.dash) return k;
  const enCC = en.flags.stunned || en.flags.rooted || en.flags.airborne || en.flags.slowPct > 0.2;
  const prisms = (w.zones || []).filter(z => z.k === 'prism' && z.owner === me.id).length;
  if (ready('s3') && d < s3.range && (enCC || prisms >= 1 && rng() < 0.6 || rng() < 0.25 * lv.aggression)) { const q = pointK(s3, d); act('s3', ax * q, ay * q); return k; }
  if (ready('s2') && d < s2.range && (prisms > 0 || enCC || rng() < 0.4 * lv.aggression)) { const q = pointK(s2, d); act('s2', ax * q, ay * q); return k; }
  if (ready('s1') && d < s1.range + 120) { const q = pointK(s1, Math.max(s1.minRange, d - 60)); act('s1', ax * q, ay * q); return k; }
  if (d < H.basic.range - 20 && ready('basic')) act('basic', ax, ay);
  return k;
}
/** 灵汐：护盾波覆盖队友 / 链接保排 / 圣域团战 */
function thinkLingxi(ai, w, me, en, { dir, d, ax, ay, act, ready }) {
  const rng = ai.rng, lv = ai.lv, H = HEROES.lingxi, [s1, s2, s3] = H.skills;
  const k = kite(ai, dir, d, H.basic.range - 110);
  if (!(me.flags.canCast || me.flags.canAttack) || en.flags.untargetable || me.cast || me.dash) return k;
  const mates = w.units.filter(u => !u.npc && !u.dead && u.teamId === me.teamId);
  const hurt = mates.filter(u => u.hp / u.maxHp < 0.55 && Math.hypot(u.x - me.x, u.y - me.y) < s3.range + 100);
  if (ready('s3') && (hurt.length >= 2 || (hurt.length && d < 500) || (d < 420 && rng() < 0.2 * lv.aggression))) {
    const c = hurt.length ? hurt[0] : en, dd = Math.hypot(c.x - me.x, c.y - me.y), n = dd > 1 ? { x: (c.x - me.x) / dd, y: (c.y - me.y) / dd } : dir;
    const q = Math.max(0.25, Math.min(1, dd / s3.range)); act('s3', n.x * q, n.y * q); return k;
  }
  if (ready('s2') && d < 650 && !me.link) { act('s2', 0, 0); return k; }
  if (ready('s1') && d < s1.range) { act('s1', ax, ay); return k; }
  if (d < H.basic.range - 20 && ready('basic')) act('basic', ax, ay);
  return k;
}

/** 打野路线：红 / 蓝 BUFF → 小怪 → 河蟹 → 观察压线 / 残血抓边；返回 out 表示已决策 */
function jungleRoute(ai, w, me, B, out, { act, goTo, finish, fightWith, underTower, fwd }) {
  const J = AI_PEAK.jungle, team = me.teamId;
  // 正在打的野怪优先打完
  let best = null, bs = Infinity;
  for (const u of w.units) {
    if (u.kind !== 'monster' || u.dead || u.returning) continue;
    const c = campsOf(w)[u.camp]; if (!c || (c.side !== team && c.side !== 2)) continue;
    if (B.foes.some(e => dist(e, u) < J.enemyNear) && B.mine.filter(a => dist(a, u) < J.enemyNear).length < 2) continue;
    const big = u.mt === 'red' || u.mt === 'blue';
    const sc = dist(me, u) - (u.aggroId === me.id ? 2000 : 0) - (big ? J.buffBias : 0) + (u.patrol ? J.crabBias : 0) - (isBigMonster(u) ? 120 : 0);
    if (sc < bs) { bs = sc; best = u; }
  }
  if (best) {
    ai.st = 'jg:' + best.mt;
    const d = dist(me, best) - best.radius, n = norm(best.x - me.x, best.y - me.y);
    if (d > basicReach(me)) goTo(best, 10); else { out.mx = 0; out.my = 0; }
    out.ax = n.x; out.ay = n.y;
    if (d < 330 && !me.cast && me.flags.canCast && (best.hp > 350 || isBigMonster(best))) { fight(ai, w, me, best, out); return finish(); }
    if (d <= basicReach(me) + 10 && me.cds.basic <= 0 && !me.cast && me.flags.canAttack) act('basic', n.x, n.y);
    return finish();
  }
  // 抓边：残血 / 压线过深的敌人
  const prey = B.foes.filter(e => !e.flags.untargetable && dist(e, me) < J.gankRange && !underTower(e) && (e.hp / e.maxHp < J.gankHp || prog(w, team, e) > 300))
    .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
  if (prey) { ai.st = 'gank'; if (dist(prey, me) < 560) return fightWith(prey, false); goTo(prey, 100); return finish(); }
  // 观察：去压力更大 / 兵线更靠前的一路的河道口
  const hot = Object.keys(B.laneInfo).sort((a, b) => B.laneInfo[b].pressure - B.laneInfo[a].pressure)[0];
  const L = B.laneInfo[hot].pressure ? hot : (B.pushPick || hot);
  // 野区清空：回到压力更大的一路帮线（交还给通用线上逻辑）
  ai.st = 'jgLane'; ai.lane = L;
  return null;
}

/** 联机 / 本地补位 AI 的英雄：5v5 按分路职责（上单 / 打野 / 中单 / 射手 / 辅助），其余模式轮换 */

/** v1.13 时砂 / 折纸 / 傀匠：普通与巅峰共用（不额外强化反应 / 瞄准 / 躲技能） */
function thinkHero4(ai, w, me, en, { dir, d, ax, ay, act, ready }) {
  const rng = ai.rng, lv = ai.lv, h = me.heroId, H = HEROES[h], [s1, s2, s3] = H.skills;
  const ranged = h !== 'kuijiang';
  const k = kite(ai, dir, d, H.basic.range - (ranged ? 90 : 60));
  if (!(me.flags.canCast || me.flags.canAttack) || en.flags.untargetable || me.cast || me.dash) return k;
  const hp = me.hp / me.maxHp, enCC = en.flags.stunned || en.flags.rooted || en.flags.airborne || en.flags.slowPct > 0.2;
  const zones = w.zones || [];
  const near = zones.filter(z => !z.gone);
  if (h === 'shisha') {
    const e = me.hist && me.hist.length ? me.hist[0] : null;
    const echoFar = e ? Math.hypot(e.x - en.x, e.y - en.y) > d + 60 : false;
    if (ready('s2') && hp < 0.6 && d < 520 && (hp < 0.35 || echoFar || d < 220)) { act('s2', 0, 0); return k; }
    if (ready('s3') && d < s3.range) { const q = pointK(s3, d); act('s3', ax * q, ay * q); return k; }
    if (ready('s1') && d < s1.range - 40) { act('s1', ax, ay); return k; }
  } else if (h === 'zhezhi') {
    const screen = near.find(z => z.k === 'screen' && z.owner === me.id);
    if (ready('s3') && d < s3.range * 0.8) { act('s3', ax, ay); return k; }
    if (ready('s1') && !screen && d < s1.range + 200 && d > 160) { const q = pointK(s1, Math.min(d * 0.5, 240)); act('s1', ax * q, ay * q); return k; }
    if (ready('s2') && ((d < 230 && hp < 0.6) || (d > 380 && d < 640 && rng() < 0.5 * lv.aggression))) { if (d < 230) act('s2', -dir.x, -dir.y); else act('s2', ax, ay); return k; }
  } else {
    const pup = near.find(z => z.k === 'puppet' && z.owner === me.id);
    const foesNear = (x, y, r) => w.units.filter(u => !u.dead && !u.structure && u.teamId !== me.teamId && !u.flags.untargetable && Math.hypot(u.x - x, u.y - y) < r).length;
    if (ready('s3') && pup && foesNear(pup.x, pup.y, s3.radius) >= 1 && Math.hypot(pup.x - me.x, pup.y - me.y) < 900) { act('s3', 0, 0); return k; }
    if (ready('s3') && !pup && d < s3.range && foesNear(en.x, en.y, s3.radius) >= 1) { const q = pointK(s3, d); act('s3', ax * q, ay * q); return k; }
    if (ready('s1') && d < s1.range && (!pup || Math.hypot(pup.x - en.x, pup.y - en.y) > 260)) { const q = pointK(s1, Math.min(s1.range, d + 120)); act('s1', ax * q, ay * q); return k; }
    if (ready('s2') && pup && Math.hypot(pup.x - me.x, pup.y - me.y) < 900 && (enCC || d < 520)) { act('s2', 0, 0); return k; }
    if (ready('s2') && !pup && (hp < 0.55 || d < 300)) { act('s2', 0, 0); return k; }
  }
  if (d < H.basic.range - 10 && ready('basic')) act('basic', ax, ay);
  return k;
}

/** v1.14 律动 / 墨蛛 / 两仪：普通与巅峰共用（不额外强化反应 / 瞄准 / 躲技能） */
function thinkHero5(ai, w, me, en, { dir, d, ax, ay, act, ready }) {
  const rng = ai.rng, lv = ai.lv, h = me.heroId, H = HEROES[h], [s1, s2, s3] = H.skills;
  const want = h === 'liangyi' && (me.form || 0) === 1 ? 340 : 165;
  const k = kite(ai, dir, d, want);
  if (!(me.flags.canCast || me.flags.canAttack) || en.flags.untargetable || me.cast || me.dash) return k;
  if (h === 'lvdong') {
    if (ready('s3') && d < s3.radius - 10) { act('s3', 0, 0); return k; }
    if (ready('s1') && d > 130 && d < s1.dist + 50) { act('s1', ax, ay); return k; }
    if (ready('s2') && d < s2.radius + 10) { act('s2', 0, 0); return k; }
    if (d < H.basic.range && ready('basic')) act('basic', ax, ay);
    return k;
  }
  if (h === 'mozhu') {
    if (me.webAnchor && w.time <= me.webAnchor.recastUntil && !me.dash && Math.hypot(en.x - me.webAnchor.x, en.y - me.webAnchor.y) < 300) { act('s1', ax, ay); return k; }
    const nodes = (w.zones || []).filter(z => z.k === 'wnode' && z.owner === me.id && !z.gone);
    if (ready('s3') && d < s3.range && (nodes.length >= 2 || d < s3.radius)) { const q = pointK(s3, d); act('s3', ax * q, ay * q); return k; }
    if (ready('s2') && d < s2.range && nodes.length < 3) {
      const a = Math.atan2(ay, ax) + (nodes.length - 1) * 0.45, q = pointK(s2, Math.min(s2.range, d + 40));
      act('s2', Math.cos(a) * q, Math.sin(a) * q); return k;
    }
    if (ready('s1') && !me.webAnchor && d > 200 && d < s1.range - 40) { act('s1', ax, ay); return k; }
    if (d < H.basic.range && ready('basic')) act('basic', ax, ay);
    return k;
  }
  // 两仪：根据印记与距离 2 秒切换形态触发湮灭
  const yin = (me.form || 0) === 1, myMark = yin ? 'yinMark' : 'yangMark';
  const hasMyMark = en.statuses && en.statuses.some(s => s.key === myMark && s.src === me.id);
  if (ready('s3') && d < 460 && (hasMyMark || (yin && d < 190 && rng() < 0.35 * lv.aggression))) { act('s3', 0, 0); return k; }
  if (!yin) {
    if (ready('s2') && d < s2.range) { const q = pointK(s2, d); act('s2', ax * q, ay * q); return k; }
    if (ready('s1') && d < s1.range) { act('s1', ax, ay); return k; }
    if (d < H.basic.range && ready('basic')) act('basic', ax, ay);
  } else {
    if (ready('s1') && d < s1.yinRange - 30) { act('s1', ax, ay); return k; }
    if (ready('s2') && d < s2.yinDist + 40) { act('s2', ax, ay); return k; }
    if (d < H.basic.yinRange - 10 && ready('basic')) act('basic', ax, ay);
  }
  return k;
}

const ROLE5 = [['panyue', 'shuangya', 'xinglv', 'shengshe', 'lingxi'], ['duanfeng', 'yesuo', 'shisha', 'zhezhi', 'kuijiang']];
export function fillHeroFor(mode, slot, list = HERO_LIST) {
  if (mode === '5v5') { const id = ROLE5[slot < 5 ? 0 : 1][slot % 5]; if (HEROES[id]) return id; }
  return list[slot % list.length].id;
}

/** Boss 模式 AI 补位选英雄：优先挑选本阵营专属角色，其余从 14 常规英雄中不重复补齐 */
export function bossFillHero(isBossRole, used = new Set(), seed = 0) {
  const pref = isBossRole ? BOSS_ONLY_HEROES : CLEANER_ONLY_HEROES;
  const pool = [...pref, ...HERO_LIST];
  for (let i = 0; i < pool.length; i++) {
    const h = pool[(i + (seed % pref.length)) % pool.length];
    if (!used.has(h.id)) { used.add(h.id); return h.id; }
  }
  return pool[0].id;
}

/** Boss 模式 AI（普通 + 巅峰）：侦察期切机巡逻、破译台分流、稳定核心攻防、四角护盾锚点、轨道炮台、拾取一次性技能、战术小技能、专属 6 英雄施法 */
function bossThink(ai, w, me, enNear, out) {
  const b = w.boss;
  if (!b) return out;
  const act = (slot, x = 1, y = 0) => out.acts.push({ slot, ax: x, ay: y, seq: ++ai.seq });
  const setMove = (x, y) => { const n = norm(x, y); out.mx = n.x; out.my = n.y; };
  const moveTo = (tx, ty, mover = me) => {
    const pt = (w.map && w.map.rectWalls && w.map.rectWalls.length) ? navPoint(w, ai, mover, { x: tx, y: ty }) : { x: tx, y: ty };
    setMove(pt.x - mover.x, pt.y - mover.y);
  };
  const finish = () => { ai.input = { mx: out.mx, my: out.my, ax: out.ax, ay: out.ay, acts: [] }; return out; };

  if (me.isBossHero && b.reconActive) {
    if (ai.rng() < 0.08) switchReconDrone(w, 'next');
    const cur = b.drones.find(d => d.id === b.activeDrone);
    const du = cur && cur.uid ? w.units.find(u => u.id === cur.uid && !u.dead) : null;
    if (du) {
      const target = w.units.find(u => u.teamId === 1 && !u.npc && !u.dead && !u.inSafe);
      if (target) moveTo(target.x, target.y, du);
      else setMove(Math.cos(w.time * 0.7 + ai.slot), Math.sin(w.time * 0.7 + ai.slot));
    }
    return finish();
  }

  if (me.isBossHero) {
    let target = (me.tauntBy && w.time <= me.tauntUntil) ? w.units.find(u => u.id === me.tauntBy && !u.dead && !u.inSafe) : null;
    const coreU = b.core.uid ? w.units.find(u => u.id === b.core.uid && !u.dead && !u.invuln) : null;
    if (!target && coreU) target = coreU;
    if (!target) target = w.units.filter(u => u.teamId === 1 && !u.npc && !u.dead && !u.inSafe && !u.hid).sort((a, c) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(c.x - me.x, c.y - me.y))[0] || null;
    if (!target && ai.peak) {
      const sh = b.shrines.find(s => s.active);
      if (sh) { moveTo(sh.x, sh.y); return finish(); }
    }
    if (!target) { moveTo(0, 0); return finish(); }
    const d = Math.hypot(target.x - me.x, target.y - me.y);
    const dir = norm(target.x - me.x, target.y - me.y);
    out.ax = dir.x; out.ay = dir.y;
    if (d > 220) moveTo(target.x, target.y);
    else setMove(dir.x * 0.25 - dir.y * ai.strafe * 0.5, dir.y * 0.25 + dir.x * ai.strafe * 0.5);
    if ((me.cds.tac || 0) <= 0 && (me.hp / me.maxHp < 0.78 || d < 320)) act('tac', dir.x, dir.y);
    const canS = s => { const ch = me.bossCharges && me.bossCharges[s]; return ch ? (ch.cur > 0 && me.cds[s] <= 0) : me.cds[s] <= 0; };
    if (canS('s3') && d < 620) act('s3', dir.x * Math.min(d, 480), dir.y * Math.min(d, 480));
    else if (canS('s2') && d < 520) act('s2', dir.x * Math.min(d, 420), dir.y * Math.min(d, 420));
    else if (canS('s1') && d < 620) act('s1', dir.x * Math.min(d, 480), dir.y * Math.min(d, 480));
    else if (me.cds.basic <= 0 && d < 560) act('basic', dir.x, dir.y);
    else if (b.isLab && me.cds.basic <= 0) {
      const nw = w.units.find(u => u.kind === 'wall' && !u.dead && Math.hypot(u.x - me.x, u.y - me.y) < 230);
      if (nw) { const wd = norm(nw.x - me.x, nw.y - me.y); act('basic', wd.x, wd.y); }
    }
    return finish();
  }

  if (ai.peak) {
    for (const z of w.zones) {
      if ((z.kind === 'collapseStrike' || z.kind === 'doomLeap' || z.kind === 'soulDrain') && z.team === 0) {
        if (Math.hypot(me.x - z.x, me.y - z.y) < z.r + me.radius + 30) {
          const away = norm(me.x - z.x, me.y - z.y);
          setMove(away.x || 1, away.y);
          return finish();
        }
      }
    }
  }
  if (me.hp / me.maxHp < 0.28 && !me.inSafe) {
    const sc = b.sanctuary || { x: -1640, y: 1640 }; moveTo(sc.x, sc.y);
    if ((me.cds.tac || 0) <= 0 && me.tacId === 'field_medic') act('tac', 1, 0);
    return finish();
  }
  if (me.inSafe && me.hp / me.maxHp < 0.85) { out.mx = 0; out.my = 0; return finish(); }

  const nearPu = b.powerups.find(pu => Math.hypot(pu.x - me.x, pu.y - me.y) < 420);
  if (nearPu) { moveTo(nearPu.x, nearPu.y); return finish(); }

  if (b.core.unlocked && w.time >= b.core.shieldUntil && w.time >= b.core.relockUntil && ai.slot % 2 === 1) {
    const py = b.pylons.find(p => w.time >= p.cdUntil && w.time >= b.pylonGlobalLockUntil);
    if (py) { moveTo(py.x, py.y); return finish(); }
  }

  if (b.ciphersDone < 6 && (ai.slot === 1 || (b.tier.slayers >= 4 && ai.slot === 3))) {
    const ci = b.ciphers.filter(c => !c.done && !c.locked).sort((a, c) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(c.x - me.x, c.y - me.y))[0];
    if (ci) {
      const dc = Math.hypot(ci.x - me.x, ci.y - me.y);
      if (dc > 90) moveTo(ci.x, ci.y);
      else { out.mx = 0; out.my = 0; }
      const nearFoe = w.units.find(u => u.teamId === 0 && !u.dead && !u.reconHidden && Math.hypot(u.x - me.x, u.y - me.y) < 520);
      if (nearFoe) {
        const dir = norm(nearFoe.x - me.x, nearFoe.y - me.y);
        out.ax = dir.x; out.ay = dir.y;
        if (me.cds.basic <= 0) act('basic', dir.x, dir.y);
        if (me.cds.s1 <= 0) act('s1', dir.x, dir.y);
      }
      return finish();
    }
  }

  const bossU = w.units.find(u => u.isBossHero && !u.dead && !u.reconHidden);
  const target = bossU || w.units.find(u => u.teamId === 0 && !u.dead && !u.reconHidden) || null;
  if (!target) {
    const ci = b.ciphers.find(c => !c.done && !c.locked);
    if (ci) moveTo(ci.x, ci.y);
    return finish();
  }
  const d = Math.hypot(target.x - me.x, target.y - me.y);
  const dir = norm(target.x - me.x, target.y - me.y);
  out.ax = dir.x; out.ay = dir.y;
  const prefDist = (me.heroId === 'liehe' || me.heroId === 'shenglv' || me.heroId === 'shengshe' || me.heroId === 'xinglv') ? 430 : 180;
  if (d > prefDist + 60) moveTo(target.x, target.y);
  else if (d < prefDist - 80) setMove(-dir.x, -dir.y);
  else setMove(-dir.y * ai.strafe * 0.6, dir.x * ai.strafe * 0.6);

  if ((me.cds.tac || 0) <= 0 && d < 580) act('tac', dir.x, dir.y);
  if (me.cds.s3 <= 0 && d < 660) act('s3', dir.x, dir.y);
  else if (me.cds.s1 <= 0 && d < 620) act('s1', dir.x, dir.y);
  else if (me.cds.s2 <= 0 && d < 520) act('s2', dir.x, dir.y);
  else if (me.cds.basic <= 0 && d < 620) act('basic', dir.x, dir.y);
  return finish();
}
