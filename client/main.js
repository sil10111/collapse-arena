// 崩塌角斗场 —— 客户端入口：大厅、会话（本地 AI / 在线）、HUD 与覆盖层
import { createWorld, tick, snapshot, drainEvents, setInput, DT } from '../shared/engine/world.js';
import { setPrep, pickAugment, rerollAugment, debugResetRound } from '../shared/engine/matchFlow.js';
import { createAI, aiThink, AI_LEVELS, peakLineup, fillHeroFor } from '../shared/engine/ai.js';
import { riftEvent } from './rift.js';
import { JUNGLE } from '../shared/config/jungle.js';
import { resolveStatic } from '../shared/engine/physics.js';
import { HEROES, HERO_LIST, DEFAULT_HERO, heroesForMode } from '../shared/config/heroes/index.js';
import { isBossMode, bossTierOf, BOSS_TACTICALS, CLEANER_TACTICALS, DEFAULT_BOSS_TAC, DEFAULT_CLEANER_TAC } from '../shared/config/bossMode.js';
import { normBossMap } from '../shared/config/bossLab.js';
import { pickBossBuff, switchReconDrone } from '../shared/engine/bossMode.js';
import { bossFillHero } from '../shared/engine/ai.js';
import { updateBossUi } from './bossUi.js';
import { onEventBoss } from './fxBoss.js';
import { MAPS } from '../shared/config/maps.js';
import { SPELLS, SPELL_LIST, DEFAULT_SPELL } from '../shared/config/spells.js';
import { ICONS } from './icons.js';
import { AUGMENT_BY_ID, isExclusive } from '../shared/config/augments.js';
import { C2S, S2C, RULES } from '../shared/protocol.js';
import { Net, resolveServerUrl } from './net.js';
import { Controls } from './controls.js';
import { Renderer, COLORS } from './render.js';
import { audio } from './audio.js';
import { onEvent2, SFX2 } from './fx2.js';
import { onEvent3, SFX3, HERO3 } from './fx3.js';
import { onEvent4, SFX4 } from './fx4.js';
import { onEvent5, SFX5, HERO5 } from './fx5.js';
Object.assign(audio, SFX2, SFX3, SFX4, SFX5);
import { buyItem, sellItem, fountainOf } from '../shared/engine/lane.js';
import { ITEMS, ITEM_BY_ID, RECOMMENDED, MAX_ITEMS, priceFor, fmtStat } from '../shared/config/items.js';
import { ECONOMY } from '../shared/config/economy.js';
import { LANE } from '../shared/config/lane.js';
import { JUNGLE5 } from '../shared/config/rift.js';

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const STATUS_NAME = { holyMark: '圣痕', devour: '吞噬', stun: '眩晕', knockup: '击飞', knockback: '击退', pull: '牵引', silence: '沉默', root: '定身', disarm: '缴械', slow: '减速', amp: '破甲', dot: '持续伤害', unstoppable: '霸体', untargetable: '不可选中', haste: '加速', tenacity: '韧性', dmgReduce: '减伤', rune: '锋芒', cleanseGrace: '净化', dmg: '伤害' };

// ---------------- 插值 ----------------
function lerpAngle(a, b, t) { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return a + d * t; }
function interp(a, b, t) {
  if (!a || !b || a === b) return b;
  t = Math.max(0, Math.min(1, t));
  const am = new Map(a.u.map(u => [u.id, u]));
  const pm = new Map(a.pr.map(p => [p.id, p]));
  const nm = a.n ? new Map(a.n.map(n => [n[0], n])) : null;
  return { ...b,
    ...(b.n && nm ? { n: b.n.map(nb => { const na = nm.get(nb[0]); if (!na || nb[1] >= 3) return nb; const c = nb.slice(); c[3] = na[3] + (nb[3] - na[3]) * t; c[4] = na[4] + (nb[4] - na[4]) * t; return c; }) } : null),
    u: b.u.map(ub => { const ua = am.get(ub.id); if (!ua || Math.hypot(ub.x - ua.x, ub.y - ua.y) > 260) return ub; return { ...ub, x: ua.x + (ub.x - ua.x) * t, y: ua.y + (ub.y - ua.y) * t, f: lerpAngle(ua.f, ub.f, t) }; }),
    pr: b.pr.map(pb => { const pa = pm.get(pb.id); return pa ? { ...pb, x: pa.x + (pb.x - pa.x) * t, y: pa.y + (pb.y - pa.y) * t } : pb; }),
  };
}

// ---------------- 会话 ----------------
class LocalSession {
  constructor(level, bestOf = 3, lane = false, peak = false, five = false, bossOpts = null) {
    const seed = (Math.random() * 2 ** 31) >>> 0;
    this.mode = 'ai'; this.mySlot = 0; this.myTeam = 0; this.level = level; this.bestOf = bestOf; this.lane = lane || five; this.five = !!five; this.bossMode = bossOpts ? bossOpts.mode : null; this.bossMapId = bossOpts ? normBossMap(bossOpts.bossMapId) : 'sanctum'; this.peak = !!((lane || five || this.bossMode) && peak);
    if (this.bossMode) {
      const tier = bossTierOf(this.bossMode);
      const N = tier.players, wantBoss = !!bossOpts.wantBoss;
      this.mySlot = wantBoss ? 0 : 1;
      this.myTeam = wantBoss ? 0 : 1;
      const players = Array.from({ length: N }, (_, s) => s === this.mySlot
        ? { name: '你', teamId: s === 0 ? 0 : 1, heroId: s === 0 ? 'yuanhe' : 'liehe' }
        : { name: (this.peak ? '巅峰AI · ' : 'AI · ') + (s === 0 ? 'Boss' : s), teamId: s === 0 ? 0 : 1, isAI: true });
      this.w = createWorld({ seed, mode: this.bossMode, bossMapId: this.bossMapId, players, offline: true, peakAI: this.peak });
      const used = new Set([players[this.mySlot].heroId]);
      this.ais = [];
      for (let s = 0; s < N; s++) {
        if (s === this.mySlot) continue;
        const hid = bossFillHero(s === 0, used, seed + s * 13);
        this.ais.push(createAI(this.peak ? 'hard' : level, s, seed + 7 * s, { heroId: hid, peak: this.peak }));
      }
      this.ai = this.ais[0];
    } else if (five) {
      // 5v5 峡谷：你 + 4 名 AI 队友 vs 5 名 AI；AI 按分路职责（上单 / 打野 / 中单 / 射手 / 辅助）选英雄
      const players = Array.from({ length: 10 }, (_, s) => s === 0 ? { name: '你', teamId: 0 } : { name: (s < 5 ? '队友' : '敌方') + ' · AI', teamId: s < 5 ? 0 : 1, isAI: true });
      this.w = createWorld({ seed, mode: '5v5', players });
      this.ais = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(s => createAI(this.peak ? 'hard' : level, s, seed + 7 * s, { heroId: fillHeroFor('5v5', s), peak: this.peak }));
      this.ai = this.ais[0];
    } else if (lane) {
      // 3v3：你 + 2 名 AI 队友 vs 3 名 AI；AI 队友自动选择与你不同的英雄
      const players = Array.from({ length: 6 }, (_, s) => s === 0 ? { name: '你', teamId: 0 } : { name: (s < 3 ? '队友' : '敌方') + ' · AI', teamId: s < 3 ? 0 : 1, isAI: true });
      this.w = createWorld({ seed, mode: '3v3', players });
      // 巅峰：双方所有 AI 都使用巅峰大脑（反应沿用「困难」，不额外强化躲技能）
      // 巅峰：敌方按 1-1-1 阵容（打野 + 前排/辅助 + 输出）组队
      this.lineupSeed = seed; const foe = this.peak ? peakLineup([], seed % 3) : null;
      this.ais = [1, 2, 3, 4, 5].map(s => createAI(this.peak ? 'hard' : level, s, seed + 7 * s, { heroId: foe && s >= 3 ? foe[s - 3] : HERO_LIST[(s + (s < 3 ? 0 : 1)) % HERO_LIST.length].id, peak: this.peak }));
      this.ai = this.ais[0];
    } else {
      this.w = createWorld({ seed, bestOf, players: [{ name: '你' }, { name: 'AI · ' + AI_LEVELS[level].name, isAI: true }] });
      this.ai = createAI(level, 1, seed + 7);
      this.ais = [this.ai];
    }
    this.acc = 0; this.cur = snapshot(this.w); this.prev = this.cur; this.pending = [];
  }
  update(dt, ctl) { this.acc += Math.min(dt, 0.1); while (this.acc >= DT) { this.acc -= DT; this.step(ctl); } }
  step(ctl) {
    const s = ctl.sample();
    setInput(this.w, this.mySlot, { ...s, acts: ctl.takeActs() });
    for (const ai of this.ais) setInput(this.w, ai.slot, aiThink(ai, this.w));
    tick(this.w);
    this.prev = this.cur; this.cur = snapshot(this.w);
    for (const e of drainEvents(this.w)) this.pending.push(e);
  }
  view() { return interp(this.prev, this.cur, this.acc / DT); }
  takeEvents() { const e = this.pending; this.pending = []; return e; }
  refresh() { this.cur = snapshot(this.w); this.prev = this.cur; }
  prep(passiveId, ready, spellId, heroId, tacId) {
    setPrep(this.w, this.mySlot, { heroId: heroId || DEFAULT_HERO, passiveId, spellId, tacId, ready });
    if (this.bossMode && ready) {
      for (const ai of this.ais) {
        const hid = ai.heroId || (ai.slot === 0 ? 'yuanhe' : 'liehe');
        setPrep(this.w, ai.slot, { heroId: hid, passiveId: HEROES[hid].passives[0].id, ready: true });
      }
    }
    if (this.five) {                       // 5v5：队友按职责补位，避开你的英雄
      const mine = this.w.players[0].heroId, roles = [1, 2, 3, 4].map(s => fillHeroFor('5v5', s));
      const pool = [fillHeroFor('5v5', 0), ...roles].filter(id => id !== mine).concat(HERO_LIST.map(h => h.id).filter(id => id !== mine));
      const used = new Set([mine]);
      [1, 2, 3, 4].forEach(s => { const want = roles[s - 1] !== mine ? roles[s - 1] : pool.find(id => !used.has(id) && !roles.includes(id)); used.add(want); if (this.w.players[s].heroId !== want) setPrep(this.w, s, { heroId: want }); });
    } else if (this.lane) {                       // 队友 AI：与你的英雄互补
      const mine = this.w.players[0].heroId;
      const others = this.peak ? peakLineup([mine], this.lineupSeed % 3).filter(id => id !== mine) : HERO_LIST.map(h => h.id).filter(id => id !== mine);
      [1, 2].forEach((s, i) => { if (this.w.players[s].heroId !== others[i]) setPrep(this.w, s, { heroId: others[i] }); });
    }
    this.refresh();
  }
  shop(op, arg) { if (op === 'buy') buyItem(this.w, 0, arg); else sellItem(this.w, 0, arg); this.refresh(); }
  recall() { app.ctl.acts.push({ slot: 'rc', ax: 0, ay: 0, seq: app.ctl.seq++ }); }
  pick(id) { pickAugment(this.w, 0, id); this.refresh(); }
  reroll() { rerollAugment(this.w, this.mySlot); this.refresh(); }
  pickBossBuff(id) { pickBossBuff(this.w, this.mySlot, id); this.refresh(); }
  switchDrone(idx) { switchReconDrone(this.w, idx < 0 ? ((this.w.boss ? (this.w.boss.activeDrone + 1) % 5 : 0)) : idx); this.refresh(); }
  close() {}
}

