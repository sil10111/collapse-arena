import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, tick, setInput, snapshot, drainEvents } from '../shared/engine/world.js';
import { startRound } from '../shared/engine/matchFlow.js';
import { dealDamage } from '../shared/engine/skillRunner.js';
import { applyStatus } from '../shared/engine/statusSystem.js';
import { createAI, aiThink } from '../shared/engine/ai.js';
import { HEROES } from '../shared/config/heroes/index.js';

const YS = HEROES.yesuo, PY = HEROES.panyue;
let seq = 1;
function setup({ heroes = ['yesuo', 'duanfeng'], passives, seed = 1 } = {}) {
  const w = createWorld({ seed });
  w.players.forEach((p, i) => { p.heroId = heroes[i]; p.passiveId = (passives && passives[i]) || HEROES[heroes[i]].passives[0].id; p.spellId = 'flash'; p.ready = true; });
  startRound(w); w.match.phase = 'round';
  const [a, b] = w.units; drainEvents(w);
  return { w, a, b };
}
const run = (w, n = 1) => { const all = []; for (let i = 0; i < n; i++) { tick(w); all.push(...w.events); w.events = []; } return all; };
const place = (u, x, y, f = 0) => { u.x = x; u.y = y; u.facing = f; };
const act = (w, u, slot, ax = 0, ay = 0) => setInput(w, u.playerSlot, { mx: 0, my: 0, ax, ay, acts: [{ slot, ax, ay, seq: seq++ }] });
const idle = (w, u) => setInput(w, u.playerSlot, { mx: 0, my: 0, ax: 0, ay: 0, acts: [] });

test('配置：夜梭 / 磐岳 注册且数值来自配置', () => {
  assert.equal(YS.stats.maxHp, 980); assert.equal(YS.stats.moveSpeed, 340); assert.deepEqual(YS.basic.hits, [60, 64, 98]);
  assert.equal(PY.stats.maxHp, 1500); assert.equal(PY.stats.tenacity, 0.15); assert.deepEqual(PY.basic.hits, [70, 95]);
  const { w, a } = setup(); const s = snapshot(w).u[0]; assert.equal(s.h, 'yesuo'); assert.equal(s.ch, 2);
});

test('穿梭：2 层充能、穿过敌人造成伤害、起点留下粘影池（减速 / 夜梭加速）', () => {
  const { w, a, b } = setup();
  place(a, -300, 0); place(b, -150, 0, Math.PI);
  act(w, a, 's1', 1, 0); let ev = run(w, 6);
  assert.ok(ev.some(e => e.e === 'shuttle')); assert.ok(a.x > -60, 'blinked ' + a.x);
  assert.ok(ev.some(e => e.e === 'dmg' && e.u === b.id && e.a >= 70), 'pass-through damage');
  assert.equal(a.charges, 1); assert.equal(w.zones.length, 1); assert.equal(w.zones[0].k, 'pool');
  place(b, -300, 0); run(w, 2); assert.ok(b.flags.slowPct >= 0.25, 'pool slows');
  run(w, 10); act(w, a, 's1', -1, 0); run(w, 6); assert.equal(a.charges, 0);
  act(w, a, 's1', 1, 0); ev = run(w, 3); assert.ok(!ev.some(e => e.e === 'shuttle'), 'no third charge');
  run(w, 30 * 6 + 5); assert.ok(a.charges >= 1, 'recharged');
});

test('影遁：命中附着 3 秒，二段瞬移到目标旁造成伤害与减速；未命中落在终点仍可传送', () => {
  let { w, a, b } = setup();
  place(a, -400, 0); place(b, 0, 0, Math.PI);
  act(w, a, 's2', 1, 0); let ev = run(w, 15);
  assert.ok(ev.some(e => e.e === 'dartHit' && e.t === b.id)); assert.equal(a.dart.tid, b.id);
  assert.equal(snapshot(w).u[0].dk[0], b.id);
  act(w, a, 's2', 0, 0); ev = run(w, 2);
  assert.ok(ev.some(e => e.e === 'dartJump')); assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 70, 'next to target');
  assert.ok(ev.some(e => e.e === 'dmg' && e.u === b.id && e.a >= 90)); assert.ok(b.flags.slowPct >= 0.3);
  ({ w, a, b } = setup()); place(a, -400, 0); place(b, 0, 300);
  act(w, a, 's2', 1, 0); ev = run(w, 15); assert.ok(ev.some(e => e.e === 'dartLand')); assert.ok(a.dart && a.dart.tid === 0);
  const tx = a.dart.x; act(w, a, 's2'); run(w, 2); assert.ok(Math.abs(a.x - tx) < 40, 'teleported to dart');
  ({ w, a, b } = setup()); place(a, -400, 0); place(b, 0, 300);
  act(w, a, 's2', 1, 0); run(w, 15); run(w, 30 * 3 + 5); assert.equal(a.dart, null, 'dart expires');
});

