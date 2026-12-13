// v1.2 端到端：node tests/e2e/v12.cjs <url> <desktop|mobile> <outPrefix> [expectWs]
const { chromium } = require('playwright');
const [url, kind = 'desktop', prefix = '/tmp/v12_' + kind, expectWs = ''] = process.argv.slice(2);
(async () => {
  const browser = await chromium.launch({ args: ['--ignore-certificate-errors'] });
  const mobile = kind === 'mobile';
  const ctx = await browser.newContext(mobile ? { viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, ignoreHTTPSErrors: true } : { viewport: { width: 1280, height: 800 }, ignoreHTTPSErrors: true });
  const page = await ctx.newPage();
  const errors = [], wsUrls = [];
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('websocket', ws => wsUrls.push(ws.url()));
  const out = { kind, url };
  await page.goto(url, { waitUntil: 'load' });
  out.build = (await page.textContent('footer')).slice(0, 30);
  out.lockedBeforeGesture = await page.evaluate(() => document.querySelector('#lobby-mute').classList.contains('locked'));
  await page.waitForSelector('#srv.ok', { timeout: 20000 });
  await page.click('#ai-level button[data-lv="normal"]');
  await page.waitForFunction(() => window.__audio.ctx && window.__audio.ctx.state === 'running', null, { timeout: 8000 });
  out.audioAfterTap = await page.evaluate(() => ({ state: window.__audio.ctx.state, bgm: window.__audio.state, locked: document.querySelector('#lobby-mute').classList.contains('locked') }));
  await page.click('#btn-ai');
  await page.waitForSelector('.spcard');
  // ---- 准备阶段：小技能选择 ----
  out.spellCards = await page.$$eval('.spcard', els => els.map(e => ({ name: e.querySelector('b').textContent, sel: e.classList.contains('sel'), icon: !!e.querySelector('svg') })));
  out.prepOverflow = await page.evaluate(() => { const p = document.querySelector('.panel.prep').getBoundingClientRect(); return { top: Math.round(p.top), bottom: Math.round(p.bottom), vh: innerHeight, scroll: document.querySelector('.panel.prep').scrollHeight > document.querySelector('.panel.prep').clientHeight + 2 }; });
  await page.screenshot({ path: prefix.replace(/_(desktop|mobile)$/, '') + '_prep' + (mobile ? '_mobile' : '') + '.png' });
  await page.click('.spcard[data-id="frenzy"]');
  await page.waitForFunction(() => window.__ca.lastView.pl[0].sp === 'frenzy', null, { timeout: 3000 }).catch(() => {});
  out.afterPick = await page.evaluate(() => window.__ca.lastView.pl[0].sp);
  await page.click('.spcard[data-id="flash"]');
  await page.waitForFunction(() => window.__ca.lastView.pl[0].sp === 'flash', null, { timeout: 3000 }).catch(() => {});
  out.afterPick2 = await page.evaluate(() => window.__ca.lastView.pl[0].sp);
  await page.click('.pcard[data-id="windMomentum"]'); await page.click('[data-act="ready"]');
  await page.waitForFunction(() => window.__ca.lastView && window.__ca.lastView.ph === 'round', null, { timeout: 15000 });
  await page.waitForTimeout(400);
  // ---- 按钮：只有图标，文字在下方 ----
  out.buttons = await page.evaluate(() => {
    const res = [];
    for (const w of document.querySelectorAll('.sk-wrap')) {
      const b = w.querySelector('.sk').getBoundingClientRect(), l = w.querySelector('.sk-lbl').getBoundingClientRect();
      res.push({ slot: w.querySelector('.sk').dataset.slot, size: Math.round(b.width), label: w.querySelector('.sk-lbl').textContent, svg: !!w.querySelector('.sk svg'),
        textInside: [...w.querySelectorAll('.sk .sk-name')].length, labelBelow: l.top >= b.bottom - 1, b: [b.left, b.top, b.right, b.bottom], l: [l.left, l.top, l.right, l.bottom] });
    }
    return res;
  });
  const boxes = [];
  for (const x of out.buttons) { boxes.push({ id: x.slot + ':btn', r: x.b }); boxes.push({ id: x.slot + ':lbl', r: x.l }); }
  const ov = (a, b) => !(a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1]);
  out.overlaps = []; for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) if (boxes[i].id.split(':')[0] !== boxes[j].id.split(':')[0] || boxes[i].id.split(':')[1] === boxes[j].id.split(':')[1]) { if (ov(boxes[i].r, boxes[j].r)) out.overlaps.push(boxes[i].id + '~' + boxes[j].id); }
  // 同一技能的按钮与标签相邻、不重叠（label 在按钮下方），不同技能之间不得重叠
  out.overlaps = out.overlaps.filter(s => { const [a, b] = s.split('~'); return a.split(':')[0] !== b.split(':')[0]; });
  const vw = await page.evaluate(() => [innerWidth, innerHeight]);
  out.clipped = out.buttons.filter(x => x.b[0] < 0 || x.b[2] > vw[0] || x.b[1] < 0 || x.l[3] > vw[1]).map(x => x.slot);
  // ---- 实战：闪现改向（剑气闪） ----
  await page.evaluate(() => { const s = window.__ca.session; s.ai.timer = 999; s.ai.input = { mx: 0, my: 0, ax: 1, ay: 0, acts: [] }; s.w.debug.infiniteCd = false; const [a, b] = s.w.units; a.x = 0; a.y = -300; b.x = 0; b.y = 300; b.hp = b.maxHp = 99999; window.__ev = []; const o = s.takeEvents.bind(s); s.takeEvents = () => { const e = o(); for (const x of e) window.__ev.push(x); return e; }; });
  const press = async slot => { if (mobile) await page.tap('.sk[data-slot="' + slot + '"]'); else await page.keyboard.press({ basic: 'KeyJ', s1: 'KeyQ', s2: 'KeyE', s3: 'KeyR', sp: 'KeyF' }[slot]); };
  if (!mobile) await page.mouse.move(900, 400);
  await page.evaluate(() => { const c = window.__ca; c.__before = window.__audio.stats.played; });
  // 通过引擎输入通道精确在前摇内释放（浏览器计时不够稳定）
  await page.evaluate(async () => {
    const s = window.__ca.session, w = s.w, sleep = ms => new Promise(r => setTimeout(r, ms));
    const { setInput } = await import('./shared/engine/world.js');
    void setInput;
  });
  const castS3 = await page.evaluate(() => { const s = window.__ca.session, u = s.w.units[0]; return u.cds.s3; });
  await press('s3');
  await page.waitForFunction(() => { const u = window.__ca.session.w.units[0]; return u.cast && u.cast.kind === 'piercingWave'; }, null, { timeout: 2000 }).catch(() => {});
  await page.evaluate(() => window.__ca.session.w.units[0].cast && 0);
  // 拖动/点按闪现：触屏用 pointer 序列朝 +y，桌面用鼠标指向下方
  if (mobile) {
    await page.evaluate(() => {
      const el = document.querySelector('.sk[data-slot="sp"]'), r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const ev = (t, x, y, tgt) => (tgt || window).dispatchEvent(new PointerEvent(t, { pointerId: 9, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, cancelable: true, isPrimary: true }));
      el.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 9, pointerType: 'touch', clientX: cx, clientY: cy, bubbles: true, cancelable: true, isPrimary: true }));
      ev('pointermove', cx, cy + 60); ev('pointerup', cx, cy + 60);
    });
  } else { const hs = await page.evaluate(() => ({ x: window.__ca.ctl.heroScreen.x, y: window.__ca.ctl.heroScreen.y })); await page.mouse.move(hs.x, hs.y + 250); await press('sp'); }
  await page.waitForTimeout(150);
  out.flash = await page.evaluate(() => { const ev = window.__ev; const w = window.__ca.session.w; const u = w.units[0]; return { flash: ev.filter(e => e.e === 'flash').length, redirect: ev.filter(e => e.e === 'redirect').map(e => ({ slot: e.slot, ax: e.ax, ay: e.ay })), interrupt: ev.filter(e => e.e === 'interrupt').length, y: Math.round(u.y), x: Math.round(u.x) }; });
  await page.screenshot({ path: prefix + '.png' });
  await page.waitForTimeout(1200);
  out.flashHit = await page.evaluate(() => window.__ev.filter(e => e.e === 'dmg' && e.k !== 'zone').length);
  out.cdSp = await page.evaluate(() => window.__ca.lastView.u[0].cd.sp);
  out.spCooldownUi = await page.evaluate(() => document.querySelector('.sk[data-slot="sp"] .sk-num').textContent);
  // 其他小技能与技能按钮可用
  out.audio = await page.evaluate(() => ({ state: window.__audio.ctx.state, bgm: window.__audio.state, played: window.__audio.stats.played, errors: window.__audio.stats.errors, master: +window.__audio.master.gain.value.toFixed(2) }));
  // ---- 联机 WS ----
  out.wsUrls = wsUrls;
  out.errors = errors;
  await browser.close();
  const sizes = Object.fromEntries(out.buttons.map(b => [b.slot, b.size]));
  out.ok = errors.length === 0 && out.spellCards.length === 5 && out.spellCards.every(c => c.icon) && out.spellCards.find(c => c.name === '闪现').sel === true &&
    out.afterPick === 'frenzy' && out.afterPick2 === 'flash' && out.buttons.length === 5 && out.buttons.every(b => b.svg && b.textInside === 0 && b.labelBelow && b.label.length > 0) &&
    out.overlaps.length === 0 && out.clipped.length === 0 && out.flash.flash === 1 && out.flash.redirect.length === 1 && out.flash.redirect[0].slot === 's3' && out.flash.interrupt === 0 && out.flashHit > 0 &&
    out.audio.state === 'running' && out.audio.errors === 0 && out.audio.played > 5 && (!expectWs || wsUrls.includes(expectWs));
  console.log(JSON.stringify(out, null, 1));
  process.exit(out.ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(2); });
