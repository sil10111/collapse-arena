// Boss 讨伐模式真实立体建筑地图（离屏高精度地形缓存 + 立体墙体/投射阴影 + 沉浸氛围粒子 + 全场景镜头震动）
import { BOSS_MODE, BOSS_EXT } from '../shared/config/bossMode.js';
import { MAPS } from '../shared/config/maps.js';
import { BOSS_LAB } from '../shared/config/bossLab.js';
import { getLabGroundCanvas, drawLabIronDoors, drawLabRectWall, drawBossGuidance, drawAimBoss, drawTeleBoss } from './fxLab.js';
export { drawBossGuidance, drawAimBoss, drawTeleBoss };

const TAU = Math.PI * 2;
const groundCache = new Map(); // phase (1|2|3) -> offscreen HTMLCanvasElement
let fogCanvas = null, fogCacheKey = '';

function hash2(i) {
  let x = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967295;
}

/** 离屏预渲染高精度真实立体地形底图（纯几何石板/阶梯高台/能量沟槽/裂隙/深渊悬崖，零贴图，60fps） */
function getBossGroundCanvas(phase) {
  if (groundCache.has(phase)) return groundCache.get(phase);
  if (typeof document === 'undefined') return null;
  const SZ = 1024;
  const cv = document.createElement('canvas');
  cv.width = SZ; cv.height = SZ;
  const ctx = cv.getContext('2d');
  const cx = SZ / 2, cy = SZ / 2;
  const sc = SZ / 4600; // covers [-2300, 2300]
  const R = 2100 * sc;

  // 1. 深渊外围悬崖与虚空底色
  const bg = ctx.createRadialGradient(cx, cy, R * 0.72, cx, cy, SZ * 0.52);
  if (phase === 3) { bg.addColorStop(0, '#1e0a12'); bg.addColorStop(0.75, '#0c050a'); bg.addColorStop(1, '#040205'); }
  else if (phase === 2) { bg.addColorStop(0, '#1a0f18'); bg.addColorStop(0.75, '#0a0710'); bg.addColorStop(1, '#04040a'); }
  else { bg.addColorStop(0, '#0f172a'); bg.addColorStop(0.75, '#070b14'); bg.addColorStop(1, '#03050a'); }
  ctx.fillStyle = bg; ctx.fillRect(0, 0, SZ, SZ);

  // 外围深渊岩壁锯齿峭壁与熔岩/虚空裂隙
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * TAU;
    const r0 = R + 10, r1 = R + 28 + hash2(i * 7 + 1) * 38;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a - 0.08) * r0, cy + Math.sin(a - 0.08) * r0);
    ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.lineTo(cx + Math.cos(a + 0.08) * r0, cy + Math.sin(a + 0.08) * r0);
    ctx.fillStyle = phase === 3 ? '#250c15' : '#111827';
    ctx.fill();
  }

  // 2. 主圣坛外城墙基座投射阴影 + 厚实立体石崖外环
  ctx.save();
  ctx.beginPath(); ctx.arc(cx + 8, cy + 12, R + 8, 0, TAU);
  ctx.fillStyle = 'rgba(0,0,0,0.65)'; ctx.fill();
  ctx.restore();

  // 圣坛多层石质台面（外环 -> 中阶 -> 内核圣坛）
  const tiers = [
    { r: R, fill: phase === 3 ? '#1e1218' : phase === 2 ? '#1a1520' : '#151e30', rim: phase === 3 ? '#7f1d1d' : phase === 2 ? '#7c2d12' : '#334155', sh: 10 },
    { r: 1460 * sc, fill: phase === 3 ? '#24141b' : phase === 2 ? '#1e1824' : '#192438', rim: phase === 3 ? '#991b1b' : phase === 2 ? '#9a3412' : '#3b4e6b', sh: 8 },
    { r: 740 * sc, fill: phase === 3 ? '#2a161e' : phase === 2 ? '#231b29' : '#1e2c44', rim: phase === 3 ? '#b91c1c' : phase === 2 ? '#c2410c' : '#475569', sh: 7 },
  ];
  for (const tr of tiers) {
    // 阶梯落差阴影
    ctx.beginPath(); ctx.arc(cx + 4, cy + 6, tr.r + 3, 0, TAU);
    ctx.fillStyle = 'rgba(2,6,16,0.52)'; ctx.fill();
    // 石质台面
    ctx.beginPath(); ctx.arc(cx, cy, tr.r, 0, TAU);
    ctx.fillStyle = tr.fill; ctx.fill();
    // 斜角高光边 + 阶梯暗缘
    ctx.lineWidth = 4; ctx.strokeStyle = tr.rim; ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, tr.r - 3, Math.PI * 0.85, Math.PI * 1.85);
    ctx.lineWidth = 1.6; ctx.strokeStyle = 'rgba(226,232,240,0.12)'; ctx.stroke();
  }

  // 3. 放射状风化大石板接缝 + 同心石砖纹理（纯几何建筑感）
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, R - 2, 0, TAU); ctx.clip();
  ctx.strokeStyle = 'rgba(2,6,16,0.45)'; ctx.lineWidth = 1.3;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * TAU;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (160 * sc), cy + Math.sin(a) * (160 * sc));
    ctx.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
    ctx.stroke();
  }
  for (const rr of [420, 980, 1220, 1720, 1940]) {
    ctx.beginPath(); ctx.arc(cx, cy, rr * sc, 0, TAU);
    ctx.strokeStyle = 'rgba(2,6,16,0.36)'; ctx.lineWidth = 1.2; ctx.stroke();
  }
  // 随机石板明暗色差（真实石材拼接，绝不单调）
  for (let i = 0; i < 160; i++) {
    const ang = hash2(i * 11 + 3) * TAU;
    const rad = (240 + hash2(i * 11 + 5) * 1760) * sc;
    const w = (28 + hash2(i * 11 + 7) * 52) * sc;
    const h = (18 + hash2(i * 11 + 9) * 32) * sc;
    ctx.save();
    ctx.translate(cx + Math.cos(ang) * rad, cy + Math.sin(ang) * rad);
    ctx.rotate(ang);
    ctx.fillStyle = hash2(i * 13) > 0.5 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.restore();
  }

  // 4. 嵌地发光能量管道沟槽（8 条主干道连接中心稳定核心）
  const conduitCol = phase === 3 ? 'rgba(255,42,75,0.45)' : phase === 2 ? 'rgba(251,146,60,0.36)' : 'rgba(56,189,248,0.28)';
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    const x1 = cx + Math.cos(a) * (170 * sc), y1 = cy + Math.sin(a) * (170 * sc);
    const x2 = cx + Math.cos(a) * (1980 * sc), y2 = cy + Math.sin(a) * (1980 * sc);
    ctx.strokeStyle = 'rgba(2,6,16,0.75)'; ctx.lineWidth = 7 * sc * 3.5;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    ctx.strokeStyle = conduitCol; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  }

  // 5. 风化地面裂缝（阶段 2/3 裂缝涌出灼烧熔岩光）
  const crackCount = phase === 3 ? 42 : phase === 2 ? 26 : 14;
  for (let i = 0; i < crackCount; i++) {
    const ang = hash2(i * 17 + 1) * TAU;
    const rStart = (280 + hash2(i * 17 + 2) * 1550) * sc;
    let px = cx + Math.cos(ang) * rStart, py = cy + Math.sin(ang) * rStart;
    ctx.beginPath(); ctx.moveTo(px, py);
    for (let s = 0; s < 4; s++) {
      const da = ang + (hash2(i * 31 + s) - 0.5) * 1.4;
      const step = (26 + hash2(i * 37 + s) * 44) * sc;
      px += Math.cos(da) * step; py += Math.sin(da) * step;
      ctx.lineTo(px, py);
    }
    ctx.strokeStyle = phase === 3 ? 'rgba(255,60,80,0.48)' : phase === 2 ? 'rgba(251,146,60,0.32)' : 'rgba(2,6,16,0.55)';
    ctx.lineWidth = phase === 3 ? 2.2 : 1.5;
    ctx.stroke();
  }

  // 6. 外城墙堡垒垛口与钢铁护栏（r = 2100 实体城墙厚重感）
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * TAU;
    // 西南角留出庇护所合金门廊通道口
    if (a > Math.PI * 0.68 && a < Math.PI * 0.82) continue;
    ctx.save();
    ctx.translate(cx + Math.cos(a) * (R - 2), cy + Math.sin(a) * (R - 2));
    ctx.rotate(a);
    ctx.fillStyle = phase === 3 ? '#3f1520' : '#263248';
    ctx.fillRect(-6, -11, 14, 22);
    ctx.strokeStyle = phase === 3 ? '#ef4444' : '#64748b'; ctx.lineWidth = 1.2;
    ctx.strokeRect(-6, -11, 14, 22);
    ctx.restore();
  }
  ctx.restore();

  // 7. 固定石柱（2 圈共 12 根立体八角石柱：投射阴影 + 柱身厚度 + 斜角顶面）
  for (const pl of MAPS.bossArena.pillars) {
    const px = cx + pl.x * sc, py = cy + pl.y * sc, pr = pl.r * sc;
    // 地面投射阴影
    ctx.beginPath(); ctx.arc(px + 6, py + 8, pr + 2, 0, TAU);
    ctx.fillStyle = 'rgba(0,0,0,0.58)'; ctx.fill();
    // 立体侧壁底座
    ctx.beginPath(); ctx.arc(px, py + 4, pr, 0, TAU);
    ctx.fillStyle = '#0f172a'; ctx.fill();
    // 八角柱顶面
    ctx.beginPath();
    for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4 + Math.PI / 8; ctx[k ? 'lineTo' : 'moveTo'](px + Math.cos(a) * pr, py + Math.sin(a) * pr); }
    ctx.closePath();
    ctx.fillStyle = phase === 3 ? '#321720' : '#273449'; ctx.fill();
    ctx.strokeStyle = phase === 3 ? '#b91c1c' : '#64748b'; ctx.lineWidth = 1.8; ctx.stroke();
    // 顶部镶嵌符文圆环
    ctx.beginPath(); ctx.arc(px, py, pr * 0.45, 0, TAU);
    ctx.strokeStyle = conduitCol; ctx.lineWidth = 1.4; ctx.stroke();
  }

  groundCache.set(phase, cv);
  return cv;
}

