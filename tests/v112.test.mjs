// v1.12：5v5 星陨峡谷 —— 地图 / 草丛隐身 / 三路九塔 / 野区与分裂 / 双坑 / 10 人房间
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createWorld, tick, setInput, drainEvents, snapshot } from '../shared/engine/world.js';
import { heroUnitOf, fountainOf, pathOf } from '../shared/engine/lane.js';
import { dealDamage } from '../shared/engine/skillRunner.js';
import { CAMPS5, CAMPS } from '../shared/engine/jungle.js';
import { MAPS, brushAt } from '../shared/config/maps.js';
import { LANE5, JUNGLE5, RIFT } from '../shared/config/rift.js';
import { findPath } from '../shared/engine/nav.js';
import { resolveStatic, pillarsNear } from '../shared/engine/physics.js';
import { fillHeroFor, createAI, aiThink } from '../shared/engine/ai.js';
import { C2S, S2C, MODES } from '../shared/protocol.js';

const heroes = ['panyue', 'shuangya', 'xinglv', 'shengshe', 'lingxi'];
function rift(seed = 7) {
  const w = createWorld({ seed, mode: '5v5', players: Array.from({ length: 10 }, (_, i) => ({ name: 'P' + i, teamId: i < 5 ? 0 : 1, heroId: heroes[i % 5] })) });
  w.players.forEach(p => { p.passiveId = null; p.ready = true; });
  for (let i = 0; i < 3 && w.match.phase === 'prep'; i++) tick(w);
  while (w.match.phase !== 'round') tick(w);
  drainEvents(w);
  return w;
}
const run = (w, n, sink) => { for (let i = 0; i < n; i++) { tick(w); const e = drainEvents(w); if (sink) sink.push(...e); } };
const jump = (w, t) => { w.match.roundTicks = Math.round(t * 30) - 1; w.match.nextWave = t + 1000; tick(w); drainEvents(w); };
const idleAll = w => w.players.forEach(p => setInput(w, p.slot, { mx: 0, my: 0, ax: 0, ay: 0, acts: [] }));
const park = (w, u, x, y) => { u.x = x; u.y = y; };

test('星陨峡谷地图：6400×6400、对称碰撞体、三路 / 营地 / 防御塔无遮挡且全图可寻路', () => {
  const m = MAPS.rift;
  assert.equal(m.rect.hw, 3200); assert.equal(m.rect.hh, 3200);
  assert.ok(m.pillars.length > 300 && m.walls.length >= 20 && m.rocks.length >= 16 && m.brush.length >= 16);
  const key = p => Math.round(p.x) + ',' + Math.round(p.y), set = new Set(m.pillars.map(key));
  const asym = m.pillars.filter(p => !set.has(Math.round(p.y) + ',' + Math.round(p.x)));
  assert.equal(asym.length, 0, '红蓝双方地形应沿河道轴完全对称');
  const blocked = (p, pad) => m.pillars.some(q => Math.hypot(p.x - q.x, p.y - q.y) < q.r + pad);
  for (const t of [0, 1]) {
    for (const tw of LANE5.towers) assert.ok(!blocked(LANE5.xf(t, tw), 60), '塔被岩壁遮挡');
    for (const L of LANE5.lanes) for (const p of pathOf(t, L, { match: { mode: '5v5' } })) assert.ok(!blocked(p, 40));
  }
  for (const c of CAMPS5) assert.ok(!blocked(c, 60), c.id + ' 营地被遮挡');
  const f0 = LANE5.fountain;
  const goals = [...CAMPS5, RIFT.pits.dragon, RIFT.pits.herald, ...LANE5.towers.map(tw => LANE5.xf(1, tw)), LANE5.xf(1, LANE5.fountain)];
  for (const g of goals) assert.ok(findPath(m, f0, g), '无法寻路到 ' + Math.round(g.x) + ',' + Math.round(g.y));
  // 空间网格：查询结果等价于全量（附近 200 以内的碰撞体都在结果中）
  for (const p of [{ x: 0, y: 0 }, { x: 1350, y: 1600 }, { x: -2420, y: 900 }]) {
    const near = new Set(pillarsNear(m, p.x, p.y));
    for (const q of m.pillars) if (Math.hypot(q.x - p.x, q.y - p.y) < q.r + 70) assert.ok(near.has(q));
  }
  // 碰撞：单位被推出崖壁
  const u = { x: m.walls[0].pts[0].x, y: m.walls[0].pts[0].y + 5, radius: 26 };
  resolveStatic(m, u);
  assert.ok(m.pillars.every(q => Math.hypot(u.x - q.x, u.y - q.y) >= q.r + u.radius - 1));
});

