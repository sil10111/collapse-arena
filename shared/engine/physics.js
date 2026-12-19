import { inSanctuaryOrGate } from './bossMap.js';
// 物理：扫掠圆碰撞（石柱 + 外墙）、单一位移仲裁器、单位分离
import { DT, norm } from './core.js';
import { recompute } from './statusSystem.js';

const SUBSTEP = 0.4; // 子步长 = 半径 * 0.4，保证不穿模
const GRID = 256;      // 大地图碰撞空间网格（每格预合并 3×3 邻格，查询零分配）
const EMPTY = [];
/** 附近的碰撞体（小地图直接返回全部） */
export function pillarsNear(map, x, y) {
  if (map.pillars.length < 48) return map.pillars;
  let g = map._pg;
  if (!g) {
    g = new Map();
    for (const p of map.pillars) {
      const cx = Math.floor(p.x / GRID), cy = Math.floor(p.y / GRID);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const k = (cx + i) * 4096 + (cy + j); let a = g.get(k); if (!a) g.set(k, a = []); a.push(p); }
    }
    Object.defineProperty(map, '_pg', { value: g, enumerable: false });
  }
  return g.get(Math.floor(x / GRID) * 4096 + Math.floor(y / GRID)) || EMPTY;
}

/** 清除碰撞空间网格缓存（动态门墙变化时调用） */
export function invalidatePillarGrid(map) { if (map && map._pg) delete map._pg; }

/** 点是否在矩形墙体内（含半径 r） */
export function hitsRectWall(map, x, y, r = 0) {
  const rw = map.rectWalls;
  if (!rw || !rw.length) return null;
  for (let i = 0; i < rw.length; i++) {
    const b = rw[i], hx = b.w * 0.5, hy = b.h * 0.5;
    const dx = Math.max(-hx, Math.min(hx, x - b.x));
    const dy = Math.max(-hy, Math.min(hy, y - b.y));
    const rx = x - (b.x + dx), ry = y - (b.y + dy);
    if (rx * rx + ry * ry < r * r - 1e-9 || (r === 0 && Math.abs(x - b.x) <= hx && Math.abs(y - b.y) <= hy)) return b;
  }
  return null;
}

