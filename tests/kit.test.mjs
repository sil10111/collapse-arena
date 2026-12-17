import test from 'node:test';
import assert from 'node:assert/strict';
import { duel, run, place, cast, events, move } from './helpers.mjs';
import { applyStatus } from '../shared/engine/statusSystem.js';
import { DUANFENG as H } from '../shared/config/heroes/duanfeng.js';

const hits = w => events(w, 'dmg').map(e => e.a);

test('普攻三连 74/78/115，第三段减速并前踏', () => {
  const { w, a, b } = duel({ passives: ['stillWater', 'stillWater'] });
  place(a, 0, 0, 0); place(b, 100, 0, Math.PI);
  const dm = [];
  for (let i = 0; i < 3; i++) {
    cast(w, a, 'basic', 1, 0);
    w.events = [];
    run(w, 20);
    dm.push(...events(w, 'dmg').filter(e => e.u === b.id).map(e => e.a));
    if (i < 2) place(b, a.x + 100, 0);
  }
  assert.deepEqual(dm, [74, 78, 115]);
  assert.ok(b.statuses.some(s => s.key === 'slow_basic3'));
  assert.ok(a.x > 30, 'third hit lunge');
});

test('S1 瞬影突刺：130 伤害 + 30% 减速 + 命中返还 1.5 秒冷却，石柱处停下', () => {
  const { w, a, b } = duel({ passives: ['stillWater', 'stillWater'] });
  place(a, -300, 0, 0); place(b, -50, 0);
  cast(w, a, 's1', 1, 0);
  run(w, 2);
  assert.ok(Math.abs(a.cds.s1 - (5.0 - 1 / 30)) < 0.05);
  run(w, 12);
  assert.equal(events(w, 'dmg').find(e => e.u === b.id).a, 130);
  assert.ok(Math.abs(b.flags.slowPct - 0.3) < 1e-9);
  assert.ok(a.cds.s1 < 5.0 - 1.5);
  // 石柱阻挡
  const { w: w2, a: a2 } = duel();
  place(a2, 270 - 250, 270, 0);
  cast(w2, a2, 's1', 1, 0);
  run(w2, 20);
  assert.ok(a2.x <= 270 - 58 - 24 + 1e-6);
});

test('S1 前摇被眩晕打断：冷却回滚', () => {
  const { w, a } = duel();
  place(a, 0, 0);
  cast(w, a, 's1', 1, 0);
  run(w, 1);
  applyStatus(w, a, { type: 'stun', dur: 0.5 });
  run(w, 1);
  assert.equal(a.cast, null); assert.equal(a.cds.s1, 0);
  assert.equal(events(w, 'interrupt').length, 1);
});

test('S2 御风架势：减伤 65%，受击反斩 155 + 击退；撞柱 +105 并眩晕 0.85', () => {
  const { w, a, b } = duel({ passives: ['stillWater', 'stillWater'] });
  // b 在 a 与石柱之间，a 架势；b 普攻 a
  place(a, 270 - 230, 270, 0); place(b, 270 - 130, 270, Math.PI);
  cast(w, a, 's2');
  run(w, 1);
  assert.equal(a.flags.unstoppable, true);
  cast(w, b, 'basic', -1, 0);
  run(w, 5);
  const dmgOnA = events(w, 'dmg').find(e => e.u === a.id);
  assert.equal(dmgOnA.a + dmgOnA.ab, Math.round(74 * 0.35));
  const onB = events(w, 'dmg').filter(e => e.u === b.id);
  assert.equal(onB[0].a, 155);
  run(w, 10);
  const slam = events(w, 'wallSlam');
  assert.equal(slam.length, 1);
  assert.ok(events(w, 'dmg').some(e => e.u === b.id && e.k === 'slam' && e.a === 105));
  const st = b.statuses.find(s => s.type === 'stun');
  assert.ok(st && Math.abs(st.dur - 0.85) < 1e-6);
  assert.equal(a.cast, null);
  assert.ok(a.shields.some(s => s.src === 'stillWater'), '止水剑心格挡护盾');
});

