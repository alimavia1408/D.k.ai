import {
  generateDeviceId,
  type OutboxItem,
  type WorkspaceSnapshot,
} from './offlineSync';

const DB_NAME = 'dukaanai_hybrid_v1';
const DB_VERSION = 1;
const STORE_SNAPSHOTS = 'snapshots';
const STORE_OUTBOX = 'outbox';
const STORE_META = 'meta';

const SYNC_CHANNEL_NAME = 'dukaanai_sync_channel';
const META_DEVICE_ID = 'device_id';
const META_DEVICE_NAME = 'device_name';
const META_AUTO_SYNC = 'auto_sync_enabled';
const META_SIMULATED_OFFLINE = 'simulated_offline';
const META_LAST_SYNCED_PREFIX = 'last_synced_';
const META_OFFLINE_SEQ_PREFIX = 'offline_seq_';

export type SyncChannelMessage =
  | { type: 'outbox_updated'; workspaceId: string; senderId: string; ts: number }
  | { type: 'snapshot_updated'; workspaceId: string; senderId: string; ts: number }
  | { type: 'demo_synced'; workspaceId: string; senderId: string; ts: number }
  | { type: 'backup_restored'; workspaceId: string; senderId: string; ts: number };

const TAB_SENDER_ID = `tab_${Math.random().toString(36).slice(2, 10)}`;

// In-memory fallback when IndexedDB is unavailable (e.g., strict private browsing)
const memSnapshots = new Map<string, WorkspaceSnapshot>();
const memOutbox = new Map<string, OutboxItem>();
const memMeta = new Map<string, unknown>();

let dbPromise: Promise<IDBDatabase | null> | null = null;