/** 把圆推出石柱、矩形长墙/铁门并限制在外墙内；返回第一个接触信息 */
export function resolveStatic(map, u, r = u.radius) {
  let hit = null;
  const canSafe = !!(map.sanctuary && u.teamId === 1 && !u.isBossHero && !u.npc);
  for (let iter = 0; iter < 4; iter++) {
    let moved = false;
    for (const p of pillarsNear(map, u.x, u.y)) {
      const dx = u.x - p.x, dy = u.y - p.y;
      const d = Math.hypot(dx, dy);
      const min = p.r + r;
      if (d < min - 1e-9) {
        const nx = d > 1e-6 ? dx / d : 1, ny = d > 1e-6 ? dy / d : 0;
        u.x = p.x + nx * min; u.y = p.y + ny * min;
        if (!hit) hit = { kind: 'pillar', nx, ny, x: p.x + nx * p.r, y: p.y + ny * p.r };
        moved = true;
      }
    }
    if (map.rectWalls && map.rectWalls.length) {
      for (let i = 0; i < map.rectWalls.length; i++) {
        const b = map.rectWalls[i], hx = b.w * 0.5, hy = b.h * 0.5;
        const cx = Math.max(b.x - hx, Math.min(b.x + hx, u.x));
        const cy = Math.max(b.y - hy, Math.min(b.y + hy, u.y));
        const dx = u.x - cx, dy = u.y - cy;
        const d2 = dx * dx + dy * dy;
        if (d2 < r * r - 1e-9) {
          if (d2 > 1e-9) {
            const d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
            u.x = cx + nx * r; u.y = cy + ny * r;
            if (!hit) hit = { kind: 'pillar', nx, ny, x: cx, y: cy };
          } else {
            // 圆心在矩形内：推向最近边
            const ox = hx - Math.abs(u.x - b.x), oy = hy - Math.abs(u.y - b.y);
            if (ox < oy) {
              const sgn = u.x >= b.x ? 1 : -1;
              u.x = b.x + sgn * (hx + r);
              if (!hit) hit = { kind: 'pillar', nx: sgn, ny: 0, x: b.x + sgn * hx, y: u.y };
            } else {
              const sgn = u.y >= b.y ? 1 : -1;
              u.y = b.y + sgn * (hy + r);
              if (!hit) hit = { kind: 'pillar', nx: 0, ny: sgn, x: u.x, y: b.y + sgn * hy };
            }
          }
          moved = true;
        }
      }
    }
    if (map.rect) {                                       // 矩形外墙（3v3 / 5v5 / 实验室地图）
      const hw = map.rect.hw - r, hh = map.rect.hh - r;
      if (canSafe && map.sanctuary && inSanctuaryOrGate(u.x, u.y, map.sanctuary)) {
        // 实验室西南图外净化安全舱：清除者可经西壁气密通道自由进出
        const s = map.sanctuary;
        if (u.x < -map.rect.hw + r) {
          const ds = Math.hypot(u.x - s.x, u.y - s.y), ms = s.r - r;
          if (ds > ms && u.x < -map.rect.hw - 30) {
            const snx = (u.x - s.x) / ds, sny = (u.y - s.y) / ds;
            u.x = s.x + snx * ms; u.y = s.y + sny * ms; moved = true;
          } else if (u.x >= -map.rect.hw - 30 && Math.abs(u.y - s.gateY) > s.gateHalfW - r) {
            u.y = s.gateY + Math.sign(u.y - s.gateY) * (s.gateHalfW - r); moved = true;
          }
        }
      } else {
        if (u.x < -hw) { u.x = -hw; if (!hit) hit = { kind: 'wall', nx: 1, ny: 0, x: -map.rect.hw, y: u.y }; moved = true; }
        else if (u.x > hw) { u.x = hw; if (!hit) hit = { kind: 'wall', nx: -1, ny: 0, x: map.rect.hw, y: u.y }; moved = true; }
        if (u.y < -hh) { u.y = -hh; if (!hit) hit = { kind: 'wall', nx: 0, ny: 1, x: u.x, y: -map.rect.hh }; moved = true; }
        else if (u.y > hh) { u.y = hh; if (!hit) hit = { kind: 'wall', nx: 0, ny: -1, x: u.x, y: map.rect.hh }; moved = true; }
      }
      if (!moved) break;
      continue;
    }
    const d = Math.hypot(u.x, u.y);
    const max = map.radius - r;
    if (d > max + 1e-9) {
      if (canSafe && inSanctuaryOrGate(u.x, u.y, map.sanctuary)) {
        // 清除者在图外庇护所或门廊内：仅受庇护所外圆约束
        const s = map.sanctuary, ds = Math.hypot(u.x - s.x, u.y - s.y), ms = s.r - r;
        if (ds > ms && d > map.radius + 80) {
          const snx = (u.x - s.x) / ds, sny = (u.y - s.y) / ds;
          u.x = s.x + snx * ms; u.y = s.y + sny * ms;
          moved = true;
        }
      } else {
        const nx = u.x / d, ny = u.y / d;
        u.x = nx * max; u.y = ny * max;
        if (!hit) hit = { kind: 'wall', nx: -nx, ny: -ny, x: nx * map.radius, y: ny * map.radius };
        moved = true;
      }
    }
    if (map.sanctuary && !canSafe) {
      const s = map.sanctuary, ds = Math.hypot(u.x - s.x, u.y - s.y), minD = s.r + r + 2;
      if (ds < minD) {
        const nx = ds > 1e-4 ? (u.x - s.x) / ds : 0.707, ny = ds > 1e-4 ? (u.y - s.y) / ds : -0.707;
        u.x = s.x + nx * minD; u.y = s.y + ny * minD; moved = true;
      }
    }
    if (!moved) break;
  }
  return hit;
}

