import { createWorld, tick, setInput, drainEvents } from '../shared/engine/world.js';
import { startRound } from '../shared/engine/matchFlow.js';
let seq = 1;
export function duel({ seed = 1, passives = ['windMomentum', 'windMomentum'], augs = [[], []] } = {}) {
  const w = createWorld({ seed });
  w.players.forEach((p, i) => { p.passiveId = passives[i]; p.ready = true; p.augments = augs[i].slice(); });
  startRound(w);
  w.match.phase = 'round';
  const [a, b] = w.units;
  drainEvents(w);
  return { w, a, b };
}
export function run(w, n = 1) { for (let i = 0; i < n; i++) tick(w); }
export function place(u, x, y, facing = 0) { u.x = x; u.y = y; u.facing = facing; }
export function cast(w, u, slot, ax = 0, ay = 0) { setInput(w, u.playerSlot, { mx: 0, my: 0, ax, ay, acts: [{ slot, ax, ay, seq: seq++ }] }); }
export function move(w, u, mx, my) { setInput(w, u.playerSlot, { mx, my, ax: mx, ay: my, acts: [] }); }
export function events(w, type) { return w.events.filter(e => e.e === type); }
export const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
