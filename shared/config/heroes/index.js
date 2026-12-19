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

export const HERO_LIST = [DUANFENG, TUNTIAN, SHENGSHE, YESUO, PANYUE, SHUANGYA, XINGLV, LINGXI, SHISHA, ZHEZHI, KUIJIANG, LVDONG, MOZHU, LIANGYI];
export const HEROES = Object.fromEntries(HERO_LIST.map(h => [h.id, h]));
export const DEFAULT_HERO = DUANFENG.id;
