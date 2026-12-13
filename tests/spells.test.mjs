import test from 'node:test';
import assert from 'node:assert/strict';
import { duel, run, place, cast, events, move } from './helpers.mjs';
import { applyStatus } from '../shared/engine/statusSystem.js';
import { SPELLS, SPELL_LIST, DEFAULT_SPELL } from '../shared/config/spells.js';
import { createWorld, tick, setInput } from '../shared/engine/world.js';
import { setPrep } from '../shared/engine/matchFlow.js';
import { mulberry32 } from '../shared/engine/core.js';

function withSpell(id, id2 = 'frenzy', opts = {}) {
  const d = duel(opts);
  d.a.spellId = id; d.b.spellId = id2;
  d.a.cdMax.sp = SPELLS[id].cd; d.b.cdMax.sp = SPELLS[id2].cd;
  return d;
}
const inPillar = (w, u) => w.map.pillars.some(p => Math.hypot(u.x - p.x, u.y - p.y) < p.r + u.radius - 1e-6);

test('配置：5 个小技能，默认闪现；准备阶段可选并校验', () => {
  assert.deepEqual(SPELL_LIST.map(s => s.id), ['flash', 'frenzy', 'weaken', 'cleanse', 'sprint']);
  assert.equal(DEFAULT_SPELL, 'flash');
  const w = createWorld({ seed: 1 });
  assert.equal(w.players[0].spellId, 'flash');
  setPrep(w, 0, { spellId: 'sprint' }); assert.equal(w.players[0].spellId, 'sprint');
  setPrep(w, 0, { spellId: 'bogus' }); assert.equal(w.players[0].spellId, 'sprint');
});

test('闪现：位移 250、冷却 22 秒、再次释放失败', () => {
  const { w, a } = withSpell('flash');
  place(a, -100, 0, 0);
  cast(w, a, 'sp', 1, 0); run(w, 1);
  assert.ok(Math.abs(a.x - 150) < 1e-6 && Math.abs(a.y) < 1e-6);
  assert.ok(Math.abs(a.cds.sp - 22) < 0.1);
  cast(w, a, 'sp', -1, 0); run(w, 2);
  assert.ok(Math.abs(a.x - 150) < 1);
  run(w, 22 * 30);
  assert.equal(a.cds.sp, 0);
});

test('闪现：点按（无方向）沿移动方向，无移动沿朝向', () => {
  const { w, a } = withSpell('flash');
  place(a, 0, -400, Math.PI / 2);
  cast(w, a, 'sp', 0, 0); run(w, 1);
  assert.ok(Math.abs(a.y - (-150)) < 1e-6 && Math.abs(a.x) < 1e-6);
});

test('闪现安全：不会落入石柱 / 越出外墙（含随机压测）', () => {
  const { w, a } = withSpell('flash');
  // 正对石柱：落点在石柱前
  place(a, 100, 270, 0); cast(w, a, 'sp', 1, 0); run(w, 1);
  assert.equal(inPillar(w, a), false); assert.ok(a.x <= 270 - 58 - 24 + 1e-6 || a.x >= 270 + 58 + 24 - 1e-6);
  // 紧贴外墙向外：无有效落点则不释放、不进冷却
  const d = withSpell('flash');
  place(d.a, 860 - 24 - 1, 0); cast(d.w, d.a, 'sp', 1, 0); run(d.w, 1);
  assert.equal(d.a.cds.sp, 0); assert.ok(Math.hypot(d.a.x, d.a.y) <= 860 - 24 + 1e-6);
  const rng = mulberry32(5);
  for (let i = 0; i < 400; i++) {
    const x = withSpell('flash'); x.w.debug.infiniteCd = true;
    const ang = rng() * 6.283, r = rng() * 820;
    place(x.a, Math.cos(ang) * r, Math.sin(ang) * r);
    if (inPillar(x.w, x.a)) continue;
    const t = rng() * 6.283; cast(x.w, x.a, 'sp', Math.cos(t), Math.sin(t)); run(x.w, 1);
    assert.equal(inPillar(x.w, x.a), false, 'pillar #' + i);
    assert.ok(Math.hypot(x.a.x, x.a.y) <= 860 - 24 + 1e-6, 'wall #' + i);
  }
});

test('闪现被硬控时不可用', () => {
  const { w, a } = withSpell('flash');
  place(a, 0, 0); applyStatus(w, a, { type: 'stun', dur: 1 });
  cast(w, a, 'sp', 1, 0); run(w, 1);
  assert.equal(a.x, 0); assert.equal(a.cds.sp, 0);
});

