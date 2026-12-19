// Boss 讨伐模式纯矢量 60fps 渲染：崩塌圣坛(三阶段动态演进)、全地图机关、6 名专属英雄与召唤物、非对称视野迷雾、圆形探索小地图
import { BOSS_MODE, BOSS_EXT } from '../shared/config/bossMode.js';
import { MAPS } from '../shared/config/maps.js';

const TAU = Math.PI * 2;
const FOG_N = 32, FOG_SPAN = 4600;

/** 维护客户端清除者团队探索网格（与服务端同步，零性能开销） */
export function updateClientFog(rnd, st) {
  if (!st || !st.bm) return;
  if (!rnd._bossFog || st.t < (rnd._bossFogT || 0)) {
    rnd._bossFog = new Uint8Array(FOG_N * FOG_N);
    revealCell(rnd._bossFog, BOSS_MODE.sanctuary.x, BOSS_MODE.sanctuary.y, 440);
    revealCell(rnd._bossFog, 0, 0, 260);
  }
  rnd._bossFogT = st.t;
  for (const u of st.u) {
    if (u.tm === 1 && !u.dead && !u.gd && !u.rf && u.dr === undefined) {
      revealCell(rnd._bossFog, u.x, u.y, BOSS_EXT.cleanerVision);
    }
  }
}
function revealCell(g, wx, wy, rad) {
  const cell = FOG_SPAN / FOG_N;
  const cx = Math.floor((wx + FOG_SPAN / 2) / cell), cy = Math.floor((wy + FOG_SPAN / 2) / cell);
  const rc = Math.ceil(rad / cell);
  for (let y = Math.max(0, cy - rc); y <= Math.min(FOG_N - 1, cy + rc); y++) {
    for (let x = Math.max(0, cx - rc); x <= Math.min(FOG_N - 1, cx + rc); x++) {
      const px = (x + 0.5) * cell - FOG_SPAN / 2, py = (y + 0.5) * cell - FOG_SPAN / 2;
      if (Math.hypot(px - wx, py - wy) <= rad) g[y * FOG_N + x] = 1;
    }
  }
}
function isCellLit(g, wx, wy) {
  if (!g) return true;
  const cell = FOG_SPAN / FOG_N;
  const x = Math.max(0, Math.min(FOG_N - 1, Math.floor((wx + FOG_SPAN / 2) / cell)));
  const y = Math.max(0, Math.min(FOG_N - 1, Math.floor((wy + FOG_SPAN / 2) / cell)));
  return !!g[y * FOG_N + x];
}

