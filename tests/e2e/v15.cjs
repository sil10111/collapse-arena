// v1.5 强化界面 E2E（手机 844x390）：node tests/e2e/v15.cjs <url> <outPrefix>
const { chromium } = require('playwright');
const [url, prefix = '/tmp/v15'] = process.argv.slice(2);
(async () => {
  const browser = await chromium.launch({ args: ['--ignore-certificate-errors'] });
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, ignoreHTTPSErrors: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  const out = { build: null, heroes: {} };
  for (const hero of ['tuntian', 'shengshe']) {
    await page.goto(url, { waitUntil: 'load' });
    out.build = (await page.textContent('footer')).slice(0, 20);
    await page.waitForSelector('#srv.ok', { timeout: 20000 });
    await page.tap('#btn-ai');
    await page.waitForSelector('.hcard[data-id="' + hero + '"]');
    await page.tap('.hcard[data-id="' + hero + '"]');
    await page.waitForSelector('.pcard');
    await page.tap('.pcard >> nth=0'); await page.tap('[data-act="ready"]');
    await page.waitForFunction(() => window.__ca.lastView && window.__ca.lastView.ph === 'round', null, { timeout: 15000 });
    await page.evaluate(async () => {
      const s = window.__ca.session, m = await import('./shared/engine/matchFlow.js');
      s.ai.timer = 999; s.w.match.lastWinner = 1; m.startAugment(s.w); s.refresh && s.refresh();
    });
    await page.waitForSelector('.acard');
    await page.waitForTimeout(300);
    const info = await page.evaluate(() => {
      const vw = innerWidth, vh = innerHeight, panel = document.querySelector('.panel');
      const cards = [...document.querySelectorAll('.acard')];
      const inside = el => { const r = el.getBoundingClientRect(); return r.left >= -0.5 && r.top >= -0.5 && r.right <= vw + 0.5 && r.bottom <= vh + 0.5; };
      return { hero: window.__ca.session.w.units[0].heroId, n: cards.length, tags: cards.map(c => c.querySelector('.atag').textContent), names: cards.map(c => c.querySelector('b').textContent),
        cardsInside: cards.every(inside), panelInside: inside(panel), panelOverflow: panel.scrollHeight - panel.clientHeight, docOverflowX: document.documentElement.scrollWidth - vw,
        clipped: cards.filter(c => c.scrollHeight > c.clientHeight + 1).length, reroll: !!document.querySelector('[data-act="reroll"]') };
    });
    out.heroes[hero] = info;
    await page.screenshot({ path: prefix + '_' + hero + '.png' });
  }
  out.errors = errors;
  console.log(JSON.stringify(out));
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
