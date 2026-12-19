// Boss 讨伐模式配置：3 / 5 / 7 人非对称数值、双端定时增益池与缩放规则
export const BOSS_MODE = {
  modes: ['boss3', 'boss5', 'boss7'],
  timeLimit: 240,           // 单局限时（秒）
  respawnTime: 7,           // 清除者阵亡复活时间（秒）
  buffInterval: 40,         // 每隔多少秒触发一次全员增益三选一
  onlineBuffTimeout: 12,    // 在线模式三选一超时（秒），超时自动选第一项
  chargeChainDelay: 0.25,   // Boss 多层充能连续施放防误触间隔（秒）
  arenaRadius: 2100,        // 崩塌圣坛半径（直径 4200）
  pillarDist: 780,          // 内圈 6 根对称立柱距中心距离
  pillarRadius: 68,
  slayerSpawnR: 1480,       // 清除者环状出生半径
  portals: [
    { id: 0, pair: 1, x: -1350, y: -900, r: 64, color: '#38bdf8' },
    { id: 1, pair: 0, x: 1350,  y: 900,  r: 64, color: '#38bdf8' },
    { id: 2, pair: 3, x: 1350,  y: -900, r: 64, color: '#f472b6' },
    { id: 3, pair: 2, x: -1350, y: 900,  r: 64, color: '#f472b6' },
  ],
  portalDelay: 0.4,         // 踏入传送门触发延迟（秒）
  portalCd: 8.0,            // 单人传送冷却（秒）
  shrines: [
    { id: 0, x: 0, y: -1080, r: 110 },
    { id: 1, x: 0, y: 1080,  r: 110 },
  ],
  shrineInitialAt: 15,      // 首次圣坛激活时间（秒）
  shrineRespawn: 35,        // 圣坛刷新间隔（秒）
  shrineCapTime: 2.0,       // 占领所需时间（秒）
  shrineSlayerHealPct: 0.20,// 清除者占领：全队回血 20%
  shrineSlayerBeamDmg: 280, // 清除者占领：对 Boss 发射破甲光束真伤
  shrineBossHealPct: 0.08,  // Boss 占领：回复 8% 最大生命 + 补 1 层充能
  shrineBossShockDmg: 120,  // Boss 占领：震退周围清除者伤害
  crystals: [
    { id: 0, x: -680, y: -680 },
    { id: 1, x: 680,  y: -680 },
    { id: 2, x: 680,  y: 680 },
    { id: 3, x: -680, y: 680 },
  ],
  crystalHp: 360,
  crystalRadius: 34,
  crystalBoomR: 310,
  crystalBoomDmg: 240,
  crystalBoomStun: 1.0,
  crystalRespawn: 30,
  // 地图随机一次性强化技能（仅清除者可拾取，Boss 不可拾取）
  powerupInterval: 23,
  powerupMax: 2,
  powerupPickupR: 54,
  powerups: [
    { id: 'orbitalStrike', name: '轨道破甲炮', color: '#34d399', dmg: 320 },
    { id: 'squadAegis',    name: '全队护盾波', color: '#38bdf8', shield: 260, shieldDur: 4.5, haste: 0.22, hasteDur: 3.5 },
    { id: 'overclock',     name: '时间超频',   color: '#fbbf24', dur: 6.0, ms: 0.22, as: 0.30 },
    { id: 'mendPulse',     name: '圣疗脉冲',   color: '#f472b6', heal: 240, radius: 520 },
  ],
  // 6 面可破坏战术墙体（内中圈环绕，存在时阻挡移动与弹道，血量随人数提升，击碎后碰撞实时解除）
  destructibleWalls: Array.from({ length: 6 }, (_, i) => {
    const a = (i * 60 + 30) * Math.PI / 180;
    return { id: i, x: Math.round(Math.cos(a) * 1020), y: Math.round(Math.sin(a) * 1020), r: 72 };
  }),
  // 4 处地图边缘深渊封印墙（东/南/西/北裂隙口）：击碎后破封涌出 2 只「裂隙噬魂兽」攻击清除者
  sealWalls: [
    { id: 10, x: 0,     y: -1940, r: 82, seal: true },
    { id: 11, x: 1940,  y: 0,     r: 82, seal: true },
    { id: 12, x: 0,     y: 1940,  r: 82, seal: true },
    { id: 13, x: -1940, y: 0,     r: 82, seal: true },
  ],
  fiendCount: 2,
  fiendBaseHp: 676,      // v1.16.2 +30%
  fiendBaseDmg: 73,      // v1.16.2 +30%
  fiendSpeed: 315,
  // Boss 防连控与防秒杀参数
  antiCcDur: 3.5,           // 硬控结束后自动触发 3.5s 不可阻挡霸体
  burstWindow: 1.5,         // 集火承伤统计窗口（秒）
  burstExtraReduce: 0.60,   // 超出阈值后额外 60% 紧急减伤
  phaseShieldPct: 0.10,     // 66% / 33% 阶段爆气护盾（10% 最大生命，持续 6s）
  phaseShieldDur: 6.0,
  phaseKnockR: 380,
  // 图外清除者安全庇护所（西南 225° 外扩舱：Boss 无法进入/攻击/看到内部，清除者每秒回血 12%）
  sanctuary: { x: -1640, y: 1640, r: 340, gateHalfW: 120, healPerSecPct: 0.12 },
  // 地图中心稳定核心 + 4 座四角护盾锚点机关
  coreRadius: 64,
  pylons: [
    { id: 0, x: 980,  y: -980, r: 95 },
    { id: 1, x: 980,  y: 980,  r: 95 },
    { id: 2, x: -920, y: 920,  r: 95 },
    { id: 3, x: -980, y: -980, r: 95 },
  ],
  pylonCapTime: 1.5,        // 清除者站圈 1.5s 激活四角护盾
  pylonShieldDur: 8.0,      // 核心获得 8s 临时无敌护盾
  pylonCd: 40.0,            // 单座锚点 40s 冷却
  pylonGlobalLock: 14.0,    // 护盾结束后 14s 全局过载间隔
  // 4 处弹射跃迁踏板（双方可用）
  launchPads: [
    { id: 0, x: 0,    y: -520, dx: 0,  dy: -1, r: 56 },
    { id: 1, x: 0,    y: 520,  dx: 0,  dy: 1,  r: 56 },
    { id: 2, x: -520, y: 0,    dx: -1, dy: 0,  r: 56 },
    { id: 3, x: 520,  y: 0,    dx: 1,  dy: 0,  r: 56 },
  ],
  launchDist: 520,
  launchSpeed: 1450,
  launchCd: 6.0,
  // 2 条极速星能风道（南北对称，双方可用：+35% 移速 +25% CDR）
  windTunnels: [
    { id: 0, x0: -760, x1: 760, y: -1320, hh: 85 },
    { id: 1, x0: -760, x1: 760, y: 1320,  hh: 85 },
  ],
  windMsBonus: 0.35,
  windCdrBonus: 0.25,
  maxArmor: 0.72,           // 物理/法术减伤安全上限
  maxTenacity: 0.80,        // 韧性安全上限
  tiers: {
    boss3: {
      id: 'boss3', players: 3, slayers: 2, label: '3人 (~6分)', short: '3人',
      hpMult: 5.0, coreUnlockAt: 240, coreHp: 2600, buffInterval: 40, dmgBonus: 0.32, msBonus: 0.14, cdrBonus: 0.15, charges: 2, tenacity: 0.45, armor: 0.32, mr: 0.32,
      ccCap: 0.85, burstCapPct: 0.16,
      sizeMult: 1.32, rangeMult: 1.20, buffScale: 1.0, wallHp: 1200, sealWallHp: 1500, revives: 4,
    },
    boss5: {
      id: 'boss5', players: 5, slayers: 4, label: '5人 (~7分)', short: '5人',
      hpMult: 8.5, coreUnlockAt: 280, coreHp: 4000, buffInterval: 42, dmgBonus: 0.48, msBonus: 0.18, cdrBonus: 0.22, charges: 3, tenacity: 0.60, armor: 0.42, mr: 0.42,
      ccCap: 0.65, burstCapPct: 0.14,
      sizeMult: 1.52, rangeMult: 1.35, buffScale: 1.45, wallHp: 2200, sealWallHp: 2600, revives: 8,
    },
    boss7: {
      id: 'boss7', players: 7, slayers: 6, label: '7人 (~8分)', short: '7人',
      hpMult: 13.0, coreUnlockAt: 330, coreHp: 5600, buffInterval: 45, dmgBonus: 0.65, msBonus: 0.22, cdrBonus: 0.28, charges: 4, tenacity: 0.75, armor: 0.50, mr: 0.50,
      ccCap: 0.50, burstCapPct: 0.12,
      sizeMult: 1.72, rangeMult: 1.50, buffScale: 1.95, wallHp: 3400, sealWallHp: 3800, revives: 12,
    },
  },
};

