'use strict';
// Virtual buses (loopback between CANscope channels) and a simulated vehicle that sends demo traffic.
const { hostNow } = require('./util');
const buses = new Map();
const label = 'Virtual';
async function list() {
  return [
    { id: 'sim', name: 'Simulated vehicle — demo traffic (use with the demo database)', fd: true },
    { id: 'bus1', name: 'Virtual bus 1 — connects CANscope channels together', fd: true },
    { id: 'bus2', name: 'Virtual bus 2', fd: true },
  ];
}
// bit packers for the simulator
function putIntel(d, start, len, raw) { for (let i = 0; i < len; i++) { const p = start + i; if (Math.floor(raw / 2 ** i) % 2) d[p >> 3] |= 1 << (p & 7); } }
function putMoto(d, start, len, raw) { let p = start; for (let i = 0; i < len; i++) { if (Math.floor(raw / 2 ** (len - 1 - i)) % 2) d[p >> 3] |= 1 << (p & 7); p = (p & 7) === 0 ? p + 15 : p - 1; } }
const twos = (v, len) => v < 0 ? v + 2 ** len : v;
function simulator(push) {
  const t0 = hostNow(); let k = 0, cnt = 0, speed = 0;
  const prof = t => { const c = t % 60; if (c < 4) return 0; if (c < 18) return (c - 4) * 6.5; if (c < 34) return 91 + 4 * Math.sin(c); if (c < 44) return 91 - (c - 34) * 7.5; if (c < 52) return 16 + 10 * Math.sin(c / 2); return Math.max(0, 16 - (c - 52) * 4); };
  const gearOf = v => v < 0.5 ? 0 : v < 15 ? 3 : v < 30 ? 4 : v < 50 ? 5 : v < 70 ? 6 : v < 85 ? 7 : 8;
  const tick = () => {
    const t = hostNow() - t0; const target = prof(t); const acc = (target - speed) / 3.6 / 0.01 * 0.01; speed = target; const g = gearOf(speed);
    const rpm = g < 3 ? 780 + 20 * Math.sin(t * 3) : 780 + speed * [0, 0, 0, 95, 62, 44, 34, 28, 24][g];
    const thr = Math.max(0, Math.min(100, acc > 0 ? 18 + acc * 9 : 4)), brake = acc < -0.5 ? Math.min(200, -acc * 18) : 0;
    const hot = (t % 90) > 70 && (t % 90) < 74, coolant = Math.min(92, 40 + t * 1.2) + (hot ? 21 : 0);
    let d = new Uint8Array(8); putIntel(d, 0, 16, Math.round(rpm / 0.25)); putIntel(d, 16, 8, Math.round(thr / 0.4)); putIntel(d, 24, 8, Math.round(coolant + 40)); putIntel(d, 32, 8, Math.round(Math.min(100, 20 + thr * 0.8) / 0.5)); putIntel(d, 40, 1, hot ? 1 : 0);
    push({ id: 0xC0, len: 8, data: d });
    if (k % 2 === 0) {
      d = new Uint8Array(8); putMoto(d, 7, 16, Math.round(speed / 0.01)); putMoto(d, 23, 12, twos(Math.round(acc / 0.01), 12)); push({ id: 0x1A0, len: 8, data: d });
      d = new Uint8Array(8); putIntel(d, 0, 12, Math.round(brake / 0.1)); putIntel(d, 12, 1, brake > 120 ? 1 : 0); push({ id: 0x2B0, len: 8, data: d });
    }
    if (k % 5 === 0) {
      d = new Uint8Array(8); putIntel(d, 0, 4, g); putIntel(d, 8, 12, twos(Math.round((thr * 3.2 - brake) / 0.5), 12)); push({ id: 0x1F0, len: 8, data: d });
      d = new Uint8Array([0x02, 0x10, 0x03, 0xAA, cnt++ & 255, 0]); push({ id: 0x500, len: 6, data: d });
    }
    if (k % 10 === 0) {
      const cur = 15 + thr * 2.2 - brake * 0.3, v = 13.9 - cur * 0.004;
      d = new Uint8Array(8); putIntel(d, 0, 16, Math.round(v / 0.001)); putIntel(d, 16, 16, twos(Math.round(cur / 0.01), 16)); putIntel(d, 32, 8, Math.round((86 - t * 0.01) / 0.5)); putIntel(d, 40, 1, v < 13.05 ? 1 : 0); push({ id: 0x3E8, len: 8, data: d });
      d = new Uint8Array(8).fill(0xFF); const ws = Math.round(speed * 256); d[1] = ws & 255; d[2] = ws >> 8; push({ id: 0x18FEF100, ext: true, len: 8, data: d });
    }
    k++;
  };
  return setInterval(tick, 10);
}
async function open(o) {
  const bid = o.id || 'bus1';
  if (!buses.has(bid)) buses.set(bid, new Set());
  const bus = buses.get(bid);
  const dev = {
    name: bid === 'sim' ? 'Simulated vehicle' : 'Virtual ' + bid.replace('bus', 'bus '), fd: true, q: [],
    read(max) { return this.q.length ? this.q.splice(0, max || 1000) : []; },
    write(f) { for (const d of bus) if (d !== dev) d.q.push({ ...f, data: Uint8Array.from(f.data || []) }); return true; },
    status() { return { state: 'active', txErr: 0, rxErr: 0 }; },
    close() { bus.delete(dev); if (dev.timer) clearInterval(dev.timer); },
  };
  bus.add(dev);
  if (bid === 'sim') dev.timer = simulator(f => dev.q.length < 200000 && dev.q.push(f));
  return dev;
}
module.exports = { label, list, open };
