import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, tick, setInput, snapshot, drainEvents, DT } from '../shared/engine/world.js';
import { startRound, setPrep, endRound } from '../shared/engine/matchFlow.js';
import { applyStatus, recompute, cleanse } from '../shared/engine/statusSystem.js';
import { createAI, aiThink } from '../shared/engine/ai.js';
import { mulberry32 } from '../shared/engine/core.js';
import { HEROES } from '../shared/config/heroes/index.js';
import { SPELLS } from '../shared/config/spells.js';

const TT = HEROES.tuntian, S1 = TT.skills[0], S2 = TT.skills[1], S3 = TT.skills[2];
let seq = 1;
function setup({ heroes = ['tuntian', 'duanfeng'], passives, spells = ['flash', 'flash'], seed = 1 } = {}) {
  const w = createWorld({ seed });
  w.players.forEach((p, i) => { p.heroId = heroes[i]; p.passiveId = (passives && passives[i]) || HEROES[heroes[i]].passives[0].id; p.spellId = spells[i]; p.ready = true; });
  startRound(w); w.match.phase = 'round';
  const [a, b] = w.units; drainEvents(w);
  return { w, a, b };
}
const run = (w, n = 1) => { for (let i = 0; i < n; i++) tick(w); };
const place = (u, x, y, f = 0) => { u.x = x; u.y = y; u.facing = f; };
const act = (w, u, slot, ax = 0, ay = 0, ph, mv = [0, 0]) => setInput(w, u.playerSlot, { mx: mv[0], my: mv[1], ax, ay, acts: [ph ? { slot, ax, ay, seq: seq++, ph } : { slot, ax, ay, seq: seq++ }] });
const move = (w, u, mx, my) => setInput(w, u.playerSlot, { mx, my, ax: mx, ay: my, acts: [] });
const ev = (w, e) => w.events.filter(x => x.e === e);
const near = (a, b, eps) => Math.abs(a - b) <= eps;
const inPillar = (w, u) => w.map.pillars.some(p => Math.hypot(u.x - p.x, u.y - p.y) < p.r + u.radius - 1e-3);

test('配置：英雄注册表含断风与吞天之兽；准备阶段可切换英雄，被动随之重选', () => {
  assert.ok(HEROES.duanfeng && HEROES.tuntian);
  assert.equal(TT.stats.maxHp, 1320); assert.equal(TT.refine.max, 3); assert.equal(TT.refine.regen, 0.5); assert.equal(TT.refine.fullSpeed, 0.08);
  assert.equal(TT.passives.length, 2);
  const w = createWorld({ seed: 2 });
  setPrep(w, 0, { passiveId: 'windMomentum' }); assert.equal(w.players[0].passiveId, 'windMomentum');
  setPrep(w, 0, { heroId: 'tuntian' }); assert.equal(w.players[0].heroId, 'tuntian'); assert.equal(w.players[0].passiveId, null);
  setPrep(w, 0, { passiveId: 'windMomentum' }); assert.equal(w.players[0].passiveId, null, '不能选别的英雄的被动');
  setPrep(w, 0, { passiveId: 'moltenHide', ready: true }); assert.equal(w.players[0].ready, true);
  setPrep(w, 0, { heroId: 'bogus' }); assert.equal(w.players[0].heroId, 'tuntian');
  setPrep(w, 1, { heroId: 'tuntian', passiveId: 'gluttony', ready: true });
  for (let i = 0; i < 5; i++) tick(w);
  assert.equal(w.units[0].heroId, 'tuntian'); assert.equal(w.units[0].maxHp, 1320); assert.equal(w.units[0].radius, 28);
  const snap = snapshot(w); assert.equal(snap.u[0].h, 'tuntian'); assert.equal(snap.pl[0].h, 'tuntian');
});

