const fs = require('fs'), path = require('path');
const CORE = require('../src/core.js');
const dir = process.argv[2];
const ex = JSON.parse(fs.readFileSync(path.join(dir, 'expect.json')));
const db = CORE.parseDBC(fs.readFileSync(path.join(dir, 'test.dbc'), 'utf8'), 'test.dbc');
const sigs = {}; for (const m of db.msgs.values()) for (const s of m.signals) sigs[s.name] = [m, s];
(async () => {
  let fail = 0;
  const files = ['test.asc', 'test21.trc', 'test11.trc', 'test.log', 'test.log.gz', 'test.csv', 'test.blf', 'test_unsorted.mf4', 'test_sorted_dz.mf4'];
  for (const f of files) {
    const buf = fs.readFileSync(path.join(dir, f));
    const file = new File([buf], f);
    const S = new CORE.Store(1024);
    let meta;
    try { meta = await CORE.parseFile(file, S); } catch (e) { console.log('FAIL', f, e.stack); fail++; continue; }
    const st = CORE.finalize(S);
    const L = CORE.buildLookup([db], f === 'x');
    const errs = [];
    const want = f === 'test11.trc' ? ex.n - ex.nfd : ex.n;
    const nErr = st.stats.filter(s => s.key === CORE.ERR_KEY).reduce((a, s) => a + s.count, 0);
    if (st.n - nErr !== want) errs.push(`frames ${st.n - nErr} != ${want}`);
    for (const [name, list] of Object.entries(ex.expect)) {
      if (f === 'test11.trc' && name === 'Counter') continue;
      const [m, s] = sigs[name]; const slot = [...st.keys].indexOf(m.key);
      if (slot < 0) { errs.push('no slot ' + name); continue; }
      const r = CORE.decodeSeries(st, slot, m, s, 0);
      if (r.v.length !== list.length) { errs.push(`${name} count ${r.v.length}!=${list.length}`); continue; }
      let bad = 0; for (let i = 0; i < list.length; i++) { if (Math.abs(r.v[i] - list[i][1]) > 1e-6 * Math.max(1, Math.abs(list[i][1]))) bad++; }
      const t0 = st.ts[0] - 0; let tb = 0; for (let i = 0; i < list.length; i++) if (Math.abs((r.t[i] - st.ts[0]) - (list[i][0] - ex.expect.RPM[0][0])) > 2e-4) tb++;
      if (bad) errs.push(`${name}: ${bad} wrong values (e.g. ${r.v[0]} vs ${list[0][1]})`);
      if (tb) errs.push(`${name}: ${tb} wrong times`);
    }
    console.log(errs.length ? 'FAIL' : 'ok  ', f.padEnd(20), meta.formatName, 'frames', st.n, 'ids', st.keys.length, meta.ms + 'ms', meta.notes.join('; '), errs.join(' | '));
    if (errs.length) fail++;
  }
  // DBC roundtrip
  const txt = CORE.toDBC([db]); const db2 = CORE.parseDBC(txt, 'rt');
  const same = [...db.msgs.values()].every(m => { const m2 = db2.msgs.get(m.key); return m2 && m2.signals.length === m.signals.length && m.signals.every((s, i) => s.start === m2.signals[i].start && s.factor === m2.signals[i].factor && s.mux === m2.signals[i].mux && s.vt === m2.signals[i].vt); });
  console.log(same ? 'ok   DBC roundtrip' : 'FAIL DBC roundtrip'); if (!same) fail++;
  console.log('comment:', JSON.stringify(sigs.RPM[1].comment), 'enum:', [...sigs.Gear[1].enums].length, 'cycle', sigs.RPM[0].cycle);
  process.exit(fail ? 1 : 0);
})();
