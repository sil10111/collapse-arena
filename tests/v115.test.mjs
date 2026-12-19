import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, tick as stepWorld, setInput, snapshot } from '../shared/engine/world.js';
import { setPrep } from '../shared/engine/matchFlow.js';
import { BOSS_MODE, BOSS_EXT, describeBuff, isBossMode, bossTierOf } from '../shared/config/bossMode.js';
import { HEROES, HERO_LIST, heroesForMode, canPickHero } from '../shared/config/heroes/index.js';
import { pickBossBuff, switchReconDrone, castBossTactical } from '../shared/engine/bossMode.js';
import { checkInterceptWall } from '../shared/engine/bossHeroes.js';
import { applyStatus } from '../shared/engine/statusSystem.js';
import { dealDamage as damageUnit } from '../shared/engine/skillRunner.js';
import { createAI, aiThink, bossFillHero } from '../shared/engine/ai.js';

function endRecon(w) {
  w.boss.reconActive = false; w.boss.reconDur = 0;
  const b = w.units.find(u => u.playerSlot === 0);
  if (b) { b.reconHidden = false; b.invuln = false; b.flags.untargetable = false; }
  stepWorld(w);
}
function startBossWorld(mode = 'boss5', { bossHero = 'yuanhe', cleanerHero = 'liehe', offline = true, peakAI = false } = {}) {
  const N = bossTierOf(mode).players;
  const players = Array.from({ length: N }, (_, s) => ({
    name: s === 0 ? 'Boss' : 'C' + s,
    teamId: s === 0 ? 0 : 1,
    heroId: s === 0 ? bossHero : cleanerHero,
    isAI: s > 1,
  }));
  const w = createWorld({ seed: 11501, mode, players, offline, peakAI });
  for (let s = 0; s < N; s++) {
    const hid = players[s].heroId;
    setPrep(w, s, { heroId: hid, passiveId: HEROES[hid].passives[0].id, ready: true });
  }
  for (let i = 0; i < 200; i++) stepWorld(w);
  return w;
}

test('v1.15.0: 3/5/7-player scaling, asymmetric size, vision radius, and 32x32 exploration fog', () => {
  for (const mode of ['boss3', 'boss5', 'boss7']) {
    const tier = bossTierOf(mode);
    assert.ok(isBossMode(mode));
    const w = startBossWorld(mode);
    assert.equal(w.match.phase, 'round');
    assert.equal(w.map.radius, 2100);
    const boss = w.units.find(u => u.playerSlot === 0);
    const cleaner = w.units.find(u => u.playerSlot === 1);
    assert.equal(boss.isBossHero, true);
    assert.equal(!!cleaner.isBossHero, false);
    // Asymmetric model size: Cleaner radius (x0.88) < Boss radius (x1.32 / x1.52 / x1.72)
    assert.ok(cleaner.radius < boss.radius, `Cleaner radius (${cleaner.radius}) must be < Boss radius (${boss.radius})`);
    // Asymmetric vision radius: Cleaner 580 < Boss 920
    assert.ok(BOSS_EXT.cleanerVision < BOSS_EXT.bossVisionRadius);
    // Multi-charge capacity matches tier (2 / 3 / 4)
    assert.equal(boss.bossCharges.s1.max, tier.charges);
    assert.equal(boss.bossCharges.s1.cur, tier.charges);
    // Armor / MR / Tenacity match tier
    assert.equal(boss.bossArmor, tier.armor);
    assert.equal(boss.bossMr, tier.mr);
    assert.equal(boss.bossTenacity, tier.tenacity);
    // Initial Cleaner 32x32 exploration fog only lights up Sanctuary & Core (not full map)
    const fog = w.boss.fog;
    assert.equal(fog.length, 32 * 32);
    let lit = 0;
    for (let i = 0; i < fog.length; i++) if (fog[i]) lit++;
    assert.ok(lit > 5 && lit < 512, `Initial lit fog cells (${lit}) should only cover Sanctuary + Core`);
  }
});

