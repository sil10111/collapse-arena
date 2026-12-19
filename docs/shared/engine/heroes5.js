// v1.14 新英雄：黑胶节拍手「律动」/ 彩璃织网者「墨蛛」/ 太极流转者「两仪」——技能、被动、弹道、位移与区域逻辑
import { DT, emit, norm, angleDiff, segPointDist, enemiesOf, getUnit, clamp } from './core.js';
import { applyStatus, addShield } from './statusSystem.js';
import { resolveStatic, inBounds, pillarsNear } from './physics.js';
import { HEROES } from '../config/heroes/index.js';

export const HERO5_KINDS = new Set(['bassSlide', 'trackSwitch', 'encoreFloor', 'webAnchor', 'weaveNode', 'constrictWeb', 'taijiS1', 'taijiS2', 'taijiShift']);
export const BASIC5 = new Set(['vinylSlash', 'spiderNeedle', 'taijiBasic']);
export const PROJ5 = new Set(['silk', 'yinArc', 'yinBlade']);
export const ZONE5 = new Set(['encore', 'wnode', 'webSnap', 'yinTrail']);
export const HERO5_IDS = new Set(['lvdong', 'mozhu', 'liangyi']);
const SK = (h, slot) => HEROES[h].skills.find(s => s.slot === slot);
const PAS = (h, id) => HEROES[h].passives.find(p => p.id === id);
const r2 = v => Math.round(v * 100) / 100;
const R = v => Math.round(v);
const d2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const foes = (w, u) => enemiesOf(w, u).filter(e => !e.dead && !e.flags.untargetable && !e.structure);
const hit = (w, src, t, a, type, slot) => w.fx.dealDamage(w, src, t, a, type, { kind: slot === 'basic' ? 'basic' : 'skill', slot });
function safeSpot(map, x, y, r) { return inBounds(map, x, y, r) && !resolveStatic(map, { x, y, radius: r }); }
function landSafe(w, u, dirX, dirY) {
  if (safeSpot(w.map, u.x, u.y, u.radius)) return;
  const n = norm(dirX, dirY);
  for (let s = 6; s <= 640; s += 6) {
    for (const sg of [1, -1]) { const x = u.x + n.x * s * sg, y = u.y + n.y * s * sg; if (safeSpot(w.map, x, y, u.radius)) { u.x = x; u.y = y; return; } }
  }
  resolveStatic(w.map, u);
}
function zone(w, z) { z.id = w.nextId++; z.t = 0; z.pt = 0; w.zones.push(z); return z; }
function coneHits(w, u, ax, ay, range, coneDeg) {
  const out = [], a = Math.atan2(ay, ax);
  for (const e of foes(w, u)) {
    const dx = e.x - u.x, dy = e.y - u.y, d = Math.hypot(dx, dy);
    if (d > range + e.radius) continue;
    if (d > u.radius + e.radius && angleDiff(Math.atan2(dy, dx), a) > (coneDeg * Math.PI / 180) / 2) continue;
    out.push(e);
  }
  return out;
}

// ======================= 律动：节拍判定 =======================
const encoreOf = (w, u) => (w.zones || []).find(z => z.k === 'encore' && z.owner === u.id && !z.gone) || null;
function inEncore(w, u) { const z = encoreOf(w, u); return z && d2(u, z) <= z.r + u.radius ? z : null; }
function checkBeat(w, u) {
  if (u.heroId !== 'lvdong') return false;
  const T = HEROES.lvdong.trait, ez = inEncore(w, u);
  const per = ez ? T.encorePeriod : T.period, win = ez ? T.encoreWin : T.win;
  const ph = u.beatPh || 0;
  const dist = Math.min(ph, 1 - ph) * per;
  if (dist > win + 1e-6) return false;
  const mx = u.passiveId === 'grooveFlow' ? PAS('lvdong', 'grooveFlow').maxStreak : T.maxStreak;
  u.beatStreak = Math.min(mx, (u.beatStreak || 0) + 1);
  u.beatAt = w.time;
  if (u.passiveId === 'grooveFlow' && !u.dead) {
    const b = u.hp; u.hp = Math.min(u.maxHp, u.hp + PAS('lvdong', 'grooveFlow').heal);
    if (u.hp - b >= 1) emit(w, { e: 'heal', u: u.id, a: R(u.hp - b) });
  }
  emit(w, { e: 'beatPerfect', u: u.id, x: R(u.x), y: R(u.y), n: u.beatStreak });
  if (ez) {                                           // 全频安可：每次 Perfect 释放全舞池扩张声波
    const sk = SK('lvdong', 's3'), ids = [];
    for (const t of foes(w, u)) if (d2(t, ez) <= ez.r + t.radius) { ids.push(t.id); hit(w, u, t, sk.pulseDmg, 'magic', 's3'); }
    emit(w, { e: 'encorePulse', u: u.id, x: R(ez.x), y: R(ez.y), r: ez.r, ids });
  }
  return true;
}

