// 3v3 AI 对战模拟：node scripts/sim3v3.mjs [分钟] [局数]  —— 巅峰（队伍 0）vs 普通（队伍 1），每局交换阵营
import { createWorld, tick, setInput } from '../shared/engine/world.js';
import { createAI, aiThink } from '../shared/engine/ai.js';
import { HERO_LIST } from '../shared/config/heroes/index.js';
const MIN = +(process.argv[2] || 12), N = +(process.argv[3] || 4);
const res = [];
for (let g = 0; g < N; g++) {
  const peakTeam = g % 2;
  const players = Array.from({ length: 6 }, (_, s) => ({ name: 'P' + s, teamId: s < 3 ? 0 : 1, isAI: true }));
  const w = createWorld({ seed: 100 + g, mode: '3v3', players });
  const heroes = HERO_LIST.map(h => h.id);
  const ais = players.map((_, s) => createAI('normal', s, 50 + s + g * 9, { heroId: heroes[(s % 3 + g) % 5], peak: !process.env.NOPEAK && (s < 3 ? 0 : 1) === peakTeam }));
  const ev = { dragon: [0, 0], camps: [0, 0] };
  for (let t = 0; t < MIN * 60 * 30 && w.match.winner < 0; t++) {
    for (const ai of ais) setInput(w, ai.slot, aiThink(ai, w));
    tick(w);
    for (const e of w.events) { if (e.e === 'dragonKill') ev.dragon[e.tm]++; }
    w.events = [];
  }
  const m = w.match, items = w.players.map(p => p.items.length), gold = [0, 1].map(t => Math.round(w.players.filter(p => p.teamId === t).reduce((s, p) => s + (p.earned || 0), 0)));
  const struct = [0, 1].map(t => w.units.filter(u => u.structure && u.teamId === t && !u.dead).length);
  res.push({ g, peakTeam, winner: m.winner, t: Math.round(m.roundTime), kills: m.kills, dragon: ev.dragon, gold, struct, items, lv: w.players.map(p => p.lv) });
  console.log(JSON.stringify(res[res.length - 1]));
}
const pw = res.filter(r => r.winner === r.peakTeam).length, pl = res.filter(r => r.winner >= 0 && r.winner !== r.peakTeam).length;
const k = res.reduce((a, r) => [a[0] + r.kills[r.peakTeam], a[1] + r.kills[1 - r.peakTeam]], [0, 0]);
console.log('peak wins', pw, 'normal wins', pl, 'undecided', res.length - pw - pl, 'kills peak/normal', k.join('/'));
