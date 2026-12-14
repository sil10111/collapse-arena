import { DUANFENG } from './duanfeng.js';
import { TUNTIAN } from './tuntian.js';
import { SHENGSHE } from './shengshe.js';
export const HEROES = { [DUANFENG.id]: DUANFENG, [TUNTIAN.id]: TUNTIAN, [SHENGSHE.id]: SHENGSHE };
export const HERO_LIST = [DUANFENG, TUNTIAN, SHENGSHE];
export const DEFAULT_HERO = DUANFENG.id;
