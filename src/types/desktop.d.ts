export interface DukaanDesktopInfo {
  appName: string;
  version: string;
  platform: string;
  arch: string;
  electronVersion: string;
  nodeVersion: string;
  sqliteDbPath: string;
  defaultBackupDir?: string;
  encryptionAlgorithm?: string;
  keySource?: string;
  offlineOnly?: boolean;
  isPackaged: boolean;
}

export interface DukaanDesktopApi {
  isDesktop: true;
  getInfo: () => Promise<DukaanDesktopInfo>;
  db: {
    getMeta: <T = unknown>(key: string, fallback: T) => Promise<T>;
    setMeta: (key: string, value: unknown) => Promise<boolean>;
    nextOfflineSequence: (workspaceId: string, dateIso: string) => Promise<number>;
    saveWorkspaceSnapshot: (snapshot: unknown) => Promise<boolean>;
    loadWorkspaceSnapshot: <T = unknown>(workspaceId: string) => Promise<T | null>;
    listOutboxItems: <T = unknown>(workspaceId: string) => Promise<T[]>;
    upsertOutboxItem: (item: unknown) => Promise<boolean>;
    replaceOutboxForWorkspace: (workspaceId: string, items: unknown[]) => Promise<boolean>;
    clearSyncedOutboxItems: (workspaceId: string) => Promise<number>;
    getStats: (workspaceId?: string) => Promise<{
      snapshots: number;
      totalOutbox: number;
      unsyncedOutbox: number;
      syncedOutbox: number;
      dbPath: string;
      auditLogCount?: number;
      localUserCount?: number;
      encryptionAlgorithm?: string;
      keySource?: string;
    }>;
  };
  security: {
    runIntegrityCheck: (workspaceId?: string) => Promise<{
      ok: boolean;
      sqliteIntegrity: string;
      foreignKeysOk: boolean;
      auditChainValid: boolean;
      auditCheckedCount: number;
      brokenAuditId?: string;
      checkedAtIso: string;
    }>;
  };
  backup: {
    pickDirectory: () => Promise<{ canceled: boolean; directoryPath?: string }>;
    saveEncryptedFile: (
      defaultFilename: string,
      content: string
    ) => Promise<{ canceled: boolean; filePath?: string }>;
    openEncryptedFile: () => Promise<{ canceled: boolean; fileName?: string; content?: string }>;
    runAutoBackupNow: () => Promise<{ created: boolean; filePath?: string; error?: string }>;
  };
  ai?: {
    getSystemInfo: () => Promise<{
      totalMb: number;
      freeMb: number;
      usedMb: number;
      usedPercent: number;
      cpuCount: number;
      recommendedThreads: number;
      recommendedContext: number;
      isLowMemory: boolean;
      is8GbClass: boolean;
      binDir: string;
      modelsDir: string;
    }>;
    pickModelFile: () => Promise<{ canceled: boolean; filePath?: string }>;
    pickEngineBinary: () => Promise<{ canceled: boolean; filePath?: string }>;
    openModelsFolder: () => Promise<{ opened: boolean; modelsDir: string }>;
  };
  app: {
    openExternal: (url: string) => Promise<boolean>;
    checkForUpdates: () => Promise<{
      supported: boolean;
      status: string;
      latestVersion?: string;
      message?: string;
    }>;
  };
}

declare global {
  interface Window {
    dukaanDesktop?: DukaanDesktopApi;
  }
}