// ======================= 墨蛛：三角蛛网几何 =======================
const nodesOf = (w, uid) => (w.zones || []).filter(z => z.k === 'wnode' && z.owner === uid && !z.gone);
export function webTriOf(w, uid) {
  const ns = nodesOf(w, uid);
  if (ns.length < 3) return null;
  const a = ns[0], b = ns[1], c = ns[2], mx = HEROES.mozhu.trait.maxEdge;
  if (d2(a, b) > mx || d2(b, c) > mx || d2(c, a) > mx) return null;
  return [a, b, c];
}
function ptInTri(px, py, a, b, c) {
  const s1 = (px - b.x) * (a.y - b.y) - (a.x - b.x) * (py - b.y);
  const s2 = (px - c.x) * (b.y - c.y) - (b.x - c.x) * (py - c.y);
  const s3 = (px - a.x) * (c.y - a.y) - (c.x - a.x) * (py - a.y);
  const neg = s1 < 0 || s2 < 0 || s3 < 0, pos = s1 > 0 || s2 > 0 || s3 > 0;
  if (!(neg && pos)) return true;
  return segPointDist(px, py, a.x, a.y, b.x, b.y) <= 18 || segPointDist(px, py, b.x, b.y, c.x, c.y) <= 18 || segPointDist(px, py, c.x, c.y, a.x, a.y) <= 18;
}
function onOwnWeb(w, u, x = u.x, y = u.y) {
  const tri = webTriOf(w, u.id);
  return tri ? ptInTri(x, y, tri[0], tri[1], tri[2]) : false;
}

// ======================= 两仪：阴阳印记与异色湮灭 =======================
function taijiHit(w, u, t, baseDmg, type, slot, isSkill) {
  let dmg = baseDmg;
  if (u.passiveId === 'taijiHarmony' && w.time <= (u.harmUntil ?? -1)) { dmg *= 1 + PAS('liangyi', 'taijiHarmony').bonus; u.harmUntil = -1; }
  hit(w, u, t, dmg, type, slot);
  if (t.dead || t.structure) return;
  const T = HEROES.liangyi.trait, form = u.form || 0;
  const myKey = form ? 'yinMark' : 'yangMark', oppKey = form ? 'yangMark' : 'yinMark';
  const opp = t.statuses.find(s => s.key === oppKey && s.src === u.id);
  if (isSkill && opp) {                               // 两仪湮灭：异色技能引爆印记
    t.statuses = t.statuses.filter(s => s !== opp);
    const wj = u.passiveId === 'wujiReturn' ? PAS('liangyi', 'wujiReturn') : null;
    const trueDmg = wj ? wj.burstTrue : T.burstTrue;
    const healAmt = T.heal + (wj ? wj.extraHeal : 0);
    w.fx.dealDamage(w, u, t, trueDmg, 'true', { kind: 'burst', slot });
    if (!u.dead) { const b = u.hp; u.hp = Math.min(u.maxHp, u.hp + healAmt); if (u.hp - b >= 1) emit(w, { e: 'heal', u: u.id, a: R(u.hp - b) }); }
    u.cds.s1 = Math.max(0, u.cds.s1 - T.cdr);
    u.cds.s2 = Math.max(0, u.cds.s2 - T.cdr);
    emit(w, { e: 'taijiBurst', u: u.id, t: t.id, x: R(t.x), y: R(t.y), f: form });
  } else {
    applyStatus(w, t, { type: myKey, key: myKey, dur: T.markDur, src: u.id, quiet: true });
  }
}

