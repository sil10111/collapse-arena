// v1.14 新英雄：哥特彩绘玻璃 · 墙体挂丝与三角织网刺客「墨蛛」
export const MOZHU = {
  id: 'mozhu', name: '墨蛛', title: '彩璃织网者', color: '#e11d48',
  stats: { maxHp: 990, moveSpeed: 338, radius: 19, tenacity: 0 },
  trait: {
    name: '彩璃蛛网', webSlow: 0.38, webHaste: 0.32, maxNodes: 3, nodeLife: 14, maxEdge: 780, rendPct: 0.06,
    desc: '在场上布下 3 个两两距离 ≤ 780 的琉璃节点时自动织成三角形「彩绘蛛网领域」：网内敌人减速 38% 并暴露草丛隐身视野，墨蛛在自家蛛网上移速 +32%。',
  },
  basic: {
    slot: 'basic', name: '蛛刺', short: '蛛刺', kind: 'spiderNeedle',
    range: 215, coneDeg: 100, dmg: 68, cd: 0.68, windup: 0.12, recovery: 0.1, castMoveMult: 0.78,
    rendPct: 0.06, rendCapMob: 120,
    desc: '近中程锐利绯红尖刺（68 物伤）；命中处于自家蛛网上的敌人时额外附带目标 6% 最大生命的撕裂法伤。',
  },
  passives: [
    { id: 'stainedVenom', name: '彩璃毒牙', tag: '斩杀', rendPct: 0.09, resetS1: true,
      desc: '蛛网撕裂伤害提升至目标 9% 最大生命，且击杀敌方英雄立即刷新「锚丝飞梭」。' },
    { id: 'silkWalker', name: '游丝影行', tag: '机动', webHasteBonus: 0.15, webCdr: 0.2,
      desc: '在自家蛛网上额外获得 +15% 移速与 20% 冷却加速。' },
  ],
  skills: [
    {
      slot: 's1', id: 'webAnchor', name: '锚丝飞梭', short: '锚丝', recastShort: '荡索', kind: 'webAnchor', aim: 'line',
      cd: 8.5, windup: 0.1, recovery: 0.08, range: 660, speed: 1750, width: 32,
      anchorLife: 10, recastWin: 4.0, swingSpeed: 1650, swingWidth: 64, dmg: 105, rootDur: 0.8,
      tags: ['锚丝', '二段荡索', '穿墙'],
      desc: '射出银白蛛丝钉入墙体/岩壁/防御塔（空旷处末端钉下临时锚点），持续 10 秒；4 秒内再次按 Q 沿蛛丝高速荡索穿墙滑行，撞击路径敌人造成 105 物伤并束缚 0.8 秒。',
    },
    {
      slot: 's2', id: 'weaveNode', name: '织域成网', short: '织网', kind: 'weaveNode', aim: 'point',
      cd: 5.0, windup: 0.1, recovery: 0.08, range: 580, minRange: 0, radius: 90,
      nodeLife: 14, maxNodes: 3, maxEdge: 780, dmg: 45,
      tags: ['布点', '三角成网', '反隐'],
      desc: '在目标点投放 1 个琉璃节点（持续 14 秒，最多 3 个，落地造成 45 法伤）；3 个节点满足距离时自动连成彩绘三角蛛网，减速并显形草丛敌人。',
    },
    {
      slot: 's3', id: 'constrictWeb', name: '收网绞杀', short: '收网', kind: 'constrictWeb', aim: 'point',
      cd: 18, windup: 0.12, recovery: 0.1, range: 640, minRange: 0, radius: 260, warn: 0.55,
      dmg: 195, stun: 1.25, pullDur: 0.3,
      tags: ['强拉', '聚拢', '大爆发'],
      desc: '0.55 秒预警后拉紧场上所有蛛丝与蛛网，将网内与节点附近所有敌人强制拖拽向蛛网中心并引爆彩璃碎裂（195 法伤 + 眩晕 1.25 秒），随后消耗节点。',
    },
  ],
};