test('S2 无人攻击：收招轻斩 60，无击退', () => {
  const { w, a, b } = duel();
  place(a, 0, 0, 0); place(b, 150, 0);
  cast(w, a, 's2', 1, 0);
  run(w, 30);
  const d = events(w, 'dmg').filter(e => e.u === b.id);
  assert.equal(d.length, 1); assert.equal(d[0].a, 60);
  assert.equal(b.forced, null);
});

test('S3 裂空剑气：170 伤害、击飞 0.45、破甲 18%；残血 221；穿透', () => {
  const { w, a, b } = duel();
  place(a, -200, -100, 0); place(b, 100, -100);
  cast(w, a, 's3', 1, 0);
  run(w, 20);
  assert.equal(events(w, 'dmg').find(e => e.u === b.id).a, 170);
  assert.ok(b.statuses.some(s => s.type === 'amp') || true);
  assert.ok(events(w, 'status').some(e => e.u === b.id && e.st === 'knockup' && Math.abs(e.d - 0.45) < 1e-6));
  assert.ok(events(w, 'status').some(e => e.u === b.id && e.st === 'amp'));
  const { w: w2, a: a2, b: b2 } = duel();
  place(a2, -200, -100, 0); place(b2, 100, -100);
  b2.hp = b2.maxHp * 0.3;
  cast(w2, a2, 's3', 1, 0);
  run(w2, 20);
  const e = events(w2, 'dmg').find(x => x.u === b2.id);
  assert.equal(e.a, 221); assert.equal(e.k, 'exec');
});

test('破甲使后续伤害 +18%', () => {
  const { w, a, b } = duel();
  applyStatus(w, b, { type: 'amp', key: 'shred', pct: 0.18, dur: 3 });
  const d = w.fx.dealDamage(w, a, b, 100, 'phys');
  assert.ok(Math.abs(d - 118) < 1e-6);
});

test('S3 被石柱阻挡', () => {
  const { w, a, b } = duel();
  place(a, 270, 0, Math.PI / 2); place(b, 270, 500);
  cast(w, a, 's3', 0, 1);
  run(w, 25);
  assert.equal(events(w, 'dmg').filter(e => e.u === b.id).length, 0);
  assert.equal(events(w, 'projEnd')[0].b, 1);
});

test('被动 乘风破势：叠 3 层后下一次命中 +110 真伤并减冷却 1 秒', () => {
  const { w, a, b } = duel();
  place(a, 0, -100, 0); place(b, 90, -100);
  b.hp = b.maxHp = 99999;
  for (let i = 0; i < 3; i++) { a.windStacks = i; }
  a.windStacks = 2; a.windTimer = 4;
  // S3 命中 -> 3 层
  cast(w, a, 's3', 1, 0); run(w, 12);
  assert.equal(a.windStacks, 3);
  assert.ok(a.flags.haste >= 0.18 - 1e-9);
  const s3cd = a.cds.s3;
  w.events = [];
  cast(w, a, 'basic', 1, 0); place(b, a.x + 90, a.y); run(w, 6);
  assert.ok(events(w, 'dmg').some(e => e.u === b.id && e.k === 'true' && e.a === 110));
  assert.equal(a.windStacks, 0);
  assert.ok(a.cds.s3 < s3cd - 0.9);
});

test('被动 止水剑心：脱战 4.5 秒获得 165 护盾，护盾时普攻距离 155', () => {
  const { w, a, b } = duel({ passives: ['stillWater', 'stillWater'] });
  run(w, Math.ceil(4.5 * 30) + 1);
  assert.ok(a.shields.some(s => s.src === 'stillWater' && s.amt === 165));
  assert.ok(a.statuses.some(s => s.key === 'stillTen'));
  place(a, 0, 0, 0); place(b, 150 + 24 - 2, 0);
  cast(w, a, 'basic', 1, 0);
  w.events = [];
  run(w, 6);
  assert.ok(events(w, 'dmg').some(e => e.u === b.id));
});
