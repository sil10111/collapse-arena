// 实验室 (lab) 5200×4200 室内离屏地形缓存 + 重型电动铁门 + 可破坏门/玻璃墙 + 地图互动引导 + Boss 专属角色技能引导线
import { BOSS_MODE, BOSS_EXT } from '../shared/config/bossMode.js';
import { BOSS_LAB } from '../shared/config/bossLab.js';
import { HEROES } from '../shared/config/heroes/index.js';

const TAU = Math.PI * 2;
const labGroundCache = new Map(); // phase -> offscreen canvas (1300×1050)

function hexA(hex, a) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '#38bdf8');
  if (!m) return `rgba(56,189,248,${a})`;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** 离屏预渲染 5200×4200 地下实验室（1300×1050 轻量缓存，4:1 缩放，单次 drawImage 稳 60fps） */
export function getLabGroundCanvas(phase = 1) {
  if (labGroundCache.has(phase)) return labGroundCache.get(phase);
  if (typeof document === 'undefined') return null;
  const W = 1300, H = 1050;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  const hw = BOSS_LAB.rect.hw, hh = BOSS_LAB.rect.hh;
  const sx = W / (hw * 2), sy = H / (hh * 2);
  const tx = x => (x + hw) * sx, ty = y => (y + hh) * sy;

  // 1. 地下工业实验室主底色（冷灰蓝科技地砖，阶段 2/3 叠加警示红晕）
  ctx.fillStyle = phase === 3 ? '#1a1118' : phase === 2 ? '#151824' : '#131b29';
  ctx.fillRect(0, 0, W, H);

  // 2. 分区舱室地板底色（让每个功能舱室一眼可辨，绝不单调空旷）
  const wingTints = [
    { x0: -680,  y0: -560,  x1:  680,  y1:  560,  c: 'rgba(56,189,248,0.09)' },  // 中央反应堆大厅
    { x0: -1340, y0: -2100, x1:  1340, y1: -1180, c: 'rgba(96,165,250,0.07)' },  // 北中控数据机房
    { x0: -1340, y0:  1180, x1:  1340, y1:  2100, c: 'rgba(251,191,36,0.06)' },  // 南物资检疫大厅
    { x0: -2600, y0: -2100, x1: -1340, y1:  0,    c: 'rgba(52,211,153,0.07)' },  // 西北生化培养室
    { x0: -2600, y0:  0,    x1: -1340, y1:  2100, c: 'rgba(167,139,250,0.07)' }, // 西南精密仪器舱
    { x0:  1340, y0: -2100, x1:  2600, y1:  0,    c: 'rgba(251,146,60,0.07)' },  // 东北高能激光室
    { x0:  1340, y0:  0,    x1:  2600, y1:  2100, c: 'rgba(34,211,238,0.08)' },  // 东南低温液氮库
  ];
  for (const wt of wingTints) {
    ctx.fillStyle = wt.c;
    ctx.fillRect(tx(wt.x0), ty(wt.y0), (wt.x1 - wt.x0) * sx, (wt.y1 - wt.y0) * sy);
  }

  // 3. 拼接实验室地砖接缝网格（每 160px 一格）
  ctx.strokeStyle = 'rgba(2,6,16,0.42)';
  ctx.lineWidth = 1;
  for (let x = -hw; x <= hw; x += 160) {
    ctx.beginPath(); ctx.moveTo(tx(x), 0); ctx.lineTo(tx(x), H); ctx.stroke();
  }
  for (let y = -hh; y <= hh; y += 160) {
    ctx.beginPath(); ctx.moveTo(0, ty(y)); ctx.lineTo(W, ty(y)); ctx.stroke();
  }

  // 4. 内环主走廊金属格栅引导道 + 嵌地发光冷却管线
  const pipeCol = phase === 3 ? 'rgba(255,42,75,0.42)' : phase === 2 ? 'rgba(251,146,60,0.34)' : 'rgba(56,189,248,0.28)';
  ctx.strokeStyle = 'rgba(15,23,42,0.75)'; ctx.lineWidth = 14;
  ctx.strokeRect(tx(-1010), ty(-860), 2020 * sx, 1720 * sy);
  ctx.strokeStyle = pipeCol; ctx.lineWidth = 2.5;
  ctx.strokeRect(tx(-1010), ty(-860), 2020 * sx, 1720 * sy);
  // 十字主干道电缆槽（直连中央反应堆大厅）
  ctx.strokeStyle = pipeCol; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(tx(-2500), ty(0)); ctx.lineTo(tx(2500), ty(0));
  ctx.moveTo(tx(0), ty(-2020)); ctx.lineTo(tx(0), ty(2020));
  ctx.stroke();

  // 5. 柔和顶棚荧光灯照明光斑（增加深邃室内层次感）
  const lights = [
    [0, 0, 520], [-1010, -860, 260], [1010, -860, 260], [1010, 860, 260], [-1010, 860, 260],
    [0, -1620, 320], [0, 1620, 320], [-1960, -1580, 300], [1960, -1580, 300], [-1960, 1580, 300], [1960, 1580, 300],
    [-1960, -540, 240], [1960, -540, 240], [-1960, 540, 240], [1960, 540, 240],
  ];
  for (const [lx, ly, lr] of lights) {
    const g = ctx.createRadialGradient(tx(lx), ty(ly), 2, tx(lx), ty(ly), lr * sx);
    g.addColorStop(0, phase === 3 ? 'rgba(255,70,90,0.14)' : 'rgba(186,230,253,0.12)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(tx(lx), ty(ly), lr * sx, 0, TAU); ctx.fill();
  }

  // 6. 实验室房间编号与功能区地板喷漆（SECTOR-00 / CTRL-01 / BIO-03 等）
  ctx.textAlign = 'center';
  for (const rm of BOSS_LAB.rooms) {
    ctx.fillStyle = hexA(rm.col, 0.28);
    ctx.font = '800 13px monospace';
    ctx.fillText(rm.code, tx(rm.x), ty(rm.y) - 3);
    ctx.fillStyle = hexA(rm.col, 0.20);
    ctx.font = '700 9px system-ui';
    ctx.fillText(rm.name, tx(rm.x), ty(rm.y) + 9);
  }

  // 7. 26 段连贯厚重承重长墙（真实立体建筑：地面投射阴影 + 深钢侧壁厚度 + 斜角金属顶盖 + 铆钉接缝）
  for (const w of BOSS_LAB.rectWalls) {
    const x = tx(w.x - w.w / 2), y = ty(w.y - w.h / 2), rw = w.w * sx, rh = w.h * sy;
    // 地面投射阴影
    ctx.fillStyle = 'rgba(0,0,0,0.62)';
    ctx.fillRect(x + 5, y + 7, rw, rh);
    // 立体垂直侧壁
    ctx.fillStyle = '#090e18';
    ctx.fillRect(x, y + 3, rw, rh);
    // 承重合金墙顶面
    ctx.fillStyle = phase === 3 ? '#3b1d28' : '#2a384f';
    ctx.fillRect(x, y, rw, rh);
    // 金属外框高光
    ctx.strokeStyle = phase === 3 ? '#ef4444' : '#64748b';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(x + 0.5, y + 0.5, rw - 1, rh - 1);
    // 墙面铆钉/钢板接缝
    ctx.fillStyle = 'rgba(226,232,240,0.22)';
    if (rw >= rh) {
      for (let rx = x + 12; rx < x + rw - 8; rx += 26) ctx.fillRect(rx, y + rh * 0.5 - 1, 3, 2);
    } else {
      for (let ry = y + 12; ry < y + rh - 8; ry += 26) ctx.fillRect(x + rw * 0.5 - 1, ry, 2, 3);
    }
  }

  // 8. 外围防爆钢制舱壁 + 黄黑警示斑马线（西壁 y=1550 处留出净化安全舱气密门洞）
  ctx.strokeStyle = phase === 3 ? '#dc2626' : '#475569';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, W - 10, H - 10);
  // 警示斑马线内框
  ctx.strokeStyle = 'rgba(250,204,21,0.38)';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([12, 10]);
  ctx.strokeRect(12, 12, W - 24, H - 24);
  ctx.setLineDash([]);
  // 西壁安全舱气密门洞高亮绿框
  const gy = ty(BOSS_LAB.sanctuary.gateY), gh = BOSS_LAB.sanctuary.gateHalfW * 2 * sy;
  ctx.fillStyle = '#0c2c24';
  ctx.fillRect(0, gy - gh / 2, 12, gh);
  ctx.strokeStyle = '#34d399'; ctx.lineWidth = 2;
  ctx.strokeRect(1, gy - gh / 2, 10, gh);

  labGroundCache.set(phase, cv);
  return cv;
}