class RemoteSession {
  constructor(net, start) {
    this.net = net; this.mode = 'pvp'; this.mySlot = start.slot; this.myTeam = start.team; this.code = start.code; this.bo = start.bo || 3; this.lane = start.mode === '3v3' || start.mode === '5v5'; this.five = start.mode === '5v5'; this.bossMode = isBossMode(start.mode) ? start.mode : null; this.bossMapId = start.bossMapId || 'sanctum';
    this.snaps = []; this.pending = []; this.sendAcc = 0; this.own = null; this.lastSample = null; this.closed = false;
    net.on(S2C.SNAP, m => this.onSnap(m));
  }
  onSnap(m) {
    if (this.closed) return;
    m.s.recv = performance.now();
    this.snaps.push(m.s); if (this.snaps.length > 40) this.snaps.shift();
    for (const e of m.ev || []) this.pending.push(e);
  }
  update(dt, ctl) {
    this.sendAcc += dt;
    if (this.sendAcc >= 1 / 30) {
      this.sendAcc = Math.min(this.sendAcc - 1 / 30, 1 / 30);
      const s = ctl.sample(); this.lastSample = s;
      this.net.send({ type: C2S.INPUT, mx: +s.mx.toFixed(3), my: +s.my.toFixed(3), ax: +s.ax.toFixed(3), ay: +s.ay.toFixed(3), acts: ctl.takeActs() });
    }
  }
  view(now) {
    if (!this.snaps.length) return null;
    const latest = this.snaps[this.snaps.length - 1];
    const est = latest.t + (now - latest.recv) / 1000 * 30;
    const rt = est - 3;                          // 约 100ms 插值延迟
    let v = latest;
    for (let i = this.snaps.length - 1; i > 0; i--) {
      const a = this.snaps[i - 1], b = this.snaps[i];
      if (a.t <= rt && rt <= b.t) { v = interp(a, b, (rt - a.t) / Math.max(1, b.t - a.t)); break; }
    }
    if (v === latest) v = { ...latest, u: latest.u.map(u => ({ ...u })) };
    // 自己：基于最新快照的轻量预测 + 柔和校正（无硬拉回）
    const lu = latest.u.find(u => u.s === this.mySlot);
    const vu = lu && v.u.find(u => u.id === lu.id);
    if (lu && vu) {
      let tx = lu.x, ty = lu.y;
      const mv = this.lastSample;
      if (lu.cmv && !lu.c && !lu.mv && mv && latest.ph === 'round') {
        const ext = Math.min(0.12, (now - latest.recv) / 1000 + this.net.rtt / 2000);
        const tmp = { x: tx + mv.mx * lu.ms * ext, y: ty + mv.my * lu.ms * ext, radius: lu.r };
        resolveStatic(this.five ? MAPS.rift : this.lane ? MAPS.twinLanes : MAPS.shatterRing, tmp); tx = tmp.x; ty = tmp.y;
      }
      if (!this.own || this.own.id !== lu.id || Math.hypot(tx - this.own.x, ty - this.own.y) > 180) this.own = { id: lu.id, x: tx, y: ty };
      else { const k = lu.mv ? 0.55 : 0.32; this.own.x += (tx - this.own.x) * k; this.own.y += (ty - this.own.y) * k; }
      Object.assign(vu, { ...lu, x: this.own.x, y: this.own.y });
    }
    return v;
  }
  takeEvents() { const e = this.pending; this.pending = []; return e; }
  prep(passiveId, ready, spellId, heroId, tacId) { this.net.send({ type: C2S.PREP, heroId: heroId || DEFAULT_HERO, passiveId, spellId, tacId, ready }); }
  shop(op, arg) { this.net.send(op === 'buy' ? { type: C2S.SHOP, op, id: arg } : { type: C2S.SHOP, op, idx: arg }); }
  recall() { app.ctl.acts.push({ slot: 'rc', ax: 0, ay: 0, seq: app.ctl.seq++ }); }
  pick(id) { this.net.send({ type: C2S.AUG_PICK, id }); }
  reroll() { this.net.send({ type: C2S.AUG_REROLL }); }
  close() { if (!this.closed) { this.closed = true; this.net.send({ type: C2S.LEAVE }); } }
}

// ---------------- 应用 ----------------
const app = {
  session: null, level: 'normal', selPassive: null, uiKey: '', hudKey: '', lastView: null, hitstopUntil: 0,
  debug: { open: false, hitbox: false }, log: [], mm: null, exitArmed: 0, wsConnectedOnce: false,
};
window.__ca = app;
const canvas = $('#cv');
const rnd = new Renderer(canvas);
const ctl = new Controls($('#controls'), canvas);
app.ctl = ctl;
ctl.setLoadout(HEROES[DEFAULT_HERO], DEFAULT_SPELL);
ctl.setEnabled(false);
const net = new Net(resolveServerUrl());
app.net = net;

function toast(msg, ms = 2200) {
  const el = $('#toast'); el.textContent = msg; el.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), ms);
}
function banner(text, sub = '', cls = '') {
  const el = $('#banner');
  el.className = 'banner show ' + cls;
  el.innerHTML = `<b>${esc(text)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}`;
  clearTimeout(banner.t); banner.t = setTimeout(() => el.classList.remove('show'), 1400);
}

// ---------- 网络状态 ----------
function renderServerStatus() {
  const el = $('#srv');
  const s = net.status;
  const rtt = Math.round(net.rtt);
  el.className = 'status ' + (s === 'open' ? 'ok' : s === 'connecting' ? 'wait' : 'bad');
  el.querySelector('span').textContent = s === 'open' ? `服务器已连接 · 延迟 ${rtt || '--'} ms` : s === 'connecting' ? '正在连接服务器…' : '服务器暂不可用（AI 训练仍可离线游玩）';
  $('#net-dot').className = 'dot ' + (s === 'open' ? 'ok' : 'bad');
  $('#net-txt').textContent = app.session && app.session.mode === 'pvp' ? (s === 'open' ? rtt + 'ms' : '断开') : '离线训练';
}
net.onStatus = s => { if (s === 'open') app.wsConnectedOnce = true; renderServerStatus(); };
setInterval(renderServerStatus, 2000);
net.on(S2C.PONG, () => renderServerStatus());
net.on(S2C.QUEUED, () => setMM('queue'));
net.on(S2C.ROOM, m => { app.room = m; setMM('room', m.code + (m.mode === '3v3' || m.mode === '5v5' ? ' · ' + m.mode : m.bo ? ' · BO' + m.bo : '')); });
net.on(S2C.CANCELLED, () => setMM(null));
net.on(S2C.ERROR, m => { toast(m.msg); setMM(null); });
net.on(S2C.START, m => { setMM(null); startSession(new RemoteSession(net, m)); toast('匹配成功！房间 ' + m.code); });
net.on(S2C.OPP_LEFT, () => toast('对手已离开对局'));
net.connect();

function setMM(kind, code) {
  app.mm = kind;
  const el = $('#mm');
  if (!kind) { el.innerHTML = ''; el.classList.remove('show'); return; }
  el.classList.add('show');
  el.innerHTML = kind === 'queue' ? '<i class="spin"></i>正在匹配对手… <button class="link" data-act="cancel">取消</button>'
    : app.room && isBossMode(app.room.mode) ? `房间码 <b class="code">${esc(code)}</b> Boss 房（${app.room.bossMapId === 'lab' ? '实验室' : '圣坛'}）${app.room.n}/${bossTierOf(app.room.mode).players} 人 <button class="btn sm" data-act="role-boss">我要当 Boss</button> ${app.room.host ? '<button class="btn primary sm" data-act="start3">开始（AI 补位）</button>' : '等待房主开始…'} <button class="link" data-act="cancel">取消</button>`
    : app.room && (app.room.mode === '3v3' || app.room.mode === '5v5') ? `房间码 <b class="code">${esc(code)}</b> ${app.room.n}/${app.room.mode === '5v5' ? 10 : 6} 人 ${app.room.host ? '<button class="btn primary sm" data-act="start3">开始（AI 补位）</button>' : '等待房主开始…'} <button class="link" data-act="cancel">取消</button>`
    : `房间码 <b class="code">${esc(code)}</b> 等待好友加入… <button class="link" data-act="cancel">取消</button>`;
}
function needNet() { if (!net.open) { toast('未连接到服务器，请稍后重试'); return false; } return true; }

