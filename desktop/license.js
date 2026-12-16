// CANscope licensing: offline Ed25519-signed license keys + tamper-resistant trial clock.
// Used by the Electron main process (and by tools/keygen.js). No network needed.
'use strict';
const crypto = require('crypto'), fs = require('fs'), path = require('path'), os = require('os');

const TRIAL_DAYS = 14;
const b64u = b => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = s => { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return Buffer.from(s, 'base64'); };

function makeKey(payload, privatePem) {
  const body = b64u(JSON.stringify(payload));
  const sig = crypto.sign(null, Buffer.from(body), privatePem);
  return 'CS1-' + body + '.' + b64u(sig);
}
function verifyKey(key, publicPem) {
  key = String(key || '').replace(/\s+/g, '');
  const m = /^CS1-([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(key);
  if (!m) return { ok: false, error: "That doesn't look like a CANscope license key." };
  let ok = false;
  try { ok = crypto.verify(null, Buffer.from(m[1]), publicPem, unb64u(m[2])); } catch (e) { ok = false; }
  if (!ok) return { ok: false, error: 'This license key is not valid.' };
  let p; try { p = JSON.parse(unb64u(m[1]).toString('utf8')); } catch (e) { return { ok: false, error: 'This license key is damaged.' }; }
  if (p.exp && Date.now() > Date.parse(p.exp)) return { ok: false, error: 'This license expired on ' + p.exp.slice(0, 10) + '.' };
  return { ok: true, license: p, key };
}

// machine fingerprint (not secret; just makes copied trial files useless)
function machineId() {
  const parts = [os.hostname(), os.userInfo().username, os.platform(), os.arch(), (os.cpus()[0] || {}).model || '', os.totalmem()];
  return crypto.createHash('sha256').update(parts.join('|')).digest('hex').slice(0, 32);
}
const SALT = 'canscope-trial-v1';
const sealT = (t, mid) => crypto.createHmac('sha256', SALT + mid).update(String(t)).digest('hex').slice(0, 24);

class Licensing {
  constructor(userDir, publicPem, opts) {
    this.dir = userDir; this.pub = publicPem; this.trialDays = (opts && opts.trialDays) || TRIAL_DAYS;
    this.mid = machineId();
    // trial start is mirrored in two places; the earliest valid one wins
    this.trialFiles = [path.join(userDir, 'state.dat'), path.join(os.homedir(), '.canscope', 'ts.dat')];
    this.licFile = path.join(userDir, 'license.key');
  }
  _readTrial() {
    let first = Infinity, last = 0;
    for (const f of this.trialFiles) {
      try { const j = JSON.parse(fs.readFileSync(f, 'utf8')); if (j.h === sealT(j.f, this.mid) && j.f < first) first = j.f; if (j.l && j.lh === sealT(j.l, this.mid)) last = Math.max(last, j.l); } catch (e) { }
    }
    return { first, last };
  }
  _writeTrial(first, last) {
    const j = JSON.stringify({ f: first, h: sealT(first, this.mid), l: last, lh: sealT(last, this.mid) });
    for (const f of this.trialFiles) { try { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, j); } catch (e) { } }
  }
  status() {
    try { const k = fs.readFileSync(this.licFile, 'utf8'); const v = verifyKey(k, this.pub); if (v.ok) return { state: 'licensed', pro: true, license: v.license }; } catch (e) { }
    const now = Date.now(); let { first, last } = this._readTrial();
    if (!isFinite(first)) { first = now; last = now; }
    const rolledBack = last && now < last - 36 * 3600e3; // clock moved back by more than a day and a half
    last = Math.max(last, now); this._writeTrial(first, last);
    const used = (now - first) / 86400e3, left = Math.max(0, Math.ceil(this.trialDays - used));
    if (rolledBack || left <= 0) return { state: 'expired', pro: false, daysLeft: 0, trialDays: this.trialDays };
    return { state: 'trial', pro: true, daysLeft: left, trialDays: this.trialDays };
  }
  activate(key) {
    const v = verifyKey(key, this.pub); if (!v.ok) return v;
    fs.mkdirSync(this.dir, { recursive: true }); fs.writeFileSync(this.licFile, v.key);
    return { ok: true, status: this.status() };
  }
  deactivate() { try { fs.unlinkSync(this.licFile); } catch (e) { } return this.status(); }
}
module.exports = { Licensing, makeKey, verifyKey, machineId, TRIAL_DAYS };
