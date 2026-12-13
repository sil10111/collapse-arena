// v1.2.1 回归：闪现不打断技能。node tests/e2e/v121.cjs <url> <desktop|mobile> <outPrefix>
const { chromium } = require('playwright');
const [url, kind = 'desktop', prefix = '/tmp/v121_' + kind] = process.argv.slice(2);
(async () => {
  const browser = await chromium.launch({ args: ['--ignore-certificate-errors'] });
  const mobile = kind === 'mobile';
  const ctx = await browser.newContext(mobile ? { viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, ignoreHTTPSErrors: true } : { viewport: { width: 1280, height: 800 }, ignoreHTTPSErrors: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  const out = { kind, url };
  await page.goto(url, { waitUntil: 'load' });
  out.build = (await page.textContent('footer')).slice(0, 24);
  await page.waitForSelector('#srv.ok', { timeout: 20000 });
  await page.click('#btn-ai');
  await page.waitForSelector('.spcard');
  await page.click('.spcard[data-id="flash"]');
  await page.click('.pcard[data-id="windMomentum"]'); await page.click('[data-act="ready"]');
  await page.waitForFunction(() => window.__ca.lastView && window.__ca.lastView.ph === 'round', null, { timeout: 15000 });
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    const s = window.__ca.session; s.ai.timer = 999;
    window.__ev = []; const o = s.takeEvents.bind(s); s.takeEvents = () => { const e = o(); for (const x of e) window.__ev.push(x); return e; };
  });
  const reset = () => page.evaluate(() => {
    const s = window.__ca.session; s.ai.timer = 999; s.ai.input = { mx: 0, my: 0, ax: 1, ay: 0, acts: [] };
    const [a, b] = s.w.units; a.x = 0; a.y = -300; a.facing = 0; a.cast = null; a.dash = null; a.bufQ = []; a.buffer = null; a.statuses = [];
    for (const k in a.cds) a.cds[k] = 0;
    b.x = 0; b.y = 300; b.cast = null; b.dash = null; b.hp = b.maxHp = 99999; b.statuses = [];
    window.__ev = [];
  });
  const key = { basic: 'KeyJ', s1: 'KeyQ', s2: 'KeyE', s3: 'KeyR', sp: 'KeyF' };
  const press = async slot => { if (mobile) await page.tap('.sk[data-slot="' + slot + '"]'); else await page.keyboard.press(key[slot]); };
  const flashDown = async () => {
    if (mobile) {
      await page.evaluate(() => {
        const el = document.querySelector('.sk[data-slot="sp"]'), r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        const o = (x, y) => ({ pointerId: 9, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, cancelable: true, isPrimary: true });
        el.dispatchEvent(new PointerEvent('pointerdown', o(cx, cy)));
        window.dispatchEvent(new PointerEvent('pointermove', o(cx, cy + 60))); window.dispatchEvent(new PointerEvent('pointerup', o(cx, cy + 60)));
      });
    } else { const hs = await page.evaluate(() => ({ x: window.__ca.ctl.heroScreen.x, y: window.__ca.ctl.heroScreen.y })); await page.mouse.move(hs.x, hs.y + 250); await press('sp'); }
  };
  const waitCast = (k, phase) => page.waitForFunction(([k, phase]) => { const u = window.__ca.session.w.units[0]; return u.cast && u.cast.kind === k && (!phase || u.cast.phase === phase); }, [k, phase], { timeout: 2000, polling: 10 });
  const summary = () => page.evaluate(() => { const ev = window.__ev, u = window.__ca.session.w.units[0]; return {
    flash: ev.filter(e => e.e === 'flash').length, redirect: ev.filter(e => e.e === 'redirect').map(e => e.slot), interrupt: ev.filter(e => e.e === 'interrupt').length,
    casts: ev.filter(e => e.e === 'cast').map(e => e.slot), wave: ev.filter(e => e.e === 'wave').length, dash: ev.filter(e => e.e === 'dash').length,
    slash: ev.filter(e => e.e === 'slash').length, swing: ev.filter(e => e.e === 'swing').length, hits: ev.filter(e => e.e === 'dmg' && e.s === u.id).length, y: Math.round(u.y) }; });
  const cases = {};
  // S3 前摇中闪现
  await reset(); await press('s3'); await waitCast('piercingWave', 'windup'); await flashDown(); await page.waitForTimeout(1300); cases.s3 = await summary();
  // S1 前摇中闪现
  await reset(); await press('s1'); await waitCast('dashStrike', 'windup'); await flashDown(); await page.waitForTimeout(900); cases.s1windup = await summary();
  // S1 突进途中闪现（直接通过引擎输入，时机精确）
  await reset();
  await page.evaluate(async () => {
    const s = window.__ca.session, w = s.w; const { setInput } = await import('./shared/engine/world.js');
    const ctl = window.__ca.ctl; const [a, b] = w.units; b.x = 120; b.y = 150;
    ctl.push('s1', 1, 0);
    await new Promise(r => { const iv = setInterval(() => { if (a.dash && a.dash.kind === 's1') { clearInterval(iv); r(); } }, 5); });
    b.x = a.x; b.y = a.y + 420;
    ctl.push('sp', 0, 1);
  });
  await page.waitForTimeout(900); cases.s1dash = await summary();
  cases.s1dash.kept = cases.s1dash.dash >= 1;
  // S2 架势中闪现
  await reset(); await press('s2'); await waitCast('counterStance'); await flashDown();
  cases.s2during = await page.evaluate(() => { const u = window.__ca.session.w.units[0]; return { stance: !!(u.cast && u.cast.kind === 'counterStance') }; });
  await page.waitForTimeout(1200); cases.s2 = await summary(); cases.s2.stanceKeptRightAfterFlash = cases.s2during.stance;
  // 普攻前摇中闪现
  await reset(); await press('basic'); await waitCast('basic', 'windup').catch(() => {}); await flashDown(); await page.waitForTimeout(700); cases.basic = await summary();
  // 多指触屏：按住 S3 瞄准的同时按闪现，先松 S3 再松闪现 —— 两者都不能丢
  if (mobile) {
    await reset();
    await page.evaluate(async () => {
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      const P = (el, t, id, x, y, tgt) => (tgt || el).dispatchEvent(new PointerEvent(t, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, cancelable: true }));
      const c = slot => { const el = document.querySelector('.sk[data-slot="' + slot + '"]'), r = el.getBoundingClientRect(); return [el, r.left + r.width / 2, r.top + r.height / 2]; };
      const [e3, x3, y3] = c('s3'); P(e3, 'pointerdown', 21, x3, y3);
      P(e3, 'pointermove', 21, x3 + 50, y3, window);     // 向右拖动瞄准
      await sleep(60);
      const [ef, xf, yf] = c('sp'); P(ef, 'pointerdown', 22, xf, yf);
      P(ef, 'pointermove', 22, xf, yf + 60, window);
      await sleep(40);
      P(e3, 'pointerup', 21, x3 + 50, y3, window);        // 先松开 S3
      await sleep(40);
      P(ef, 'pointerup', 22, xf, yf + 60, window);
    });
    await page.waitForTimeout(1300); cases.multiTouch = await summary();
    await page.screenshot({ path: prefix + '_multitouch.png' });
  }
  // 同帧：技能 + 闪现
  await reset();
  await page.evaluate(async () => { const w = window.__ca.session.w; const ctl = window.__ca.ctl; ctl.push('s3', 1, 0); ctl.push('sp', 0, 1); });
  await page.waitForTimeout(1300); cases.sameTick = await summary();
  await page.screenshot({ path: prefix + '.png' });
  out.cases = cases; out.errors = errors;
  const good = c => c.flash === 1 && c.interrupt === 0;
  out.ok = errors.length === 0 && good(cases.s3) && cases.s3.wave === 1 && good(cases.s1windup) && cases.s1windup.dash === 1 &&
    good(cases.s1dash) && cases.s1dash.hits >= 1 && good(cases.s2) && cases.s2.stanceKeptRightAfterFlash && cases.s2.slash >= 1 &&
    good(cases.basic) && cases.basic.swing >= 1 && good(cases.sameTick) && cases.sameTick.wave === 1 &&
    (!mobile || (good(cases.multiTouch) && cases.multiTouch.casts.includes('s3') && cases.multiTouch.wave === 1));
  console.log(JSON.stringify(out, null, 1));
  await browser.close();
  process.exit(out.ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(2); });
