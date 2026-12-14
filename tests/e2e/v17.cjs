// v1.7 3v3 E2E：node tests/e2e/v17.cjs <url> <outPrefix> [mobile|desktop]
const { chromium } = require('playwright');
const [url, prefix = '/tmp/v17', kind = 'mobile'] = process.argv.slice(2);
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
  await page.waitForTimeout(800);
  await tap('#btn-3v3-ai');
  await page.waitForSelector('.hcard');
  await tap('.hcard[data-id="shengshe"]');
  await page.waitForSelector('.pcard'); await tap('.pcard >> nth=0'); await tap('[data-act="ready"]');
  await page.waitForFunction(() => window.__ca.lastView && window.__ca.lastView.ph === 'round', null, { timeout: 20000 });
  // 商店：泉水内打开并购买一件装备
  await tap('#btn-shop');
  await page.waitForSelector('.icard');
  await page.waitForTimeout(300);
  const shopInfo = await page.evaluate(() => {
    const el = document.querySelector('#shop'), r = el.getBoundingClientRect();
    return { inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5, cards: document.querySelectorAll('.icard').length, rec: document.querySelectorAll('.icard.rec').length };
  });
  await page.screenshot({ path: prefix + '_shop_' + kind + '.png' });
  await tap('.icard[data-buy="amplifyTome"]');
  await page.waitForTimeout(400);
  const items = await page.evaluate(() => window.__ca.lastView.pl[0].it);
  await tap('[data-close]');
  // 走向下路兵线，等兵线交汇
  await page.evaluate(() => { const s = window.__ca.session; const u = s.w.units.find(x => x.playerSlot === 0); u.x = -700; u.y = 480; });
  await page.waitForTimeout(500);
  await page.evaluate(() => { const s = window.__ca.session; s.w.match.roundTicks = Math.max(s.w.match.roundTicks, 0); });
  // 等第一波小兵到达附近
  await page.waitForFunction(() => { const v = window.__ca.lastView; return v && v.n && v.n.some(n => n[1] < 3 && Math.abs(n[3] + 700) < 700 && n[4] > 0); }, null, { timeout: 30000 });
  await page.waitForTimeout(2500);
  const info = await page.evaluate(() => {
    const v = window.__ca.lastView;
    return { minions: v.n.filter(n => n[1] < 3).length, structs: v.n.filter(n => n[1] >= 3).length, gold: v.pl[0].g, heroes: v.u.length, gt: v.gt, hud: document.querySelector('#hud-round').textContent, goldHud: document.querySelector('#gold').textContent };
  });
  await page.screenshot({ path: prefix + '_3v3_' + kind + '.png' });
  console.log(JSON.stringify({ build, shopInfo, items, info, errors }));
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