// ---------------- 施法入口 ----------------
export function webSwing5(w, u) {
  const a = u.webAnchor;
  if (!a || w.time > a.recastUntil || !u.flags.canDash || u.dash) return false;
  const sk = SK('mozhu', 's1'), n = norm(a.x - u.x, a.y - u.y);
  u.webAnchor = null;
  if (n.d < 8) return false;
  u.facing = Math.atan2(n.y, n.x);
  u.cast = { slot: 's1', kind: 'webSwing', phase: 'active', t: 0, windup: 0, ax: n.x, ay: n.y, moveMult: 0, hit: [], refunded: false, countered: false };
  u.dash = { kind: 's1', dirX: n.x, dirY: n.y, speed: sk.swingSpeed, remaining: n.d, ghost: true, sweep: true, cast: u.cast, swing: true, hit: [] };
  emit(w, { e: 'webSwing', u: u.id, x0: R(u.x), y0: R(u.y), x: R(a.x), y: R(a.y) });
  return true;
}

export function startHero5(w, u, slot, sk, dir, rawX, rawY, cd) {
  const k = sk.kind;
  const yin = u.heroId === 'liangyi' && (u.form || 0) === 1;
  if ((k === 'bassSlide' || (k === 'taijiS2' && yin)) && !u.flags.canDash) return false;
  let dist = 0;
  const isPoint = sk.aim === 'point' && !(k === 'taijiS2' && yin);
  if (isPoint) {
    const m = Math.hypot(rawX || 0, rawY || 0);
    if (m > 1e-3) dist = sk.minRange + (sk.range - sk.minRange) * clamp((m - 0.25) / 0.75, 0, 1);
    else {
      let best = null, bd = sk.range + 80;
      for (const e of foes(w, u)) { if (e.npc && !e.neutral) continue; const d = d2(e, u) + (e.npc ? 400 : 0); if (d < bd) { bd = d; best = e; } }
      dist = best ? clamp(d2(best, u), sk.minRange, sk.range) : Math.min(sk.range, 260);
    }
  }
  const perf = u.heroId === 'lvdong' ? checkBeat(w, u) : false;
  let realCd = cd;
  if (k === 'bassSlide' && perf) realCd *= sk.perfectCdMult;
  u.cds[slot] = w.debug.infiniteCd ? 0 : realCd; u.cdMax[slot] = realCd;
  const windup = (k === 'taijiS2' && yin) ? sk.yinWindup : (sk.windup || 0);
  const moveMult = (k === 'bassSlide' || k === 'taijiS2') ? 0 : (k === 'trackSwitch' || k === 'taijiShift' || k === 'encoreFloor') ? 1 : 0.4;
  u.cast = { slot, kind: k, phase: 'windup', t: 0, windup, ax: dir.x, ay: dir.y, dist, moveMult, perf, form: u.form || 0, hit: [], refunded: false, countered: false };
  emit(w, { e: 'cast', u: u.id, slot, ax: r2(dir.x), ay: r2(dir.y), d: R(dist), ...(perf ? { pf: 1 } : null) });
  return true;
}