/** 绘制巨型「崩塌圣坛」(半径 2100) + 三阶段动态氛围 + 全部地图机关 */
export function drawBossArena(rnd, st, me, t) {
  const ctx = rnd.ctx, s = rnd.cam.s, bm = st.bm || {};
  const ph = bm.ph || 1;
  const map = MAPS.bossArena, c = rnd.ws(0, 0), R = map.radius * s;
  const pulse = 0.5 + 0.5 * Math.sin(t * (ph === 3 ? 6.5 : ph === 2 ? 3.5 : 1.5));

  // 1. 主竞技场地面（随 Boss 血量 1/2/3 阶段动态升温）
  ctx.beginPath(); ctx.arc(c.x, c.y, R + 18 * s, 0, TAU);
  ctx.fillStyle = ph === 3 ? '#1a060a' : ph === 2 ? '#150b0e' : '#090c16'; ctx.fill();
  const g = ctx.createRadialGradient(c.x, c.y, 40 * s, c.x, c.y, R);
  if (ph === 3) { g.addColorStop(0, '#330c14'); g.addColorStop(0.6, '#1a0910'); g.addColorStop(1, '#0e060a'); }
  else if (ph === 2) { g.addColorStop(0, '#281316'); g.addColorStop(0.6, '#150d16'); g.addColorStop(1, '#0c0b14'); }
  else { g.addColorStop(0, '#181829'); g.addColorStop(0.6, '#101423'); g.addColorStop(1, '#0a0e1a'); }
  ctx.beginPath(); ctx.arc(c.x, c.y, R, 0, TAU); ctx.fillStyle = g; ctx.fill();

  // 几何符文同心环与放射线
  ctx.save();
  ctx.strokeStyle = ph === 3 ? `rgba(255,45,75,${0.18 + pulse * 0.16})` : ph === 2 ? `rgba(249,115,22,${0.13 + pulse * 0.10})` : 'rgba(251,191,36,0.08)';
  ctx.lineWidth = Math.max(1, 2 * s);
  for (const r of [420, 780, 1280, 1680]) { ctx.beginPath(); ctx.arc(c.x, c.y, r * s, 0, TAU); ctx.stroke(); }
  for (let i = 0; i < 12; i++) {
    const a = (i * 30) * Math.PI / 180;
    ctx.beginPath(); ctx.moveTo(c.x + Math.cos(a) * 180 * s, c.y + Math.sin(a) * 180 * s);
    ctx.lineTo(c.x + Math.cos(a) * R, c.y + Math.sin(a) * R); ctx.stroke();
  }
  // 外边界光环（Phase 3 暗红高频警戒脉冲）
  ctx.beginPath(); ctx.arc(c.x, c.y, R, 0, TAU);
  ctx.lineWidth = (ph === 3 ? 6 : 4) * s;
  ctx.strokeStyle = ph === 3 ? `rgba(255,42,75,${0.55 + pulse * 0.35})` : ph === 2 ? 'rgba(249,115,22,0.55)' : 'rgba(251,191,36,0.38)';
  ctx.stroke();
  ctx.restore();

  // 2. 图外「清除者安全庇护所」（西南 225° 外扩舱 + 青蓝色能量门廊）
  const sc = BOSS_MODE.sanctuary, sp = rnd.ws(sc.x, sc.y), sr = sc.r * s;
  ctx.save();
  // 连接门廊
  const g0 = rnd.ws(-1420, 1420), g1 = rnd.ws(-1640, 1640);
  ctx.strokeStyle = 'rgba(56,189,248,0.28)'; ctx.lineWidth = sc.gateHalfW * 2 * s; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(g0.x, g0.y); ctx.lineTo(g1.x, g1.y); ctx.stroke();
  // 庇护舱本体
  ctx.beginPath(); ctx.arc(sp.x, sp.y, sr, 0, TAU);
  ctx.fillStyle = me.team === 0 ? 'rgba(14,116,144,0.88)' : 'rgba(14,42,58,0.92)';
  ctx.fill();
  ctx.lineWidth = 4 * s; ctx.strokeStyle = '#38bdf8'; ctx.stroke();
  // 医疗十字标识
  ctx.fillStyle = me.team === 0 ? 'rgba(186,230,253,0.45)' : 'rgba(52,211,153,0.45)';
  ctx.fillRect(sp.x - 10 * s, sp.y - 36 * s, 20 * s, 72 * s);
  ctx.fillRect(sp.x - 36 * s, sp.y - 10 * s, 72 * s, 20 * s);
  ctx.fillStyle = '#bae6fd'; ctx.font = `bold ${Math.max(10, 13 * s)}px system-ui`; ctx.textAlign = 'center';
  ctx.fillText(me.team === 0 ? '安全隔离区 (视野屏蔽)' : '清除者庇护所 · +12%HP/s', sp.x, sp.y + 62 * s);
  ctx.restore();

  // 3. 2 条极速星能风道（南北对称，动态流线箭头）
  ctx.save();
  for (const wt of BOSS_MODE.windTunnels) {
    const p0 = rnd.ws(wt.x0, wt.y - wt.hh), p1 = rnd.ws(wt.x1, wt.y + wt.hh);
    ctx.fillStyle = 'rgba(56,189,248,0.11)'; ctx.strokeStyle = 'rgba(56,189,248,0.38)'; ctx.lineWidth = 2 * s;
    ctx.fillRect(p0.x, p0.y, p1.x - p0.x, p1.y - p0.y); ctx.strokeRect(p0.x, p0.y, p1.x - p0.x, p1.y - p0.y);
    const off = (t * 220) % 160;
    ctx.strokeStyle = 'rgba(125,211,252,0.55)'; ctx.lineWidth = 2.5 * s;
    for (let x = wt.x0 + off; x < wt.x1 - 40; x += 160) {
      const q = rnd.ws(x, wt.y);
      ctx.beginPath(); ctx.moveTo(q.x - 14 * s, q.y - 18 * s); ctx.lineTo(q.x + 12 * s, q.y); ctx.lineTo(q.x - 14 * s, q.y + 18 * s); ctx.stroke();
    }
  }
  ctx.restore();

  // 4. 4 处外围隐身草丛
  if (map.brush) {
    ctx.save();
    for (const b of map.brush) {
      const q = rnd.ws(b.x, b.y);
      ctx.beginPath(); ctx.ellipse(q.x, q.y, b.rx * s, b.ry * s, (b.a || 0) * Math.PI / 180, 0, TAU);
      ctx.fillStyle = 'rgba(16,185,129,0.16)'; ctx.fill();
      ctx.strokeStyle = 'rgba(52,211,153,0.42)'; ctx.lineWidth = 2 * s; ctx.stroke();
    }
    ctx.restore();
  }

  // 5. 4 处弹射跃迁踏板
  ctx.save();
  for (const pd of BOSS_MODE.launchPads) {
    const q = rnd.ws(pd.x, pd.y), pr = pd.r * s;
    ctx.beginPath(); ctx.arc(q.x, q.y, pr, 0, TAU);
    ctx.fillStyle = 'rgba(251,191,36,0.16)'; ctx.fill();
    ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 2.5 * s; ctx.stroke();
    const ang = Math.atan2(pd.dy, pd.dx);
    ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(ang);
    ctx.strokeStyle = '#fde047'; ctx.lineWidth = 3 * s;
    for (const ox of [-10, 8]) {
      ctx.beginPath(); ctx.moveTo((ox - 10) * s, -14 * s); ctx.lineTo((ox + 8) * s, 0); ctx.lineTo((ox - 10) * s, 14 * s); ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();

  // 6. 2 对对角跃迁传送门
  ctx.save();
  for (const pt of BOSS_MODE.portals) {
    const q = rnd.ws(pt.x, pt.y), pr = pt.r * s;
    ctx.beginPath(); ctx.arc(q.x, q.y, pr, 0, TAU);
    ctx.fillStyle = pt.color + '26'; ctx.fill();
    ctx.strokeStyle = pt.color; ctx.lineWidth = 3 * s;
    ctx.setLineDash([10 * s, 6 * s]); ctx.lineDashOffset = -t * 36 * s; ctx.stroke(); ctx.setLineDash([]);
    ctx.beginPath(); ctx.arc(q.x, q.y, pr * 0.45, 0, TAU); ctx.fillStyle = pt.color + '55'; ctx.fill();
  }
  ctx.restore();

  // 7. 2 座超载能量圣坛
  if (bm.sh) {
    ctx.save();
    for (const sh of bm.sh) {
      const q = rnd.ws(sh.x, sh.y), r = sh.r * s;
      ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, TAU);
      ctx.fillStyle = sh.ac ? 'rgba(250,204,21,0.15)' : 'rgba(148,163,184,0.06)'; ctx.fill();
      ctx.strokeStyle = sh.ac ? '#facc15' : 'rgba(148,163,184,0.28)'; ctx.lineWidth = 3 * s; ctx.stroke();
      if (sh.pr > 0) {
        ctx.beginPath(); ctx.arc(q.x, q.y, r + 5 * s, -Math.PI / 2, -Math.PI / 2 + TAU * sh.pr);
        ctx.strokeStyle = sh.tm === 0 ? '#ff2a4b' : '#34d399'; ctx.lineWidth = 5 * s; ctx.stroke();
      }
      ctx.fillStyle = sh.ac ? '#fde047' : '#94a3b8'; ctx.font = `bold ${Math.max(9, 12 * s)}px system-ui`; ctx.textAlign = 'center';
      ctx.fillText(sh.ac ? '能量圣坛' : `圣坛 ${Math.ceil(sh.cd)}s`, q.x, q.y + 4 * s);
    }
    ctx.restore();
  }

  // 8. 9 台核心破译台（上限 6 台）
  if (bm.ci) {
    ctx.save();
    for (const ci of bm.ci) {
      const q = rnd.ws(ci.x, ci.y), r = ci.r * s;
      ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, TAU);
      ctx.fillStyle = ci.dn ? 'rgba(52,211,153,0.12)' : ci.lk ? 'rgba(100,116,139,0.06)' : 'rgba(56,189,248,0.08)'; ctx.fill();
      ctx.strokeStyle = ci.dn ? '#34d399' : ci.lk ? '#475569' : '#38bdf8'; ctx.lineWidth = 2 * s; ctx.stroke();
      // 中心全息菱形
      ctx.beginPath(); ctx.moveTo(q.x, q.y - 20 * s); ctx.lineTo(q.x + 18 * s, q.y); ctx.lineTo(q.x, q.y + 20 * s); ctx.lineTo(q.x - 18 * s, q.y); ctx.closePath();
      ctx.fillStyle = ci.dn ? '#10b981' : ci.lk ? '#334155' : '#0284c7'; ctx.fill();
      if (ci.pr > 0 && !ci.dn) {
        ctx.beginPath(); ctx.arc(q.x, q.y, 30 * s, -Math.PI / 2, -Math.PI / 2 + TAU * ci.pr);
        ctx.strokeStyle = '#fde047'; ctx.lineWidth = 4 * s; ctx.stroke();
      }
      ctx.fillStyle = '#e2e8f0'; ctx.font = `bold ${Math.max(9, 11 * s)}px system-ui`; ctx.textAlign = 'center';
      const lbl = ci.dn ? '已破译' : ci.lk ? '已锁闭' : ci.wk > 0 ? `破译 ${Math.round(ci.pr * 100)}% (${ci.wk}人)` : '破译台';
      ctx.fillText(lbl, q.x, q.y + 36 * s);
    }
    ctx.restore();
  }

  // 9. 4 座四角护盾锚点机关
  if (bm.py) {
    ctx.save();
    for (const py of bm.py) {
      const q = rnd.ws(py.x, py.y), r = py.r * s;
      // 指向中心稳定核心的能量导轨
      ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(c.x, c.y);
      ctx.strokeStyle = bm.core && bm.core.shT > 0 ? 'rgba(56,189,248,0.45)' : 'rgba(56,189,248,0.08)';
      ctx.lineWidth = (bm.core && bm.core.shT > 0 ? 4 : 1.5) * s; ctx.stroke();
      ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, TAU);
      ctx.fillStyle = py.cd > 0 ? 'rgba(71,85,105,0.12)' : 'rgba(56,189,248,0.16)'; ctx.fill();
      ctx.strokeStyle = py.cd > 0 ? '#64748b' : '#38bdf8'; ctx.lineWidth = 2.5 * s; ctx.stroke();
      if (py.pr > 0) {
        ctx.beginPath(); ctx.arc(q.x, q.y, r + 4 * s, -Math.PI / 2, -Math.PI / 2 + TAU * py.pr);
        ctx.strokeStyle = '#67e8f9'; ctx.lineWidth = 5 * s; ctx.stroke();
      }
      ctx.fillStyle = '#bae6fd'; ctx.font = `bold ${Math.max(9, 11 * s)}px system-ui`; ctx.textAlign = 'center';
      ctx.fillText(py.cd > 0 ? `护盾 ${Math.ceil(py.cd)}s` : '核心护盾', q.x, q.y + 4 * s);
    }
    ctx.restore();
  }

  // 10. 4 座轨道蓄能炮台 + 1.0s 激光预警 + 飞行炮弹
  if (bm.tu) {
    ctx.save();
    for (const tu of bm.tu) {
      const q = rnd.ws(tu.x, tu.y), r = tu.r * s;
      ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, TAU);
      ctx.fillStyle = tu.cd > 0 ? 'rgba(71,85,105,0.12)' : 'rgba(244,63,94,0.12)'; ctx.fill();
      ctx.strokeStyle = tu.cd > 0 ? '#64748b' : '#f43f5e'; ctx.lineWidth = 2.5 * s; ctx.stroke();
      // 炮塔六边形底座
      ctx.beginPath();
      for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; ctx[i ? 'lineTo' : 'moveTo'](q.x + Math.cos(a) * 24 * s, q.y + Math.sin(a) * 24 * s); }
      ctx.closePath(); ctx.fillStyle = '#1e293b'; ctx.fill(); ctx.strokeStyle = '#fb7185'; ctx.stroke();
      if (tu.ld > 0) {
        ctx.beginPath(); ctx.arc(q.x, q.y, r + 4 * s, -Math.PI / 2, -Math.PI / 2 + TAU * tu.ld);
        ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 5 * s; ctx.stroke();
      }
      if (tu.wn) {
        const tp = rnd.ws(tu.wn[0], tu.wn[1]);
        ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(tp.x, tp.y);
        ctx.strokeStyle = 'rgba(255,42,75,0.75)'; ctx.lineWidth = 3 * s; ctx.setLineDash([8 * s, 6 * s]); ctx.stroke(); ctx.setLineDash([]);
        ctx.beginPath(); ctx.arc(tp.x, tp.y, BOSS_EXT.turretShellR * s, 0, TAU);
        ctx.fillStyle = `rgba(255,42,75,${0.18 + tu.wn[2] * 0.25})`; ctx.fill();
        ctx.strokeStyle = '#ff2a4b'; ctx.lineWidth = 3 * s; ctx.stroke();
      }
      ctx.fillStyle = '#fda4af'; ctx.font = `bold ${Math.max(9, 11 * s)}px system-ui`; ctx.textAlign = 'center';
      ctx.fillText(tu.cd > 0 ? `炮台 ${Math.ceil(tu.cd)}s` : tu.ld > 0 ? `装弹 ${Math.round(tu.ld * 100)}%` : '轨道炮台', q.x, q.y + 38 * s);
    }
    if (bm.shl) {
      for (const sh of bm.shl) {
        const p = rnd.ws(sh[0], sh[1]), tp = rnd.ws(sh[2], sh[3]);
        ctx.beginPath(); ctx.arc(tp.x, tp.y, BOSS_EXT.turretShellR * s, 0, TAU);
        ctx.strokeStyle = 'rgba(255,42,75,0.6)'; ctx.lineWidth = 2 * s; ctx.stroke();
        ctx.beginPath(); ctx.arc(p.x, p.y, 16 * s, 0, TAU); ctx.fillStyle = '#ff2a4b'; ctx.fill();
        ctx.strokeStyle = '#fde047'; ctx.lineWidth = 3 * s; ctx.stroke();
      }
    }
    ctx.restore();
  }

  // 11. 4 处熔核晶柱（可打爆爆炸）
  if (bm.cr) {
    ctx.save();
    for (const cr of bm.cr) {
      if (cr.hp <= 0) continue;
      const q = rnd.ws(cr.x, cr.y), r = BOSS_MODE.crystalRadius * s;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + t * 0.5; ctx[i ? 'lineTo' : 'moveTo'](q.x + Math.cos(a) * r, q.y + Math.sin(a) * r); }
      ctx.closePath(); ctx.fillStyle = '#c026d3'; ctx.fill(); ctx.strokeStyle = '#fde047'; ctx.lineWidth = 2.5 * s; ctx.stroke();
      // 微血条
      const bw = 46 * s; ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(q.x - bw / 2, q.y - r - 12 * s, bw, 5 * s);
      ctx.fillStyle = '#f0abfc'; ctx.fillRect(q.x - bw / 2, q.y - r - 12 * s, bw * (cr.hp / cr.mhp), 5 * s);
    }
    ctx.restore();
  }

  // 12. 静态双圈石柱 + 6 面可破坏战术墙 + 4 处边缘深渊封印墙
  ctx.save();
  for (const pl of map.pillars) {
    const q = rnd.ws(pl.x, pl.y), r = pl.r * s;
    ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, TAU);
    ctx.fillStyle = '#162033'; ctx.fill();
    ctx.strokeStyle = ph === 3 ? '#fb7185' : ph === 2 ? '#f97316' : '#334155'; ctx.lineWidth = 3 * s; ctx.stroke();
  }
  if (bm.wl) {
    for (const wl of bm.wl) {
      const q = rnd.ws(wl.x, wl.y), r = wl.r * s;
      if (wl.br) {
        // 残骸痕迹
        ctx.beginPath(); ctx.arc(q.x, q.y, r * 0.72, 0, TAU);
        ctx.fillStyle = 'rgba(100,116,139,0.12)'; ctx.fill();
        ctx.strokeStyle = 'rgba(100,116,139,0.22)'; ctx.lineWidth = 1.5 * s; ctx.setLineDash([5 * s, 5 * s]); ctx.stroke(); ctx.setLineDash([]);
        continue;
      }
      ctx.beginPath();
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; ctx[i ? 'lineTo' : 'moveTo'](q.x + Math.cos(a) * r, q.y + Math.sin(a) * r); }
      ctx.closePath();
      ctx.fillStyle = wl.sl ? '#3b0764' : '#1e293b'; ctx.fill();
      ctx.strokeStyle = wl.ft ? '#fbbf24' : wl.sl ? '#e879f9' : '#94a3b8';
      ctx.lineWidth = (wl.ft ? 5 : 3) * s; ctx.stroke();
      // 裂纹指示（轻裂 / 濒碎）
      const ratio = wl.hp / Math.max(1, wl.mhp);
      if (ratio < 0.75) {
        ctx.strokeStyle = wl.sl ? '#f472b6' : '#fb923c'; ctx.lineWidth = 2 * s;
        ctx.beginPath(); ctx.moveTo(q.x - r * 0.4, q.y - r * 0.3); ctx.lineTo(q.x, q.y); ctx.lineTo(q.x + r * 0.35, q.y + r * 0.4); ctx.stroke();
      }
      // 墙体血条
      const bw = r * 1.4; ctx.fillStyle = 'rgba(0,0,0,0.65)'; ctx.fillRect(q.x - bw / 2, q.y - r - 12 * s, bw, 6 * s);
      ctx.fillStyle = wl.ft ? '#fbbf24' : wl.sl ? '#e879f9' : '#38bdf8';
      ctx.fillRect(q.x - bw / 2, q.y - r - 12 * s, bw * ratio, 6 * s);
    }
  }
  ctx.restore();

  // 13. 地图随机一次性强化技能球（仅清除者可拾取）
  if (bm.pu) {
    ctx.save();
    for (const pu of bm.pu) {
      const spec = BOSS_MODE.powerups.find(x => x.id === pu.k) || { color: '#34d399', name: '强化' };
      const q = rnd.ws(pu.x, pu.y), pr = (26 + Math.sin(t * 5) * 4) * s;
      ctx.beginPath(); ctx.arc(q.x, q.y, pr, 0, TAU);
      ctx.fillStyle = spec.color + '33'; ctx.fill();
      ctx.strokeStyle = spec.color; ctx.lineWidth = 3 * s; ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.font = `bold ${Math.max(9, 11 * s)}px system-ui`; ctx.textAlign = 'center';
      ctx.fillText(spec.name, q.x, q.y - pr - 6 * s);
    }
    ctx.restore();
  }

  // 14. 地图中心 (0, 0)「稳定核心」
  if (bm.core) {
    const cr = BOSS_MODE.coreRadius * s, core = bm.core;
    const locked = !core.ul || core.shT > 0;
    ctx.save();
    ctx.beginPath(); ctx.arc(c.x, c.y, cr, 0, TAU);
    ctx.fillStyle = locked ? 'rgba(14,165,233,0.22)' : 'rgba(249,115,22,0.28)'; ctx.fill();
    // 旋转内晶核
    ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(t * (locked ? 0.8 : 2.2));
    ctx.beginPath();
    for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * cr * 0.68, Math.sin(a) * cr * 0.68); }
    ctx.closePath();
    ctx.fillStyle = locked ? '#38bdf8' : '#fb923c'; ctx.fill();
    ctx.strokeStyle = locked ? '#bae6fd' : '#fde047'; ctx.lineWidth = 3 * s; ctx.stroke();
    ctx.restore();
    // 无敌六边形护盾
    if (locked) {
      ctx.beginPath(); ctx.arc(c.x, c.y, cr + 14 * s, 0, TAU);
      ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 4 * s; ctx.setLineDash([12 * s, 6 * s]); ctx.stroke(); ctx.setLineDash([]);
    }
    // 核心血条与状态
    const bw = 110 * s;
    ctx.fillStyle = 'rgba(0,0,0,0.75)'; ctx.fillRect(c.x - bw / 2, c.y - cr - 26 * s, bw, 8 * s);
    ctx.fillStyle = locked ? '#38bdf8' : '#f97316';
    ctx.fillRect(c.x - bw / 2, c.y - cr - 26 * s, bw * (core.hp / Math.max(1, core.mhp)), 8 * s);
    ctx.fillStyle = '#fff'; ctx.font = `bold ${Math.max(10, 12 * s)}px system-ui`; ctx.textAlign = 'center';
    const txt = !core.ul ? `稳定核心 · 锁闭 ${Math.ceil(core.ulT)}s` : core.shT > 0 ? `核心护盾保护 ${Math.ceil(core.shT)}s` : `稳定核心 ${core.hp}/${core.mhp}`;
    ctx.fillText(txt, c.x, c.y - cr - 32 * s);
    ctx.restore();
  }
}

