// 3v3 AI 对战模拟：node scripts/sim3v3.mjs [分钟] [局数]  —— 巅峰（队伍 0）vs 普通（队伍 1），每局交换阵营；NOPEAK=1 为 普通 vs 普通 基准
import { createWorld, tick, setInput } from '../shared/engine/world.js';
import { createAI, aiThink, peakLineup } from '../shared/engine/ai.js';
import { HERO_LIST } from '../shared/config/heroes/index.js';
const MIN = +(process.argv[2] || 12), N = +(process.argv[3] || 4);
const res = [];
const agg = { win: 0, loss: 0, und: 0, killsA: 0, killsB: 0, twTaken: 0, twLost: 0, crysTaken: 0, crysLost: 0, structHpA: 0, structHpB: 0, dragonA: 0, dragonB: 0, ptsA: 0, ptsB: 0 };
for (let g = 0; g < N; g++) {
  const peakTeam = g % 2, nT = 1 - peakTeam;
  const players = Array.from({ length: 6 }, (_, s) => ({ name: 'P' + s, teamId: s < 3 ? 0 : 1, isAI: true }));
  const w = createWorld({ seed: 100 + g, mode: '3v3', players });
  const heroes = HERO_LIST.map(h => h.id);
  const lineup = peakLineup([], g);
  const isPeak = s => !process.env.NOPEAK && (s < 3 ? 0 : 1) === peakTeam;
  const ais = players.map((_, s) => createAI('normal', s, 50 + s + g * 9, { heroId: isPeak(s) ? lineup[s % 3] : heroes[(s % 3 + g * 3) % heroes.length], peak: isPeak(s) }));
  const ev = { dragon: [0, 0], jg: [0, 0], buff: [0, 0] };
  for (let t = 0; t < MIN * 60 * 30 && w.match.winner < 0; t++) {
    for (const ai of ais) setInput(w, ai.slot, aiThink(ai, w));
    tick(w);
    for (const e of w.events) {
      if (e.e === 'dragonKill') ev.dragon[e.tm]++;
      if (e.e === 'buffGet') { const u = w.units.find(x => x.id === e.u); if (u) ev.buff[u.teamId]++; }
      if (e.e === 'ndeath' && e.tm === 2 && e.k !== 'dragon') { /* 野怪击杀 */ ev.jg[2]++; }
    }
    w.events = [];
  }
  const m = w.match;
  const st = t => w.units.filter(u => u.structure && u.teamId === t);
  const towersDown = t => 4 - st(t).filter(u => u.kind === 'tower').length;
  const crysDown = t => st(t).some(u => u.kind === 'crystal') ? 0 : 1;
  const shp = t => Math.round(st(t).reduce((s, u) => s + u.hp / u.maxHp, 0) * 100) / 100;
  const A = peakTeam;
  const r = { g, A, winner: m.winner, t: Math.round(m.roundTime), kills: [m.kills[A], m.kills[nT]], dragon: [ev.dragon[A], ev.dragon[nT]], buffs: [ev.buff[A], ev.buff[nT]], heroes: [A, nT].map(t => w.players.filter(p => p.teamId === t).map(p => p.heroId).join('/')),
    twTaken: towersDown(nT), twLost: towersDown(A), crysTaken: crysDown(nT), crysLost: crysDown(A), structHp: [shp(A), shp(nT)], items: w.players.map(p => p.items.length) };
  res.push(r);
  console.log(JSON.stringify(r));
  if (m.winner === A) agg.win++; else if (m.winner >= 0) agg.loss++; else agg.und++;
  agg.killsA += r.kills[0]; agg.killsB += r.kills[1]; agg.twTaken += r.twTaken; agg.twLost += r.twLost; agg.crysTaken += r.crysTaken; agg.crysLost += r.crysLost;
  agg.structHpA += r.structHp[0]; agg.structHpB += r.structHp[1]; agg.dragonA += r.dragon[0]; agg.dragonB += r.dragon[1];
}
console.log((process.env.NOPEAK ? 'BASELINE normal-vs-normal (A=team0)' : 'peak(A) vs normal(B)'), JSON.stringify(agg));
