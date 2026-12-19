// 崩塌角斗场 —— Web Audio 程序化音效与动态 BGM（无任何外部音频文件）
// 总线：sfx / bgm(分层) -> master -> 压缩/限幅 -> 输出。iOS/iPad Safari：首次手势内创建并 resume。
const LS = 'ca.mute';
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

// BGM 分层目标音量（按状态淡入淡出）
const LAYERS = {
  calm:    { pad: 0.8, arp: 0.55, pulse: 0.8, bell: 0.85, lead: 0, drums: 0, bass: 0, tension: 0 },
  battle:  { pad: 0.5, arp: 0.55, pulse: 0,   bell: 0, lead: 1, drums: 1, bass: 1, tension: 0 },
  tension: { pad: 0.5, arp: 0.45, pulse: 0,   bell: 0, lead: 1, drums: 1, bass: 1, tension: 1 },
  boss1:   { pad: 0.7, arp: 0.45, pulse: 0.5, bell: 0.25, lead: 0.55, drums: 0.8, bass: 0.9, tension: 0 },
  boss2:   { pad: 0.5, arp: 0.65, pulse: 0,   bell: 0,    lead: 1.0,  drums: 1.15, bass: 1.1, tension: 0.65 },
  boss3:   { pad: 0.4, arp: 0.80, pulse: 0,   bell: 0,    lead: 1.2,  drums: 1.35, bass: 1.3, tension: 1.25 },
  off:     { pad: 0,   arp: 0,    pulse: 0,   bell: 0, lead: 0, drums: 0, bass: 0, tension: 0 },
};
const CHORDS = [ { root: 45, notes: [57, 60, 64] }, { root: 41, notes: [57, 60, 65] }, { root: 48, notes: [55, 60, 64] }, { root: 43, notes: [55, 59, 62] } ];
const BPM = 112, STEP = 60 / BPM / 4;
const MEL = [
  [[0, 69, 3], [3, 72, 3], [6, 76, 2], [8, 74, 2], [10, 72, 2], [12, 69, 4]],
  [[0, 69, 3], [3, 72, 3], [6, 77, 2], [8, 76, 2], [10, 72, 2], [12, 65, 4]],
  [[0, 67, 3], [3, 72, 3], [6, 76, 2], [8, 79, 3], [11, 76, 2], [13, 74, 3]],
  [[0, 74, 3], [3, 71, 3], [6, 67, 2], [8, 69, 2], [10, 71, 2], [12, 74, 4]],
];
const DUCK = { skyLand: 0.4, collapse: 0.5, ramSlam: 0.5, ramHit: 0.6, quakeSlam: 0.6, markBurst: 0.65, hit: 0.78, wallSlam: 0.5, clang: 0.6, counterSlash: 0.6, wave: 0.65, dash: 0.75, burst: 0.65, flash: 0.65, frenzy: 0.55, weaken: 0.55, cleanse: 0.6, sprint: 0.7, swing: 0.85, roar: 0.5, gulp: 0.6, spitLand: 0.6, flame: 0.75, beam: 0.55, aegisBreak: 0.65, holyBurst: 0.7, sigil: 0.75, death: 0.5, win: 0.6, lose: 0.6, fight: 0.6 };
const MIN_GAP = { hit: 0.05, zone: 0.4, click: 0.03, stack: 0.05, immune: 0.15, shield: 0.1, digest: 0.2, burn: 0.3, ttCharge: 0.2, flame: 0.2, refine: 0.3, arrow: 0.06, split: 0.06, holyStack: 0.08 };

