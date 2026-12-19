// 大地图寻路（3v3 / 5v5 / 实验室）：网格路点 + A*（支持圆形石柱与矩形长墙/铁门），结果按 AI 缓存，开销极低
const STEP = 110, PAD = 26;
const grids = new WeakMap();

export function invalidateNavGrid(map) { if (map) grids.delete(map); }

function segHitsAABB(ax, ay, bx, by, rx, ry, hx, hy) {
  const dx = bx - ax, dy = by - ay;
  let t0 = 0, t1 = 1;
  const clip = (p, q) => {
    if (Math.abs(p) < 1e-9) return q >= 0;
    const t = q / p;
    if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; }
    else { if (t < t0) return false; if (t < t1) t1 = t; }
    return true;
  };
  return clip(-dx, ax - (rx - hx)) && clip(dx, (rx + hx) - ax) && clip(-dy, ay - (ry - hy)) && clip(dy, (ry + hy) - ay);
}

export function segClear(map, ax, ay, bx, by, pad = PAD) {
  const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1;
  const x0 = Math.min(ax, bx) - 200, x1 = Math.max(ax, bx) + 200, y0 = Math.min(ay, by) - 200, y1 = Math.max(ay, by) + 200;
  for (const p of map.pillars) {
    if (p.x < x0 || p.x > x1 || p.y < y0 || p.y > y1) continue;
    let t = ((p.x - ax) * dx + (p.y - ay) * dy) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = ax + dx * t - p.x, qy = ay + dy * t - p.y, r = p.r + pad;
    if (qx * qx + qy * qy < r * r) return false;
  }
  if (map.rectWalls && map.rectWalls.length) {
    for (let i = 0; i < map.rectWalls.length; i++) {
      const b = map.rectWalls[i];
      if (segHitsAABB(ax, ay, bx, by, b.x, b.y, b.w * 0.5 + pad, b.h * 0.5 + pad)) return false;
    }
  }
  return true;
}

function grid(map) {
  let g = grids.get(map); if (g) return g;
  const R = map.rect; if (!R) return { nodes: [] };
  const step = R.hw >= 2500 && map.rectWalls ? 140 : STEP;
  const nodes = [], idx = new Map();
  const rw = map.rectWalls || [];
  const padE = map.rectWalls ? 80 : 60;
  for (let x = -R.hw + padE; x <= R.hw - padE; x += step) for (let y = -R.hh + padE; y <= R.hh - padE; y += step) {
    if (map.pillars.some(p => (p.x - x) ** 2 + (p.y - y) ** 2 < (p.r + PAD + 6) ** 2)) continue;
    let hitR = false;
    for (let i = 0; i < rw.length; i++) {
      const b = rw[i];
      if (Math.abs(x - b.x) < b.w * 0.5 + PAD + 6 && Math.abs(y - b.y) < b.h * 0.5 + PAD + 6) { hitR = true; break; }
    }
    if (hitR) continue;
    idx.set(Math.round(x) + ',' + Math.round(y), nodes.length); nodes.push({ x, y, nb: [] });
  }
  for (const n of nodes) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    if (!i && !j) continue;
    const k = idx.get(Math.round(n.x + i * step) + ',' + Math.round(n.y + j * step));
    if (k !== undefined && segClear(map, n.x, n.y, nodes[k].x, nodes[k].y)) n.nb.push(k);
  }
  g = { nodes, step }; grids.set(map, g); return g;
}

function nearest(map, nodes, step, x, y) {
  let best = -1, bd = Infinity;
  const lim = (step * 3) ** 2;
  for (let i = 0; i < nodes.length; i++) { const n = nodes[i], d = (n.x - x) ** 2 + (n.y - y) ** 2; if (d < bd && d < lim && segClear(map, x, y, n.x, n.y, PAD - 8)) { bd = d; best = i; } }
  return best;
}

export function findPath(map, from, to) {
  const { nodes, step } = grid(map);
  if (!nodes.length) return null;
  const s = nearest(map, nodes, step, from.x, from.y), e = nearest(map, nodes, step, to.x, to.y);
  if (s < 0 || e < 0) return null;
  const gS = new Float64Array(nodes.length).fill(Infinity), prev = new Int32Array(nodes.length).fill(-1), done = new Uint8Array(nodes.length);
  const h = i => Math.hypot(nodes[i].x - nodes[e].x, nodes[i].y - nodes[e].y);
  const open = [s]; gS[s] = 0;
  while (open.length) {
    let bi = 0, bf = Infinity; for (let i = 0; i < open.length; i++) { const f = gS[open[i]] + h(open[i]); if (f < bf) { bf = f; bi = i; } }
    const c = open[bi]; open[bi] = open[open.length - 1]; open.pop();
    if (c === e) break; if (done[c]) continue; done[c] = 1;
    for (const k of nodes[c].nb) { const d = gS[c] + Math.hypot(nodes[k].x - nodes[c].x, nodes[k].y - nodes[c].y); if (d < gS[k]) { gS[k] = d; prev[k] = c; open.push(k); } }
  }
  if (prev[e] < 0 && e !== s) return null;
  const path = []; for (let c = e; c >= 0; c = prev[c]) path.push(nodes[c]); path.reverse(); path.push({ x: to.x, y: to.y });
  return path;
}

/** 返回朝 pt 前进时应当瞄准的下一个可见路点（直线通畅时就是 pt 本身） */
export function navPoint(w, ai, me, pt) {
  const map = w.map; if (!map || ((!map.pillars || !map.pillars.length) && (!map.rectWalls || !map.rectWalls.length))) return pt;
  if (segClear(map, me.x, me.y, pt.x, pt.y, me.radius + 4)) { ai._nav = null; return pt; }
  const N = ai._nav;
  if (!N || w.tick >= N.until || Math.hypot(N.tx - pt.x, N.ty - pt.y) > 120) {
    ai._nav = { tx: pt.x, ty: pt.y, until: w.tick + 15, path: findPath(map, me, pt) };
  }
  const path = ai._nav.path; if (!path) return pt;
  let best = null;
  for (let i = 0; i < Math.min(path.length, 10); i++) if (segClear(map, me.x, me.y, path[i].x, path[i].y, me.radius + 2)) best = path[i];
  return best || path[0];
}
