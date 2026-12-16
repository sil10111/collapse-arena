// 3v3 野区与龙王：所有数值在此调整（坐标为队伍 0 视角；side:'both' 的营地会按 x 镜像生成另一侧）
export const JUNGLE = {
  firstSpawn: 45,             // 野怪首次刷新（秒）
  respawn: 75,                // 整个营地清空后的刷新时间
  leash: 560,                 // 离开营地中心超过此距离：脱战返回并回满血
  aggroRadius: 260,           // 英雄靠近不会主动攻击；被攻击后仇恨，仇恨目标超出此范围 + leash 放弃
  returnSpeedMult: 1.6,
  scalePerMin: { hp: 0.05, dmg: 0.04, gold: 0.02 },
  shareRadius: 700,           // 击杀野怪时附近队友分享经验 / 金币
  shareGold: 0.5,
  monsters: {
    golem:   { name: '岩甲巨像', hp: 1300, dmg: 55, range: 70, cd: 1.5, windup: 0.45, speed: 230, r: 34, gold: 80, xp: 95 },
    wolf:    { name: '影狼',     hp: 520,  dmg: 26, range: 60, cd: 1.1, windup: 0.3,  speed: 300, r: 20, gold: 28, xp: 36 },
    raptor:  { name: '赤喙鸟',   hp: 900,  dmg: 40, range: 300, cd: 1.6, windup: 0.4, speed: 260, r: 26, gold: 60, xp: 70, ranged: true },
  },
  camps: [
    { id: 'golem', x: -1000, y: -170, mobs: [['golem', 0, 0], ['wolf', 70, 60]] },
    { id: 'raptor', x: -1000, y: 190, mobs: [['raptor', 0, 0], ['wolf', 60, -60], ['wolf', -60, -60]] },
  ],
  dragon: {
    name: '龙王', x: 0, y: 0, r: 66,
    firstSpawn: 150, respawn: 180, warnBefore: 20,
    hp: 6200, hpPerMin: 0.06, armor: 0.2,
    bite: { range: 250, dmg: 110, cd: 1.6, windup: 0.5 },
    breath: { every: 5, windup: 1.1, radius: 190, dmg: 230, range: 650 },   // 预警火圈：落在当前仇恨目标脚下
    roar: { every: 11, windup: 1.3, radius: 340, dmg: 160 },                 // 以自身为中心的龙威冲击（需撤出）
    aggroRadius: 330, leashRadius: 900,
    regenOutOfCombat: 0.08,   // 脱战每秒回复最大生命比例
    reward: { gold: 180, xp: 220, buffDur: 90, dmg: 0.15, ms: 0.08, regen: 0.012 },
  },
};
