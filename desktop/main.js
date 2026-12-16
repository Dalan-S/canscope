// CANscope desktop — Electron main process.
'use strict';
const { app, BrowserWindow, ipcMain, dialog, Menu, shell, nativeTheme } = require('electron');
const path = require('path'), fs = require('fs'), fsp = fs.promises;
const { Licensing } = require('./license.js');
const { CanManager } = require('./can/index.js');

const BUY_URL = 'https://example.com/buy-canscope'; // ← put your store link here (also in app/index.html CONFIG)
app.commandLine.appendSwitch('js-flags', '--max-old-space-size=8192');
if (!app.requestSingleInstanceLock()) { app.quit(); }

let win = null, forceClose = false, pendingOpen = [];
const userDir = app.getPath('userData');
const lic = new Licensing(userDir, fs.readFileSync(path.join(__dirname, 'public.pem'), 'utf8'));
const recentFile = path.join(userDir, 'recent.json');
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return d; } };
const filesFromArgv = argv => argv.slice(app.isPackaged ? 1 : 2).filter(a => !a.startsWith('-') && fs.existsSync(a) && fs.statSync(a).isFile());

function createWindow() {
  const st = readJSON(path.join(userDir, 'window.json'), { width: 1500, height: 920 });
  win = new BrowserWindow({
    width: st.width, height: st.height, x: st.x, y: st.y, minWidth: 960, minHeight: 600, show: false,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0e1013' : '#f6f7f9', title: 'CANscope',
    icon: path.join(__dirname, 'build', 'icon.ico'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, spellcheck: false }
  });
  if (st.max) win.maximize();
  win.loadFile(path.join(__dirname, 'app', 'index.html'));
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.webContents.on('did-finish-load', () => { const p = pendingOpen.concat(filesFromArgv(process.argv)); pendingOpen = []; if (p.length) win.webContents.send('open-paths', p); });
  const saveBounds = () => { try { const b = win.getNormalBounds(); fs.writeFileSync(path.join(userDir, 'window.json'), JSON.stringify({ ...b, max: win.isMaximized() })); } catch (e) { } };
  win.on('close', e => { saveBounds(); if (!forceClose) { e.preventDefault(); win.webContents.send('menu', 'quit-request'); } });
  win.on('closed', () => { win = null; });
}
app.on('second-instance', (_e, argv) => { if (!win) return; if (win.isMinimized()) win.restore(); win.focus(); const p = filesFromArgv(argv); if (p.length) win.webContents.send('open-paths', p); });
app.on('open-file', (e, p) => { e.preventDefault(); if (win) win.webContents.send('open-paths', [p]); else pendingOpen.push(p); }); // macOS
app.whenReady().then(() => { buildMenu(); createWindow(); });
app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => { can.closeAll().catch(() => { }); });