// ---------- 大厅 ----------
$('#ai-level').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  app.level = b.dataset.lv;
  for (const x of $('#ai-level').children) x.classList.toggle('on', x === b);
});
for (const id of ['#bo-ai', '#bo-net']) $(id).addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  app[id === '#bo-ai' ? 'boAi' : 'boNet'] = +b.dataset.bo;
  for (const x of $(id).children) x.classList.toggle('on', x === b);
});
$('#btn-ai').addEventListener('click', () => startSession(new LocalSession(app.level, app.boAi || 3)));
$('#btn-quick').addEventListener('click', () => { if (needNet()) net.send({ type: C2S.QUEUE, mode: '1v1' }); });
$('#btn-create').addEventListener('click', () => { if (needNet()) net.send({ type: C2S.CREATE, bo: app.boNet || 3 }); });
$('#btn-join').addEventListener('click', () => {
  const code = $('#room-code').value.trim().toUpperCase();
  if (!/^[A-Z0-9]{4}$/.test(code)) { toast('请输入 4 位房间码'); return; }
  if (needNet()) net.send({ type: C2S.JOIN, code });
});
$('#mm').addEventListener('click', e => { if (e.target.dataset.act === 'cancel') net.send({ type: C2S.CANCEL }); else if (e.target.dataset.act === 'start3') net.send({ type: C2S.START_ROOM }); else if (e.target.dataset.act === 'role-boss') net.send({ type: C2S.BOSS_ROLE, role: 'boss' }); });
$('#lane-ai').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  app.peak = b.dataset.pk === '1';
  for (const x of $('#lane-ai').children) x.classList.toggle('on', x === b);
});
$('#btn-3v3-ai').addEventListener('click', () => startSession(new LocalSession(app.level, 3, true, app.peak)));
$('#rift-ai').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  app.peak5 = b.dataset.pk === '1';
  for (const x of $('#rift-ai').children) x.classList.toggle('on', x === b);
});
$('#btn-5v5-ai').addEventListener('click', () => startSession(new LocalSession(app.level, 3, false, app.peak5, true)));
$('#btn-5v5-create').addEventListener('click', () => { if (needNet()) { $('#mm').scrollIntoView({ block: 'nearest' }); net.send({ type: C2S.CREATE, mode: '5v5' }); } });
app.bossMode = 'boss5'; app.bossSide = 'boss'; app.peakBoss = false; app.bossMap = 'sanctum';
$('#boss-map').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; app.bossMap = b.dataset.mp; for (const x of $('#boss-map').children) x.classList.toggle('on', x === b); });
$('#boss-size').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; app.bossMode = b.dataset.bm; for (const x of $('#boss-size').children) x.classList.toggle('on', x === b); });
$('#boss-side').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; app.bossSide = b.dataset.bs; for (const x of $('#boss-side').children) x.classList.toggle('on', x === b); });
$('#boss-ai').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; app.peakBoss = b.dataset.pk === '1'; for (const x of $('#boss-ai').children) x.classList.toggle('on', x === b); });
$('#btn-boss-ai').addEventListener('click', () => startSession(new LocalSession(app.level, 3, false, app.peakBoss, false, { mode: app.bossMode, wantBoss: app.bossSide === 'boss', bossMapId: app.bossMap })));
$('#btn-boss-create').addEventListener('click', () => { if (needNet()) { $('#mm').scrollIntoView({ block: 'nearest' }); net.send({ type: C2S.CREATE, mode: app.bossMode, bossMapId: app.bossMap, peakAI: app.peakBoss, wantBoss: app.bossSide === 'boss' }); } });
$('#btn-score').addEventListener('click', () => toggleScore());
addEventListener('keydown', e => { if (e.key === 'Tab' && app.session && app.session.five) { e.preventDefault(); if (!e.repeat) toggleScore(); } });
$('#btn-3v3-create').addEventListener('click', () => { if (needNet()) { $('#mm').scrollIntoView({ block: 'nearest' }); net.send({ type: C2S.CREATE, mode: '3v3' }); } });

function startSession(s) {
  if (app.session) app.session.close();
  app.session = s; app.selPassive = null; app.selSpell = null; app.selHero = null; app.selTac = null; app.uiKey = ''; app.hudKey = ''; app.log = []; app.lastView = null;
  rnd.fx = []; rnd.nums = []; rnd.trails.clear();
  document.body.classList.add('in-game');
  $('#lobby').classList.add('hidden');
  $('#hud').classList.remove('hidden');
  $('#debug').classList.toggle('hidden', s.mode !== 'ai');
  $('#debug').classList.add('collapsed');
  $('#dbg-cd').checked = false; $('#dbg-hit').checked = false; app.debug.hitbox = false;
  const bMode = s.bossMode || (s.w && isBossMode(s.w.mode) ? s.w.mode : null);
  $('#hud-mode').textContent = bMode ? (`Boss 讨伐 ${bossTierOf(bMode).label} · ${s.bossMapId === 'lab' ? '实验室' : '圣坛'} · ` + (s.mode === 'ai' ? (s.peak ? '巅峰人机' : '普通人机') : '在线 ' + (s.code || ''))) : s.five ? (s.mode === 'ai' ? '5v5 峡谷 · ' + (s.peak ? '巅峰人机' : '普通人机') : '5v5 在线 · ' + (s.code || '')) : s.lane ? (s.mode === 'ai' ? '3v3 双线 · ' + (s.peak ? '巅峰人机' : AI_LEVELS[s.level].name) : '3v3 在线 · ' + (s.code || '')) : s.mode === 'ai' ? '1v1 训练 · ' + AI_LEVELS[s.level].name : '1v1 在线 · ' + (s.code || '');
  if (!s.lane && !bMode && (s.w || s.bo)) $('#hud-mode').textContent += ' · BO' + (s.w ? s.w.match.bo : s.bo);
  $('#lane-hud').classList.toggle('hidden', !s.lane); closeShop(); app.laneKey = '';
  $('#btn-score').classList.toggle('hidden', !s.five); closeScore();
  $('#debug').classList.toggle('hidden', s.mode !== 'ai' || !!s.lane);
  renderServerStatus();
}
function backToLobby() {
  if (app.session) app.session.close();
  app.session = null;
  ctl.setEnabled(false);
  document.body.classList.remove('in-game');
  $('#lobby').classList.remove('hidden');
  $('#hud').classList.add('hidden');
  $('#debug').classList.add('hidden');
  $('#lane-hud').classList.add('hidden'); closeShop(); closeScore();
  $('#overlay').innerHTML = ''; $('#overlay').className = '';
  app.uiKey = '';
}
$('#btn-exit').addEventListener('click', () => {
  const ph = app.lastView && app.lastView.ph;
  if (ph === 'matchEnd' || performance.now() - app.exitArmed < 2500) { backToLobby(); return; }
  app.exitArmed = performance.now(); toast('再次点击退出对局');
});

// ---------- 调试面板（仅 AI 训练） ----------
$('#debug .dbg-toggle').addEventListener('click', () => {
  const d = $('#debug'); d.classList.toggle('collapsed');
  $('#debug .dbg-toggle').textContent = d.classList.contains('collapsed') ? '调试 ▸' : '调试 ▾';
});
$('#dbg-cd').addEventListener('change', e => { if (app.session?.w) app.session.w.debug.infiniteCd = e.target.checked; });
$('#dbg-hit').addEventListener('change', e => { app.debug.hitbox = e.target.checked; });
$('#dbg-reset').addEventListener('click', () => {
  const s = app.session; if (!s?.w) return;
  const m = s.w.match;
  if (['round', 'countdown', 'roundEnd'].includes(m.phase)) { debugResetRound(s.w); s.refresh(); pushLog('回合已重置'); }
});
function pushLog(text) {
  const t = app.lastView ? app.lastView.rt.toFixed(1) : '0.0';
  app.log.unshift(`[${t}s] ${text}`); app.log.length = Math.min(app.log.length, 12);
  if (!$('#debug').classList.contains('collapsed')) $('#dbg-log').innerHTML = app.log.map(l => `<div>${esc(l)}</div>`).join('');
}

