import type { LocalTimestamp } from '../types';
import {
  fetchWorkspaceSnapshotFromServer,
  saveWorkspaceSnapshotToServer,
} from './authApi';
import { loadWorkspaceSnapshot, saveWorkspaceSnapshot } from './offlineDb';
import type { WorkspaceSnapshot } from './offlineSync';

// --- Local Timestamp implementation (zero Firebase dependency) ---
function makeLocalTimestamp(ms = Date.now()): LocalTimestamp {
  return {
    toMillis: () => ms,
    toDate: () => new Date(ms),
    seconds: Math.floor(ms / 1000),
    nanoseconds: (ms % 1000) * 1_000_000,
  };
}

export const Timestamp = {
  now: () => makeLocalTimestamp(Date.now()),
  fromMillis: (ms: number) => makeLocalTimestamp(ms),
  fromDate: (d: Date) => makeLocalTimestamp(d.getTime()),
};

export function serverTimestamp(): LocalTimestamp {
  return makeLocalTimestamp(Date.now());
}

/** Ensures deserialized JSON timestamps retain `.toMillis()` cleanly. */
function reviveTimestamps<T>(value: T): T {
  if (value === null || value === undefined || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((v) => reviveTimestamps(v)) as unknown as T;
  const obj = value as Record<string, unknown>;
  if (typeof obj.__tsMillis === 'number' && Object.keys(obj).length === 1) {
    return makeLocalTimestamp(obj.__tsMillis) as unknown as T;
  }
  if (typeof obj.seconds === 'number' && typeof obj.toMillis !== 'function' && Object.keys(obj).length <= 2) {
    return makeLocalTimestamp(obj.seconds * 1000) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    out[k] = reviveTimestamps(v);
  }
  return out as T;
}

// --- In-memory encrypted-backed document store keyed by owner workspace ---
type DocMap = Record<string, Record<string, unknown>>;
type CollectionMap = Record<string, DocMap>;

interface WorkspaceMemory {
  profile: Record<string, unknown> | null;
  collections: CollectionMap;
  loaded: boolean;
}

const workspaces = new Map<string, WorkspaceMemory>();
const listeners = new Map<string, Set<() => void>>();
let activeSessionToken: string | null = null;
let persistTimer: ReturnType<typeof setTimeout> | null = null;
let pendingPersistOwnerId: string | null = null;
let persistChain: Promise<void> = Promise.resolve();
let unloadListenerAttached = false;

const COLLECTION_NAMES = [
  'products',
  'inventoryMovements',
  'customers',
  'loyaltyTransactions',
  'suppliers',
  'purchases',
  'supplierPayments',
  'posSales',
  'refunds',
  'transactions',
  'invoices',
  'aiRecords',
  'staff',
  'shifts',
  'auditLogs',
  'counters',
] as const;

export function setLocalDbSessionToken(token: string | null): void {
  if (!token && persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
    pendingPersistOwnerId = null;
  }
  activeSessionToken = token;
}

function getWorkspaceMem(ownerId: string): WorkspaceMemory {
  let ws = workspaces.get(ownerId);
  if (!ws) {
    const collections: CollectionMap = {};
    for (const c of COLLECTION_NAMES) {
      collections[c] = {};
    }
    ws = { profile: null, collections, loaded: false };
    workspaces.set(ownerId, ws);
  }
  return ws;
}

function notifyCollection(ownerId: string, colName: string): void {
  const key = `${ownerId}:${colName}`;
  const set = listeners.get(key);
  if (set) {
    for (const cb of set) {
      try {
        cb();
      } catch {
        // Isolate subscriber errors
      }
    }
  }
}

function notifyAll(ownerId: string): void {
  for (const col of COLLECTION_NAMES) {
    notifyCollection(ownerId, col);
  }
}

function serializeWorkspaceToSnapshot(ownerId: string): WorkspaceSnapshot {
  const ws = getWorkspaceMem(ownerId);
  const arr = <T,>(colName: string): T[] =>
    Object.entries(ws.collections[colName] || {}).map(([id, data]) => ({
      id,
      ...data,
    })) as unknown as T[];

  return {
    workspaceId: ownerId,
    savedAtIso: new Date().toISOString(),
    profile: ws.profile ? (ws.profile as unknown as WorkspaceSnapshot['profile']) : null,
    products: arr('products'),
    movements: arr('inventoryMovements'),
    customers: arr('customers'),
    loyaltyTransactions: arr('loyaltyTransactions'),
    suppliers: arr('suppliers'),
    purchases: arr('purchases'),
    supplierPayments: arr('supplierPayments'),
    posSales: arr('posSales'),
    refunds: arr('refunds'),
    transactions: arr('transactions'),
    invoices: arr('invoices'),
    aiRecords: arr('aiRecords'),
    staff: arr('staff'),
    shifts: arr('shifts'),
    auditLogs: arr('auditLogs'),
    counters: arr('counters'),
  } as WorkspaceSnapshot;
}

export function applySnapshotToLocalDb(ownerId: string, raw: Record<string, unknown> | null): void {
  const ws = getWorkspaceMem(ownerId);
  for (const c of COLLECTION_NAMES) {
    ws.collections[c] = {};
  }
  ws.profile = null;

  if (raw) {
    const snap = reviveTimestamps(raw) as Record<string, unknown>;
    if (snap.profile && typeof snap.profile === 'object') {
      ws.profile = snap.profile as Record<string, unknown>;
    }
    const mapField = (field: string, colName: string) => {
      const list = snap[field];
      if (!Array.isArray(list)) return;
      for (const item of list) {
        if (item && typeof item === 'object') {
          const rec = item as Record<string, unknown>;
          const id = String(rec.id || '').trim();
          if (id) {
            ws.collections[colName][id] = { ...rec };
          }
        }
      }
    };
    mapField('products', 'products');
    mapField('movements', 'inventoryMovements');
    mapField('customers', 'customers');
    mapField('loyaltyTransactions', 'loyaltyTransactions');
    mapField('suppliers', 'suppliers');
    mapField('purchases', 'purchases');
    mapField('supplierPayments', 'supplierPayments');
    mapField('posSales', 'posSales');
    mapField('refunds', 'refunds');
    mapField('transactions', 'transactions');
    mapField('invoices', 'invoices');
    mapField('aiRecords', 'aiRecords');
    mapField('staff', 'staff');
    mapField('shifts', 'shifts');
    mapField('auditLogs', 'auditLogs');
    mapField('counters', 'counters');
  }
  ws.loaded = true;
  notifyAll(ownerId);
}

/**
 * Hydrates the owner's encrypted workspace from the local SQLite server first,
 * falling back cleanly to Electron SQLite IPC / IndexedDB snapshot.
 */
export async function hydrateLocalWorkspace(
  ownerId: string,
  token?: string | null
): Promise<Record<string, unknown> | null> {
  let loaded: Record<string, unknown> | null = null;
  if (token) {
    loaded = await fetchWorkspaceSnapshotFromServer<Record<string, unknown>>(token);
  }
  if (!loaded) {
    const cached = await loadWorkspaceSnapshot(ownerId);
    if (cached) {
      loaded = cached as unknown as Record<string, unknown>;
    }
  }
  applySnapshotToLocalDb(ownerId, loaded);
  return loaded;
}

function ensureUnloadFlushListener(): void {
  if (unloadListenerAttached || typeof window === 'undefined') return;
  unloadListenerAttached = true;
  window.addEventListener('beforeunload', () => {
    if (pendingPersistOwnerId) {
      const id = pendingPersistOwnerId;
      void flushLocalWorkspaceNow(id);
    }
  });
}

export async function flushLocalWorkspaceNow(ownerId: string): Promise<void> {
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  if (pendingPersistOwnerId === ownerId) {
    pendingPersistOwnerId = null;
  }
  const tokenForSave = activeSessionToken;
  const snapshot = serializeWorkspaceToSnapshot(ownerId);
  const run = async () => {
    await saveWorkspaceSnapshot(snapshot);
    if (tokenForSave) {
      await saveWorkspaceSnapshotToServer(tokenForSave, snapshot);
    }
  };
  const next = persistChain.then(run, run);
  persistChain = next.catch(() => {});
  return next;
}

function schedulePersist(ownerId: string): void {
  ensureUnloadFlushListener();
  pendingPersistOwnerId = ownerId;
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    const id = pendingPersistOwnerId;
    persistTimer = null;
    pendingPersistOwnerId = null;
    if (id) {
      void flushLocalWorkspaceNow(id);
    }
  }, 60);
}

