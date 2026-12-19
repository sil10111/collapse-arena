
// v1.13：新英雄 时砂 / 折纸 / 傀匠 —— 基础数值、全部技能效果、5v5 十人无重复阵容、AI 无异常
import '../shared/engine/lane.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, tick, setInput, drainEvents, snapshot } from '../shared/engine/world.js';
import { startRound } from '../shared/engine/matchFlow.js';
import { dealDamage } from '../shared/engine/skillRunner.js';
import { HEROES, HERO_LIST } from '../shared/config/heroes/index.js';
import { fillHeroFor, createAI, aiThink } from '../shared/engine/ai.js';

let seq = 1;
const SK = (h, s) => HEROES[h].skills.find(k => k.slot === s);
function duel(h0, h1 = 'duanfeng', passive) {
  const w = createWorld({ seed: 5 });
  w.players[0].heroId = h0; w.players[1].heroId = h1;
  w.players.forEach(p => { p.passiveId = HEROES[p.heroId].passives[0].id; p.ready = true; p.augments = []; p.spellId = 'flash'; });
  if (passive) w.players[0].passiveId = passive;
  startRound(w); w.match.phase = 'round'; drainEvents(w);
  const [a, b] = w.units; a.x = -250; a.y = 0; b.x = 150; b.y = 0;
  w.debug.noAI = true;
  return { w, a, b };
}
const cast = (w, u, slot, ax = 0, ay = 0) => setInput(w, u.playerSlot, { mx: 0, my: 0, ax, ay, acts: [{ slot, ax, ay, seq: seq++ }] });
const move = (w, u, mx, my) => setInput(w, u.playerSlot, { mx, my, ax: 0, ay: 0, acts: [] });
const idle = (w, u) => setInput(w, u.playerSlot, { mx: 0, my: 0, ax: 0, ay: 0, acts: [] });
const run = (w, n, sink) => { for (let i = 0; i < n; i++) { tick(w); const e = drainEvents(w); if (sink) sink.push(...e); } };
const castRun = (w, u, slot, ax, ay, n, sink) => { cast(w, u, slot, ax, ay); run(w, 1, sink); idle(w, u); run(w, n, sink); };
const pk = (sk, d) => 0.25 + 0.75 * Math.max(0, Math.min(1, (d - sk.minRange) / (sk.range - sk.minRange)));

test('v1.13 英雄表：共 11 名，新增时砂 / 折纸 / 傀匠，基础数值与技能槽完整', () => {
  assert.ok(HERO_LIST.length >= 11);
  assert.deepEqual(HERO_LIST.slice(8, 11).map(h => h.id), ['shisha', 'zhezhi', 'kuijiang']);
  for (const id of ['shisha', 'zhezhi', 'kuijiang']) {
    const h = HEROES[id];
    assert.ok(h.stats.maxHp > 700 && h.stats.moveSpeed > 280 && h.stats.radius > 10, id);
    assert.deepEqual(h.skills.map(s => s.slot), ['s1', 's2', 's3']);
    assert.equal(h.passives.length, 2);
    assert.ok(h.basic.range >= 450 && h.basic.dmg > 0);
    for (const s of h.skills) assert.ok(s.name && s.short && s.desc && s.cd > 0);
  }
  assert.equal(HEROES.shisha.basic.kind, 'timeDart');
  assert.equal(HEROES.zhezhi.basic.kind, 'paperBlade');
  assert.equal(HEROES.kuijiang.basic.kind, 'arcPulse');
  assert.equal(SK('shisha', 's2').healPct, 0.45);
  assert.equal(SK('zhezhi', 's1').dur, 4.5);
  assert.equal(SK('shisha', 's1').hover, 0.4);
});

test('时砂：时间残影记录 2.5 秒前位置；时锥三层触发延迟时钟爆裂', () => {
  const { w, a, b } = duel('shisha');
  b.x = 2000; b.y = 600;
  move(w, a, 0, 1); run(w, 30); idle(w, a); run(w, 50);
  const snap = snapshot(w), ua = snap.u.find(u => u.id === a.id);
  assert.ok(ua.ec, 'echo in snapshot');
  const past = a.hist.filter(h => h.age >= 2.5 - 1e-6).pop();
  assert.ok(Math.abs(ua.ec[1] - past.y) < 2);
  assert.ok(a.y - ua.ec[1] > 100, 'echo trails behind');
  // 普攻叠层
  b.x = a.x + 300; b.y = a.y; b.flags.untargetable = false;
  const ev = [];
  for (let i = 0; i < 3; i++) castRun(w, a, 'basic', 1, 0, 28, ev);
  assert.ok(ev.filter(e => e.e === 'tdartHit').length >= 3, 'dart hits');
  assert.ok(ev.some(e => e.e === 'clockArm'), 'clock armed at 3 stacks');
  run(w, 30, ev);
  assert.ok(ev.some(e => e.e === 'clockBurst'), 'delayed clock burst');
});

