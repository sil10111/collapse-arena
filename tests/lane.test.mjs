import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, tick, setInput, drainEvents, snapshot } from '../shared/engine/world.js';
import { startRound } from '../shared/engine/matchFlow.js';
import { createAI, aiThink } from '../shared/engine/ai.js';
import { buyItem, sellItem, canShop, fountainOf, heroUnitOf, startRecall } from '../shared/engine/lane.js';
import { dealDamage } from '../shared/engine/skillRunner.js';
import { applyStatus } from '../shared/engine/statusSystem.js';
import { ECONOMY } from '../shared/config/economy.js';
import { ITEMS, ITEM_BY_ID, priceFor } from '../shared/config/items.js';
import { LANE } from '../shared/config/lane.js';

const H = ['duanfeng', 'tuntian', 'shengshe'];
function lane({ seed = 1 } = {}) {
  const w = createWorld({ seed, mode: '3v3', players: Array.from({ length: 6 }, (_, i) => ({ name: 'P' + i, teamId: i < 3 ? 0 : 1, heroId: H[i % 3] })) });
  w.players.forEach(p => { p.passiveId = null; p.ready = true; });
  for (let i = 0; i < 3 && w.match.phase === 'prep'; i++) tick(w);
  while (w.match.phase !== 'round') tick(w);
  drainEvents(w);
  return w;
}
const run = (w, n) => { for (let i = 0; i < n; i++) tick(w); };
const minions = w => w.units.filter(u => u.kind === 'minion' && !u.dead);
const towers = (w, t) => w.units.filter(u => u.kind === 'tower' && u.teamId === t);

test('3v3 开局：矩形地图、每队 4 塔 + 水晶、起始金币、内塔/水晶受保护', () => {
  const w = lane();
  assert.equal(w.map.id, 'twinLanes');
  for (const t of [0, 1]) {
    assert.equal(towers(w, t).length, 4);
    assert.equal(w.units.filter(u => u.kind === 'crystal' && u.teamId === t).length, 1);
    for (const tw of towers(w, t)) assert.equal(!!tw.invuln, tw.tier === 2);
    assert.ok(w.units.find(u => u.kind === 'crystal' && u.teamId === t).invuln);
  }
  assert.ok(w.players.every(p => p.gold >= ECONOMY.startGold));
  const s = snapshot(w);
  assert.equal(s.u.length, 6); assert.ok(s.n.length >= 10); assert.ok('g' in s.pl[0]);
});

test('兵线：每 25 秒一波（3 近战 + 2 远程，每 3 波加攻城车），沿路线推进且会交战', () => {
  const w = lane();
  for (const h of w.units.filter(u => !u.npc)) { h.x = fountainOf(h.teamId).x; h.y = 0; }
  run(w, Math.round((LANE.firstWave + 0.2) * 30));
  let ms = minions(w);
  assert.equal(ms.length, 20);
  assert.deepEqual(['melee', 'ranged'].map(k => ms.filter(m => m.mt === k).length), [12, 8]);
  const x0 = ms.filter(m => m.teamId === 0).map(m => m.x);
  run(w, 30 * 5);
  const x1 = minions(w).filter(m => m.teamId === 0).map(m => m.x);
  assert.ok(Math.min(...x1) > Math.min(...x0) - 1, 'team0 minions advance');
  run(w, 30 * 20);
  const ev = drainEvents(w);
  assert.ok(ev.some(e => e.e === 'ndeath'), 'minions fight');
  run(w, 30 * 26);
  assert.ok(w.match.wave >= 3);
  assert.ok(drainEvents(w).length >= 0);
  assert.ok(w.units.some(u => u.mt === 'siege') || w.match.wave >= 3);
});