test('暗渊粘滞：减速 + 每 0.5 秒拉向中心，结束坍缩 180 伤害 + 眩晕；夜梭在池中穿梭充能翻倍', () => {
  const { w, a, b } = setup();
  place(a, -400, 0); place(b, 0, 150);
  act(w, a, 's3', 1, 0); let ev = run(w, 10);
  assert.ok(ev.some(e => e.e === 'abyss')); const z = w.zones.find(z => z.k === 'abyss'); assert.ok(z);
  assert.ok(Math.abs(z.x - (-400 + YS.skills[2].range)) < 2, 'max range point ' + z.x);
  place(b, z.x, z.y + 150); run(w, 2); assert.ok(b.flags.slowPct >= 0.4);
  const d0 = Math.hypot(b.x - z.x, b.y - z.y); ev = run(w, 20);
  assert.ok(ev.some(e => e.e === 'abyssPull')); assert.ok(Math.hypot(b.x - z.x, b.y - z.y) < d0 - 30, 'pulled');
  ev = run(w, 75); assert.ok(ev.some(e => e.e === 'abyssCollapse'));
  assert.ok(ev.some(e => e.e === 'dmg' && e.u === b.id && e.a >= 150)); assert.ok(b.flags.stunned);
  // 充能翻倍
  const w2 = setup(); place(w2.a, 0, 0); w2.a.charges = 0; w2.a.chargeT = 6;
  w2.w.zones.push({ id: 999, k: 'abyss', team: w2.a.teamId, owner: w2.a.id, x: 0, y: 0, r: 230, t: 0, pt: 0, dur: 99 });
  place(w2.b, 600, 0); run(w2.w, 30); assert.ok(w2.a.chargeT < 4.1 && w2.a.chargeT > 3.9, 'double speed ' + w2.a.chargeT);
});

test('影缚：技能叠粘影，3 层引爆定身；残影：位移后普攻 +50 并减冷却', () => {
  let { w, a, b } = setup({ passives: ['shadowBind'] });
  place(a, -400, 0); place(b, 0, 0);
  act(w, a, 's2', 1, 0); run(w, 15); assert.equal(snapshot(w).u[1].mk, 1);
  act(w, a, 's2'); run(w, 2); assert.equal(snapshot(w).u[1].mk, 2);
  place(a, b.x - 200, b.y); idle(w, a); run(w, 12); act(w, a, 's1', 1, 0); const ev = run(w, 4);
  assert.ok(ev.some(e => e.e === 'markBurst')); assert.ok(b.flags.rooted);
  ({ w, a, b } = setup({ passives: ['afterimage'] }));
  place(a, -300, 0); place(b, 30, 0); a.cds.s3 = 10;
  act(w, a, 's1', 1, 0); run(w, 5); assert.ok(snapshot(w).u[0].ai === 1);
  place(b, a.x + 80, a.y); act(w, a, 'basic', 1, 0); const e2 = run(w, 6);
  const hit = e2.filter(e => e.e === 'dmg' && e.u === b.id && e.k === 'phys');
  assert.ok(hit.some(e => e.a >= 100), 'bonus damage ' + hit.map(e => e.a)); assert.ok(e2.some(e => e.e === 'afterHit'));
});

test('影刃：三段 55/58/90，第三段附加暗影伤害', () => {
  const { w, a, b } = setup(); place(a, 0, 0); place(b, 80, 0);
  const got = [];
  for (let i = 0; i < 3; i++) { act(w, a, 'basic', 1, 0); const ev = run(w, 18); got.push(...ev.filter(e => e.e === 'dmg' && e.u === b.id)); }
  assert.ok(got.some(e => e.k === 'magic'), 'third hit shadow');
  assert.equal(got.filter(e => e.k === 'phys').length, 3);
});

test('裂地冲撞：停在首个敌方英雄，击退 + 眩晕 + 伤害；撞石柱额外眩晕与伤害', () => {
  let { w, a, b } = setup({ heroes: ['panyue', 'duanfeng'] });
  place(a, -400, 0); place(b, -100, 0);
  act(w, a, 's1', 1, 0); let ev = run(w, 18);
  assert.ok(ev.some(e => e.e === 'ramHit' && e.t === b.id)); assert.ok(a.x < b.x - 30, 'stopped before target');
  assert.ok(ev.some(e => e.e === 'dmg' && e.u === b.id && e.a >= 90)); assert.ok(b.flags.stunned);
  assert.ok(b.x > -100 + 100, 'knocked back ' + b.x);
  ({ w, a, b } = setup({ heroes: ['panyue', 'duanfeng'] }));
  place(a, 270, -60); place(b, 270, 70);
  act(w, a, 's1', 0, 1); ev = run(w, 12);
  assert.ok(ev.some(e => e.e === 'wallSlam' && e.u === b.id), 'slam pillar'); assert.ok(ev.some(e => e.e === 'ramSlam'));
  const st = b.statuses.find(s => s.key === 'stun'); assert.ok(st && st.remaining > 0.9, 'extra stun ' + (st && st.remaining));
});

