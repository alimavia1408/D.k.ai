"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.DukaanSqliteStore = void 0;
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const node_sqlite_1 = require("node:sqlite");
const MAX_KEY_LENGTH = 160;
const MAX_ID_LENGTH = 160;
const MAX_PAYLOAD_BYTES = 16 * 1024 * 1024; // 16 MB safety cap per JSON document
function validateIdentifier(value, label, maxLen = MAX_ID_LENGTH) {
    if (typeof value !== 'string') {
        throw new Error(`Invalid ${label}: expected string.`);
    }
    const trimmed = value.trim();
    if (!trimmed || trimmed.length > maxLen) {
        throw new Error(`Invalid ${label}: length out of bounds.`);
    }
    if (!/^[a-zA-Z0-9_:\-./]+$/.test(trimmed)) {
        throw new Error(`Invalid ${label}: unsupported characters.`);
    }
    return trimmed;
}
function serializeJson(value, label) {
    const json = JSON.stringify(value);
    if (typeof json !== 'string') {
        throw new Error(`Invalid ${label}: value is not JSON-serializable.`);
    }
    if (Buffer.byteLength(json, 'utf8') > MAX_PAYLOAD_BYTES) {
        throw new Error(`Invalid ${label}: payload exceeds safety limit.`);
    }
    return json;
}
/**
 * Persistent SQLite store backed by Node's built-in `node:sqlite` (`DatabaseSync`).
 * Zero native C++ build toolchain is required on Windows, and WAL mode ensures
 * completed sales and pending sync records survive sudden app restarts or power loss.
 */
