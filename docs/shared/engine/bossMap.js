// Boss 模式地图交互引擎：稳定核心、80s 侦察期 5 台可切机器人、身份迷雾、9 台破译台(上限6)、4 座轨道炮台、4 座四角护盾锚点、4 弹射踏板、2 星能风道、传送门、圣坛、晶柱、可破坏墙/深渊封印墙、图外安全庇护所
import { BOSS_MODE, BOSS_EXT } from '../config/bossMode.js';
import { BOSS_LAB, normBossMap } from '../config/bossLab.js';
import { invalidatePillarGrid, resolveStatic } from './physics.js';
import { invalidateNavGrid } from './nav.js';
import { brushAt } from '../config/maps.js';
import { DT, emit, norm, clamp } from './core.js';
import { applyStatus, recompute, addShield, cleanse } from './statusSystem.js';

/** 点是否在图外清除者安全庇护所内（支持圣坛西南庇护舱与实验室西壁外净化安全舱） */
export function inSanctuary(x, y, s = BOSS_MODE.sanctuary) {
  return Math.hypot(x - s.x, y - s.y) <= s.r;
}

/** 点是否在图外庇护所或连接门廊内（仅允许清除者自由出入，Boss 绝对禁入） */
export function inSanctuaryOrGate(x, y, s = BOSS_MODE.sanctuary) {
  if (Math.hypot(x - s.x, y - s.y) <= s.r) return true;
  if (s.gateSide === 'west') {
    return x <= s.gateX + 90 && x >= s.x - 40 && Math.abs(y - s.gateY) <= s.gateHalfW;
  }
  const ux = -Math.SQRT1_2, uy = Math.SQRT1_2;
  const proj = x * ux + y * uy;
  const perp = Math.abs(-x * uy + y * ux);
  return proj >= 1880 && proj <= 2400 && perp <= s.gateHalfW;
}

/** 点是否在任意星能风道 / 磁浮廊道内（双方均获 +35% 移速与 +25% CDR） */
export function inWindTunnel(x, y, tunnels = BOSS_MODE.windTunnels) {
  for (const wt of tunnels) {
    if (x >= wt.x0 && x <= wt.x1 && Math.abs(y - wt.y) <= wt.hh) return true;
  }
  return false;
}

const FOG_N = 32;
function initCleanerFog(sanctuary, span = 4600) {
  const g = new Uint8Array(FOG_N * FOG_N);
  revealFogAt(g, sanctuary.x, sanctuary.y, 500, span);
  revealFogAt(g, 0, 0, 320, span);
  return g;
}
export function revealFogAt(g, wx, wy, rad, span = 4600) {
  const cell = span / FOG_N;
  const cx = Math.floor((wx + span / 2) / cell), cy = Math.floor((wy + span / 2) / cell);
  const rc = Math.ceil(rad / cell);
  for (let y = Math.max(0, cy - rc); y <= Math.min(FOG_N - 1, cy + rc); y++) {
    for (let x = Math.max(0, cx - rc); x <= Math.min(FOG_N - 1, cx + rc); x++) {
      const px = (x + 0.5) * cell - span / 2, py = (y + 0.5) * cell - span / 2;
      if (Math.hypot(px - wx, py - wy) <= rad) g[y * FOG_N + x] = 1;
    }
  }
}
export function isFogExplored(g, wx, wy, span = 4600) {
  if (!g) return true;
  const cell = span / FOG_N;
  const x = clamp(Math.floor((wx + span / 2) / cell), 0, FOG_N - 1);
  const y = clamp(Math.floor((wy + span / 2) / cell), 0, FOG_N - 1);
  return !!g[y * FOG_N + x];
}

function rndInt(w, n) {
  w.rng = (Math.imul(w.rng, 1664525) + 1013904223) >>> 0;
  return w.rng % n;
}

/** 初始化所有 Boss 地图机关状态（支持 sanctum 崩塌圣坛 与 lab 地下实验室） */
export function initBossMapState(w, tier, opts = {}) {
  const mapId = normBossMap(opts.bossMapId || (w.map && w.map.bossMapId));
  const isLab = mapId === 'lab';
  const reconDur = opts.reconDur ?? BOSS_EXT.reconDur;
  const coreUnlockAt = opts.coreUnlockAt ?? tier.coreUnlockAt;
  const sanctuary = isLab ? BOSS_LAB.sanctuary : BOSS_MODE.sanctuary;
  const fogSpan = isLab ? BOSS_LAB.fogSpan : 4600;
  const dronesSrc = isLab ? BOSS_LAB.droneSpawns : BOSS_EXT.droneSpawns;
  const pylonsSrc = isLab ? BOSS_LAB.pylons : BOSS_MODE.pylons;
  const turretsSrc = isLab ? BOSS_LAB.turrets : BOSS_EXT.turrets;
  const ciphersSrc = isLab ? BOSS_LAB.ciphers : BOSS_EXT.ciphers;
  const shrinesSrc = isLab ? BOSS_LAB.shrines : BOSS_MODE.shrines;
  const crystalsSrc = isLab ? BOSS_LAB.crystals : BOSS_MODE.crystals;
  const dWallsSrc = isLab ? BOSS_LAB.destructibleWalls : BOSS_MODE.destructibleWalls;
  const sWallsSrc = isLab ? BOSS_LAB.sealWalls : BOSS_MODE.sealWalls;
  return {
    mapId,
    isLab,
    sanctuary,
    fogSpan,
    portals: isLab ? BOSS_LAB.portals : BOSS_MODE.portals,
    launchPads: isLab ? BOSS_LAB.launchPads : BOSS_MODE.launchPads,
    windTunnels: isLab ? BOSS_LAB.windTunnels : BOSS_MODE.windTunnels,
    ironDoors: isLab ? BOSS_LAB.ironDoors.map(d => ({
      id: d.id, x: d.x, y: d.y, w: d.w, h: d.h, axis: d.axis, label: d.label,
      sw: d.sw.map(s => ({ ...s })), closed: false, closedUntil: 0, cdUntil: 0,
    })) : [],
    reconDur,
    reconActive: reconDur > 0,
    activeDrone: 0,
    drones: dronesSrc.map(d => ({ id: d.id, x: d.x, y: d.y, uid: 0, respawnAt: 0 })),
    preRevealed: 0,
    core: {
      uid: 0, hp: tier.coreHp, maxHp: tier.coreHp,
      unlockAt: coreUnlockAt, unlocked: coreUnlockAt <= 0,
      shieldUntil: 0, relockUntil: 0,
    },
    pylons: pylonsSrc.map(p => ({ id: p.id, x: p.x, y: p.y, r: p.r, prog: 0, cdUntil: 0 })),
    pylonGlobalLockUntil: 0,
    turrets: turretsSrc.map(t => ({ id: t.id, x: t.x, y: t.y, r: t.r, load: 0, cdUntil: 0, warn: null })),
    shells: [], // 飞行中的轨道/粒子重型炮弹（Boss 可躲避）
    ciphers: ciphersSrc.map(c => ({ id: c.id, x: c.x, y: c.y, r: c.r, prog: 0, done: false, locked: false, workers: 0 })),
    ciphersDone: 0,
    shrines: shrinesSrc.map(s => ({
      id: s.id, x: s.x, y: s.y, r: s.r,
      active: (opts.shrineInitialAt ?? BOSS_MODE.shrineInitialAt) <= 0,
      nextAt: opts.shrineInitialAt ?? BOSS_MODE.shrineInitialAt,
      capTeam: -1, prog: 0,
    })),
    crystals: crystalsSrc.map(c => ({ id: c.id, x: c.x, y: c.y, theme: c.theme || 'crystal', uid: 0, respawnAt: 0 })),
    walls: [
      ...dWallsSrc.map(wl => ({ id: wl.id, x: wl.x, y: wl.y, r: wl.r, w: wl.w || 0, h: wl.h || 0, sub: wl.sub || 'wall', seal: false, hp: tier.wallHp, maxHp: tier.wallHp, uid: 0, broken: false, fortifiedUntil: 0 })),
      ...sWallsSrc.map(wl => ({ id: wl.id, x: wl.x, y: wl.y, r: wl.r, w: wl.w || 0, h: wl.h || 0, sub: wl.sub || 'seal', seal: true, hp: tier.sealWallHp, maxHp: tier.sealWallHp, uid: 0, broken: false, fortifiedUntil: 0 })),
    ],
    nextPowerupAt: opts.powerupInterval ?? BOSS_MODE.powerupInterval,
    powerupInterval: opts.powerupInterval ?? BOSS_MODE.powerupInterval,
    powerups: [],
    fog: initCleanerFog(sanctuary, fogSpan),
  };
}