/** 绘制立体八角/圆柱建筑块（投射阴影 + 侧壁厚度 + 斜角顶面 + 铆钉/裂纹） */
function drawExtrudedBlock(ctx, x, y, r, s, opts) {
  const { sides = 6, topCol, sideCol, rimCol, glowCol, hpPct = 1, rot = 0, height = 14 } = opts;
  const h = height * s;
  // 1. 地面方向性投射阴影
  ctx.save();
  ctx.beginPath(); ctx.ellipse(x + h * 0.65, y + h * 0.85, r * 1.06, r * 0.92, 0, 0, TAU);
  ctx.fillStyle = 'rgba(0,0,0,0.52)'; ctx.fill();
  ctx.restore();

  // 2. 立体侧壁厚度
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = rot + (i / sides) * TAU;
    ctx[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * r, y + h * 0.55 + Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fillStyle = sideCol; ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.65)'; ctx.lineWidth = 1.5 * s; ctx.stroke();

  // 3. 斜角顶面
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = rot + (i / sides) * TAU;
    ctx[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * r, y - h * 0.25 + Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fillStyle = topCol; ctx.fill();
  ctx.strokeStyle = rimCol; ctx.lineWidth = 2.4 * s; ctx.stroke();

  // 顶部内斜角高光
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = rot + (i / sides) * TAU;
    ctx[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * r * 0.68, y - h * 0.25 + Math.sin(a) * r * 0.68);
  }
  ctx.closePath();
  ctx.strokeStyle = glowCol || 'rgba(226,232,240,0.22)'; ctx.lineWidth = 1.4 * s; ctx.stroke();

  // 掉血真实裂纹与剥落碎片
  if (hpPct < 0.85) {
    const cracks = hpPct < 0.4 ? 4 : 2;
    ctx.strokeStyle = hpPct < 0.4 ? '#fb923c' : '#020617';
    ctx.lineWidth = (hpPct < 0.4 ? 2.4 : 1.6) * s;
    for (let k = 0; k < cracks; k++) {
      const a = rot + k * 1.57 + 0.3;
      ctx.beginPath();
      ctx.moveTo(x, y - h * 0.25);
      ctx.lineTo(x + Math.cos(a) * r * 0.45, y - h * 0.25 + Math.sin(a) * r * 0.45);
      ctx.lineTo(x + Math.cos(a + 0.25) * r * 0.88, y - h * 0.25 + Math.sin(a + 0.25) * r * 0.88);
      ctx.stroke();
    }
  }
  ctx.restore();
}

export function updateClientFog() {}