test('5v5：10 名英雄、三路同时出兵、每方 9 塔 + 水晶、逐级保护', () => {
  const w = rift();
  assert.equal(w.units.filter(u => !u.npc).length, 10);
  for (const t of [0, 1]) {
    assert.equal(w.units.filter(u => u.kind === 'tower' && u.teamId === t).length, 9);
    assert.equal(w.units.filter(u => u.kind === 'crystal' && u.teamId === t).length, 1);
  }
  const tw = (t, lane, tier) => w.units.find(u => u.kind === 'tower' && u.teamId === t && u.lane === lane && u.tier === tier);
  assert.ok(!tw(0, 'mid', 1).invuln && tw(0, 'mid', 2).invuln && tw(0, 'mid', 3).invuln);
  const cr = w.units.find(u => u.kind === 'crystal' && u.teamId === 1);
  assert.ok(cr.invuln);
  // 泉水：英雄在各自泉水
  for (const h of w.units.filter(u => !u.npc)) { const f = fountainOf(h.teamId, w); assert.ok(Math.hypot(h.x - f.x, h.y - f.y) < 400); }
  idleAll(w); jump(w, LANE5.firstWave - 0.05); w.match.nextWave = LANE5.firstWave; run(w, 4);
  const lanes = t => new Set(w.units.filter(u => u.kind === 'minion' && u.teamId === t).map(u => u.lane));
  assert.deepEqual([...lanes(0)].sort(), ['bot', 'mid', 'top']);
  assert.deepEqual([...lanes(1)].sort(), ['bot', 'mid', 'top']);
  // 拆掉红方中路三座塔 → 水晶可被攻击
  for (const tier of [1, 2, 3]) { const t = tw(1, 'mid', tier); t.invuln = false; dealDamage(w, heroUnitOf(w, 0), t, 1e6, 'true', { bypass: true }); run(w, 1); }
  assert.ok(!cr.invuln, '任一路最内塔被摧毁后水晶可被攻击');
});

test('草丛隐身：草中不可见；攻击显形；敌方贴近或同草可见；快照与小兵 / 塔忽略隐身单位', () => {
  const w = rift(); idleAll(w);
  const b = MAPS.rift.brush[0], a = heroUnitOf(w, 0), e = heroUnitOf(w, 5);
  assert.ok(brushAt(MAPS.rift, b.x, b.y) >= 0);
  park(w, a, b.x, b.y); park(w, e, b.x + 900, b.y - 900); run(w, 2);
  assert.equal(a.hid, true);
  let snap = snapshot(w); assert.equal(snap.u.find(u => u.id === a.id).hd, 1);
  dealDamage(w, a, e, 10, 'phys', {}); run(w, 1);
  assert.equal(a.hid, false, '攻击后显形');
  run(w, 36); assert.equal(a.hid, true, '1 秒后重新隐身');
  park(w, e, b.x + 120, b.y); run(w, 1);
  assert.equal(a.hid, false, '敌方贴近时可见');
  park(w, e, b.x + 900, b.y - 900); run(w, 2); assert.equal(a.hid, true);
  // 敌方小兵不会锁定隐身英雄
  const mn = w.units.find(u => u.kind === 'tower' && u.teamId === 1);
  const old = { x: a.x, y: a.y }; park(w, mn, a.x + 300, a.y); run(w, 15);
  assert.notEqual(mn.tg, a.id); park(w, mn, old.x + 9999, old.y);
});

