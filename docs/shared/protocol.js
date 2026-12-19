// 网络协议与对局规则常量（服务端与客户端共用）
export const PROTOCOL_VERSION = 1;
export const GAME_VERSION = '1.15.1';

/** 对局规则（全部可调） */
export const RULES = {
  tickRate: 30,          // 权威逻辑帧率（Hz）
  snapshotRate: 20,      // 快照下发频率（Hz）
  prepTime: 20,          // 局内准备阶段（秒）
  countdown: 2.5,        // 每回合开战倒计时（秒）
  roundTime: 75,         // 每回合时长（秒）
  roundEndTime: 2.5,     // 回合结算展示（秒）
  augmentTime: 15,       // 回合间强化选择（秒）
  roundsToWin: 2,        // BO3：先赢 2 回合（默认）
  bestOfOptions: [3, 5, 7],   // 可选赛制：BO3 / BO5 / BO7（先赢 2 / 3 / 4 回合）
  maxTies: 3,            // 平局回合上限（超过后按总伤害判胜）
  inputBuffer: 0.35,     // 操作缓冲（秒）
  augmentChoices: 3,     // 每次提供的强化数量
  loserRerolls: 1,       // 回合失败方免费刷新次数
};

export const MODES = { DUEL: '1v1', TEAM: '3v3', FULL: '5v5', BOSS3: 'boss3', BOSS5: 'boss5', BOSS7: 'boss7' };
/** 赛制校验：非法值回退 BO3 */
export const normBestOf = v => (RULES.bestOfOptions.includes(+v) ? +v : 3);

/** 客户端 -> 服务端 */
export const C2S = {
  HELLO: 'hello', PING: 'ping', QUEUE: 'queue', CANCEL: 'cancel', CREATE: 'create', JOIN: 'join',
  LEAVE: 'leave', PREP: 'prep', AUG_PICK: 'augPick', AUG_REROLL: 'augReroll', INPUT: 'input',
  SHOP: 'shop',              // 3v3：{ op: 'buy'|'sell', id?, idx? }
  START_ROOM: 'startRoom',   // 房主提前开始（空位由 AI 补齐）
  PICK_BOSS_BUFF: 'bossBuff',// Boss 模式：定时增益三选一 { id }
  BOSS_ROLE: 'bossRole',     // Boss 房：切换扮演 Boss / 清除者 { wantBoss }
};
/** 服务端 -> 客户端 */
export const S2C = {
  WELCOME: 'welcome', PONG: 'pong', QUEUED: 'queued', ROOM: 'room', START: 'start', SNAP: 'snap',
  OPP_LEFT: 'oppLeft', ERROR: 'error', CANCELLED: 'cancelled',
};
export const ERRORS = {
  ROOM_NOT_FOUND: '房间不存在或已开始',
  ROOM_FULL: '房间已满',
  SERVER_FULL: '服务器繁忙，请稍后再试',
  BAD_CODE: '房间码格式不正确（4 位字母或数字）',
  MODE_CLOSED: '该模式即将开放，敬请期待',
};
