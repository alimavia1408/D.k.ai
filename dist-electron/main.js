"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const electron_1 = require("electron");
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const embeddedServer_1 = require("./embeddedServer");
const sqliteStore_1 = require("./sqliteStore");
const ALLOWED_OAUTH_HOST_PATTERNS = [
    /(^|\.)accounts\.google\.com$/i,
    /(^|\.)apis\.google\.com$/i,
    /(^|\.)google\.com$/i,
    /(^|\.)gstatic\.com$/i,
    /(^|\.)firebaseapp\.com$/i,
    /(^|\.)web\.app$/i,
];
let mainWindow = null;
let sqliteStore = null;
let embeddedServer = null;
let appOrigin = '';
function isAllowedOAuthUrl(rawUrl) {
    try {
        const parsed = new URL(rawUrl);
        if (parsed.protocol !== 'https:')
            return false;
        return ALLOWED_OAUTH_HOST_PATTERNS.some((re) => re.test(parsed.hostname));
    }
    catch {
        return false;
    }
}
function isSafeExternalUrl(rawUrl) {
    try {
        const parsed = new URL(rawUrl);
        return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    }
    catch {
        return false;
    }
}
function assertTrustedSender(event) {
    const frameUrl = event.senderFrame?.url || '';
    if (!appOrigin || !frameUrl.startsWith(appOrigin)) {
        throw new Error('Unauthorized IPC sender origin.');
    }
}
function resolveAppIconPath() {
    const candidates = [
        node_path_1.default.join(electron_1.app.getAppPath(), 'build', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
        node_path_1.default.join(electron_1.app.getAppPath(), 'build', 'icon.png'),
        node_path_1.default.join(__dirname, '..', 'build', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
        node_path_1.default.join(__dirname, '..', 'build', 'icon.png'),
    ];
    return candidates.find((p) => node_fs_1.default.existsSync(p));
}
function getStore() {
    if (!sqliteStore) {
        const dbPath = node_path_1.default.join(electron_1.app.getPath('userData'), 'dukaanai.sqlite');
        sqliteStore = new sqliteStore_1.DukaanSqliteStore(dbPath);
    }
    return sqliteStore;
}
function registerIpcHandlers() {
    electron_1.ipcMain.handle('dukaan:info', (event) => {
        assertTrustedSender(event);
        const store = getStore();
        return {
            appName: electron_1.app.getName() || 'DukaanAI',
            version: electron_1.app.getVersion(),
            platform: process.platform,
            arch: process.arch,
            electronVersion: process.versions.electron,
            nodeVersion: process.versions.node,
            sqliteDbPath: store.getFilePath(),
            isPackaged: electron_1.app.isPackaged,
        };
    });
    electron_1.ipcMain.handle('dukaan:db:getMeta', (event, key, fallback) => {
        assertTrustedSender(event);
        return getStore().getMeta(String(key ?? ''), fallback);
    });
    electron_1.ipcMain.handle('dukaan:db:setMeta', (event, key, value) => {
        assertTrustedSender(event);
        getStore().setMeta(String(key ?? ''), value);
        return true;
    });
    electron_1.ipcMain.handle('dukaan:db:nextOfflineSequence', (event, workspaceId, dateIso) => {
        assertTrustedSender(event);
        return getStore().nextOfflineSequence(String(workspaceId ?? ''), String(dateIso ?? ''));
    });
    electron_1.ipcMain.handle('dukaan:db:saveSnapshot', (event, snapshot) => {
        assertTrustedSender(event);
        getStore().saveWorkspaceSnapshot(snapshot);
        return true;
    });
    electron_1.ipcMain.handle('dukaan:db:loadSnapshot', (event, workspaceId) => {
        assertTrustedSender(event);
        return getStore().loadWorkspaceSnapshot(String(workspaceId ?? ''));
    });
    electron_1.ipcMain.handle('dukaan:db:listOutbox', (event, workspaceId) => {
        assertTrustedSender(event);
        return getStore().listOutboxItems(String(workspaceId ?? ''));
    });
    electron_1.ipcMain.handle('dukaan:db:upsertOutbox', (event, item) => {
        assertTrustedSender(event);
        getStore().upsertOutboxItem(item);
        return true;
    });
    electron_1.ipcMain.handle('dukaan:db:replaceOutbox', (event, workspaceId, items) => {
        assertTrustedSender(event);
        getStore().replaceOutboxForWorkspace(String(workspaceId ?? ''), Array.isArray(items) ? items : []);
        return true;
    });
    electron_1.ipcMain.handle('dukaan:db:clearSyncedOutbox', (event, workspaceId) => {
        assertTrustedSender(event);
        return getStore().clearSyncedOutboxItems(String(workspaceId ?? ''));
    });
    electron_1.ipcMain.handle('dukaan:db:stats', (event, workspaceId) => {
        assertTrustedSender(event);
        const ws = typeof workspaceId === 'string' && workspaceId.trim() ? workspaceId : undefined;
        return getStore().getStats(ws);
    });
    electron_1.ipcMain.handle('dukaan:app:openExternal', async (event, rawUrl) => {
        assertTrustedSender(event);
        if (typeof rawUrl === 'string' && isSafeExternalUrl(rawUrl)) {
            await electron_1.shell.openExternal(rawUrl);
            return true;
        }
        return false;
    });
    electron_1.ipcMain.handle('dukaan:app:checkUpdates', async (event) => {
        assertTrustedSender(event);
        if (!electron_1.app.isPackaged) {
            return {
                supported: false,
                status: 'dev',
                message: 'Automatic updates run in the installed Windows application.',
            };
        }
        try {
            // Optional runtime import so dev/unconfigured builds never crash
            const updaterModule = (await Promise.resolve(`${'electron-updater'}`).then(s => __importStar(require(s))));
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
                latestVersion: result?.updateInfo?.version ?? electron_1.app.getVersion(),
            };
        }
        catch {
            return {
                supported: false,
                status: 'offline_or_unconfigured',
                message: 'Could not reach the update server right now.',
            };
        }
    });
}
function buildAppMenu() {
    const menu = electron_1.Menu.buildFromTemplate([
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
    electron_1.Menu.setApplicationMenu(menu);
}
async function createMainWindow() {
    const store = getStore();
    const savedBounds = store.getMeta('window_bounds', null);
    const iconPath = resolveAppIconPath();
    const icon = iconPath ? electron_1.nativeImage.createFromPath(iconPath) : undefined;
    mainWindow = new electron_1.BrowserWindow({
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
            preload: node_path_1.default.join(__dirname, 'preload.js'),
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
    electron_1.session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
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
            void electron_1.shell.openExternal(url);
        }
        return { action: 'deny' };
    });
    // Prevent main renderer window from navigating away from DukaanAI origin
    mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
        if (appOrigin && targetUrl.startsWith(appOrigin))
            return;
        if (isAllowedOAuthUrl(targetUrl))
            return;
        event.preventDefault();
        if (isSafeExternalUrl(targetUrl)) {
            void electron_1.shell.openExternal(targetUrl);
        }
    });
    mainWindow.once('ready-to-show', () => {
        if (!mainWindow)
            return;
        if (savedBounds?.isMaximized) {
            mainWindow.maximize();
        }
        mainWindow.show();
        mainWindow.focus();
    });
    const persistBounds = () => {
        if (!mainWindow || mainWindow.isDestroyed())
            return;
        try {
            const isMaximized = mainWindow.isMaximized();
            const bounds = mainWindow.getNormalBounds();
            store.setMeta('window_bounds', {
                width: bounds.width,
                height: bounds.height,
                x: bounds.x,
                y: bounds.y,
                isMaximized,
            });
        }
        catch {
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
const gotSingleInstanceLock = electron_1.app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
    electron_1.app.quit();
}
else {
    electron_1.app.setName('DukaanAI');
    if (process.platform === 'win32') {
        electron_1.app.setAppUserModelId('pk.dukaanai.desktop');
    }
    electron_1.app.on('second-instance', () => {
        if (mainWindow) {
            if (mainWindow.isMinimized())
                mainWindow.restore();
            mainWindow.focus();
        }
    });
    electron_1.app.whenReady().then(async () => {
        buildAppMenu();
        getStore();
        const devUrl = process.env.DUKAAN_DESKTOP_DEV_URL;
        if (!electron_1.app.isPackaged && devUrl && /^http:\/\/127\.0\.0\.1:\d+/.test(devUrl)) {
            appOrigin = new URL(devUrl).origin;
        }
        else {
            const appPath = electron_1.app.getAppPath();
            embeddedServer = await (0, embeddedServer_1.startEmbeddedServer)({
                distDir: node_path_1.default.join(appPath, 'dist'),
                firebaseConfigPath: node_path_1.default.join(appPath, 'firebase-applet-config.json'),
            });
            appOrigin = embeddedServer.url;
        }
        registerIpcHandlers();
        await createMainWindow();
        electron_1.app.on('activate', () => {
            if (electron_1.BrowserWindow.getAllWindows().length === 0) {
                void createMainWindow();
            }
        });
    });
    electron_1.app.on('before-quit', async () => {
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
    electron_1.app.on('window-all-closed', () => {
        if (process.platform !== 'darwin') {
            electron_1.app.quit();
        }
    });
}
