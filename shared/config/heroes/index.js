import { DUANFENG } from './duanfeng.js';
import { TUNTIAN } from './tuntian.js';
import { SHENGSHE } from './shengshe.js';
import { YESUO } from './yesuo.js';
import { PANYUE } from './panyue.js';
import { SHUANGYA } from './shuangya.js';
import { XINGLV } from './xinglv.js';
import { LINGXI } from './lingxi.js';
import { SHISHA } from './shisha.js';
import { ZHEZHI } from './zhezhi.js';
import { KUIJIANG } from './kuijiang.js';
import { LVDONG } from './lvdong.js';
import { MOZHU } from './mozhu.js';
import { LIANGYI } from './liangyi.js';
import { BOSS_ONLY_HEROES, CLEANER_ONLY_HEROES } from './bossHeroes.js';

export const HERO_LIST = [DUANFENG, TUNTIAN, SHENGSHE, YESUO, PANYUE, SHUANGYA, XINGLV, LINGXI, SHISHA, ZHEZHI, KUIJIANG, LVDONG, MOZHU, LIANGYI];
export { BOSS_ONLY_HEROES, CLEANER_ONLY_HEROES };
export const ALL_HEROES = [...HERO_LIST, ...BOSS_ONLY_HEROES, ...CLEANER_ONLY_HEROES];
export const HEROES = Object.fromEntries(ALL_HEROES.map(h => [h.id, h]));
export const DEFAULT_HERO = DUANFENG.id;

/** 按模式与阵营返回可选英雄列表：常规模式 14 名；Boss 模式置顶对应 3 名专属 + 14 常规 = 17 名 */
export function heroesForMode(mode, isBossRole = false) {
  if (mode === 'boss3' || mode === 'boss5' || mode === 'boss7') {
    return isBossRole ? [...BOSS_ONLY_HEROES, ...HERO_LIST] : [...CLEANER_ONLY_HEROES, ...HERO_LIST];
  }
  return HERO_LIST;
}

/** 校验该英雄在当前模式/阵营是否允许选择 */
export function canPickHero(heroId, mode, isBossRole = false) {
  const h = HEROES[heroId];
  if (!h) return false;
  if (!h.bossRole) return true;
  if (mode !== 'boss3' && mode !== 'boss5' && mode !== 'boss7') return false;
  return isBossRole ? h.bossRole === 'boss' : h.bossRole === 'cleaner';
}
