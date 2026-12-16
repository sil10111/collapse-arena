// v1.9 新英雄 E2E：node tests/e2e/v19.cjs <url> <hero> <out.png> [mobile|ipad|desktop] [3v3]
const { chromium } = require('playwright');
const [url, hero = 'yesuo', shot = '/tmp/v19.png', kind = 'mobile', mode = '1v1'] = process.argv.slice(2);
(async () => {
  const browser = await chromium.launch({ args: ['--ignore-certificate-errors'] });
  const touch = kind !== 'desktop';
  const vp = kind === 'mobile' ? { width: 844, height: 390 } : kind === 'ipad' ? { width: 1180, height: 820 } : { width: 1440, height: 860 };
  const ctx = await browser.newContext(touch ? { viewport: vp, deviceScaleFactor: 2, isMobile: true, hasTouch: true, ignoreHTTPSErrors: true } : { viewport: vp, ignoreHTTPSErrors: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('pageerror', e => errors.push('pageerror: ' + e.message + ' @ ' + (e.stack || '').split('\n').slice(0, 3).join(' | ')));
  const tap = sel => (touch ? page.tap(sel) : page.click(sel));
  await page.goto(url, { waitUntil: 'load' });
  const build = (await page.textContent('footer')).slice(0, 20);
  await page.waitForTimeout(500);
  await tap(mode === '3v3' ? '#btn-3v3-ai' : '#btn-ai');
  await page.waitForSelector('.hcard');
  const pick = await page.evaluate(() => { const el = document.querySelector('.hero-pick'); const r = el.getBoundingClientRect(); return { overflow: el.scrollWidth > el.clientWidth + 1, right: Math.round(r.right), vw: innerWidth, n: document.querySelectorAll('.hcard').length }; });
  await tap('.hcard[data-id="' + hero + '"]');
  await page.waitForSelector('.pcard'); await tap('.pcard >> nth=0'); await tap('[data-act="ready"]');
  await page.waitForFunction(() => window.__ca.lastView && window.__ca.lastView.ph === 'round', null, { timeout: 25000 });
  await page.waitForTimeout(300);
  await page.evaluate(() => { window.__ca.session.ais = []; });
  await page.waitForTimeout(1500);
  const place = d => page.evaluate(d => { const w = window.__ca.session.w; const me = w.units.find(x => x.playerSlot === 0), en = w.units.find(x => !x.npc && x.teamId !== me.teamId);
    const cx = w.match.mode === '3v3' ? -600 : -250, cy = w.match.mode === '3v3' ? 0 : 0; me.x = cx; me.y = cy; en.x = cx + d; en.y = cy + 20; me.hp = me.maxHp; en.hp = en.maxHp; }, d);
  const cast = async slot => { await tap('.sk[data-slot="' + slot + '"]'); };
  const ui = await page.evaluate(() => { const vw = innerWidth, vh = innerHeight, bad = [];
    for (const el of document.querySelectorAll('.sk-wrap, .sk-lbl')) { const r = el.getBoundingClientRect(); if (r.width && (r.left < 0 || r.right > vw || r.top < 0 || r.bottom > vh)) bad.push(el.className + ':' + [r.left, r.top, r.right, r.bottom].map(Math.round)); }
    const lbls = [...document.querySelectorAll('.sk-lbl')].map(e => e.textContent); return { bad, lbls, size: Math.round(document.querySelector('.sk[data-slot=s1]').getBoundingClientRect().width) }; });
  let ev = {};
  await page.evaluate(() => { window.__ev = {}; const s = window.__ca.session; const orig = s.w && s.w.events; });
  if (hero === 'yesuo') {
    await place(330); await cast('s3'); await page.waitForTimeout(450);
    await cast('s2'); await page.waitForTimeout(450);
    await place(300); await cast('s1'); await page.waitForTimeout(120);
    await page.screenshot({ path: shot });
    await page.waitForTimeout(500); await cast('s2'); await page.waitForTimeout(300); await cast('basic'); await page.waitForTimeout(2600);
  } else {
    await place(330); await cast('s3'); await page.waitForTimeout(820);
    await page.screenshot({ path: shot });
    await page.waitForTimeout(1500); await place(160); await cast('s2'); await page.waitForTimeout(900);
    await place(300); await cast('s1'); await page.waitForTimeout(800); await cast('basic'); await page.waitForTimeout(600);
  }
  const st = await page.evaluate(() => { const v = window.__ca.lastView; const me = v.u.find(u => u.s === 0); return { h: me.h, cd: me.cd, ch: me.ch, z: (v.z || []).length, fps: window.__ca.fps || null }; });
  // 帧率估计
  const fps = await page.evaluate(() => new Promise(res => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 1000) requestAnimationFrame(f); else res(n); }; requestAnimationFrame(f); }));
  console.log(JSON.stringify({ build, hero, kind, pick, ui, st, fps, errors }));
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