// ---------- 事件 -> 视觉反馈 ----------
function unitName(v, id) { const u = v.u.find(x => x.id === id); if (!u) return '?'; return u.s === app.session.mySlot ? '你' : '对手'; }
function sfxFor(e, v, s) {
  const mineId = id => { const u = v.u.find(x => x.id === id); return !!u && u.s === s.mySlot; };
  switch (e.e) {
    case 'swing': audio.sfx('swing', e.cb, mineId(e.u)); break;
    case 'cast': {
      const cu = v.u.find(x => x.id === e.u);
      if (cu && cu.h === 'shengshe') { if (e.slot === 's1') audio.sfx('aegis', 0, mineId(e.u)); else if (e.slot === 's3') audio.sfx('beamCharge', 0, mineId(e.u)); break; }
      if (cu && (cu.h === 'yesuo' || cu.h === 'panyue' || HERO3.has(cu.h))) break;
      if (cu && cu.h === 'tuntian') { if (e.slot === 's1') audio.sfx('ttCharge', 0, mineId(e.u)); else if (e.slot === 's3') audio.sfx('flame', 0, mineId(e.u)); break; }
      if (e.slot === 's2') audio.sfx('stance', 0, mineId(e.u)); else if (e.slot === 's3') audio.sfx('charge', 0, mineId(e.u)); break;
    }
    case 'roar': audio.sfx('roar', e.k, mineId(e.u)); break;
    case 'arrow': audio.sfx('arrow', 0, mineId(e.u)); break;
    case 'split': audio.sfx('split', 0, mineId(e.u)); break;
    case 'aegisBreak': audio.sfx('aegisBreak', 0, true); break;
    case 'aegisEnd': audio.sfx('aegisEnd', 0, mineId(e.u)); break;
    case 'leap': audio.sfx('leap', 0, mineId(e.u)); break;
    case 'sigil': audio.sfx('sigil', 0, true); break;
    case 'beam': audio.sfx('beam', 0, true); break;
    case 'holyStack': audio.sfx('holyStack', 0, mineId(e.s)); break;
    case 'holyBurst': audio.sfx('holyBurst', 0, true); break;
    case 'parry': audio.sfx('clang', 0, true); break;
    case 'tongue': audio.sfx('tongue', 0, mineId(e.u)); break;
    case 'tongueHit': audio.sfx('tongueHit', 0, true); break;
    case 'devour': audio.sfx('gulp', 0, true); break;
    case 'spit': audio.sfx('spit', 0, true); break;
    case 'spitLand': audio.sfx('spitLand', 0, true); break;
    case 'refineFull': if (mineId(e.u)) audio.sfx('refine', 0, true); break;
    case 'dash': audio.sfx('dash', 0, mineId(e.u)); break;
    case 'spell': audio.sfx(e.id, 0, mineId(e.u)); break;
    case 'redirect': audio.sfx('redirect', 0, mineId(e.u)); break;
    case 'heal': if (mineId(e.u)) audio.sfx('heal', 0, true); break;
    case 'refund': audio.sfx('pierce', 0, mineId(e.u)); break;
    case 'wave': audio.sfx('wave', 0, mineId(e.u)); break;
    case 'slash': if (e.k === 'counter') audio.sfx('counterSlash', 0, mineId(e.u)); else audio.sfx('stanceMiss', 0, mineId(e.u)); break;
    case 'counter': audio.sfx('clang', 0, true); break;
    case 'wallSlam': audio.sfx('wallSlam', 0, true); break;
    case 'dmg': if (e.a > 0) { if (e.k === 'devour') audio.sfx('digest', 0, true); else if (e.k === 'burn') audio.sfx('burn', 0, mineId(e.u) || mineId(e.s)); else audio.sfx('hit', e.k, mineId(e.u) || mineId(e.s)); } break;
    case 'status':
      if (e.st === 'knockback') audio.sfx('knockback', 0, mineId(e.u));
      else if (e.st === 'knockup') audio.sfx('knockup', 0, mineId(e.u));
      else if (e.st === 'amp') audio.sfx('shred', 0, mineId(e.u));
      break;
    case 'windStack': audio.sfx('stack', e.n, mineId(e.u)); break;
    case 'windBurst': audio.sfx('burst', 0, mineId(e.u)); break;
    case 'shield': audio.sfx('shield', 0, mineId(e.u)); break;
    case 'runePick': audio.sfx('rune', 0, mineId(e.u)); break;
    case 'runeSpawn': audio.sfx('runeSpawn', 0, true); break;
    case 'immune': audio.sfx('immune', 0, mineId(e.u)); break;
    case 'interrupt': audio.sfx('interrupt', 0, mineId(e.u)); break;
    case 'death': audio.sfx('death', 0, true); break;
    case 'roundStart': audio.sfx('roundStart', 0, true); break;
    case 'fight': audio.sfx('fight', 0, true); break;
    case 'roundEnd': if (e.win >= 0) audio.sfx(e.win === s.myTeam ? 'win' : 'lose', 0, true); break;
  }
}
function handleEvents(v, evs) {
  const s = app.session, me = v.u.find(u => u.s === s.mySlot);
  const pos = id => v.u.find(u => u.id === id);
  const teamCol = u => (u && u.tm === s.myTeam ? COLORS.ally : COLORS.enemy);
  for (const e of evs) {
    sfxFor(e, v, s);
    onEvent2(rnd, e, v, s, audio);
    onEvent3(rnd, e, v, s, audio);
    onEvent4(rnd, e, v, s, audio);
    onEvent5(rnd, e, v, s, audio);
    onEventBoss(rnd, e, v, s);
    switch (e.e) {
      case 'dmg': {
        const jitter = (Math.random() - 0.5) * 24;
        if (e.a > 0) {
          const map = { magic: ['#fde68a', 16, ''], devour: ['#f472b6', 15, ''], burn: ['#fb923c', 13, ''], phys: [COLORS.white, 16, ''], true: [COLORS.true, 17, '✦'], exec: [COLORS.exec, 23, ''], slam: [COLORS.gold, 21, ''], zone: [COLORS.zoneDmg, 13, ''] };
          const [col, size, pre] = map[e.k] || map.phys;
          rnd.addNum({ x: e.x, y: e.y, text: pre + e.a + (e.k === 'exec' ? '!' : ''), col, size, dur: e.k === 'zone' ? 650 : 850, dx: jitter, dy: 0 });
        }
        if (e.ab > 0) rnd.addNum({ x: e.x, y: e.y, text: '盾 -' + e.ab, col: '#cbd5e1', size: 13, dur: 800, dx: jitter + 18, dy: -14 });
        if (e.k !== 'zone') rnd.addFx({ type: 'spark', x: e.x, y: e.y, col: e.k === 'slam' ? COLORS.gold : '#f8fafc', dur: 260, seed: Math.random() * 6 });
        break;
      }
      case 'swing': { const u = pos(e.u); if (u) rnd.addFx({ type: 'slash', x: u.x, y: u.y, ang: Math.atan2(e.ay, e.ax), r: e.r, cone: 110, col: teamCol(u), big: e.cb === 2, dur: 220 }); break; }
      case 'slash': {
        const u = pos(e.u); if (!u) break;
        rnd.addFx({ type: 'slash', x: u.x, y: u.y, ang: Math.atan2(e.ay, e.ax), r: e.r, cone: 120, col: e.k === 'counter' ? COLORS.gold : '#e2e8f0', big: e.k === 'counter', dur: e.k === 'counter' ? 320 : 240 });
        if (e.k === 'counter') { rnd.addFx({ type: 'flash', x: u.x, y: u.y, r: 90, col: COLORS.gold, dur: 220 }); rnd.shake = Math.max(rnd.shake, 5); }
        break;
      }
      case 'wallSlam': {
        rnd.addFx({ type: 'ring', x: e.x, y: e.y, r0: 8, r1: 95, col: COLORS.gold, lw: 5, dur: 420 });
        rnd.addFx({ type: 'spark', x: e.x, y: e.y, col: COLORS.gold, dur: 360, seed: 0.3 });
        rnd.addNum({ x: e.x, y: e.y - 20, text: '撞墙!', col: COLORS.gold, size: 15, dur: 900, dx: 0, dy: -18 });
        rnd.shake = Math.max(rnd.shake, 11);
        app.hitstopUntil = performance.now() + 35;
        if (s.mode === 'ai') pushLog(`${unitName(v, e.u)} 撞上${e.k === 'wall' ? '外墙' : '石柱'}（${e.v}px/s）`);
        break;
      }
      case 'windStack': { const u = pos(e.u); if (u) rnd.addFx({ type: 'ring', x: u.x, y: u.y, r0: 20, r1: 46, col: '#5eead4', lw: 2, dur: 300 }); break; }
      case 'windBurst': { const t = pos(e.t); if (t) { rnd.addFx({ type: 'ring', x: t.x, y: t.y, r0: 10, r1: 80, col: '#2dd4bf', lw: 4, dur: 380 }); } break; }
      case 'stillWater': { const u = pos(e.u); if (u) rnd.addFx({ type: 'ring', x: u.x, y: u.y, r0: 46, r1: 26, col: '#e2e8f0', lw: 3, dur: 360 }); if (u && u.s === s.mySlot) rnd.addNum({ x: u.x, y: u.y, text: '止水', col: '#e2e8f0', size: 13, dur: 800, dx: 0, dy: -10 }); break; }
      case 'shield': break;
      case 'flash': {
        rnd.addFx({ type: 'trail', x0: e.x0, y0: e.y0, x1: e.x1, y1: e.y1, col: '#fbbf24', dur: 420 });
        rnd.addFx({ type: 'ring', x: e.x0, y: e.y0, r0: 10, r1: 60, col: '#fbbf24', lw: 3, dur: 300 });
        rnd.addFx({ type: 'ring', x: e.x1, y: e.y1, r0: 56, r1: 14, col: '#fde68a', lw: 3, dur: 300 });
        rnd.shake = Math.max(rnd.shake, 2); break;
      }
      case 'redirect': {
        rnd.addFx({ type: 'redirect', x0: e.x0, y0: e.y0, x: e.x, y: e.y, ax: e.ax, ay: e.ay, dur: 600 });
        const u = pos(e.u); if (u && u.s === s.mySlot) rnd.addNum({ x: e.x, y: e.y, text: '改向!', col: '#fde68a', size: 14, dur: 700, dx: 0, dy: -26 });
        break;
      }
      case 'spell': {
        const sp = SPELLS[e.id]; if (!sp) break;
        const u = pos(e.u); if (!u) break;
        if (e.id === 'frenzy') { rnd.addFx({ type: 'ring', x: u.x, y: u.y, r0: 20, r1: 120, col: '#f97316', lw: 5, dur: 450 }); rnd.addFx({ type: 'flash', x: u.x, y: u.y, r: 80, col: '#ef4444', dur: 300 }); rnd.shake = Math.max(rnd.shake, 5); }
        else if (e.id === 'weaken') { rnd.addFx({ type: 'ring', x: u.x, y: u.y, r0: 20, r1: 350, col: '#a78bfa', lw: 5, dur: 650 }); }
        else if (e.id === 'cleanse') { rnd.addFx({ type: 'ring', x: u.x, y: u.y, r0: 10, r1: 130, col: '#67e8f9', lw: 4, dur: 500 }); rnd.addFx({ type: 'ring', x: u.x, y: u.y, r0: 6, r1: 90, col: '#f8fafc', lw: 3, dur: 380 }); rnd.addFx({ type: 'flash', x: u.x, y: u.y, r: 70, col: '#67e8f9', dur: 260 }); }
        else if (e.id === 'sprint') { rnd.addFx({ type: 'ring', x: u.x, y: u.y, r0: 14, r1: 80, col: '#2dd4bf', lw: 3, dur: 360 }); }
        if (e.id !== 'flash') rnd.addNum({ x: u.x, y: u.y, text: sp.name, col: sp.color, size: 15, dur: 800, dx: 0, dy: -22 });
        if (s.mode === 'ai') pushLog(`${unitName(v, e.u)} 释放 ${sp.name}`);
        break;
      }
      case 'split': rnd.addFx({ type: 'ring', x: e.x, y: e.y, r0: 6, r1: 34, col: '#fde68a', lw: 2.5, dur: 260 }); break;
      case 'aegis': { const u = pos(e.u); if (u) { rnd.addFx({ type: 'ring', x: u.x, y: u.y, r0: 70, r1: 34, col: '#bfdbfe', lw: 4, dur: 360 }); rnd.addFx({ type: 'flash', x: u.x, y: u.y, r: 60, col: '#fde68a', dur: 220 }); } break; }
      case 'aegisBreak': {
        rnd.addFx({ type: 'ring', x: e.x, y: e.y, r0: 34, r1: 90, col: '#bfdbfe', lw: 3, dur: 380 });
        rnd.addFx({ type: 'spark', x: e.x, y: e.y, col: '#bfdbfe', dur: 360, seed: 2.2 });
        rnd.addNum({ x: e.x, y: e.y, text: '圣盾破碎', col: '#93c5fd', size: 14, dur: 900, dx: 0, dy: -38 });
        break;
      }
      case 'aegisEnd': { const u = pos(e.u); if (u) { rnd.addFx({ type: 'ring', x: u.x, y: u.y, r0: 36, r1: 76, col: '#fde68a', lw: 2.5, dur: 420 }); if (u.s === s.mySlot) rnd.addNum({ x: u.x, y: u.y, text: '圣盾完好 · 返还冷却', col: '#fde68a', size: 13, dur: 950, dx: 0, dy: -38 }); } break; }
      case 'leap': rnd.addFx({ type: 'ring', x: e.x, y: e.y, r0: 16, r1: 60, col: '#5eead4', lw: 3, dur: 300 }); break;
      case 'sigil': {
        rnd.addFx({ type: 'ring', x: e.x, y: e.y, r0: e.r * 0.4, r1: e.r * 1.15, col: '#fde68a', lw: 5, dur: 380 });
        rnd.addFx({ type: 'flash', x: e.x, y: e.y, r: e.r, col: '#5eead4', dur: 240 });
        break;
      }
      case 'beam': {
        rnd.addFx({ type: 'beam', x: e.x0, y: e.y0, x0: e.x0, y0: e.y0, x1: e.x1, y1: e.y1, w: HEROES.shengshe.skills[2].width, dur: 460 });
        rnd.addFx({ type: 'flash', x: e.x0, y: e.y0, r: 70, col: '#fde68a', dur: 220 });
        rnd.shake = Math.max(rnd.shake, 6); break;
      }
      case 'holyBurst': {
        rnd.addFx({ type: 'ring', x: e.x, y: e.y, r0: 10, r1: 80, col: '#fde68a', lw: 5, dur: 380 });
        rnd.addFx({ type: 'spark', x: e.x, y: e.y, col: '#fef3c7', dur: 360, seed: 3.3 });
        break;
      }
      case 'parry': { const u = pos(e.u); if (u) rnd.addNum({ x: u.x, y: u.y, text: '格挡!', col: '#fbbf24', size: 15, dur: 800, dx: 0, dy: -36 }); break; }
      case 'roar': {
        rnd.addFx({ type: 'ring', x: e.x, y: e.y, r0: 20, r1: e.r, col: '#f59e0b', lw: 7, dur: 380 });
        rnd.addFx({ type: 'ring', x: e.x, y: e.y, r0: 10, r1: e.r * 0.8, col: '#c084fc', lw: 4, dur: 460 });
        rnd.addFx({ type: 'ring', x: e.x, y: e.y, r0: e.r * 0.4, r1: e.r * 1.05, col: '#fde68a', lw: 2, dur: 520 });
        rnd.addFx({ type: 'flash', x: e.x, y: e.y, r: e.r * 0.7, col: '#f59e0b', dur: 220 });
        rnd.shake = Math.max(rnd.shake, 6 + 8 * e.k); break;
      }
      case 'chargeCancel': { const u = pos(e.u); if (u) rnd.addFx({ type: 'ring', x: u.x, y: u.y, r0: 60, r1: 20, col: '#94a3b8', lw: 2, dur: 260 }); break; }
      case 'tongueHit': rnd.addFx({ type: 'spark', x: e.x, y: e.y, col: '#f472b6', dur: 300, seed: 1.1 }); rnd.addFx({ type: 'ring', x: e.x, y: e.y, r0: 34, r1: 12, col: '#f472b6', lw: 3, dur: 300 }); break;
      case 'devour': {
        const u = pos(e.u); if (!u) break;
        rnd.addFx({ type: 'ring', x: u.x, y: u.y, r0: 110, r1: 26, col: '#f472b6', lw: 5, dur: 360 });
        rnd.addFx({ type: 'flash', x: u.x, y: u.y, r: 70, col: '#c084fc', dur: 260 });
        rnd.shake = Math.max(rnd.shake, 5);
        if (s.mode === 'ai') pushLog(`${unitName(v, e.u)} 吞噬了 ${unitName(v, e.t)}`);
        break;
      }
      case 'spit': rnd.addFx({ type: 'spitArc', x: e.x0, y: e.y0, x0: e.x0, y0: e.y0, x1: e.x1, y1: e.y1, dur: 300 }); rnd.addFx({ type: 'ring', x: e.x1, y: e.y1, r0: 20, r1: 60, col: '#f472b6', lw: 2, dur: 300 }); break;
      case 'spitLand': {
        rnd.addFx({ type: 'ring', x: e.x, y: e.y, r0: 10, r1: e.r * 1.4, col: '#f472b6', lw: 6, dur: 420 });
        rnd.addFx({ type: 'ring', x: e.x, y: e.y, r0: 6, r1: e.r, col: '#facc15', lw: 3, dur: 520 });
        rnd.addFx({ type: 'spark', x: e.x, y: e.y, col: '#f472b6', dur: 360, seed: 0.5 });
        rnd.shake = Math.max(rnd.shake, 8); break;
      }
      case 'refineFull': { const u = pos(e.u); if (u) { rnd.addFx({ type: 'ring', x: u.x, y: u.y, r0: 30, r1: 70, col: '#fbbf24', lw: 3, dur: 420 }); if (u.s === s.mySlot) rnd.addNum({ x: u.x, y: u.y, text: '炼化满', col: '#fbbf24', size: 13, dur: 800, dx: 0, dy: -34 }); } break; }
      case 'heal': { const u = pos(e.u); if (u) rnd.addNum({ x: u.x, y: u.y, text: '+' + e.a, col: '#4ade80', size: 14, dur: 700, dx: -16, dy: -10 }); break; }
      case 'dash': { const u = pos(e.u); if (u) rnd.addFx({ type: 'ring', x: u.x, y: u.y, r0: 12, r1: 40, col: teamCol(u), lw: 2, dur: 240 }); break; }
      case 'refund': { const u = pos(e.u); if (u && u.s === s.mySlot) rnd.addNum({ x: u.x, y: u.y, text: '冷却返还', col: '#5eead4', size: 12, dur: 700, dx: 0, dy: -20 }); break; }
      case 'immune': { const u = pos(e.u); if (u && e.st !== 'slow') rnd.addNum({ x: u.x, y: u.y, text: '免疫', col: '#fde68a', size: 13, dur: 700, dx: 14, dy: -6 }); if (s.mode === 'ai') pushLog(`${unitName(v, e.u)} 免疫 ${STATUS_NAME[e.st] || e.st}`); break; }
      case 'status': if (s.mode === 'ai' && !['haste', 'tenacity', 'dmgReduce', 'unstoppable', 'rune'].includes(e.st)) pushLog(`${unitName(v, e.u)} 受到 ${STATUS_NAME[e.st] || e.st} ${e.d}s`); break;
      case 'interrupt': if (s.mode === 'ai') pushLog(`${unitName(v, e.u)} 的施法被打断（冷却已回滚）`); break;
      case 'counter': if (s.mode === 'ai') pushLog(`${unitName(v, e.u)} 格挡反击！`); break;
      case 'death': if (s.lane) { rnd.addFx({ type: 'ring', x: e.x, y: e.y, r0: 20, r1: 110, col: '#f8fafc', lw: 3, dur: 500 }); break; }
        rnd.addFx({ type: 'ring', x: e.x, y: e.y, r0: 20, r1: 140, col: '#f8fafc', lw: 4, dur: 600 }); rnd.shake = Math.max(rnd.shake, 8); break;
      case 'runeSpawn': toast('锋芒符文已在中心刷新'); break;
      case 'gold': if (e.s === s.mySlot && e.k !== 'tower') rnd.addNum({ x: e.x, y: e.y, text: '+' + e.a, col: COLORS.gold, size: e.k === 'kill' ? 18 : 14, dur: 900, dx: 0, dy: -30 }); if (e.s === s.mySlot && (e.k === 'cs' || e.k === 'kill')) audio.sfx('coin', 0, true); break;
      case 'ndeath': rnd.addFx({ type: 'ring', x: e.x, y: e.y, r0: 8, r1: e.k === 'tower' || e.k === 'crystal' ? 160 : 34, col: e.tm === s.myTeam ? COLORS.ally : COLORS.enemy, lw: 2, dur: 320 }); if (e.k === 'tower' || e.k === 'crystal') rnd.shake = Math.max(rnd.shake, 10); break;
      case 'tshot': rnd.addFx({ type: 'tshot', x: e.x1, y: e.y1, x0: e.x0, y0: e.y0 - 60, x1: e.x1, y1: e.y1, h: e.h, dur: 220 }); if (me && e.t === me.id) audio.sfx('hit', 'phys', true); break;
      case 'kill': {
        const victim = pos(e.u), killer = pos(e.s);
        const nm = u => (u ? (u.s === s.mySlot ? '你' : (u.tm === s.myTeam ? '队友' : '敌方') + HEROES[u.h].name) : '防御塔');
        toast(`${nm(killer)} 击杀了 ${nm(victim)}`);
        if (victim && victim.s === s.mySlot) banner('你已阵亡', e.rt + ' 秒后复活 · 可在此时购买装备', 'lose');
        break;
      }
      case 'dragonSoon': toast(s.five ? '风暴龙王将在 ' + e.s + ' 秒后于下方龙坑苏醒' : '龙王将在 ' + e.s + ' 秒后于中央龙坑苏醒'); break;
      case 'heraldSoon': toast('裂谷先锋将在 ' + e.s + ' 秒后于上方先锋坑出现'); break;
      case 'bossReap': banner('嗜血收割', 'Boss 击杀回血 +' + e.h + ' · 2.5 秒加速 · 技能冷却 -3 秒', 'lose'); break;
      case 'heraldSpawn': banner('裂谷先锋现身', '上方先锋坑 · 击杀获得「先锋破塔」', 'fight'); rnd.addFx({ type: 'ring', x: e.x || 0, y: e.y || 0, r0: 40, r1: 300, col: '#c084fc', lw: 5, dur: 900 }); break;
      case 'heraldKill': banner(e.tm === s.myTeam ? '我方击杀裂谷先锋' : '敌方击杀裂谷先锋', '先锋破塔：对防御塔 / 水晶伤害 +' + Math.round(JUNGLE5.herald.reward.siege * 100) + '% · ' + e.d + ' 秒', e.tm === s.myTeam ? 'ally' : 'enemy'); break;
      case 'bossEnrage': toast('风暴龙王进入狂暴阶段！'); riftEvent(rnd, e, v); break;
      case 'mobAtk': case 'mobSplit': riftEvent(rnd, e, v); break;
      case 'dragonSpawn': banner('龙王苏醒', '中央龙坑 · 击杀获得团队增益', 'fight'); rnd.addFx({ type: 'ring', x: e.x || 0, y: e.y || 0, r0: 40, r1: 320, col: '#f97316', lw: 5, dur: 900 }); rnd.shake = Math.max(rnd.shake, 8); break;
      case 'dragonKill': banner(e.tm === s.myTeam ? '我方击杀龙王' : '敌方击杀龙王', '龙魂：伤害 +' + Math.round(JUNGLE.dragon.reward.dmg * 100) + '% · 移速 +' + Math.round(JUNGLE.dragon.reward.ms * 100) + '% · 回复 · ' + JUNGLE.dragon.reward.buffDur + ' 秒', e.tm === s.myTeam ? 'win' : 'lose'); rnd.addFx({ type: 'ring', x: e.x, y: e.y, r0: 30, r1: 360, col: '#f97316', lw: 6, dur: 900 }); rnd.shake = Math.max(rnd.shake, 14); break;
      case 'dragonCast': rnd.addFx({ type: 'ring', x: e.x, y: e.y, r0: 90, r1: 20, col: '#fb923c', lw: 3, dur: 500 }); break;
      case 'dragonBlast': rnd.addFx({ type: 'ring', x: e.x, y: e.y, r0: 20, r1: e.r || 200, col: e.k === 'roar' ? '#ef4444' : '#f97316', lw: 6, dur: 450 }); rnd.shake = Math.max(rnd.shake, e.k === 'roar' ? 12 : 7); break;
      case 'campSpawn': rnd.addFx({ type: 'ring', x: e.x, y: e.y, r0: 10, r1: 90, col: '#fbbf24', lw: 3, dur: 600 }); break;
      case 'leash': rnd.addFx({ type: 'ring', x: e.x || 0, y: e.y || 0, r0: 70, r1: 10, col: '#fde68a', lw: 2, dur: 400 }); break;
      case 'structDown': toast((e.tm === s.myTeam ? '我方' : '敌方') + (e.k === 'crystal' ? '水晶' : '防御塔') + '被摧毁'); break;
      case 'recall': { const u = pos(e.u); if (u) rnd.addFx({ type: 'ring', x: u.x, y: u.y, r0: 60, r1: 20, col: '#93c5fd', lw: 2, dur: 600 }); break; }
      case 'recallDone': rnd.addFx({ type: 'ring', x: e.x, y: e.y, r0: 10, r1: 90, col: '#93c5fd', lw: 4, dur: 420 }); break;
      case 'levelUp': {
        const u = pos(e.u); if (!u) break;
        rnd.addFx({ type: 'ring', x: u.x, y: u.y, r0: 20, r1: 95, col: '#a78bfa', lw: 4, dur: 520 });
        rnd.addFx({ type: 'flash', x: u.x, y: u.y, r: 60, col: '#c4b5fd', dur: 260 });
        if (e.s === s.mySlot) { rnd.addNum({ x: u.x, y: u.y, text: '升级 Lv ' + e.lv, col: '#c4b5fd', size: 16, dur: 1100, dx: 0, dy: -46 }); audio.sfx('levelUp', 0, true); app.laneKey = ''; }
        break;
      }
      case 'buy': if (e.s === s.mySlot) { audio.sfx('coin', 0, true); app.laneKey = ''; } break;
      case 'sell': if (e.s === s.mySlot) app.laneKey = ''; break;
      case 'runePick': { const u = pos(e.u); if (u) rnd.addFx({ type: 'ring', x: u.x, y: u.y, r0: 10, r1: 90, col: COLORS.gold, lw: 3, dur: 420 }); toast((u && u.s === s.mySlot ? '你' : '对手') + '获得了锋芒符文'); break; }
      case 'roundStart': banner('第 ' + e.rd + ' 回合', '准备'); break;
      case 'fight': banner('开战！', '', 'fight'); break;
      case 'roundEnd': {
        if (s.lane) { banner(e.win === s.myTeam ? '胜利' : '失败', e.r === 'crystal' ? (e.win === s.myTeam ? '敌方水晶已被摧毁' : '我方水晶被摧毁') : '时间到 · 按建筑剩余生命判定', e.win === s.myTeam ? 'win' : 'lose'); break; }
        const win = e.win === s.myTeam, tie = e.win < 0;
        banner(tie ? '平局' : win ? '回合胜利' : '回合失败', `${e.wins[s.myTeam]} : ${e.wins[1 - s.myTeam]}`, tie ? '' : win ? 'win' : 'lose');
        break;
      }
    }
  }
}

