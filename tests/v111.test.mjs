// v1.11：大地图野区（红/蓝 BUFF、河蟹）、新英雄霜牙/星律/灵汐、巅峰 AI（阵容/控龙/控链）
import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, tick, setInput, drainEvents } from '../shared/engine/world.js';
import { startRound } from '../shared/engine/matchFlow.js';
import { heroUnitOf } from '../shared/engine/lane.js';
import { dealDamage } from '../shared/engine/skillRunner.js';
import { CAMPS } from '../shared/engine/jungle.js';
import { JUNGLE } from '../shared/config/jungle.js';
import { HEROES } from '../shared/config/heroes/index.js';
import { AI_PEAK } from '../shared/config/aiPeak.js';
import { peakLineup, brain, ccLeft } from '../shared/engine/ai.js';

let seq = 1;
const SK = (h, s) => HEROES[h].skills.find(k => k.slot === s);
const cast = (w, u, slot, ax = 0, ay = 0) => setInput(w, u.playerSlot, { mx: 0, my: 0, ax, ay, acts: [{ slot, ax, ay, seq: seq++ }] });
const idle = (w, u) => setInput(w, u.playerSlot, { mx: 0, my: 0, ax: 0, ay: 0, acts: [] });
const run = (w, n, sink) => { for (let i = 0; i < n; i++) { tick(w); const e = drainEvents(w); if (sink) sink.push(...e); } };
// 点选技能：方向 × 摇杆幅度（幅度映射到 minRange..range）
const aimAt = (sk, u, x, y) => { const d = Math.hypot(x - u.x, y - u.y), m = 0.25 + 0.75 * Math.max(0, Math.min(1, (d - sk.minRange) / (sk.range - sk.minRange))); return [(x - u.x) / d * m, (y - u.y) / d * m]; };
const inPillar = (w, u) => w.map.pillars.some(p => Math.hypot(u.x - p.x, u.y - p.y) < p.r + u.radius - 1);

function lane(heroes = ['shuangya', 'panyue', 'xinglv'], seed = 3) {
  const w = createWorld({ seed, mode: '3v3', players: Array.from({ length: 6 }, (_, i) => ({ name: 'P' + i, teamId: i < 3 ? 0 : 1, heroId: heroes[i % 3] })) });
  w.players.forEach(p => { p.passiveId = null; p.ready = true; });
  for (let i = 0; i < 3 && w.match.phase === 'prep'; i++) tick(w);
  while (w.match.phase !== 'round') tick(w);
  drainEvents(w);
  return w;
}
const jump = (w, t) => { w.match.roundTicks = Math.round(t * 30) - 1; w.match.nextWave = t + 1000; tick(w); drainEvents(w); };
const mob = (w, mt, side = 0) => w.units.find(u => u.kind === 'monster' && !u.dead && u.mt === mt && (side === 2 || CAMPS[u.camp].side === side));
function duel(h0, h1 = 'duanfeng', seed = 5) {
  const w = createWorld({ seed });
  w.players[0].heroId = h0; w.players[1].heroId = h1;
  w.players.forEach(p => { p.passiveId = HEROES[p.heroId].passives[0].id; p.ready = true; p.augments = []; });
  startRound(w); w.match.phase = 'round'; drainEvents(w);
  const [a, b] = w.units; a.x = -250; a.y = 0; b.x = 150; b.y = 0;
  return { w, a, b };
}

test('大地图：5000×2400，野区 10 个营地（红/蓝/狼/鸟 ×2 + 河蟹 ×2），20 秒首刷', () => {
  const w = lane();
  assert.equal(w.map.rect.hw, 2500); assert.equal(w.map.rect.hh, 1200);
  assert.equal(JUNGLE.firstSpawn, 20);
  const ids = CAMPS.map(c => c.id).sort().join(',');
  assert.equal(ids, 'blue,blue,crab,crab,raptors,raptors,red,red,wolves,wolves');
  jump(w, JUNGLE.firstSpawn);
  for (const t of ['red', 'blue', 'alpha', 'wolf', 'raptorKing', 'chick', 'crab']) assert.ok(mob(w, t, t === 'crab' ? 2 : 0), t);
  // 营地中心不在岩壁内
  for (const c of CAMPS) assert.ok(!w.map.pillars.some(p => Math.hypot(c.x - p.x, c.y - p.y) < p.r + 40), c.id);
});

