const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('pingDesktop', {
  displays: () => ipcRenderer.invoke('displays'),
  overlay: s => ipcRenderer.send('overlay', s),
  onDisplays: f => ipcRenderer.on('displays', (_, d) => f(d)),
  onPick: f => ipcRenderer.on('pick', (_, k) => f(k)),
});
