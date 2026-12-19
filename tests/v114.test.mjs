// v1.14：新英雄 律动 / 墨蛛 / 两仪 —— 节拍卡点与舞池、锚丝二段荡索 + 三点成网 + 收网、双形态切换 + 异色湮灭、闪现改向、14 英雄注册与 AI
import '../shared/engine/lane.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, tick, setInput, drainEvents, snapshot } from '../shared/engine/world.js';
import { startRound } from '../shared/engine/matchFlow.js';
import { HEROES, HERO_LIST } from '../shared/config/heroes/index.js';
import { createAI, aiThink } from '../shared/engine/ai.js';
import { webTriOf } from '../shared/engine/heroes5.js';

let seq = 1;
const SK = (h, s) => HEROES[h].skills.find(k => k.slot === s);
function duel(h0, h1 = 'duanfeng', passive) {
  const w = createWorld({ seed: 7 });
  w.players[0].heroId = h0; w.players[1].heroId = h1;
  w.players.forEach(p => { p.passiveId = HEROES[p.heroId].passives[0].id; p.ready = true; p.augments = []; p.spellId = 'flash'; });
  if (passive) w.players[0].passiveId = passive;
  startRound(w); w.match.phase = 'round'; drainEvents(w);
  const [a, b] = w.units; a.x = -180; a.y = 0; b.x = 40; b.y = 0;
  w.debug.noAI = true;
  return { w, a, b };
}
const cast = (w, u, slot, ax = 0, ay = 0) => setInput(w, u.playerSlot, { mx: 0, my: 0, ax, ay, acts: [{ slot, ax, ay, seq: seq++ }] });
const idle = (w, u) => setInput(w, u.playerSlot, { mx: 0, my: 0, ax: 0, ay: 0, acts: [] });
const run = (w, n, sink) => { for (let i = 0; i < n; i++) { tick(w); const e = drainEvents(w); if (sink) sink.push(...e); } };
const castRun = (w, u, slot, ax, ay, n, sink) => { cast(w, u, slot, ax, ay); run(w, 1, sink); idle(w, u); run(w, n, sink); };
const pk = (sk, d) => 0.25 + 0.75 * Math.max(0, Math.min(1, (d - (sk.minRange || 0)) / (sk.range - (sk.minRange || 0))));

test('v1.14 英雄表：共 14 名，新增律动 / 墨蛛 / 两仪，数值与技能槽完整', () => {
  assert.equal(HERO_LIST.length, 14);
  assert.deepEqual(HERO_LIST.slice(11).map(h => h.id), ['lvdong', 'mozhu', 'liangyi']);
  for (const id of ['lvdong', 'mozhu', 'liangyi']) {
    const h = HEROES[id];
    assert.ok(h.stats.maxHp >= 900 && h.stats.moveSpeed >= 320 && h.stats.radius >= 18, id);
    assert.deepEqual(h.skills.map(s => s.slot), ['s1', 's2', 's3']);
    assert.equal(h.passives.length, 2);
    assert.ok(h.basic.dmg > 0 && h.trait.name);
  }
  assert.equal(HEROES.lvdong.trait.period, 0.75);
  assert.equal(HEROES.lvdong.trait.monsterDmg, 0.25);
  assert.equal(SK('liangyi', 's3').cd, 2.0);
});

test('律动：节拍判定窗内触发 Perfect 叠连拍，S1 冷却减半并获护盾；S2 切轨震退；S3 舞池放宽判定并释放扩张声波', () => {
  const { w, a, b } = duel('lvdong');
  a.beatPh = 0.02; // 处于 Perfect 判定窗内
  const ev = [];
  castRun(w, a, 's1', 1, 0, 20, ev);
  assert.ok(ev.some(e => e.e === 'beatPerfect'), 'perfect triggered');
  assert.ok(a.beatStreak >= 1, 'streak increased');
  assert.ok(a.cds.s1 < SK('lvdong', 's1').cd * 0.6, 'S1 CD halved on perfect: ' + a.cds.s1);
  assert.ok(a.shields.some(s => s.src === 'bassSlide'), 'perfect S1 shield');
  assert.ok(ev.some(e => e.e === 'bassWave'), 'S1 fan bass wave');

  // 非卡拍也能正常释放基础版 S2 切轨
  a.beatPh = 0.5;
  b.x = a.x + 120; b.y = a.y;
  const tr0 = a.track || 0;
  castRun(w, a, 's2', 0, 0, 12, ev);
  assert.notEqual(a.track, tr0, 'track switched');
  assert.ok(ev.some(e => e.e === 'trackSwitch'), 'trackSwitch event');

  // S3 全频安可舞池：舞池内卡拍释放扩张声波
  a.beatPh = 0.01;
  b.x = a.x + 200; b.y = a.y;
  castRun(w, a, 's3', 0, 0, 10, ev);
  assert.ok(w.zones.some(z => z.k === 'encore'), 'encore zone active');
  const snap = snapshot(w).u.find(u => u.id === a.id);
  assert.equal(snap.bw, 1, 'inside encore dance floor');
  a.beatPh = 0.2; // 0.2 * 0.55 = 0.11 <= 0.30（舞池宽判内）
  const hpBefore = b.hp;
  castRun(w, a, 'basic', 1, 0, 12, ev);
  assert.ok(ev.some(e => e.e === 'encorePulse'), 'dance floor pulse on perfect');
  assert.ok(b.hp < hpBefore, 'encore pulse damaged enemy');
});