test('v1.15.0: 6 exclusive heroes roster isolation & Boss-mode pinning', () => {
  assert.equal(HERO_LIST.length, 14);
  assert.equal(heroesForMode('1v1', false).length, 14);
  assert.equal(canPickHero('yuanhe', '1v1', false), false);
  assert.equal(canPickHero('liehe', '5v5', false), false);

  const bossPool = heroesForMode('boss5', true);
  const cleanerPool = heroesForMode('boss5', false);
  assert.equal(bossPool.length, 17);
  assert.equal(cleanerPool.length, 17);
  assert.deepEqual(bossPool.slice(0, 3).map(h => h.id), ['yuanhe', 'haihuang', 'zaie']);
  assert.deepEqual(cleanerPool.slice(0, 3).map(h => h.id), ['liehe', 'shenglv', 'tiebi']);
  assert.equal(canPickHero('yuanhe', 'boss5', true), true);
  assert.equal(canPickHero('yuanhe', 'boss5', false), false);
  assert.equal(canPickHero('tiebi', 'boss5', false), true);
  assert.equal(canPickHero('tiebi', 'boss5', true), false);
});

test('v1.15.0: 0-80s Recon Phase, 5 switchable Recon Drones & Cleaner Identity Fog', () => {
  const w = startBossWorld('boss5');
  assert.equal(w.boss.reconActive, true);
  assert.equal(w.boss.drones.length, 5);
  assert.equal(w.boss.activeDrone, 0);
  // Initially Cleaners are unrevealed
  assert.equal(w.players[1].revealed, false);
  // Switch drone 0 -> 3
  assert.equal(switchReconDrone(w, 3), true);
  assert.equal(w.boss.activeDrone, 3);
  // Move drone 3 near Cleaner 1 to trigger identity reveal
  const c1 = w.units.find(u => u.playerSlot === 1);
  const d3 = w.units.find(u => u.id === w.boss.drones[3].uid);
  c1.x = 0; c1.y = 400;
  d3.x = 0; d3.y = 450;
  stepWorld(w);
  assert.equal(w.players[1].revealed, true, 'Drone scanning within 520px reveals Cleaner identity');
});

test('v1.15.0: Off-Map Safe Sanctuary heals Cleaners, blocks Boss & grants bidirectional immunity', () => {
  const w = startBossWorld('boss5');
  endRecon(w);
  const boss = w.units.find(u => u.playerSlot === 0);
  const c1 = w.units.find(u => u.playerSlot === 1);
  const sc = BOSS_MODE.sanctuary;
  // Place Cleaner inside Sanctuary with low HP
  c1.x = sc.x; c1.y = sc.y; c1.hp = c1.maxHp * 0.5;
  const hpBefore = c1.hp;
  // Try to put Boss inside Sanctuary
  boss.x = sc.x; boss.y = sc.y;
  for (let i = 0; i < 60; i++) stepWorld(w);
  assert.ok(c1.hp > hpBefore, 'Cleaner heals rapidly inside Sanctuary');
  const distBoss = Math.hypot(boss.x - sc.x, boss.y - sc.y);
  assert.ok(distBoss >= sc.r, `Boss must be blocked outside Sanctuary (dist=${distBoss.toFixed(1)}, r=${sc.r})`);
  // Bidirectional combat immunity: Boss cannot damage Cleaner inside Sanctuary
  const hpSafe = c1.hp;
  damageUnit(w, boss, c1, 500, 'phys', { kind: 'skill' });
  assert.equal(c1.hp, hpSafe, 'Cleaner inside Sanctuary is immune to damage');
});

test('v1.15.0: Boss multi-charge consumption & recharge + Timed 3-pick buff with 7-player scaling', () => {
  const w = startBossWorld('boss7', { offline: true });
  endRecon(w);
  const boss = w.units.find(u => u.playerSlot === 0);
  assert.equal(boss.bossCharges.s1.max, 4);
  setInput(w, 0, { mx: 0, my: 0, ax: 1, ay: 0, acts: [{ seq: 1, slot: 's1', ax: 1, ay: 0 }] });
  for (let i = 0; i < 15; i++) stepWorld(w);
  assert.equal(boss.bossCharges.s1.cur, 3);
  // Trigger buff offer
  w.boss.nextBuffAt = w.match.roundTime;
  stepWorld(w);
  assert.ok(w.boss.paused, 'Offline boss mode pauses on buff 3-pick');
  assert.ok(w.boss.offers[0] && w.boss.offers[0].ids.length === 3);
  const info = describeBuff(w.boss.offers[0].ids[0], true, 'boss7');
  assert.equal(info.badge, '7人局 ×1.95');
  assert.equal(pickBossBuff(w, 0, w.boss.offers[0].ids[0]), true);
  if (w.boss.offers[1]) assert.equal(pickBossBuff(w, 1, w.boss.offers[1].ids[0]), true);
  assert.equal(w.boss.paused, false);
});

