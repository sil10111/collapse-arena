import { isBossMode, BOSS_EXT } from '../shared/config/bossMode.js';
// 纯几何矢量渲染（Canvas 2D，俯视视角，无任何贴图）
import { HEROES } from '../shared/config/heroes/index.js';
import { MAPS } from '../shared/config/maps.js';
import { LANE } from '../shared/config/lane.js';
import { JUNGLE } from '../shared/config/jungle.js';
import { CAMPS } from '../shared/engine/jungle.js';
import { drawZones, drawTele2, drawAim2, drawMarks2, drawHero2, drawDarts, drawDart, drawFx2 } from './fx2.js';
import { drawRiftGround, drawRiftBrush, drawRiftStructFx, drawRiftNeutrals, drawRiftMinimap } from './rift.js';
import { HERO3, drawZones3, drawTele3, drawAim3, drawHero3, drawProj3, drawFx3, drawAura3 } from './fx3.js';
import { HERO4, drawZones4, drawTele4, drawAim4, drawHero4, drawProj4, drawFx4, drawAura4 } from './fx4.js';
import { HERO5, drawZones5, drawTele5, drawAim5, drawHero5, drawProj5, drawFx5, drawAura5 } from './fx5.js';
import { updateClientFog, drawBossArena, drawZonesBoss, drawBossUnitBody, drawBossExtras, drawBossVisionFog, drawBossMinimap, drawBossGuidance, drawAimBoss, drawTeleBoss } from './fxBoss.js';

const MCODE = { 5: 'red', 6: 'wolf', 7: 'chick', 9: 'blue', 10: 'alpha', 11: 'raptorKing', 12: 'crab' };
const MNAME = { red: '烈焰巨像', blue: '秘法魔像', alpha: '影狼首领', raptorKing: '赤喙鸟王', crab: '河道灵蟹' };
const CAMP_COL = { red: '#ef4444', blue: '#3b82f6', wolves: '#a78bfa', raptors: '#f59e0b', crab: '#2dd4bf' };

const C = {
  bg: '#0a0f1c', floor: '#111a2c', floor2: '#0e1626', line: 'rgba(148,163,184,0.10)', wall: '#334155',
  ally: '#38bdf8', enemy: '#fb7185', gold: '#fbbf24', white: '#f8fafc', shred: '#ef4444', slow: '#60a5fa',
  zone: 'rgba(244,63,94,', pillar: '#1c2638', pillarRim: '#64748b', true: '#c084fc', exec: '#fb923c', zoneDmg: '#f87171',
};
const STATUS_ICON = {
  stun: ['晕', '#facc15'], knockup: ['飞', '#facc15'], knockback: ['退', '#facc15'], pull: ['拉', '#facc15'],
  silence: ['默', '#a78bfa'], root: ['定', '#a78bfa'], disarm: ['械', '#a78bfa'], slow: ['缓', '#60a5fa'],
  amp: ['破', '#ef4444'], frenzy: ['狂', '#f97316'], weakened: ['弱', '#a78bfa'], sprint: ['疾', '#2dd4bf'], dot: ['灼', '#f97316'], unstoppable: ['霸', '#fbbf24'], rune: ['锋', '#fb923c'],
  haste: ['疾', '#34d399'], dartMark: ['镖', '#a78bfa'], quakeMark: ['震', '#fcd34d'], tenacity: ['韧', '#94a3b8'], dmgReduce: null, cleanseGrace: ['净', '#e2e8f0'], untargetable: ['隐', '#e2e8f0'], dragon: ['龙', '#f97316'], redBuff: ['红', '#ef4444'], blueBuff: ['蓝', '#60a5fa'], preyMark: ['猎', '#f87171'], starDust: ['星', '#fde68a'],
};
const TAU = Math.PI * 2;

export class Renderer {
  constructor(canvas) {
    this.cv = canvas; this.ctx = canvas.getContext('2d');
    this.cam = { x: 0, y: 0, s: 1 }; this.shake = 0; this.trails = new Map(); this.fx = []; this.nums = [];
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }
  resize() {
    const dpr = Math.min(this.dprCap || 2, window.devicePixelRatio || 1);
    this.dpr = dpr;
    this.w = window.innerWidth; this.h = window.innerHeight;
    this.cv.width = Math.round(this.w * dpr); this.cv.height = Math.round(this.h * dpr);
    this.cv.style.width = this.w + 'px'; this.cv.style.height = this.h + 'px';
    this.baseScale = Math.min(this.h / 700, this.w / 1150);
  }
  ws(x, y) { return { x: (x - this.cam.x) * this.cam.s + this.w / 2, y: (y - this.cam.y) * this.cam.s + this.h / 2 }; }

  addFx(f) { f.t0 = performance.now(); this.fx.push(f); if (this.fx.length > 120) this.fx.shift(); }
  addNum(n) { n.t0 = performance.now(); this.nums.push(n); if (this.nums.length > 60) this.nums.shift(); }