test('红 BUFF：击杀获得猩红灼烧，普攻英雄附加真实灼烧与减速；蓝 BUFF：秘法共鸣', () => {
  const w = lane(); jump(w, JUNGLE.firstSpawn);
  const me = heroUnitOf(w, 0), foe = heroUnitOf(w, 3);
  dealDamage(w, me, mob(w, 'red'), 1e6, 'true', { kind: 'basic' });
  dealDamage(w, me, mob(w, 'blue'), 1e6, 'true', { kind: 'basic' });
  assert.ok(me.statuses.some(s => s.type === 'redBuff'));
  assert.ok(me.statuses.some(s => s.type === 'blueBuff'));
  me.x = -600; me.y = 760; foe.x = -540; foe.y = 760; foe.hp = foe.maxHp;
  for (let i = 0; i < 30 && !foe.statuses.some(s => s.src === 'redBurn' || s.id === 'redBurn' || s.key === 'redBurn' || s.tag === 'redBurn'); i++) { cast(w, me, 'basic', 1, 0); run(w, 1); idle(w, me); }
  run(w, 5);
  assert.ok(foe.statuses.some(s => s.type === 'dot'), '灼烧');
  assert.ok(foe.statuses.some(s => s.type === 'slow'), '减速');
});

test('河道灵蟹：不攻击、击杀后留下加速场', () => {
  const w = lane(); jump(w, JUNGLE.firstSpawn);
  const crab = mob(w, 'crab', 2), me = heroUnitOf(w, 0);
  me.x = crab.x - 80; me.y = crab.y;
  const hp0 = me.hp; dealDamage(w, me, crab, 50, 'phys', { kind: 'basic' }); run(w, 60);
  assert.equal(me.hp >= hp0, true);
  const ev = []; dealDamage(w, me, crab, 1e6, 'true', { kind: 'basic' }); run(w, 1, ev);
  assert.ok(ev.some(e => e.e === 'crabZone'));
  assert.ok(w.zones.some(z => z.k === 'crab'));
});

test('霜牙：掠影扑杀可穿墙，落点不卡墙、不出界', () => {
  const w = lane(); const me = heroUnitOf(w, 0);
  for (const [x, y, ax, ay] of [[-1200, 110, 0, -1], [-1200, -110, 0, 1], [-500, -560, 0, -1], [-1700, 400, 0, -1]]) {
    me.x = x; me.y = y; me.cds.s1 = 0; me.cast = null;
    cast(w, me, 's1', ax, ay); run(w, 1); idle(w, me); run(w, 25);
    assert.ok(!inPillar(w, me), 'stuck @' + x + ',' + y + ' -> ' + me.x.toFixed(0) + ',' + me.y.toFixed(0));
    assert.ok(Math.abs(me.x) <= w.map.rect.hw && Math.abs(me.y) <= w.map.rect.hh);
  }
});

test('霜牙：终结猎杀对野怪附加真实斩杀伤害；击杀大型野怪回血并叠加狩猎印记', () => {
  const w = lane(); jump(w, JUNGLE.firstSpawn);
  const me = heroUnitOf(w, 0), red = mob(w, 'red'), sk = SK('shuangya', 's3');
  me.x = red.x - 300; me.y = red.y;
  const hp0 = red.hp; const [ax, ay] = aimAt(sk, me, red.x, red.y);
  cast(w, me, 's3', ax, ay); run(w, 1); idle(w, me); run(w, 30);
  assert.ok(hp0 - red.hp >= sk.monsterTrue, 'dmg ' + (hp0 - red.hp));
  me.hp = me.maxHp * 0.5; const h0 = me.hp;
  dealDamage(w, me, red, 1e6, 'true', { kind: 'basic' }); run(w, 1);
  assert.equal(me.hunt, 1); assert.ok(me.hp > h0);
});

test('星律：棱镜最多 2 个；超新星覆盖棱镜触发二次爆炸', () => {
  const { w, a, b } = duel('xinglv');
  const p1 = SK('xinglv', 's1');
  for (const [x, y] of [[150, -150], [150, 150], [200, 0]]) { a.cds.s1 = 0; const [ax, ay] = aimAt(p1, a, x, y); cast(w, a, 's1', ax, ay); run(w, 1); idle(w, a); run(w, 20); }
  const prisms = w.zones.filter(z => z.k === 'prism' && z.owner === a.id && !z.gone);
  assert.equal(prisms.length, 2);
  const s3 = SK('xinglv', 's3'), P = prisms[0], ev = [];
  const [ax, ay] = aimAt(s3, a, P.x, P.y); cast(w, a, 's3', ax, ay); run(w, 1, ev); idle(w, a); run(w, 60, ev);
  const boom = ev.find(e => e.e === 'novaBoom');
  assert.ok(boom, 'novaBoom'); assert.ok(boom.echoes.length >= 1, 'echo');
});

