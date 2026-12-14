// v1.4 神圣射手 E2E。node tests/e2e/v14.cjs <url> <desktop|mobile> <outPrefix>
const { chromium } = require('playwright');
const [url, kind = 'desktop', prefix = '/tmp/v14_' + kind] = process.argv.slice(2);
(async () => {
  const browser = await chromium.launch({ args: ['--ignore-certificate-errors'] });
  const mobile = kind === 'mobile';
  const ctx = await browser.newContext(mobile ? { viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, ignoreHTTPSErrors: true } : { viewport: { width: 1280, height: 800 }, ignoreHTTPSErrors: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  const out = { kind };
  await page.goto(url, { waitUntil: 'load' });
  out.build = (await page.textContent('footer')).slice(0, 20);
  await page.waitForSelector('#srv.ok', { timeout: 20000 });
  const click = sel => mobile ? page.tap(sel) : page.click(sel);
  await click('#btn-ai');
  await page.waitForSelector('.hcard[data-id="shengshe"]');
  await click('.hcard[data-id="shengshe"]');
  await page.waitForFunction(() => document.querySelector('.hcard.sel[data-id="shengshe"]') && document.querySelector('.pcard[data-id="holyChain"]'));
  await page.waitForTimeout(250);
  out.prep = await page.evaluate(() => {
    const vw = innerWidth, vh = innerHeight, panel = document.querySelector('.panel');
    const inside = el => { const r = el.getBoundingClientRect(); return r.left >= -0.5 && r.top >= -0.5 && r.right <= vw + 0.5 && r.bottom <= vh + 0.5; };
    const hc = [...document.querySelectorAll('.hcard')];
    const rects = hc.map(e => e.getBoundingClientRect());
    const overlap = rects.some((a, i) => rects.some((b, j) => i < j && a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5));
    const title = document.querySelector('.panel-h b').getBoundingClientRect(), pill = document.querySelector('.panel-h .pill').getBoundingClientRect();
    const hitTitle = rects.some(r => r.left < title.right || r.right > pill.left);
    const clipped = [...document.querySelectorAll('.hcard b, .pcard b, .spcard b')].filter(e => e.scrollWidth > e.clientWidth + 1).length;
    return { heroCards: hc.length, heroesInside: hc.every(inside), overlap, hitTitle, panelOverflow: panel.scrollHeight - panel.clientHeight, docOverflowX: document.documentElement.scrollWidth - vw, clipped };
  });
  await page.screenshot({ path: prefix + '_prep.png' });
  await click('.spcard[data-id="flash"]');
  await click('.pcard[data-id="holyChain"]'); await click('[data-act="ready"]');
  await page.waitForFunction(() => window.__ca.lastView && window.__ca.lastView.ph === 'round', null, { timeout: 15000 });
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    const s = window.__ca.session; s.ai.timer = 999;
    window.__ev = []; const o = s.takeEvents.bind(s); s.takeEvents = () => { const e = o(); for (const x of e) window.__ev.push(x); return e; };
  });
  out.hero = await page.evaluate(() => ({ h: window.__ca.session.w.units[0].heroId, lbls: [...document.querySelectorAll('.sk-lbl')].map(e => e.textContent).join(',') }));
  const reset = (bx, by) => page.evaluate(([bx, by]) => {
    const s = window.__ca.session; s.ai.timer = 999; s.ai.input = { mx: 0, my: 0, ax: 1, ay: 0, acts: [] };
    const [a, b] = s.w.units; a.x = 0; a.y = -400; a.facing = Math.PI / 2; a.cast = null; a.dash = null; a.bufQ = []; a.statuses = []; a.shields = []; a.aegis = null;
    for (const k in a.cds) a.cds[k] = 0;
    b.x = bx; b.y = by; b.cast = null; b.dash = null; b.hp = b.maxHp = 99999; b.statuses = []; b.holyHits = {};
    window.__ev = [];
  }, [bx, by]);
  const key = { basic: 'KeyJ', s1: 'KeyQ', s2: 'KeyE', s3: 'KeyR', sp: 'KeyF' };
  const touch = (slot, dy) => page.evaluate(async ([slot, dy]) => {
    const sleep = t => new Promise(r => setTimeout(r, t));
    const el = document.querySelector('.sk[data-slot="' + slot + '"]'), r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const o = (x, y) => ({ pointerId: 7, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, cancelable: true, isPrimary: true });
    el.dispatchEvent(new PointerEvent('pointerdown', o(cx, cy)));
    if (dy) { await sleep(30); window.dispatchEvent(new PointerEvent('pointermove', o(cx, cy + dy / 2))); await sleep(30); window.dispatchEvent(new PointerEvent('pointermove', o(cx, cy + dy))); }
    await sleep(60); window.dispatchEvent(new PointerEvent('pointerup', o(cx, cy + (dy || 0))));
  }, [slot, dy]);
  const aimDown = async () => { const hs = await page.evaluate(() => ({ x: window.__ca.ctl.heroScreen.x, y: window.__ca.ctl.heroScreen.y })); await page.mouse.move(hs.x, hs.y + 250); };
  const aimed = async slot => { if (mobile) await touch(slot, 70); else { await aimDown(); await page.keyboard.press(key[slot]); } };
  const tap = async slot => { if (mobile) await touch(slot, 0); else await page.keyboard.press(key[slot]); };
  const ev = () => page.evaluate(() => { const e = window.__ev, [a, b] = window.__ca.session.w.units; return { names: [...new Set(e.map(x => x.e))], split: e.filter(x => x.e === 'split').length,
    dmg: e.filter(x => x.e === 'dmg' && x.u === b.id).map(x => x.k + x.a), ay: Math.round(a.y), ag: !!a.aegis, sh: Math.round(a.shields.reduce((s, x) => s + x.amt, 0)), rooted: b.flags.rooted, cast: a.cast && a.cast.kind }; });
  const cases = {};
  // 普攻：对手在 520 远处 => 分裂、碎片命中 40
  await reset(0, 120); await aimed('basic'); await page.waitForTimeout(250);
  await page.screenshot({ path: prefix + '_arrow.png' });
  await page.waitForTimeout(600); cases.basicSplit = await ev();
  // 普攻近距：主箭命中 92
  await reset(0, -150); await aimed('basic'); await page.waitForTimeout(700); cases.basicHit = await ev();
  // S1 圣盾
  await reset(0, 300); await tap('s1'); await page.waitForTimeout(300);
  cases.s1 = { ...(await ev()), lv: await page.evaluate(() => window.__ca.lastView.u[0].ag) };
  // S2 跃迁（对手在起跳点旁 => 被定身）
  await reset(60, -400); await aimed('s2'); await page.waitForTimeout(420);
  await page.screenshot({ path: prefix + '_sigil.png' });
  await page.waitForTimeout(250); cases.s2 = await ev();
  // S3 光束
  await reset(0, 120); await tap('s1'); await page.waitForTimeout(150); await page.evaluate(() => { window.__ev = []; }); await aimed('s3'); await page.waitForTimeout(450);
  cases.s3charge = await ev();
  await page.waitForTimeout(260);
  await page.screenshot({ path: prefix + '.png' });
  await page.waitForTimeout(300); cases.s3 = await ev();
  out.ui = await page.evaluate(() => { const vw = innerWidth, vh = innerHeight; const els = [...document.querySelectorAll('.sk')]; const rs = els.map(e => e.getBoundingClientRect());
    return { inside: rs.every(r => r.left >= 0 && r.top >= 0 && r.right <= vw && r.bottom <= vh), overlap: rs.some((a, i) => rs.some((b, j) => i < j && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1)) }; });
  out.cases = cases; out.errors = errors;
  console.log(JSON.stringify(out));
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