test('墨蛛：S1 锚丝钉点 + 4 秒内二段荡索穿墙束缚；S2 三节点自动成网减速反隐；S3 预警收网强拉眩晕并消耗节点', () => {
  const { w, a, b } = duel('mozhu');
  a.x = -300; a.y = 0; b.x = 0; b.y = 0;
  const ev = [];
  castRun(w, a, 's1', 1, 0, 18, ev);
  assert.ok(ev.some(e => e.e === 'webPin'), 'anchor pinned');
  assert.ok(a.webAnchor, 'anchor active');
  assert.ok(snapshot(w).u.find(u => u.id === a.id).wa, 'anchor in snapshot');

  // 二段荡索滑行至锚点并束缚路径敌人
  castRun(w, a, 's1', 1, 0, 22, ev);
  assert.ok(ev.some(e => e.e === 'webSwing'), 'recast swing');
  assert.ok(a.x > 100, 'swung forward: ' + a.x);
  assert.ok(b.hp < b.maxHp, 'swing hit enemy on path');

  // S2 投放 3 个节点自动织成三角蛛网
  a.x = 0; a.y = 0; b.x = 0; b.y = 20;
  const s2 = SK('mozhu', 's2');
  const pts = [[-180, -140], [180, -140], [0, 200]];
  for (const [px, py] of pts) {
    a.cds.s2 = 0;
    const d = Math.hypot(px - a.x, py - a.y), q = pk(s2, d);
    castRun(w, a, 's2', (px - a.x) / d * q, (py - a.y) / d * q, 8, ev);
  }
  assert.ok(webTriOf(w, a.id), '3 nodes form triangle web');
  run(w, 4, ev);
  assert.ok(b.statuses.some(s => s.key === 'slow_web'), 'enemy slowed inside triangle web');

  // 普攻命中网内敌人触发撕裂
  castRun(w, a, 'basic', 0, 1, 10, ev);
  assert.ok(ev.some(e => e.e === 'webRend'), 'basic rend on webbed enemy');

  // S3 收网绞杀：预警后拉向中心、眩晕并消耗节点
  b.x = 120; b.y = -40;
  castRun(w, a, 's3', 0, 0, 25, ev);
  assert.ok(ev.some(e => e.e === 'webWarn'), 'constrict warning');
  assert.ok(ev.some(e => e.e === 'webSnap'), 'constrict snap');
  assert.equal(webTriOf(w, a.id), null, 'nodes consumed after snap');
  assert.ok(b.statuses.some(s => s.type === 'stun' || s.type === 'pull') || b.hp < b.maxHp * 0.7);
});

