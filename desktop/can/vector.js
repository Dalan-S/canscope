'use strict';
// Vector interfaces (VN16xx, VN89xx, CANcaseXL, virtual) via the XL Driver Library (vxlapi64.dll). Classic CAN.
const { loadLib, ffi } = require('./util');
const label = 'Vector';
let L = null, drvOpen = false;
function lib() {
  if (L) return L;
  const k = ffi(), dll = loadLib(['vxlapi64.dll', 'C:\\Windows\\System32\\vxlapi64.dll', 'C:\\Program Files\\Vector XL Driver Library\\bin\\vxlapi64.dll']);
  const CanMsg = k.struct('s_xl_can_msg', { id: 'uint32', flags: 'uint16', dlc: 'uint16', res1: 'uint64', data: k.array('uint8', 8), res2: 'uint64' });
  const Ev = k.struct('XLevent', { tag: 'uint8', chanIndex: 'uint8', transId: 'uint16', portHandle: 'uint16', flags: 'uint8', reserved: 'uint8', timeStamp: 'uint64', msg: CanMsg });
  L = {
    Ev,
    OpenDriver: dll.func('int16 xlOpenDriver()'),
    CloseDriver: dll.func('int16 xlCloseDriver()'),
    Mask: dll.func('uint64 xlGetChannelMask(int hwType, int hwIndex, int hwChannel)'),
    OpenPort: dll.func('int16 xlOpenPort(_Out_ int32 *port, const char *app, uint64 access, _Inout_ uint64 *perm, uint32 rxQueue, uint32 ver, uint32 bus)'),
    Bitrate: dll.func('int16 xlCanSetChannelBitrate(int32 port, uint64 access, uint32 rate)'),
    Output: dll.func('int16 xlCanSetChannelOutput(int32 port, uint64 access, int mode)'),
    Activate: dll.func('int16 xlActivateChannel(int32 port, uint64 access, uint32 bus, uint32 flags)'),
    Deactivate: dll.func('int16 xlDeactivateChannel(int32 port, uint64 access)'),
    ClosePort: dll.func('int16 xlClosePort(int32 port)'),
    Receive: dll.func('int16 xlReceive(int32 port, _Inout_ uint32 *count, _Out_ XLevent *ev)'),
    Transmit: dll.func('int16 xlCanTransmit(int32 port, uint64 access, _Inout_ uint32 *count, XLevent *ev)'),
    ErrStr: dll.func('const char *xlGetErrorString(int16 err)'),
  };
  return L;
}
const chk = (st, what) => { if (st) { let s = ''; try { s = L.ErrStr(st); } catch (e) { } throw new Error(`Vector ${what}: ${s || st}`); } };
function driver() { const l = lib(); if (!drvOpen) { chk(l.OpenDriver(), 'open driver'); drvOpen = true; } return l; }
const HW = { 1: 'Virtual', 21: 'CANcaseXL', 25: 'CANboardXL', 29: 'VN2600', 39: 'VN3600', 41: 'VN7600', 45: 'VN8900', 47: 'VN2640', 55: 'VN1610', 57: 'VN1630', 59: 'VN1640', 61: 'VN8970', 63: 'VN1611', 67: 'VN7570', 73: 'VN7610', 77: 'VN4610', 79: 'VN5610' };
async function list() {
  const l = driver(), out = [];
  for (let t = 1; t < 128; t++) for (let i = 0; i < 4; i++) for (let c = 0; c < 8; c++) {
    const m = l.Mask(t, i, c); if (!m || m === 0n) continue;
    out.push({ id: `${t}:${i}:${c}`, name: `${HW[t] || 'Vector type ' + t} ${i + 1} — CH${c + 1}`, fd: false, mask: String(m) });
  }
  return out;
}
async function open(o) {
  const l = driver(); const [t, i, c] = String(o.id).split(':').map(Number);
  const access = BigInt(l.Mask(t, i, c)); if (!access) throw new Error('Vector channel not found');
  const port = [0], perm = [access];
  chk(l.OpenPort(port, 'CANscope', access, perm, 65536, 3, 1), 'open port');
  const p = port[0];
  try {
    if (BigInt(perm[0]) & access) chk(l.Bitrate(p, access, o.bitrate), 'set bit rate');
    chk(l.Output(p, access, o.listenOnly ? 0 : 1), 'set output');
    chk(l.Activate(p, access, 1, 8), 'activate');
  } catch (e) { l.ClosePort(p); throw e; }
  return {
    name: `${HW[t] || 'Vector'} ${i + 1} CH${c + 1}`, fd: false,
    read(max) {
      const out = [];
      for (let k = 0; k < (max || 1000); k++) {
        const n = [1], ev = {}; const st = l.Receive(p, n, ev);
        if (st === 10 || !n[0]) break; if (st) chk(st, 'receive');
        if (ev.tag !== 1) continue; // XL_RECEIVE_MSG
        const m = ev.msg, fl = m.flags; if (fl & 0x40) continue; // our own TX_COMPLETED echo
        const len = fl & 0x10 ? 0 : Math.min(8, m.dlc);
        out.push({ id: m.id & 0x1FFFFFFF, ext: !!(m.id & 0x80000000), rtr: !!(fl & 0x10), err: !!(fl & 0x01), len, data: Uint8Array.from(m.data).subarray(0, len), hw: Number(ev.timeStamp) / 1e9 });
      }
      return out;
    },
    write(f) { const data = new Array(8).fill(0); for (let k = 0; k < Math.min(8, f.len); k++) data[k] = f.data[k]; const n = [1]; chk(l.Transmit(p, access, n, { tag: 10, chanIndex: 0, transId: 0, portHandle: 0, flags: 0, reserved: 0, timeStamp: 0, msg: { id: (f.id | (f.ext ? 0x80000000 : 0)) >>> 0, flags: f.rtr ? 0x10 : 0, dlc: Math.min(8, f.len), res1: 0, data, res2: 0 } }), 'transmit'); return true; },
    status() { return { state: 'active', txErr: null, rxErr: null }; },
    close() { l.Deactivate(p, access); l.ClosePort(p); },
  };
}
module.exports = { label, list, open };
