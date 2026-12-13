import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, tick, setInput, snapshot } from '../shared/engine/world.js';
import { startRound } from '../shared/engine/matchFlow.js';
import { applyStatus, recompute, cleanse } from '../shared/engine/statusSystem.js';
import { createAI, aiThink } from '../shared/engine/ai.js';
import { mulberry32 } from '../shared/engine/core.js';
import { AUGMENTS } from '../shared/config/augments.js';

function fuzz(seed, ticks = 500) {
  const rng = mulberry32(seed);
  const w = createWorld({ seed });
  w.players.forEach((p, i) => { p.passiveId = rng() < 0.5 ? 'windMomentum' : 'stillWater'; p.ready = true; p.spellId = ['flash', 'frenzy', 'weaken', 'cleanse', 'sprint'][Math.floor(rng() * 5)]; p.augments = [AUGMENTS[Math.floor(rng() * AUGMENTS.length)].id]; });
  startRound(w); w.match.phase = 'round';
  const ai = createAI('hard', 1, seed + 1);
  let seq = 1;
  const slots = ['basic', 's1', 's2', 's3', 'sp'];
  const types = ['stun', 'silence', 'root', 'disarm', 'slow', 'amp', 'knockup', 'knockback', 'dot', 'haste', 'unstoppable'];
  for (let t = 0; t < ticks; t++) {
    const acts = rng() < 0.3 ? [{ slot: slots[Math.floor(rng() * 5)], ax: rng() * 2 - 1, ay: rng() * 2 - 1, seq: seq++ }] : [];
    setInput(w, 0, { mx: rng() * 2 - 1, my: rng() * 2 - 1, ax: rng() - 0.5, ay: rng() - 0.5, acts });
    setInput(w, 1, aiThink(ai, w));
    if (rng() < 0.06) {
      const u = w.units[Math.floor(rng() * 2)];
      const ty = types[Math.floor(rng() * types.length)];
      const a = rng() * Math.PI * 2;
      applyStatus(w, u, { type: ty, key: ty + (t % 3), pct: rng() * 0.6, dur: rng() * 1.5, data: { dirX: Math.cos(a), dirY: Math.sin(a), dist: rng() * 400, slam: rng() < 0.5 ? { dmg: 50, stun: 0.5 } : null } });
    }
    if (rng() < 0.01) cleanse(w, w.units[Math.floor(rng() * 2)]);
    if (w.match.phase !== 'round') { // 有人阵亡：复活继续压测
      for (const u of w.units) { u.dead = false; u.hp = u.maxHp; recompute(w, u); }
      w.match.phase = 'round';
    }
    tick(w);
    for (const u of w.units) {
      assert.ok(Number.isFinite(u.x) && Number.isFinite(u.y), 'finite pos');
      assert.ok(Number.isFinite(u.hp) && u.hp >= 0 && u.hp <= u.maxHp + 1e-6, 'hp range');
      assert.ok(Math.hypot(u.x, u.y) <= w.map.radius - u.radius + 1e-3, 'inside arena');
      for (const p of w.map.pillars) assert.ok(Math.hypot(u.x - p.x, u.y - p.y) >= p.r + u.radius - 1e-3, 'not in pillar');
      const before = JSON.stringify(u.flags);
      recompute(w, u);
      assert.equal(JSON.stringify(u.flags), before, 'flags consistent with statuses');
      for (const s of u.statuses) assert.ok(s.remaining > 0 && Number.isFinite(s.remaining));
      for (const k in u.cds) assert.ok(u.cds[k] >= 0 && Number.isFinite(u.cds[k]));
      if (u.forced) assert.ok(u.statuses.some(s => s.type === 'knockback' || s.type === 'pull'), 'forced has status');
    }
  }
  // 清除所有状态源后，3 秒内必须恢复全部能力（无永久卡死）
  for (let t = 0; t < 120; t++) { setInput(w, 0, { mx: 0, my: 0, ax: 1, ay: 0, acts: [] }); setInput(w, 1, { mx: 0, my: 0, ax: 1, ay: 0, acts: [] }); if (w.match.phase !== 'round') w.match.phase = 'round'; for (const u of w.units) { if (u.dead) { u.dead = false; u.hp = u.maxHp; } } tick(w); }
  for (const u of w.units) {
    assert.equal(u.flags.canMove && u.flags.canCast && u.flags.canAttack, true, 'recovered');
    assert.equal(u.forced, null);
  }
  return JSON.stringify(snapshot(w));
}

test('500 帧随机压测（多种子）：无异常、无穿模、无卡死', () => {
  for (const seed of [1, 2, 3, 42, 1337, 9001]) fuzz(seed);
});

test('确定性：同种子同输入结果一致', () => {
  assert.equal(fuzz(77), fuzz(77));
});
