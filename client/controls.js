import { ICONS, SLOT_COLORS, HERO_SLOT_COLORS } from './icons.js';
import { SPELLS } from '../shared/config/spells.js';
// 输入：左侧浮动摇杆 + 右侧普攻/技能扇形按钮（拖动瞄准、拖到"取消"区取消）+ 桌面 WASD/鼠标/按键
const DRAG_THRESHOLD = 16;
const KEYMAP = { KeyJ: 'basic', Space: 'basic', KeyQ: 's1', Digit1: 's1', KeyE: 's2', Digit2: 's2', KeyR: 's3', Digit3: 's3', KeyF: 'sp', Digit4: 'sp' };

export class Controls {
  constructor(root, canvas) {
    this.root = root; this.canvas = canvas;
    this.move = { x: 0, y: 0 };
    this.mouseDir = null;              // 桌面鼠标朝向（相对英雄）
    this.heroScreen = { x: 0, y: 0 };
    this.acts = []; this.seq = 1;
    this.aim = null;                   // 正在拖动瞄准：{ slot, kind, dx, dy, dragging, cancel }
    this.aims = new Map();             // 每个触点独立瞄准：pointerId -> aim（多指同时按技能+闪现互不覆盖）
    this.keys = new Set();
    this.joy = { id: null, ox: 0, oy: 0, x: 0, y: 0 };
    this.enabled = false;
    this.skillEls = {};
    this.cds = {};
    this.basicHold = null;
    this.kinds = {};                   // slot -> 按钮类型（charge = 按住蓄力、松手释放）
    this.mouseCharge = null;           // 桌面鼠标按住的蓄力按钮
    this.spitMode = false; this.worldScale = 1; this.mouseDist = 9999;
    this.build();
    this.bind();
    this.fit(); window.addEventListener('resize', () => this.fit());
  }

  build() {
    this.root.innerHTML = `
      <div class="joy-zone" id="joyZone"></div>
      <div class="joy" id="joy"><div class="joy-knob" id="joyKnob"></div></div>
      <div class="cancel-zone" id="cancelZone">取消</div>
      <div class="skills" id="skills"></div>`;
    this.joyEl = this.root.querySelector('#joy');
    this.knobEl = this.root.querySelector('#joyKnob');
    this.cancelEl = this.root.querySelector('#cancelZone');
    this.skillsEl = this.root.querySelector('#skills');
    this.joyZone = this.root.querySelector('#joyZone');
  }

  /** 根据英雄 + 小技能生成图标按钮：普攻居中偏右下，S1/S2/S3 沿弧线，小技能在左侧；文字标注在按钮下方 */
  setLoadout(hero, spellId) {
    this.hero = hero; this.spellId = spellId;
    const skills = hero.skills.slice(0, 3);
    const spell = SPELLS[spellId] || null;
    const keys = { basic: 'J', s1: 'Q', s2: 'E', s3: 'R', sp: 'F' };
    const cols = HERO_SLOT_COLORS[hero.id] || SLOT_COLORS;
    const ico = slot => ICONS[hero.id + '_' + slot] || ICONS[slot];
    this.spitMode = false; this._lyForm = null;
    const pos = { basic: [0, 0, 86], s1: [-120, 8, 70], s2: [-88, -92, 70], s3: [0, -127, 70], sp: [-196, -56, 60] };
    const wrap = (slot, kind, label, icon, color) => {
      const [dx, dy, sz] = pos[slot];
      return `<div class="sk-wrap sk-w-${slot}" style="--dx:${dx}px;--dy:${dy}px;--sz:${sz}px;--c:${color}">
        <button class="sk${slot === 'basic' ? ' sk-basic' : ''}" data-slot="${slot}" data-kind="${kind}" aria-label="${label}" type="button">${icon}<span class="sk-cd"></span><b class="sk-num"></b></button><i class="sk-key">${keys[slot]}</i><i class="sk-ch"></i>
        <span class="sk-lbl">${label}</span></div>`;
    };
    let html = wrap('basic', 'basic', hero.basic.short || '普攻', ico('basic'), cols.basic);
    skills.forEach(s => { html += wrap(s.slot, s.aim, s.short, ico(s.slot), cols[s.slot]); });
    if (spell) html += wrap('sp', spell.aim, spell.short, ICONS[spell.id], spell.color);
    this.skillsEl.innerHTML = html;
    this.skillEls = {}; this.cds = {}; this.kinds = {};
    for (const el of this.skillsEl.querySelectorAll('.sk')) {
      this.skillEls[el.dataset.slot] = el; this.kinds[el.dataset.slot] = el.dataset.kind;
      el.addEventListener('pointerdown', e => this.onSkillDown(e, el));
      el.addEventListener('contextmenu', e => e.preventDefault());
    }
  }
  /** 屏幕自适应缩放系数（手机横屏 ≈0.9，iPad ≈1.2） */
  fit() {
    const k = Math.max(0.8, Math.min(1.2, Math.min(window.innerWidth / 900, window.innerHeight / 430)));
    this.root.style.setProperty('--k', k.toFixed(3));
    document.documentElement.style.setProperty('--k', k.toFixed(3));
  }