test('v1.15.0: Raid-Boss Anti-Chain-CC, Anti-Burst Dampening & Phase 1/2/3 Enrage Burst', () => {
  const w = startBossWorld('boss7');
  endRecon(w);
  const boss = w.units.find(u => u.playerSlot === 0);
  const c1 = w.units.find(u => u.playerSlot === 1);
  boss.x = 0; boss.y = 0; c1.x = 200; c1.y = 0;
  // Anti-Chain-CC: stun capped at 0.50s + grants 3.5s unstoppable
  applyStatus(w, boss, { type: 'stun', dur: 3.0, sourceId: c1.id });
  assert.ok(boss.statuses.some(s => s.type === 'stun' && s.remaining <= 0.51));
  for (let i = 0; i < 40; i++) stepWorld(w);
  assert.ok(boss.statuses.some(s => s.type === 'unstoppable' && s.remaining >= 2.5));
  // Anti-Burst Dampening: huge burst exceeding 12% MaxHP in 1.5s gets dampened
  const startHp = boss.hp;
  const hugeRaw = boss.maxHp * 0.5;
  damageUnit(w, c1, boss, hugeRaw, 'true', { kind: 'skill' });
  const dealt = startHp - boss.hp;
  assert.ok(dealt < hugeRaw * 0.65, `Anti-Burst must dampen massive burst (dealt=${dealt.toFixed(0)} vs raw=${hugeRaw.toFixed(0)})`);
  // Phase 2 Enrage Burst at 66% HP
  boss.hp = boss.maxHp * 0.60;
  stepWorld(w);
  assert.equal(w.boss.phase, 2);
  assert.ok(boss.shields.length > 0, 'Phase 2 enrage grants shield');
});

test('v1.15.0: 6 Destructible Walls + 4 Edge Seal Walls spawning Rift Fiends, Tactical Skills & Tiebi Intercept Wall', () => {
  const w = startBossWorld('boss5', { cleanerHero: 'tiebi' });
  endRecon(w);
  const boss = w.units.find(u => u.playerSlot === 0);
  const c1 = w.units.find(u => u.playerSlot === 1);
  const innerWalls = w.boss.walls.filter(x => !x.seal);
  const sealWalls = w.boss.walls.filter(x => x.seal);
  assert.equal(innerWalls.length, 6);
  assert.equal(sealWalls.length, 4);
  // Boss tactical skill fortify_wall heals damaged wall
  const w0 = innerWalls[0];
  const wu0 = w.units.find(u => u.id === w0.uid);
  wu0.hp = 500; w0.hp = 500;
  boss.x = w0.x; boss.y = w0.y + 100;
  castBossTactical(w, boss);
  assert.ok(wu0.hp > 500, 'fortify_wall repairs nearby wall');
  // Breaking an Edge Seal Wall spawns 2 Rift Fiends
  const sw0 = sealWalls[0];
  const swu = w.units.find(u => u.id === sw0.uid);
  const fiendsBefore = w.units.filter(u => u.kind === 'riftFiend' && !u.dead).length;
  damageUnit(w, c1, swu, swu.hp + 500, 'phys', { kind: 'basic' });
  stepWorld(w);
  const fiendsAfter = w.units.filter(u => u.kind === 'riftFiend' && !u.dead).length;
  assert.equal(sw0.broken, true);
  assert.equal(fiendsAfter, fiendsBefore + 2, 'Breaking an edge seal wall spawns 2 Rift Fiends');
  // Tiebi S1 Intercept Wall blocks enemy projectile
  c1.x = 0; c1.y = 0; c1.inSafe = false; stepWorld(w);
  setInput(w, 1, { mx: 0, my: 0, ax: 1, ay: 0, acts: [{ seq: 1, slot: 's2', ax: 1, ay: 0 }] });
  for (let k = 0; k < 15; k++) stepWorld(w);
  assert.ok(c1.shieldWall && c1.shieldWall.until > w.time, 'Tiebi S2 creates shieldWall');
  const wx = c1.x + c1.shieldWall.ax * c1.shieldWall.dist, wy = c1.y + c1.shieldWall.ay * c1.shieldWall.dist;
  assert.equal(checkInterceptWall(w, { team: 0, x: wx, y: wy, width: 12 }, wx - 10, wy), true);
  assert.equal(checkInterceptWall(w, { team: 1, x: wx, y: wy, width: 12 }, wx - 10, wy), false);
});

