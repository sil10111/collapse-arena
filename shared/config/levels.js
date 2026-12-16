// 3v3 英雄等级（1–15）：经验来源与每级属性成长（1v1 不使用等级）
export const LEVELS = {
  max: 15,
  // 从 n 级升到 n+1 级所需经验：base + step * (n - 1)
  xpBase: 200, xpStep: 55,
  // 经验来源
  minionXp: { melee: 16, ranged: 12, siege: 32 },   // 敌方小兵在附近死亡（范围内所有英雄各得全额）
  minionRadius: 600,                                // 与金币分享范围一致
  heroKill: 120, heroKillPerLevel: 10,              // 击杀：120 + 受害者等级 × 10
  assist: 45,                                       // 每名助攻者
  tower: 80,                                       // 摧毁防御塔：全队每人
  passivePerSec: 1.2,                               // 被动经验（防止掉队）
  // 每升 1 级（相对 1 级）的成长；伤害与护甲/法抗与装备叠加，最终仍受上限约束
  growth: { hpPct: 0.06, dmg: 0.04, armor: 0.012, mr: 0.012, ms: 0.003 },
  // 升级：提高最大生命并回复增加的那部分（不额外治疗）
};
export const xpToNext = lv => (lv >= LEVELS.max ? Infinity : LEVELS.xpBase + LEVELS.xpStep * (lv - 1));
/** 达到某等级所需的累计经验 */
export const xpForLevel = lv => { let s = 0; for (let i = 1; i < lv; i++) s += xpToNext(i); return s; };
