// 5v5 峡谷冒烟模拟：node scripts/sim5v5.mjs [分钟] [局数] —— 队伍 0 普通人机 vs 队伍 1 巅峰人机；检查卡死 / 崩溃 / 野怪与双坑
import { createWorld, tick, setInput } from '../shared/engine/world.js';
import { createAI, aiThink, fillHeroFor } from '../shared/engine/ai.js';
const MIN = +(process.argv[2] || 8), N = +(process.argv[3] || 1);
for (let g = 0; g < N; g++) {
  const players = Array.from({ length: 10 }, (_, s) => ({ name: 'P' + s, teamId: s < 5 ? 0 : 1, isAI: true }));
  const w = createWorld({ seed: 500 + g, mode: '5v5', players });
  const ais = players.map((_, s) => createAI('normal', s, 70 + s + g * 11, { heroId: fillHeroFor('5v5', s), peak: s >= 5 }));
  const ev = {}, still = new Map(), stuck = new Set(), t0 = performance.now(); let maxTick = 0;
  for (let t = 0; t < MIN * 60 * 30 && w.match.winner < 0; t++) {
    for (const ai of ais) setInput(w, ai.slot, aiThink(ai, w));
    const a = performance.now(); tick(w); maxTick = Math.max(maxTick, performance.now() - a);
    for (const e of w.events) ev[e.e] = (ev[e.e] || 0) + 1;
    w.events = [];
    if (t % 30 === 0 && w.match.phase === 'round') for (const u of w.units) {
      if (u.npc || u.dead || u.recall) { still.delete(u.id); continue; }
      const p = still.get(u.id), fx = Math.hypot(u.x + (u.teamId ? -2850 : 2850), u.y - (u.teamId ? -2850 : 2850));
      if (p && Math.hypot(p.x - u.x, p.y - u.y) < 20 && fx > 500) { p.n++; if (p.n >= 12) stuck.add(u.heroId + '@' + Math.round(u.x) + ',' + Math.round(u.y)); }
      else still.set(u.id, { x: u.x, y: u.y, n: 0 });
    }
  }
  const m = w.match, st = t => w.units.filter(u => u.structure && u.teamId === t);
  console.log(JSON.stringify({ g, winner: m.winner, t: Math.round(m.roundTime), kills: m.kills, towersLeft: [st(0).length, st(1).length], minions: w.units.filter(u => u.kind === 'minion').length,
    lanes: [...new Set(w.units.filter(u => u.kind === 'minion').map(u => u.lane))].join('/'), lv: w.players.map(p => p.lv).join(','), items: w.players.map(p => p.items.length).join(','),
    ev: ['dragonKill', 'heraldKill', 'campClear', 'mobSplit', 'buffGet', 'crabZone', 'brushIn', 'bossEnrage', 'structDown', 'kill', 'mobAtk', 'dragonCast'].map(k => k + ':' + (ev[k] || 0)).join(' '),
    stuck: [...stuck].slice(0, 8), msPerTickAvg: Math.round((performance.now() - t0) / Math.max(1, w.tick) * 100) / 100, maxTickMs: Math.round(maxTick) }));
}