/** 开局生成地图中心稳定核心、6 面可破坏墙、4 处边缘深渊封印墙、4 熔核晶柱，以及 0~80s 侦察期 5 台侦察机器人 */
export function spawnBossMapEntities(w) {
  const b = w.boss;
  if (!b) return;

  // 1. 地图中心 (0, 0) 稳定核心（归属清除者阵营 teamId=1，仅 Boss/裂隙怪可攻击；锁闭或护盾期无敌）
  const coreU = {
    id: w.nextId++, kind: 'stabilityCore', npc: true, fixed: true, structure: true, teamId: 1, heroId: 'core',
    x: 0, y: 0, facing: 0, radius: BOSS_MODE.coreRadius,
    maxHp: b.core.maxHp, hp: b.core.maxHp, baseMaxHp: b.core.maxHp,
    baseSpeed: 0, baseTenacity: 1, invuln: !b.core.unlocked, statuses: [], shields: [],
    flags: { canMove: false, moveSpeed: 0, damageTakenMult: 1, untargetable: !b.core.unlocked },
    cds: { basic: 0, s1: 0, s2: 0, s3: 0, sp: 0 }, cdMax: { basic: 1, s1: 1, s2: 1, s3: 1, sp: 1 },
    cast: null, dash: null, forced: null, combo: { idx: 0, timer: 0 }, move: { x: 0, y: 0 }, aim: { x: 1, y: 0 },
    bufQ: [], dr: { count: 0, timer: 0 }, dead: false, stats: { dmg: 0 }, augments: [],
  };
  b.core.uid = coreU.id;
  w.units.push(coreU);

  // 2. 可破坏墙体 + 边缘深渊封印墙
  for (const wl of b.walls) {
    spawnWallEntity(w, wl, wl.maxHp);
  }

  // 3. 4 处熔核晶柱
  for (const c of b.crystals) spawnCrystalEntity(w, c);

  // 4. 开局 0~80s 侦察期：Boss 本体隐藏无敌，刷出 5 台可切换小型侦察机器人
  const bossU = w.units.find(u => u.isBossHero && !u.npc);
  if (b.reconActive && bossU) {
    bossU.reconHidden = true;
    bossU.invuln = true;
    bossU.x = 0; bossU.y = -2050;
    recompute(w, bossU);
    for (const d of b.drones) spawnDroneEntity(w, d);
  }
}

export function spawnWallEntity(w, wl, hp) {
  wl.broken = false;
  wl.hp = Math.round(hp);
  if (wl.w && wl.h && w.map.rectWalls) {
    if (!w.map.rectWalls.some(p => p.wallId === wl.id)) {
      w.map.rectWalls.push({ x: wl.x, y: wl.y, w: wl.w, h: wl.h, wallId: wl.id, seal: wl.seal, sub: wl.sub });
      invalidateNavGrid(w.map);
    }
  } else if (!w.map.pillars.some(p => p.wallId === wl.id)) {
    w.map.pillars.push({ x: wl.x, y: wl.y, r: wl.r, wallId: wl.id, seal: wl.seal });
    invalidatePillarGrid(w.map);
    invalidateNavGrid(w.map);
  }
  const u = {
    id: w.nextId++, kind: 'wall', wallId: wl.id, seal: wl.seal, npc: true, fixed: true, teamId: 2, heroId: 'wall',
    x: wl.x, y: wl.y, facing: 0, radius: wl.r,
    maxHp: wl.maxHp, hp: wl.hp, baseMaxHp: wl.maxHp,
    baseSpeed: 0, baseTenacity: 1, statuses: [], shields: [],
    flags: { canMove: false, moveSpeed: 0, damageTakenMult: 1, untargetable: false },
    cds: { basic: 0, s1: 0, s2: 0, s3: 0, sp: 0 }, cdMax: { basic: 1, s1: 1, s2: 1, s3: 1, sp: 1 },
    cast: null, dash: null, forced: null, combo: { idx: 0, timer: 0 }, move: { x: 0, y: 0 }, aim: { x: 1, y: 0 },
    bufQ: [], dr: { count: 0, timer: 0 }, dead: false, stats: { dmg: 0 }, augments: [],
  };
  wl.uid = u.id;
  w.units.push(u);
  return u;
}

