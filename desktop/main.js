// The desktop window around the web build. The game itself knows nothing about Electron.
import { existsSync } from 'node:fs';
import { dirname, join, normalize, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { app, BrowserWindow, Menu, net, powerSaveBlocker, protocol } from 'electron';

const here = dirname(fileURLToPath(import.meta.url));
// Installed copies carry the build beside this file; in the repo it is one folder up.
const root = [join(here, 'dist'), join(here, '..', 'dist')].find((d) => existsSync(d));
const HOME = 'app://pelea/';

// Keep progress in one place, whether the game is opened from Heroic's sandbox or from the desktop.
if (process.env.PELEA_SAVE) app.setPath('userData', process.env.PELEA_SAVE);
// A controller press does not count as a click, so without this the game would start silent.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
// Without "stream" the opening films fail to play.
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

function open() {
  const win = new BrowserWindow({
    width: 1280, height: 720, title: 'Pelea', backgroundColor: '#2b2233', autoHideMenuBar: true,
    fullscreen: !process.argv.includes('--windowed'), icon: join(here, 'icon.png'),
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false },
  });
  // The game never leaves its own files.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => { if (!e.url.startsWith(HOME)) e.preventDefault(); });
  win.webContents.on('before-input-event', (_e, key) => {
    if (key.type === 'keyDown' && key.key === 'F11') win.setFullScreen(!win.isFullScreen());
  });
  void win.loadURL(`${HOME}index.html`);
  return win;
}

if (!root) {
  console.error('Pelea has not been built yet. Run "npm run build" first.');
  app.exit(1);
} else if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  let win;
  app.on('second-instance', () => { win?.focus(); });
  app.on('window-all-closed', () => app.quit());
  void app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    protocol.handle('app', (request) => {
      const file = normalize(join(root, decodeURIComponent(new URL(request.url).pathname)));
      return file.startsWith(root + sep) ? net.fetch(pathToFileURL(file).href) : new Response(null, { status: 404 });
    });
    // Controllers do not keep the screen awake by themselves.
    powerSaveBlocker.start('prevent-display-sleep');
    win = open();
  });
}
