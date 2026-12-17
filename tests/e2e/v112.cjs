// v1.12 E2E：node tests/e2e/v112.cjs <url> <hero> <outPrefix> <mobile|ipad|desktop>
// 5v5 星陨峡谷：大厅卡片 → 选英雄 → 基地地形 → 草丛隐身 → 野区 → 裂谷先锋 → 风暴龙王 → 防御塔 → 战绩面板；fps 与报错
const { chromium } = require('playwright');
const [url, hero = 'xinglv', pre = '/tmp/v112', kind = 'mobile'] = process.argv.slice(2);
(async () => {
  const browser = await chromium.launch({ args: ['--ignore-certificate-errors', '--enable-gpu-rasterization'] });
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
  await page.waitForTimeout(500);
  const lobby = await page.evaluate(() => { const cards = [...document.querySelectorAll('.mode')].map(c => c.getBoundingClientRect()); let overlap = 0;
    for (let i = 0; i < cards.length; i++) for (let j = i + 1; j < cards.length; j++) { const a = cards[i], b = cards[j]; if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) overlap++; }
    const btns = [...document.querySelectorAll('#m-5v5 button')].map(b => b.getBoundingClientRect());
    const clipped = [...document.querySelectorAll('.mode button')].filter(b => b.scrollWidth > b.clientWidth + 2).length;
    return { n: cards.length, overlap, hOverflow: document.documentElement.scrollWidth > innerWidth + 1, clipped, btn5v5Visible: btns.every(r => r.width > 0 && r.right <= innerWidth + 1 && r.left >= -1) }; });
  await page.screenshot({ path: pre + '-lobby.png' });
  await page.locator('#btn-5v5-ai').scrollIntoViewIfNeeded();
  await tap('#rift-ai button[data-pk="1"]');
  await tap('#btn-5v5-ai');
  await page.waitForSelector('.hcard');
  await tap('.hcard[data-id="' + hero + '"]');
  await page.waitForSelector('.pcard'); await tap('.pcard >> nth=0'); await tap('[data-act="ready"]');
  await page.waitForFunction(() => window.__ca.lastView && window.__ca.lastView.ph === 'round', null, { timeout: 30000 });
  const lineup = await page.evaluate(() => window.__ca.session.w.players.map(p => p.heroId).join(','));
  const fpsOf = () => page.evaluate(() => new Promise(res => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(f); else res(Math.round(n / 2)); }; requestAnimationFrame(f); }));
  const me = (x, y) => page.evaluate(([x, y]) => { const w = window.__ca.session.w; const u = w.units.find(q => !q.npc && q.playerSlot === 0); u.x = x; u.y = y; u.hp = u.maxHp; u.dead = false; }, [x, y]);
  await page.waitForTimeout(1500);
  const fpsBase = await fpsOf();
  await page.screenshot({ path: pre + '-base.png' });
  // UI 重叠 / 溢出检查（小地图 / 技能键 / 左侧经济栏 / 顶栏）
  const ui = await page.evaluate(() => { const vw = innerWidth, vh = innerHeight, W = Math.round(Math.min(178, Math.max(100, Math.min(vh * 0.3, vw * 0.17)))), mm = { left: vw - W - 13, right: vw - 7, top: 43, bottom: 46 + W + 3 };
    const ov = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    const els = [...document.querySelectorAll('.sk-wrap, #lane-hud > *, .hud-r, .hud-c, .joy')].filter(e => e.offsetParent !== null || getComputedStyle(e).position === 'fixed').map(e => ({ c: e.id || e.className, r: e.getBoundingClientRect() })).filter(x => x.r.width > 0);
    return { mm: W, overMinimap: els.filter(x => ov(x.r, mm)).map(x => x.c), out: els.filter(x => x.r.left < -1 || x.r.right > vw + 1 || x.r.top < -1 || x.r.bottom > vh + 1).map(x => x.c) }; });
  // 草丛隐身：我方在草中半透明；敌方英雄藏草不可见
  const B = await page.evaluate(() => { const s = window.__ca.session, w = s.w, b = w.map.brush[0], b2 = w.map.brush[2]; const u = w.units.find(q => !q.npc && q.playerSlot === 0), e = w.units.find(q => !q.npc && q.teamId === 1);
    window.__hide = setInterval(() => { u.x = b.x; u.y = b.y; u.hp = u.maxHp; e.x = b2.x; e.y = b2.y; e.hp = e.maxHp; }, 30); return { b, b2 }; });
  await page.waitForTimeout(1500);
  const stealth = await page.evaluate(() => { const v = window.__ca.lastView, my = v.u.find(u => u.s === 0), en = v.u.find(u => u.tm === 1 && u.hd); return { meHidden: !!(my && my.hd), enemyHidden: !!en }; });
  await page.screenshot({ path: pre + '-brush.png' });
  await page.evaluate(() => clearInterval(window.__hide));
  // 野区：60 秒后到红 BUFF / 巨蛙一带
  await page.evaluate(() => { const w = window.__ca.session.w; w.match.roundTicks = 60 * 30; });
  await me(600, 1750); await page.waitForTimeout(1600);
  const fpsJungle = await fpsOf();
  await page.screenshot({ path: pre + '-jungle.png' });
  await me(-1900, -450); await page.waitForTimeout(1200);
  await page.screenshot({ path: pre + '-jungle2.png' });
  const jung = await page.evaluate(() => { const n = window.__ca.lastView.n || []; return { mobs: n.filter(x => x[1] >= 5).length, codes: [...new Set(n.filter(x => x[1] >= 5).map(x => x[1]))].sort((a, b) => a - b).join(',') }; });
  // 裂谷先锋：120 秒
  await page.evaluate(() => { const w = window.__ca.session.w; w.match.roundTicks = 120 * 30 - 2; const u = w.units.find(q => !q.npc && q.playerSlot === 0); window.__keep = setInterval(() => { u.hp = u.maxHp; u.dead = false; }, 100); });
  await me(-1350, -1080);
  await page.waitForFunction(() => (window.__ca.lastView.n || []).some(n => n[1] === 16), null, { timeout: 15000 }).catch(() => errors.push('no herald'));
  await page.waitForTimeout(6500);
  await page.screenshot({ path: pre + '-herald.png' });
  // 风暴龙王：180 秒
  await page.evaluate(() => { const w = window.__ca.session.w; w.match.roundTicks = 180 * 30 - 2; });
  await me(1350, 1080);
  await page.waitForFunction(() => (window.__ca.lastView.n || []).some(n => n[1] === 8), null, { timeout: 15000 }).catch(() => errors.push('no dragon'));
  await page.waitForTimeout(3500);
  const fpsBoss = await fpsOf();
  await page.screenshot({ path: pre + '-dragon.png' });
  // 防御塔 / 中路
  await me(-950, 950); await page.waitForTimeout(1500);
  await page.screenshot({ path: pre + '-towers.png' });
  // 战绩面板
  await tap('#btn-score'); await page.waitForTimeout(400);
  const score = await page.evaluate(() => { const el = document.querySelector('#score5'), r = el.getBoundingClientRect(), vw = innerWidth, vh = innerHeight;
    const rows = [...el.querySelectorAll('.sr')], clipped = rows.filter(x => x.scrollWidth > x.clientWidth + 1).length;
    const lh = document.querySelector('#lane-hud').getBoundingClientRect(), W = Math.round(Math.min(178, Math.max(100, Math.min(vh * 0.3, vw * 0.17))));
    const ov = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    return { rows: rows.length, inView: r.left >= 0 && r.right <= vw && r.top >= 0 && r.bottom <= vh, clipped, overflowX: el.scrollWidth > el.clientWidth + 1, overLaneHud: ov(r, lh), overMinimap: ov(r, { left: vw - W - 13, right: vw, top: 43, bottom: 46 + W + 3 }) }; });
  await page.screenshot({ path: pre + '-score.png' });
  await tap('#btn-score');
  console.log(JSON.stringify({ build, kind, hero, lobby, lineup, ui, stealth, jung, score, fps: { base: fpsBase, jungle: fpsJungle, boss: fpsBoss }, errors }));
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
