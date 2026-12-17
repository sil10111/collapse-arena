// 噬影猎手「霜牙」：专属打野 / 近战物理爆发刺战（冰蓝 + 猩红）
export const SHUANGYA = {
  id: 'shuangya', name: '霜牙', title: '噬影猎手', color: '#38bdf8',
  stats: { maxHp: 1080, moveSpeed: 340, radius: 21, tenacity: 0 },
  // 底蕴（固有，不占被动位）
  trait: { name: '猎王本能', monsterDmg: 0.25, healPct: 0.12, maxHunt: 6, huntMs: 0.015, huntDmg: 0.03, assistWindow: 5,
    desc: '对野怪与龙王额外造成 25% 伤害；击杀大型野怪 / 龙王或参与击杀英雄：回复 12% 最大生命并叠加 1 层「狩猎印记」（最多 6 层，每层 +1.5% 移速、+3% 伤害）。' },
  basic: {
    slot: 'basic', name: '裂爪连击', short: '裂爪', range: 112, coneDeg: 120, cd: 0.45, windup: 0.07, recovery: 0.1,
    hits: [46, 50, 74], thirdStep: 20, thirdStepTime: 0.08, comboWindow: 1.3, castMoveMult: 0.55, preyBonus: 32, preyCdr: 0.6,
    desc: '高速双爪三段挥击 46/50/74；命中带「猎物标记」的目标时消耗标记，额外造成 32 点伤害并使掠影扑杀冷却 -0.6 秒。',
  },
  passives: [
    { id: 'deepFrost', name: '深寒猎手', tag: '控制', slowPct: 0.25, slowDur: 1.2, basicAmp: 0.12,
      desc: '技能命中施加 1.2 秒 25% 冰寒减速；普攻对减速中的目标额外造成 12% 伤害。' },
    { id: 'bloodClaw', name: '噬血利爪', tag: '续航', lifesteal: 0.1, monsterLifesteal: 0.18, lowHp: 0.4, lowHpAs: 0.25,
      desc: '普攻伤害的 10% 转化为生命（对野怪 18%）；生命低于 40% 时攻速 +25%。' },
  ],
  skills: [
    { slot: 's1', id: 'pounce', name: '掠影扑杀', short: '扑杀', kind: 'pounce', aim: 'line', cd: 7, windup: 0.08,
      dist: 380, speed: 1700, width: 72, dmg: 110, markDur: 4, refund: 0.4, tags: ['位移', '穿墙'],
      desc: '高速突进 380（可穿越野区岩壁 / 石柱），路径斩击造成 110 伤害并施加 4 秒「猎物标记」；命中英雄或大型野怪返还 40% 冷却。' },
    { slot: 's2', id: 'bloodMoon', name: '血月旋刃', short: '旋刃', kind: 'bloodMoon', aim: 'none', cd: 9, windup: 0.05,
      dur: 2.5, tick: 0.25, r1: 140, r2: 240, dmgIn: 24, dmgOut: 16, monsterMult: 1.6, pull: 10, shield: 110, shieldPct: 0.06, tags: ['持续', '护盾'],
      desc: '双层旋刃环绕自身 2.5 秒：每 0.25 秒切割内圈（140）敌人 24、外圈（240）敌人 16 伤害并向内拉扯；对野怪伤害 +60%。施放时获得 110 + 6% 最大生命护盾。' },
    { slot: 's3', id: 'huntFinale', name: '终结猎杀', short: '猎杀', kind: 'huntFinale', aim: 'point', cd: 14, windup: 0.4, recovery: 0.15,
      range: 520, minRange: 100, radius: 160, dmg: 140, missingAmp: 1.2, monsterTrue: 320, monsterTruePct: 0.08, tags: ['斩杀', '真伤'],
      desc: '锁定区域（最远 520）0.4 秒后落下十字血月斩：造成 140 伤害，目标每损失 10% 生命伤害 +12%；对野怪 / 龙王额外造成 320 + 8% 最大生命真实伤害（可抢龙）。' },
  ],
};
