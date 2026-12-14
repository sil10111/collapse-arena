import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, tick, setInput, snapshot, drainEvents } from '../shared/engine/world.js';
import { startRound, setPrep } from '../shared/engine/matchFlow.js';
import { dealDamage } from '../shared/engine/skillRunner.js';
import { onTongueHit } from '../shared/engine/tuntian.js';
import { splitDistOf } from '../shared/engine/shengshe.js';
import { createAI, aiThink } from '../shared/engine/ai.js';
import { HEROES } from '../shared/config/heroes/index.js';

const SS = HEROES.shengshe, B = SS.basic, S1 = SS.skills[0], S2 = SS.skills[1], S3 = SS.skills[2];
let seq = 1;
function setup({ heroes = ['shengshe', 'duanfeng'], passives, spells = ['flash', 'flash'], seed = 1 } = {}) {
  const w = createWorld({ seed });
  w.players.forEach((p, i) => { p.heroId = heroes[i]; p.passiveId = (passives && passives[i]) || HEROES[heroes[i]].passives[0].id; p.spellId = spells[i]; p.ready = true; });
  startRound(w); w.match.phase = 'round';
  const [a, b] = w.units; drainEvents(w);
  return { w, a, b };
}
const run = (w, n = 1) => { for (let i = 0; i < n; i++) tick(w); };
const place = (u, x, y, f = 0) => { u.x = x; u.y = y; u.facing = f; };
const act = (w, u, slot, ax = 0, ay = 0) => setInput(w, u.playerSlot, { mx: 0, my: 0, ax, ay, acts: [{ slot, ax, ay, seq: seq++ }] });
const ev = (w, e) => w.events.filter(x => x.e === e);
const dmgOn = (w, u) => w.events.filter(x => x.e === 'dmg' && x.u === u.id);
const near = (a, b, eps) => Math.abs(a - b) <= eps;
const inPillar = (w, u) => w.map.pillars.some(p => Math.hypot(u.x - p.x, u.y - p.y) < p.r + u.radius - 1e-3);
/** 射手在 (-450,0) 朝 +x，对手在距离 D 处 */
function lane(o = {}, D = 300) { const s = setup(o); place(s.a, -450, 0); place(s.b, -450 + D, 0, Math.PI); return s; }

test('配置：神圣射手注册，数值与准备阶段选择', () => {
  assert.ok(HEROES.shengshe);
  assert.equal(SS.stats.maxHp, 960); assert.equal(SS.stats.moveSpeed, 315); assert.equal(SS.stats.radius, 22);
  assert.equal(B.dmg, 92); assert.equal(B.splitDist, 420); assert.equal(B.shards, 3); assert.equal(B.shardFanDeg, 18);
  const w = createWorld({ seed: 3 });
  setPrep(w, 0, { heroId: 'shengshe', passiveId: 'holyChain', ready: true });
  setPrep(w, 1, { heroId: 'tuntian', passiveId: 'gluttony', ready: true });
  run(w, 5);
  assert.equal(w.units[0].heroId, 'shengshe'); assert.equal(w.units[0].maxHp, 960);
  assert.equal(snapshot(w).u[0].h, 'shengshe');
});

test('圣光箭：主箭分裂前命中 => 92 法术伤害、不分裂；法抗减免', () => {
  const { w, a, b } = lane({}, 300);
  act(w, a, 'basic', 1, 0); run(w, 30);
  const d = dmgOn(w, b);
  assert.equal(d.length, 1); assert.equal(d[0].a, 92); assert.equal(d[0].k, 'magic');
  assert.equal(ev(w, 'split').length, 0);
  const s = lane({}, 300); s.b.resist = 0.5;
  act(s.w, s.a, 'basic', 1, 0); run(s.w, 30);
  assert.equal(dmgOn(s.w, s.b)[0].a, 46);
});

