// 3v3 双线战场：经济数值（所有数值可在此调整）
export const ECONOMY = {
  startGold: 400,              // 开局金币
  passivePerSec: 2,            // 被动收入（金币/秒）
  lastHit: { melee: 20, ranged: 15, siege: 45 },   // 补刀（最后一击）奖励
  shareRadius: 600,            // 附近友方英雄（未补刀）分享范围
  shareRatio: 0.4,             // 分享比例（按补刀奖励的 40%）
  heroKill: 200,               // 击杀英雄
  assistPool: 100,             // 助攻者平分
  assistWindow: 10,            // 助攻判定窗口（秒）
  towerTeam: 150,              // 摧毁防御塔：全队每人
  respawn: { base: 6, perMin: 1.2, max: 30 },     // 复活时间 = base + perMin * 分钟（上限 max）
  sellRatio: 0.7,              // 出售返还 70%
  shopRadius: 380,             // 泉水商店范围（死亡时也可购买）
  fountainRadius: 380,         // 泉水回复范围
  fountainHeal: 0.12,          // 每秒回复最大生命比例
  fountainLaser: 500,          // 敌方英雄进入泉水核心的真实伤害/秒
  fountainCore: 260,
  recallTime: 4,               // 回城引导（秒）
  timeLimit: 20 * 60,          // 时间上限：按建筑剩余生命判定
};