// ---------- HUD ----------
function fmtTime(t) { t = Math.max(0, Math.ceil(t)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); }
function updateHUD(v) {
  const s = app.session;
  if (s.lane) return updateLaneTop(v);
  const my = v.wins[s.myTeam], op = v.wins[1 - s.myTeam];
  let label = '';
  if (v.ph === 'prep') label = '准备阶段';
  else if (v.ph === 'countdown') label = '第 ' + v.rd + ' 回合';
  else if (v.ph === 'round') label = v.rt >= 25 && v.zr > 140 ? '安全区收缩中' : v.rt >= 20 && v.rt < 25 ? '即将缩圈' : '第 ' + v.rd + ' 回合';
  else if (v.ph === 'augment') label = '强化选择';
  else if (v.ph === 'roundEnd') label = '回合结算';
  else label = '对局结束';
  if (v.bo && v.ph !== 'prep') label = 'BO' + v.bo + ' · ' + my + ':' + op + ' · ' + label;
  const time = v.ph === 'round' ? fmtTime(v.pt) : v.ph === 'matchEnd' ? '--' : fmtTime(v.pt);
  const key = [my, op, label, time, v.ph].join('|');
  if (key === app.hudKey) return;
  app.hudKey = key;
  const pip = (n, cls) => Array.from({ length: RULES.roundsToWin }, (_, i) => `<i class="${i < n ? 'on ' + cls : ''}"></i>`).join('');
  $('#pips0').innerHTML = pip(my, 'ally');
  $('#pips1').innerHTML = pip(op, 'enemy');
  $('#hud-timer').textContent = time;
  $('#hud-timer').classList.toggle('warn', v.ph === 'round' && v.pt <= 10);
  $('#hud-round').textContent = label;
  $('#hud-round').classList.toggle('warn', label === '安全区收缩中' || label === '即将缩圈');
}