  /** 大厅背景：缓慢旋转的空场地 */
  drawIdle(t) {
    const ctx = this.ctx;
    this.cam.s = this.baseScale * 0.85; this.cam.x = 0; this.cam.y = 0;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, this.w, this.h);
    ctx.save(); ctx.translate(this.w / 2, this.h / 2); ctx.rotate(t * 0.00004); ctx.translate(-this.w / 2, -this.h / 2);
    this.drawArena({ zr: 860 - (Math.sin(t * 0.0004) * 0.5 + 0.5) * 520, rt: 0, rune: null, rs: 'pending' }, t, true);
    ctx.restore();
  }

  draw(v) {
    const { state, me, t, aim, debug } = v;
    const ctx = this.ctx;
    const myU = state.u.find(u => u.id === me.unitId);
    const rift = state.mode === '5v5', lane = state.mode === '3v3' || rift, bossM = isBossMode(state.mode);
    if (bossM) updateClientFog(this, state);
    const cap = rift && this.w * this.h > 700000 ? 1.5 : 2;          // 5v5 大屏：限制像素密度保 60fps
    if (cap !== (this.dprCap || 2)) { this.dprCap = cap; this.resize(); }
    this.myTeamDraw = me.team;
    this.cam.s = bossM ? this.baseScale * (me.team === 0 ? 0.68 : 0.90) : (lane ? this.baseScale * 0.8 : this.baseScale);
    const camU = (bossM && me.team === 0 && state.bm && state.bm.rc) ? (state.u.find(u => u.dr === state.bm.ad && !u.dead) || myU) : myU;
    if (camU) {
      const k = lane ? 0.14 : 0.18;
      this.cam.x += (camU.x - this.cam.x) * k; this.cam.y += (camU.y - this.cam.y) * k;
      if (Math.hypot(camU.x - this.cam.x, camU.y - this.cam.y) > (lane || bossM ? 950 : 600)) { this.cam.x = camU.x; this.cam.y = camU.y; }
    }
    if (lane) {                           // 3v3：平滑跟随 + 限制在地图范围内
      const R = (rift ? MAPS.rift : MAPS.twinLanes).rect, vw = this.w / 2 / this.cam.s, vh = this.h / 2 / this.cam.s;
      this.cam.x = vw >= R.hw + 60 ? 0 : Math.max(-R.hw - 60 + vw, Math.min(R.hw + 60 - vw, this.cam.x));
      this.cam.y = vh >= R.hh + 60 ? 0 : Math.max(-R.hh - 60 + vh, Math.min(R.hh + 60 - vh, this.cam.y));
    }
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, this.w, this.h);
    if (this.shake > 0.3) {
      ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
      this.shake *= 0.82;
    } else this.shake = 0;
    if (bossM) drawBossArena(this, state, me, t / 1000);
    else if (rift) { drawRiftGround(this, state, t); this.drawStructures(state, me, t); drawRiftStructFx(this, state, me, t); }
    else if (lane) { this.drawLane(state, t); this.drawStructures(state, me, t); } else this.drawArena(state, t, false);
    drawZones(this, state, me, t);
    drawZones3(this, state, me, t);
    drawZones4(this, state, me, t);
    drawZones5(this, state, me, t);
    if (bossM) drawZonesBoss(this, state, me, t / 1000);
    for (const u of state.u) if (!u.dead) { this.drawTelegraph(u, me, t); this.drawAura(u, me, t); }
    if (!bossM && aim && myU && !myU.dead) this.drawAimPreview(myU, aim, state);
    for (const u of state.u) if (!u.dead && u.lt) this.drawLatch(u, state, me, t);
    for (const p of state.pr) this.drawProjectile(p, me, state, t);
    drawDarts(this, state, me, t);
    this.drawTrails(state, t);
    const mySlayers = bossM && me.team === 1 ? state.u.filter(u => u.tm === 1 && !u.dead && !u.gd && !u.rf && u.dr === undefined) : [];
    const sorted = state.u.filter(u => {
      if (u.dv || u.rh || ((lane || bossM) && u.dead) || (u.hd && u.tm !== me.team)) return false;
      if (bossM && me.team === 0 && u.safe) return false; // Boss 无法看到图外安全区内部清除者
      if (bossM && me.team === 1 && u.tm === 0 && !(state.bm && state.bm.sc)) {
        const seen = mySlayers.some(a => Math.hypot(a.x - u.x, a.y - u.y) <= BOSS_EXT.cleanerVision);
        if (!seen) return false;
      }
      return true;
    }).sort((a, b) => a.y - b.y);   // 草丛中的敌人不可见
    if (lane) { this.drawMinions(state, me, t); if (rift) drawRiftNeutrals(this, state, me, t); else this.drawNeutrals(state, me, t); }
    for (const u of sorted) { if (u.hd) ctx.globalAlpha = 0.5; this.drawUnit(u, me, t, state); ctx.globalAlpha = 1; }   // 草中友方半透明
    if (rift) drawRiftBrush(this, state, me, t);
    this.drawFx(t);
    drawFx2(this, t);
    drawFx3(this, t);
    drawFx4(this, t);
    drawFx5(this, t);
    for (const u of sorted) if (!u.dead) { this.drawOverhead(u, me, t, state); if (u.rc) this.drawRecall(u, t); }
    this.drawNums(t);
    if (bossM) { drawBossVisionFog(this, state, me); if (aim && myU && !myU.dead && !myU.rh) this.drawAimPreview(myU, aim, state); drawBossGuidance(this, state, me, t / 1000); drawBossMinimap(this, state, me, t / 1000); }
    else if (rift) drawRiftMinimap(this, state, me, t); else if (lane) this.drawMinimap(state, me, t);
    if (debug) this.drawDebug(state);
    if (myU) { const s = this.ws(myU.x, myU.y); this.heroScreen = s; }
  }

  drawArena(st, t, idle) {
    const ctx = this.ctx, map = MAPS.shatterRing, s = this.cam.s;
    const c = this.ws(0, 0), R = map.radius * s;
    // 外环暗边 + 地面
    ctx.beginPath(); ctx.arc(c.x, c.y, R + 14 * s, 0, TAU); ctx.fillStyle = '#070b15'; ctx.fill();
    const g = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, R);
    g.addColorStop(0, '#142036'); g.addColorStop(1, C.floor2);
    ctx.beginPath(); ctx.arc(c.x, c.y, R, 0, TAU); ctx.fillStyle = g; ctx.fill();
    // 地面刻线
    ctx.strokeStyle = C.line; ctx.lineWidth = 1;
    for (let i = 0; i < 12; i++) {
      const a = i * TAU / 12;
      ctx.beginPath(); ctx.moveTo(c.x + Math.cos(a) * 160 * s, c.y + Math.sin(a) * 160 * s); ctx.lineTo(c.x + Math.cos(a) * (R - 6), c.y + Math.sin(a) * (R - 6)); ctx.stroke();
    }
    ctx.setLineDash([6 * s, 10 * s]);
    for (const r of [140, 340, 600]) { ctx.beginPath(); ctx.arc(c.x, c.y, r * s, 0, TAU); ctx.stroke(); }
    ctx.setLineDash([]);
    // 中心符文座
    ctx.strokeStyle = 'rgba(251,191,36,0.18)'; ctx.lineWidth = 2;
    this.diamond(c.x, c.y, 34 * s); ctx.stroke();
    // 缩圈：圈外危险区
    const zr = Math.max(0, st.zr) * s;
    if (st.zr < map.radius - 0.5) {
      ctx.beginPath(); ctx.arc(c.x, c.y, R, 0, TAU); ctx.arc(c.x, c.y, zr, 0, TAU, true);
      ctx.fillStyle = C.zone + '0.16)'; ctx.fill();
      // 斜线纹理（纯线条）
      ctx.save(); ctx.clip();
      ctx.strokeStyle = C.zone + '0.10)'; ctx.lineWidth = 2;
      const step = 26, off = (t * 0.02) % step;
      for (let x = -this.h; x < this.w + this.h; x += step) { ctx.beginPath(); ctx.moveTo(x + off, 0); ctx.lineTo(x + off - this.h, this.h); ctx.stroke(); }
      ctx.restore();
    }
    ctx.beginPath(); ctx.arc(c.x, c.y, Math.min(zr, R), 0, TAU);
    ctx.strokeStyle = st.zr < map.radius - 0.5 ? C.zone + '0.9)' : 'rgba(148,163,184,0.25)';
    ctx.lineWidth = st.zr < map.radius - 0.5 ? 3 : 1.5;
    ctx.setLineDash(st.zr < map.radius - 0.5 ? [14, 8] : []); ctx.lineDashOffset = -t * 0.03; ctx.stroke(); ctx.setLineDash([]);
    // 下一阶段目标圈预告
    if (!idle) {
      const nxt = map.shrink.find(p => st.rt < p.to && p.r1 < p.r0);
      if (nxt && st.rt > nxt.from - 6) { ctx.beginPath(); ctx.arc(c.x, c.y, nxt.r1 * s, 0, TAU); ctx.strokeStyle = 'rgba(248,250,252,0.22)'; ctx.lineWidth = 1.5; ctx.setLineDash([4, 6]); ctx.stroke(); ctx.setLineDash([]); }
    }
    // 外墙
    ctx.beginPath(); ctx.arc(c.x, c.y, R, 0, TAU); ctx.strokeStyle = C.wall; ctx.lineWidth = 6 * Math.max(0.6, s); ctx.stroke();
    ctx.beginPath(); ctx.arc(c.x, c.y, R - 5 * s, 0, TAU); ctx.strokeStyle = 'rgba(148,163,184,0.18)'; ctx.lineWidth = 1; ctx.stroke();
    // 石柱
    for (const p of map.pillars) {
      const q = this.ws(p.x, p.y), r = p.r * s;
      ctx.beginPath(); ctx.arc(q.x + 4 * s, q.y + 6 * s, r, 0, TAU); ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fill();
      ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, TAU); ctx.fillStyle = C.pillar; ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = C.pillarRim; ctx.stroke();
      ctx.beginPath(); ctx.arc(q.x, q.y, r * 0.55, 0, TAU); ctx.strokeStyle = 'rgba(148,163,184,0.25)'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.beginPath(); ctx.arc(q.x, q.y, r * 0.18, 0, TAU); ctx.fillStyle = 'rgba(148,163,184,0.3)'; ctx.fill();
    }
    // 锋芒符文
    if (st.rune) {
      const q = this.ws(st.rune.x, st.rune.y);
      const pulse = 1 + Math.sin(t * 0.008) * 0.12;
      ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(t * 0.002);
      ctx.fillStyle = 'rgba(251,191,36,0.18)'; this.diamond(0, 0, 30 * s * pulse); ctx.fill();
      ctx.strokeStyle = C.gold; ctx.lineWidth = 2.5; this.diamond(0, 0, 20 * s * pulse); ctx.stroke();
      ctx.fillStyle = C.gold; this.diamond(0, 0, 8 * s); ctx.fill();
      ctx.restore();
    } else if (!idle && st.rs === 'pending' && st.rt > 13 && st.rt < 18) {
      ctx.fillStyle = 'rgba(251,191,36,0.7)'; ctx.font = `700 ${Math.round(13)}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('符文 ' + Math.ceil(18 - st.rt), c.x, c.y);
    }
  }

  // ---------------- 3v3 双线战场 ----------------
  drawLane(st, t) {
    const ctx = this.ctx, map = MAPS.twinLanes, s = this.cam.s, R = map.rect;
    const a = this.ws(-R.hw, -R.hh), b = this.ws(R.hw, R.hh);
    ctx.fillStyle = '#070b15'; ctx.fillRect(a.x - 14 * s, a.y - 14 * s, b.x - a.x + 28 * s, b.y - a.y + 28 * s);
    const g = ctx.createLinearGradient(a.x, 0, b.x, 0);
    g.addColorStop(0, '#10233a'); g.addColorStop(0.5, '#121b2d'); g.addColorStop(1, '#2a1424');
    ctx.fillStyle = g; ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
    // 野区（上下野区 + 河道 + 龙巢）
    const TW = map.twin, j0 = this.ws(-TW.baseWallX, -TW.jungleWallY), j1 = this.ws(TW.baseWallX, TW.jungleWallY);
    ctx.fillStyle = 'rgba(2,6,23,0.32)'; ctx.fillRect(j0.x, j0.y, j1.x - j0.x, j1.y - j0.y);
    const rv0 = this.ws(-TW.riverHalfW, -R.hh), rv1 = this.ws(TW.riverHalfW, R.hh);
    const rg = ctx.createLinearGradient(rv0.x, 0, rv1.x, 0); rg.addColorStop(0, 'rgba(14,116,144,0)'); rg.addColorStop(0.5, 'rgba(14,116,144,0.16)'); rg.addColorStop(1, 'rgba(14,116,144,0)');
    ctx.fillStyle = rg; ctx.fillRect(rv0.x, rv0.y, rv1.x - rv0.x, rv1.y - rv0.y);
    ctx.strokeStyle = 'rgba(103,232,249,0.10)'; ctx.lineWidth = 1.5;
    for (let i = 0; i < 4; i++) { const ox = (i - 1.5) * 110, off = (t * 0.03 + i * 80) % 160; ctx.setLineDash([40 * s, 120 * s]); ctx.lineDashOffset = -off * s; const q0 = this.ws(ox, -R.hh), q1 = this.ws(ox, R.hh); ctx.beginPath(); ctx.moveTo(q0.x, q0.y); ctx.lineTo(q1.x, q1.y); ctx.stroke(); }
    ctx.setLineDash([]);
    const nc = this.ws(0, 0); ctx.beginPath(); ctx.arc(nc.x, nc.y, TW.nestR * s, 0, TAU); ctx.fillStyle = 'rgba(67,20,7,0.22)'; ctx.fill();
    // 兵线道路
    for (const lane of ['top', 'bot']) {
      const path = LANE.paths[lane];
      ctx.beginPath();
      path.forEach((p, i) => { const q = this.ws(p.x, p.y); if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); });
      const q0 = this.ws(-LANE.paths[lane][0].x, LANE.paths[lane][0].y); ctx.lineTo(q0.x, q0.y);
      ctx.strokeStyle = 'rgba(148,163,184,0.09)'; ctx.lineWidth = 230 * s; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke();
      ctx.setLineDash([10 * s, 18 * s]); ctx.strokeStyle = 'rgba(148,163,184,0.16)'; ctx.lineWidth = 1.5; ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.lineCap = 'butt'; ctx.lineJoin = 'miter';
    // 中线
    const m0 = this.ws(0, -R.hh), m1 = this.ws(0, R.hh);
    ctx.strokeStyle = 'rgba(148,163,184,0.10)'; ctx.lineWidth = 1; ctx.setLineDash([6, 10]); ctx.beginPath(); ctx.moveTo(m0.x, m0.y); ctx.lineTo(m1.x, m1.y); ctx.stroke(); ctx.setLineDash([]);
    // 泉水
    for (const tm of [0, 1]) {
      const f = this.ws(LANE.fountain.x * (tm === 0 ? 1 : -1), 0), col = tm === this.myTeamDraw ? C.ally : C.enemy;
      ctx.beginPath(); ctx.arc(f.x, f.y, 380 * s, 0, TAU); ctx.fillStyle = hexA(col, 0.07); ctx.fill();
      ctx.strokeStyle = hexA(col, 0.35); ctx.lineWidth = 2; ctx.setLineDash([8, 8]); ctx.lineDashOffset = -t * 0.02; ctx.stroke(); ctx.setLineDash([]);
      ctx.beginPath(); ctx.arc(f.x, f.y, 70 * s, 0, TAU); ctx.fillStyle = hexA(col, 0.18 + 0.06 * Math.sin(t * 0.004)); ctx.fill();
      ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(t * 0.0008); ctx.strokeStyle = hexA(col, 0.7); ctx.lineWidth = 2; this.diamond(0, 0, 34 * s); ctx.stroke(); ctx.restore();
      ctx.fillStyle = hexA(col, 0.8); ctx.font = '700 11px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(tm === this.myTeamDraw ? '泉水 · 商店' : '敌方泉水', f.x, f.y + 100 * s);
    }
    // 外墙
    ctx.strokeStyle = C.wall; ctx.lineWidth = 6 * Math.max(0.6, s); ctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
    // 岩壁
    const vx0 = -40, vy0 = -40, vx1 = this.w + 40, vy1 = this.h + 40;
    // 批量绘制（4 次 draw call 代替每根岩柱 4 次），大地图 188 根岩柱保持 60fps
    const vis = [];
    for (const p of map.pillars) { const q = this.ws(p.x, p.y), r = p.r * s; if (q.x < vx0 - r || q.x > vx1 + r || q.y < vy0 - r || q.y > vy1 + r) continue; vis.push(q.x, q.y, r); }
    const batch = (dx, dy, k) => { ctx.beginPath(); for (let i = 0; i < vis.length; i += 3) { const x = vis[i] + dx, y = vis[i + 1] + dy, r = vis[i + 2] * k; ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, TAU); } };
    batch(3 * s, 5 * s, 1); ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fill();
    batch(0, 0, 1); ctx.fillStyle = C.pillar; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = C.pillarRim; ctx.stroke();
    batch(0, 0, 0.5); ctx.strokeStyle = 'rgba(148,163,184,0.2)'; ctx.lineWidth = 1; ctx.stroke();
  }
  drawStructures(st, me, t) {
    const ctx = this.ctx, s = this.cam.s;
    for (const n of st.n || []) {
      if (n[1] < 3 || n[1] > 4) continue;
      const [id, k, tm, x, y, hp, mhp, tg, atk, inv] = n;
      const p = this.ws(x, y), col = tm === me.team ? C.ally : C.enemy, crystal = k === 4;
      const r = (crystal ? 60 : 42) * s;
      if (p.x < -200 || p.x > this.w + 200 || p.y < -200 || p.y > this.h + 200) continue;
      // 射程圈（敌方塔更醒目）
      const range = (crystal ? LANE.crystalStats.range : LANE.tower.range) * s;
      ctx.beginPath(); ctx.arc(p.x, p.y, range, 0, TAU); ctx.strokeStyle = hexA(col, tm === me.team ? 0.08 : 0.22); ctx.lineWidth = 1.5; ctx.setLineDash([5, 9]); ctx.stroke(); ctx.setLineDash([]);
      ctx.beginPath(); ctx.arc(p.x + 4 * s, p.y + 7 * s, r, 0, TAU); ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.fill();
      if (crystal) {
        ctx.save(); ctx.translate(p.x, p.y);
        ctx.fillStyle = hexA(col, 0.22); this.diamond(0, 0, r * 1.25); ctx.fill();
        ctx.rotate(t * 0.0006); ctx.strokeStyle = col; ctx.lineWidth = 3; this.diamond(0, 0, r); ctx.stroke();
        ctx.fillStyle = hexA(col, 0.75); this.diamond(0, 0, r * 0.45); ctx.fill(); ctx.restore();
      } else {
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.fillStyle = '#1e293b'; ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(p.x, p.y - r * 1.6); ctx.lineTo(p.x + r * 0.55, p.y - r * 0.2); ctx.lineTo(p.x - r * 0.55, p.y - r * 0.2); ctx.closePath(); ctx.fillStyle = hexA(col, 0.85); ctx.fill();
        ctx.beginPath(); ctx.arc(p.x, p.y - r * 1.6, 6 * s + (atk >= 0 ? 4 * atk * s : 0), 0, TAU); ctx.fillStyle = atk >= 0 ? '#fde68a' : hexA(col, 0.9); ctx.fill();
      }
      if (inv) { ctx.beginPath(); ctx.arc(p.x, p.y, r + 8 * s, 0, TAU); ctx.strokeStyle = 'rgba(226,232,240,0.45)'; ctx.lineWidth = 2; ctx.setLineDash([3, 5]); ctx.stroke(); ctx.setLineDash([]); }
      // 攻击前摇：瞄准线
      if (atk >= 0 && tg) {
        const tu = st.u.find(u => u.id === tg) || null, tn = tu ? null : (st.n || []).find(o => o[0] === tg);
        const tx = tu ? tu.x : tn ? tn[3] : null, ty = tu ? tu.y : tn ? tn[4] : null;
        if (tx !== null) {
          const q = this.ws(tx, ty), hero = !!tu;
          ctx.strokeStyle = hexA(hero ? '#f87171' : '#fde68a', 0.25 + 0.6 * atk); ctx.lineWidth = hero ? 2 + 3 * atk : 1.5;
          ctx.beginPath(); ctx.moveTo(p.x, p.y - r * 1.6); ctx.lineTo(q.x, q.y); ctx.stroke();
        }
      }
      this.npcBar(p.x, p.y - r * (crystal ? 1.5 : 2.0) - 8, crystal ? 74 : 58, 6, hp / mhp, col);
    }
  }
  npcBar(cx, y, w, h, f, col) {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(2,6,23,0.8)'; ctx.fillRect(cx - w / 2 - 1, y - 1, w + 2, h + 2);
    ctx.fillStyle = col; ctx.fillRect(cx - w / 2, y, w * Math.max(0, Math.min(1, f)), h);
  }
  drawMinions(st, me, t) {
    const ctx = this.ctx, s = this.cam.s;
    for (const n of st.n || []) {
      if (n[1] >= 3) continue;
      const [id, k, tm, x, y, hp, mhp, tg, atk] = n;
      const p = this.ws(x, y);
      if (p.x < -40 || p.x > this.w + 40 || p.y < -40 || p.y > this.h + 40) continue;
      const col = tm === me.team ? C.ally : C.enemy, r = [18, 16, 24][k] * s;
      const ang = tm === 0 ? 0 : Math.PI;
      ctx.save(); ctx.translate(p.x, p.y);
      ctx.fillStyle = hexA(col, 0.85); ctx.strokeStyle = 'rgba(2,6,23,0.9)'; ctx.lineWidth = 1.5;
      if (k === 0) { ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill(); ctx.stroke(); }
      else if (k === 1) { ctx.rotate(ang); ctx.beginPath(); ctx.moveTo(r * 1.2, 0); ctx.lineTo(-r * 0.8, r * 0.9); ctx.lineTo(-r * 0.8, -r * 0.9); ctx.closePath(); ctx.fill(); ctx.stroke(); }
      else { ctx.fillRect(-r, -r * 0.8, r * 2, r * 1.6); ctx.strokeRect(-r, -r * 0.8, r * 2, r * 1.6); ctx.fillStyle = 'rgba(2,6,23,0.6)'; ctx.fillRect(-r * 0.3, -r * 0.3, r * 1.4, r * 0.6); }
      ctx.restore();
      if (atk >= 0 && tg && k > 0) {     // 远程/攻城：弹道示意
        const tu = st.u.find(u => u.id === tg), tn = tu ? null : (st.n || []).find(o => o[0] === tg);
        if (tu || tn) { const q = this.ws(tu ? tu.x : tn[3], tu ? tu.y : tn[4]); const f = Math.min(1, atk); ctx.beginPath(); ctx.arc(p.x + (q.x - p.x) * f, p.y + (q.y - p.y) * f, (k === 2 ? 5 : 3) * Math.max(0.7, s), 0, TAU); ctx.fillStyle = k === 2 ? '#fb923c' : hexA(col, 0.95); ctx.fill(); }
      }
      if (hp < mhp) this.npcBar(p.x, p.y - r - 7, k === 2 ? 34 : 24, 3, hp / mhp, col);
    }
  }

  /** 野区：营地刷新倒计时、龙坑、野怪 / 龙王、龙王技能预警 */
  drawNeutrals(st, me, t) {
    const ctx = this.ctx, s = this.cam.s, jg = st.jg, NC = '#fbbf24';
    const vis = (p, m) => p.x > -m && p.x < this.w + m && p.y > -m && p.y < this.h + m;
    if (jg) {
      CAMPS.forEach((c, i) => {
        const p = this.ws(c.x, c.y); if (!vis(p, 80)) return;
        const cc = CAMP_COL[c.id] || NC, big = c.id === 'red' || c.id === 'blue';
        if (c.id !== 'crab' || jg.c[i] > 0) { ctx.beginPath(); ctx.arc(p.x, p.y, (big ? 82 : 70) * s, 0, TAU); ctx.strokeStyle = hexA(cc, 0.3); ctx.lineWidth = 2; ctx.setLineDash([4, 6]); ctx.stroke(); ctx.setLineDash([]); }
        if (big) { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(t * 0.0004 * (c.id === 'red' ? 1 : -1)); ctx.strokeStyle = hexA(cc, 0.18); ctx.lineWidth = 2; ctx.beginPath(); for (let k = 0; k < (c.id === 'red' ? 3 : 6); k++) { const n = c.id === 'red' ? 3 : 6, a = k * TAU / n; ctx.lineTo(Math.cos(a) * 60 * s, Math.sin(a) * 60 * s); } ctx.closePath(); ctx.stroke(); ctx.restore(); }
        ctx.font = '700 ' + Math.round(Math.max(9, 11 * s)) + 'px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        if (c.id !== 'crab') { ctx.fillStyle = hexA(cc, 0.55); ctx.fillText(c.name, p.x, p.y + (big ? 98 : 86) * s); }
        if (jg.c[i] > 0) { ctx.font = '700 ' + Math.round(Math.max(11, 15 * s)) + 'px system-ui'; ctx.fillStyle = jg.c[i] <= 10 ? hexA(cc, 0.95) : 'rgba(253,230,138,0.75)'; ctx.fillText(jg.c[i] + 's', p.x, p.y); }
      });
      const D = JUNGLE.dragon, p = this.ws(D.x, D.y);
      if (vis(p, 260)) {
        ctx.beginPath(); ctx.arc(p.x, p.y, 200 * s, 0, TAU); ctx.fillStyle = 'rgba(124,45,18,0.16)'; ctx.fill();
        ctx.strokeStyle = 'rgba(249,115,22,0.4)'; ctx.lineWidth = 3; ctx.stroke();
        for (let k = 0; k < 6; k++) { const a = k / 6 * TAU + 0.3; ctx.beginPath(); ctx.moveTo(p.x + Math.cos(a) * 150 * s, p.y + Math.sin(a) * 150 * s); ctx.lineTo(p.x + Math.cos(a) * 196 * s, p.y + Math.sin(a) * 196 * s); ctx.strokeStyle = 'rgba(249,115,22,0.3)'; ctx.lineWidth = 2; ctx.stroke(); }
        if (jg.d > 0) { ctx.font = '800 ' + Math.round(Math.max(12, 18 * s)) + 'px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = jg.d <= JUNGLE.dragon.warnBefore ? '#fb923c' : 'rgba(253,186,116,0.7)'; ctx.fillText('龙王 ' + Math.floor(jg.d / 60) + ':' + String(jg.d % 60).padStart(2, '0'), p.x, p.y); }
      }
      // 龙王技能预警：龙息（定点圆）/ 龙吼（自身大圆）
      for (const [x, y, r, f, roar] of jg.k || []) {
        const q = this.ws(x, y), R = r * s;
        ctx.beginPath(); ctx.arc(q.x, q.y, R, 0, TAU); ctx.fillStyle = roar ? 'rgba(239,68,68,0.14)' : 'rgba(249,115,22,0.16)'; ctx.fill();
        ctx.strokeStyle = roar ? '#ef4444' : '#f97316'; ctx.lineWidth = 3; ctx.setLineDash([8, 6]); ctx.stroke(); ctx.setLineDash([]);
        ctx.beginPath(); ctx.arc(q.x, q.y, R * Math.min(1, f), 0, TAU); ctx.fillStyle = roar ? 'rgba(239,68,68,0.28)' : 'rgba(249,115,22,0.3)'; ctx.fill();
      }
    }
    for (const n of st.n || []) {
      if (n[1] < 5) continue;
      const [id, k, tm, x, y, hp, mhp, tg, atk] = n, p = this.ws(x, y);
      if (!vis(p, 160)) continue;
      ctx.save(); ctx.translate(p.x, p.y);
      if (k === 8) {               // 龙王：多层几何体 + 双翼
        const R = JUNGLE.dragon.r * s, fl = Math.sin(t * 0.004) * 0.15;
        ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(5 * s, 9 * s, R * 1.3, R * 0.9, 0, 0, TAU); ctx.fill();
        for (const sd of [-1, 1]) { ctx.beginPath(); ctx.moveTo(sd * R * 0.4, -R * 0.2); ctx.lineTo(sd * R * (2.0 + fl), -R * (0.9 + fl)); ctx.lineTo(sd * R * 1.7, R * 0.1); ctx.lineTo(sd * R * 1.2, -R * 0.1); ctx.lineTo(sd * R * 0.9, R * 0.5); ctx.closePath(); ctx.fillStyle = 'rgba(194,65,12,0.85)'; ctx.fill(); ctx.strokeStyle = '#fdba74'; ctx.lineWidth = 2; ctx.stroke(); }
        ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU - Math.PI / 2; ctx.lineTo(Math.cos(a) * R, Math.sin(a) * R); } ctx.closePath(); ctx.fillStyle = '#7c2d12'; ctx.fill(); ctx.strokeStyle = '#f97316'; ctx.lineWidth = 3; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, -R * 1.25); ctx.lineTo(R * 0.42, -R * 0.35); ctx.lineTo(-R * 0.42, -R * 0.35); ctx.closePath(); ctx.fillStyle = '#ea580c'; ctx.fill();
        for (const sd of [-1, 1]) { ctx.beginPath(); ctx.arc(sd * R * 0.2, -R * 0.75, R * 0.08, 0, TAU); ctx.fillStyle = '#fde047'; ctx.fill(); }
        ctx.beginPath(); ctx.arc(0, R * 0.15, R * 0.35, 0, TAU); ctx.fillStyle = 'rgba(253,186,116,' + (0.35 + 0.25 * Math.sin(t * 0.006)) + ')'; ctx.fill();
        ctx.restore();
        this.npcBar(p.x, p.y - R * 1.6 - 10, 120, 8, hp / mhp, '#f97316');
        ctx.font = '800 ' + Math.round(Math.max(12, 14 * s)) + 'px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.fillStyle = '#fed7aa'; ctx.fillText('龙王', p.x, p.y - R * 1.6 - 13);
        continue;
      }
      const type = MCODE[k] || 'wolf', R = ((JUNGLE.monsters[type] && JUNGLE.monsters[type].r) || 22) * s;
      this.drawMonster(type, R, t, id);
      ctx.restore();
      if (atk >= 0 && tg) { const tu = st.u.find(u => u.id === tg); if (tu) { const q = this.ws(tu.x, tu.y); ctx.strokeStyle = 'rgba(251,191,36,' + (0.2 + 0.5 * atk) + ')'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke(); } }
      const bigM = type === 'red' || type === 'blue' || type === 'crab';
      this.npcBar(p.x, p.y - R - 9, bigM ? 58 : type === 'alpha' || type === 'raptorKing' ? 44 : 30, bigM ? 5 : 4, hp / mhp, type === 'red' ? '#f87171' : type === 'blue' ? '#60a5fa' : type === 'crab' ? '#5eead4' : NC);
      if (MNAME[type] && s > 0.55) { ctx.font = '700 ' + Math.round(Math.max(10, 11 * s)) + 'px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.fillStyle = 'rgba(226,232,240,0.75)'; ctx.fillText(MNAME[type], p.x, p.y - R - 12); }
    }
  }
  /** 野怪造型：巨像 / 魔像 / 影狼 / 赤喙鸟 / 灵蟹（局部坐标，已 translate 到单位中心） */
  drawMonster(type, R, t, id) {
    const ctx = this.ctx, s = this.cam.s;
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(3 * s, 6 * s, R * 1.05, R * 0.8, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(2,6,23,0.9)'; ctx.lineWidth = 2;
    if (type === 'red' || type === 'blue') {
      const red = type === 'red', c1 = red ? '#7f1d1d' : '#1e3a8a', c2 = red ? '#f87171' : '#93c5fd', c3 = red ? '#fb923c' : '#e0f2fe';
      const g = ctx.createRadialGradient(0, 0, R * 0.3, 0, 0, R * 1.7); g.addColorStop(0, hexA(c2, 0.35)); g.addColorStop(1, hexA(c2, 0)); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, R * 1.7, 0, TAU); ctx.fill();
      ctx.beginPath(); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU + Math.PI / 8, rr = R * (i % 2 ? 0.86 : 1); ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } ctx.closePath(); ctx.fillStyle = c1; ctx.fill(); ctx.strokeStyle = c2; ctx.lineWidth = 3; ctx.stroke();
      for (const sd of [-1, 1]) { ctx.beginPath(); ctx.arc(sd * R * 0.95, -R * 0.1, R * 0.32, 0, TAU); ctx.fillStyle = c1; ctx.fill(); ctx.strokeStyle = c2; ctx.lineWidth = 2; ctx.stroke(); }
      ctx.save(); ctx.rotate(t * 0.0015 * (red ? 1 : -1)); ctx.beginPath();
      const n = red ? 3 : 6; for (let i = 0; i < n; i++) { const a = i * TAU / n; ctx.lineTo(Math.cos(a) * R * 0.5, Math.sin(a) * R * 0.5); } ctx.closePath(); ctx.fillStyle = hexA(c3, 0.6 + 0.3 * Math.sin(t * 0.006)); ctx.fill(); ctx.restore();
      ctx.beginPath(); ctx.arc(0, 0, R * 0.16, 0, TAU); ctx.fillStyle = '#fff7ed'; ctx.fill();
    } else if (type === 'wolf' || type === 'alpha') {
      const al = type === 'alpha';
      ctx.beginPath(); ctx.moveTo(R * 1.2, 0); ctx.lineTo(R * 0.1, -R * 0.75); ctx.lineTo(-R * 0.2, -R * 1.05); ctx.lineTo(-R * 0.35, -R * 0.55); ctx.lineTo(-R, -R * 0.3); ctx.lineTo(-R * 0.7, 0); ctx.lineTo(-R, R * 0.3); ctx.lineTo(-R * 0.35, R * 0.55); ctx.lineTo(-R * 0.2, R * 1.05); ctx.lineTo(R * 0.1, R * 0.75); ctx.closePath();
      ctx.fillStyle = al ? '#312e81' : '#4338ca'; ctx.fill(); ctx.strokeStyle = al ? '#c4b5fd' : 'rgba(2,6,23,0.9)'; ctx.lineWidth = al ? 2.5 : 2; ctx.stroke();
      for (const sd of [-1, 1]) { ctx.beginPath(); ctx.arc(R * 0.5, sd * R * 0.2, R * 0.1, 0, TAU); ctx.fillStyle = al ? '#f472b6' : '#fde047'; ctx.fill(); }
      if (al) { ctx.beginPath(); ctx.moveTo(-R * 0.2, -R * 0.4); ctx.lineTo(R * 0.2, 0); ctx.lineTo(-R * 0.2, R * 0.4); ctx.strokeStyle = 'rgba(196,181,253,0.8)'; ctx.lineWidth = 2; ctx.stroke(); }
    } else if (type === 'chick' || type === 'raptorKing') {
      const kg = type === 'raptorKing', fl = Math.sin(t * 0.012 + id) * 0.2;
      for (const sd of [-1, 1]) { ctx.beginPath(); ctx.moveTo(0, sd * R * 0.2); ctx.lineTo(-R * 0.5, sd * R * (1.2 + fl)); ctx.lineTo(-R * 0.9, sd * R * 0.4); ctx.closePath(); ctx.fillStyle = kg ? '#b45309' : '#d97706'; ctx.fill(); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(R * 1.1, 0); ctx.lineTo(-R * 0.2, R * 0.55); ctx.lineTo(-R * 0.8, 0); ctx.lineTo(-R * 0.2, -R * 0.55); ctx.closePath(); ctx.fillStyle = kg ? '#dc2626' : '#f87171'; ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(R * 1.1, 0); ctx.lineTo(R * 1.5, -R * 0.12); ctx.lineTo(R * 1.5, R * 0.12); ctx.closePath(); ctx.fillStyle = '#fbbf24'; ctx.fill();
      if (kg) { ctx.beginPath(); ctx.moveTo(R * 0.2, -R * 0.3); ctx.lineTo(R * 0.35, -R * 0.75); ctx.lineTo(R * 0.5, -R * 0.3); ctx.lineTo(R * 0.65, -R * 0.65); ctx.lineTo(R * 0.7, -R * 0.2); ctx.fillStyle = '#fde047'; ctx.fill(); }
    } else {   // 河道灵蟹
      const w = Math.sin(t * 0.01 + id) * 0.25;
      ctx.strokeStyle = '#5eead4'; ctx.lineWidth = 2.2;
      for (const sd of [-1, 1]) for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(sd * R * 0.5, (i - 1) * R * 0.35); ctx.lineTo(sd * R * (1.05 + (i % 2 ? w : -w) * 0.2), (i - 1) * R * 0.55 + R * 0.2); ctx.stroke(); }
      for (const sd of [-1, 1]) { ctx.beginPath(); ctx.arc(sd * R * 0.75, -R * 0.75, R * 0.28, sd > 0 ? Math.PI * 0.9 : -0.2, sd > 0 ? Math.PI * 2.2 : Math.PI * 1.1); ctx.fillStyle = '#0d9488'; ctx.fill(); ctx.stroke(); }
      ctx.beginPath(); ctx.ellipse(0, 0, R * 0.8, R * 0.6, 0, 0, TAU); ctx.fillStyle = '#115e59'; ctx.fill(); ctx.strokeStyle = '#99f6e4'; ctx.lineWidth = 2.5; ctx.stroke();
      ctx.beginPath(); ctx.ellipse(0, 0, R * 0.45, R * 0.3, 0, 0, TAU); ctx.fillStyle = 'rgba(153,246,228,' + (0.35 + 0.2 * Math.sin(t * 0.005)) + ')'; ctx.fill();
      for (const sd of [-1, 1]) { ctx.beginPath(); ctx.arc(sd * R * 0.22, -R * 0.62, R * 0.09, 0, TAU); ctx.fillStyle = '#f0fdfa'; ctx.fill(); }
    }
  }
  drawRecall(u, t) {
    const ctx = this.ctx, s = this.cam.s, p = this.ws(u.x, u.y);
    ctx.beginPath(); ctx.arc(p.x, p.y, (u.r + 16) * s, -Math.PI / 2, -Math.PI / 2 + TAU * u.rc); ctx.strokeStyle = '#93c5fd'; ctx.lineWidth = 3; ctx.stroke();
    ctx.beginPath(); ctx.arc(p.x, p.y, (u.r + 16) * s * (1 - (t * 0.001 % 1) * 0.4), 0, TAU); ctx.strokeStyle = 'rgba(147,197,253,0.35)'; ctx.lineWidth = 1.5; ctx.stroke();
  }
  /** 小地图：右上角，不遮挡主要视野 */
  drawMinimap(st, me, t) {
    const ctx = this.ctx, R = MAPS.twinLanes.rect;
    const W = Math.round(Math.min(170, Math.max(120, this.w * 0.17))), H = Math.round(W * R.hh / R.hw);
    const x0 = this.w - W - 10, y0 = 46;
    const mx = x => x0 + (x + R.hw) / (2 * R.hw) * W, my = y => y0 + (y + R.hh) / (2 * R.hh) * H;
    ctx.fillStyle = 'rgba(2,6,23,0.72)'; ctx.fillRect(x0 - 2, y0 - 2, W + 4, H + 4);
    ctx.strokeStyle = 'rgba(148,163,184,0.45)'; ctx.lineWidth = 1; ctx.strokeRect(x0 - 2, y0 - 2, W + 4, H + 4);
    ctx.strokeStyle = 'rgba(148,163,184,0.25)'; ctx.lineWidth = 3;
    for (const lane of ['top', 'bot']) { ctx.beginPath(); LANE.paths[lane].forEach((p, i) => (i ? ctx.lineTo(mx(p.x), my(p.y)) : ctx.moveTo(mx(p.x), my(p.y)))); ctx.stroke(); }
    // 视野框
    const vw = this.w / 2 / this.cam.s, vh = this.h / 2 / this.cam.s;
    ctx.strokeStyle = 'rgba(248,250,252,0.5)'; ctx.lineWidth = 1; ctx.strokeRect(mx(this.cam.x - vw), my(this.cam.y - vh), vw / R.hw * W, vh / R.hh * H);
    for (const n of st.n || []) {
      const col = n[2] === 2 ? '#fbbf24' : n[2] === me.team ? C.ally : C.enemy;
      ctx.fillStyle = col;
      if (n[1] === 8) { ctx.beginPath(); ctx.arc(mx(n[3]), my(n[4]), 5, 0, TAU); ctx.fillStyle = '#f97316'; ctx.fill(); ctx.strokeStyle = '#fed7aa'; ctx.lineWidth = 1.5; ctx.stroke(); }
      else if (n[1] === 12) { ctx.beginPath(); ctx.arc(mx(n[3]), my(n[4]), 2.5, 0, TAU); ctx.fillStyle = '#5eead4'; ctx.fill(); }
      else if (n[1] >= 5) continue;
      else if (n[1] >= 3) { const z = n[1] === 4 ? 4 : 3; ctx.fillRect(mx(n[3]) - z, my(n[4]) - z, z * 2, z * 2); }
      else ctx.fillRect(mx(n[3]) - 1, my(n[4]) - 1, 2, 2);
    }
    if (st.jg) CAMPS.forEach((c, i) => {
      if (c.id === 'crab') return;
      const cx = mx(c.x), cy = my(c.y), cc = CAMP_COL[c.id] || '#fbbf24', big = c.id === 'red' || c.id === 'blue', rr = big ? 3.6 : 2.6, alive = !(st.jg.c[i] > 0);
      ctx.beginPath(); if (big) ctx.arc(cx, cy, rr, 0, TAU); else { ctx.moveTo(cx, cy - rr); ctx.lineTo(cx + rr, cy); ctx.lineTo(cx, cy + rr); ctx.lineTo(cx - rr, cy); ctx.closePath(); }
      if (alive) { ctx.fillStyle = cc; ctx.fill(); }
      else { ctx.strokeStyle = st.jg.c[i] <= 10 && Math.floor(t / 300) % 2 ? cc : 'rgba(148,163,184,0.6)'; ctx.lineWidth = 1; ctx.stroke(); }
    });
    if (st.jg && st.jg.d > 0) { ctx.beginPath(); ctx.arc(mx(0), my(0), 4, 0, TAU); ctx.strokeStyle = 'rgba(249,115,22,0.7)'; ctx.lineWidth = 1.5; ctx.stroke(); }
    for (const u of st.u) {
      if (u.dead) continue;
      ctx.beginPath(); ctx.arc(mx(u.x), my(u.y), u.id === me.unitId ? 4 : 3, 0, TAU);
      ctx.fillStyle = u.tm === me.team ? C.ally : C.enemy; ctx.fill();
      if (u.id === me.unitId) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke(); }
    }
  }

  diamond(x, y, r) { const ctx = this.ctx; ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y); ctx.closePath(); }
  col(u, me) { return u.tm === me.team ? C.ally : C.enemy; }

  /** 地面引导：前摇进度、技能范围 */
  drawTelegraph(u, me, t) {
    const c = u.c; if (!c) return;
    if (drawTele2(this, u, me, t)) return;
    if (drawTele3(this, u, me, t)) return;
    if (drawTele4(this, u, me, t)) return;
    if (drawTele5(this, u, me, t)) return;
    if (drawTeleBoss(this, u, me, t)) return;
    const ctx = this.ctx, s = this.cam.s, p = this.ws(u.x, u.y), col = this.col(u, me);
    const hero = HEROES[u.h];
    const ang = Math.atan2(c.ay, c.ax);
    if (c.k === 'holyBeam' && c.p === 'windup') {   // 神圣射手：天穹裁决预警线（随蓄力变亮、收窄）
      const sk = hero.skills[2], k = Math.min(1, c.t / sk.windup), L = beamLen(u.x, u.y, c.ax, c.ay, sk.length) * s, W = sk.width * s;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(ang);
      ctx.fillStyle = `rgba(253,230,138,${0.07 + 0.13 * k})`; ctx.fillRect(0, -W / 2, L, W);
      ctx.strokeStyle = `rgba(253,230,138,${0.35 + 0.5 * k})`; ctx.lineWidth = 1.5; ctx.setLineDash([10, 8]); ctx.lineDashOffset = -t * 0.06;
      ctx.beginPath(); ctx.moveTo(0, -W / 2); ctx.lineTo(L, -W / 2); ctx.moveTo(0, W / 2); ctx.lineTo(L, W / 2); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = `rgba(255,251,235,${0.4 + 0.6 * k})`; ctx.fillRect(0, -1.5 * (1 + k), L * k, 3 * (1 + k));
      ctx.beginPath(); ctx.arc(0, 0, (8 + 10 * k) * s, 0, TAU); ctx.fillStyle = `rgba(254,243,199,${0.3 + 0.5 * k})`; ctx.fill();
      ctx.restore();
    } else if (c.k === 'leap' && c.p === 'windup') {
      this.lineRect(p, ang, hero.skills[1].dist * s, 30 * s, '#5eead4', 1);
    } else if (c.k === 'chargeBlast') {          // 吞天：蓄力扩散预警环
      const sk = hero.skills[0], k = Math.min(1, c.t / sk.chargeTime), R = (sk.radius[0] + (sk.radius[1] - sk.radius[0]) * k) * s;
      const g = ctx.createRadialGradient(p.x, p.y, R * 0.3, p.x, p.y, R);
      g.addColorStop(0, 'rgba(245,158,11,0)'); g.addColorStop(1, `rgba(245,158,11,${0.08 + 0.14 * k})`);
      ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, TAU); ctx.fillStyle = g; ctx.fill();
      ctx.setLineDash([10 * s, 7 * s]); ctx.lineDashOffset = -t * 0.04;
      ctx.strokeStyle = k >= 1 ? `rgba(253,230,138,${0.7 + 0.3 * Math.sin(t * 0.03)})` : 'rgba(245,158,11,0.85)'; ctx.lineWidth = k >= 1 ? 4 : 2.5; ctx.stroke(); ctx.setLineDash([]);
      ctx.beginPath(); ctx.arc(p.x, p.y, sk.radius[1] * s, 0, TAU); ctx.strokeStyle = 'rgba(245,158,11,0.18)'; ctx.lineWidth = 1; ctx.stroke();
      const pr = (t % 500) / 500; ctx.beginPath(); ctx.arc(p.x, p.y, R * (1 - pr * 0.7), 0, TAU); ctx.strokeStyle = `rgba(192,132,252,${0.5 * pr})`; ctx.lineWidth = 2; ctx.stroke();
      ctx.beginPath(); ctx.arc(p.x, p.y, (u.r + 10) * s, -Math.PI / 2, -Math.PI / 2 + TAU * k); ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 4; ctx.stroke();
    } else if (c.k === 'tongue' && c.p === 'windup') {
      const sk = hero.skills[1];
      this.lineRect(p, ang, sk.range * s, sk.width * s, '#f472b6', Math.min(1, c.t / sk.windup));
    } else if (c.k === 'flameBreath') {
      this.drawFlame(u, c, p, ang, t);
    } else if (c.k === 'dashStrike' && c.p === 'windup') {
      const sk = hero.skills.find(x => x.slot === c.s);
      this.lineRect(p, ang, sk.dist * s, sk.width * s, col, Math.min(1, c.t / sk.windup));
    } else if (c.k === 'piercingWave' && c.p === 'windup') {
      const sk = hero.skills.find(x => x.slot === c.s);
      this.lineRect(p, ang, sk.range * s, sk.width * s, col, Math.min(1, c.t / sk.windup));
      // 蓄力光点
      const k = Math.min(1, c.t / sk.windup);
      ctx.beginPath(); ctx.arc(p.x + Math.cos(ang) * (u.r + 10) * s, p.y + Math.sin(ang) * (u.r + 10) * s, (4 + 8 * k) * s, 0, TAU);
      ctx.fillStyle = 'rgba(248,250,252,' + (0.4 + 0.5 * k) + ')'; ctx.fill();
    } else if (c.k === 'basic' && c.p === 'windup') {
      const b = hero.basic;
      this.cone(p, ang, b.range * s, b.coneDeg, col, 0.12, 0.5);
    } else if (c.k === 'counterStance') {
      const sk = hero.skills.find(x => x.slot === 's2');
      const k = 1 - Math.min(1, c.t / sk.stance);
      this.cone(p, u.f, sk.counterRadius * s, sk.counterConeDeg, C.gold, 0.10 + 0.06 * Math.sin(t * 0.03), 0.55);
      ctx.beginPath(); ctx.arc(p.x, p.y, (u.r + 14) * s, -Math.PI / 2, -Math.PI / 2 + TAU * k);
      ctx.strokeStyle = C.gold; ctx.lineWidth = 3; ctx.stroke();
    }
  }
  /** 炼狱吐息：多层几何火焰扇形（宽焰更大更炽烈） */
  drawFlame(u, c, p, ang, t) {
    const ctx = this.ctx, s = this.cam.s, sk = HEROES.tuntian.skills[2];
    const wide = !!c.wd, R = (wide ? sk.wide.range : sk.range) * s, deg = wide ? sk.wide.coneDeg : sk.coneDeg;
    const grow = Math.min(1, c.t / 0.18), fade = Math.min(1, (sk.dur - c.t) / 0.2);
    const RR = R * grow, h = deg * Math.PI / 360;
    const layers = wide ? [[1, '#7c2d12', 0.30], [0.86, '#ea580c', 0.38], [0.66, '#f97316', 0.5], [0.42, '#fbbf24', 0.65], [0.2, '#fef3c7', 0.8]] : [[1, '#9a3412', 0.28], [0.8, '#f97316', 0.42], [0.55, '#fbbf24', 0.6], [0.28, '#fef3c7', 0.75]];
    for (const [k, col, a] of layers) {
      const rr = RR * k, hh = h * (0.55 + 0.45 * k);
      ctx.beginPath(); ctx.moveTo(p.x, p.y);
      const n = 9;
      for (let i = 0; i <= n; i++) {
        const aa = ang - hh + (2 * hh) * i / n, jag = 1 + 0.07 * Math.sin(t * 0.03 + i * 1.7 + k * 5);
        ctx.lineTo(p.x + Math.cos(aa) * rr * jag, p.y + Math.sin(aa) * rr * jag);
      }
      ctx.closePath(); ctx.fillStyle = hexA(col, a * fade); ctx.fill();
    }
    // 火舌粒子（确定性伪随机，随时间流动）
    for (let i = 0; i < (wide ? 22 : 14); i++) {
      const ph = ((t * 0.0022 + i * 0.137) % 1), aa = ang + (((i * 0.618) % 1) - 0.5) * 2 * h * 0.9;
      const rr = RR * ph, sz = (wide ? 7 : 5) * s * (1 - ph * 0.6);
      ctx.beginPath(); ctx.arc(p.x + Math.cos(aa) * rr, p.y + Math.sin(aa) * rr, sz, 0, TAU); ctx.fillStyle = hexA(ph < 0.4 ? '#fef3c7' : '#fb923c', 0.75 * (1 - ph) * fade); ctx.fill();
    }
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.arc(p.x, p.y, R, ang - h, ang + h); ctx.closePath();
    ctx.strokeStyle = hexA(wide ? '#fdba74' : '#fb923c', 0.45 * fade); ctx.lineWidth = wide ? 2.5 : 1.5; ctx.stroke();
  }
  /** 舌头牵连（命中后眩晕期间的舌头连线） */
  drawLatch(u, state, me, t) {
    const tg = state.u.find(x => x.id === u.lt[0]); if (!tg) return;
    this.tongueLine(this.ws(u.x, u.y), this.ws(tg.x, tg.y), t, 1);
  }
  tongueLine(a, b, t, k) {
    const ctx = this.ctx, s = this.cam.s, dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
    const amp = Math.min(14, L * 0.06) * s * k;
    for (const [lw, col] of [[11, 'rgba(131,24,67,0.9)'], [6.5, '#f472b6'], [2, 'rgba(253,242,248,0.7)']]) {
      ctx.beginPath(); ctx.moveTo(a.x, a.y);
      for (let i = 1; i <= 16; i++) { const f = i / 16, w = Math.sin(f * Math.PI * 3 - t * 0.025) * amp * Math.sin(f * Math.PI); ctx.lineTo(a.x + dx * f + nx * w, a.y + dy * f + ny * w); }
      ctx.strokeStyle = col; ctx.lineWidth = lw * Math.max(0.6, s); ctx.lineCap = 'round'; ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(b.x, b.y, 9 * Math.max(0.7, s), 0, TAU); ctx.fillStyle = '#f472b6'; ctx.fill(); ctx.strokeStyle = '#831843'; ctx.lineWidth = 2; ctx.stroke();
  }
  /** 弱化光环：半径 350 的紫色衰减圈 */
  drawAura(u, me, t) {
    if (!u.st.some(x => x[0] === 'weakenAura')) return;
    const ctx = this.ctx, s = this.cam.s, p = this.ws(u.x, u.y), R = 350 * s, col = '#a78bfa';
    const g = ctx.createRadialGradient(p.x, p.y, R * 0.2, p.x, p.y, R);
    g.addColorStop(0, 'rgba(167,139,250,0.02)'); g.addColorStop(1, 'rgba(167,139,250,0.16)');
    ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, TAU); ctx.fillStyle = g; ctx.fill();
    ctx.setLineDash([12 * s, 9 * s]); ctx.lineDashOffset = t * 0.02; ctx.lineWidth = 2.5; ctx.strokeStyle = hexA(col, 0.85); ctx.stroke(); ctx.setLineDash([]);
    ctx.beginPath(); ctx.arc(p.x, p.y, R * (0.55 + 0.45 * ((t % 1200) / 1200)), 0, TAU); ctx.strokeStyle = hexA(col, 0.25 * (1 - (t % 1200) / 1200)); ctx.lineWidth = 2; ctx.stroke();
  }
  lineRect(p, ang, len, wid, col, prog) {
    const ctx = this.ctx;
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(ang);
    ctx.fillStyle = hexA(col, 0.10); ctx.fillRect(0, -wid / 2, len, wid);
    ctx.fillStyle = hexA(col, 0.26); ctx.fillRect(0, -wid / 2, len * prog, wid);
    ctx.strokeStyle = hexA(col, 0.75); ctx.lineWidth = 1.5; ctx.strokeRect(0, -wid / 2, len, wid);
    ctx.beginPath(); ctx.moveTo(len - 10, -8); ctx.lineTo(len, 0); ctx.lineTo(len - 10, 8); ctx.stroke();
    ctx.restore();
  }
  cone(p, ang, r, deg, col, fillA, strokeA) {
    const ctx = this.ctx, h = deg * Math.PI / 360;
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.arc(p.x, p.y, r, ang - h, ang + h); ctx.closePath();
    ctx.fillStyle = hexA(col, fillA); ctx.fill();
    ctx.strokeStyle = hexA(col, strokeA); ctx.lineWidth = 1.5; ctx.stroke();
  }

  /** 本地拖动瞄准预览 */
  drawAimPreview(u, aim, state) {
    const hero = HEROES[u.h], s = this.cam.s, p = this.ws(u.x, u.y);
    const ang = Math.atan2(aim.dy, aim.dx);
    if (drawAim2(this, u, aim)) return;
    if (drawAim3(this, u, aim)) return;
    if (drawAim4(this, u, aim)) return;
    if (drawAim5(this, u, aim)) return;
    if (drawAimBoss(this, u, aim)) return;
    if (aim.slot === 'sp') {
      if (u.sp !== 'flash') return;
      const map = (state && state.bm) ? (state.bm.mp === 'lab' ? MAPS.bossLab : MAPS.bossArena) : MAPS.shatterRing, R = 250 * (u.rs || 1);
      const ok = (x, y) => (map.rect ? (Math.abs(x) <= map.rect.hw - u.r && Math.abs(y) <= map.rect.hh - u.r) : Math.hypot(x, y) <= map.radius - u.r - 0.5) && map.pillars.every(q => Math.hypot(x - q.x, y - q.y) >= q.r + u.r + 0.5);
      let d = R; while (d >= 40 && !ok(u.x + aim.dx * d, u.y + aim.dy * d)) d -= 6;
      const ctx = this.ctx, col = aim.cancel ? '#94a3b8' : '#fbbf24';
      ctx.save(); ctx.setLineDash([8, 6]); ctx.strokeStyle = hexA(col, 0.4); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(p.x, p.y, R * s, 0, TAU); ctx.stroke(); ctx.setLineDash([]); ctx.restore();
      if (d >= 40) {
        const q = this.ws(u.x + aim.dx * d, u.y + aim.dy * d);
        ctx.strokeStyle = hexA(col, 0.9); ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
        ctx.beginPath(); ctx.arc(q.x, q.y, u.r * s, 0, TAU); ctx.fillStyle = hexA(col, 0.2); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.arc(q.x, q.y, 4, 0, TAU); ctx.fillStyle = col; ctx.fill();
      }
      return;
    }
    const col = aim.cancel ? '#94a3b8' : C.white;
    if (u.h === 'tuntian' && aim.slot === 's2' && aim.spit) {   // 吐出落点预览
      const sk = hero.skills[1], k = Math.max(0.25, Math.min(1, ((aim.dist || 0) - 16) / 80)), d = sk.spitMin + (sk.spitRange - sk.spitMin) * k;
      const q = this.ws(u.x + aim.dx * d, u.y + aim.dy * d), ctx = this.ctx, c2 = aim.cancel ? '#94a3b8' : '#f472b6';
      ctx.setLineDash([6, 6]); ctx.strokeStyle = hexA(c2, 0.8); ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.quadraticCurveTo((p.x + q.x) / 2, (p.y + q.y) / 2 - 60 * s, q.x, q.y); ctx.stroke(); ctx.setLineDash([]);
      ctx.beginPath(); ctx.arc(q.x, q.y, sk.spitRing * s, 0, TAU); ctx.fillStyle = hexA(c2, 0.15); ctx.fill(); ctx.strokeStyle = hexA(c2, 0.9); ctx.lineWidth = 2; ctx.stroke();
      ctx.beginPath(); ctx.arc(p.x, p.y, sk.spitRange * s, 0, TAU); ctx.strokeStyle = hexA(c2, 0.2); ctx.lineWidth = 1; ctx.stroke();
      return;
    }
    if (u.h === 'tuntian' && aim.slot === 's3') { const sk = hero.skills[2], wide = (u.rs || 0) < 3 - 1e-6; this.cone(p, ang, (wide ? sk.wide.range : sk.range) * s, wide ? sk.wide.coneDeg : sk.coneDeg, aim.cancel ? '#94a3b8' : '#fb923c', 0.10, 0.6); return; }
    if (u.h === 'shengshe') {      // 神圣射手：主箭 -> 分裂扇形 / 跃迁落点+圣印 / 光束
      const ctx = this.ctx, c2 = aim.cancel ? '#94a3b8' : '#fde68a';
      if (aim.slot === 'basic') {
        const b = hero.basic, sc = u.pa === 'scatterMastery', D = b.splitDist + (u.ag > 0 ? hero.skills[0].rangeBonus : 0) - (sc ? 60 : 0);
        const n = sc ? 4 : b.shards, fan = (sc ? 24 : b.shardFanDeg) * Math.PI / 180, q = { x: p.x + Math.cos(ang) * D * s, y: p.y + Math.sin(ang) * D * s };
        ctx.strokeStyle = hexA(c2, 0.75); ctx.lineWidth = 2; ctx.setLineDash([8, 6]); ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
        ctx.strokeStyle = hexA(c2, 0.45);
        for (let i = 0; i < n; i++) { const a = ang - fan + 2 * fan * i / (n - 1); ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(q.x + Math.cos(a) * b.shardRange * s, q.y + Math.sin(a) * b.shardRange * s); ctx.stroke(); }
        ctx.setLineDash([]); ctx.beginPath(); ctx.arc(q.x, q.y, 6, 0, TAU); ctx.fillStyle = hexA(c2, 0.9); ctx.fill();
      } else if (aim.slot === 's2') {
        const sk = hero.skills[1]; this.lineRect(p, ang, sk.dist * s, 26 * s, aim.cancel ? col : '#5eead4', 0);
        ctx.beginPath(); ctx.arc(p.x, p.y, sk.sigilR * s, 0, TAU); ctx.setLineDash([6, 5]); ctx.strokeStyle = hexA(aim.cancel ? '#94a3b8' : '#5eead4', 0.7); ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]);
      } else if (aim.slot === 's3') { const sk = hero.skills[2]; this.lineRect(p, ang, beamLen(u.x, u.y, aim.dx, aim.dy, sk.length) * s, sk.width * s, aim.cancel ? col : '#fbbf24', 0); }
      if (aim.cancel) { ctx.fillStyle = '#e2e8f0'; ctx.font = '700 13px system-ui'; ctx.textAlign = 'center'; ctx.fillText('松手取消', p.x, p.y - 60 * s); }
      return;
    }
    if (aim.slot === 'basic') { this.cone(p, ang, hero.basic.range * s, hero.basic.coneDeg, col, 0.10, 0.6); return; }
    const sk = hero.skills.find(x => x.slot === aim.slot);
    if (!sk) return;
    if (sk.kind === 'dashStrike') this.lineRect(p, ang, sk.dist * s, sk.width * s, col, 0);
    else if (sk.kind === 'tongue') this.lineRect(p, ang, sk.range * s, sk.width * s, aim.cancel ? col : '#f472b6', 0);
    else if (sk.kind === 'piercingWave') this.lineRect(p, ang, sk.range * s, sk.width * s, col, 0);
    if (aim.cancel) { const ctx = this.ctx; ctx.fillStyle = '#e2e8f0'; ctx.font = '700 13px system-ui'; ctx.textAlign = 'center'; ctx.fillText('松手取消', p.x, p.y - 60 * s); }
  }

  drawProjectile(pr, me, state, t) {
    if (drawProj3(this, pr, t)) return;
    if (drawProj4(this, pr, t)) return;
    if (drawProj5(this, pr, t)) return;
    const ctx = this.ctx, s = this.cam.s, p = this.ws(pr.x, pr.y);
    if (pr.k === 'dart') { drawDart(this, pr, t); return; }
    if (pr.k === 'sigil') {   // 光翼圣印：延迟期间逐渐填满的定身圈
      const R = pr.w / 2 * s, k = Math.min(1, pr.tr / Math.max(0.01, pr.rg)), col = pr.tm === me.team ? '#5eead4' : '#fb7185';
      ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, TAU); ctx.fillStyle = hexA(col, 0.06 + 0.16 * k); ctx.fill();
      ctx.strokeStyle = hexA(col, 0.85); ctx.lineWidth = 2.5; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.arc(p.x, p.y, R, -Math.PI / 2, -Math.PI / 2 + TAU * k); ctx.closePath(); ctx.fillStyle = hexA('#fde68a', 0.22); ctx.fill();
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate((t || 0) * 0.002); ctx.strokeStyle = hexA('#fde68a', 0.7); ctx.lineWidth = 1.5;
      ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = i * TAU / 6; const xx = Math.cos(a) * R * 0.62, yy = Math.sin(a) * R * 0.62; if (i) ctx.lineTo(xx, yy); else ctx.moveTo(xx, yy); } ctx.closePath(); ctx.stroke();
      ctx.beginPath(); for (let i = 0; i < 3; i++) { const a = i * TAU / 3 - Math.PI / 2; ctx.lineTo(Math.cos(a) * R * 0.62, Math.sin(a) * R * 0.62); } ctx.closePath(); ctx.stroke();
      ctx.restore();
      return;
    }
    if (pr.k === 'arrow' || pr.k === 'shard') {   // 圣光箭 / 碎片：金白光矢 + 拖尾
      const ang = Math.atan2(pr.dy, pr.dx), main = pr.k === 'arrow', L = (main ? 26 : 14) * Math.max(0.7, s), tl = Math.min(pr.tr, main ? 120 : 70) * s;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(ang);
      const g = ctx.createLinearGradient(-tl, 0, 0, 0); g.addColorStop(0, 'rgba(253,230,138,0)'); g.addColorStop(1, main ? 'rgba(253,230,138,0.55)' : 'rgba(253,230,138,0.4)');
      ctx.fillStyle = g; ctx.fillRect(-tl, main ? -3 : -2, tl, main ? 6 : 4);
      ctx.shadowColor = '#fde68a'; ctx.shadowBlur = main ? 14 : 8;
      ctx.beginPath(); ctx.moveTo(L * 0.6, 0); ctx.lineTo(-L * 0.4, -(main ? 5 : 3.5)); ctx.lineTo(-L * 0.2, 0); ctx.lineTo(-L * 0.4, main ? 5 : 3.5); ctx.closePath();
      ctx.fillStyle = main ? '#fffbeb' : '#fde68a'; ctx.fill();
      ctx.shadowBlur = 0;
      if (pr.tm !== me.team) { ctx.strokeStyle = 'rgba(251,113,133,0.9)'; ctx.lineWidth = 1.5; ctx.stroke(); }
      ctx.restore();
      return;
    }
    if (pr.k === 'tongue') {   // 弹性舌头：从兽口连到舌尖
      const o = state && state.u.find(u => u.id === pr.o);
      if (o) this.tongueLine(this.ws(o.x, o.y), p, t || 0, 0.6);
      return;
    }
    const ang = Math.atan2(pr.dy, pr.dx), col = pr.tm === me.team ? C.ally : C.enemy;
    const half = pr.w / 2 * s;
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(ang);
    // 拖尾
    const tl = Math.min(pr.tr, 140) * s;
    const g = ctx.createLinearGradient(-tl, 0, 0, 0); g.addColorStop(0, hexA(col, 0)); g.addColorStop(1, hexA(col, 0.35));
    ctx.fillStyle = g; ctx.fillRect(-tl, -half * 0.8, tl, half * 1.6);
    // 月牙剑气
    for (const [lw, a, c2] of [[14, 0.18, col], [7, 0.55, col], [3, 1, C.white]]) {
      ctx.beginPath(); ctx.moveTo(-6 * s, -half); ctx.quadraticCurveTo(18 * s, 0, -6 * s, half);
      ctx.strokeStyle = hexA(c2, a); ctx.lineWidth = lw * Math.max(0.6, s); ctx.lineCap = 'round'; ctx.stroke();
    }
    ctx.restore();
  }

  drawTrails(state, t) {
    const ctx = this.ctx, s = this.cam.s;
    for (const u of state.u) {
      let tr = this.trails.get(u.id);
      if (!tr) { tr = []; this.trails.set(u.id, tr); }
      const spr = u.st.some(x => x[0] === 'sprint');
      const lastT = tr[tr.length - 1];
      if (u.mv && !u.dead) tr.push({ x: u.x, y: u.y, t, k: u.mv });
      else if (spr && !u.dead && (!lastT || Math.hypot(lastT.x - u.x, lastT.y - u.y) > 10)) tr.push({ x: u.x, y: u.y, t, k: 'sprint' });
      while (tr.length && t - tr[0].t > 260) tr.shift();
      for (const g of tr) {
        const a = 1 - (t - g.t) / 260;
        const q = this.ws(g.x, g.y);
        ctx.beginPath(); ctx.arc(q.x, q.y, u.r * s * (0.7 + 0.3 * a), 0, TAU);
        ctx.fillStyle = g.k === 'forced' ? `rgba(250,204,21,${0.22 * a})` : g.k === 'sprint' ? `rgba(45,212,191,${0.3 * a})` : hexA(u.tm === this.myTeam ? C.ally : C.enemy, 0.22 * a);
        ctx.fill();
      }
    }
  }

  /** 吞天之兽：黑曜紫多边形躯体 + 熔金双角与颌冠；吞噬时腹部膨胀发光 */
  drawBeast(u, me, t, p, y, r, col, state) {
    const ctx = this.ctx, s = this.cam.s;
    const full = (u.rs || 0) >= 3 - 1e-6, eating = !!u.dt;
    const f = u.c && u.c.k !== 'chargeBlast' ? Math.atan2(u.c.ay, u.c.ax) : u.f;
    const swell = eating ? 1.12 + 0.04 * Math.sin(t * 0.012) : (u.c && u.c.k === 'chargeBlast' ? 1 + 0.06 * Math.min(1, u.c.t) : 1);
    if (full) { const g = ctx.createRadialGradient(p.x, y, r * 0.8, p.x, y, r * 1.9); g.addColorStop(0, 'rgba(251,191,36,0.25)'); g.addColorStop(1, 'rgba(251,191,36,0)'); ctx.beginPath(); ctx.arc(p.x, y, r * 1.9, 0, TAU); ctx.fillStyle = g; ctx.fill(); }
    ctx.save(); ctx.translate(p.x, y); ctx.rotate(f);
    const R = r * swell;
    // 躯体：不规则八边形
    const pts = [[1.05, 0], [0.75, 0.62], [0.05, 0.98], [-0.7, 0.8], [-1.0, 0.2], [-1.0, -0.2], [-0.7, -0.8], [0.05, -0.98], [0.75, -0.62]];
    ctx.beginPath(); pts.forEach(([a, b], i) => (i ? ctx.lineTo(a * R, b * R) : ctx.moveTo(a * R, b * R))); ctx.closePath();
    ctx.fillStyle = u.tm === me.team ? '#1e1036' : '#2a0f2a'; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = col; ctx.stroke();
    // 背脊纹
    ctx.strokeStyle = 'rgba(192,132,252,0.55)'; ctx.lineWidth = 2;
    for (const k of [-0.55, -0.15, 0.25]) { ctx.beginPath(); ctx.moveTo(k * R, -0.55 * R); ctx.lineTo((k + 0.18) * R, 0); ctx.lineTo(k * R, 0.55 * R); ctx.stroke(); }
    // 腹部吞噬光（体内有敌人）
    if (eating) {
      const pul = 0.6 + 0.4 * Math.sin(t * 0.018);
      const g = ctx.createRadialGradient(-0.1 * R, 0, 2, -0.1 * R, 0, R * 0.8); g.addColorStop(0, `rgba(244,114,182,${0.85 * pul})`); g.addColorStop(1, 'rgba(244,114,182,0)');
      ctx.beginPath(); ctx.arc(-0.1 * R, 0, R * 0.8, 0, TAU); ctx.fillStyle = g; ctx.fill();
      ctx.beginPath(); ctx.ellipse(-0.1 * R, 0, R * 0.5, R * 0.42, 0, 0, TAU); ctx.setLineDash([4, 3]); ctx.lineDashOffset = -t * 0.02; ctx.strokeStyle = 'rgba(253,242,248,0.9)'; ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]);
      const tg = state && state.u.find(x => x.id === u.dt);
      if (tg) { ctx.beginPath(); ctx.arc(-0.1 * R, 0, R * 0.22, 0, TAU); ctx.fillStyle = hexA(tg.tm === me.team ? C.ally : C.enemy, 0.9); ctx.fill(); }
    }
    // 颌冠（张口在前）+ 双角（熔金）
    const jaw = (u.c && (u.c.k === 'tongue' || u.c.k === 'flameBreath')) || u.lt ? 0.32 : 0.16;
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath(); ctx.moveTo(0.95 * R, -jaw * R); ctx.lineTo(1.35 * R, -0.08 * R); ctx.lineTo(0.8 * R, -0.42 * R); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(0.95 * R, jaw * R); ctx.lineTo(1.35 * R, 0.08 * R); ctx.lineTo(0.8 * R, 0.42 * R); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 3.5 * Math.max(0.7, s); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0.35 * R, -0.75 * R); ctx.quadraticCurveTo(0.2 * R, -1.25 * R, -0.25 * R, -1.25 * R); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0.35 * R, 0.75 * R); ctx.quadraticCurveTo(0.2 * R, 1.25 * R, -0.25 * R, 1.25 * R); ctx.stroke();
    // 眼
    ctx.fillStyle = full ? '#fde68a' : '#fbbf24';
    ctx.beginPath(); ctx.arc(0.55 * R, -0.3 * R, 3 * Math.max(0.7, s), 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(0.55 * R, 0.3 * R, 3 * Math.max(0.7, s), 0, TAU); ctx.fill();
    if (u.id === me.unitId) { ctx.beginPath(); ctx.arc(-0.35 * R, 0, R * 0.18, 0, TAU); ctx.fillStyle = hexA(col, 0.6); ctx.fill(); }
    ctx.restore();
    if (u.sh > 0) { ctx.beginPath(); ctx.arc(p.x, y, r * 1.15 + 3 * s, 0, TAU); ctx.fillStyle = 'rgba(226,232,240,0.12)'; ctx.fill(); ctx.strokeStyle = 'rgba(226,232,240,0.7)'; ctx.lineWidth = 1.5; ctx.stroke(); }
  }

  /** 神圣射手：金白菱形身躯 + 弓弧；圣盾未破时外圈金蓝护盾环 + 增益刻度 */
  drawArcher(u, me, t, p, y, r, col) {
    const ctx = this.ctx, s = this.cam.s;
    const f = u.c && u.c.ax !== undefined ? Math.atan2(u.c.ay, u.c.ax) : u.f;
    if (u.ag > 0) {   // 圣盾庇佑
      const pul = 0.75 + 0.25 * Math.sin(t * 0.012), R = r + 13 * s;
      const g = ctx.createRadialGradient(p.x, y, r, p.x, y, R + 4 * s); g.addColorStop(0, 'rgba(147,197,253,0)'); g.addColorStop(1, `rgba(147,197,253,${0.28 * pul})`);
      ctx.beginPath(); ctx.arc(p.x, y, R + 4 * s, 0, TAU); ctx.fillStyle = g; ctx.fill();
      ctx.beginPath(); ctx.arc(p.x, y, R, 0, TAU); ctx.strokeStyle = `rgba(191,219,254,${0.9 * pul})`; ctx.lineWidth = 3; ctx.stroke();
      ctx.beginPath(); ctx.arc(p.x, y, R + 5 * s, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, u.ag / 4)); ctx.strokeStyle = '#fde68a'; ctx.lineWidth = 2.5; ctx.stroke();
      for (let i = 0; i < 6; i++) { const a = i * TAU / 6 + t * 0.002; ctx.beginPath(); ctx.moveTo(p.x + Math.cos(a) * (R - 4 * s), y + Math.sin(a) * (R - 4 * s)); ctx.lineTo(p.x + Math.cos(a) * (R + 2 * s), y + Math.sin(a) * (R + 2 * s)); ctx.strokeStyle = 'rgba(254,243,199,0.9)'; ctx.lineWidth = 2; ctx.stroke(); }
    }
    ctx.save(); ctx.translate(p.x, y); ctx.rotate(f);
    ctx.beginPath(); ctx.moveTo(r * 1.05, 0); ctx.lineTo(0, r * 0.95); ctx.lineTo(-r * 0.95, 0); ctx.lineTo(0, -r * 0.95); ctx.closePath();
    ctx.fillStyle = u.tm === me.team ? '#2b2410' : '#3a1220'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = col; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(r * 0.5, 0); ctx.lineTo(0, r * 0.45); ctx.lineTo(-r * 0.45, 0); ctx.lineTo(0, -r * 0.45); ctx.closePath(); ctx.fillStyle = 'rgba(253,230,138,0.85)'; ctx.fill();
    // 弓：前方弧线 + 弦 + 光矢
    const draw = u.c && u.c.k === 'basic' && u.c.p === 'windup' ? 0.6 : u.c && u.c.k === 'holyBeam' ? 1 : 0;
    ctx.beginPath(); ctx.arc(r * 0.35, 0, r * 1.15, -1.05, 1.05); ctx.strokeStyle = '#fef3c7'; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.stroke();
    const bx = r * 0.35 + Math.cos(1.05) * r * 1.15, by = Math.sin(1.05) * r * 1.15, pull = r * (0.2 + 0.5 * draw);
    ctx.beginPath(); ctx.moveTo(bx, -by); ctx.lineTo(bx - pull, 0); ctx.lineTo(bx, by); ctx.strokeStyle = 'rgba(254,243,199,0.7)'; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(bx - pull, 0); ctx.lineTo(r * 1.75, 0); ctx.strokeStyle = '#fde68a'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.restore();
    if (u.id === me.unitId) { ctx.beginPath(); ctx.arc(p.x, y, r * 0.2, 0, TAU); ctx.fillStyle = hexA(col, 0.8); ctx.fill(); }
    if (u.sh > 0 && !(u.ag > 0)) { ctx.beginPath(); ctx.arc(p.x, y, r + 4 * s, 0, TAU); ctx.fillStyle = 'rgba(226,232,240,0.12)'; ctx.fill(); ctx.strokeStyle = 'rgba(226,232,240,0.7)'; ctx.lineWidth = 1.5; ctx.stroke(); }
  }

  drawUnit(u, me, t, state) {
    const ctx = this.ctx, s = this.cam.s, p = this.ws(u.x, u.y), r = u.r * s, col = this.col(u, me);
    this.myTeam = me.team;
    if (u.dead) {
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.strokeStyle = hexA(col, 0.35); ctx.lineWidth = 2; ctx.setLineDash([4, 4]); ctx.stroke(); ctx.setLineDash([]);
      ctx.beginPath(); ctx.moveTo(p.x - r * 0.5, p.y - r * 0.5); ctx.lineTo(p.x + r * 0.5, p.y + r * 0.5); ctx.moveTo(p.x + r * 0.5, p.y - r * 0.5); ctx.lineTo(p.x - r * 0.5, p.y + r * 0.5); ctx.stroke();
      return;
    }
    drawBossExtras(this, u, p, r, t / 1000, state);
    if (drawBossUnitBody(this, u, p, r, t / 1000, state)) return;
    const st = Object.fromEntries(u.st.map(x => [x[0], x]));
    // 击飞：抬升 + 地面阴影
    let lift = 0;
    if (st.knockup) { const k = 1 - st.knockup[1] / Math.max(0.01, st.knockup[2]); lift = Math.sin(Math.PI * Math.min(1, k)) * 26 * s; }
    if (u.sf) lift = Math.sin(Math.PI * Math.min(1, u.sf[2])) * 70 * s;   // 被吐出：抛物线飞行
    ctx.beginPath(); ctx.ellipse(p.x, p.y + r * 0.35, r * (lift ? 0.8 : 1.0), r * 0.42, 0, 0, TAU); ctx.fillStyle = 'rgba(0,0,0,' + (lift ? 0.25 : 0.35) + ')'; ctx.fill();
    const y = p.y - lift;
    // 状态光环
    if (st.unstoppable) {
      const pulse = 0.6 + 0.4 * Math.sin(t * 0.025);
      ctx.beginPath(); ctx.arc(p.x, y, r + 9 * s, 0, TAU); ctx.fillStyle = `rgba(251,191,36,${0.12 * pulse})`; ctx.fill();
      ctx.lineWidth = 2.5; ctx.strokeStyle = `rgba(251,191,36,${0.9 * pulse})`; ctx.stroke();
    }
    if (st.frenzy) {   // 狂暴：深红-琥珀火焰光环
      const fl = 0.7 + 0.3 * Math.sin(t * 0.03);
      const g = ctx.createRadialGradient(p.x, y, r * 0.6, p.x, y, r + 18 * s); g.addColorStop(0, 'rgba(249,115,22,0.0)'); g.addColorStop(1, `rgba(239,68,68,${0.32 * fl})`);
      ctx.beginPath(); ctx.arc(p.x, y, r + 18 * s, 0, TAU); ctx.fillStyle = g; ctx.fill();
      ctx.strokeStyle = `rgba(251,146,60,${0.9 * fl})`; ctx.lineWidth = 2.5;
      for (let i = 0; i < 8; i++) { const a = i * TAU / 8 + t * 0.003, r0 = r + 4 * s, r1 = r + (10 + 7 * Math.sin(t * 0.02 + i * 2)) * s; ctx.beginPath(); ctx.moveTo(p.x + Math.cos(a) * r0, y + Math.sin(a) * r0); ctx.lineTo(p.x + Math.cos(a) * r1, y + Math.sin(a) * r1); ctx.stroke(); }
    }
    if (st.weakened) { ctx.beginPath(); ctx.arc(p.x, y, r + 6 * s, 0, TAU); ctx.strokeStyle = 'rgba(167,139,250,0.9)'; ctx.lineWidth = 2; ctx.setLineDash([5, 4]); ctx.lineDashOffset = -t * 0.02; ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle = 'rgba(167,139,250,0.14)'; ctx.fill(); }
    if (st.rune) { ctx.beginPath(); ctx.arc(p.x, y, r + 5 * s, 0, TAU); ctx.strokeStyle = 'rgba(251,146,60,0.75)'; ctx.lineWidth = 2; ctx.setLineDash([3, 3]); ctx.stroke(); ctx.setLineDash([]); }
    if (st.slow) { ctx.beginPath(); ctx.arc(p.x, y, r + 4 * s, 0, TAU); ctx.strokeStyle = 'rgba(96,165,250,0.85)'; ctx.lineWidth = 2; ctx.setLineDash([2, 5]); ctx.lineDashOffset = t * 0.01; ctx.stroke(); ctx.setLineDash([]); }
    if (st.amp) { // 破甲：红色裂纹环
      ctx.strokeStyle = 'rgba(239,68,68,0.9)'; ctx.lineWidth = 2.5;
      for (let i = 0; i < 6; i++) { const a = i * TAU / 6 + 0.2; ctx.beginPath(); ctx.arc(p.x, y, r + 7 * s, a, a + 0.55); ctx.stroke(); }
    }
    if (st.stun || st.knockback) { // 眩晕：旋转星点
      for (let i = 0; i < 3; i++) { const a = t * 0.008 + i * TAU / 3; ctx.beginPath(); ctx.arc(p.x + Math.cos(a) * r * 0.9, y - r - 6 * s + Math.sin(a) * r * 0.3, 2.6, 0, TAU); ctx.fillStyle = '#facc15'; ctx.fill(); }
    }
    if (st.dot) {   // 灼烧余烬
      for (let i = 0; i < 6; i++) { const ph = ((t * 0.0015 + i / 6) % 1), a = i * 2.4; ctx.beginPath(); ctx.arc(p.x + Math.cos(a) * r * 0.8, y - ph * 34 * s + Math.sin(a) * r * 0.3, (3.2 - ph * 2.2) * Math.max(0.7, s), 0, TAU); ctx.fillStyle = hexA(ph < 0.5 ? '#fbbf24' : '#f97316', 0.9 * (1 - ph)); ctx.fill(); }
    }
    drawAura3(this, u, t, p, y, r, st);
    drawAura4(this, u, t, p, y, r, u);
    drawAura5(this, u, t, p, y, r);
    drawMarks2(this, u, me, t, p, y, r);
    if (u.h === 'yesuo' || u.h === 'panyue') { drawHero2(this, u, me, t, p, y, r, col, state); return; }
    if (HERO3.has(u.h)) { drawHero3(this, u, me, t, p, y, r, col, state); return; }
    if (HERO4.has(u.h)) { drawHero4(this, u, me, t, p, y, r, col, state); return; }
    if (HERO5.has(u.h)) { drawHero5(this, u, me, t, p, y, r, col); return; }
    if (u.h === 'tuntian') { this.drawBeast(u, me, t, p, y, r, col, state); return; }
    if (u.h === 'shengshe') { this.drawArcher(u, me, t, p, y, r, col); return; }
    // 本体
    ctx.beginPath(); ctx.arc(p.x, y, r, 0, TAU);
    ctx.fillStyle = u.tm === me.team ? '#0c2a3d' : '#3a1220'; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = col; ctx.stroke();
    if (u.id === me.unitId) { ctx.beginPath(); ctx.arc(p.x, y, r * 0.42, 0, TAU); ctx.fillStyle = hexA(col, 0.55); ctx.fill(); }
    // 剑（朝向）
    const f = u.c && u.c.ax !== undefined && u.c.k !== 'counterStance' ? Math.atan2(u.c.ay, u.c.ax) : u.f;
    ctx.save(); ctx.translate(p.x, y); ctx.rotate(f);
    ctx.beginPath(); ctx.moveTo(r * 0.7, -3 * s); ctx.lineTo(r + 22 * s, 0); ctx.lineTo(r * 0.7, 3 * s); ctx.closePath();
    ctx.fillStyle = C.white; ctx.fill();
    ctx.beginPath(); ctx.moveTo(r * 0.62, -7 * s); ctx.lineTo(r * 0.62, 7 * s); ctx.strokeStyle = col; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.restore();
    // 护盾气泡
    if (u.sh > 0) { ctx.beginPath(); ctx.arc(p.x, y, r + 3 * s, 0, TAU); ctx.fillStyle = 'rgba(226,232,240,0.12)'; ctx.fill(); ctx.strokeStyle = 'rgba(226,232,240,0.7)'; ctx.lineWidth = 1.5; ctx.stroke(); }
    // 风印（环绕光点）
    if (u.pa === 'windMomentum') {
      const full = u.ws >= 3;
      for (let i = 0; i < 3; i++) {
        const a = t * 0.004 + i * TAU / 3;
        const pr = r + 12 * s;
        const q = { x: p.x + Math.cos(a) * pr, y: y + Math.sin(a) * pr };
        const on = i < u.ws;
        const rad = (on ? (full ? 4.2 + Math.sin(t * 0.02) * 1.4 : 3.6) : 2.2) * Math.max(0.8, s);
        ctx.beginPath(); ctx.arc(q.x, q.y, rad, 0, TAU);
        ctx.fillStyle = on ? (full ? '#5eead4' : '#99f6e4') : 'rgba(148,163,184,0.25)'; ctx.fill();
        if (on && full) { ctx.beginPath(); ctx.arc(q.x, q.y, rad + 3, 0, TAU); ctx.strokeStyle = 'rgba(94,234,212,0.5)'; ctx.lineWidth = 1.5; ctx.stroke(); }
      }
    }
  }

  drawOverhead(u, me, t, state) {
    const ctx = this.ctx, s = this.cam.s, p = this.ws(u.x, u.y);
    const st = u.st;
    const knock = st.find(x => x[0] === 'knockup');
    let lift = knock ? Math.sin(Math.PI * Math.min(1, 1 - knock[1] / Math.max(0.01, knock[2]))) * 26 * s : 0;
    if (u.sf) lift = Math.sin(Math.PI * Math.min(1, u.sf[2])) * 70 * s;
    const beast = u.h === 'tuntian';
    const bw = 58, bh = 6, x = p.x - bw / 2, y = p.y - u.r * s * (beast ? 1.3 : 1) - (beast ? 30 : 22) - lift;
    if (beast) this.drawRefineBar(u, me, t, p.x, y + bh + 5, state);
    if (u.hm > 0 || (state && state.u.some(o => o.pa === 'holyChain' && o.tm !== u.tm))) this.drawHolyPips(u, p.x, y - 16, t);
    if (u.ag > 0) { ctx.font = '700 10px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(2,6,23,0.85)'; const tx = '圣盾 · 攻速/射程↑', ty = y - (u.hm > 0 ? 24 : 13); ctx.strokeText(tx, p.x, ty); ctx.fillStyle = '#bfdbfe'; ctx.fillText(tx, p.x, ty); }
    const col = this.col(u, me);
    if (u.lv) {                         // 3v3：等级徽章（血条左侧）
      const bx = x - 9, by = y + bh / 2;
      ctx.beginPath(); ctx.arc(bx, by, 7.5, 0, TAU); ctx.fillStyle = 'rgba(2,6,23,0.9)'; ctx.fill();
      ctx.strokeStyle = u.lv >= 15 ? C.gold : '#a78bfa'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = '#ede9fe'; ctx.font = '700 9px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(u.lv), bx, by + 0.5);
    }
    const tot = Math.max(u.mhp, u.hp + u.sh);
    ctx.fillStyle = 'rgba(2,6,23,0.75)'; ctx.fillRect(x - 1, y - 1, bw + 2, bh + 2);
    ctx.fillStyle = col; ctx.fillRect(x, y, bw * u.hp / tot, bh);
    if (u.sh > 0) { ctx.fillStyle = '#e2e8f0'; ctx.fillRect(x + bw * u.hp / tot, y, bw * u.sh / tot, bh); }
    ctx.fillStyle = 'rgba(2,6,23,0.6)';
    for (let i = 1; i < Math.floor(u.mhp / 250) + 1; i++) { const xx = x + bw * (i * 250) / tot; if (xx < x + bw) ctx.fillRect(xx, y, 1, bh); }
    ctx.font = '600 10px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.fillStyle = 'rgba(226,232,240,0.85)';
    ctx.fillText(Math.ceil(u.hp), p.x, y - 1);
    // 状态图标 + 倒计时弧
    const icons = st.filter(x => STATUS_ICON[x[0]]);
    const seen = new Set(); const list = [];
    for (const x of icons) if (!seen.has(x[0])) { seen.add(x[0]); list.push(x); }
    const ir = 8, gap = 19;
    let ix = p.x - (list.length - 1) * gap / 2;
    const iy = y - 22;
    for (const x of list.slice(0, 5)) {
      const [ch, c2] = STATUS_ICON[x[0]];
      ctx.beginPath(); ctx.arc(ix, iy, ir, 0, TAU); ctx.fillStyle = 'rgba(2,6,23,0.85)'; ctx.fill();
      const k = Math.max(0, Math.min(1, x[1] / Math.max(0.01, x[2])));
      ctx.beginPath(); ctx.arc(ix, iy, ir, -Math.PI / 2, -Math.PI / 2 + TAU * k); ctx.strokeStyle = c2; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = c2; ctx.font = '700 9px system-ui'; ctx.textBaseline = 'middle'; ctx.fillText(ch, ix, iy + 0.5);
      ix += gap;
    }
  }

  /** 炼化条：3 格，满格金色辉光；吞噬中显示倒计时 */
  /** 圣痕连射：目标头顶 3 格计数 */
  drawHolyPips(u, cx, y, t) {
    if (!(u.hm > 0)) return;
    const ctx = this.ctx;
    for (let i = 0; i < 3; i++) {
      const x = cx + (i - 1) * 11, on = i < u.hm;
      ctx.beginPath(); ctx.moveTo(x, y - 5); ctx.lineTo(x + 4, y); ctx.lineTo(x, y + 5); ctx.lineTo(x - 4, y); ctx.closePath();
      ctx.fillStyle = on ? '#fde68a' : 'rgba(30,41,59,0.85)'; ctx.fill(); ctx.strokeStyle = on ? '#fffbeb' : 'rgba(148,163,184,0.6)'; ctx.lineWidth = 1.2; ctx.stroke();
    }
  }

  drawRefineBar(u, me, t, cx, y, state) {
    const ctx = this.ctx, rs = Math.max(0, Math.min(3, u.rs || 0)), full = rs >= 3 - 1e-6;
    const segW = 17, gap = 3, h = 5, x0 = cx - (segW * 3 + gap * 2) / 2;
    if (full) { ctx.shadowColor = '#fbbf24'; ctx.shadowBlur = 10; }
    for (let i = 0; i < 3; i++) {
      const x = x0 + i * (segW + gap), k = Math.max(0, Math.min(1, rs - i));
      ctx.fillStyle = 'rgba(2,6,23,0.85)'; ctx.fillRect(x - 1, y - 1, segW + 2, h + 2);
      ctx.fillStyle = full ? `rgba(253,224,71,${0.85 + 0.15 * Math.sin(t * 0.012)})` : u.dt ? '#f472b6' : k >= 1 ? '#f59e0b' : 'rgba(245,158,11,0.55)';
      if (k > 0) ctx.fillRect(x, y, segW * k, h);
    }
    ctx.shadowBlur = 0;
    if (u.dt) {   // 吞噬倒计时（对手也能看到自己被吞与剩余时间）
      const sk = HEROES.tuntian.skills[1];
      const left = Math.max(0, Math.min(sk.maxHold - (u.dT || 0), Math.max(rs / sk.drain, sk.minHold - (u.dT || 0))));
      const tg = state && state.u.find(x => x.id === u.dt), mine = tg && tg.id === me.unitId;
      ctx.font = '800 12px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(2,6,23,0.9)';
      const txt = (mine ? '你被吞噬 ' : '吞噬中 ') + left.toFixed(1) + 's';
      ctx.strokeText(txt, cx, y - 26); ctx.fillStyle = mine ? '#fda4af' : '#f9a8d4'; ctx.fillText(txt, cx, y - 26);
      const p = this.ws(u.x, u.y), R = (u.r * 1.3 + 16) * this.cam.s;
      ctx.beginPath(); ctx.arc(p.x, p.y, R, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, left / sk.maxHold)); ctx.strokeStyle = 'rgba(244,114,182,0.9)'; ctx.lineWidth = 3; ctx.stroke();
    }
  }

  drawFx(t) {
    const ctx = this.ctx, s = this.cam.s;
    this.fx = this.fx.filter(f => t - f.t0 < f.dur);
    for (const f of this.fx) {
      const k = (t - f.t0) / f.dur, p = this.ws(f.x, f.y);
      if (f.type === 'slash') {
        const h = f.cone * Math.PI / 360, a0 = f.ang - h, sweep = h * 2;
        const head = a0 + sweep * Math.min(1, k * 2.2);
        ctx.beginPath(); ctx.arc(p.x, p.y, f.r * s * (0.85 + 0.15 * k), Math.max(a0, head - sweep * 0.7), head);
        ctx.strokeStyle = hexA(f.col, (1 - k) * 0.95); ctx.lineWidth = (f.big ? 9 : 5) * (1 - k * 0.5); ctx.lineCap = 'round'; ctx.stroke();
        ctx.beginPath(); ctx.arc(p.x, p.y, f.r * s * 0.7, Math.max(a0, head - sweep * 0.5), head);
        ctx.strokeStyle = hexA('#f8fafc', (1 - k) * 0.6); ctx.lineWidth = 2; ctx.stroke();
      } else if (f.type === 'ring') {
        ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(0, (f.r0 + (f.r1 - f.r0) * easeOut(Math.max(0, k))) * s), 0, TAU);
        ctx.strokeStyle = hexA(f.col, 1 - k); ctx.lineWidth = (f.lw || 3) * (1 - k * 0.6); ctx.stroke();
      } else if (f.type === 'spark') {
        ctx.strokeStyle = hexA(f.col, 1 - k); ctx.lineWidth = 2;
        for (let i = 0; i < 6; i++) {
          const a = f.seed + i * TAU / 6, r0 = 6 + 26 * k, r1 = r0 + 10 * (1 - k);
          ctx.beginPath(); ctx.moveTo(p.x + Math.cos(a) * r0 * s, p.y + Math.sin(a) * r0 * s); ctx.lineTo(p.x + Math.cos(a) * r1 * s, p.y + Math.sin(a) * r1 * s); ctx.stroke();
        }
      } else if (f.type === 'trail') {   // 闪现残影 + 金色冲刺条
        const p0 = this.ws(f.x0, f.y0), p1 = this.ws(f.x1, f.y1);
        ctx.strokeStyle = hexA(f.col, 0.55 * (1 - k)); ctx.lineWidth = 10 * s * (1 - k * 0.5); ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
        for (let i = 0; i <= 5; i++) { const q = { x: p0.x + (p1.x - p0.x) * i / 5, y: p0.y + (p1.y - p0.y) * i / 5 }; ctx.beginPath(); ctx.arc(q.x, q.y, 24 * s, 0, TAU); ctx.fillStyle = hexA(f.col, 0.2 * (1 - k) * (0.3 + i / 5)); ctx.fill(); ctx.strokeStyle = hexA(f.col, 0.6 * (1 - k) * (0.3 + i / 5)); ctx.lineWidth = 1.5; ctx.stroke(); }
      } else if (f.type === 'redirect') {   // 技能改向指示：旧位置 -> 新位置 + 新朝向射线
        const p0 = this.ws(f.x0, f.y0), p1 = this.ws(f.x, f.y), a = 1 - k;
        ctx.setLineDash([8, 6]); ctx.strokeStyle = hexA('#fbbf24', 0.9 * a); ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke(); ctx.setLineDash([]);
        const L = (60 + 260 * easeOut(Math.min(1, k * 2.5))) * s;
        ctx.strokeStyle = hexA('#fde68a', a); ctx.lineWidth = 4; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(p1.x + f.ax * 34 * s, p1.y + f.ay * 34 * s); ctx.lineTo(p1.x + f.ax * L, p1.y + f.ay * L); ctx.stroke();
        const hx = p1.x + f.ax * L, hy = p1.y + f.ay * L, nx = -f.ay, ny = f.ax;
        ctx.beginPath(); ctx.moveTo(hx + f.ax * 12, hy + f.ay * 12); ctx.lineTo(hx + nx * 8, hy + ny * 8); ctx.lineTo(hx - nx * 8, hy - ny * 8); ctx.closePath(); ctx.fillStyle = hexA('#fde68a', a); ctx.fill();
        ctx.beginPath(); ctx.arc(p1.x, p1.y, (30 + 34 * easeOut(k)) * s, 0, TAU); ctx.strokeStyle = hexA('#fbbf24', a); ctx.lineWidth = 3; ctx.stroke();
      } else if (f.type === 'spitArc') {   // 吐出抛物线
        const p0 = this.ws(f.x0, f.y0), p1 = this.ws(f.x1, f.y1);
        ctx.setLineDash([7, 6]); ctx.strokeStyle = hexA('#f472b6', 0.8 * (1 - k)); ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.quadraticCurveTo((p0.x + p1.x) / 2, (p0.y + p1.y) / 2 - 120 * s, p1.x, p1.y); ctx.stroke(); ctx.setLineDash([]);
      } else if (f.type === 'beam') {   // 天穹裁决：光柱
        const p0 = this.ws(f.x0, f.y0), p1 = this.ws(f.x1, f.y1), W = f.w * s * (1 - k * 0.6);
        ctx.lineCap = 'round';
        for (const [lw, a, c2] of [[W * 1.5, 0.18, '#fde68a'], [W, 0.45, '#fbbf24'], [W * 0.45, 0.85, '#fef3c7'], [W * 0.15, 1, '#ffffff']]) { ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.strokeStyle = hexA(c2, a * (1 - k)); ctx.lineWidth = Math.max(1, lw); ctx.stroke(); }
        ctx.lineCap = 'butt';
      } else if (f.type === 'tshot') {   // 防御塔射击
        const p0 = this.ws(f.x0, f.y0), p1 = this.ws(f.x1, f.y1);
        ctx.strokeStyle = hexA(f.h ? '#f87171' : '#fde68a', 1 - k); ctx.lineWidth = (f.h ? 5 : 3) * (1 - k * 0.5); ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke(); ctx.lineCap = 'butt';
        ctx.beginPath(); ctx.arc(p1.x, p1.y, (10 + 20 * k) * s, 0, TAU); ctx.strokeStyle = hexA('#fde68a', 1 - k); ctx.lineWidth = 2; ctx.stroke();
      } else if (f.type === 'flash') {
        ctx.beginPath(); ctx.arc(p.x, p.y, f.r * s, 0, TAU); ctx.fillStyle = hexA(f.col, 0.35 * (1 - k)); ctx.fill();
      }
    }
  }

  drawNums(t) {
    const ctx = this.ctx;
    this.nums = this.nums.filter(n => t - n.t0 < n.dur);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const n of this.nums) {
      const k = (t - n.t0) / n.dur;
      const p = this.ws(n.x, n.y);
      const pop = k < 0.15 ? 0.7 + k / 0.15 * 0.5 : 1.2 - Math.min(0.2, (k - 0.15));
      const size = n.size * pop;
      const yy = p.y - 30 - k * 38 + n.dy;
      ctx.font = `800 ${size.toFixed(1)}px system-ui`;
      ctx.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1;
      ctx.lineWidth = 3.5; ctx.strokeStyle = 'rgba(2,6,23,0.9)'; ctx.strokeText(n.text, p.x + n.dx, yy);
      ctx.fillStyle = n.col; ctx.fillText(n.text, p.x + n.dx, yy);
      ctx.globalAlpha = 1;
    }
  }

  drawDebug(state) {
    const ctx = this.ctx, s = this.cam.s;
    ctx.lineWidth = 1;
    for (const u of state.u) {
      if (u.dead) continue;
      const p = this.ws(u.x, u.y), hero = HEROES[u.h];
      ctx.strokeStyle = 'rgba(34,197,94,0.9)'; ctx.beginPath(); ctx.arc(p.x, p.y, u.r * s, 0, TAU); ctx.stroke();
      ctx.strokeStyle = 'rgba(34,197,94,0.35)'; ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.arc(p.x, p.y, hero.basic.range * s, 0, TAU); ctx.stroke();
      if (hero.skills[1].counterRadius) { ctx.beginPath(); ctx.arc(p.x, p.y, hero.skills[1].counterRadius * s, 0, TAU); ctx.stroke(); }
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(34,197,94,0.9)'; ctx.font = '10px monospace'; ctx.textAlign = 'left';
      ctx.fillText(`(${Math.round(u.x)},${Math.round(u.y)}) v${u.ms}`, p.x + u.r * s + 4, p.y + 14);
    }
    for (const pl of MAPS.shatterRing.pillars) { const q = this.ws(pl.x, pl.y); ctx.strokeStyle = 'rgba(34,197,94,0.6)'; ctx.beginPath(); ctx.arc(q.x, q.y, pl.r * s, 0, TAU); ctx.stroke(); }
  }
}

export function easeOut(k) { return 1 - (1 - k) * (1 - k); }
/** 光束长度：被石柱截断（与引擎一致） */
function beamLen(x0, y0, dx, dy, len) {
  let out = len;
  for (const pl of MAPS.shatterRing.pillars) {
    const t = (pl.x - x0) * dx + (pl.y - y0) * dy, cx = x0 + dx * Math.max(0, Math.min(len, t)), cy = y0 + dy * Math.max(0, Math.min(len, t));
    if (Math.hypot(pl.x - cx, pl.y - cy) <= pl.r) { let s = 0; while (s < len && Math.hypot(x0 + dx * s - pl.x, y0 + dy * s - pl.y) > pl.r) s += 4; out = Math.min(out, s); }
  }
  return out;
}
export function hexA(hex, a) {
  if (hex.startsWith('rgba')) return hex;
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
}
export const COLORS = C;
