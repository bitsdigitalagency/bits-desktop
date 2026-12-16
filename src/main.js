'use strict';
/**
 * BITS Corporate desktop shell.
 *
 * Loads the live web app (https://bitscorporate.com) in a native window, so
 * every web deploy reaches desktop users instantly. The shell adds what a
 * browser tab can't: native notifications, a Dock/taskbar unread badge,
 * bits:// deep links, a proper app menu, remembered window size, launch at
 * login and auto-updates.
 */
const {
  app,
  BrowserWindow,
  Menu,
  Notification,
  dialog,
  ipcMain,
  nativeImage,
  session,
  shell,
} = require('electron');
const fs = require('fs');
const path = require('path');
const {
  cleanUserAgent,
  deepLinkToPath,
  isAppUrl,
  openDisposition,
} = require('./routing');

const APP_URL = (process.env.BITS_APP_URL || 'https://bitscorporate.com').replace(/\/+$/, '');
const IS_DEV = !app.isPackaged;
const IS_MAC = process.platform === 'darwin';

let mainWindow = null;
let pendingPath = null; // deep link received before the window existed
let badgeCount = 0;

// ── Single instance + deep links ─────────────────────────────────────────────

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_e, argv) => {
    // Windows/Linux deliver bits:// links as a CLI argument.
    const link = argv.find((a) => a.startsWith('bits://'));
    if (link) openPath(deepLinkToPath(link));
    showWindow();
  });
}

if (process.defaultApp && process.argv.length >= 2) {
  app.setAsDefaultProtocolClient('bits', process.execPath, [path.resolve(process.argv[1])]);
} else {
  app.setAsDefaultProtocolClient('bits');
}

app.on('open-url', (event, link) => {
  // macOS delivers bits:// links here (also before 'ready').
  event.preventDefault();
  const p = deepLinkToPath(link);
  if (mainWindow) openPath(p);
  else pendingPath = p;
});

function openPath(p) {
  if (!p || !mainWindow) return;
  // The web app listens for this and routes client-side (no reload).
  mainWindow.webContents.send('bits:navigate', p);
  showWindow();
}

