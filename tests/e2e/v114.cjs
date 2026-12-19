// v1.14 E2E：node tests/e2e/v114.cjs <url> <outDir> <mobile|ipad|desktop>
// 14 英雄选人界面（溢出/重叠/截断/底部按钮）→ 律动 / 墨蛛 / 两仪 机制、特效、动态形态按钮、帧率与 0 报错
const { chromium } = require('playwright');
const fs = require('fs');
const [url, out = '/tmp/v114', kind = 'mobile'] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
(async () => {
  const browser = await chromium.launch({ args: ['--ignore-certificate-errors', '--enable-gpu-rasterization'] });
  const touch = kind !== 'desktop';
  const vp = kind === 'mobile' ? { width: 844, height: 390 } : kind === 'ipad' ? { width: 1180, height: 820 } : { width: 1440, height: 860 };
  const res = { kind, vp, heroes: {} };
  const fpsOf = page => page.evaluate(() => new Promise(r => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 1800) requestAnimationFrame(f); else r(Math.round(n / 1.8)); }; requestAnimationFrame(f); }));

  for (const hero of ['lvdong', 'mozhu', 'liangyi']) {
    const ctx = await browser.newContext(touch ? { viewport: vp, deviceScaleFactor: 2, isMobile: true, hasTouch: true, ignoreHTTPSErrors: true } : { viewport: vp, ignoreHTTPSErrors: true });
    const page = await ctx.newPage();
    const errors = [];
    page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    const tap = sel => (touch ? page.tap(sel) : page.click(sel));
    await page.goto(url, { waitUntil: 'load' });
    res.build = (await page.textContent('footer')).slice(0, 22);
    await page.waitForTimeout(350);
    await tap('#btn-ai');
    await page.waitForSelector('.hcard');
    await tap('.hcard[data-id="' + hero + '"]');
    await page.waitForTimeout(180);
    if (hero === 'lvdong') {
      res.pick = await page.evaluate(() => {
        const el = document.querySelector('.hero-pick'), cards = [...document.querySelectorAll('.hcard')], rects = cards.map(c => c.getBoundingClientRect());
        let overlap = 0; for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) { const a = rects[i], b = rects[j]; if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) overlap++; }
        const out = rects.filter(r => r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight).length;
        const clipped = cards.filter(c => [...c.querySelectorAll('b, small')].some(t => t.offsetParent !== null && getComputedStyle(t).display !== 'none' && t.scrollWidth > t.clientWidth + 1)).length;
        const panel = document.querySelector('.panel.prep'), pr = panel.getBoundingClientRect();
        const ready = panel.querySelector('[data-act="ready"]'), rr = ready && ready.getBoundingClientRect();
        return { n: cards.length, overlap, out, clipped, hOverflow: document.documentElement.scrollWidth > innerWidth + 1,
          pickOverflow: el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1,
          panelBottom: Math.round(pr.bottom), panelScroll: panel.scrollHeight > panel.clientHeight + 1,
          readyVisible: !!(rr && rr.bottom <= innerHeight + 1 && rr.top >= 0 && rr.width > 0) };
      });
      await page.screenshot({ path: out + '/' + kind + '-pick.png' });
    }
    await page.waitForSelector('.pcard'); await tap('.pcard >> nth=0'); await tap('[data-act="ready"]');
    await page.waitForFunction(() => window.__ca.lastView && window.__ca.lastView.ph === 'round', null, { timeout: 30000 });
    await page.evaluate(() => { const s = window.__ca.session; s.ais = []; const orig = s.takeEvents.bind(s); window.__evc = {}; s.takeEvents = () => { const e = orig(); for (const x of e) window.__evc[x.e] = (window.__evc[x.e] || 0) + 1; return e; }; });
    const place = d => page.evaluate(d => { const w = window.__ca.session.w; const me = w.units.find(x => x.playerSlot === 0), en = w.units.find(x => !x.npc && x.teamId !== me.teamId);
      me.x = -120; me.y = 0; en.x = -120 + d; en.y = 10; me.hp = me.maxHp; en.hp = en.maxHp; me.dead = false; en.dead = false; for (const k of ['basic', 's1', 's2', 's3']) me.cds[k] = 0; }, d);
    const cast = slot => tap('.sk[data-slot="' + slot + '"]');
    const lblsOf = () => page.evaluate(() => [...document.querySelectorAll('.sk-lbl')].map(e => e.textContent));
    const ui = await page.evaluate(() => ({ lbls: [...document.querySelectorAll('.sk-lbl')].map(e => e.textContent), icons: [...document.querySelectorAll('.sk svg')].length,
      bad: [...document.querySelectorAll('.sk-wrap, .sk-lbl')].filter(el => { const r = el.getBoundingClientRect(); return r.width && (r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight); }).length }));
    const extra = {};

    if (hero === 'lvdong') {
      await place(180);
      await page.evaluate(() => { const u = window.__ca.session.w.units.find(x => x.playerSlot === 0); u.beatPh = 0.01; });
      await cast('s3'); await page.waitForTimeout(300);
      await page.evaluate(() => { const u = window.__ca.session.w.units.find(x => x.playerSlot === 0); u.beatPh = 0.01; });
      await cast('s2'); await page.waitForTimeout(250);
      await page.screenshot({ path: out + '/' + kind + '-lvdong-encore.png' });
      await place(240);
      await page.evaluate(() => { const u = window.__ca.session.w.units.find(x => x.playerSlot === 0); u.beatPh = 0.01; });
      await cast('s1'); await page.waitForTimeout(400);
      await cast('basic'); await page.waitForTimeout(300);
      await page.screenshot({ path: out + '/' + kind + '-lvdong-slide.png' });
    } else if (hero === 'mozhu') {
      await place(160);
      // 投放 3 个节点形成三角蛛网
      await page.evaluate(() => {
        const w = window.__ca.session.w, u = w.units.find(x => x.playerSlot === 0);
        const pts = [[-260, -170], [180, -170], [-40, 210]];
        for (const [x, y] of pts) w.zones.push({ id: w.nextId++, k: 'wnode', team: u.teamId, owner: u.id, x, y, r: 22, t: 0, pt: 0, dur: 14 });
      });
      await page.waitForTimeout(250);
      await cast('s1'); await page.waitForTimeout(300);
      await page.screenshot({ path: out + '/' + kind + '-mozhu-web.png' });
      await cast('s1'); await page.waitForTimeout(350);
      await cast('s3'); await page.waitForTimeout(650);
      await page.screenshot({ path: out + '/' + kind + '-mozhu-snap.png' });
    } else {
      await place(160);
      extra.yangLbls = await lblsOf();
      await cast('basic'); await page.waitForTimeout(300);
      await cast('s1'); await page.waitForTimeout(300);
      await page.screenshot({ path: out + '/' + kind + '-liangyi-yang.png' });
      // S3 切换为阴形态并检查按钮图标与文字同步变化
      await cast('s3'); await page.waitForTimeout(300);
      extra.yinLbls = await lblsOf();
      await cast('s1'); await page.waitForTimeout(250);
      await cast('s2'); await page.waitForTimeout(300);
      await page.screenshot({ path: out + '/' + kind + '-liangyi-yin.png' });
    }

    const fps = await fpsOf(page);
    const evc = await page.evaluate(() => window.__evc);
    res.heroes[hero] = { ui, extra, fps, ev: Object.keys(evc).filter(k => !['swing', 'hit', 'move', 'dmg', 'heal', 'status'].includes(k)).join(','), errors };
    await ctx.close();
  }
  console.log(JSON.stringify(res));
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
