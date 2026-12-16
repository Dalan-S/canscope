'use strict';
// PEAK-System PCAN interfaces via PCANBasic.dll (installed with the PEAK driver).
const { loadLib, ffi, cstr, len2dlc, DLC2LEN, timing } = require('./util');
const label = 'PEAK PCAN';
let L = null;
const BAUD = { 1000000: 0x0014, 800000: 0x0016, 500000: 0x001C, 250000: 0x011C, 125000: 0x031C, 100000: 0x432F, 95000: 0xC34E, 83333: 0x852B, 50000: 0x472F, 47000: 0x1414, 33333: 0x8B2F, 20000: 0x532F, 10000: 0x672F, 5000: 0x7F7F };
const CHANNELS = [];
for (let i = 1; i <= 16; i++) CHANNELS.push([i <= 8 ? 0x50 + i : 0x500 + i, 'PCAN-USB ' + i]);
for (let i = 1; i <= 16; i++) CHANNELS.push([i <= 8 ? 0x40 + i : 0x400 + i, 'PCAN-PCI ' + i]);
for (let i = 1; i <= 16; i++) CHANNELS.push([0x800 + i, 'PCAN-LAN ' + i]);
const ERR = { QRCVEMPTY: 0x20, BUSLIGHT: 0x4, BUSHEAVY: 0x8, BUSPASSIVE: 0x40000, BUSOFF: 0x10 };
function lib() {
  if (L) return L;
  const k = ffi(), dll = loadLib(['PCANBasic.dll', 'C:\\Windows\\System32\\PCANBasic.dll']);
  const Msg = k.struct('TPCANMsg', { ID: 'uint32', MSGTYPE: 'uint8', LEN: 'uint8', DATA: k.array('uint8', 8) });
  const Ts = k.struct('TPCANTimestamp', { millis: 'uint32', millis_overflow: 'uint16', micros: 'uint16' });
  const MsgFD = k.struct('TPCANMsgFD', { ID: 'uint32', MSGTYPE: 'uint8', DLC: 'uint8', DATA: k.array('uint8', 64) });
  L = {
    Msg, MsgFD,
    Initialize: dll.func('uint32 __stdcall CAN_Initialize(uint16 ch, uint16 btr, uint8 hwType, uint32 ioPort, uint16 irq)'),
    InitializeFD: dll.func('uint32 __stdcall CAN_InitializeFD(uint16 ch, const char *bitrate)'),
    Uninitialize: dll.func('uint32 __stdcall CAN_Uninitialize(uint16 ch)'),
    Read: dll.func('uint32 __stdcall CAN_Read(uint16 ch, _Out_ TPCANMsg *msg, _Out_ TPCANTimestamp *ts)'),
    ReadFD: dll.func('uint32 __stdcall CAN_ReadFD(uint16 ch, _Out_ TPCANMsgFD *msg, _Out_ uint64_t *ts)'),
    Write: dll.func('uint32 __stdcall CAN_Write(uint16 ch, TPCANMsg *msg)'),
    WriteFD: dll.func('uint32 __stdcall CAN_WriteFD(uint16 ch, TPCANMsgFD *msg)'),
    GetStatus: dll.func('uint32 __stdcall CAN_GetStatus(uint16 ch)'),
    GetValue: dll.func('uint32 __stdcall CAN_GetValue(uint16 ch, uint8 param, _Out_ uint8_t *buf, uint32 len)'),
    SetValue: dll.func('uint32 __stdcall CAN_SetValue(uint16 ch, uint8 param, uint8_t *buf, uint32 len)'),
    ErrText: dll.func('uint32 __stdcall CAN_GetErrorText(uint32 err, uint16 lang, _Out_ uint8_t *buf)'),
  };
  return L;
}
const errText = st => { try { const b = Buffer.alloc(256); lib().ErrText(st, 0x09, b); return cstr(b) || ('PCAN error 0x' + st.toString(16)); } catch (e) { return 'PCAN error 0x' + st.toString(16); } };
const getU32 = (ch, p) => { const b = Buffer.alloc(4); const st = lib().GetValue(ch, p, b, 4); return st ? null : b.readUInt32LE(0); };
async function list() {
  const l = lib(), out = [];
  for (const [ch, name] of CHANNELS) {
    const cond = getU32(ch, 0x0D); // PCAN_CHANNEL_CONDITION: 1 available, 2 occupied
    if (!cond) continue;
    const feat = getU32(ch, 0x16) || 0; // PCAN_CHANNEL_FEATURES, bit0 = FD capable
    let dev = ''; try { const b = Buffer.alloc(256); if (!l.GetValue(ch, 0x0A, b, 256)) dev = cstr(b); } catch (e) { } // PCAN_HARDWARE_NAME
    out.push({ id: ch, name: `${name}${dev ? ' — ' + dev : ''}${cond === 2 ? ' (in use by another program)' : ''}`, fd: !!(feat & 1), busy: cond === 2 });
  }
  return out;
}
function fdString(nominal, data) { // 80 MHz clock
  const n = timing(80e6, nominal, 80, 0.8), d = timing(80e6, data, 20, 0.75);
  return `f_clock_mhz=80, nom_brp=${n.brp}, nom_tseg1=${n.tseg1}, nom_tseg2=${n.tseg2}, nom_sjw=${n.sjw}, data_brp=${d.brp}, data_tseg1=${d.tseg1}, data_tseg2=${d.tseg2}, data_sjw=${d.sjw}`;
}
async function open(o) {
  const l = lib(), ch = +o.id;
  if (o.listenOnly) { const b = Buffer.alloc(4); b.writeUInt32LE(1); l.SetValue(ch, 0x08, b, 4); } // PCAN_LISTEN_ONLY
  let st;
  if (o.fd) st = l.InitializeFD(ch, fdString(o.bitrate, o.dataBitrate || 2000000));
  else { const btr = BAUD[o.bitrate]; if (!btr) throw new Error('PCAN does not support ' + o.bitrate + ' bit/s'); st = l.Initialize(ch, btr, 0, 0, 0); }
  if (st) throw new Error(errText(st));
  const fd = !!o.fd;
  return {
    name: (CHANNELS.find(c => c[0] === ch) || [0, 'PCAN'])[1], fd,
    read(max) {
      const out = [];
      for (let i = 0; i < (max || 1000); i++) {
        let s, m = {}, hw;
        if (fd) { const t = [0n]; s = l.ReadFD(ch, m, t); hw = Number(t[0]) / 1e6; }
        else { const t = {}; s = l.Read(ch, m, t); hw = (t.micros + 1000 * t.millis + 0x100000000 * 1000 * t.millis_overflow) / 1e6; }
        if (s & ERR.QRCVEMPTY) break;
        if (s & ~(0x1 | 0x2 | 0x4 | 0x8 | 0x10 | 0x40 | 0x40000)) throw new Error(errText(s)); // hard error (unplugged, not initialised…)
        if (m.ID === undefined) break;
        const ty = m.MSGTYPE;
        if (ty & 0x80) continue; // status message
        const len = fd ? DLC2LEN[m.DLC & 15] : Math.min(8, m.LEN);
        out.push({ id: m.ID, ext: !!(ty & 2), rtr: !!(ty & 1), fd: !!(ty & 4), brs: !!(ty & 8), esi: !!(ty & 0x10), err: !!(ty & 0x40), len: ty & 1 ? 0 : len, data: Uint8Array.from(m.DATA).subarray(0, len), hw });
      }
      return out;
    },
    write(f) {
      let ty = (f.ext ? 2 : 0) | (f.rtr ? 1 : 0), s;
      if (fd) { ty |= f.fd ? 4 : 0; ty |= f.brs ? 8 : 0; const data = new Array(64).fill(0); for (let i = 0; i < f.len; i++) data[i] = f.data[i]; s = l.WriteFD(ch, { ID: f.id, MSGTYPE: ty, DLC: len2dlc(f.len), DATA: data }); }
      else { const data = new Array(8).fill(0); for (let i = 0; i < Math.min(8, f.len); i++) data[i] = f.data[i]; s = l.Write(ch, { ID: f.id, MSGTYPE: ty, LEN: Math.min(8, f.len), DATA: data }); }
      if (s) throw new Error(errText(s));
      return true;
    },
    status() {
      const s = l.GetStatus(ch);
      return { state: s & ERR.BUSOFF ? 'busoff' : s & ERR.BUSPASSIVE ? 'passive' : (s & ERR.BUSHEAVY || s & ERR.BUSLIGHT) ? 'warning' : 'active', txErr: null, rxErr: null, raw: s };
    },
    close() { l.Uninitialize(ch); },
  };
}
module.exports = { label, list, open, fdString };
