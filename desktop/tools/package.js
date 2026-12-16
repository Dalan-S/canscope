// Builds dist\win-unpacked\CANscope.exe from the plain Electron runtime — no electron-builder,
// no admin rights or Developer Mode needed.   Usage: node tools/package.js
'use strict';
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const name = pkg.productName || 'CANscope';
const fail = m => { console.error('\n  ' + m + '\n'); process.exit(1); };

(async () => {
  const src = path.join(root, 'node_modules', 'electron', 'dist');
  if (!fs.existsSync(path.join(src, 'electron.exe')) && !fs.existsSync(path.join(src, 'electron'))) fail('Electron is not installed. Run "npm install" (BUILD.bat does this for you).');
  if (!fs.existsSync(path.join(root, 'public.pem'))) fail('public.pem is missing — run BUILD.bat so it can create your license keys.');
  const out = path.join(root, 'dist', 'win-unpacked');
  console.log('Copying the Electron runtime...');
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.cpSync(src, out, { recursive: true });
  fs.rmSync(path.join(out, 'resources', 'default_app.asar'), { force: true });
  const exeSrc = path.join(out, 'electron.exe'), exe = path.join(out, name + '.exe');
  if (fs.existsSync(exeSrc)) fs.renameSync(exeSrc, exe);

  console.log('Adding CANscope...');
  const app = path.join(out, 'resources', 'app');
  fs.mkdirSync(app, { recursive: true });
  for (const f of ['main.js', 'preload.js', 'license.js', 'public.pem']) fs.copyFileSync(path.join(root, f), path.join(app, f));
  fs.cpSync(path.join(root, 'app'), path.join(app, 'app'), { recursive: true });
  fs.cpSync(path.join(root, 'can'), path.join(app, 'can'), { recursive: true });
  // runtime dependencies (koffi for PCAN/Kvaser/Vector DLLs, serialport for SLCAN adapters) and everything they need
  const nm = path.join(root, 'node_modules'), seen = new Set(), queue = Object.keys(pkg.dependencies || {});
  while (queue.length) {
    const dep = queue.shift(); if (seen.has(dep)) continue; seen.add(dep);
    const dir = path.join(nm, dep); if (!fs.existsSync(dir)) { console.warn('  (missing dependency ' + dep + ' — run npm install)'); continue; }
    fs.cpSync(dir, path.join(app, 'node_modules', dep), { recursive: true, dereference: true });
    try { const dp = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')); queue.push(...Object.keys(dp.dependencies || {}), ...Object.keys(dp.optionalDependencies || {}).filter(d => fs.existsSync(path.join(nm, d)))); } catch (e) { }
  }
  // keep only the Windows x64 native build of koffi (it ships builds for every platform)
  const kb = path.join(app, 'node_modules', 'koffi', 'build', 'koffi');
  if (fs.existsSync(path.join(kb, 'win32_x64'))) for (const d of fs.readdirSync(kb)) if (d !== 'win32_x64') fs.rmSync(path.join(kb, d), { recursive: true, force: true });
  console.log('  included ' + seen.size + ' runtime packages');
  fs.mkdirSync(path.join(app, 'build'), { recursive: true });
  fs.copyFileSync(path.join(root, 'build', 'icon.ico'), path.join(app, 'build', 'icon.ico'));
  fs.writeFileSync(path.join(app, 'package.json'), JSON.stringify({ name: pkg.name, productName: name, version: pkg.version, description: pkg.description, author: pkg.author, main: 'main.js' }, null, 2));

  if (fs.existsSync(exe)) {
    console.log('Setting the icon and version info...');
    try {
      let m; try { m = require('rcedit'); } catch (e) { m = await import('rcedit'); }
      const rcedit = typeof m === 'function' ? m : (m.rcedit || m.default || (m.default && m.default.rcedit));
      await rcedit(exe, {
        icon: path.join(root, 'build', 'icon.ico'), 'file-version': pkg.version, 'product-version': pkg.version,
        'version-string': { ProductName: name, FileDescription: name, CompanyName: pkg.author || '', LegalCopyright: (pkg.build && pkg.build.copyright) || '', OriginalFilename: name + '.exe', InternalName: name }
      });
    } catch (e) { console.warn('  (Could not set the .exe icon: ' + e.message + ' — the app still works; the installer shortcuts use the CANscope icon.)'); }
  }
  console.log('\n  Built: ' + exe + '\n');
})().catch(e => fail(e.stack || e.message));
