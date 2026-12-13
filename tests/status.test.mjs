import test from 'node:test';
import assert from 'node:assert/strict';
import { duel, run } from './helpers.mjs';
import { applyStatus, cleanse, recompute, CC_RULES } from '../shared/engine/statusSystem.js';

test('眩晕：派生标记全部关闭，到期后完全恢复（无卡死）', () => {
  const { w, b } = duel();
  applyStatus(w, b, { type: 'stun', dur: 1 });
  assert.equal(b.flags.canMove, false); assert.equal(b.flags.canCast, false); assert.equal(b.flags.canAttack, false); assert.equal(b.flags.canDash, false);
  run(w, 31);
  assert.equal(b.flags.canMove, true); assert.equal(b.flags.canCast, true); assert.equal(b.flags.canAttack, true); assert.equal(b.flags.moveSpeed, 325);
});

test('沉默/定身/缴械 只关闭对应能力', () => {
  const { w, b } = duel();
  applyStatus(w, b, { type: 'silence', dur: 1 });
  assert.equal(b.flags.canCast, false); assert.equal(b.flags.canMove, true); assert.equal(b.flags.canAttack, true);
  applyStatus(w, b, { type: 'root', dur: 1 });
  assert.equal(b.flags.canMove, false); assert.equal(b.flags.canDash, false); assert.equal(b.flags.moveSpeed, 0);
  applyStatus(w, b, { type: 'disarm', dur: 1 });
  assert.equal(b.flags.canAttack, false);
  run(w, 35);
  assert.deepEqual([b.flags.canCast, b.flags.canMove, b.flags.canAttack], [true, true, true]);
});

test('减速只取最高值，且不低于 120 移速', () => {
  const { w, b } = duel();
  applyStatus(w, b, { type: 'slow', key: 'a', pct: 0.2, dur: 2 });
  applyStatus(w, b, { type: 'slow', key: 'b', pct: 0.3, dur: 1 });
  assert.ok(Math.abs(b.flags.moveSpeed - 325 * 0.7) < 1e-6);
  applyStatus(w, b, { type: 'slow', key: 'c', pct: 0.9, dur: 0.5 });
  assert.equal(b.flags.moveSpeed, CC_RULES.minSlowSpeed);
  run(w, 20); // c 过期
  assert.ok(Math.abs(b.flags.moveSpeed - 325 * 0.7) < 1e-6);
  run(w, 20); // b 过期
  assert.ok(Math.abs(b.flags.moveSpeed - 325 * 0.8) < 1e-6);
});

test('霸体免疫控制与击退，但减速仍生效', () => {
  const { w, b } = duel();
  applyStatus(w, b, { type: 'unstoppable', dur: 1 });
  assert.equal(applyStatus(w, b, { type: 'stun', dur: 1 }), null);
  assert.equal(applyStatus(w, b, { type: 'knockback', dur: 0.3, data: { dirX: 1, dirY: 0, dist: 200 } }), null);
  assert.equal(b.forced, null);
  assert.ok(applyStatus(w, b, { type: 'slow', pct: 0.3, dur: 1 }));
  assert.equal(b.flags.canMove, true);
});

test('不可选中：免疫负面状态与伤害', () => {
  const { w, a, b } = duel();
  applyStatus(w, b, { type: 'untargetable', dur: 1 });
  assert.equal(applyStatus(w, b, { type: 'slow', pct: 0.5, dur: 1 }), null);
  assert.equal(w.fx.dealDamage(w, a, b, 500, 'phys'), 0);
  assert.equal(b.hp, b.maxHp);
});

test('净化：移除负面并给予 0.2 秒免控，之后可再次被控', () => {
  const { w, b } = duel();
  applyStatus(w, b, { type: 'stun', dur: 2 });
  applyStatus(w, b, { type: 'slow', pct: 0.4, dur: 2 });
  cleanse(w, b);
  assert.equal(b.flags.canMove, true); assert.equal(b.flags.slowPct, 0);
  assert.equal(applyStatus(w, b, { type: 'stun', dur: 1 }), null);
  run(w, 7);
  assert.ok(applyStatus(w, b, { type: 'stun', dur: 1 }));
});

test('韧性缩短控制、递减有下限 0.15 秒', () => {
  const { w, b } = duel();
  applyStatus(w, b, { type: 'tenacity', pct: 0.5, dur: 10 });
  const s = applyStatus(w, b, { type: 'stun', dur: 1 });
  assert.ok(Math.abs(s.remaining - 0.5) < 1e-6);
  b.statuses = b.statuses.filter(x => x.type !== 'stun'); recompute(w, b);
  for (let i = 0; i < 5; i++) { applyStatus(w, b, { type: 'stun', key: 'k' + i, dur: 0.2 }); }
  const mins = b.statuses.filter(x => x.type === 'stun').map(x => x.remaining);
  assert.ok(Math.min(...mins) >= CC_RULES.minStun - 1e-9);
});

test('大量重叠状态全部到期后，标记与基础值一致', () => {
  const { w, b } = duel();
  const types = ['stun', 'silence', 'root', 'disarm', 'slow', 'amp', 'knockup', 'haste', 'dmgReduce'];
  for (let i = 0; i < 60; i++) applyStatus(w, b, { type: types[i % types.length], key: 'k' + i, pct: 0.1 + (i % 5) * 0.1, dur: 0.1 + (i % 13) * 0.2 });
  run(w, 120);
  assert.equal(b.statuses.length, 0);
  assert.deepEqual([b.flags.canMove, b.flags.canCast, b.flags.canAttack, b.flags.canDash, b.flags.stunned, b.flags.airborne], [true, true, true, true, false, false]);
  assert.equal(b.flags.damageTakenMult, 1); assert.equal(b.flags.moveSpeed, 325);
});