test('v1.15.0: 9 Cipher Consoles (max 6 auto-locks remaining 3), Core Shield Pylons & Win Conditions', () => {
  const w = startBossWorld('boss3');
  endRecon(w);
  assert.equal(w.boss.ciphers.length, 9);
  assert.equal(w.boss.pylons.length, 4);
  assert.equal(w.boss.turrets.length, 4);
  // Complete 6 ciphers -> remaining 3 auto-lock
  const c1 = w.units.find(u => u.playerSlot === 1);
  for (let i = 0; i < 6; i++) {
    const ci = w.boss.ciphers[i];
    ci.prog = BOSS_EXT.cipherSoloTime - 0.05;
    c1.x = ci.x; c1.y = ci.y;
    for (let k = 0; k < 20; k++) stepWorld(w);
  }
  assert.equal(w.boss.ciphersDone, 6);
  const lockedCount = w.boss.ciphers.filter(c => c.locked).length;
  assert.equal(lockedCount, 3, 'After 6 ciphers completed, remaining 3 auto-lock');
  // Unlock Core & test Core Shield Pylon
  w.boss.core.unlocked = true; w.boss.core.unlockAt = 0;
  const py = w.boss.pylons[0];
  c1.x = py.x; c1.y = py.y;
  for (let k = 0; k < 120; k++) stepWorld(w);
  assert.ok(w.boss.core.shieldUntil > w.time, 'Standing on Core Shield Pylon activates Core invulnerability shield');
  // Win condition 1: Core destroyed -> Boss (team 0) wins
  const coreU = w.units.find(u => u.id === w.boss.core.uid);
  w.boss.core.shieldUntil = 0; coreU.invuln = false;
  coreU.hp = 0; coreU.dead = true;
  stepWorld(w);
  assert.equal(w.match.phase, 'matchEnd');
  assert.equal(w.match.winner, 0);
  // Win condition 2: Boss killed -> Cleaners (team 1) win
  const w2 = startBossWorld('boss3');
  endRecon(w2);
  const b2 = w2.units.find(u => u.playerSlot === 0);
  b2.hp = 0; b2.dead = true;
  stepWorld(w2);
  assert.equal(w2.match.phase, 'matchEnd');
  assert.equal(w2.match.winner, 1);
});

test('v1.15.0: Peak AI runs smoothly in Boss mode + snapshot integrity', () => {
  const w = startBossWorld('boss5', { offline: false, peakAI: true });
  endRecon(w);
  const used = new Set();
  const ais = w.players.map((_, s) => createAI('hard', s, 900 + s, { heroId: bossFillHero(s === 0, used, s), peak: true }));
  for (let i = 0; i < 180; i++) {
    for (const ai of ais) aiThink(ai, w);
    stepWorld(w);
  }
  const snap = snapshot(w);
  assert.ok(snap.bm && snap.bm.core && snap.bm.wl.length === 10);
  assert.ok(typeof snap.bm.fg === 'string' && snap.bm.fg.length === 256);
});

test('v1.15.1: All 6 exclusive heroes basic attacks execute cleanly without throwing', () => {
  for (const [bossH, cleanerH] of [['yuanhe', 'liehe'], ['haihuang', 'shenglv'], ['zaie', 'tiebi']]) {
    const w = startBossWorld('boss3', { bossHero: bossH, cleanerHero: cleanerH });
    endRecon(w);
    const b = w.units.find(u => u.playerSlot === 0), c = w.units.find(u => u.playerSlot === 1);
    b.x = 0; b.y = 0; c.x = 120; c.y = 0; c.inSafe = false;
    setInput(w, 0, { mx: 0, my: 0, ax: 1, ay: 0, acts: [{ seq: 1, slot: 'basic', ax: 1, ay: 0 }] });
    setInput(w, 1, { mx: 0, my: 0, ax: -1, ay: 0, acts: [{ seq: 1, slot: 'basic', ax: -1, ay: 0 }] });
    for (let i = 0; i < 40; i++) stepWorld(w);
    assert.ok(w.match.roundTime > 0.5);
  }
});
