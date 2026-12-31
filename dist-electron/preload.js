"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const electron_1 = require("electron");
const desktopApi = {
    isDesktop: true,
    getInfo: () => electron_1.ipcRenderer.invoke('dukaan:info'),
    db: {
        getMeta: (key, fallback) => electron_1.ipcRenderer.invoke('dukaan:db:getMeta', key, fallback),
        setMeta: (key, value) => electron_1.ipcRenderer.invoke('dukaan:db:setMeta', key, value),
        nextOfflineSequence: (workspaceId, dateIso) => electron_1.ipcRenderer.invoke('dukaan:db:nextOfflineSequence', workspaceId, dateIso),
        saveWorkspaceSnapshot: (snapshot) => electron_1.ipcRenderer.invoke('dukaan:db:saveSnapshot', snapshot),
        loadWorkspaceSnapshot: (workspaceId) => electron_1.ipcRenderer.invoke('dukaan:db:loadSnapshot', workspaceId),
        listOutboxItems: (workspaceId) => electron_1.ipcRenderer.invoke('dukaan:db:listOutbox', workspaceId),
        upsertOutboxItem: (item) => electron_1.ipcRenderer.invoke('dukaan:db:upsertOutbox', item),
        replaceOutboxForWorkspace: (workspaceId, items) => electron_1.ipcRenderer.invoke('dukaan:db:replaceOutbox', workspaceId, items),
        clearSyncedOutboxItems: (workspaceId) => electron_1.ipcRenderer.invoke('dukaan:db:clearSyncedOutbox', workspaceId),
        getStats: (workspaceId) => electron_1.ipcRenderer.invoke('dukaan:db:stats', workspaceId),
    },
    app: {
        openExternal: (url) => electron_1.ipcRenderer.invoke('dukaan:app:openExternal', url),
        checkForUpdates: () => electron_1.ipcRenderer.invoke('dukaan:app:checkUpdates'),
    },
};
electron_1.contextBridge.exposeInMainWorld('dukaanDesktop', desktopApi);
