// 对局流程：准备阶段 -> 倒计时 -> 回合（缩圈/符文/判定） -> 结算 -> 强化选择 -> ... -> BO3 结束
import { DT, TICK_RATE, emit } from './core.js';
import { HEROES, DEFAULT_HERO } from '../config/heroes/index.js';
import { SPELLS, DEFAULT_SPELL } from '../config/spells.js';
import { AUGMENTS } from '../config/augments.js';
import { RULES } from '../protocol.js';
import { applyStatus, recompute } from './statusSystem.js';
import { cleanupUnit } from './tuntian.js';

export function safeRadius(map, t) {
  for (const p of map.shrink) {
    if (t < p.to) {
      if (t <= p.from) return p.r0;
      return p.r0 + (p.r1 - p.r0) * ((t - p.from) / (p.to - p.from));
    }
  }
  return map.shrink[map.shrink.length - 1].r1;
}
export function zoneDps(map, t) {
  for (const p of map.shrink) if (t >= p.from && t < p.to) return p.dps;
  return map.shrink[map.shrink.length - 1].dps;
}

export function initMatch(w, opts = {}) {
  const defs = opts.players || [{}, {}];
  w.players = defs.map((d, i) => ({
    slot: i, teamId: d.teamId ?? (i % 2), name: d.name || ('玩家' + (i + 1)), isAI: !!d.isAI,
    heroId: d.heroId || DEFAULT_HERO, passiveId: d.passiveId || null, spellId: SPELLS[d.spellId] ? d.spellId : DEFAULT_SPELL, ready: false,
    augments: [], offer: [], rerolls: 0, picked: false, lastSeq: 0,
  }));
  w.inputs = w.players.map(() => null);
  w.match = {
    mode: opts.mode || '1v1', phase: 'prep', phaseT: RULES.prepTime, round: 0, roundTicks: 0, roundTime: 0,
    wins: [0, 0], lastWinner: -1, winner: -1, endReason: '', ties: 0,
    zoneR: w.map.radius, rune: { state: 'pending', x: w.map.rune.x, y: w.map.rune.y },
  };
}

export function setPrep(w, slot, { heroId, passiveId, spellId, ready } = {}) {
  const p = w.players[slot];
  if (!p || w.match.phase !== 'prep') return false;
  if (heroId && HEROES[heroId] && heroId !== p.heroId) { p.heroId = heroId; p.passiveId = null; p.ready = false; }   // 换英雄：被动重选
  const h = HEROES[p.heroId];
  if (p.passiveId && !h.passives.some(x => x.id === p.passiveId)) p.passiveId = null;
  if (passiveId && h.passives.some(x => x.id === passiveId)) p.passiveId = passiveId;
  if (spellId && SPELLS[spellId]) p.spellId = spellId;
  if (ready !== undefined) p.ready = !!ready && !!p.passiveId;
  return true;
}

export function createUnit(w, p, spawn) {
  const h = HEROES[p.heroId];
  const fort = p.augments.includes('fortitude') ? 0.12 : 0;
  const maxHp = h.stats.maxHp * (1 + fort);
  const u = {
    id: w.nextId++, playerSlot: p.slot, teamId: p.teamId, heroId: p.heroId, passiveId: p.passiveId, spellId: p.spellId,
    augments: p.augments.slice(), x: spawn.x, y: spawn.y, facing: spawn.x <= 0 ? 0 : Math.PI,
    radius: h.stats.radius, maxHp, hp: maxHp, baseSpeed: h.stats.moveSpeed, baseTenacity: h.stats.tenacity,
    statuses: [], shields: [], flags: {}, cds: { basic: 0, s1: 0, s2: 0, s3: 0, sp: 0 }, cdMax: { basic: 1, s1: 1, s2: 1, s3: 1, sp: SPELLS[p.spellId] ? SPELLS[p.spellId].cd : 22 },
    cast: null, dash: null, forced: null, combo: { idx: 0, timer: 0 }, move: { x: 0, y: 0 },
    aim: { x: spawn.x <= 0 ? 1 : -1, y: 0 }, buffer: null, bufQ: [], windStacks: 0, windTimer: 0,
    lastDamagedAt: w.time, stillArmed: true, dr: { count: 0, timer: 0 }, ironIcd: 0, nextBasicSlow: false,
    dead: false, stats: { dmg: 0 },
    resist: h.stats.resist || 0, aegis: null, holyHits: {},
    resource: h.refine ? h.refine.start : 0, devouredById: 0, devouredTargetId: 0, devourT: 0, digestT: 0, spitFlight: null, latch: null,
  };
  recompute(w, u);
  return u;
}