// --- Lightweight local document reference & query API ---
export interface LocalDbHandle {
  readonly kind: 'local_sqlite';
}

export const db: LocalDbHandle = { kind: 'local_sqlite' };

export interface LocalDocRef {
  readonly kind: 'doc';
  readonly path: string;
  readonly ownerId: string;
  readonly colName: string | null;
  readonly id: string;
}

export interface LocalCollectionRef {
  readonly kind: 'collection';
  readonly path: string;
  readonly ownerId: string;
  readonly colName: string;
}

export interface LocalQuery {
  readonly kind: 'query';
  readonly ref: LocalCollectionRef;
  readonly maxDocs: number;
}

export function doc(_db: LocalDbHandle, ...segments: string[]): LocalDocRef {
  const clean = segments.join('/').replace(/^\/+|\/+$/g, '');
  const parts = clean.split('/');
  if (parts.length === 2 && parts[0] === 'users') {
    return { kind: 'doc', path: clean, ownerId: parts[1], colName: null, id: parts[1] };
  }
  if (parts.length === 4 && parts[0] === 'users') {
    return { kind: 'doc', path: clean, ownerId: parts[1], colName: parts[2], id: parts[3] };
  }
  throw new Error(`Unsupported local document path: ${clean}`);
}

export function collection(_db: LocalDbHandle, ...segments: string[]): LocalCollectionRef {
  const clean = segments.join('/').replace(/^\/+|\/+$/g, '');
  const parts = clean.split('/');
  if (parts.length === 3 && parts[0] === 'users') {
    return { kind: 'collection', path: clean, ownerId: parts[1], colName: parts[2] };
  }
  throw new Error(`Unsupported local collection path: ${clean}`);
}

