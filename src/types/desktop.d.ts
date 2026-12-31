import type { OutboxItem, WorkspaceSnapshot } from '../utils/offlineSync';

export interface DesktopAppInfo {
  appName: string;
  version: string;
  platform: string;
  arch: string;
  electronVersion: string;
  nodeVersion: string;
  sqliteDbPath: string;
  isPackaged: boolean;
}

export interface DesktopDbStats {
  snapshots: number;
  totalOutbox: number;
  unsyncedOutbox: number;
  syncedOutbox: number;
  dbPath: string;
}

export interface DesktopUpdateCheckResult {
  supported: boolean;
  status: string;
  latestVersion?: string;
  message?: string;
}

export interface DukaanDesktopBridge {
  isDesktop: true;
  getInfo: () => Promise<DesktopAppInfo>;
  db: {
    getMeta: <T>(key: string, fallback: T) => Promise<T>;
    setMeta: <T>(key: string, value: T) => Promise<boolean>;
    nextOfflineSequence: (workspaceId: string, dateIso: string) => Promise<number>;
    saveWorkspaceSnapshot: (snapshot: WorkspaceSnapshot) => Promise<boolean>;
    loadWorkspaceSnapshot: (workspaceId: string) => Promise<WorkspaceSnapshot | null>;
    listOutboxItems: (workspaceId: string) => Promise<OutboxItem[]>;
    upsertOutboxItem: (item: OutboxItem) => Promise<boolean>;
    replaceOutboxForWorkspace: (workspaceId: string, items: OutboxItem[]) => Promise<boolean>;
    clearSyncedOutboxItems: (workspaceId: string) => Promise<number>;
    getStats: (workspaceId?: string) => Promise<DesktopDbStats>;
  };
  app: {
    openExternal: (url: string) => Promise<boolean>;
    checkForUpdates: () => Promise<DesktopUpdateCheckResult>;
  };
}

declare global {
  interface Window {
    dukaanDesktop?: DukaanDesktopBridge;
  }
}

export {};
