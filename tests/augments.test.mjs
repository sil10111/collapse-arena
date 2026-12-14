import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, tick, setInput, snapshot, drainEvents } from '../shared/engine/world.js';
import { startRound, startAugment, pickAugment, rerollAugment, rollOffer } from '../shared/engine/matchFlow.js';
import { dealDamage } from '../shared/engine/skillRunner.js';
import { recompute, applyStatus } from '../shared/engine/statusSystem.js';
import { onTongueHit } from '../shared/engine/tuntian.js';
import { createAI, aiThink } from '../shared/engine/ai.js';
import { AUGMENTS, AUGMENT_BY_ID, augmentsFor, isExclusive } from '../shared/config/augments.js';
import { HEROES } from '../shared/config/heroes/index.js';

const HID = ['duanfeng', 'tuntian', 'shengshe'];
let seq = 1;
function setup({ heroes = ['duanfeng', 'duanfeng'], augs = [[], []], spells = ['flash', 'flash'], seed = 1 } = {}) {
  const w = createWorld({ seed });
  w.players.forEach((p, i) => { p.heroId = heroes[i]; p.passiveId = HEROES[heroes[i]].passives[0].id; p.spellId = spells[i]; p.ready = true; p.augments = augs[i].slice(); });
  startRound(w); w.match.phase = 'round';
  const [a, b] = w.units; drainEvents(w);
  return { w, a, b };
}
const run = (w, n = 1) => { for (let i = 0; i < n; i++) tick(w); };
const place = (u, x, y, f = 0) => { u.x = x; u.y = y; u.facing = f; };
const act = (w, u, slot, ax = 0, ay = 0, ph) => setInput(w, u.playerSlot, { mx: 0, my: 0, ax, ay, acts: [ph ? { slot, ax, ay, seq: seq++, ph } : { slot, ax, ay, seq: seq++ }] });
const ev = (w, e) => w.events.filter(x => x.e === e);
const near = (a, b, eps) => Math.abs(a - b) <= eps;
const dmgOn = (w, u) => w.events.filter(x => x.e === 'dmg' && x.u === u.id);
/** 同场景跑两次（无/有强化），返回 fn 的结果 */
const pair = (id, hero, fn, o = {}) => [fn(setup({ ...o, heroes: [hero, o.foe || 'duanfeng'], augs: [[], []] })), fn(setup({ ...o, heroes: [hero, o.foe || 'duanfeng'], augs: [[id], []] }))];

test('配置：每个强化有 heroes 标记；通用 >= 12，每个英雄专属 >= 6，数值齐全', () => {
  const ids = new Set();
  for (const a of AUGMENTS) {
    assert.ok(!ids.has(a.id)); ids.add(a.id);
    assert.ok(a.heroes === 'all' || (Array.isArray(a.heroes) && a.heroes.length && a.heroes.every(h => HEROES[h])), a.id);
    assert.ok(a.name && a.desc && a.icon, a.id);
  }
  assert.ok(AUGMENTS.filter(a => a.heroes === 'all').length >= 12);
  for (const h of HID) assert.ok(AUGMENTS.filter(a => a.heroes !== 'all' && a.heroes.includes(h)).length >= 6, h);
  for (const id of ['windMomentum']) assert.ok(!AUGMENT_BY_ID[id]);
  // 断风专属机制不应出现在通用强化中
  for (const a of AUGMENTS.filter(a => a.heroes === 'all')) assert.ok(!/风印|架势|剑气|三连|突刺|普攻/.test(a.desc), a.id + ': ' + a.desc);
});

