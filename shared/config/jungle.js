// 3v3 野区与龙王 v1.11：每边 4 组营地 + 河道灵蟹 ×2 + 中央龙王 = 11 个中立点
// 坐标为队伍 0 视角；camps 会按 x 镜像生成另一侧，river 为中立（不镜像）
export const JUNGLE = {
  firstSpawn: 20,             // 野怪首次刷新（秒）
  respawn: 60,                // 小怪营地默认刷新时间（营地清空后计时；单个营地可用 respawn 覆盖）
  leash: 560,                 // 离开营地中心超过此距离：脱战返回并回满血
  aggroRadius: 260,
  returnSpeedMult: 1.6,
  scalePerMin: { hp: 0.05, dmg: 0.04, gold: 0.02 },
  shareRadius: 700,           // 击杀野怪时附近队友分享经验 / 金币
  shareGold: 0.5,
  bigTypes: ['red', 'blue', 'alpha', 'raptorKing', 'crab'],   // 大型野怪（霜牙「猎王本能」触发）
  monsters: {
    red:        { name: '烈焰巨像', hp: 1900, dmg: 60, range: 80, cd: 1.5, windup: 0.45, speed: 220, r: 38, gold: 110, xp: 130, buff: 'redBuff' },
    blue:       { name: '秘法魔像', hp: 1750, dmg: 50, range: 300, cd: 1.6, windup: 0.45, speed: 220, r: 36, gold: 110, xp: 130, ranged: true, buff: 'blueBuff' },
    alpha:      { name: '影狼首领', hp: 950, dmg: 36, range: 65, cd: 1.1, windup: 0.3, speed: 300, r: 26, gold: 55, xp: 62 },
    wolf:       { name: '影狼', hp: 420, dmg: 18, range: 60, cd: 1.1, windup: 0.3, speed: 300, r: 19, gold: 22, xp: 26 },
    raptorKing: { name: '赤喙鸟王', hp: 820, dmg: 38, range: 300, cd: 1.6, windup: 0.4, speed: 260, r: 27, gold: 55, xp: 62, ranged: true },
    chick:      { name: '赤喙雏鸟', hp: 260, dmg: 13, range: 260, cd: 1.3, windup: 0.35, speed: 280, r: 15, gold: 14, xp: 16, ranged: true },
    crab:       { name: '河道灵蟹', hp: 1400, dmg: 0, range: 0, cd: 1, windup: 1, speed: 105, r: 30, gold: 150, xp: 170, passive: true, fleeMult: 1.8 },
  },
  camps: [
    { id: 'red', name: '红 BUFF', x: -1000, y: -330, respawn: 90, mobs: [['red', 0, 0]] },
    { id: 'raptors', name: '赤喙鸟群', x: -560, y: -330, mobs: [['raptorKing', 0, 0], ['chick', -60, -55], ['chick', 60, -55], ['chick', 0, 70]] },
    { id: 'blue', name: '蓝 BUFF', x: -1000, y: 330, respawn: 90, mobs: [['blue', 0, 0]] },
    { id: 'wolves', name: '影狼群', x: -1520, y: 330, mobs: [['alpha', 0, 0], ['wolf', 60, -60], ['wolf', 60, 60]] },
  ],
  river: [
    { id: 'crab', name: '河道灵蟹', x: 0, y: -460, respawn: 75, patrol: 210, mobs: [['crab', 0, 0]] },
    { id: 'crab', name: '河道灵蟹', x: 0, y: 460, respawn: 75, patrol: 210, mobs: [['crab', 0, 0]] },
  ],
  buffs: {
    dur: 60,
    redBuff: { name: '猩红灼烧', burnDps: 24, burnDur: 2, slowPct: 0.12, slowDur: 1 },    // 普攻附带真实灼烧 + 轻微减速
    blueBuff: { name: '秘法共鸣', haste: 0.2, regenPct: 0.006 },                        // +20% 技能急速 + 每秒回复 0.6% 最大生命
  },
  crabZone: { r: 220, dur: 8, haste: 0.3 },   // 灵蟹死亡处留下的加速领域（击杀方队伍）
  dragon: {
    name: '龙王', x: 0, y: 0, r: 66,
    firstSpawn: 150, respawn: 180, warnBefore: 20,
    hp: 6200, hpPerMin: 0.06, armor: 0.2,
    bite: { range: 250, dmg: 110, cd: 1.6, windup: 0.5 },
    breath: { every: 5, windup: 1.1, radius: 190, dmg: 230, range: 650 },   // 预警火圈：落在当前仇恨目标脚下
    roar: { every: 11, windup: 1.3, radius: 340, dmg: 160 },                 // 以自身为中心的龙威冲击（需撤出）
    aggroRadius: 270, leashRadius: 900,       // 半包围巢穴：河道路过不会误触发
    regenOutOfCombat: 0.08,
    reward: { gold: 180, xp: 220, buffDur: 90, dmg: 0.15, ms: 0.08, regen: 0.012 },
  },
};