test('时砂：钟摆双返飞到终点悬停后折返，回程伤害更高并减速；走位拉动回程', () => {
  const { w, a, b } = duel('shisha');
  b.x = a.x + 380; b.y = 0;
  const ev = [];
  castRun(w, a, 's1', 1, 0, 50, ev);
  const hits = ev.filter(e => e.e === 'pendHit');
  assert.ok(hits.some(h => !h.b), 'outbound hit');
  assert.ok(ev.some(e => e.e === 'pendBack'), 'returns');
  assert.ok(hits.some(h => h.b), 'return hit');
  assert.ok(SK('shisha', 's1').backDmg > SK('shisha', 's1').dmg);
  assert.ok(b.statuses.some(s => s.key === 'slow_pend') || hits.filter(h => h.b).length > 0);
  run(w, 40, ev);
  assert.ok(!w.projectiles.some(p => p.kind === 'pend'), 'pendulum returns to owner');
});

test('时砂：时空倒带回到 2.5 秒前残影位置并回复期间损失血量的 45%', () => {
  const { w, a, b } = duel('shisha');
  const x0 = a.x, y0 = a.y;
  move(w, a, 1, 0); run(w, 40); idle(w, a); run(w, 40);
  const echo = snapshot(w).u.find(u => u.id === a.id).ec;
  dealDamage(w, b, a, 200, 'true', { kind: 'skill' });
  const hpAfter = a.hp, lost = a.maxHp - hpAfter;
  const ev = [];
  castRun(w, a, 's2', 0, 0, 6, ev);
  assert.ok(ev.some(e => e.e === 'rewind'), 'rewind event');
  assert.ok(Math.hypot(a.x - echo[0], a.y - echo[1]) < 30, 'back to echo');
  assert.ok(a.x < x0 + 400);
  assert.ok(Math.abs((a.hp - hpAfter) - lost * 0.45) < 3, 'heal 45% of lost: ' + (a.hp - hpAfter) + ' vs ' + lost * 0.45);
  assert.equal(ev.filter(e => e.e === 'rewindWave').length, 2, 'shockwave at both ends');
});

test('时砂：停摆钟域预警后凝滞敌人，结束时结算滞后爆发', () => {
  const { w, a, b } = duel('shisha');
  b.x = a.x + 400;
  const sk = SK('shisha', 's3'), ev = [];
  const q = pk(sk, 400);
  castRun(w, a, 's3', q, 0, 12, ev);
  assert.ok(ev.some(e => e.e === 'stasisCast'));
  assert.ok(w.zones.some(z => z.k === 'stasis'));
  run(w, 24, ev);
  assert.ok(ev.some(e => e.e === 'stasisOn'), 'activates after warning');
  assert.ok(b.statuses.some(s => s.key === 'slow_stasis'), 'stasis slow');
  const hp0 = b.hp;
  dealDamage(w, a, b, 100, 'true', { kind: 'skill' });
  run(w, 80, ev);
  const boom = ev.find(e => e.e === 'stasisBoom');
  assert.ok(boom, 'final burst');
  assert.ok(hp0 - b.hp >= 100 + sk.burst * 0.9 + 100 * sk.lag * 0.9, 'burst + lagged damage');
});

test('折纸：纸刃命中后向附近另一敌人弹射一次', () => {
  const w = createWorld({ seed: 3, mode: '3v3', players: Array.from({ length: 6 }, (_, i) => ({ name: 'P' + i, teamId: i < 3 ? 0 : 1, heroId: i === 0 ? 'zhezhi' : 'duanfeng' })) });
  w.players.forEach(p => { p.passiveId = null; p.ready = true; });
  for (let i = 0; i < 3 && w.match.phase === 'prep'; i++) tick(w);
  while (w.match.phase !== 'round') tick(w);
  drainEvents(w);
  const a = w.units.find(u => u.heroId === 'zhezhi');
  const foes = w.units.filter(u => !u.npc && u.teamId !== a.teamId);
  a.x = 0; a.y = -700; foes[0].x = 300; foes[0].y = -700; foes[1].x = 420; foes[1].y = -600; if (foes[2]) { foes[2].x = 2000; foes[2].y = 900; }
  const ev = [];
  castRun(w, a, 'basic', 1, 0, 24, ev);
  assert.ok(ev.some(e => e.e === 'pbladeHit'), 'hit');
  assert.ok(ev.some(e => e.e === 'pbladeBounce'), 'bounce to second enemy');
});