export function updateCast5(w, u, c, sk) {
  if (c.kind === 'webSwing') { if (!u.dash) u.cast = null; return true; }
  if (!HERO5_KINDS.has(c.kind)) return false;
  if (c.phase === 'windup' && c.t >= c.windup - 1e-9) {
    c.phase = 'recovery';
    switch (c.kind) {
      case 'bassSlide': {
        c.phase = 'active';
        if (c.perf) addShield(w, u, sk.perfectShield, sk.perfectShieldDur, 'bassSlide');
        u.dash = { kind: 's1', dirX: c.ax, dirY: c.ay, speed: sk.speed, remaining: sk.dist, ghost: true, cast: c, slide: true, perf: c.perf };
        emit(w, { e: 'bassSlide', u: u.id, ax: r2(c.ax), ay: r2(c.ay), pf: c.perf ? 1 : 0 });
        return true;
      }
      case 'trackSwitch': {
        u.track = u.track ? 0 : 1;
        const rad = c.perf ? sk.perfectRadius : sk.radius, dur = sk.buffDur * (c.perf ? 2 : 1), ids = [];
        for (const t of foes(w, u)) {
          if (d2(t, u) > rad + t.radius) continue;
          ids.push(t.id); hit(w, u, t, sk.dmg, 'magic', 's2');
          if (!t.dead && !t.fixed) { const n = norm(t.x - u.x, t.y - u.y); applyStatus(w, t, { type: 'knockback', key: 'knockback', dur: 0.22, src: u.id, data: { dirX: n.x || 1, dirY: n.y, dist: sk.knock } }); }
        }
        if (u.track === 0) { applyStatus(w, u, { type: 'haste', key: 'highTrack', pct: sk.highMs, dur, src: u.id, quiet: true }); u.highAsLeft = dur; }
        else applyStatus(w, u, { type: 'dmgReduce', key: 'lowTrack', pct: sk.lowDr, dur, src: u.id, quiet: true });
        emit(w, { e: 'trackSwitch', u: u.id, x: R(u.x), y: R(u.y), r: rad, tr: u.track, pf: c.perf ? 1 : 0, ids });
        break;
      }
      case 'encoreFloor': {
        for (const z of w.zones) if (z.k === 'encore' && z.owner === u.id) z.gone = true;
        zone(w, { k: 'encore', team: u.teamId, owner: u.id, x: u.x, y: u.y, r: sk.radius, dur: sk.dur });
        const ids = [];
        for (const t of foes(w, u)) if (d2(t, u) <= sk.radius + t.radius) { ids.push(t.id); hit(w, u, t, sk.castDmg, 'magic', 's3'); }
        emit(w, { e: 'encoreCast', u: u.id, x: R(u.x), y: R(u.y), r: sk.radius, pf: c.perf ? 1 : 0, ids });
        break;
      }
      case 'webAnchor': {
        w.projectiles.push({ id: w.nextId++, kind: 'silk', slot: 's1', team: u.teamId, owner: u.id, x: u.x + c.ax * u.radius, y: u.y + c.ay * u.radius, dirX: c.ax, dirY: c.ay, speed: sk.speed, range: sk.range, width: sk.width, travel: 0, hit: [] });
        emit(w, { e: 'webShoot', u: u.id, ax: r2(c.ax), ay: r2(c.ay) });
        break;
      }
      case 'weaveNode': {
        const x = u.x + c.ax * c.dist, y = u.y + c.ay * c.dist;
        const ns = nodesOf(w, u.id);
        if (ns.length >= sk.maxNodes) ns[0].gone = true;
        zone(w, { k: 'wnode', team: u.teamId, owner: u.id, x, y, r: 22, dur: sk.nodeLife });
        for (const t of foes(w, u)) if (d2(t, { x, y }) <= sk.radius + t.radius) hit(w, u, t, sk.dmg, 'magic', 's2');
        emit(w, { e: 'webNode', u: u.id, x: R(x), y: R(y), tri: webTriOf(w, u.id) ? 1 : 0 });
        break;
      }
      case 'constrictWeb': {
        const tri = webTriOf(w, u.id), ns = nodesOf(w, u.id);
        let cx = u.x + c.ax * c.dist, cy = u.y + c.ay * c.dist;
        if (tri) { cx = (tri[0].x + tri[1].x + tri[2].x) / 3; cy = (tri[0].y + tri[1].y + tri[2].y) / 3; }
        else if (ns.length) { const nb = ns.slice().sort((a, b) => d2(a, { x: cx, y: cy }) - d2(b, { x: cx, y: cy }))[0]; cx = nb.x; cy = nb.y; }
        zone(w, { k: 'webSnap', team: u.teamId, owner: u.id, x: cx, y: cy, r: sk.radius, dur: sk.warn });
        emit(w, { e: 'webWarn', u: u.id, x: R(cx), y: R(cy), r: sk.radius });
        break;
      }
      case 'taijiS1': {
        if ((c.form || 0) === 0) {                    // 阳·烈日崩掌
          const ids = [];
          for (const t of coneHits(w, u, c.ax, c.ay, sk.range, sk.coneDeg)) {
            ids.push(t.id); taijiHit(w, u, t, sk.dmg, 'phys', 's1', true);
            if (!t.dead && !t.fixed) { const n = norm(t.x - u.x, t.y - u.y); applyStatus(w, t, { type: 'knockback', key: 'knockback', dur: 0.24, src: u.id, data: { dirX: n.x || c.ax, dirY: n.y || c.ay, dist: sk.knock } }); }
          }
          emit(w, { e: 'yangPalm', u: u.id, ax: r2(c.ax), ay: r2(c.ay), r: sk.range, ids });
        } else {                                      // 阴·寒月双刃
          const base = Math.atan2(c.ay, c.ax), sp = sk.yinSpread * Math.PI / 180;
          for (const sg of [-0.5, 0.5]) {
            const a = base + sg * sp;
            w.projectiles.push({ id: w.nextId++, kind: 'yinBlade', slot: 's1', team: u.teamId, owner: u.id, x: u.x + Math.cos(a) * u.radius, y: u.y + Math.sin(a) * u.radius, dirX: Math.cos(a), dirY: Math.sin(a), speed: sk.yinSpeed, range: sk.yinRange, width: sk.yinWidth, travel: 0, hit: [] });
          }
          emit(w, { e: 'yinBlades', u: u.id, ax: r2(c.ax), ay: r2(c.ay) });
        }
        break;
      }
      case 'taijiS2': {
        if ((c.form || 0) === 0) {                    // 阳·镇岳砸地
          const x = u.x + c.ax * c.dist, y = u.y + c.ay * c.dist;
          u.x = x; u.y = y; landSafe(w, u, c.ax, c.ay);
          addShield(w, u, sk.shield, sk.shieldDur, 'yangSlam');
          const ids = [];
          for (const t of foes(w, u)) {
            if (d2(t, u) > sk.radius + t.radius) continue;
            ids.push(t.id); taijiHit(w, u, t, sk.dmg, 'phys', 's2', true);
            if (!t.dead) applyStatus(w, t, { type: 'stun', key: 'stun', dur: sk.stun, src: u.id });
          }
          emit(w, { e: 'yangSlam', u: u.id, x: R(u.x), y: R(u.y), r: sk.radius, ids });
        } else {                                      // 阴·虚影侧闪
          c.phase = 'active';
          u.dash = { kind: 's2', dirX: c.ax, dirY: c.ay, speed: sk.yinSpeed, remaining: sk.yinDist, ghost: true, sweep: true, cast: c, yinDash: true, x0: u.x, y0: u.y, hit: [] };
          emit(w, { e: 'yinDash', u: u.id, ax: r2(c.ax), ay: r2(c.ay) });
          return true;
        }
        break;
      }
      case 'taijiShift': {
        u.form = u.form ? 0 : 1;
        if (u.passiveId === 'taijiHarmony') u.harmUntil = w.time + PAS('liangyi', 'taijiHarmony').dur;
        applyStatus(w, u, { type: 'haste', key: 'taijiH', pct: sk.haste, dur: sk.hasteDur, src: u.id, quiet: true });
        const ids = [];
        for (const t of foes(w, u)) if (d2(t, u) <= sk.radius + t.radius) { ids.push(t.id); taijiHit(w, u, t, sk.dmg, u.form ? 'magic' : 'phys', 's3', true); }
        emit(w, { e: 'taijiShift', u: u.id, x: R(u.x), y: R(u.y), r: sk.radius, f: u.form, ids });
        break;
      }
    }
  } else if (c.phase === 'active') { if (!u.dash) u.cast = null; }
  else if (c.phase === 'recovery' && c.t >= c.windup + (sk.recovery || 0.1) - 1e-9) u.cast = null;
  return true;
}

