// 输入：左侧浮动摇杆 + 右侧普攻/技能扇形按钮（拖动瞄准、拖到"取消"区取消）+ 桌面 WASD/鼠标/按键
const DRAG_THRESHOLD = 16;
const KEYMAP = { KeyJ: 'basic', Space: 'basic', KeyQ: 's1', Digit1: 's1', KeyE: 's2', Digit2: 's2', KeyR: 's3', Digit3: 's3' };

export class Controls {
  constructor(root, canvas) {
    this.root = root; this.canvas = canvas;
    this.move = { x: 0, y: 0 };
    this.mouseDir = null;              // 桌面鼠标朝向（相对英雄）
    this.heroScreen = { x: 0, y: 0 };
    this.acts = []; this.seq = 1;
    this.aim = null;                   // 正在拖动瞄准：{ slot, kind, dx, dy, dragging, cancel }
    this.keys = new Set();
    this.joy = { id: null, ox: 0, oy: 0, x: 0, y: 0 };
    this.enabled = false;
    this.skillEls = {};
    this.cds = {};
    this.basicHold = null;
    this.build();
    this.bind();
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

  /** 根据英雄配置生成按钮：普攻居中，2–4 个技能沿弧线排列 */
  setHero(hero) {
    const skills = hero.skills.slice(0, 4);
    const n = skills.length;
    const arcs = { 1: [225], 2: [195, 255], 3: [180, 225, 270], 4: [180, 210, 240, 270] };
    const rad = n >= 4 ? 112 : 104;
    const keyHint = { basic: 'J', s1: 'Q', s2: 'E', s3: 'R' };
    let html = `<button class="sk sk-basic" data-slot="basic" data-kind="basic"><span class="sk-name">${hero.basic.short}</span><i class="sk-key">${keyHint.basic}</i><span class="sk-cd"></span></button>`;
    skills.forEach((s, i) => {
      const a = arcs[n][i] * Math.PI / 180;
      const x = Math.cos(a) * rad, y = Math.sin(a) * rad;
      html += `<button class="sk" data-slot="${s.slot}" data-kind="${s.aim}" style="--dx:${x.toFixed(1)}px;--dy:${y.toFixed(1)}px"><span class="sk-name">${s.short}</span><i class="sk-key">${keyHint[s.slot] || ''}</i><span class="sk-cd"></span><b class="sk-num"></b></button>`;
    });
    this.skillsEl.innerHTML = html;
    this.skillEls = {};
    for (const el of this.skillsEl.querySelectorAll('.sk')) {
      this.skillEls[el.dataset.slot] = el;
      el.addEventListener('pointerdown', e => this.onSkillDown(e, el));
      el.addEventListener('contextmenu', e => e.preventDefault());
    }
  }

  push(slot, ax = 0, ay = 0) { this.acts.push({ slot, ax: Math.round(ax * 1000) / 1000, ay: Math.round(ay * 1000) / 1000, seq: this.seq++ }); }
  takeActs() { const a = this.acts; this.acts = []; return a; }

  onSkillDown(e, el) {
    if (!this.enabled) return;
    e.preventDefault(); e.stopPropagation();
    const slot = el.dataset.slot, kind = el.dataset.kind;
    if (e.pointerType === 'mouse') {           // 桌面点击按钮：朝鼠标方向直接释放
      const d = this.mouseDir || { x: 0, y: 0 };
      this.push(slot, d.x, d.y);
      return;
    }
    if (kind === 'none') { this.push(slot); el.classList.add('pressed'); setTimeout(() => el.classList.remove('pressed'), 120); return; }
    const r = el.getBoundingClientRect();
    this.aim = { id: e.pointerId, slot, kind, cx: r.left + r.width / 2, cy: r.top + r.height / 2, dx: 0, dy: 0, dragging: false, cancel: false, el };
    el.classList.add('pressed');
    if (slot === 'basic') {
      this.push('basic');
      clearInterval(this.basicHold);
      this.basicHold = setInterval(() => { if (this.aim && this.aim.slot === 'basic') { const a = this.aim; this.push('basic', a.dragging ? a.dx : 0, a.dragging ? a.dy : 0); } }, 140);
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
      if (this.aim && e.pointerId === this.aim.id) {
        const a = this.aim;
        const dx = e.clientX - a.cx, dy = e.clientY - a.cy;
        const d = Math.hypot(dx, dy);
        if (d > DRAG_THRESHOLD) { a.dragging = true; a.dx = dx / d; a.dy = dy / d; }
        const cr = this.cancelEl.getBoundingClientRect();
        a.cancel = a.slot !== 'basic' && e.clientX > cr.left - 10 && e.clientX < cr.right + 10 && e.clientY > cr.top - 10 && e.clientY < cr.bottom + 10;
        this.cancelEl.classList.toggle('hot', a.cancel);
      }
      if (e.pointerType === 'mouse') this.updateMouse(e.clientX, e.clientY);
    }, opt);
    const up = e => {
      if (e.pointerId === this.joy.id) { this.joy.id = null; this.joy.x = 0; this.joy.y = 0; this.joyEl.classList.remove('active'); this.knobEl.style.transform = ''; }
      if (this.aim && e.pointerId === this.aim.id) {
        const a = this.aim; this.aim = null;
        a.el.classList.remove('pressed');
        this.cancelEl.classList.remove('show', 'hot');
        if (a.slot === 'basic') { clearInterval(this.basicHold); return; }
        if (!a.cancel) this.push(a.slot, a.dragging ? a.dx : 0, a.dragging ? a.dy : 0);
      }
    };
    window.addEventListener('pointerup', up);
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
      if (slot && !e.repeat) { const d = this.mouseDir || { x: 0, y: 0 }; this.push(slot, d.x, d.y); }
      if (slot || e.code.startsWith('Arrow')) e.preventDefault();
    });
    window.addEventListener('keyup', e => this.keys.delete(e.code));
    window.addEventListener('blur', () => { this.keys.clear(); });
  }

  updateMouse(x, y) {
    const dx = x - this.heroScreen.x, dy = y - this.heroScreen.y;
    const d = Math.hypot(dx, dy);
    if (d > 4) this.mouseDir = { x: dx / d, y: dy / d };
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
    }
  }

  setEnabled(v) {
    this.enabled = v;
    this.root.classList.toggle('hidden', !v);
    if (!v) { this.joy.id = null; this.joy.x = this.joy.y = 0; this.aim = null; this.keys.clear(); clearInterval(this.basicHold); this.cancelEl.classList.remove('show', 'hot'); }
  }
}