test('灵汐：1v1 潮音弹命中英雄治疗自己；弦音链接回响；潮汐圣域结束爆发', () => {
  const { w, a, b } = duel('lingxi');
  a.hp = a.maxHp * 0.5; const ev = [];
  cast(w, a, 'basic', 1, 0); run(w, 1, ev); idle(w, a); run(w, 30, ev);
  assert.ok(ev.some(e => e.e === 'orbHeal' && e.t === a.id), 'orbHeal self');
  cast(w, a, 's2', 0, 0); run(w, 1, ev); idle(w, a); run(w, 3, ev);
  assert.ok(a.link && a.link.tid === a.id, 'self link');
  b.x = a.x + 120; cast(w, a, 's1', 1, 0); run(w, 1, ev); idle(w, a); run(w, 15, ev);
  assert.ok(ev.some(e => e.e === 'echo'), 'echo');
  const s3 = SK('lingxi', 's3'); const [ax, ay] = aimAt(s3, a, a.x + 200, a.y);
  cast(w, a, 's3', ax, ay); run(w, 1, ev); idle(w, a); run(w, Math.ceil((s3.dur + 0.6) * 30), ev);
  assert.ok(ev.some(e => e.e === 'sanctBurst'), 'burst');
});

test('巅峰阵容：1-1-1（恰好 1 名打野），玩家选择被保留且不重复', () => {
  const J = AI_PEAK.lineup.jungle;
  for (const fixed of [[], ['xinglv'], ['lingxi'], ['shuangya'], ['duanfeng']]) for (let v = 0; v < 4; v++) {
    const L = peakLineup(fixed, v);
    assert.equal(L.length, 3); assert.equal(new Set(L).size, 3);
    for (const f of fixed) assert.ok(L.includes(f));
    assert.equal(L.filter(h => J.includes(h)).length, 1, L.join());
  }
  assert.equal(peakLineup([], 0)[0], 'shuangya');
});

test('巅峰控龙窗口：敌方全灭 → 集合打龙；敌方满员守龙 → 不开龙', () => {
  const mk = () => { const w = lane(['shuangya', 'panyue', 'xinglv'], 9); jump(w, JUNGLE.dragon.firstSpawn + 1); w.units = w.units.filter(u => u.kind !== 'minion'); return w; };
  const D = w => w.units.find(u => u.kind === 'dragon' && !u.dead);
  let w = mk(); assert.ok(D(w));
  for (const s of [0, 1, 2]) { const u = heroUnitOf(w, s); u.x = -420; u.y = (s - 1) * 60; }
  for (const s of [3, 4, 5]) dealDamage(w, heroUnitOf(w, 0), heroUnitOf(w, s), 1e6, 'true', {});
  w._brain = {}; assert.equal(brain(w, 0).goDragon, true);
  w = mk();
  for (const s of [0, 1, 2]) { const u = heroUnitOf(w, s); u.x = -420; u.y = (s - 1) * 60; }
  for (const s of [3, 4, 5]) { const u = heroUnitOf(w, s); u.x = 420; u.y = (s - 4) * 60; }
  w._brain = {}; assert.equal(brain(w, 0).goDragon, false);
});

test('控链：目标剩余硬控 > 0.35 秒时延后下一个硬控（仅判断，不改反应/瞄准/格挡/躲技能）', () => {
  assert.equal(AI_PEAK.ccChainGap, 0.35);
  assert.equal(ccLeft({ statuses: [{ type: 'stun', remaining: 0.8 }, { type: 'slow', remaining: 3 }] }), 0.8);
  assert.equal(ccLeft({ statuses: [{ type: 'slow', remaining: 2 }] }), 0);
  for (const h of ['shuangya', 'xinglv', 'lingxi']) { assert.ok(AI_PEAK.kit[h] && AI_PEAK.builds[h] && AI_PEAK.builds[h].length >= 6, h); }
});
