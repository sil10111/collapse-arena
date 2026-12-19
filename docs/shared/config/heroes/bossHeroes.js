// Boss 讨伐模式专属 6 名角色：Boss 专属 3 名（渊核/骸皇/灾厄）+ 清除者专属 3 名（猎核/圣律/铁壁）

// ==================== Boss 专属角色 (bossRole: 'boss') ====================

export const YUANHE = {
  id: 'yuanhe', name: '渊核', title: '深渊弹幕核心', role: 'Boss专属', bossRole: 'boss',
  color: '#ff2a4b', accent: '#fbbf24', bg: '#1a0910',
  summary: '多层星环深渊巨核。用扇形核脉冲、四向旋转激光、12发环形弹幕与全员点名落雷封锁全场走位。',
  stats: { maxHp: 1180, radius: 30, moveSpeed: 312, tenacity: 0.1, resist: 0.08 },
  passives: [
    { id: 'abyssCore', name: '熔核过载', tag: '弹幕', desc: '核脉冲与星环弹幕射程 +12%，命中附加 25% 减速（1.2秒）。' },
    { id: 'collapseEcho', name: '坍缩余震', tag: '爆发', desc: '四向扫射与坍缩天灾伤害 +12%。' },
  ],
  basic: {
    slot: 'basic', name: '核脉冲', short: '核弹', kind: 'corePulse',
    cd: 0.68, windup: 0.14, recovery: 0.14, castMoveMult: 0.5,
    range: 560, speed: 940, width: 14, count: 3, spread: 0.34, dmg: 52,
    desc: '发射 3 发扇形熔核弹，每发造成 52 法伤。',
  },
  skills: [
    {
      slot: 's1', name: '四向扫射', short: '扫射', kind: 'crossLaser', aim: 'dir',
      cd: 7.5, windup: 0.15, recovery: 0.15, castMoveMult: 0.45,
      warn: 0.55, dur: 2.0, length: 560, width: 32, rotRad: Math.PI / 2, tick: 0.25, tickDmg: 48,
      desc: '0.55 秒预警后展开 4 道十字深渊激光束同步旋转 90°，持续扫射造成高额法伤。',
    },
    {
      slot: 's2', name: '星环弹幕', short: '星环', kind: 'ringBarrage', aim: 'self',
      cd: 8.5, windup: 0.18, recovery: 0.16, castMoveMult: 0.4,
      count: 12, range: 540, speed: 680, width: 16, dmg: 76, knockR: 210, knockDist: 170, slowPct: 0.35, slowDur: 1.6,
      desc: '向外发射 12 枚环形扩散熔核球（76 法伤），同时震退并减速近身清除者。',
    },
    {
      slot: 's3', name: '坍缩天灾', short: '天灾', kind: 'collapseStorm', aim: 'self',
      cd: 14, windup: 0.2, recovery: 0.2, castMoveMult: 0.5,
      waves: 3, waveGap: 0.65, warn: 0.65, radius: 135, dmg: 145,
      desc: '在所有存活敌方清除者脚下点名生成 3 段连锁红金落雷预警圈，每段引爆造成 145 法伤。',
    },
  ],
};