test('抽取：只会出现通用 + 自己专属；约一半为专属；无重复；确定性；不重复已拥有', () => {
  for (const h of HID) {
    let ex = 0, tot = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const mk = () => { const w = createWorld({ seed }); w.players[0].heroId = h; w.players[0].passiveId = HEROES[h].passives[0].id; return w; };
      const w = mk(), w2 = mk();
      const o = rollOffer(w, w.players[0]), o2 = rollOffer(w2, w2.players[0]);
      assert.deepEqual(o, o2, '确定性');
      assert.equal(o.length, 3); assert.equal(new Set(o).size, 3);
      const allowed = new Set(augmentsFor(h).map(a => a.id));
      for (const id of o) { assert.ok(allowed.has(id), h + ' got ' + id); tot++; if (isExclusive(AUGMENT_BY_ID[id])) ex++; }
    }
    assert.ok(ex / tot > 0.35 && ex / tot < 0.65, h + ' exclusive ratio ' + ex / tot);
  }
  // 已拥有的不再出现；刷新不出现旧卡
  const w = createWorld({ seed: 5 }); const p = w.players[0]; p.heroId = 'tuntian'; p.passiveId = 'gluttony';
  p.augments = ['refineBoost', 'fortitude', 'fullPower'];
  for (let i = 0; i < 40; i++) { const o = rollOffer(w, p); assert.ok(!o.some(id => p.augments.includes(id))); const o2 = rollOffer(w, p, o); assert.ok(!o2.some(id => o.includes(id))); }
});

test('对局：强化阶段选项来自自己英雄池；pick/reroll 走服务端权威规则；他人英雄的专属被拒绝', () => {
  for (const h of HID) {
    const w = createWorld({ seed: 11 });
    w.players[0].heroId = h; w.players[0].passiveId = HEROES[h].passives[0].id; w.players[1].heroId = 'duanfeng'; w.players[1].passiveId = 'windMomentum';
    startRound(w); w.match.lastWinner = 1; startAugment(w);
    const p = w.players[0], allowed = new Set(augmentsFor(h).map(a => a.id));
    assert.ok(p.offer.every(id => allowed.has(id)));
    assert.ok(p.rerolls > 0);
    assert.ok(rerollAugment(w, 0)); assert.ok(p.offer.every(id => allowed.has(id)));
    const foreign = AUGMENTS.find(a => a.heroes !== 'all' && !a.heroes.includes(h)).id;
    assert.equal(pickAugment(w, 0, foreign), false);
    assert.ok(pickAugment(w, 0, p.offer[0]));
  }
});

test('专属强化只对所属英雄生效（hasAug 守卫）', () => {
  const { w, a } = setup({ heroes: ['tuntian', 'duanfeng'], augs: [['swordQi', 'stanceMaster'], []] });
  assert.ok(near(a.flags.damageTakenMult, 1, 1e-9));
  const x = setup({ heroes: ['shengshe', 'duanfeng'], augs: [['fleetfoot', 'agility'], []] });
  assert.ok(near(x.a.flags.moveSpeed, 315 * 1.1, 1e-6), 'agility(断风专属)不生效，fleetfoot 生效');
});

// ---------------- 通用 ----------------
test('通用强化：生命 / 伤害 / 韧性 / 移速 / 吸血 / 护壁', () => {
  let [n, y] = pair('fortitude', 'shengshe', s => s.a.maxHp); assert.ok(near(y, n * 1.12, 1e-6));
  [n, y] = pair('honedEdge', 'tuntian', s => dealDamage(s.w, s.a, s.b, 100, 'true')); assert.ok(near(y, 108, 1e-6));
  [n, y] = pair('fleetfoot', 'duanfeng', s => s.a.flags.moveSpeed); assert.ok(near(y, n * 1.1, 1e-6));
  [n, y] = pair('ironWill', 'duanfeng', s => s.a.flags.tenacity); assert.ok(near(y, 0.35, 1e-9));
  const s = setup({ augs: [['ironWill'], []] }); applyStatus(s.w, s.a, { type: 'stun', key: 'stun', dur: 1, src: s.b.id });
  assert.ok(s.a.shields.some(x => x.src === 'ironWill' && x.amt === 80));
  const v = setup({ heroes: ['shengshe', 'duanfeng'], augs: [['vampirism'], []] }); v.a.hp = 500;
  dealDamage(v.w, v.a, v.b, 100, 'true'); assert.ok(near(v.a.hp, 507, 1e-6));
  const br = setup({ heroes: ['tuntian', 'duanfeng'], augs: [['barrier'], []] });
  assert.equal(br.a.shields.find(x => x.src === 'barrier').amt, 160);
  assert.equal(setup().a.shields.length, 0);
});