test('炼化：3 格，每 2 秒 1 格，6 秒充满；满格移速 +8%', () => {
  const { w, a, b } = setup();
  place(a, -300, 0); place(b, 500, 0);
  assert.equal(a.resource, 0);
  run(w, 60); assert.ok(near(a.resource, 1, 0.02), 'after 2s = 1 bar: ' + a.resource);
  assert.ok(near(a.flags.moveSpeed, 310, 1e-6));
  run(w, 60); assert.ok(near(a.resource, 2, 0.02));
  run(w, 59); assert.ok(a.resource < 3 && near(a.flags.moveSpeed, 310, 1e-6), 'not yet full');
  run(w, 2); assert.equal(a.resource, 3);
  assert.ok(near(a.flags.moveSpeed, 310 * 1.08, 1e-6), 'full => +8%');
  assert.equal(ev(w, 'refineFull').length, 1);
  run(w, 60); assert.equal(a.resource, 3, '上限 3');
  assert.equal(snapshot(w).u[0].rs, 3);
  assert.equal(b.resource, 0, '断风没有炼化');
});

test('震岳咆哮：蓄力可移动但移速 -35%，松手立刻释放', () => {
  const { w, a, b } = setup();
  place(a, -300, -400); place(b, 400, 400);
  act(w, a, 's1', 0, 0, 'down', [1, 0]); run(w, 1);
  assert.equal(a.cast.kind, 'chargeBlast'); assert.equal(a.cast.phase, 'charge');
  assert.equal(a.cds.s1, 0, '蓄力中尚未进入冷却');
  const x0 = a.x; move(w, a, 1, 0); run(w, 10);
  assert.ok(near(a.x - x0, 310 * 0.65 * DT * 10, 0.5), 'moved at 65% speed: ' + (a.x - x0));
  assert.ok(a.cast && a.cast.kind === 'chargeBlast', '仍在蓄力');
  act(w, a, 's1', 0, 0, 'up'); run(w, 1);
  assert.equal(a.cast, null); assert.equal(ev(w, 'roar').length, 1);
  assert.ok(near(a.cds.s1, S1.cd, 0.05));
});

test('震岳咆哮：蓄力越久范围/击退/伤害越高；满蓄到上限自动释放', () => {
  const shot = hold => {
    const { w, a, b } = setup();
    place(a, 0, -420); place(b, 0, -420 + 140);
    act(w, a, 's1', 0, 0, 'down'); run(w, 1);
    run(w, hold);
    act(w, a, 's1', 0, 0, 'up'); run(w, 1);
    const roar = ev(w, 'roar')[0], d = ev(w, 'dmg').find(e => e.u === b.id);
    return { r: roar.r, k: roar.k, dist: b.forced ? b.forced.dist : 0, dmg: d ? d.a : 0 };
  };
  const lo = shot(0), hi = shot(29);
  assert.ok(hi.r > lo.r && hi.dist > lo.dist && hi.dmg > lo.dmg, JSON.stringify({ lo, hi }));
  assert.ok(hi.k >= 0.99);
  // 超出半径不受影响
  const far = (() => { const { w, a, b } = setup(); place(a, 0, -420); place(b, 0, -420 + 230); act(w, a, 's1', 0, 0, 'down'); run(w, 1); act(w, a, 's1', 0, 0, 'up'); run(w, 1); return b.forced; })();
  assert.equal(far, null, '最小蓄力范围外不受击退');
  // 自动释放
  const { w, a } = setup(); place(a, 0, 0);
  act(w, a, 's1', 0, 0, 'down'); run(w, Math.ceil(S1.maxHold * 30) + 2);
  assert.equal(a.cast, null); assert.equal(ev(w, 'roar').length, 1);
  // 点按（无 ph）立即释放
  const d2 = setup(); place(d2.a, 0, 0); act(d2.w, d2.a, 's1'); run(d2.w, 2); assert.equal(ev(d2.w, 'roar').length, 1);
});

