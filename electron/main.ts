import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  safeStorage,
  session,
  shell,
  type IpcMainInvokeEvent,
} from 'electron';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { OFFLINE_CSP_HEADER, startEmbeddedServer, type EmbeddedServerHandle } from './embeddedServer';
import { LlamaEngineManager } from './llamaEngine';
import { getSystemMemoryInfo } from './localAiConfig';
import {
  createLocalKeyProvider,
  encryptAutoBackupWithMasterKey,
  type EncryptionKeyProvider,
} from './securityCore';
import {
  DukaanSqliteStore,
  type StoredOutboxRecord,
  type StoredSnapshotRecord,
} from './sqliteStore';

let mainWindow: BrowserWindow | null = null;
let sqliteStore: DukaanSqliteStore | null = null;
let llamaEngine: LlamaEngineManager | null = null;
let embeddedServer: EmbeddedServerHandle | null = null;
let autoBackupTimer: ReturnType<typeof setInterval> | null = null;
let appOrigin = '';
let isQuitting = false;

const MAX_BACKUP_FILE_BYTES = 64 * 1024 * 1024; // 64 MB safety cap
const ALLOWED_BACKUP_EXTS = new Set(['.dkbak', '.json']);

function isSameOrigin(targetUrl: string, expectedOrigin: string): boolean {
  if (!expectedOrigin || !targetUrl) return false;
  try {
    return new URL(targetUrl).origin === expectedOrigin;
  } catch {
    return false;
  }
}

function assertTrustedSender(event: IpcMainInvokeEvent): void {
  const frameUrl = event.senderFrame?.url || '';
  if (!isSameOrigin(frameUrl, appOrigin)) {
    throw new Error('Unauthorized IPC sender origin.');
  }
}

function assertNonEmptyString(value: unknown, label: string, maxLen = 256): string {
  if (typeof value !== 'string') {
    throw new Error(`Invalid ${label}.`);
  }
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > maxLen) {
    throw new Error(`Invalid ${label} length.`);
  }
  return trimmed;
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

/**
 * Seals the 256-bit SQLite master encryption key using Electron `safeStorage`
 * (Windows DPAPI / Credential Manager on Windows, Keychain on macOS, Secret Service on Linux).
 * Never stores a hardcoded key anywhere in source code or installers.
 */
function createOsProtectedKeyProvider(userDataDir: string): EncryptionKeyProvider {
  const dpapiKeyFile = path.join(userDataDir, 'master.key.dpapi');
  if (safeStorage.isEncryptionAvailable()) {
    let keyBuf: Buffer;
    if (fs.existsSync(dpapiKeyFile)) {
      const sealed = fs.readFileSync(dpapiKeyFile);
      const hex = safeStorage.decryptString(sealed).trim();
      const parsed = Buffer.from(hex, 'hex');
      if (parsed.length !== 32) {
        throw new Error('OS-protected database encryption key is invalid or corrupted.');
      }
      keyBuf = parsed;
    } else {
      keyBuf = crypto.randomBytes(32);
      const sealed = safeStorage.encryptString(keyBuf.toString('hex'));
      fs.writeFileSync(dpapiKeyFile, sealed, { mode: 0o600 });
    }
    return {
      getKey: () => Buffer.from(keyBuf),
      source: process.platform === 'win32' ? 'windows_dpapi' : 'os_keychain',
    };
  }
  return createLocalKeyProvider(userDataDir);
}

