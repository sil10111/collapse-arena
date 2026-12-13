import test from 'node:test';
import assert from 'node:assert/strict';
import { duel, run, place } from './helpers.mjs';
import { createWorld, tick } from '../shared/engine/world.js';
import { setPrep, pickAugment, rerollAugment, safeRadius } from '../shared/engine/matchFlow.js';
import { AUGMENTS } from '../shared/config/augments.js';
import { RULES } from '../shared/protocol.js';

test('至少 8 个强化，且包含指定名称', () => {
  assert.ok(AUGMENTS.length >= 8);
  for (const n of ['余震冲击', '钢铁意志', '折跃步法', '绝境共鸣', '塌缩适应', '疾刃连斩', '破盾重击', '灵动身法']) assert.ok(AUGMENTS.some(a => a.name === n), n);
});

test('缩圈半径与圈外伤害', () => {
  const { w } = duel();
  const map = w.map;
  assert.equal(safeRadius(map, 10), 860); assert.equal(safeRadius(map, 25), 860);
  assert.ok(Math.abs(safeRadius(map, 40) - 600) < 1e-6);
  assert.equal(safeRadius(map, 55), 340); assert.ok(Math.abs(safeRadius(map, 65) - 240) < 1e-6);
  assert.equal(safeRadius(map, 75), 140);
  const { w: w2, a, b } = duel();
  place(a, 0, 0); place(b, -20, 0);
  w2.match.roundTicks = 40 * 30; // 40s：半径 600
  place(b, 0, 800); a.x = 0; a.y = 0;
  const hp0 = b.hp;
  run(w2, 15);
  assert.ok(Math.abs(hp0 - b.hp - 22.5) < 1e-6);
});

test('第 18 秒刷新锋芒符文，拾取获得增益', () => {
  const { w, a, b } = duel();
  place(b, 400, 400);
  run(w, 18 * 30 - 2);
  assert.equal(w.match.rune.state, 'pending');
  run(w, 3);
  assert.equal(w.match.rune.state, 'active');
  place(a, 0, 0);
  run(w, 1);
  assert.equal(w.match.rune.state, 'taken');
  assert.ok(Math.abs(a.flags.moveSpeed - 325 * 1.12) < 1e-6);
});

function playToEnd(w) {
  let guard = 0;
  while (w.match.phase !== 'matchEnd' && guard++ < 20000) {
    const m = w.match;
    if (m.phase === 'prep') { setPrep(w, 0, { passiveId: 'windMomentum', ready: true }); setPrep(w, 1, { passiveId: 'stillWater', ready: true }); }
    if (m.phase === 'augment') {
      for (const p of w.players) {
        if (p.picked) continue;
        if (p.teamId !== m.lastWinner && m.lastWinner >= 0) { assert.equal(p.rerolls, 1); assert.ok(rerollAugment(w, p.slot)); assert.equal(rerollAugment(w, p.slot), false); }
        else assert.equal(p.rerolls, 0);
        assert.equal(p.offer.length, 3);
        assert.ok(pickAugment(w, p.slot, p.offer[0]));
      }
    }
    if (m.phase === 'round' && m.roundTicks === 30) {
      // 回合开始状态干净
      for (const u of w.units) { assert.equal(u.hp, u.maxHp); assert.equal(u.statuses.length, 0); }
      assert.equal(w.projectiles.length, 0);
      w.units[m.round % 2 === 1 ? 1 : 0].hp = 1;
      w.fx.dealDamage(w, null, w.units[m.round % 2 === 1 ? 1 : 0], 10, 'true', { kind: 'zone' });
    }
    tick(w);
  }
  return w;
}

test('BO3：先赢 2 回合结束，回合间强化选择（失败方可刷新 1 次）', () => {
  const w = playToEnd(createWorld({ seed: 7 }));
  assert.equal(w.match.phase, 'matchEnd');
  assert.ok(Math.max(...w.match.wins) === 2);
  assert.equal(w.match.round, 3);
  assert.equal(w.match.winner, 0);
  assert.equal(w.players[0].augments.length, 2);
});

test('75 秒超时按剩余生命百分比判定', () => {
  const { w, a, b } = duel();
  place(a, 0, -60); place(b, 0, 60);
  b.hp = 500;
  w.match.roundTicks = RULES.roundTime * 30 - 1;
  tick(w);
  assert.equal(w.match.phase, 'roundEnd');
  assert.equal(w.match.lastWinner, a.teamId);
});

test('准备阶段：选择被动并准备后开局；超时自动选择', () => {
  const w = createWorld({ seed: 3 });
  setPrep(w, 0, { passiveId: 'stillWater', ready: true });
  for (let i = 0; i < RULES.prepTime * 30 + 2; i++) tick(w);
  assert.equal(w.units.length, 2);
  assert.equal(w.units[0].passiveId, 'stillWater');
  assert.equal(w.units[1].passiveId, 'windMomentum');
  assert.ok(['countdown', 'round'].includes(w.match.phase));
});

test('强化钩子：余震冲击撞墙额外 8% 最大生命伤害与 +0.35 秒眩晕；钢铁意志韧性与受控护盾', async () => {
  const { applyStatus } = await import('../shared/engine/statusSystem.js');
  const { w, a, b } = duel({ augs: [['aftershock'], ['ironWill']] });
  assert.ok(Math.abs(b.flags.tenacity - 0.35) < 1e-9);
  place(a, 0, 0); place(b, 700, 0);
  w.events = [];
  applyStatus(w, b, { type: 'knockback', dur: 0.26, src: a.id, data: { dirX: 1, dirY: 0, dist: 240, slam: { dmg: 90, stun: 0.85 } } });
  assert.ok(b.shields.some(s => s.src === 'ironWill'), '钢铁意志护盾');
  run(w, 10);
  const d = w.events.filter(e => e.e === 'dmg' && e.u === b.id && e.k === 'slam');
  assert.equal(d.length, 2);
  assert.equal(Math.round(d[1].a + d[1].ab), Math.round(1150 * 0.08));
  const st = b.statuses.find(s => s.type === 'stun');
  assert.ok(Math.abs(st.dur - 1.2 * 0.65) < 1e-6, '眩晕 (0.85+0.35) 经 35% 韧性');
});

test('AI 对 AI 完整打完一场 BO3', async () => {
  const { createAI, aiThink } = await import('../shared/engine/ai.js');
  const { setInput } = await import('../shared/engine/world.js');
  const w = createWorld({ seed: 11 });
  const ais = [createAI('hard', 0, 1), createAI('normal', 1, 2)];
  let n = 0;
  while (w.match.phase !== 'matchEnd' && n++ < 30 * 60 * 8) { for (const ai of ais) setInput(w, ai.slot, aiThink(ai, w)); tick(w); }
  assert.equal(w.match.phase, 'matchEnd');
  assert.ok(w.match.winner === 0 || w.match.winner === 1);
});