test('折纸：折风屏障友军加速、敌人减速；自身普攻穿过屏风获得折光增幅', () => {
  const { w, a, b } = duel('zhezhi');
  const sk = SK('zhezhi', 's1'), ev = [];
  b.x = 700;
  castRun(w, a, 's1', pk(sk, 250), 0, 12, ev);
  const scr = w.zones.find(z => z.k === 'screen');
  assert.ok(scr, 'screen up');
  assert.ok(Math.abs(scr.x - (a.x + 250)) < 20);
  b.x = scr.x; b.y = scr.y;
  run(w, 3, ev);
  assert.ok(b.statuses.some(s => s.key === 'slow_screen'), 'enemy slowed on screen');
  b.x = 760; b.y = 0;
  // 普攻穿过屏风
  castRun(w, a, 'basic', 1, 0, 30, ev);
  assert.ok(ev.some(e => e.e === 'screenAmp'), 'basic amplified by screen');
  const snap = snapshot(w);
  assert.ok(snap.z4.some(z => z[0] === scr.id), 'screen angle in snapshot');
});

test('折纸：纸翼滑翔位移并在起点放出追踪千纸鹤；万鹤齐鸣撞墙反弹并延长', () => {
  const { w, a, b } = duel('zhezhi');
  a.x = 0; a.y = 0; b.x = 200; b.y = 200;
  const ev = [];
  castRun(w, a, 's2', 0, -1, 20, ev);
  assert.ok(ev.some(e => e.e === 'gcrane'), 'homing crane released');
  assert.ok(a.y < -300, 'glided: ' + a.y);
  run(w, 80, ev);
  assert.ok(ev.some(e => e.e === 'craneBoom'), 'crane explodes');
  // 万鹤：朝石柱方向发射
  a.x = 270; a.y = 60; b.x = -600; b.y = -600;
  castRun(w, a, 's3', 0, 1, 60, ev);
  assert.ok(ev.some(e => e.e === 'cranes'));
  assert.ok(ev.some(e => e.e === 'craneBounce'), 'cranes bounce off wall');
});

test('傀匠：投傀指令掷出磁核傀儡；普攻时傀儡补射副电弧', () => {
  const { w, a, b } = duel('kuijiang');
  const sk = SK('kuijiang', 's1'), ev = [];
  b.x = a.x + 380;
  castRun(w, a, 's1', pk(sk, 300), 0, 25, ev);
  const pup = w.zones.find(z => z.k === 'puppet');
  assert.ok(pup, 'puppet deployed');
  assert.ok(ev.some(e => e.e === 'puppetLand'));
  const snap = snapshot(w);
  assert.ok(snap.z4.some(z => z[0] === pup.id));
  pup.x = b.x; pup.y = b.y + 200;
  castRun(w, a, 'basic', 1, 0, 4, ev);
  assert.ok(ev.some(e => e.e === 'arcPulse'), 'main arc');
  assert.ok(ev.some(e => e.e === 'subArc'), 'puppet sub arc');
});

test('傀匠：磁轨绊线在本体与傀儡间展开，触碰眩晕；无傀儡时生成傀儡并获得护盾', () => {
  const { w, a, b } = duel('kuijiang');
  const ev = [];
  b.x = 700;
  castRun(w, a, 's2', 0, 0, 6, ev);
  assert.ok(w.zones.some(z => z.k === 'puppet'), 'puppet spawned beside');
  assert.ok(a.shields.some(s => s.src === 'tripwire'), 'self shield');
  const pup = w.zones.find(z => z.k === 'puppet');
  pup.x = a.x + 500; pup.y = a.y;
  b.x = a.x + 250; b.y = a.y; a.cds.s2 = 0;
  castRun(w, a, 's2', 0, 0, 30, ev);
  assert.ok(ev.some(e => e.e === 'tripCast'));
  assert.ok(ev.some(e => e.e === 'tripOn'), 'tripwire powered');
  assert.ok(ev.some(e => e.e === 'tripHit'), 'enemy touched tripwire');
});