test('圣光箭：飞行 420 后分裂为 3 片（±18°），同一轮齐射单目标最多吃 1 片', () => {
  const { w, a, b } = lane({}, 470);
  act(w, a, 'basic', 1, 0);
  const ids = new Set();
  for (let i = 0; i < 40; i++) { tick(w); for (const p of w.projectiles) if (p.kind === 'shard') ids.add(p.id); for (const e of w.events) if (e.e === 'projEnd') ids.add('end' + e.id); }
  const maxShards = [...ids].filter(x => typeof x === 'number').length + 1;   // 命中目标的那片在同帧即结束
  const sp = ev(w, 'split');
  assert.equal(sp.length, 1); assert.equal(sp[0].n, 3); assert.ok(near(sp[0].x, -30, 2), 'split @420: ' + sp[0].x);
  assert.equal(maxShards, 3);
  const d = dmgOn(w, b);
  assert.equal(d.length, 1, '三片碎片重叠也只命中 1 片'); assert.equal(d[0].a, 40);
  // 两侧碎片角度
  const s = lane({}, 2000); place(s.b, 600, 600);
  act(s.w, s.a, 'basic', 1, 0);
  let angs = null;
  for (let i = 0; i < 25 && !angs; i++) { tick(s.w); const sh = s.w.projectiles.filter(p => p.kind === 'shard'); if (sh.length) angs = sh.map(p => Math.round(Math.atan2(p.dirY, p.dirX) * 180 / Math.PI)).sort((x, y) => x - y); }
  assert.deepEqual(angs, [-18, 0, 18]);
});

test('圣盾庇佑：220 护盾 + 15% 减伤；未破时攻速 +35%、射程/分裂 +90', () => {
  const { w, a, b } = lane({}, 500);
  act(w, a, 's1'); run(w, 1);
  assert.equal(a.shields.find(s => s.src === 'aegis').amt, 220);
  assert.ok(near(a.flags.damageTakenMult, 0.85, 1e-9));
  assert.equal(splitDistOf(a), 510);
  act(w, a, 'basic', 1, 0); run(w, 2);
  assert.ok(near(a.cdMax.basic, 1 / 1.35, 1e-9));
  run(w, 30);
  const d = dmgOn(w, b);
  assert.equal(d.length, 1); assert.equal(d[0].a, 92, '射程 +90：距离 500 主箭直接命中');
  assert.equal(snapshot(w).u[0].ag > 0, true);
});

test('圣盾庇佑：护盾被打破立即失去全部增益；撑满 4 秒返还 30% 冷却', () => {
  const { w, a, b } = lane({}, 600);
  act(w, a, 's1'); run(w, 1);
  dealDamage(w, b, a, 300, 'phys');          // 300*0.85=255 > 220
  assert.equal(a.aegis, null); assert.equal(ev(w, 'aegisBreak').length, 1);
  assert.ok(near(a.flags.damageTakenMult, 1, 1e-9)); assert.equal(splitDistOf(a), 420);
  assert.equal(a.hp, 960 - 35);
  assert.ok(a.cds.s1 > 12, '打破不返还');
  const s = lane({}, 600);
  act(s.w, s.a, 's1'); run(s.w, 1);
  dealDamage(s.w, s.b, s.a, 100, 'phys'); assert.ok(s.a.aegis, '未打破');
  run(s.w, 120);
  assert.equal(s.a.aegis, null); assert.equal(ev(s.w, 'aegisEnd').length, 1);
  assert.ok(near(s.a.cds.s1, 13 - 4 - 3.9, 0.06), 'refund: ' + s.a.cds.s1);
  assert.ok(near(s.a.flags.damageTakenMult, 1, 1e-9));
});

test('光翼跃迁：位移 240，起跳点圣印 0.5 秒后定身 0.8 秒；撞石柱安全停下', () => {
  const { w, a, b } = lane({}, 600);
  place(b, -450, 90);
  act(w, a, 's2', 1, 0); run(w, 12);
  assert.ok(near(a.x, -210, 3), 'x=' + a.x); assert.equal(a.cast, null);
  assert.equal(ev(w, 'leap').length, 1);
  const sg = w.projectiles.find(p => p.kind === 'sigil'); assert.ok(sg && near(sg.x, -450, 1));
  assert.equal(b.flags.rooted, false, '延迟期间未定身');
  run(w, 8);
  assert.equal(ev(w, 'sigil').length, 1); assert.equal(ev(w, 'sigil')[0].n, 1);
  assert.equal(b.flags.rooted, true);
  run(w, 25); assert.equal(b.flags.rooted, false, '0.8 秒后解除');
  const s = setup(); place(s.a, 150, 150); place(s.b, -600, 0);
  act(s.w, s.a, 's2', 1, 1); run(s.w, 15);
  assert.ok(!inPillar(s.w, s.a)); assert.equal(s.a.dash, null);
});

