// 英雄 1 —— 近战剑客「断风」
// 所有数值均可调整；desc 为玩家可读的技能介绍。

export const DUANFENG = {
  id: 'duanfeng',
  name: '断风',
  title: '近战剑客',
  color: '#38bdf8',
  stats: {
    maxHp: 1220,
    moveSpeed: 330,      // px/s
    radius: 24,          // 碰撞半径
    tenacity: 0,         // 基础韧性（缩短控制时间）
  },
  // 普攻「疾风三连」
  basic: {
    slot: 'basic', name: '疾风三连', short: '普攻',
    range: 135, coneDeg: 110,
    cd: 0.62, windup: 0.12, recovery: 0.18,
    hits: [74, 78, 115],           // 三段伤害
    thirdStep: 35,                 // 第三段前踏距离
    thirdStepTime: 0.08,           // 前踏用时
    thirdSlowPct: 0.20, thirdSlowDur: 0.8,
    comboWindow: 2.2,              // 连段保持时间
    castMoveMult: 0.5,             // 出招期间移速倍率
    desc: '连续挥剑三段，第三段向前踏步重劈并减速对手。',
  },
  // 准备阶段二选一的被动
  passives: [
    {
      id: 'windMomentum', name: '乘风破势', tag: '进攻流',
      maxStacks: 3, stackDur: 4.0, speedPerStack: 0.06,
      burstTrue: 110, cdReduce: 1.0,
      desc: '技能或第三段普攻命中叠加「风印」（最多 3 层，每层 +6% 移速）。满层后下一次命中引爆，造成 110 真实伤害并使所有技能冷却 -1 秒。',
    },
    {
      id: 'stillWater', name: '止水剑心', tag: '反打流',
      outOfCombat: 4.5, shield: 165, shieldDur: 3.5,
      tenacity: 0.25, tenacityDur: 2.5, rangeBonus: 20,
      desc: '4.5 秒未受伤害或御风架势格挡成功时，获得 165 护盾与 25% 韧性；护盾存在时普攻距离 +20。',
    },
  ],
  // 主动技能（UI 支持 2–4 个）
  skills: [
    {
      slot: 's1', id: 'shadowThrust', name: '瞬影突刺', short: '突刺', kind: 'dashStrike', aim: 'line',
      cd: 5.0, windup: 0.10, dist: 340, speed: 1150, width: 56,
      dmg: 130, slowPct: 0.30, slowDur: 1.2, refundOnHeroHit: 1.5,
      tags: ['dash', 'slow'],
      desc: '向指定方向突进并刺穿路径上的敌人，造成伤害并减速；命中英雄返还 1.5 秒冷却。撞到石柱会停下。',
    },
    {
      slot: 's2', id: 'windStance', name: '御风架势', short: '架势', kind: 'counterStance', aim: 'none',
      cd: 7.2, stance: 0.85, dmgReduction: 0.65, moveMult: 0.4,
      counterRadius: 210, counterConeDeg: 120, counterDmg: 155,
      knockbackDist: 240, knockbackDur: 0.26, slamDmg: 105, slamStun: 0.85,
      missDmg: 60,
      tags: ['unstoppable', 'counter', 'knockback'],
      desc: '举剑格挡：霸体并减伤 65%。期间受到攻击立刻反斩并击退对手，撞上石柱或外墙额外伤害并眩晕；无人攻击则收招轻斩。',
    },
    {
      slot: 's3', id: 'skyRend', name: '裂空剑气', short: '剑气', kind: 'piercingWave', aim: 'line',
      cd: 8.8, windup: 0.28, recovery: 0.12, range: 500, speed: 920, width: 68,
      dmg: 170, executeThreshold: 0.35, executeBonus: 0.30,
      knockup: 0.45, shredPct: 0.18, shredDur: 3.0, castMoveMult: 0.2,
      tags: ['projectile', 'knockup', 'shred'],
      desc: '蓄力后斩出穿透剑气，挑飞对手并施加破甲（受到伤害 +18%）；对手生命低于 35% 时伤害提高 30%。被石柱阻挡。',
    },
  ],
};
