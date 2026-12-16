'use strict';
// CAN connection manager: polls drivers, timestamps frames, batches them to the UI, runs periodic transmits.
const { hostNow } = require('./util');
const DRIVERS = { virtual: require('./virtual'), pcan: require('./pcan'), kvaser: require('./kvaser'), vector: require('./vector'), slcan: require('./slcan') };
const F_EXT = 1, F_RTR = 2, F_FD = 4, F_BRS = 8, F_ERR = 16, F_TX = 32, F_ESI = 64;
class CanManager {
  constructor(emit) { this.emit = emit; this.ch = new Map(); this.seq = 1; this.tx = new Map(); this.timer = null; }
  async list() {
    const out = [];
    for (const [k, d] of Object.entries(DRIVERS)) {
      try { out.push({ driver: k, label: d.label, ok: true, items: await d.list() }); }
      catch (e) { out.push({ driver: k, label: d.label, ok: false, error: /not installed|Cannot find|ENOENT|load/i.test(String(e.message)) ? 'Driver not installed' : String(e.message || e), items: [] }); }
    }
    return out;
  }
  async open(o) {
    const d = DRIVERS[o.driver]; if (!d) throw new Error('Unknown driver ' + o.driver);
    const dev = await d.open(o);
    const h = this.seq++;
    this.ch.set(h, { h, dev, o, buf: [], off: null, rx: 0, txn: 0, bits: 0, lastBits: 0, lastT: hostNow(), err: '' });
    this._start();
    return { handle: h, name: dev.name, fd: !!dev.fd };
  }
  async close(h) {
    const c = this.ch.get(h); if (!c) return true;
    this.ch.delete(h); for (const [k, t] of this.tx) if (t.h === h) this.tx.delete(k);
    try { await c.dev.close(); } catch (e) { }
    if (!this.ch.size) this._stop();
    return true;
  }
  async closeAll() { for (const h of [...this.ch.keys()]) await this.close(h); }
  _frameBits(f) { return f.fd ? 70 + f.len * 8 * (f.brs ? 0.25 : 1.1) : (f.ext ? 67 : 47) + f.len * 8 * 1.2; }
  _push(c, f, tx) {
    let t = hostNow();
    if (!tx && f.hw !== undefined && isFinite(f.hw)) { if (c.off === null || Math.abs(f.hw + c.off - t) > 1.5) c.off = t - f.hw; t = f.hw + c.off; }
    c.buf.push({ t, f, tx }); c.bits += this._frameBits(f);
    if (tx) c.txn++; else c.rx++;
  }
  send(h, frames) {
    const c = this.ch.get(h); if (!c) return { ok: false, error: 'Not connected' };
    if (c.o.listenOnly) return { ok: false, error: 'This channel is in listen-only mode' };
    let n = 0;
    try { for (const f of frames) { c.dev.write(f); this._push(c, f, true); n++; } } catch (e) { return { ok: false, sent: n, error: String(e.message || e) }; }
    return { ok: true, sent: n };
  }
  setPeriodic(h, list) { // [{key, period, frame}]
    for (const [k, t] of this.tx) if (t.h === h) this.tx.delete(k);
    const now = hostNow();
    for (const p of list || []) if (p.period > 0) this.tx.set(h + ':' + p.key, { h, period: p.period / 1000, next: now + p.period / 1000, frame: p.frame });
    return true;
  }
  _start() { if (this.timer) return; this.timer = setInterval(() => this._tick(), 1); this.flushT = setInterval(() => this._flush(), 25); this.statT = setInterval(() => this._status(), 500); }
  _stop() { clearInterval(this.timer); clearInterval(this.flushT); clearInterval(this.statT); this.timer = null; }
  _tick() {
    for (const c of this.ch.values()) {
      try { const fr = c.dev.read(2000); for (const f of fr) this._push(c, f, false); }
      catch (e) { if (c.err !== String(e.message)) { c.err = String(e.message); this.emit('can:event', { handle: c.h, level: 'error', message: c.err }); } }
    }
    if (this.tx.size) {
      const now = hostNow();
      for (const t of this.tx.values()) {
        if (now < t.next) continue;
        const c = this.ch.get(t.h); if (!c) continue;
        try { c.dev.write(t.frame); this._push(c, t.frame, true); } catch (e) { this.emit('can:event', { handle: c.h, level: 'error', message: 'Periodic send failed: ' + e.message }); }
        t.next += t.period; if (now - t.next > 0.5) t.next = now + t.period;
      }
    }
  }
  _flush() {
    let n = 0, dl = 0; for (const c of this.ch.values()) { n += c.buf.length; for (const x of c.buf) dl += x.f.len || 0; }
    if (!n) return;
    const b = { n, ts: new Float64Array(n), id: new Uint32Array(n), fl: new Uint8Array(n), ch: new Uint8Array(n), len: new Uint8Array(n), data: new Uint8Array(dl) };
    let i = 0, p = 0;
    for (const c of this.ch.values()) {
      for (const { t, f, tx } of c.buf) {
        b.ts[i] = t; b.id[i] = f.id >>> 0; b.ch[i] = c.o.ch || 1; const len = Math.min(64, f.len || 0); b.len[i] = len;
        b.fl[i] = (f.ext ? F_EXT : 0) | (f.rtr ? F_RTR : 0) | (f.fd ? F_FD : 0) | (f.brs ? F_BRS : 0) | (f.err ? F_ERR : 0) | (f.esi ? F_ESI : 0) | (tx ? F_TX : 0);
        for (let k = 0; k < len; k++) b.data[p++] = f.data[k] || 0;
        i++;
      }
      c.buf = [];
    }
    this.emit('can:frames', b);
  }
  _status() {
    const now = hostNow(), out = [];
    for (const c of this.ch.values()) {
      let s = { state: 'unknown' }; try { s = c.dev.status(); } catch (e) { }
      const dt = now - c.lastT || 1, load = c.o.bitrate ? Math.min(100, (c.bits - c.lastBits) / dt / c.o.bitrate * 100) : null;
      c.lastBits = c.bits; c.lastT = now;
      out.push({ handle: c.h, ...s, rx: c.rx, tx: c.txn, load });
    }
    this.emit('can:status', out);
  }
}
module.exports = { CanManager, DRIVERS };
