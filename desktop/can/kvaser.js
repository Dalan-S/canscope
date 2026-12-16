'use strict';
// Kvaser interfaces via CANlib (canlib32.dll, installed with the Kvaser drivers).
const { loadLib, ffi, cstr } = require('./util');
const label = 'Kvaser';
let L = null;
const BR = { 1000000: -1, 500000: -2, 250000: -3, 125000: -4, 100000: -5, 62500: -6, 50000: -7, 83333: -8, 10000: -9 };
const BRFD = { 500000: -1000, 1000000: -1001, 2000000: -1002, 4000000: -1003, 8000000: -1005 };
const F = { RTR: 1, STD: 2, EXT: 4, ERR: 0x20, TXACK: 0x40, FDF: 0x10000, BRS: 0x20000, ESI: 0x40000 };
function lib() {
  if (L) return L;
  const dll = loadLib(['canlib32.dll', 'C:\\Windows\\System32\\canlib32.dll']);
  L = {
    Init: dll.func('void __stdcall canInitializeLibrary()'),
    NumCh: dll.func('int __stdcall canGetNumberOfChannels(_Out_ int *n)'),
    ChData: dll.func('int __stdcall canGetChannelData(int ch, int item, _Out_ uint8_t *buf, size_t len)'),
    Open: dll.func('int __stdcall canOpenChannel(int ch, int flags)'),
    Params: dll.func('int __stdcall canSetBusParams(int h, long freq, unsigned int tseg1, unsigned int tseg2, unsigned int sjw, unsigned int noSamp, unsigned int sync)'),
    ParamsFd: dll.func('int __stdcall canSetBusParamsFd(int h, long freq, unsigned int tseg1, unsigned int tseg2, unsigned int sjw)'),
    Output: dll.func('int __stdcall canSetBusOutputControl(int h, unsigned int mode)'),
    On: dll.func('int __stdcall canBusOn(int h)'), Off: dll.func('int __stdcall canBusOff(int h)'), Close: dll.func('int __stdcall canClose(int h)'),
    Read: dll.func('int __stdcall canRead(int h, _Out_ long *id, _Out_ uint8_t *msg, _Out_ unsigned int *dlc, _Out_ unsigned int *flag, _Out_ unsigned long *time)'),
    Write: dll.func('int __stdcall canWrite(int h, long id, uint8_t *msg, unsigned int dlc, unsigned int flag)'),
    Status: dll.func('int __stdcall canReadStatus(int h, _Out_ unsigned long *flags)'),
    ErrCnt: dll.func('int __stdcall canReadErrorCounters(int h, _Out_ unsigned int *tx, _Out_ unsigned int *rx, _Out_ unsigned int *ovr)'),
    ErrText: dll.func('int __stdcall canGetErrorText(int st, _Out_ uint8_t *buf, unsigned int len)'),
  };
  L.Init();
  return L;
}
const errText = st => { try { const b = Buffer.alloc(256); lib().ErrText(st, b, 256); return 'Kvaser: ' + (cstr(b) || st); } catch (e) { return 'Kvaser error ' + st; } };
const chk = st => { if (st < 0) throw new Error(errText(st)); return st; };
async function list() {
  const l = lib(), n = [0]; chk(l.NumCh(n)); const out = [];
  for (let i = 0; i < n[0]; i++) {
    const b = Buffer.alloc(256); l.ChData(i, 13, b, 256); // canCHANNELDATA_CHANNEL_NAME
    const cap = Buffer.alloc(4); l.ChData(i, 1, cap, 4); // canCHANNELDATA_CHANNEL_CAP
    out.push({ id: i, name: cstr(b) || 'Kvaser channel ' + (i + 1), fd: !!(cap.readUInt32LE(0) & 0x80000) });
  }
  return out;
}
async function open(o) {
  const l = lib(), ch = +o.id;
  const h = chk(l.Open(ch, 0x20 | (o.fd ? 0x400 : 0))); // ACCEPT_VIRTUAL | CAN_FD
  try {
    const f = BR[o.bitrate]; if (f === undefined) throw new Error('Kvaser presets: 10k, 50k, 62.5k, 83.3k, 100k, 125k, 250k, 500k, 1M');
    chk(l.Params(h, f, 0, 0, 0, 0, 0));
    if (o.fd) { const fd = BRFD[o.dataBitrate || 2000000]; if (fd === undefined) throw new Error('Kvaser FD data rates: 500k, 1M, 2M, 4M, 8M'); chk(l.ParamsFd(h, fd, 0, 0, 0)); }
    chk(l.Output(h, o.listenOnly ? 1 : 4)); // SILENT : NORMAL
    chk(l.On(h));
  } catch (e) { l.Close(h); throw e; }
  return {
    name: 'Kvaser ' + (ch + 1), fd: !!o.fd,
    read(max) {
      const out = [], buf = Buffer.alloc(64);
      for (let i = 0; i < (max || 1000); i++) {
        const id = [0], dlc = [0], fl = [0], tm = [0];
        const st = l.Read(h, id, buf, dlc, fl, tm); if (st === -2) break; if (st < 0) throw new Error(errText(st));
        const g = fl[0]; if (g & F.TXACK) continue;
        const len = g & F.RTR ? 0 : Math.min(g & F.FDF ? 64 : 8, dlc[0]);
        out.push({ id: id[0] >>> 0, ext: !!(g & F.EXT), rtr: !!(g & F.RTR), fd: !!(g & F.FDF), brs: !!(g & F.BRS), esi: !!(g & F.ESI), err: !!(g & F.ERR), len, data: Uint8Array.from(buf.subarray(0, len)), hw: tm[0] / 1000 });
      }
      return out;
    },
    write(f) { const b = Buffer.alloc(64); for (let i = 0; i < f.len; i++) b[i] = f.data[i]; chk(l.Write(h, f.id, b, f.len, (f.ext ? F.EXT : F.STD) | (f.rtr ? F.RTR : 0) | (f.fd ? F.FDF : 0) | (f.brs ? F.BRS : 0))); return true; },
    status() { const s = [0], tx = [0], rx = [0], ov = [0]; l.Status(h, s); l.ErrCnt(h, tx, rx, ov); const v = s[0]; return { state: v & 2 ? 'busoff' : v & 1 ? 'passive' : v & 4 ? 'warning' : 'active', txErr: tx[0], rxErr: rx[0] }; },
    close() { l.Off(h); l.Close(h); },
  };
}
module.exports = { label, list, open };