function spawnCrystalEntity(w, c) {
  c.respawnAt = 0;
  const u = {
    id: w.nextId++, kind: 'crystal', crystalId: c.id, npc: true, fixed: true, teamId: 2, heroId: 'crystal',
    x: c.x, y: c.y, facing: 0, radius: BOSS_MODE.crystalRadius,
    maxHp: BOSS_MODE.crystalHp, hp: BOSS_MODE.crystalHp, baseMaxHp: BOSS_MODE.crystalHp,
    baseSpeed: 0, baseTenacity: 1, statuses: [], shields: [],
    flags: { canMove: false, moveSpeed: 0, damageTakenMult: 1, untargetable: false },
    cds: { basic: 0, s1: 0, s2: 0, s3: 0, sp: 0 }, cdMax: { basic: 1, s1: 1, s2: 1, s3: 1, sp: 1 },
    cast: null, dash: null, forced: null, combo: { idx: 0, timer: 0 }, move: { x: 0, y: 0 }, aim: { x: 1, y: 0 },
    bufQ: [], dr: { count: 0, timer: 0 }, dead: false, stats: { dmg: 0 }, augments: [],
  };
  c.uid = u.id;
  w.units.push(u);
}

function spawnDroneEntity(w, d) {
  d.respawnAt = 0;
  const u = {
    id: w.nextId++, kind: 'reconDrone', droneId: d.id, npc: true, teamId: 0, heroId: 'drone',
    x: d.x, y: d.y, facing: 0, radius: BOSS_EXT.droneRadius,
    maxHp: BOSS_EXT.droneHp, hp: BOSS_EXT.droneHp, baseMaxHp: BOSS_EXT.droneHp,
    baseSpeed: BOSS_EXT.droneSpeed, baseTenacity: 0.2, statuses: [], shields: [],
    flags: { canMove: true, moveSpeed: BOSS_EXT.droneSpeed, damageTakenMult: 1 },
    cds: { basic: 0, s1: 0, s2: 0, s3: 0, sp: 0 }, cdMax: { basic: 1, s1: 1, s2: 1, s3: 1, sp: 1 },
    cast: null, dash: null, forced: null, combo: { idx: 0, timer: 0 }, move: { x: 0, y: 0 }, aim: { x: 1, y: 0 },
    bufQ: [], dr: { count: 0, timer: 0 }, dead: false, stats: { dmg: 0 }, augments: [],
  };
  d.uid = u.id;
  recompute(w, u);
  w.units.push(u);
}

/** Boss 玩家切换当前操控的侦察机器人（0~4，或 'next' 轮切存活机器人） */
export function switchReconDrone(w, idxOrNext) {
  const b = w.boss;
  if (!b || !b.reconActive) return false;
  const aliveIds = b.drones.filter(d => d.uid && w.units.some(u => u.id === d.uid && !u.dead)).map(d => d.id);
  if (!aliveIds.length) return false;
  if (idxOrNext === 'next') {
    const pos = aliveIds.indexOf(b.activeDrone);
    b.activeDrone = aliveIds[(pos + 1) % aliveIds.length];
    return true;
  }
  const idx = idxOrNext | 0;
  if (aliveIds.includes(idx)) { b.activeDrone = idx; return true; }
  return false;
}

/** 80 秒结束：回收全部侦察机器人，Boss 本体正式降临登场 */
export function descendBoss(w) {
  const b = w.boss;
  if (!b || !b.reconActive) return;
  b.reconActive = false;
  // 移除全部侦察机器人
  w.units = w.units.filter(u => u.kind !== 'reconDrone');
  for (const d of b.drones) { d.uid = 0; d.respawnAt = 0; }
  const bossU = w.units.find(u => u.isBossHero && !u.npc);
  if (bossU) {
    bossU.reconHidden = false;
    bossU.invuln = false;
    bossU.x = b.isLab ? BOSS_LAB.bossDescendPos.x : 0; bossU.y = b.isLab ? BOSS_LAB.bossDescendPos.y : -320;
    recompute(w, bossU);
    // 每提前揭露 1 名清除者，获 +3% 移速（20s）情报加成
    if (b.preRevealed > 0) {
      applyStatus(w, bossU, { type: 'haste', key: 'bossIntel', dur: BOSS_EXT.intelDur, pct: b.preRevealed * BOSS_EXT.intelMsPerReveal, src: bossU.id });
    }
    emit(w, { e: 'bossDescend', u: bossU.id, x: Math.round(bossU.x), y: Math.round(bossU.y), rev: b.preRevealed });
  }
}

/** 熔核晶柱被打爆 */
export function onCrystalDestroyed(w, crystal, src) {
  if (!w.boss || !crystal || crystal.kind !== 'crystal') return;
  const slot = w.boss.crystals.find(c => c.id === crystal.crystalId);
  if (slot) { slot.uid = 0; slot.respawnAt = w.time + BOSS_MODE.crystalRespawn; }
  const srcTeam = src ? src.teamId : -1;
  const rad = BOSS_MODE.crystalBoomR;
  for (const u of w.units) {
    if (u.dead || u.kind === 'crystal' || u.kind === 'wall' || u.kind === 'stabilityCore' || u.flags.untargetable || u.inSafe) continue;
    if (srcTeam >= 0 && u.teamId === srcTeam) continue;
    if (Math.hypot(u.x - crystal.x, u.y - crystal.y) <= rad + u.radius) {
      w.fx.dealDamage(w, src || crystal, u, BOSS_MODE.crystalBoomDmg, 'magic', { kind: 'crystalBoom', bossBonus: true });
      applyStatus(w, u, { type: 'stun', dur: BOSS_MODE.crystalBoomStun, src: src ? src.id : null });
      if (slot && slot.theme === 'cryo') applyStatus(w, u, { type: 'slow', key: 'cryoBlast', dur: 2.5, pct: 0.42, src: src ? src.id : null });
    }
  }
  emit(w, { e: 'crystalBoom', x: Math.round(crystal.x), y: Math.round(crystal.y), r: rad, tm: srcTeam, cryo: (slot && slot.theme === 'cryo') ? 1 : 0 });
}

