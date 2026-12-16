// 坦克「磐岳」：冲撞、击飞、天崩落地
export const PANYUE = {
  id: 'panyue', name: '磐岳', title: '山岳坦克', color: '#d6a84f',
  stats: { maxHp: 1500, moveSpeed: 300, radius: 30, tenacity: 0.15 },
  basic: {
    slot: 'basic', name: '重锤', short: '重锤', range: 135, coneDeg: 150, cd: 0.9, windup: 0.2, recovery: 0.18,
    hits: [70, 95], thirdStep: 0, thirdStepTime: 0.1, thirdSlowPct: 0, thirdSlowDur: 0, comboWindow: 1.8, castMoveMult: 0.4,
    desc: '重锤横扫两段 70/95，攻击间隔 0.9 秒。',
  },
  passives: [
    { id: 'stoneBody', name: '磐石之躯', tag: '护盾', idle: 5, shieldPct: 0.08, icd: 12,
      desc: '5 秒未受英雄伤害后获得最大生命 8% 的岩甲护盾；受到控制时立即补满一次（每 12 秒最多一次）。' },
    { id: 'quakeAftermath', name: '震地余威', tag: '控制收益', dur: 3, amp: 0.15, shield: 120, shieldDur: 3,
      desc: '眩晕或击飞敌人后，目标 3 秒内受到磐岳的伤害 +15%，磐岳获得 120 护盾。' },
  ],
  skills: [
    { slot: 's1', id: 'groundRam', name: '裂地冲撞', short: '冲撞', kind: 'groundRam', aim: 'line', cd: 9, windup: 0.15,
      dist: 380, speed: 1150, width: 60, dmg: 100, knockback: 160, knockDur: 0.25, stun: 0.8, slamStun: 0.6, slamDmg: 60, tags: ['冲锋', '击退', '撞墙'],
      desc: '朝方向冲撞最远 380，撞到首个敌方英雄时停下：击退 160、眩晕 0.8 秒、100 伤害；被击退撞上石柱 / 外墙 / 防御塔额外眩晕 0.6 秒并受 60 伤害。路径上的小兵受到伤害。' },
    { slot: 's2', id: 'quakeSlam', name: '撼岳击飞', short: '撼岳', kind: 'quakeSlam', aim: 'line', cd: 10, windup: 0.3, recovery: 0.2,
      radius: 200, coneDeg: 140, knockup: 0.7, dmg: 90, tags: ['扇形', '击飞'],
      desc: '前方半径 200、140° 扇形击飞 0.7 秒并造成 90 伤害；击飞期间无法移动 / 施法，且不会被击退打断。' },
    { slot: 's3', id: 'skyfall', name: '天崩', short: '天崩', kind: 'skyfall', aim: 'point', cd: 20, windup: 0.2, recovery: 0.25,
      range: 450, minRange: 80, airTime: 0.55, radius: 260, knockup: 1, dmg: 200, crackDur: 2.5, crackSlow: 0.35, tags: ['跃击', '击飞', '减速'],
      desc: '跃向最远 450 的目标点；落地时半径 260 内敌人击飞 1 秒并受 200 伤害，地面龟裂 2.5 秒，敌人在裂地中减速 35%。' },
  ],
};