function hasIndexedDb(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function getDesktopDb() {
  if (typeof window === 'undefined') return null;
  return window.dukaanDesktop?.isDesktop ? window.dukaanDesktop.db : null;
}

function openDb(): Promise<IDBDatabase | null> {
  if (!hasIndexedDb()) return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_SNAPSHOTS)) {
          db.createObjectStore(STORE_SNAPSHOTS, { keyPath: 'workspaceId' });
        }
        if (!db.objectStoreNames.contains(STORE_OUTBOX)) {
          const outboxStore = db.createObjectStore(STORE_OUTBOX, { keyPath: 'id' });
          outboxStore.createIndex('workspaceId', 'workspaceId', { unique: false });
          outboxStore.createIndex('status', 'status', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_META)) {
          db.createObjectStore(STORE_META, { keyPath: 'key' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

/**
 * Strips non-cloneable Firestore Timestamp instances into plain JSON-safe objects
 * so IndexedDB storage and JSON backups always succeed cleanly.
 */
function toPlainCloneable<T>(value: T): T {
  try {
    return JSON.parse(
      JSON.stringify(value, (_key, val) => {
        if (val && typeof val === 'object' && typeof val.toMillis === 'function') {
          return { __tsMillis: val.toMillis() };
        }
        return val;
      })
    ) as T;
  } catch {
    return value;
  }
}

async function idbGet<T>(storeName: string, key: string): Promise<T | undefined> {
  const db = await openDb();
  if (!db) return undefined;
  return new Promise<T | undefined>((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result as T | undefined);
      req.onerror = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

async function idbPut<T>(storeName: string, value: T): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      store.put(toPlainCloneable(value));
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbDelete(storeName: string, key: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function getMetaValue<T>(key: string, fallback: T): Promise<T> {
  const desktopDb = getDesktopDb();
  if (desktopDb) {
    try {
      const value = await desktopDb.getMeta<T>(key, fallback);
      memMeta.set(key, value);
      return value;
    } catch {
      return memMeta.has(key) ? (memMeta.get(key) as T) : fallback;
    }
  }
  const db = await openDb();
  if (!db) {
    return memMeta.has(key) ? (memMeta.get(key) as T) : fallback;
  }
  const rec = await idbGet<{ key: string; value: T }>(STORE_META, key);
  if (rec && 'value' in rec) return rec.value;
  return memMeta.has(key) ? (memMeta.get(key) as T) : fallback;
}

export async function setMetaValue<T>(key: string, value: T): Promise<void> {
  memMeta.set(key, value);
  const desktopDb = getDesktopDb();
  if (desktopDb) {
    try {
      await desktopDb.setMeta(key, toPlainCloneable(value));
      return;
    } catch {
      // Fallback safely to IndexedDB below
    }
  }
  await idbPut(STORE_META, { key, value });
}

export async function getOrCreateDeviceIdentity(): Promise<{
  deviceId: string;
  deviceName: string;
}> {
  let deviceId = await getMetaValue<string>(META_DEVICE_ID, '');
  if (!deviceId) {
    // Also mirror in localStorage so it survives quickly on synchronous reads
    try {
      deviceId = window.localStorage.getItem('dukaan_device_id') || '';
    } catch {
      deviceId = '';
    }
    if (!deviceId) deviceId = generateDeviceId();
    await setMetaValue(META_DEVICE_ID, deviceId);
    try {
      window.localStorage.setItem('dukaan_device_id', deviceId);
    } catch {
      // ignore
    }
  }
  let deviceName = await getMetaValue<string>(META_DEVICE_NAME, '');
  if (!deviceName) {
    deviceName = `Counter ${deviceId.slice(-4)}`;
    await setMetaValue(META_DEVICE_NAME, deviceName);
  }
  return { deviceId, deviceName };
}

export async function saveDeviceName(name: string): Promise<string> {
  const clean = name.trim().slice(0, 48) || 'Counter PC';
  await setMetaValue(META_DEVICE_NAME, clean);
  return clean;
}

export async function getAutoSyncEnabled(): Promise<boolean> {
  return getMetaValue<boolean>(META_AUTO_SYNC, true);
}

export async function setAutoSyncEnabled(enabled: boolean): Promise<void> {
  await setMetaValue(META_AUTO_SYNC, Boolean(enabled));
}

export async function getSimulatedOffline(): Promise<boolean> {
  return getMetaValue<boolean>(META_SIMULATED_OFFLINE, false);
}

export async function setSimulatedOffline(enabled: boolean): Promise<void> {
  await setMetaValue(META_SIMULATED_OFFLINE, Boolean(enabled));
}

export async function getLastSyncedAt(workspaceId: string): Promise<string | null> {
  return getMetaValue<string | null>(`${META_LAST_SYNCED_PREFIX}${workspaceId}`, null);
}

export async function setLastSyncedAt(workspaceId: string, iso: string): Promise<void> {
  await setMetaValue(`${META_LAST_SYNCED_PREFIX}${workspaceId}`, iso);
}

export async function nextOfflineSequence(workspaceId: string, dateIso: string): Promise<number> {
  const desktopDb = getDesktopDb();
  if (desktopDb) {
    try {
      return await desktopDb.nextOfflineSequence(workspaceId, dateIso);
    } catch {
      // Fall through to metadata sequence counter
    }
  }
  const dateKey = dateIso.replace(/[^0-9]/g, '').slice(0, 8) || '00000000';
  const key = `${META_OFFLINE_SEQ_PREFIX}${workspaceId}_${dateKey}`;
  const current = await getMetaValue<number>(key, 0);
  const next = Math.max(0, Math.floor(current)) + 1;
  await setMetaValue(key, next);
  return next;
}

export async function saveWorkspaceSnapshot(snapshot: WorkspaceSnapshot): Promise<void> {
  const clean = toPlainCloneable(snapshot);
  memSnapshots.set(snapshot.workspaceId, clean);
  const desktopDb = getDesktopDb();
  if (desktopDb) {
    try {
      await desktopDb.saveWorkspaceSnapshot(clean);
      return;
    } catch {
      // Fallback safely to IndexedDB below
    }
  }
  await idbPut(STORE_SNAPSHOTS, clean);
}

export async function loadWorkspaceSnapshot(
  workspaceId: string
): Promise<WorkspaceSnapshot | null> {
  const desktopDb = getDesktopDb();
  if (desktopDb) {
    try {
      const rec = (await desktopDb.loadWorkspaceSnapshot(workspaceId)) as WorkspaceSnapshot | null;
      if (rec && typeof rec === 'object' && 'workspaceId' in rec) {
        memSnapshots.set(workspaceId, rec);
        return rec;
      }
      return memSnapshots.get(workspaceId) ?? null;
    } catch {
      // Fall through to IndexedDB
    }
  }
  const db = await openDb();
  if (!db) return memSnapshots.get(workspaceId) ?? null;
  const rec = await idbGet<WorkspaceSnapshot>(STORE_SNAPSHOTS, workspaceId);
  if (rec) {
    memSnapshots.set(workspaceId, rec);
    return rec;
  }
  return memSnapshots.get(workspaceId) ?? null;
}

export async function listOutboxItems(workspaceId: string): Promise<OutboxItem[]> {
  const desktopDb = getDesktopDb();
  if (desktopDb) {
    try {
      const items = (await desktopDb.listOutboxItems(workspaceId)) as OutboxItem[] | null;
      return (items ?? []).sort((a, b) => a.createdAtIso.localeCompare(b.createdAtIso));
    } catch {
      // Fall through to IndexedDB
    }
  }
  const db = await openDb();
  if (!db) {
    return Array.from(memOutbox.values())
      .filter((item) => item.workspaceId === workspaceId)
      .sort((a, b) => a.createdAtIso.localeCompare(b.createdAtIso));
  }
  return new Promise<OutboxItem[]>((resolve) => {
    try {
      const tx = db.transaction(STORE_OUTBOX, 'readonly');
      const store = tx.objectStore(STORE_OUTBOX);
      const index = store.index('workspaceId');
      const req = index.getAll(IDBKeyRange.only(workspaceId));
      req.onsuccess = () => {
        const items = ((req.result as OutboxItem[]) ?? []).sort((a, b) =>
          a.createdAtIso.localeCompare(b.createdAtIso)
        );
        resolve(items);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function upsertOutboxItem(item: OutboxItem): Promise<void> {
  const clean = toPlainCloneable(item);
  memOutbox.set(item.id, clean);
  const desktopDb = getDesktopDb();
  if (desktopDb) {
    try {
      await desktopDb.upsertOutboxItem(clean);
      return;
    } catch {
      // Fallback safely to IndexedDB below
    }
  }
  await idbPut(STORE_OUTBOX, clean);
}

export async function replaceOutboxForWorkspace(
  workspaceId: string,
  items: OutboxItem[]
): Promise<void> {
  const cleanItems = items.map((i) => toPlainCloneable(i));
  const desktopDb = getDesktopDb();
  if (desktopDb) {
    try {
      await desktopDb.replaceOutboxForWorkspace(workspaceId, cleanItems);
      return;
    } catch {
      // Fall through to IndexedDB
    }
  }
  const existing = await listOutboxItems(workspaceId);
  const keepIds = new Set(cleanItems.map((i) => i.id));
  for (const oldItem of existing) {
    if (!keepIds.has(oldItem.id)) {
      memOutbox.delete(oldItem.id);
      await idbDelete(STORE_OUTBOX, oldItem.id);
    }
  }
  for (const item of cleanItems) {
    await upsertOutboxItem(item);
  }
}

export async function clearSyncedOutboxItems(workspaceId: string): Promise<number> {
  const desktopDb = getDesktopDb();
  if (desktopDb) {
    try {
      const removed = await desktopDb.clearSyncedOutboxItems(workspaceId);
      for (const [id, item] of memOutbox.entries()) {
        if (item.workspaceId === workspaceId && item.status === 'synced') {
          memOutbox.delete(id);
        }
      }
      return removed;
    } catch {
      // Fall through to IndexedDB
    }
  }
  const items = await listOutboxItems(workspaceId);
  let removed = 0;
  for (const item of items) {
    // SAFETY: Never delete unsynchronized sales!
    if (item.status === 'synced') {
      memOutbox.delete(item.id);
      await idbDelete(STORE_OUTBOX, item.id);
      removed += 1;
    }
  }
  return removed;
}

export function broadcastSyncMessage(
  type: SyncChannelMessage['type'],
  workspaceId: string
): void {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return;
  try {
    const channel = new BroadcastChannel(SYNC_CHANNEL_NAME);
    const msg: SyncChannelMessage = {
      type,
      workspaceId,
      senderId: TAB_SENDER_ID,
      ts: Date.now(),
    };
    channel.postMessage(msg);
    channel.close();
  } catch {
    // Ignore restricted BroadcastChannel contexts
  }
}

export function subscribeSyncChannel(
  onMessage: (msg: SyncChannelMessage) => void
): () => void {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') {
    return () => {};
  }
  try {
    const channel = new BroadcastChannel(SYNC_CHANNEL_NAME);
    const handler = (event: MessageEvent<SyncChannelMessage>) => {
      const data = event.data;
      if (!data || data.senderId === TAB_SENDER_ID) return;
      onMessage(data);
    };
    channel.addEventListener('message', handler);
    return () => {
      channel.removeEventListener('message', handler);
      channel.close();
    };
  } catch {
    return () => {};
  }
}