function showWindow() {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

// ── Window state ─────────────────────────────────────────────────────────────

const statePath = () => path.join(app.getPath('userData'), 'window-state.json');

function loadState() {
  try {
    return JSON.parse(fs.readFileSync(statePath(), 'utf8'));
  } catch {
    return { width: 1360, height: 880 };
  }
}

function saveState(win) {
  try {
    const b = win.getNormalBounds();
    fs.writeFileSync(
      statePath(),
      JSON.stringify({ ...b, maximized: win.isMaximized() }),
    );
  } catch {
    /* non-fatal */
  }
}

// ── Windows ──────────────────────────────────────────────────────────────────

function popupOptions(parent) {
  return {
    width: 560,
    height: 720,
    parent,
    modal: false,
    autoHideMenuBar: true,
    backgroundColor: '#ffffff',
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  };
}

function wireLinks(contents) {
  contents.setWindowOpenHandler(({ url, features }) => {
    if (openDisposition(url, features) === 'popup') {
      return { action: 'allow', overrideBrowserWindowOptions: popupOptions(mainWindow) };
    }
    if (/^https?:|^mailto:|^tel:/i.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
}

function createWindow() {
  const state = loadState();
  mainWindow = new BrowserWindow({
    ...state,
    minWidth: 900,
    minHeight: 600,
    title: 'BITS Corporate',
    show: false,
    backgroundColor: '#0d1117',
    icon: path.join(__dirname, '..', 'build', IS_MAC ? 'icon.png' : 'icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: true,
    },
  });
  if (state.maximized) mainWindow.maximize();

  const wc = mainWindow.webContents;
  wc.setUserAgent(cleanUserAgent(wc.getUserAgent()));
  wireLinks(wc);

  // Popups (sign-in) get the same clean UA and the same link rules.
  wc.on('did-create-window', (child) => {
    child.webContents.setUserAgent(cleanUserAgent(child.webContents.getUserAgent()));
    wireLinks(child.webContents);
  });

  // The main window only ever shows our own site.
  wc.on('will-navigate', (e, url) => {
    if (!isAppUrl(url)) {
      e.preventDefault();
      void shell.openExternal(url);
    }
  });

  wc.on('did-fail-load', (_e, code, _desc, url, isMainFrame) => {
    if (!isMainFrame || code === -3) return; // -3 = aborted (normal on redirects)
    void mainWindow.loadFile(path.join(__dirname, 'offline.html'), {
      query: { retry: url || APP_URL },
    });
  });

  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.on('close', (e) => {
    saveState(mainWindow);
    // macOS convention: closing the window keeps the app (and notifications) running.
    if (IS_MAC && !app.isQuitting) {
      e.preventDefault();
      mainWindow.hide();
    }
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  const startPath = pendingPath || '/dashboard';
  pendingPath = null;
  void mainWindow.loadURL(`${APP_URL}${startPath}`);
}

// ── Bridge from the web app (see preload.js) ─────────────────────────────────

ipcMain.on('bits:badge', (_e, n) => {
  badgeCount = Math.max(0, Math.min(9999, Number(n) || 0));
  app.setBadgeCount(badgeCount);
  if (IS_MAC && app.dock) app.dock.setBadge(badgeCount ? String(badgeCount) : '');
});

ipcMain.on('bits:notify', (_e, payload) => {
  if (!Notification.isSupported() || !payload || typeof payload.title !== 'string') return;
  const n = new Notification({
    title: payload.title.slice(0, 120),
    body: typeof payload.body === 'string' ? payload.body.slice(0, 240) : '',
    silent: !!payload.silent,
  });
  n.on('click', () => {
    if (typeof payload.link === 'string' && payload.link.startsWith('/')) openPath(payload.link);
    else showWindow();
  });
  n.show();
  if (IS_MAC && app.dock && !(mainWindow && mainWindow.isFocused())) app.dock.bounce('informational');
});

ipcMain.handle('bits:info', () => ({
  version: app.getVersion(),
  platform: process.platform,
}));

ipcMain.on('bits:retry', (_e, url) => {
  if (mainWindow) void mainWindow.loadURL(typeof url === 'string' && isAppUrl(url) ? url : `${APP_URL}/dashboard`);
});

// ── Menu ─────────────────────────────────────────────────────────────────────

function go(p) {
  return () => openPath(p);
}

function buildMenu() {
  const openAtLogin = app.getLoginItemSettings().openAtLogin;
  const template = [
    ...(IS_MAC
      ? [
          {
            label: app.name,
            submenu: [
              { role: 'about' },
              { label: 'Check for Updates…', click: () => checkForUpdates(true) },
              { type: 'separator' },
              {
                label: 'Open at Login',
                type: 'checkbox',
                checked: openAtLogin,
                click: (item) => app.setLoginItemSettings({ openAtLogin: item.checked }),
              },
              { type: 'separator' },
              { role: 'services' },
              { type: 'separator' },
              { role: 'hide' },
              { role: 'hideOthers' },
              { role: 'unhide' },
              { type: 'separator' },
              { role: 'quit' },
            ],
          },
        ]
      : [{ label: 'File', submenu: [{ role: 'quit' }] }]),
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        ...(IS_DEV ? [{ role: 'toggleDevTools' }] : []),
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Go',
      submenu: [
        { label: 'Back', accelerator: 'CmdOrCtrl+[', click: () => mainWindow?.webContents.navigationHistory.goBack() },
        { label: 'Forward', accelerator: 'CmdOrCtrl+]', click: () => mainWindow?.webContents.navigationHistory.goForward() },
        { type: 'separator' },
        { label: 'Dashboard', accelerator: 'CmdOrCtrl+1', click: go('/dashboard') },
        { label: 'Messages', accelerator: 'CmdOrCtrl+2', click: go('/messages') },
        { label: 'Clients', accelerator: 'CmdOrCtrl+3', click: go('/clients') },
        { label: 'Calendar', accelerator: 'CmdOrCtrl+4', click: go('/calendar') },
        { label: 'Invoices', accelerator: 'CmdOrCtrl+5', click: go('/invoices') },
        { label: 'Settings', accelerator: 'CmdOrCtrl+,', click: go('/settings') },
      ],
    },
    { role: 'windowMenu' },
    {
      role: 'help',
      submenu: [
        { label: 'BITS Corporate Website', click: () => shell.openExternal('https://bitscorporate.com') },
        { label: 'Contact Support', click: () => shell.openExternal('mailto:support@bitscorporate.com') },
        ...(IS_MAC ? [] : [{ label: 'Check for Updates…', click: () => checkForUpdates(true) }]),
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ── Auto-update (GitHub Releases) ────────────────────────────────────────────

let updater = null;
function getUpdater() {
  if (updater || IS_DEV) return updater;
  try {
    updater = require('electron-updater').autoUpdater;
    updater.autoDownload = true;
    updater.autoInstallOnAppQuit = true;
    updater.on('update-downloaded', (info) => {
      void dialog
        .showMessageBox({
          type: 'info',
          buttons: ['Restart now', 'Later'],
          defaultId: 0,
          message: `BITS Corporate ${info.version} is ready`,
          detail: 'Restart to finish updating.',
        })
        .then(({ response }) => {
          if (response === 0) {
            app.isQuitting = true;
            updater.quitAndInstall();
          }
        });
    });
  } catch {
    updater = null;
  }
  return updater;
}

function checkForUpdates(manual) {
  const u = getUpdater();
  if (!u) {
    if (manual) void dialog.showMessageBox({ message: 'Updates are checked in the installed app.' });
    return;
  }
  u.checkForUpdates()
    .then((r) => {
      if (manual && (!r || !r.isUpdateAvailable)) {
        void dialog.showMessageBox({ message: `You're on the latest version (${app.getVersion()}).` });
      }
    })
    .catch((err) => {
      if (manual) void dialog.showMessageBox({ type: 'warning', message: 'Could not check for updates', detail: String(err && err.message ? err.message : err) });
    });
}

// ── Lifecycle ────────────────────────────────────────────────────────────────

app.whenReady().then(() => {
  // Notifications and clipboard are fine; refuse camera/mic/location prompts.
  session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => {
    cb(['notifications', 'clipboard-sanitized-write', 'fullscreen'].includes(permission));
  });

  if (IS_MAC && app.dock) {
    const icon = nativeImage.createFromPath(path.join(__dirname, '..', 'build', 'icon.png'));
    if (!icon.isEmpty() && IS_DEV) app.dock.setIcon(icon);
  }
  app.setAboutPanelOptions({
    applicationName: 'BITS Corporate',
    applicationVersion: app.getVersion(),
    copyright: '© BITS S.A.R.L.',
    website: 'https://bitscorporate.com',
  });

  buildMenu();
  createWindow();

  // Windows: a bits:// link that launched the app arrives in argv.
  const link = process.argv.find((a) => a.startsWith('bits://'));
  if (link) pendingPath = deepLinkToPath(link);

  setTimeout(() => checkForUpdates(false), 10_000);
  setInterval(() => checkForUpdates(false), 6 * 60 * 60 * 1000);
});

app.on('activate', () => {
  if (mainWindow) showWindow();
  else createWindow();
});

app.on('before-quit', () => {
  app.isQuitting = true;
});

app.on('window-all-closed', () => {
  if (!IS_MAC) app.quit();
});