// ---------------- 普攻 ----------------
export function fireBasic5(w, u, c) {
  const b = HEROES[u.heroId].basic;
  if (b.kind === 'vinylSlash') {
    const perf = checkBeat(w, u), ts = coneHits(w, u, c.ax, c.ay, b.range, b.coneDeg);
    emit(w, { e: 'vinylSlash', u: u.id, ax: r2(c.ax), ay: r2(c.ay), r: b.range, tr: u.track || 0, pf: perf ? 1 : 0 });
    for (const t of ts) hit(w, u, t, b.dmg + (perf ? b.perfectBonus : 0), 'phys', 'basic');
    const first = ts[0];
    if (first && !first.dead) {
      if ((u.track || 0) === 0) {                     // 高音轨：连锁电音弧
        let nb = null, nd = b.chainR;
        for (const o of foes(w, u)) { if (o === first || o.hid) continue; const d = d2(o, first); if (d < nd) { nd = d; nb = o; } }
        if (nb) { hit(w, u, nb, b.chainDmg, 'magic', 'basic'); emit(w, { e: 'synthChain', u: u.id, x0: R(first.x), y0: R(first.y), x: R(nb.x), y: R(nb.y) }); }
      } else {                                        // 低音轨：小范围震荡 + 减速
        const sp = u.passiveId === 'subwoofer' ? PAS('lvdong', 'subwoofer').bassSlow : b.bassSlow;
        for (const o of foes(w, u)) { if (d2(o, first) <= b.bassR + o.radius) { hit(w, u, o, b.bassDmg, 'magic', 'basic'); if (!o.dead) applyStatus(w, o, { type: 'slow', key: 'slow_bass', pct: sp, dur: b.bassSlowDur, src: u.id }); } }
        emit(w, { e: 'bassTremor', u: u.id, x: R(first.x), y: R(first.y), r: b.bassR });
      }
    }
    return;
  }
  if (b.kind === 'spiderNeedle') {
    const ts = coneHits(w, u, c.ax, c.ay, b.range, b.coneDeg);
    emit(w, { e: 'spiderNeedle', u: u.id, ax: r2(c.ax), ay: r2(c.ay), r: b.range });
    const rp = u.passiveId === 'stainedVenom' ? PAS('mozhu', 'stainedVenom').rendPct : b.rendPct;
    for (const t of ts) {
      hit(w, u, t, b.dmg, 'phys', 'basic');
      if (!t.dead && onOwnWeb(w, u, t.x, t.y)) {
        const extra = Math.min(t.npc ? b.rendCapMob : 999, t.maxHp * rp);
        hit(w, u, t, extra, 'magic', 'basic');
        emit(w, { e: 'webRend', u: u.id, t: t.id, x: R(t.x), y: R(t.y) });
      }
    }
    return;
  }
  // 两仪：阳近战 / 阴中程月弧
  if ((u.form || 0) === 0) {
    const ts = coneHits(w, u, c.ax, c.ay, b.range, b.coneDeg);
    emit(w, { e: 'yangSwing', u: u.id, ax: r2(c.ax), ay: r2(c.ay), r: b.range });
    for (const t of ts) taijiHit(w, u, t, b.dmg, 'phys', 'basic', false);
  } else {
    w.projectiles.push({ id: w.nextId++, kind: 'yinArc', slot: 'basic', team: u.teamId, owner: u.id, x: u.x + c.ax * u.radius, y: u.y + c.ay * u.radius, dirX: c.ax, dirY: c.ay, speed: b.yinSpeed, range: b.yinRange, width: b.yinWidth, travel: 0, hit: [] });
    emit(w, { e: 'yinArc', u: u.id, ax: r2(c.ax), ay: r2(c.ay) });
  }
}