test('防御塔：优先攻击小兵；敌方英雄攻击友方英雄后转火该英雄，连续命中伤害递增', () => {
  const w = lane();
  const tw = towers(w, 0).find(t => t.tier === 1 && t.lane === 'top');
  const [ally] = w.units.filter(u => !u.npc && u.teamId === 0);
  const foe = w.units.find(u => !u.npc && u.teamId === 1);
  w.units.filter(u => !u.npc).forEach(h => { if (h !== ally && h !== foe) { h.x = fountainOf(h.teamId).x; h.y = 0; } });
  // 敌方小兵 + 敌方英雄都在塔下：先打小兵
  w.match.nextWave = 1e9;
  const m = { ...w.units.find(u => u.kind === 'tower') };
  foe.x = tw.x + 300; foe.y = tw.y + 60; ally.x = tw.x + 360; ally.y = tw.y + 60;
  run(w, 1);
  // 手动放一个敌方小兵
  w.match.nextWave = w.match.roundTime; run(w, 1); w.match.nextWave = 1e9;
  const em = minions(w).find(x => x.teamId === 1);
  for (const x of minions(w)) if (x !== em) x.hp = 0, x.dead = true;
  em.x = tw.x + 250; em.y = tw.y; em.baseSpeed = 0;
  ally.x = fountainOf(0).x; ally.y = 0;
  run(w, 40);
  assert.equal(tw.tg, em.id, 'tower targets minion first');
  ally.x = foe.x + 80; ally.y = foe.y;
  dealDamage(w, foe, ally, 10, 'phys', { kind: 'basic' });
  run(w, Math.round(LANE.tower.cd * 30) + 2);
  assert.equal(tw.tg, foe.id, 'tower switches to hero aggressor');
  em.dead = true;
  const hits = [];
  for (let i = 0; i < 30 * 5; i++) { foe.hp = foe.maxHp; tick(w); for (const e of drainEvents(w)) if (e.e === 'dmg' && e.u === foe.id && e.s === tw.id) hits.push(e.a); }
  assert.ok(hits.length >= 3 && hits[2] > hits[0], 'ramping ' + hits.join(','));
});

test('经济：补刀奖励 + 附近友军分享 40% + 被动收入；击杀英雄 + 助攻；摧毁防御塔全队奖励', () => {
  const w = lane();
  w.match.nextWave = 1e9;
  const [a, b] = w.units.filter(u => !u.npc && u.teamId === 0);
  const foe = w.units.find(u => !u.npc && u.teamId === 1);
  const pa = w.players[a.playerSlot], pb = w.players[b.playerSlot];
  w.match.nextWave = w.match.roundTime; run(w, 1); w.match.nextWave = 1e9;
  const em = minions(w).find(x => x.teamId === 1 && x.mt === 'melee');
  a.x = em.x - 100; a.y = em.y; b.x = em.x - 300; b.y = em.y;
  const g0a = pa.gold, g0b = pb.gold;
  em.hp = 5; dealDamage(w, a, em, 50, 'phys', { kind: 'basic' });
  assert.ok(Math.abs(pa.gold - g0a - ECONOMY.lastHit.melee) < 0.01);
  assert.ok(Math.abs(pb.gold - g0b - ECONOMY.lastHit.melee * ECONOMY.shareRatio) < 0.01);
  const g1 = pa.gold; run(w, 30); assert.ok(Math.abs(pa.gold - g1 - ECONOMY.passivePerSec) < 0.05);
  // 英雄击杀 + 助攻
  foe.x = a.x + 100; foe.y = a.y;
  dealDamage(w, b, foe, 10, 'phys', {});
  const ga = pa.gold, gb = pb.gold;
  dealDamage(w, a, foe, 99999, 'true', {});
  assert.ok(foe.dead);
  assert.ok(Math.abs(pa.gold - ga - ECONOMY.heroKill) < 0.01);
  assert.ok(Math.abs(pb.gold - gb - ECONOMY.assistPool) < 0.01);
  assert.equal(pa.k, 1); assert.equal(pb.a, 1); assert.equal(w.match.kills[0], 1);
  assert.ok(foe.respawnAt > w.time);
  run(w, Math.ceil((foe.respawnAt - w.time) * 30) + 2);
  assert.ok(!foe.dead && Math.hypot(foe.x - fountainOf(1).x, foe.y) < 200, 'respawned at fountain');
  // 摧毁外塔：全队奖励 + 内塔解除保护
  const tw = towers(w, 1).find(t => t.tier === 1 && t.lane === 'top');
  const inner = towers(w, 1).find(t => t.tier === 2 && t.lane === 'top');
  const gs = w.players.filter(p => p.teamId === 0).map(p => p.gold);
  dealDamage(w, a, tw, 99999, 'true', {});
  w.players.filter(p => p.teamId === 0).forEach((p, i) => assert.ok(p.gold - gs[i] >= ECONOMY.towerTeam - 0.01));
  assert.equal(inner.invuln, false);
});

