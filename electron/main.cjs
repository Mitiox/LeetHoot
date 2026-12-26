const { app, BrowserWindow, shell } = require('electron');
const path = require('path');

process.env.LEETHOOT_EMBEDDED = '1';
process.env.NODE_ENV = 'production';

let mainWindow = null;
let httpServer = null;

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  async function createWindow() {
    const serverModule = require(path.join(__dirname, '..', 'dist', 'server.cjs'));
    const { server, port } = await serverModule.startServer({ port: 0, host: '127.0.0.1' });
    httpServer = server;

    const appUrl = `http://127.0.0.1:${port}`;
    mainWindow = new BrowserWindow({
      width: 1220,
      height: 860,
      minWidth: 760,
      minHeight: 560,
      title: 'LeetHoot',
      icon: path.join(__dirname, '..', 'dist', 'favicon.ico'),
      backgroundColor: '#232832',
      autoHideMenuBar: true,
      show: false,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });

    mainWindow.once('ready-to-show', () => {
      mainWindow.show();
    });

    // Open external links (e.g. LeetCode problem pages) in the default system browser
    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
      if (url.startsWith('http://') || url.startsWith('https://')) {
        if (!url.startsWith(appUrl)) {
          shell.openExternal(url);
          return { action: 'deny' };
        }
      }
      return { action: 'allow' };
    });

    mainWindow.webContents.on('will-navigate', (event, url) => {
      if (!url.startsWith(appUrl)) {
        event.preventDefault();
        if (url.startsWith('http://') || url.startsWith('https://')) {
          shell.openExternal(url);
        }
      }
    });

    mainWindow.on('closed', () => {
      mainWindow = null;
    });

    await mainWindow.loadURL(appUrl);
  }

  app.whenReady().then(createWindow).catch((err) => {
    console.error('Failed to start LeetHoot:', err);
    app.quit();
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow().catch(console.error);
    }
  });

  app.on('before-quit', () => {
    if (httpServer) {
      httpServer.close();
      httpServer = null;
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