  push(slot, ax = 0, ay = 0, ph) { const a = { slot, ax: Math.round(ax * 1000) / 1000, ay: Math.round(ay * 1000) / 1000, seq: this.seq++ }; if (ph) a.ph = ph; this.acts.push(a); }
  /** 吞天之兽：2 技能在吞噬时切换为「吐出」（图标与标注同步切换） */
  setSpitMode(on) {
    on = !!on; if (on === this.spitMode) return;
    this.spitMode = on;
    const el = this.skillEls.s2; if (!el || !this.hero || this.hero.id !== 'tuntian') return;
    const old = el.querySelector('svg'); if (old) old.outerHTML = on ? ICONS.tuntian_spit : ICONS.tuntian_s2;
    const lbl = el.parentElement.querySelector('.sk-lbl'); if (lbl) lbl.textContent = on ? '吐出' : this.hero.skills[1].short;
    el.classList.toggle('spit', on); el.parentElement.classList.toggle('spit', on);
  }
  /** 定点技能：鼠标世界距离 -> 0.25..1 幅度（引擎按最小/最大施法距离还原） */
  pointVec(slot, dx, dy, D) {
    const sk = this.hero && this.hero.skills.find(s => s.slot === slot);
    if (!sk || !sk.range || !(D < 9000)) return { x: dx, y: dy };
    const k = 0.25 + 0.75 * Math.max(0, Math.min(1, (D - (sk.minRange || 0)) / (sk.range - (sk.minRange || 0))));
    return { x: dx * k, y: dy * k };
  }
  /** 夜梭：穿梭充能数 + 影遁二段提示 */
  setHero2(u) {
    if (!this.hero || this.hero.id !== 'yesuo') return;
    const w1 = this.skillEls.s1 && this.skillEls.s1.parentElement.querySelector('.sk-ch');
    const n = String(u.ch ?? '');
    if (w1 && w1.textContent !== n) w1.textContent = n;
    const on = !!u.dk, el = this.skillEls.s2;
    if (el && el.classList.contains('recast') !== on) {
      el.classList.toggle('recast', on);
      const lbl = el.parentElement.querySelector('.sk-lbl'); if (lbl) lbl.textContent = on ? '瞬影' : this.hero.skills[1].short;
    }
  }
  /** v1.14：两仪形态切换（实时切图标/短标签/色彩）/ 墨蛛锚丝二段 / 律动连拍与音轨 */
  setHero5(u) {
    if (!this.hero) return;
    if (this.hero.id === 'liangyi') {
      const yin = (u.fm || 0) === 1;
      if (this._lyForm === yin) return;
      this._lyForm = yin;
      const map = [
        ['basic', yin ? ICONS.liangyi_basic_yin : ICONS.liangyi_basic, yin ? this.hero.basic.yinShort : this.hero.basic.short, yin ? '#cbd5e1' : '#f8fafc', 'basic'],
        ['s1', yin ? ICONS.liangyi_s1_yin : ICONS.liangyi_s1, yin ? this.hero.skills[0].yinShort : this.hero.skills[0].short, yin ? '#e2e8f0' : '#fbbf24', 'line'],
        ['s2', yin ? ICONS.liangyi_s2_yin : ICONS.liangyi_s2, yin ? this.hero.skills[1].yinShort : this.hero.skills[1].short, yin ? '#94a3b8' : '#fde68a', yin ? 'line' : 'point'],
      ];
      for (const [slot, ico, lbl, col, kind] of map) {
        const el = this.skillEls[slot]; if (!el) continue;
        const old = el.querySelector('svg'); if (old) old.outerHTML = ico;
        const sp = el.parentElement.querySelector('.sk-lbl'); if (sp) sp.textContent = lbl;
        el.parentElement.style.setProperty('--c', col);
        el.dataset.kind = kind; this.kinds[slot] = kind;
      }
      return;
    }
    if (this.hero.id === 'mozhu') {
      const on = !!u.wa, el = this.skillEls.s1;
      if (el && el.classList.contains('recast') !== on) {
        el.classList.toggle('recast', on);
        const lbl = el.parentElement.querySelector('.sk-lbl'); if (lbl) lbl.textContent = on ? (this.hero.skills[0].recastShort || '荡索') : this.hero.skills[0].short;
      }
      return;
    }
    if (this.hero.id === 'lvdong') {
      const w3 = this.skillEls.s3 && this.skillEls.s3.parentElement.querySelector('.sk-ch');
      const n = u.bs ? String(u.bs) : '';
      if (w3 && w3.textContent !== n) w3.textContent = n;
      const el2 = this.skillEls.s2;
      if (el2) { const lbl = el2.parentElement.querySelector('.sk-lbl'); const t = u.tr ? '低音' : '高音'; if (lbl && lbl.textContent !== t) lbl.textContent = t; }
    }
  }
  /** 炼化不足 1 格：3 技能灰显 */
  setResource(rs) {
    const el = this.skillEls.s3; if (!el) return;
    const low = !!this.hero && !!this.hero.refine && rs < 1 - 1e-6;
    if (el.classList.contains('nores') !== low) el.classList.toggle('nores', low);
  }
  /** 吐出：把方向与距离（拖动 / 鼠标距离）编码为 0..1 的幅度 */
  spitVec(dx, dy, frac) { const k = Math.max(0.25, Math.min(1, frac)); return { x: dx * k, y: dy * k }; }
  takeActs() { const a = this.acts; this.acts = []; return a; }

