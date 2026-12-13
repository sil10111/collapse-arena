// 技能图标：纯几何 SVG（无位图）。颜色通过 CSS 变量 --c 控制；viewBox 48x48。
const S = (inner, extra = '') => `<svg class="ico" viewBox="0 0 48 48" aria-hidden="true" ${extra}>${inner}</svg>`;
const line = 'fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"';

export const ICONS = {
  // 普攻：交叉利刃
  basic: S(`<g ${line} stroke-width="3.6"><path d="M11 37 33 15"/><path d="M37 37 15 15"/><path d="M8 34l6 6M40 34l-6 6" stroke-width="3"/></g><path d="M33 15l6-7-1 9z M15 15L9 8l1 9z" fill="currentColor"/>`),
  // S1 瞬影突刺：向前穿刺的风刃
  s1: S(`<path d="M24 12 43 24 24 36z" fill="currentColor"/><g ${line} stroke-width="3.2"><path d="M5 24h19"/><path d="M8 15h12M8 33h12" opacity=".6"/></g>`),
  // S2 御风架势：弧形风盾
  s2: S(`<g ${line} stroke-width="3.2"><path d="M24 6c9 2 14 4 14 4v13c0 10-7 16-14 19-7-3-14-9-14-19V10s5-2 14-4z"/><path d="M15 25q9-9 18 0M15 32q9-9 18 0" opacity=".75"/></g>`),
  // S3 裂空剑气：新月形冲击波
  s3: S(`<path d="M9 38A27 27 0 0 1 41 9 21 21 0 0 0 9 38z" fill="currentColor"/><g ${line} stroke-width="2.6" opacity=".7"><path d="M26 41 42 28M31 44l11-9"/></g>`),
  // —— 吞天之兽 ——
  tuntian_basic: S(`<g ${line} stroke-width="3.6"><path d="M12 8q4 16-2 32"/><path d="M23 6q5 18-1 36"/><path d="M34 8q4 16-2 32"/></g><path d="M10 40l-3 4 6-1zM22 42l-2 4 5-2zM32 40l-1 5 4-3z" fill="currentColor"/>`),
  tuntian_s1: S(`<circle cx="24" cy="24" r="6" fill="currentColor"/><g ${line} stroke-width="3"><circle cx="24" cy="24" r="12.5"/><circle cx="24" cy="24" r="19.5" stroke-dasharray="6 4" opacity=".7"/></g>`),
  tuntian_s2: S(`<path d="M5 14 21 22 5 30z" fill="currentColor" opacity=".9"/><g ${line} stroke-width="3.4"><path d="M18 24c6 0 7-7 13-7s7 9 2 10-5-4-1-5"/></g><circle cx="40" cy="21" r="3.5" fill="currentColor"/>`),
  tuntian_spit: S(`<path d="M4 16 16 24 4 32z" fill="currentColor"/><g ${line} stroke-width="2.6" stroke-dasharray="4 4"><path d="M16 24q12-20 22-4"/></g><circle cx="38" cy="30" r="7" fill="currentColor"/><g ${line} stroke-width="2"><path d="M30 41h16" opacity=".7"/></g>`),
  tuntian_s3: S(`<path d="M6 24 42 8c-4 6-2 10 0 16-2 6-4 10 0 16z" fill="currentColor" opacity=".35"/><path d="M6 24 38 14c-3 4-2 7 0 10-2 3-3 6 0 10z" fill="currentColor" opacity=".7"/><path d="M8 24c8-4 14-6 20-5-3 2-3 8 0 10-6 1-12-1-20-5z" fill="currentColor"/>`),
  hero_duanfeng: S(`<circle cx="24" cy="24" r="16" fill="#0c2a3d" stroke="#38bdf8" stroke-width="3"/><path d="M27 21 44 10 30 26z" fill="#f8fafc"/>`),
  hero_tuntian: S(`<path d="M8 14 16 20M40 14 32 20" stroke="#fbbf24" stroke-width="3.4" stroke-linecap="round"/><path d="M24 9 39 19 37 34 24 42 11 34 9 19z" fill="#2a1240" stroke="#c084fc" stroke-width="3"/><path d="M15 29 24 35 33 29 24 31z" fill="#f59e0b"/><circle cx="19" cy="22" r="2.3" fill="#fbbf24"/><circle cx="29" cy="22" r="2.3" fill="#fbbf24"/>`),
  // 小技能
  flash: S(`<path d="M28 4 11 27h11l-3 17 18-24H26z" fill="currentColor"/>`),
  frenzy: S(`<path d="M24 4c2 9 12 13 12 25 0 8-5 14-12 14s-12-6-12-14c0-5 3-8 5-11 0 6 3 8 5 8-2-8 0-15 2-22z" fill="currentColor"/><path d="M24 26c1 4 5 5 5 10 0 3-2 5-5 5s-5-2-5-5c0-3 2-4 3-6 0 2 1 3 2 3z" fill="#0b1220" opacity=".55"/>`),
  weaken: S(`<g ${line} stroke-width="3.2"><path d="M24 5 40 14v20L24 43 8 34V14z"/><path d="M16 20l8 8 8-8"/><path d="M24 5l-3 9 5 5" opacity=".7"/></g>`),
  cleanse: S(`<path d="M24 4 29 19 44 24 29 29 24 44 19 29 4 24 19 19z" fill="currentColor"/><circle cx="24" cy="24" r="19" fill="none" stroke="currentColor" stroke-width="2" opacity=".5"/>`),
  sprint: S(`<g ${line} stroke-width="4"><path d="M10 11l14 13-14 13"/><path d="M25 11l14 13-14 13"/></g><g ${line} stroke-width="2.4" opacity=".6"><path d="M4 18h5M4 30h5"/></g>`),
};
export const SLOT_COLORS = { basic: '#38bdf8', s1: '#5eead4', s2: '#fbbf24', s3: '#fb7185' };
export const HERO_SLOT_COLORS = { duanfeng: SLOT_COLORS, tuntian: { basic: '#c084fc', s1: '#f59e0b', s2: '#f472b6', s3: '#fb923c' } };
