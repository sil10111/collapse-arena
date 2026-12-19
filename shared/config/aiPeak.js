// 巅峰人机：只强化思路 / 出装 / 配合 / 团战 / 打野路线 / 控龙时机；反应间隔、瞄准误差、格挡与躲技能概率沿用所选难度（绝不额外强化）
export const AI_PEAK = {
  name: '巅峰',
  brainEvery: 10,              // 团队决策刷新间隔（tick）
  // 英雄定位（团战站位）与伤害类型（集火优先级与针对性出装）
  roles: { duanfeng: 'bruiser', tuntian: 'tank', shengshe: 'carry', yesuo: 'assassin', panyue: 'tank', shuangya: 'assassin', xinglv: 'carry', lingxi: 'support', shisha: 'carry', zhezhi: 'carry', kuijiang: 'support', lvdong: 'assassin', mozhu: 'assassin', liangyi: 'bruiser' },
  dmgType: { duanfeng: 'phys', tuntian: 'magic', shengshe: 'magic', yesuo: 'phys', panyue: 'phys', shuangya: 'phys', xinglv: 'magic', lingxi: 'magic', shisha: 'magic', zhezhi: 'phys', kuijiang: 'magic', lvdong: 'phys', mozhu: 'phys', liangyi: 'phys' },
  // 1-1-1 阵容：1 打野 + 1 前排 / 辅助 + 1 核心输出（列表为优先顺序）
  lineup: { jungle: ['shuangya', 'yesuo', 'duanfeng', 'lvdong', 'mozhu'], front: ['panyue', 'lingxi', 'tuntian', 'kuijiang', 'liangyi'], carry: ['xinglv', 'shengshe', 'zhezhi', 'shisha'] },
  // 按英雄选择契合的被动与战术技能（闪现开团 / 拉扯，弱化反刺客，狂暴抢龙 / 拆塔 / 团战爆发）
  kit: {
    shuangya: { passive: 'bloodClaw', spell: 'frenzy' }, yesuo: { passive: 'shadowBind', spell: 'frenzy' }, duanfeng: { passive: 'windMomentum', spell: 'flash' },
    panyue: { passive: 'quakeAftermath', spell: 'flash' }, lingxi: { passive: 'tideShelter', spell: 'weaken' }, tuntian: { passive: 'gluttony', spell: 'flash' },
    xinglv: { passive: 'refractResonance', spell: 'flash' }, shengshe: { passive: 'holyChain', spell: 'flash' },
    shisha: { passive: 'hourglassGuard', spell: 'flash' }, zhezhi: { passive: 'origamiEdge', spell: 'flash' }, kuijiang: { passive: 'overcharge', spell: 'weaken' },
    lvdong: { passive: 'grooveFlow', spell: 'frenzy' }, mozhu: { passive: 'stainedVenom', spell: 'flash' }, liangyi: { passive: 'wujiReturn', spell: 'flash' },
  },
  // 硬控技能（控链衔接：目标硬控剩余 > ccChainGap 秒时延后下一个硬控，避免重叠浪费）
  ccSkills: { panyue: ['s1', 's2', 's3'], yesuo: ['s3'], tuntian: ['s1', 's2'], xinglv: ['s2'], lingxi: ['s3'], shengshe: ['s2'], duanfeng: [], shuangya: [], shisha: ['s3'], zhezhi: [], kuijiang: ['s2', 's3'], lvdong: ['s2'], mozhu: ['s3'], liangyi: ['s2'] },
  ccChainGap: 0.35,
  // 完整 6 件出装（重复项表示第二件）
  builds: {
    duanfeng: ['bloodBlade', 'swiftTreads', 'emberClaw', 'guardianPlate', 'bloodBlade', 'emberClaw'],
    tuntian:  ['guardianPlate', 'swiftTreads', 'infernoStaff', 'guardianPlate', 'infernoStaff', 'bloodBlade'],
    shengshe: ['infernoStaff', 'swiftTreads', 'emberClaw', 'infernoStaff', 'guardianPlate', 'emberClaw'],
    yesuo:    ['bloodBlade', 'swiftTreads', 'emberClaw', 'bloodBlade', 'guardianPlate', 'emberClaw'],
    panyue:   ['guardianPlate', 'swiftTreads', 'guardianPlate', 'bloodBlade', 'emberClaw', 'guardianPlate'],
    shuangya: ['bloodBlade', 'swiftTreads', 'emberClaw', 'guardianPlate', 'bloodBlade', 'emberClaw'],
    xinglv:   ['infernoStaff', 'swiftTreads', 'infernoStaff', 'guardianPlate', 'emberClaw', 'infernoStaff'],
    lingxi:   ['guardianPlate', 'swiftTreads', 'infernoStaff', 'guardianPlate', 'infernoStaff', 'guardianPlate'],
    shisha:   ['infernoStaff', 'swiftTreads', 'infernoStaff', 'guardianPlate', 'emberClaw', 'infernoStaff'],
    zhezhi:   ['bloodBlade', 'swiftTreads', 'emberClaw', 'bloodBlade', 'guardianPlate', 'emberClaw'],
    kuijiang: ['guardianPlate', 'swiftTreads', 'infernoStaff', 'guardianPlate', 'infernoStaff', 'guardianPlate'],
    lvdong:   ['bloodBlade', 'swiftTreads', 'emberClaw', 'guardianPlate', 'bloodBlade', 'emberClaw'],
    mozhu:    ['bloodBlade', 'swiftTreads', 'emberClaw', 'bloodBlade', 'guardianPlate', 'emberClaw'],
    liangyi:  ['bloodBlade', 'swiftTreads', 'guardianPlate', 'emberClaw', 'bloodBlade', 'guardianPlate'],
  },
  vsMagicBoots: 2,             // 敌方 ≥2 名法术英雄：迅捷战靴（法抗/韧性）提到第一件
  vsPhysArmor: 2,              // 敌方 ≥2 名物理英雄：守护者铠甲提前到第二件
  vsDiveArmor: 1,              // 敌方有刺客 / 打野：后排与辅助把守护者铠甲提前到第二件（防切入）
  recallHp: 0.32,              // 低于此血量且附近无敌人：回城
  recallGoldMargin: 0,
  fountainHealTo: 0.9,
  fightRange: 760,             // 团队集火目标搜索半径（以队友为中心）
  helpRange: 1200, defendRange: 1000, defendRadius: 560,
  outnumberRatio: 1.25,        // 敌方战力 / 我方战力 超过此值：撤退
  punishHp: 0.35,              // 敌人低于此血量：追击收割（未在敌塔下或可击杀）
  carryHoldDist: 430,          // 后排 / 刺客等待前排开团时保持的距离
  engageAllyRange: 650,
  peelRange: 320,              // 敌人贴近我方后排：前排 / 辅助保护
  supportFollow: 260,          // 辅助贴身保核距离
  flankRange: 650,             // 打野 / 刺客侧翼切后排：敌方核心距目标此范围内则换目标
  // 精确窗口控龙
  baseDefense: { r: 1500, recallDist: 2000 },   // 敌方 ≥2 人逼近水晶：远处回城、近处赶回
  dragon: { farR: 2000, maxTTK: 30, minHp: 0.5, travel: 4, margin: 3, group: 2, gatherR: 1400, stealHp: 1.0, noRecallHp: 0.2, contestR: 700 },
  // 打野路线：红 / 蓝 BUFF → 小怪 → 河蟹 → 观察压线 / 残血抓边
  jungle: { defendP: 2.5, buffBias: 900, crabBias: 500, enemyNear: 650, gankHp: 0.5, gankRange: 1900, minHp: 0.35 },
  groupAfter: 600,
  focusWeights: { lowHp: 2.0, carry: 0.6, cc: 0.8, underTower: -0.8, near: 0.6 },
};