export const isBossMode = mode => mode === 'boss3' || mode === 'boss5' || mode === 'boss7';
export const bossTierOf = mode => BOSS_MODE.tiers[mode] || BOSS_MODE.tiers.boss5;

const pct = v => Math.round(v * 100);
const r1 = v => Math.round(v * 10) / 10;

/** Boss 专属增益池（所有数值均乘以人数倍率 buffScale：3人 1.0x / 5人 1.45x / 7人 1.95x） */
export const BOSS_BUFFS = [
  {
    id: 'titanBody', name: '巨兽体魄', tag: '生存',
    hpPct: 0.14,
    scale: s => ({ hpPct: +(0.14 * s).toFixed(3) }),
    desc: s => `最大生命 +${pct(0.14 * s)}%，并立即回复等量生命`,
  },
  {
    id: 'domination', name: '威压领域', tag: '爆发',
    dmgPct: 0.10,
    scale: s => ({ dmgPct: +(0.10 * s).toFixed(3) }),
    desc: s => `所有攻击与技能伤害 +${pct(0.10 * s)}%`,
  },
  {
    id: 'steelPlate', name: '钢骨双抗', tag: '防御',
    arPct: 0.05,
    scale: s => ({ arPct: +(0.05 * s).toFixed(3) }),
    desc: s => `物理与法术减伤各 +${pct(0.05 * s)}%`,
  },
  {
    id: 'overcharge', name: '充能超载', tag: '技能',
    cdrPct: 0.14,
    scale: s => ({ cdrPct: +(0.14 * s).toFixed(3) }),
    desc: s => `技能充能与冷却恢复速度 +${pct(0.14 * s)}%`,
  },
  {
    id: 'colossus', name: '泰坦膨胀', tag: '范围',
    rangePct: 0.09, msPct: 0.06,
    scale: s => ({ rangePct: +(0.09 * s).toFixed(3), msPct: +(0.06 * s).toFixed(3) }),
    desc: s => `技能范围 +${pct(0.09 * s)}%，移动速度 +${pct(0.06 * s)}%`,
  },
  {
    id: 'bloodFrenzy', name: '嗜血狂怒', tag: '续航',
    lsPct: 0.08,
    scale: s => ({ lsPct: +(0.08 * s).toFixed(3) }),
    desc: s => `对清除者造成伤害时回复 ${pct(0.08 * s)}% 生命`,
  },
  {
    id: 'thornPulse', name: '震荡护甲', tag: '反制',
    thornDmg: 55,
    scale: s => ({ thornDmg: Math.round(55 * s) }),
    desc: s => `受击每 3 秒向周围反震 ${Math.round(55 * s)} 法伤并减速 25%`,
  },
  {
    id: 'unyielding', name: '铁壁韧性', tag: '抗控',
    tenPct: 0.08, shieldPct: 0.10,
    scale: s => ({ tenPct: +(0.08 * s).toFixed(3), shieldPct: +(0.10 * s).toFixed(3) }),
    desc: s => `控制抗性 +${pct(0.08 * s)}%，立即获得 ${pct(0.10 * s)}% 最大生命护盾`,
  },
  {
    id: 'cataclysm', name: '灾厄重压', tag: '压制',
    cataPct: 0.035,
    scale: s => ({ cataPct: +(0.035 * s).toFixed(4) }),
    desc: s => `每次技能命中附带目标 ${r1(3.5 * s)}% 最大生命额外伤害`,
  },
];