/** 可破坏墙体 / 边缘深渊封印墙被击碎：立刻解除碰撞；深渊封印墙破封刷出 2 只裂隙噬魂兽攻击清除者 */
export function onWallDestroyed(w, wallUnit, src) {
  if (!w.boss || !wallUnit || wallUnit.kind !== 'wall') return;
  const wl = w.boss.walls.find(x => x.id === wallUnit.wallId);
  if (wl) { wl.broken = true; wl.hp = 0; wl.uid = 0; wl.fortifiedUntil = 0; }
  w.map.pillars = w.map.pillars.filter(p => p.wallId !== wallUnit.wallId);
  if (w.map.rectWalls) w.map.rectWalls = w.map.rectWalls.filter(p => p.wallId !== wallUnit.wallId);
  invalidatePillarGrid(w.map);
  invalidateNavGrid(w.map);
  emit(w, { e: 'wallBreak', id: wallUnit.wallId, x: Math.round(wallUnit.x), y: Math.round(wallUnit.y), r: wallUnit.radius, seal: wallUnit.seal ? 1 : 0 });
  if (wallUnit.seal) {
    const scale = w.boss.tier.buffScale || 1;
    const hp = Math.round(BOSS_MODE.fiendBaseHp * scale);
    const dmg = Math.round(BOSS_MODE.fiendBaseDmg * (0.85 + 0.15 * scale));
    const dirIn = norm(-wallUnit.x, -wallUnit.y);
    for (let i = 0; i < BOSS_MODE.fiendCount; i++) {
      const ang = Math.atan2(dirIn.y, dirIn.x) + (i === 0 ? -0.45 : 0.45);
      const fx = wallUnit.x + Math.cos(ang) * 90, fy = wallUnit.y + Math.sin(ang) * 90;
      const fiend = {
        id: w.nextId++, kind: 'riftFiend', npc: true, teamId: 0, heroId: 'riftFiend',
        x: fx, y: fy, facing: ang, radius: 22, maxHp: hp, hp, baseMaxHp: hp,
        baseSpeed: BOSS_MODE.fiendSpeed, baseTenacity: 0.2, statuses: [], shields: [],
        flags: { canMove: true, moveSpeed: BOSS_MODE.fiendSpeed, damageTakenMult: 1 },
        cds: { basic: 0, s1: 0, s2: 0, s3: 0, sp: 0 }, cdMax: { basic: 1, s1: 1, s2: 1, s3: 1, sp: 1 },
        cast: null, dash: null, forced: null, combo: { idx: 0, timer: 0 }, move: { x: 0, y: 0 }, aim: { x: Math.cos(ang), y: Math.sin(ang) },
        bufQ: [], dr: { count: 0, timer: 0 }, dead: false, stats: { dmg: 0 }, augments: [],
        fiendDmg: dmg, atkCd: 0.3,
      };
      recompute(w, fiend);
      w.units.push(fiend);
    }
    emit(w, { e: 'sealBreak', id: wallUnit.wallId, x: Math.round(wallUnit.x), y: Math.round(wallUnit.y), n: BOSS_MODE.fiendCount });
  }
}

function spawnPowerup(w) {
  const b = w.boss;
  if (!b || b.powerups.length >= BOSS_MODE.powerupMax) return;
  const spec = BOSS_MODE.powerups[rndInt(w, BOSS_MODE.powerups.length)];
  let px = 420, py = 420;
  for (let tries = 0; tries < 20; tries++) {
    const a = (rndInt(w, 360) * Math.PI) / 180;
    const rad = 420 + rndInt(w, 1280);
    const tx = Math.round(Math.cos(a) * rad), ty = Math.round(Math.sin(a) * rad);
    const blocked = w.map.pillars.some(pl => Math.hypot(tx - pl.x, ty - pl.y) < pl.r + 75) || (w.map.rectWalls && w.map.rectWalls.some(rw => Math.abs(tx - rw.x) < rw.w * 0.5 + 75 && Math.abs(ty - rw.y) < rw.h * 0.5 + 75));
    if (!blocked) { px = tx; py = ty; break; }
  }
  const pu = { id: w.nextId++, kind: spec.id, name: spec.name, x: px, y: py, r: BOSS_MODE.powerupPickupR };
  b.powerups.push(pu);
  emit(w, { e: 'puSpawn', id: pu.id, k: pu.kind, x: pu.x, y: pu.y });
}

function applyPowerup(w, u, pu) {
  const bossU = w.units.find(x => x.isBossHero && !x.dead && !x.reconHidden);
  const spec = BOSS_MODE.powerups.find(p => p.id === pu.kind);
  if (!spec) return;
  if (pu.kind === 'orbitalStrike' && bossU) {
    w.fx.dealDamage(w, u, bossU, spec.dmg, 'true', { kind: 'powerup', bossBonus: true });
    emit(w, { e: 'puTrigger', k: pu.kind, u: u.id, x: Math.round(u.x), y: Math.round(u.y), tx: Math.round(bossU.x), ty: Math.round(bossU.y) });
  } else if (pu.kind === 'squadAegis') {
    for (const a of w.units) {
      if (a.dead || a.npc || a.teamId !== 1) continue;
      addShield(w, a, spec.shield, spec.shieldDur, 'puAegis');
      applyStatus(w, a, { type: 'haste', key: 'puHaste', dur: spec.hasteDur, pct: spec.haste, src: u.id });
    }
    emit(w, { e: 'puTrigger', k: pu.kind, u: u.id, x: Math.round(u.x), y: Math.round(u.y) });
  } else if (pu.kind === 'overclock') {
    for (const s of ['s1', 's2', 's3']) u.cds[s] = 0;
    u.overclockUntil = w.time + spec.dur;
    recompute(w, u);
    emit(w, { e: 'puTrigger', k: pu.kind, u: u.id, x: Math.round(u.x), y: Math.round(u.y) });
  } else if (pu.kind === 'mendPulse') {
    for (const a of w.units) {
      if (a.dead || a.npc || a.teamId !== 1) continue;
      if (Math.hypot(a.x - u.x, a.y - u.y) <= spec.radius) {
        a.hp = Math.min(a.maxHp, a.hp + spec.heal);
        cleanse(w, a);
        emit(w, { e: 'heal', u: a.id, a: spec.heal });
      }
    }
    emit(w, { e: 'puTrigger', k: pu.kind, u: u.id, x: Math.round(u.x), y: Math.round(u.y), r: spec.radius });
  }
}