/** 绘制 Boss 讨伐模式真实立体主战场 + 全部交互机关 */
export function drawBossArena(rnd, st, me, t) {
  const ctx = rnd.ctx, s = rnd.cam.s, bm = st.bm;
  const phase = (bm && bm.ph) || 1;
  const isLab = !!(bm && bm.mp === 'lab');

  // 1. 离屏缓存的高精度立体地形底图（单次 drawImage，稳稳 60fps）
  if (isLab) {
    const gcv = getLabGroundCanvas(phase);
    if (gcv) {
      const tl = rnd.ws(-BOSS_LAB.rect.hw, -BOSS_LAB.rect.hh);
      ctx.drawImage(gcv, tl.x, tl.y, BOSS_LAB.rect.hw * 2 * s, BOSS_LAB.rect.hh * 2 * s);
    }
  } else {
    const gcv = getBossGroundCanvas(phase);
    if (gcv) {
      const tl = rnd.ws(-2300, -2300);
      const span = 4600 * s;
      ctx.drawImage(gcv, tl.x, tl.y, span, span);
    }
  }

  // 2. 图外安全庇护所（圣坛西南庇护舱 / 实验室西壁外净化安全舱）
  const scfg = isLab ? BOSS_LAB.sanctuary : BOSS_MODE.sanctuary;
  const sp = rnd.ws(scfg.x, scfg.y), sr = scfg.r * s;
  const isBossView = me && me.team === 0;
  ctx.save();
  const g0 = isLab ? rnd.ws(-2540, scfg.gateY) : rnd.ws(-1480, 1480);
  const g1 = isLab ? rnd.ws(-2760, scfg.gateY) : rnd.ws(-1600, 1600);
  ctx.strokeStyle = '#1e293b'; ctx.lineWidth = 170 * s; ctx.lineCap = 'butt';
  ctx.beginPath(); ctx.moveTo(g0.x, g0.y); ctx.lineTo(g1.x, g1.y); ctx.stroke();
  ctx.strokeStyle = 'rgba(52,211,153,0.45)'; ctx.lineWidth = 3 * s;
  ctx.beginPath(); ctx.moveTo(g0.x, g0.y); ctx.lineTo(g1.x, g1.y); ctx.stroke();
  // 庇护所厚重投射阴影 + 钢制外墙
  ctx.beginPath(); ctx.arc(sp.x + 8 * s, sp.y + 10 * s, sr + 10 * s, 0, TAU);
  ctx.fillStyle = 'rgba(0,0,0,0.62)'; ctx.fill();
  ctx.beginPath(); ctx.arc(sp.x, sp.y, sr, 0, TAU);
  if (isBossView) {
    ctx.fillStyle = '#090d16'; ctx.fill();
    ctx.strokeStyle = 'rgba(148,163,184,0.35)'; ctx.lineWidth = 8 * s; ctx.stroke();
  } else {
    const sg = ctx.createRadialGradient(sp.x, sp.y, sr * 0.1, sp.x, sp.y, sr);
    sg.addColorStop(0, '#0f3d33'); sg.addColorStop(0.7, '#092420'); sg.addColorStop(1, '#061717');
    ctx.fillStyle = sg; ctx.fill();
    ctx.strokeStyle = '#34d399'; ctx.lineWidth = 7 * s; ctx.stroke();
    // 庇护所内部治疗地砖十字网格
    ctx.strokeStyle = 'rgba(52,211,153,0.22)'; ctx.lineWidth = 2 * s;
    ctx.beginPath(); ctx.arc(sp.x, sp.y, sr * 0.52, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(sp.x - sr * 0.35, sp.y); ctx.lineTo(sp.x + sr * 0.35, sp.y); ctx.moveTo(sp.x, sp.y - sr * 0.35); ctx.lineTo(sp.x, sp.y + sr * 0.35); ctx.stroke();
    ctx.fillStyle = 'rgba(167,243,208,0.85)'; ctx.font = `700 ${Math.max(10, 15 * s)}px system-ui`; ctx.textAlign = 'center';
    ctx.fillText('安全庇护所 · 禁入/高速回血', sp.x, sp.y - sr * 0.62);
  }
  ctx.restore();

  if (!bm) return;

  // 3. 2 条星能风道 / 极速磁浮廊道（立体导流光带 + 流动气旋）
  const wtList = isLab ? BOSS_LAB.windTunnels : BOSS_MODE.windTunnels;
  for (const wt of wtList || []) {
    const a = rnd.ws(wt.x0, wt.y), b = rnd.ws(wt.x1, wt.y);
    ctx.save();
    ctx.strokeStyle = isLab ? 'rgba(34,211,238,0.18)' : 'rgba(14,165,233,0.16)'; ctx.lineWidth = wt.hh * 2 * s; ctx.lineCap = 'butt';
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    ctx.strokeStyle = 'rgba(125,211,252,0.6)'; ctx.lineWidth = 3 * s; ctx.setLineDash([18 * s, 14 * s]); ctx.lineDashOffset = -t * 95 * s;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    ctx.restore();
  }

  // 3.5 实验室 8 扇可开关重型电动铁门
  if (isLab) drawLabIronDoors(rnd, bm, t);

  // 4. 4 处高空弹射板 / 电磁弹射垫
  const padList = isLab ? BOSS_LAB.launchPads : BOSS_MODE.launchPads;
  for (const pd of padList || []) {
    const p = rnd.ws(pd.x, pd.y), pr = pd.r * s;
    drawExtrudedBlock(ctx, p.x, p.y, pr, s, { sides: 8, topCol: '#1e293b', sideCol: '#090e1a', rimCol: '#38bdf8', glowCol: 'rgba(56,189,248,0.45)', height: 7 });
    const ang = Math.atan2(pd.dy, pd.dx);
    ctx.save(); ctx.translate(p.x, p.y - 2 * s); ctx.rotate(ang);
    ctx.strokeStyle = '#7dd3fc'; ctx.lineWidth = 2.6 * s;
    const off = ((t * 28) % 14 - 7) * s;
    ctx.beginPath(); ctx.moveTo(-10 * s + off, -10 * s); ctx.lineTo(8 * s + off, 0); ctx.lineTo(-10 * s + off, 10 * s); ctx.stroke();
    ctx.restore();
  }

  // 5. 4 座跃迁传送门（立体环状石基 + 旋转虫洞漩涡）
  const ptList = isLab ? BOSS_LAB.portals : BOSS_MODE.portals;
  for (const pt of ptList || []) {
    const p = rnd.ws(pt.x, pt.y), pr = pt.r * s;
    const col = pt.id < 2 ? '#38bdf8' : '#c084fc';
    drawExtrudedBlock(ctx, p.x, p.y, pr, s, { sides: 12, topCol: '#0f172a', sideCol: '#020617', rimCol: col, glowCol: col, height: 8 });
    ctx.save(); ctx.translate(p.x, p.y - 2 * s); ctx.rotate(t * 2.4 * (pt.id % 2 ? -1 : 1));
    ctx.beginPath(); ctx.arc(0, 0, pr * 0.65, 0, Math.PI * 1.4);
    ctx.strokeStyle = col; ctx.lineWidth = 3 * s; ctx.stroke();
    ctx.restore();
  }

  // 6. 2 座超载能量圣坛（立体祭坛底座 + 占领进度光环）
  for (const sh of bm.sh || []) {
    const p = rnd.ws(sh.x, sh.y), pr = sh.r * s;
    drawExtrudedBlock(ctx, p.x, p.y, pr, s, { sides: 8, topCol: sh.ac ? '#2a1d0c' : '#131b2c', sideCol: '#070b14', rimCol: sh.ac ? '#fbbf24' : '#475569', glowCol: sh.ac ? 'rgba(251,191,36,0.6)' : null, height: 10 });
    if (sh.ac && sh.pr > 0) {
      ctx.beginPath(); ctx.arc(p.x, p.y - 2 * s, pr + 6 * s, -Math.PI / 2, -Math.PI / 2 + sh.pr * TAU);
      ctx.strokeStyle = sh.tm === 0 ? '#ff2a4b' : '#34d399'; ctx.lineWidth = 5 * s; ctx.stroke();
    }
  }

  // 7. 4 座四角核心护盾锚点
  for (const py of bm.py || []) {
    const p = rnd.ws(py.x, py.y), pr = py.r * s;
    const ready = bm.core && bm.core.ul && py.cd <= 0;
    drawExtrudedBlock(ctx, p.x, p.y, pr, s, { sides: 6, topCol: ready ? '#0e2c3f' : '#151c2c', sideCol: '#060a12', rimCol: ready ? '#38bdf8' : '#475569', height: 9 });
    if (py.pr > 0) {
      ctx.beginPath(); ctx.arc(p.x, p.y - 2 * s, pr + 5 * s, -Math.PI / 2, -Math.PI / 2 + py.pr * TAU);
      ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 4.5 * s; ctx.stroke();
    }
  }

  // 8. 9 台核心破译台（立体终端机台 + 破译光环）
  for (const ci of bm.ci || []) {
    const p = rnd.ws(ci.x, ci.y), pr = ci.r * s;
    const rim = ci.dn ? '#34d399' : ci.lk ? '#475569' : '#38bdf8';
    drawExtrudedBlock(ctx, p.x, p.y, pr * 0.86, s, { sides: 4, rot: Math.PI / 4, topCol: ci.dn ? '#0c2f24' : '#132036', sideCol: '#060a14', rimCol: rim, height: 11 });
    if (!ci.dn && !ci.lk && ci.pr > 0) {
      ctx.beginPath(); ctx.arc(p.x, p.y - 2 * s, pr + 4 * s, -Math.PI / 2, -Math.PI / 2 + Math.min(1, ci.pr / BOSS_EXT.cipherSoloTime) * TAU);
      ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 4 * s; ctx.stroke();
    }
  }

  // 9. 4 座巨型轨道防卫炮台（立体八角炮座 + 双管轨道炮 + 红色激光预警）
  for (const tu of bm.tu || []) {
    const p = rnd.ws(tu.x, tu.y), pr = tu.r * s;
    drawExtrudedBlock(ctx, p.x, p.y, pr, s, { sides: 8, topCol: '#241a15', sideCol: '#09070a', rimCol: tu.cd > 0 ? '#475569' : '#fb923c', height: 14 });
    if (tu.ld > 0) {
      ctx.beginPath(); ctx.arc(p.x, p.y - 3 * s, pr + 6 * s, -Math.PI / 2, -Math.PI / 2 + tu.ld * TAU);
      ctx.strokeStyle = '#fb923c'; ctx.lineWidth = 4.5 * s; ctx.stroke();
    }
    if (tu.wn) {
      const tp = rnd.ws(tu.wn[0], tu.wn[1]);
      ctx.save();
      ctx.strokeStyle = 'rgba(248,113,113,0.8)'; ctx.lineWidth = 3 * s; ctx.setLineDash([10 * s, 6 * s]);
      ctx.beginPath(); ctx.moveTo(p.x, p.y - 4 * s); ctx.lineTo(tp.x, tp.y); ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath(); ctx.arc(tp.x, tp.y, BOSS_EXT.turretShellR * s, 0, TAU);
      ctx.fillStyle = `rgba(239,68,68,${0.15 + tu.wn[2] * 0.25})`; ctx.fill();
      ctx.strokeStyle = '#f87171'; ctx.lineWidth = 2.5 * s; ctx.stroke();
      ctx.restore();
    }
  }
  // 飞行中的重型轨道炮弹
  for (const shl of bm.shl || []) {
    const p = rnd.ws(shl[0], shl[1]);
    ctx.save();
    ctx.beginPath(); ctx.arc(p.x, p.y, 14 * s, 0, TAU);
    ctx.fillStyle = '#fb923c'; ctx.fill();
    ctx.strokeStyle = '#fef08a'; ctx.lineWidth = 3 * s; ctx.stroke();
    ctx.restore();
  }

  // 10. 6 面可破坏战术墙体 + 4 处边缘深渊封印墙（真实厚重立体建筑墙体 + 裂纹剥落 + 血条）
  for (const wl of bm.wl || []) {
    if (wl.br) continue;
    if (wl.w && wl.h) { drawLabRectWall(rnd, wl, t); continue; }
    const p = rnd.ws(wl.x, wl.y), pr = wl.r * s;
    const hpPct = wl.hp / Math.max(1, wl.mhp);
    drawExtrudedBlock(ctx, p.x, p.y, pr, s, {
      sides: wl.sl ? 8 : 6,
      topCol: wl.sl ? '#28113a' : wl.ft ? '#3b2b12' : '#263347',
      sideCol: wl.sl ? '#12051e' : '#0b111e',
      rimCol: wl.sl ? '#c084fc' : wl.ft ? '#fbbf24' : '#94a3b8',
      glowCol: wl.sl ? 'rgba(232,121,249,0.55)' : wl.ft ? 'rgba(251,191,36,0.65)' : 'rgba(148,163,184,0.28)',
      hpPct,
      height: wl.sl ? 22 : 18,
    });
    // 墙体血条（掉血或加固时显示）
    if (hpPct < 0.99 || wl.ft) {
      const bw = Math.max(36, pr * 1.4), bh = Math.max(4, 5 * s);
      ctx.fillStyle = 'rgba(2,6,23,0.85)'; ctx.fillRect(p.x - bw / 2, p.y - pr - 16 * s, bw, bh);
      ctx.fillStyle = wl.sl ? '#c084fc' : wl.ft ? '#fbbf24' : '#94a3b8';
      ctx.fillRect(p.x - bw / 2, p.y - pr - 16 * s, bw * hpPct, bh);
    }
  }

  // 11. 4 座熔核晶柱 / 低温液氮储罐
  for (const cr of bm.cr || []) {
    if (cr.hp <= 0) continue;
    const p = rnd.ws(cr.x, cr.y), pr = 34 * s;
    if (cr.th === 'cryo') {
      drawExtrudedBlock(ctx, p.x, p.y, pr, s, { sides: 10, rot: t * 0.25, topCol: '#0e3a52', sideCol: '#061a29', rimCol: '#22d3ee', glowCol: '#a5f3fc', hpPct: cr.hp / Math.max(1, cr.mhp), height: 18 });
    } else {
      drawExtrudedBlock(ctx, p.x, p.y, pr, s, { sides: 5, rot: t * 0.4, topCol: '#7c2d12', sideCol: '#290d06', rimCol: '#fb923c', glowCol: '#fde047', hpPct: cr.hp / Math.max(1, cr.mhp), height: 16 });
    }
  }

  // 12. 地图中心 (0,0) 稳定核心（立体圣坛基座 + 悬浮旋转核心 + 护盾穹顶）
  const cp = rnd.ws(0, 0), coreR = BOSS_MODE.coreRadius * s;
  const cUnlocked = bm.core && bm.core.ul;
  const cShielded = bm.core && bm.core.shT > 0;
  drawExtrudedBlock(ctx, cp.x, cp.y, coreR * 1.15, s, {
    sides: 8, topCol: cUnlocked ? '#2d1c0c' : '#0f253d', sideCol: '#050a14',
    rimCol: cShielded ? '#38bdf8' : cUnlocked ? '#facc15' : '#38bdf8',
    glowCol: cUnlocked ? 'rgba(250,204,21,0.7)' : 'rgba(56,189,248,0.6)',
    hpPct: bm.core ? bm.core.hp / Math.max(1, bm.core.mhp) : 1,
    height: 16,
  });
  ctx.save();
  ctx.translate(cp.x, cp.y - 6 * s); ctx.rotate(t * 1.4);
  ctx.beginPath();
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * coreR * 0.55, Math.sin(a) * coreR * 0.55); }
  ctx.closePath();
  ctx.fillStyle = cUnlocked ? '#fde047' : '#7dd3fc'; ctx.fill();
  ctx.restore();
  if (!cUnlocked || cShielded) {
    ctx.beginPath(); ctx.arc(cp.x, cp.y - 4 * s, coreR * 1.38 + Math.sin(t * 4) * 3 * s, 0, TAU);
    ctx.fillStyle = 'rgba(56,189,248,0.14)'; ctx.fill();
    ctx.strokeStyle = 'rgba(125,211,252,0.85)'; ctx.lineWidth = 3 * s; ctx.stroke();
  }

  // 13. 清除者专属随机一次性道具
  for (const pu of bm.pu || []) {
    const p = rnd.ws(pu.x, pu.y), pr = (pu.r || 22) * s;
    const col = pu.k === 'heal' ? '#34d399' : pu.k === 'shield' ? '#38bdf8' : '#fbbf24';
    ctx.save();
    ctx.beginPath(); ctx.arc(p.x, p.y, pr + Math.sin(t * 5) * 3 * s, 0, TAU);
    ctx.fillStyle = 'rgba(15,23,42,0.85)'; ctx.fill();
    ctx.strokeStyle = col; ctx.lineWidth = 3 * s; ctx.stroke();
    ctx.beginPath(); ctx.arc(p.x, p.y, pr * 0.45, 0, TAU); ctx.fillStyle = col; ctx.fill();
    ctx.restore();
  }

  // 14. 沉浸氛围漂浮光粒 / 火星余烬（零分配，稳 60fps）
  ctx.save();
  const moteCol = phase === 3 ? 'rgba(255,90,90,0.55)' : phase === 2 ? 'rgba(251,146,60,0.45)' : 'rgba(125,211,252,0.32)';
  ctx.fillStyle = moteCol;
  for (let i = 0; i < 32; i++) {
    const sx = ((hash2(i * 19 + 1) * 1.2 + t * (0.015 + hash2(i * 23) * 0.02)) % 1) * rnd.w;
    const sy = ((hash2(i * 19 + 2) * 1.2 - t * (0.012 + hash2(i * 29) * 0.025)) % 1 + 1) % 1 * rnd.h;
    const sz = 1.4 + hash2(i * 31) * 2.2;
    ctx.beginPath(); ctx.arc(sx, sy, sz, 0, TAU); ctx.fill();
  }
  ctx.restore();
}

