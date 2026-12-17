// 技能图标：纯几何 SVG（无位图）。颜色通过 CSS 变量 --c 控制；viewBox 48x48。
const S = (inner, extra = '') => `<svg class="ico" viewBox="0 0 48 48" aria-hidden="true" ${extra}>${inner}</svg>`;
const line = 'fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"';

export const ICONS = {
  // v1.11 霜牙
  shuangya_basic: S(`<g fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M12 10q14 10 10 30"/><path d="M22 8q14 10 10 30" opacity=".8"/><path d="M32 8q10 10 6 26" opacity=".6"/></g>`),
  shuangya_s1: S(`<path d="M6 30 20 22 6 14l26 10z" fill="currentColor" opacity=".45"/><path d="M16 34 44 24 16 14l8 10z" fill="currentColor"/><path d="M30 10v28" stroke="currentColor" stroke-width="2.4" stroke-dasharray="3 3" opacity=".7"/>`),
  shuangya_s2: S(`<g fill="none" stroke="currentColor" stroke-linecap="round"><circle cx="24" cy="24" r="18" stroke-width="2.6" stroke-dasharray="6 4"/><circle cx="24" cy="24" r="10" stroke-width="3"/></g><path d="M24 4l3 6h-6zM24 44l-3-6h6zM4 24l6-3v6zM44 24l-6 3v-6z" fill="currentColor"/>`),
  shuangya_s3: S(`<g stroke="currentColor" stroke-linecap="round"><path d="M8 8 40 40" stroke-width="4.5"/><path d="M40 8 8 40" stroke-width="4.5"/></g><circle cx="24" cy="24" r="6" fill="currentColor" opacity=".5"/>`),
  hero_shuangya: S(`<circle cx="24" cy="24" r="16" fill="#0c2a3f" stroke="#7dd3fc" stroke-width="3"/><path d="M34 24 20 14l-4-5-1 8-5 3 5 4 1 8 4-5z" fill="#bae6fd"/><circle cx="25" cy="21" r="1.8" fill="#ef4444"/><circle cx="25" cy="27" r="1.8" fill="#ef4444"/>`),
  // v1.11 星律
  xinglv_basic: S(`<path d="M30 8l3 9 9 3-9 3-3 9-3-9-9-3 9-3z" fill="currentColor"/><path d="M6 42 20 28" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" opacity=".6"/><circle cx="10" cy="34" r="1.8" fill="currentColor" opacity=".6"/>`),
  xinglv_s1: S(`<path d="M24 6 33 22 24 42 15 22z" fill="currentColor" opacity=".35" stroke="currentColor" stroke-width="2.4"/><g stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M4 22h11"/><path d="M33 22 45 12M33 22h12M33 22l12 10" opacity=".75"/></g>`),
  xinglv_s2: S(`<circle cx="24" cy="24" r="17" fill="none" stroke="currentColor" stroke-width="2.4" stroke-dasharray="5 4"/><path d="M24 11l3 9 9 4-9 3-3 10-3-10-9-3 9-4z" fill="currentColor"/>`),
  xinglv_s3: S(`<circle cx="24" cy="24" r="19" fill="currentColor" opacity=".15"/><g fill="none" stroke="currentColor" stroke-width="2.2"><ellipse cx="24" cy="24" rx="18" ry="7"/><ellipse cx="24" cy="24" rx="18" ry="7" transform="rotate(60 24 24)"/><ellipse cx="24" cy="24" rx="18" ry="7" transform="rotate(120 24 24)"/></g><circle cx="24" cy="24" r="4.5" fill="currentColor"/>`),
  hero_xinglv: S(`<path d="M24 7l15 8.5v17L24 41 9 32.5v-17z" fill="#0b2530" stroke="#22d3ee" stroke-width="3"/><path d="M24 14l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" fill="#fcd34d"/>`),
  // v1.11 灵汐
  lingxi_basic: S(`<circle cx="30" cy="18" r="9" fill="currentColor"/><circle cx="30" cy="18" r="13" fill="none" stroke="currentColor" stroke-width="2" opacity=".5"/><circle cx="16" cy="32" r="4" fill="currentColor" opacity=".55"/><circle cx="8" cy="40" r="2.5" fill="currentColor" opacity=".35"/>`),
  lingxi_s1: S(`<g fill="none" stroke="currentColor" stroke-linecap="round"><path d="M14 8q16 16 0 32" stroke-width="4"/><path d="M24 8q16 16 0 32" stroke-width="3" opacity=".7"/><path d="M34 10q12 14 0 28" stroke-width="2.4" opacity=".45"/></g>`),
  lingxi_s2: S(`<circle cx="10" cy="24" r="5.5" fill="currentColor"/><circle cx="38" cy="24" r="5.5" fill="currentColor"/><path d="M15 24q4.5-8 9 0t9 0" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>`),
  lingxi_s3: S(`<circle cx="24" cy="24" r="19" fill="none" stroke="currentColor" stroke-width="2.6"/><path d="M24 10l4 10 10 4-10 4-4 10-4-10-10-4 10-4z" fill="currentColor" opacity=".8"/><circle cx="24" cy="24" r="12" fill="none" stroke="currentColor" stroke-width="1.6" opacity=".5"/>`),
  hero_lingxi: S(`<circle cx="24" cy="24" r="16" fill="#0b2b2a" stroke="#2dd4bf" stroke-width="3"/><path d="M18 15q14 9 0 18q10-1 13-9t-13-9z" fill="#ccfbf1"/><circle cx="24" cy="24" r="12" fill="none" stroke="#5eead4" stroke-width="1.2" opacity=".6"/>`),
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
  // —— 神圣射手 ——
  shengshe_basic: S(`<path d="M6 42 30 18" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"/><path d="M30 18 26 12 42 6 36 22z" fill="currentColor"/><g ${line} stroke-width="2.4" opacity=".75"><path d="M36 22l8 2M36 22l4 8M36 22l7-5"/></g><path d="M6 42l2-8 6 6z" fill="currentColor" opacity=".7"/>`),
  shengshe_s1: S(`<path d="M24 5 39 11v12c0 10-7 17-15 20-8-3-15-10-15-20V11z" fill="currentColor" opacity=".25"/><path d="M24 5 39 11v12c0 10-7 17-15 20-8-3-15-10-15-20V11z" fill="none" stroke="currentColor" stroke-width="3"/><path d="M24 13v20M16 21h16" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"/>`),
  shengshe_s2: S(`<circle cx="15" cy="34" r="9" fill="none" stroke="currentColor" stroke-width="2.4" stroke-dasharray="4 3" opacity=".8"/><path d="M22 27q8-16 22-19-6 6-8 12 5-1 8 0-7 6-14 7z" fill="currentColor"/><path d="M22 27q-2-12 6-20-1 7 0 11z" fill="currentColor" opacity=".6"/>`),
  shengshe_s3: S(`<path d="M4 20h40v8H4z" fill="currentColor" opacity=".3"/><path d="M4 22.5h40v3H4z" fill="currentColor"/><circle cx="8" cy="24" r="6" fill="currentColor"/><g ${line} stroke-width="2.4"><path d="M18 14l4 6M30 14l-4 6M18 34l4-6M30 34l-4-6" opacity=".75"/></g><path d="M40 16l4 8-4 8" fill="none" stroke="currentColor" stroke-width="2.6"/>`),
  hero_shengshe: S(`<circle cx="24" cy="24" r="15" fill="#3a2f12" stroke="#fde68a" stroke-width="3"/><path d="M14 13q-6 11 0 22" fill="none" stroke="#fef3c7" stroke-width="2.6" stroke-linecap="round"/><path d="M14 24h26" stroke="#fef3c7" stroke-width="2.4" stroke-linecap="round"/><path d="M40 24l-6-4v8z" fill="#fde68a"/><circle cx="24" cy="24" r="3" fill="#fbbf24"/>`),
  // —— 夜梭 ——
  yesuo_basic: S(`<path d="M8 40 30 12l4 2-20 28z" fill="currentColor"/><path d="M40 40 18 12l-4 2 20 28z" fill="currentColor" opacity=".7"/><g ${line} stroke-width="2.2" opacity=".8"><path d="M6 24q6-4 12-2M42 24q-6-4-12-2"/></g>`),
  yesuo_s1: S(`<g fill="currentColor"><path d="M26 14 44 24 26 34l4-10z"/><path d="M15 17 27 24l-12 7 3-7z" opacity=".55"/><path d="M5 19 14 24l-9 5 2-5z" opacity=".3"/></g><ellipse cx="9" cy="38" rx="7" ry="3" fill="currentColor" opacity=".45"/>`),
  yesuo_s2: S(`<path d="M8 40 34 14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-dasharray="3 4" opacity=".7"/><path d="M42 6 30 12l3 3-3 3 12-6z" fill="currentColor"/><circle cx="12" cy="36" r="7" fill="none" stroke="currentColor" stroke-width="2.6"/><circle cx="12" cy="36" r="2.6" fill="currentColor"/>`),
  yesuo_s3: S(`<circle cx="24" cy="24" r="19" fill="currentColor" opacity=".18"/><g ${line} stroke-width="3"><path d="M24 24c0-6 6-8 9-4s-1 12-9 12-13-7-11-14 10-11 17-9"/></g><circle cx="24" cy="24" r="3.4" fill="currentColor"/>`),
  hero_yesuo: S(`<circle cx="24" cy="24" r="16" fill="#1b0f33" stroke="#a78bfa" stroke-width="3"/><path d="M14 30 30 12M34 30 18 12" stroke="#ede9fe" stroke-width="2.6" stroke-linecap="round"/><circle cx="24" cy="27" r="3" fill="#7c3aed"/>`),
  // —— 磐岳 ——
  panyue_basic: S(`<rect x="27" y="6" width="14" height="20" rx="2" transform="rotate(35 34 16)" fill="currentColor"/><path d="M8 42 28 18" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>`),
  panyue_s1: S(`<path d="M18 13h14l10 11-10 11H18l4-11z" fill="currentColor"/><g ${line} stroke-width="2.4" opacity=".7"><path d="M4 18h9M2 24h12M4 30h9"/></g><path d="M44 10l-3 6 3 4-2 5" fill="none" stroke="currentColor" stroke-width="2" opacity=".8"/>`),
  panyue_s2: S(`<path d="M24 40 6 16a28 28 0 0 1 36 0z" fill="currentColor" opacity=".25"/><g ${line} stroke-width="2.6"><path d="M24 40 14 22M24 40l0-20M24 40l10-18"/></g><g fill="currentColor"><path d="M10 10l4-3 3 3-3 3z"/><path d="M23 5l3-2 3 3-3 2z"/><path d="M35 9l4-2 2 4-4 1z"/></g>`),
  panyue_s3: S(`<circle cx="24" cy="30" r="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-dasharray="4 3" opacity=".8"/><path d="M24 4l7 10h-4v9h-6v-9h-4z" fill="currentColor"/><g ${line} stroke-width="2.2"><path d="M24 30l-9 8M24 30l10 7M24 30l-1 12M24 30l-12-2M24 30l12-3"/></g>`),
  hero_panyue: S(`<path d="M24 7 37 13 41 26 35 38 24 42 13 38 7 26 11 13z" fill="#2b2112" stroke="#d6a84f" stroke-width="3"/><path d="M16 20l8 4 7-6M24 24l-3 10" fill="none" stroke="#fcd34d" stroke-width="2" stroke-linecap="round"/>`),
  // 小技能
  flash: S(`<path d="M28 4 11 27h11l-3 17 18-24H26z" fill="currentColor"/>`),
  frenzy: S(`<path d="M24 4c2 9 12 13 12 25 0 8-5 14-12 14s-12-6-12-14c0-5 3-8 5-11 0 6 3 8 5 8-2-8 0-15 2-22z" fill="currentColor"/><path d="M24 26c1 4 5 5 5 10 0 3-2 5-5 5s-5-2-5-5c0-3 2-4 3-6 0 2 1 3 2 3z" fill="#0b1220" opacity=".55"/>`),
  weaken: S(`<g ${line} stroke-width="3.2"><path d="M24 5 40 14v20L24 43 8 34V14z"/><path d="M16 20l8 8 8-8"/><path d="M24 5l-3 9 5 5" opacity=".7"/></g>`),
  cleanse: S(`<path d="M24 4 29 19 44 24 29 29 24 44 19 29 4 24 19 19z" fill="currentColor"/><circle cx="24" cy="24" r="19" fill="none" stroke="currentColor" stroke-width="2" opacity=".5"/>`),
  sprint: S(`<g ${line} stroke-width="4"><path d="M10 11l14 13-14 13"/><path d="M25 11l14 13-14 13"/></g><g ${line} stroke-width="2.4" opacity=".6"><path d="M4 18h5M4 30h5"/></g>`),
};
export const SLOT_COLORS = { basic: '#38bdf8', s1: '#5eead4', s2: '#fbbf24', s3: '#fb7185' };
export const HERO_SLOT_COLORS = { shuangya: { basic: '#bae6fd', s1: '#7dd3fc', s2: '#f87171', s3: '#ef4444' }, xinglv: { basic: '#fde68a', s1: '#67e8f9', s2: '#fcd34d', s3: '#f0abfc' }, lingxi: { basic: '#99f6e4', s1: '#5eead4', s2: '#7dd3fc', s3: '#ccfbf1' }, duanfeng: SLOT_COLORS, tuntian: { basic: '#c084fc', s1: '#f59e0b', s2: '#f472b6', s3: '#fb923c' }, shengshe: { basic: '#fde68a', s1: '#93c5fd', s2: '#5eead4', s3: '#fbbf24' }, yesuo: { basic: '#c4b5fd', s1: '#a78bfa', s2: '#8b5cf6', s3: '#d8b4fe' }, panyue: { basic: '#fcd34d', s1: '#d6a84f', s2: '#f59e0b', s3: '#fde68a' } };