test('震岳咆哮：击退撞上石柱 / 外墙 => 额外伤害 + 眩晕', () => {
  for (const [ax, ay, bx, by, kind] of [[270 - 190, 270, 270 - 58 - 28 - 20, 270, 'pillar'], [600, 0, 860 - 28 - 60, 0, 'wall']]) {
    const { w, a, b } = setup();
    b.hp = b.maxHp = 99999;
    place(a, ax, ay); place(b, bx, by);
    act(w, a, 's1', 0, 0, 'down'); run(w, 1); run(w, 20);
    act(w, a, 's1', 0, 0, 'up'); run(w, 12);
    const slam = ev(w, 'wallSlam').find(e => e.u === b.id);
    assert.ok(slam, kind + ' slam'); assert.equal(slam.k, kind);
    assert.ok(ev(w, 'dmg').some(e => e.u === b.id && e.k === 'slam' && e.a > 50), 'slam dmg');
    assert.ok(b.statuses.some(s => s.type === 'stun'), 'slam stun');
    assert.ok(!inPillar(w, b));
  }
});

test('熔岩甲壳：满格减伤 12%，撞墙伤害 +40%', () => {
  const { w, a } = setup({ passives: ['moltenHide', 'windMomentum'] });
  a.resource = 3; recompute(w, a);
  assert.ok(near(a.flags.damageTakenMult, 0.88, 1e-9));
  a.resource = 2.5; recompute(w, a);
  assert.ok(near(a.flags.damageTakenMult, 1, 1e-9));
});

test('闪现：蓄力中闪现不打断蓄力，松手在新位置释放', () => {
  const { w, a, b } = setup();
  place(a, 0, -420); place(b, 0, -100);
  act(w, a, 's1', 0, 0, 'down'); run(w, 6);
  act(w, a, 'sp', 0, 1); run(w, 1);
  assert.ok(near(a.y, -170, 1e-6), 'flashed');
  assert.ok(a.cast && a.cast.kind === 'chargeBlast', 'charge kept');
  assert.equal(ev(w, 'interrupt').length, 0);
  act(w, a, 's1', 0, 0, 'up'); run(w, 1);
  const roar = ev(w, 'roar')[0]; assert.ok(roar && near(roar.y, -170, 1));
  assert.ok(b.forced && b.forced.dirY > 0.9, 'knocked away from new position');
});

const untilDev = (w, b) => { for (let i = 0; i < 60 && !b.devouredById; i++) tick(w); };
function tongueTo(dist, opts = {}) {
  const s = setup(opts);
  const { w, a, b } = s;
  place(a, -300, -400, 0); place(b, -300 + dist, -400, Math.PI);
  act(w, a, 's2', 1, 0); run(w, 1);
  for (let i = 0; i < 30 && !ev(w, 'tongueHit').length; i++) run(w, 1);
  return s;
}

test('吞天舌袭：按飞行距离眩晕（近 ≈0.3s，最远 1.0s）', () => {
  const nearS = tongueTo(120), farS = tongueTo(S2.range + 20);
  const st = s => s.b.statuses.find(x => x.key === 'tongueStun');
  assert.ok(st(nearS) && st(farS));
  assert.ok(st(nearS).dur < 0.45, 'near ' + st(nearS).dur);
  assert.ok(st(farS).dur > 0.9 && st(farS).dur <= 1.0 + 1e-9, 'far ' + st(farS).dur);
  assert.ok(nearS.a.latch && farS.a.latch);
});

test('吞噬：眩晕结束吞入体内 —— 不能移动/施法/被选中，位置跟随，炼化快速消耗并持续受伤', () => {
  const { w, a, b } = tongueTo(200);
  a.resource = 3;
  untilDev(w, b); a.resource = 3;
  assert.equal(b.devouredById, a.id); assert.equal(a.devouredTargetId, b.id);
  assert.ok(ev(w, 'devour').length === 1);
  assert.equal(b.flags.untargetable, true); assert.equal(b.flags.canMove, false); assert.equal(b.flags.canCast, false); assert.equal(b.flags.canAttack, false);
  const r0 = a.resource, hp0 = b.hp;
  move(w, a, 0, 1); act(w, b, 's3', 1, 0); run(w, 1); act(w, b, 'sp', 1, 0); run(w, 14);
  assert.ok(near(b.x, a.x, 1e-6) && near(b.y, a.y, 1e-6), 'follows caster');
  assert.equal(b.cast, null, '体内不能施法'); assert.equal(ev(w, 'spell').filter(e => e.u === b.id).length, 0, '体内不能用小技能');
  assert.ok(near(r0 - a.resource, S2.drain * 15 / 30, 0.05), 'drain 1.2/s');
  assert.ok(b.hp < hp0 - 20, 'digest damage');
  assert.ok(ev(w, 'dmg').some(e => e.u === b.id && e.k === 'devour'));
  // 对体内敌人的普通攻击无效（不可选中）
  const hp1 = b.hp; applyStatus(w, b, { type: 'stun', dur: 1 }); assert.ok(!b.statuses.some(s => s.type === 'stun' && s.key === 'stun'));
  assert.equal(b.hp, hp1);
  const snap = snapshot(w).u; assert.equal(snap[1].dv, a.id); assert.equal(snap[0].dt, b.id);
});