export function drawZonesBoss(rnd, st, me, t) {
  const ctx = rnd.ctx, s = rnd.cam.s;
  for (const z of st.z || []) {
    if (z.k === 'crossLaser') {
      const p = rnd.ws(z.x, z.y);
      const frac = Math.max(0, Math.min(1, (z.t - (z.wn || 0)) / Math.max(0.1, z.d || 1)));
      const ang0 = (z.a0 || 0) + (z.rot || 0) * frac;
      const active = z.t >= (z.wn || 0);
      ctx.save();
      for (let b = 0; b < 4; b++) {
        const a = ang0 + b * Math.PI / 2;
        const p2 = rnd.ws(z.x + Math.cos(a) * z.len, z.y + Math.sin(a) * z.len);
        ctx.strokeStyle = active ? 'rgba(255,42,75,0.88)' : 'rgba(255,42,75,0.28)';
        ctx.lineWidth = (active ? z.w : z.w * 0.45) * s; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
      }
      ctx.restore();
    } else if (z.k === 'collapseStrike' || z.k === 'abyssRift' || z.k === 'aegisDome') {
      const p = rnd.ws(z.x, z.y), r = (z.r || 120) * s;
      ctx.save();
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU);
      ctx.fillStyle = z.k === 'aegisDome' ? 'rgba(250,204,21,0.16)' : 'rgba(255,42,75,0.18)'; ctx.fill();
      ctx.strokeStyle = z.k === 'aegisDome' ? '#fde047' : '#ff2a4b'; ctx.lineWidth = 2.5 * s; ctx.stroke();
      ctx.restore();
    }
  }
}