test('两仪：S3 两秒切换阴阳形态，阴阳异色印记引爆「两仪湮灭」真伤 + 回血 + 返还 Q/E 冷却', () => {
  const { w, a, b } = duel('liangyi');
  a.x = -120; a.y = 0; b.x = 20; b.y = 0;
  const ev = [];
  assert.equal(a.form || 0, 0, 'starts in Yang form');
  // 阳形态普攻挂阳印
  castRun(w, a, 'basic', 1, 0, 10, ev);
  assert.ok(b.statuses.some(s => s.key === 'yangMark'), 'yangMark applied');
  assert.equal(snapshot(w).u.find(u => u.id === b.id).tm5, 1, 'yangMark in snapshot');

  // 先让 S1/S2 进入冷却并扣部分血量
  a.hp = a.maxHp * 0.6;
  a.cds.s1 = 5; a.cds.s2 = 6;
  const hp0 = a.hp;

  // S3 切为阴形态（2 秒 CD），震荡波以新形态命中带阳印敌人 → 立即触发两仪湮灭！
  castRun(w, a, 's3', 0, 0, 8, ev);
  assert.equal(a.form, 1, 'switched to Yin form');
  assert.ok(a.cds.s3 <= 2.0, 'S3 CD is 2s');
  assert.equal(snapshot(w).u.find(u => u.id === a.id).fm, 1, 'Yin form in snapshot');
  assert.ok(ev.some(e => e.e === 'taijiBurst'), 'annihilation triggered');
  assert.ok(a.hp > hp0 + 50, 'healed on annihilation');
  assert.ok(a.cds.s1 < 4.0 && a.cds.s2 < 5.0, 'Q/E cooldown refunded');

  // 阴形态 S1 寒月双刃 + S2 虚影侧闪留下减速月痕
  a.cds.s1 = 0; a.cds.s2 = 0;
  castRun(w, a, 's1', 1, 0, 18, ev);
  assert.ok(ev.some(e => e.e === 'yinBlades'), 'Yin S1 dual crescent blades');
  castRun(w, a, 's2', 1, 0, 16, ev);
  assert.ok(ev.some(e => e.e === 'yinDash'), 'Yin S2 dash');
  assert.ok(w.zones.some(z => z.k === 'yinTrail'), 'Yin S2 slowing trail');
});

test('三名新英雄闪现改向不打断前摇', () => {
  for (const h of ['lvdong', 'mozhu', 'liangyi']) {
    const { w, a } = duel(h);
    cast(w, a, 's1', 1, 0); run(w, 1); idle(w, a);
    assert.ok(a.cast && a.cast.slot === 's1', h + ' casting s1');
    cast(w, a, 'sp', 0, 1); run(w, 1); idle(w, a);
    assert.ok(a.cast && a.cast.slot === 's1', h + ' not interrupted by flash');
    assert.ok(a.cast.redirected, h + ' redirected');
    run(w, 30);
  }
});

test('新英雄 AI：1v1 与 5v5（普通 + 巅峰）运行无异常并正常释放技能', () => {
  for (const h of ['lvdong', 'mozhu', 'liangyi']) {
    const w = createWorld({ seed: 13 });
    w.players[0].heroId = h; w.players[1].heroId = 'duanfeng';
    w.players.forEach(p => { p.passiveId = HEROES[p.heroId].passives[0].id; p.ready = true; });
    startRound(w);
    const ais = [createAI('hard', 0, 5, { heroId: h }), createAI('normal', 1, 6, { heroId: 'duanfeng' })];
    const ev = [];
    for (let i = 0; i < 30 * 50 && w.match.phase !== 'matchEnd'; i++) {
      for (const ai of ais) setInput(w, ai.slot, aiThink(ai, w));
      tick(w); ev.push(...drainEvents(w));
    }
    const me = w.units.find(u => u.playerSlot === 0);
    assert.ok(ev.some(e => e.e === 'cast' && me && e.u === me.id && e.slot !== 'basic'), h + ' AI casts skills');
    assert.ok(Number.isFinite(me.x) && Number.isFinite(me.y), h + ' finite coords');
  }
  // 5v5 含三名新英雄的 10 人无重复局
  const heroes = ['liangyi', 'lvdong', 'shisha', 'zhezhi', 'kuijiang', 'panyue', 'mozhu', 'xinglv', 'shengshe', 'lingxi'];
  assert.equal(new Set(heroes).size, 10);
  const w = createWorld({ seed: 17, mode: '5v5', players: heroes.map((h, s) => ({ name: 'A' + s, teamId: s < 5 ? 0 : 1, isAI: true, heroId: h })) });
  const ais = w.players.map(p => createAI('normal', p.slot, 3 + p.slot, { heroId: p.heroId, peak: p.slot < 5 }));
  for (let i = 0; i < 30 * 60; i++) { for (const ai of ais) setInput(w, ai.slot, aiThink(ai, w)); tick(w); drainEvents(w); }
  assert.equal(w.match.phase, 'round');
  for (const u of w.units.filter(u => !u.npc)) assert.ok(Number.isFinite(u.x) && Number.isFinite(u.y));
});