test('剑气闪：S3 前摇中闪现 -> 不打断、从新位置沿新方向出手并命中', () => {
  const { w, a, b } = withSpell('flash');
  place(a, 0, -300, 0); place(b, 0, 300, Math.PI);
  b.hp = b.maxHp = 99999;
  cast(w, a, 's3', 1, 0);          // 原本朝 +x
  run(w, 3);
  assert.equal(a.cast.phase, 'windup');
  cast(w, a, 'sp', 0, 1);          // 朝 +y 闪现 250
  run(w, 1);
  assert.ok(Math.abs(a.y - (-50)) < 1e-6, 'teleported');
  const red = events(w, 'redirect'); assert.equal(red.length, 1); assert.equal(red[0].slot, 's3');
  assert.equal(events(w, 'interrupt').length, 0);
  assert.ok(a.cast && a.cast.kind === 'piercingWave', 'cast preserved');
  w.events = [];
  run(w, 22);
  const proj = events(w, 'wave'); assert.equal(proj.length, 1);
  const d = events(w, 'dmg').find(e => e.u === b.id);
  assert.ok(d && d.a === 150, 'hit from redirected wave');
  assert.ok(Math.abs(a.x) < 1e-6, 'fired along flash axis');
});

test('剑气闪：点按闪现（无方向）-> 技能转向对手', () => {
  const { w, a, b } = withSpell('flash');
  place(a, -250, 0, 0); place(b, 0, 350, Math.PI);   // 闪现后对手在正下方
  b.hp = b.maxHp = 99999;
  cast(w, a, 's3', 1, 0); run(w, 2);
  cast(w, a, 'sp', 0, 0); run(w, 1);                   // 无方向：沿朝向 +x 闪现 250
  assert.ok(Math.abs(a.x - 0) < 1e-6);
  const red = events(w, 'redirect')[0];
  assert.ok(red.ay > 0.9, 'aimed at opponent below');
  run(w, 25);
  assert.ok(events(w, 'dmg').some(e => e.u === b.id && e.a === 150));
});

test('突刺闪：S1 前摇中闪现改向，突进从新位置、新方向命中', () => {
  const { w, a, b } = withSpell('flash');
  place(a, 0, -300, 0); place(b, 0, 150, Math.PI);
  b.hp = b.maxHp = 99999;
  cast(w, a, 's1', 1, 0); run(w, 1);
  cast(w, a, 'sp', 0, 1); run(w, 1);
  assert.ok(Math.abs(a.y - (-50)) < 1e-6);
  assert.equal(events(w, 'interrupt').length, 0);
  run(w, 14);
  assert.ok(events(w, 'dmg').some(e => e.u === b.id && e.a === 115), 'dash hit');
});

test('闪现可在 S2 架势与普攻前摇中释放，技能保留', () => {
  const { w, a, b } = withSpell('flash');
  place(a, 0, 0); place(b, 0, 600);
  cast(w, a, 's2'); run(w, 1);
  cast(w, a, 'sp', 0, 1); run(w, 1);
  assert.ok(a.cast && a.cast.kind === 'counterStance'); assert.ok(a.y > 240);
  const d2 = withSpell('flash');
  place(d2.a, 0, -300); place(d2.b, 0, 150); d2.b.hp = d2.b.maxHp = 99999;
  cast(d2.w, d2.a, 'basic', 1, 0); run(d2.w, 1);
  assert.equal(d2.a.cast.phase, 'windup');
  cast(d2.w, d2.a, 'sp', 0, 1); run(d2.w, 1);
  assert.ok(d2.a.cast && d2.a.cast.kind === 'basic');
});

test('狂暴：+25% 伤害、+15% 移速、+25% 韧性、20% 吸血、冷却加速、5.5 秒后结束', () => {
  const { w, a, b } = withSpell('frenzy');
  b.hp = b.maxHp = 99999; a.hp = 500;
  cast(w, a, 'sp'); run(w, 1);
  assert.ok(Math.abs(a.flags.moveSpeed - 325 * 1.15) < 1e-6);
  assert.ok(Math.abs(a.flags.tenacity - 0.25) < 1e-9);
  const dealt = w.fx.dealDamage(w, a, b, 100, 'phys');
  assert.ok(Math.abs(dealt - 125) < 1e-6);
  assert.ok(Math.abs(a.hp - (500 + 25)) < 1e-6, 'lifesteal 20% of 125');
  a.cds.s3 = 10; run(w, 30);
  assert.ok(Math.abs(a.cds.s3 - (10 - 1.2)) < 0.05, 'cooldown haste 20%');
  run(w, 5.5 * 30);
  assert.equal(a.flags.moveSpeed, 325);
  assert.ok(Math.abs(w.fx.dealDamage(w, a, b, 100, 'phys') - 100) < 1e-6);
});

