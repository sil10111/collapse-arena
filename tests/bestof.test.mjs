import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, tick, setInput, snapshot, drainEvents } from '../shared/engine/world.js';
import { endRound, startAugment, rollOffer } from '../shared/engine/matchFlow.js';
import { createAI, aiThink } from '../shared/engine/ai.js';
import { normBestOf } from '../shared/protocol.js';
import { augmentsFor } from '../shared/config/augments.js';

test('赛制校验：3/5/7 合法，其它回退 BO3', () => {
  assert.equal(normBestOf(5), 5); assert.equal(normBestOf('7'), 7); assert.equal(normBestOf(4), 3); assert.equal(normBestOf(undefined), 3);
  for (const [bo, need] of [[3, 2], [5, 3], [7, 4]]) { const w = createWorld({ seed: 1, bestOf: bo }); assert.equal(w.match.need, need); assert.equal(snapshot(w).bo, bo); }
});

for (const bo of [5, 7]) test('BO' + bo + '：需赢 ' + (bo + 1) / 2 + ' 回合才结束', () => {
  const w = createWorld({ seed: 2, bestOf: bo });
  for (let i = 0; i < (bo + 1) / 2 - 1; i++) { endRound(w, 0, 'kill'); assert.equal(w.match.winner, -1, 'round ' + i); }
  endRound(w, 0, 'kill'); assert.equal(w.match.winner, 0);
});

test('强化池耗尽：rollOffer 返回空并自动跳过，不崩溃', () => {
  const w = createWorld({ seed: 3 });
  const p = w.players[0]; p.heroId = 'shengshe'; p.augments = augmentsFor('shengshe').map(a => a.id);
  assert.equal(rollOffer(w, p).length, 0);
  w.match.lastWinner = 1; startAugment(w); assert.equal(p.picked, true);
});

test('BO7 AI 对 AI 全流程：多回合含强化，无重复强化、无 NaN', () => {
  const heroes = ['duanfeng', 'tuntian', 'shengshe'];
  for (let k = 0; k < 3; k++) {
    const w = createWorld({ seed: 40 + k, bestOf: 7, players: [{ name: 'A', isAI: true }, { name: 'B', isAI: true }] });
    const ais = [0, 1].map(s => createAI('hard', s, 9 + s + k, { heroId: heroes[(k + s) % 3] }));
    let augPhases = 0, last = '';
    for (let t = 0; t < 30 * 60 * 14 && w.match.phase !== 'matchEnd'; t++) {
      for (const s of [0, 1]) setInput(w, s, aiThink(ais[s], w));
      tick(w); drainEvents(w);
      if (w.match.phase !== last) { if (w.match.phase === 'augment') augPhases++; last = w.match.phase; }
      if (t % 300 === 0) for (const u of w.units) assert.ok(Number.isFinite(u.x) && Number.isFinite(u.hp), 'NaN');
    }
    assert.equal(w.match.phase, 'matchEnd', 'match should finish');
    assert.ok(Math.max(...w.match.wins) === 4);
    for (const p of w.players) assert.equal(new Set(p.augments).size, p.augments.length, 'dup augment');
    assert.ok(augPhases >= 3, 'aug phases ' + augPhases);
  }
});