function updateLaneTop(v) {
  const s = app.session, k = v.kills || [0, 0];
  const label = v.ph === 'prep' ? '准备阶段' : v.ph === 'countdown' ? '即将开战' : v.ph === 'round' ? '击杀 ' + k[s.myTeam] + ' : ' + k[1 - s.myTeam] : '对局结束';
  const time = v.ph === 'round' ? fmtTime(v.gt || 0) : fmtTime(v.pt);
  const key = 'L|' + label + '|' + time;
  if (key === app.hudKey) return;
  app.hudKey = key;
  if (s.five) { $('#pips0').innerHTML = '<b class="ks ally">' + k[s.myTeam] + '</b>'; $('#pips1').innerHTML = '<b class="ks enemy">' + k[1 - s.myTeam] + '</b>'; }
  else { $('#pips0').innerHTML = ''; $('#pips1').innerHTML = ''; }
  $('#hud-timer').textContent = time; $('#hud-timer').classList.remove('warn');
  $('#hud-round').textContent = label; $('#hud-round').classList.remove('warn');
}

// ---------- 3v3：金币 / 商店 / 回城 ----------
function myFountain(team) { return fountainOf(team, { match: { mode: app.session && app.session.five ? '5v5' : '3v3' } }); }
function shopAllowed(v) {
  const s = app.session, me = v.u.find(u => u.s === s.mySlot);
  if (v.ph === 'prep' || v.ph === 'countdown') return true;
  if (v.ph !== 'round') return false;
  if (!me || me.dead) return true;
  const f = myFountain(s.myTeam);
  return Math.hypot(me.x - f.x, me.y - f.y) <= ECONOMY.shopRadius;
}
function openShop() { app.shopOpen = true; app.shopKey = ''; $('#shop').classList.remove('hidden'); $('#btn-shop').classList.add('active'); }
function closeShop() { app.shopOpen = false; $('#shop').classList.add('hidden'); $('#shop').innerHTML = ''; $('#btn-shop').classList.remove('active'); }
function updateLaneHud(v) {
  const s = app.session;
  if (!s || !s.lane) return;
  const p = v.pl[s.mySlot], me = v.u.find(u => u.s === s.mySlot);
  const can = shopAllowed(v);
  const gold = p ? p.g || 0 : 0;
  const rp = me && me.dead && me.rp !== undefined ? Math.ceil(me.rp) : -1;
  const lv = p ? p.lv || 1 : 1, xpk = p && p.xn ? Math.round(p.xp / p.xn * 50) : 50;
  const key = lv + '|' + xpk + '|' + gold + '|' + can + '|' + rp + '|' + (me && me.rc ? Math.round(me.rc * 10) : -1) + '|' + v.ph;
  if (key !== app.laneKey) {
    app.laneKey = key;
    $('#gold').textContent = gold;
    $('#lv').textContent = 'Lv ' + lv; $('#xp-fill').style.width = (xpk * 2) + '%'; $('#xp-box').classList.toggle('max', !(p && p.xn));
    $('#btn-shop').classList.toggle('ready', can);
    $('#btn-shop').innerHTML = can ? '商店' : '商店<small>回泉水</small>';
    const rc = me && me.rc;
    $('#btn-recall').innerHTML = rc ? '回城 ' + Math.round(rc * 100) + '%' : '回城<small>B</small>';
    $('#btn-recall').disabled = !me || me.dead || v.ph !== 'round';
    const rs = $('#respawn');
    rs.classList.toggle('hidden', rp < 0);
    if (rp >= 0) rs.textContent = '复活倒计时 ' + rp + 's';
  }
  if (app.shopOpen) renderShop(v, p, can);
  renderScore(v);
}
function renderShop(v, p, can) {
  const s = app.session;
  if (!p) return;
  const key = (p.g || 0) + '|' + (p.it || []).join(',') + '|' + can + '|' + p.h;
  if (key === app.shopKey) return;
  app.shopKey = key;
  const items = p.it || [], gold = p.g || 0, rec = RECOMMENDED[p.h] || [];
  const nextRec = rec.find(id => !items.includes(id));
  const recSet = new Set(nextRec ? (ITEM_BY_ID[nextRec].from || []).filter(c => !items.includes(c)) : []);
  const card = it => {
    const { cost, use } = priceFor(items, it.id);
    const full = items.length - use.length >= MAX_ITEMS;
    const ok = can && gold >= cost && !full;
    const stats = Object.entries(it.stats).map(([k, val]) => fmtStat(k, val)).join(' · ');
    return `<button class="icard t${it.tier} ${ok ? '' : 'cant'} ${rec.includes(it.id) || (it.tier === 1 && recSet.has(it.id)) ? 'rec' : ''}" data-buy="${it.id}" type="button" title="${esc(it.passive || '')}">
      <i>${it.icon}</i><b>${it.name}</b><span class="pr">${cost}${cost !== it.cost ? ' <s class="muted">' + it.cost + '</s>' : ''}</span><span class="st">${stats}${it.from ? ' · 由 ' + it.from.map(c => ITEM_BY_ID[c].name).join('+') : ''}</span></button>`;
  };
  const sorted = [...ITEMS.filter(i => i.tier === 2), ...ITEMS.filter(i => i.tier === 1)];
  $('#shop').innerHTML = `<div class="shop-h"><b>泉水商店</b><span class="shop-tip">${can ? '点击购买 · 点击已有装备出售（返还 70%）' : '离开泉水后无法购买（死亡时可购买）'}</span><b class="g">◉ ${gold}</b><button class="btn x" data-close="1" type="button">关闭</button></div>
    <div class="shop-inv">装备 ${Array.from({ length: MAX_ITEMS }, (_, i) => items[i] ? `<button class="inv-slot has" data-sell="${i}" type="button" title="出售 ${ITEM_BY_ID[items[i]].name}">${ITEM_BY_ID[items[i]].icon}<em>${Math.floor(ITEM_BY_ID[items[i]].cost * ECONOMY.sellRatio)}</em></button>` : '<span class="inv-slot"></span>').join('')}</div>
    <div class="shop-grid">${sorted.map(card).join('')}</div>`;
}
$('#shop').addEventListener('click', e => {
  const s = app.session; if (!s) return;
  const b = e.target.closest('[data-buy],[data-sell],[data-close]'); if (!b) return;
  if (b.dataset.close) { closeShop(); return; }
  if (!app.lastView || !shopAllowed(app.lastView)) { toast('回到泉水才能购买'); return; }
  if (b.dataset.buy) s.shop('buy', b.dataset.buy); else s.shop('sell', +b.dataset.sell);
  app.shopKey = '';
});
$('#btn-shop').addEventListener('click', () => { if (app.shopOpen) closeShop(); else openShop(); });
$('#btn-recall').addEventListener('click', () => { const s = app.session; if (s && s.lane && s.recall) s.recall(); });
window.addEventListener('keydown', e => {
  const s = app.session; if (!s || !s.lane || e.repeat) return;
  if (e.key === 'b' || e.key === 'B') s.recall();
  else if (e.key === 'p' || e.key === 'P') { if (app.shopOpen) closeShop(); else openShop(); }
  else if (e.key === 'Escape' && app.shopOpen) closeShop();
});

