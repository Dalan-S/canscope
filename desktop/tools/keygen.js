// Make license keys.
//   node tools/keygen.js --name "Jane Doe" --email jane@example.com
//   node tools/keygen.js --name "ACME Corp" --email it@acme.com --seats 5 --expires 2027-12-31
//   node tools/keygen.js --batch 100 > keys.csv      (blank keys to upload to a store that hands out pre-made codes)
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { makeKey, verifyKey } = require('../license.js');
const a = process.argv.slice(2); const arg = (n, d) => { const i = a.indexOf('--' + n); return i >= 0 ? a[i + 1] : d; };
const priv = fs.readFileSync(path.join(__dirname, '..', 'keys', 'private.pem'), 'utf8');
const pub = fs.readFileSync(path.join(__dirname, '..', 'keys', 'public.pem'), 'utf8');
const one = (name, email) => {
  const p = { n: name || '', e: email || '', ed: arg('edition', 'pro'), s: +arg('seats', 1), i: new Date().toISOString().slice(0, 10), id: crypto.randomBytes(5).toString('hex') };
  const exp = arg('expires'); if (exp) p.exp = new Date(exp).toISOString();
  const k = makeKey(p, priv); if (!verifyKey(k, pub).ok) throw new Error('self-check failed'); return [p, k];
};
const n = +arg('batch', 0);
if (n) { console.log('id,key'); for (let i = 0; i < n; i++) { const [p, k] = one('', ''); console.log(p.id + ',' + k); } }
else { const [p, k] = one(arg('name', ''), arg('email', '')); console.log(k);
  try { const log = path.join(__dirname, '..', 'keys', 'issued.csv'); if (!fs.existsSync(log)) fs.writeFileSync(log, 'issued,id,name,email,seats,expires,key\n'); fs.appendFileSync(log, [p.i, p.id, JSON.stringify(p.n), JSON.stringify(p.e), p.s, p.exp || '', k].join(',') + '\n'); } catch (e) { } console.error('\nIssued to: ' + (p.n || '(unnamed)') + ' <' + p.e + '>  id ' + p.id + (p.exp ? '  expires ' + p.exp.slice(0, 10) : '')); }
