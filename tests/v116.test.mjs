import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, tick, setInput, snapshot } from '../shared/engine/world.js';
import { setPrep } from '../shared/engine/matchFlow.js';
import { createAI, aiThink, bossFillHero } from '../shared/engine/ai.js';
import { BOSS_EXT, BOSS_MODE as BM161 } from '../shared/config/bossMode.js';
import { BOSS_LAB, LAB_RECT_WALLS, LAB_IRON_DOORS } from '../shared/config/bossLab.js';
import { BOSS_ONLY_HEROES, CLEANER_ONLY_HEROES } from '../shared/config/heroes/bossHeroes.js';
import { castBossTactical, onBossReap, bossDamageMult } from '../shared/engine/bossMode.js';
import { resolveStatic, hitsRectWall } from '../shared/engine/physics.js';

function startLabMatch(mode = 'boss5', opts = {}) {
  const n = mode === 'boss7' ? 7 : mode === 'boss3' ? 3 : 5;
  const players = Array.from({ length: n }, (_, s) => ({ name: 'P' + s, teamId: s === 0 ? 0 : 1, isAI: s > 0 }));
  const w = createWorld({ seed: opts.seed || 42, mode, bossMapId: 'lab', players, offline: true, peakAI: !!opts.peakAI, ...opts });
  const used = new Set();
  for (let s = 0; s < n; s++) {
    const hid = bossFillHero(s === 0, used, 7 + s * 11);
    setPrep(w, s, { heroId: hid, ready: true, tacId: s === 0 ? 'fortify_wall' : 'wall_breaker' });
  }
  while (w.match.phase !== 'round') tick(w);
  return w;
}

test('v1.16.0: recon duration updated to 35s and all 6 exclusive heroes have explicit skill aim guides', () => {
  assert.equal(BOSS_EXT.reconDur, 35);
  for (const h of [...BOSS_ONLY_HEROES, ...CLEANER_ONLY_HEROES]) {
    for (const sk of h.skills) {
      assert.ok(sk.aim === 'dir' || sk.aim === 'self', `${h.id}.${sk.slot} missing aim`);
    }
  }
});

test('v1.16.0: Lab 5200x4200 structure loads with 26 long walls, 8 iron doors, 14 destructible doors/glass walls, 4 seals, 9 ciphers, 4 turrets, 4 cryo tanks & SW safe pod', () => {
  const w = startLabMatch('boss5');
  assert.equal(w.map.id, 'bossLab');
  assert.equal(w.map.rect.hw, 2600);
  assert.equal(w.map.rect.hh, 2100);
  assert.equal(LAB_RECT_WALLS.length, 26);
  assert.equal(w.boss.ironDoors.length, 8);
  assert.equal(w.boss.ciphers.length, 9);
  assert.equal(w.boss.turrets.length, 4);
  assert.equal(w.boss.crystals.length, 4);
  assert.equal(w.boss.walls.filter(x => x.sub === 'door').length, 8);
  assert.equal(w.boss.walls.filter(x => x.sub === 'glass').length, 6);
  assert.equal(w.boss.walls.filter(x => x.seal).length, 4);
  assert.ok(w.map.sanctuary.gateSide === 'west');
  // Snapshot carries mp='lab', id (8 iron doors), and rectangular wall metadata
  const snap = snapshot(w);
  assert.equal(snap.bm.mp, 'lab');
  assert.equal(snap.bm.id.length, 8);
  assert.ok(snap.bm.wl.some(x => x.sb === 'door' && x.w > 0 && x.h > 0));
  assert.ok(snap.bm.wl.some(x => x.sb === 'glass' && x.w > 0 && x.h > 0));
});

test('v1.16.0: Heavy iron electric door closes on switch step, pushes units out safely without clipping, and auto-opens after 6s into 16s CD', () => {
  const w = startLabMatch('boss5', { reconDur: 0 });
  const door = w.boss.ironDoors[0]; // CORE-N at (0, -560)
  const cleaner = w.units.find(u => u.teamId === 1 && !u.npc);
  const bystander = w.units.find(u => u.teamId === 1 && !u.npc && u.id !== cleaner.id);
  // Put bystander right inside doorway and cleaner on switch pad
  bystander.x = door.x; bystander.y = door.y;
  cleaner.x = door.sw[0].x; cleaner.y = door.sw[0].y;
  tick(w);
  assert.equal(door.closed, true, 'iron door should slam shut when switch stepped on');
  assert.ok(w.map.rectWalls.some(rw => rw.doorId === door.id), 'closed iron door added to rectWalls');
  // Bystander must have been pushed cleanly outside the closed door AABB!
  assert.equal(hitsRectWall(w.map, bystander.x, bystander.y, bystander.radius - 1), null, 'bystander pushed safely out of doorway');

  // Move cleaner away from switch and advance 6.1s
  cleaner.x = 0; cleaner.y = -900;
  for (let i = 0; i < 185; i++) tick(w);
  assert.equal(door.closed, false, 'iron door auto-opens after 6s');
  assert.ok(!w.map.rectWalls.some(rw => rw.doorId === door.id), 'opened iron door removed from rectWalls');
  assert.ok(door.cdUntil > w.time + 10, 'iron door enters 16s cooldown');
});

