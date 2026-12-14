// v1.6 赛制选择 E2E（手机 844x390）：node tests/e2e/v16.cjs <url> <out.png>
const { chromium } = require('playwright');
const [url, shot = '/tmp/v16.png'] = process.argv.slice(2);
(async () => {
  const browser = await chromium.launch({ args: ['--ignore-certificate-errors'] });
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, ignoreHTTPSErrors: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  await page.goto(url, { waitUntil: 'load' });
  const build = (await page.textContent('footer')).slice(0, 20);
  await page.waitForSelector('#srv.ok', { timeout: 20000 });
  await page.tap('#bo-ai button[data-bo="5"]');
  await page.tap('#bo-net button[data-bo="7"]');
  const lay = await page.evaluate(() => {
    const vw = innerWidth, vh = innerHeight;
    const inside = el => { const r = el.getBoundingClientRect(); return r.left >= -0.5 && r.right <= vw + 0.5 && r.width > 0; };
    const ids = ['#bo-ai', '#bo-net', '#btn-ai', '#btn-create', '#btn-join', '#room-code'];
    return { inside: Object.fromEntries(ids.map(i => [i, inside(document.querySelector(i))])), docOverflowX: document.documentElement.scrollWidth - vw,
      onAi: document.querySelector('#bo-ai .on').textContent, onNet: document.querySelector('#bo-net .on').textContent };
  });
  await page.screenshot({ path: shot });
  await page.tap('#btn-create');
  await page.waitForSelector('#mm .code', { timeout: 10000 });
  const room = await page.textContent('#mm');
  await page.tap('[data-act="cancel"]');
  await page.tap('#btn-ai');
  await page.waitForSelector('.hcard');
  await page.tap('.hcard >> nth=0');
  await page.waitForSelector('.pcard'); await page.tap('.pcard >> nth=0'); await page.tap('[data-act="ready"]');
  await page.waitForFunction(() => window.__ca.lastView && window.__ca.lastView.ph === 'round', null, { timeout: 15000 });
  await page.waitForTimeout(500);
  const hud = { round: await page.textContent('#hud-round'), mode: await page.textContent('#hud-mode'), bo: await page.evaluate(() => window.__ca.session.w.match.bo) };
  console.log(JSON.stringify({ build, lay, room, hud, errors }));
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
