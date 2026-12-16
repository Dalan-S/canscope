'use strict';
// Serial "SLCAN" (Lawicel) adapters: CANable / CANable 2 (slcan firmware), USBtin, CANUSB, many USB-to-CAN dongles.
const label = 'Serial (SLCAN)';
let SP = null;
function sp() { if (!SP) { try { SP = require('serialport'); } catch (e) { throw new Error('Serial support missing — rebuild the app with BUILD.bat'); } } return SP; }
const S = { 10000: 0, 20000: 1, 50000: 2, 100000: 3, 125000: 4, 250000: 5, 500000: 6, 800000: 7, 1000000: 8 };
const Y = { 2000000: 2, 5000000: 5 }; // CANable FD firmware data-phase rates
const DLC = [0, 1, 2, 3, 4, 5, 6, 7, 8, 12, 16, 20, 24, 32, 48, 64];
const hex = (n, w) => n.toString(16).toUpperCase().padStart(w, '0');
async function list() {
  const ports = await sp().SerialPort.list();
  return ports.map(p => ({ id: p.path, name: `${p.path} — ${p.friendlyName || p.manufacturer || 'serial port'}${p.vendorId ? ' [' + p.vendorId + ':' + p.productId + ']' : ''}`, fd: false }));
}
function parse(line) {
  const c = line[0]; if (!'tTrRdDbB'.includes(c) || !c) return null;
  const ext = c === 'T' || c === 'R' || c === 'D' || c === 'B', idl = ext ? 8 : 3;
  const id = parseInt(line.substr(1, idl), 16); const dc = parseInt(line[1 + idl], 16);
  const fd = 'dDbB'.includes(c), len = fd ? DLC[dc] : Math.min(8, dc), rtr = c === 'r' || c === 'R';
  const data = new Uint8Array(rtr ? 0 : len); for (let i = 0; i < data.length; i++) data[i] = parseInt(line.substr(2 + idl + i * 2, 2), 16);
  if (id !== id) return null;
  return { id, ext, rtr, fd, brs: c === 'b' || c === 'B', len: data.length, data };
}
async function open(o) {
  const { SerialPort } = sp();
  const port = new SerialPort({ path: o.id, baudRate: o.serialBaud || 115200, autoOpen: false });
  await new Promise((res, rej) => port.open(e => e ? rej(e) : res()));
  const q = []; let acc = '';
  port.on('data', b => { acc += b.toString('latin1'); let i; while ((i = acc.search(/[\r\x07]/)) >= 0) { const ln = acc.slice(0, i); acc = acc.slice(i + 1); const f = ln && parse(ln); if (f && q.length < 200000) q.push(f); } });
  const cmd = s => new Promise(r => port.write(s + '\r', () => r()));
  await cmd(''); await cmd(''); await cmd('C');
  const code = S[o.bitrate]; if (code === undefined) { port.close(); throw new Error('SLCAN rates: 10k, 20k, 50k, 100k, 125k, 250k, 500k, 800k, 1M'); }
  await cmd('S' + code);
  if (o.fd && Y[o.dataBitrate]) await cmd('Y' + Y[o.dataBitrate]);
  await cmd(o.listenOnly ? 'L' : 'O');
  return {
    name: 'SLCAN ' + o.id, fd: !!o.fd,
    read(max) { return q.length ? q.splice(0, max || 1000) : []; },
    write(f) {
      const c = f.fd ? (f.brs ? (f.ext ? 'B' : 'b') : (f.ext ? 'D' : 'd')) : f.rtr ? (f.ext ? 'R' : 'r') : (f.ext ? 'T' : 't');
      let s = c + hex(f.id, f.ext ? 8 : 3) + (f.fd ? DLC.findIndex(x => x >= f.len).toString(16) : String(Math.min(8, f.len)));
      if (!f.rtr) for (let i = 0; i < f.len; i++) s += hex(f.data[i], 2);
      port.write(s + '\r'); return true;
    },
    status() { return { state: port.isOpen ? 'active' : 'busoff', txErr: null, rxErr: null }; },
    close() { return new Promise(r => { try { port.write('C\r', () => port.close(() => r())); } catch (e) { r(); } }); },
  };
}
module.exports = { label, list, open, parse };