/** 6 名 Boss 专属角色 + 侦察机器人 + 骸骨守卫 + 裂隙噬魂兽实体绘制 */
export function drawBossUnitBody(rnd, u, p, R, t, st) {
  const ctx = rnd.ctx, s = rnd.cam.s;
  // 地面接触阴影（所有 Boss 单位均有真实接地感）
  ctx.save();
  ctx.beginPath(); ctx.ellipse(p.x + 4 * s, p.y + 6 * s, R * 1.02, R * 0.72, 0, 0, TAU);
  ctx.fillStyle = 'rgba(0,0,0,0.48)'; ctx.fill();
  ctx.restore();

  if (u.dr !== undefined && u.dr >= 0) {
    ctx.save(); ctx.translate(p.x, p.y);
    ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU);
    ctx.fillStyle = '#1e1b2e'; ctx.fill();
    ctx.strokeStyle = '#ff2a4b'; ctx.lineWidth = 2.5 * s; ctx.stroke();
    ctx.rotate(t * 3);
    ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 2 * s;
    ctx.beginPath(); ctx.arc(0, 0, R * 1.35, 0, Math.PI * 0.8); ctx.stroke();
    ctx.restore();
    return true;
  }
  if (u.gd || u.rf) {
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(u.f);
    ctx.beginPath();
    const n = u.rf ? 5 : 4;
    for (let i = 0; i < n * 2; i++) {
      const a = (i * Math.PI) / n, rad = i % 2 === 0 ? R * 1.15 : R * 0.55;
      ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * rad, Math.sin(a) * rad);
    }
    ctx.closePath();
    ctx.fillStyle = u.rf ? '#581c87' : '#0f172a'; ctx.fill();
    ctx.strokeStyle = u.rf ? '#e879f9' : '#38bdf8'; ctx.lineWidth = 2.5 * s; ctx.stroke();
    ctx.restore();
    return true;
  }
  if (!['yuanhe', 'haihuang', 'zaie', 'liehe', 'shenglv', 'tiebi'].includes(u.h)) return false;
  ctx.save(); ctx.translate(p.x, p.y);
  if (u.h === 'yuanhe') {
    ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.fillStyle = '#1a0910'; ctx.fill();
    ctx.strokeStyle = '#ff2a4b'; ctx.lineWidth = 3.5 * s; ctx.stroke();
    ctx.rotate(t * 2.2);
    ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 2.5 * s;
    ctx.strokeRect(-R * 0.62, -R * 0.62, R * 1.24, R * 1.24);
    ctx.beginPath(); ctx.arc(0, 0, R * 0.34, 0, TAU); ctx.fillStyle = '#ff2a4b'; ctx.fill();
  } else if (u.h === 'haihuang') {
    for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + t * 0.8; ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * R, Math.sin(a) * R); }
    ctx.closePath(); ctx.fillStyle = '#0c1f2e'; ctx.fill(); ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 3 * s; ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, R * 0.35, 0, TAU); ctx.fillStyle = '#7dd3fc'; ctx.fill();
  } else if (u.h === 'zaie') {
    ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.fillStyle = '#240b08'; ctx.fill();
    ctx.strokeStyle = '#fb923c'; ctx.lineWidth = 3.5 * s; ctx.stroke();
    ctx.rotate(-t * 1.6);
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * R * 1.15, Math.sin(a) * R * 1.15); ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 3 * s; ctx.stroke(); }
  } else if (u.h === 'liehe') {
    ctx.rotate(u.f);
    ctx.beginPath(); ctx.moveTo(R * 1.25, 0); ctx.lineTo(-R * 0.85, -R * 0.8); ctx.lineTo(-R * 0.45, 0); ctx.lineTo(-R * 0.85, R * 0.8); ctx.closePath();
    ctx.fillStyle = '#064e3b'; ctx.fill(); ctx.strokeStyle = '#34d399'; ctx.lineWidth = 2.5 * s; ctx.stroke();
  } else if (u.h === 'shenglv') {
    ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.fillStyle = '#1e293b'; ctx.fill();
    ctx.strokeStyle = '#fde047'; ctx.lineWidth = 2.5 * s; ctx.stroke();
    ctx.strokeStyle = '#fef08a'; ctx.lineWidth = 2 * s;
    ctx.beginPath(); ctx.moveTo(-R * 0.5, 0); ctx.lineTo(R * 0.5, 0); ctx.moveTo(0, -R * 0.5); ctx.lineTo(0, R * 0.5); ctx.stroke();
  } else if (u.h === 'tiebi') {
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * R, Math.sin(a) * R); }
    ctx.closePath(); ctx.fillStyle = '#1e3a5f'; ctx.fill(); ctx.strokeStyle = '#60a5fa'; ctx.lineWidth = 3 * s; ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, R * 0.4, 0, TAU); ctx.fillStyle = '#93c5fd'; ctx.fill();
  }
  ctx.restore();
  return true;
}