export function startRound(w) {
  const m = w.match;
  m.round++;
  w.units = []; w.projectiles = []; w.pending = [];
  const perTeam = {};
  for (const p of w.players) {
    const idx = perTeam[p.teamId] = (perTeam[p.teamId] ?? -1) + 1;
    const base = w.map.spawns[p.teamId % w.map.spawns.length];
    const off = idx === 0 ? 0 : (idx % 2 ? 1 : -1) * Math.ceil(idx / 2) * w.map.spawnSpacing;
    w.units.push(createUnit(w, p, { x: base.x, y: base.y + off }));
    w.inputs[p.slot] = null;
  }
  m.roundTicks = 0; m.roundTime = 0;
  m.zoneR = w.map.radius;
  m.rune = { state: 'pending', x: w.map.rune.x, y: w.map.rune.y };
  m.phase = 'countdown'; m.phaseT = RULES.countdown;
  emit(w, { e: 'roundStart', rd: m.round });
}

/** 调试：重开当前回合（不计回合数） */
export function debugResetRound(w) {
  w.match.round = Math.max(0, w.match.round - 1);
  startRound(w);
}

export function updatePhase(w) {
  const m = w.match;
  m.phaseT -= DT;
  switch (m.phase) {
    case 'prep':
      if (w.players.every(p => p.ready) || m.phaseT <= 0) {
        for (const p of w.players) if (!p.passiveId) p.passiveId = HEROES[p.heroId].passives[0].id;
        startRound(w);
      }
      break;
    case 'countdown':
      if (m.phaseT <= 0) { m.phase = 'round'; m.phaseT = RULES.roundTime; emit(w, { e: 'fight', rd: m.round }); }
      break;
    case 'roundEnd':
      if (m.phaseT <= 0) {
        if (m.winner >= 0) { m.phase = 'matchEnd'; m.phaseT = 0; emit(w, { e: 'matchEnd', win: m.winner, r: m.endReason }); }
        else startAugment(w);
      }
      break;
    case 'augment':
      if (w.players.every(p => p.picked) || m.phaseT <= 0) {
        for (const p of w.players) if (!p.picked && p.offer.length) pickAugment(w, p.slot, p.offer[0]);
        startRound(w);
      }
      break;
    default:
      m.phaseT = 0;
  }
}

