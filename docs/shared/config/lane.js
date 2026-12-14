// 3v3「双线战场」：兵线 / 防御塔 / 水晶 / 泉水（坐标与 maps.twinLanes 一致，队伍 1 为 x 镜像）
export const LANE = {
  hw: 1900, hh: 850,
  laneY: 560,
  fountain: { x: -1760, y: 0 },
  crystal: { x: -1560, y: 0 },
  // 队伍 0 视角：从己方水晶出发到敌方水晶
  paths: {
    top: [{ x: -1480, y: -150 }, { x: -1480, y: -560 }, { x: 1480, y: -560 }, { x: 1480, y: -150 }, { x: 1560, y: 0 }],
    bot: [{ x: -1480, y: 150 }, { x: -1480, y: 560 }, { x: 1480, y: 560 }, { x: 1480, y: 150 }, { x: 1560, y: 0 }],
  },
  towers: [
    { lane: 'top', tier: 1, x: -650, y: -560 }, { lane: 'top', tier: 2, x: -1180, y: -560 },
    { lane: 'bot', tier: 1, x: -650, y: 560 }, { lane: 'bot', tier: 2, x: -1180, y: 560 },
  ],
  waveInterval: 25,
  firstWave: 2,
  siegeEvery: 3,
  maxMinions: 70,
  minion: {
    melee:  { hp: 460, dmg: 20, range: 55, cd: 1.2, windup: 0.35, speed: 290, r: 18, structMult: 1.5 },
    ranged: { hp: 300, dmg: 26, range: 380, cd: 1.5, windup: 0.4, speed: 290, r: 16, structMult: 1.5 },
    siege:  { hp: 900, dmg: 48, range: 460, cd: 2.0, windup: 0.5, speed: 270, r: 24, structMult: 2.5 },
  },
  minionScalePerMin: { hp: 0.04, dmg: 0.03 },
  aggro: 480,          // 小兵索敌半径
  leash: 720,          // 超出则放弃追击
  helpWindow: 1.5,     // 敌方英雄攻击友方英雄后，附近小兵/塔转火的有效时间
  tower: { hp: [2000, 2400], r: 42, range: 620, dmg: 170, ramp: 0.3, rampMax: 1.2, vsMinion: 160, windup: 0.45, cd: 1.15 },
  crystalStats: { hp: 3200, r: 60, range: 560, dmg: 150, ramp: 0.3, rampMax: 1.2, vsMinion: 160, windup: 0.45, cd: 1.15 },
};
