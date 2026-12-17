// 5v5「星陨峡谷」v1.12：6400 × 6400 斜向三路峡谷（左下蓝方 ↔ 右上红方）
// 坐标：中心 (0,0)，x 向右、y 向下。对称性：红方 = 蓝方坐标交换 (x,y)→(y,x)（沿河道轴 y=x 镜像）；
// 蓝方上半野区 = 下半野区沿中路轴 y=-x 镜像 (x,y)→(-y,-x)。所有数值可在此调整。
import { LANE } from './lane.js';
import { JUNGLE } from './jungle.js';

export const swapXY = p => ({ ...p, x: p.y, y: p.x });            // 蓝 → 红（同时保持路名不变）
const reflMid = p => ({ ...p, x: -p.y, y: -p.x });                 // 蓝方下半野区 → 蓝方上半野区
const rot = (a, d) => a + d;

export const RIFT = {
  hw: 3200, hh: 3200,
  laneOff: 2750,               // 边路中心线距中心
  crystal: { x: -2400, y: 2400 }, fountain: { x: -2850, y: 2850 },
  riverHalfW: 200,
  stealth: { reveal: 1.0, near: 230 },     // 草丛隐身：攻击 / 施法后显形 1 秒；敌方英雄贴近（或同草）可见
  pits: { dragon: { x: 1350, y: 1350, r: 360 }, herald: { x: -1350, y: -1350, r: 360 } },
};

// ---------- 地形（蓝方下半野区 Qbot 定义一次 → 镜像生成全图） ----------
const C = RIFT.crystal, D = RIFT.pits.dragon;
const arcPts = (cx, cy, R, a0, a1, step = 12) => { const n = Math.max(2, Math.round(Math.abs(a1 - a0) / step)); return Array.from({ length: n + 1 }, (_, i) => { const a = (a0 + (a1 - a0) * i / n) * Math.PI / 180; return { x: Math.round(cx + Math.cos(a) * R), y: Math.round(cy + Math.sin(a) * R) }; }); };
const midSide = (s0, s1) => [{ x: s0 + 262, y: -s0 + 262 }, { x: s1 + 262, y: -s1 + 262 }];   // 中路 Qbot 侧岩壁（距中线 370）
const QBOT = {
  walls: [
    { pts: [{ x: -1100, y: 2420 }, { x: -350, y: 2420 }], r: 48, k: 'cliff' },          // 下路内侧崖壁（两处野区入口）
    { pts: [{ x: 250, y: 2420 }, { x: 1300, y: 2420 }], r: 48, k: 'cliff' },
    { pts: [{ x: 1800, y: 2420 }, { x: 2420, y: 2420 }], r: 48, k: 'cliff' },           // 下路拐角（与红方镜像拼成 L 形）
    { pts: midSide(-1700, -1000), r: 46, k: 'cliff' },                                   // 中路两侧（留出入口）
    { pts: midSide(-600, -250), r: 46, k: 'cliff' },
    { pts: arcPts(C.x, C.y, 1000, -26, -4, 6), r: 50, k: 'base' },                      // 高地基座外沿
    { pts: arcPts(D.x, D.y, D.r, 73, 197, 10), r: 44, k: 'pit' },                        // 史诗坑外壁（面向己方野区，沿河道两侧开口）
  ],
  rocks: [
    { x: 200, y: 800, r: 110 }, { x: 650, y: 1800, r: 100 }, { x: 1350, y: 1950, r: 95 },
    { x: -1000, y: 2150, r: 105 }, { x: -150, y: 1250, r: 88 },
  ],
  brush: [
    { x: -50, y: 2580, rx: 160, ry: 70, a: 0 }, { x: 1550, y: 2580, rx: 150, ry: 66, a: 0 },     // 下路草丛
    { x: 700, y: 1060, rx: 130, ry: 70, a: 45 },                                                  // 河道草
    { x: -250, y: 1650, rx: 115, ry: 62, a: -30 },                                                // 野区草
    { x: -500, y: 1160, rx: 105, ry: 56, a: -45 },                                                // 中路侧草
  ],
};
const mirrorAll = (list, f) => list.concat(list.map(f));
const mapShape = (s, f) => s.pts ? { ...s, pts: s.pts.map(f) } : f(s);
const halfWalls = mirrorAll(QBOT.walls, s => mapShape(s, reflMid));
const halfRocks = mirrorAll(QBOT.rocks, reflMid);
const halfBrush = mirrorAll(QBOT.brush, b => ({ ...reflMid(b), a: -90 - b.a }));
export const RIFT_WALLS = mirrorAll(halfWalls, s => mapShape(s, swapXY));
export const RIFT_ROCKS = mirrorAll(halfRocks, swapXY).map((r, i) => ({ ...r, seed: i * 7919 + 13 }));
export const RIFT_BRUSH = mirrorAll(halfBrush, b => ({ ...swapXY(b), a: 90 - b.a }));