/** 每帧推进全部 Boss 地图交互机关 */
export function updateBossMap(w, dt) {
  const b = w.boss;
  if (!b) return;
  const rt = w.match.roundTime;
  const heroes = w.units.filter(u => !u.npc && !u.dead);
  const bossU = heroes.find(u => u.isBossHero && !u.reconHidden) || null;
  const slayers = heroes.filter(u => u.teamId === 1);

  // 1. 0~80s 侦察潜伏期与 5 台可切换侦察机器人
  if (b.reconActive) {
    if (rt >= b.reconDur - 1e-6) {
      descendBoss(w);
    } else {
      // 将 Boss 玩家移动输入转发给当前选中的侦察机器人
      const bossSlot = w.players.findIndex(p => p.teamId === 0);
      const inp = bossSlot >= 0 ? w.inputs[bossSlot] : null;
      for (const d of b.drones) {
        let du = d.uid ? w.units.find(u => u.id === d.uid && !u.dead) : null;
        if (!du) {
          if (d.uid) { d.uid = 0; d.respawnAt = w.time + BOSS_EXT.droneRespawn; }
          if (d.respawnAt > 0 && w.time >= d.respawnAt) spawnDroneEntity(w, d);
          continue;
        }
        if (d.id === b.activeDrone && inp) {
          const mv = norm(Number(inp.mx) || 0, Number(inp.my) || 0);
          du.move = { x: mv.x * Math.min(1, mv.d), y: mv.y * Math.min(1, mv.d) };
          if (mv.d > 0.1) du.facing = Math.atan2(mv.y, mv.x);
        } else {
          du.move = { x: 0, y: 0 };
        }
      }
      // 如果当前机器人被摧毁，自动切到下一台存活机器人
      const curAlive = b.drones.some(d => d.id === b.activeDrone && d.uid && w.units.some(u => u.id === d.uid && !u.dead));
      if (!curAlive) switchReconDrone(w, 'next');
    }
  }

  // 1b. 清除者团队共享地形探索迷雾点亮（任意清除者走近 580px 永久点亮）
  if (b.fog) { for (const s of slayers) revealFogAt(b.fog, s.x, s.y, BOSS_EXT.cleanerVision, b.fogSpan); }

  // 2. 图外安全庇护所（清除者回血 12%/s + 状态标记）& 隐身草丛 + 星能风道
  for (const u of heroes) {
    u.inSafe = u.teamId === 1 && inSanctuary(u.x, u.y, b.sanctuary);
    u.inWind = inWindTunnel(u.x, u.y, b.windTunnels);
    if (u.inSafe) {
      u.safeHealT = (u.safeHealT || 0) + dt;
      if (u.safeHealT >= 0.5) {
        u.safeHealT -= 0.5;
        if (u.hp < u.maxHp) {
          const h = Math.round(u.maxHp * BOSS_MODE.sanctuary.healPerSecPct * 0.5);
          u.hp = Math.min(u.maxHp, u.hp + h);
          emit(w, { e: 'heal', u: u.id, a: h });
        }
      }
    } else u.safeHealT = 0;

    // 外围隐身草丛（战术信标侦测期间无法隐身）
    const scanned = b.scanUntil && w.time <= b.scanUntil;
    const bi = brushAt(w.map, u.x, u.y);
    if (!scanned && bi >= 0 && w.time - (u.lastAtk || -99) > 1.2) {
      const revealed = heroes.some(e => e.teamId !== u.teamId && !e.reconHidden && Math.hypot(e.x - u.x, e.y - u.y) <= 260);
      u.hid = !revealed;
    } else u.hid = false;
  }

  // 3. 清除者身份迷雾与视野侦察揭露（5 台侦察机器人视野 520 / Boss 降临后视野 780）
  const activeDrones = b.reconActive ? w.units.filter(u => u.kind === 'reconDrone' && !u.dead) : [];
  for (const s of slayers) {
    const pl = w.players[s.playerSlot];
    if (!pl || pl.revealed || s.inSafe || s.hid) continue;
    let spotted = false;
    for (const d of activeDrones) {
      if (Math.hypot(s.x - d.x, s.y - d.y) <= BOSS_EXT.droneVision) { spotted = true; break; }
    }
    if (!spotted && bossU && Math.hypot(s.x - bossU.x, s.y - bossU.y) <= BOSS_EXT.bossVision) spotted = true;
    if (spotted) {
      pl.revealed = true;
      if (b.reconActive) b.preRevealed++;
      emit(w, { e: 'idReveal', s: pl.slot, h: pl.heroId, n: pl.name });
    }
  }

  // 4. 地图中心稳定核心解锁与护盾状态同步
  const coreU = b.core.uid ? w.units.find(u => u.id === b.core.uid) : null;
  if (!b.core.unlocked && rt >= b.core.unlockAt - 1e-6) {
    b.core.unlocked = true;
    emit(w, { e: 'coreUnlock' });
  }
  const coreProtected = !b.core.unlocked || w.time < b.core.shieldUntil || w.time < b.core.relockUntil;
  if (coreU) {
    coreU.invuln = coreProtected;
    coreU.flags.untargetable = coreProtected;
    b.core.hp = Math.max(0, Math.round(coreU.hp));
  }

  // 5. 4 座四角护盾锚点机关（仅在核心已暴露且未受保护、全局过载结束后可由清除者站圈 1.5s 激活）
  for (const py of b.pylons) {
    const avail = b.core.unlocked && w.time >= b.core.shieldUntil && w.time >= b.core.relockUntil && w.time >= py.cdUntil && w.time >= b.pylonGlobalLockUntil;
    if (!avail) { py.prog = 0; continue; }
    const capper = slayers.find(s => !s.flags.stunned && Math.hypot(s.x - py.x, s.y - py.y) <= py.r + s.radius * 0.4);
    if (!capper) { py.prog = 0; continue; }
    py.prog += dt / BOSS_MODE.pylonCapTime;
    if (py.prog >= 1 - 1e-6) {
      py.prog = 0;
      b.core.shieldUntil = w.time + BOSS_MODE.pylonShieldDur;
      py.cdUntil = b.core.shieldUntil + BOSS_MODE.pylonCd;
      b.pylonGlobalLockUntil = b.core.shieldUntil + BOSS_MODE.pylonGlobalLock;
      emit(w, { e: 'pylonAct', id: py.id, x: py.x, y: py.y, dur: BOSS_MODE.pylonShieldDur });
    }
  }

  // 6. 9 台核心破译台（单人 90s，多人协同加速；单局最多完成 6 台，之后其余 3 台自动锁闭）
  for (const ci of b.ciphers) {
    if (ci.done || ci.locked) { ci.workers = 0; continue; }
    if (b.ciphersDone >= BOSS_EXT.cipherMaxDone) { ci.locked = true; ci.workers = 0; continue; }
    const workers = slayers.filter(s => Math.hypot(s.x - ci.x, s.y - ci.y) <= ci.r + s.radius * 0.4);
    ci.workers = workers.length;
    const bossNear = bossU && Math.hypot(bossU.x - ci.x, bossU.y - ci.y) <= ci.r + bossU.radius;
    if (workers.length > 0 && !bossNear) {
      const n = workers.length;
      const mult = n === 1 ? 1.0 : n === 2 ? 1.65 : 2.2 + 0.4 * (n - 3);
      ci.prog = Math.min(1, ci.prog + (dt * mult) / BOSS_EXT.cipherSoloTime);
      if (ci.prog >= 1 - 1e-6) {
        ci.prog = 1; ci.done = true; ci.workers = 0;
        b.ciphersDone++;
        if (!b.core.unlocked) {
          b.core.unlockAt += BOSS_EXT.cipherExtendSec;
        } else {
          b.core.relockUntil = Math.max(b.core.relockUntil, w.time + BOSS_EXT.cipherRelockSec);
          if (coreU && !coreU.dead) {
            coreU.hp = Math.min(coreU.maxHp, coreU.hp + Math.round(coreU.maxHp * BOSS_EXT.cipherCoreHealPct));
            b.core.hp = Math.round(coreU.hp);
          }
        }
        emit(w, { e: 'cipherDone', id: ci.id, x: ci.x, y: ci.y, done: b.ciphersDone, max: BOSS_EXT.cipherMaxDone });
        // 达到 6 台上限，剩余 3 台立即锁闭
        if (b.ciphersDone >= BOSS_EXT.cipherMaxDone) {
          for (const other of b.ciphers) if (!other.done) other.locked = true;
        }
      }
    } else if (bossNear && workers.length === 0 && ci.prog > 0) {
      ci.prog = Math.max(0, ci.prog - (dt * BOSS_EXT.cipherBossDrain) / BOSS_EXT.cipherSoloTime);
    }
  }

  // 7. 4 座轨道蓄能炮台（Boss 降临后可用：清除者停留 3.5s 装弹 → 1.0s 激光预警 → 发射可躲避重型炮弹 → 22s CD）
  for (const tu of b.turrets) {
    if (tu.warn) {
      tu.warn.t += dt;
      if (tu.warn.t >= BOSS_EXT.turretWarn) {
        const dir = norm(tu.warn.tx - tu.x, tu.warn.ty - tu.y);
        b.shells.push({
          id: w.nextId++, x: tu.x, y: tu.y, tx: tu.warn.tx, ty: tu.warn.ty,
          dx: dir.x, dy: dir.y, dist: Math.hypot(tu.warn.tx - tu.x, tu.warn.ty - tu.y), travel: 0,
          ownerId: tu.warn.ownerId,
        });
        emit(w, { e: 'turretFire', id: tu.id, x: tu.x, y: tu.y, tx: Math.round(tu.warn.tx), ty: Math.round(tu.warn.ty) });
        tu.warn = null;
        tu.cdUntil = w.time + BOSS_EXT.turretCd;
      }
      continue;
    }
    if (!bossU || w.time < tu.cdUntil) { tu.load = 0; continue; }
    const loader = slayers.find(s => Math.hypot(s.x - tu.x, s.y - tu.y) <= tu.r + s.radius * 0.4);
    if (loader) {
      tu.load = Math.min(1, tu.load + dt / BOSS_EXT.turretLoadTime);
      if (tu.load >= 1 - 1e-6) {
        tu.load = 0;
        tu.warn = { tx: bossU.x, ty: bossU.y, t: 0, ownerId: loader.id };
        emit(w, { e: 'turretWarn', id: tu.id, x: tu.x, y: tu.y, tx: Math.round(bossU.x), ty: Math.round(bossU.y) });
      }
    } else if (tu.load > 0) {
      tu.load = Math.max(0, tu.load - dt * 0.25);
    }
  }
  const keepShells = [];
  for (const sh of b.shells) {
    const step = BOSS_EXT.turretShellSpeed * dt;
    sh.x += sh.dx * step; sh.y += sh.dy * step; sh.travel += step;
    if (sh.travel >= sh.dist - 1e-6) {
      const shooter = w.units.find(u => u.id === sh.ownerId) || slayers[0];
      if (bossU && !bossU.dead && Math.hypot(bossU.x - sh.tx, bossU.y - sh.ty) <= BOSS_EXT.turretShellR + bossU.radius) {
        w.fx.dealDamage(w, shooter, bossU, BOSS_EXT.turretDmg, 'magic', { kind: 'turretShell' });
        applyStatus(w, bossU, { type: 'stun', dur: BOSS_EXT.turretStun, src: shooter ? shooter.id : null });
      }
      emit(w, { e: 'turretBoom', x: Math.round(sh.tx), y: Math.round(sh.ty), r: BOSS_EXT.turretShellR });
    } else keepShells.push(sh);
  }
  b.shells = keepShells;

  // 7.5 实验室重型电动铁门（踩踏门旁开关落锁封路 6s，到期自动开启并进入 16s 冷却，闭合瞬间轻推门缝单位绝不卡模）
  if (b.ironDoors && b.ironDoors.length) {
    for (const dr of b.ironDoors) {
      if (dr.closed && w.time >= dr.closedUntil - 1e-6) {
        dr.closed = false;
        if (w.map.rectWalls) w.map.rectWalls = w.map.rectWalls.filter(rw => rw.doorId !== dr.id);
        invalidateNavGrid(w.map);
        emit(w, { e: 'ironDoor', id: dr.id, open: 1, x: dr.x, y: dr.y });
      } else if (!dr.closed && w.time >= dr.cdUntil - 1e-6) {
        let triggered = false;
        for (const u of heroes) {
          if (u.reconHidden) continue;
          for (const sw of dr.sw) {
            if (Math.hypot(u.x - sw.x, u.y - sw.y) <= BOSS_LAB.ironDoorSwitchR + u.radius * 0.4) { triggered = true; break; }
          }
          if (triggered) break;
        }
        if (triggered) {
          dr.closed = true;
          dr.closedUntil = w.time + BOSS_LAB.ironDoorDur;
          dr.cdUntil = dr.closedUntil + BOSS_LAB.ironDoorCd;
          if (w.map.rectWalls) w.map.rectWalls.push({ x: dr.x, y: dr.y, w: dr.w, h: dr.h, doorId: dr.id });
          invalidateNavGrid(w.map);
          // 将恰好站在门缝里的单位轻推到最近安全侧，绝不卡模
          const hx = dr.w * 0.5, hy = dr.h * 0.5;
          for (const u of w.units) {
            if (u.dead || u.fixed || u.reconHidden) continue;
            if (Math.abs(u.x - dr.x) < hx + u.radius + 4 && Math.abs(u.y - dr.y) < hy + u.radius + 4) {
              if (dr.axis === 'h') u.y = dr.y + (u.y >= dr.y ? 1 : -1) * (hy + u.radius + 10);
              else u.x = dr.x + (u.x >= dr.x ? 1 : -1) * (hx + u.radius + 10);
              resolveStatic(w.map, u);
            }
          }
          emit(w, { e: 'ironDoor', id: dr.id, open: 0, x: dr.x, y: dr.y, w: dr.w, h: dr.h });
        }
      }
    }
  }

  // 8. 4 处弹射跃迁踏板（双方可用）
  for (const u of heroes) {
    if (u.reconHidden || u.dash || w.time < (u.padCdUntil || 0)) continue;
    for (const pd of b.launchPads) {
      if (Math.hypot(u.x - pd.x, u.y - pd.y) <= pd.r + u.radius * 0.4) {
        u.padCdUntil = w.time + BOSS_MODE.launchCd;
        u.dash = { kind: 'launchPad', dirX: pd.dx, dirY: pd.dy, speed: BOSS_MODE.launchSpeed, remaining: BOSS_MODE.launchDist, ghost: true };
        applyStatus(w, u, { type: 'haste', key: 'padHaste', dur: 2.5, pct: 0.20, src: u.id });
        emit(w, { e: 'padLaunch', u: u.id, x: pd.x, y: pd.y, dx: pd.dx, dy: pd.dy });
        break;
      }
    }
  }

  // 9. 2 对对角跃迁传送门
  for (const u of heroes) {
    if (u.reconHidden || w.time < (u.portalCdUntil || 0)) { u.portalT = 0; continue; }
    let inP = null;
    for (const pt of b.portals) {
      if (Math.hypot(u.x - pt.x, u.y - pt.y) <= pt.r + u.radius * 0.4) { inP = pt; break; }
    }
    if (!inP) { u.portalT = 0; u.portalId = -1; continue; }
    if (u.portalId !== inP.id) { u.portalId = inP.id; u.portalT = 0; }
    u.portalT += dt;
    if (u.portalT >= BOSS_MODE.portalDelay - 1e-6) {
      const dst = b.portals[inP.pair];
      const x0 = Math.round(u.x), y0 = Math.round(u.y);
      u.x = dst.x; u.y = dst.y;
      u.portalT = 0; u.portalId = -1;
      u.portalCdUntil = w.time + BOSS_MODE.portalCd;
      u.dash = null;
      emit(w, { e: 'portalUse', u: u.id, x0, y0, x1: dst.x, y1: dst.y, tm: u.teamId });
    }
  }

  // 10. 2 座超载能量圣坛
  for (const sh of b.shrines) {
    if (!sh.active) {
      if (rt >= sh.nextAt - 1e-6) { sh.active = true; sh.prog = 0; sh.capTeam = -1; emit(w, { e: 'shrineSpawn', id: sh.id, x: sh.x, y: sh.y }); }
      continue;
    }
    const has0 = !!(bossU && Math.hypot(bossU.x - sh.x, bossU.y - sh.y) <= sh.r + bossU.radius * 0.5);
    const has1 = slayers.some(s => Math.hypot(s.x - sh.x, s.y - sh.y) <= sh.r + s.radius * 0.5);
    if (has0 && has1) continue;
    const team = has0 ? 0 : has1 ? 1 : -1;
    if (team < 0) { sh.prog = Math.max(0, sh.prog - dt * 0.4); if (sh.prog <= 0) sh.capTeam = -1; continue; }
    if (sh.capTeam !== team) { sh.capTeam = team; sh.prog = 0; }
    sh.prog += dt / BOSS_MODE.shrineCapTime;
    if (sh.prog >= 1 - 1e-6) {
      sh.active = false; sh.prog = 0; sh.capTeam = -1;
      sh.nextAt = rt + BOSS_MODE.shrineRespawn;
      if (team === 1) {
        for (const a of slayers) {
          const h = Math.round(a.maxHp * BOSS_MODE.shrineSlayerHealPct);
          a.hp = Math.min(a.maxHp, a.hp + h);
          applyStatus(w, a, { type: 'haste', key: 'shrineHaste', dur: 4.0, pct: 0.25, src: a.id });
          emit(w, { e: 'heal', u: a.id, a: h });
        }
        if (bossU && !bossU.dead) {
          w.fx.dealDamage(w, slayers[0] || bossU, bossU, BOSS_MODE.shrineSlayerBeamDmg, 'true', { kind: 'shrineBeam', bossBonus: true });
          bossU.weakMarkUntil = Math.max(bossU.weakMarkUntil || 0, w.time + 5.0);
          bossU.weakShred = Math.max(bossU.weakShred || 0, 0.25);
          bossU.weakTrue = Math.max(bossU.weakTrue || 0, 0.12);
        }
        emit(w, { e: 'shrineCap', id: sh.id, tm: 1, x: sh.x, y: sh.y, bx: bossU ? Math.round(bossU.x) : 0, by: bossU ? Math.round(bossU.y) : 0 });
      } else if (bossU && !bossU.dead) {
        const h = Math.round(bossU.maxHp * BOSS_MODE.shrineBossHealPct);
        bossU.hp = Math.min(bossU.maxHp, bossU.hp + h);
        emit(w, { e: 'heal', u: bossU.id, a: h });
        if (bossU.bossCharges) {
          for (const s of ['s1', 's2', 's3']) {
            const ch = bossU.bossCharges[s];
            if (ch && ch.cur < ch.max) { ch.cur++; if (ch.cur >= ch.max) ch.t = 0; }
          }
        }
        for (const e of slayers) {
          if (Math.hypot(e.x - sh.x, e.y - sh.y) <= 360 + e.radius) {
            w.fx.dealDamage(w, bossU, e, BOSS_MODE.shrineBossShockDmg, 'magic', { kind: 'shrineShock', bossBonus: true });
            const nd = norm(e.x - sh.x, e.y - sh.y);
            applyStatus(w, e, { type: 'knockback', dur: 0.28, src: bossU.id, data: { dirX: nd.x || 1, dirY: nd.y, dist: 220 } });
          }
        }
        emit(w, { e: 'shrineCap', id: sh.id, tm: 0, x: sh.x, y: sh.y });
      }
    }
  }

  // 11. 仅清除者可拾取的随机一次性强化技能
  if (rt >= b.nextPowerupAt - 1e-6) {
    b.nextPowerupAt = rt + b.powerupInterval;
    spawnPowerup(w);
  }
  if (b.powerups.length) {
    const remain = [];
    for (const pu of b.powerups) {
      const picker = slayers.find(u => !u.isBossHero && Math.hypot(u.x - pu.x, u.y - pu.y) <= pu.r + u.radius);
      if (picker) applyPowerup(w, picker, pu);
      else remain.push(pu);
    }
    b.powerups = remain;
  }

  // 12. 裂隙噬魂兽 AI
  for (const f of w.units) {
    if (f.kind !== 'riftFiend' || f.dead) continue;
    let best = null, bd = 1e9;
    for (const e of slayers) {
      if (e.inSafe) continue;
      const d = Math.hypot(e.x - f.x, e.y - f.y);
      if (d < bd) { bd = d; best = e; }
    }
    if (!best && coreU && !coreU.dead && !coreU.invuln) { best = coreU; bd = Math.hypot(coreU.x - f.x, coreU.y - f.y); }
    if (best) {
      const dir = norm(best.x - f.x, best.y - f.y);
      f.facing = Math.atan2(dir.y, dir.x);
      if (bd > f.radius + best.radius + 16) f.move = { x: dir.x, y: dir.y };
      else {
        f.move = { x: 0, y: 0 };
        f.atkCd -= dt;
        if (f.atkCd <= 0) {
          f.atkCd = 0.85;
          w.fx.dealDamage(w, f, best, f.fiendDmg, 'magic', { kind: 'fiendHit' });
          emit(w, { e: 'fiendHit', u: f.id, x: Math.round(best.x), y: Math.round(best.y) });
        }
      }
    } else f.move = { x: 0, y: 0 };
  }
  w.units = w.units.filter(u => !(u.kind === 'riftFiend' && u.dead));

  // 13. 同步墙体血量 & 晶柱 30s 再生
  for (const wl of b.walls) {
    if (!wl.broken && wl.uid) {
      const wu = w.units.find(u => u.id === wl.uid && !u.dead);
      if (wu) wl.hp = Math.round(wu.hp);
    }
  }
  for (const c of b.crystals) {
    if (!c.uid && c.respawnAt > 0 && w.time >= c.respawnAt) {
      spawnCrystalEntity(w, c);
      emit(w, { e: 'crystalSpawn', id: c.id, x: c.x, y: c.y });
    }
  }
}

