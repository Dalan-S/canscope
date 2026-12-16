// Run ONCE:  node tools/make-keys.js
// Creates your signing key pair. Keep keys/private.pem SECRET and backed up — whoever has it can make licenses.
// public.pem is copied into the app automatically at build time.
const crypto = require('crypto'), fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '..', 'keys');
if (fs.existsSync(path.join(dir, 'private.pem'))) { console.log('keys/private.pem already exists — not overwriting. Delete it first if you really want new keys (old licenses will stop working).'); process.exit(1); }
fs.mkdirSync(dir, { recursive: true });
const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
fs.writeFileSync(path.join(dir, 'private.pem'), privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
fs.writeFileSync(path.join(dir, 'public.pem'), publicKey.export({ type: 'spki', format: 'pem' }));
console.log('Created keys/private.pem (SECRET) and keys/public.pem');
