// 在线 1v1 脚本化验证：两个 WS 客户端 -> 房间 -> 选择小技能 -> 对局中释放小技能
const WS = require('ws');
const url = process.argv[2] || 'wss://139.196.36.188:8443/moba/ws';
const a = new WS(url, { rejectUnauthorized: false }), b = new WS(url, { rejectUnauthorized: false });
const res = { snaps: 0, spellsSeen: [], events: new Set(), plSp: null, started: false };
let seq = 1;
const send = (w, o) => w.send(JSON.stringify(o));
a.on('message', d => {
  const m = JSON.parse(d);
  if (m.type === 'welcome') send(a, { type: 'create' });
  if (m.type === 'room') send(b, { type: 'join', code: m.code });
  if (m.type === 'start') { res.started = true; send(a, { type: 'prep', passiveId: 'windMomentum', spellId: 'sprint', ready: true }); }
  if (m.type === 'snap') {
    res.snaps++; res.plSp = m.s.pl.map(p => p.sp);
    for (const e of m.ev) { res.events.add(e.e); if (e.e === 'spell') res.spellsSeen.push(e.id); }
    if (m.s.ph === 'round' && !res.cast) { res.cast = true; send(a, { type: 'input', mx: 0, my: 0, ax: 1, ay: 0, acts: [{ slot: 'sp', ax: 0, ay: 0, seq: seq++ }] }); send(b, { type: 'input', mx: 0, my: 0, ax: -1, ay: 0, acts: [{ slot: 'sp', ax: -1, ay: 0, seq: seq++ }] }); }
  }
});
b.on('message', d => { const m = JSON.parse(d); if (m.type === 'start') send(b, { type: 'prep', passiveId: 'stillWater', spellId: 'flash', ready: true }); });
setTimeout(() => { const ok = res.started && res.snaps > 20 && res.plSp && res.plSp[0] === 'sprint' && res.plSp[1] === 'flash' && res.spellsSeen.includes('sprint') && res.spellsSeen.includes('flash'); console.log(JSON.stringify({ ok, snaps: res.snaps, plSp: res.plSp, spellsSeen: res.spellsSeen })); a.close(); b.close(); process.exit(ok ? 0 : 1); }, 9000);