export function where(_field: string, _op: string, _val: unknown) {
  return { kind: 'where' as const };
}

export function limit(maxDocs: number) {
  return { kind: 'limit' as const, maxDocs };
}

export function query(ref: LocalCollectionRef, ...constraints: Array<{ kind: string; maxDocs?: number }>): LocalQuery {
  const lim = constraints.find((c) => c.kind === 'limit')?.maxDocs ?? 500;
  return { kind: 'query', ref, maxDocs: lim };
}

function readDocData(ref: LocalDocRef): Record<string, unknown> | null {
  const ws = getWorkspaceMem(ref.ownerId);
  if (ref.colName === null) {
    return ws.profile ? { ...ws.profile } : null;
  }
  const col = ws.collections[ref.colName];
  if (!col || !col[ref.id]) return null;
  return { ...col[ref.id] };
}

function writeDocData(
  ref: LocalDocRef,
  data: Record<string, unknown>,
  merge: boolean
): void {
  const ws = getWorkspaceMem(ref.ownerId);
  if (ref.colName === null) {
    ws.profile = merge && ws.profile ? { ...ws.profile, ...data } : { ...data };
    ws.loaded = true;
    schedulePersist(ref.ownerId);
    return;
  }
  if (!ws.collections[ref.colName]) {
    ws.collections[ref.colName] = {};
  }
  const prev = ws.collections[ref.colName][ref.id];
  ws.collections[ref.colName][ref.id] = merge && prev ? { ...prev, ...data } : { ...data, id: ref.id };
  ws.loaded = true;
  notifyCollection(ref.ownerId, ref.colName);
  schedulePersist(ref.ownerId);
}

function removeDocData(ref: LocalDocRef): void {
  const ws = getWorkspaceMem(ref.ownerId);
  if (ref.colName === null) {
    ws.profile = null;
    schedulePersist(ref.ownerId);
    return;
  }
  if (ws.collections[ref.colName]) {
    delete ws.collections[ref.colName][ref.id];
    notifyCollection(ref.ownerId, ref.colName);
    schedulePersist(ref.ownerId);
  }
}

export interface LocalDocSnapshot {
  readonly id: string;
  readonly ref: LocalDocRef;
  exists(): boolean;
  data(): Record<string, any>;
}

export interface LocalQuerySnapshot {
  readonly docs: LocalDocSnapshot[];
  readonly empty: boolean;
  readonly size: number;
}

function makeDocSnap(
  ref: LocalDocRef,
  data: Record<string, unknown> | null
): LocalDocSnapshot {
  return {
    id: ref.id,
    ref,
    exists: () => data !== null,
    data: () => (data ? { ...data } : {}),
  };
}

