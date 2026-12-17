// v1.11 新英雄：噬影猎手「霜牙」/ 棱镜星法师「星律」/ 潮音织梦师「灵汐」——技能、被动、弹道与区域逻辑
import { DT, emit, norm, segPointDist, enemiesOf, getUnit, clamp } from './core.js';
import { applyStatus, addShield, removeStatusKey, recompute } from './statusSystem.js';
import { resolveStatic, inBounds, sweepMove } from './physics.js';
import { HEROES } from '../config/heroes/index.js';
import { JUNGLE } from '../config/jungle.js';

export const HERO3_KINDS = new Set(['pounce', 'bloodMoon', 'huntFinale', 'prism', 'starLock', 'supernova', 'tideWave', 'harmonyLink', 'tideSanctum']);
export const BASIC3 = new Set(['starBolt', 'tideOrb']);
export const PROJ3 = new Set(['star', 'orb', 'tide']);
export const ZONE3 = new Set(['moon', 'prism', 'lock', 'nova', 'sanctum', 'crab']);
export const HERO3_IDS = new Set(['shuangya', 'xinglv', 'lingxi']);
const SK = (h, slot) => HEROES[h].skills.find(s => s.slot === slot);
const PAS = (h, id) => HEROES[h].passives.find(p => p.id === id);
const TRAIT = () => HEROES.shuangya.trait;
const r2 = v => Math.round(v * 100) / 100;
const R = v => Math.round(v);
const d2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const foes = (w, u) => enemiesOf(w, u).filter(e => !e.dead && !e.flags.untargetable && !e.structure);
const allyHeroes = (w, team) => w.units.filter(o => !o.dead && !o.npc && o.teamId === team);
const hit = (w, src, t, a, type, slot, extra) => w.fx.dealDamage(w, src, t, a, type, { kind: slot === 'basic' ? 'basic' : 'skill', slot, ...extra });
const isBig = t => !!t && (!!t.boss || JUNGLE.bigTypes.includes(t.mt) || t.mt === 'beetle' || t.mt === 'frog');
function safeSpot(map, x, y, r) {
  if (!inBounds(map, x, y, r)) return false;
  return !resolveStatic(map, { x, y, radius: r });
}
function zone(w, z) { z.id = w.nextId++; z.t = 0; z.pt = 0; w.zones.push(z); return z; }

// ---------------- 治疗 / 护盾（灵汐「潮汐庇护」放大） ----------------
const supAmp = src => (src && src.passiveId === 'tideShelter' ? 1 + PAS('lingxi', 'tideShelter').healAmp : 1);
export function heal(w, src, t, amt) {
  if (!t || t.dead || !(amt > 0)) return 0;
  const before = t.hp;
  t.hp = Math.min(t.maxHp, t.hp + amt * supAmp(src));
  const a = t.hp - before;
  if (a >= 1) emit(w, { e: 'heal', u: t.id, a: R(a) });
  return a;
}
function shieldOf(w, src, t, amt, dur, key) { if (t && !t.dead) addShield(w, t, amt * supAmp(src), dur, key); }

// ---------------- 施法入口（tryStart 内调用；冷却已由调用方算好） ----------------
export function startHero3(w, u, slot, sk, dir, rawX, rawY, cd) {
  const k = sk.kind;
  if (k === 'pounce' && !u.flags.canDash) return false;
  let dist = 0;
  if (sk.aim === 'point') {
    const m = Math.hypot(rawX || 0, rawY || 0);
    if (m > 1e-3) dist = sk.minRange + (sk.range - sk.minRange) * clamp((m - 0.25) / 0.75, 0, 1);
    else {
      let best = null, bd = sk.range + 80;
      for (const e of foes(w, u)) { if (e.npc && !e.neutral) continue; const d = d2(e, u) + (e.npc ? 400 : 0); if (d < bd) { bd = d; best = e; } }
      dist = best ? clamp(d2(best, u), sk.minRange, sk.range) : (k === 'tideSanctum' ? 0 : sk.range * 0.7);
    }
  }
  u.cds[slot] = w.debug.infiniteCd ? 0 : cd; u.cdMax[slot] = cd;
  const moveMult = k === 'pounce' ? 0 : (k === 'bloodMoon' || k === 'harmonyLink') ? 1 : 0.35;
  u.cast = { slot, kind: k, phase: 'windup', t: 0, windup: sk.windup || 0, ax: dir.x, ay: dir.y, dist, moveMult, hit: [], refunded: false, countered: false };
  emit(w, { e: 'cast', u: u.id, slot, ax: r2(dir.x), ay: r2(dir.y), d: R(dist) });
  onSkillCast3(w, u, slot);
  return true;
}

