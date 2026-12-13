// 英雄 2 —— 吞天之兽：炼化资源 + 蓄力震退 / 舌袭吞噬 / 炼狱吐息
// 所有数值均可调整；desc 为玩家可读的技能介绍。

export const TUNTIAN = {
  id: 'tuntian',
  name: '吞天之兽',
  title: '吞噬巨兽',
  color: '#c084fc',
  stats: {
    maxHp: 1320,
    moveSpeed: 310,
    radius: 28,
    tenacity: 0.1,
  },
  // 核心机制「炼化」：两个被动分支都保留
  refine: {
    max: 3,              // 3 格
    regen: 0.5,          // 每秒 0.5 格 => 6 秒充满（每 2 秒 1 格）
    fullSpeed: 0.08,     // 满格时移速 +8%
    start: 0,            // 回合开始时的炼化值
  },
  // 普攻「撕咬」：爪-爪-咬，第三段前扑
  basic: {
    slot: 'basic', name: '裂爪撕咬', short: '普攻',
    range: 150, coneDeg: 120,
    cd: 0.78, windup: 0.16, recovery: 0.22,
    hits: [62, 62, 108],
    thirdStep: 26, thirdStepTime: 0.08,
    thirdSlowPct: 0.15, thirdSlowDur: 0.6,
    comboWindow: 2.2,
    castMoveMult: 0.5,
    desc: '两次爪击后一口重咬，第三段前扑并减速对手。',
  },
  passives: [
    {
      id: 'gluttony', name: '饕餮炼化', tag: '吞噬流',
      digestBonus: 0.25, digestHeal: 0.4,
      desc: '炼化：头顶 3 格炼化条，6 秒充满，满格移速 +8%。吞噬伤害 +25%，并回复吞噬伤害 40% 的生命。',
    },
    {
      id: 'moltenHide', name: '熔岩甲壳', tag: '坦克流',
      fullDmgReduce: 0.12, slamBonus: 0.4,
      desc: '炼化：头顶 3 格炼化条，6 秒充满，满格移速 +8%。满格时受到伤害 -12%；震岳咆哮撞墙伤害 +40%。',
    },
  ],
  skills: [
    {
      slot: 's1', id: 'quakeRoar', name: '震岳咆哮', short: '震退', kind: 'chargeBlast', aim: 'charge',
      cd: 7.5,
      chargeTime: 1.0,       // 蓄满所需时间（秒）
      maxHold: 1.6,          // 最长按住时间，到时自动释放
      chargeMoveMult: 0.65,  // 蓄力移速倍率（-35%）
      cancelCd: 1.0,         // 拖到取消区取消后的冷却
      radius: [150, 270],    // 最小 / 满蓄 影响半径
      knockDist: [130, 300], // 击退距离
      knockDur: [0.22, 0.32],
      dmg: [45, 120],
      slamDmg: [60, 110],    // 撞墙额外伤害
      slamStun: [0.6, 1.1],  // 撞墙额外眩晕
      tags: ['charge', 'knockback', 'wallSlam'],
      desc: '按住蓄力（可移动但移速 -35%），松手立刻向四周咆哮，击退周围敌人；蓄力越久范围、击退与伤害越高。撞上石柱或外墙额外受伤并眩晕。',
    },
    {
      slot: 's2', id: 'devourTongue', name: '吞天舌袭', short: '舌袭', kind: 'tongue', aim: 'line',
      cd: 11,
      windup: 0.12, recovery: 0.16,
      speed: 1250, range: 520, width: 46,
      dmg: 45,
      stunMin: 0.3, stunMax: 1.0,     // 按飞行距离缩放眩晕（最多 1 秒），之后吞入
      drain: 1.2,                      // 体内炼化消耗（格/秒）
      digestDps: 70,                   // 体内持续伤害（每秒）
      digestTick: 0.25,
      minHold: 0.4,                    // 炼化为 0 时的最短保底吞噬时间
      maxHold: 3.0,                    // 绝对上限
      spitRange: 320, spitMin: 90,     // 吐出距离
      spitFlight: 0.26,                // 吐出飞行时间
      spitDmg: 60, spitStun: 0.7, spitRing: 90,
      autoSpitDist: 220,
      tags: ['projectile', 'stun', 'devour'],
      desc: '伸出舌头向前飞行，命中敌人按飞行距离眩晕（最多 1 秒）并吞入体内：体内敌人无法移动、施法、被选中，快速消耗炼化条并持续受伤。再次按下技能把敌人吐到指定位置并眩晕；炼化条清空时自动朝随机方向吐出。',
    },
    {
      slot: 's3', id: 'infernoBreath', name: '炼狱吐息', short: '吐息', kind: 'flameBreath', aim: 'line',
      cd: 6, cost: 1,                  // 消耗 1 格炼化
      dur: 1.6, tick: 0.2, castMoveMult: 0.45, turnRate: 2.2,
      range: 300, coneDeg: 46, tickDmg: 16,
      burnDps: 18, burnDur: 2.0,
      wide: { range: 390, coneDeg: 84, slowPct: 0.3, slowDur: 0.9 },   // 炼化不满时释放
      tags: ['channel', 'burn', 'slow'],
      desc: '消耗 1 格炼化，持续 1.6 秒向前喷火，造成持续灼烧伤害。炼化条不满时释放：火焰更宽更远，并附带额外减速。',
    },
  ],
};