class DukaanSqliteStore {
    dbPath;
    db;
    closed = false;
    constructor(dbPath) {
        this.dbPath = dbPath;
        if (dbPath !== ':memory:') {
            const dir = node_path_1.default.dirname(node_path_1.default.resolve(dbPath));
            node_fs_1.default.mkdirSync(dir, { recursive: true });
        }
        this.db = new node_sqlite_1.DatabaseSync(dbPath);
        this.initialize();
    }
    initialize() {
        // WAL + FULL synchronous guarantees durability across restarts and crashes
        this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = FULL;
      PRAGMA busy_timeout = 5000;
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS snapshots (
        workspace_id TEXT PRIMARY KEY,
        payload_json TEXT NOT NULL,
        saved_at_iso TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS outbox (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL,
        item_type TEXT NOT NULL,
        status TEXT NOT NULL,
        created_at_iso TEXT NOT NULL,
        updated_at_iso TEXT NOT NULL,
        payload_json TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_outbox_workspace_created
        ON outbox (workspace_id, created_at_iso);

      CREATE INDEX IF NOT EXISTS idx_outbox_workspace_status
        ON outbox (workspace_id, status);

      CREATE TABLE IF NOT EXISTS meta (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        updated_at_iso TEXT NOT NULL
      );
    `);
    }
    assertOpen() {
        if (this.closed) {
            throw new Error('SQLite store is closed.');
        }
    }
    getFilePath() {
        return this.dbPath;
    }
    // --- Metadata KV ---
    getMeta(key, fallback) {
        this.assertOpen();
        const safeKey = validateIdentifier(key, 'meta key', MAX_KEY_LENGTH);
        const row = this.db
            .prepare('SELECT value_json FROM meta WHERE key = ?')
            .get(safeKey);
        if (!row || typeof row.value_json !== 'string')
            return fallback;
        try {
            return JSON.parse(row.value_json);
        }
        catch {
            return fallback;
        }
    }
    setMeta(key, value) {
        this.assertOpen();
        const safeKey = validateIdentifier(key, 'meta key', MAX_KEY_LENGTH);
        const json = serializeJson(value, 'meta value');
        const now = new Date().toISOString();
        this.db
            .prepare(`INSERT INTO meta (key, value_json, updated_at_iso)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET
           value_json = excluded.value_json,
           updated_at_iso = excluded.updated_at_iso`)
            .run(safeKey, json, now);
    }
    nextOfflineSequence(workspaceId, dateIso) {
        this.assertOpen();
        const wsId = validateIdentifier(workspaceId, 'workspaceId');
        const dateKey = String(dateIso || '').replace(/[^0-9]/g, '').slice(0, 8) || '00000000';
        const metaKey = `offline_seq_${wsId}_${dateKey}`;
        this.db.exec('BEGIN IMMEDIATE');
        try {
            const current = this.getMeta(metaKey, 0);
            const next = Math.max(0, Math.floor(Number(current) || 0)) + 1;
            this.setMeta(metaKey, next);
            this.db.exec('COMMIT');
            return next;
        }
        catch (err) {
            this.db.exec('ROLLBACK');
            throw err;
        }
    }
    // --- Workspace Snapshots (products, sales, invoices, refunds, customers, settings) ---
    saveWorkspaceSnapshot(snapshot) {
        this.assertOpen();
        if (!snapshot || typeof snapshot !== 'object') {
            throw new Error('Invalid snapshot payload.');
        }
        const wsId = validateIdentifier(snapshot.workspaceId, 'workspaceId');
        const savedAt = typeof snapshot.savedAtIso === 'string' && snapshot.savedAtIso.trim()
            ? snapshot.savedAtIso
            : new Date().toISOString();
        const json = serializeJson({ ...snapshot, workspaceId: wsId, savedAtIso: savedAt }, 'snapshot');
        this.db
            .prepare(`INSERT INTO snapshots (workspace_id, payload_json, saved_at_iso)
         VALUES (?, ?, ?)
         ON CONFLICT(workspace_id) DO UPDATE SET
           payload_json = excluded.payload_json,
           saved_at_iso = excluded.saved_at_iso`)
            .run(wsId, json, savedAt);
    }
    loadWorkspaceSnapshot(workspaceId) {
        this.assertOpen();
        const wsId = validateIdentifier(workspaceId, 'workspaceId');
        const row = this.db
            .prepare('SELECT payload_json FROM snapshots WHERE workspace_id = ?')
            .get(wsId);
        if (!row || typeof row.payload_json !== 'string')
            return null;
        try {
            return JSON.parse(row.payload_json);
        }
        catch {
            return null;
        }
    }
    // --- Persistent Sync Outbox (never loses unsynced sales/refunds/transactions) ---
    listOutboxItems(workspaceId) {
        this.assertOpen();
        const wsId = validateIdentifier(workspaceId, 'workspaceId');
        const rows = this.db
            .prepare(`SELECT payload_json FROM outbox
         WHERE workspace_id = ?
         ORDER BY created_at_iso ASC, id ASC`)
            .all(wsId);
        const items = [];
        for (const row of rows) {
            try {
                items.push(JSON.parse(row.payload_json));
            }
            catch {
                // Skip corrupt row without dropping healthy records
            }
        }
        return items;
    }
    upsertOutboxItem(item) {
        this.assertOpen();
        if (!item || typeof item !== 'object') {
            throw new Error('Invalid outbox item.');
        }
        const id = validateIdentifier(item.id, 'outbox item id');
        const wsId = validateIdentifier(item.workspaceId, 'workspaceId');
        const itemType = typeof item.type === 'string' && item.type.trim() ? item.type.trim().slice(0, 64) : 'unknown';
        const status = typeof item.status === 'string' && item.status.trim()
            ? item.status.trim().slice(0, 32)
            : 'pending';
        const createdAtIso = typeof item.createdAtIso === 'string' && item.createdAtIso.trim()
            ? item.createdAtIso
            : new Date().toISOString();
        const updatedAtIso = new Date().toISOString();
        const json = serializeJson({ ...item, id, workspaceId: wsId, type: itemType, status, createdAtIso }, 'outbox item');
        this.db
            .prepare(`INSERT INTO outbox (id, workspace_id, item_type, status, created_at_iso, updated_at_iso, payload_json)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           workspace_id = excluded.workspace_id,
           item_type = excluded.item_type,
           status = excluded.status,
           updated_at_iso = excluded.updated_at_iso,
           payload_json = excluded.payload_json`)
            .run(id, wsId, itemType, status, createdAtIso, updatedAtIso, json);
    }
    replaceOutboxForWorkspace(workspaceId, items) {
        this.assertOpen();
        const wsId = validateIdentifier(workspaceId, 'workspaceId');
        if (!Array.isArray(items)) {
            throw new Error('Invalid outbox list.');
        }
        this.db.exec('BEGIN IMMEDIATE');
        try {
            const existing = this.listOutboxItems(wsId);
            const keepIds = new Set(items.map((i) => String(i.id || '')));
            // SAFETY: Never silently discard unsynchronized records even during restore/replace
            for (const oldItem of existing) {
                if (!keepIds.has(oldItem.id) && oldItem.status === 'synced') {
                    this.db
                        .prepare('DELETE FROM outbox WHERE id = ? AND workspace_id = ?')
                        .run(oldItem.id, wsId);
                }
            }
            for (const item of items) {
                if (item && item.workspaceId === wsId) {
                    this.upsertOutboxItem(item);
                }
            }
            this.db.exec('COMMIT');
        }
        catch (err) {
            this.db.exec('ROLLBACK');
            throw err;
        }
    }
    clearSyncedOutboxItems(workspaceId) {
        this.assertOpen();
        const wsId = validateIdentifier(workspaceId, 'workspaceId');
        const result = this.db
            .prepare(`DELETE FROM outbox WHERE workspace_id = ? AND status = 'synced'`)
            .run(wsId);
        return Number(result.changes ?? 0);
    }
    getStats(workspaceId) {
        this.assertOpen();
        const snapRow = this.db
            .prepare('SELECT COUNT(*) AS count FROM snapshots')
            .get();
        if (workspaceId) {
            const wsId = validateIdentifier(workspaceId, 'workspaceId');
            const totalRow = this.db
                .prepare('SELECT COUNT(*) AS count FROM outbox WHERE workspace_id = ?')
                .get(wsId);
            const unsyncedRow = this.db
                .prepare(`SELECT COUNT(*) AS count FROM outbox WHERE workspace_id = ? AND status != 'synced'`)
                .get(wsId);
            const total = Number(totalRow.count ?? 0);
            const unsynced = Number(unsyncedRow.count ?? 0);
            return {
                snapshots: Number(snapRow.count ?? 0),
                totalOutbox: total,
                unsyncedOutbox: unsynced,
                syncedOutbox: Math.max(0, total - unsynced),
                dbPath: this.dbPath,
            };
        }
        const totalRow = this.db
            .prepare('SELECT COUNT(*) AS count FROM outbox')
            .get();
        const unsyncedRow = this.db
            .prepare(`SELECT COUNT(*) AS count FROM outbox WHERE status != 'synced'`)
            .get();
        const total = Number(totalRow.count ?? 0);
        const unsynced = Number(unsyncedRow.count ?? 0);
        return {
            snapshots: Number(snapRow.count ?? 0),
            totalOutbox: total,
            unsyncedOutbox: unsynced,
            syncedOutbox: Math.max(0, total - unsynced),
            dbPath: this.dbPath,
        };
    }
    checkpoint() {
        this.assertOpen();
        if (this.dbPath !== ':memory:') {
            this.db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
        }
    }
    close() {
        if (this.closed)
            return;
        try {
            this.checkpoint();
        }
        catch {
            // Ignore checkpoint error on close
        }
        this.db.close();
        this.closed = true;
    }
}
exports.DukaanSqliteStore = DukaanSqliteStore;