export function drawBossExtras(r, u, p, R, t, state) {
  const ctx = r.ctx, s = r.cam.s;
  if (u.ib && !u.dead) {
    ctx.save();
    ctx.beginPath(); ctx.arc(p.x, p.y, (u.r + 12 + Math.sin(t * 5) * 4) * s, 0, TAU);
    ctx.strokeStyle = 'rgba(255,42,75,0.58)'; ctx.lineWidth = 3 * s; ctx.stroke();
    ctx.restore();
  }
  if (u.sw) {
    const cx = u.x + u.sw.ax * u.sw.dist, cy = u.y + u.sw.ay * u.sw.dist;
    const px = -u.sw.ay * u.sw.hw, py = u.sw.ax * u.sw.hw;
    const a = r.ws(cx - px, cy - py), b = r.ws(cx + px, cy + py);
    ctx.save(); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 8 * s; ctx.lineCap = 'round'; ctx.stroke();
    ctx.strokeStyle = '#e0f2fe'; ctx.lineWidth = 3 * s; ctx.stroke();
    ctx.restore();
  }
}

/** 清除者 580px 主视野压暗迷雾 + 阶段暗角压迫感 + 巨型 Boss 临近微震代入感 */
export function drawBossVisionFog(r, state, meInfo) {
  const mySlot = typeof meInfo === 'object' ? meInfo.slot : meInfo;
  const me = state.u && state.u.find(u => u.s === mySlot && !u.dead);
  const bm = state.bm;
  const ctx = r.ctx, s = r.cam.s;

  // 1. 清除者视角：580px 主视野外径向迷雾 + Boss 近距离临近震感
  if (me && me.tm === 1) {
    const p = r.ws(me.x, me.y);
    const vr = BOSS_EXT.cleanerVision * s;
    ctx.save();
    const g = ctx.createRadialGradient(p.x, p.y, vr * 0.72, p.x, p.y, vr * 1.18);
    g.addColorStop(0, 'rgba(4,8,18,0)');
    g.addColorStop(0.75, 'rgba(4,8,18,0.40)');
    g.addColorStop(1, 'rgba(4,8,18,0.74)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, r.w, r.h);
    ctx.restore();

    // 巨型 Boss 靠近清除者时产生轻微压迫震感（代入感拉满，不晕屏）
    const bossU = state.u.find(u => u.ib && !u.dead && !u.hid);
    if (bossU) {
      const dist = Math.hypot(bossU.x - me.x, bossU.y - me.y);
      if (dist < 440 && (bossU.ms > 40 || bossU.cast)) {
        const pulse = (1 - dist / 440) * 2.4;
        if (Math.sin(performance.now() * 0.018) > 0.72) r.shake = Math.max(r.shake, pulse);
      }
    }
  }

  // 2. 阶段 2/3 全局沉浸暗角与血红警报呼吸光晕
  if (bm && bm.ph >= 2) {
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() * (bm.ph === 3 ? 0.006 : 0.0035));
    const alpha = bm.ph === 3 ? 0.14 + pulse * 0.14 : 0.07 + pulse * 0.06;
    ctx.save();
    const vg = ctx.createRadialGradient(r.w / 2, r.h / 2, Math.min(r.w, r.h) * 0.34, r.w / 2, r.h / 2, Math.max(r.w, r.h) * 0.68);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, `rgba(220,24,56,${alpha.toFixed(3)})`);
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, r.w, r.h);
    ctx.restore();
  }
}