export const HAIHUANG = {
  id: 'haihuang', name: '骸皇', title: '霜骨召唤主宰', role: 'Boss专属', bossRole: 'boss',
  color: '#38bdf8', accent: '#e2e8f0', bg: '#0c161d',
  summary: '霜骨王冠主宰。挥舞吸血骨镰，召唤骸骨守卫分担火力，升起死域骨牢分割阵型并汲魂回盾。',
  stats: { maxHp: 1240, radius: 30, moveSpeed: 318, tenacity: 0.12, resist: 0.1 },
  passives: [
    { id: 'boneLegion', name: '骸骨军团', tag: '召唤', desc: '骸骨守卫生命 +25%、攻击伤害 +20%。' },
    { id: 'frostSiphon', name: '寒魂汲取', tag: '续航', desc: '骨镰吸血量 +35%，死域骨牢减速提升至 65%。' },
  ],
  basic: {
    slot: 'basic', name: '骨镰', short: '骨镰', kind: 'boneScythe',
    cd: 0.72, windup: 0.16, recovery: 0.16, castMoveMult: 0.55,
    range: 195, arc: 1.9, dmg: 76, healPerHit: 48,
    desc: '大范围弧形骨镰横扫（76 物伤），每命中一名清除者回复 48 生命。',
  },
  skills: [
    {
      slot: 's1', name: '唤骸卫', short: '骸卫', kind: 'summonGuard', aim: 'self',
      cd: 9.5, windup: 0.2, recovery: 0.15, castMoveMult: 0.6,
      count: 2, maxGuards: 6, guardHp: 380, guardDmg: 38, guardSpeed: 280, guardDur: 16,
      desc: '召唤 2 只几何骸骨守卫自动追击清除者并吸收火力（血量随人数缩放，可被击杀）。',
    },
    {
      slot: 's2', name: '死域骨牢', short: '骨牢', kind: 'boneCage', aim: 'dir',
      cd: 9.0, windup: 0.18, recovery: 0.15, castMoveMult: 0.5,
      range: 560, warn: 0.5, dur: 3.6, radius: 195, tick: 0.45, tickDmg: 42, slowPct: 0.55,
      desc: '目标区域 0.5 秒预警后升起环形骨刺牢笼，持续 3.6 秒造成法伤与 55% 减速分割阵型。',
    },
    {
      slot: 's3', name: '万骸汲魂', short: '汲魂', kind: 'soulDrain', aim: 'self',
      cd: 15, windup: 0.22, recovery: 0.2, castMoveMult: 0.45,
      warn: 0.55, radius: 340, dmg: 160, shieldPerTarget: 160, shieldDur: 4.5, healPerTarget: 85,
      desc: '展开巨型汲魂法阵，汲取范围内所有清除者与骸骨守卫转化为高额护盾并范围引爆（160 法伤）。',
    },
  ],
};

export const ZAIE = {
  id: 'zaie', name: '灾厄', title: '狂暴冲锋巨兽', role: 'Boss专属', bossRole: 'boss',
  color: '#f97316', accent: '#fbbf24', bg: '#170d08',
  summary: '熔岩重甲巨角猛兽。三击震地、霸体长距践踏撞墙余波、怒吼清控护盾与末日跃击灼烧裂地。',
  stats: { maxHp: 1300, radius: 32, moveSpeed: 324, tenacity: 0.15, resist: 0.08 },
  passives: [
    { id: 'moltenArmor', name: '熔岩重甲', tag: '护盾', desc: '怒意咆哮护盾 +30%，末日跃击灼烧持续延长 1.5 秒。' },
    { id: 'quakeFury', name: '震地狂怒', tag: '冲锋', desc: '狂飙践踏与裂地重爪地震波伤害 +18%。' },
  ],
  basic: {
    slot: 'basic', name: '裂地重爪', short: '重爪', kind: 'rendClaw',
    cd: 0.68, windup: 0.16, recovery: 0.16, castMoveMult: 0.55,
    range: 175, arc: 1.7, dmg: 78, quakeRadius: 210, quakeDmg: 95,
    desc: '宽幅重爪挥击（78 物伤），每第 3 下砸出范围地震波（95 物伤）。',
  },
  skills: [
    {
      slot: 's1', name: '狂飙践踏', short: '践踏', kind: 'rampageCharge', aim: 'dir',
      cd: 7.5, windup: 0.18, recovery: 0.18, castMoveMult: 0.2,
      dist: 620, speed: 1220, width: 58, dmg: 120, knockDist: 200, slamRadius: 230, slamDmg: 115, slamStun: 0.9,
      desc: '长距离霸体高速冲锋（620）撞飞沿途清除者（120 物伤），撞墙触发大范围震地余波。',
    },
    {
      slot: 's2', name: '怒意咆哮', short: '咆哮', kind: 'wrathRoar', aim: 'self',
      cd: 9.0, windup: 0.15, recovery: 0.15, castMoveMult: 0.5,
      radius: 260, dmg: 92, knockDist: 190, slowPct: 0.4, slowDur: 2.0, shield: 220, shieldDur: 3.5,
      desc: '清除自身减速与弱控，获 220 护盾并环形震飞减速周围清除者（92 法伤）。',
    },
    {
      slot: 's3', name: '末日跃击', short: '末日', kind: 'doomLeap', aim: 'dir',
      cd: 14.5, windup: 0.18, recovery: 0.22, castMoveMult: 0,
      range: 640, warn: 0.65, radius: 245, dmg: 195, stunDur: 1.1, scorchDur: 4.0, scorchTick: 0.5, scorchDmg: 36,
      desc: '跃起锁定超大预警圈，砸落造成 195 范围伤害与 1.1 秒群体眩晕，留下 4 秒灼烧裂地。',
    },
  ],
};

