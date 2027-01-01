import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  computeAuditHash,
  createLocalKeyProvider,
  decryptAtRest,
  encryptAtRest,
  isEncryptedEnvelope,
  type EncryptionKeyProvider,
} from './securityCore';

export interface StoredOutboxRecord {
  id: string;
  workspaceId: string;
  type: string;
  status: string;
  createdAtIso: string;
  updatedAtIso?: string;
  [key: string]: unknown;
}

export interface StoredSnapshotRecord {
  workspaceId: string;
  savedAtIso?: string;
  [key: string]: unknown;
}

export interface SecurityPolicy {
  maxFailedAttempts: number;
  lockoutMinutes: number;
  sessionIdleMinutes: number;
  sessionAbsoluteHours: number;
  autoBackupEnabled: boolean;
  autoBackupIntervalHours: number;
  autoBackupDir: string;
  backupRetentionCount: number;
  lastAutoBackupAtIso?: string;
}

export const DEFAULT_SECURITY_POLICY: SecurityPolicy = {
  maxFailedAttempts: 5,
  lockoutMinutes: 5,
  sessionIdleMinutes: 30,
  sessionAbsoluteHours: 8,
  autoBackupEnabled: true,
  autoBackupIntervalHours: 12,
  autoBackupDir: '',
  backupRetentionCount: 10,
};

export type SecurityAuditSeverity = 'info' | 'warning' | 'critical';

export interface SecurityAuditEntry {
  id: string;
  ownerId: string;
  actorId: string;
  actorName: string;
  actorUsername: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  severity: SecurityAuditSeverity;
  summary: string;
  details?: Record<string, unknown>;
  prevHash: string;
  entryHash: string;
  createdAtIso: string;
}

export interface StoredLocalUser {
  id: string;
  ownerId: string;
  username: string;
  name: string;
  email: string;
  role: 'owner' | 'manager' | 'employee' | 'cashier' | 'inventory_clerk';
  active: boolean;
  permissions: Record<string, boolean>;
  passwordHash: string;
  passwordVersion: number;
  employeeCode: string;
  contactPhone: string;
  assignedBranch: string;
  shiftTiming: string;
  profileCompleted: boolean;
  failedAttempts: number;
  lockedUntilIso: string;
  lastLoginAtIso: string;
  createdAtIso: string;
  updatedAtIso: string;
}

const MAX_KEY_LENGTH = 160;
const MAX_ID_LENGTH = 160;
const MAX_PAYLOAD_BYTES = 24 * 1024 * 1024; // 24 MB safety cap per encrypted JSON document
const VALID_ROLES = new Set(['owner', 'manager', 'employee', 'cashier', 'inventory_clerk']);
const VALID_SEVERITIES = new Set<SecurityAuditSeverity>(['info', 'warning', 'critical']);
const GENESIS_HASH = '0'.repeat(64);

