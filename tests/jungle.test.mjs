import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, tick, setInput, drainEvents, snapshot } from '../shared/engine/world.js';
import { createAI, aiThink } from '../shared/engine/ai.js';
import { heroUnitOf, fountainOf } from '../shared/engine/lane.js';
import { dealDamage } from '../shared/engine/skillRunner.js';
import { JUNGLE } from '../shared/config/jungle.js';
import { CAMPS } from '../shared/engine/jungle.js';

const H = ['duanfeng', 'panyue', 'yesuo'];
function lane(seed = 1) {
  const w = createWorld({ seed, mode: '3v3', players: Array.from({ length: 6 }, (_, i) => ({ name: 'P' + i, teamId: i < 3 ? 0 : 1, heroId: H[i % 3] })) });
  w.players.forEach(p => { p.passiveId = null; p.ready = true; });
  for (let i = 0; i < 3 && w.match.phase === 'prep'; i++) tick(w);
  while (w.match.phase !== 'round') tick(w);
  drainEvents(w);
  return w;
}
const run = (w, n) => { for (let i = 0; i < n; i++) tick(w); };
const mobs = w => w.units.filter(u => u.kind === 'monster' && !u.dead);
const dragon = w => w.units.find(u => u.kind === 'dragon' && !u.dead);
const jump = (w, t) => { w.match.roundTicks = Math.round(t * 30) - 1; w.match.nextWave = t + 1000; tick(w); };

test('野区：20 秒刷新 10 个营地（每边 4 组 + 河蟹 ×2），快照带计时与小地图编码', () => {
  const w = lane();
  assert.equal(mobs(w).length, 0);
  assert.ok(snapshot(w).jg.c.every(x => x > 0));
  jump(w, JUNGLE.firstSpawn);
  const n = CAMPS.reduce((s, c) => s + c.mobs.length, 0);
  assert.equal(mobs(w).length, n);
  const s = snapshot(w);
  assert.ok(s.jg.c.every(x => x === 0));
  assert.ok(s.n.some(x => x[1] >= 5 && x[1] !== 8 && x[2] === 2));
  assert.equal(CAMPS.length, 10);
  assert.ok(drainEvents(w).some(e => e.e === 'campSpawn'));
});

test('野区：拉出范围后脱战回家并回满血', () => {
  const w = lane(); jump(w, JUNGLE.firstSpawn); drainEvents(w);
  const hero = heroUnitOf(w, 0), m = mobs(w).find(u => u.camp === 0) || mobs(w)[0];
  dealDamage(w, hero, m, 200, 'phys', { kind: 'basic' });
  assert.ok(m.hp < m.maxHp);
  m.x = m.home.x + (JUNGLE.leash + 60) * (m.home.x < 0 ? 1 : -1);
  let leashed = false;
  for (let i = 0; i < 30 * 8 && !leashed; i++) { tick(w); leashed = drainEvents(w).some(e => e.e === 'leash' && e.u === m.id); }
  assert.ok(leashed, 'leash event');
  assert.ok(Math.hypot(m.x - m.home.x, m.y - m.home.y) < 40);
  assert.equal(m.hp, m.maxHp);
});

test('野区：击杀给金币 / 经验，清空后按计时重生', () => {
  const w = lane(); jump(w, JUNGLE.firstSpawn); drainEvents(w);
  const p = w.players[0], hero = heroUnitOf(w, 0), g0 = p.gold, x0 = p.xp;
  const camp = CAMPS.findIndex(c => c.side === 0 && c.mobs.length >= 2);
  const ms = mobs(w).filter(u => u.camp === camp);
  assert.ok(ms.length >= 2);
  for (const m of ms) { hero.x = m.x - 60; hero.y = m.y; dealDamage(w, hero, m, 99999, 'true', {}); }
  tick(w);
  assert.ok(p.gold - g0 >= ms.reduce((s, m) => s + JUNGLE.monsters[m.mt].gold, 0) - 1, 'gold');
  assert.ok(p.xp > x0 || p.lv > 1, 'xp');
  assert.ok(snapshot(w).jg.c[camp] > 0, 'camp cleared timer');
  jump(w, w.match.roundTime + CAMPS[camp].respawn + 1);
  assert.equal(snapshot(w).jg.c[camp], 0);
  assert.equal(mobs(w).filter(u => u.camp === camp).length, ms.length);
});

test('龙王：150 秒苏醒，击杀后团队金币 + 龙魂增益，之后重生', () => {
  const w = lane(); drainEvents(w);
  assert.equal(dragon(w), undefined);
  jump(w, JUNGLE.dragon.firstSpawn - JUNGLE.dragon.warnBefore);
  assert.ok(drainEvents(w).some(e => e.e === 'dragonSoon'));
  jump(w, JUNGLE.dragon.firstSpawn);
  const D = dragon(w); assert.ok(D && D.boss);
  assert.ok(drainEvents(w).some(e => e.e === 'dragonSpawn'));
  assert.equal(snapshot(w).jg.d, 0);
  const killer = heroUnitOf(w, 3), gold = w.players.filter(p => p.teamId === 1).map(p => p.gold);
  killer.x = D.x + 200; killer.y = D.y;
  dealDamage(w, killer, D, 1e6, 'true', {});
  tick(w);
  const ev = drainEvents(w).find(e => e.e === 'dragonKill');
  assert.ok(ev && ev.tm === 1);
  w.players.filter(p => p.teamId === 1).forEach((p, i) => assert.ok(p.gold - gold[i] >= JUNGLE.dragon.reward.gold - 1));
  run(w, 2);
  for (const s of [3, 4, 5]) assert.ok(heroUnitOf(w, s).statuses.some(x => x.type === 'dragon'), 'buff on team 1');
  assert.ok(!heroUnitOf(w, 0).statuses.some(x => x.type === 'dragon'));
  assert.ok(snapshot(w).jg.b[1] > 0);
  assert.equal(dragon(w), undefined);
  jump(w, w.match.roundTime + JUNGLE.dragon.respawn + 1);
  assert.ok(dragon(w), 'respawned');
});

test('巅峰人机：双方都是巅峰，钱够时补满 6 件装备（超过推荐的 4 件）', () => {
  const w = lane(3);
  const ais = [0, 1, 2, 3, 4, 5].map(s => createAI('hard', s, 11 + s, { heroId: H[s % 3], peak: true }));
  assert.ok(ais.every(a => a.peak));
  for (const p of w.players) p.gold = 30000;
  for (let i = 0; i < 20; i++) { for (const a of ais) setInput(w, a.slot, aiThink(a, w)); tick(w); }
  for (const p of w.players) assert.equal(p.items.length, 6, p.heroId + ' ' + p.items.join(','));
  // 打出完整成装，不是一堆小件
  for (const p of w.players) assert.ok(p.items.filter(id => /Blade|Staff|Claw|Plate|Treads/.test(id)).length >= 5);
});

test('巅峰人机：钱不够成装时先买组件', () => {
  const w = lane(4);
  const ai = createAI('hard', 0, 5, { heroId: 'duanfeng', peak: true });
  w.players[0].gold = 400; w.players[0].items = [];
  for (let i = 0; i < 3; i++) { setInput(w, 0, aiThink(ai, w)); tick(w); }
  assert.ok(w.players[0].items.length >= 1);
});