/** 绘制 Boss 专属技能区域（四向激光、坍缩落雷、死域骨牢、万骸汲魂、末日跃击、庇护穹顶） */
export function drawZonesBoss(rnd, st, me, t) {
  if (!st.zb || !st.zb.length) return;
  const ctx = rnd.ctx, s = rnd.cam.s;
  ctx.save();
  for (const z of st.zb) {
    const p = rnd.ws(z.x, z.y);
    if (z.k === 'crossLaser') {
      for (let i = 0; i < 4; i++) {
        const a = z.a + i * Math.PI / 2;
        const x2 = p.x + Math.cos(a) * z.l * s, y2 = p.y + Math.sin(a) * z.l * s;
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(x2, y2);
        ctx.lineCap = 'round';
        ctx.lineWidth = (z.ac ? z.w : Math.max(4, z.w * 0.25)) * s;
        ctx.strokeStyle = z.ac ? 'rgba(255,42,75,0.82)' : 'rgba(251,191,36,0.45)';
        ctx.stroke();
        if (z.ac) { ctx.lineWidth = z.w * 0.35 * s; ctx.strokeStyle = '#fde047'; ctx.stroke(); }
      }
    } else if (z.k === 'collapseStrike') {
      const r = z.r * s;
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU);
      ctx.fillStyle = `rgba(255,42,75,${0.15 + z.p * 0.35})`; ctx.fill();
      ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 3 * s; ctx.stroke();
      ctx.beginPath(); ctx.arc(p.x, p.y, r * z.p, 0, TAU); ctx.strokeStyle = '#ff2a4b'; ctx.stroke();
    } else if (z.k === 'boneCage') {
      const r = z.r * s;
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU);
      ctx.fillStyle = z.ac ? 'rgba(56,189,248,0.16)' : 'rgba(226,232,240,0.08)'; ctx.fill();
      ctx.strokeStyle = z.ac ? '#e2e8f0' : '#38bdf8'; ctx.lineWidth = (z.ac ? 5 : 2.5) * s;
      ctx.setLineDash(z.ac ? [10 * s, 6 * s] : [6 * s, 6 * s]); ctx.stroke(); ctx.setLineDash([]);
    } else if (z.k === 'soulDrain') {
      const r = z.r * s;
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU);
      ctx.fillStyle = `rgba(56,189,248,${0.12 + z.p * 0.25})`; ctx.fill();
      ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 3 * s; ctx.stroke();
    } else if (z.k === 'doomLeap') {
      const r = z.r * s;
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU);
      ctx.fillStyle = z.ac ? 'rgba(249,115,22,0.28)' : `rgba(249,115,22,${0.14 + z.p * 0.3})`; ctx.fill();
      ctx.strokeStyle = z.ac ? '#fb923c' : '#fde047'; ctx.lineWidth = 3.5 * s; ctx.stroke();
    } else if (z.k === 'aegisDome') {
      const r = z.r * s;
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU);
      ctx.fillStyle = 'rgba(251,191,36,0.16)'; ctx.fill();
      ctx.strokeStyle = '#fde047'; ctx.lineWidth = 4 * s; ctx.stroke();
    }
  }
  ctx.restore();
}

