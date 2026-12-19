// 3v3 装备：基础件（300–500）与成装（1000–1800，由基础件合成，已拥有的组件抵扣价格）
// 属性：ad 物理/真实伤害% · ap 法术伤害% · as 攻速% · hp 生命 · armor 物理减伤 · mr 法抗 · ms 移速% · cdr 技能急速 · ls 吸血 · ten 韧性
// 被动：burn 普攻灼烧（每秒伤害，2 秒） · guard 低血护盾（生命 < 30% 时获得护盾，30 秒冷却）
export const ITEMS = [
  { id: 'longSword',   name: '长剑',       cost: 350, tier: 1, icon: '⚔', stats: { ad: 0.10 } },
  { id: 'amplifyTome', name: '增幅法典',   cost: 400, tier: 1, icon: '✧', stats: { ap: 0.12 } },
  { id: 'dagger',      name: '短匕',       cost: 300, tier: 1, icon: '†', stats: { as: 0.12 } },
  { id: 'rubyCrystal', name: '红水晶',     cost: 400, tier: 1, icon: '♦', stats: { hp: 180 } },
  { id: 'clothArmor',  name: '布甲',       cost: 300, tier: 1, icon: '▣', stats: { armor: 0.10 } },
  { id: 'nullMantle',  name: '抗魔斗篷',   cost: 300, tier: 1, icon: '◈', stats: { mr: 0.10 } },
  { id: 'boots',       name: '疾行之靴',   cost: 300, tier: 1, icon: '»', stats: { ms: 0.08 } },
  { id: 'vampScepter', name: '吸血权杖',   cost: 450, tier: 1, icon: '♠', stats: { ad: 0.06, ls: 0.08 } },
  { id: 'hasteGem',    name: '时光宝石',   cost: 400, tier: 1, icon: '◷', stats: { cdr: 0.10 } },
  { id: 'bloodBlade',  name: '饮血战刃',   cost: 1500, tier: 2, icon: '⚔', from: ['longSword', 'vampScepter'], stats: { ad: 0.22, ls: 0.15 } },
  { id: 'infernoStaff', name: '炼狱法杖',  cost: 1600, tier: 2, icon: '✺', from: ['amplifyTome', 'hasteGem'], stats: { ap: 0.25, cdr: 0.15 } },
  { id: 'emberClaw',   name: '余烬之爪',   cost: 1300, tier: 2, icon: '☄', from: ['dagger', 'longSword'], stats: { as: 0.25, ad: 0.10, burn: 30 }, passive: '普攻灼烧：2 秒内造成 60 真实伤害' },
  { id: 'guardianPlate', name: '守护者铠甲', cost: 1700, tier: 2, icon: '⛨', from: ['rubyCrystal', 'clothArmor'], stats: { hp: 350, armor: 0.20, guard: 300 }, passive: '生命低于 30% 时获得 300 护盾（30 秒冷却）' },
  { id: 'swiftTreads', name: '迅捷战靴',   cost: 1000, tier: 2, icon: '⇶', from: ['boots', 'nullMantle'], stats: { ms: 0.14, mr: 0.18, ten: 0.15 } },
];
export const ITEM_BY_ID = Object.fromEntries(ITEMS.map(i => [i.id, i]));
export const MAX_ITEMS = 6;
export const STAT_NAMES = { ad: '物理伤害', ap: '法术伤害', as: '攻速', hp: '生命', armor: '护甲', mr: '法抗', ms: '移速', cdr: '技能急速', ls: '吸血', ten: '韧性', burn: '灼烧', guard: '护盾' };
/** 每个英雄的推荐出装（顺序即 AI 购买顺序） */
export const RECOMMENDED = {
  duanfeng: ['bloodBlade', 'emberClaw', 'swiftTreads', 'guardianPlate'],
  tuntian: ['guardianPlate', 'swiftTreads', 'bloodBlade', 'emberClaw'],
  shengshe: ['infernoStaff', 'emberClaw', 'swiftTreads', 'guardianPlate'],
  yesuo: ['bloodBlade', 'swiftTreads', 'emberClaw', 'guardianPlate'],
  panyue: ['guardianPlate', 'swiftTreads', 'bloodBlade', 'emberClaw'],
  shuangya: ['bloodBlade', 'swiftTreads', 'emberClaw', 'guardianPlate'],
  xinglv: ['infernoStaff', 'swiftTreads', 'guardianPlate', 'emberClaw'],
  lingxi: ['guardianPlate', 'swiftTreads', 'infernoStaff', 'emberClaw'],
  shisha: ['infernoStaff', 'swiftTreads', 'guardianPlate', 'emberClaw'],
  zhezhi: ['bloodBlade', 'swiftTreads', 'emberClaw', 'guardianPlate'],
  kuijiang: ['guardianPlate', 'swiftTreads', 'infernoStaff', 'emberClaw'],
  lvdong: ['bloodBlade', 'swiftTreads', 'emberClaw', 'guardianPlate'],
  mozhu: ['bloodBlade', 'swiftTreads', 'emberClaw', 'guardianPlate'],
  liangyi: ['bloodBlade', 'guardianPlate', 'swiftTreads', 'emberClaw'],
};
/** 汇总装备属性（派生值：每次从零计算） */
export function itemStats(ids) {
  const s = { ad: 0, ap: 0, as: 0, hp: 0, armor: 0, mr: 0, ms: 0, cdr: 0, ls: 0, ten: 0, burn: 0, guard: 0 };
  for (const id of ids) { const it = ITEM_BY_ID[id]; if (it) for (const k in it.stats) s[k] += it.stats[k]; }
  s.armor = Math.min(0.5, s.armor); s.mr = Math.min(0.5, s.mr); s.cdr = Math.min(0.5, s.cdr);
  return s;
}
/** 实际价格：已拥有的组件抵扣（每个组件只抵扣一次） */
export function priceFor(ids, id) {
  const it = ITEM_BY_ID[id]; if (!it) return { cost: Infinity, use: [] };
  const left = ids.slice(), use = [];
  let cost = it.cost;
  for (const c of it.from || []) { const i = left.indexOf(c); if (i >= 0) { left.splice(i, 1); use.push(c); cost -= ITEM_BY_ID[c].cost; } }
  return { cost: Math.max(0, cost), use };
}
export const fmtStat = (k, v) => k === 'hp' || k === 'burn' || k === 'guard' ? '+' + v + ' ' + STAT_NAMES[k] : '+' + Math.round(v * 100) + '% ' + STAT_NAMES[k];
