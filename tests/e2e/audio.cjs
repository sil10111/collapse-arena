// 音频端到端：node tests/e2e/audio.cjs <url> <desktop|mobile> <screenshot>
const { chromium } = require('playwright');
const [url, kind = 'desktop', shot = '/tmp/audio.png'] = process.argv.slice(2);
(async () => {
  const browser = await chromium.launch({ args: ['--ignore-certificate-errors'] });
  const mobile = kind === 'mobile';
  const ctx = await browser.newContext(mobile ? { viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, ignoreHTTPSErrors: true } : { viewport: { width: 1280, height: 800 }, ignoreHTTPSErrors: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  await page.goto(url, { waitUntil: 'load' });
  const out = { kind, url };
  // 1) 离线渲染所有音效 + 三种 BGM 状态：无异常、无 NaN、不削波、有声音
  out.render = await page.evaluate(async () => {
    const { AudioEngine } = await import('./audio.js');
    const names = ['swing:0', 'swing:1', 'swing:2', 'hit:phys', 'hit:true', 'hit:exec', 'hit:zone', 'dash', 'pierce', 'stance', 'stanceMiss', 'clang', 'counterSlash', 'knockback', 'wallSlam', 'charge', 'wave', 'knockup', 'shred', 'stack:1', 'stack:2', 'stack:3', 'burst', 'shield', 'rune', 'runeSpawn', 'immune', 'interrupt', 'flash', 'redirect', 'frenzy', 'weaken', 'cleanse', 'sprint', 'heal', 'death', 'roundStart', 'fight', 'win', 'lose', 'click'];
    const SR = 44100, DUR = names.length * 1.2 + 2;
    const oc = new OfflineAudioContext(2, Math.ceil(SR * DUR), SR);
    const a = new AudioEngine(); a.muted = false; a.offline = true; a.attach(oc);
    const slots = [];
    names.forEach((n, i) => { const [nm, arg] = n.split(':'); a.offset = i * 1.2; a.last = {}; a.sfx(nm, isNaN(+arg) ? arg : +arg, true); slots.push(nm); });
    const buf = await oc.startRendering();
    const res = { played: a.stats.played, errors: a.stats.errors, expected: names.length, peak: 0, nan: false, silent: [] };
    for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < d.length; i++) { const v = d[i]; if (v !== v) res.nan = true; else if (Math.abs(v) > res.peak) res.peak = Math.abs(v); } }
    const d0 = buf.getChannelData(0);
    names.forEach((n, i) => { let p = 0; for (let j = Math.floor(i * 1.2 * SR); j < Math.floor((i * 1.2 + 1.1) * SR); j++) p = Math.max(p, Math.abs(d0[j])); if (p < 0.01) res.silent.push(n); });
    res.sfxPeakDb = 20 * Math.log10(res.peak);
    // BGM
    const bg = {};
    for (const st of ['calm', 'battle', 'tension']) {
      const oc2 = new OfflineAudioContext(2, SR * 10, SR), b = new AudioEngine(); b.muted = false; b.offline = true; b.attach(oc2); b.state = st; b.applyLayers(); for (const k in b.layers) b.layers[k].gain.value = ({ calm: { pad: .8, arp: .55, pulse: .8, bell: .85 }, battle: { pad: .5, arp: .55, lead: 1, drums: 1, bass: 1 }, tension: { pad: .5, arp: .45, lead: 1, drums: 1, bass: 1, tension: 1 } })[st][k] || 0;
      oc2.suspend && 0;
      for (let n = 0; n < 64; n++) { const t = 0.05 + n * (60 / 104 / 4); if (t > 9) break; b.bgmStep(n, t); }
      // 分层音量需从 0 渐入，直接预置目标值以便测量
      const r = await oc2.startRendering(); let pk = 0, nan = false, rms = 0; const dd = r.getChannelData(0);
      for (let i = 0; i < dd.length; i++) { const v = dd[i]; if (v !== v) nan = true; else { pk = Math.max(pk, Math.abs(v)); rms += v * v; } }
      bg[st] = { state: st, peak: +pk.toFixed(3), rms: +Math.sqrt(rms / dd.length).toFixed(4), nan, errors: b.stats.errors };
    }
    res.bgm = bg;
    return res;
  });
  // 2) 实机流程
  const st0 = await page.evaluate(() => ({ exists: !!window.__audio, ready: window.__audio.ready, state: window.__audio.state }));
  out.beforeGesture = st0;
  const lobbyBtn = await page.$('#lobby-mute'); out.lobbyMuteVisible = !!lobbyBtn && await lobbyBtn.isVisible();
  await page.click('#ai-level button[data-lv="normal"]');   // 第一次手势：解锁
  await page.waitForFunction(() => window.__audio.ready && window.__audio.ctx.state === 'running', null, { timeout: 8000 });
  out.afterGesture = await page.evaluate(() => ({ ctx: window.__audio.ctx.state, state: window.__audio.state, muted: window.__audio.muted }));
  await page.click('#btn-ai');
  await page.waitForSelector('.pcard');
  await page.click('.pcard[data-id="windMomentum"]'); await page.click('[data-act="ready"]');
  await page.waitForFunction(() => window.__ca.lastView && window.__ca.lastView.ph === 'round', null, { timeout: 15000 });
  await page.waitForTimeout(500);
  out.bgmRound = await page.evaluate(() => window.__audio.state);
  await page.evaluate(() => { const s = window.__ca.session; s.ai.timer = 999; const [a, b] = s.w.units; a.x = -60; a.y = 0; b.x = 40; b.y = 0; });
  const press = async slot => { if (mobile) await page.tap('.sk[data-slot="' + slot + '"]'); else await page.keyboard.press({ basic: 'KeyJ', s1: 'KeyQ', s2: 'KeyE', s3: 'KeyR' }[slot]); };
  if (!mobile) await page.mouse.move(1000, 400);
  const p0 = await page.evaluate(() => window.__audio.stats.played);
  for (let i = 0; i < 3; i++) { await press('basic'); await page.waitForTimeout(650); }
  await page.evaluate(() => { const [a, b] = window.__ca.session.w.units; a.x = -260; a.y = -40; b.x = 40; b.y = -40; });
  await press('s1'); await page.waitForTimeout(600);
  await press('s2'); await page.waitForTimeout(1100);
  await page.evaluate(() => { const [a, b] = window.__ca.session.w.units; a.x = -300; a.y = 120; b.x = 80; b.y = 120; });
  await press('s3'); await page.waitForTimeout(900);
  out.sfxPlayedInMatch = await page.evaluate(() => window.__audio.stats.played) - p0;
  // 紧张层：把回合时间推进到 >=55s
  await page.evaluate(() => { const w = window.__ca.session.w; w.match.roundTicks = 56 * 30; });
  await page.waitForTimeout(500);
  out.bgmTension = await page.evaluate(() => window.__audio.state);
  // 3) 静音按钮：不遮挡、可切换、持久化
  const geo = await page.evaluate(() => { const r = s => { const b = document.querySelector(s).getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; }; return { mute: r('#btn-mute'), exit: r('#btn-exit'), pips: r('.hud-c') }; });
  const ov = (a, b) => !(a.r <= b.l || b.r <= a.l || a.b <= b.t || b.b <= a.t);
  out.muteGeometry = { size: [Math.round(geo.mute.w), Math.round(geo.mute.h)], overlapsExit: ov(geo.mute, geo.exit), overlapsCenterHud: ov(geo.mute, geo.pips), rightOfCenter: geo.mute.l > geo.pips.r - 1 };
  if (mobile) await page.tap('#btn-mute'); else await page.click('#btn-mute');
  out.afterMute = await page.evaluate(() => ({ muted: window.__audio.muted, ls: localStorage.getItem('ca.mute'), cls: document.querySelector('#btn-mute').classList.contains('off'), gain: window.__audio.master.gain.value }));
  await page.waitForTimeout(300);
  out.mutedGain = await page.evaluate(() => +window.__audio.master.gain.value.toFixed(3));
  const pm = await page.evaluate(() => window.__audio.stats.played);
  await press('basic'); await page.waitForTimeout(400);
  out.noSfxWhileMuted = (await page.evaluate(() => window.__audio.stats.played)) === pm;
  await page.screenshot({ path: shot });
  if (mobile) await page.tap('#btn-mute'); else await page.click('#btn-mute');
  await page.waitForTimeout(300);
  out.afterUnmute = await page.evaluate(() => ({ muted: window.__audio.muted, ls: localStorage.getItem('ca.mute'), gain: +window.__audio.master.gain.value.toFixed(3) }));
  // 4) 页面隐藏 / 恢复
  out.errors = errors; out.audioErrors = await page.evaluate(() => window.__audio.stats.errors);
  await browser.close();
  const R = out.render;
  const ok = errors.length === 0 && out.audioErrors === 0 && R.errors === 0 && R.played === R.expected && !R.nan && R.peak <= 1.0 && R.silent.length === 0 &&
    Object.values(R.bgm).every(x => !x.nan && x.errors === 0 && x.peak <= 1 && x.rms > 0.04) &&
    out.afterGesture.ctx === 'running' && out.bgmRound === 'battle' && out.bgmTension === 'tension' && out.sfxPlayedInMatch >= 8 &&
    !out.muteGeometry.overlapsExit && !out.muteGeometry.overlapsCenterHud && out.afterMute.muted && out.afterMute.ls === '1' && out.afterMute.cls && out.mutedGain < 0.01 && out.noSfxWhileMuted &&
    !out.afterUnmute.muted && out.afterUnmute.gain > 0.5 && out.lobbyMuteVisible;
  out.ok = ok;
  console.log(JSON.stringify(out, null, 1));
  process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(2); });
