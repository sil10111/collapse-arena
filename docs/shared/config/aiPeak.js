// 巅峰人机：只强化思路 / 出装 / 配合 / 团战；反应与躲技能沿用所选难度（不额外强化）
export const AI_PEAK = {
  name: '巅峰',
  brainEvery: 10,              // 团队决策刷新间隔（tick）
  // 英雄定位与伤害类型（用于分工、集火优先级与针对性出装）
  roles: { duanfeng: 'bruiser', tuntian: 'tank', shengshe: 'carry', yesuo: 'assassin', panyue: 'tank' },
  dmgType: { duanfeng: 'phys', tuntian: 'magic', shengshe: 'magic', yesuo: 'phys', panyue: 'phys' },
  // 完整 6 件出装（重复项表示第二件）
  builds: {
    duanfeng: ['bloodBlade', 'swiftTreads', 'emberClaw', 'guardianPlate', 'bloodBlade', 'emberClaw'],
    tuntian:  ['guardianPlate', 'swiftTreads', 'infernoStaff', 'guardianPlate', 'infernoStaff', 'bloodBlade'],
    shengshe: ['infernoStaff', 'swiftTreads', 'emberClaw', 'infernoStaff', 'guardianPlate', 'emberClaw'],
    yesuo:    ['bloodBlade', 'swiftTreads', 'emberClaw', 'bloodBlade', 'guardianPlate', 'emberClaw'],
    panyue:   ['guardianPlate', 'swiftTreads', 'guardianPlate', 'bloodBlade', 'emberClaw', 'guardianPlate'],
  },
  vsMagicBoots: 2,             // 敌方 ≥2 名法术英雄：迅捷战靴（法抗/韧性）提到第一件
  vsPhysArmor: 2,              // 敌方 ≥2 名物理英雄：守护者铠甲提前到第二件
  recallHp: 0.32,              // 低于此血量且附近无敌人：回城
  recallGoldMargin: 0,         // 金币 ≥ 下一件成装价格 + margin 且安全：回城购买
  fountainHealTo: 0.9,
  fightRange: 760,             // 团队集火目标搜索半径（以队友为中心）
  helpRange: 1200, defendRange: 1000, defendRadius: 560,             // 队友交战时前来支援的距离
  outnumberRatio: 1.25,        // 敌方战力 / 我方战力 超过此值：撤退
  punishHp: 0.35,              // 敌人低于此血量：追击收割（未在敌塔下或可击杀）
  carryHoldDist: 430,          // 后排 / 刺客等待前排开团时保持的距离
  engageAllyRange: 650,        // 前排开团：至少 1 名队友在此范围内
  peelRange: 320,              // 敌人贴近我方后排：前排保护
  dragonHp: 0.6,               // 打龙：队伍平均血量需高于此值
  dragonGroup: 2,              // 打龙：至少此数量的队友在巢穴附近才开打
  jungleWhenIdle: true,        // 线上无兵 / 前排游走时清理己方野区
  groupAfter: 600,             // 第 10 分钟后抱团推进
  focusWeights: { lowHp: 2.0, carry: 0.6, cc: 0.8, underTower: -0.8, near: 0.6 },
};
