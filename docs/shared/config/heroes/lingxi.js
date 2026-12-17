// 潮音织梦师「灵汐」：远程法术护盾 / 治疗 / 战术辅助（珍珠青蓝）
export const LINGXI = {
  id: 'lingxi', name: '灵汐', title: '潮音织梦师', color: '#2dd4bf',
  stats: { maxHp: 960, moveSpeed: 325, radius: 20, tenacity: 0 },
  basic: {
    slot: 'basic', name: '潮音弹', short: '潮音', kind: 'tideOrb', range: 520, speed: 1100, width: 30, dmg: 46,
    cd: 0.9, windup: 0.16, recovery: 0.12, castMoveMult: 0.6, heal: 24, healRange: 650,
    desc: '发射水波光球（射程 520）造成 46 法术伤害；命中敌方英雄时为附近血量最低的友军回复 24 生命（1v1 中回复自身）。',
  },
  passives: [
    { id: 'tideShelter', name: '潮汐庇护', tag: '守护', healAmp: 0.2,
      desc: '灵汐提供的治疗与护盾效果 +20%。' },
    { id: 'surgeResonance', name: '激流共鸣', tag: '灵动', ms: 0.12, msDur: 1.5, window: 3, bonusDmg: 40, slowPct: 0.2, slowDur: 1,
      desc: '释放技能后 1.5 秒内移速 +12%，3 秒内下一次潮音弹额外造成 40 法术伤害并减速 20%。' },
  ],
  skills: [
    { slot: 's1', id: 'tideWave', name: '愈潮护盾', short: '愈潮', kind: 'tideWave', aim: 'line', cd: 8, windup: 0.15, recovery: 0.12,
      range: 620, speed: 950, width: 120, dmg: 80, slowPct: 0.25, slowDur: 1.2, shield: 90, shieldDur: 3, heal: 30, haste: 0.2, hasteDur: 1.5, tags: ['护盾', '穿透'],
      desc: '弧形潮汐波（射程 620）穿透友军：护盾 90 + 加速 20% + 治疗 30；命中敌人造成 80 法伤并减速 25%。灵汐自身同样获得护盾与加速。' },
    { slot: 's2', id: 'harmonyLink', name: '弦音链接', short: '链接', kind: 'harmonyLink', aim: 'none', cd: 14, windup: 0.05,
      range: 750, breakRange: 950, dur: 5, ms: 0.15, dr: 0.15, echoR: 170, echoDmg: 50, echoKnock: 150, echoKnockDur: 0.22, tags: ['链接', '保排'],
      desc: '与最近的友军（750 内，无友军时强化自身）建立光带链接 5 秒：双方移速 +15%、减伤 15%；链接期间灵汐每次放技能，都在链接友军周围触发回音震荡（50 法伤并击退贴脸敌人）。' },
    { slot: 's3', id: 'tideSanctum', name: '潮汐圣域', short: '圣域', kind: 'tideSanctum', aim: 'point', cd: 20, windup: 0.25, recovery: 0.15,
      range: 500, minRange: 0, radius: 280, dur: 3.5, healPerSec: 38, tenacity: 0.45, slow: 0.3, burstDmg: 100, burstHeal: 120, knock: 170, knockDur: 0.25, tags: ['圣域', '净化'],
      desc: '展开半径 280 的潮汐圣域 3.5 秒：友军每秒回复 38 生命并获得 45% 韧性，敌人减速 30%；结束时爆发净化波，击退敌人（100 法伤）并为友军回复 120 生命。' },
  ],
};