/** 前摇 / 后摇推进（updateCasts default 分支）；返回 true 表示已处理 */
export function updateCast3(w, u, c, sk) {
  if (!HERO3_KINDS.has(c.kind)) return false;
  if (c.phase === 'windup' && c.t >= c.windup - 1e-9) {
    c.phase = 'recovery';
    switch (c.kind) {
      case 'pounce':
        c.phase = 'active';
        u.dash = { kind: 's1', dirX: c.ax, dirY: c.ay, speed: sk.speed, remaining: sk.dist, sweep: true, cast: c, ghost: true, pounce: true, x0: u.x, y0: u.y };
        emit(w, { e: 'pounce', u: u.id, x: R(u.x), y: R(u.y), ax: r2(c.ax), ay: r2(c.ay) });
        return true;
      case 'bloodMoon': castMoon(w, u, sk); break;
      case 'huntFinale': castFinale(w, u, c, sk); break;
      case 'prism': castPrism(w, u, c, sk); break;
      case 'starLock': { const x = u.x + c.ax * c.dist, y = u.y + c.ay * c.dist; zone(w, { k: 'lock', team: u.teamId, owner: u.id, x, y, r: sk.radius, dur: sk.warn }); emit(w, { e: 'starLock', u: u.id, x: R(x), y: R(y) }); break; }
      case 'supernova': { const x = u.x + c.ax * c.dist, y = u.y + c.ay * c.dist; zone(w, { k: 'nova', team: u.teamId, owner: u.id, x, y, r: sk.radius, dur: sk.delay }); emit(w, { e: 'novaCast', u: u.id, x: R(x), y: R(y) }); break; }
      case 'tideWave': castTide(w, u, c, sk); break;
      case 'harmonyLink': castLink(w, u, sk); break;
      case 'tideSanctum': { const x = u.x + c.ax * c.dist, y = u.y + c.ay * c.dist; zone(w, { k: 'sanctum', team: u.teamId, owner: u.id, x, y, r: sk.radius, dur: sk.dur }); emit(w, { e: 'sanctum', u: u.id, x: R(x), y: R(y) }); break; }
    }
  } else if (c.phase === 'active') { if (!u.dash) u.cast = null; }
  else if (c.phase === 'recovery' && c.t >= c.windup + (sk.recovery || 0.1) - 1e-9) u.cast = null;
  return true;
}

/** 施放技能时的被动 / 链接回音 */
function onSkillCast3(w, u, slot) {
  if (u.passiveId === 'starShield') { const p = PAS('xinglv', 'starShield'); addShield(w, u, p.shield + u.maxHp * p.shieldPct, p.dur, 'starShield'); }
  if (u.passiveId === 'surgeResonance') {
    const p = PAS('lingxi', 'surgeResonance');
    applyStatus(w, u, { type: 'haste', key: 'surgeH', pct: p.ms, dur: p.msDur, src: u.id, quiet: true });
    u.surgeUntil = w.time + p.window;
  }
  if (u.heroId === 'lingxi' && slot !== 's2' && u.link && w.time <= u.link.until) echo(w, u);
}