/** Boss 模式全场景镜头震动 + 冲击波视觉反馈 */
export function onEventBoss(rnd, e, v, s) {
  if (!v || !v.bm) return;
  const shake = amt => { rnd.shake = Math.max(rnd.shake, amt); };
  switch (e.e) {
    case 'reconEnd':
      shake(24);
      rnd.addFx({ type: 'ring', x: e.x || 0, y: e.y || 0, r0: 30, r1: 420, col: '#ff2a4b', lw: 8, dur: 650 });
      break;
    case 'bossPhase':
      shake(28);
      rnd.addFx({ type: 'ring', x: e.x || 0, y: e.y || 0, r0: 40, r1: 460, col: e.ph === 3 ? '#ff2a4b' : '#fb923c', lw: 9, dur: 700 });
      rnd.addFx({ type: 'flash', x: e.x || 0, y: e.y || 0, r: 260, col: '#ff2a4b', dur: 380 });
      break;
    case 'wallBreak':
      shake(16);
      rnd.addFx({ type: 'ring', x: e.x, y: e.y, r0: 15, r1: 180, col: '#94a3b8', lw: 6, dur: 450 });
      break;
    case 'bossReap':
      shake(14);
      rnd.addFx({ type: 'ring', x: e.x, y: e.y, r0: 20, r1: 240, col: '#ef4444', lw: 7, dur: 560 });
      rnd.addFx({ type: 'text', x: e.x, y: e.y, txt: '嗜血收割 +' + e.h, col: '#ef4444', size: 20, dur: 1200 });
      break;
    case 'sealBreak':
      shake(22);
      rnd.addFx({ type: 'ring', x: e.x, y: e.y, r0: 20, r1: 280, col: '#c084fc', lw: 8, dur: 580 });
      break;
    case 'wallFortify':
    case 'tacCast':
      shake(e.id === 'rift_quake' ? 15 : 10);
      if (e.x !== undefined) rnd.addFx({ type: 'ring', x: e.x, y: e.y, r0: 16, r1: 160, col: '#fbbf24', lw: 5, dur: 420 });
      break;
    case 'turretFire':
      shake(10);
      break;
    case 'shellBoom':
    case 'crystalBoom':
      shake(18);
      rnd.addFx({ type: 'ring', x: e.x, y: e.y, r0: 20, r1: 280, col: '#fb923c', lw: 7, dur: 520 });
      break;
    case 'coreUnlock':
      shake(15);
      rnd.addFx({ type: 'ring', x: 0, y: 0, r0: 30, r1: 360, col: '#facc15', lw: 7, dur: 600 });
      break;
    case 'coreDead':
      shake(30);
      rnd.addFx({ type: 'ring', x: 0, y: 0, r0: 40, r1: 540, col: '#ff2a4b', lw: 10, dur: 800 });
      break;
    case 'collapseStrike':
    case 'rampageSlam':
    case 'orbitalPierce':
    case 'bastionBurst':
    case 'shrineCap':
      shake(14);
      break;
    case 'dmg':
      if (e.a >= 140) shake(Math.min(11, 4 + e.a / 90));
      break;
  }
}

function isExplored(bm, x, y) {
  if (!bm || !bm.fg) return true;
  const cx = Math.max(0, Math.min(31, Math.floor((x + 2200) / (4400 / 32))));
  const cy = Math.max(0, Math.min(31, Math.floor((y + 2200) / (4400 / 32))));
  const idx = cy * 32 + cx;
  const nib = parseInt(bm.fg[idx >> 2] || '0', 16);
  return !!(nib & (8 >> (idx & 3)));
}