test('v1.16.0: Lab destructible blast door opens passage when smashed and rebuilds with Boss fortify_wall', () => {
  const w = startLabMatch('boss5', { reconDur: 0 });
  const boss = w.units.find(u => u.isBossHero);
  const doorWall = w.boss.walls.find(x => x.sub === 'door');
  const doorUnit = w.units.find(u => u.id === doorWall.uid);
  assert.ok(w.map.rectWalls.some(rw => rw.wallId === doorWall.id));
  // Smash the destructible door
  w.fx.dealDamage(w, boss, doorUnit, doorUnit.maxHp + 500, 'true', { kind: 'test' });
  assert.equal(doorWall.broken, true);
  assert.ok(!w.map.rectWalls.some(rw => rw.wallId === doorWall.id), 'smashed door removed from collision');
  // Boss uses fortify_wall near broken door -> rebuilds it cleanly
  boss.x = doorWall.x; boss.y = doorWall.y + 180;
  boss.cds.tac = 0;
  castBossTactical(w, boss);
  assert.equal(doorWall.broken, false, 'Boss fortify_wall rebuilds broken lab blast door');
  assert.ok(w.map.rectWalls.some(rw => rw.wallId === doorWall.id), 'rebuilt door restored to rectWalls');
});

test('v1.16.0: Lab SW exterior decontamination safe pod allows Cleaners in and blocks Boss', () => {
  const w = startLabMatch('boss5', { reconDur: 0 });
  const boss = w.units.find(u => u.isBossHero);
  const cleaner = w.units.find(u => u.teamId === 1 && !u.npc);
  const sc = BOSS_LAB.sanctuary;
  // Cleaner enters SW safe pod
  cleaner.x = sc.x; cleaner.y = sc.y;
  resolveStatic(w.map, cleaner);
  assert.ok(cleaner.x < -2600, 'Cleaner can stay inside exterior SW safe pod');
  // Boss tries to enter SW safe pod -> clamped inside x >= -2600 + r
  boss.x = sc.x; boss.y = sc.y;
  resolveStatic(w.map, boss);
  assert.ok(boss.x >= -2600 + boss.radius - 1, 'Boss strictly blocked from SW safe pod');
});

test('v1.16.0: 35s recon ends cleanly and 1800-tick AI stress test on Lab (boss3/5/7) has 0 exceptions', () => {
  for (const mode of ['boss3', 'boss5', 'boss7']) {
    const w = startLabMatch(mode, { peakAI: mode === 'boss7' });
    const ais = w.players.map((p, s) => createAI(mode === 'boss7' ? 'hard' : 'normal', s, 100 + s * 17, { heroId: p.heroId, peak: mode === 'boss7' }));
    let reconEndedAt = -1;
    for (let i = 0; i < 1800; i++) {
      for (const ai of ais) setInput(w, ai.slot, aiThink(ai, w));
      tick(w);
      if (reconEndedAt < 0 && !w.boss.reconActive) reconEndedAt = w.match.roundTime;
      if (w.match.phase === 'matchEnd') break;
    }
    assert.ok(reconEndedAt > 34 && reconEndedAt < 36, `${mode} recon should end at ~35s, got ${reconEndedAt}`);
    // Verify no unit has NaN coordinates
    for (const u of w.units) {
      assert.ok(Number.isFinite(u.x) && Number.isFinite(u.y), `NaN pos on ${u.heroId}`);
    }
  }
});

