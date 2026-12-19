// 崩塌角斗场 —— 轻量权威服务端（Node.js + ws）
// 路由：/api/health 与 /moba/api/health；WebSocket：/ws 与 /moba/ws
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { createWorld, tick, snapshot, drainEvents, setInput, TICK_RATE } from '../shared/engine/world.js';
import { setPrep, pickAugment, rerollAugment, forfeit } from '../shared/engine/matchFlow.js';
import { createAI, aiThink, fillHeroFor, bossFillHero } from '../shared/engine/ai.js';
import { isBossMode, bossTierOf, pickBossBuff } from '../shared/engine/bossMode.js';
import { buyItem, sellItem } from '../shared/engine/lane.js';
import { HERO_LIST } from '../shared/config/heroes/index.js';
import { C2S, S2C, ERRORS, RULES, PROTOCOL_VERSION, GAME_VERSION, normBestOf } from '../shared/protocol.js';

const PORT = +(process.env.PORT || 3200);
const HOST = process.env.HOST || '127.0.0.1';
const STATIC = process.env.STATIC === '1';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MAX_CONN = 400, MAX_ROOMS = 150;
const started = Date.now();

const clients = new Set();
const rooms = new Map();          // code -> Room
let queueWaiting = null;          // 快速匹配等待者
let nextClientId = 1;

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };

function health() {
  const mu = process.memoryUsage();
  return { ok: true, name: 'collapse-arena', version: GAME_VERSION, protocol: PROTOCOL_VERSION, uptime: Math.round((Date.now() - started) / 1000),
    clients: clients.size, rooms: rooms.size, matches: [...rooms.values()].filter(r => r.world).length,
    rssMB: Math.round(mu.rss / 1048576 * 10) / 10, heapMB: Math.round(mu.heapUsed / 1048576 * 10) / 10 };
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  if (p === '/api/health' || p === '/moba/api/health') {
    res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'cache-control': 'no-store' });
    res.end(JSON.stringify(health()));
    return;
  }
  if (STATIC && req.method === 'GET') {
    let rel = p === '/' ? '/client/index.html' : p.startsWith('/shared/') ? p : '/client' + p;
    const file = path.normalize(path.join(ROOT, rel));
    if (file.startsWith(ROOT) && fs.existsSync(file) && fs.statSync(file).isFile()) {
      res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
      fs.createReadStream(file).pipe(res);
      return;
    }
  }
  res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
  res.end('not found');
});

const wss = new WebSocketServer({ noServer: true, maxPayload: 4096, perMessageDeflate: false });
server.on('upgrade', (req, socket, head) => {
  const p = new URL(req.url, 'http://x').pathname;
  if ((p !== '/ws' && p !== '/moba/ws') || clients.size >= MAX_CONN) { socket.destroy(); return; }
  wss.handleUpgrade(req, socket, head, ws => wss.emit('connection', ws, req));
});

function send(ws, obj) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj)); }
function sendErr(ws, msg) { send(ws, { type: S2C.ERROR, msg }); }
function cleanName(s) { return String(s || '').replace(/[^\p{L}\p{N}_\- ]/gu, '').trim().slice(0, 12) || null; }

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function newCode() {
  for (let i = 0; i < 50; i++) {
    let c = ''; for (let j = 0; j < 4; j++) c += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    if (!rooms.has(c)) return c;
  }
  return null;
}