// ---------- 覆盖层（准备 / 强化 / 结算） ----------
function heroIcon() { return '<i class="hero-ico"><b></b></i>'; }
function updateOverlay(v) {
  const s = app.session, me = v.pl[s.mySlot], opp = v.pl.find(p => p.tm !== s.myTeam);
  const ov = $('#overlay');
  let key = v.ph;
  if (v.ph === 'prep') key += '|' + (app.selHero || me.h) + '|' + (app.selPassive || me.pa) + '|' + (app.selSpell || me.sp) + '|' + (app.selTac || me.tac || '') + '|' + me.rd + '|' + (opp && opp.rd) + '|' + Math.ceil(v.pt);
  else if (v.ph === 'augment') key += '|' + me.of.join(',') + '|' + me.pk + '|' + me.rr + '|' + Math.ceil(v.pt) + '|' + (opp && opp.pk);
  else if (v.ph === 'matchEnd') key += '|' + v.win;
  else key = 'none';
  if (key === app.uiKey) return;
  app.uiKey = key;
  const hero = HEROES[(v.ph === 'prep' && app.selHero) || me.h || DEFAULT_HERO];
  if (v.ph === 'prep') {
    const sel = (app.selPassive && hero.passives.some(p => p.id === app.selPassive)) ? app.selPassive : (hero.passives.some(p => p.id === me.pa) ? me.pa : null), selSp = app.selSpell || me.sp || DEFAULT_SPELL, spInfo = SPELLS[selSp];
    ov.className = 'show';
    ov.innerHTML = `<div class="panel prep">
      <div class="panel-h"><b>准备阶段${isBossMode(v.mode) ? (me.tm === 0 ? ' · Boss' : ' · 清除者') : ''}</b><div class="hero-pick ${isBossMode(v.mode) ? 'boss-pick' : ''}">${heroesForMode(v.mode, me.tm === 0).map(h => `<button class="hcard ${h.id === hero.id ? 'sel' : ''} ${h.bossRole === 'boss' ? 'ex-boss' : h.bossRole === 'cleaner' ? 'ex-cleaner' : ''}" style="--c:${h.color}" data-act="hero" data-id="${h.id}" ${me.rd ? 'disabled' : ''} type="button">${h.bossRole ? `<i class="ex-tag">${h.bossRole === 'boss' ? 'Boss专属' : '清除者'}</i>` : ''}${ICONS['hero_' + h.id] || ''}<span><b>${h.name}</b><small>${h.title}</small></span></button>`).join('')}</div><span class="pill">${Math.ceil(v.pt)}s</span></div>${isBossMode(v.mode) ? `<div class="tac-pick">${(me.tm === 0 ? BOSS_TACTICALS : CLEANER_TACTICALS).map(t => `<button class="tac-card ${(app.selTac || me.tac || (me.tm === 0 ? DEFAULT_BOSS_TAC : DEFAULT_CLEANER_TAC)) === t.id ? 'sel' : ''}" data-act="tac" data-id="${t.id}" ${me.rd ? 'disabled' : ''} type="button"><b>[F] ${t.name} (${t.short})</b><small>${t.desc}</small></button>`).join('')}</div>` : ''}
      <div class="prep-body">
        <div class="hero-card">
          <div class="hero-top">${ICONS['hero_' + hero.id] ? '<i class="hero-svg">' + ICONS['hero_' + hero.id] + '</i>' : heroIcon()}<div><b>${hero.name}</b><small>${hero.title} · 生命 ${hero.stats.maxHp} · 移速 ${hero.stats.moveSpeed}</small></div></div>
          <ul class="kit">
            ${hero.trait && hero.trait.desc ? `<li><em>特性</em><b>${hero.trait.name}</b><span>${hero.trait.desc}</span></li>` : ''}
            <li><em>普攻</em><b>${hero.basic.name}</b><span>${hero.basic.desc}</span></li>
            ${hero.skills.map((k, i) => `<li><em>${['Q', 'E', 'R', 'F'][i]}</em><b>${k.name}</b><span>${k.desc}</span></li>`).join('')}
          </ul>
        </div>
        <div class="passives">
          <div class="sub">选择被动（二选一）</div>
          ${hero.passives.map(p => `<button class="pcard ${sel === p.id ? 'sel' : ''}" data-act="passive" data-id="${p.id}" ${me.rd ? 'disabled' : ''}><b>${p.name}</b><i>${p.tag}</i><span>${p.desc}</span></button>`).join('')}
        </div>
      </div>
      <div class="spells">
        <div class="sub">小技能（开局前选择 1 个，战斗中点击右下按钮释放）</div>
        <div class="spell-row">${SPELL_LIST.map(sp => `<button class="spcard ${selSp === sp.id ? 'sel' : ''}" style="--c:${sp.color}" data-act="spell" data-id="${sp.id}" ${me.rd ? 'disabled' : ''} type="button">${ICONS[sp.id]}<span class="sp-t"><b>${sp.name}</b><small>${sp.brief}</small></span></button>`).join('')}</div>
        <div class="spell-desc">${spInfo.desc} 冷却 ${spInfo.cd} 秒。</div>
      </div>
      <div class="panel-f"><span class="muted">${s.lane ? '3v3 · 其他玩家 ' + v.pl.filter(p => p.s !== s.mySlot && p.rd).length + '/' + (v.pl.length - 1) + ' 已准备 · 队友：' + v.pl.filter(p => p.tm === s.myTeam && p.s !== s.mySlot).map(p => HEROES[p.h].name).join('、') : '对手：' + (opp ? (opp.rd ? '已准备' : '选择中…') : '-')}</span>
        <button class="btn primary" data-act="ready" ${me.rd || !sel ? 'disabled' : ''}>${me.rd ? '已准备，等待对手…' : sel ? '准备就绪' : '请先选择被动'}</button></div>
    </div>`;
  } else if (v.ph === 'augment') {
    const won = v.lw === s.myTeam, tie = v.lw < 0;
    ov.className = 'show';
    ov.innerHTML = `<div class="panel aug">
      <div class="panel-h"><b>${tie ? '平局' : won ? '回合胜利' : '回合失败'} · ${v.wins[s.myTeam]} : ${v.wins[1 - s.myTeam]}</b><span class="pill">${Math.ceil(v.pt)}s</span></div>
      <div class="sub">${me.pk ? '已选择，等待对手…' : '选择一项强化，带入后续回合'}</div>
      <div class="augs">${me.of.map(id => { const a = AUGMENT_BY_ID[id]; const picked = me.au.includes(id); return `<button class="acard ${picked ? 'sel' : ''}" data-act="aug" data-id="${id}" ${me.pk ? 'disabled' : ''}><i>${a.icon}</i><em class="atag ${isExclusive(a) ? 'ex' : ''}" style="--c:${isExclusive(a) ? (HEROES[a.heroes[0]] || {}).color : '#94a3b8'}">${isExclusive(a) ? a.heroes.map(h => HEROES[h].name).join('/') + '专属' : '通用'}</em><b>${a.name}</b><span>${a.desc}</span></button>`; }).join('')}</div>
      <div class="panel-f"><span class="muted">已拥有：${me.au.length ? me.au.map(id => AUGMENT_BY_ID[id].name).join('、') : '无'}</span>
        ${me.rr > 0 && !me.pk ? `<button class="btn" data-act="reroll">刷新（剩 ${me.rr} 次）</button>` : ''}</div>
    </div>`;
  } else if (v.ph === 'matchEnd') {
    const win = v.win === s.myTeam;
    ov.className = 'show';
    ov.innerHTML = `<div class="panel result ${win ? 'win' : 'lose'}">
      <div class="big">${win ? '胜利' : '失败'}</div>
      <div class="score">${s.lane ? '击杀 ' + (v.kills || [0, 0])[s.myTeam] + ' : ' + (v.kills || [0, 0])[1 - s.myTeam] : v.wins[s.myTeam] + ' : ' + v.wins[1 - s.myTeam]}</div>
      <div class="muted">${s.lane ? (v.er === 'crystal' ? '摧毁敌方水晶者获胜' : '时间到 · 按建筑剩余生命判定') + (v.pl[s.mySlot] ? ' · 你的战绩 ' + (v.pl[s.mySlot].k || 0) + '/' + (v.pl[s.mySlot].d || 0) + '/' + (v.pl[s.mySlot].a || 0) : '') : v.er === 'left' ? (win ? '对手已离开对局' : '你已离开对局') : '先赢 ' + ((v.bo || 3) + 1) / 2 + ' 回合者获胜'}</div>
      <div class="panel-f center">
        ${s.mode === 'ai' ? '<button class="btn primary" data-act="again">再来一局</button>' : s.lane ? '' : '<button class="btn primary" data-act="requeue">继续匹配</button>'}
        <button class="btn" data-act="lobby">返回大厅</button></div>
    </div>`;
  } else { ov.className = ''; ov.innerHTML = ''; }
}
$('#overlay').addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b || b.disabled) return;
  const s = app.session; if (!s) return;
  const act = b.dataset.act;
  const curSp = () => app.selSpell || (app.lastView && app.lastView.pl[s.mySlot].sp) || DEFAULT_SPELL;
  const curHero = () => app.selHero || (app.lastView && app.lastView.pl[s.mySlot].h) || DEFAULT_HERO;
  const curTac = () => app.selTac || (app.lastView && app.lastView.pl[s.mySlot].tac) || (s.myTeam === 0 ? DEFAULT_BOSS_TAC : DEFAULT_CLEANER_TAC);
  if (act === 'hero') { if (b.dataset.id !== curHero()) { app.selHero = b.dataset.id; app.selPassive = null; s.prep(null, false, curSp(), app.selHero, curTac()); } app.uiKey = ''; }
  else if (act === 'passive') { app.selPassive = b.dataset.id; s.prep(app.selPassive, false, curSp(), curHero(), curTac()); app.uiKey = ''; }
  else if (act === 'spell') { app.selSpell = b.dataset.id; s.prep(app.selPassive, false, app.selSpell, curHero(), curTac()); app.uiKey = ''; }
  else if (act === 'tac') { app.selTac = b.dataset.id; s.prep(app.selPassive, false, curSp(), curHero(), app.selTac); app.uiKey = ''; }
  else if (act === 'ready') { s.prep(app.selPassive, true, curSp(), curHero(), curTac()); app.uiKey = ''; }
  else if (act === 'aug') { s.pick(b.dataset.id); app.uiKey = ''; }
  else if (act === 'reroll') { s.reroll(); app.uiKey = ''; }
  else if (act === 'again') startSession(s.bossMode ? new LocalSession(s.level, 3, false, s.peak, false, { mode: s.bossMode, wantBoss: s.myTeam === 0 }) : new LocalSession(s.level, s.bestOf || 3, !!s.lane && !s.five, s.peak, !!s.five));
  else if (act === 'lobby') backToLobby();
  else if (act === 'requeue') { backToLobby(); if (needNet()) net.send({ type: C2S.QUEUE, mode: '1v1' }); }
});