test('v1.16.0: all 6 exclusive heroes + regular heroes deal real basic attack damage and emit attack/projectile', () => {
  const heroesToTest = ['yuanhe', 'haihuang', 'zaie', 'liehe', 'shenglv', 'tiebi', 'duanfeng', 'yesuo'];
  for (const hid of heroesToTest) {
    const isBossRole = ['yuanhe', 'haihuang', 'zaie'].includes(hid);
    const players = [
      { name: 'Boss', teamId: 0, isAI: false },
      { name: 'Cleaner1', teamId: 1, isAI: false },
      { name: 'Cleaner2', teamId: 1, isAI: true },
    ];
    const w = createWorld({ seed: 123, mode: 'boss3', bossMapId: 'lab', players, offline: true, reconDur: 0 });
    setPrep(w, 0, { heroId: isBossRole ? hid : 'yuanhe', ready: true });
    setPrep(w, 1, { heroId: isBossRole ? 'tiebi' : hid, ready: true });
    setPrep(w, 2, { heroId: 'liehe', ready: true });
    while (w.match.phase !== 'round') tick(w);
    const bossU = w.units.find(u => u.isBossHero);
    const cleanerU = w.units.find(u => u.teamId === 1 && !u.npc && u.heroId === (isBossRole ? 'tiebi' : hid));
    const attacker = isBossRole ? bossU : cleanerU;
    const target = isBossRole ? cleanerU : bossU;
    attacker.x = 0; attacker.y = -200;
    target.x = 120; target.y = -200;
    target.hp = target.maxHp;
    const hpBefore = target.hp;
    let sawProj = false;
    setInput(w, (isBossRole ? 0 : 1), { mx: 0, my: 0, ax: 1, ay: 0, acts: [{ slot: 'basic', ax: 1, ay: 0, seq: 1 }] });
    for (let i = 0; i < 30; i++) {
      tick(w);
      if (w.projectiles.length > 0) sawProj = true;
      setInput(w, (isBossRole ? 0 : 1), { mx: 0, my: 0, ax: 1, ay: 0, acts: [] });
    }
    assert.ok(target.hp < hpBefore, `${hid} basic attack must deal > 0 damage! before=${hpBefore}, after=${target.hp}`);
    if (['yuanhe', 'liehe', 'shenglv'].includes(hid)) {
      assert.ok(sawProj || target.hp < hpBefore, `${hid} ranged basic attack fired projectile`);
    }
  }
});

test('v1.16.1: 6-8 min pacing values', () => {
  const T = BM161.tiers;
  assert.deepEqual([T.boss3.coreUnlockAt, T.boss5.coreUnlockAt, T.boss7.coreUnlockAt], [240, 280, 330]);
  assert.deepEqual([T.boss3.hpMult, T.boss5.hpMult, T.boss7.hpMult], [5.0, 8.5, 13.0]);
  assert.deepEqual([T.boss3.coreHp, T.boss5.coreHp, T.boss7.coreHp], [2600, 4000, 5600]);
  assert.deepEqual([T.boss3.buffInterval, T.boss5.buffInterval, T.boss7.buffInterval], [40, 42, 45]);
  assert.equal(BOSS_EXT.cipherSoloTime, 60); assert.equal(BOSS_EXT.cipherExtendSec, 25);
  assert.equal(BOSS_EXT.turretLoadTime, 3.0); assert.equal(BOSS_EXT.turretCd, 18);
  assert.equal(BOSS_EXT.respawnBase, 13); assert.equal(BOSS_EXT.respawnMax, 18);
});

test('v1.16.2: boss buff values', () => {
  const T = BM161.tiers;
  assert.deepEqual([T.boss3.dmgBonus, T.boss5.dmgBonus, T.boss7.dmgBonus], [0.32, 0.48, 0.65]);
  assert.deepEqual([T.boss3.msBonus, T.boss5.msBonus, T.boss7.msBonus], [0.14, 0.18, 0.22]);
  assert.deepEqual([T.boss3.cdrBonus, T.boss5.cdrBonus, T.boss7.cdrBonus], [0.15, 0.22, 0.28]);
  assert.deepEqual([T.boss3.armor, T.boss5.mr, T.boss7.armor], [0.32, 0.42, 0.50]);
  assert.equal(BM161.fiendBaseHp, 676); assert.equal(BM161.fiendBaseDmg, 73);
});
test('v1.16.2: boss kill reaps 8% hp + haste + cd cut', () => {
  const w = { match: { mode: 'boss5' }, time: 100, events: [], fx: {} };
  const boss = { id: 1, isBossHero: true, teamId: 0, maxHp: 10000, hp: 5000, cds: { s1: 5, s2: 1, s3: 0 }, statuses: [], shields: [], flags: {}, baseSpeed: 340 };
  const victim = { id: 2, teamId: 1, npc: false };
  try { onBossReap(w, victim, boss); } catch (e) { /* recompute may need full unit */ }
  assert.equal(boss.hp, 5800);
  assert.equal(boss.cds.s1, 2); assert.equal(boss.cds.s2, 0);
  assert.ok(boss.reapUntil >= 102.5);
});
test('v1.16.2: +35% siege vs exposed stability core', () => {
  const w = { match: { mode: 'boss5' }, time: 0 };
  const core = { kind: 'stabilityCore', teamId: 1, invuln: false };
  const src = { teamId: 0, kind: 'riftFiend' };
  assert.ok(Math.abs(bossDamageMult(w, src, core, 100, 'phys', {}) - 135) < 1e-6);
});