function validateIdentifier(value: unknown, label: string, maxLen = MAX_ID_LENGTH): string {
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

function serializeJson(value: unknown, label: string): string {
  const json = JSON.stringify(value);
  if (typeof json !== 'string') {
    throw new Error(`Invalid ${label}: value is not JSON-serializable.`);
  }
  if (Buffer.byteLength(json, 'utf8') > MAX_PAYLOAD_BYTES) {
    throw new Error(`Invalid ${label}: payload exceeds safety limit.`);
  }
  return json;
}

function ensureColumn(db: DatabaseSync, table: string, column: string, definitionSql: string): void {
  const rows = db.prepare(`PRAGMA table_info(${table})`).all() as { name?: string }[];
  if (!rows.some((r) => r.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definitionSql}`);
  }
}

/**
 * Encrypted, append-audited SQLite store backed by Node's built-in `node:sqlite` (`DatabaseSync`).
 * Zero native C++ build toolchain is required on Windows.
 * Sensitive payloads and PII are encrypted at rest with AES-256-GCM using a key sealed
 * by Windows DPAPI (`safeStorage`) in Electron or an OS-protected keyfile in Node/tests.
 */
export class DukaanSqliteStore {
  private readonly dbPath: string;
  private readonly keyProvider: EncryptionKeyProvider;
  private db: DatabaseSync;
  private closed = false;

  constructor(dbPath: string, keyProvider?: EncryptionKeyProvider) {
    this.dbPath = dbPath;
    if (dbPath !== ':memory:') {
      const dir = path.dirname(path.resolve(dbPath));
      fs.mkdirSync(dir, { recursive: true });
      this.keyProvider = keyProvider ?? createLocalKeyProvider(dir);
    } else {
      this.keyProvider = keyProvider ?? createLocalKeyProvider(undefined);
    }
    this.db = new DatabaseSync(dbPath);
    this.initialize();
  }

  private getKey(): Buffer {
    return this.keyProvider.getKey();
  }

  private enc(value: string): string {
    return encryptAtRest(value, this.getKey());
  }

  private dec(value: string): string {
    return decryptAtRest(value, this.getKey());
  }

  private encOptionalPii(value: string): string {
    const clean = value.trim();
    if (!clean) return '';
    return this.enc(clean);
  }

  private decOptionalPii(value: unknown): string {
    if (typeof value !== 'string' || !value) return '';
    try {
      return this.dec(value);
    } catch {
      return '';
    }
  }

  private initialize(): void {
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = FULL;
      PRAGMA busy_timeout = 5000;
      PRAGMA foreign_keys = ON;
      PRAGMA secure_delete = ON;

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

      CREATE TABLE IF NOT EXISTS local_users (
        id TEXT PRIMARY KEY,
        owner_id TEXT NOT NULL,
        username TEXT NOT NULL,
        name TEXT NOT NULL,
        email TEXT NOT NULL DEFAULT '',
        role TEXT NOT NULL CHECK(role IN ('owner', 'manager', 'employee', 'cashier', 'inventory_clerk')),
        active INTEGER NOT NULL DEFAULT 1,
        permissions_json TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        password_version INTEGER NOT NULL DEFAULT 1,
        employee_code TEXT NOT NULL DEFAULT '',
        contact_phone TEXT NOT NULL DEFAULT '',
        assigned_branch TEXT NOT NULL DEFAULT '',
        shift_timing TEXT NOT NULL DEFAULT '',
        profile_completed INTEGER NOT NULL DEFAULT 1,
        failed_attempts INTEGER NOT NULL DEFAULT 0,
        locked_until_iso TEXT NOT NULL DEFAULT '',
        last_login_at_iso TEXT NOT NULL DEFAULT '',
        created_at_iso TEXT NOT NULL,
        updated_at_iso TEXT NOT NULL,
        UNIQUE(owner_id, username)
      );

      CREATE INDEX IF NOT EXISTS idx_local_users_username
        ON local_users (username);

      CREATE INDEX IF NOT EXISTS idx_local_users_owner
        ON local_users (owner_id);

      CREATE TABLE IF NOT EXISTS security_audit_logs (
        seq INTEGER PRIMARY KEY AUTOINCREMENT,
        id TEXT NOT NULL UNIQUE,
        owner_id TEXT NOT NULL,
        actor_id TEXT NOT NULL,
        actor_name TEXT NOT NULL,
        actor_username TEXT NOT NULL,
        actor_role TEXT NOT NULL,
        action TEXT NOT NULL,
        target_type TEXT NOT NULL,
        target_id TEXT NOT NULL DEFAULT '',
        severity TEXT NOT NULL CHECK(severity IN ('info', 'warning', 'critical')),
        summary TEXT NOT NULL,
        details_json TEXT NOT NULL DEFAULT '',
        prev_hash TEXT NOT NULL,
        entry_hash TEXT NOT NULL,
        created_at_iso TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_audit_owner_seq
        ON security_audit_logs (owner_id, seq DESC);
    `);

    // Safe additive schema migrations for existing SQLite files created before this upgrade
    ensureColumn(this.db, 'local_users', 'failed_attempts', 'INTEGER NOT NULL DEFAULT 0');
    ensureColumn(this.db, 'local_users', 'locked_until_iso', "TEXT NOT NULL DEFAULT ''");
    ensureColumn(this.db, 'local_users', 'last_login_at_iso', "TEXT NOT NULL DEFAULT ''");
  }

  private assertOpen(): void {
    if (this.closed) {
      throw new Error('SQLite store is closed.');
    }
  }

  getFilePath(): string {
    return this.dbPath;
  }

  getEncryptionInfo(): {
    encryptedAtRest: boolean;
    algorithm: string;
    keySource: EncryptionKeyProvider['source'];
    unencryptedSnapshots: number;
  } {
    this.assertOpen();
    const rows = this.db.prepare('SELECT payload_json FROM snapshots').all() as {
      payload_json?: string;
    }[];
    const unencryptedSnapshots = rows.filter(
      (r) => typeof r.payload_json === 'string' && !isEncryptedEnvelope(r.payload_json)
    ).length;
    return {
      encryptedAtRest: true,
      algorithm: 'AES-256-GCM',
      keySource: this.keyProvider.source,
      unencryptedSnapshots,
    };
  }

  getMasterKeyCopy(): Buffer {
    return this.getKey();
  }

  /**
   * Re-encrypts any legacy plaintext JSON records currently sitting in SQLite.
   */
  migratePlaintextRecords(): number {
    this.assertOpen();
    let migrated = 0;
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const snaps = this.db
        .prepare('SELECT workspace_id, payload_json FROM snapshots')
        .all() as { workspace_id: string; payload_json: string }[];
      for (const row of snaps) {
        if (!isEncryptedEnvelope(row.payload_json)) {
          this.db
            .prepare('UPDATE snapshots SET payload_json = ? WHERE workspace_id = ?')
            .run(this.enc(row.payload_json), row.workspace_id);
          migrated += 1;
        }
      }
      const outs = this.db
        .prepare('SELECT id, payload_json FROM outbox')
        .all() as { id: string; payload_json: string }[];
      for (const row of outs) {
        if (!isEncryptedEnvelope(row.payload_json)) {
          this.db
            .prepare('UPDATE outbox SET payload_json = ? WHERE id = ?')
            .run(this.enc(row.payload_json), row.id);
          migrated += 1;
        }
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
    return migrated;
  }

  // --- Metadata KV (encrypted at rest for sensitive keys) ---
  getMeta<T = unknown>(key: string, fallback: T): T {
    this.assertOpen();
    const safeKey = validateIdentifier(key, 'meta key', MAX_KEY_LENGTH);
    const row = this.db
      .prepare('SELECT value_json FROM meta WHERE key = ?')
      .get(safeKey) as { value_json?: string } | undefined;
    if (!row || typeof row.value_json !== 'string') return fallback;
    try {
      return JSON.parse(this.dec(row.value_json)) as T;
    } catch {
      return fallback;
    }
  }

  setMeta<T = unknown>(key: string, value: T): void {
    this.assertOpen();
    const safeKey = validateIdentifier(key, 'meta key', MAX_KEY_LENGTH);
    const json = serializeJson(value, 'meta value');
    const encrypted = this.enc(json);
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO meta (key, value_json, updated_at_iso)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET
           value_json = excluded.value_json,
           updated_at_iso = excluded.updated_at_iso`
      )
      .run(safeKey, encrypted, now);
  }

  getSecurityPolicy(ownerId: string): SecurityPolicy {
    const safeOwner = validateIdentifier(ownerId, 'ownerId');
    const stored = this.getMeta<Partial<SecurityPolicy>>(`security_policy_${safeOwner}`, {});
    return {
      maxFailedAttempts: Math.max(3, Math.min(20, Number(stored.maxFailedAttempts) || 5)),
      lockoutMinutes: Math.max(1, Math.min(60, Number(stored.lockoutMinutes) || 5)),
      sessionIdleMinutes: Math.max(5, Math.min(240, Number(stored.sessionIdleMinutes) || 30)),
      sessionAbsoluteHours: Math.max(1, Math.min(24, Number(stored.sessionAbsoluteHours) || 8)),
      autoBackupEnabled:
        typeof stored.autoBackupEnabled === 'boolean' ? stored.autoBackupEnabled : true,
      autoBackupIntervalHours: Math.max(
        1,
        Math.min(168, Number(stored.autoBackupIntervalHours) || 12)
      ),
      autoBackupDir: typeof stored.autoBackupDir === 'string' ? stored.autoBackupDir : '',
      backupRetentionCount: Math.max(2, Math.min(50, Number(stored.backupRetentionCount) || 10)),
      lastAutoBackupAtIso:
        typeof stored.lastAutoBackupAtIso === 'string' ? stored.lastAutoBackupAtIso : undefined,
    };
  }

  setSecurityPolicy(ownerId: string, patch: Partial<SecurityPolicy>): SecurityPolicy {
    const safeOwner = validateIdentifier(ownerId, 'ownerId');
    const current = this.getSecurityPolicy(safeOwner);
    const next: SecurityPolicy = {
      maxFailedAttempts: Math.max(
        3,
        Math.min(20, Math.floor(Number(patch.maxFailedAttempts ?? current.maxFailedAttempts) || 5))
      ),
      lockoutMinutes: Math.max(
        1,
        Math.min(60, Math.floor(Number(patch.lockoutMinutes ?? current.lockoutMinutes) || 5))
      ),
      sessionIdleMinutes: Math.max(
        5,
        Math.min(240, Math.floor(Number(patch.sessionIdleMinutes ?? current.sessionIdleMinutes) || 30))
      ),
      sessionAbsoluteHours: Math.max(
        1,
        Math.min(24, Math.floor(Number(patch.sessionAbsoluteHours ?? current.sessionAbsoluteHours) || 8))
      ),
      autoBackupEnabled:
        typeof patch.autoBackupEnabled === 'boolean'
          ? patch.autoBackupEnabled
          : current.autoBackupEnabled,
      autoBackupIntervalHours: Math.max(
        1,
        Math.min(
          168,
          Math.floor(Number(patch.autoBackupIntervalHours ?? current.autoBackupIntervalHours) || 12)
        )
      ),
      autoBackupDir:
        typeof patch.autoBackupDir === 'string'
          ? patch.autoBackupDir.trim().slice(0, 512)
          : current.autoBackupDir,
      backupRetentionCount: Math.max(
        2,
        Math.min(
          50,
          Math.floor(Number(patch.backupRetentionCount ?? current.backupRetentionCount) || 10)
        )
      ),
      lastAutoBackupAtIso:
        typeof patch.lastAutoBackupAtIso === 'string'
          ? patch.lastAutoBackupAtIso
          : current.lastAutoBackupAtIso,
    };
    this.setMeta(`security_policy_${safeOwner}`, next);
    return next;
  }

  nextOfflineSequence(workspaceId: string, dateIso: string): number {
    this.assertOpen();
    const wsId = validateIdentifier(workspaceId, 'workspaceId');
    const dateKey = String(dateIso || '').replace(/[^0-9]/g, '').slice(0, 8) || '00000000';
    const metaKey = `offline_seq_${wsId}_${dateKey}`;
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const current = this.getMeta<number>(metaKey, 0);
      const next = Math.max(0, Math.floor(Number(current) || 0)) + 1;
      this.setMeta(metaKey, next);
      this.db.exec('COMMIT');
      return next;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  // --- Encrypted Workspace Snapshots ---
  saveWorkspaceSnapshot(snapshot: StoredSnapshotRecord): void {
    this.assertOpen();
    if (!snapshot || typeof snapshot !== 'object') {
      throw new Error('Invalid snapshot payload.');
    }
    const wsId = validateIdentifier(snapshot.workspaceId, 'workspaceId');
    const savedAt =
      typeof snapshot.savedAtIso === 'string' && snapshot.savedAtIso.trim()
        ? snapshot.savedAtIso
        : new Date().toISOString();
    const json = serializeJson({ ...snapshot, workspaceId: wsId, savedAtIso: savedAt }, 'snapshot');
    const encrypted = this.enc(json);
    this.db
      .prepare(
        `INSERT INTO snapshots (workspace_id, payload_json, saved_at_iso)
         VALUES (?, ?, ?)
         ON CONFLICT(workspace_id) DO UPDATE SET
           payload_json = excluded.payload_json,
           saved_at_iso = excluded.saved_at_iso`
      )
      .run(wsId, encrypted, savedAt);
  }

  loadWorkspaceSnapshot(workspaceId: string): StoredSnapshotRecord | null {
    this.assertOpen();
    const wsId = validateIdentifier(workspaceId, 'workspaceId');
    const row = this.db
      .prepare('SELECT payload_json FROM snapshots WHERE workspace_id = ?')
      .get(wsId) as { payload_json?: string } | undefined;
    if (!row || typeof row.payload_json !== 'string') return null;
    try {
      return JSON.parse(this.dec(row.payload_json)) as StoredSnapshotRecord;
    } catch {
      return null;
    }
  }

  // --- Encrypted Outbox / Local Transaction Log ---
  listOutboxItems(workspaceId: string): StoredOutboxRecord[] {
    this.assertOpen();
    const wsId = validateIdentifier(workspaceId, 'workspaceId');
    const rows = this.db
      .prepare(
        `SELECT payload_json FROM outbox
         WHERE workspace_id = ?
         ORDER BY created_at_iso ASC, id ASC`
      )
      .all(wsId) as { payload_json: string }[];
    const items: StoredOutboxRecord[] = [];
    for (const row of rows) {
      try {
        items.push(JSON.parse(this.dec(row.payload_json)) as StoredOutboxRecord);
      } catch {
        // Skip corrupt row without dropping healthy records
      }
    }
    return items;
  }

  upsertOutboxItem(item: StoredOutboxRecord): void {
    this.assertOpen();
    if (!item || typeof item !== 'object') {
      throw new Error('Invalid outbox item.');
    }
    const id = validateIdentifier(item.id, 'outbox item id');
    const wsId = validateIdentifier(item.workspaceId, 'workspaceId');
    const itemType =
      typeof item.type === 'string' && item.type.trim() ? item.type.trim().slice(0, 64) : 'unknown';
    const status =
      typeof item.status === 'string' && item.status.trim()
        ? item.status.trim().slice(0, 32)
        : 'local_saved';
    const createdAtIso =
      typeof item.createdAtIso === 'string' && item.createdAtIso.trim()
        ? item.createdAtIso
        : new Date().toISOString();
    const updatedAtIso = new Date().toISOString();
    const json = serializeJson(
      { ...item, id, workspaceId: wsId, type: itemType, status, createdAtIso },
      'outbox item'
    );
    const encrypted = this.enc(json);

    this.db
      .prepare(
        `INSERT INTO outbox (id, workspace_id, item_type, status, created_at_iso, updated_at_iso, payload_json)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           workspace_id = excluded.workspace_id,
           item_type = excluded.item_type,
           status = excluded.status,
           updated_at_iso = excluded.updated_at_iso,
           payload_json = excluded.payload_json`
      )
      .run(id, wsId, itemType, status, createdAtIso, updatedAtIso, encrypted);
  }

  replaceOutboxForWorkspace(workspaceId: string, items: StoredOutboxRecord[]): void {
    this.assertOpen();
    const wsId = validateIdentifier(workspaceId, 'workspaceId');
    if (!Array.isArray(items)) {
      throw new Error('Invalid outbox list.');
    }
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const existing = this.listOutboxItems(wsId);
      const keepIds = new Set(items.map((i) => String(i.id || '')));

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
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  clearSyncedOutboxItems(workspaceId: string): number {
    this.assertOpen();
    const wsId = validateIdentifier(workspaceId, 'workspaceId');
    const result = this.db
      .prepare(`DELETE FROM outbox WHERE workspace_id = ? AND status = 'synced'`)
      .run(wsId);
    return Number(result.changes ?? 0);
  }

  getStats(workspaceId?: string): {
    snapshots: number;
    totalOutbox: number;
    unsyncedOutbox: number;
    syncedOutbox: number;
    dbPath: string;
    auditLogCount: number;
    localUserCount: number;
    encryptionAlgorithm: string;
    keySource: string;
  } {
    this.assertOpen();
    const snapRow = this.db
      .prepare('SELECT COUNT(*) AS count FROM snapshots')
      .get() as { count?: number };
    const auditRow = workspaceId
      ? (this.db
          .prepare('SELECT COUNT(*) AS count FROM security_audit_logs WHERE owner_id = ?')
          .get(validateIdentifier(workspaceId, 'workspaceId')) as { count?: number })
      : (this.db.prepare('SELECT COUNT(*) AS count FROM security_audit_logs').get() as {
          count?: number;
        });
    const userRow = workspaceId
      ? (this.db
          .prepare('SELECT COUNT(*) AS count FROM local_users WHERE owner_id = ?')
          .get(validateIdentifier(workspaceId, 'workspaceId')) as { count?: number })
      : (this.db.prepare('SELECT COUNT(*) AS count FROM local_users').get() as {
          count?: number;
        });

    if (workspaceId) {
      const wsId = validateIdentifier(workspaceId, 'workspaceId');
      const totalRow = this.db
        .prepare('SELECT COUNT(*) AS count FROM outbox WHERE workspace_id = ?')
        .get(wsId) as { count?: number };
      const unsyncedRow = this.db
        .prepare(`SELECT COUNT(*) AS count FROM outbox WHERE workspace_id = ? AND status != 'synced'`)
        .get(wsId) as { count?: number };
      const total = Number(totalRow.count ?? 0);
      const unsynced = Number(unsyncedRow.count ?? 0);
      return {
        snapshots: Number(snapRow.count ?? 0),
        totalOutbox: total,
        unsyncedOutbox: unsynced,
        syncedOutbox: Math.max(0, total - unsynced),
        dbPath: this.dbPath,
        auditLogCount: Number(auditRow.count ?? 0),
        localUserCount: Number(userRow.count ?? 0),
        encryptionAlgorithm: 'AES-256-GCM',
        keySource: this.keyProvider.source,
      };
    }
    const totalRow = this.db
      .prepare('SELECT COUNT(*) AS count FROM outbox')
      .get() as { count?: number };
    const unsyncedRow = this.db
      .prepare(`SELECT COUNT(*) AS count FROM outbox WHERE status != 'synced'`)
      .get() as { count?: number };
    const total = Number(totalRow.count ?? 0);
    const unsynced = Number(unsyncedRow.count ?? 0);
    return {
      snapshots: Number(snapRow.count ?? 0),
      totalOutbox: total,
      unsyncedOutbox: unsynced,
      syncedOutbox: Math.max(0, total - unsynced),
      dbPath: this.dbPath,
      auditLogCount: Number(auditRow.count ?? 0),
      localUserCount: Number(userRow.count ?? 0),
      encryptionAlgorithm: 'AES-256-GCM',
      keySource: this.keyProvider.source,
    };
  }

  // --- Local Built-in Accounts (Argon2id hashes + encrypted PII + brute-force lockouts) ---
  upsertLocalUser(user: {
    id: string;
    ownerId: string;
    username: string;
    name: string;
    email?: string;
    role: 'owner' | 'manager' | 'employee' | 'cashier' | 'inventory_clerk';
    active: boolean;
    permissions: Record<string, boolean>;
    passwordHash: string;
    passwordVersion: number;
    employeeCode?: string;
    contactPhone?: string;
    assignedBranch?: string;
    shiftTiming?: string;
    profileCompleted?: boolean;
  }): void {
    this.assertOpen();
    const id = validateIdentifier(user.id, 'user id');
    const ownerId = validateIdentifier(user.ownerId, 'ownerId');
    const username = String(user.username || '').trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9._-]{2,39}$/.test(username)) {
      throw new Error('Invalid username format.');
    }
    const name = String(user.name || username).trim().slice(0, 120) || username;
    const email = String(user.email || '').trim().toLowerCase().slice(0, 120);
    if (!VALID_ROLES.has(user.role)) {
      throw new Error('Invalid user role.');
    }
    if (
      typeof user.passwordHash !== 'string' ||
      (!user.passwordHash.startsWith('$argon2id$') && !user.passwordHash.startsWith('scrypt$'))
    ) {
      throw new Error('Password hash must use Argon2id (or legacy scrypt).');
    }
    const permissionsJson = serializeJson(user.permissions ?? {}, 'permissions');
    const passwordVersion = Math.max(1, Math.floor(Number(user.passwordVersion) || 1));
    const employeeCode = String(user.employeeCode || '').trim().slice(0, 24);
    const contactPhone = String(user.contactPhone || '').trim().slice(0, 30);
    const assignedBranch = String(user.assignedBranch || '').trim().slice(0, 100);
    const shiftTiming = String(user.shiftTiming || '').trim().slice(0, 60);
    const profileCompleted = user.profileCompleted === false ? 0 : 1;
    const now = new Date().toISOString();

    this.db
      .prepare(
        `INSERT INTO local_users (
          id, owner_id, username, name, email, role, active, permissions_json,
          password_hash, password_version, employee_code, contact_phone,
          assigned_branch, shift_timing, profile_completed, created_at_iso, updated_at_iso
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          username = excluded.username,
          name = excluded.name,
          email = excluded.email,
          role = excluded.role,
          active = excluded.active,
          permissions_json = excluded.permissions_json,
          password_hash = excluded.password_hash,
          password_version = excluded.password_version,
          employee_code = excluded.employee_code,
          contact_phone = excluded.contact_phone,
          assigned_branch = excluded.assigned_branch,
          shift_timing = excluded.shift_timing,
          profile_completed = excluded.profile_completed,
          updated_at_iso = excluded.updated_at_iso`
      )
      .run(
        id,
        ownerId,
        username,
        name,
        this.encOptionalPii(email),
        user.role,
        user.active ? 1 : 0,
        permissionsJson,
        user.passwordHash,
        passwordVersion,
        employeeCode,
        this.encOptionalPii(contactPhone),
        this.encOptionalPii(assignedBranch),
        this.encOptionalPii(shiftTiming),
        profileCompleted,
        now,
        now
      );
  }

  private mapLocalUserRow(row: Record<string, unknown> | undefined): StoredLocalUser | null {
    if (!row) return null;
    let permissions: Record<string, boolean> = {};
    try {
      permissions = JSON.parse(String(row.permissions_json || '{}')) as Record<string, boolean>;
    } catch {
      permissions = {};
    }
    return {
      id: String(row.id),
      ownerId: String(row.owner_id),
      username: String(row.username),
      name: String(row.name),
      email: this.decOptionalPii(row.email),
      role: String(row.role) as StoredLocalUser['role'],
      active: Number(row.active) === 1,
      permissions,
      passwordHash: String(row.password_hash),
      passwordVersion: Number(row.password_version || 1),
      employeeCode: String(row.employee_code || ''),
      contactPhone: this.decOptionalPii(row.contact_phone),
      assignedBranch: this.decOptionalPii(row.assigned_branch),
      shiftTiming: this.decOptionalPii(row.shift_timing),
      profileCompleted: Number(row.profile_completed) === 1,
      failedAttempts: Number(row.failed_attempts || 0),
      lockedUntilIso: String(row.locked_until_iso || ''),
      lastLoginAtIso: String(row.last_login_at_iso || ''),
      createdAtIso: String(row.created_at_iso || ''),
      updatedAtIso: String(row.updated_at_iso || ''),
    };
  }

  recordLoginSuccess(userId: string): void {
    this.assertOpen();
    const safeId = validateIdentifier(userId, 'user id');
    const now = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE local_users
         SET failed_attempts = 0, locked_until_iso = '', last_login_at_iso = ?, updated_at_iso = ?
         WHERE id = ?`
      )
      .run(now, now, safeId);
  }

  recordLoginFailure(userId: string, maxAttempts: number, lockoutMinutes: number): {
    failedAttempts: number;
    lockedUntilIso: string;
    isLocked: boolean;
  } {
    this.assertOpen();
    const safeId = validateIdentifier(userId, 'user id');
    const row = this.db
      .prepare('SELECT failed_attempts FROM local_users WHERE id = ? LIMIT 1')
      .get(safeId) as { failed_attempts?: number } | undefined;
    const nextAttempts = Math.max(0, Number(row?.failed_attempts || 0)) + 1;
    let lockedUntilIso = '';
    if (nextAttempts >= maxAttempts) {
      // Escalate lockout duration if repeatedly attacked
      const multiplier = nextAttempts >= maxAttempts * 2 ? 3 : 1;
      lockedUntilIso = new Date(Date.now() + lockoutMinutes * multiplier * 60_000).toISOString();
    }
    const now = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE local_users
         SET failed_attempts = ?, locked_until_iso = ?, updated_at_iso = ?
         WHERE id = ?`
      )
      .run(nextAttempts, lockedUntilIso, now, safeId);
    return {
      failedAttempts: nextAttempts,
      lockedUntilIso,
      isLocked: Boolean(lockedUntilIso),
    };
  }

  unlockLocalUser(userId: string, ownerId: string): boolean {
    this.assertOpen();
    const safeId = validateIdentifier(userId, 'user id');
    const safeOwner = validateIdentifier(ownerId, 'ownerId');
    const now = new Date().toISOString();
    const res = this.db
      .prepare(
        `UPDATE local_users
         SET failed_attempts = 0, locked_until_iso = '', updated_at_iso = ?
         WHERE id = ? AND owner_id = ?`
      )
      .run(now, safeId, safeOwner);
    return Number(res.changes ?? 0) > 0;
  }

  updateUserPasswordHash(userId: string, newPasswordHash: string, bumpVersion: boolean): void {
    this.assertOpen();
    const safeId = validateIdentifier(userId, 'user id');
    if (
      typeof newPasswordHash !== 'string' ||
      (!newPasswordHash.startsWith('$argon2id$') && !newPasswordHash.startsWith('scrypt$'))
    ) {
      throw new Error('Password hash must use Argon2id.');
    }
    const now = new Date().toISOString();
    if (bumpVersion) {
      this.db
        .prepare(
          `UPDATE local_users
           SET password_hash = ?, password_version = password_version + 1,
               failed_attempts = 0, locked_until_iso = '', updated_at_iso = ?
           WHERE id = ?`
        )
        .run(newPasswordHash, now, safeId);
    } else {
      this.db
        .prepare(
          `UPDATE local_users
           SET password_hash = ?, updated_at_iso = ?
           WHERE id = ?`
        )
        .run(newPasswordHash, now, safeId);
    }
  }

  deleteLocalUser(userId: string, ownerId: string): boolean {
    this.assertOpen();
    const safeId = validateIdentifier(userId, 'user id');
    const safeOwner = validateIdentifier(ownerId, 'ownerId');
    const res = this.db
      .prepare(`DELETE FROM local_users WHERE id = ? AND owner_id = ? AND role != 'owner'`)
      .run(safeId, safeOwner);
    return Number(res.changes ?? 0) > 0;
  }

  getLocalUserByUsername(username: string, ownerId?: string): StoredLocalUser | null {
    this.assertOpen();
    const clean = String(username || '').trim().toLowerCase();
    if (!clean) return null;
    if (ownerId) {
      const safeOwner = validateIdentifier(ownerId, 'ownerId');
      const row = this.db
        .prepare('SELECT * FROM local_users WHERE owner_id = ? AND username = ? LIMIT 1')
        .get(safeOwner, clean) as Record<string, unknown> | undefined;
      return this.mapLocalUserRow(row);
    }
    const row = this.db
      .prepare(
        `SELECT * FROM local_users
         WHERE username = ?
         ORDER BY CASE WHEN role = 'owner' THEN 0 ELSE 1 END, updated_at_iso DESC
         LIMIT 1`
      )
      .get(clean) as Record<string, unknown> | undefined;
    return this.mapLocalUserRow(row);
  }

  getLocalUserById(id: string): StoredLocalUser | null {
    this.assertOpen();
    const safeId = validateIdentifier(id, 'user id');
    const row = this.db
      .prepare('SELECT * FROM local_users WHERE id = ? LIMIT 1')
      .get(safeId) as Record<string, unknown> | undefined;
    return this.mapLocalUserRow(row);
  }

  listLocalUsersByOwner(ownerId: string): StoredLocalUser[] {
    this.assertOpen();
    const safeOwner = validateIdentifier(ownerId, 'ownerId');
    const rows = this.db
      .prepare(
        `SELECT * FROM local_users
         WHERE owner_id = ?
         ORDER BY CASE WHEN role = 'owner' THEN 0 ELSE 1 END, username ASC`
      )
      .all(safeOwner) as Record<string, unknown>[];
    return rows
      .map((r) => this.mapLocalUserRow(r))
      .filter((x): x is StoredLocalUser => Boolean(x));
  }

  getPrimaryOwnerAccount(): StoredLocalUser | null {
    this.assertOpen();
    const row = this.db
      .prepare(`SELECT * FROM local_users WHERE role = 'owner' ORDER BY created_at_iso ASC LIMIT 1`)
      .get() as Record<string, unknown> | undefined;
    return this.mapLocalUserRow(row);
  }

  deleteOwnerWorkspaceUsers(ownerId: string): number {
    this.assertOpen();
    const safeOwner = validateIdentifier(ownerId, 'ownerId');
    const res = this.db.prepare('DELETE FROM local_users WHERE owner_id = ?').run(safeOwner);
    return Number(res.changes ?? 0);
  }

  // --- Append-only Hash-Chained Security Audit Logs ---
  appendAuditLog(entry: {
    ownerId: string;
    actorId: string;
    actorName: string;
    actorUsername: string;
    actorRole: string;
    action: string;
    targetType?: string;
    targetId?: string;
    severity?: SecurityAuditSeverity;
    summary: string;
    details?: Record<string, unknown>;
  }): SecurityAuditEntry {
    this.assertOpen();
    const ownerId = validateIdentifier(entry.ownerId, 'ownerId');
    const id = `sec_${Date.now().toString(36)}_${crypto.randomBytes(6).toString('hex')}`;
    const actorId = String(entry.actorId || 'system').slice(0, 128);
    const actorName = String(entry.actorName || 'System').slice(0, 120);
    const actorUsername = String(entry.actorUsername || 'system').slice(0, 60);
    const actorRole = String(entry.actorRole || 'system').slice(0, 40);
    const action = String(entry.action || 'event').slice(0, 64);
    const targetType = String(entry.targetType || 'system').slice(0, 40);
    const targetId = String(entry.targetId || '').slice(0, 128);
    const severity: SecurityAuditSeverity =
      entry.severity && VALID_SEVERITIES.has(entry.severity) ? entry.severity : 'info';
    const summary = String(entry.summary || '').slice(0, 400);
    const createdAtIso = new Date().toISOString();
    const detailsJson = entry.details ? this.enc(JSON.stringify(entry.details).slice(0, 8192)) : '';

    this.db.exec('BEGIN IMMEDIATE');
    try {
      const lastRow = this.db
        .prepare(
          'SELECT entry_hash FROM security_audit_logs WHERE owner_id = ? ORDER BY seq DESC LIMIT 1'
        )
        .get(ownerId) as { entry_hash?: string } | undefined;
      const prevHash = lastRow?.entry_hash || GENESIS_HASH;
      const entryHash = computeAuditHash({
        prevHash,
        id,
        ownerId,
        actorId,
        action,
        severity,
        summary,
        createdAtIso,
      });
      this.db
        .prepare(
          `INSERT INTO security_audit_logs (
            id, owner_id, actor_id, actor_name, actor_username, actor_role,
            action, target_type, target_id, severity, summary, details_json,
            prev_hash, entry_hash, created_at_iso
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          id,
          ownerId,
          actorId,
          actorName,
          actorUsername,
          actorRole,
          action,
          targetType,
          targetId,
          severity,
          summary,
          detailsJson,
          prevHash,
          entryHash,
          createdAtIso
        );
      this.db.exec('COMMIT');
      return {
        id,
        ownerId,
        actorId,
        actorName,
        actorUsername,
        actorRole,
        action,
        targetType,
        targetId,
        severity,
        summary,
        details: entry.details,
        prevHash,
        entryHash,
        createdAtIso,
      };
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  listAuditLogs(ownerId: string, limit = 200): SecurityAuditEntry[] {
    this.assertOpen();
    const safeOwner = validateIdentifier(ownerId, 'ownerId');
    const safeLimit = Math.max(1, Math.min(1000, Math.floor(limit) || 200));
    const rows = this.db
      .prepare(
        `SELECT * FROM security_audit_logs
         WHERE owner_id = ?
         ORDER BY seq DESC
         LIMIT ?`
      )
      .all(safeOwner, safeLimit) as Record<string, unknown>[];
    return rows.map((row) => {
      let details: Record<string, unknown> | undefined;
      if (typeof row.details_json === 'string' && row.details_json) {
        try {
          details = JSON.parse(this.dec(row.details_json)) as Record<string, unknown>;
        } catch {
          details = { unreadable: true };
        }
      }
      return {
        id: String(row.id),
        ownerId: String(row.owner_id),
        actorId: String(row.actor_id),
        actorName: String(row.actor_name),
        actorUsername: String(row.actor_username),
        actorRole: String(row.actor_role),
        action: String(row.action),
        targetType: String(row.target_type),
        targetId: String(row.target_id || ''),
        severity: String(row.severity) as SecurityAuditSeverity,
        summary: String(row.summary),
        details,
        prevHash: String(row.prev_hash),
        entryHash: String(row.entry_hash),
        createdAtIso: String(row.created_at_iso),
      };
    });
  }

  verifyAuditLogIntegrity(ownerId: string): {
    valid: boolean;
    checkedCount: number;
    brokenAtId?: string;
  } {
    this.assertOpen();
    const safeOwner = validateIdentifier(ownerId, 'ownerId');
    const rows = this.db
      .prepare(
        `SELECT id, owner_id, actor_id, action, severity, summary, prev_hash, entry_hash, created_at_iso
         FROM security_audit_logs
         WHERE owner_id = ?
         ORDER BY seq ASC`
      )
      .all(safeOwner) as Record<string, unknown>[];
    let expectedPrev = GENESIS_HASH;
    for (const row of rows) {
      const prevHash = String(row.prev_hash);
      const entryHash = String(row.entry_hash);
      if (prevHash !== expectedPrev) {
        return { valid: false, checkedCount: rows.length, brokenAtId: String(row.id) };
      }
      const recomputed = computeAuditHash({
        prevHash,
        id: String(row.id),
        ownerId: String(row.owner_id),
        actorId: String(row.actor_id),
        action: String(row.action),
        severity: String(row.severity),
        summary: String(row.summary),
        createdAtIso: String(row.created_at_iso),
      });
      if (recomputed !== entryHash) {
        return { valid: false, checkedCount: rows.length, brokenAtId: String(row.id) };
      }
      expectedPrev = entryHash;
    }
    return { valid: true, checkedCount: rows.length };
  }

  runIntegrityCheck(ownerId?: string): {
    ok: boolean;
    sqliteIntegrity: string;
    foreignKeysOk: boolean;
    auditChainValid: boolean;
    auditCheckedCount: number;
    brokenAuditId?: string;
    encryption: ReturnType<DukaanSqliteStore['getEncryptionInfo']>;
    checkedAtIso: string;
  } {
    this.assertOpen();
    const row = this.db.prepare('PRAGMA integrity_check;').get() as {
      integrity_check?: string;
    };
    const sqliteIntegrity = String(row?.integrity_check ?? 'unknown');
    const fkRows = this.db.prepare('PRAGMA foreign_key_check;').all() as unknown[];
    const foreignKeysOk = fkRows.length === 0;
    const auditResult = ownerId
      ? this.verifyAuditLogIntegrity(ownerId)
      : { valid: true, checkedCount: 0 };
    const encryption = this.getEncryptionInfo();
    return {
      ok: sqliteIntegrity === 'ok' && foreignKeysOk && auditResult.valid,
      sqliteIntegrity,
      foreignKeysOk,
      auditChainValid: auditResult.valid,
      auditCheckedCount: auditResult.checkedCount,
      brokenAuditId: auditResult.brokenAtId,
      encryption,
      checkedAtIso: new Date().toISOString(),
    };
  }

  // --- Full Encrypted Backup Export / Import (Local-Only) ---
  exportOwnerBundle(ownerId: string): {
    version: 1;
    exportedAtIso: string;
    ownerId: string;
    snapshot: StoredSnapshotRecord | null;
    outbox: StoredOutboxRecord[];
    users: StoredLocalUser[];
    securityPolicy: SecurityPolicy;
  } {
    this.assertOpen();
    const safeOwner = validateIdentifier(ownerId, 'ownerId');
    return {
      version: 1,
      exportedAtIso: new Date().toISOString(),
      ownerId: safeOwner,
      snapshot: this.loadWorkspaceSnapshot(safeOwner),
      outbox: this.listOutboxItems(safeOwner),
      users: this.listLocalUsersByOwner(safeOwner),
      securityPolicy: this.getSecurityPolicy(safeOwner),
    };
  }

  checkpoint(): void {
    this.assertOpen();
    if (this.dbPath !== ':memory:') {
      this.db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    }
  }

  close(): void {
    if (this.closed) return;
    try {
      this.checkpoint();
    } catch {
      // Ignore checkpoint error on close
    }
    this.db.close();
    this.closed = true;
  }
}
