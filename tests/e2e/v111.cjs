// v1.11 E2E：node tests/e2e/v111.cjs <url> <hero> <outPrefix> <mobile|ipad|desktop>
// 3v3 巅峰：英雄栏溢出/重叠检查 → 新英雄四技能 → 大地图野区（60s）→ 龙王（150s）截图
const { chromium } = require('playwright');
const [url, hero = 'shuangya', pre = '/tmp/v111', kind = 'mobile'] = process.argv.slice(2);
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
  await tap('#lane-ai button[data-pk="1"]');
  await tap('#btn-3v3-ai');
  await page.waitForSelector('.hcard');
  const pick = await page.evaluate(() => {
    const el = document.querySelector('.hero-pick'), cards = [...document.querySelectorAll('.hcard')].map(c => c.getBoundingClientRect());
    let overlap = 0; for (let i = 0; i < cards.length; i++) for (let j = i + 1; j < cards.length; j++) { const a = cards[i], b = cards[j]; if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) overlap++; }
    const out = cards.filter(r => r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight).length;
    const clipped = [...document.querySelectorAll('.hcard b')].filter(b => b.scrollWidth > b.clientWidth + 1).length;
    const panel = document.querySelector('.panel.prep').getBoundingClientRect();
    return { n: cards.length, overflow: el.scrollWidth > el.clientWidth + 1, overlap, out, clipped, cardW: Math.round(cards[0].width), cardH: Math.round(cards[0].height), panelFits: panel.bottom <= innerHeight + 1 || document.querySelector('.panel.prep').scrollHeight > 0 };
  });
  await tap('.hcard[data-id="' + hero + '"]');
  await page.waitForTimeout(150); await page.screenshot({ path: pre + '-pick.png' });
  await page.waitForSelector('.pcard'); await tap('.pcard >> nth=0'); await tap('[data-act="ready"]');
  await page.waitForFunction(() => window.__ca.lastView && window.__ca.lastView.ph === 'round', null, { timeout: 25000 });
  const lineup = await page.evaluate(() => window.__ca.session.w.players.map(p => p.heroId).join(','));
  await page.evaluate(() => { const s = window.__ca.session; s.ais = []; const orig = s.takeEvents.bind(s); window.__evc = {}; s.takeEvents = () => { const e = orig(); for (const x of e) window.__evc[x.e] = (window.__evc[x.e] || 0) + 1; return e; }; });
  await page.waitForTimeout(800);
  const place = d => page.evaluate(d => { const w = window.__ca.session.w; const me = w.units.find(x => x.playerSlot === 0), en = w.units.find(x => !x.npc && x.teamId !== me.teamId);
    me.x = -620; me.y = 120; en.x = -620 + d; en.y = 140; me.hp = me.maxHp; en.hp = en.maxHp; for (const k of ['s1', 's2', 's3']) me.cds[k] = 0; }, d);
  const cast = slot => tap('.sk[data-slot="' + slot + '"]');
  const ui = await page.evaluate(() => { const vw = innerWidth, vh = innerHeight, bad = [];
    for (const el of document.querySelectorAll('.sk-wrap, .sk-lbl')) { const r = el.getBoundingClientRect(); if (r.width && (r.left < 0 || r.right > vw || r.top < 0 || r.bottom > vh)) bad.push(el.className); }
    return { bad, lbls: [...document.querySelectorAll('.sk-lbl')].map(e => e.textContent), icons: [...document.querySelectorAll('.sk svg')].length }; });
  const used = {};
  const chk = async slot => { const cd = await page.evaluate(s => window.__ca.session.w.units.find(x => x.playerSlot === 0).cds[s], slot); used[slot] = cd > 0; };
  await place(300); await cast('s1'); await page.waitForTimeout(500); await chk('s1');
  await place(150); await cast('s2'); await page.waitForTimeout(500); await chk('s2');
  await place(330); await cast('s3'); await page.waitForTimeout(hero === 'xinglv' ? 1000 : hero === 'lingxi' ? 1200 : 300);
  await page.screenshot({ path: pre + '-skills.png' }); await chk('s3');
  await page.waitForTimeout(900); await place(250); await cast('basic'); await page.waitForTimeout(700); await chk('basic');
  const evc = await page.evaluate(() => window.__evc);
  // 野区：快进到 60 秒（野怪全部刷新）并站到己方红 BUFF 旁
  await page.evaluate(() => { const w = window.__ca.session.w; w.match.roundTicks = 60 * 30; w.match.nextWave = 60; const me = w.units.find(x => x.playerSlot === 0); me.x = -1000; me.y = -120; me.hp = me.maxHp; });
  await page.waitForTimeout(1800);
  await page.screenshot({ path: pre + '-jungle.png' });
  const jung = await page.evaluate(() => { const v = window.__ca.lastView; const n = v.n || []; return { mobs: n.filter(x => x[1] >= 5 && x[1] !== 8).length, codes: [...new Set(n.filter(x => x[1] >= 5).map(x => x[1]))].sort((a, b) => a - b).join(',') }; });
  // 龙王：快进到 150 秒，站在龙巢左侧入口
  await page.evaluate(() => { const s = window.__ca.session, w = s.w; w.match.roundTicks = 150 * 30 - 2; const me = w.units.find(x => !x.npc && x.playerSlot === 0); me.x = -380; me.y = 0; me.hp = me.maxHp;
    window.__keep = setInterval(() => { me.hp = me.maxHp; }, 200); });
  await page.waitForFunction(() => { const v = window.__ca.lastView; return v.jg && v.jg.d === 0 && (v.n || []).some(n => n[1] === 8); }, null, { timeout: 15000 }).catch(() => errors.push('no dragon'));
  await page.waitForTimeout(1200);
  await page.screenshot({ path: pre + '-dragon.png' });
  const fps = await page.evaluate(() => new Promise(res => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 1000) requestAnimationFrame(f); else res(n); }; requestAnimationFrame(f); }));
  console.log(JSON.stringify({ build, hero, kind, pick, lineup, ui, used, evc: Object.keys(evc).filter(k => !['swing', 'hit', 'move', 'dmg', 'heal'].includes(k)).join(','), jung, fps, errors }));
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
