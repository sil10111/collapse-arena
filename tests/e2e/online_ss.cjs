// 在线 1v1：神圣射手 vs 断风（服务器权威引擎）。node tests/e2e/online_ss.cjs [wss url]
const WS = require('ws');
const url = process.argv[2] || 'wss://139.196.36.188:8443/moba/ws';
const a = new WS(url, { rejectUnauthorized: false }), b = new WS(url, { rejectUnauthorized: false });
let seq = 1; const send = (w, o) => w.readyState === 1 && w.send(JSON.stringify(o));
let mv = { x: 0, y: 0 }, aimV = { x: 1, y: 0 };
const input = (acts = []) => send(a, { type: 'input', mx: mv.x, my: mv.y, ax: aimV.x, ay: aimV.y, acts: acts.map(x => ({ ...x, seq: seq++ })) });
const ev = []; let phase = null, me = null, foe = null, mySlot = 0;
a.on('message', d => {
  const m = JSON.parse(d);
  if (m.type === 'room') send(b, { type: 'join', code: m.code });
  if (m.type === 'start') { mySlot = m.slot; send(a, { type: 'prep', heroId: 'shengshe', passiveId: 'holyChain', spellId: 'flash', ready: true }); }
  if (m.type === 'snap') { phase = m.s.ph; me = m.s.u.find(u => u.s === mySlot); foe = m.s.u.find(u => u.s !== mySlot); for (const e of m.ev || []) ev.push(e); }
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
  const R = { meHero: me.h, foeHero: foe.h };
  await approach(250, 340);
  let n = ev.length; let v = dirTo(); input([{ slot: 'basic', ax: v.x, ay: v.y }]); await waitEv(n, 'dmg', 2500);
  R.basic = { arrow: since(n).some(e => e.e === 'arrow'), dmg: since(n).filter(e => e.e === 'dmg' && e.u === foe.id).map(e => e.k + e.a) };
  n = ev.length; input([{ slot: 's1', ax: 0, ay: 0 }]); await waitEv(n, 'aegis', 2500);
  R.s1 = { aegis: since(n).some(e => e.e === 'aegis'), ag: me.ag, sh: me.sh };
  await sleep(300); n = ev.length; v = dirTo(); input([{ slot: 's3', ax: v.x, ay: v.y }]); await waitEv(n, 'beam', 3000);
  R.s3 = { beam: since(n).some(e => e.e === 'beam'), dmg: since(n).filter(e => e.e === 'dmg' && e.u === foe.id).map(e => e.k + e.a), mark: (foe.st || []).some(s => s[0] === 'holyMark') };
  await sleep(300); n = ev.length; v = dirTo(); input([{ slot: 's2', ax: -v.x, ay: -v.y }]); await waitEv(n, 'sigil', 3000);
  R.s2 = { leap: since(n).some(e => e.e === 'leap'), sigil: since(n).some(e => e.e === 'sigil') };
  R.phase = phase;
  const ok = R.meHero === 'shengshe' && R.basic.arrow && R.basic.dmg.length > 0 && R.s1.aegis && R.s3.beam && R.s3.dmg.some(x => x.startsWith('magic')) && R.s2.leap && R.s2.sigil;
  console.log(JSON.stringify({ ok, R }));
  a.close(); b.close(); process.exit(ok ? 0 : 1);
})();
