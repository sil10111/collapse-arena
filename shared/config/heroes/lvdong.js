// v1.14 新英雄：复古黑胶合成波 · 节拍卡点打野战士「律动」
export const LVDONG = {
  id: 'lvdong', name: '律动', title: '黑胶节拍手', color: '#ff2a85',
  stats: { maxHp: 1120, moveSpeed: 334, radius: 21, tenacity: 0 },
  trait: {
    name: '黑胶节拍', bpm: 80, period: 0.75, win: 0.16, encorePeriod: 0.55, encoreWin: 0.30,
    maxStreak: 5, streakDur: 4.5, streakMs: 0.04, streakJungle: 0.06, monsterDmg: 0.25,
    desc: '脚下以 0.75 秒（80 BPM）周期收缩发光节拍环；在判定窗（±0.16s）内释放普攻或技能触发「PERFECT」完美卡拍，叠加连拍（每层 +4% 移速与 +6% 清野伤害）并强化本次技能。对野怪与大小龙伤害 +25%。',
  },
  basic: {
    slot: 'basic', name: '音刃', short: '音刃', kind: 'vinylSlash',
    range: 230, coneDeg: 115, dmg: 64, perfectBonus: 22,
    cd: 0.72, windup: 0.13, recovery: 0.1, castMoveMult: 0.75,
    chainR: 280, chainDmg: 38, bassR: 150, bassDmg: 26, bassSlow: 0.25, bassSlowDur: 0.9,
    desc: '近中程霓虹声波斩（64 物伤，Perfect 额外 +22）；高音轨附带一道连锁电音弧弹向附近敌人（38 法伤），低音轨附带范围震荡（26 法伤）与 25% 减速。',
  },
  passives: [
    { id: 'grooveFlow', name: '连拍律动', tag: '续航', maxStreak: 7, heal: 35,
      desc: '连拍上限提升至 7 层，每次触发 Perfect 完美卡拍回复 35 点生命。' },
    { id: 'subwoofer', name: '重低音核', tag: '清野', monsterBonus: 0.15, bassSlow: 0.40,
      desc: '对野怪与大小龙伤害额外 +15%，低音轨音刃减速提升至 40%。' },
  ],
  skills: [
    {
      slot: 's1', id: 'bassSlide', name: '重低音滑步', short: '滑步', kind: 'bassSlide', aim: 'line',
      cd: 7.5, windup: 0.08, recovery: 0.1, dist: 370, speed: 1250, radius: 175, coneDeg: 130,
      dmg: 95, perfectShield: 130, perfectShieldDur: 2.5, perfectCdMult: 0.5,
      tags: ['位移', '穿薄墙', '卡拍减CD'],
      desc: '高速滑铲突进（370，可穿薄墙），终点扫出扇形低音冲击波（95 物伤）；Perfect 触发时冷却减半并获得 130 护盾（2.5 秒）。',
    },
    {
      slot: 's2', id: 'trackSwitch', name: '混音切轨', short: '切轨', kind: 'trackSwitch', aim: 'self',
      cd: 5.5, windup: 0.06, recovery: 0.08, radius: 190, perfectRadius: 270,
      dmg: 78, knock: 160, buffDur: 3.5, highMs: 0.12, highAs: 0.22, lowDr: 0.15,
      tags: ['切轨', '震退', '增益'],
      desc: '在「高音轨」（+12% 移速/+22% 攻速）与「低音轨」（+15% 减伤/震荡减速）间切换，瞬间震退周围敌人并造成 78 法伤；Perfect 触发时震荡范围扩大至 270 且增益时长翻倍。',
    },
    {
      slot: 's3', id: 'encoreFloor', name: '全频安可', short: '舞池', kind: 'encoreFloor', aim: 'self',
      cd: 20, windup: 0.14, recovery: 0.1, radius: 340, dur: 4.0, castDmg: 90, pulseDmg: 68,
      tags: ['舞池', '宽判', '声波'],
      desc: '展开持续 4 秒的霓虹频谱舞池（半径 340，展开造成 90 法伤）：舞池内节拍环加速、Perfect 判定窗翻倍放宽（±0.30s），每次触发 Perfect 向全舞池释放扩张声波造成 68 法伤。',
    },
  ],
};