// ======================= 霜牙 =======================
function prey(w, u, t) {
  if (t.dead || t.structure) return;
  applyStatus(w, t, { type: 'preyMark', key: 'preyMark', dur: SK('shuangya', 's1').markDur, src: u.id, quiet: true });
}
function frost(w, u, t) {
  if (u.passiveId !== 'deepFrost' || t.dead || t.structure) return;
  const p = PAS('shuangya', 'deepFrost');
  applyStatus(w, t, { type: 'slow', key: 'slow_frost', pct: p.slowPct, dur: p.slowDur, src: u.id, quiet: true });
}
/** 掠影扑杀：穿墙突进的路径判定（dashSweep 分流） */
export function pounceSweep(w, u, x0, y0, x1, y1, d) {
  const c = d.cast; if (!c) return;
  const sk = SK('shuangya', 's1');
  for (const t of foes(w, u)) {
    if (c.hit.includes(t.id)) continue;
    if (segPointDist(t.x, t.y, x0, y0, x1, y1) > sk.width / 2 + t.radius) continue;
    c.hit.push(t.id);
    hit(w, u, t, sk.dmg, 'phys', 's1');
    if (!t.dead) { prey(w, u, t); frost(w, u, t); }
    if (!c.refunded && (!t.npc || isBig(t))) {
      c.refunded = true;
      u.cds.s1 = Math.max(0, u.cds.s1 - (u.cdMax.s1 || sk.cd) * sk.refund);
      emit(w, { e: 'refund', u: u.id, slot: 's1' });
    }
  }
}
/** 突进结束：确保不卡在岩壁 / 石柱中（优先穿过去，其次沿来路回退） */
export function pounceLand(w, u, d) {
  if (safeSpot(w.map, u.x, u.y, u.radius)) return;
  const n = norm(d.dirX, d.dirY);
  for (let s = 6; s <= 640; s += 6) {
    if (s <= 150) { const x = u.x + n.x * s, y = u.y + n.y * s; if (safeSpot(w.map, x, y, u.radius)) { u.x = x; u.y = y; return; } }
    const x = u.x - n.x * s, y = u.y - n.y * s;
    if (safeSpot(w.map, x, y, u.radius)) { u.x = x; u.y = y; return; }
  }
  resolveStatic(w.map, u);
}
function castMoon(w, u, sk) {
  zone(w, { k: 'moon', team: u.teamId, owner: u.id, x: u.x, y: u.y, r: sk.r2, dur: sk.dur, marked: [] });
  addShield(w, u, sk.shield + u.maxHp * sk.shieldPct, sk.dur, 'bloodMoon');
  emit(w, { e: 'bloodMoon', u: u.id });
}
function castFinale(w, u, c, sk) {
  const x = u.x + c.ax * c.dist, y = u.y + c.ay * c.dist;
  const ids = [];
  for (const t of foes(w, u)) {
    if (Math.hypot(t.x - x, t.y - y) > sk.radius + t.radius) continue;
    ids.push(t.id);
    const miss = 1 - t.hp / t.maxHp;
    hit(w, u, t, sk.dmg * (1 + sk.missingAmp * miss), 'phys', 's3', { exec: miss > 0.5 });
    if (t.neutral && !t.dead) hit(w, u, t, sk.monsterTrue + t.maxHp * sk.monsterTruePct, 'true', 's3', { exec: true });
    if (!t.dead) { prey(w, u, t); frost(w, u, t); }
  }
  emit(w, { e: 'finale', u: u.id, x: R(x), y: R(y), r: sk.radius, a: r2(Math.atan2(c.ay, c.ax)), ids });
}
/** 普攻命中（近战）：猎物标记 / 深寒 / 噬血 —— 返回额外伤害 */
export function basicBonus3(w, u, t) {
  if (u.heroId !== 'shuangya') return 0;
  const b = HEROES.shuangya.basic;
  let extra = 0;
  if (u.passiveId === 'deepFrost' && t.flags && t.flags.slowPct > 0) extra += b.hits[0] * PAS('shuangya', 'deepFrost').basicAmp;
  const m = t.statuses && t.statuses.find(s => s.key === 'preyMark' && s.src === u.id);
  if (m) {
    removeStatusKey(w, t, 'preyMark');
    extra += b.preyBonus;
    u.cds.s1 = Math.max(0, u.cds.s1 - b.preyCdr);
    emit(w, { e: 'preyHit', u: u.id, t: t.id, x: R(t.x), y: R(t.y) });
  }
  return extra;
}
export function basicAfter3(w, u, t, dealt) {
  if (u.passiveId !== 'bloodClaw' || !(dealt > 0)) return;
  const p = PAS('shuangya', 'bloodClaw');
  const before = u.hp; u.hp = Math.min(u.maxHp, u.hp + dealt * (t.neutral ? p.monsterLifesteal : p.lifesteal));
  if (u.hp - before >= 3 && !t.npc) emit(w, { e: 'heal', u: u.id, a: R(u.hp - before) });
}
export function basicCdMult3(u) {
  if (u.passiveId === 'bloodClaw' && u.hp / u.maxHp < PAS('shuangya', 'bloodClaw').lowHp) return 1 / (1 + PAS('shuangya', 'bloodClaw').lowHpAs);
  return 1;
}
/** 伤害倍率：霜牙对野怪 +25%、狩猎印记 */
export function dmgMult3(src, t) {
  if (src.heroId !== 'shuangya') return 0;
  const T = TRAIT();
  return (t.neutral ? T.monsterDmg : 0) + (src.hunt || 0) * T.huntDmg;
}
export const hasteOf3 = u => (u.hunt ? u.hunt * TRAIT().huntMs : 0);
function huntUp(w, u) {
  if (!u || u.dead || u.heroId !== 'shuangya') return;
  const T = TRAIT();
  heal(w, null, u, u.maxHp * T.healPct);
  u.hunt = Math.min(T.maxHunt, (u.hunt || 0) + 1);
  recompute(w, u);
  emit(w, { e: 'hunt', u: u.id, n: u.hunt });
}
/** 击杀钩子（skillRunner.kill）：霜牙「猎王本能」 */
export function onKill3(w, t, src) {
  if (t.neutral) {
    const k = src && !src.npc ? src : getUnit(w, t.lastHero);
    if (k && isBig(t)) huntUp(w, k);
    return;
  }
  if (t.npc) return;
  const T = TRAIT();
  for (const u of w.units) {
    if (u.npc || u.dead || u.heroId !== 'shuangya' || u.teamId === t.teamId) continue;
    if (u === src || (t.hitBy && w.time - (t.hitBy[u.id] ?? -99) <= T.assistWindow)) huntUp(w, u);
  }
}

