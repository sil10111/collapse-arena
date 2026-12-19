import { BOSS_LAB } from './bossLab.js';
import { RIFT, RIFT_WALLS, RIFT_ROCKS, RIFT_BRUSH } from './rift.js';
// 地图配置：所有数值都可在此调整
// 坐标系：场地中心 (0,0)，x 向右、y 向下，单位为像素（px）

export const MAPS = {
  shatterRing: {
    id: 'shatterRing',
    name: '碎环试炼场',
    radius: 860,                       // 外墙半径 R0（物理墙，可触发撞墙）
    center: { x: 0, y: 0 },
    spawns: [{ x: -480, y: 0 }, { x: 480, y: 0 }],   // 队伍 0 / 队伍 1 出生点
    spawnSpacing: 90,                  // 3v3 预留：同队出生点间距
    // 4 根对称石柱：阻挡移动与弹道；被击退撞上会触发撞墙
    pillars: [
      { x: 270, y: 270, r: 58 }, { x: -270, y: 270, r: 58 },
      { x: 270, y: -270, r: 58 }, { x: -270, y: -270, r: 58 },
    ],
    wallSlamMinSpeed: 350,             // 撞墙判定最低速度（px/s）
    // 缩圈阶段：from/to 为回合内秒数，r0->r1 线性收缩，dps 为圈外真实伤害/秒
    shrink: [
      { from: 0,  to: 25, r0: 860, r1: 860, dps: 0 },
      { from: 25, to: 55, r0: 860, r1: 340, dps: 45 },   // 17.3 px/s
      { from: 55, to: 75, r0: 340, r1: 140, dps: 90 },   // 10.0 px/s
    ],
    zoneTickInterval: 0.5,             // 圈外伤害结算间隔（秒）：0.5s 一跳 = 22.5 / 45
    rune: {
      name: '锋芒符文',
      spawnAt: 18, x: 0, y: 0,         // 第 18 秒在中心刷新
      pickupRadius: 40,
      duration: 8,                     // 增益持续（秒）
      dmgBonus: 0.15,                  // +15% 伤害
      speedBonus: 0.12,                // +12% 移速
    },
  },
};

// 3v3「双线战场」v1.11：5000 × 2400 矩形地图。上下两条兵线（laneY ±880），中间约 1240px 野区：
// 岩壁（圆形岩柱拼接，沿用扫掠碰撞 / 撞墙判定）划分上半野区、下半野区、中轴河道与半包围龙王巢穴（左右两侧留入口）
const wall = (x0, y0, x1, y1, r) => {
  const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / (r * 1.1)));
  return Array.from({ length: n + 1 }, (_, i) => ({ x: Math.round(x0 + (x1 - x0) * i / n), y: Math.round(y0 + (y1 - y0) * i / n), r }));
};
const arc = (R, a0, a1, r) => {   // 以 (0,0) 为圆心的弧形岩壁（角度：度）
  const n = Math.max(1, Math.round(R * Math.abs(a1 - a0) * Math.PI / 180 / (r * 1.1)));
  return Array.from({ length: n + 1 }, (_, i) => { const a = (a0 + (a1 - a0) * i / n) * Math.PI / 180; return { x: Math.round(Math.cos(a) * R), y: Math.round(Math.sin(a) * R), r }; });
};
const mirror = ps => ps.flatMap(p => [p, { x: -p.x, y: p.y, r: p.r }, { x: p.x, y: -p.y, r: p.r }, { x: -p.x, y: -p.y, r: p.r }]);
const mirrorX = ps => ps.flatMap(p => [p, { x: -p.x, y: p.y, r: p.r }]);
const mirrorY = ps => ps.flatMap(p => [p, { x: p.x, y: -p.y, r: p.r }]);
export const TWIN = {
  hw: 2500, hh: 1200, laneY: 880,
  jungleWallY: 620,            // 野区与兵线之间的岩壁（野区纵向 1240）
  baseWallX: 1780,             // 基地侧墙
  nestR: 300,                  // 龙王巢穴半包围弧墙半径（左右两侧开口）
  riverHalfW: 280,             // 中轴河道半宽（兵线岩壁在此处断开，形成河道口）
};
MAPS.twinLanes = {
  id: 'twinLanes',
  twin: TWIN,
  name: '双线战场',
  rect: { hw: TWIN.hw, hh: TWIN.hh },   // 矩形外墙：x ∈ [-2500, 2500]，y ∈ [-1200, 1200]
  radius: 2900,                      // 兼容圆形判定（大于半对角线，实际边界由 rect 约束）
  center: { x: 0, y: 0 },
  spawns: [{ x: -2300, y: 0 }, { x: 2300, y: 0 }],
  spawnSpacing: 80,
  pillars: [
    ...mirror(wall(TWIN.riverHalfW, TWIN.jungleWallY, 720, TWIN.jungleWallY, 48)),     // 兵线岩壁（河道口 | 野区入口 720~1040 | 基地）
    ...mirror(wall(1040, TWIN.jungleWallY, TWIN.baseWallX, TWIN.jungleWallY, 48)),
    ...mirror(wall(TWIN.baseWallX, 270, TWIN.baseWallX, TWIN.jungleWallY - 50, 48)),   // 基地侧墙（中间留入口）
    ...mirrorX(wall(1500, 0, 900, 0, 46)),                                              // 上 / 下半野区分隔岩壁
    ...mirrorY(arc(TWIN.nestR, 38, 142, 40)),                                           // 龙王巢穴：上下弧墙，左右开口
    ...mirrorX([{ x: 700, y: 0, r: 62 }]),                                              // 巢穴入口前的掩体
    ...mirror([{ x: 560, y: 470, r: 40 }, { x: 1290, y: 470, r: 42 }]),                 // 野区掩体
    { x: 0, y: -1110, r: 50 }, { x: 0, y: 1110, r: 50 },
  ],
  wallSlamMinSpeed: 350,
  shrink: [{ from: 0, to: 1e9, r0: 2900, r1: 2900, dps: 0 }],   // 无缩圈
  zoneTickInterval: 0.5,
  rune: { name: '锋芒符文', spawnAt: 1e9, x: 0, y: 0, pickupRadius: 40, duration: 8, dmgBonus: 0.15, speedBonus: 0.12 },
};