/** 清除者专属增益池 */
export const SLAYER_BUFFS = [
  { id: 'giantSlayer', name: '破甲猎手', tag: '输出', vsBossPct: 0.14, desc: () => '对 Boss 造成的所有伤害 +14%' },
  { id: 'swiftStep', name: '疾步闪避', tag: '机动', msPct: 0.10, cdrPct: 0.14, desc: () => '移动速度 +10%，技能冷却速度 +14%' },
  { id: 'siphonStrike', name: '协同治疗', tag: '续航', lsPct: 0.12, healAura: 70, desc: () => '命中回血 +12%，每 6 秒为周围友军回复 70 生命' },
  { id: 'aegisWard', name: '护盾强化', tag: '防御', shieldAmt: 220, desc: () => '立即获得 220 护盾，且每 12 秒自动刷新 180 护盾' },
  { id: 'pierceEdge', name: '穿透锋芒', tag: '穿透', piercePct: 0.14, desc: () => '攻击与技能附带 14% 额外真实伤害，无视 Boss 双抗' },
  { id: 'vitalSpark', name: '生命涌动', tag: '生存', hpPct: 0.18, healPct: 0.25, desc: () => '最大生命 +18%，并立即回复 25% 最大生命' },
  { id: 'executioner', name: '斩杀印记', tag: '斩杀', execPct: 0.22, desc: () => 'Boss 生命低于 45% 时对其伤害额外 +22%' },
  { id: 'frostBite', name: '寒霜牵制', tag: '控制', frostSlow: 0.18, frostWeak: 0.08, desc: () => '技能命中使 Boss 减速 18%（1.5秒）并降低其 8% 输出' },
  { id: 'berserkFlow', name: '狂热节奏', tag: '攻速', asPct: 0.22, dmgPct: 0.09, desc: () => '普攻速度 +22%，全伤害 +9%' },
];