// ======================= 星律 / 灵汐：普攻弹道 =======================
export function fireBasic3(w, u, c) {
  const b = HEROES[u.heroId].basic;
  const kind = b.kind === 'starBolt' ? 'star' : 'orb';
  w.projectiles.push({ id: w.nextId++, kind, slot: 'basic', team: u.teamId, owner: u.id, x: u.x + c.ax * u.radius, y: u.y + c.ay * u.radius, dirX: c.ax, dirY: c.ay, speed: b.speed, range: b.range, width: b.width, travel: 0, hit: [] });
  emit(w, { e: kind === 'star' ? 'starBolt' : 'tideOrb', u: u.id, ax: r2(c.ax), ay: r2(c.ay) });
}
function castTide(w, u, c, sk) {
  w.projectiles.push({ id: w.nextId++, kind: 'tide', slot: 's1', team: u.teamId, owner: u.id, x: u.x, y: u.y, dirX: c.ax, dirY: c.ay, speed: sk.speed, range: sk.range, width: sk.width, travel: 0, hit: [], hitA: [u.id] });
  shieldOf(w, u, u, sk.shield, sk.shieldDur, 'tideWave');
  applyStatus(w, u, { type: 'haste', key: 'tideH', pct: sk.haste, dur: sk.hasteDur, src: u.id, quiet: true });
  emit(w, { e: 'tideWave', u: u.id, ax: r2(c.ax), ay: r2(c.ay) });
}
/** 弹道推进：返回 true 表示保留 */
export function stepProj3(w, p) {
  const owner = getUnit(w, p.owner);
  if (!owner) return false;
  let len = Math.min(p.speed * DT, p.range - p.travel), dead = false;
  const x0 = p.x, y0 = p.y;
  if (p.kind !== 'tide') {
    for (const pl of w.map.pillars) {
      if (segPointDist(pl.x, pl.y, x0, y0, x0 + p.dirX * len, y0 + p.dirY * len) <= pl.r) {
        let s = 0; while (s < len && Math.hypot(x0 + p.dirX * s - pl.x, y0 + p.dirY * s - pl.y) > pl.r) s += 4;
        len = Math.min(len, s); dead = true;
      }
    }
  }
  const x1 = x0 + p.dirX * len, y1 = y0 + p.dirY * len;
  if (p.kind === 'tide') {
    const sk = SK('lingxi', 's1');
    for (const t of w.units) {
      if (t.dead || t.flags.untargetable || segPointDist(t.x, t.y, x0, y0, x1, y1) > p.width / 2 + t.radius) continue;
      if (t.teamId === p.team) {
        if (t.npc || p.hitA.includes(t.id)) continue;
        p.hitA.push(t.id);
        shieldOf(w, owner, t, sk.shield, sk.shieldDur, 'tideWave');
        heal(w, owner, t, sk.heal);
        applyStatus(w, t, { type: 'haste', key: 'tideH', pct: sk.haste, dur: sk.hasteDur, src: owner.id, quiet: true });
        emit(w, { e: 'tideAlly', u: t.id });
      } else if (!t.structure && !p.hit.includes(t.id)) {
        p.hit.push(t.id);
        hit(w, owner, t, sk.dmg, 'magic', 's1');
        if (!t.dead) applyStatus(w, t, { type: 'slow', key: 'slow_tide', pct: sk.slowPct, dur: sk.slowDur, src: owner.id });
      }
    }
  } else {
    let best = null, bt = 1e9;
    for (const t of w.units) {
      if (t.dead || t.teamId === p.team || t.flags.untargetable) continue;
      if (segPointDist(t.x, t.y, x0, y0, x1, y1) > p.width / 2 + t.radius) continue;
      const along = (t.x - x0) * p.dirX + (t.y - y0) * p.dirY;
      if (along < bt) { bt = along; best = t; }
    }
    if (best) { basicLand(w, owner, best, p); return false; }
  }
  p.x = x1; p.y = y1; p.travel += len;
  if (dead || p.travel >= p.range - 1e-6) { emit(w, { e: 'projEnd', id: p.id, x: R(p.x), y: R(p.y), b: dead ? 1 : 0, k: p.kind }); return false; }
  return true;
}
function basicLand(w, u, t, p) {
  const b = HEROES[u.heroId].basic;
  let dmg = b.dmg;
  const surge = u.passiveId === 'surgeResonance' && w.time <= (u.surgeUntil ?? -1);
  if (surge) dmg += PAS('lingxi', 'surgeResonance').bonusDmg;
  hit(w, u, t, dmg, 'magic', 'basic');
  emit(w, { e: p.kind === 'star' ? 'starHit' : 'orbHit', u: u.id, t: t.id, x: R(t.x), y: R(t.y) });
  if (t.dead) return;
  if (p.kind === 'star' && !t.structure) applyStatus(w, t, { type: 'starDust', key: 'starDust', dur: b.dustDur, src: u.id, quiet: true });
  if (p.kind === 'orb') {
    if (surge) { const s = PAS('lingxi', 'surgeResonance'); u.surgeUntil = -1; applyStatus(w, t, { type: 'slow', key: 'slow_surge', pct: s.slowPct, dur: s.slowDur, src: u.id }); }
    if (!t.npc) {                                           // 命中敌方英雄：附近血量最低的友军（无友军时自身）回复
      const pool = allyHeroes(w, u.teamId).filter(a => a !== u && d2(a, u) <= b.healRange);
      const tgt = pool.length ? pool.concat([u]).sort((a, c) => a.hp / a.maxHp - c.hp / c.maxHp)[0] : u;
      heal(w, u, tgt, b.heal);
      emit(w, { e: 'orbHeal', u: u.id, t: tgt.id });
    }
  }
}