function getDefaultBackupDir(): string {
  const dir = path.join(app.getPath('userData'), 'backups');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function isSafePathInsideDir(targetPath: string, baseDir: string): boolean {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(targetPath);
  return resolvedTarget.startsWith(resolvedBase + path.sep);
}

function getAiDirs(): { binDir: string; modelsDir: string } {
  const base = path.join(app.getPath('userData'), 'ai');
  const binDir = path.join(base, 'bin');
  const modelsDir = path.join(base, 'models');
  fs.mkdirSync(binDir, { recursive: true, mode: 0o700 });
  fs.mkdirSync(modelsDir, { recursive: true, mode: 0o700 });
  return { binDir, modelsDir };
}

function getLlamaEngine(): LlamaEngineManager {
  if (!llamaEngine) {
    const store = getStore();
    const { binDir, modelsDir } = getAiDirs();
    const resourcesBin = path.join(process.resourcesPath || '', 'llama');
    llamaEngine = new LlamaEngineManager({
      store,
      extraBinDirs: [binDir, resourcesBin],
      extraModelDirs: [modelsDir],
    });
  }
  return llamaEngine;
}

function getStore(): DukaanSqliteStore {
  if (!sqliteStore) {
    const userDataDir = app.getPath('userData');
    fs.mkdirSync(userDataDir, { recursive: true });
    const dbPath = path.join(userDataDir, 'dukaanai.sqlite');
    const keyProvider = createOsProtectedKeyProvider(userDataDir);
    sqliteStore = new DukaanSqliteStore(dbPath, keyProvider);
    // Transparently encrypt any legacy plaintext records left from older installs
    sqliteStore.migratePlaintextRecords();
  }
  return sqliteStore;
}

function performAutomaticBackup(force = false): { created: boolean; filePath?: string; error?: string } {
  try {
    const store = getStore();
    const owner = store.getPrimaryOwnerAccount();
    if (!owner) return { created: false };

    const policy = store.getSecurityPolicy(owner.ownerId);
    if (!force && !policy.autoBackupEnabled) return { created: false };

    const lastMs = policy.lastAutoBackupAtIso ? Date.parse(policy.lastAutoBackupAtIso) : 0;
    const intervalMs = Math.max(1, policy.autoBackupIntervalHours) * 60 * 60 * 1000;
    if (!force && lastMs && Date.now() - lastMs < intervalMs) {
      return { created: false };
    }

    const backupDir =
      policy.autoBackupDir && fs.existsSync(policy.autoBackupDir)
        ? path.resolve(policy.autoBackupDir)
        : getDefaultBackupDir();
    fs.mkdirSync(backupDir, { recursive: true });

    const bundle = store.exportOwnerBundle(owner.ownerId);
    const encryptedContent = encryptAutoBackupWithMasterKey(
      JSON.stringify(bundle),
      store.getMasterKeyCopy()
    );
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `dukaanai-autobackup-${stamp}.dkabak`;
    const filePath = path.resolve(backupDir, filename);
    if (!isSafePathInsideDir(filePath, backupDir)) {
      return { created: false, error: 'Invalid backup destination path.' };
    }

    const tempPath = `${filePath}.tmp`;
    fs.writeFileSync(tempPath, encryptedContent, { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tempPath, filePath);

    // Enforce retention cap strictly on DukaanAI auto-backup files
    const entries = fs
      .readdirSync(backupDir)
      .filter((name) => name.startsWith('dukaanai-autobackup-') && name.endsWith('.dkabak'))
      .sort()
      .reverse();
    const keep = Math.max(2, policy.backupRetentionCount);
    for (const oldFile of entries.slice(keep)) {
      const oldFull = path.resolve(backupDir, oldFile);
      if (isSafePathInsideDir(oldFull, backupDir)) {
        try {
          fs.unlinkSync(oldFull);
        } catch {
          // Ignore individual unlink failures
        }
      }
    }

    store.setSecurityPolicy(owner.ownerId, { lastAutoBackupAtIso: new Date().toISOString() });
    store.appendAuditLog({
      ownerId: owner.ownerId,
      actorId: 'system',
      actorName: 'Auto-Backup Scheduler',
      actorUsername: 'system',
      actorRole: 'system',
      action: 'auto_backup_created',
      targetType: 'backup',
      severity: 'info',
      summary: `Automatic encrypted local backup created (${filename}).`,
    });
    return { created: true, filePath };
  } catch (err) {
    return {
      created: false,
      error: err instanceof Error ? err.message : 'Automatic backup failed.',
    };
  }
}

function registerIpcHandlers(): void {
  ipcMain.handle('dukaan:info', (event) => {
    assertTrustedSender(event);
    const store = getStore();
    const enc = store.getEncryptionInfo();
    return {
      appName: app.getName() || 'DukaanAI',
      version: app.getVersion(),
      platform: process.platform,
      arch: process.arch,
      electronVersion: process.versions.electron,
      nodeVersion: process.versions.node,
      sqliteDbPath: store.getFilePath(),
      defaultBackupDir: getDefaultBackupDir(),
      encryptionAlgorithm: enc.algorithm,
      keySource: enc.keySource,
      offlineOnly: true,
      isPackaged: app.isPackaged,
    };
  });

  ipcMain.handle('dukaan:db:getMeta', (event, key: unknown, fallback: unknown) => {
    assertTrustedSender(event);
    const safeKey = assertNonEmptyString(key, 'meta key', 160);
    return getStore().getMeta(safeKey, fallback);
  });

  ipcMain.handle('dukaan:db:setMeta', (event, key: unknown, value: unknown) => {
    assertTrustedSender(event);
    const safeKey = assertNonEmptyString(key, 'meta key', 160);
    // Block renderer from tampering directly with security policies or AI engine paths via generic meta setter
    if (safeKey.startsWith('security_policy_') || safeKey.startsWith('local_ai_settings_')) {
      throw new Error('Security and AI settings must be updated through owner-only APIs.');
    }
    getStore().setMeta(safeKey, value);
    return true;
  });

  ipcMain.handle(
    'dukaan:db:nextOfflineSequence',
    (event, workspaceId: unknown, dateIso: unknown) => {
      assertTrustedSender(event);
      return getStore().nextOfflineSequence(
        assertNonEmptyString(workspaceId, 'workspaceId', 128),
        String(dateIso ?? '').slice(0, 32)
      );
    }
  );

  ipcMain.handle('dukaan:db:saveSnapshot', (event, snapshot: unknown) => {
    assertTrustedSender(event);
    if (!snapshot || typeof snapshot !== 'object') {
      throw new Error('Invalid snapshot payload.');
    }
    getStore().saveWorkspaceSnapshot(snapshot as StoredSnapshotRecord);
    return true;
  });

  ipcMain.handle('dukaan:db:loadSnapshot', (event, workspaceId: unknown) => {
    assertTrustedSender(event);
    return getStore().loadWorkspaceSnapshot(assertNonEmptyString(workspaceId, 'workspaceId', 128));
  });

  ipcMain.handle('dukaan:db:listOutbox', (event, workspaceId: unknown) => {
    assertTrustedSender(event);
    return getStore().listOutboxItems(assertNonEmptyString(workspaceId, 'workspaceId', 128));
  });

  ipcMain.handle('dukaan:db:upsertOutbox', (event, item: unknown) => {
    assertTrustedSender(event);
    if (!item || typeof item !== 'object') {
      throw new Error('Invalid outbox record.');
    }
    getStore().upsertOutboxItem(item as StoredOutboxRecord);
    return true;
  });

  ipcMain.handle(
    'dukaan:db:replaceOutbox',
    (event, workspaceId: unknown, items: unknown[]) => {
      assertTrustedSender(event);
      getStore().replaceOutboxForWorkspace(
        assertNonEmptyString(workspaceId, 'workspaceId', 128),
        Array.isArray(items) ? (items as StoredOutboxRecord[]) : []
      );
      return true;
    }
  );

  ipcMain.handle('dukaan:db:clearSyncedOutbox', (event, workspaceId: unknown) => {
    assertTrustedSender(event);
    return getStore().clearSyncedOutboxItems(assertNonEmptyString(workspaceId, 'workspaceId', 128));
  });

  ipcMain.handle('dukaan:db:stats', (event, workspaceId?: unknown) => {
    assertTrustedSender(event);
    const ws = typeof workspaceId === 'string' && workspaceId.trim() ? workspaceId.trim() : undefined;
    return getStore().getStats(ws);
  });

  ipcMain.handle('dukaan:security:integrityCheck', (event, workspaceId?: unknown) => {
    assertTrustedSender(event);
    const ws = typeof workspaceId === 'string' && workspaceId.trim() ? workspaceId.trim() : undefined;
    return getStore().runIntegrityCheck(ws);
  });

  // Safe OS-dialog-gated backup folder selection (no arbitrary filesystem paths from renderer)
  ipcMain.handle('dukaan:backup:pickDirectory', async (event) => {
    assertTrustedSender(event);
    if (!mainWindow) return { canceled: true };
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Choose Local Encrypted Backup Folder',
      properties: ['openDirectory', 'createDirectory'],
      defaultPath: getDefaultBackupDir(),
    });
    if (result.canceled || !result.filePaths[0]) {
      return { canceled: true };
    }
    const chosenDir = path.resolve(result.filePaths[0]);
    const store = getStore();
    const owner = store.getPrimaryOwnerAccount();
    if (owner) {
      store.setSecurityPolicy(owner.ownerId, { autoBackupDir: chosenDir });
      store.appendAuditLog({
        ownerId: owner.ownerId,
        actorId: owner.id,
        actorName: owner.name,
        actorUsername: owner.username,
        actorRole: 'owner',
        action: 'backup_directory_changed',
        targetType: 'backup',
        severity: 'info',
        summary: `Updated local automatic backup directory.`,
      });
    }
    return { canceled: false, directoryPath: chosenDir };
  });

  ipcMain.handle(
    'dukaan:backup:saveEncryptedFile',
    async (event, defaultFilename: unknown, content: unknown) => {
      assertTrustedSender(event);
      if (!mainWindow) return { canceled: true };
      const rawName = assertNonEmptyString(defaultFilename, 'backup filename', 120);
      const safeName = path.basename(rawName).replace(/[^a-zA-Z0-9._-]/g, '_');
      if (typeof content !== 'string' || Buffer.byteLength(content, 'utf8') > MAX_BACKUP_FILE_BYTES) {
        throw new Error('Backup content exceeds safe size limit.');
      }
      const result = await dialog.showSaveDialog(mainWindow, {
        title: 'Save Encrypted DukaanAI Backup',
        defaultPath: path.join(getDefaultBackupDir(), safeName.endsWith('.dkbak') ? safeName : `${safeName}.dkbak`),
        filters: [{ name: 'DukaanAI Encrypted Backup', extensions: ['dkbak'] }],
      });
      if (result.canceled || !result.filePath) return { canceled: true };
      const target = path.resolve(result.filePath);
      const tempPath = `${target}.tmp`;
      fs.writeFileSync(tempPath, content, { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(tempPath, target);
      return { canceled: false, filePath: target };
    }
  );

  ipcMain.handle('dukaan:backup:openEncryptedFile', async (event) => {
    assertTrustedSender(event);
    if (!mainWindow) return { canceled: true };
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Select Encrypted DukaanAI Backup File',
      properties: ['openFile'],
      defaultPath: getDefaultBackupDir(),
      filters: [{ name: 'DukaanAI Encrypted Backup', extensions: ['dkbak', 'json'] }],
    });
    if (result.canceled || !result.filePaths[0]) return { canceled: true };
    const target = path.resolve(result.filePaths[0]);
    const ext = path.extname(target).toLowerCase();
    if (!ALLOWED_BACKUP_EXTS.has(ext)) {
      throw new Error('Unsupported file type. Select a .dkbak or .json backup file.');
    }
    const stat = fs.statSync(target);
    if (stat.size > MAX_BACKUP_FILE_BYTES) {
      throw new Error('Selected backup file exceeds the 64 MB safety limit.');
    }
    const content = fs.readFileSync(target, 'utf8');
    return { canceled: false, fileName: path.basename(target), content };
  });

  ipcMain.handle('dukaan:backup:runAutoBackup', (event) => {
    assertTrustedSender(event);
    return performAutomaticBackup(true);
  });

  // Safe OS-dialog-gated local llama.cpp model & engine pickers (model files stay outside app installer)
  ipcMain.handle('dukaan:ai:getSystemInfo', (event) => {
    assertTrustedSender(event);
    const { binDir, modelsDir } = getAiDirs();
    return {
      ...getSystemMemoryInfo(),
      binDir,
      modelsDir,
    };
  });

  ipcMain.handle('dukaan:ai:pickModelFile', async (event) => {
    assertTrustedSender(event);
    if (!mainWindow) return { canceled: true };
    const { modelsDir } = getAiDirs();
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Select Quantized GGUF Model File (e.g. Qwen 2.5 1.5B Instruct Q4_K_M)',
      properties: ['openFile'],
      defaultPath: modelsDir,
      filters: [{ name: 'GGUF Quantized Models', extensions: ['gguf'] }],
    });
    if (result.canceled || !result.filePaths[0]) return { canceled: true };
    return { canceled: false, filePath: path.resolve(result.filePaths[0]) };
  });

  ipcMain.handle('dukaan:ai:pickEngineBinary', async (event) => {
    assertTrustedSender(event);
    if (!mainWindow) return { canceled: true };
    const { binDir } = getAiDirs();
    const filters =
      process.platform === 'win32'
        ? [{ name: 'llama.cpp Server Executable', extensions: ['exe'] }]
        : undefined;
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Select llama.cpp llama-server Executable',
      properties: ['openFile'],
      defaultPath: binDir,
      ...(filters ? { filters } : {}),
    });
    if (result.canceled || !result.filePaths[0]) return { canceled: true };
    return { canceled: false, filePath: path.resolve(result.filePaths[0]) };
  });

  ipcMain.handle('dukaan:ai:openModelsFolder', async (event) => {
    assertTrustedSender(event);
    const { modelsDir } = getAiDirs();
    await shell.openPath(modelsDir);
    return { opened: true, modelsDir };
  });

  // Explicitly disabled in offline-only mode: zero external URL launches or auto-updater pings
  ipcMain.handle('dukaan:app:openExternal', async (event) => {
    assertTrustedSender(event);
    return false;
  });

  ipcMain.handle('dukaan:app:checkUpdates', async (event) => {
    assertTrustedSender(event);
    return {
      supported: false,
      status: 'offline_only',
      message: 'DukaanAI runs completely offline. Updates are installed manually with a verified installer.',
    };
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
    title: 'DukaanAI — Offline Secure POS',
    width: savedBounds?.width && savedBounds.width >= 1024 ? savedBounds.width : 1366,
    height: savedBounds?.height && savedBounds.height >= 640 ? savedBounds.height : 840,
    x: typeof savedBounds?.x === 'number' ? savedBounds.x : undefined,
    y: typeof savedBounds?.y === 'number' ? savedBounds.y : undefined,
    minWidth: 1024,
    minHeight: 640,
    backgroundColor: '#0B1528',
    autoHideMenuBar: true,
    show: false,
    frame: true,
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
      devTools: !app.isPackaged, // Disable DevTools in production builds
    },
  });

  // Strict CSP header enforcement on all responses
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [OFFLINE_CSP_HEADER],
        'X-Content-Type-Options': ['nosniff'],
        'Referrer-Policy': ['no-referrer'],
      },
    });
  });

  // Allow ONLY camera (barcode/QR scanner) & sanitized clipboard write on the loopback app origin
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    const reqUrl = webContents.getURL() || '';
    const isOwnOrigin = isSameOrigin(reqUrl, appOrigin);
    if (isOwnOrigin && (permission === 'media' || permission === 'clipboard-sanitized-write')) {
      callback(true);
      return;
    }
    callback(false);
  });

  // Block all outbound HTTP(S) requests from renderer except our loopback 127.0.0.1 origin
  session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
    const url = details.url;
    if (
      isSameOrigin(url, appOrigin) ||
      url.startsWith('data:') ||
      url.startsWith('blob:') ||
      url.startsWith('devtools:')
    ) {
      callback({ cancel: false });
      return;
    }
    callback({ cancel: true });
  });

  // Deny all popup windows
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  // Prevent navigation away from the local DukaanAI app origin
  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    if (isSameOrigin(targetUrl, appOrigin)) return;
    event.preventDefault();
  });

  // Prevent opening DevTools shortcuts in packaged production builds
  if (app.isPackaged) {
    mainWindow.webContents.on('devtools-opened', () => {
      mainWindow?.webContents.closeDevTools();
    });
  }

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
    const store = getStore();

    const devUrl = process.env.DUKAAN_DESKTOP_DEV_URL;
    if (!app.isPackaged && devUrl && /^http:\/\/127\.0\.0\.1:\d+/.test(devUrl)) {
      appOrigin = new URL(devUrl).origin;
    } else {
      const appPath = app.getAppPath();
      embeddedServer = await startEmbeddedServer({
        distDir: path.join(appPath, 'dist'),
        store,
        appVersion: app.getVersion(),
        aiEngine: getLlamaEngine(),
      });
      appOrigin = embeddedServer.url;
    }

    registerIpcHandlers();
    await createMainWindow();

    // Non-blocking automatic AI detection & startup (never delays POS launch or downloads without consent)
    if (embeddedServer) {
      void getLlamaEngine().initializeOnLaunch().catch(() => {});
    }

    // Automatic periodic encrypted local backup scheduler (checks every 30 minutes)
    performAutomaticBackup(false);
    autoBackupTimer = setInterval(() => performAutomaticBackup(false), 30 * 60 * 1000);

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        void createMainWindow();
      }
    });
  });

  app.on('before-quit', (event) => {
    if (isQuitting) return;
    event.preventDefault();
    isQuitting = true;
    void (async () => {
      try {
        if (autoBackupTimer) {
          clearInterval(autoBackupTimer);
          autoBackupTimer = null;
        }
        if (llamaEngine) {
          const eng = llamaEngine;
          llamaEngine = null;
          await eng.unload('Application exiting.', true);
        }
        if (sqliteStore) {
          sqliteStore.close();
          sqliteStore = null;
        }
        if (embeddedServer) {
          const srv = embeddedServer;
          embeddedServer = null;
          await srv.close();
        }
      } finally {
        app.quit();
      }
    })();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
