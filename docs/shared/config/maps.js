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
export const DEFAULT_MAP = 'shatterRing';