// ---------- 兵线 / 防御塔 / 水晶 ----------
const BLUE_TOWERS = [
  { lane: 'top', tier: 1, x: -2750, y: -700 }, { lane: 'top', tier: 2, x: -2750, y: 550 }, { lane: 'top', tier: 3, x: -2620, y: 1650 },
  { lane: 'mid', tier: 1, x: -750, y: 750 }, { lane: 'mid', tier: 2, x: -1250, y: 1250 }, { lane: 'mid', tier: 3, x: -1850, y: 1850 },
  { lane: 'bot', tier: 1, x: 700, y: 2750 }, { lane: 'bot', tier: 2, x: -550, y: 2750 }, { lane: 'bot', tier: 3, x: -1650, y: 2620 },
];
export const LANE5 = {
  ...LANE,
  hw: RIFT.hw, hh: RIFT.hh,
  lanes: ['top', 'mid', 'bot'], tiers: 3,
  xf: (t, p) => (t === 0 ? { x: p.x, y: p.y } : { x: p.y, y: p.x }),
  fountain: RIFT.fountain, crystal: RIFT.crystal,
  paths: {
    top: [{ x: -2650, y: 2150 }, { x: -2750, y: 1500 }, { x: -2750, y: -2750 }, { x: 1500, y: -2750 }, { x: 2150, y: -2650 }],
    mid: [{ x: -2150, y: 2150 }, { x: 2150, y: -2150 }],
    bot: [{ x: -2150, y: 2650 }, { x: -1500, y: 2750 }, { x: 2750, y: 2750 }, { x: 2750, y: -1500 }, { x: 2650, y: -2150 }],
  },
  towers: BLUE_TOWERS,
  waveInterval: 28, firstWave: 3, maxMinions: 150,
  tower: { ...LANE.tower, hp: [2300, 2700, 3000] },
  crystalStats: { ...LANE.crystalStats, hp: 4200 },
};

// ---------- 野区：每边 6 组 + 河道灵蟹 ×2 + 上坑裂谷先锋 + 下坑风暴龙王 ----------
export const JUNGLE5 = {
  ...JUNGLE,
  bigTypes: ['red', 'blue', 'alpha', 'raptorKing', 'crab', 'beetle', 'frog'],
  monsters: {
    ...JUNGLE.monsters,
    red:       { ...JUNGLE.monsters.red, name: '炽焰树魔', hp: 2100, scorch: { r: 85, windup: 0.5 } },          // 灼烧裂地：预警小圈
    blue:      { ...JUNGLE.monsters.blue, name: '秘法星灵巨像', hp: 1950, pulse: true },
    beetle:    { name: '石甲虫', hp: 1150, dmg: 40, range: 70, cd: 1.3, windup: 0.4, speed: 230, r: 32, gold: 60, xp: 70, split: { type: 'beetling', n: 2 } },
    beetling:  { name: '小石甲虫', hp: 380, dmg: 18, range: 60, cd: 1.1, windup: 0.3, speed: 270, r: 19, gold: 22, xp: 24 },
    frog:      { name: '雷沼巨蛙', hp: 1500, dmg: 64, range: 380, cd: 2.2, windup: 0.75, speed: 200, r: 34, gold: 95, xp: 110, ranged: true, spit: { r: 105, flight: 0.55, slow: 0.25, slowDur: 1.2 } },
  },
  camps: [   // 蓝方视角；红方由 swapXY 生成
    { id: 'red', name: '红 BUFF', x: 350, y: 1500, respawn: 90, mobs: [['red', 0, 0]] },
    { id: 'raptors', name: '赤羽喙鸟群', x: -550, y: 1850, mobs: [['raptorKing', 0, 0], ['chick', -60, -55], ['chick', 60, -55], ['chick', 0, 70]] },
    { id: 'frog', name: '雷沼巨蛙', x: 900, y: 2150, mobs: [['frog', 0, 0]] },
    { id: 'blue', name: '蓝 BUFF', x: -1500, y: -350, respawn: 90, mobs: [['blue', 0, 0]] },
    { id: 'wolves', name: '暗影三狼', x: -1850, y: 550, mobs: [['alpha', 0, 0], ['wolf', 60, -60], ['wolf', 60, 60]] },
    { id: 'beetles', name: '双石甲虫', x: -2150, y: -900, mobs: [['beetle', 0, 0], ['beetling', 70, 50]] },
  ],
  river: [
    { id: 'crab', name: '河道灵蟹', x: -850, y: -850, respawn: 75, patrol: 200, axis: { x: 0.7071, y: 0.7071 }, mobs: [['crab', 0, 0]] },
    { id: 'crab', name: '河道灵蟹', x: 850, y: 850, respawn: 75, patrol: 200, axis: { x: 0.7071, y: 0.7071 }, mobs: [['crab', 0, 0]] },
  ],
  crabZone: { r: 260, dur: 12, haste: 0.3 },
  dragon: {
    ...JUNGLE.dragon, name: '风暴龙王', x: D.x, y: D.y, firstSpawn: 180, respawn: 240, hp: 7600, aggroRadius: 300, leashRadius: 900,
    phase: { hpPct: 0.5, speed: 1.4, dmg: 1.25 },           // 阶段强化：半血后技能更快更痛
    reward: { ...JUNGLE.dragon.reward, gold: 200, xp: 260, buffDur: 120 },
  },
  herald: {
    name: '裂谷先锋', x: RIFT.pits.herald.x, y: RIFT.pits.herald.y, r: 58,
    firstSpawn: 120, respawn: 240, warnBefore: 15,
    hp: 5200, hpPerMin: 0.05, armor: 0.15,
    bite: { range: 150, dmg: 95, cd: 1.5, windup: 0.45 },
    charge: { every: 7, windup: 0.9, range: 420, deg: 70, dmg: 190, knock: 160 },   // 扇形冲撞（预警扇区）
    aggroRadius: 300, leashRadius: 900, regenOutOfCombat: 0.08,
    reward: { gold: 160, xp: 200, buffDur: 120, siege: 0.4 },                       // 「先锋破塔」：对防御塔 / 水晶伤害 +40%
  },
};