// ---------------- 弹道 ----------------
export function stepProj5(w, p) {
  const owner = getUnit(w, p.owner);
  if (!owner) return false;
  const len = Math.min(p.speed * DT, p.range - p.travel), x0 = p.x, y0 = p.y;
  let x1 = x0 + p.dirX * len, y1 = y0 + p.dirY * len, blocked = false;
  for (const pl of pillarsNear(w.map, x0, y0)) {
    if (segPointDist(pl.x, pl.y, x0, y0, x1, y1) <= pl.r) {
      let s = 0; while (s < len && Math.hypot(x0 + p.dirX * s - pl.x, y0 + p.dirY * s - pl.y) > pl.r) s += 4;
      x1 = x0 + p.dirX * s; y1 = y0 + p.dirY * s; blocked = true; break;
    }
  }
  if (!blocked && !inBounds(w.map, x1, y1, 4)) blocked = true;
  if (p.kind === 'silk') {                            // 墨蛛锚丝：命中墙体/塔/边界或到末端钉下锚点
    if (!blocked) for (const st of w.units) if (st.structure && !st.dead && segPointDist(st.x, st.y, x0, y0, x1, y1) <= st.radius) { blocked = true; x1 = st.x; y1 = st.y; break; }
    p.x = x1; p.y = y1; p.travel += len;
    if (blocked || p.travel >= p.range - 1e-6) {
      const sk = SK('mozhu', 's1');
      owner.webAnchor = { x: x1, y: y1, until: w.time + sk.anchorLife, recastUntil: w.time + sk.recastWin, wall: blocked ? 1 : 0 };
      emit(w, { e: 'webPin', u: owner.id, x: R(x1), y: R(y1), w: blocked ? 1 : 0 });
      return false;
    }
    return true;
  }
  // 两仪：阴形态月弧 / 寒月双刃
  const isSkill = p.kind === 'yinBlade';
  const dmg = isSkill ? SK('liangyi', 's1').yinDmg : HEROES.liangyi.basic.yinDmg;
  for (const t of w.units) {
    if (t.dead || t.teamId === p.team || t.flags.untargetable || p.hit.includes(t.id)) continue;
    if (segPointDist(t.x, t.y, x0, y0, x1, y1) > p.width / 2 + t.radius) continue;
    p.hit.push(t.id);
    taijiHit(w, owner, t, dmg, 'magic', isSkill ? 's1' : 'basic', isSkill);
    emit(w, { e: 'yinHit', u: owner.id, t: t.id, x: R(t.x), y: R(t.y) });
    if (!isSkill) return false;
  }
  p.x = x1; p.y = y1; p.travel += len;
  if (blocked || p.travel >= p.range - 1e-6) { emit(w, { e: 'projEnd', id: p.id, x: R(x1), y: R(y1), b: blocked ? 1 : 0, k: p.kind }); return false; }
  return true;
}