/** 绘制 6 名专属英雄与召唤物（骸骨守卫/裂隙噬魂兽/侦察机器人）纯矢量造型；返回 true 表示已绘制 */
export function drawBossUnitBody(rnd, u, p, R, t, st) {
  const ctx = rnd.ctx, s = rnd.cam.s;
  // 1. 侦察机器人
  if (u.dr !== undefined) {
    ctx.save();
    const isAct = st.bm && st.bm.ad === u.dr;
    ctx.beginPath(); ctx.arc(p.x, p.y, BOSS_EXT.droneVision * s, 0, TAU);
    ctx.strokeStyle = isAct ? 'rgba(255,42,75,0.28)' : 'rgba(255,42,75,0.10)'; ctx.lineWidth = 2 * s; ctx.stroke();
    ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, TAU);
    ctx.fillStyle = '#1e1b2e'; ctx.fill();
    ctx.strokeStyle = isAct ? '#fde047' : '#ff2a4b'; ctx.lineWidth = (isAct ? 3.5 : 2) * s; ctx.stroke();
    // 机械扫描眼
    ctx.beginPath(); ctx.arc(p.x + Math.cos(u.f) * R * 0.35, p.y + Math.sin(u.f) * R * 0.35, R * 0.38, 0, TAU);
    ctx.fillStyle = '#ff2a4b'; ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = `bold ${Math.max(9, 10 * s)}px system-ui`; ctx.textAlign = 'center';
    ctx.fillText('#' + (u.dr + 1), p.x, p.y - R - 5 * s);
    ctx.restore();
    return true;
  }
  // 2. 骸骨守卫 / 裂隙噬魂兽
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

  // 3. 6 名 Boss 模式专属英雄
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
    // Boss 巨型霸体光环
    ctx.save();
    ctx.beginPath(); ctx.arc(p.x, p.y, (u.r + 12 + Math.sin(t * 5) * 4) * s, 0, TAU);
    ctx.strokeStyle = 'rgba(255,42,75,0.55)'; ctx.lineWidth = 3 * s; ctx.stroke();
    ctx.restore();
  }
  if (u.sw) {
    // 铁壁力场拦截盾
    const cx = u.x + u.sw.ax * u.sw.dist, cy = u.y + u.sw.ay * u.sw.dist;
    const px = -u.sw.ay * u.sw.hw, py = u.sw.ax * u.sw.hw;
    const a = r.ws(cx - px, cy - py), b = r.ws(cx + px, cy + py);
    ctx.save(); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 8 * s; ctx.lineCap = 'round'; ctx.stroke();
    ctx.strokeStyle = '#e0f2fe'; ctx.lineWidth = 3 * s; ctx.stroke();
    ctx.restore();
  }
}

