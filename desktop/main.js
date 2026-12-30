/* pingScreener для компьютера: сайт в окне + прозрачный слой с импульсами поверх всех окон. */
const { app, BrowserWindow, ipcMain, screen, shell } = require('electron'), path = require('path'), fs = require('fs');
const { overlayBounds, describe, clean } = require('./bounds');
const SITE = process.env.PING_URL || 'https://binance-screener-two.vercel.app/';
const ICON = path.join(__dirname, 'icon.png');
let main, overlay, state = clean({});

if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => showMain());
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

const showMain = () => { if (!main) return; if (main.isMinimized()) main.restore(); main.show(); main.focus(); };
const displays = () => describe(screen.getAllDisplays(), screen.getPrimaryDisplay());
const place = () => { if (overlay) overlay.setBounds(overlayBounds(screen.getAllDisplays(), screen.getPrimaryDisplay(), state.mon)); };

function draw() {
  if (!overlay) return;
  overlay.webContents.send('draw', state);
  if (state.items.length) { place(); if (!overlay.isVisible()) overlay.showInactive(); overlay.setAlwaysOnTop(true, 'screen-saver'); }
  else { overlay.setIgnoreMouseEvents(true, { forward: true }); overlay.hide(); }
}

function start() {
  main = new BrowserWindow({
    width: 1360, height: 860, minWidth: 420, minHeight: 500, title: 'pingScreener', backgroundColor: '#111213', autoHideMenuBar: true, ...(fs.existsSync(ICON) ? { icon: ICON } : {}),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true, contextIsolation: true, backgroundThrottling: false }, // импульсы ловятся и в свёрнутом окне
  });
  main.removeMenu();
  main.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  main.webContents.on('will-navigate', (e, url) => { if (new URL(url).origin !== new URL(SITE).origin) e.preventDefault(); });
  main.webContents.on('did-fail-load', (e, code, text, url, isMain) => { if (isMain && code !== -3 && url.startsWith('http')) main.loadFile(path.join(__dirname, 'site.html')); });
  main.on('closed', () => { main = null; app.quit(); });
  main.loadURL(SITE);

  overlay = new BrowserWindow({
    show: false, frame: false, transparent: true, resizable: false, movable: false, focusable: false, skipTaskbar: true, hasShadow: false, fullscreenable: false, roundedCorners: false,
    webPreferences: { preload: path.join(__dirname, 'overlay-preload.js'), sandbox: true, contextIsolation: true, backgroundThrottling: false },
  });
  overlay.setIgnoreMouseEvents(true, { forward: true }); // клики проходят сквозь слой, кроме самих плашек
  overlay.setAlwaysOnTop(true, 'screen-saver'); overlay.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  overlay.loadFile(path.join(__dirname, 'overlay.html')); overlay.webContents.on('did-finish-load', draw); overlay.on('closed', () => { overlay = null; });

  const moved = () => { place(); main?.webContents.send('displays', displays()); };
  for (const n of ['display-added', 'display-removed', 'display-metrics-changed']) screen.on(n, moved);
}

const from = (e, w) => w && e.sender === w.webContents && e.senderFrame === w.webContents.mainFrame;
ipcMain.handle('displays', e => from(e, main) ? displays() : []);
ipcMain.on('overlay', (e, s) => { if (from(e, main)) { state = clean(s); draw(); } });
ipcMain.on('hover', (e, on) => { if (from(e, overlay)) overlay.setIgnoreMouseEvents(!on, { forward: true }); });
ipcMain.on('pick', (e, key) => { if (from(e, overlay)) { const x = state.items.find(i => i.key === String(key)); if (x) { main?.webContents.send('pick', x.key); if (x.s) showMain(); } } });

app.whenReady().then(start); app.on('window-all-closed', () => app.quit());
module.exports = { get: () => ({ main, overlay, state }) };