test('撼岳击飞：扇形击飞且不会被击退打断；韧性缩短击飞', () => {
  const { w, a, b } = setup({ heroes: ['panyue', 'duanfeng'] });
  place(a, 0, 0); place(b, 150, 0);
  act(w, a, 's2', 1, 0); const ev = run(w, 12);
  assert.ok(ev.some(e => e.e === 'quakeSlam')); assert.ok(b.flags.airborne);
  assert.equal(applyStatus(w, b, { type: 'knockback', dur: 0.3, data: { dirX: 1, dirY: 0, dist: 200 } }), null, 'knockback blocked while airborne');
  const s2 = setup({ heroes: ['duanfeng', 'panyue'] });
  const k = applyStatus(s2.w, s2.b, { type: 'knockup', dur: 1 });
  assert.ok(Math.abs(k.dur - 0.85) < 1e-6, 'tenacity 15% on knockup ' + k.dur);
});

test('天崩：跃向目标点，落地击飞 200 伤害并留下减速裂地', () => {
  const { w, a, b } = setup({ heroes: ['panyue', 'duanfeng'] });
  place(a, -400, 0); place(b, 0, 60);
  act(w, a, 's3', 1, 0); const ev = run(w, 30);
  assert.ok(ev.some(e => e.e === 'skyfall')); assert.ok(ev.some(e => e.e === 'skyLand'));
  assert.ok(Math.abs(a.x - 50) < 5, 'landed at max range ' + a.x);
  assert.ok(ev.some(e => e.e === 'dmg' && e.u === b.id && e.a >= 170));
  assert.ok(w.zones.some(z => z.k === 'crack')); run(w, 25); assert.ok(b.flags.slowPct >= 0.35);
});

test('磐石之躯 / 震地余威', () => {
  let { w, a, b } = setup({ heroes: ['panyue', 'duanfeng'], passives: ['stoneBody'] });
  place(a, -400, 0); place(b, 400, 0); run(w, 30 * 5 + 3);
  assert.ok(a.shields.some(s => s.src === 'stoneBody' && Math.abs(s.amt - 120) < 1));
  dealDamage(w, b, a, 500, 'true'); assert.ok(!a.shields.some(s => s.src === 'stoneBody'));
  applyStatus(w, a, { type: 'stun', dur: 0.5, src: b.id }); assert.ok(a.shields.some(s => s.src === 'stoneBody'), 'refill on CC');
  dealDamage(w, b, a, 500, 'true'); applyStatus(w, a, { type: 'stun', dur: 0.5, src: b.id }); assert.ok(!a.shields.some(s => s.src === 'stoneBody'), 'icd 12s');
  ({ w, a, b } = setup({ heroes: ['panyue', 'duanfeng'], passives: ['quakeAftermath'] }));
  place(a, 0, 0); place(b, 150, 0); act(w, a, 's2', 1, 0); run(w, 12);
  assert.ok(b.statuses.some(s => s.type === 'quakeMark')); assert.ok(a.shields.some(s => s.src === 'quake'));
  const hp = b.hp; dealDamage(w, a, b, 100, 'true'); assert.ok(Math.abs(hp - b.hp - 115) < 1, 'amp 15%');
});

test('AI 可以使用夜梭与磐岳（1v1）', () => {
  for (const [h0, h1] of [['yesuo', 'panyue'], ['panyue', 'yesuo']]) {
    const w = createWorld({ seed: 7, players: [{ name: 'A', isAI: true }, { name: 'B', isAI: true }] });
    const ais = [createAI('hard', 0, 21, { heroId: h0 }), createAI('hard', 1, 22, { heroId: h1 })];
    const kinds = new Set();
    for (let t = 0; t < 30 * 50; t++) {
      for (const ai of ais) setInput(w, ai.slot, aiThink(ai, w));
      tick(w);
      for (const e of w.events) if (e.e === 'cast' || e.e === 'dartJump') { const u = w.units.find(x => x.id === e.u); if (u) kinds.add(u.heroId + ':' + (e.slot || e.e)); }
      w.events = [];
    }
    for (const k of ['s1', 's2', 's3']) assert.ok(kinds.has(h0 + ':' + k), h0 + ' ' + [...kinds].join());
    for (const u of w.units) assert.ok(Number.isFinite(u.x) && Number.isFinite(u.hp));
  }
});
