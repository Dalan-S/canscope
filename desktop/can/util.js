'use strict';
// shared helpers for CAN drivers
const DLC2LEN = [0, 1, 2, 3, 4, 5, 6, 7, 8, 12, 16, 20, 24, 32, 48, 64];
const len2dlc = n => { for (let i = 0; i < 16; i++) if (DLC2LEN[i] >= n) return i; return 15; };
const hostNow = () => (performance.timeOrigin + performance.now()) / 1000; // epoch seconds, µs resolution
let koffi = null;
function ffi() { if (!koffi) { try { koffi = require('koffi'); } catch (e) { throw new Error('Native bridge (koffi) missing — rebuild the app with BUILD.bat'); } } return koffi; }
function loadLib(names) { // try several DLL names / locations
  const k = ffi(); let last;
  for (const n of names) { try { return k.load(n); } catch (e) { last = e; } }
  const err = new Error('driver not installed'); err.cause = last; throw err;
}
const cstr = buf => { const i = buf.indexOf(0); return buf.toString('latin1', 0, i < 0 ? buf.length : i).trim(); };
// bit-timing for CAN FD controllers given a clock (Hz): returns {brp,tseg1,tseg2,sjw} with ~80% (nominal) / 75% (data) sample point
function timing(clock, rate, target, sp) {
  let best = null;
  for (let brp = 1; brp <= 64; brp++) { const tq = clock / (brp * rate); if (Math.abs(tq - Math.round(tq)) > 1e-6) continue; const n = Math.round(tq); if (n < 8 || n > 400) continue; const score = Math.abs(n - target); if (!best || score < best.score) best = { brp, n, score }; }
  if (!best) throw new Error(`Bit rate ${rate} is not reachable with a ${clock / 1e6} MHz clock`);
  const tseg2 = Math.max(1, Math.round(best.n * (1 - sp))), tseg1 = best.n - 1 - tseg2;
  return { brp: best.brp, tseg1, tseg2, sjw: Math.min(tseg2, 16) };
}
module.exports = { DLC2LEN, len2dlc, hostNow, ffi, loadLib, cstr, timing };