/** 清除者视角 580px 主视野外柔和径向战争迷雾压暗遮罩 */
export function drawBossVisionFog(r, state, meInfo) {
  const mySlot = typeof meInfo === 'object' ? meInfo.slot : meInfo;
  const me = state.u && state.u.find(u => u.s === mySlot && !u.dead);
  if (!me || me.tm !== 1) return;
  const ctx = r.ctx, s = r.cam.s, p = r.ws(me.x, me.y);
  const vr = BOSS_EXT.cleanerVision * s;
  ctx.save();
  const g = ctx.createRadialGradient(p.x, p.y, vr * 0.72, p.x, p.y, vr * 1.18);
  g.addColorStop(0, 'rgba(4,8,18,0)');
  g.addColorStop(0.75, 'rgba(4,8,18,0.38)');
  g.addColorStop(1, 'rgba(4,8,18,0.72)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, r.w, r.h);
  ctx.restore();
}

/** 左下/左上圆形 Boss 模式小地图（Boss 全图地形已知 vs 清除者 32x32 团队共享探索迷雾） */
function isExplored(bm, x, y) {
  if (!bm || !bm.fg) return true;
  const cx = Math.max(0, Math.min(31, Math.floor((x + 2200) / (4400 / 32))));
  const cy = Math.max(0, Math.min(31, Math.floor((y + 2200) / (4400 / 32))));
  const idx = cy * 32 + cx;
  const nib = parseInt(bm.fg[idx >> 2] || '0', 16);
  return !!(nib & (8 >> (idx & 3)));
}

export function drawBossMinimap(r, state, meInfo, t) {
  const bm = state.bm;
  if (!bm) return;
  const mySlot = typeof meInfo === 'object' ? meInfo.slot : meInfo;
  const ctx = r.ctx;
  const me = state.u && state.u.find(u => u.s === mySlot);
  const isBossView = me ? me.tm === 0 : (state.pl && state.pl[mySlot] && state.pl[mySlot].tm === 0);
  const mr = Math.min(78, Math.max(54, Math.min(r.w, r.h) * 0.11));
  const cx = mr + 14, cy = Math.min(r.h - mr - 14, 108 + mr);
  const sc = mr / 2200;
  const tx = wx => cx + wx * sc, ty = wy => cy + wy * sc;
  const vis = (wx, wy) => isBossView || isExplored(bm, wx, wy);

  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, mr + 3, 0, TAU);
  ctx.fillStyle = 'rgba(6,10,20,0.86)'; ctx.fill();
  ctx.strokeStyle = isBossView ? 'rgba(255,42,75,0.65)' : 'rgba(52,211,153,0.65)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, mr, 0, TAU); ctx.clip();

  // 清除者视角：绘制未探索区域的暗色战争迷雾底
  if (!isBossView && bm.fg) {
    ctx.fillStyle = 'rgba(2,6,16,0.92)';
    ctx.fillRect(cx - mr, cy - mr, mr * 2, mr * 2);
    const cellW = (4400 / 32) * sc;
    ctx.fillStyle = 'rgba(30,41,59,0.55)';
    for (let gy = 0; gy < 32; gy++) {
      for (let gx = 0; gx < 32; gx++) {
        const idx = gy * 32 + gx;
        const nib = parseInt(bm.fg[idx >> 2] || '0', 16);
        if (nib & (8 >> (idx & 3))) {
          ctx.fillRect(tx(-2200 + gx * (4400 / 32)), ty(-2200 + gy * (4400 / 32)), cellW + 0.6, cellW + 0.6);
        }
      }
    }
  }

  // 安全庇护所（仅对清除者显示内部）
  const scfg = BOSS_MODE.sanctuary;
  if (!isBossView) {
    ctx.beginPath(); ctx.arc(tx(scfg.x), ty(scfg.y), scfg.r * sc, 0, TAU);
    ctx.fillStyle = 'rgba(16,185,129,0.38)'; ctx.fill();
  }
  // 墙体（仅已探索区域显示）
  for (const wl of bm.wl || []) {
    if (wl.br || !vis(wl.x, wl.y)) continue;
    ctx.beginPath(); ctx.arc(tx(wl.x), ty(wl.y), Math.max(2, wl.r * sc), 0, TAU);
    ctx.fillStyle = wl.sl ? '#a855f7' : '#94a3b8'; ctx.fill();
  }
  // 9 座破译台
  for (const ci of bm.ci || []) {
    if (!vis(ci.x, ci.y)) continue;
    ctx.fillStyle = ci.dn ? '#34d399' : ci.lk ? '#475569' : '#38bdf8';
    ctx.fillRect(tx(ci.x) - 2, ty(ci.y) - 2, 4, 4);
  }
  // 4 座炮台
  for (const tu of bm.tu || []) {
    if (!vis(tu.x, tu.y)) continue;
    ctx.fillStyle = '#fb923c'; ctx.fillRect(tx(tu.x) - 2, ty(tu.y) - 2, 4, 4);
  }
  // 地图中心稳定核心（双方始终已知）
  ctx.beginPath(); ctx.arc(tx(0), ty(0), 5, 0, TAU);
  ctx.fillStyle = bm.core && bm.core.ul ? '#facc15' : '#38bdf8'; ctx.fill();
  // 单位点位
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