test('狂暴吸血不超过最大生命，绝境共鸣降低治疗', () => {
  const { w, a, b } = withSpell('frenzy', 'frenzy', { augs: [['desperate'], []] });
  b.hp = b.maxHp = 99999; a.hp = a.maxHp - 1;
  cast(w, a, 'sp'); run(w, 1);
  w.fx.dealDamage(w, a, b, 1000, 'phys');
  assert.equal(a.hp, a.maxHp);
  a.hp = 100; w.fx.dealDamage(w, a, b, 100, 'phys');
  assert.ok(Math.abs(a.hp - (100 + 125 * 0.2 * 0.6)) < 1e-6);
});

test('弱化：范围内敌人伤害 -30% 且减速 25%，自身减伤 15%；范围外无效；离开后失效', () => {
  const { w, a, b } = withSpell('weaken');
  place(a, 0, 0); place(b, 300, 0);
  cast(w, a, 'sp'); run(w, 2);
  assert.ok(Math.abs(b.flags.slowPct - 0.25) < 1e-9);
  assert.ok(b.statuses.some(s => s.type === 'weakened'));
  assert.ok(Math.abs(a.flags.damageTakenMult - 0.85) < 1e-9);
  a.hp = a.maxHp;
  const dmg = w.fx.dealDamage(w, b, a, 100, 'phys');
  assert.ok(Math.abs(dmg - 100 * 0.7 * 0.85) < 1e-6);
  place(b, 600, 0); run(w, 30);
  assert.equal(b.statuses.some(s => s.type === 'weakened'), false);
  assert.equal(b.flags.slowPct, 0);
  run(w, 4 * 30);
  assert.equal(a.statuses.some(s => s.type === 'weakenAura'), false);
  assert.equal(a.flags.damageTakenMult, 1);
});

test('净化：P5 解除眩晕/击退/减速/易伤，0.2 秒免控 + 1.2 秒霸体 + 加速', () => {
  const { w, a } = withSpell('cleanse');
  place(a, 0, 0);
  applyStatus(w, a, { type: 'stun', dur: 3 });
  applyStatus(w, a, { type: 'slow', pct: 0.4, dur: 3 });
  applyStatus(w, a, { type: 'amp', pct: 0.18, dur: 3 });
  applyStatus(w, a, { type: 'knockback', dur: 0.3, data: { dirX: 1, dirY: 0, dist: 200 } });
  assert.equal(a.flags.canMove, false);
  cast(w, a, 'sp'); run(w, 1);                      // 被控时仍可释放
  assert.equal(a.forced, null);
  assert.deepEqual([a.flags.canMove, a.flags.canCast, a.flags.slowPct], [true, true, 0]);
  assert.equal(a.statuses.some(s => ['stun', 'slow', 'amp', 'knockback'].includes(s.type)), false);
  assert.ok(a.flags.unstoppable);
  assert.equal(applyStatus(w, a, { type: 'stun', dur: 1 }), null);
  assert.ok(Math.abs(a.flags.moveSpeed - 325 * 1.25) < 1e-6);
  run(w, 1.3 * 30);
  assert.equal(a.flags.unstoppable, false);
  run(w, 0.4 * 30);
  assert.ok(Math.abs(a.flags.moveSpeed - 325) < 1e-6);
  assert.ok(applyStatus(w, a, { type: 'stun', dur: 1 }));
});

test('疾跑：+35% 移速 6 秒，免疫并解除减速', () => {
  const { w, a } = withSpell('sprint');
  applyStatus(w, a, { type: 'slow', pct: 0.4, dur: 3 });
  cast(w, a, 'sp'); run(w, 1);
  assert.ok(Math.abs(a.flags.moveSpeed - 325 * 1.35) < 1e-6);
  assert.equal(applyStatus(w, a, { type: 'slow', pct: 0.5, dur: 2 }), null);
  assert.equal(a.flags.slowPct, 0);
  run(w, 6 * 30 + 2);
  assert.equal(a.flags.moveSpeed, 325);
  assert.ok(applyStatus(w, a, { type: 'slow', pct: 0.5, dur: 2 }));
});