/** 绘制实验室 8 扇可开关重型电动铁门（双开钢板滑轨 + 红绿状态灯 + 门旁双向开关踩踏圈） */
export function drawLabIronDoors(rnd, bm, t) {
  if (!bm || !bm.id || !bm.id.length) return;
  const ctx = rnd.ctx, s = rnd.cam.s;
  for (const dr of bm.id) {
    const p = rnd.ws(dr.x, dr.y);
    const rw = dr.w * s, rh = dr.h * s;
    const isH = dr.ax === 'h';

    // 1. 门旁双向控制开关踩踏圈
    for (const sw of dr.sw || []) {
      const sp = rnd.ws(sw.x, sw.y), sr = BOSS_LAB.ironDoorSwitchR * s;
      const ready = !dr.cl && dr.cd <= 0;
      const pulse = ready ? 0.5 + 0.5 * Math.sin(t * 4.5) : 0;
      ctx.save();
      ctx.beginPath(); ctx.arc(sp.x, sp.y, sr, 0, TAU);
      ctx.fillStyle = dr.cl ? 'rgba(239,68,68,0.16)' : ready ? `rgba(34,211,238,${0.14 + pulse * 0.12})` : 'rgba(71,85,105,0.14)';
      ctx.fill();
      ctx.strokeStyle = dr.cl ? '#f87171' : ready ? '#22d3ee' : '#64748b';
      ctx.lineWidth = 2.2 * s; ctx.stroke();
      ctx.fillStyle = dr.cl ? '#fca5a5' : ready ? '#a5f3fc' : '#94a3b8';
      ctx.font = `700 ${Math.max(9, 11 * s)}px system-ui`; ctx.textAlign = 'center';
      ctx.fillText(dr.cl ? `锁 ${dr.t.toFixed(0)}s` : ready ? '铁门开关' : `${Math.ceil(dr.cd)}s`, sp.x, sp.y + 4 * s);
      ctx.restore();
    }

    // 2. 门框滑轨槽 + 电动双开钢板门
    ctx.save();
    // 地面滑轨槽
    ctx.strokeStyle = 'rgba(15,23,42,0.85)'; ctx.lineWidth = (isH ? rh : rw) * 0.36;
    ctx.beginPath();
    if (isH) { ctx.moveTo(p.x - rw / 2, p.y); ctx.lineTo(p.x + rw / 2, p.y); }
    else { ctx.moveTo(p.x, p.y - rh / 2); ctx.lineTo(p.x, p.y + rh / 2); }
    ctx.stroke();

    if (dr.cl) {
      // 落锁闭合状态：厚重双开防爆铁门 + 黄黑警示斜纹 + 红光警报灯
      ctx.fillStyle = 'rgba(0,0,0,0.58)';
      ctx.fillRect(p.x - rw / 2 + 5 * s, p.y - rh / 2 + 7 * s, rw, rh);
      ctx.fillStyle = '#334155';
      ctx.fillRect(p.x - rw / 2, p.y - rh / 2, rw, rh);
      ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 3 * s;
      ctx.strokeRect(p.x - rw / 2, p.y - rh / 2, rw, rh);
      // 门中缝与警示条
      ctx.strokeStyle = '#facc15'; ctx.lineWidth = 2.5 * s;
      ctx.beginPath();
      if (isH) { ctx.moveTo(p.x, p.y - rh / 2); ctx.lineTo(p.x, p.y + rh / 2); }
      else { ctx.moveTo(p.x - rw / 2, p.y); ctx.lineTo(p.x + rw / 2, p.y); }
      ctx.stroke();
      // 倒计时徽标
      ctx.fillStyle = 'rgba(127,29,29,0.92)';
      ctx.fillRect(p.x - 26 * s, p.y - 11 * s, 52 * s, 22 * s);
      ctx.fillStyle = '#fef08a'; ctx.font = `800 ${Math.max(10, 13 * s)}px system-ui`; ctx.textAlign = 'center';
      ctx.fillText(`封 ${dr.t.toFixed(1)}s`, p.x, p.y + 4 * s);
    } else {
      // 开启状态：双侧门板缩回门框两端 + 绿色通行灯
      const stub = 22 * s;
      ctx.fillStyle = '#475569';
      if (isH) {
        ctx.fillRect(p.x - rw / 2, p.y - rh / 2, stub, rh);
        ctx.fillRect(p.x + rw / 2 - stub, p.y - rh / 2, stub, rh);
      } else {
        ctx.fillRect(p.x - rw / 2, p.y - rh / 2, rw, stub);
        ctx.fillRect(p.x - rw / 2, p.y + rh / 2 - stub, rw, stub);
      }
      ctx.strokeStyle = dr.cd > 0 ? '#64748b' : '#34d399'; ctx.lineWidth = 2 * s;
      ctx.setLineDash([8 * s, 8 * s]);
      ctx.beginPath();
      if (isH) { ctx.moveTo(p.x - rw / 2 + stub, p.y); ctx.lineTo(p.x + rw / 2 - stub, p.y); }
      else { ctx.moveTo(p.x, p.y - rh / 2 + stub); ctx.lineTo(p.x, p.y + rh / 2 - stub); }
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }
}

/** 绘制实验室矩形可破坏防爆门 / 强化玻璃隔墙 / 外缘生化收容破口 */
export function drawLabRectWall(rnd, wl, t) {
  const ctx = rnd.ctx, s = rnd.cam.s;
  const p = rnd.ws(wl.x, wl.y), rw = wl.w * s, rh = wl.h * s;
  const hpPct = wl.hp / Math.max(1, wl.mhp);
  ctx.save();
  // 地面投射阴影
  ctx.fillStyle = 'rgba(0,0,0,0.52)';
  ctx.fillRect(p.x - rw / 2 + 5 * s, p.y - rh / 2 + 7 * s, rw, rh);

  if (wl.sb === 'glass') {
    // 强化实验玻璃隔断墙（青白半透明玻璃框架 + 金属立柱）
    ctx.fillStyle = wl.ft ? 'rgba(251,191,36,0.34)' : 'rgba(56,189,248,0.28)';
    ctx.fillRect(p.x - rw / 2, p.y - rh / 2, rw, rh);
    ctx.strokeStyle = wl.ft ? '#fbbf24' : '#7dd3fc'; ctx.lineWidth = 2.8 * s;
    ctx.strokeRect(p.x - rw / 2, p.y - rh / 2, rw, rh);
    // 玻璃斜向高光反光条
    ctx.strokeStyle = 'rgba(224,242,254,0.45)'; ctx.lineWidth = 2 * s;
    ctx.beginPath();
    ctx.moveTo(p.x - rw * 0.3, p.y - rh * 0.3); ctx.lineTo(p.x + rw * 0.1, p.y + rh * 0.3);
    ctx.stroke();
  } else if (wl.sl) {
    // 外缘生化收容破口（暗紫能量封锁闸）
    ctx.fillStyle = '#3b0764';
    ctx.fillRect(p.x - rw / 2, p.y - rh / 2, rw, rh);
    ctx.strokeStyle = '#d946ef'; ctx.lineWidth = 3 * s;
    ctx.strokeRect(p.x - rw / 2, p.y - rh / 2, rw, rh);
  } else {
    // 可破坏防爆门（橙黄工业警示钢门，可击碎开捷径）
    ctx.fillStyle = wl.ft ? '#422006' : '#3f2e18';
    ctx.fillRect(p.x - rw / 2, p.y - rh / 2, rw, rh);
    ctx.strokeStyle = wl.ft ? '#fde047' : '#fb923c'; ctx.lineWidth = 3 * s;
    ctx.strokeRect(p.x - rw / 2, p.y - rh / 2, rw, rh);
    // 警示 X 交叉加固筋
    ctx.strokeStyle = 'rgba(251,146,60,0.48)'; ctx.lineWidth = 2 * s;
    ctx.beginPath();
    ctx.moveTo(p.x - rw * 0.38, p.y - rh * 0.35); ctx.lineTo(p.x + rw * 0.38, p.y + rh * 0.35);
    ctx.moveTo(p.x + rw * 0.38, p.y - rh * 0.35); ctx.lineTo(p.x - rw * 0.38, p.y + rh * 0.35);
    ctx.stroke();
  }

  // 逐级裂纹
  if (hpPct < 0.85) {
    ctx.strokeStyle = hpPct < 0.4 ? '#fef08a' : '#020617';
    ctx.lineWidth = (hpPct < 0.4 ? 2.4 : 1.6) * s;
    ctx.beginPath();
    ctx.moveTo(p.x - rw * 0.2, p.y - rh * 0.2); ctx.lineTo(p.x, p.y); ctx.lineTo(p.x + rw * 0.25, p.y + rh * 0.15);
    if (hpPct < 0.45) { ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - rw * 0.15, p.y + rh * 0.35); }
    ctx.stroke();
  }

  // 血条（掉血或加固时显示）
  if (hpPct < 0.99 || wl.ft) {
    const bw = Math.max(44, Math.min(96, Math.max(rw, rh) * 0.65)), bh = Math.max(4, 5 * s);
    ctx.fillStyle = 'rgba(2,6,23,0.88)'; ctx.fillRect(p.x - bw / 2, p.y - rh / 2 - 12 * s, bw, bh);
    ctx.fillStyle = wl.sl ? '#d946ef' : wl.sb === 'glass' ? '#38bdf8' : '#fb923c';
    ctx.fillRect(p.x - bw / 2, p.y - rh / 2 - 12 * s, bw * hpPct, bh);
  }
  ctx.restore();
}