export const BOSS_BUFF_BY_ID = Object.fromEntries(BOSS_BUFFS.map(b => [b.id, b]));
export const SLAYER_BUFF_BY_ID = Object.fromEntries(SLAYER_BUFFS.map(b => [b.id, b]));

export function describeBuff(id, isBoss, mode) {
  const b = isBoss ? BOSS_BUFF_BY_ID[id] : SLAYER_BUFF_BY_ID[id];
  if (!b) return null;
  const tier = bossTierOf(mode);
  const scale = isBoss ? tier.buffScale : 1;
  return {
    id: b.id, name: b.name, tag: b.tag,
    badge: isBoss ? `${tier.short}局 ×${scale}` : '清除者增益',
    desc: b.desc(scale),
    scale,
  };
}

/** Boss 与清除者各 3 个专属战术小技能（快捷键 F，局内独立紧凑按钮） */
export const BOSS_TACTICALS = [
  { id: 'fortify_wall', name: '壁垒加固', short: '固墙', cd: 16, radius: 950, healPct: 0.45, shieldDur: 8.0, reduce: 0.50, rebuildPct: 0.60, desc: '加固 950 内可破坏墙体（回血 45% + 8秒减伤 50%），已碎墙体就地以 60% 血量重构。' },
  { id: 'rift_quake',   name: '裂隙震荡', short: '破封', cd: 18, radius: 780, dmg: 110, sealDmg: 900, knockDist: 220, slowPct: 0.35, slowDur: 1.8, desc: '震退减速周围清除者，并对 780 内边缘深渊封印墙造成 900 破封重伤。' },
  { id: 'titan_surge',  name: '霸体汲能', short: '狂怒', cd: 20, dur: 3.5, haste: 0.28, shieldPct: 0.10, desc: '立即净化控制与减速，获 3.5 秒霸体、+28% 移速与 10% 最大生命护盾。' },
];

