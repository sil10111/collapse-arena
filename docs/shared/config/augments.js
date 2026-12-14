// 回合间强化（替代装备经济）。所有数值可调。
// heroes: 'all' = 通用；['duanfeng'] / ['tuntian'] / ['shengshe'] = 英雄专属（可列多个英雄）。
// 抽取规则见 matchFlow.rollOffer：候选 = 通用 ∪ 当前英雄专属；约一半名额优先给专属。
export const AUGMENTS = [
  // ================= 通用 =================
  { id: 'fortitude', heroes: 'all', name: '坚韧体魄', icon: '韧', maxHpPct: 0.12,
    desc: '最大生命值 +12%。' },
  { id: 'honedEdge', heroes: 'all', name: '锋芒毕露', icon: '锋', dmg: 0.08,
    desc: '造成的所有伤害 +8%。' },
  { id: 'ironWill', heroes: 'all', name: '钢铁意志', icon: '钢', tenacity: 0.35, ccShield: 80, ccShieldDur: 2.0, icd: 6,
    desc: '韧性 +35%；受到硬控时获得 80 护盾（6 秒冷却）。' },
  { id: 'desperate', heroes: 'all', name: '绝境共鸣', icon: '绝', hpThreshold: 0.40, cdr: 0.30, healMult: 0.60,
    desc: '生命低于 40% 时冷却缩减 +30%，但受到的治疗 -40%。' },
  { id: 'collapseAdapt', heroes: 'all', name: '塌缩适应', icon: '塌', edgeDist: 140, dmg: 0.18,
    desc: '靠近缩圈边缘（140 内）时伤害 +18%。' },
  { id: 'shieldBreaker', heroes: 'all', name: '破盾重击', icon: '破', vsShieldMult: 1.6, shieldedBonus: 0.10,
    desc: '对护盾伤害 +60%；攻击带盾目标时伤害 +10%。' },
  { id: 'fleetfoot', heroes: 'all', name: '迅捷步伐', icon: '迅', speed: 0.10,
    desc: '移动速度 +10%。' },
  { id: 'quickCast', heroes: 'all', name: '技能急速', icon: '急', rate: 0.15,
    desc: '1/2/3 技能冷却速度 +15%。' },
  { id: 'spellMaster', heroes: 'all', name: '小技精通', icon: '术', cdMult: 0.75,
    desc: '召唤师小技能冷却 -25%。' },
  { id: 'zoneWard', heroes: 'all', name: '缩圈抗性', icon: '圈', zoneMult: 0.5,
    desc: '受到的缩圈伤害 -50%。' },
  { id: 'vampirism', heroes: 'all', name: '嗜血本能', icon: '血', lifesteal: 0.07,
    desc: '造成伤害的 7% 转化为生命（缩圈伤害除外）。' },
  { id: 'barrier', heroes: 'all', name: '开局护壁', icon: '壁', shield: 160, shieldDur: 12,
    desc: '每回合开始获得 160 护盾，持续 12 秒。' },

  // ================= 断风 =================
  { id: 'aftershock', heroes: ['duanfeng', 'tuntian'], name: '余震冲击', icon: '震', slamMaxHpPct: 0.08, slamExtraStun: 0.35,
    desc: '你造成的撞墙额外附带目标 8% 最大生命值伤害，眩晕 +0.35 秒。' },
  { id: 'blinkStep', heroes: ['duanfeng'], name: '折跃步法', icon: '折', speed: 0.25, dur: 1.5, slowPct: 0.30, slowDur: 1.0,
    desc: '瞬影突刺结束后移速 +25%（1.5 秒），且下一次普攻减速 30%。' },
  { id: 'swiftBlade', heroes: ['duanfeng'], name: '疾刃连斩', icon: '疾', basicCdMult: 0.85, thirdBonus: 25,
    desc: '普攻间隔 -15%，三连第三段额外 +25 伤害。' },
  { id: 'agility', heroes: ['duanfeng'], name: '灵动身法', icon: '灵', speed: 0.08, s1CdReduce: 1.0,
    desc: '移速 +8%，瞬影突刺冷却 -1 秒。' },
  { id: 'swordQi', heroes: ['duanfeng'], name: '剑气纵横', icon: '气', rangeBonus: 120, shredBonus: 0.10,
    desc: '裂空剑气射程 +120，破甲效果再 +10%。' },
  { id: 'stanceMaster', heroes: ['duanfeng'], name: '架势精通', icon: '架', counterDmg: 45, cdReduce: 1.5,
    desc: '御风架势的反斩伤害 +45，冷却 -1.5 秒。' },
  { id: 'thrustHunter', heroes: ['duanfeng'], name: '追猎突刺', icon: '猎', dmgMult: 1.35,
    desc: '瞬影突刺的伤害 +35%。' },
  { id: 'bladeDance', heroes: ['duanfeng'], name: '剑舞凌厉', icon: '舞', basicDmg: 0.12, rangeBonus: 25,
    desc: '普攻伤害 +12%，普攻距离 +25。' },

  // ================= 吞天之兽 =================
  { id: 'refineBoost', heroes: ['tuntian'], name: '炼化加速', icon: '炼', regenMult: 1.35,
    desc: '炼化条充能速度 +35%。' },
  { id: 'fullPower', heroes: ['tuntian'], name: '满溢之力', icon: '溢', dmg: 0.12,
    desc: '炼化条满格时，造成的伤害 +12%。' },
  { id: 'roarMight', heroes: ['tuntian'], name: '震岳余威', icon: '岳', slamMult: 1.5, cdReduce: 1.5,
    desc: '震岳咆哮的撞墙伤害 +50%，冷却 -1.5 秒。' },
  { id: 'acidStomach', heroes: ['tuntian'], name: '酸蚀胃液', icon: '酸', digestMult: 1.4, spitStun: 0.4,
    desc: '体内消化伤害 +40%，吐出敌人时的眩晕 +0.4 秒。' },
  { id: 'moltenBreath', heroes: ['tuntian'], name: '熔岩之息', icon: '熔', burnMult: 1.8, burnDur: 1.0, tickDmg: 6,
    desc: '炼狱吐息的灼烧伤害 +80%，灼烧多持续 1 秒，直击伤害 +6。' },
  { id: 'nimbleTongue', heroes: ['tuntian'], name: '灵巧长舌', icon: '舌', cdReduce: 3, stunBonus: 0.2,
    desc: '吞天舌袭冷却 -3 秒，命中眩晕 +0.2 秒。' },

  // ================= 神圣射手 =================
  { id: 'shardSplit', heroes: ['shengshe'], name: '裂光增生', icon: '裂', extraShards: 1,
    desc: '圣光箭分裂的碎片数量 +1。' },
  { id: 'shardPower', heroes: ['shengshe'], name: '圣辉碎片', icon: '辉', shardMult: 1.5,
    desc: '圣光碎片的伤害 +50%。' },
  { id: 'aegisMaster', heroes: ['shengshe'], name: '圣盾加固', icon: '盾', shield: 100, dur: 1.0,
    desc: '圣盾庇佑的护盾量 +100，持续时间 +1 秒。' },
  { id: 'sigilMaster', heroes: ['shengshe'], name: '圣印扩张', icon: '印', radius: 25, rootBonus: 0.4,
    desc: '光翼跃迁圣印范围 +25，定身时间 +0.4 秒。' },
  { id: 'beamMaster', heroes: ['shengshe'], name: '裁决强化', icon: '裁', dmg: 60, markAmp: 0.10, cdReduce: 3,
    desc: '天穹裁决伤害 +60，圣痕增伤再 +10%，冷却 -3 秒。' },
  { id: 'rapidShot', heroes: ['shengshe'], name: '连珠箭矢', icon: '矢', basicCdMult: 0.85,
    desc: '圣光箭射击间隔 -15%。' },
];
export const AUGMENT_BY_ID = Object.fromEntries(AUGMENTS.map(a => [a.id, a]));
/** 某英雄可获得的强化：通用 + 自己的专属 */
export const augmentsFor = heroId => AUGMENTS.filter(a => a.heroes === 'all' || a.heroes.includes(heroId));
export const isExclusive = a => a.heroes !== 'all';
