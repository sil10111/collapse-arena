// 折纸「折纸」：东方宣纸朱砂 · 折纸屏风弹射射手（宣纸白 + 朱砂红 + 墨青；折纸多边形与朱红印章光环）
export const ZHEZHI = {
  id: 'zhezhi', name: '折纸', title: '朱砂折纸师', color: '#ef4444',
  stats: { maxHp: 860, moveSpeed: 330, radius: 19, tenacity: 0 },
  basic: {
    slot: 'basic', name: '纸刃', short: '纸刃', kind: 'paperBlade', range: 540, speed: 1300, width: 22, dmg: 54,
    cd: 0.8, windup: 0.13, recovery: 0.1, castMoveMult: 0.65, bounceR: 270, bounceDmg: 0.6,
    desc: '掷出中远程折纸飞镖（射程 540）造成 54 物理伤害；命中后若 270 内有另一敌人，自动弹射 1 次（60% 伤害，朱红细线）。',
  },
  passives: [
    { id: 'origamiEdge', name: '千纸锋', tag: '弹射', bounceDmg: 0.85,
      desc: '纸刃弹射伤害提升至 85%。' },
    { id: 'paperStep', name: '纸翼轻身', tag: '灵动', ms: 0.2, dur: 1.5,
      desc: '释放技能后 1.5 秒内移速 +20%。' },
  ],
  skills: [
    { slot: 's1', id: 'foldScreen', name: '折风屏障', short: '屏风', kind: 'foldScreen', aim: 'point', cd: 12, windup: 0.18, recovery: 0.1,
      range: 560, minRange: 0, len: 340, thick: 46, dur: 4.5, allyHaste: 0.3, amp: 0.35, rangeMult: 1.3, speedMult: 1.25, enemySlow: 0.25, tags: ['屏风', '增幅'],
      desc: '在目标点竖起一面可穿过的朱砂宣纸屏风（长 340，垂直于施法方向，持续 4.5 秒）：友军穿过加速 30%；折纸自身的普攻与千纸鹤穿过屏风会被折光增幅（伤害 +35%、加速、射程 ×1.3）；敌人碰到屏风减速 25%。' },
    { slot: 's2', id: 'paperGlide', name: '纸翼滑翔', short: '滑翔', kind: 'paperGlide', aim: 'line', cd: 10, windup: 0.05, recovery: 0.08,
      dist: 360, speed: 1100, craneSpeed: 520, craneLife: 3.2, craneR: 130, dmg: 95, seekR: 620, tags: ['位移', '追踪'],
      desc: '化作折纸鹤向指定方向滑翔 360，同时在起点放出一只自动追踪附近敌人的爆裂千纸鹤（半径 130，95 点伤害）。' },
    { slot: 's3', id: 'thousandCranes', name: '万鹤齐鸣', short: '万鹤', kind: 'thousandCranes', aim: 'line', cd: 17, windup: 0.22, recovery: 0.12,
      count: 5, fan: 36, speed: 640, range: 780, width: 56, dmg: 72, bounceExt: 0.8, maxBounce: 3, tags: ['扇形', '反弹'],
      desc: '沿目标方向扇形放出 5 只巨型朱砂千纸鹤（各 72 点伤害），命中墙体或折风屏障会发生真实物理反弹并延长 0.8 秒存续（最多 3 次），可配合屏风与墙角打出弹射连击。' },
  ],
};