// ======================= 星律 =======================
const prismsOf = (w, u) => w.zones.filter(z => z.k === 'prism' && z.owner === u.id && !z.gone);
function castPrism(w, u, c, sk) {
  const px = u.x + c.ax * c.dist, py = u.y + c.ay * c.dist;
  const P = { x: px, y: py };
  const res = u.passiveId === 'refractResonance' ? PAS('xinglv', 'refractResonance') : null;
  const old = prismsOf(w, u);
  while (old.length >= sk.maxPrisms) { const o = old.shift(); o.gone = true; }
  const others = prismsOf(w, u);
  zone(w, { k: 'prism', team: u.teamId, owner: u.id, x: px, y: py, r: 40, dur: sk.prismDur + (res ? res.prismDurBonus : 0) });
  const hitMain = [], hitBeam = [];
  const seg = (ax, ay, bx, by, width, fn, list) => { for (const t of foes(w, u)) { if (list.includes(t.id)) continue; if (segPointDist(t.x, t.y, ax, ay, bx, by) <= width / 2 + t.radius) { list.push(t.id); fn(t); } } };
  seg(u.x, u.y, px, py, sk.laserW, t => hit(w, u, t, sk.laserDmg, 'magic', 's1'), hitMain);
  const n = sk.beams + (res ? res.extraBeams : 0), base = Math.atan2(c.ay, c.ax), fan = sk.beamFan * Math.PI / 180;
  const beams = [];
  for (let i = 0; i < n; i++) {
    const a = base + (n > 1 ? -fan + 2 * fan * i / (n - 1) : 0), bx = px + Math.cos(a) * sk.beamLen, by = py + Math.sin(a) * sk.beamLen;
    beams.push(r2(a));
    seg(px, py, bx, by, sk.beamW, t => { hit(w, u, t, sk.beamDmg, 'magic', 's1'); if (!t.dead) applyStatus(w, t, { type: 'slow', key: 'slow_prism', pct: sk.slowPct, dur: sk.slowDur, src: u.id }); }, hitBeam);
  }
  const nets = [];
  for (const o of others) { const hitNet = []; seg(px, py, o.x, o.y, sk.laserW, t => hit(w, u, t, sk.netDmg, 'magic', 's1'), hitNet); nets.push([R(o.x), R(o.y)]); }
  emit(w, { e: 'prism', u: u.id, x0: R(u.x), y0: R(u.y), x: R(px), y: R(py), bl: sk.beamLen, bs: beams, nets });
}

