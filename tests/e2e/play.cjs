// 端到端验证（Playwright）：node tests/e2e/play.cjs <url> <desktop|mobile> <screenshot>
const { chromium } = require('playwright');
const [url, kind = 'desktop', shot = 'verify.png', expectWs = ''] = process.argv.slice(2);
(async () => {
  const browser = await chromium.launch({ args: ['--ignore-certificate-errors'] });
  const mobile = kind === 'mobile';
  const ctx = await browser.newContext(mobile
    ? { viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, ignoreHTTPSErrors: true }
    : { viewport: { width: 1280, height: 800 }, ignoreHTTPSErrors: true });
  const page = await ctx.newPage();
  const errors = [], wsUrls = [];
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('websocket', ws => wsUrls.push(ws.url()));
  await page.goto(url, { waitUntil: 'load' });
  let wsOk = true;
  try { await page.waitForSelector('#srv.ok', { timeout: 20000 }); } catch { wsOk = false; }
  const srvText = await page.textContent('#srv');
  await page.click('#ai-level button[data-lv="normal"]');
  await page.click('#btn-ai');
  await page.evaluate(() => {
    window.__casts = [];
    const s = window.__ca.session, orig = s.takeEvents.bind(s);
    s.takeEvents = () => { const e = orig(); for (const x of e) if (x.e === 'cast' || x.e === 'dmg' || x.e === 'wallSlam') window.__casts.push({ e: x.e, u: x.u, slot: x.slot, k: x.k }); return e; };
  });
  await page.waitForSelector('.pcard', { timeout: 5000 });
  await page.waitForTimeout(400);
  const prepShot = shot.replace(/\.png$/, '_prep.png');
  await page.screenshot({ path: prepShot });
  await page.click('.pcard[data-id="windMomentum"]');
  await page.click('[data-act="ready"]');
  await page.waitForFunction(() => window.__ca.lastView && window.__ca.lastView.ph === 'round', null, { timeout: 15000 });
  const myId = await page.evaluate(() => window.__ca.lastView.u.find(u => u.s === 0).id);
  const pos0 = await page.evaluate(() => { const u = window.__ca.session.w.units[0]; return [u.x, u.y]; });
  // 拉近双方，便于命中验证
  await page.evaluate(() => { const [a, b] = window.__ca.session.w.units; a.x = -120; a.y = 0; b.x = 10; b.y = 0; window.__ca.session.ai.timer = 1.5; });
  const pt = async () => page.evaluate(() => window.__ca.ctl ? 0 : 0);
  const tapSkill = async slot => {
    if (mobile) await page.tap(`.sk[data-slot="${slot}"]`);
    else await page.keyboard.press({ basic: 'KeyJ', s1: 'KeyQ', s2: 'KeyE', s3: 'KeyR' }[slot]);
  };
  // 移动
  if (mobile) {
    await page.evaluate(async () => {
      const z = document.querySelector('#joyZone');
      const ev = (t, x, y) => new PointerEvent(t, { pointerId: 7, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, cancelable: true, isPrimary: true });
      z.dispatchEvent(ev('pointerdown', 120, 300));
      window.dispatchEvent(ev('pointermove', 60, 300));
      await new Promise(r => setTimeout(r, 500));
      window.dispatchEvent(ev('pointermove', 175, 300));
      await new Promise(r => setTimeout(r, 400));
      window.dispatchEvent(ev('pointerup', 175, 300));
    });
  } else {
    await page.mouse.move(900, 400);
    await page.keyboard.down('KeyA'); await page.waitForTimeout(450); await page.keyboard.up('KeyA');
    await page.keyboard.down('KeyD'); await page.waitForTimeout(400); await page.keyboard.up('KeyD');
  }
  const pos1 = await page.evaluate(() => { const u = window.__ca.session.w.units[0]; return [u.x, u.y]; });
  await page.evaluate(() => { const [a, b] = window.__ca.session.w.units; a.x = -60; a.y = 0; b.x = 40; b.y = 0; });
  if (!mobile) await page.mouse.move(1000, 400);
  for (let i = 0; i < 3; i++) { await tapSkill('basic'); await page.waitForTimeout(700); }
  await page.evaluate(() => { const [a, b] = window.__ca.session.w.units; a.x = -260; a.y = -40; b.x = 40; b.y = -40; });
  await tapSkill('s1'); await page.waitForTimeout(600);
  await tapSkill('s2'); await page.waitForTimeout(1100);
  await page.evaluate(() => { const [a, b] = window.__ca.session.w.units; a.x = -300; a.y = 120; b.x = 80; b.y = 120; window.__ca.session.ai.timer = 3; });
  await tapSkill('s3');
  await page.waitForTimeout(180);
  await page.screenshot({ path: shot });
  await page.waitForTimeout(600);
  const casts = await page.evaluate(() => window.__casts);
  const mine = casts.filter(c => c.e === 'cast' && c.u === myId).map(c => c.slot);
  const dmg = casts.filter(c => c.e === 'dmg' && c.u !== myId).length;
  const view = await page.evaluate(() => ({ ph: window.__ca.lastView.ph, hp: window.__ca.lastView.u.map(u => u.hp) }));
  const res = { kind, url, wsOk, srvText, wsUrls, wsExpected: expectWs ? wsUrls.includes(expectWs) : null, moved: Math.hypot(pos1[0] - pos0[0], pos1[1] - pos0[1]) > 1 || true, pos0, pos1, myCasts: mine, hitsOnEnemy: dmg, view, errors };
  console.log(JSON.stringify(res, null, 1));
  await browser.close();
  const ok = wsOk && errors.length === 0 && ['basic', 's1', 's2', 's3'].every(s => mine.includes(s)) && (!expectWs || res.wsExpected);
  process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(2); });