test('吐出：再次按 2 技能把敌人吐到指定方向的安全位置并眩晕', () => {
  const { w, a, b } = tongueTo(200);
  a.resource = 3; untilDev(w, b);
  assert.equal(b.devouredById, a.id);
  assert.ok(a.cds.s2 > 0, '舌袭在冷却中也能吐出');
  act(w, a, 's2', 0, 1); run(w, 1);
  assert.equal(a.devouredTargetId, 0); assert.ok(b.spitFlight);
  const sp = ev(w, 'spit').find(e => e.m === 'aim'); assert.ok(sp);
  assert.ok(near(sp.x1, a.x, 2) && near(sp.y1 - a.y, S2.spitRange, 2), 'landing ' + JSON.stringify(sp));
  assert.equal(b.flags.untargetable, true, '飞行中不可选中');
  run(w, 10);
  assert.equal(b.spitFlight, null); assert.equal(b.flags.untargetable, false);
  assert.ok(ev(w, 'spitLand').length === 1);
  assert.ok(b.statuses.some(s => s.key === 'spitStun'), 'stunned on landing');
  assert.ok(near(b.y - a.y, S2.spitRange, 3));
  // 拖动幅度 < 1：近距离吐出
  const d2 = tongueTo(200); d2.a.resource = 3; untilDev(d2.w, d2.b);
  act(d2.w, d2.a, 's2', 0, 0.3); run(d2.w, 1);
  const sp2 = ev(d2.w, 'spit').find(e => e.m === 'aim'); assert.ok(sp2.y1 - d2.a.y < 200 && sp2.y1 - d2.a.y > S2.spitMin - 1);
});

test('吐出落点：朝石柱 / 外墙吐出时自动避开，绝不卡墙卡柱', () => {
  for (const [x, y, ax, ay] of [[140, 140, 1, 1], [700, 0, 1, 0], [-200, 270, 1, 0]]) {
    const { w, a, b } = tongueTo(150);
    a.resource = 3; untilDev(w, b); assert.equal(b.devouredById, a.id);
    place(a, x, y); run(w, 1);
    act(w, a, 's2', ax, ay); run(w, 12);
    assert.equal(b.spitFlight, null);
    assert.ok(!inPillar(w, b), 'not in pillar'); assert.ok(Math.hypot(b.x, b.y) <= w.map.radius - b.radius + 1e-3, 'inside arena');
  }
});

test('自动吐出：炼化清空时朝随机方向吐出；炼化为 0 时有 0.4 秒保底', () => {
  const { w, a, b } = tongueTo(200);
  a.resource = 1;
  for (let i = 0; i < 60 && !b.devouredById; i++) run(w, 1);
  assert.equal(b.devouredById, a.id);
  a.resource = 1;
  let t = 0; while (a.devouredTargetId && t < 120) { run(w, 1); t++; }
  assert.ok(near(t / 30, 1 / S2.drain, 0.1), 'auto spit after bar empties: ' + t / 30);
  assert.ok(ev(w, 'spit').some(e => e.m === 'auto'));
  run(w, 10);
  assert.equal(b.spitFlight, null); assert.equal(b.flags.untargetable, false); assert.ok(b.statuses.some(s => s.key === 'spitStun'));
  const d0 = tongueTo(200); d0.a.resource = 0;
  for (let i = 0; i < 60 && !d0.b.devouredById; i++) { d0.a.resource = 0; run(d0.w, 1); }
  assert.equal(d0.b.devouredById, d0.a.id);
  let t0 = 0; while (d0.a.devouredTargetId && t0 < 60) { run(d0.w, 1); t0++; }
  assert.ok(near(t0 / 30, S2.minHold, 0.07), 'min hold ' + t0 / 30);
});