// ======================= 灵汐 =======================
function castLink(w, u, sk) {
  let best = null, bd = sk.range;
  for (const a of allyHeroes(w, u.teamId)) { if (a === u) continue; const d = d2(a, u); if (d < bd) { bd = d; best = a; } }
  const t = best || u;
  u.link = { tid: t.id, until: w.time + sk.dur };
  for (const o of t === u ? [u] : [u, t]) {
    applyStatus(w, o, { type: 'haste', key: 'linkH', pct: sk.ms, dur: sk.dur, src: u.id, quiet: true });
    applyStatus(w, o, { type: 'dmgReduce', key: 'linkDR', pct: sk.dr, dur: sk.dur, src: u.id, quiet: true });
  }
  emit(w, { e: 'link', u: u.id, t: t.id });
}
function echo(w, u) {
  const sk = SK('lingxi', 's2'), t = getUnit(w, u.link.tid);
  if (!t || t.dead) return;
  const ids = [];
  for (const e of foes(w, u)) {
    const dx = e.x - t.x, dy = e.y - t.y, d = Math.hypot(dx, dy);
    if (d > sk.echoR + e.radius) continue;
    ids.push(e.id);
    hit(w, u, e, sk.echoDmg, 'magic', 's2');
    if (!e.dead && !e.fixed) { const n = d > 1e-6 ? { x: dx / d, y: dy / d } : { x: Math.cos(t.facing), y: Math.sin(t.facing) }; applyStatus(w, e, { type: 'knockback', key: 'knockback', dur: sk.echoKnockDur, src: u.id, data: { dirX: n.x, dirY: n.y, dist: sk.echoKnock } }); }
  }
  emit(w, { e: 'echo', u: u.id, t: t.id, x: R(t.x), y: R(t.y), ids });
}