export function updateRound(w) {
  const m = w.match, map = w.map;
  m.roundTicks++;
  m.roundTime = m.roundTicks * DT;
  m.phaseT = Math.max(0, RULES.roundTime - m.roundTime);
  m.zoneR = safeRadius(map, m.roundTime);
  const every = Math.max(1, Math.round(map.zoneTickInterval * TICK_RATE));
  if (m.roundTicks % every === 0) {
    const dps = zoneDps(map, m.roundTime - 1e-9);
    if (dps > 0) for (const u of w.units) {
      if (!u.dead && !u.devouredById && !u.spitFlight && Math.hypot(u.x, u.y) > m.zoneR) w.fx.dealDamage(w, null, u, dps * map.zoneTickInterval, 'true', { kind: 'zone' });
    }
  }
  if (m.rune.state === 'pending' && m.roundTime >= map.rune.spawnAt - 1e-9) { m.rune.state = 'active'; emit(w, { e: 'runeSpawn' }); }
  if (m.rune.state === 'active') {
    for (const u of w.units) {
      if (u.dead || u.devouredById || u.spitFlight) continue;
      if (Math.hypot(u.x - m.rune.x, u.y - m.rune.y) <= map.rune.pickupRadius + u.radius) {
        applyStatus(w, u, { type: 'rune', key: 'rune', dur: map.rune.duration, src: u.id });
        m.rune.state = 'taken';
        emit(w, { e: 'runePick', u: u.id });
        break;
      }
    }
  }
  const alive = new Set(w.units.filter(u => !u.dead).map(u => u.teamId));
  if (alive.size <= 1) { endRound(w, alive.size === 1 ? [...alive][0] : -1, alive.size === 1 ? 'ko' : 'double'); return; }
  if (m.roundTicks >= Math.round(RULES.roundTime * TICK_RATE)) {
    const pct = [0, 1].map(t => {
      const us = w.units.filter(u => u.teamId === t);
      return us.length ? us.reduce((s, u) => s + u.hp / u.maxHp, 0) / us.length : 0;
    });
    endRound(w, Math.abs(pct[0] - pct[1]) < 1e-6 ? -1 : (pct[0] > pct[1] ? 0 : 1), 'time');
  }
}

export function endRound(w, team, reason) {
  const m = w.match;
  if (team < 0) {
    m.ties++;
    if (m.ties >= RULES.maxTies) {
      const dmg = [0, 1].map(t => w.units.filter(u => u.teamId === t).reduce((s, u) => s + u.stats.dmg, 0));
      team = dmg[0] >= dmg[1] ? 0 : 1; reason = 'damage';
    }
  }
  m.lastWinner = team;
  if (team >= 0) {
    m.wins[team]++;
    if (m.wins[team] >= RULES.roundsToWin) { m.winner = team; m.endReason = reason; }
  }
  m.phase = 'roundEnd'; m.phaseT = RULES.roundEndTime;
  for (const u of w.units) { u.cast = null; u.dash = null; cleanupUnit(w, u); }
  emit(w, { e: 'roundEnd', win: team, r: reason, wins: m.wins.slice() });
}

/** 强制结束整场（如对手离线） */
export function forfeit(w, loserTeam, reason = 'left') {
  const m = w.match;
  if (m.phase === 'matchEnd') return;
  m.winner = loserTeam === 0 ? 1 : 0; m.endReason = reason;
  m.phase = 'matchEnd'; m.phaseT = 0;
  emit(w, { e: 'matchEnd', win: m.winner, r: reason });
}

function rollOffer(w, p, exclude = []) {
  let pool = AUGMENTS.filter(a => !p.augments.includes(a.id) && !exclude.includes(a.id)).map(a => a.id);
  if (pool.length < RULES.augmentChoices) pool = AUGMENTS.filter(a => !p.augments.includes(a.id)).map(a => a.id);
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(w.rng() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  return pool.slice(0, RULES.augmentChoices);
}

export function startAugment(w) {
  const m = w.match;
  m.phase = 'augment'; m.phaseT = RULES.augmentTime;
  for (const p of w.players) {
    p.picked = false;
    p.offer = rollOffer(w, p);
    p.rerolls = m.lastWinner >= 0 && p.teamId !== m.lastWinner ? RULES.loserRerolls : 0;
  }
  emit(w, { e: 'augment' });
}

export function pickAugment(w, slot, id) {
  const p = w.players[slot];
  if (!p || w.match.phase !== 'augment' || p.picked || !p.offer.includes(id)) return false;
  p.augments.push(id); p.picked = true;
  emit(w, { e: 'augPick', s: slot, id });
  return true;
}

export function rerollAugment(w, slot) {
  const p = w.players[slot];
  if (!p || w.match.phase !== 'augment' || p.picked || p.rerolls <= 0) return false;
  p.rerolls--;
  p.offer = rollOffer(w, p, p.offer);
  return true;
}