// ==================== 清除者专属角色 (bossRole: 'cleaner') ====================

export const LIEHE = {
  id: 'liehe', name: '猎核', title: '破甲弱点狙击手', role: '清除者专属', bossRole: 'cleaner',
  color: '#34d399', accent: '#e2e8f0', bg: '#0b161a',
  summary: '远程破甲狙击手。百分比穿甲弹持续压血，全队共享弱点标记削抗增伤，轨道穿心斩杀低血 Boss。',
  stats: { maxHp: 940, radius: 21, moveSpeed: 336, tenacity: 0.05, resist: 0.05 },
  passives: [
    { id: 'weakSpot', name: '精准校靶', tag: '破甲', desc: '弱点标记持续延长至 6.5 秒，穿甲弹百分比上限提升至 230。' },
    { id: 'tacticalReload', name: '速装弹匣', tag: '机动', desc: '战术翻滚冷却减少 1.2 秒，强化狙击伤害提升至 +110%。' },
  ],
  basic: {
    slot: 'basic', name: '穿甲弹', short: '穿甲', kind: 'pierceShot',
    cd: 0.64, windup: 0.12, recovery: 0.14, castMoveMult: 0.45,
    range: 620, speed: 1280, width: 10, dmg: 58, bossPctHp: 0.025, bossPctCap: 180,
    desc: '远程狙击（58 物伤），对 Boss 额外附加当前生命 2.5% 伤害（上限 180）。',
  },
  skills: [
    {
      slot: 's1', name: '弱点标记', short: '标记', kind: 'weakMark', aim: 'dir',
      cd: 7.5, windup: 0.14, recovery: 0.14, castMoveMult: 0.6,
      range: 700, speed: 1380, width: 18, dmg: 78, markDur: 5.0, shredPct: 0.25, trueBonus: 0.12,
      desc: '给 Boss 挂上 5 秒弱点印记：全队清除者攻击时削减 Boss 25% 双抗并附加 12% 额外真伤。',
    },
    {
      slot: 's2', name: '战术翻滚', short: '翻滚', kind: 'tacRoll', aim: 'dir',
      cd: 6.5, windup: 0.05, recovery: 0.08, castMoveMult: 0,
      dist: 330, speed: 1350, empowerMult: 1.8, empowerDur: 4.5,
      desc: '高速战术翻滚拉开距离，立即强化下一发穿甲弹（+80% 伤害）。',
    },
    {
      slot: 's3', name: '轨道穿心', short: '穿心', kind: 'orbitalPierce', aim: 'dir',
      cd: 13.5, windup: 0.42, recovery: 0.2, castMoveMult: 0.1,
      length: 920, width: 34, dmg: 185, execBonusMax: 190, ignoreArmor: 0.5,
      desc: '短暂蓄能射出贯穿全场的翠绿穿甲光束（无视 50% 双抗），Boss 血越低斩杀伤害越高。',
    },
  ],
};

export const SHENGLV = {
  id: 'shenglv', name: '圣律', title: '战地急救牧师', role: '清除者专属', bossRole: 'cleaner',
  color: '#fbbf24', accent: '#67e8f9', bg: '#17140b',
  summary: '团队核心奶妈与减伤护盾。光愈箭攻击回血、救赎脉冲群疗净化、庇护穹顶 40% 减伤硬抗 Boss 大招、圣光复苏加速队友复活。',
  stats: { maxHp: 1020, radius: 22, moveSpeed: 330, tenacity: 0.1, resist: 0.1 },
  passives: [
    { id: 'graceFlow', name: '圣恩涌流', tag: '治疗', desc: '所有治疗与护盾效果 +20%。' },
    { id: 'sanctuary', name: '坚固穹顶', tag: '减伤', desc: '庇护穹顶持续延长至 4.5 秒，圈内减伤提升至 48%。' },
  ],
  basic: {
    slot: 'basic', name: '光愈箭', short: '光箭', kind: 'healBolt',
    cd: 0.68, windup: 0.14, recovery: 0.14, castMoveMult: 0.55,
    range: 540, speed: 1120, width: 12, dmg: 52, healLowest: 46, healRange: 520,
    desc: '远程光箭（52 法伤），命中 Boss 时为附近血量最低友方清除者回复 46 生命。',
  },
  skills: [
    {
      slot: 's1', name: '救赎脉冲', short: '救赎', kind: 'redeemPulse', aim: 'self',
      cd: 7.0, windup: 0.15, recovery: 0.15, castMoveMult: 0.6,
      radius: 340, heal: 145, dmg: 65,
      desc: '扩散圣光脉冲，为范围内友方清除者回复 145 生命并净化减速与控制。',
    },
    {
      slot: 's2', name: '庇护穹顶', short: '穹顶', kind: 'aegisDome', aim: 'dir',
      cd: 11.0, windup: 0.16, recovery: 0.14, castMoveMult: 0.55,
      range: 420, radius: 230, dur: 3.5, dmgReduce: 0.40, tick: 0.7, tickShield: 65,
      desc: '展开持续 3.5 秒金色团队减伤结界，圈内所有清除者获得 40% 减伤与持续护盾。',
    },
    {
      slot: 's3', name: '圣光复苏', short: '复苏', kind: 'holyRevive', aim: 'self',
      cd: 16.0, windup: 0.22, recovery: 0.2, castMoveMult: 0.5,
      radius: 760, heal: 220, shield: 160, shieldDur: 4.0, hastePct: 0.25, hasteDur: 3.5, reviveCut: 3.5,
      desc: '大范围群疗（220）+ 移速加成 + 160 护盾，并立即缩短阵亡队友复活倒计时 3.5 秒！',
    },
  ],
};