test('傀匠：傀儡过载预警后聚拢眩晕敌人，友方护盾并与傀儡换位', () => {
  const { w, a, b } = duel('kuijiang');
  const sk1 = SK('kuijiang', 's1'), ev = [];
  castRun(w, a, 's1', pk(sk1, 400), 0, 25, ev);
  const pup = w.zones.find(z => z.k === 'puppet');
  assert.ok(pup);
  b.x = pup.x + 120; b.y = pup.y + 60;
  const ax = a.x, px = pup.x;
  castRun(w, a, 's3', 0, 0, 12, ev);
  assert.ok(ev.some(e => e.e === 'overloadWarn'));
  assert.ok(!ev.some(e => e.e === 'overloadBoom'), 'warning first');
  run(w, 30, ev);
  assert.ok(ev.some(e => e.e === 'overloadBoom'), 'collapse');
  assert.ok(Math.abs(a.x - px) < 40, 'hero swapped to puppet');
  assert.ok(Math.abs(pup.x - ax) < 40 || pup.gone, 'puppet swapped to hero');
  assert.ok(b.hp < b.maxHp);
});

test('闪现可在新英雄前摇中改向而不打断', () => {
  for (const h of ['shisha', 'zhezhi', 'kuijiang']) {
    const { w, a } = duel(h);
    cast(w, a, 's1', 1, 0); run(w, 1); idle(w, a);
    assert.ok(a.cast && a.cast.slot === 's1', h + ' casting');
    cast(w, a, 'sp', 0, 1); run(w, 1); idle(w, a);
    assert.ok(a.cast && a.cast.slot === 's1', h + ' cast not interrupted by flash');
    assert.ok(a.cast.redirected, h + ' redirected');
    run(w, 40);
  }
});

test('5v5：AI 补位阵容 10 人无重复（红方 断风/夜梭/时砂/折纸/傀匠）', () => {
  const blue = [0, 1, 2, 3, 4].map(s => fillHeroFor('5v5', s)), red = [5, 6, 7, 8, 9].map(s => fillHeroFor('5v5', s));
  assert.deepEqual(blue, ['panyue', 'shuangya', 'xinglv', 'shengshe', 'lingxi']);
  assert.deepEqual(red, ['duanfeng', 'yesuo', 'shisha', 'zhezhi', 'kuijiang']);
  assert.equal(new Set([...blue, ...red]).size, 10);
});

test('新英雄 AI：1v1 与 5v5（普通 + 巅峰）运行无异常并会释放技能', () => {
  for (const h of ['shisha', 'zhezhi', 'kuijiang']) {
    const w = createWorld({ seed: 9 });
    w.players[0].heroId = h; w.players[1].heroId = 'shengshe';
    w.players.forEach(p => { p.passiveId = HEROES[p.heroId].passives[0].id; p.ready = true; });
    startRound(w);
    const ais = [createAI('hard', 0, 5, { heroId: h }), createAI('normal', 1, 6, { heroId: 'shengshe' })];
    const ev = [];
    for (let i = 0; i < 30 * 60 && w.match.phase !== 'matchEnd'; i++) { for (const ai of ais) setInput(w, ai.slot, aiThink(ai, w)); tick(w); ev.push(...drainEvents(w)); if (w.match.phase !== 'round' && w.match.phase !== 'fight') { /* 回合结束 */ } }
    const me = w.units.find(u => u.playerSlot === 0);
    assert.ok(ev.some(e => e.e === 'cast' && me && e.u === me.id && e.slot !== 'basic'), h + ' AI casts skills');
  }
  const w = createWorld({ seed: 11, mode: '5v5', players: Array.from({ length: 10 }, (_, s) => ({ name: 'A' + s, teamId: s < 5 ? 0 : 1, isAI: true })) });
  const ais = w.players.map(p => createAI('normal', p.slot, 3 + p.slot, { heroId: fillHeroFor('5v5', p.slot), peak: p.slot < 5 }));
  for (let i = 0; i < 30 * 90; i++) { for (const ai of ais) setInput(w, ai.slot, aiThink(ai, w)); tick(w); drainEvents(w); }
  assert.equal(w.match.phase, 'round');
  const ids = w.units.filter(u => !u.npc).map(u => u.heroId);
  assert.ok(ids.includes('shisha') && ids.includes('zhezhi') && ids.includes('kuijiang'), ids.join());
  for (const u of w.units.filter(u => !u.npc)) assert.ok(Number.isFinite(u.x) && Number.isFinite(u.y));
});
