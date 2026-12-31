import {
  app,
  BrowserWindow,
  ipcMain,
  Menu,
  nativeImage,
  session,
  shell,
  type IpcMainInvokeEvent,
} from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { startEmbeddedServer, type EmbeddedServerHandle } from './embeddedServer';
import {
  DukaanSqliteStore,
  type StoredOutboxRecord,
  type StoredSnapshotRecord,
} from './sqliteStore';

const ALLOWED_OAUTH_HOST_PATTERNS = [
  /(^|\.)accounts\.google\.com$/i,
  /(^|\.)apis\.google\.com$/i,
  /(^|\.)google\.com$/i,
  /(^|\.)gstatic\.com$/i,
  /(^|\.)firebaseapp\.com$/i,
  /(^|\.)web\.app$/i,
];

let mainWindow: BrowserWindow | null = null;
let sqliteStore: DukaanSqliteStore | null = null;
let embeddedServer: EmbeddedServerHandle | null = null;
let appOrigin = '';

function isAllowedOAuthUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    return ALLOWED_OAUTH_HOST_PATTERNS.some((re) => re.test(parsed.hostname));
  } catch {
    return false;
  }
}

function isSafeExternalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function assertTrustedSender(event: IpcMainInvokeEvent): void {
  const frameUrl = event.senderFrame?.url || '';
  if (!appOrigin || !frameUrl.startsWith(appOrigin)) {
    throw new Error('Unauthorized IPC sender origin.');
  }
}