  onSkillDown(e, el) {
    if (!this.enabled) return;
    e.preventDefault(); e.stopPropagation();
    const slot = el.dataset.slot, kind = el.dataset.kind;
    if (e.pointerType === 'mouse') {           // 桌面点击按钮：朝鼠标方向直接释放（蓄力按钮：按住蓄力、松开释放）
      if (kind === 'charge') { this.push(slot, 0, 0, 'down'); this.mouseCharge = { id: e.pointerId, slot, el }; el.classList.add('pressed', 'charging'); return; }
      const d = this.mouseDir || { x: 0, y: 0 };
      if (slot === 's2' && this.spitMode) { const v = this.spitVec(d.x, d.y, this.mouseDist / (320 * this.worldScale)); this.push(slot, v.x, v.y); return; }
      if (kind === 'point') { const v = this.pointVec(slot, d.x, d.y, this.mouseDist / this.worldScale); this.push(slot, v.x, v.y); return; }
      this.push(slot, d.x, d.y);
      return;
    }
    if (kind === 'none') { this.push(slot); el.classList.add('pressed'); setTimeout(() => el.classList.remove('pressed'), 120); return; }
    const r = el.getBoundingClientRect();
    const aim = { id: e.pointerId, slot, kind, cx: r.left + r.width / 2, cy: r.top + r.height / 2, dx: 0, dy: 0, dragging: false, cancel: false, el };
    this.aims.set(e.pointerId, aim); this.aim = aim;
    el.classList.add('pressed');
    if (kind === 'charge') { aim.charge = true; el.classList.add('charging'); this.push(slot, 0, 0, 'down'); this.cancelEl.classList.add('show'); return; }
    if (slot === 'basic') {
      this.push('basic');
      clearInterval(this.basicHold);
      this.basicHold = setInterval(() => { const a = [...this.aims.values()].find(x => x.slot === 'basic'); if (a) this.push('basic', a.dragging ? a.dx : 0, a.dragging ? a.dy : 0); }, 140);
    } else this.cancelEl.classList.add('show');
  }