/** 打包全部地图机关状态给前端渲染与小地图 */
export function bossMapSnap(w) {
  const b = w.boss;
  if (!b) return {};
  const rt = w.match.roundTime;
  return {
    mp: b.mapId || 'sanctum',
    fs: b.fogSpan || 4600,
    rc: b.reconActive ? 1 : 0,
    rcT: b.reconActive ? Math.max(0, Math.round((b.reconDur - rt) * 10) / 10) : 0,
    ad: b.activeDrone,
    dr: b.drones.map(d => {
      const du = d.uid ? w.units.find(u => u.id === d.uid && !u.dead) : null;
      return { id: d.id, x: du ? Math.round(du.x) : d.x, y: du ? Math.round(du.y) : d.y, hp: du ? Math.round(du.hp) : 0, cd: du ? 0 : Math.max(0, Math.round((d.respawnAt - w.time) * 10) / 10) };
    }),
    core: {
      hp: b.core.hp, mhp: b.core.maxHp, ul: b.core.unlocked ? 1 : 0,
      ulT: b.core.unlocked ? 0 : Math.max(0, Math.round((b.core.unlockAt - rt) * 10) / 10),
      shT: Math.max(0, Math.round((Math.max(b.core.shieldUntil, b.core.relockUntil) - w.time) * 10) / 10),
    },
    py: b.pylons.map(p => ({ id: p.id, x: p.x, y: p.y, r: p.r, pr: Math.round(p.prog * 100) / 100, cd: Math.max(0, Math.round((Math.max(p.cdUntil, b.pylonGlobalLockUntil) - w.time) * 10) / 10) })),
    tu: b.turrets.map(t => ({ id: t.id, x: t.x, y: t.y, r: t.r, ld: Math.round(t.load * 100) / 100, cd: Math.max(0, Math.round((t.cdUntil - w.time) * 10) / 10), wn: t.warn ? [Math.round(t.warn.tx), Math.round(t.warn.ty), Math.round((t.warn.t / BOSS_EXT.turretWarn) * 100) / 100] : null })),
    shl: b.shells.map(s => [Math.round(s.x), Math.round(s.y), Math.round(s.tx), Math.round(s.ty)]),
    ci: b.ciphers.map(c => ({ id: c.id, x: c.x, y: c.y, r: c.r, pr: Math.round(c.prog * 100) / 100, dn: c.done ? 1 : 0, lk: c.locked ? 1 : 0, wk: c.workers })),
    ciD: b.ciphersDone, ciM: BOSS_EXT.cipherMaxDone,
    sh: b.shrines.map(s => ({ id: s.id, x: s.x, y: s.y, r: s.r, ac: s.active ? 1 : 0, tm: s.capTeam, pr: Math.round(s.prog * 100) / 100, cd: s.active ? 0 : Math.max(0, Math.round((s.nextAt - rt) * 10) / 10) })),
    pu: b.powerups.map(p => ({ id: p.id, k: p.kind, x: p.x, y: p.y, r: p.r })),
    wl: b.walls.map(wl => ({ id: wl.id, x: wl.x, y: wl.y, r: wl.r, w: wl.w || 0, h: wl.h || 0, sb: wl.sub || 'wall', sl: wl.seal ? 1 : 0, hp: wl.hp, mhp: wl.maxHp, br: wl.broken ? 1 : 0, ft: wl.fortifiedUntil > w.time ? 1 : 0 })),
    id: (b.ironDoors || []).map(d => ({ id: d.id, x: d.x, y: d.y, w: d.w, h: d.h, ax: d.axis, cl: d.closed ? 1 : 0, t: d.closed ? Math.max(0, Math.round((d.closedUntil - w.time) * 10) / 10) : 0, cd: d.closed ? 0 : Math.max(0, Math.round((d.cdUntil - w.time) * 10) / 10), sw: d.sw })),
    cr: b.crystals.map(c => {
      const cu = c.uid ? w.units.find(u => u.id === c.uid && !u.dead) : null;
      return { id: c.id, x: c.x, y: c.y, th: c.theme || 'crystal', hp: cu ? Math.round(cu.hp) : 0, mhp: BOSS_MODE.crystalHp, cd: cu ? 0 : Math.max(0, Math.round((c.respawnAt - w.time) * 10) / 10) };
    }),
    fg: b.fog ? (() => { let s = ''; for (let i = 0; i < b.fog.length; i += 4) s += ((b.fog[i] ? 8 : 0) | (b.fog[i + 1] ? 4 : 0) | (b.fog[i + 2] ? 2 : 0) | (b.fog[i + 3] ? 1 : 0)).toString(16); return s; })() : '',
  };
}
