// AI 对手（1v1 训练）：按反应间隔做决策，保持在安全区内、追击/拉扯/格挡
import { DT, mulberry32, norm } from './core.js';
import { HEROES, HERO_LIST } from '../config/heroes/index.js';
import { setPrep, pickAugment } from './matchFlow.js';
import { SPELL_LIST } from '../config/spells.js';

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
  const me = w.units.find(u => u.playerSlot === ai.slot);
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
  for (const u of w.units) if (!u.dead && u.teamId !== me.teamId) { const d = Math.hypot(u.x - me.x, u.y - me.y); if (d < bd) { bd = d; en = u; } }
  if (!en) { out.mx = 0; out.my = 0; ai.input = out; return out; }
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
  const tt = me.heroId === 'tuntian', ss = me.heroId === 'shengshe';
  if (ss && myR <= zr - 70) { const k = thinkShengshe(ai, w, me, en, { dir, d, ax, ay, act, ready }); mx = k.mx; my = k.my; }
  if (tt) { thinkTuntian(ai, w, me, en, { dir, d, ax, ay, act, ready }); if (me.devouredTargetId) { mx = dir.x * 0.3; my = dir.y * 0.3; } }
  const ec = en.cast;
  const threat = ec && (ec.phase === 'windup' || ec.phase === 'active') && ec.kind !== 'counterStance' &&
    d < (ec.slot === 's3' ? (en.heroId === 'shengshe' ? 1150 : 560) : ec.slot === 's1' ? 400 : en.heroId === 'shengshe' ? 700 : 175);
  const enInStance = ec && ec.kind === 'counterStance';
  if (tt || ss) { /* 吞天之兽 / 神圣射手技能已在各自的 think 中决策 */ }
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

/** 神圣射手 AI：保持距离风筝、受威胁开盾、被近身时向外跃迁、对手被控或对齐时放光束；返回移动向量 */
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