export const CLEANER_TACTICALS = [
  { id: 'wall_breaker',  name: '穿甲破壁', short: '破壁', cd: 15, dur: 5.0, wallMult: 2.2, shieldMult: 2.2, desc: '5 秒内对可破坏墙体（含加固墙）、深渊封印墙与 Boss 护盾造成 2.2 倍破甲伤害。' },
  { id: 'field_medic',   name: '紧急急救', short: '急救', cd: 18, selfPct: 0.22, allyPct: 0.12, radius: 480, haste: 0.25, hasteDur: 2.5, desc: '立即回复自身 22% 最大生命，480 内友方回复 12% 生命并获 2.5 秒 +25% 移速。' },
  { id: 'tactical_scan', name: '战术信标', short: '侦测', cd: 16, revealDur: 5.0, exposeDur: 4.5, exposePct: 0.14, desc: '显露草丛与 Boss 视野 5 秒，给 Boss 挂上 4.5 秒弱点暴露（全队增伤 +14%）。' },
];

export const TACTICAL_BY_ID = Object.fromEntries([...BOSS_TACTICALS, ...CLEANER_TACTICALS].map(t => [t.id, t]));
export const DEFAULT_BOSS_TAC = 'fortify_wall';
export const DEFAULT_CLEANER_TAC = 'wall_breaker';

// 开局 35 秒侦察潜伏期 + 5 台可切换侦察机器人 + 4 座轨道炮台 + 9 台核心破译台（单局最多破译 6 台）
export const BOSS_EXT = {
  reconDur: 35,             // 开局前 35 秒 Boss 不刷新，由 5 台侦察机器人搜寻
  droneHp: 350,
  droneSpeed: 380,
  droneRadius: 18,
  droneVision: 520,         // 侦察机器人揭露清除者身份视野半径
  bossVision: 780,          // Boss 本体揭露清除者身份视野半径
  droneRespawn: 12,
  intelMsPerReveal: 0.03,   // 提前揭露每名清除者：Boss 降临后 +3% 移速（20s）
  intelDur: 20,
  droneSpawns: [
    { id: 0, x: 0,    y: -920 },
    { id: 1, x: 920,  y: 0 },
    { id: 2, x: 0,    y: 920 },
    { id: 3, x: -920, y: 0 },
    { id: 4, x: 560,  y: -560 },
  ],
  // 4 座轨道蓄能炮台（Boss 降临后可停留 3.5s 装弹，1.0s 红色激光预警后发射可躲避重型炮弹，22s CD）
  turrets: [
    { id: 0, x: -720, y: -1160, r: 82 },
    { id: 1, x: 720,  y: -1160, r: 82 },
    { id: 2, x: 720,  y: 1160,  r: 82 },
    { id: 3, x: -720, y: 1160,  r: 82 },
  ],
  turretLoadTime: 3.0,
  turretWarn: 1.0,
  turretShellSpeed: 780,
  turretShellR: 88,
  turretDmg: 340,
  turretStun: 0.45,
  turretCd: 18,
  // 9 台核心破译台（单人 90s，多人加速，单局最多完成 6 台后其余 3 台自动锁闭）
  ciphers: Array.from({ length: 9 }, (_, i) => {
    const a = (i * 40 + 18) * Math.PI / 180;
    const rad = i % 2 === 0 ? 1560 : 1280;
    return { id: i, x: Math.round(Math.cos(a) * rad), y: Math.round(Math.sin(a) * rad), r: 170 };
  }),
  cipherSoloTime: 60,
  cipherMaxDone: 6,
  cipherExtendSec: 25,      // 核心未解锁时：延长核心解锁倒计时 +25s
  cipherRelockSec: 15,      // 核心已暴露时：重新锁闭 18s 并回复 25% 血量
  cipherCoreHealPct: 0.20,
  cipherBossDrain: 0.35,    // Boss 干扰时缓慢倒扣速率（相对 1人速率）
  // 清除者死亡复活时长：12s ~ 18s（随局时微增）
  respawnBase: 13,
  respawnMax: 18,
  // 非对称体型、视野与地形探索迷雾
  cleanerSizeMult: 0.88,
  cleanerMsMult: 1.06,
  reapHealPct: 0.08,       // v1.16.2 嗜血收割：击杀清除者回血 8%
  reapMsPct: 0.20, reapMsDur: 2.5, reapCdCut: 3,
  coreSiegePct: 0.35,      // v1.16.2 攻城毁核：对暴露稳定核心 +35%     // v1.16.1 清除者基础移速 +6%
  cleanerVision: 580,
  bossVisionRadius: 920,
  fogGrid: 32,
};
