// 暗影刺客「夜梭」：多段位移 + 粘滞暗影区域控制
export const YESUO = {
  id: 'yesuo', name: '夜梭', title: '暗影刺客', color: '#7c3aed',
  stats: { maxHp: 980, moveSpeed: 340, radius: 21, tenacity: 0 },
  basic: {
    slot: 'basic', name: '影刃', short: '影刃', range: 118, coneDeg: 110, cd: 0.55, windup: 0.1, recovery: 0.12,
    hits: [60, 64, 98], thirdShadow: 30, thirdStep: 26, thirdStepTime: 0.1, thirdSlowPct: 0, thirdSlowDur: 0,
    comboWindow: 1.4, castMoveMult: 0.5,
    desc: '双刃三段连斩 60/64/98，攻击间隔 0.55 秒；第三段额外造成 30 点暗影（法术）伤害。',
  },
  passives: [
    { id: 'shadowBind', name: '影缚', tag: '控制', maxStacks: 3, slowPerStack: 0.10, stackDur: 3, rootDur: 0.75, burstDmg: 50,
      desc: '技能命中叠加 1 层「粘影」（最多 3 层，每层减速 10%，持续 3 秒）；叠满 3 层时引爆：定身 0.75 秒并造成 50 点暗影伤害。' },
    { id: 'afterimage', name: '残影', tag: '爆发', window: 1.5, bonusDmg: 60, refund: 0.7,
      desc: '每次穿梭 / 影遁传送后 1.5 秒内，下一次普攻额外造成 60 点伤害，并使冷却最长的技能冷却减少 0.7 秒。' },
  ],
  skills: [
    { slot: 's1', id: 'shuttle', name: '穿梭', short: '穿梭', kind: 'shuttle', aim: 'line', cd: 5.5, charges: 2, windup: 0.08, lockout: 0.35,
      dist: 300, width: 56, dmg: 90, poolR: 90, poolDur: 4, poolSlow: 0.30, poolHaste: 0.15, tags: ['位移', '充能'],
      desc: '2 层充能（每层 5.5 秒）。朝方向瞬移 300，穿过路径上的敌人造成 90 伤害；在起点留下半径 90 的粘影池 4 秒：敌人减速 30%，夜梭在池中移速 +15%。' },
    { slot: 's2', id: 'shadowDart', name: '影遁', short: '影遁', kind: 'shadowDart', aim: 'line', cd: 10, windup: 0.12, recovery: 0.1,
      range: 520, speed: 1500, width: 34, stickDur: 3, jumpDmg: 125, jumpSlow: 0.3, jumpSlowDur: 1, tags: ['飞镖', '二段传送'],
      desc: '掷出影镖（射程 520），命中首个敌人后附着 3 秒；未命中则落在终点。3 秒内再次施放可瞬移到影镖旁，对附着目标造成 125 伤害并减速 30% 1 秒。' },
    { slot: 's3', id: 'abyss', name: '暗渊粘滞', short: '暗渊', kind: 'abyss', aim: 'point', cd: 16.5, windup: 0.25, recovery: 0.15,
      range: 560, minRange: 120, radius: 230, dur: 3, slow: 0.45, pullEvery: 0.5, pullDist: 34, collapseDmg: 200, stun: 1, s1RechargeMult: 2, tags: ['区域', '牵引', '眩晕'],
      desc: '在目标地点（最远 560）制造半径 230 的暗渊 3 秒：敌人减速 45%，每 0.5 秒被拉向中心；结束时坍缩造成 200 伤害并眩晕 1 秒。夜梭身处暗渊时穿梭充能速度翻倍。' },
  ],
};