class Room {
  constructor(code, host, bo = 3, mode = '1v1', opts = {}) { this.mode = (mode === '3v3' || mode === '5v5' || isBossMode(mode)) ? mode : '1v1'; this.size = isBossMode(this.mode) ? bossTierOf(this.mode).players : (this.mode === '5v5' ? 10 : this.mode === '3v3' ? 6 : 2); this.peakAI = !!opts.peakAI; this.bossMapId = isBossMode(this.mode) ? normBossMap(opts.bossMapId) : null; this.bossClient = isBossMode(this.mode) && opts.wantBoss ? host : null; this.ais = []; this.bo = normBestOf(bo); this.code = code; this.members = [host]; this.world = null; this.ended = false; this.endAt = 0; host.room = this; }
  start() {
    const seed = (Math.random() * 2 ** 31) >>> 0;
    if (isBossMode(this.mode)) return this.startBoss(seed);
    if (this.mode !== '1v1') return this.startTeam(seed);
    this.world = createWorld({ seed, bestOf: this.bo, players: this.members.map((c, i) => ({ name: c.name || ('玩家' + (i + 1)) })) });
    this.members.forEach((c, i) => {
      c.slot = i;
      send(c.ws, { type: S2C.START, slot: i, team: this.world.players[i].teamId, code: this.code, bo: this.bo, seed, names: this.members.map(m => m.name || '玩家') });
    });
    this.lastSnap = -1;
  }
  /** Boss 模式（3/5/7 人）：slot 0 为 Boss（team 0），其余为清除者（team 1），空位由普通/巅峰 AI 优先用专属英雄补齐 */
  startBoss(seed) {
    const N = this.size;
    const bossHuman = this.bossClient && this.members.includes(this.bossClient) ? this.bossClient : null;
    const humans = new Map();
    if (bossHuman) { bossHuman.slot = 0; humans.set(0, bossHuman); }
    let nextS = 1;
    for (const c of this.members) {
      if (c === bossHuman) continue;
      if (nextS < N) { c.slot = nextS; humans.set(nextS++, c); }
    }
    const players = Array.from({ length: N }, (_, s) => {
      const c = humans.get(s);
      return c ? { name: c.name || ('玩家' + (s + 1)), teamId: s === 0 ? 0 : 1 } : { name: (this.peakAI ? '巅峰AI · ' : 'AI · ') + (s + 1), teamId: s === 0 ? 0 : 1, isAI: true };
    });
    this.world = createWorld({ seed, mode: this.mode, bossMapId: this.bossMapId, players, offline: false, peakAI: this.peakAI });
    this.ais = [];
    const used = new Set();
    for (let s = 0; s < N; s++) {
      if (!humans.has(s)) {
        const hid = bossFillHero(s === 0, used, seed + s * 17);
        this.ais.push(createAI(this.peakAI ? 'hard' : 'normal', s, seed + 31 * s, { heroId: hid, peak: this.peakAI }));
      }
    }
    for (const c of this.members) send(c.ws, { type: S2C.START, slot: c.slot, team: this.world.players[c.slot].teamId, code: this.code, mode: this.mode, bossMapId: this.bossMapId, peakAI: this.peakAI, seed, names: players.map(p => p.name) });
    this.lastSnap = -1;
  }
  /** 3v3 / 5v5：真人按 0,n,1,n+1… 交替入队，空位由 AI 补齐（5v5 按分路职责选英雄） */
  startTeam(seed) {
    const N = this.size, n = N / 2, order = Array.from({ length: N }, (_, i) => (i % 2 ? n + (i >> 1) : i >> 1)), humans = new Map();
    this.members.forEach((c, i) => { c.slot = order[i]; humans.set(order[i], c); });
    const players = Array.from({ length: N }, (_, s) => {
      const c = humans.get(s);
      return c ? { name: c.name || ('玩家' + (s + 1)), teamId: s < n ? 0 : 1 } : { name: 'AI · ' + (s + 1), teamId: s < n ? 0 : 1, isAI: true };
    });
    this.world = createWorld({ seed, mode: this.mode, players });
    this.ais = [];
    for (let s = 0; s < N; s++) if (!humans.has(s)) this.ais.push(createAI('normal', s, seed + 31 * s, { heroId: fillHeroFor(this.mode, s, HERO_LIST) }));
    for (const c of this.members) send(c.ws, { type: S2C.START, slot: c.slot, team: this.world.players[c.slot].teamId, code: this.code, mode: this.mode, seed, names: players.map(p => p.name) });
    this.lastSnap = -1;
  }
  lobbyInfo() { for (const c of this.members) send(c.ws, { type: S2C.ROOM, code: this.code, mode: this.mode, bossMapId: this.bossMapId, bo: this.bo, n: this.members.length, max: this.size, host: c === this.members[0], peakAI: this.peakAI, isBoss: c === this.bossClient, hasBoss: !!this.bossClient }); }
  step() {
    const w = this.world;
    if (!w) return;
    for (const ai of this.ais) setInput(w, ai.slot, aiThink(ai, w));
    tick(w);
    const snapIdx = Math.floor(w.tick * RULES.snapshotRate / TICK_RATE);
    if (snapIdx !== this.lastSnap) {
      this.lastSnap = snapIdx;
      const msg = JSON.stringify({ type: S2C.SNAP, s: snapshot(w), ev: drainEvents(w) });
      for (const c of this.members) if (c.ws.readyState === 1) c.ws.send(msg);
    }
    if (w.match.phase === 'matchEnd' && !this.ended) { this.ended = true; this.endAt = Date.now() + 8000; }
  }
  leave(client, reason = 'left') {
    const idx = this.members.indexOf(client);
    if (idx < 0) return;
    client.room = null;
    if (this.mode !== '1v1') {                       // 3v3 / 5v5：离开者由 AI 接管；房间内无人则销毁
      this.members.splice(idx, 1);
      if (this.world && !this.ended && this.members.length) {
        const p = this.world.players[client.slot]; p.isAI = true; p.name = 'AI · ' + (client.slot + 1);
        this.ais.push(createAI('normal', client.slot, client.slot * 97 + 5, { heroId: p.heroId }));
        this.ais[this.ais.length - 1].heroPicked = true;
      }
      if (!this.members.length) this.destroy(); else if (!this.world) this.lobbyInfo();
      return;
    }
    if (this.world && !this.ended) {
      forfeit(this.world, this.world.players[client.slot].teamId, reason);
      for (const c of this.members) if (c !== client) send(c.ws, { type: S2C.OPP_LEFT });
      this.step();
      this.ended = true; this.endAt = Date.now() + 3000;
    }
    this.members.splice(idx, 1);
    if (!this.members.length || !this.world) this.destroy();
  }
  destroy() { for (const c of this.members) c.room = null; this.members = []; rooms.delete(this.code); }
}