// ---------------- 位移路径与落点 ----------------
export function dashSweep5(w, u, x0, y0, x1, y1, d) {
  if (d.swing) {
    const sk = SK('mozhu', 's1');
    for (const t of foes(w, u)) {
      if (d.hit.includes(t.id) || segPointDist(t.x, t.y, x0, y0, x1, y1) > sk.swingWidth / 2 + t.radius) continue;
      d.hit.push(t.id); hit(w, u, t, sk.dmg, 'phys', 's1');
      if (!t.dead) applyStatus(w, t, { type: 'root', key: 'root_web', dur: sk.rootDur, src: u.id });
    }
  } else if (d.yinDash) {
    const sk = SK('liangyi', 's2');
    for (const t of foes(w, u)) {
      if (d.hit.includes(t.id) || segPointDist(t.x, t.y, x0, y0, x1, y1) > u.radius + 26 + t.radius) continue;
      d.hit.push(t.id); taijiHit(w, u, t, sk.yinDmg, 'magic', 's2', true);
    }
  }
}
export function dashEnd5(w, u, d) {
  if (d.slide) {
    landSafe(w, u, d.dirX, d.dirY);
    const sk = SK('lvdong', 's1'), ids = [];
    for (const t of coneHits(w, u, d.dirX, d.dirY, sk.radius, sk.coneDeg)) { ids.push(t.id); hit(w, u, t, sk.dmg, 'phys', 's1'); }
    emit(w, { e: 'bassWave', u: u.id, x: R(u.x), y: R(u.y), ax: r2(d.dirX), ay: r2(d.dirY), r: sk.radius, ids });
    if (u.cast && u.cast === d.cast) u.cast = null;
  } else if (d.swing) {
    landSafe(w, u, d.dirX, d.dirY);
    if (u.cast && u.cast === d.cast) u.cast = null;
  } else if (d.yinDash) {
    landSafe(w, u, d.dirX, d.dirY);
    const sk = SK('liangyi', 's2');
    zone(w, { k: 'yinTrail', team: u.teamId, owner: u.id, x: d.x0, y: d.y0, x2: u.x, y2: u.y, r: 34, dur: sk.yinTrailDur });
    if (u.cast && u.cast === d.cast) u.cast = null;
  }
}

// ---------------- 每帧 / 加成 / 区域 ----------------
export function tickHero5(w, u, dt) {
  if (u.heroId === 'lvdong' && !u.dead) {
    const T = HEROES.lvdong.trait, per = inEncore(w, u) ? T.encorePeriod : T.period;
    u.beatPh = ((u.beatPh || 0) + dt / per) % 1;
    if ((u.beatStreak || 0) > 0 && w.time - (u.beatAt ?? -99) > T.streakDur) u.beatStreak = 0;
    if ((u.highAsLeft || 0) > 0) u.highAsLeft = Math.max(0, u.highAsLeft - dt);
  }
  if (u.heroId === 'mozhu') {
    if (u.webAnchor && w.time > u.webAnchor.until) u.webAnchor = null;
    if (u.passiveId === 'silkWalker' && onOwnWeb(w, u)) {
      const extra = dt * PAS('mozhu', 'silkWalker').webCdr;
      for (const s of ['s1', 's2', 's3']) u.cds[s] = Math.max(0, u.cds[s] - extra);
    }
  }
}
export function basicCdMult5(u) { return u.heroId === 'lvdong' && (u.track || 0) === 0 && (u.highAsLeft || 0) > 0 ? 1 / (1 + SK('lvdong', 's2').highAs) : 1; }
export function dmgMult5(src, t) {
  if (src.heroId !== 'lvdong' || !(t.neutral || t.boss)) return 0;
  const T = HEROES.lvdong.trait;
  return T.monsterDmg + (src.beatStreak || 0) * T.streakJungle + (src.passiveId === 'subwoofer' ? PAS('lvdong', 'subwoofer').monsterBonus : 0);
}
export function hasteOf5(w, u) {
  if (u.heroId === 'lvdong') return (u.beatStreak || 0) * HEROES.lvdong.trait.streakMs;
  if (u.heroId === 'mozhu' && onOwnWeb(w, u)) return HEROES.mozhu.trait.webHaste + (u.passiveId === 'silkWalker' ? PAS('mozhu', 'silkWalker').webHasteBonus : 0);
  return 0;
}
export function onKill5(w, src, t) {
  if (src && src.heroId === 'mozhu' && src.passiveId === 'stainedVenom' && !t.npc) src.cds.s1 = 0;
}
/** 墨蛛三角蛛网与节点反隐（lane.updateBrush 之后调用） */
export function webVision5(w) {
  const heroes = w.units.filter(u => !u.npc && !u.dead && u.hid);
  if (!heroes.length) return;
  const spiders = w.units.filter(u => !u.npc && !u.dead && u.heroId === 'mozhu');
  for (const sp of spiders) {
    const tri = webTriOf(w, sp.id), ns = nodesOf(w, sp.id);
    if (!tri && !ns.length) continue;
    for (const h of heroes) {
      if (h.teamId === sp.teamId) continue;
      if ((tri && ptInTri(h.x, h.y, tri[0], tri[1], tri[2])) || ns.some(n => d2(h, n) < 100)) h.hid = false;
    }
  }
}