/* ---------- menu ---------- */
function buildMenu() {
  const send = cmd => () => win && win.webContents.send('menu', cmd);
  const recent = readJSON(recentFile, []).slice(0, 10);
  const tpl = [
    { label: '&File', submenu: [
      { label: 'New Project', accelerator: 'CmdOrCtrl+N', click: send('new') },
      { label: 'Open Project…', accelerator: 'CmdOrCtrl+Shift+O', click: send('open') },
      { label: 'Open Recent', submenu: recent.length ? recent.map(r => ({ label: r.name + '  —  ' + r.path, click: () => win && win.webContents.send('open-paths', [r.path]) })).concat([{ type: 'separator' }, { label: 'Clear Recent', click: () => { fs.writeFileSync(recentFile, '[]'); buildMenu(); } }]) : [{ label: 'No recent projects', enabled: false }] },
      { type: 'separator' },
      { label: 'Save Project', accelerator: 'CmdOrCtrl+S', click: send('save') },
      { label: 'Save Project As…', accelerator: 'CmdOrCtrl+Shift+S', click: send('saveas') },
      { type: 'separator' },
      { label: 'Open Log Files…', accelerator: 'CmdOrCtrl+O', click: send('openlog') },
      { label: 'Add Database…', accelerator: 'CmdOrCtrl+D', click: send('adddb') },
      { label: 'Export…', accelerator: 'CmdOrCtrl+E', click: send('export') },
      { type: 'separator' },
      { label: 'Settings…', accelerator: 'CmdOrCtrl+,', click: send('settings') },
      { type: 'separator' },
      { label: 'Exit', accelerator: 'Alt+F4', click: () => win && win.close() } ] },
    { label: '&Edit', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
    { label: '&View', submenu: [
      { label: 'Home', accelerator: 'CmdOrCtrl+H', click: send('view:home') },
      { label: 'Trace', accelerator: 'CmdOrCtrl+1', click: send('view:trace') }, { label: 'Messages', accelerator: 'CmdOrCtrl+2', click: send('view:messages') },
      { label: 'Plot', accelerator: 'CmdOrCtrl+3', click: send('view:plot') }, { label: 'Dashboard', accelerator: 'CmdOrCtrl+4', click: send('view:dash') },
      { label: 'Insights', accelerator: 'CmdOrCtrl+5', click: send('view:insights') }, { label: 'Replay', accelerator: 'CmdOrCtrl+6', click: send('view:replay') },
      { label: 'Define', accelerator: 'CmdOrCtrl+7', click: send('view:define') },
      { type: 'separator' }, { label: 'Toggle Light / Dark', click: send('theme') },
      { type: 'separator' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'togglefullscreen' },
      ...(app.isPackaged ? [] : [{ type: 'separator' }, { role: 'reload' }, { role: 'toggleDevTools' }]) ] },
    { label: '&Help', submenu: [
      { label: 'Keyboard Shortcuts', accelerator: 'F1', click: send('help') },
      { label: 'License…', click: send('license') },
      { label: 'Buy CANscope Pro', click: () => shell.openExternal(BUY_URL) },
      { type: 'separator' }, { label: 'About CANscope', click: send('about') } ] }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(tpl));
}

/* ---------- IPC: files ---------- */
const fds = new Map(); // path -> FileHandle (small LRU)
async function handle(p) {
  let h = fds.get(p); if (h) { fds.delete(p); fds.set(p, h); return h; }
  h = await fsp.open(p, 'r'); fds.set(p, h);
  if (fds.size > 16) { const [k, v] = fds.entries().next().value; fds.delete(k); v.close().catch(() => { }); }
  return h;
}
ipcMain.handle('fs:stat', async (_e, p) => { try { const s = await fsp.stat(p); return { exists: true, size: s.size, mtime: s.mtimeMs, isFile: s.isFile() }; } catch (e) { return { exists: false }; } });
ipcMain.handle('fs:read', async (_e, p, pos, len) => { const h = await handle(p); const b = Buffer.allocUnsafe(len); const { bytesRead } = await h.read(b, 0, len, pos); return bytesRead === len ? b : b.subarray(0, bytesRead); });
ipcMain.handle('fs:readText', async (_e, p) => fsp.readFile(p, 'utf8'));
ipcMain.handle('fs:readBytes', async (_e, p) => fsp.readFile(p));
ipcMain.handle('fs:writeText', async (_e, p, t) => { await fsp.writeFile(p + '.tmp', t, 'utf8'); await fsp.rename(p + '.tmp', p); return true; });
ipcMain.handle('fs:writeChunk', async (_e, p, data, append) => { await (append ? fsp.appendFile(p, Buffer.from(data)) : fsp.writeFile(p, Buffer.from(data))); return true; });
ipcMain.handle('dlg:open', async (_e, o) => { const r = await dialog.showOpenDialog(win, o || {}); return r.canceled ? [] : r.filePaths; });
ipcMain.handle('dlg:save', async (_e, o) => { const r = await dialog.showSaveDialog(win, o || {}); return r.canceled ? '' : r.filePath; });
ipcMain.handle('dlg:confirm', async (_e, o) => (await dialog.showMessageBox(win, o)).response);

/* ---------- IPC: app, recent, license ---------- */
ipcMain.handle('app:info', () => ({ version: app.getVersion(), platform: process.platform, userData: userDir, packaged: app.isPackaged, buyUrl: BUY_URL }));
ipcMain.handle('recent:get', () => readJSON(recentFile, []).filter(r => fs.existsSync(r.path)));
ipcMain.handle('recent:add', (_e, r) => { const l = readJSON(recentFile, []).filter(x => x.path !== r.path); l.unshift({ ...r, t: Date.now() }); fs.writeFileSync(recentFile, JSON.stringify(l.slice(0, 15))); app.addRecentDocument(r.path); buildMenu(); return true; });
ipcMain.handle('recent:remove', (_e, p) => { fs.writeFileSync(recentFile, JSON.stringify(readJSON(recentFile, []).filter(x => x.path !== p))); buildMenu(); return true; });
ipcMain.handle('lic:status', () => lic.status());
ipcMain.handle('lic:activate', (_e, key) => lic.activate(key));
ipcMain.handle('lic:deactivate', () => lic.deactivate());
ipcMain.handle('shell:external', (_e, url) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return true; });
ipcMain.handle('shell:reveal', (_e, p) => { shell.showItemInFolder(p); return true; });
ipcMain.on('win:title', (_e, t) => { if (win) win.setTitle(t); });
/* ---------- IPC: live CAN ---------- */
const can = new CanManager((ch, data) => { if (win && !win.isDestroyed()) win.webContents.send(ch, data); });
const safe = fn => async (_e, ...a) => { try { return await fn(...a); } catch (e) { return { ok: false, error: String(e && e.message || e) }; } };
ipcMain.handle('can:list', safe(() => can.list()));
ipcMain.handle('can:open', safe(async o => ({ ok: true, ...(await can.open(o)) })));
ipcMain.handle('can:close', safe(h => can.close(h)));
ipcMain.handle('can:send', safe((h, frames) => can.send(h, frames)));
ipcMain.handle('can:periodic', safe((h, list) => can.setPeriodic(h, list)));
ipcMain.on('app:quit-confirmed', () => { forceClose = true; if (win) win.close(); });