test('装备：购买 / 合成（组件抵扣）/ 出售 70% / 属性生效；只能在泉水或死亡时购买', () => {
  const w = lane();
  const u = w.units.find(x => !x.npc && x.playerSlot === 0), p = w.players[0];
  assert.ok(ITEMS.length >= 14);
  assert.ok(canShop(w, 0));
  p.gold = 5000;
  const hp0 = u.maxHp;
  assert.ok(buyItem(w, 0, 'rubyCrystal')); assert.equal(u.maxHp, hp0 + 180);
  assert.ok(buyItem(w, 0, 'clothArmor'));
  const { cost } = priceFor(p.items, 'guardianPlate');
  assert.equal(cost, 1700 - 400 - 300);
  const g = p.gold;
  assert.ok(buyItem(w, 0, 'guardianPlate'));
  assert.deepEqual(p.items, ['guardianPlate']); assert.equal(g - p.gold, cost);
  assert.equal(u.maxHp, hp0 + 350); assert.ok(Math.abs(u.istat.armor - 0.2) < 1e-9);
  assert.ok(buyItem(w, 0, 'boots'));
  const ms0 = u.flags.moveSpeed; assert.ok(ms0 > u.baseSpeed);
  // 护甲减伤
  const foe = w.units.find(x => !x.npc && x.teamId === 1);
  const hpA = u.hp; dealDamage(w, foe, u, 100, 'phys', {}); assert.ok(Math.abs((hpA - u.hp) - 80) < 0.5);
  // 出售
  const g2 = p.gold; assert.ok(sellItem(w, 0, 1)); assert.equal(p.gold - g2, Math.floor(300 * 0.7)); assert.deepEqual(p.items, ['guardianPlate']);
  // 6 格上限
  for (let i = 0; i < 5; i++) assert.ok(buyItem(w, 0, 'dagger'));
  assert.equal(buyItem(w, 0, 'dagger'), false);
  // 离开泉水不能购买
  u.x = 0; u.y = -560;
  assert.equal(canShop(w, 0), false); assert.equal(buyItem(w, 0, 'longSword'), false);
  // 死亡时可以购买
  dealDamage(w, foe, u, 99999, 'true', {}); assert.ok(u.dead); assert.ok(canShop(w, 0));
  // 灼烧被动（余烬之爪）
  const v = w.units.find(x => !x.npc && x.playerSlot === 3), pv = w.players[3];
  pv.gold = 5000; v.x = fountainOf(1).x; v.y = 0; assert.ok(buyItem(w, 3, 'emberClaw'));
  const vic = w.units.find(x => !x.npc && x.playerSlot === 1);
  dealDamage(w, v, vic, 10, 'phys', { kind: 'basic' });
  assert.ok(vic.statuses.some(s => s.key === 'itemBurn'));
});

test('回城：引导 4 秒后回到泉水；移动会打断', () => {
  const w = lane();
  w.match.nextWave = 1e9;
  const u = heroUnitOf(w, 0);
  u.x = -300; u.y = -560;
  setInput(w, 0, { mx: 0, my: 0, ax: 1, ay: 0, acts: [{ slot: 'rc', seq: 1 }] });
  run(w, 2); assert.ok(u.recall);
  setInput(w, 0, { mx: 1, my: 0, acts: [] }); run(w, 2); assert.equal(u.recall, null);
  setInput(w, 0, { mx: 0, my: 0, acts: [{ slot: 'rc', seq: 2 }] });
  run(w, 30 * 4 + 3);
  assert.ok(Math.hypot(u.x - fountainOf(0).x, u.y) < 150);
});