// ---------- 主循环 ----------
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  const s = app.session;
  if (!s) { rnd.drawIdle(now); audio.setBgm('calm'); updateBossUi(null, null); }
  else {
    const frozen = now < app.hitstopUntil;
    if (!frozen || s.mode === 'pvp') s.update(dt, ctl);
    const v = frozen && app.lastView ? app.lastView : s.view(now);
    if (v) {
      app.lastView = v;
      handleEvents(v, s.takeEvents());
      const meU = v.u.find(u => u.s === s.mySlot);
      const playing = v.ph === 'round' || v.ph === 'countdown';
      if (playing !== ctl.enabled) ctl.setEnabled(playing);
      rnd.draw({ state: v, me: { unitId: meU ? meU.id : -1, team: s.myTeam }, t: now, aim: ctl.aim && ctl.aim.dragging ? { ...ctl.aim, spit: ctl.spitMode } : null, debug: app.debug.hitbox });
      if (rnd.heroScreen) ctl.heroScreen = rnd.heroScreen;
      const mySp = (v.pl[s.mySlot] && v.pl[s.mySlot].sp) || DEFAULT_SPELL;
      const myHero = HEROES[(meU && meU.h) || (v.pl[s.mySlot] && v.pl[s.mySlot].h)] || HEROES[DEFAULT_HERO];
      if ((mySp !== ctl.spellId || !ctl.hero || myHero.id !== ctl.hero.id) && !ctl.aim && !ctl.mouseCharge && !ctl.keyCharge) ctl.setLoadout(myHero, mySp);
      ctl.setCooldowns(meU, myHero);
      if (meU) { ctl.setSpitMode(!!meU.dt); ctl.setResource(meU.rs || 0); ctl.setHero2(meU); ctl.setHero5(meU); }
      ctl.worldScale = rnd.cam.s;
      audio.setBgm(v.ph === 'round' ? (v.bm ? 'boss' + (v.bm.ph || 1) : (!s.lane && v.rt >= 55 ? 'tension' : 'battle')) : 'calm');
      updateHUD(v);
      updateLaneHud(v);
      updateBossUi(v, s, id => s.pickBossBuff(id), idx => s.switchDrone(idx), () => ctl.push('tac', 1, 0));
      updateOverlay(v);
    } else rnd.drawIdle(now);
  }
}
requestAnimationFrame(frame);
document.addEventListener('gesturestart', e => e.preventDefault());

// ---------- 音频控制：静音按钮（战斗 HUD + 大厅，状态持久化） ----------
function syncMute() {
  for (const b of document.querySelectorAll('.mute-btn')) {
    b.classList.toggle('off', audio.muted);
    b.classList.toggle('locked', !audio.muted && !(audio.ctx && audio.ctx.state === 'running'));
    b.setAttribute('aria-label', audio.muted ? '开启声音' : '静音');
    b.title = audio.muted ? '开启声音' : '静音';
    b.setAttribute('aria-pressed', audio.muted ? 'true' : 'false');
  }
}
for (const b of document.querySelectorAll('.mute-btn')) b.addEventListener('click', () => {
  audio.unlock(); audio.toggleMute(); b.blur();
  if (!audio.muted) audio.sfx('click');
});
audio.onChange(syncMute); syncMute();
document.addEventListener('click', e => {
  const b = e.target.closest('button, .mode.soon');
  if (b && !b.classList.contains('mute-btn')) audio.sfx('click');
}, true);

// ---------- 5v5：可展开战绩面板（10 人：英雄 / 等级 / KDA / 装备） ----------
function closeScore() { app.scoreOpen = false; const el = $('#score5'); if (el) { el.classList.add('hidden'); el.innerHTML = ''; } const b = $('#btn-score'); if (b) b.classList.remove('active'); }
function toggleScore() { if (app.scoreOpen) { closeScore(); return; } app.scoreOpen = true; app.scoreKey = ''; $('#score5').classList.remove('hidden'); $('#btn-score').classList.add('active'); }
function renderScore(v) {
  const s = app.session; if (!app.scoreOpen || !s || !s.five) return;
  const key = v.pl.map(p => [p.h, p.lv, p.k, p.d, p.a, (p.it || []).join('.')].join(',')).join('|') + '|' + (v.kills || []).join(':');
  if (key === app.scoreKey) return; app.scoreKey = key;
  const k = v.kills || [0, 0];
  const row = p => { const h = HEROES[p.h], dead = v.u.find(u => u.s === p.s && u.dead);
    return `<div class="sr ${p.s === s.mySlot ? 'me' : ''} ${dead ? 'dead' : ''}"><b class="hn">${esc(h ? h.name : '?')}</b><span class="lv">${p.lv || 1}</span><span class="kda">${p.k || 0}/${p.d || 0}/${p.a || 0}</span><span class="its">${Array.from({ length: MAX_ITEMS }, (_, i) => { const it = ITEM_BY_ID[(p.it || [])[i]]; return `<i class="${it ? 't' + it.tier : ''}" title="${it ? esc(it.name) : ''}">${it ? esc(it.name.slice(0, 1)) : ''}</i>`; }).join('')}</span></div>`; };
  const col = t => `<div class="sc ${t === s.myTeam ? 'ally' : 'enemy'}"><div class="sh"><b>${t === s.myTeam ? '我方' : '敌方'}</b><span>${k[t]} 击杀</span></div>${v.pl.filter(p => p.tm === t).map(row).join('')}</div>`;
  $('#score5').innerHTML = col(s.myTeam) + col(1 - s.myTeam);
}

window.__APP__ = app;