test('通用强化：绝境共鸣 / 塌缩适应 / 破盾重击 / 技能急速 / 小技精通 / 缩圈抗性', () => {
  const d = setup({ heroes: ['shengshe', 'duanfeng'], augs: [['desperate'], []] }); d.a.hp = d.a.maxHp * 0.3; d.a.cds.s1 = 10; run(d.w, 30);
  assert.ok(near(d.a.cds.s1, 10 - 1 / 0.7, 0.05), String(d.a.cds.s1));
  const [n, y] = pair('collapseAdapt', 'tuntian', s => { place(s.a, -800, 0); return dealDamage(s.w, s.a, s.b, 100, 'true'); });
  assert.ok(near(y / n, 1.18, 1e-6));
  const sb = setup({ augs: [['shieldBreaker'], []] }); sb.b.shields.push({ amt: 200, max: 200, remaining: 5, src: 't' });
  dealDamage(sb.w, sb.a, sb.b, 100, 'phys'); assert.ok(near(sb.b.shields[0].amt, 200 - 110 * 1.6, 1e-6));
  const q = setup({ heroes: ['tuntian', 'duanfeng'], augs: [['quickCast'], []] }); q.a.cds.s1 = 10; q.a.cds.basic = 10; run(q.w, 30);
  assert.ok(near(q.a.cds.s1, 10 - 1.15, 0.03)); assert.ok(near(q.a.cds.basic, 9, 0.03), '普攻冷却不受影响');
  const sm = setup({ augs: [['spellMaster'], []] }); act(sm.w, sm.a, 'sp', 1, 0); run(sm.w, 2);
  assert.ok(near(sm.a.cdMax.sp, 22 * 0.75, 1e-6));
  const zl = [[], ['zoneWard']].map(aug => { const s = setup({ augs: [aug, []] }); s.w.match.roundTicks = 60 * 30; s.w.match.roundTime = 60; place(s.a, 600, 0); place(s.b, -600, 0); s.a.hp = s.a.maxHp = 5000; run(s.w, 60); return 5000 - s.a.hp; });
  assert.ok(zl[0] > 0 && near(zl[1] / zl[0], 0.5, 0.02), JSON.stringify(zl));
});

// ---------------- 断风 ----------------
test('断风强化：折跃 / 疾刃 / 灵动 / 余震', () => {
  const aug = a => setup({ augs: [a, []] });
  let s = aug(['swiftBlade']); place(s.a, -300, 0); place(s.b, 600, 0); act(s.w, s.a, 'basic', 1, 0); run(s.w, 2);
  assert.ok(near(s.a.cdMax.basic, 0.62 * 0.85, 1e-6));
  s = aug(['agility']); assert.ok(near(s.a.flags.moveSpeed, 325 * 1.08, 1e-6)); place(s.a, -300, 0); place(s.b, 600, 0); act(s.w, s.a, 's1', 1, 0); run(s.w, 2);
  assert.ok(near(s.a.cdMax.s1, 4.5, 1e-6));
  s = aug(['blinkStep']); place(s.a, -300, 0); place(s.b, 600, 300); act(s.w, s.a, 's1', 1, 0); run(s.w, 25);
  assert.ok(s.a.statuses.some(x => x.key === 'blink') && s.a.nextBasicSlow);
  for (const augs of [[], ['aftershock']]) {
    const t = setup({ augs: [augs, []] }); place(t.a, 700, 0); place(t.b, 800, 0); t.b.hp = t.b.maxHp = 5000;
    applyStatus(t.w, t.b, { type: 'knockback', key: 'knockback', dur: 0.2, src: t.a.id, data: { dirX: 1, dirY: 0, dist: 200, slam: { dmg: 50, stun: 0.5 } } });
    run(t.w, 12);
    const trueDmg = dmgOn(t.w, t.b).filter(e => e.k === 'slam').reduce((x, e) => x + e.a, 0);
    assert.equal(ev(t.w, 'wallSlam').length, 1);
    if (augs.length) assert.ok(near(trueDmg, 450, 1), String(trueDmg)); else assert.equal(trueDmg, 50);
  }
});

