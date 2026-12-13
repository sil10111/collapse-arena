// WebSocket 连接管理：自动重连、心跳测延迟
import { C2S, S2C } from '../shared/protocol.js';

export function resolveServerUrl() {
  const q = new URLSearchParams(location.search).get('server');
  if (q) return q;
  if (location.hostname.endsWith('github.io')) return 'wss://139.196.36.188:8443/moba/ws';
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  return `${proto}://${location.host}/ws`;
}

export class Net {
  constructor(url) {
    this.url = url; this.ws = null; this.status = 'idle'; this.rtt = 0; this.handlers = new Map();
    this.retry = 0; this.onStatus = null; this.pingTimer = null; this.closedByUser = false; this.everConnected = false;
  }
  connect() {
    this.closedByUser = false;
    this.setStatus('connecting');
    let ws;
    try { ws = new WebSocket(this.url); } catch (e) { this.setStatus('error'); this.scheduleRetry(); return; }
    this.ws = ws;
    ws.onopen = () => {
      this.retry = 0; this.everConnected = true; this.setStatus('open');
      this.send({ type: C2S.HELLO, name: localStorage.getItem('ca.name') || '' });
      this.ping();
      clearInterval(this.pingTimer);
      this.pingTimer = setInterval(() => this.ping(), 2000);
    };
    ws.onmessage = ev => {
      let msg; try { msg = JSON.parse(ev.data); } catch { return; }
      if (msg.type === S2C.PONG) { const r = performance.now() - msg.t; this.rtt = this.rtt ? this.rtt * 0.7 + r * 0.3 : r; }
      const hs = this.handlers.get(msg.type);
      if (hs) for (const h of hs) h(msg);
      const all = this.handlers.get('*');
      if (all) for (const h of all) h(msg);
    };
    ws.onclose = () => {
      clearInterval(this.pingTimer);
      if (this.ws !== ws) return;
      this.ws = null;
      this.setStatus('closed');
      if (!this.closedByUser) this.scheduleRetry();
    };
    ws.onerror = () => {};
  }
  scheduleRetry() {
    const d = Math.min(15000, 1000 * Math.pow(1.6, this.retry++));
    setTimeout(() => { if (!this.ws && !this.closedByUser) this.connect(); }, d);
  }
  setStatus(s) { this.status = s; if (this.onStatus) this.onStatus(s); }
  ping() { this.send({ type: C2S.PING, t: performance.now() }); }
  get open() { return this.ws && this.ws.readyState === 1; }
  send(obj) { if (this.open) { this.ws.send(JSON.stringify(obj)); return true; } return false; }
  on(type, fn) { if (!this.handlers.has(type)) this.handlers.set(type, []); this.handlers.get(type).push(fn); }
}
