// 小技能（战术技能）配置：开局前准备阶段选择 1 个，所有数值可调。
// 槽位名为 'sp'。除「净化」外，被眩晕/击飞/击退时不能释放；「闪现」可在任意技能前摇/施法中释放并改变其朝向与出手点。

export const SPELLS = {
  flash: {
    id: 'flash', name: '闪现', short: '闪现', color: '#fbbf24', aim: 'line',
    brief: '瞬移 250 · 可改技能朝向',
    cd: 22,
    range: 250,          // 位移距离（px）；落点会被安全修正：不会落入石柱或外墙之外
    minRange: 40,        // 有效距离低于此值（贴墙）则不释放、不进冷却
    redirectRange: 700,  // 无拖动点按时：对手在此距离内则把技能转向对手，否则沿闪现方向
    desc: '向指定方向瞬间位移 250。可在技能前摇中释放：不打断技能，并让技能从新位置、新朝向出手（剑气闪）。',
  },
  frenzy: {
    id: 'frenzy', name: '狂暴', short: '狂暴', color: '#f97316', aim: 'none',
    brief: '伤害+25% 吸血 20%',
    cd: 26, dur: 5.5,
    dmg: 0.25,           // 造成伤害 +25%
    haste: 0.20,         // 冷却加速 / 出手更快 +20%
    speed: 0.15,         // 移速 +15%
    tenacity: 0.25,      // 韧性 +25%
    lifesteal: 0.20,     // 造成伤害的 20% 转为生命
    desc: '5.5 秒：伤害 +25%、冷却加速 20%、移速 +15%、韧性 +25%、20% 吸血。',
  },
  weaken: {
    id: 'weaken', name: '弱化', short: '弱化', color: '#a78bfa', aim: 'none',
    brief: '敌方伤害-30% 减速',
    cd: 24, dur: 4.0, radius: 350,
    enemyDmgDown: 0.30,  // 范围内敌人造成伤害 -30%
    slow: 0.25,          // 范围内敌人减速 25%
    selfReduce: 0.15,    // 自身减伤 15%
    desc: '释放 4 秒弱化光环（半径 350）：范围内敌人伤害 -30%、减速 25%；自身减伤 15%。',
  },
  cleanse: {
    id: 'cleanse', name: '净化', short: '净化', color: '#67e8f9', aim: 'none',
    brief: '解控 · 霸体 1.2 秒',
    cd: 24,
    unstoppable: 1.2,    // 净化后霸体时长
    speed: 0.25, speedDur: 1.5,
    desc: '立即解除全部控制与负面（可在被控时释放），并获得 1.2 秒霸体与 1.5 秒 +25% 移速。',
  },
  sprint: {
    id: 'sprint', name: '疾跑', short: '疾跑', color: '#2dd4bf', aim: 'none',
    brief: '移速+35% 免疫减速',
    cd: 22, dur: 6.0,
    speed: 0.35,         // 移速 +35%
    desc: '6 秒内移速 +35%，并免疫减速（立即解除当前减速）。',
  },
};
export const SPELL_LIST = Object.values(SPELLS);
export const DEFAULT_SPELL = 'flash';