/** 地图互动引导 Layer 1（靠近 ≤ 360px 浮现高对比操作胶囊）+ Layer 2（屏幕边缘关键目标方向箭头） */
export function drawBossGuidance(rnd, st, meInfo, t) {
  const bm = st.bm;
  if (!bm || !meInfo) return;
  const mySlot = typeof meInfo === 'object' ? meInfo.slot : meInfo;
  const isBoss = (typeof meInfo === 'object' ? meInfo.team : 0) === 0;
  const actor = (isBoss && bm.rc)
    ? (st.u.find(u => u.dr === bm.ad && !u.dead) || null)
    : (st.u.find(u => u.s === mySlot && !u.dead) || null);
  if (!actor) return;

  const ctx = rnd.ctx, s = rnd.cam.s;
  const isLab = bm.mp === 'lab';
  const scfg = isLab ? BOSS_LAB.sanctuary : BOSS_MODE.sanctuary;
  const portals = isLab ? BOSS_LAB.portals : BOSS_MODE.portals;
  const hints = [];
  const pushHint = (x, y, text, col, offsetY = -36) => {
    const d = Math.hypot(x - actor.x, y - actor.y);
    if (d <= 360) hints.push({ x, y, text, col, d, offsetY });
  };

  // 1. 铁门开关
  for (const dr of bm.id || []) {
    for (const sw of dr.sw || []) {
      const txt = dr.cl ? `铁门已落锁（${dr.t.toFixed(1)}s后开启）` : dr.cd > 0 ? `铁门冷却中 ${Math.ceil(dr.cd)}s` : '踩踏落锁封路 6s';
      pushHint(sw.x, sw.y, txt, dr.cl ? '#f87171' : '#22d3ee', -32);
    }
  }
  // 2. 可破坏门 / 隔墙 / 生化破口
  for (const wl of bm.wl || []) {
    if (wl.br) continue;
    if (wl.sl) pushHint(wl.x, wl.y, '打破释放深渊怪攻清除者', '#e879f9', -44);
    else if (wl.sb === 'door') pushHint(wl.x, wl.y, '攻击打碎破门开捷径', '#fb923c', -38);
    else if (wl.sb === 'glass') pushHint(wl.x, wl.y, '攻击打碎强化玻璃隔墙', '#38bdf8', -38);
    else pushHint(wl.x, wl.y, '可破坏战术墙体（攻击击碎）', '#cbd5e1', -46);
  }
  // 3. 破译台
  for (const ci of bm.ci || []) {
    if (ci.dn || ci.lk) continue;
    const mult = ci.wk >= 3 ? '×2.0' : ci.wk === 2 ? '×1.6' : '';
    pushHint(ci.x, ci.y, isBoss ? '踩圈干扰破译进度' : `停留破译 · 镇压核心(+45s)${mult ? ' ' + mult : ''}`, '#38bdf8', -46);
  }
  // 4. 炮台
  for (const tu of bm.tu || []) {
    pushHint(tu.x, tu.y, tu.cd > 0 ? `炮台装填冷却 ${Math.ceil(tu.cd)}s` : '停留 3.5s 装弹轰击 Boss', '#fb923c', -46);
  }
  // 5. 液氮罐 / 熔核晶柱
  for (const cr of bm.cr || []) {
    if (cr.hp <= 0) continue;
    pushHint(cr.x, cr.y, cr.th === 'cryo' ? '打爆液氮罐释放范围冰雾+减速' : '打爆释放范围爆震眩晕', cr.th === 'cryo' ? '#22d3ee' : '#fb923c', -34);
  }
  // 6. 四角护盾锚点
  for (const py of bm.py || []) {
    if (!isBoss) pushHint(py.x, py.y, bm.core && bm.core.ul ? (py.cd > 0 ? `锚点冷却 ${Math.ceil(py.cd)}s` : '核心暴露 · 踩圈 1.5s 续 8s 护盾') : '核心解锁后可踩圈加护盾', '#38bdf8', -40);
  }
  // 7. 传送门 / 气动管道
  for (const pt of portals) pushHint(pt.x, pt.y, isLab ? '踏入气动管道跨区传送' : '踏入跃迁传送门', pt.color || '#38bdf8', -38);
  // 8. 过载圣坛
  for (const sh of bm.sh || []) {
    if (sh.ac) pushHint(sh.x, sh.y, '抢踩回血 + 增伤/充能', '#fbbf24', -46);
  }
  // 9. 图外安全舱
  if (!isBoss) pushHint(scfg.x, scfg.y, '安全区 · 快速回血（Boss 禁入）', '#34d399', -50);

  // 仅渲染最近的 3 条提示，清爽不挡视野
  hints.sort((a, b) => a.d - b.d);
  for (const h of hints.slice(0, 3)) {
    const p = rnd.ws(h.x, h.y);
    const alpha = h.d < 240 ? 0.94 : Math.max(0.15, (360 - h.d) / 120);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = '700 11px system-ui';
    const tw = ctx.measureText(h.text).width;
    const bw = tw + 16, bh = 22;
    const bx = p.x - bw / 2, by = p.y + h.offsetY * s - bh;
    ctx.fillStyle = 'rgba(8,14,26,0.88)';
    ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 11); ctx.fill();
    ctx.strokeStyle = h.col; ctx.lineWidth = 1.4; ctx.stroke();
    ctx.fillStyle = '#f8fafc'; ctx.textAlign = 'center';
    ctx.fillText(h.text, p.x, by + 15);
    ctx.restore();
  }

  // Layer 2: 屏幕边缘关键目标方向箭头（最多显示 2 个最关键的离屏目标）
  const ptrs = [];
  if (bm.core && bm.core.ul) {
    ptrs.push({ x: 0, y: 0, label: isBoss ? '摧毁核心' : '守护核心', col: '#facc15' });
  }
  if (!isBoss && actor.hp / Math.max(1, actor.mhp) < 0.42) {
    ptrs.push({ x: scfg.x, y: scfg.y, label: '安全回血', col: '#34d399' });
  } else if (!isBoss && bm.ci) {
    const nearCi = bm.ci.filter(c => !c.dn && !c.lk).sort((a, b) => Math.hypot(a.x - actor.x, a.y - actor.y) - Math.hypot(b.x - actor.x, b.y - actor.y))[0];
    if (nearCi) ptrs.push({ x: nearCi.x, y: nearCi.y, label: '破译台', col: '#38bdf8' });
  } else if (isBoss && !bm.rc && bm.wl) {
    const nearSeal = bm.wl.filter(w => w.sl && !w.br).sort((a, b) => Math.hypot(a.x - actor.x, a.y - actor.y) - Math.hypot(b.x - actor.x, b.y - actor.y))[0];
    if (nearSeal) ptrs.push({ x: nearSeal.x, y: nearSeal.y, label: isLab ? '生化破口' : '深渊封印', col: '#e879f9' });
  }

  const padX = 56, padY = 64, cx = rnd.w / 2, cy = rnd.h / 2;
  for (const pt of ptrs.slice(0, 2)) {
    const sp = rnd.ws(pt.x, pt.y);
    if (sp.x > 40 && sp.x < rnd.w - 40 && sp.y > 40 && sp.y < rnd.h - 40) continue;
    const ang = Math.atan2(sp.y - cy, sp.x - cx);
    const cos = Math.cos(ang), sin = Math.sin(ang);
    const rx = (rnd.w / 2 - padX) / Math.max(0.001, Math.abs(cos));
    const ry = (rnd.h / 2 - padY) / Math.max(0.001, Math.abs(sin));
    const dEdge = Math.min(rx, ry);
    const ex = cx + cos * dEdge, ey = cy + sin * dEdge;
    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(ang);
    ctx.fillStyle = pt.col;
    ctx.beginPath(); ctx.moveTo(11, 0); ctx.lineTo(-6, -6); ctx.lineTo(-3, 0); ctx.lineTo(-6, 6); ctx.closePath(); ctx.fill();
    ctx.rotate(-ang);
    ctx.font = '700 10px system-ui'; ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(8,14,26,0.85)';
    const tw = ctx.measureText(pt.label).width + 10;
    ctx.fillRect(-tw / 2, 10, tw, 16);
    ctx.fillStyle = pt.col;
    ctx.fillText(pt.label, 0, 22);
    ctx.restore();
  }
}