test('所有小技能：冷却数值符合配置，且重复释放无效', () => {
  for (const sp of SPELL_LIST) {
    const { w, a } = withSpell(sp.id);
    place(a, -100, 0, 0);
    cast(w, a, 'sp', 1, 0); run(w, 1);
    assert.ok(Math.abs(a.cds.sp - (sp.cd - 1 / 30)) < 0.05, sp.id);
    const before = events(w, 'spell').length;
    cast(w, a, 'sp', 1, 0); run(w, 1);
    assert.equal(events(w, 'spell').length, before, sp.id + ' cooldown blocks');
  }
});

test('在线同步：服务端 setPrep 接收小技能；快照携带 spellId', () => {
  const w = createWorld({ seed: 2 });
  setPrep(w, 1, { spellId: 'cleanse', passiveId: 'stillWater', ready: true });
  setPrep(w, 0, { passiveId: 'stillWater', ready: true });
  for (let i = 0; i < 5; i++) tick(w);
  assert.equal(w.units[1].spellId, 'cleanse'); assert.equal(w.units[0].spellId, 'flash');
});

// ---------- v1.2.1 回归：闪现不得打断任何技能 ----------
const noInterrupt = (w, msg) => assert.equal(events(w, 'interrupt').length, 0, msg || 'no interrupt');

test('回归 A闪：普攻前摇中闪现 -> 普攻保留，从新位置沿新方向命中', () => {
  const { w, a, b } = withSpell('flash');
  place(a, 0, -220, 0); place(b, 0, 60, Math.PI); b.hp = b.maxHp = 99999;
  cast(w, a, 'basic', 1, 0); run(w, 1);
  assert.equal(a.cast.phase, 'windup');
  cast(w, a, 'sp', 0, 1); run(w, 1);
  assert.ok(Math.abs(events(w, "flash")[0].y1 - 30) < 1e-6); assert.ok(a.cast && a.cast.kind === "basic"); noInterrupt(w);
  run(w, 8);
  assert.ok(events(w, 'dmg').some(e => e.u === b.id), 'basic hit after flash');
});

test('回归 A闪：普攻第三段前踏中闪现 -> 前踏不取消，改沿新方向', () => {
  const { w, a, b } = withSpell('flash');
  place(a, 0, 0, 0); place(b, 600, 600); b.hp = b.maxHp = 99999;
  a.combo.idx = 2; a.combo.timer = 2;
  cast(w, a, 'basic', 1, 0);
  for (let i = 0; i < 10 && !(a.dash && a.dash.kind === 'lunge'); i++) run(w, 1);
  assert.ok(a.dash && a.dash.kind === 'lunge', 'lunge started');
  cast(w, a, 'sp', 0, 1); run(w, 1);
  assert.ok(a.dash && a.dash.kind === 'lunge', 'lunge kept');
  assert.ok(a.dash.dirY > 0.9, 'lunge redirected'); noInterrupt(w);
});

test('回归 1闪：S1 突进途中闪现 -> 突进保留、改向，沿新方向命中', () => {
  const { w, a, b } = withSpell('flash');
  place(a, 0, -250, 0); place(b, 0, 150, Math.PI); b.hp = b.maxHp = 99999;
  cast(w, a, 's1', 1, 0);
  for (let i = 0; i < 12 && !(a.dash && a.dash.kind === 's1'); i++) run(w, 1);
  place(b, a.x, 170, Math.PI);
  assert.ok(a.dash && a.dash.kind === 's1');
  cast(w, a, 'sp', 0, 1); run(w, 1);
  assert.ok(a.dash && a.dash.kind === 's1', 'dash kept'); assert.ok(a.cast && a.cast.kind === 'dashStrike');
  assert.ok(a.dash.dirY > 0.9); noInterrupt(w);
  run(w, 20);
  assert.ok(events(w, 'dmg').some(e => e.u === b.id && e.a === 115), 'dash hit after flash');
});

test('回归 1闪：S1 前摇中闪现 -> 不打断', () => {
  const { w, a, b } = withSpell('flash');
  place(a, 0, -300, 0); place(b, 0, 150, Math.PI); b.hp = b.maxHp = 99999;
  cast(w, a, 's1', 1, 0); run(w, 1);
  cast(w, a, 'sp', 0, 1); run(w, 1);
  assert.ok(a.cast && a.cast.kind === 'dashStrike'); noInterrupt(w);
  run(w, 16);
  assert.ok(events(w, 'dmg').some(e => e.u === b.id && e.a === 115));
});

