// v1.14 新英雄：极简黑白太极 · 1 级双形态切换与异色湮灭战士「两仪」
export const LIANGYI = {
  id: 'liangyi', name: '两仪', title: '太极流转者', color: '#f8fafc',
  stats: { maxHp: 1140, moveSpeed: 330, radius: 21, tenacity: 0 },
  trait: {
    name: '两仪湮灭', markDur: 5.0, burstTrue: 95, heal: 75, cdr: 1.5,
    desc: '阳形态攻击挂「阳印」，阴形态挂「阴印」。当异色形态技能命中已有印记的敌人时，立即触发「两仪湮灭」：造成 95 真实伤害、回复自身 75 生命，并返还 Q/E 冷却 1.5 秒。',
  },
  basic: {
    slot: 'basic', name: '太极劲', short: '太极劲', yinShort: '月弧刃', kind: 'taijiBasic',
    range: 210, coneDeg: 130, dmg: 68, yinRange: 440, yinSpeed: 1280, yinWidth: 34, yinDmg: 56,
    cd: 0.76, windup: 0.13, recovery: 0.1, castMoveMult: 0.7,
    desc: '阳形态为近战重击（68 物伤，挂阳印）；阴形态为中程月弧气刃（射程 440，56 法伤，挂阴印）。',
  },
  passives: [
    { id: 'wujiReturn', name: '无极归元', tag: '湮灭', burstTrue: 125, extraHeal: 45,
      desc: '触发「两仪湮灭」时真实伤害提升至 125，并额外回复 45 点生命。' },
    { id: 'taijiHarmony', name: '太极生仪', tag: '连招', dur: 2.5, bonus: 0.2,
      desc: '释放「两仪流转」切换形态后 2.5 秒内，下一次普攻或技能伤害 +20%。' },
  ],
  skills: [
    {
      slot: 's1', id: 'yangPalm', name: '烈日崩掌 / 寒月双刃', short: '崩掌', yinShort: '双刃', kind: 'taijiS1', aim: 'line',
      cd: 6.5, windup: 0.15, recovery: 0.1, range: 260, coneDeg: 120, dmg: 105, knock: 190,
      yinRange: 580, yinSpeed: 1250, yinWidth: 42, yinDmg: 62, yinSpread: 16,
      tags: ['双形态', '击退/穿透'],
      desc: '【阳·烈日崩掌】扇形重掌造成 105 物伤并击退敌人（挂阳印）；【阴·寒月双刃】交错掷出两道穿透月牙刃，每道 62 法伤（挂阴印）。',
    },
    {
      slot: 's2', id: 'yangSlam', name: '镇岳砸地 / 虚影侧闪', short: '镇岳', yinShort: '侧闪', kind: 'taijiS2', aim: 'point', yinAim: 'line',
      cd: 9.0, windup: 0.24, yinWindup: 0.05, recovery: 0.1, range: 420, minRange: 0, radius: 175,
      dmg: 110, stun: 0.9, shield: 140, shieldDur: 3.0,
      yinDist: 330, yinSpeed: 1200, yinDmg: 68, yinSlow: 0.3, yinSlowDur: 1.5, yinTrailDur: 2.2,
      tags: ['双形态', '眩晕/位移'],
      desc: '【阳·镇岳砸地】跃砸目标范围造成 110 物伤、眩晕 0.9 秒并获 140 护盾（挂阳印）；【阴·虚影侧闪】滑步位移（可穿薄墙），留下 2.2 秒减速月痕并造成 68 法伤（挂阴印）。',
    },
    {
      slot: 's3', id: 'taijiShift', name: '两仪流转', short: '流转', kind: 'taijiShift', aim: 'self',
      cd: 2.0, windup: 0.04, recovery: 0.06, radius: 185, dmg: 55, haste: 0.25, hasteDur: 1.5,
      tags: ['1级切态', '2秒CD'],
      desc: '2 秒冷却，1 级可用：瞬间反转当前阴阳形态（阳↔阴），释放太极震荡波造成 55 伤害（挂新形态印记，可触发湮灭）并获得 25% 移速加成（1.5 秒）。',
    },
  ],
};