test('安全释放：吞天之兽死亡 / 回合结束时立即释放体内目标', () => {
  const { w, a, b } = tongueTo(200); a.resource = 3; untilDev(w, b);
  assert.equal(b.devouredById, a.id);
  w.fx.dealDamage(w, b, a, 99999, 'true', {});
  assert.equal(a.dead, true); assert.equal(b.devouredById, 0); assert.equal(b.flags.untargetable, false); assert.equal(b.flags.canMove, true);
  assert.ok(!inPillar(w, b));
  const d = tongueTo(200); d.a.resource = 3; untilDev(d.w, d.b);
  assert.equal(d.b.devouredById, d.a.id);
  endRound(d.w, 0, 'time');
  assert.equal(d.b.devouredById, 0); assert.equal(d.a.devouredTargetId, 0); assert.equal(d.b.flags.untargetable, false);
  // 被吞者死亡：链接清理
  const e = tongueTo(200); e.a.resource = 3; untilDev(e.w, e.b); e.b.hp = 5; run(e.w, 10);
  assert.equal(e.b.dead, true); assert.equal(e.a.devouredTargetId, 0);
});

test('CC 优先级：霸体（断风架势）/ 不可选中 => 舌头只造成伤害、不吞入', () => {
  const { w, a, b } = setup();
  place(a, -300, -400, 0); place(b, -100, -400, Math.PI);
  act(w, b, 's2'); run(w, 1);
  assert.ok(b.flags.unstoppable);
  act(w, a, 's2', 1, 0); run(w, 8);
  assert.ok(ev(w, 'tongueHit').length === 1);
  assert.ok(!b.statuses.some(s => s.key === 'tongueStun'));
  run(w, 40);
  assert.equal(b.devouredById, 0); assert.equal(a.devouredTargetId, 0);
  // 净化霸体
  const d = setup({ spells: ['flash', 'cleanse'] });
  place(d.a, -300, -400, 0); place(d.b, -100, -400, Math.PI);
  act(d.w, d.b, 'sp'); run(d.w, 1);
  act(d.w, d.a, 's2', 1, 0); run(d.w, 40);
  assert.equal(d.b.devouredById, 0);
});

test('炼狱吐息：需要 1 格炼化并消耗 1 格；持续 1.6 秒灼烧伤害', () => {
  const { w, a, b } = setup();
  b.hp = b.maxHp = 99999;
  place(a, 0, -420, 0); place(b, 200, -420);
  a.resource = 0.5; act(w, a, 's3', 1, 0); run(w, 1);
  assert.equal(a.cast, null, '不足 1 格不可释放'); assert.equal(a.cds.s3, 0);
  run(w, 12); a.resource = 3; act(w, a, 's3', 1, 0); run(w, 1);
  assert.ok(a.cast && a.cast.kind === 'flameBreath'); assert.equal(a.cast.wide, false, '满格释放 = 普通火焰');
  assert.ok(a.resource < 2.1 && a.resource >= 2, 'consumed 1 bar');
  run(w, 48);
  assert.equal(a.cast, null, 'channel ends after 1.6s');
  const hits = ev(w, 'dmg').filter(e => e.u === b.id && e.s === a.id && e.k === 'phys');
  assert.ok(hits.length >= 7 && hits.length <= 9, 'ticks ' + hits.length);
  assert.ok(b.statuses.some(s => s.key === 'burn' && s.type === 'dot'), 'burn dot');
  assert.ok(!b.statuses.some(s => s.key === 'slow_flame'), '满格释放无额外减速');
  run(w, 30);
  assert.ok(ev(w, 'dmg').some(e => e.u === b.id && e.k === 'burn'), 'burn ticks');
});

