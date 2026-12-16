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

export const AI_LEVELS = {
  easy:   { id: 'easy',   name: '入门', reaction: 0.45, aimErr: 0.30, blockChance: 0.25, dodgeChance: 0.20, aggression: 0.55 },
  normal: { id: 'normal', name: '标准', reaction: 0.22, aimErr: 0.14, blockChance: 0.55, dodgeChance: 0.50, aggression: 0.75 },
  hard:   { id: 'hard',   name: '进阶', reaction: 0.10, aimErr: 0.05, blockChance: 0.85, dodgeChance: 0.80, aggression: 0.95 },
};

export function createAI(levelId, slot, seed = 1, opts = {}) {
  return { lv: AI_LEVELS[levelId] || AI_LEVELS.normal, slot, rng: mulberry32(seed), timer: 0, seq: 100000, heroId: opts.heroId || null, heroPicked: false, chargeT: 0,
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
  if (m.mode === '3v3' && (m.phase === 'round' || m.phase === 'countdown')) autoShop(ai, w);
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
  if (m.mode === '3v3') return laneThink(ai, w, me, en, out);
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
  const nb = nextBuy(p), need = nb ? priceFor(p.items, nb).cost : Infinity;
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
  ai.lane = w.match.roundTime > 480 ? (ai.slot % 2 ? 'bot' : 'bot') : ai.lane;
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
  let target = null, killable = null, lowest = null;
  for (const u of w.units) {
    if (u.dead || u.teamId === team || !u.npc || u.flags.untargetable) continue;
    const dd = dist(me, u) - u.radius;
    if (dd > reach + 260) continue;
    if (u.kind === 'minion') {
      if (u.hp <= dmg * 1.05 && (!killable || u.hp < killable.hp)) killable = u;
      if (!lowest || u.hp < lowest.hp) lowest = u;
    } else if (!target && u.tg && u.tg !== me.id && w.units.some(o => o.id === u.tg && o.npc)) target = u;
  }
  const pick = killable || target || (me.cds.basic <= 0 && rng() < 0.55 ? lowest : null);   // 有小兵抗塔时优先拆塔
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
