// v1.3 吞天之兽 E2E。node tests/e2e/v13.cjs <url> <desktop|mobile> <outPrefix>
const { chromium } = require('playwright');
const [url, kind = 'desktop', prefix = '/tmp/v13_' + kind] = process.argv.slice(2);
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
  out.build = (await page.textContent('footer')).slice(0, 24);
  await page.waitForSelector('#srv.ok', { timeout: 20000 });
  await page.click('#btn-ai');
  await page.waitForSelector('.hcard[data-id="tuntian"]');
  await page.click('.hcard[data-id="tuntian"]');
  await page.waitForFunction(() => document.querySelector('.hcard.sel[data-id="tuntian"]') && document.querySelector('.pcard'));
  await page.waitForTimeout(250);
  out.prep = await page.evaluate(() => {
    const vw = innerWidth, vh = innerHeight, panel = document.querySelector('.panel');
    const inside = el => { const r = el.getBoundingClientRect(); return r.left >= -0.5 && r.top >= -0.5 && r.right <= vw + 0.5 && r.bottom <= vh + 0.5; };
    const hc = [...document.querySelectorAll('.hcard')];
    const clipped = [...document.querySelectorAll('.hcard b, .pcard b, .spcard b')].filter(e => e.scrollWidth > e.clientWidth + 1).length;
    return { pcards: [...document.querySelectorAll('.pcard')].map(e => e.dataset.id), heroCards: hc.length, heroesInside: hc.every(inside),
      panelOverflow: panel.scrollHeight - panel.clientHeight, docOverflowX: document.documentElement.scrollWidth - vw, readyInside: inside(document.querySelector('[data-act="ready"]')), clipped };
  });
  await page.screenshot({ path: prefix + '_prep.png' });
  await page.click('.spcard[data-id="flash"]');
  await page.click('.pcard[data-id="' + out.prep.pcards[0] + '"]'); await page.click('[data-act="ready"]');
  await page.waitForFunction(() => window.__ca.lastView && window.__ca.lastView.ph === 'round', null, { timeout: 15000 });
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    const s = window.__ca.session; s.ai.timer = 999;
    window.__ev = []; const o = s.takeEvents.bind(s); s.takeEvents = () => { const e = o(); for (const x of e) window.__ev.push(x); return e; };
  });
  out.hero = await page.evaluate(() => ({ h: window.__ca.session.w.units[0].heroId, s2: document.querySelector('.sk[data-slot="s2"]').parentElement.querySelector('.sk-lbl') && document.querySelector('.sk[data-slot="s2"]').parentElement.querySelector('.sk-lbl').textContent }));
  const reset = (bx = 0, by = 0, rs = 3) => page.evaluate(([bx, by, rs]) => {
    const s = window.__ca.session; s.ai.timer = 999; s.ai.input = { mx: 0, my: 0, ax: 1, ay: 0, acts: [] };
    const [a, b] = s.w.units; a.x = 0; a.y = -300; a.facing = Math.PI / 2; a.cast = null; a.dash = null; a.bufQ = []; a.buffer = null; a.statuses = []; a.resource = rs;
    for (const k in a.cds) a.cds[k] = 0;
    b.x = bx; b.y = by; b.cast = null; b.dash = null; b.hp = b.maxHp = 99999; b.statuses = [];
    window.__ev = [];
  }, [bx, by, rs]);
  const key = { basic: 'KeyJ', s1: 'KeyQ', s2: 'KeyE', s3: 'KeyR', sp: 'KeyF' };
  const aimDown = async () => { if (!mobile) { const hs = await page.evaluate(() => ({ x: window.__ca.ctl.heroScreen.x, y: window.__ca.ctl.heroScreen.y })); await page.mouse.move(hs.x, hs.y + 250); } };
  const touch = (slot, ms, dy) => page.evaluate(async ([slot, ms, dy]) => {
    const sleep = t => new Promise(r => setTimeout(r, t));
    const el = document.querySelector('.sk[data-slot="' + slot + '"]'), r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const o = (x, y) => ({ pointerId: 7, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, cancelable: true, isPrimary: true });
    el.dispatchEvent(new PointerEvent('pointerdown', o(cx, cy)));
    if (dy) { await sleep(30); window.dispatchEvent(new PointerEvent('pointermove', o(cx, cy + dy / 2))); await sleep(30); window.dispatchEvent(new PointerEvent('pointermove', o(cx, cy + dy))); }
    await sleep(ms); window.dispatchEvent(new PointerEvent('pointerup', o(cx, cy + (dy || 0))));
  }, [slot, ms, dy]);
  const hold = async (slot, ms) => { if (mobile) await touch(slot, ms, 0); else { await page.keyboard.down(key[slot]); await page.waitForTimeout(ms); await page.keyboard.up(key[slot]); } };
  const aimed = async slot => { if (mobile) await touch(slot, 60, 70); else { await aimDown(); await page.keyboard.press(key[slot]); } };
  const ev = () => page.evaluate(() => { const e = window.__ev, [a, b] = window.__ca.session.w.units; return { names: [...new Set(e.map(x => x.e))], roar: e.filter(x => x.e === 'roar').map(x => +x.k.toFixed(2)), dist: Math.round(Math.hypot(a.x - b.x, a.y - b.y)), slam: e.filter(x => x.e === 'wallSlam' || x.e === 'slam').length,
    dmgKinds: [...new Set(e.filter(x => x.e === 'dmg' && x.s === a.id).map(x => x.k))], rs: +a.resource.toFixed(2), dev: a.devouredTargetId, cast: a.cast && a.cast.kind, wide: a.cast && a.cast.wide }; });
  const cases = {};
  // 炼化：0 → 观察回复
  await reset(0, 600, 0); await page.waitForTimeout(1000); cases.refine = { rsAfter1s: (await ev()).rs, uiRs: await page.evaluate(() => window.__ca.lastView.u[0].rs) };
  await reset(0, 600, 3); await page.waitForTimeout(200); cases.refine.fullSpeed = await page.evaluate(() => window.__ca.session.w.units[0].moveSpeed || window.__ca.session.w.units[0].stats && window.__ca.session.w.units[0].stats.moveSpeed);
  // S1 蓄力（中途截图）
  await reset(0, -150);
  const h1 = hold('s1', 900);
  await page.waitForTimeout(550);
  cases.s1mid = await page.evaluate(() => { const a = window.__ca.session.w.units[0]; return { cast: a.cast && a.cast.kind, phase: a.cast && a.cast.phase, charging: !!document.querySelector('.sk[data-slot="s1"].charging') }; });
  await h1; await page.waitForTimeout(500); cases.s1 = await ev();
  // S2 舌头 → 吞噬 → 吐出
  await reset(0, 0, 3);
  await aimed('s2');
  await page.waitForFunction(() => window.__ca.session.w.units[0].devouredTargetId, null, { timeout: 3000, polling: 20 }).catch(() => {});
  await page.waitForTimeout(250);
  cases.devour = { ...(await ev()), btnSpit: await page.evaluate(() => { const b = document.querySelector('.sk[data-slot="s2"]'); return { cls: b.classList.contains('spit'), lbl: b.parentElement.querySelector('.sk-lbl') && b.parentElement.querySelector('.sk-lbl').textContent }; }) };
  await page.screenshot({ path: prefix + '_devour.png' });
  await aimed('s2'); await page.waitForTimeout(700); cases.spit = await ev();
  cases.spit.btnAfter = await page.evaluate(() => document.querySelector('.sk[data-slot="s2"]').parentElement.querySelector('.sk-lbl').textContent);
  // S3 满格窄焰
  await reset(0, -120, 3); await aimed('s3'); await page.waitForTimeout(400); cases.s3full = await ev(); await page.waitForTimeout(1500);
  // S3 不满宽焰（截图）
  await reset(0, -100, 1.6); await aimed('s3'); await page.waitForTimeout(650);
  cases.s3wide = await ev();
  await page.screenshot({ path: prefix + '.png' });
  await page.waitForTimeout(1300); cases.s3wideEnd = await ev();
  // 资源不足置灰
  await reset(0, 600, 0.4); await page.waitForTimeout(200);
  cases.nores = await page.evaluate(() => document.querySelector('.sk[data-slot="s3"]').classList.contains('nores'));
  // UI 不溢出
  out.ui = await page.evaluate(() => { const vw = innerWidth, vh = innerHeight; return [...document.querySelectorAll('.sk')].every(e => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= vw && r.bottom <= vh; }); });
  out.cases = cases; out.errors = errors;
  console.log(JSON.stringify(out));
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
