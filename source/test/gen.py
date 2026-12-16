"""Generate identical CAN traffic in ASC, TRC 1.1/2.1, candump, CSV, BLF, MF4 (unsorted+VLSD, sorted+DZ) and a DBC."""
import struct, zlib, json, math, random, gzip, sys, os
OUT = sys.argv[1] if len(sys.argv) > 1 else 'out'
os.makedirs(OUT, exist_ok=True)
random.seed(1)

def put_intel(d, start, length, raw):
    for i in range(length):
        p = start + i
        if (raw >> i) & 1: d[p >> 3] |= 1 << (p & 7)
def put_moto(d, start, length, raw):
    p = start
    for i in range(length):
        bit = (raw >> (length - 1 - i)) & 1
        if bit: d[p >> 3] |= 1 << (p & 7)
        p = p + 15 if (p & 7) == 0 else p - 1

frames = []  # (t, ch, id, ext, data(bytes), fd, brs)
expect = {}  # signal -> list of (t, phys)
def ex(name, t, v): expect.setdefault(name, []).append((round(t, 6), v))
T = 3.0
t = 0.0
k = 0
while t < T:
    t = round(k * 0.01, 6)
    if t >= T: break
    # Engine 0x100 every 10ms
    rpm = int((1500 + 1000 * math.sin(t)) / 0.25); cool = int(90 + 40); thr = int(500 + 300 * math.sin(2 * t))
    d = bytearray(8); put_intel(d, 0, 16, rpm); put_intel(d, 16, 8, cool); put_intel(d, 24, 10, thr)
    frames.append((t, 1, 0x100, False, bytes(d), False, False)); ex('RPM', t, rpm * 0.25); ex('Throttle', t, thr * 0.1)
    if k % 2 == 0:  # Vehicle 0x200 every 20ms, motorola
        sp = int((50 + 30 * math.sin(t / 2)) / 0.01); gear = (k // 50) % 6; acc = int(-1.5 / 0.001) if k % 4 == 0 else int(0.75 / 0.001)
        d = bytearray(8); put_moto(d, 7, 16, sp); put_moto(d, 23, 4, gear); put_moto(d, 39, 16, acc & 0xFFFF)
        frames.append((t + 0.0002, 2, 0x200, False, bytes(d), False, False)); ex('Speed', t + 0.0002, sp * 0.01); ex('Gear', t + 0.0002, gear); ex('Accel', t + 0.0002, acc * 0.001)
    if k % 5 == 0:  # J1939 EEC1 ext
        es = int((1500 + 1000 * math.sin(t)) / 0.125)
        d = bytearray(b'\xff' * 8); d[3] = 0; d[4] = 0; put_intel(d, 24, 16, es)
        frames.append((t + 0.0004, 1, 0x0CF00400, True, bytes(d), False, False)); ex('EngSpeed', t + 0.0004, es * 0.125)
    if k % 10 == 0:  # mux
        page = (k // 10) % 2; d = bytearray(8); d[0] = page
        if page == 0: v = int(-12.5 / 0.1); put_intel(d, 8, 16, v & 0xFFFF); ex('Temp1', t + 0.0006, v * 0.1)
        else: v = 12345; put_intel(d, 8, 16, v); ex('Volt', t + 0.0006, v * 0.001)
        frames.append((t + 0.0006, 1, 0x300, False, bytes(d), False, False))
        f = math.pi * t; d = bytearray(struct.pack('<f', f) + b'\0\0\0\0')
        frames.append((t + 0.0007, 1, 0x400, False, bytes(d), False, False)); ex('F32', t + 0.0007, struct.unpack('<f', struct.pack('<f', f))[0])
    if k % 25 == 0:  # CAN FD 64 bytes
        d = bytearray(64); d[63] = (k // 25) & 0xFF
        frames.append((t + 0.0008, 2, 0x123, False, bytes(d), True, True)); ex('Counter', t + 0.0008, d[63])
    k += 1
frames.sort(key=lambda f: f[0])

dbc = '''VERSION ""

NS_ :

BS_:

BU_: ECU TCU

BO_ 256 Engine: 8 ECU
 SG_ RPM : 0|16@1+ (0.25,0) [0|16000] "rpm" TCU
 SG_ Coolant : 16|8@1+ (1,-40) [-40|215] "degC" TCU
 SG_ Throttle : 24|10@1+ (0.1,0) [0|100] "%%" TCU

BO_ 512 Vehicle: 8 TCU
 SG_ Speed : 7|16@0+ (0.01,0) [0|300] "km/h" ECU
 SG_ Gear : 23|4@0+ (1,0) [0|15] "" ECU
 SG_ Accel : 39|16@0- (0.001,0) [-32|32] "m/s2" ECU

BO_ %d EEC1: 8 ECU
 SG_ EngSpeed : 24|16@1+ (0.125,0) [0|8031] "rpm" Vector__XXX

BO_ 768 MuxMsg: 8 ECU
 SG_ Page M : 0|8@1+ (1,0) [0|255] "" Vector__XXX
 SG_ Temp1 m0 : 8|16@1- (0.1,0) [-100|100] "degC" Vector__XXX
 SG_ Volt m1 : 8|16@1+ (0.001,0) [0|60] "V" Vector__XXX

BO_ 1024 FloatMsg: 8 ECU
 SG_ F32 : 0|32@1- (1,0) [0|0] "" Vector__XXX

BO_ 291 FdMsg: 64 ECU
 SG_ Counter : 504|8@1+ (1,0) [0|255] "" Vector__XXX

CM_ SG_ 256 RPM "Engine speed,
multi-line comment";
BA_DEF_ BO_ "GenMsgCycleTime" INT 0 10000;
BA_ "GenMsgCycleTime" BO_ 256 10;
VAL_ 512 Gear 0 "P" 1 "R" 2 "N" 3 "D1" 4 "D2" 5 "D3" ;
SIG_VALTYPE_ 1024 F32 : 1;
''' % (0x0CF00400 | 0x80000000)
open(f'{OUT}/test.dbc', 'w').write(dbc)

def hx(b, sep=' '): return sep.join('%02X' % x for x in b)
DLC = [0,1,2,3,4,5,6,7,8,12,16,20,24,32,48,64]
# ASC
L = ['date Fri Nov 27 10:00:00.000 am 2026', 'base hex  timestamps absolute', 'internal events logged', '// version 9.0.0', 'Begin Triggerblock Fri Nov 27 10:00:00.000 am 2026', '   0.000000 Start of measurement']
for (t, ch, i, e, d, fd, brs) in frames:
    ids = ('%X' % i) + ('x' if e else '')
    if fd: L.append('%11.6f CANFD %3d Rx %11s                                   %d 0 %x %2d %s   130000  130 303000 b0d2 4a800150 4a000150 20000000 20000000' % (t, ch, ids, 1 if brs else 0, DLC.index(len(d)), len(d), hx(d)))
    else: L.append('%11.6f %d  %-15s Rx   d %d %s  Length = 240000 BitCount = 124 ID = %d%s' % (t, ch, ids, len(d), hx(d), i, 'x' if e else ''))
L.append('   1.0 1  ErrorFrame'); L.append('End TriggerBlock')
open(f'{OUT}/test.asc', 'w').write('\n'.join(L) + '\n')
# TRC 2.1 (with FD)
L = [';$FILEVERSION=2.1', ';$STARTTIME=46000.5', ';$COLUMNS=N,O,T,B,I,d,R,L,D', ';']
for n, (t, ch, i, e, d, fd, brs) in enumerate(frames):
    L.append('%7d %13.3f %s %d %8s Rx - %2d    %s' % (n + 1, t * 1000, ('FB' if brs else 'FD') if fd else 'DT', ch, ('%08X' if e else '%04X') % i, len(d), hx(d)))
open(f'{OUT}/test21.trc', 'w').write('\r\n'.join(L) + '\r\n')
# TRC 1.1 (classic only)
L = [';$FILEVERSION=1.1', ';   Start time: 27.11.2026 10:00:00.000', ';   Message Number', ';   |         Time Offset (ms)', ';   |         |        Type', ';---+--   ----+----  --+--  ----+---  + -+ -- -- -- -- -- -- --']
n = 0
for (t, ch, i, e, d, fd, brs) in frames:
    if fd: continue
    n += 1; L.append('%6d) %11.1f  Rx     %8s  %d  %s' % (n, t * 1000, ('%08X' if e else '%04X') % i, len(d), hx(d)))
open(f'{OUT}/test11.trc', 'w').write('\r\n'.join(L) + '\r\n')
# candump -L
L = []
for (t, ch, i, e, d, fd, brs) in frames:
    L.append('(%.6f) can%d %s%s%s' % (1764255600 + t, ch - 1, ('%08X' if e else '%03X') % i, ('##%d' % (1 if brs else 0)) if fd else '#', hx(d, '')))
open(f'{OUT}/test.log', 'w').write('\n'.join(L) + '\n')
with gzip.open(f'{OUT}/test.log.gz', 'wt') as g: g.write('\n'.join(L) + '\n')
# CSV (CSS style)
L = ['TimestampEpoch;BusChannel;ID;IDE;DLC;DataLength;Dir;EDL;BRS;DataBytes']
for (t, ch, i, e, d, fd, brs) in frames:
    L.append('%.6f;%d;%X;%d;%d;%d;0;%d;%d;%s' % (1764255600 + t, ch, i, 1 if e else 0, DLC.index(len(d)), len(d), 1 if fd else 0, 1 if brs else 0, hx(d, '')))
open(f'{OUT}/test.csv', 'w').write('\n'.join(L) + '\n')

# ---------- BLF ----------
def blf_obj(typ, ts_ns, body):
    hs = 32; size = hs + len(body)
    return struct.pack('<4sHHII', b'LOBJ', hs, 1, size, typ) + struct.pack('<IHHQ', 2, 0, 0, ts_ns) + body
inner = bytearray()
for (t, ch, i, e, d, fd, brs) in frames:
    aid = i | (0x80000000 if e else 0)
    if fd:
        body = struct.pack('<BBBBIIIIIIIHBBI', ch, DLC.index(len(d)), len(d), 0, aid, 0, 0x1000 | (0x2000 if brs else 0), 0, 0, 0, 0, 0, 0, 0, 0) + d
        o = blf_obj(101, int(round(t * 1e9)), body); inner += o
    else:
        body = struct.pack('<HBBI', ch, 0, len(d), aid) + d.ljust(8, b'\0')
        o = blf_obj(1, int(round(t * 1e9)), body); inner += o + b'\0' * (len(o) % 4)
blf = bytearray(struct.pack('<4sI', b'LOGG', 144) + b'\0' * 136)
struct.pack_into('<8H', blf, 40, 2026, 11, 5, 27, 10, 0, 0, 0)
CH = 7000  # split objects across containers
for p in range(0, len(inner), CH):
    raw = bytes(inner[p:p + CH]); comp = zlib.compress(raw)
    body = struct.pack('<HHIII', 2, 0, 0, len(raw), 0) + comp
    size = 16 + len(body)
    blf += struct.pack('<4sHHII', b'LOBJ', 16, 1, size, 10) + body + b'\0' * (size % 4)
open(f'{OUT}/test.blf', 'wb').write(blf)

# ---------- MF4 ----------
class MF:
    def __init__(s): s.b = bytearray(64)
    def add(s, bid, links, data):
        while len(s.b) % 8: s.b += b'\0'
        a = len(s.b); ln = 24 + 8 * len(links) + len(data)
        s.b += struct.pack('<4sIQQ', bid.encode(), 0, ln, len(links)) + b''.join(struct.pack('<Q', l) for l in links) + data
        return a
    def link(s, a, i, v): struct.pack_into('<Q', s.b, a + 24 + 8 * i, v)
    def tx(s, t): return s.add('##TX', [], t.encode() + b'\0')
def cn(m, name, ctype, dtype, byte, bit, bits, cc=0, data=0):
    d = struct.pack('<BBBBIIIIBBH', ctype, 2 if ctype == 2 else 0, dtype, bit, byte, bits, 0, 0, 0, 0, 0) + struct.pack('<6d', 0, 0, 0, 0, 0, 0)
    return m.add('##CN', [0, 0, m.tx(name), 0, cc, data, 0, 0], d)
def chain(m, addrs):
    for a, b in zip(addrs, addrs[1:]): m.link(a, 0, b)
def ident(m, sorted_):
    m.b[0:64] = b'MDF     4.10    ' + b'test    ' + b'\0' * 4 + struct.pack('<H', 410) + b'\0' * 34
def mf4_unsorted():
    m = MF(); ident(m, False)
    hd = m.add('##HD', [0, 0, 0, 0, 0, 0], struct.pack('<QhhBBBBdd', 1764255600 * 10**9, 0, 0, 0, 0, 0, 0, 0, 0))
    cc = m.add('##CC', [0, 0, 0, 0], struct.pack('<BBHHHdd', 1, 0, 0, 0, 2, 0, 0) + struct.pack('<2d', 0.0, 1e-6))
    dg = m.add('##DG', [0, 0, 0, 0], struct.pack('<B7x', 1))
    cg2 = m.add('##CG', [0, 0, m.tx('CAN_DataFrame'), 0, 0, 0], struct.pack('<QQHH4xII', 2, 0, 1, 0, 0, 0))
    cg1 = m.add('##CG', [cg2, 0, m.tx('CAN_DataFrame'), 0, 0, 0], struct.pack('<QQHH4xII', 1, len(frames), 0, 0, 24, 0))
    m.link(dg, 1, cg1)
    tcn = cn(m, 'Timestamp', 2, 0, 0, 0, 64, cc)
    par = cn(m, 'CAN_DataFrame', 0, 10, 8, 0, 16 * 8)
    kids = [cn(m, 'CAN_DataFrame.BusChannel', 0, 0, 8, 0, 8), cn(m, 'CAN_DataFrame.ID', 0, 0, 9, 0, 29), cn(m, 'CAN_DataFrame.IDE', 0, 0, 12, 5, 1),
            cn(m, 'CAN_DataFrame.DLC', 0, 0, 13, 0, 4), cn(m, 'CAN_DataFrame.DataLength', 0, 0, 14, 0, 7), cn(m, 'CAN_DataFrame.Dir', 0, 0, 15, 0, 1),
            cn(m, 'CAN_DataFrame.EDL', 0, 0, 15, 1, 1), cn(m, 'CAN_DataFrame.BRS', 0, 0, 15, 2, 1), cn(m, 'CAN_DataFrame.DataBytes', 1, 10, 16, 0, 64, 0, cg2)]
    chain(m, kids); m.link(par, 1, kids[0]); m.link(tcn, 0, par); m.link(cg1, 1, tcn)
    recs = bytearray(); voff = 0
    for (t, ch, i, e, d, fd, brs) in frames:
        recs += struct.pack('<BI', 2, len(d)) + d
        r = struct.pack('<QB', int(round(t * 1e6)), ch) + struct.pack('<I', i | (0x20000000 if e else 0))[0:4]
        r += bytes([DLC.index(len(d)), len(d), (2 if fd else 0) | (4 if brs else 0)]) + struct.pack('<Q', voff)
        voff += 4 + len(d); recs += b'\x01' + r
    dt = m.add('##DT', [], bytes(recs)); m.link(dg, 2, dt); m.link(hd, 0, dg)
    open(f'{OUT}/test_unsorted.mf4', 'wb').write(m.b)
def mf4_sorted_dz():
    m = MF(); ident(m, True)
    hd = m.add('##HD', [0, 0, 0, 0, 0, 0], struct.pack('<QhhBBBBdd', 1764255600 * 10**9, 0, 0, 0, 0, 0, 0, 0, 0))
    dg = m.add('##DG', [0, 0, 0, 0], struct.pack('<B7x', 0))
    RS = 8 + 1 + 4 + 1 + 1 + 64
    cg = m.add('##CG', [0, 0, m.tx('CAN_DataFrame'), 0, 0, 0], struct.pack('<QQHH4xII', 0, len(frames), 0, 0, RS, 0))
    m.link(dg, 1, cg)
    tcn = cn(m, 'Timestamp', 2, 4, 0, 0, 64)
    par = cn(m, 'CAN_DataFrame', 0, 10, 8, 0, (RS - 8) * 8)
    kids = [cn(m, 'BusChannel', 0, 0, 8, 0, 8), cn(m, 'ID', 0, 0, 9, 0, 32), cn(m, 'DataLength', 0, 0, 13, 0, 8), cn(m, 'EDL', 0, 0, 14, 0, 1), cn(m, 'DataBytes', 0, 10, 15, 0, 64 * 8)]
    chain(m, kids); m.link(par, 1, kids[0]); m.link(tcn, 0, par); m.link(cg, 1, tcn)
    recs = bytearray()
    for (t, ch, i, e, d, fd, brs) in frames:
        recs += struct.pack('<dBIBB', t, ch, i | (0x80000000 if e else 0), len(d), 1 if fd else 0) + d.ljust(64, b'\0')
    half = (len(frames) // 2) * RS
    dzs = []
    for j, part in enumerate([bytes(recs[:half]), bytes(recs[half:])]):
        if j == 0:  # transposed
            cols = RS; rows = len(part) // cols; tb = bytearray(len(part))
            for c in range(cols):
                for r in range(rows): tb[c * rows + r] = part[r * cols + c]
            tb[rows * cols:] = part[rows * cols:]
            z = zlib.compress(bytes(tb)); dzs.append(m.add('##DZ', [], b'DT' + struct.pack('<BBIQQ', 1, 0, cols, len(part), len(z)) + z))
        else:
            z = zlib.compress(part); dzs.append(m.add('##DZ', [], b'DT' + struct.pack('<BBIQQ', 0, 0, 0, len(part), len(z)) + z))
    dl = m.add('##DL', [0] + dzs, struct.pack('<B3xIQ', 0, 2, 0) + struct.pack('<2Q', 0, half))
    m.link(dg, 2, dl); m.link(hd, 0, dg)
    open(f'{OUT}/test_sorted_dz.mf4', 'wb').write(m.b)
mf4_unsorted(); mf4_sorted_dz()
json.dump({'n': len(frames), 'nfd': sum(1 for f in frames if f[5]), 'expect': expect}, open(f'{OUT}/expect.json', 'w'))
print('frames', len(frames))
