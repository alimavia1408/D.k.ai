import { contextBridge, ipcRenderer } from 'electron';

const desktopApi = {
  isDesktop: true as const,

  getInfo: () => ipcRenderer.invoke('dukaan:info'),

  db: {
    getMeta: (key: string, fallback: unknown) =>
      ipcRenderer.invoke('dukaan:db:getMeta', key, fallback),
    setMeta: (key: string, value: unknown) =>
      ipcRenderer.invoke('dukaan:db:setMeta', key, value),
    nextOfflineSequence: (workspaceId: string, dateIso: string) =>
      ipcRenderer.invoke('dukaan:db:nextOfflineSequence', workspaceId, dateIso),
    saveWorkspaceSnapshot: (snapshot: unknown) =>
      ipcRenderer.invoke('dukaan:db:saveSnapshot', snapshot),
    loadWorkspaceSnapshot: (workspaceId: string) =>
      ipcRenderer.invoke('dukaan:db:loadSnapshot', workspaceId),
    listOutboxItems: (workspaceId: string) =>
      ipcRenderer.invoke('dukaan:db:listOutbox', workspaceId),
    upsertOutboxItem: (item: unknown) =>
      ipcRenderer.invoke('dukaan:db:upsertOutbox', item),
    replaceOutboxForWorkspace: (workspaceId: string, items: unknown[]) =>
      ipcRenderer.invoke('dukaan:db:replaceOutbox', workspaceId, items),
    clearSyncedOutboxItems: (workspaceId: string) =>
      ipcRenderer.invoke('dukaan:db:clearSyncedOutbox', workspaceId),
    getStats: (workspaceId?: string) =>
      ipcRenderer.invoke('dukaan:db:stats', workspaceId),
  },

  security: {
    runIntegrityCheck: (workspaceId?: string) =>
      ipcRenderer.invoke('dukaan:security:integrityCheck', workspaceId),
  },

  backup: {
    pickDirectory: () => ipcRenderer.invoke('dukaan:backup:pickDirectory'),
    saveEncryptedFile: (defaultFilename: string, content: string) =>
      ipcRenderer.invoke('dukaan:backup:saveEncryptedFile', defaultFilename, content),
    openEncryptedFile: () => ipcRenderer.invoke('dukaan:backup:openEncryptedFile'),
    runAutoBackupNow: () => ipcRenderer.invoke('dukaan:backup:runAutoBackup'),
  },

  ai: {
    getSystemInfo: () => ipcRenderer.invoke('dukaan:ai:getSystemInfo'),
    pickModelFile: () => ipcRenderer.invoke('dukaan:ai:pickModelFile'),
    pickEngineBinary: () => ipcRenderer.invoke('dukaan:ai:pickEngineBinary'),
    openModelsFolder: () => ipcRenderer.invoke('dukaan:ai:openModelsFolder'),
  },

  app: {
    openExternal: (url: string) => ipcRenderer.invoke('dukaan:app:openExternal', url),
    checkForUpdates: () => ipcRenderer.invoke('dukaan:app:checkUpdates'),
  },
};

contextBridge.exposeInMainWorld('dukaanDesktop', desktopApi);
