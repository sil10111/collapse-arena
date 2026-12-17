// 棱镜星法师「星律」：远程法术阵地控场 / 爆发（金 + 青）
export const XINGLV = {
  id: 'xinglv', name: '星律', title: '棱镜星法师', color: '#22d3ee',
  stats: { maxHp: 900, moveSpeed: 320, radius: 20, tenacity: 0 },
  basic: {
    slot: 'basic', name: '星芒矢', short: '星矢', kind: 'starBolt', range: 560, speed: 1300, width: 26, dmg: 60,
    cd: 0.85, windup: 0.16, recovery: 0.12, castMoveMult: 0.6, dustDur: 1.5,
    desc: '发射几何光矢（射程 560）造成 60 法术伤害，命中留下 1.5 秒星尘光环。',
  },
  passives: [
    { id: 'refractResonance', name: '折射共鸣', tag: '爆发', extraBeams: 1, prismDurBonus: 2,
      desc: '棱镜折射光束 +1（4 道），棱镜持续时间 +2 秒。' },
    { id: 'starShield', name: '星盾护体', tag: '生存', shield: 60, shieldPct: 0.04, dur: 2.5,
      desc: '每次释放技能获得 60 + 4% 最大生命的星盾，持续 2.5 秒。' },
  ],
  skills: [
    { slot: 's1', id: 'prism', name: '棱镜折射', short: '棱镜', kind: 'prism', aim: 'point', cd: 6.5, windup: 0.22, recovery: 0.12,
      range: 620, minRange: 140, maxPrisms: 2, prismDur: 6, laserW: 34, laserDmg: 85, beams: 3, beamFan: 26, beamLen: 400, beamW: 28, beamDmg: 70,
      netDmg: 45, slowPct: 0.25, slowDur: 1, tags: ['棱镜', '折射'],
      desc: '在目标点放置星光棱镜（最多 2 座，持续 6 秒）并向其发射激光（85 法伤）；激光穿过棱镜折射为 3 道光束（各 70 法伤并减速 25%），与另一座棱镜之间形成光网（45 法伤）。' },
    { slot: 's2', id: 'starLock', name: '星轨禁锢', short: '星轨', kind: 'starLock', aim: 'point', cd: 11, windup: 0.12, recovery: 0.12,
      range: 600, minRange: 120, radius: 175, warn: 0.65, root: 1.0, dmg: 80, prismAmp: 0.4, prismRange: 80, tags: ['禁锢', '预警'],
      desc: '目标区域展开旋转星盘，0.65 秒后向内收缩：禁锢 1 秒并造成 80 法伤；范围内有己方棱镜时折射增伤 40%。' },
    { slot: 's3', id: 'supernova', name: '超新星坍缩', short: '超新星', kind: 'supernova', aim: 'point', cd: 16, windup: 0.25, recovery: 0.15,
      range: 650, minRange: 150, radius: 300, delay: 1.2, slow: 0.25, dmg: 230, echoR: 170, echoDmg: 110, tags: ['大范围', '连锁'],
      desc: '锁定半径 300 的区域，1.2 秒内天体轨道向中心坍缩（减速 25%）后引爆造成 230 法伤；范围内每座己方棱镜共鸣二次引爆（半径 170，110 法伤）。' },
  ],
};