test('天穹裁决：0.6 秒蓄力后穿透光束 240，圣痕 4 秒：只放大射手伤害 +12%', () => {
  const { w, a, b } = lane({}, 900);
  act(w, a, 's3', 1, 0); run(w, 17);
  assert.equal(dmgOn(w, b).length, 0, '蓄力中');
  run(w, 2);
  assert.equal(ev(w, 'beam').length, 1); assert.equal(dmgOn(w, b)[0].a, 240);
  assert.ok(b.statuses.some(s => s.type === 'holyMark'));
  assert.ok(near(b.flags.damageTakenMult, 1, 1e-9), '不是通用易伤');
  place(b, -150, 0); w.events = [];
  act(w, a, 'basic', 1, 0); run(w, 20);
  assert.equal(dmgOn(w, b)[0].a, Math.round(92 * 1.12));
  run(w, 120); assert.ok(!b.statuses.some(s => s.type === 'holyMark'));
});

test('天穹裁决：蓄力中闪现改向，不打断，从新位置沿新方向发射', () => {
  const { w, a, b } = setup();
  place(a, -450, -300); place(b, -450, 420);
  act(w, a, 's3', 1, 0); run(w, 6);
  act(w, a, 'sp', 0, 1); run(w, 20);
  assert.equal(ev(w, 'interrupt').length, 0); assert.equal(ev(w, 'redirect').length, 1);
  const bm = ev(w, 'beam')[0];
  assert.ok(bm && bm.y1 > bm.y0 + 500 && near(bm.x0, bm.x1, 2), JSON.stringify(bm));
  assert.equal(dmgOn(w, b)[0].a, 240);
});

test('被动 圣痕连射：同一目标 3 次齐射 => 60 真伤 + 减速；同轮齐射只计 1 次', () => {
  const { w, a, b } = lane({ passives: ['holyChain'] }, 300);
  for (let i = 0; i < 3; i++) { act(w, a, 'basic', 1, 0); run(w, 31); }
  assert.deepEqual(ev(w, 'holyStack').map(e => e.n), [1, 2]);
  assert.equal(ev(w, 'holyBurst').length, 1);
  assert.ok(dmgOn(w, b).some(d => d.k === 'true' && d.a === 60));
  assert.equal(b.holyHits[a.id], 0);
  const s = lane({ passives: ['holyChain'] }, 470);
  act(s.w, s.a, 'basic', 1, 0); run(s.w, 40);
  assert.deepEqual(ev(s.w, 'holyStack').map(e => e.n), [1]);
  assert.equal(snapshot(s.w).u[1].hm, 1);
});

test('被动 散射精通：4 片碎片、分裂距离 -60', () => {
  const { w, a, b } = lane({ passives: ['scatterMastery'] }, 2000); place(b, 600, 600);
  act(w, a, 'basic', 1, 0); run(w, 30);
  const sp = ev(w, 'split')[0];
  assert.equal(sp.n, 4); assert.ok(near(sp.x, -450 + 360, 2));
});

test('断风 御风架势格挡圣光箭并触发反斩（主箭被格挡不分裂）', () => {
  const { w, a, b } = lane({}, 190);
  act(w, b, 's2'); act(w, a, 'basic', 1, 0); run(w, 20);
  assert.equal(ev(w, 'parry').length, 1);
  assert.equal(ev(w, 'counter').length, 1);
  assert.equal(ev(w, 'split').length, 0);
  assert.ok(dmgOn(w, a).length >= 1, '反斩命中射手');
});

