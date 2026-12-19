// 模式档案：3v3 双线 / 5v5 峡谷 共用一套兵线 / 野区引擎，按模式取配置与坐标变换
import { LANE } from '../config/lane.js';
import { JUNGLE } from '../config/jungle.js';
import { LANE5, JUNGLE5, RIFT } from '../config/rift.js';

export { isBossMode, bossTierOf } from '../config/bossMode.js';
export const isLaneMode = mode => mode === '3v3' || mode === '5v5';
export const teamSize = mode => (mode === '5v5' ? 5 : mode === '3v3' ? 3 : 1);
export const laneCfgOf = mode => (mode === '5v5' ? LANE5 : LANE);
export const jungleCfgOf = mode => (mode === '5v5' ? JUNGLE5 : JUNGLE);
export const laneCfg = w => laneCfgOf(w.match.mode);
export const jungleCfg = w => jungleCfgOf(w.match.mode);
export const stealthCfg = () => RIFT.stealth;
const R2 = Math.SQRT1_2;
/** 推进进度：越大越靠近敌方基地（3v3：x 方向；5v5：沿中路对角线） */
export function prog(w, team, p) { const f = team === 0 ? 1 : -1; return w.match.mode === '5v5' ? (p.x - p.y) * R2 * f : p.x * f; }
/** 从 p 向己方（d>0）/ 敌方（d<0）退 / 进 d 距离 */
export function backPt(w, team, p, d) {
  if (w.match.mode !== '5v5') { const f = team === 0 ? 1 : -1; return { x: p.x - f * d, y: p.y }; }
  const f = team === 0 ? 1 : -1; return { x: p.x - f * d * R2, y: p.y + f * d * R2 };
}
/** 点属于哪一方的半场 */
export const sideOf = (w, p) => (w.match.mode === '5v5' ? (p.y > p.x ? 0 : 1) : (p.x < 0 ? 0 : 1));
