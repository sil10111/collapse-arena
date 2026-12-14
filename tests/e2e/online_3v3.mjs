// 在线 3v3 冒烟测试：node tests/e2e/online_3v3.mjs ws://localhost:3299/ws
import WebSocket from 'ws';
const url = process.argv[2] || 'ws://localhost:3299/ws';
const mk = name => new Promise(res => { const ws = new WebSocket(url, { rejectUnauthorized: false }); const c = { ws, msgs: [], last: null }; ws.on('message', d => { const m = JSON.parse(d); if (m.type === 'snap') c.last = m.s; else c.msgs.push(m); }); ws.on('open', () => { ws.send(JSON.stringify({ type: 'hello', name })); res(c); }); });
const wait = (c, pred, ms = 15000) => new Promise((res, rej) => { const t0 = Date.now(); const iv = setInterval(() => { const m = pred(c); if (m) { clearInterval(iv); res(m); } else if (Date.now() - t0 > ms) { clearInterval(iv); rej(new Error('timeout')); } }, 50); });
const send = (c, o) => c.ws.send(JSON.stringify(o));
const A = await mk('A'), B = await mk('B');
send(A, { type: 'create', mode: '3v3' });
const room = await wait(A, c => c.msgs.find(m => m.type === 'room'));
send(B, { type: 'join', code: room.code });
await wait(A, c => c.msgs.find(m => m.type === 'room' && m.n === 2));
send(B, { type: 'startRoom' });           // 非房主：应被忽略
await new Promise(r => setTimeout(r, 300));
const early = B.msgs.find(m => m.type === 'start');
send(A, { type: 'startRoom' });
const sa = await wait(A, c => c.msgs.find(m => m.type === 'start')), sb = await wait(B, c => c.msgs.find(m => m.type === 'start'));
for (const [c, s] of [[A, sa], [B, sb]]) send(c, { type: 'prep', heroId: 'duanfeng', passiveId: 'windMomentum', spellId: 'flash', ready: true });
await wait(A, c => c.last && c.last.ph === 'round', 30000);
const g0 = A.last.pl[sa.slot].g;
send(A, { type: 'shop', op: 'buy', id: 'longSword' });
await wait(A, c => c.last.pl[sa.slot].it.includes('longSword'), 5000);
await new Promise(r => setTimeout(r, 6000));
const s = A.last;
B.ws.close();
await new Promise(r => setTimeout(r, 1500));
const ai = A.last.pl[sb.slot].ai;
console.log(JSON.stringify({ code: room.code, slots: [sa.slot, sb.slot], teams: [sa.team, sb.team], mode: sa.mode, earlyIgnored: !early, g0, items: s.pl[sa.slot].it, npcs: s.n.length, minions: s.n.filter(n => n[1] < 3).length, heroes: s.u.length, snapBytes: JSON.stringify(s).length, bLeftTakenByAI: ai }));
A.ws.close(); process.exit(0);