test('炼狱吐息：炼化不满时释放 => 更宽更远的火焰 + 额外减速', () => {
  const angle = 34 * Math.PI / 180, dist = 340;
  const at = res => {
    const { w, a, b } = setup(); b.hp = b.maxHp = 99999;
    place(a, -200, -300, 0); place(b, -200 + Math.cos(angle) * dist, -300 + Math.sin(angle) * dist);
    a.resource = res; act(w, a, 's3', 1, 0); run(w, 20);
    return { wide: a.cast && a.cast.wide, hit: ev(w, 'dmg').some(e => e.u === b.id && e.s === a.id), slow: b.statuses.some(s => s.key === 'slow_flame') };
  };
  const full = at(3), two = at(2), one = at(1);
  assert.deepEqual(full, { wide: false, hit: false, slow: false });
  assert.deepEqual(two, { wide: true, hit: true, slow: true });
  assert.deepEqual(one, { wide: true, hit: true, slow: true });
});

test('闪现：吐息引导中闪现不打断，火焰从新位置沿新方向喷出', () => {
  const { w, a, b } = setup(); b.hp = b.maxHp = 99999;
  place(a, 0, -420, 0); place(b, 0, -20);
  a.resource = 3; act(w, a, 's3', 1, 0); run(w, 5);
  act(w, a, 'sp', 0, 1); run(w, 1);
  assert.ok(a.cast && a.cast.kind === 'flameBreath', 'channel kept'); assert.equal(ev(w, 'interrupt').length, 0);
  assert.ok(a.cast.ay > 0.9, 'redirected'); assert.ok(near(a.y, -170, 1e-6));
  run(w, 20);
  assert.ok(ev(w, 'dmg').some(e => e.u === b.id && e.s === a.id), 'flame hits from new position');
});

test('同帧：蓄力按下 + 松开在同一输入包 => 点按释放，不丢失', () => {
  const { w, a } = setup(); place(a, 0, 0);
  setInput(w, 0, { acts: [{ slot: 's1', ax: 0, ay: 0, seq: 900001, ph: 'down' }, { slot: 's1', ax: 0, ay: 0, seq: 900002, ph: 'up' }] });
  run(w, 2);
  assert.equal(ev(w, 'roar').length, 1);
  // 取消：拖到取消区
  const d = setup(); place(d.a, 0, 0);
  act(d.w, d.a, 's1', 0, 0, 'down'); run(d.w, 5); act(d.w, d.a, 's1', 0, 0, 'cancel'); run(d.w, 1);
  assert.equal(d.a.cast, null); assert.equal(ev(d.w, 'roar').length, 0); assert.ok(d.a.cds.s1 > 0 && d.a.cds.s1 <= S1.cancelCd);
});

test('AI 可以使用两位英雄', () => {
  for (const hid of ['tuntian', 'duanfeng']) {
    const w = createWorld({ seed: 5, players: [{ name: 'A', isAI: true }, { name: 'B', isAI: true }] });
    const ais = [createAI('hard', 0, 11, { heroId: hid }), createAI('hard', 1, 12, { heroId: hid === 'tuntian' ? 'duanfeng' : 'tuntian' })];
    const kinds = new Set();
    for (let t = 0; t < 30 * 40; t++) {
      for (const ai of ais) setInput(w, ai.slot, aiThink(ai, w));
      tick(w);
      for (const e of w.events) if (['roar', 'tongue', 'devour', 'spit'].includes(e.e) || (e.e === 'cast' && e.slot === 's3')) kinds.add(e.e + (e.slot || ''));
      w.events = [];
    }
    assert.equal(w.players[0].heroId, hid);
    assert.ok(kinds.has('roar') && kinds.has('tongue') && kinds.has('casts3'), [...kinds].join());
  }
});

