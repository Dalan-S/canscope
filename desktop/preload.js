// Safe bridge between the CANscope UI and the desktop shell (contextIsolation on, no Node in the page).
const { contextBridge, ipcRenderer, webUtils } = require('electron');
const inv = (c, ...a) => ipcRenderer.invoke(c, ...a);
contextBridge.exposeInMainWorld('canscopeNative', {
  stat: p => inv('fs:stat', p),
  read: (p, pos, len) => inv('fs:read', p, pos, len),
  readText: p => inv('fs:readText', p),
  readBytes: p => inv('fs:readBytes', p),
  writeText: (p, t) => inv('fs:writeText', p, t),
  writeChunk: (p, data, append) => inv('fs:writeChunk', p, data, append),
  openDialog: o => inv('dlg:open', o),
  saveDialog: o => inv('dlg:save', o),
  confirm: o => inv('dlg:confirm', o),
  pathFor: f => { try { return webUtils.getPathForFile(f) || ''; } catch (e) { return ''; } },
  info: () => inv('app:info'),
  recent: { get: () => inv('recent:get'), add: r => inv('recent:add', r), remove: p => inv('recent:remove', p) },
  license: { status: () => inv('lic:status'), activate: k => inv('lic:activate', k), deactivate: () => inv('lic:deactivate') },
  openExternal: u => inv('shell:external', u),
  reveal: p => inv('shell:reveal', p),
  setTitle: t => ipcRenderer.send('win:title', t),
  quitConfirmed: () => ipcRenderer.send('app:quit-confirmed'),
  can: {
    list: () => inv('can:list'), open: o => inv('can:open', o), close: h => inv('can:close', h),
    send: (h, frames) => inv('can:send', h, frames), periodic: (h, list) => inv('can:periodic', h, list),
    onFrames: cb => ipcRenderer.on('can:frames', (_e, b) => cb(b)), onStatus: cb => ipcRenderer.on('can:status', (_e, s) => cb(s)), onEvent: cb => ipcRenderer.on('can:event', (_e, e) => cb(e))
  },
  onMenu: cb => ipcRenderer.on('menu', (_e, cmd) => cb(cmd)),
  onOpenPaths: cb => ipcRenderer.on('open-paths', (_e, paths) => cb(paths))
});
