import test from 'node:test';
import assert from 'node:assert/strict';
import { duel, run, place, cast, events } from './helpers.mjs';
import { applyStatus } from '../shared/engine/statusSystem.js';
import { resolveStatic, sweepMove } from '../shared/engine/physics.js';

const kb = (w, u, dirX, dirY, dist = 240, dur = 0.26, src = null) =>
  applyStatus(w, u, { type: 'knockback', dur, src, data: { dirX, dirY, dist, slam: null } });
const insidePillar = (w, u) => w.map.pillars.some(p => Math.hypot(u.x - p.x, u.y - p.y) < p.r + u.radius - 1e-6);

for (const [px, py] of [[270, 270], [-270, 270], [270, -270], [-270, -270]]) {
  test(`击退撞石柱 (${px},${py})：恰好触发一次撞墙且不嵌入`, () => {
    const { w, a, b } = duel();
    place(a, -700, 0); // 远离
    const n = Math.hypot(px, py), dx = px / n, dy = py / n;
    place(b, px - dx * 150, py - dy * 150);
    kb(w, b, dx, dy);
    run(w, 15);
    assert.equal(events(w, 'wallSlam').length, 1);
    assert.equal(insidePillar(w, b), false);
    assert.equal(b.forced, null);
  });
}

test('击退撞外墙触发撞墙', () => {
  const { w, a, b } = duel();
  place(a, 0, 0); place(b, 700, 0);
  kb(w, b, 1, 0);
  run(w, 15);
  const s = events(w, 'wallSlam');
  assert.equal(s.length, 1); assert.equal(s[0].k, 'wall');
  assert.ok(Math.hypot(b.x, b.y) <= w.map.radius - b.radius + 1e-6);
});

test('低速贴墙移动不触发撞墙', () => {
  const { w, a, b } = duel();
  place(b, 270 - 140, 270 - 140);
  kb(w, b, 0.7071, 0.7071, 60, 0.6); // 平均 100px/s
  run(w, 25);
  assert.equal(events(w, 'wallSlam').length, 0);
});

test('超大位移也不会穿过石柱', () => {
  const { w, b } = duel();
  place(b, -270, 100);
  sweepMove(w.map, b, 0, 2000, true);
  assert.ok(b.y < 270, 'stopped before pillar');
  assert.equal(insidePillar(w, b), false);
});

test('卡在石柱内部会被推出', () => {
  const { w, b } = duel();
  place(b, 270, 270);
  resolveStatic(w.map, b);
  assert.equal(insidePillar(w, b), false);
});

test('突进中被击退：突进取消，按击退方向位移', () => {
  const { w, a, b } = duel();
  place(a, -300, 0, 0); place(b, 300, 0, Math.PI);
  cast(w, a, 's1', 1, 0);
  run(w, 5); // 前摇 3 帧后进入突进
  assert.ok(a.dash);
  kb(w, a, 0, 1, 200, 0.3);
  assert.equal(a.dash, null);
  const x0 = a.x;
  run(w, 10);
  assert.ok(Math.abs(a.x - x0) < 1e-6, 'no further dash movement');
  assert.ok(a.y > 150);
  assert.equal(a.cast, null);
});

test('同帧两次击退：结果确定、只有一个强制位移且停留在场内', () => {
  const runOnce = () => {
    const { w, b } = duel();
    place(b, 0, 0);
    kb(w, b, 1, 0, 240);
    kb(w, b, 0, -1, 200);
    assert.equal(b.statuses.filter(s => s.type === 'knockback').length, 1);
    run(w, 20);
    return [b.x, b.y, b.flags.canMove];
  };
  const r1 = runOnce(), r2 = runOnce();
  assert.deepEqual(r1, r2);
  assert.ok(Math.abs(r1[0]) < 1e-6 && r1[1] < -150);
  assert.equal(r1[2], true);
});

test('霸体（御风架势）期间击退无效', () => {
  const { w, a, b } = duel();
  place(b, 0, 0);
  cast(w, b, 's2');
  run(w, 1);
  assert.equal(b.flags.unstoppable, true);
  assert.equal(kb(w, b, 1, 0), null);
  run(w, 5);
  assert.ok(Math.abs(b.x) < 1e-6);
});
