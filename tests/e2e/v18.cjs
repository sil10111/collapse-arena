// v1.8 英雄等级 E2E：node tests/e2e/v18.cjs <url> <out.png> [mobile|desktop]
const { chromium } = require('playwright');
const [url, shot = '/tmp/v18.png', kind = 'mobile'] = process.argv.slice(2);
(async () => {
  const browser = await chromium.launch({ args: ['--ignore-certificate-errors'] });
  const mobile = kind === 'mobile';
  const ctx = await browser.newContext(mobile ? { viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, ignoreHTTPSErrors: true } : { viewport: { width: 1440, height: 860 }, ignoreHTTPSErrors: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  const tap = sel => (mobile ? page.tap(sel) : page.click(sel));
  await page.goto(url, { waitUntil: 'load' });
  const build = (await page.textContent('footer')).slice(0, 20);
  await page.waitForTimeout(600);
  await tap('#btn-3v3-ai');
  await page.waitForSelector('.hcard'); await tap('.hcard[data-id="duanfeng"]');
  await page.waitForSelector('.pcard'); await tap('.pcard >> nth=0'); await tap('[data-act="ready"]');
  await page.waitForFunction(() => window.__ca.lastView && window.__ca.lastView.ph === 'round', null, { timeout: 20000 });
  // 移到下路兵线附近，等待小兵交战获得经验
  await page.evaluate(() => { const u = window.__ca.session.w.units.find(x => x.playerSlot === 0); u.x = -900; u.y = 520; });
  await page.waitForFunction(() => window.__ca.lastView.pl[0].xp > 10, null, { timeout: 30000 });
  const lv0 = await page.evaluate(() => window.__ca.lastView.pl[0].lv);
  // 加速：直接给经验触发升级动画
  await page.evaluate(async () => { const m = await import('./shared/engine/lane.js'); const s = window.__ca.session; m.giveXp(s.w, s.w.players[0], 1200); s.refresh(); });
  await page.waitForTimeout(450);
  const info = await page.evaluate(() => {
    const v = window.__ca.lastView, vw = innerWidth, vh = innerHeight;
    const box = document.querySelector('#xp-box').getBoundingClientRect();
    return { lv: v.pl[0].lv, xp: v.pl[0].xp, xn: v.pl[0].xn, hud: document.querySelector('#lv').textContent, badges: v.u.map(u => u.lv), xpBoxInside: box.left >= 0 && box.right <= vw && box.bottom <= vh && box.top >= 0, xpBox: [Math.round(box.left), Math.round(box.top), Math.round(box.width), Math.round(box.height)], docOverflowX: document.documentElement.scrollWidth - vw };
  });
  await page.screenshot({ path: shot });
  console.log(JSON.stringify({ build, lv0, info, errors }));
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