export function updateZone5(w, z, owner) {
  const own = owner || null;
  if (z.k === 'wnode') {
    const tri = webTriOf(w, z.owner);
    if (tri && tri[0] === z && own) {                 // 每帧只在该三角第一个节点结算一次减速
      for (const t of foes(w, own)) if (ptInTri(t.x, t.y, tri[0], tri[1], tri[2])) applyStatus(w, t, { type: 'slow', key: 'slow_web', pct: HEROES.mozhu.trait.webSlow, dur: 0.25, src: z.owner, quiet: true });
    }
  } else if (z.k === 'webSnap') {
    if (z.t < z.dur - 1e-9) return;
    const sk = SK('mozhu', 's3'), tri = webTriOf(w, z.owner), ns = nodesOf(w, z.owner), ids = [];
    if (own) for (const t of foes(w, own)) {
      const hitTri = tri && ptInTri(t.x, t.y, tri[0], tri[1], tri[2]);
      const hitNear = d2(t, z) <= z.r + t.radius || ns.some(n => d2(t, n) <= 130 + t.radius);
      if (!hitTri && !hitNear) continue;
      ids.push(t.id); hit(w, own, t, sk.dmg, 'magic', 's3');
      if (t.dead) continue;
      applyStatus(w, t, { type: 'stun', key: 'stun', dur: sk.stun, src: own.id });
      if (!t.fixed) { const n = norm(z.x - t.x, z.y - t.y); if (n.d > 10) applyStatus(w, t, { type: 'pull', key: 'pull', dur: sk.pullDur, src: own.id, data: { dirX: n.x, dirY: n.y, dist: Math.min(n.d - 4, 380) } }); }
    }
    for (const n of ns) n.gone = true;
    emit(w, { e: 'webSnap', u: z.owner, x: R(z.x), y: R(z.y), r: z.r, ids });
  } else if (z.k === 'yinTrail' && own) {
    const sk = SK('liangyi', 's2');
    for (const t of foes(w, own)) if (segPointDist(t.x, t.y, z.x, z.y, z.x2, z.y2) <= z.r + t.radius) applyStatus(w, t, { type: 'slow', key: 'slow_yin', pct: sk.yinSlow, dur: 0.25, src: own.id, quiet: true });
  }
}

/** 快照附加区域数据 z5：yinTrail [id, x2, y2] / wnode [id, owner] */
export const zone5Snap = w => (w.zones || []).filter(z => z.k === 'yinTrail' || z.k === 'wnode').map(z => z.k === 'yinTrail' ? [z.id, R(z.x2), R(z.y2)] : [z.id, z.owner]);
/** 快照附加单位字段 */
export function snap5(w, u) {
  let out = null;
  if (u.heroId === 'lvdong') out = { bp: r2(u.beatPh || 0), bs: u.beatStreak || 0, tr: u.track || 0, ...(inEncore(w, u) ? { bw: 1 } : null) };
  else if (u.heroId === 'mozhu') out = { ...(u.webAnchor && w.time <= u.webAnchor.recastUntil ? { wa: [R(u.webAnchor.x), R(u.webAnchor.y)] } : null), ...(webTriOf(w, u.id) ? { wb: 1 } : null) };
  else if (u.heroId === 'liangyi') out = { fm: u.form || 0 };
  const tm = u.statuses.some(s => s.key === 'yangMark') ? 1 : u.statuses.some(s => s.key === 'yinMark') ? 2 : 0;
  if (tm) out = Object.assign(out || {}, { tm5: tm });
  return out;
}
