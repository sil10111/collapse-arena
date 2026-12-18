// 时砂「时砂」：复古黄铜时钟 · 时间回溯法师（黄铜齿轮 + 荧光琥珀 + 深铜；表盘刻度与旋转指针）
export const SHISHA = {
  id: 'shisha', name: '时砂', title: '黄铜时计师', color: '#f59e0b',
  stats: { maxHp: 900, moveSpeed: 322, radius: 20, tenacity: 0 },
  trait: { name: '时间残影', echo: 2.5, desc: '持续记录自身轨迹，身后留下 2.5 秒前的金色空心表盘残影（位置与当时血量）；「时空倒带」以此为回溯锚点。' },
  basic: {
    slot: 'basic', name: '时锥', short: '时锥', kind: 'timeDart', range: 520, speed: 1250, width: 24, dmg: 50,
    cd: 0.85, windup: 0.15, recovery: 0.1, castMoveMult: 0.6, stacks: 3, markDur: 4, delay: 0.8, burst: 75, burstR: 120,
    desc: '掷出黄铜指针飞镖（射程 520）造成 50 法术伤害并叠加时针刻印；叠满 3 层后 0.8 秒延迟时钟爆裂，对目标及周围造成 75 点范围伤害。',
  },
  passives: [
    { id: 'chronoLoop', name: '时序循环', tag: '回溯', cdr: 3,
      desc: '「时空倒带」后，其余技能冷却缩短 3 秒。' },
    { id: 'hourglassGuard', name: '沙漏庇护', tag: '生存', hpPct: 0.3, reduce: 0.3, dur: 2.5, cd: 20,
      desc: '生命低于 30% 时触发沙漏庇护：受到的伤害降低 30%，持续 2.5 秒（冷却 20 秒）。' },
  ],
  skills: [
    { slot: 's1', id: 'pendulum', name: '钟摆双返', short: '钟摆', kind: 'pendulum', aim: 'line', cd: 7, windup: 0.16, recovery: 0.1,
      range: 640, speed: 900, width: 84, hover: 0.4, dmg: 75, backDmg: 110, slowPct: 0.3, slowDur: 1.2, tags: ['往返', '走位'],
      desc: '掷出旋转齿轮钟摆（射程 640，去程 75 法伤），到达终点悬停 0.4 秒后自动折返回时砂当前位置：走位可拉动回程弹道，回程造成 110 法伤并减速 30%。' },
    { slot: 's2', id: 'rewind', name: '时空倒带', short: '倒带', kind: 'rewind', aim: 'self', cd: 14, windup: 0.05, recovery: 0.1,
      healPct: 0.45, radius: 150, dmg: 60, tags: ['回溯', '回复', '穿墙'],
      desc: '瞬间回溯到 2.5 秒前残影的位置（可穿越岩壁），回复这 2.5 秒内损失血量的 45%；起点与终点各爆出一圈黄铜冲击波（半径 150，60 法伤）。' },
    { slot: 's3', id: 'stasisField', name: '停摆钟域', short: '钟域', kind: 'stasisField', aim: 'point', cd: 18, windup: 0.2, recovery: 0.12,
      range: 680, minRange: 140, radius: 290, warn: 0.6, dur: 3, slowPct: 0.7, projSlow: 0.3, lag: 0.35, burst: 120, tags: ['大范围', '凝滞', '滞后'],
      desc: '目标区域展开大表盘结界，0.6 秒刻度预警后生效，持续 3 秒：领域内敌方单位强力凝滞（减速 70%），敌方弹道减速至 30%；期间敌人受到伤害的 35% 被滞后，结界指针归零时连同 120 点爆发一并结算。' },
  ],
};
