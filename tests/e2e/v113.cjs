// v1.13 E2E：node tests/e2e/v113.cjs <url> <outDir> <mobile|ipad|desktop>
// 11 英雄选人界面（溢出/重叠/截断/底部按钮）→ 时砂 / 折纸 / 傀匠 普攻 + 三技能释放与截图 → fps 与报错
const { chromium } = require('playwright');
const fs = require('fs');
const [url, out = '/tmp/v113', kind = 'mobile'] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
(async () => {
  const browser = await chromium.launch({ args: ['--ignore-certificate-errors', '--enable-gpu-rasterization'] });
  const touch = kind !== 'desktop';
  const vp = kind === 'mobile' ? { width: 844, height: 390 } : kind === 'ipad' ? { width: 1180, height: 820 } : { width: 1440, height: 860 };
  const res = { kind, vp, heroes: {} };
  const fpsOf = page => page.evaluate(() => new Promise(r => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(f); else r(Math.round(n / 2)); }; requestAnimationFrame(f); }));
  for (const hero of ['shisha', 'zhezhi', 'kuijiang']) {
    const ctx = await browser.newContext(touch ? { viewport: vp, deviceScaleFactor: 2, isMobile: true, hasTouch: true, ignoreHTTPSErrors: true } : { viewport: vp, ignoreHTTPSErrors: true });
    const page = await ctx.newPage();
    const errors = [];
    page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    const tap = sel => (touch ? page.tap(sel) : page.click(sel));
    await page.goto(url, { waitUntil: 'load' });
    res.build = (await page.textContent('footer')).slice(0, 22);
    await page.waitForTimeout(400);
    await tap('#btn-ai');
    await page.waitForSelector('.hcard');
    await tap('.hcard[data-id="' + hero + '"]');
    await page.waitForTimeout(200);
    if (hero === 'shisha') {
      res.pick = await page.evaluate(() => {
        const el = document.querySelector('.hero-pick'), cards = [...document.querySelectorAll('.hcard')], rects = cards.map(c => c.getBoundingClientRect());
        let overlap = 0; for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) { const a = rects[i], b = rects[j]; if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) overlap++; }
        const out = rects.filter(r => r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight).length;
        const clipped = cards.filter(c => [...c.querySelectorAll('b, small')].some(t => t.offsetParent !== null && getComputedStyle(t).display !== 'none' && t.scrollWidth > t.clientWidth + 1)).length;
        const panel = document.querySelector('.panel.prep'), pr = panel.getBoundingClientRect();
        const btns = [...panel.querySelectorAll('button')].filter(b => !b.classList.contains('hcard') && b.offsetParent !== null).map(b => ({ t: b.textContent.trim().slice(0, 6), r: b.getBoundingClientRect() }));
        const btnOut = btns.filter(b => b.r.bottom > innerHeight + 1 || b.r.top < -1 || b.r.right > innerWidth + 1 || b.r.width === 0).map(b => b.t);
        const ready = panel.querySelector('[data-act="ready"]'), rr = ready && ready.getBoundingClientRect();
        return { n: cards.length, names: cards.map(c => c.querySelector('b').textContent).join('/'), overlap, out, clipped, hOverflow: document.documentElement.scrollWidth > innerWidth + 1,
          pickOverflow: el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1, panelBottom: Math.round(pr.bottom), panelScroll: panel.scrollHeight > panel.clientHeight + 1, btnOut, readyVisible: !!(rr && rr.bottom <= innerHeight + 1 && rr.top >= 0 && rr.width > 0) };
      });
      await page.screenshot({ path: out + '/' + kind + '-pick.png' });
    } else await page.screenshot({ path: out + '/' + kind + '-pick-' + hero + '.png' });
    await page.waitForSelector('.pcard'); await tap('.pcard >> nth=0'); await tap('[data-act="ready"]');
    await page.waitForFunction(() => window.__ca.lastView && window.__ca.lastView.ph === 'round', null, { timeout: 30000 });
    await page.evaluate(() => { const s = window.__ca.session; s.ais = []; const orig = s.takeEvents.bind(s); window.__evc = {}; s.takeEvents = () => { const e = orig(); for (const x of e) window.__evc[x.e] = (window.__evc[x.e] || 0) + 1; return e; }; });
    const place = (d, hpFrac = 1) => page.evaluate(([d, hpFrac]) => { const w = window.__ca.session.w; const me = w.units.find(x => x.playerSlot === 0), en = w.units.find(x => !x.npc && x.teamId !== me.teamId);
      me.x = -200; me.y = 0; en.x = -200 + d; en.y = 20; me.hp = me.maxHp * hpFrac; en.hp = en.maxHp; me.dead = false; en.dead = false; for (const k of ['basic', 's1', 's2', 's3']) me.cds[k] = 0; }, [d, hpFrac]);
    const cast = slot => tap('.sk[data-slot="' + slot + '"]');
    const ui = await page.evaluate(() => ({ lbls: [...document.querySelectorAll('.sk-lbl')].map(e => e.textContent), icons: [...document.querySelectorAll('.sk svg')].length,
      bad: [...document.querySelectorAll('.sk-wrap, .sk-lbl')].filter(el => { const r = el.getBoundingClientRect(); return r.width && (r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight); }).length }));
    const used = {};
    const chk = async slot => { used[slot] = await page.evaluate(s => window.__ca.session.w.units.find(x => x.playerSlot === 0).cds[s] > 0, slot); };
    await place(260);
    await cast('basic'); await page.waitForTimeout(120); await cast('basic'); await page.waitForTimeout(120); await cast('basic'); await page.waitForTimeout(450);
    await page.screenshot({ path: out + '/' + kind + '-' + hero + '-basic.png' }); await chk('basic');
    await place(380);
    await cast('s1'); await page.waitForTimeout(hero === 'shisha' ? 750 : 450);
    await page.screenshot({ path: out + '/' + kind + '-' + hero + '-s1.png' }); await chk('s1');
    await page.waitForTimeout(900);
    await place(hero === 'shisha' ? 200 : 260, hero === 'shisha' ? 0.5 : 1);
    await cast('s2'); await page.waitForTimeout(hero === 'kuijiang' ? 800 : 350);
    await page.screenshot({ path: out + '/' + kind + '-' + hero + '-s2.png' }); await chk('s2');
    await page.waitForTimeout(700);
    await place(330);
    await cast('s3'); await page.waitForTimeout(hero === 'shisha' ? 1000 : hero === 'kuijiang' ? 1250 : 600);
    await page.screenshot({ path: out + '/' + kind + '-' + hero + '-s3.png' }); await chk('s3');
    await page.waitForTimeout(1500);
    const fps = await fpsOf(page);
    const evc = await page.evaluate(() => window.__evc);
    res.heroes[hero] = { ui, used, fps, ev: Object.keys(evc).filter(k => !['swing', 'hit', 'move', 'dmg', 'heal', 'status'].includes(k)).join(','), errors };
    await ctx.close();
  }
  console.log(JSON.stringify(res));
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