test('断风强化：剑气纵横 / 架势精通 / 追猎突刺 / 剑舞凌厉', () => {
  let s = setup({ augs: [['swordQi'], []] }); place(s.a, -400, 0); place(s.b, 150, 0); act(s.w, s.a, 's3', 1, 0); run(s.w, 12);
  assert.equal(s.w.projectiles.find(p => p.kind === 'wave').range, 620);
  run(s.w, 40); assert.ok(s.b.statuses.some(x => x.key === 'shred' && near(x.pct, 0.28, 1e-9)));
  s = setup({ augs: [['stanceMaster'], []] }); place(s.a, 0, 0); place(s.b, 150, 0, Math.PI); act(s.w, s.a, 's2'); run(s.w, 3);
  assert.ok(near(s.a.cdMax.s2, 6.5, 1e-9)); dealDamage(s.w, s.b, s.a, 10, 'phys'); run(s.w, 3);
  assert.equal(dmgOn(s.w, s.b)[0].a, 180);
  const [n, y] = pair('thrustHunter', 'duanfeng', t => { place(t.a, -300, 0); place(t.b, -100, 0); t.b.hp = t.b.maxHp = 5000; act(t.w, t.a, 's1', 1, 0); run(t.w, 30); return dmgOn(t.w, t.b)[0].a; });
  assert.equal(n, 115); assert.equal(y, Math.round(115 * 1.35));
  const [n2, y2] = pair('bladeDance', 'duanfeng', t => { place(t.a, -300, 0); place(t.b, -300 + 150 + 24, 0); act(t.w, t.a, 'basic', 1, 0); run(t.w, 12); return dmgOn(t.w, t.b).length ? dmgOn(t.w, t.b)[0].a : 0; });
  assert.equal(n2, 0, '距离 150 外未命中'); assert.equal(y2, Math.round(68 * 1.12));
});

// ---------------- 吞天之兽 ----------------
function devourScene(aug) {
  const s = setup({ heroes: ['tuntian', 'duanfeng'], augs: [aug, []] });
  place(s.a, 0, 0); place(s.b, 200, 0); s.a.resource = 3; s.b.hp = s.b.maxHp = 9999;
  onTongueHit(s.w, s.a, s.b, 0);
  for (let i = 0; i < 90 && !s.a.devouredTargetId; i++) tick(s.w);
  return s;
}
test('吞天强化：炼化加速 / 满溢之力 / 震岳余威 / 灵巧长舌', () => {
  const [n, y] = pair('refineBoost', 'tuntian', s => { s.a.resource = 0; run(s.w, 60); return s.a.resource; }); assert.ok(near(y / n, 1.35, 0.01));
  const [fn, fy] = pair('fullPower', 'tuntian', s => { s.a.resource = 3; return dealDamage(s.w, s.a, s.b, 100, 'true'); }); assert.ok(near(fy / fn, 1.12, 1e-6));
  const f2 = setup({ heroes: ['tuntian', 'duanfeng'], augs: [['fullPower'], []] }); f2.a.resource = 1;
  assert.equal(dealDamage(f2.w, f2.a, f2.b, 100, 'true'), 100, '未满不加成');
  const roar = aug => { const s = setup({ heroes: ['tuntian', 'duanfeng'], augs: [aug, []] }); place(s.a, 600, 0); place(s.b, 740, 0); s.b.hp = s.b.maxHp = 9999;
    act(s.w, s.a, 's1', 0, 0); run(s.w, 30); return { slam: dmgOn(s.w, s.b).filter(e => e.k === 'slam').map(e => e.a), cd: s.a.cdMax.s1, left: s.a.cds.s1 }; };
  const r0 = roar([]), r1 = roar(['roarMight']);
  assert.ok(r0.slam.length === 1 && r1.slam.length === 1);
  assert.ok(near(r1.slam[0] / r0.slam[0], 1.5, 0.03), JSON.stringify([r0, r1])); assert.ok(near(r1.cd, 6, 1e-9));
  const t = setup({ heroes: ['tuntian', 'duanfeng'], augs: [['nimbleTongue'], []] }); place(t.a, 0, 0); place(t.b, 300, 0);
  act(t.w, t.a, 's2', 1, 0); run(t.w, 2); assert.ok(near(t.a.cdMax.s2, 8, 1e-9));
  const t2 = setup({ heroes: ['tuntian', 'duanfeng'], augs: [['nimbleTongue'], []] }); onTongueHit(t2.w, t2.a, t2.b, 0);
  assert.ok(near(t2.b.statuses.find(x => x.type === 'stun').dur, 0.5, 1e-6));
});

