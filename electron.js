const { app, BrowserWindow, Tray, Menu, nativeImage, shell } = require('electron');
const path = require('path');

// !! REPLACE THIS with your Railway URL after deploying !!
const SERVER_URL = 'https://YOUR-APP.railway.app';

let win  = null;
let tray = null;

function createWindow() {
  win = new BrowserWindow({
    width: 900, height: 620,
    minWidth: 800, minHeight: 560,
    title: 'Shadow Realm',
    backgroundColor: '#05000f',
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: { nodeIntegration: false, contextIsolation: true },
    show: false,
  });

  win.loadURL(SERVER_URL);
  win.once('ready-to-show', () => win.show());
  win.on('close', e => { if (!app.isQuitting) { e.preventDefault(); win.hide(); } });
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });

  // Show error page if server unreachable
  win.webContents.on('did-fail-load', () => {
    win.loadURL('data:text/html,<body style="background:#05000f;color:#c8a0ff;font-family:serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;flex-direction:column"><h2>☽ Connecting to Shadow Realm...</h2><p style="color:#4a3060">Make sure you are connected to the internet</p><button onclick="location.reload()" style="margin-top:20px;padding:10px 24px;background:rgba(80,0,140,.8);border:1px solid #6040a0;color:#e0c0ff;cursor:pointer;font-size:14px;border-radius:8px">Retry</button></body>');
  });
}

function createTray() {
  let icon;
  try { icon = nativeImage.createFromPath(path.join(__dirname, 'icon.png')).resize({ width: 16, height: 16 }); }
  catch { icon = nativeImage.createEmpty(); }
  tray = new Tray(icon);
  tray.setToolTip('Shadow Realm');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: '🎮  Open Shadow Realm', click: () => { win.show(); win.focus(); } },
    { label: '🌐  Open in Browser',   click: () => shell.openExternal(SERVER_URL) },
    { type: 'separator' },
    { label: '⏏  Quit', click: () => { app.isQuitting = true; app.quit(); } }
  ]));
  tray.on('double-click', () => { win.show(); win.focus(); });
}

app.whenReady().then(() => { createWindow(); createTray(); });
app.on('activate', () => { if (win) { win.show(); win.focus(); } });
app.on('before-quit', () => { app.isQuitting = true; });
