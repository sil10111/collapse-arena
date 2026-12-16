import { DUANFENG } from './duanfeng.js';
import { TUNTIAN } from './tuntian.js';
import { SHENGSHE } from './shengshe.js';
import { YESUO } from './yesuo.js';
import { PANYUE } from './panyue.js';

export const HEROES = { [DUANFENG.id]: DUANFENG, [TUNTIAN.id]: TUNTIAN, [SHENGSHE.id]: SHENGSHE, [YESUO.id]: YESUO, [PANYUE.id]: PANYUE };
export const HERO_LIST = [DUANFENG, TUNTIAN, SHENGSHE, YESUO, PANYUE];
export const DEFAULT_HERO = DUANFENG.id;