// 5v5「星陨峡谷」6400×6400：碰撞层 = 沿崖壁折线排布的圆形碰撞体 + 岩石圆；渲染层另用 walls / rocks 多边形精绘
const chain = (pts, r) => { const out = []; for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / (r * 0.9))); for (let k = (i ? 1 : 0); k <= n; k++) out.push({ x: Math.round(a.x + (b.x - a.x) * k / n), y: Math.round(a.y + (b.y - a.y) * k / n), r }); } return out; };
MAPS.rift = {
  id: 'rift', name: '星陨峡谷',
  rect: { hw: RIFT.hw, hh: RIFT.hh }, radius: 4600, center: { x: 0, y: 0 },
  spawns: [RIFT.fountain, { x: RIFT.fountain.y, y: RIFT.fountain.x }], spawnSpacing: 70,
  walls: RIFT_WALLS, rocks: RIFT_ROCKS, brush: RIFT_BRUSH, rift: RIFT,
  pillars: [...RIFT_WALLS.flatMap(wl => chain(wl.pts, wl.r)), ...RIFT_ROCKS.map(r => ({ x: r.x, y: r.y, r: r.r }))],
  wallSlamMinSpeed: 350,
  shrink: [{ from: 0, to: 1e9, r0: 4600, r1: 4600, dps: 0 }],
  zoneTickInterval: 0.5,
  rune: { name: '锋芒符文', spawnAt: 1e9, x: 0, y: 0, pickupRadius: 40, duration: 8, dmgBonus: 0.15, speedBonus: 0.12 },
};
/** 点所在草丛序号（椭圆），不在草丛返回 -1 */
export function brushAt(map, x, y) {
  const B = map.brush; if (!B) return -1;
  for (let i = 0; i < B.length; i++) { const b = B[i], a = -b.a * Math.PI / 180, dx = x - b.x, dy = y - b.y, u = dx * Math.cos(a) - dy * Math.sin(a), v = dx * Math.sin(a) + dy * Math.cos(a); if ((u / b.rx) ** 2 + (v / b.ry) ** 2 <= 1) return i; }
  return -1;
}
export const DEFAULT_MAP = 'shatterRing';

// Boss 讨伐专属大地图「崩塌圣坛」：半径 2100（直径 4200），双圈对称立柱 + 4 片外围隐身草丛 + 3 类可互动机关
MAPS.bossArena = {
  id: 'bossArena',
  name: '崩塌圣坛',
  radius: 2100,
  center: { x: 0, y: 0 },
  sanctuary: { x: -1640, y: 1640, r: 340, gateHalfW: 120 },
  spawns: [{ x: 0, y: 0 }, { x: 0, y: 1480 }],
  spawnSpacing: 110,
  pillars: [
    ...Array.from({ length: 6 }, (_, i) => {
      const a = (i * 60) * Math.PI / 180;
      return { x: Math.round(Math.cos(a) * 780), y: Math.round(Math.sin(a) * 780), r: 68 };
    }),
    ...Array.from({ length: 6 }, (_, i) => {
      const a = (i * 60 + 30) * Math.PI / 180;
      return { x: Math.round(Math.cos(a) * 1520), y: Math.round(Math.sin(a) * 1520), r: 76 };
    }),
  ],
  brush: [
    { x: 0, y: -1580, rx: 165, ry: 72, a: 0 },
    { x: 0, y: 1580,  rx: 165, ry: 72, a: 0 },
    { x: -1580, y: 0, rx: 72, ry: 165, a: 0 },
    { x: 1580,  y: 0, rx: 72, ry: 165, a: 0 },
  ],
  wallSlamMinSpeed: 350,
  shrink: [{ from: 0, to: 1e9, r0: 2100, r1: 2100, dps: 0 }],
  zoneTickInterval: 0.5,
  rune: { name: '锋芒符文', spawnAt: 1e9, x: 0, y: 0, pickupRadius: 40, duration: 8, dmgBonus: 0.15, speedBonus: 0.12 },
};

// Boss 讨伐第二张大地图「实验室」：5200×4200 多层地下科研设施（26 段承重长墙 + 8 重型铁门 + 8 可破坏防爆门 + 6 可破坏玻璃隔墙 + 西南图外安全舱）
MAPS.bossLab = {
  id: 'bossLab',
  bossMapId: 'lab',
  name: '地下实验室',
  rect: { hw: BOSS_LAB.rect.hw, hh: BOSS_LAB.rect.hh },
  radius: 3400,
  center: { x: 0, y: 0 },
  sanctuary: { ...BOSS_LAB.sanctuary },
  spawns: [{ x: 0, y: 0 }, { x: -1950, y: 1550 }],
  spawnSpacing: 110,
  pillars: [],
  rectWalls: BOSS_LAB.rectWalls.map(w => ({ ...w })),
  brush: BOSS_LAB.brush.map(b => ({ ...b })),
  wallSlamMinSpeed: 350,
  shrink: [{ from: 0, to: 1e9, r0: 3400, r1: 3400, dps: 0 }],
  zoneTickInterval: 0.5,
  rune: { name: '锋芒符文', spawnAt: 1e9, x: 0, y: 0, pickupRadius: 40, duration: 8, dmgBonus: 0.15, speedBonus: 0.12 },
};
