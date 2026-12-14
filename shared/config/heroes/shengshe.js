// 英雄 3 —— 远程法系弓手「神圣射手」
// 所有数值均可调整；本英雄造成的伤害均为法术伤害（受目标 stats.resist 法抗减免；目前三名英雄法抗均为 0）。

export const SHENGSHE = {
  id: 'shengshe',
  name: '神圣射手',
  title: '圣光弓手',
  color: '#fde68a',
  stats: {
    maxHp: 960,
    moveSpeed: 315,
    radius: 22,
    tenacity: 0,
    resist: 0,            // 法术抗性（0~0.9）：法术伤害 ×(1-resist)
  },
  // 普攻「圣光箭」：飞行 splitDist 后分裂为碎片；主箭先命中则全额伤害且不分裂
  basic: {
    slot: 'basic', name: '圣光箭', short: '普攻', kind: 'lightArrow',
    cd: 1.0, windup: 0.14, recovery: 0.12, castMoveMult: 0.6,
    dmg: 92, speed: 1150, width: 26,
    splitDist: 420,
    shards: 3, shardFanDeg: 18,          // 碎片扇形：中心 + 两侧 ±18°
    shardDmg: 40, shardRange: 260, shardSpeed: 1050, shardWidth: 22,
    maxShardHitsPerTarget: 1,            // 同一轮齐射，单个目标最多被 1 片碎片命中
    desc: '每 1 秒射出一支圣光箭（92 法术伤害）。飞行 420 后分裂为 3 片碎片（±18° 扇形，各 40 伤害，再飞 260）；主箭在分裂前命中则全额伤害且不分裂。同一轮齐射单个目标最多吃 1 片碎片。',
  },
  passives: [
    {
      id: 'holyChain', name: '圣痕连射', tag: '爆发流',
      hits: 3, burstTrue: 60, slowPct: 0.30, slowDur: 0.6,
      desc: '普攻命中同一目标 3 次（同一轮齐射只计 1 次）时触发圣光爆裂：60 真实伤害并减速 30%（0.6 秒）。目标头顶显示 3 格计数。',
    },
    {
      id: 'scatterMastery', name: '散射精通', tag: '压制流',
      shards: 4, fanDeg: 24, splitReduce: 60,
      desc: '圣光箭分裂为 4 片碎片（±24° 均匀散开），分裂距离 -60，更早形成弹幕。',
    },
  ],
  skills: [
    {
      slot: 's1', id: 'aegis', name: '圣盾庇佑', short: '圣盾', kind: 'holyShield', aim: 'none',
      cd: 13, shield: 220, dur: 4, dmgReduce: 0.15,
      atkSpeed: 0.35, rangeBonus: 90, refundPct: 0.30,
      tags: ['shield', 'buff'],
      desc: '获得 220 护盾（4 秒）并减伤 15%。护盾未破时：攻速 +35%，普攻射程与分裂距离 +90。护盾被打破立即失去全部增益；护盾撑满 4 秒则返还 30% 冷却。',
    },
    {
      slot: 's2', id: 'wingLeap', name: '光翼跃迁', short: '跃迁', kind: 'leap', aim: 'line',
      cd: 12, windup: 0.06, dist: 240, speed: 1400,
      sigilR: 110, sigilDelay: 0.5, rootDur: 0.8,
      tags: ['dash', 'root'],
      desc: '向指定方向跃迁 240（撞到石柱停下），在起跳点留下半径 110 的圣印；0.5 秒后定身范围内敌人 0.8 秒。可配合闪现。',
    },
    {
      slot: 's3', id: 'judgment', name: '天穹裁决', short: '裁决', kind: 'holyBeam', aim: 'line',
      cd: 20, windup: 0.6, recovery: 0.15, castMoveMult: 0.25,
      length: 1100, width: 70, dmg: 240,
      markDur: 4, markAmp: 0.12,
      tags: ['beam', 'mark'],
      desc: '蓄力 0.6 秒（显示光束预警线）后射出长 1100、宽 70 的穿透光束，造成 240 法术伤害，并施加「圣痕」4 秒：受到神圣射手的伤害 +12%。被石柱阻挡；蓄力中可闪现改向。',
    },
  ],
};