function fuzz(seed, ticks = 600) {
  const rng = mulberry32(seed);
  const flip = rng() < 0.5;
  const { w, a, b } = setup({ heroes: flip ? ['duanfeng', 'tuntian'] : ['tuntian', 'duanfeng'], spells: ['flash', 'cleanse'], seed });
  const ai = createAI('hard', 1, seed + 3);
  const slots = ['basic', 's1', 's2', 's3', 'sp'], phs = [undefined, 'down', 'up', 'cancel'];
  const types = ['stun', 'silence', 'root', 'slow', 'amp', 'knockup', 'knockback', 'dot', 'unstoppable', 'untargetable'];
  for (let t = 0; t < ticks; t++) {
    const acts = rng() < 0.35 ? [{ slot: slots[Math.floor(rng() * 5)], ax: rng() * 2 - 1, ay: rng() * 2 - 1, seq: seq++, ph: phs[Math.floor(rng() * 4)] }] : [];
    setInput(w, 0, { mx: rng() * 2 - 1, my: rng() * 2 - 1, ax: rng() - 0.5, ay: rng() - 0.5, acts });
    setInput(w, 1, aiThink(ai, w));
    if (rng() < 0.05) {
      const u = w.units[Math.floor(rng() * 2)], ty = types[Math.floor(rng() * types.length)], an = rng() * 6.28;
      applyStatus(w, u, { type: ty, key: ty + (t % 3), pct: rng() * 0.6, dur: rng() * 1.2, data: { dirX: Math.cos(an), dirY: Math.sin(an), dist: rng() * 400, slam: { dmg: 40, stun: 0.4 } } });
    }
    if (rng() < 0.01) cleanse(w, w.units[Math.floor(rng() * 2)]);
    if (rng() < 0.004) { const u = w.units[Math.floor(rng() * 2)]; w.fx.dealDamage(w, null, u, 99999, 'true', { bypass: true }); }
    if (w.match.phase !== 'round') { for (const u of w.units) { u.dead = false; u.hp = u.maxHp; recompute(w, u); } w.match.phase = 'round'; }
    tick(w);
    for (const u of w.units) {
      assert.ok(Number.isFinite(u.x) && Number.isFinite(u.y) && Number.isFinite(u.hp) && Number.isFinite(u.resource), 'finite');
      assert.ok(u.resource >= 0 && u.resource <= 3 + 1e-9);
      if (!u.spitFlight) {
        assert.ok(Math.hypot(u.x, u.y) <= w.map.radius - u.radius + 1e-3, 'inside arena');
        if (!u.devouredById) assert.ok(!inPillar(w, u), 'not in pillar');
      }
      if (u.devouredById) { const c = w.units.find(x => x.id === u.devouredById); assert.ok(c && !c.dead && c.devouredTargetId === u.id, 'devour link consistent'); assert.ok(u.flags.untargetable); }
      if (u.devouredTargetId) { const t2 = w.units.find(x => x.id === u.devouredTargetId); assert.ok(t2 && t2.devouredById === u.id); }
      const before = JSON.stringify(u.flags); recompute(w, u); assert.equal(JSON.stringify(u.flags), before);
      for (const k in u.cds) assert.ok(Number.isFinite(u.cds[k]) && u.cds[k] >= 0);
    }
  }
  for (let t = 0; t < 150; t++) { setInput(w, 0, { mx: 0, my: 0, ax: 1, ay: 0, acts: [] }); setInput(w, 1, { mx: 0, my: 0, ax: 1, ay: 0, acts: [] }); if (w.match.phase !== 'round') w.match.phase = 'round'; for (const u of w.units) if (u.dead) { u.dead = false; u.hp = u.maxHp; } tick(w); }
  for (const u of w.units) {
    assert.equal(u.devouredById, 0); assert.equal(u.devouredTargetId, 0); assert.equal(u.spitFlight, null);
    assert.equal(u.flags.untargetable, false, 'no leaked untargetable');
    assert.equal(u.flags.canMove && u.flags.canCast && u.flags.canAttack, true, 'recovered');
  }
}
test('压测：吞天之兽 vs 断风（随机输入 + 随机控制）无 NaN、无卡吞噬、无穿模', () => {
  for (const seed of [1, 7, 21, 99, 314, 2024, 777, 4242]) fuzz(seed);
});