test('野区：每方 6 组营地 + 河道灵蟹 ×2；石甲虫死亡分裂为 2 只小甲虫；巨蛙毒囊 / 树魔灼地为预警技能', () => {
  assert.equal(CAMPS5.filter(c => c.side === 0).length, 6);
  assert.equal(CAMPS5.filter(c => c.side === 1).length, 6);
  assert.equal(CAMPS5.filter(c => c.side === 2).length, 2);
  assert.ok(CAMPS.length >= 8 && CAMPS.every(c => c.side === 2 || Math.abs(c.y) < 1300), '3v3 营地不受影响');
  const w = rift(); idleAll(w); jump(w, JUNGLE5.firstSpawn + 0.1); run(w, 2);
  const types = new Set(w.units.filter(u => u.kind === 'monster').map(u => u.mt));
  for (const t of ['red', 'blue', 'beetle', 'beetling', 'alpha', 'wolf', 'raptorKing', 'chick', 'frog', 'crab']) assert.ok(types.has(t), '缺少 ' + t);
  const a = heroUnitOf(w, 0), bt = w.units.find(u => u.mt === 'beetle' && CAMPS5[u.camp].side === 0);
  const ci = bt.camp; park(w, a, bt.x + 90, bt.y);
  const ev = []; dealDamage(w, a, bt, 1e6, 'true', {}); run(w, 2, ev);
  assert.ok(ev.some(e => e.e === 'mobSplit'));
  assert.equal(w.units.filter(u => u.mt === 'beetling' && u.camp === ci && u.split).length, 2);
  assert.ok(w.match.jg[ci].ids.length >= 3, '分裂后的小甲虫计入营地，营地未清空');
  // 巨蛙：攻击产生毒囊落点预警
  const fr = w.units.find(u => u.mt === 'frog' && CAMPS5[u.camp].side === 0), h = heroUnitOf(w, 1);
  park(w, h, fr.x + 200, fr.y); dealDamage(w, h, fr, 1, 'phys', {}); run(w, 60);
  const snapK = []; for (let i = 0; i < 90 && !snapK.length; i++) { run(w, 1); snapK.push(...(snapshot(w).jg.k || []).filter(k => k[4] === 2)); }
  assert.ok(snapK.length > 0, '巨蛙毒囊预警');
});

test('双坑：2:00 裂谷先锋、3:00 风暴龙王；先锋破塔增益提高对塔伤害；龙王半血狂暴', () => {
  const w = rift(); idleAll(w);
  jump(w, JUNGLE5.herald.firstSpawn + 0.1); run(w, 1);
  const H = w.units.find(u => u.kind === 'herald' && !u.dead);
  assert.ok(H && H.boss); assert.equal(w.units.filter(u => u.kind === 'dragon').length, 0);
  jump(w, JUNGLE5.dragon.firstSpawn + 0.1); run(w, 1);
  const D = w.units.find(u => u.kind === 'dragon' && !u.dead); assert.ok(D);
  const a = heroUnitOf(w, 0), tw = w.units.find(u => u.kind === 'tower' && u.teamId === 1 && u.tier === 1);
  const before = tw.hp; dealDamage(w, a, tw, 100, 'true', {}); const d0 = before - tw.hp;
  const ev = []; dealDamage(w, a, H, 1e7, 'true', {}); run(w, 2, ev);
  assert.ok(ev.some(e => e.e === 'heraldKill' && e.tm === 0));
  assert.ok(a.statuses.some(s => s.type === 'herald'));
  const b2 = tw.hp; dealDamage(w, a, tw, 100, 'true', {}); const d1 = b2 - tw.hp;
  assert.ok(d1 > d0 * 1.3, '先锋破塔：对塔伤害提升');
  // 龙王狂暴
  park(w, a, D.x - 200, D.y); D.hp = D.maxHp * 0.45; dealDamage(w, a, D, 1, 'phys', {});
  const ev2 = []; run(w, 10, ev2);
  assert.ok(D.enraged && ev2.some(e => e.e === 'bossEnrage'));
  const ev3 = []; dealDamage(w, a, D, 1e7, 'true', {}); run(w, 2, ev3);
  assert.ok(ev3.some(e => e.e === 'dragonKill'));
  assert.ok(w.match.dbuff[0] > w.time);
});