/** 点是否在场地边界内（圆形或矩形） */
export function inBounds(map, x, y, r, u) {
  if (map.rect) {
    if (Math.abs(x) <= map.rect.hw - r - 0.5 && Math.abs(y) <= map.rect.hh - r - 0.5) return true;
    if (map.sanctuary && u && u.teamId === 1 && !u.isBossHero && !u.npc && inSanctuaryOrGate(x, y, map.sanctuary)) return true;
    return false;
  }
  if (Math.hypot(x, y) <= map.radius - r - 0.5) return true;
  if (map.sanctuary && u && u.teamId === 1 && !u.isBossHero && !u.npc && inSanctuaryOrGate(x, y, map.sanctuary)) return true;
  return false;
}

/** 扫掠移动：拆分为小步并逐步解算碰撞 */
export function sweepMove(map, u, dx, dy, stopOnHit = false) {
  const dist = Math.hypot(dx, dy);
  if (!(dist > 1e-9)) return { hit: resolveStatic(map, u), moved: 0 };
  const steps = Math.max(1, Math.ceil(dist / (u.radius * SUBSTEP)));
  const sx = dx / steps, sy = dy / steps;
  let hit = null, moved = 0;
  for (let i = 0; i < steps; i++) {
    const ox = u.x, oy = u.y;
    u.x += sx; u.y += sy;
    const h = resolveStatic(map, u);
    moved += Math.hypot(u.x - ox, u.y - oy);
    if (h) { hit = hit || h; if (stopOnHit) break; }
  }
  return { hit, moved };
}

export const easeOut = s => 1 - (1 - s) * (1 - s);

/** 位移仲裁：强制位移（击退/牵引） > 技能突进 > 普通移动，每个单位每帧只取一种 */
export function arbiter(w) {
  for (const u of w.units) {
    if (u.dead || u.fixed || u.devouredById || u.spitFlight) continue;     // 建筑不动；体内 / 飞行中的位置由吞天机制驱动
    if (u.forced) { moveForced(w, u); continue; }
    if (u.dash) { moveDash(w, u); continue; }
    moveNormal(w, u);
  }
  separateUnits(w);
}

function endForced(w, u) {
  u.forced = null;
  u.statuses = u.statuses.filter(s => s.type !== 'knockback' && s.type !== 'pull');
  recompute(w, u);
}

/** 被击退撞上防御塔 / 水晶：视同撞墙 */
function hitStructure(w, u) {
  if (w.match.mode === '1v1') return null;
  for (const s of w.units) {
    if (!s.fixed || s.dead || s === u) continue;
    const dx = u.x - s.x, dy = u.y - s.y, d = Math.hypot(dx, dy), m = s.radius + u.radius;
    if (d < m && d > 1e-6) { const nx = dx / d, ny = dy / d; u.x = s.x + nx * m; u.y = s.y + ny * m; return { nx, ny, x: s.x + nx * s.radius, y: s.y + ny * s.radius, kind: 'tower' }; }
  }
  return null;
}

function moveForced(w, u) {
  const f = u.forced;
  const T = Math.max(f.dur, 1e-3);
  const t0 = f.t, t1 = Math.min(T, f.t + DT);
  f.t = t1;
  const delta = f.dist * (easeOut(t1 / T) - easeOut(t0 / T));
  const speed = delta / DT;
  if (delta > 1e-9) {
    const steps = Math.max(1, Math.ceil(delta / (u.radius * SUBSTEP)));
    const sx = f.dirX * delta / steps, sy = f.dirY * delta / steps;
    for (let i = 0; i < steps; i++) {
      u.x += sx; u.y += sy;
      const h = resolveStatic(w.map, u) || hitStructure(w, u);
      if (h) {
        const into = -(f.dirX * h.nx + f.dirY * h.ny);
        if (into > 0.2) {
          if (!f.slammed) {
            f.slammed = true;
            if (speed >= w.map.wallSlamMinSpeed) w.fx.onWallSlam(w, u, f, h, speed);
          }
          if (u.forced === f) endForced(w, u);
          return;
        }
      }
    }
  }
  if (f.t >= T - 1e-9 && u.forced === f) endForced(w, u);
}

