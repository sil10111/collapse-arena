// 在线 1v1：服务器权威引擎上验证闪现不打断技能。node tests/e2e/online_flash.cjs [wss url]
const WS = require('ws');
const url = process.argv[2] && process.argv[2].startsWith('ws') ? process.argv[2] : 'wss://139.196.36.188:8443/moba/ws';
const ONLY = process.argv.slice(2).find(x => !x.startsWith('ws')) || '';
const a = new WS(url, { rejectUnauthorized: false }), b = new WS(url, { rejectUnauthorized: false });
let seq = 1; const send = (w, o) => w.readyState === 1 && w.send(JSON.stringify(o));
const input = acts => send(a, { type: 'input', mx: 0, my: 0, ax: 1, ay: 0, acts: acts.map(x => ({ ...x, seq: seq++ })) });
const ev = []; let phase = null, me = null, mySlot = 0, results = {}, step = 0, t0 = 0;
a.on('message', d => {
  const m = JSON.parse(d);
  if (m.type === 'room') send(b, { type: 'join', code: m.code });
  if (m.type === 'start') { mySlot = m.slot; send(a, { type: 'prep', passiveId: 'windMomentum', spellId: 'flash', ready: true }); }
  if (m.type === 'snap') {
    phase = m.s.ph; me = m.s.u.find(u => u.s === mySlot);
    for (const e of m.ev || []) ev.push(e);
  }
});
b.on('message', d => { const m = JSON.parse(d); if (m.type === 'start') send(b, { type: 'prep', passiveId: 'stillWater', spellId: 'frenzy', ready: true }); });
a.on('open', () => send(a, { type: 'create' }));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const mine = e => me && e.u === me.id;
const since = n => ev.slice(n).filter(mine);
(async () => {
  for (let i = 0; i < 400 && phase !== 'round'; i++) await sleep(100);
  await sleep(300);
  const plan = [
    ['s3_sameTick', async () => input([{ slot: 's3', ax: 1, ay: 0 }, { slot: 'sp', ax: 0, ay: 1 }])],
    ['s3_windup', async () => { input([{ slot: 's3', ax: 1, ay: 0 }]); await sleep(120); input([{ slot: 'sp', ax: 0, ay: 1 }]); }],
    ['s1_windup', async () => { input([{ slot: 's1', ax: 1, ay: 0 }]); await sleep(40); input([{ slot: 'sp', ax: 0, ay: 1 }]); }],
    ['s1_dash', async () => { input([{ slot: 's1', ax: 1, ay: 0 }]); await sleep(200); input([{ slot: 'sp', ax: 0, ay: 1 }]); }],
    ['s2_stance', async () => { input([{ slot: 's2', ax: 0, ay: 0 }]); await sleep(250); input([{ slot: 'sp', ax: 0, ay: 1 }]); }],
    ['basic_windup', async () => { input([{ slot: 'basic', ax: 1, ay: 0 }]); await sleep(40); input([{ slot: 'sp', ax: 0, ay: 1 }]); }],
  ];
  for (const [name, fn] of plan.filter(p => !ONLY || p[0] === ONLY)) {
    const n = ev.length; await fn(); await sleep(1500);
    const es = since(n);
    results[name] = { flash: es.filter(e => e.e === 'flash').length, redirect: es.filter(e => e.e === 'redirect').map(e => e.slot), interrupt: es.filter(e => e.e === 'interrupt').length,
      cast: es.filter(e => e.e === 'cast').map(e => e.slot), wave: es.filter(e => e.e === 'wave').length, dash: es.filter(e => e.e === 'dash').length, slash: es.filter(e => e.e === 'slash').length, swing: es.filter(e => e.e === 'swing').length };
    // 等冷却结束（闪现 22s；技能冷却自然结束），并确认仍在回合中
    for (let i = 0; i < 260 && me && me.cd.sp > 0.05; i++) await sleep(100);
    if (phase !== 'round') { results.phaseLeft = phase; break; }
    await sleep(200);
  }
  const R = results;
  const ok = !R.phaseLeft && Object.keys(R).length > 0 && Object.entries(R).every(([k, r]) => r.flash === 1 && r.interrupt === 0 &&
    (k.startsWith('s3') ? r.wave === 1 : k.startsWith('s1') ? (r.dash === 1 && r.redirect.includes('s1')) : k.startsWith('s2') ? r.slash >= 1 : r.swing >= 1));
  console.log(JSON.stringify({ ok, results }, null, 1));
  a.close(); b.close(); process.exit(ok ? 0 : 1);
})();
