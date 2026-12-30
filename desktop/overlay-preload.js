const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('layer', { onDraw: f => ipcRenderer.on('draw', (_, s) => f(s)), hover: on => ipcRenderer.send('hover', !!on), pick: k => ipcRenderer.send('pick', k) });