test('吞天强化：酸蚀胃液（消化 +40%、吐出眩晕 +0.4）/ 熔岩之息（灼烧 +80% 且更久）', () => {
  const dig = aug => { const s = devourScene(aug); s.w.events = []; run(s.w, 9); return dmgOn(s.w, s.b).filter(e => e.k === 'devour').reduce((x, e) => x + e.a, 0); };
  const d0 = dig([]), d1 = dig(['acidStomach']); assert.ok(d0 > 0 && near(d1 / d0, 1.4, 0.08), d0 + ' ' + d1);
  const spit = aug => { const s = devourScene(aug); run(s.w, 14); act(s.w, s.a, 's2', 1, 0); run(s.w, 20); const st = s.b.statuses.find(x => x.key === 'spitStun'); return st ? st.dur : 0; };
  assert.ok(near(spit(['acidStomach']) - spit([]), 0.4 * 0.65, 0.03), '舌袭眩晕已使递减计数 +1（×0.65）');
  const burn = aug => { const s = setup({ heroes: ['tuntian', 'duanfeng'], augs: [aug, []] }); place(s.a, 0, 0); place(s.b, 150, 0); s.a.resource = 3; s.b.hp = s.b.maxHp = 9999;
    act(s.w, s.a, 's3', 1, 0); run(s.w, 10); const st = s.b.statuses.find(x => x.key === 'burn'); return { pct: st.pct, dur: st.dur, tick: dmgOn(s.w, s.b)[0].a }; };
  const b0 = burn([]), b1 = burn(['moltenBreath']);
  assert.ok(near(b1.pct / b0.pct, 1.8, 1e-6)); assert.ok(near(b1.dur - b0.dur, 1, 1e-6)); assert.equal(b1.tick - b0.tick, 6);
});