function resolveAppIconPath(): string | undefined {
  const candidates = [
    path.join(app.getAppPath(), 'build', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    path.join(app.getAppPath(), 'build', 'icon.png'),
    path.join(__dirname, '..', 'build', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    path.join(__dirname, '..', 'build', 'icon.png'),
  ];
  return candidates.find((p) => fs.existsSync(p));
}

function getStore(): DukaanSqliteStore {
  if (!sqliteStore) {
    const dbPath = path.join(app.getPath('userData'), 'dukaanai.sqlite');
    sqliteStore = new DukaanSqliteStore(dbPath);
  }
  return sqliteStore;
}

function registerIpcHandlers(): void {
  ipcMain.handle('dukaan:info', (event) => {
    assertTrustedSender(event);
    const store = getStore();
    return {
      appName: app.getName() || 'DukaanAI',
      version: app.getVersion(),
      platform: process.platform,
      arch: process.arch,
      electronVersion: process.versions.electron,
      nodeVersion: process.versions.node,
      sqliteDbPath: store.getFilePath(),
      isPackaged: app.isPackaged,
    };
  });

  ipcMain.handle('dukaan:db:getMeta', (event, key: unknown, fallback: unknown) => {
    assertTrustedSender(event);
    return getStore().getMeta(String(key ?? ''), fallback);
  });

  ipcMain.handle('dukaan:db:setMeta', (event, key: unknown, value: unknown) => {
    assertTrustedSender(event);
    getStore().setMeta(String(key ?? ''), value);
    return true;
  });

  ipcMain.handle(
    'dukaan:db:nextOfflineSequence',
    (event, workspaceId: unknown, dateIso: unknown) => {
      assertTrustedSender(event);
      return getStore().nextOfflineSequence(String(workspaceId ?? ''), String(dateIso ?? ''));
    }
  );

  ipcMain.handle('dukaan:db:saveSnapshot', (event, snapshot: unknown) => {
    assertTrustedSender(event);
    getStore().saveWorkspaceSnapshot(snapshot as StoredSnapshotRecord);
    return true;
  });

  ipcMain.handle('dukaan:db:loadSnapshot', (event, workspaceId: unknown) => {
    assertTrustedSender(event);
    return getStore().loadWorkspaceSnapshot(String(workspaceId ?? ''));
  });

  ipcMain.handle('dukaan:db:listOutbox', (event, workspaceId: unknown) => {
    assertTrustedSender(event);
    return getStore().listOutboxItems(String(workspaceId ?? ''));
  });

  ipcMain.handle('dukaan:db:upsertOutbox', (event, item: unknown) => {
    assertTrustedSender(event);
    getStore().upsertOutboxItem(item as StoredOutboxRecord);
    return true;
  });

  ipcMain.handle(
    'dukaan:db:replaceOutbox',
    (event, workspaceId: unknown, items: unknown[]) => {
      assertTrustedSender(event);
      getStore().replaceOutboxForWorkspace(
        String(workspaceId ?? ''),
        Array.isArray(items) ? (items as StoredOutboxRecord[]) : []
      );
      return true;
    }
  );

  ipcMain.handle('dukaan:db:clearSyncedOutbox', (event, workspaceId: unknown) => {
    assertTrustedSender(event);
    return getStore().clearSyncedOutboxItems(String(workspaceId ?? ''));
  });

  ipcMain.handle('dukaan:db:stats', (event, workspaceId?: unknown) => {
    assertTrustedSender(event);
    const ws = typeof workspaceId === 'string' && workspaceId.trim() ? workspaceId : undefined;
    return getStore().getStats(ws);
  });

  ipcMain.handle('dukaan:app:openExternal', async (event, rawUrl: unknown) => {
    assertTrustedSender(event);
    if (typeof rawUrl === 'string' && isSafeExternalUrl(rawUrl)) {
      await shell.openExternal(rawUrl);
      return true;
    }
    return false;
  });

  ipcMain.handle('dukaan:app:checkUpdates', async (event) => {
    assertTrustedSender(event);
    if (!app.isPackaged) {
      return {
        supported: false,
        status: 'dev',
        message: 'Automatic updates run in the installed Windows application.',
      };
    }
    try {
      // Optional runtime import so dev/unconfigured builds never crash
      const updaterModule = (await import('electron-updater' as string)) as {
        autoUpdater?: {
          autoDownload: boolean;
          checkForUpdatesAndNotify: () => Promise<{ updateInfo?: { version?: string } } | null>;
        };
      };
      if (!updaterModule.autoUpdater) {
        return {
          supported: false,
          status: 'unavailable',
          message: 'Auto-updater is not configured for this build.',
        };
      }
      updaterModule.autoUpdater.autoDownload = false;
      const result = await updaterModule.autoUpdater.checkForUpdatesAndNotify();
      return {
        supported: true,
        status: 'checked',
        latestVersion: result?.updateInfo?.version ?? app.getVersion(),
      };
    } catch {
      return {
        supported: false,
        status: 'offline_or_unconfigured',
        message: 'Could not reach the update server right now.',
      };
    }
  });
}

function buildAppMenu(): void {
  const menu = Menu.buildFromTemplate([
    {
      label: 'File',
      submenu: [
        { role: 'reload', label: 'Reload DukaanAI' },
        { type: 'separator' },
        { role: 'quit', label: 'Exit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Window',
      submenu: [{ role: 'minimize' }, { role: 'close' }],
    },
  ]);
  Menu.setApplicationMenu(menu);
}

interface SavedBounds {
  width: number;
  height: number;
  x?: number;
  y?: number;
  isMaximized?: boolean;
}

async function createMainWindow(): Promise<void> {
  const store = getStore();
  const savedBounds = store.getMeta<SavedBounds | null>('window_bounds', null);
  const iconPath = resolveAppIconPath();
  const icon = iconPath ? nativeImage.createFromPath(iconPath) : undefined;

  mainWindow = new BrowserWindow({
    title: 'DukaanAI',
    width: savedBounds?.width && savedBounds.width >= 1024 ? savedBounds.width : 1366,
    height: savedBounds?.height && savedBounds.height >= 640 ? savedBounds.height : 840,
    x: typeof savedBounds?.x === 'number' ? savedBounds.x : undefined,
    y: typeof savedBounds?.y === 'number' ? savedBounds.y : undefined,
    minWidth: 1024,
    minHeight: 640,
    backgroundColor: '#0B1528',
    autoHideMenuBar: true,
    show: false,
    frame: true, // Native Windows minimize, maximize, and close controls
    icon,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      nodeIntegrationInWorker: false,
      nodeIntegrationInSubFrames: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
    },
  });

  // Allow only camera (barcode/QR scanner) & clipboard write on the app origin
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    const reqUrl = webContents.getURL() || '';
    const isOwnOrigin = appOrigin && reqUrl.startsWith(appOrigin);
    if (isOwnOrigin && (permission === 'media' || permission === 'clipboard-sanitized-write')) {
      callback(true);
      return;
    }
    callback(false);
  });

  // Secure popup policy: allow Google/Firebase Sign-In popups in hardened child windows
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedOAuthUrl(url)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 520,
          height: 660,
          parent: mainWindow ?? undefined,
          modal: false,
          autoHideMenuBar: true,
          webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
            webSecurity: true,
          },
        },
      };
    }
    if (isSafeExternalUrl(url)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  // Prevent main renderer window from navigating away from DukaanAI origin
  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    if (appOrigin && targetUrl.startsWith(appOrigin)) return;
    if (isAllowedOAuthUrl(targetUrl)) return;
    event.preventDefault();
    if (isSafeExternalUrl(targetUrl)) {
      void shell.openExternal(targetUrl);
    }
  });

  mainWindow.once('ready-to-show', () => {
    if (!mainWindow) return;
    if (savedBounds?.isMaximized) {
      mainWindow.maximize();
    }
    mainWindow.show();
    mainWindow.focus();
  });

  const persistBounds = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    try {
      const isMaximized = mainWindow.isMaximized();
      const bounds = mainWindow.getNormalBounds();
      store.setMeta<SavedBounds>('window_bounds', {
        width: bounds.width,
        height: bounds.height,
        x: bounds.x,
        y: bounds.y,
        isMaximized,
      });
    } catch {
      // Ignore shutdown persistence errors
    }
  };

  mainWindow.on('resize', persistBounds);
  mainWindow.on('move', persistBounds);
  mainWindow.on('close', persistBounds);
  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  await mainWindow.loadURL(appOrigin);
}

// Enforce single running desktop instance (prevents SQLite lock races & duplicate counters)
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.setName('DukaanAI');
  if (process.platform === 'win32') {
    app.setAppUserModelId('pk.dukaanai.desktop');
  }

  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    buildAppMenu();
    getStore();

    const devUrl = process.env.DUKAAN_DESKTOP_DEV_URL;
    if (!app.isPackaged && devUrl && /^http:\/\/127\.0\.0\.1:\d+/.test(devUrl)) {
      appOrigin = new URL(devUrl).origin;
    } else {
      const appPath = app.getAppPath();
      embeddedServer = await startEmbeddedServer({
        distDir: path.join(appPath, 'dist'),
        firebaseConfigPath: path.join(appPath, 'firebase-applet-config.json'),
      });
      appOrigin = embeddedServer.url;
    }

    registerIpcHandlers();
    await createMainWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        void createMainWindow();
      }
    });
  });

  app.on('before-quit', async () => {
    if (sqliteStore) {
      sqliteStore.close();
      sqliteStore = null;
    }
    if (embeddedServer) {
      const srv = embeddedServer;
      embeddedServer = null;
      await srv.close();
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
