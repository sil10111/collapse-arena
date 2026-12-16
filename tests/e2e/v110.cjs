// v1.10 巅峰人机 + 野区龙王 E2E：node tests/e2e/v110.cjs <url> <kind> <peakShot> <jungleShot>
const { chromium } = require('playwright');
const [url, kind = 'mobile', shotA = '/tmp/a.png', shotB = '/tmp/b.png'] = process.argv.slice(2);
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
  const build = (await page.textContent('footer')).slice(0, 22);
  await page.waitForTimeout(400);
  const seg = await page.evaluate(() => { const r = document.querySelector('#lane-ai').getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), inView: r.right <= innerWidth + 1 }; });
  await tap('#lane-ai button[data-pk="1"]');
  await tap('#btn-3v3-ai');
  await page.waitForSelector('.hcard');
  await tap('.hcard[data-id="panyue"]');
  await page.waitForSelector('.pcard'); await tap('.pcard >> nth=0'); await tap('[data-act="ready"]');
  await page.waitForFunction(() => window.__ca.lastView && window.__ca.lastView.ph === 'round', null, { timeout: 25000 });
  const peak = await page.evaluate(() => { const s = window.__ca.session; return { peak: s.peak, ais: s.ais.map(a => a.peak), hud: document.querySelector('#hud-mode').textContent }; });
  // 让巅峰 AI 打一会：快进到 1 分钟（野怪已刷新）
  await page.evaluate(() => { const w = window.__ca.session.w; w.match.roundTicks = 60 * 30; w.match.nextWave = 60; });
  await page.waitForTimeout(6000);
  await page.screenshot({ path: shotA });
  const items = await page.evaluate(() => window.__ca.session.w.players.map(p => p.items.length));
  // 龙王：快进到 150 秒，把自己放到龙坑边
  await page.evaluate(() => { const s = window.__ca.session, w = s.w; s.ais = []; w.match.roundTicks = 150 * 30 - 2;
    const me = w.units.find(x => !x.npc && x.playerSlot === 0); me.x = -300; me.y = 120; me.hp = me.maxHp;
    window.__keep = setInterval(() => { me.hp = me.maxHp; me.x = Math.max(me.x, -420); }, 200); });
  await page.waitForFunction(() => { const v = window.__ca.lastView; return v.jg && v.jg.d === 0 && v.jg.k.length > 0; }, null, { timeout: 15000 }).catch(() => errors.push('no dragon telegraph'));
  await page.waitForTimeout(250);
  await page.screenshot({ path: shotB });
  const jg = await page.evaluate(() => { const v = window.__ca.lastView; return { jg: v.jg, dragon: (v.n || []).filter(n => n[1] === 8).length, mobs: (v.n || []).filter(n => n[1] >= 5 && n[1] <= 7).length }; });
  // 击杀龙王 → 公告 + 龙魂图标
  await page.evaluate(() => { const w = window.__ca.session.w; const d = w.units.find(u => u.kind === 'dragon' && !u.dead); const me = w.units.find(x => !x.npc && x.playerSlot === 0); w.fx.dealDamage(w, me, d, 1e6, 'true', {}); });
  await page.waitForFunction(() => window.__ca.lastView.jg.b[0] > 0, null, { timeout: 8000 }).catch(() => errors.push('dragon not killed by basic'));
  const after = await page.evaluate(() => ({ b: window.__ca.lastView.jg.b, banner: (document.querySelector('.banner') || {}).textContent || '' }));
  await page.waitForTimeout(300); if (process.argv[6]) await page.screenshot({ path: process.argv[6] });
  console.log(JSON.stringify({ build, kind, seg, peak, items, jg: { d: jg.jg.d, k: jg.jg.k.length, dragon: jg.dragon, mobs: jg.mobs }, after, errors }));
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