// ---------------- 神圣射手 ----------------
const lane = (aug, D = 300, foe = 'duanfeng') => { const s = setup({ heroes: ['shengshe', foe], augs: [aug, []] }); place(s.a, -450, 0); place(s.b, -450 + D, 0, Math.PI); s.b.hp = s.b.maxHp = 9999; return s; };
test('射手强化：裂光增生 / 圣辉碎片 / 连珠箭矢', () => {
  let s = lane(['shardSplit'], 2000); place(s.b, 600, 600); act(s.w, s.a, 'basic', 1, 0); run(s.w, 30);
  assert.equal(ev(s.w, 'split')[0].n, 4);
  s = lane(['shardSplit']); s.a.passiveId = 'scatterMastery'; place(s.b, 600, 600); act(s.w, s.a, 'basic', 1, 0); run(s.w, 30); assert.equal(ev(s.w, 'split')[0].n, 5, '与散射精通叠加');
  s = lane(['shardPower'], 470); act(s.w, s.a, 'basic', 1, 0); run(s.w, 40); assert.equal(dmgOn(s.w, s.b)[0].a, 60);
  s = lane(['rapidShot'], 600); act(s.w, s.a, 'basic', 1, 0); run(s.w, 2); assert.ok(near(s.a.cdMax.basic, 0.85, 1e-9));
});
test('射手强化：圣盾加固 / 圣印扩张 / 裁决强化', () => {
  let s = lane(['aegisMaster'], 600); act(s.w, s.a, 's1'); run(s.w, 1);
  assert.equal(s.a.shields.find(x => x.src === 'aegis').amt, 320); assert.equal(s.a.aegis.dur, 5);
  run(s.w, 140); assert.ok(s.a.aegis, '4 秒时仍在'); run(s.w, 15); assert.equal(s.a.aegis, null); assert.equal(ev(s.w, 'aegisEnd').length, 1);
  s = lane(['sigilMaster'], 600); place(s.b, -450, 125); act(s.w, s.a, 's2', 1, 0); run(s.w, 25);   // 125 > 110+24 无增益则落在圈外
  assert.equal(s.w.projectiles.find(p => p.kind === 'sigil') === undefined, true);
  assert.equal(ev(s.w, 'sigil')[0].r, 135); assert.equal(ev(s.w, 'sigil')[0].n, 1);
  assert.ok(near(s.b.statuses.find(x => x.key === 'sigil_root').dur, 1.2, 1e-6));
  s = lane(['beamMaster'], 800); act(s.w, s.a, 's3', 1, 0); run(s.w, 20);
  assert.equal(dmgOn(s.w, s.b)[0].a, 300); assert.ok(near(s.b.statuses.find(x => x.type === 'holyMark').pct, 0.22, 1e-9)); assert.ok(near(s.a.cdMax.s3, 17, 1e-9));
});

// ---------------- 压测 ----------------
test('压测：随机强化组合 × 三英雄全对阵（含强化阶段）无 NaN、无卡死', () => {
  const sane = w => {
    for (const u of w.units) {
      for (const k of ['x', 'y', 'hp', 'maxHp', 'facing']) assert.ok(Number.isFinite(u[k]), k);
      assert.ok(Number.isFinite(u.flags.moveSpeed) && u.flags.moveSpeed >= 0);
      for (const sh of u.shields) assert.ok(Number.isFinite(sh.amt));
      if (u.aegis) assert.ok(u.aegis.t <= u.aegis.dur + 0.05);
    }
    for (const p of w.projectiles) assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y));
  };
  let combos = 0;
  for (const h0 of HID) for (const h1 of HID) {
    combos++;
    let rng = combos * 7919; const rnd = () => { rng = (rng * 16807) % 2147483647; return rng / 2147483647; };
    const w = createWorld({ seed: 500 + combos, players: [{ name: 'A', isAI: true }, { name: 'B', isAI: true }] });
    const ais = [createAI('hard', 0, combos * 3, { heroId: h0 }), createAI('hard', 1, combos * 5, { heroId: h1 })];
    let sawAug = false;
    for (let t = 0; t < 30 * 260 && w.match.phase !== 'matchEnd'; t++) {
      for (const ai of ais) setInput(w, ai.slot, aiThink(ai, w));
      if (w.match.phase === 'augment' && !sawAug) {
        sawAug = true;
        w.players.forEach(p => { const allowed = new Set(augmentsFor(p.heroId).map(a => a.id)); assert.ok(p.offer.every(id => allowed.has(id))); });
      }
      if (w.match.phase !== 'augment') sawAug = false;
      tick(w); sane(w);
      if (t === 30 * 3) { for (const p of w.players) { const pool = augmentsFor(p.heroId).map(a => a.id); p.augments = []; while (p.augments.length < 4) { const id = pool[Math.floor(rnd() * pool.length)]; if (!p.augments.includes(id)) p.augments.push(id); } } for (const u of w.units) { u.augments = w.players[u.playerSlot].augments.slice(); recompute(w, u); } }
      w.events = [];
    }
  }
  assert.equal(combos, 9);
});