test('被吞天之兽吞噬：射手的圣盾先吸收消化伤害', () => {
  const { w, a, b } = setup({ heroes: ['tuntian', 'shengshe'] });
  place(a, 0, 0); place(b, 200, 0); a.resource = 3;
  act(w, b, 's1'); run(w, 1);
  onTongueHit(w, a, b, 300);
  for (let i = 0; i < 60 && !a.devouredTargetId; i++) tick(w);
  assert.equal(a.devouredTargetId, b.id);
  const hp0 = b.hp; w.events = [];
  run(w, 8);
  const dv = w.events.filter(e => e.e === 'dmg' && e.u === b.id && e.k === 'devour');
  assert.ok(dv.length >= 1 && dv.every(d => d.ab > 0), JSON.stringify(dv));
  assert.equal(b.hp, hp0, '护盾未破前不掉血');
  assert.ok(b.shields.find(s => s.src === 'aegis').amt < 220);
});

function sane(w) {
  for (const u of w.units) {
    for (const k of ['x', 'y', 'hp', 'facing']) assert.ok(Number.isFinite(u[k]), k + ' NaN');
    assert.ok(Number.isFinite(u.flags.moveSpeed));
    if (!u.dead && !u.devouredById && !u.spitFlight) assert.ok(Math.hypot(u.x, u.y) <= w.map.radius - u.radius + 1, 'out of arena');
    for (const s of u.shields) assert.ok(Number.isFinite(s.amt));
  }
  for (const p of w.projectiles) assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y));
}

test('AI 可以使用神圣射手（普攻分裂、开盾、跃迁、光束），也能对抗它', () => {
  for (const foe of ['duanfeng', 'tuntian']) {
    const w = createWorld({ seed: 9, players: [{ name: 'A', isAI: true }, { name: 'B', isAI: true }] });
    const ais = [createAI('hard', 0, 31, { heroId: 'shengshe' }), createAI('hard', 1, 32, { heroId: foe })];
    const kinds = new Set();
    for (let t = 0; t < 30 * 50; t++) {
      for (const ai of ais) setInput(w, ai.slot, aiThink(ai, w));
      tick(w); sane(w);
      for (const e of w.events) if (['arrow', 'split', 'aegis', 'leap', 'beam'].includes(e.e)) kinds.add(e.e);
      w.events = [];
    }
    assert.equal(w.players[0].heroId, 'shengshe');
    for (const k of ['arrow', 'aegis', 'leap', 'beam']) assert.ok(kinds.has(k), foe + ': ' + [...kinds].join());
  }
});

test('压测：三英雄全组合（AI + 随机输入）无 NaN、无卡死状态', () => {
  const H = ['duanfeng', 'tuntian', 'shengshe'];
  let combos = 0;
  for (const h0 of H) for (const h1 of H) {
    combos++;
    const w = createWorld({ seed: 100 + combos, players: [{ name: 'A', isAI: true }, { name: 'B', isAI: true }] });
    const ais = [createAI('normal', 0, combos * 7, { heroId: h0 }), createAI('hard', 1, combos * 13, { heroId: h1 })];
    let rng = combos * 9973;
    const rnd = () => { rng = (rng * 16807) % 2147483647; return rng / 2147483647; };
    const castAge = new Map();
    for (let t = 0; t < 30 * 45; t++) {
      for (const ai of ais) {
        const inp = aiThink(ai, w);
        if (rnd() < 0.08) inp.acts.push({ slot: ['basic', 's1', 's2', 's3', 'sp'][Math.floor(rnd() * 5)], ax: rnd() * 2 - 1, ay: rnd() * 2 - 1, seq: 900000 + t * 3 + ai.slot });
        setInput(w, ai.slot, inp);
      }
      tick(w); sane(w);
      for (const u of w.units) {
        const k = u.id + ':' + (u.cast ? u.cast.kind + u.cast.slot : '');
        if (u.cast) { castAge.set(k, (castAge.get(k) || 0) + 1); assert.ok(castAge.get(k) < 30 * 4, 'cast stuck ' + k); }
        else for (const key of [...castAge.keys()]) if (key.startsWith(u.id + ':')) castAge.delete(key);
        if (u.aegis) assert.ok(u.aegis.t <= S1.dur + 0.05, 'aegis stuck');
        if (u.dash) assert.ok(u.dash.remaining >= -1 && u.dash.remaining <= 400);
      }
      w.events = [];
    }
  }
  assert.equal(combos, 9);
});