export class AudioEngine {
  constructor() {
    this.ctx = null; this.ready = false; this.unlocked = false; this.offline = false; this.duckT = 0; this.offset = 0;
    this.muted = false; try { this.muted = localStorage.getItem(LS) === '1'; } catch {}
    this.state = 'off'; this.voices = 0; this._vm = 1; this.last = {}; this.listeners = [];
    this.stats = { played: 0, errors: 0, last: '' };
    this.step = 0; this.nextTime = 0; this.timer = null;
  }
  // ---------- 初始化 / 解锁 ----------
  installUnlock() {
    const h = () => this.unlock();
    for (const ev of ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'mousedown', 'keydown', 'click']) window.addEventListener(ev, h, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => this.onVisibility());
    window.addEventListener('pagehide', () => { if (this.ctx && this.ctx.state === 'running') this.ctx.suspend().catch(() => {}); });
  }
  unlock() {
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.attach(new AC({ latencyHint: 'interactive' }));
      }
      const c = this.ctx;
      if (c.state !== 'running' && !document.hidden) c.resume().then(() => this.afterRunning()).catch(() => {});
      if (!this.unlocked) {   // iOS：在手势内播放一个静音缓冲以真正解锁
        const b = c.createBuffer(1, 1, 22050), s = c.createBufferSource(); s.buffer = b; s.connect(c.destination); s.start(0);
        this.unlocked = true;
      }
      this.afterRunning();
    } catch (e) { this.stats.errors++; }
  }
  afterRunning() { if (this.ctx && this.ctx.state === 'running') { this.startScheduler(); this.emit(); } }
  attach(ctx) {
    this.ctx = ctx;
    const c = ctx;
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.85;
    this.comp = c.createDynamicsCompressor();
    this.comp.threshold.value = -16; this.comp.knee.value = 12; this.comp.ratio.value = 6; this.comp.attack.value = 0.003; this.comp.release.value = 0.18;
    this.limit = c.createDynamicsCompressor();
    this.limit.threshold.value = -3; this.limit.knee.value = 0; this.limit.ratio.value = 20; this.limit.attack.value = 0.001; this.limit.release.value = 0.08;
    this.master.connect(this.comp); this.comp.connect(this.limit); this.limit.connect(c.destination);
    this.sfxBus = c.createGain(); this.sfxBus.gain.value = 1.3; this.sfxBus.connect(this.master);
    this.duck = c.createGain(); this.duck.gain.value = 1; this.duck.connect(this.master);
    this.bgmBus = c.createGain(); this.bgmBus.gain.value = 0.62; this.bgmBus.connect(this.duck);
    // 旋律回声（营造空间感）
    this.delayIn = c.createGain(); this.delayIn.gain.value = 0.38;
    this.delay = c.createDelay(1); this.delay.delayTime.value = 60 / BPM * 0.75;
    this.fb = c.createGain(); this.fb.gain.value = 0.34;
    this.fbLp = c.createBiquadFilter(); this.fbLp.type = 'lowpass'; this.fbLp.frequency.value = 2600;
    this.delayIn.connect(this.delay); this.delay.connect(this.fbLp); this.fbLp.connect(this.fb); this.fb.connect(this.delay); this.fbLp.connect(this.bgmBus);
    this.layers = {};
    for (const k of Object.keys(LAYERS.calm)) { const g = c.createGain(); g.gain.value = 0; g.connect(this.bgmBus); if (k === 'lead' || k === 'bell') g.connect(this.delayIn); this.layers[k] = g; }
    if (!this.offline) ctx.onstatechange = () => this.emit();
    const len = c.sampleRate * 2, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    let seed = 12345; for (let i = 0; i < len; i++) { seed = (seed * 1664525 + 1013904223) >>> 0; d[i] = seed / 2147483648 - 1; }
    this.noiseBuf = buf;
    this.ready = true;
    this.applyLayers();
  }
  get now() { return this.ctx.currentTime + this.offset; }
  get live() { return this.ready && !this.muted && (this.offline || this.ctx.state === 'running'); }
  onVisibility() {
    if (!this.ctx || this.offline) return;
    if (document.hidden) { this.ctx.suspend().catch(() => {}); }
    else if (this.unlocked) { this.ctx.resume().then(() => { this.nextTime = this.ctx.currentTime + 0.08; this.afterRunning(); }).catch(() => {}); }
  }
  // ---------- 静音 ----------
  setMuted(m) {
    this.muted = !!m;
    try { localStorage.setItem(LS, m ? '1' : '0'); } catch {}
    if (this.ready) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.85, this.ctx.currentTime, 0.05);
    this.emit();
  }
  toggleMute() { this.setMuted(!this.muted); return this.muted; }
  onChange(fn) { this.listeners.push(fn); }
  emit() { for (const f of this.listeners) f(this); }

  /** 音效闪避：重击瞬间压低音乐，随后平滑回升 */
  duckBgm(depth) {
    if (!this.ready) return;
    const t = this.ctx.currentTime, g = this.duck.gain;
    g.cancelScheduledValues(t); g.setTargetAtTime(depth, t, 0.012); g.setTargetAtTime(1, t + 0.09, 0.16);
  }
  // ---------- 合成基元 ----------
  tone(o) {
    const c = this.ctx, bgm = !!o.bus;
    if (!bgm && !this.offline && this.voices > 40) return;
    const { f, f2, dur = 0.2, type = 'sine', vol = 0.2, at = 0, att = 0.004, lp, det = 0 } = o;
    const t = this.now + at + 0.002, v = vol * (bgm ? 1 : this._vm);
    const osc = c.createOscillator(); osc.type = type; osc.frequency.setValueAtTime(f, t);
    if (f2) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur);
    if (det) osc.detune.value = det;
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(Math.max(0.0002, v), t + att);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    if (lp) { const fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = lp; osc.connect(fl); fl.connect(g); } else osc.connect(g);
    g.connect(o.bus || this.sfxBus);
    osc.start(t); osc.stop(t + dur + 0.05);
    if (!bgm) { this.voices++; osc.onended = () => { this.voices--; }; }
  }
  noise(o) {
    const c = this.ctx, bgm = !!o.bus;
    if (!bgm && !this.offline && this.voices > 40) return;
    const { dur = 0.15, type = 'bandpass', f = 1000, f2, q = 1, vol = 0.2, at = 0, att = 0.003 } = o;
    const t = this.now + at + 0.002, v = vol * (bgm ? 1 : this._vm);
    const s = c.createBufferSource(); s.buffer = this.noiseBuf;
    const fl = c.createBiquadFilter(); fl.type = type; fl.Q.value = q; fl.frequency.setValueAtTime(f, t);
    if (f2) fl.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(Math.max(0.0002, v), t + att);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl); fl.connect(g); g.connect(o.bus || this.sfxBus);
    s.start(t, (Math.abs(Math.sin(t * 977)) * 1.5), dur + 0.05);
    if (!bgm) { this.voices++; s.onended = () => { this.voices--; }; }
  }
  /** 金属钟鸣：不谐和泛音 */
  bell(base, ratios, dur, vol, at = 0, type = 'sine') { ratios.forEach((r, i) => this.tone({ f: base * r, dur: dur * (1 - i * 0.12), vol: vol / (1 + i * 0.5), at, type, att: 0.002 })); }
  thump(vol = 0.6, f = 120, f2 = 40, dur = 0.3, at = 0) { this.tone({ f, f2, dur, vol, at, att: 0.002 }); }

  // ---------- 音效入口 ----------
  /** name: 事件名；arg: 参数；mine: 是否与本机玩家相关（相关音量更大） */
  sfx(name, arg, mine = true) {
    if (!this.live) return;
    const key = name === 'hit' ? 'hit' + (arg === 'zone' ? 'z' : '') : name;
    const gap = (arg === 'zone' && name === 'hit') ? MIN_GAP.zone : (MIN_GAP[name] || 0.02);
    const now = performance.now() / 1000;
    if (this.last[key] && now - this.last[key] < gap) return;
    this.last[key] = now;
    this._vm = mine ? 1 : 0.75;
    if (DUCK[name]) this.duckBgm(DUCK[name]);
    try { const fn = this['s_' + name]; if (fn) { fn.call(this, arg); this.stats.played++; this.stats.last = name; } }
    catch (e) { this.stats.errors++; }
  }
  // 普攻：1、2 段轻快挥剑；第 3 段金属重斩 + 低音
  s_swing(i) {
    if (i < 2) {
      this.noise({ type: 'bandpass', f: i ? 1500 : 1900, f2: i ? 600 : 750, q: 1.3, dur: 0.17, vol: 0.2 });
      this.tone({ f: i ? 760 : 920, f2: 380, dur: 0.1, vol: 0.05, type: 'triangle' });
    } else {
      this.noise({ type: 'bandpass', f: 1300, f2: 260, q: 1, dur: 0.26, vol: 0.3 });
      this.bell(1100, [1, 1.5, 2.1], 0.3, 0.05, 0, 'triangle');
      this.thump(0.5, 130, 45, 0.24, 0.05);
    }
  }
  s_hit(k) {
    if (k === 'zone') { this.tone({ f: 180, f2: 120, dur: 0.1, vol: 0.06 }); return; }
    if (k === 'true') { this.tone({ f: 620, f2: 380, dur: 0.14, vol: 0.09, type: 'triangle' }); this.noise({ f: 3000, dur: 0.05, vol: 0.06 }); return; }
    if (k === 'exec') { this.thump(0.7, 110, 36, 0.5); this.noise({ type: 'lowpass', f: 900, f2: 120, dur: 0.35, vol: 0.4 }); this.bell(520, [1, 1.7], 0.3, 0.08); return; }
    if (k === 'slam') return;
    this.noise({ type: 'bandpass', f: 1900, q: 1.4, dur: 0.05, vol: 0.1 });
    this.tone({ f: 240, f2: 110, dur: 0.09, vol: 0.14 });
  }
  // 3v3：金币
  s_levelUp() { this.bell(660, [1, 1.5, 2], 0.35, 0.06, 0, 'triangle'); this.bell(990, [1, 1.5], 0.3, 0.05, 0.09, 'triangle'); }
  s_coin() { this.bell(1480, [1, 1.5], 0.12, 0.035, 0, 'triangle'); }
  // S1 瞬影突刺
  s_dash() {
    this.noise({ type: 'bandpass', f: 350, f2: 3200, q: 1.8, dur: 0.28, vol: 0.26 });
    this.tone({ f: 260, f2: 780, dur: 0.22, vol: 0.05, type: 'triangle', lp: 1800 });
  }
  s_pierce() {
    this.tone({ f: 1900, f2: 900, dur: 0.1, vol: 0.12, type: 'triangle' });
    this.noise({ type: 'highpass', f: 3500, dur: 0.07, vol: 0.12 });
    this.tone({ f: 520, f2: 240, dur: 0.28, vol: 0.09, at: 0.04, lp: 1200 });   // 减速的沉滞感
  }
  // S2 御风架势
  s_stance() { this.bell(880, [1, 1.5, 2.01], 0.75, 0.1); this.tone({ f: 220, dur: 0.5, vol: 0.09, att: 0.05 }); }
  s_stanceMiss() { this.noise({ type: 'bandpass', f: 900, f2: 380, q: 1, dur: 0.3, vol: 0.12, att: 0.03 }); }
  s_clang() {
    this.bell(1180, [1, 1.5, 2.25, 2.95], 0.6, 0.1, 0, 'triangle');
    this.noise({ type: 'highpass', f: 4200, dur: 0.05, vol: 0.2 });
    this.tone({ f: 330, f2: 300, dur: 0.35, vol: 0.06 });
  }
  s_counterSlash() { this.noise({ type: 'bandpass', f: 2200, f2: 220, q: 0.9, dur: 0.32, vol: 0.34 }); this.thump(0.5, 150, 50, 0.22, 0.03); }
  s_knockback() { this.tone({ f: 210, f2: 60, dur: 0.2, vol: 0.5 }); this.noise({ type: 'lowpass', f: 900, f2: 200, dur: 0.14, vol: 0.25 }); }
  s_wallSlam() {
    this.thump(0.85, 95, 30, 0.45);
    this.noise({ type: 'lowpass', f: 700, f2: 90, dur: 0.32, vol: 0.5 });
    this.noise({ type: 'highpass', f: 3000, dur: 0.06, vol: 0.18 });
    this.tone({ f: 2400, f2: 2300, dur: 0.85, vol: 0.06, at: 0.08, att: 0.01 });     // 眩晕鸣响
    this.tone({ f: 3180, f2: 3100, dur: 0.6, vol: 0.03, at: 0.1, att: 0.01 });
  }
  // S3 裂空剑气
  s_charge() { this.tone({ f: 180, f2: 720, dur: 0.23, vol: 0.1, att: 0.06, lp: 1500, type: 'sawtooth' }); this.tone({ f: 360, f2: 1440, dur: 0.22, vol: 0.05, att: 0.08, type: 'triangle' }); }
  s_wave() {
    this.noise({ type: 'bandpass', f: 600, f2: 5200, q: 3, dur: 0.38, vol: 0.28 });
    this.tone({ f: 980, f2: 300, dur: 0.3, vol: 0.09, type: 'triangle' });
    this.thump(0.3, 140, 60, 0.15);
  }
  s_knockup() { this.tone({ f: 300, f2: 950, dur: 0.26, vol: 0.14, type: 'triangle' }); }
  s_shred() {
    this.noise({ type: 'highpass', f: 5000, dur: 0.26, vol: 0.18 });
    [2093, 2637, 3136, 3951].forEach((f, i) => this.tone({ f: f * (1 + i * 0.003), dur: 0.28, vol: 0.05, at: i * 0.025, type: 'triangle' }));
  }
  // 风印 / 状态
  s_stack(n) { const f = [660, 784, 988][Math.max(0, Math.min(2, n - 1))]; this.tone({ f, dur: 0.38, vol: 0.14, type: 'triangle' }); this.tone({ f: f * 2, dur: 0.3, vol: 0.05 }); }
  s_burst() { [988, 1319, 1760, 2349].forEach((f, i) => this.tone({ f, dur: 0.3, vol: 0.12, at: i * 0.04, type: 'triangle' })); this.noise({ type: 'highpass', f: 6000, dur: 0.18, vol: 0.12 }); }
  s_shield() { this.tone({ f: 330, f2: 440, dur: 0.55, vol: 0.1, att: 0.15 }); this.tone({ f: 495, f2: 660, dur: 0.5, vol: 0.05, att: 0.18 }); }
  s_rune() { [784, 1047, 1319, 1568].forEach((f, i) => this.tone({ f, dur: 0.6, vol: 0.11, at: i * 0.07 })); }
  s_runeSpawn() { this.bell(1047, [1, 1.5], 0.8, 0.07); }
  s_immune() { this.tone({ f: 1400, f2: 1100, dur: 0.08, vol: 0.06, type: 'triangle' }); }
  s_interrupt() { this.tone({ f: 420, f2: 200, dur: 0.14, vol: 0.09, type: 'triangle' }); }
  s_death() { this.thump(0.8, 110, 32, 0.65); this.noise({ type: 'lowpass', f: 800, f2: 90, dur: 0.5, vol: 0.4 }); }
  // 回合提示
  s_roundStart() { this.tone({ f: 330, dur: 0.3, vol: 0.1 }); this.tone({ f: 440, dur: 0.4, vol: 0.1, at: 0.16 }); }
  s_fight() { [523, 784].forEach(f => this.tone({ f, dur: 0.45, vol: 0.1, type: 'triangle' })); this.noise({ type: 'bandpass', f: 500, f2: 3000, q: 1.5, dur: 0.3, vol: 0.14 }); this.thump(0.4, 100, 50, 0.2); }
  s_win() { [523, 659, 784, 1047].forEach((f, i) => { this.tone({ f, dur: 0.6, vol: 0.12, at: i * 0.1, type: 'triangle' }); this.tone({ f: f / 2, dur: 0.6, vol: 0.06, at: i * 0.1 }); }); }
  s_lose() { [392, 330, 262].forEach((f, i) => this.tone({ f, dur: 0.6, vol: 0.12, at: i * 0.15, type: 'triangle', lp: 1400 })); }
  // —— 小技能 ——
  s_flash() {
    this.noise({ type: 'bandpass', f: 900, f2: 6500, q: 2.2, dur: 0.2, vol: 0.34 });
    this.tone({ f: 500, f2: 2600, dur: 0.16, vol: 0.14, type: 'sawtooth', lp: 3200 });
    this.bell(1568, [1, 1.33, 1.68], 0.55, 0.1, 0.06, 'triangle');
    this.thump(0.35, 160, 70, 0.12, 0.1);
  }
  s_redirect() { this.tone({ f: 1760, f2: 2960, dur: 0.12, vol: 0.12, type: 'square', lp: 4000 }); this.noise({ type: 'highpass', f: 5000, dur: 0.06, vol: 0.14 }); this.bell(2349, [1, 1.5], 0.3, 0.07, 0.04, 'triangle'); }
  s_frenzy() {
    this.tone({ f: 80, f2: 190, dur: 0.7, vol: 0.34, type: 'sawtooth', lp: 650, att: 0.03 });
    this.noise({ type: 'lowpass', f: 400, f2: 2200, q: 0.8, dur: 0.65, vol: 0.34 });
    this.tone({ f: 220, f2: 880, dur: 0.45, vol: 0.12, type: 'triangle', att: 0.05 });
    this.thump(0.7, 120, 40, 0.3); this.thump(0.5, 140, 50, 0.25, 0.18);
  }
  s_weaken() {
    this.tone({ f: 200, f2: 46, dur: 1.0, vol: 0.5, att: 0.02 });
    this.tone({ f: 330, f2: 110, dur: 0.8, vol: 0.14, type: 'triangle', det: 12, lp: 900 });
    this.noise({ type: 'lowpass', f: 1000, f2: 110, dur: 0.8, vol: 0.34 });
    this.tone({ f: 90, f2: 70, dur: 0.9, vol: 0.18, at: 0.1, type: 'sawtooth', lp: 220 });
  }
  s_cleanse() {
    this.bell(1760, [1, 1.5, 2.01, 2.7, 3.2], 1.0, 0.12, 0, 'sine');
    [1319, 1760, 2349, 3136].forEach((f, i) => this.tone({ f, dur: 0.4, vol: 0.1, at: i * 0.05, type: 'triangle' }));
    this.noise({ type: 'highpass', f: 6500, dur: 0.4, vol: 0.14 });
  }
  s_sprint() {
    this.noise({ type: 'bandpass', f: 300, f2: 2600, q: 1.1, dur: 0.55, vol: 0.4, att: 0.04 });
    this.tone({ f: 500, f2: 900, dur: 0.14, vol: 0.12, type: 'triangle' }); this.tone({ f: 640, f2: 1100, dur: 0.14, vol: 0.1, type: 'triangle', at: 0.08 });
    this.tone({ f: 140, f2: 360, dur: 0.4, vol: 0.2 });
  }
  // —— 吞天之兽 ——
  s_ttCharge() {   // 蓄力低鸣（逐渐升高）
    this.tone({ f: 55, f2: 110, dur: 1.0, vol: 0.34, type: 'sawtooth', lp: 420, att: 0.12 });
    this.tone({ f: 110, f2: 220, dur: 1.0, vol: 0.08, type: 'triangle', att: 0.2, det: 9 });
    this.noise({ type: 'lowpass', f: 200, f2: 600, dur: 0.9, vol: 0.12, att: 0.2 });
  }
  s_roar(k = 0.5) {   // 震岳咆哮：低频咆哮 + 冲击
    const v = 0.6 + 0.4 * (+k || 0);
    this.thump(0.9 * v, 90, 28, 0.55);
    this.tone({ f: 70, f2: 45, dur: 0.75, vol: 0.4 * v, type: 'sawtooth', lp: 520, att: 0.01 });
    this.noise({ type: 'lowpass', f: 1400, f2: 120, q: 0.7, dur: 0.6, vol: 0.5 * v });
    this.noise({ type: 'bandpass', f: 380, f2: 160, q: 2, dur: 0.5, vol: 0.2 * v, at: 0.04 });
  }
  s_tongue() { this.noise({ type: 'bandpass', f: 600, f2: 2600, q: 2.5, dur: 0.18, vol: 0.28 }); this.tone({ f: 300, f2: 900, dur: 0.14, vol: 0.12, type: 'triangle' }); }
  s_tongueHit() { this.tone({ f: 180, f2: 90, dur: 0.16, vol: 0.3 }); this.noise({ type: 'lowpass', f: 900, f2: 300, dur: 0.12, vol: 0.25 }); }
  s_gulp() {   // 吞噬：两段下滑的咕噜声
    this.tone({ f: 260, f2: 70, dur: 0.28, vol: 0.45, att: 0.01 });
    this.tone({ f: 200, f2: 60, dur: 0.3, vol: 0.35, at: 0.14, att: 0.01 });
    this.noise({ type: 'lowpass', f: 700, f2: 150, dur: 0.35, vol: 0.3 });
  }
  s_digest() { this.tone({ f: 95, f2: 70, dur: 0.16, vol: 0.28, att: 0.02 }); this.noise({ type: 'lowpass', f: 380, dur: 0.12, vol: 0.12 }); }
  s_spit() { this.noise({ type: 'bandpass', f: 400, f2: 1800, q: 1.4, dur: 0.22, vol: 0.32 }); this.tone({ f: 140, f2: 420, dur: 0.16, vol: 0.2, type: 'triangle' }); }
  s_spitLand() { this.thump(0.8, 120, 36, 0.36); this.noise({ type: 'lowpass', f: 900, f2: 120, dur: 0.3, vol: 0.4 }); this.tone({ f: 2200, f2: 2100, dur: 0.6, vol: 0.05, at: 0.06 }); }
  s_flame() {   // 炼狱吐息：持续呼啸 1.6 秒
    this.noise({ type: 'bandpass', f: 500, f2: 1400, q: 0.6, dur: 1.65, vol: 0.34, att: 0.06 });
    this.noise({ type: 'lowpass', f: 300, f2: 700, dur: 1.6, vol: 0.22, att: 0.08 });
    this.tone({ f: 80, f2: 60, dur: 1.4, vol: 0.12, type: 'sawtooth', lp: 300, att: 0.1 });
  }
  // —— 神圣射手 ——
  s_arrow() { this.tone({ f: 1500, f2: 2400, dur: 0.09, vol: 0.12, type: 'triangle' }); this.noise({ type: 'highpass', f: 3200, dur: 0.07, vol: 0.1 }); }
  s_split() { [1760, 2217, 2637].forEach((f, i) => this.tone({ f, dur: 0.12, vol: 0.05, at: i * 0.018, type: 'triangle' })); }
  s_aegis() { this.bell(880, [1, 2, 3], 0.7, 0.12, 0.02); this.tone({ f: 440, f2: 660, dur: 0.3, vol: 0.12, type: 'triangle' }); }
  s_aegisBreak() { this.noise({ type: 'highpass', f: 2500, f2: 800, dur: 0.28, vol: 0.32 }); [1320, 990, 740].forEach((f, i) => this.tone({ f, dur: 0.12, vol: 0.1, at: i * 0.04, type: 'square', lp: 3000 })); }
  s_aegisEnd() { this.bell(1320, [1, 1.5], 0.5, 0.06, 0.15); }
  s_leap() { this.noise({ type: 'bandpass', f: 900, f2: 3000, q: 1.2, dur: 0.22, vol: 0.28 }); this.tone({ f: 500, f2: 1400, dur: 0.18, vol: 0.12, type: 'triangle' }); }
  s_sigil() { this.thump(0.5, 260, 120, 0.2); this.bell(660, [1, 2.01], 0.6, 0.12, 0.25); }
  s_beamCharge() { this.tone({ f: 300, f2: 1600, dur: 0.6, vol: 0.14, type: 'sawtooth', lp: 2400, att: 0.05 }); this.tone({ f: 600, f2: 3200, dur: 0.6, vol: 0.06, type: 'triangle', att: 0.05 }); }
  s_beam() { this.noise({ type: 'bandpass', f: 2400, f2: 600, q: 0.8, dur: 0.5, vol: 0.4 }); this.tone({ f: 1200, f2: 300, dur: 0.45, vol: 0.2, type: 'sawtooth', lp: 3000 }); this.thump(0.6, 150, 50, 0.3); }
  s_holyStack() { this.tone({ f: 1975, dur: 0.12, vol: 0.06, type: 'triangle' }); }
  s_holyBurst() { this.bell(1046, [1, 1.5, 2], 0.6, 0.16, 0.3); this.noise({ type: 'highpass', f: 1800, dur: 0.18, vol: 0.2 }); }
  s_burn() { this.noise({ type: 'highpass', f: 2600, dur: 0.05, vol: 0.12 }); this.noise({ type: 'bandpass', f: 1800, q: 3, dur: 0.04, vol: 0.08, at: 0.05 }); }
  s_refine() { [784, 1175, 1568].forEach((f, i) => this.tone({ f, dur: 0.5, vol: 0.09, at: i * 0.06, type: 'triangle' })); this.bell(1568, [1, 1.5], 0.6, 0.05, 0.18); }
  s_heal() { this.tone({ f: 880, f2: 1320, dur: 0.12, vol: 0.05, type: 'triangle' }); }
  s_click() { this.tone({ f: 760, f2: 520, dur: 0.05, vol: 0.07 }); this.noise({ type: 'highpass', f: 4000, dur: 0.02, vol: 0.03 }); }

  // ---------- 动态 BGM ----------
  setBgm(state) {
    if (state === this.state) return;
    this.state = state; this.applyLayers();
  }
  applyLayers() {
    if (!this.ready) return;
    const tgt = LAYERS[this.state] || LAYERS.off, t = this.ctx.currentTime;
    for (const k in this.layers) this.layers[k].gain.setTargetAtTime(tgt[k], t, 0.7);
  }
  startScheduler() {
    if (this.timer || this.offline) return;
    this.nextTime = this.ctx.currentTime + 0.1; this.step = 0;
    this.timer = setInterval(() => this.pump(), 50);
  }
  pump() {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    if (this.nextTime < c.currentTime - 0.3) this.nextTime = c.currentTime + 0.05;
    while (this.nextTime < c.currentTime + 0.35) {
      if (!this.muted && this.state !== 'off') { try { this.bgmStep(this.step, this.nextTime); } catch { this.stats.errors++; } }
      const tempo = this.bgmState === 'boss3' ? 0.74 : this.bgmState === 'boss2' ? 0.86 : 1;
      this.nextTime += STEP * tempo; this.step = (this.step + 1) % 64;
    }
  }
  bgmStep(n, t) {
    const L = this.layers, tg = LAYERS[this.state], bar = Math.floor(n / 16), s = n % 16, ch = CHORDS[bar];
    const at = t - this.now;
    const on = k => tg[k] > 0.02;
    const T = o => this.tone({ ...o, at: at + (o.at || 0) });
    const N = o => this.noise({ ...o, at: at + (o.at || 0) });
    const D = STEP * 16;
    // 铺底：温暖的双层 Pad + 根音
    if (s === 0 && on('pad')) {
      for (const m of ch.notes) {
        T({ f: mtof(m), dur: D * 1.08, vol: 0.2, type: 'triangle', att: 0.45, lp: 1400, bus: L.pad, det: -5 });
        T({ f: mtof(m), dur: D * 1.08, vol: 0.11, type: 'sawtooth', att: 0.6, lp: 700, bus: L.pad, det: 6 });
      }
      T({ f: mtof(ch.root), dur: D, vol: 0.24, att: 0.25, bus: L.pad });
    }
    // 琶音
    if (on('arp') && [0, 3, 6, 10, 12].includes(s)) {
      const k = [0, 3, 6, 10, 12].indexOf(s);
      T({ f: mtof(ch.notes[k % 3] + 12 + (k === 4 ? 12 : 0)), dur: 0.42, vol: 0.2, type: 'triangle', lp: 2800, bus: L.arp });
    }
    // 安静：心跳脉冲 + 空灵钟音动机
    if (on('pulse') && (s === 0 || s === 10)) T({ f: mtof(ch.root + 12), dur: 0.55, vol: s === 0 ? 0.3 : 0.17, lp: 700, bus: L.pulse });
    if (on('bell')) for (const [ms, midi] of MEL[bar]) if (ms === s && (s === 0 || s === 8 || s === 10)) {
      T({ f: mtof(midi), dur: 1.4, vol: 0.26, type: 'sine', att: 0.01, bus: L.bell });
      T({ f: mtof(midi + 12), dur: 0.9, vol: 0.07, type: 'triangle', att: 0.01, bus: L.bell });
    }
    // 战斗：主旋律
    if (on('lead')) for (const [ms, midi, len] of MEL[bar]) if (ms === s) {
      const d = STEP * len * 0.95;
      T({ f: mtof(midi), dur: d + 0.12, vol: 0.2, type: 'triangle', att: 0.006, lp: 3600, bus: L.lead });
      T({ f: mtof(midi), dur: d + 0.08, vol: 0.06, type: 'square', att: 0.006, lp: 2400, bus: L.lead, det: 7 });
    }
    // 打击乐：四四拍底鼓 + 反拍军鼓/拍手 + 十六分踩镲
    if (on('drums')) {
      if (s % 4 === 0) { T({ f: 135, f2: 42, dur: 0.22, vol: 0.85, att: 0.002, bus: L.drums }); N({ type: 'lowpass', f: 300, dur: 0.04, vol: 0.2, bus: L.drums }); }
      if (s === 4 || s === 12) { N({ type: 'bandpass', f: 2100, q: 0.7, dur: 0.14, vol: 0.3, bus: L.drums }); T({ f: 200, f2: 130, dur: 0.1, vol: 0.2, type: 'triangle', bus: L.drums }); }
      if (s % 2 === 0) N({ type: 'highpass', f: 8000, dur: 0.04, vol: s % 4 === 2 ? 0.16 : 0.08, bus: L.drums });
      if (s === 7 || s === 15) N({ type: 'highpass', f: 7000, dur: 0.07, vol: 0.1, bus: L.drums });
      if (this.state === 'tension' && s % 2 === 1) N({ type: 'highpass', f: 9000, dur: 0.03, vol: 0.07, bus: L.drums });
      if (this.state === 'tension' && bar === 3 && s >= 12) N({ type: 'bandpass', f: 1800, q: 0.7, dur: 0.07, vol: 0.14, bus: L.drums });
    }
    // 温暖低音（锯齿 + 正弦）
    if (on('bass') && [0, 3, 6, 8, 11, 14].includes(s)) {
      const oct = (s === 6 || s === 14) ? 12 : 0;
      T({ f: mtof(ch.root + oct), dur: 0.2, vol: 0.34, type: 'sawtooth', lp: 480, bus: L.bass });
      T({ f: mtof(ch.root + oct), dur: 0.24, vol: 0.3, type: 'sine', bus: L.bass });
    }
    // 紧张层：十六分高频脉冲 + 失谐持续音 + 小节末上升噪声
    if (on('tension')) {
      T({ f: mtof(ch.root + 31 + (s % 8 === 7 ? 12 : 0)), dur: 0.11, vol: s % 4 === 0 ? 0.15 : 0.08, type: 'triangle', lp: 3200, bus: L.tension });
      if (s === 0) T({ f: mtof(ch.root + 18), dur: D, vol: 0.12, att: 0.8, bus: L.tension, det: 9 });
      if (s === 8) N({ type: 'bandpass', f: 400, f2: 6500, q: 1.5, dur: STEP * 8, vol: 0.14, att: STEP * 6, bus: L.tension });
    }
  }
}

export const audio = new AudioEngine();
if (typeof window !== 'undefined') { audio.installUnlock(); window.__audio = audio; }