function moveDash(w, u) {
  const d = u.dash;
  const ok = d.kind === 'lunge' ? u.flags.canMove : u.flags.canDash;
  if (!ok) { u.dash = null; w.fx.onDashEnd(w, u, true, d); return; }
  const step = Math.min(d.speed * DT, d.remaining);
  const x0 = u.x, y0 = u.y;
  if (d.air) {                                     // 天崩：空中越过障碍，落地再解算
    u.x += d.dirX * step; u.y += d.dirY * step; d.remaining -= step;
    if (!inBounds(w.map, u.x, u.y, u.radius)) { u.x -= d.dirX * step; u.y -= d.dirY * step; d.remaining = 0; }
    if (u.dash === d && d.remaining <= 0.01) { u.dash = null; w.fx.onDashEnd(w, u, false, d); }
    return;
  }
  if (d.ghost) {                                   // 霜牙掠影扑杀：穿越岩壁 / 石柱（落点由 onDashEnd 修正）
    u.x += d.dirX * step; u.y += d.dirY * step; d.remaining -= step;
    if (!inBounds(w.map, u.x, u.y, u.radius)) { u.x -= d.dirX * step; u.y -= d.dirY * step; d.remaining = 0; }
    if (d.sweep) w.fx.dashSweep(w, u, x0, y0, u.x, u.y, d);
    if (u.dash === d && d.remaining <= 0.01) { u.dash = null; w.fx.onDashEnd(w, u, false, d); }
    return;
  }
  const r = sweepMove(w.map, u, d.dirX * step, d.dirY * step, true);
  d.remaining -= step;
  if (d.sweep) w.fx.dashSweep(w, u, x0, y0, u.x, u.y, d);
  if (u.dash === d && (r.hit || d.remaining <= 0.01)) { if (r.hit && d.kind === 'rampageCharge') d.hitWall = true; u.dash = null; w.fx.onDashEnd(w, u, false, d); }
}

function moveNormal(w, u) {
  if (!u.flags.canMove) return;
  const mv = u.move;
  if (!mv || (mv.x === 0 && mv.y === 0)) return;
  const mult = u.cast ? (u.cast.moveMult ?? 1) : 1;
  const sp = u.flags.moveSpeed * mult;
  if (sp <= 0) return;
  sweepMove(w.map, u, mv.x * sp * DT, mv.y * sp * DT, false);
  if (!u.cast) u.facing = Math.atan2(mv.y, mv.x);
}

/** 单位之间的软分离（防止重叠），分离后重新解算静态碰撞 */
export function separateUnits(w) {
  const us = w.units;
  for (let i = 0; i < us.length; i++) {
    for (let j = i + 1; j < us.length; j++) {
      const a = us[i], b = us[j];
      if (a.dead || b.dead || a.devouredById || b.devouredById || a.spitFlight || b.spitFlight || (a.fixed && b.fixed) || a.returning || b.returning) continue;   // 脱战回家的野怪穿过单位
      const dx = b.x - a.x, dy = b.y - a.y;
      const min = a.radius + b.radius;
      if (dx > min || dx < -min || dy > min || dy < -min) continue;
      const d = Math.hypot(dx, dy);
      if (d < min) {
        const n = d > 1e-6 ? norm(dx, dy) : { x: 1, y: 0 };
        const ka = a.fixed ? 0 : b.fixed ? 1 : 0.5, kb = 1 - ka;
        a.x -= n.x * (min - d) * ka; a.y -= n.y * (min - d) * ka;
        b.x += n.x * (min - d) * kb; b.y += n.y * (min - d) * kb;
        resolveStatic(w.map, a); resolveStatic(w.map, b);
      }
    }
  }
}
