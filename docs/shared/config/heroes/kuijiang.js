// 傀匠「傀匠」：赛博故障霓虹 · 傀儡绊线战术辅助（霓虹青 + 酸绿 + 暗碳线框；错位霓虹线框扫描感）
export const KUIJIANG = {
  id: 'kuijiang', name: '傀匠', title: '霓虹傀儡师', color: '#22d3ee',
  stats: { maxHp: 1040, moveSpeed: 322, radius: 21, tenacity: 0 },
  trait: { name: '磁核傀儡', vision: 300, leash: 1500, desc: '场上可存在 1 枚独立磁核傀儡，本体与傀儡间有微光引导线；傀儡可照亮周围 300 范围与所在草丛中的隐身敌人。傀儡不会被攻击。' },
  basic: {
    slot: 'basic', name: '电弧脉冲', short: '电弧', kind: 'arcPulse', range: 460, dmg: 46, subDmg: 26, subRange: 400, width: 40,
    cd: 0.85, windup: 0.14, recovery: 0.1, castMoveMult: 0.6,
    desc: '释放中短程电弧（射程 460）造成 46 法术伤害；傀儡在场时，傀儡同步向其最近的敌人（或同方向）补射一道副电弧（26 法伤）。',
  },
  passives: [
    { id: 'overcharge', name: '过载电容', tag: '护盾', shield: 60, dur: 2.5,
      desc: '每次释放技能为自身提供 60 点护盾，持续 2.5 秒。' },
    { id: 'relayCore', name: '中继电容', tag: '傀儡', subAmp: 0.6,
      desc: '傀儡副电弧伤害 +60%，傀儡视野范围 +20%。' },
  ],
  skills: [
    { slot: 's1', id: 'deployPuppet', name: '投傀指令', short: '投傀', kind: 'deployPuppet', aim: 'point', cd: 8, windup: 0.14, recovery: 0.1,
      range: 720, minRange: 0, speed: 1500, width: 90, dmg: 70, slowPct: 0.3, slowDur: 1, life: 18, tags: ['傀儡', '位移'],
      desc: '将磁核傀儡高速掷向目标点（沿途撞伤 70 并减速敌人），落地驻守 18 秒；若傀儡已在场，则指令它高速冲锋移位。' },
    { slot: 's2', id: 'tripwire', name: '磁轨绊线', short: '绊线', kind: 'tripwire', aim: 'self', cd: 12, windup: 0.08, recovery: 0.1,
      warn: 0.45, dur: 2.5, width: 44, stun: 1.0, dmg: 60, shield: 110, shieldDur: 3, allyR: 260, tags: ['绊线', '眩晕', '护盾'],
      desc: '傀儡在场时，在本体与傀儡之间拉起高压霓虹激光绊线（0.45 秒预警后通电，持续 2.5 秒）：触碰连线的敌人被眩晕 1 秒并拉向连线中点；本体与连线附近友军获得 110 护盾。傀儡不在场时，在身旁生成傀儡并给自己和附近友军套盾。' },
    { slot: 's3', id: 'puppetOverload', name: '傀儡过载', short: '过载', kind: 'puppetOverload', aim: 'point', cd: 18, windup: 0.15, recovery: 0.1,
      range: 700, minRange: 0, radius: 280, warn: 1.0, pull: 240, stun: 1.2, dmg: 180, shield: 200, shieldDur: 3, tags: ['大范围', '聚拢', '换位'],
      desc: '以傀儡为中心（无傀儡则先投向目标点）展开霓虹引力场，1 秒预警后过载坍缩：范围内敌人被聚拢并眩晕 1.2 秒，受到 180 法伤；范围内友军获得 200 护盾，傀匠与傀儡互换位置（安全开团）。' },
  ],
};