test('回归 2闪：S2 架势中闪现 -> 架势与霸体保留，剩余时长不变', () => {
  const { w, a, b } = withSpell('flash');
  place(a, 0, 0); place(b, 0, 600);
  cast(w, a, 's2'); run(w, 6);
  const t0 = a.cast.t;
  cast(w, a, 'sp', 0, 1); run(w, 1);
  assert.ok(a.cast && a.cast.kind === 'counterStance', 'stance kept');
  assert.ok(a.cast.t > t0);
  assert.ok(a.statuses.some(s => s.key === 'stance_u'), 'unstoppable kept'); noInterrupt(w);
  run(w, 30);
  assert.ok(events(w, 'slash').length >= 1, 'stance finished with slash');
});

test('回归 反击闪：架势中闪现改向后受击 -> 反斩沿闪现方向而非朝向攻击者', () => {
  const { w, a, b } = withSpell('flash');
  place(a, 0, 0, 0); place(b, 0, -110, Math.PI / 2); b.hp = b.maxHp = 99999;
  cast(w, a, 's2'); run(w, 2);
  cast(w, a, 'sp', 0, 1); run(w, 1);          // 向下闪现
  place(b, a.x, a.y - 110, Math.PI / 2);       // 攻击者在上方
  cast(w, b, 'basic', 0, 1); run(w, 12);
  const sl = events(w, 'slash').find(e => e.k === 'counter');
  assert.ok(sl, 'counter happened');
  assert.ok(sl.ay > 0.9, 'counter along flash direction (down)');
  assert.ok(a.y > 200);
});

test('回归 3闪：S3 前摇中闪现 -> 不打断，剑气从闪现后位置沿新方向发出', () => {
  const { w, a, b } = withSpell('flash');
  place(a, 0, -300, 0); place(b, 0, 300, Math.PI); b.hp = b.maxHp = 99999;
  cast(w, a, 's3', 1, 0); run(w, 4);
  cast(w, a, 'sp', 0, 1); run(w, 1);
  assert.ok(a.cast && a.cast.kind === 'piercingWave'); noInterrupt(w);
  run(w, 22);
  assert.equal(events(w, 'wave').length, 1);
  assert.ok(events(w, 'dmg').some(e => e.u === b.id && e.a === 150));
});

test('回归 同帧：技能与闪现同一输入包 -> 两者都不丢（技能先、闪现在后 以及 反序）', () => {
  for (const order of [['s3', 'sp'], ['sp', 's3'], ['s1', 'sp'], ['basic', 'sp'], ['s2', 'sp']]) {
    const { w, a, b } = withSpell('flash');
    place(a, 0, -300, 0); place(b, 0, 300, Math.PI); b.hp = b.maxHp = 99999;
    const dir = { s3: [1, 0], s1: [1, 0], basic: [1, 0], s2: [0, 0] };
    setInput(w, 0, { acts: order.map((slot, i) => ({ slot, ax: slot === 'sp' ? 0 : dir[slot][0], ay: slot === 'sp' ? 1 : dir[slot][1], seq: 100 + i })) });
    run(w, 1);
    assert.ok(events(w, 'flash').length === 1, order + ' flash');
    assert.ok(a.cast && a.cast.slot === order.find(s => s !== 'sp'), order + ' skill started');
    assert.ok(Math.abs(a.y - (-50)) < 1e-6, order + ' teleported');
    noInterrupt(w, order.join());
  }
});

test('回归 缓冲：普攻前摇中按下的 S3 被缓冲，随后闪现不会顶掉 S3', () => {
  const { w, a, b } = withSpell('flash');
  place(a, 0, -300, 0); place(b, 0, 300, Math.PI); b.hp = b.maxHp = 99999;
  cast(w, a, 'basic', 1, 0); run(w, 1);
  cast(w, a, 's3', 1, 0); run(w, 1);
  assert.ok(a.bufQ.some(x => x.slot === 's3'));
  cast(w, a, 'sp', 0, 1); run(w, 1);
  assert.equal(events(w, 'flash').length, 1);
  run(w, 30);
  assert.ok(events(w, 'cast').some(e => e.slot === 's3'), 'buffered s3 still cast');
  assert.equal(events(w, 'wave').length, 1);
});
