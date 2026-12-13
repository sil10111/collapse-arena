// 回合间强化（替代装备经济）。所有数值可调。
export const AUGMENTS = [
  { id: 'aftershock', name: '余震冲击', icon: '震', slamMaxHpPct: 0.08, slamExtraStun: 0.35,
    desc: '你造成的撞墙额外附带目标 8% 最大生命值伤害，眩晕 +0.35 秒。' },
  { id: 'ironWill', name: '钢铁意志', icon: '钢', tenacity: 0.35, ccShield: 80, ccShieldDur: 2.0, icd: 6,
    desc: '韧性 +35%；受到硬控时获得 80 护盾（6 秒冷却）。' },
  { id: 'blinkStep', name: '折跃步法', icon: '折', speed: 0.25, dur: 1.5, slowPct: 0.30, slowDur: 1.0,
    desc: '突进结束后移速 +25%（1.5 秒），且下一次普攻减速 30%。' },
  { id: 'desperate', name: '绝境共鸣', icon: '绝', hpThreshold: 0.40, cdr: 0.30, healMult: 0.60,
    desc: '生命低于 40% 时冷却缩减 +30%，但受到的治疗 -40%。' },
  { id: 'collapseAdapt', name: '塌缩适应', icon: '塌', edgeDist: 140, dmg: 0.18,
    desc: '靠近缩圈边缘（140 内）时伤害 +18%。' },
  { id: 'swiftBlade', name: '疾刃连斩', icon: '疾', basicCdMult: 0.85, thirdBonus: 25,
    desc: '普攻间隔 -15%，第三段额外 +25 伤害。' },
  { id: 'shieldBreaker', name: '破盾重击', icon: '破', vsShieldMult: 1.6, shieldedBonus: 0.10,
    desc: '对护盾伤害 +60%；攻击带盾目标时伤害 +10%。' },
  { id: 'agility', name: '灵动身法', icon: '灵', speed: 0.08, s1CdReduce: 1.0,
    desc: '移速 +8%，瞬影突刺冷却 -1 秒。' },
  { id: 'fortitude', name: '坚韧体魄', icon: '韧', maxHpPct: 0.12,
    desc: '最大生命值 +12%。' },
  { id: 'honedEdge', name: '锋刃淬炼', icon: '锋', dmg: 0.08,
    desc: '造成的所有伤害 +8%。' },
];
export const AUGMENT_BY_ID = Object.fromEntries(AUGMENTS.map(a => [a.id, a]));