const BOSS_HERO_IDS = new Set(['yuanhe', 'haihuang', 'zaie', 'liehe', 'shenglv', 'tiebi']);

/** Boss 模式 6 名专属英雄拖动瞄准引导线（支持 Boss 技能范围缩放 u.rs） */
export function drawAimBoss(rnd, u, aim) {
  if (!BOSS_HERO_IDS.has(u.h)) return false;
  const hero = HEROES[u.h];
  if (!hero) return false;
  const sk = aim.slot === 'basic' ? hero.basic : hero.skills.find(x => x.slot === aim.slot);
  if (!sk) return false;
  const ctx = rnd.ctx, s = rnd.cam.s, p = rnd.ws(u.x, u.y);
  const rs = u.rs || 1;
  const col = aim.cancel ? '#94a3b8' : (hero.color || '#38bdf8');
  const ang = Math.atan2(aim.dy, aim.dx);
  const frac = Math.max(0.25, Math.min(1, aim.frac ?? 0.85));

  ctx.save();
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = hexA(col, 0.9);
  ctx.fillStyle = hexA(col, 0.16);

  if (sk.kind === 'corePulse') {
    const rng = (sk.range || 560) * rs * s, sp = sk.spread || 0.34;
    ctx.setLineDash([8, 6]); ctx.strokeStyle = hexA(col, 0.35);
    ctx.beginPath(); ctx.arc(p.x, p.y, rng, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    ctx.strokeStyle = hexA(col, 0.9); ctx.lineWidth = 3;
    for (let i = -1; i <= 1; i++) {
      const a = ang + i * sp;
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + Math.cos(a) * rng, p.y + Math.sin(a) * rng); ctx.stroke();
    }
  } else if (sk.kind === 'pierceShot' || sk.kind === 'healBolt') {
    const rng = (sk.range || 580) * rs * s, w = Math.max(14, (sk.width || 12) * rs) * s;
    ctx.setLineDash([8, 6]); ctx.strokeStyle = hexA(col, 0.35);
    ctx.beginPath(); ctx.arc(p.x, p.y, rng, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    ctx.strokeStyle = hexA(col, 0.9); ctx.fillStyle = hexA(col, 0.16);
    ctx.translate(p.x, p.y); ctx.rotate(ang);
    ctx.fillRect(0, -w / 2, rng, w); ctx.strokeRect(0, -w / 2, rng, w);
  } else if (sk.kind === 'boneScythe' || sk.kind === 'rendClaw' || sk.kind === 'shieldBash') {
    const rad = (sk.range || 175) * rs * s, half = (sk.arc || 1.6) * 0.5;
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.arc(p.x, p.y, rad, ang - half, ang + half); ctx.closePath();
    ctx.fill(); ctx.stroke();
  } else if (sk.kind === 'crossLaser') {
    const len = (sk.length || 560) * rs * s, w = (sk.width || 32) * rs * s;
    for (let i = 0; i < 4; i++) {
      const a = ang + i * Math.PI / 2;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(a);
      ctx.fillRect(0, -w / 2, len, w);
      ctx.strokeRect(0, -w / 2, len, w);
      ctx.restore();
    }
  } else if (sk.kind === 'ringBarrage' || sk.kind === 'wrathRoar' || sk.kind === 'soulDrain' || sk.kind === 'redeemPulse' || sk.kind === 'holyRevive' || sk.kind === 'ironBastion' || sk.kind === 'summonGuard' || sk.kind === 'collapseStorm') {
    const rad = ((sk.radius || sk.burstRadius || sk.range || 300) * rs) * s;
    ctx.beginPath(); ctx.arc(p.x, p.y, rad, 0, TAU); ctx.fill();
    ctx.setLineDash([8, 6]); ctx.stroke(); ctx.setLineDash([]);
  } else if (sk.kind === 'boneCage' || sk.kind === 'doomLeap' || sk.kind === 'aegisDome') {
    const maxR = (sk.range || 520) * rs;
    const aoeR = (sk.radius || 200) * rs;
    ctx.setLineDash([8, 6]); ctx.strokeStyle = hexA(col, 0.42);
    ctx.beginPath(); ctx.arc(p.x, p.y, maxR * s, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    const tx = u.x + aim.dx * maxR * frac, ty = u.y + aim.dy * maxR * frac;
    const tp = rnd.ws(tx, ty);
    ctx.strokeStyle = hexA(col, 0.92); ctx.fillStyle = hexA(col, 0.22);
    ctx.beginPath(); ctx.arc(tp.x, tp.y, aoeR * s, 0, TAU); ctx.fill(); ctx.stroke();
  } else if (sk.kind === 'rampageCharge' || sk.kind === 'tacRoll' || sk.kind === 'orbitalPierce' || sk.kind === 'weakMark') {
    const len = (sk.length || sk.dist || sk.range || 600) * rs * s;
    const w = Math.max(24, (sk.width || 44) * rs) * s;
    ctx.translate(p.x, p.y); ctx.rotate(ang);
    ctx.fillRect(0, -w / 2, len, w);
    ctx.strokeRect(0, -w / 2, len, w);
    ctx.beginPath(); ctx.moveTo(len, 0); ctx.lineTo(len - 16, -w * 0.45); ctx.lineTo(len - 16, w * 0.45); ctx.closePath();
    ctx.fillStyle = hexA(col, 0.7); ctx.fill();
  } else if (sk.kind === 'emTaunt') {
    const rad = (sk.range || 340) * rs * s, half = (sk.arc || 1.6) / 2;
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.arc(p.x, p.y, rad, ang - half, ang + half); ctx.closePath();
    ctx.fill(); ctx.stroke();
  } else if (sk.kind === 'interceptWall') {
    const dist = (sk.dist || 64) * rs, hw = (sk.halfWidth || 115) * rs;
    const cx = u.x + aim.dx * dist, cy = u.y + aim.dy * dist;
    const px = -aim.dy * hw, py = aim.dx * hw;
    const a = rnd.ws(cx - px, cy - py), b = rnd.ws(cx + px, cy + py);
    ctx.lineWidth = 10 * s; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  ctx.restore();
  return true;
}

/** Boss 模式 6 名专属英雄施法前摇范围预警（telegraph） */
export function drawTeleBoss(rnd, u, me) {
  if (!u.c || !BOSS_HERO_IDS.has(u.h)) return false;
  const hero = HEROES[u.h];
  if (!hero) return false;
  const sk = hero.skills.find(x => x.slot === u.c.s);
  if (!sk) return false;
  const ctx = rnd.ctx, s = rnd.cam.s, p = rnd.ws(u.x, u.y);
  const rs = u.rs || 1;
  const col = u.tm === me.team ? (hero.color || '#38bdf8') : '#ff2a4b';
  const ang = Math.atan2(u.c.ay || 0, u.c.ax || 1);
  ctx.save();
  ctx.strokeStyle = hexA(col, 0.85);
  ctx.fillStyle = hexA(col, 0.18);
  ctx.lineWidth = 2.2;
  if (sk.kind === 'orbitalPierce' || sk.kind === 'rampageCharge' || sk.kind === 'weakMark') {
    const len = (sk.length || sk.dist || sk.range || 600) * rs * s;
    const w = Math.max(22, (sk.width || 44) * rs) * s;
    ctx.translate(p.x, p.y); ctx.rotate(ang);
    ctx.fillRect(0, -w / 2, len, w);
    ctx.strokeRect(0, -w / 2, len, w);
  } else if (sk.radius || sk.burstRadius) {
    const rad = (sk.radius || sk.burstRadius) * rs * s;
    ctx.beginPath(); ctx.arc(p.x, p.y, rad, 0, TAU); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
  return true;
}