// ---------------- 计时（tickUnitTimers 内调用） ----------------
export function tickHero3(w, u) {
  if (u.link) {
    const sk = SK('lingxi', 's2'), t = getUnit(w, u.link.tid);
    if (w.time > u.link.until || !t || t.dead || d2(t, u) > sk.breakRange) {
      if (t && t !== u && !t.dead) { removeStatusKey(w, t, 'linkH'); removeStatusKey(w, t, 'linkDR'); }
      u.link = null; emit(w, { e: 'linkEnd', u: u.id });
    }
  }
  if (u.heroId === 'shuangya' && !u.dash && !safeSpot(w.map, u.x, u.y, u.radius)) resolveStatic(w.map, u);
}

// ---------------- 区域（heroes2.updateZones 分流） ----------------
export function updateZone3(w, z, owner) {
  const own = owner && !owner.dead ? owner : null;
  const inside = (r = z.r) => (owner ? foes(w, owner) : []).filter(t => Math.hypot(t.x - z.x, t.y - z.y) <= r + t.radius * 0.5);
  switch (z.k) {
    case 'moon': {
      if (!own) { z.gone = true; return; }
      z.x = own.x; z.y = own.y;
      const sk = SK('shuangya', 's2');
      z.pt += DT;
      if (z.pt >= sk.tick - 1e-9) {
        z.pt -= sk.tick;
        const ids = [];
        for (const t of inside()) {
          const d = Math.hypot(t.x - z.x, t.y - z.y), inner = d <= sk.r1 + t.radius * 0.5;
          hit(w, own, t, (inner ? sk.dmgIn : sk.dmgOut) * (t.neutral ? sk.monsterMult : 1), 'phys', 's2');
          if (t.dead) continue;
          ids.push(t.id);
          if (!z.marked.includes(t.id)) { z.marked.push(t.id); prey(w, own, t); frost(w, own, t); }
          if (!inner && !t.fixed && !t.flags.unstoppable && !t.forced && !t.dash && d > 4) sweepMove(w.map, t, (z.x - t.x) / d * sk.pull, (z.y - t.y) / d * sk.pull);
        }
        if (ids.length) emit(w, { e: 'moonTick', u: own.id, n: ids.length });
      }
      break;
    }
    case 'prism': break;
    case 'lock': if (z.t >= z.dur - 1e-9 && owner) {
      const sk = SK('xinglv', 's2');
      const amp = prismsOf(w, owner).some(p => Math.hypot(p.x - z.x, p.y - z.y) <= z.r + sk.prismRange);
      const ids = [];
      for (const t of inside()) { ids.push(t.id); hit(w, owner, t, sk.dmg * (amp ? 1 + sk.prismAmp : 1), 'magic', 's2'); if (!t.dead) applyStatus(w, t, { type: 'root', key: 'starRoot', dur: sk.root, src: owner.id }); }
      emit(w, { e: 'lockSnap', u: owner.id, x: R(z.x), y: R(z.y), r: z.r, amp: amp ? 1 : 0, ids });
    } break;
    case 'nova': {
      const sk = SK('xinglv', 's3');
      for (const t of inside()) applyStatus(w, t, { type: 'slow', key: 'z_nova', pct: sk.slow, dur: 0.2, src: z.owner, quiet: true });
      if (z.t >= z.dur - 1e-9 && owner) {
        const ids = [];
        for (const t of inside()) { ids.push(t.id); hit(w, owner, t, sk.dmg, 'magic', 's3'); }
        const echoes = [];
        for (const p of prismsOf(w, owner)) {
          if (Math.hypot(p.x - z.x, p.y - z.y) > z.r + 40) continue;
          p.gone = true; echoes.push([R(p.x), R(p.y)]);
          for (const t of (owner ? foes(w, owner) : [])) if (Math.hypot(t.x - p.x, t.y - p.y) <= sk.echoR + t.radius * 0.5) hit(w, owner, t, sk.echoDmg, 'magic', 's3');
        }
        emit(w, { e: 'novaBoom', u: owner.id, x: R(z.x), y: R(z.y), r: z.r, er: sk.echoR, echoes, ids });
      }
      break;
    }
    case 'sanctum': {
      const sk = SK('lingxi', 's3');
      const friends = allyHeroes(w, z.team).filter(a => Math.hypot(a.x - z.x, a.y - z.y) <= z.r + a.radius * 0.5);
      for (const a of friends) applyStatus(w, a, { type: 'tenacity', key: 'sanctT', pct: sk.tenacity, dur: 0.25, src: z.owner, quiet: true });
      for (const t of inside()) applyStatus(w, t, { type: 'slow', key: 'z_sanct', pct: sk.slow, dur: 0.2, src: z.owner, quiet: true });
      z.pt += DT;
      if (z.pt >= 0.5 - 1e-9) { z.pt -= 0.5; for (const a of friends) heal(w, owner, a, sk.healPerSec * 0.5); }
      if (z.t >= z.dur - 1e-9) {
        if (owner) for (const t of inside()) {
          hit(w, owner, t, sk.burstDmg, 'magic', 's3');
          const dx = t.x - z.x, dy = t.y - z.y, d = Math.hypot(dx, dy);
          if (!t.dead && !t.fixed) applyStatus(w, t, { type: 'knockback', key: 'knockback', dur: sk.knockDur, src: z.owner, data: { dirX: d > 1e-6 ? dx / d : 1, dirY: d > 1e-6 ? dy / d : 0, dist: sk.knock } });
        }
        for (const a of friends) heal(w, owner, a, sk.burstHeal);
        emit(w, { e: 'sanctBurst', u: z.owner, x: R(z.x), y: R(z.y), r: z.r });
      }
      break;
    }
    case 'crab': {
      const Z = JUNGLE.crabZone;
      for (const a of allyHeroes(w, z.team)) if (Math.hypot(a.x - z.x, a.y - z.y) <= z.r + a.radius * 0.5) applyStatus(w, a, { type: 'haste', key: 'crabH', pct: Z.haste, dur: 0.25, src: null, quiet: true });
      break;
    }
  }
}

/** 快照附加字段 */
export function snap3(w, u) {
  if (u.heroId === 'shuangya') return { hu: u.hunt || 0 };
  if (u.heroId === 'lingxi') return { lk: u.link ? [u.link.tid, r2(Math.max(0, u.link.until - w.time))] : null, sg: w.time <= (u.surgeUntil ?? -1) ? 1 : 0 };
  return null;
}