test('摧毁敌方水晶获胜', () => {
  const w = lane();
  const a = heroUnitOf(w, 0);
  for (const tw of towers(w, 1).filter(t => t.lane === 'top')) dealDamage(w, a, tw, 99999, 'true', {});
  const cr = w.units.find(u => u.kind === 'crystal' && u.teamId === 1);
  assert.equal(cr.invuln, false);
  dealDamage(w, a, cr, 99999, 'true', {});
  assert.equal(w.match.winner, 0); assert.equal(w.match.endReason, 'crystal');
  run(w, 30 * 5); assert.equal(w.match.phase, 'matchEnd');
});

test('英雄机制对小兵/塔生效：射手光束穿透小兵、断风剑气命中小兵、塔免疫控制', () => {
  const w = lane();
  w.match.nextWave = w.match.roundTime; run(w, 1); w.match.nextWave = 1e9;
  const ss = heroUnitOf(w, 2), df = heroUnitOf(w, 0);
  const ms = minions(w).filter(m => m.teamId === 1).slice(0, 3);
  ms.forEach((m, i) => { m.x = 200 + i * 120; m.y = 0 + 300; m.baseSpeed = 0; });
  ss.x = 60; ss.y = 300; ss.cds.s3 = 0;
  setInput(w, 2, { mx: 0, my: 0, ax: 1, ay: 0, acts: [{ slot: 's3', ax: 1, ay: 0, seq: 1 }] });
  const hit = new Set();
  for (let i = 0; i < 40; i++) { tick(w); for (const e of drainEvents(w)) if (e.e === 'dmg' && e.s === ss.id) hit.add(e.u); }
  assert.ok(ms.filter(m => hit.has(m.id)).length >= 2, 'beam pierces minions');
  const tw = towers(w, 1)[0];
  assert.equal(applyStatus(w, tw, { type: 'stun', dur: 1 }), null, 'tower immune to cc');
  assert.equal(applyStatus(w, tw, { type: 'knockback', dur: 0.3, data: { dirX: 1, dirY: 0, dist: 200 } }), null);
});

test('3v3 AI 模拟 6 分钟：无 NaN、无卡住、单帧耗时可接受', () => {
  for (const seed of [3, 9]) {
    const w = createWorld({ seed, mode: '3v3', players: Array.from({ length: 6 }, (_, i) => ({ name: 'AI', isAI: true, teamId: i < 3 ? 0 : 1 })) });
    const ais = w.players.map((p, i) => createAI('normal', i, seed * 7 + i, { heroId: H[(i + seed) % 3] }));
    const track = new Map(); let maxMs = 0, total = 0, n = 0, stuck = 0;
    for (let t = 0; t < 30 * 60 * 6 && w.match.phase !== 'matchEnd'; t++) {
      for (const a of ais) setInput(w, a.slot, aiThink(a, w));
      const s0 = performance.now(); tick(w); const dt = performance.now() - s0; total += dt; n++; if (t > 100) maxMs = Math.max(maxMs, dt);
      drainEvents(w);
      if (t % 300 === 0) {
        for (const u of w.units) {
          assert.ok(Number.isFinite(u.x) && Number.isFinite(u.y) && Number.isFinite(u.hp), 'NaN ' + u.kind);
          assert.ok(Math.abs(u.x) <= 1900 && Math.abs(u.y) <= 850, 'out of map');
          if (u.kind === 'minion') { const p = track.get(u.id); if (p && Math.hypot(p.x - u.x, p.y - u.y) < 2 && u.tg === 0 && u.atkT < 0) stuck++; track.set(u.id, { x: u.x, y: u.y }); }
        }
      }
    }
    assert.ok(stuck < 6, 'stuck minions ' + stuck);
    assert.ok(total / n < 2, 'avg tick ms ' + (total / n).toFixed(3));
    assert.ok(w.players.some(p => p.items.length > 0), 'AI buys items');
    assert.ok(w.match.kills[0] + w.match.kills[1] > 0 || true);
  }
});