function leaveAll(client, reason) {
  if (queueWaiting === client) queueWaiting = null;
  if (client.room) client.room.leave(client, reason);
}

function handle(client, msg) {
  const ws = client.ws;
  switch (msg.type) {
    case C2S.HELLO: client.name = cleanName(msg.name) || client.name; break;
    case C2S.PING: send(ws, { type: S2C.PONG, t: msg.t, st: Date.now() }); break;
    case C2S.QUEUE: {
      if (msg.mode && msg.mode !== '1v1') return sendErr(ws, ERRORS.MODE_CLOSED);
      leaveAll(client);
      if (queueWaiting && queueWaiting !== client && queueWaiting.ws.readyState === 1) {
        if (rooms.size >= MAX_ROOMS) return sendErr(ws, ERRORS.SERVER_FULL);
        const other = queueWaiting; queueWaiting = null;
        const code = newCode();
        const room = new Room(code, other); room.members.push(client); client.room = room;
        rooms.set(code, room); room.start();
      } else { queueWaiting = client; send(ws, { type: S2C.QUEUED }); }
      break;
    }
    case C2S.CANCEL: leaveAll(client); send(ws, { type: S2C.CANCELLED }); break;
    case C2S.CREATE: {
      leaveAll(client);
      if (rooms.size >= MAX_ROOMS) return sendErr(ws, ERRORS.SERVER_FULL);
      const code = newCode();
      if (!code) return sendErr(ws, ERRORS.SERVER_FULL);
      const room = new Room(code, client, normBestOf(msg.bo), msg.mode, { peakAI: !!msg.peakAI, wantBoss: !!msg.wantBoss, bossMapId: msg.bossMapId });
      rooms.set(code, room);
      room.lobbyInfo();
      break;
    }
    case C2S.JOIN: {
      const code = String(msg.code || '').toUpperCase();
      if (!/^[A-Z0-9]{4}$/.test(code)) return sendErr(ws, ERRORS.BAD_CODE);
      const room = rooms.get(code);
      if (!room || room.world) return sendErr(ws, ERRORS.ROOM_NOT_FOUND);
      if (room.members.includes(client)) return;
      if (room.members.length >= room.size) return sendErr(ws, ERRORS.ROOM_FULL);
      leaveAll(client);
      room.members.push(client); client.room = room;
      if (room.mode !== '1v1') { room.lobbyInfo(); if (room.members.length >= room.size) room.start(); }
      else room.start();
      break;
    }
    case C2S.LEAVE: leaveAll(client); break;
    case C2S.START_ROOM: { const r = client.room; if (r && r.mode !== '1v1' && !r.world && r.members[0] === client) r.start(); break; }
    case C2S.SHOP: {
      const w = client.room?.world; if (!w || w.match.mode === '1v1') break;
      if (msg.op === 'buy') buyItem(w, client.slot, String(msg.id)); else if (msg.op === 'sell') sellItem(w, client.slot, msg.idx | 0);
      break;
    }
    case C2S.PREP: if (client.room?.world) setPrep(client.room.world, client.slot, { heroId: msg.heroId, passiveId: msg.passiveId, spellId: msg.spellId, tacId: msg.tacId, ready: msg.ready }); break;
    case C2S.PICK_BOSS_BUFF: if (client.room?.world) pickBossBuff(client.room.world, client.slot, String(msg.id)); break;
    case C2S.BOSS_ROLE: { const r = client.room; if (r && isBossMode(r.mode) && !r.world) { if (msg.wantBoss) { if (!r.bossClient || r.bossClient === client) r.bossClient = client; } else if (r.bossClient === client) r.bossClient = null; r.lobbyInfo(); } break; }
    case C2S.AUG_PICK: if (client.room?.world) pickAugment(client.room.world, client.slot, String(msg.id)); break;
    case C2S.AUG_REROLL: if (client.room?.world) rerollAugment(client.room.world, client.slot); break;
    case C2S.INPUT: {
      const w = client.room?.world;
      if (!w) return;
      const num = v => (Number.isFinite(+v) ? Math.max(-1e3, Math.min(1e3, +v)) : 0);
      const acts = Array.isArray(msg.acts) ? msg.acts.slice(0, 6).map(a => ({ slot: String(a.slot), ax: num(a.ax), ay: num(a.ay), seq: a.seq | 0, ph: ['down', 'up', 'cancel'].includes(a.ph) ? a.ph : undefined })) : [];
      setInput(w, client.slot, { mx: num(msg.mx), my: num(msg.my), ax: num(msg.ax), ay: num(msg.ay), acts });
      break;
    }
  }
}

