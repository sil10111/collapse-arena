// 在线 1v1：吞天之兽 vs 断风（服务器权威引擎）。node tests/e2e/online_tt.cjs [wss url]
const WS = require('ws');
const url = process.argv[2] || 'wss://139.196.36.188:8443/moba/ws';
const a = new WS(url, { rejectUnauthorized: false }), b = new WS(url, { rejectUnauthorized: false });
let seq = 1; const send = (w, o) => w.readyState === 1 && w.send(JSON.stringify(o));
let mv = { x: 0, y: 0 }, aimV = { x: 1, y: 0 };
const input = (acts = []) => send(a, { type: 'input', mx: mv.x, my: mv.y, ax: aimV.x, ay: aimV.y, acts: acts.map(x => ({ ...x, seq: seq++ })) });
const ev = []; let phase = null, me = null, foe = null, mySlot = 0, heroes = null;
a.on('message', d => {
  const m = JSON.parse(d);
  if (m.type === 'room') send(b, { type: 'join', code: m.code });
  if (m.type === 'start') { mySlot = m.slot; send(a, { type: 'prep', heroId: 'tuntian', passiveId: 'gluttony', spellId: 'flash', ready: true }); }
  if (m.type === 'snap') {
    phase = m.s.ph; me = m.s.u.find(u => u.s === mySlot); foe = m.s.u.find(u => u.s !== mySlot);
    heroes = m.s.pl && m.s.pl.map(p => p.h);
    for (const e of m.ev || []) ev.push(e);
  }
});
b.on('message', d => { const m = JSON.parse(d); if (m.type === 'start') send(b, { type: 'prep', heroId: 'duanfeng', passiveId: 'stillWater', spellId: 'frenzy', ready: true }); });
a.on('open', () => send(a, { type: 'create' }));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const dist = () => Math.hypot(foe.x - me.x, foe.y - me.y);
const dirTo = () => { const d = dist() || 1; return { x: (foe.x - me.x) / d, y: (foe.y - me.y) / d }; };
const approach = async (lo, hi) => { for (let i = 0; i < 200; i++) { const d = dist(), v = dirTo(); aimV = v; if (d >= lo && d <= hi) break; mv = d > hi ? v : { x: -v.x, y: -v.y }; input(); await sleep(50); } mv = { x: 0, y: 0 }; input(); await sleep(80); };
const since = n => ev.slice(n);
const waitEv = async (n, name, ms) => { for (let i = 0; i < ms / 25 && !since(n).some(e => e.e === name); i++) await sleep(25); await sleep(100); };
(async () => {
  for (let i = 0; i < 400 && phase !== 'round'; i++) await sleep(100);
  if (!me) { console.log(JSON.stringify({ ok: false, err: 'no round', phase })); process.exit(1); }
  await sleep(200);
  const R = { heroes, meHero: me && me.h };
  const rs0 = me.rs; await sleep(1000); R.refine = { rs0, rs1: me.rs };
  // S1 蓄力 -> 松手
  await approach(90, 170);
  let n = ev.length; input([{ slot: 's1', ax: 0, ay: 0, ph: 'down' }]);
  for (let i = 0; i < 40 && !(me.c && me.c.k === 'chargeBlast'); i++) await sleep(20);
  R.chargeCast = me.c && [me.c.k, me.c.p];
  if (process.env.DBG) console.error('S1dbg', JSON.stringify({ d: dist(), c: me.c, cd: me.cd, st: me.st, evs: since(n).map(e => e.e + ':' + (e.u || '') + ':' + (e.slot || e.k || '')) }));
  await sleep(500); input([{ slot: 's1', ax: 0, ay: 0, ph: 'up' }]); await waitEv(n, 'roar', 2500);
  R.s1 = { roar: since(n).filter(e => e.e === 'roar').map(e => +e.k.toFixed(2)), foeHit: since(n).some(e => e.e === 'dmg' && e.u === foe.id) };
  // S2 舌袭 -> 吞噬 -> 吐出
  await sleep(300); await approach(200, 380);
  n = ev.length; const v = dirTo(); input([{ slot: 's2', ax: v.x, ay: v.y }]);
  for (let i = 0; i < 40 && !me.dt; i++) await sleep(50);
  await sleep(500);
  R.devour = { tongueHit: since(n).some(e => e.e === 'tongueHit'), devour: since(n).some(e => e.e === 'devour'), meDt: me.dt, foeDv: foe.dv, rsDrain: me.rs };
  n = ev.length; input([{ slot: 's2', ax: -v.x, ay: -v.y }]); await waitEv(n, 'spitLand', 2500);
  R.spit = { spit: since(n).filter(e => e.e === 'spit').map(e => e.m), land: since(n).some(e => e.e === 'spitLand'), meDt: me.dt, foeDv: foe.dv };
  // 取消蓄力
  for (let i = 0; i < 120 && me.cd.s1 > 0.02; i++) await sleep(100); await sleep(150); n = ev.length;
  input([{ slot: 's1', ax: 0, ay: 0, ph: 'down' }]); await sleep(300); input([{ slot: 's1', ax: 0, ay: 0, ph: 'cancel' }]); await waitEv(n, 'chargeCancel', 2500);
  R.cancel = since(n).some(e => e.e === 'chargeCancel');
  // S3 吐息
  for (let i = 0; i < 80 && me.rs < 1.2; i++) await sleep(100);
  await approach(80, 200); n = ev.length; const w = dirTo(); const rsBefore = me.rs || 0;
  input([{ slot: 's3', ax: w.x, ay: w.y }]); await waitEv(n, 'flameEnd', 4000);
  R.s3 = { rsBefore: +rsBefore.toFixed(2), cast: since(n).filter(e => e.e === 'cast' && e.slot === 's3').map(e => e.wd), burn: since(n).some(e => e.e === 'dmg' && e.k === 'burn'), flameEnd: since(n).some(e => e.e === 'flameEnd') };
  R.phase = phase;
  const ok = R.meHero === 'tuntian' && R.refine.rs1 > R.refine.rs0 && R.chargeCast && R.chargeCast[0] === 'chargeBlast' && R.s1.roar.length === 1 && R.devour.devour && R.devour.foeDv && R.spit.spit.length === 1 && R.spit.land && !R.spit.foeDv && R.cancel && R.s3.cast.length === 1 && R.s3.burn && R.s3.flameEnd;
  console.log(JSON.stringify({ ok, R }));
  a.close(); b.close(); process.exit(ok ? 0 : 1);
})();