  bind() {
    const opt = { passive: false };
    this.joyZone.addEventListener('pointerdown', e => {
      if (!this.enabled || this.joy.id !== null) return;
      if (e.pointerType === 'mouse') return;
      e.preventDefault();
      this.joy.id = e.pointerId; this.joy.ox = e.clientX; this.joy.oy = e.clientY;
      this.joyEl.style.left = e.clientX + 'px'; this.joyEl.style.top = e.clientY + 'px';
      this.joyEl.classList.add('active');
      this.updateJoy(e.clientX, e.clientY);
    }, opt);
    window.addEventListener('pointermove', e => {
      if (e.pointerId === this.joy.id) { e.preventDefault(); this.updateJoy(e.clientX, e.clientY); }
      if (this.aims.has(e.pointerId)) {
        const a = this.aims.get(e.pointerId);
        const dx = e.clientX - a.cx, dy = e.clientY - a.cy;
        const d = Math.hypot(dx, dy);
        if (d > DRAG_THRESHOLD) { a.dragging = true; a.dx = dx / d; a.dy = dy / d; a.dist = d; }
        const cr = this.cancelEl.getBoundingClientRect();
        a.cancel = a.slot !== 'basic' && e.clientX > cr.left - 10 && e.clientX < cr.right + 10 && e.clientY > cr.top - 10 && e.clientY < cr.bottom + 10;
        this.cancelEl.classList.toggle('hot', a.cancel);
      }
      if (e.pointerType === 'mouse') this.updateMouse(e.clientX, e.clientY);
    }, opt);
    const up = e => {
      if (e.pointerId === this.joy.id) { this.joy.id = null; this.joy.x = 0; this.joy.y = 0; this.joyEl.classList.remove('active'); this.knobEl.style.transform = ''; }
      if (this.aims.has(e.pointerId)) {
        const a = this.aims.get(e.pointerId); this.aims.delete(e.pointerId);
        this.aim = [...this.aims.values()].pop() || null;
        a.el.classList.remove('pressed', 'charging');
        if (![...this.aims.values()].some(x => x.slot !== 'basic')) this.cancelEl.classList.remove('show', 'hot');
        if (a.slot === 'basic') { if (![...this.aims.values()].some(x => x.slot === 'basic')) clearInterval(this.basicHold); return; }
        if (a.charge) { this.push(a.slot, 0, 0, a.cancel ? 'cancel' : 'up'); return; }
        if (a.cancel) return;
        if (a.kind === 'point' && a.dragging) { const k = 0.25 + 0.75 * Math.max(0, Math.min(1, (a.dist - DRAG_THRESHOLD) / 90)); this.push(a.slot, a.dx * k, a.dy * k); return; }
        if (a.slot === 's2' && this.spitMode && a.dragging) { const v = this.spitVec(a.dx, a.dy, (a.dist - DRAG_THRESHOLD) / 80); this.push(a.slot, v.x, v.y); return; }
        this.push(a.slot, a.dragging ? a.dx : 0, a.dragging ? a.dy : 0);
      }
      if (this.mouseCharge && e.pointerId === this.mouseCharge.id) {
        const m = this.mouseCharge; this.mouseCharge = null; m.el.classList.remove('pressed', 'charging');
        this.push(m.slot, 0, 0, 'up');
      }
    };
    window.addEventListener('pointerup', up);
    window.addEventListener('pointerdown', e => { if (e.pointerType === 'touch') this.mouseDir = null; }, true);   // 混合设备：触屏操作时放弃旧的鼠标朝向
    window.addEventListener('pointercancel', up);
    this.canvas.addEventListener('pointerdown', e => {
      if (!this.enabled || e.pointerType !== 'mouse' || e.button !== 0) return;
      this.updateMouse(e.clientX, e.clientY);
      const d = this.mouseDir || { x: 0, y: 0 };
      this.push('basic', d.x, d.y);
    });
    window.addEventListener('keydown', e => {
      if (!this.enabled || e.target.tagName === 'INPUT') return;
      this.keys.add(e.code);
      const slot = KEYMAP[e.code];
      if (slot && !e.repeat) {
        const d = this.mouseDir || { x: 0, y: 0 };
        if (this.kinds[slot] === 'charge') { this.push(slot, 0, 0, 'down'); this.keyCharge = { code: e.code, slot }; const el = this.skillEls[slot]; if (el) el.classList.add('pressed', 'charging'); }
        else if (this.kinds[slot] === 'point') { const v = this.pointVec(slot, d.x, d.y, this.mouseDist / this.worldScale); this.push(slot, v.x, v.y); }
        else if (slot === 's2' && this.spitMode) { const v = this.spitVec(d.x, d.y, this.mouseDist / (320 * this.worldScale)); this.push(slot, v.x, v.y); }
        else this.push(slot, d.x, d.y);
      }
      if (slot || e.code.startsWith('Arrow')) e.preventDefault();
    });
    window.addEventListener('keyup', e => {
      this.keys.delete(e.code);
      if (this.keyCharge && this.keyCharge.code === e.code) { const k = this.keyCharge; this.keyCharge = null; const el = this.skillEls[k.slot]; if (el) el.classList.remove('pressed', 'charging'); if (this.enabled) this.push(k.slot, 0, 0, 'up'); }
    });
    window.addEventListener('blur', () => { this.keys.clear(); if (this.keyCharge) { const k = this.keyCharge; this.keyCharge = null; if (this.enabled) this.push(k.slot, 0, 0, 'up'); } });
  }