wss.on('connection', ws => {
  const client = { id: nextClientId++, ws, name: null, room: null, slot: 0, alive: true, budget: 120 };
  clients.add(client);
  send(ws, { type: S2C.WELCOME, id: client.id, v: PROTOCOL_VERSION, game: GAME_VERSION });
  ws.on('pong', () => { client.alive = true; });
  ws.on('message', data => {
    if (--client.budget < 0) return;                 // 简单限流：每秒约 120 条
    let msg; try { msg = JSON.parse(data); } catch { return; }
    if (msg && typeof msg.type === 'string') { try { handle(client, msg); } catch (e) { console.error('handle error', e); } }
  });
  ws.on('close', () => { leaveAll(client, 'left'); clients.delete(client); });
  ws.on('error', () => {});
});

// 固定 30Hz 主循环（带漂移补偿）
const STEP = 1000 / TICK_RATE;
let last = performance.now(), acc = 0;
setInterval(() => {
  const now = performance.now();
  acc += Math.min(250, now - last); last = now;
  while (acc >= STEP) {
    acc -= STEP;
    for (const room of rooms.values()) {
      try { room.step(); } catch (e) { console.error('room step error', room.code, e); room.destroy(); }
      if (room.ended && Date.now() > room.endAt) room.destroy();
    }
  }
}, STEP / 2);

setInterval(() => { for (const c of clients) c.budget = 120; }, 1000);
setInterval(() => {
  for (const c of clients) { if (!c.alive) { c.ws.terminate(); continue; } c.alive = false; try { c.ws.ping(); } catch {} }
  for (const room of rooms.values()) if (!room.world && room.members.every(m => m.ws.readyState !== 1)) room.destroy();
}, 20000);

server.listen(PORT, HOST, () => console.log(`[collapse-arena] listening on ${HOST}:${PORT}${STATIC ? ' (static)' : ''}`));