/** 圆形 Boss 模式小地图（Boss 全图地形已知 vs 清除者 32x32 团队共享探索迷雾） */
export function drawBossMinimap(r, state, meInfo, t) {
  const bm = state.bm;
  if (!bm) return;
  const ctx = r.ctx;
  const mySlot = typeof meInfo === 'object' ? meInfo.slot : meInfo;
  const isBossView = (typeof meInfo === 'object' ? meInfo.team : 0) === 0;
  const isLab = bm.mp === 'lab';
  const me = state.u && state.u.find(u => u.s === mySlot && !u.dead);
  const fogSpan = bm.fs || (isLab ? BOSS_LAB.fogSpan : 4600);

  const mw = isLab ? 136 : 124, mh = isLab ? 110 : 124;
  const mx = r.w - mw - 12, my = 52;
  const cx = mx + mw / 2, cy = my + mh / 2;
  const scX = isLab ? (mw - 10) / (BOSS_LAB.rect.hw * 2) : (mw / 2 - 4) / 2300;
  const scY = isLab ? (mh - 10) / (BOSS_LAB.rect.hh * 2) : scX;
  const tx = wx => cx + wx * scX, ty = wy => cy + wy * scY;

  const vis = (wx, wy) => {
    if (isBossView || !bm.fg) return true;
    const gx = Math.max(0, Math.min(31, Math.floor((wx + fogSpan / 2) / (fogSpan / 32))));
    const gy = Math.max(0, Math.min(31, Math.floor((wy + fogSpan / 2) / (fogSpan / 32))));
    const idx = gy * 32 + gx;
    const nib = parseInt(bm.fg[idx >> 2] || '0', 16);
    return !!(nib & (8 >> (idx & 3)));
  };

  ctx.save();
  if (isLab) {
    ctx.fillStyle = 'rgba(7,12,24,0.92)';
    ctx.fillRect(mx, my, mw, mh);
    ctx.strokeStyle = 'rgba(56,189,248,0.55)'; ctx.lineWidth = 1.5;
    ctx.strokeRect(mx, my, mw, mh);
  } else {
    const mr = mw / 2;
    ctx.beginPath(); ctx.arc(cx, cy, mr, 0, TAU);
    ctx.fillStyle = 'rgba(7,12,24,0.88)'; ctx.fill();
    ctx.strokeStyle = 'rgba(148,163,184,0.45)'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.clip();
  }

  // 清除者小地图 32×32 迷雾（离屏 64×64 缓存）
  if (!isBossView && bm.fg) {
    if (!fogCanvas && typeof document !== 'undefined') {
      fogCanvas = document.createElement('canvas');
      fogCanvas.width = 64; fogCanvas.height = 64;
    }
    const fKey = bm.mp + ':' + bm.fg;
    if (fogCanvas && fogCacheKey !== fKey) {
      fogCacheKey = fKey;
      const fctx = fogCanvas.getContext('2d');
      fctx.fillStyle = 'rgba(2,6,16,0.92)'; fctx.fillRect(0, 0, 64, 64);
      fctx.fillStyle = 'rgba(30,41,59,0.62)';
      for (let gy = 0; gy < 32; gy++) {
        for (let gx = 0; gx < 32; gx++) {
          const idx = gy * 32 + gx;
          if (parseInt(bm.fg[idx >> 2] || '0', 16) & (8 >> (idx & 3))) fctx.fillRect(gx * 2, gy * 2, 2, 2);
        }
      }
    }
    if (fogCanvas) {
      if (isLab) ctx.drawImage(fogCanvas, mx + 2, my + 2, mw - 4, mh - 4);
      else ctx.drawImage(fogCanvas, cx - mw / 2, cy - mh / 2, mw, mh);
    }
  }

  // 实验室 26 段承重长墙与 8 扇铁门小地图投影
  if (isLab) {
    ctx.fillStyle = 'rgba(148,163,184,0.55)';
    for (const w of BOSS_LAB.rectWalls) {
      ctx.fillRect(tx(w.x - w.w / 2), ty(w.y - w.h / 2), Math.max(1.5, w.w * scX), Math.max(1.5, w.h * scY));
    }
    for (const dr of bm.id || []) {
      ctx.fillStyle = dr.cl ? '#ef4444' : '#22d3ee';
      ctx.fillRect(tx(dr.x - dr.w / 2), ty(dr.y - dr.h / 2), Math.max(2.5, dr.w * scX), Math.max(2.5, dr.h * scY));
    }
  }

  const scfg = isLab ? BOSS_LAB.sanctuary : BOSS_MODE.sanctuary;
  if (!isBossView) {
    ctx.beginPath(); ctx.arc(tx(scfg.x), ty(scfg.y), Math.max(4, scfg.r * scX), 0, TAU);
    ctx.fillStyle = 'rgba(16,185,129,0.45)'; ctx.fill();
  }
  for (const wl of bm.wl || []) {
    if (wl.br || !vis(wl.x, wl.y)) continue;
    ctx.fillStyle = wl.sl ? '#d946ef' : wl.sb === 'glass' ? '#38bdf8' : wl.sb === 'door' ? '#fb923c' : '#94a3b8';
    if (wl.w && wl.h) ctx.fillRect(tx(wl.x - wl.w / 2), ty(wl.y - wl.h / 2), Math.max(2.5, wl.w * scX), Math.max(2.5, wl.h * scY));
    else { ctx.beginPath(); ctx.arc(tx(wl.x), ty(wl.y), Math.max(2, wl.r * scX), 0, TAU); ctx.fill(); }
  }
  for (const ci of bm.ci || []) {
    if (!vis(ci.x, ci.y)) continue;
    ctx.fillStyle = ci.dn ? '#34d399' : ci.lk ? '#475569' : '#38bdf8';
    ctx.fillRect(tx(ci.x) - 2, ty(ci.y) - 2, 4, 4);
  }
  for (const tu of bm.tu || []) {
    if (!vis(tu.x, tu.y)) continue;
    ctx.fillStyle = '#fb923c'; ctx.fillRect(tx(tu.x) - 2, ty(tu.y) - 2, 4, 4);
  }
  ctx.beginPath(); ctx.arc(tx(0), ty(0), 4.5, 0, TAU);
  ctx.fillStyle = bm.core && bm.core.ul ? '#facc15' : '#38bdf8'; ctx.fill();
  for (const u of state.u || []) {
    if (u.dead || u.hid || u.st || u.wl || u.cr) continue;
    if (!isBossView && u.ib && !bm.sc && me && Math.hypot(u.x - me.x, u.y - me.y) > BOSS_EXT.cleanerVision + 80) continue;
    if (isBossView && u.tm === 1 && u.sf) continue;
    ctx.beginPath(); ctx.arc(tx(u.x), ty(u.y), u.ib ? 4.5 : u.s === mySlot ? 3.5 : 2.5, 0, TAU);
    ctx.fillStyle = u.ib ? '#ff2a4b' : u.s === mySlot ? '#fef08a' : u.tm === 1 ? '#34d399' : '#f43f5e';
    ctx.fill();
  }
  ctx.restore();
}