export const TIEBI = {
  id: 'tiebi', name: '铁壁', title: '抗伤拦截重盾', role: '清除者专属', bossRole: 'cleaner',
  color: '#38bdf8', accent: '#94a3b8', bg: '#0b1322',
  summary: '前排钛钢重盾坦克。重盾叠盾、电磁嘲讽降 Boss 30% 输出并拉仇恨、力场巨盾直接拦截 Boss 弹幕、不屈壁垒承伤反震。',
  stats: { maxHp: 1320, radius: 25, moveSpeed: 318, tenacity: 0.2, resist: 0.15 },
  passives: [
    { id: 'titanShield', name: '钛钢镀层', tag: '护盾', desc: '重盾击与嘲讽护盾 +25%，力场拦截盾持续延长至 3.2 秒。' },
    { id: 'vengeanceCore', name: '反震核心', tag: '反伤', desc: '不屈壁垒反震转化率提升至 75%，并附带 1.0 秒眩晕。' },
  ],
  basic: {
    slot: 'basic', name: '重盾击', short: '盾击', kind: 'shieldBash',
    cd: 0.72, windup: 0.16, recovery: 0.16, castMoveMult: 0.55,
    range: 135, arc: 1.5, dmg: 64, hitShield: 42, shieldDur: 3.5,
    desc: '近战重盾猛击（64 物伤），命中 Boss 为自身叠加 42 护盾。',
  },
  skills: [
    {
      slot: 's1', name: '强迫嘲讽', short: '嘲讽', kind: 'emTaunt', aim: 'dir',
      cd: 8.0, windup: 0.15, recovery: 0.15, castMoveMult: 0.5,
      range: 340, arc: 1.6, dmg: 85, tauntDur: 3.0, weakOtherPct: 0.30, shield: 240, shieldDur: 3.5,
      desc: '扇形电磁嘲讽波（85 法伤）：削弱 Boss 3 秒对其他队友 30% 伤害、吸引 AI 仇恨并自获 240 护盾。',
    },
    {
      slot: 's2', name: '力场拦截盾', short: '拦截', kind: 'interceptWall', aim: 'dir',
      cd: 9.5, windup: 0.1, recovery: 0.1, castMoveMult: 0.65,
      dur: 2.5, dist: 64, halfWidth: 115,
      desc: '朝目标方向举起宽幅能量巨盾（2.5 秒），直接拦截并消散撞上盾面的 Boss 弹道！',
    },
    {
      slot: 's3', name: '不屈壁垒', short: '壁垒', kind: 'ironBastion', aim: 'self',
      cd: 15.0, windup: 0.15, recovery: 0.15, castMoveMult: 0.6,
      dur: 3.0, shield: 420, reflectRatio: 0.50, baseBurst: 110, burstRadius: 290,
      desc: '获 420 超高护盾与 3 秒霸体免控，结束时将期间承伤的 50% 转化为破甲反震波轰向 Boss。',
    },
  ],
};

export const BOSS_ONLY_HEROES = [YUANHE, HAIHUANG, ZAIE];
export const CLEANER_ONLY_HEROES = [LIEHE, SHENGLV, TIEBI];