test('5v5 AI：分路职责（上 / 野 / 中 / 下双人）与 60 秒冒烟无异常', () => {
  assert.deepEqual([0, 1, 2, 3, 4].map(s => fillHeroFor('5v5', s)), ['panyue', 'shuangya', 'xinglv', 'shengshe', 'lingxi']);
  assert.equal(MODES.FULL, '5v5');
  const w = createWorld({ seed: 11, mode: '5v5', players: Array.from({ length: 10 }, (_, s) => ({ name: 'A' + s, teamId: s < 5 ? 0 : 1, isAI: true })) });
  const ais = w.players.map(p => createAI('normal', p.slot, 3 + p.slot, { heroId: fillHeroFor('5v5', p.slot), peak: p.slot >= 5 }));
  for (let i = 0; i < 30 * 75; i++) { for (const ai of ais) setInput(w, ai.slot, aiThink(ai, w)); tick(w); drainEvents(w); }
  assert.equal(w.match.phase, 'round');
  const lanes = new Set(ais.filter(a => a.lane).map(a => a.lane));
  assert.ok(lanes.has('top') && lanes.has('mid') && lanes.has('bot'), [...lanes].join());
  for (const u of w.units.filter(u => !u.npc)) assert.ok(Number.isFinite(u.x) && Math.abs(u.x) <= 3200 && Math.abs(u.y) <= 3200);
});

test('联机 5v5 房间：10 个席位，真人加入后房主开始，空位 AI 补齐', async () => {
  const { WebSocket } = await import('ws');
  const port = 3300 + Math.floor(Math.random() * 400);
  const srv = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, PORT: String(port), HOST: '127.0.0.1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    await new Promise((res, rej) => { const to = setTimeout(() => rej(new Error('server timeout')), 8000); srv.stdout.on('data', d => { if (String(d).includes('listening')) { clearTimeout(to); res(); } }); });
    const open = () => new Promise(res => { const ws = new WebSocket('ws://127.0.0.1:' + port + '/ws'); const box = { ws, msgs: [] }; ws.on('message', m => box.msgs.push(JSON.parse(String(m)))); ws.on('open', () => res(box)); });
    const wait = (box, type, ms = 4000) => new Promise((res, rej) => { const t0 = Date.now(); const iv = setInterval(() => { const m = box.msgs.find(x => x.type === type); if (m) { clearInterval(iv); res(m); } else if (Date.now() - t0 > ms) { clearInterval(iv); rej(new Error('timeout ' + type)); } }, 20); });
    const A = await open(), B = await open();
    A.ws.send(JSON.stringify({ type: C2S.CREATE, mode: '5v5' }));
    const room = await wait(A, S2C.ROOM);
    assert.equal(room.mode, '5v5');
    B.ws.send(JSON.stringify({ type: C2S.JOIN, code: room.code }));
    await new Promise(r => setTimeout(r, 150));
    const info = A.msgs.filter(m => m.type === S2C.ROOM).pop();
    assert.equal(info.n, 2);
    A.ws.send(JSON.stringify({ type: C2S.START_ROOM }));
    const sa = await wait(A, S2C.START), sb = await wait(B, S2C.START);
    assert.equal(sa.mode, '5v5'); assert.equal(sa.names.length, 10);
    assert.notEqual(sa.team, sb.team, '真人交替入队');
    const snap = await wait(A, S2C.SNAP);
    assert.equal(snap.s.pl.length, 10); assert.equal(snap.s.mode, '5v5');
    A.ws.close(); B.ws.close();
  } finally { srv.kill(); }
});