  updateMouse(x, y) {
    const dx = x - this.heroScreen.x, dy = y - this.heroScreen.y;
    const d = Math.hypot(dx, dy);
    if (d > 4) this.mouseDir = { x: dx / d, y: dy / d };
    this.mouseDist = d;
  }

  updateJoy(x, y) {
    const R = 52;
    let dx = x - this.joy.ox, dy = y - this.joy.oy;
    const d = Math.hypot(dx, dy);
    if (d > R) { dx = dx / d * R; dy = dy / d * R; }
    this.knobEl.style.transform = `translate(${dx}px, ${dy}px)`;
    const mag = Math.min(1, d / R);
    this.joy.x = d > 6 ? (dx / Math.max(1e-6, Math.hypot(dx, dy))) * mag : 0;
    this.joy.y = d > 6 ? (dy / Math.max(1e-6, Math.hypot(dx, dy))) * mag : 0;
  }

  /** 每帧采样：返回移动向量与朝向 */
  sample() {
    let mx = this.joy.x, my = this.joy.y;
    const k = this.keys;
    const kx = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    const ky = (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0);
    if (kx || ky) { const d = Math.hypot(kx, ky); mx = kx / d; my = ky / d; }
    if (!this.enabled) { mx = 0; my = 0; }
    this.move = { x: mx, y: my };
    const aim = this.aim && this.aim.dragging ? { x: this.aim.dx, y: this.aim.dy } : (this.mouseDir || { x: mx, y: my });
    return { mx, my, ax: aim.x, ay: aim.y };
  }

  /** 更新按钮冷却显示 */
  setCooldowns(unit, hero) {
    if (!unit) return;
    for (const slot in this.skillEls) {
      const el = this.skillEls[slot];
      const cd = unit.cd[slot] || 0, max = unit.cm[slot] || 1;
      const frac = cd > 0 ? Math.min(1, cd / max) : 0;
      const key = Math.round(frac * 100) + '|' + (cd > 0 ? cd.toFixed(1) : '');
      if (this.cds[slot] === key) continue;
      this.cds[slot] = key;
      el.style.setProperty('--cd', (frac * 360).toFixed(1) + 'deg');
      el.classList.toggle('cooling', frac > 0);
      const num = el.querySelector('.sk-num');
      if (num) num.textContent = cd > 0.05 && slot !== 'basic' ? (cd >= 1 ? cd.toFixed(0) : cd.toFixed(1)) : '';
      // Boss 模式多层充能角标（剩余层数）
      const bc = unit.bc && unit.bc[slot];
      let badge = el.querySelector('.sk-bc');
      if (bc && bc[1] > 1) {
        if (!badge) { badge = document.createElement('span'); badge.className = 'sk-bc'; el.appendChild(badge); }
        badge.textContent = String(bc[0]);
        badge.classList.toggle('empty', bc[0] === 0);
      } else if (badge) badge.remove();
    }
  }

  setEnabled(v) {
    this.enabled = v;
    this.root.classList.toggle('hidden', !v);
    if (!v) { this.joy.id = null; this.joy.x = this.joy.y = 0; this.aim = null; this.aims.clear(); this.mouseCharge = null; this.keyCharge = null; this.keys.clear(); clearInterval(this.basicHold); this.cancelEl.classList.remove('show', 'hot'); }
  }
}