export async function getDoc(ref: LocalDocRef): Promise<LocalDocSnapshot> {
  return makeDocSnap(ref, readDocData(ref));
}

export async function getDocs(q: LocalQuery | LocalCollectionRef): Promise<LocalQuerySnapshot> {
  const ref = q.kind === 'query' ? q.ref : q;
  const maxDocs = q.kind === 'query' ? q.maxDocs : 500;
  const ws = getWorkspaceMem(ref.ownerId);
  const col = ws.collections[ref.colName] || {};
  const docs = Object.entries(col)
    .slice(0, maxDocs)
    .map(([id, data]) => {
      const docRef: LocalDocRef = {
        kind: 'doc',
        path: `users/${ref.ownerId}/${ref.colName}/${id}`,
        ownerId: ref.ownerId,
        colName: ref.colName,
        id,
      };
      return makeDocSnap(docRef, data);
    });
  return { docs, empty: docs.length === 0, size: docs.length };
}

export async function setDoc(
  ref: LocalDocRef,
  data: Record<string, unknown>,
  options?: { merge?: boolean }
): Promise<void> {
  writeDocData(ref, data, Boolean(options?.merge));
}

export async function updateDoc(ref: LocalDocRef, data: Record<string, unknown>): Promise<void> {
  writeDocData(ref, data, true);
}

export async function deleteDoc(ref: LocalDocRef): Promise<void> {
  removeDocData(ref);
}

export function onSnapshot(
  q: LocalQuery | LocalCollectionRef,
  onNext: (snap: LocalQuerySnapshot) => void,
  _onError?: (err: unknown) => void
): () => void {
  const ref = q.kind === 'query' ? q.ref : q;
  const emit = () => {
    const ws = getWorkspaceMem(ref.ownerId);
    const col = ws.collections[ref.colName] || {};
    const maxDocs = q.kind === 'query' ? q.maxDocs : 500;
    const docs = Object.entries(col)
      .slice(0, maxDocs)
      .map(([id, data]) => {
        const docRef: LocalDocRef = {
          kind: 'doc',
          path: `users/${ref.ownerId}/${ref.colName}/${id}`,
          ownerId: ref.ownerId,
          colName: ref.colName,
          id,
        };
        return makeDocSnap(docRef, data);
      });
    onNext({ docs, empty: docs.length === 0, size: docs.length });
  };
  const key = `${ref.ownerId}:${ref.colName}`;
  let set = listeners.get(key);
  if (!set) {
    set = new Set();
    listeners.set(key, set);
  }
  set.add(emit);
  // Emit current encrypted local state immediately
  emit();
  return () => {
    set?.delete(emit);
  };
}

export function writeBatch(_db: LocalDbHandle) {
  const ops: Array<() => void> = [];
  return {
    set(ref: LocalDocRef, data: Record<string, unknown>, options?: { merge?: boolean }) {
      ops.push(() => writeDocData(ref, data, Boolean(options?.merge)));
    },
    update(ref: LocalDocRef, data: Record<string, unknown>) {
      ops.push(() => writeDocData(ref, data, true));
    },
    delete(ref: LocalDocRef) {
      ops.push(() => removeDocData(ref));
    },
    async commit() {
      for (const fn of ops) fn();
    },
  };
}

export interface LocalTransaction {
  get(ref: LocalDocRef): Promise<LocalDocSnapshot>;
  set(ref: LocalDocRef, data: Record<string, unknown>, options?: { merge?: boolean }): void;
  update(ref: LocalDocRef, data: Record<string, unknown>): void;
  delete(ref: LocalDocRef): void;
}

export async function runTransaction<T>(
  _db: LocalDbHandle,
  updateFunction: (tx: LocalTransaction) => Promise<T>
): Promise<T> {
  const pendingWrites: Array<() => void> = [];
  const tx: LocalTransaction = {
    get: async (ref) => makeDocSnap(ref, readDocData(ref)),
    set: (ref, data, options) => {
      pendingWrites.push(() => writeDocData(ref, data, Boolean(options?.merge)));
    },
    update: (ref, data) => {
      pendingWrites.push(() => writeDocData(ref, data, true));
    },
    delete: (ref) => {
      pendingWrites.push(() => removeDocData(ref));
    },
  };
  const result = await updateFunction(tx);
  for (const fn of pendingWrites) fn();
  return result;
}
