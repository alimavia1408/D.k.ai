import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  buildCompactPromptContext,
  buildLocalChatMessages,
  buildReadOnlyShopAnalytics,
  type AiLanguage,
  type LocalAiTaskType,
} from './localAiAnalytics';
import { LocalAiEngineError, type LlamaEngineManager } from './llamaEngine';
import {
  decryptBackupPayload,
  encryptBackupPayload,
  hashPasswordArgon2id,
  verifyPasswordSecure,
} from './securityCore';
import type {
  DukaanSqliteStore,
  SecurityAuditSeverity,
  StoredLocalUser,
  StoredOutboxRecord,
  StoredSnapshotRecord,
} from './sqliteStore';

const MAX_BODY_BYTES = 24 * 1024 * 1024; // Supports encrypted .dkbak restores safely
const SESSION_SECRET = process.env.STAFF_SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const VALID_STAFF_ROLES = new Set(['employee', 'cashier', 'manager', 'inventory_clerk']);
const VALID_ALL_ROLES = new Set(['owner', 'manager', 'employee', 'cashier', 'inventory_clerk']);
const STAFF_PERM_KEYS = [
  'pos',
  'products',
  'inventory',
  'customers',
  'suppliers',
  'refunds',
  'expenses',
  'reports',
  'ai_assistant',
  'viewAllShifts',
] as const;

type StaffPermMap = Record<(typeof STAFF_PERM_KEYS)[number], boolean>;

const FULL_OWNER_PERMS: StaffPermMap = {
  pos: true,
  products: true,
  inventory: true,
  customers: true,
  suppliers: true,
  refunds: true,
  expenses: true,
  reports: true,
  ai_assistant: true,
  viewAllShifts: true,
};

interface SessionTokenPayload {
  kind: 'auth' | 'staff';
  sub: string;
  ownerId: string;
  employeeCode: string;
  name: string;
  username: string;
  email?: string;
  contactPhone?: string;
  assignedBranch?: string;
  shiftTiming?: string;
  profileCompleted: boolean;
  role: string;
  permissions: StaffPermMap;
  passwordVersion: number;
  iat: number;
  exp: number;
}

// Lightweight in-memory loopback IP rate limiter against automated brute-force scripts
const rateLimitBuckets = new Map<string, { count: number; resetAt: number }>();
function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  if (rateLimitBuckets.size > 500) {
    for (const [k, b] of rateLimitBuckets) {
      if (now > b.resetAt) rateLimitBuckets.delete(k);
    }
  }
  const bucket = rateLimitBuckets.get(key);
  if (!bucket || now > bucket.resetAt) {
    rateLimitBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (bucket.count >= maxRequests) return false;
  bucket.count += 1;
  return true;
}

function cleanText(val: unknown, maxLen: number): string {
  return typeof val === 'string' ? val.trim().slice(0, maxLen) : '';
}

function normalizeUsername(raw: unknown): string {
  return typeof raw === 'string'
    ? raw
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9._-]/g, '')
        .slice(0, 40)
    : '';
}

function isValidUsername(username: string): boolean {
  return /^[a-z0-9][a-z0-9._-]{2,39}$/.test(username);
}

function sanitizePermissions(input: unknown): StaffPermMap {
  const src = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
  return {
    pos: Boolean(src.pos),
    products: Boolean(src.products),
    inventory: Boolean(src.inventory),
    customers: Boolean(src.customers),
    suppliers: Boolean(src.suppliers),
    refunds: Boolean(src.refunds),
    expenses: Boolean(src.expenses),
    reports: Boolean(src.reports),
    ai_assistant: Boolean(src.ai_assistant),
    viewAllShifts: Boolean(src.viewAllShifts),
  };
}

function signSessionToken(payload: SessionTokenPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token: string): SessionTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  try {
    const expected = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest();
    const actual = Buffer.from(sig, 'base64url');
    if (expected.length !== actual.length) return null;
    if (!crypto.timingSafeEqual(expected, actual)) return null;
    const payload = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as SessionTokenPayload;
    if (!payload || typeof payload.exp !== 'number' || Date.now() > payload.exp) return null;
    if (typeof payload.sub !== 'string' || typeof payload.ownerId !== 'string') return null;
    return payload;
  } catch {
    return null;
  }
}

function publicUserFromRow(row: StoredLocalUser) {
  return {
    id: row.id,
    ownerId: row.ownerId,
    username: row.username,
    name: row.name,
    email: row.email || undefined,
    role: row.role,
    active: row.active,
    permissions: row.permissions,
    passwordVersion: row.passwordVersion,
    employeeCode: row.employeeCode || undefined,
    contactPhone: row.contactPhone || undefined,
    assignedBranch: row.assignedBranch || undefined,
    shiftTiming: row.shiftTiming || undefined,
    profileCompleted: row.profileCompleted,
    failedAttempts: row.failedAttempts,
    lockedUntilIso: row.lockedUntilIso || undefined,
    lastLoginAtIso: row.lastLoginAtIso || undefined,
  };
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const json = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': 'no-store, no-cache, must-revalidate, private',
    'Pragma': 'no-cache',
  });
  res.end(json);
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        if (!raw) return resolve({});
        const parsed = JSON.parse(raw);
        resolve(parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {});
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });
    req.on('error', reject);
  });
}

function authenticateRequest(
  req: IncomingMessage,
  store: DukaanSqliteStore
): { payload: SessionTokenPayload; user: StoredLocalUser } | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const bearer = header.slice(7).trim();
  if (!bearer) return null;
  const payload = verifySessionToken(bearer);
  if (!payload) return null;
  const user = store.getLocalUserById(payload.sub);
  if (!user || !user.active || user.passwordVersion !== payload.passwordVersion) {
    return null;
  }
  return { payload, user };
}

function isOwnerUser(user: StoredLocalUser): boolean {
  return user.role === 'owner' && user.id === user.ownerId;
}

function safeAudit(
  store: DukaanSqliteStore,
  entry: {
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
  }
): void {
  try {
    store.appendAuditLog(entry);
  } catch {
    // Audit write failures should never expose secrets or crash the caller
  }
}

export interface LocalApiRouterOptions {
  store: DukaanSqliteStore;
  isDesktop: boolean;
  appVersion?: string;
  aiEngine?: LlamaEngineManager;
  onBackupDirChanged?: (dir: string) => void;
}

/**
 * Handles all 100% offline local API routes for both Electron Desktop (`embeddedServer.ts`)
 * and local dev/preview (`server.ts`). Zero external network calls or cloud dependencies.
 */
export async function handleLocalApiRequest(
  req: IncomingMessage,
  res: ServerResponse,
  urlPath: string,
  options: LocalApiRouterOptions
): Promise<boolean> {
  if (!urlPath.startsWith('/api/')) return false;
  const { store, isDesktop, appVersion = '1.0.0', aiEngine } = options;
  const method = req.method || 'GET';
  const clientIp = String(req.socket?.remoteAddress || '127.0.0.1');

  if (urlPath === '/api/health' && method === 'GET') {
    const enc = store.getEncryptionInfo();
    const aiReady = aiEngine ? aiEngine.getStatus(false).ready : false;
    sendJson(res, 200, {
      ok: true,
      offlineOnly: true,
      desktop: isDesktop,
      kdf: 'argon2id',
      encryption: enc.algorithm,
      keySource: enc.keySource,
      aiConfigured: aiReady,
    });
    return true;
  }

  // --- Local Built-in Authentication (Argon2id + Lockouts + Session Expiration) ---
  if (urlPath === '/api/auth/status' && method === 'GET') {
    const primary = store.getPrimaryOwnerAccount();
    const policy = primary ? store.getSecurityPolicy(primary.ownerId) : null;
    sendJson(res, 200, {
      hasOwner: Boolean(primary),
      ownerUsername: primary?.username,
      ownerName: primary?.name,
      ownerId: primary?.ownerId,
      offlineOnly: true,
      kdf: 'argon2id',
      sessionIdleMinutes: policy?.sessionIdleMinutes ?? 30,
      sessionAbsoluteHours: policy?.sessionAbsoluteHours ?? 8,
    });
    return true;
  }

  if (urlPath === '/api/auth/register-owner' && method === 'POST') {
    if (!checkRateLimit(`reg:${clientIp}`, 15, 60_000)) {
      sendJson(res, 429, { error: 'Too many requests. Please wait a minute and try again.' });
      return true;
    }
    try {
      const body = await readJsonBody(req);
      const name = cleanText(body.name, 100);
      const username = normalizeUsername(body.username);
      const email = cleanText(body.email, 120).toLowerCase();
      const password = typeof body.password === 'string' ? body.password : '';
      const requestedOwnerId = cleanText(body.ownerId, 128).replace(/[^a-zA-Z0-9_-]/g, '');

      if (!name || name.length < 2) {
        sendJson(res, 400, { error: 'Enter your name or shop owner name.' });
        return true;
      }
      if (!isValidUsername(username)) {
        sendJson(res, 400, {
          error: 'Username must be 3–40 characters (letters, numbers, dot, underscore, hyphen).',
        });
        return true;
      }
      if (password.length < 6 || password.length > 128) {
        sendJson(res, 400, { error: 'Password must be between 6 and 128 characters.' });
        return true;
      }

      const existingPrimary = store.getPrimaryOwnerAccount();
      if (existingPrimary) {
        sendJson(res, 409, {
          error:
            'A shop owner account already exists on this computer. Sign in with your username and password.',
        });
        return true;
      }

      const existingByUsername = store.getLocalUserByUsername(username);
      if (existingByUsername) {
        sendJson(res, 409, {
          error: 'That username is already registered on this device. Please sign in instead.',
        });
        return true;
      }

      const ownerId = requestedOwnerId || `own_${crypto.randomBytes(8).toString('hex')}`;
      const passwordHash = await hashPasswordArgon2id(password);
      store.upsertLocalUser({
        id: ownerId,
        ownerId,
        username,
        name,
        email,
        role: 'owner',
        active: true,
        permissions: { ...FULL_OWNER_PERMS },
        passwordHash,
        passwordVersion: 1,
        employeeCode: 'OWNER',
        profileCompleted: true,
      });
      const created = store.getLocalUserById(ownerId);
      if (!created) {
        sendJson(res, 500, { error: 'Could not save owner account.' });
        return true;
      }
      store.recordLoginSuccess(created.id);
      const policy = store.getSecurityPolicy(created.ownerId);
      const ttlMs = policy.sessionAbsoluteHours * 60 * 60 * 1000;
      const now = Date.now();
      const token = signSessionToken({
        kind: 'auth',
        sub: created.id,
        ownerId: created.ownerId,
        employeeCode: 'OWNER',
        name: created.name,
        username: created.username,
        email: created.email || undefined,
        profileCompleted: true,
        role: 'owner',
        permissions: { ...FULL_OWNER_PERMS },
        passwordVersion: created.passwordVersion,
        iat: now,
        exp: now + ttlMs,
      });
      safeAudit(store, {
        ownerId: created.ownerId,
        actorId: created.id,
        actorName: created.name,
        actorUsername: created.username,
        actorRole: 'owner',
        action: 'owner_account_created',
        targetType: 'auth',
        targetId: created.id,
        severity: 'info',
        summary: `Shop owner account "${created.username}" created locally with Argon2id protection.`,
      });
      sendJson(res, 201, {
        token,
        expiresAtIso: new Date(now + ttlMs).toISOString(),
        sessionIdleMinutes: policy.sessionIdleMinutes,
        user: publicUserFromRow(created),
      });
    } catch {
      sendJson(res, 400, { error: 'Invalid registration payload.' });
    }
    return true;
  }

  if (urlPath === '/api/auth/login' && method === 'POST') {
    if (!checkRateLimit(`login:${clientIp}`, 30, 60_000)) {
      sendJson(res, 429, { error: 'Too many login attempts. Please wait a minute.' });
      return true;
    }
    try {
      const body = await readJsonBody(req);
      const username = normalizeUsername(body.username);
      const password = typeof body.password === 'string' ? body.password : '';
      if (!username || !password) {
        sendJson(res, 400, { error: 'Enter your username and password.' });
        return true;
      }
      const row = store.getLocalUserByUsername(username);
      if (!row) {
        const primary = store.getPrimaryOwnerAccount();
        if (primary) {
          safeAudit(store, {
            ownerId: primary.ownerId,
            actorId: 'unknown',
            actorName: username,
            actorUsername: username,
            actorRole: 'unknown',
            action: 'login_failed',
            targetType: 'auth',
            severity: 'warning',
            summary: `Failed sign-in attempt for unknown username "${username}".`,
          });
        }
        sendJson(res, 401, { error: 'Invalid username or password.' });
        return true;
      }

      const policy = store.getSecurityPolicy(row.ownerId);

      // Check active temporary brute-force lockout
      if (row.lockedUntilIso) {
        const lockUntilMs = Date.parse(row.lockedUntilIso);
        if (Number.isFinite(lockUntilMs) && lockUntilMs > Date.now()) {
          const secsLeft = Math.max(1, Math.ceil((lockUntilMs - Date.now()) / 1000));
          const minsLeft = Math.ceil(secsLeft / 60);
          safeAudit(store, {
            ownerId: row.ownerId,
            actorId: row.id,
            actorName: row.name,
            actorUsername: row.username,
            actorRole: row.role,
            action: 'login_blocked_lockout',
            targetType: 'auth',
            targetId: row.id,
            severity: 'warning',
            summary: `Blocked login for temporarily locked account "${row.username}" (${minsLeft} min remaining).`,
          });
          sendJson(res, 423, {
            error: `Account temporarily locked due to failed login attempts. Try again in ${minsLeft} minute(s)${
              row.role === 'owner' ? '.' : ' or ask the shop owner to unlock it.'
            }`,
            lockedUntilIso: row.lockedUntilIso,
          });
          return true;
        }
      }

      if (!row.active) {
        safeAudit(store, {
          ownerId: row.ownerId,
          actorId: row.id,
          actorName: row.name,
          actorUsername: row.username,
          actorRole: row.role,
          action: 'login_failed_inactive',
          targetType: 'auth',
          targetId: row.id,
          severity: 'warning',
          summary: `Blocked login for deactivated account "${row.username}".`,
        });
        sendJson(res, 403, { error: 'This account is deactivated. Contact the shop owner.' });
        return true;
      }

      const verified = await verifyPasswordSecure(password, row.passwordHash);
      if (!verified.valid) {
        const failure = store.recordLoginFailure(
          row.id,
          policy.maxFailedAttempts,
          policy.lockoutMinutes
        );
        safeAudit(store, {
          ownerId: row.ownerId,
          actorId: row.id,
          actorName: row.name,
          actorUsername: row.username,
          actorRole: row.role,
          action: failure.isLocked ? 'account_locked_bruteforce' : 'login_failed',
          targetType: 'auth',
          targetId: row.id,
          severity: failure.isLocked ? 'critical' : 'warning',
          summary: failure.isLocked
            ? `Account "${row.username}" locked after ${failure.failedAttempts} failed login attempts.`
            : `Failed login attempt (${failure.failedAttempts}/${policy.maxFailedAttempts}) for "${row.username}".`,
        });
        if (failure.isLocked) {
          sendJson(res, 423, {
            error: `Too many failed attempts. Account "${row.username}" is locked for ${policy.lockoutMinutes} minute(s).`,
            lockedUntilIso: failure.lockedUntilIso,
          });
        } else {
          const remaining = Math.max(0, policy.maxFailedAttempts - failure.failedAttempts);
          sendJson(res, 401, {
            error: `Invalid username or password. ${remaining} attempt(s) remaining before temporary lockout.`,
          });
        }
        return true;
      }

      // Seamless transparent upgrade from legacy scrypt$ to Argon2id
      if (verified.needsRehash) {
        const upgraded = await hashPasswordArgon2id(password);
        store.updateUserPasswordHash(row.id, upgraded, false);
      }

      store.recordLoginSuccess(row.id);
      const refreshed = store.getLocalUserById(row.id) ?? row;
      const ttlMs = policy.sessionAbsoluteHours * 60 * 60 * 1000;
      const now = Date.now();
      const perms =
        refreshed.role === 'owner'
          ? { ...FULL_OWNER_PERMS }
          : sanitizePermissions(refreshed.permissions);
      const token = signSessionToken({
        kind: 'auth',
        sub: refreshed.id,
        ownerId: refreshed.ownerId,
        employeeCode: refreshed.employeeCode || (refreshed.role === 'owner' ? 'OWNER' : 'EMP-0000'),
        name: refreshed.name,
        username: refreshed.username,
        email: refreshed.email || undefined,
        contactPhone: refreshed.contactPhone || undefined,
        assignedBranch: refreshed.assignedBranch || undefined,
        shiftTiming: refreshed.shiftTiming || undefined,
        profileCompleted: refreshed.profileCompleted,
        role: refreshed.role,
        permissions: perms,
        passwordVersion: refreshed.passwordVersion,
        iat: now,
        exp: now + ttlMs,
      });

      safeAudit(store, {
        ownerId: refreshed.ownerId,
        actorId: refreshed.id,
        actorName: refreshed.name,
        actorUsername: refreshed.username,
        actorRole: refreshed.role,
        action: 'login_success',
        targetType: 'auth',
        targetId: refreshed.id,
        severity: 'info',
        summary: `${refreshed.role === 'owner' ? 'Owner' : 'User'} "${refreshed.username}" signed in locally.`,
      });

      sendJson(res, 200, {
        token,
        expiresAtIso: new Date(now + ttlMs).toISOString(),
        sessionIdleMinutes: policy.sessionIdleMinutes,
        user: publicUserFromRow(refreshed),
      });
    } catch {
      sendJson(res, 400, { error: 'Invalid login payload.' });
    }
    return true;
  }

  if (urlPath === '/api/auth/verify-session' && method === 'GET') {
    const auth = authenticateRequest(req, store);
    if (!auth) {
      sendJson(res, 401, { error: 'Session expired or invalid. Please sign in again.' });
      return true;
    }
    const policy = store.getSecurityPolicy(auth.user.ownerId);
    sendJson(res, 200, {
      ok: true,
      expiresAtIso: new Date(auth.payload.exp).toISOString(),
      sessionIdleMinutes: policy.sessionIdleMinutes,
      user: publicUserFromRow(auth.user),
    });
    return true;
  }

  if (urlPath === '/api/auth/logout' && method === 'POST') {
    const auth = authenticateRequest(req, store);
    if (auth) {
      safeAudit(store, {
        ownerId: auth.user.ownerId,
        actorId: auth.user.id,
        actorName: auth.user.name,
        actorUsername: auth.user.username,
        actorRole: auth.user.role,
        action: 'logout',
        targetType: 'auth',
        targetId: auth.user.id,
        severity: 'info',
        summary: `User "${auth.user.username}" signed out.`,
      });
    }
    sendJson(res, 200, { ok: true });
    return true;
  }

  if (urlPath === '/api/auth/change-password' && method === 'POST') {
    const auth = authenticateRequest(req, store);
    if (!auth) {
      sendJson(res, 401, { error: 'Sign in required to change your password.' });
      return true;
    }
    try {
      const body = await readJsonBody(req);
      const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
      const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
      if (!currentPassword) {
        sendJson(res, 400, { error: 'Enter your current password.' });
        return true;
      }
      if (newPassword.length < 6 || newPassword.length > 128) {
        sendJson(res, 400, { error: 'New password must be between 6 and 128 characters.' });
        return true;
      }
      if (newPassword === currentPassword) {
        sendJson(res, 400, { error: 'New password must be different from your current password.' });
        return true;
      }
      const verified = await verifyPasswordSecure(currentPassword, auth.user.passwordHash);
      if (!verified.valid) {
        safeAudit(store, {
          ownerId: auth.user.ownerId,
          actorId: auth.user.id,
          actorName: auth.user.name,
          actorUsername: auth.user.username,
          actorRole: auth.user.role,
          action: 'password_change_failed',
          targetType: 'auth',
          targetId: auth.user.id,
          severity: 'warning',
          summary: `Failed password change attempt for "${auth.user.username}" (wrong current password).`,
        });
        sendJson(res, 401, { error: 'Current password is incorrect.' });
        return true;
      }

      const newHash = await hashPasswordArgon2id(newPassword);
      store.updateUserPasswordHash(auth.user.id, newHash, true);
      const updated = store.getLocalUserById(auth.user.id)!;
      const policy = store.getSecurityPolicy(updated.ownerId);
      const ttlMs = policy.sessionAbsoluteHours * 60 * 60 * 1000;
      const now = Date.now();
      const token = signSessionToken({
        kind: 'auth',
        sub: updated.id,
        ownerId: updated.ownerId,
        employeeCode: updated.employeeCode || (updated.role === 'owner' ? 'OWNER' : 'EMP-0000'),
        name: updated.name,
        username: updated.username,
        email: updated.email || undefined,
        contactPhone: updated.contactPhone || undefined,
        assignedBranch: updated.assignedBranch || undefined,
        shiftTiming: updated.shiftTiming || undefined,
        profileCompleted: updated.profileCompleted,
        role: updated.role,
        permissions:
          updated.role === 'owner'
            ? { ...FULL_OWNER_PERMS }
            : sanitizePermissions(updated.permissions),
        passwordVersion: updated.passwordVersion,
        iat: now,
        exp: now + ttlMs,
      });

      safeAudit(store, {
        ownerId: updated.ownerId,
        actorId: updated.id,
        actorName: updated.name,
        actorUsername: updated.username,
        actorRole: updated.role,
        action: 'password_changed',
        targetType: 'auth',
        targetId: updated.id,
        severity: 'info',
        summary: `Password changed securely (Argon2id) for "${updated.username}". Old sessions invalidated.`,
      });

      sendJson(res, 200, {
        ok: true,
        token,
        expiresAtIso: new Date(now + ttlMs).toISOString(),
        user: publicUserFromRow(updated),
      });
    } catch {
      sendJson(res, 400, { error: 'Could not update password.' });
    }
    return true;
  }

  // --- Owner-Only Account Management ---
  if (urlPath === '/api/auth/users' && method === 'GET') {
    const auth = authenticateRequest(req, store);
    if (!auth) {
      sendJson(res, 401, { error: 'Sign in required.' });
      return true;
    }
    if (!isOwnerUser(auth.user)) {
      sendJson(res, 403, { error: 'Only the shop owner can view all accounts.' });
      return true;
    }
    const users = store.listLocalUsersByOwner(auth.user.ownerId).map(publicUserFromRow);
    sendJson(res, 200, { users });
    return true;
  }

  if (urlPath === '/api/auth/users' && method === 'POST') {
    const auth = authenticateRequest(req, store);
    if (!auth) {
      sendJson(res, 401, { error: 'Sign in required.' });
      return true;
    }
    if (!isOwnerUser(auth.user)) {
      safeAudit(store, {
        ownerId: auth.user.ownerId,
        actorId: auth.user.id,
        actorName: auth.user.name,
        actorUsername: auth.user.username,
        actorRole: auth.user.role,
        action: 'unauthorized_account_edit_blocked',
        targetType: 'staff',
        severity: 'critical',
        summary: `Blocked non-owner "${auth.user.username}" from modifying user accounts.`,
      });
      sendJson(res, 403, { error: 'Only the shop owner can create or manage accounts.' });
      return true;
    }
    try {
      const body = await readJsonBody(req);
      const ownerId = cleanText(body.ownerId, 128).replace(/[^a-zA-Z0-9_-]/g, '') || auth.user.ownerId;
      if (ownerId !== auth.user.ownerId) {
        sendJson(res, 403, { error: 'Cannot manage accounts for another shop.' });
        return true;
      }
      const id =
        cleanText(body.id, 128).replace(/[^a-zA-Z0-9_-]/g, '') ||
        `usr_${crypto.randomBytes(8).toString('hex')}`;
      const username = normalizeUsername(body.username);
      const name = cleanText(body.name, 100);
      const email = cleanText(body.email, 120).toLowerCase();
      const role = cleanText(body.role, 30);
      if (!VALID_ALL_ROLES.has(role)) {
        sendJson(res, 400, { error: 'Invalid account role.' });
        return true;
      }
      if (role === 'owner' && id !== auth.user.ownerId) {
        sendJson(res, 403, { error: 'Cannot assign Owner role to another user.' });
        return true;
      }
      if (!isValidUsername(username)) {
        sendJson(res, 400, { error: 'Invalid username format.' });
        return true;
      }

      const existingByUsername = store.getLocalUserByUsername(username, ownerId);
      if (existingByUsername && existingByUsername.id !== id) {
        sendJson(res, 409, { error: `Username "${username}" is already taken.` });
        return true;
      }

      const existingRow = store.getLocalUserById(id);
      if (existingRow && existingRow.ownerId !== auth.user.ownerId) {
        sendJson(res, 403, { error: 'Cannot modify accounts from another shop.' });
        return true;
      }

      let passwordHash = '';
      let bumpedVersion = existingRow ? existingRow.passwordVersion : 1;
      let passwordWasChanged = false;
      if (typeof body.password === 'string' && body.password.length > 0) {
        if (body.password.length < 6 || body.password.length > 128) {
          sendJson(res, 400, { error: 'Password must be between 6 and 128 characters.' });
          return true;
        }
        passwordHash = await hashPasswordArgon2id(body.password);
        if (existingRow) {
          bumpedVersion = existingRow.passwordVersion + 1;
          passwordWasChanged = true;
        }
      } else if (
        typeof body.passwordHash === 'string' &&
        (body.passwordHash.startsWith('$argon2id$') || body.passwordHash.startsWith('scrypt$'))
      ) {
        passwordHash = body.passwordHash;
        if (Number.isInteger(body.passwordVersion)) {
          bumpedVersion = Number(body.passwordVersion);
        }
      } else if (existingRow) {
        passwordHash = existingRow.passwordHash;
      } else {
        sendJson(res, 400, { error: 'A password is required for new accounts.' });
        return true;
      }

      const nextActive = body.active !== false;
      const nextPerms =
        role === 'owner' ? { ...FULL_OWNER_PERMS } : sanitizePermissions(body.permissions);

      store.upsertLocalUser({
        id,
        ownerId,
        username,
        name: name || username,
        email,
        role: role as StoredLocalUser['role'],
        active: nextActive,
        permissions: nextPerms,
        passwordHash,
        passwordVersion: bumpedVersion,
        employeeCode: cleanText(body.employeeCode, 24),
        contactPhone: cleanText(body.contactPhone, 30),
        assignedBranch: cleanText(body.assignedBranch, 100),
        shiftTiming: cleanText(body.shiftTiming, 60),
        profileCompleted: body.profileCompleted !== false,
      });

      const saved = store.getLocalUserById(id);
      if (!existingRow) {
        safeAudit(store, {
          ownerId,
          actorId: auth.user.id,
          actorName: auth.user.name,
          actorUsername: auth.user.username,
          actorRole: 'owner',
          action: 'account_created',
          targetType: 'staff',
          targetId: id,
          severity: 'info',
          summary: `Created ${role} account "${username}" (${name || username}).`,
        });
      } else {
        if (existingRow.active !== nextActive) {
          safeAudit(store, {
            ownerId,
            actorId: auth.user.id,
            actorName: auth.user.name,
            actorUsername: auth.user.username,
            actorRole: 'owner',
            action: nextActive ? 'account_activated' : 'account_deactivated',
            targetType: 'staff',
            targetId: id,
            severity: nextActive ? 'info' : 'warning',
            summary: `${nextActive ? 'Activated' : 'Deactivated'} account "${username}".`,
          });
        }
        if (
          existingRow.role !== role ||
          JSON.stringify(existingRow.permissions) !== JSON.stringify(nextPerms)
        ) {
          safeAudit(store, {
            ownerId,
            actorId: auth.user.id,
            actorName: auth.user.name,
            actorUsername: auth.user.username,
            actorRole: 'owner',
            action: 'permissions_changed',
            targetType: 'staff',
            targetId: id,
            severity: 'warning',
            summary: `Updated role/permissions for "${username}" (role: ${role}).`,
          });
        }
        if (passwordWasChanged) {
          safeAudit(store, {
            ownerId,
            actorId: auth.user.id,
            actorName: auth.user.name,
            actorUsername: auth.user.username,
            actorRole: 'owner',
            action: 'password_reset',
            targetType: 'staff',
            targetId: id,
            severity: 'warning',
            summary: `Owner reset password for "${username}".`,
          });
        }
      }

      sendJson(res, 200, { ok: true, user: saved ? publicUserFromRow(saved) : null });
    } catch {
      sendJson(res, 400, { error: 'Could not save user account.' });
    }
    return true;
  }

  if (urlPath === '/api/auth/users/delete' && method === 'POST') {
    const auth = authenticateRequest(req, store);
    if (!auth) {
      sendJson(res, 401, { error: 'Sign in required.' });
      return true;
    }
    if (!isOwnerUser(auth.user)) {
      sendJson(res, 403, { error: 'Only the shop owner can remove accounts.' });
      return true;
    }
    try {
      const body = await readJsonBody(req);
      const targetId = cleanText(body.id, 128);
      const target = targetId ? store.getLocalUserById(targetId) : null;
      if (!target || target.ownerId !== auth.user.ownerId) {
        sendJson(res, 404, { error: 'Account not found.' });
        return true;
      }
      if (target.role === 'owner') {
        sendJson(res, 400, { error: 'Cannot delete the owner account from here.' });
        return true;
      }
      const deleted = store.deleteLocalUser(target.id, auth.user.ownerId);
      if (deleted) {
        safeAudit(store, {
          ownerId: auth.user.ownerId,
          actorId: auth.user.id,
          actorName: auth.user.name,
          actorUsername: auth.user.username,
          actorRole: 'owner',
          action: 'account_removed',
          targetType: 'staff',
          targetId: target.id,
          severity: 'warning',
          summary: `Removed ${target.role} account "${target.username}".`,
        });
      }
      sendJson(res, 200, { ok: deleted });
    } catch {
      sendJson(res, 400, { error: 'Could not remove account.' });
    }
    return true;
  }

  if (urlPath === '/api/auth/users/unlock' && method === 'POST') {
    const auth = authenticateRequest(req, store);
    if (!auth) {
      sendJson(res, 401, { error: 'Sign in required.' });
      return true;
    }
    if (!isOwnerUser(auth.user)) {
      sendJson(res, 403, { error: 'Only the shop owner can unlock accounts.' });
      return true;
    }
    try {
      const body = await readJsonBody(req);
      const targetId = cleanText(body.id, 128);
      const target = targetId ? store.getLocalUserById(targetId) : null;
      if (!target || target.ownerId !== auth.user.ownerId) {
        sendJson(res, 404, { error: 'Account not found.' });
        return true;
      }
      store.unlockLocalUser(target.id, auth.user.ownerId);
      safeAudit(store, {
        ownerId: auth.user.ownerId,
        actorId: auth.user.id,
        actorName: auth.user.name,
        actorUsername: auth.user.username,
        actorRole: 'owner',
        action: 'account_unlocked',
        targetType: 'auth',
        targetId: target.id,
        severity: 'info',
        summary: `Owner cleared login lockout for "${target.username}".`,
      });
      sendJson(res, 200, { ok: true });
    } catch {
      sendJson(res, 400, { error: 'Could not unlock account.' });
    }
    return true;
  }

  if (urlPath === '/api/auth/delete-owner' && method === 'POST') {
    const auth = authenticateRequest(req, store);
    if (!auth) {
      sendJson(res, 401, { error: 'Sign in required.' });
      return true;
    }
    if (!isOwnerUser(auth.user)) {
      sendJson(res, 403, { error: 'Only the shop owner can delete this workspace.' });
      return true;
    }
    try {
      const body = await readJsonBody(req);
      const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
      const verified = await verifyPasswordSecure(currentPassword, auth.user.passwordHash);
      if (!verified.valid) {
        sendJson(res, 401, { error: 'Current owner password is incorrect.' });
        return true;
      }
      const removed = store.deleteOwnerWorkspaceUsers(auth.user.ownerId);
      sendJson(res, 200, { ok: true, removed });
    } catch {
      sendJson(res, 400, { error: 'Could not delete local accounts.' });
    }
    return true;
  }

  // --- Encrypted Workspace Snapshot & Outbox (Backend RBAC enforced) ---
  if (urlPath === '/api/workspace/snapshot' && method === 'GET') {
    const auth = authenticateRequest(req, store);
    if (!auth) {
      sendJson(res, 401, { error: 'Sign in required.' });
      return true;
    }
    const snap = store.loadWorkspaceSnapshot(auth.user.ownerId);
    // Strip staff password hashes from non-owner responses!
    if (snap && !isOwnerUser(auth.user) && Array.isArray(snap.staff)) {
      const safeStaff = (snap.staff as Record<string, unknown>[]).map((s) => ({
        ...s,
        passwordHash: '',
      }));
      sendJson(res, 200, { snapshot: { ...snap, staff: safeStaff } });
      return true;
    }
    sendJson(res, 200, { snapshot: snap });
    return true;
  }

  if (urlPath === '/api/workspace/snapshot' && method === 'POST') {
    const auth = authenticateRequest(req, store);
    if (!auth) {
      sendJson(res, 401, { error: 'Sign in required.' });
      return true;
    }
    try {
      const body = await readJsonBody(req);
      const incoming = body.snapshot as StoredSnapshotRecord | undefined;
      if (!incoming || typeof incoming !== 'object') {
        sendJson(res, 400, { error: 'Invalid snapshot payload.' });
        return true;
      }
      const ownerId = auth.user.ownerId;
      const existing = store.loadWorkspaceSnapshot(ownerId);
      // RBAC: non-owners CANNOT modify shop owner profile settings or staff accounts/permissions
      const merged: StoredSnapshotRecord = {
        ...incoming,
        workspaceId: ownerId,
        savedAtIso: new Date().toISOString(),
      };
      if (!isOwnerUser(auth.user) && existing) {
        merged.profile = existing.profile;
        merged.staff = existing.staff;
        if (!auth.user.permissions.expenses) {
          const prevTx = Array.isArray(existing.transactions) ? existing.transactions : [];
          const nextTx = Array.isArray(incoming.transactions) ? incoming.transactions : [];
          const isExpenseTx = (t: unknown) =>
            Boolean(t && typeof t === 'object' && String((t as Record<string, unknown>).type || '').toLowerCase() === 'expense');
          const preservedExpenses = prevTx.filter(isExpenseTx);
          const incomingNonExpenses = nextTx.filter((t) => !isExpenseTx(t));
          const allowedNonExpenses = auth.user.permissions.pos
            ? incomingNonExpenses
            : prevTx.filter((t) => !isExpenseTx(t));
          merged.transactions = [...preservedExpenses, ...allowedNonExpenses];
        }
        if (!auth.user.permissions.products && !auth.user.permissions.pos && !auth.user.permissions.inventory) {
          merged.products = existing.products;
        }
        if (!auth.user.permissions.suppliers) {
          merged.suppliers = existing.suppliers;
        }
      }
      store.saveWorkspaceSnapshot(merged);
      sendJson(res, 200, { ok: true, savedAtIso: merged.savedAtIso });
    } catch {
      sendJson(res, 400, { error: 'Could not save encrypted workspace snapshot.' });
    }
    return true;
  }

  if (urlPath === '/api/workspace/outbox' && method === 'GET') {
    const auth = authenticateRequest(req, store);
    if (!auth) {
      sendJson(res, 401, { error: 'Sign in required.' });
      return true;
    }
    sendJson(res, 200, { items: store.listOutboxItems(auth.user.ownerId) });
    return true;
  }

  if (urlPath === '/api/workspace/outbox' && method === 'POST') {
    const auth = authenticateRequest(req, store);
    if (!auth) {
      sendJson(res, 401, { error: 'Sign in required.' });
      return true;
    }
    try {
      const body = await readJsonBody(req);
      const item = body.item as StoredOutboxRecord | undefined;
      if (!item || typeof item !== 'object') {
        sendJson(res, 400, { error: 'Invalid transaction log record.' });
        return true;
      }
      store.upsertOutboxItem({ ...item, workspaceId: auth.user.ownerId });
      sendJson(res, 200, { ok: true });
    } catch {
      sendJson(res, 400, { error: 'Could not save local transaction record.' });
    }
    return true;
  }

  // --- Owner-Only Security Monitoring Dashboard ---
  if (urlPath === '/api/security/overview' && method === 'GET') {
    const auth = authenticateRequest(req, store);
    if (!auth) {
      sendJson(res, 401, { error: 'Sign in required.' });
      return true;
    }
    if (!isOwnerUser(auth.user)) {
      sendJson(res, 403, { error: 'Only the shop owner can access the Security Dashboard.' });
      return true;
    }
    const ownerId = auth.user.ownerId;
    const policy = store.getSecurityPolicy(ownerId);
    const integrity = store.runIntegrityCheck(ownerId);
    const users = store.listLocalUsersByOwner(ownerId).map(publicUserFromRow);
    const recentLogs = store.listAuditLogs(ownerId, 250);
    const dayAgoMs = Date.now() - 24 * 60 * 60 * 1000;
    const failedLogins24h = recentLogs.filter(
      (l) =>
        (l.action === 'login_failed' || l.action === 'account_locked_bruteforce') &&
        Date.parse(l.createdAtIso) >= dayAgoMs
    ).length;
    const successfulLogins24h = recentLogs.filter(
      (l) => l.action === 'login_success' && Date.parse(l.createdAtIso) >= dayAgoMs
    ).length;
    const lockedAccounts = users.filter(
      (u) => u.lockedUntilIso && Date.parse(u.lockedUntilIso) > Date.now()
    ).length;
    const stats = store.getStats(ownerId);

    sendJson(res, 200, {
      policy,
      integrity,
      stats,
      metrics: {
        totalAccounts: users.length,
        activeAccounts: users.filter((u) => u.active).length,
        lockedAccounts,
        failedLogins24h,
        successfulLogins24h,
        criticalAlertsCount: recentLogs.filter((l) => l.severity === 'critical').length,
      },
      users,
    });
    return true;
  }

  if (urlPath === '/api/security/audit-logs' && method === 'GET') {
    const auth = authenticateRequest(req, store);
    if (!auth) {
      sendJson(res, 401, { error: 'Sign in required.' });
      return true;
    }
    if (!isOwnerUser(auth.user)) {
      sendJson(res, 403, { error: 'Only the shop owner can inspect security audit logs.' });
      return true;
    }
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const limit = Math.max(10, Math.min(500, Number(url.searchParams.get('limit')) || 200));
    const logs = store.listAuditLogs(auth.user.ownerId, limit);
    const chain = store.verifyAuditLogIntegrity(auth.user.ownerId);
    sendJson(res, 200, { logs, chain });
    return true;
  }

  if (urlPath === '/api/security/audit-logs' && method === 'POST') {
    const auth = authenticateRequest(req, store);
    if (!auth) {
      sendJson(res, 401, { error: 'Sign in required.' });
      return true;
    }
    try {
      const body = await readJsonBody(req);
      const action = cleanText(body.action, 64);
      const targetType = cleanText(body.targetType, 40) || 'operation';
      const targetId = cleanText(body.targetId, 128);
      const summary = cleanText(body.summary, 350);
      const rawSeverity = cleanText(body.severity, 16);
      const severity: SecurityAuditSeverity =
        rawSeverity === 'warning' || rawSeverity === 'critical' ? rawSeverity : 'info';
      if (!action || !summary) {
        sendJson(res, 400, { error: 'Action and summary are required.' });
        return true;
      }
      const entry = store.appendAuditLog({
        ownerId: auth.user.ownerId,
        actorId: auth.user.id,
        actorName: auth.user.name,
        actorUsername: auth.user.username,
        actorRole: auth.user.role,
        action,
        targetType,
        targetId,
        severity,
        summary,
      });
      sendJson(res, 201, { ok: true, id: entry.id });
    } catch {
      sendJson(res, 400, { error: 'Could not record audit log.' });
    }
    return true;
  }

  if (urlPath === '/api/security/policy' && method === 'POST') {
    const auth = authenticateRequest(req, store);
    if (!auth) {
      sendJson(res, 401, { error: 'Sign in required.' });
      return true;
    }
    if (!isOwnerUser(auth.user)) {
      sendJson(res, 403, { error: 'Only the shop owner can update security settings.' });
      return true;
    }
    try {
      const body = await readJsonBody(req);
      const updated = store.setSecurityPolicy(auth.user.ownerId, {
        maxFailedAttempts: body.maxFailedAttempts as number | undefined,
        lockoutMinutes: body.lockoutMinutes as number | undefined,
        sessionIdleMinutes: body.sessionIdleMinutes as number | undefined,
        sessionAbsoluteHours: body.sessionAbsoluteHours as number | undefined,
        autoBackupEnabled: body.autoBackupEnabled as boolean | undefined,
        autoBackupIntervalHours: body.autoBackupIntervalHours as number | undefined,
        backupRetentionCount: body.backupRetentionCount as number | undefined,
      });
      safeAudit(store, {
        ownerId: auth.user.ownerId,
        actorId: auth.user.id,
        actorName: auth.user.name,
        actorUsername: auth.user.username,
        actorRole: 'owner',
        action: 'security_policy_updated',
        targetType: 'security',
        severity: 'warning',
        summary: `Updated security policy (max attempts: ${updated.maxFailedAttempts}, lockout: ${updated.lockoutMinutes}m, idle timeout: ${updated.sessionIdleMinutes}m).`,
      });
      sendJson(res, 200, { ok: true, policy: updated });
    } catch {
      sendJson(res, 400, { error: 'Could not save security policy.' });
    }
    return true;
  }

  if (urlPath === '/api/security/integrity-check' && method === 'POST') {
    const auth = authenticateRequest(req, store);
    if (!auth) {
      sendJson(res, 401, { error: 'Sign in required.' });
      return true;
    }
    if (!isOwnerUser(auth.user)) {
      sendJson(res, 403, { error: 'Only the shop owner can run database integrity checks.' });
      return true;
    }
    const result = store.runIntegrityCheck(auth.user.ownerId);
    safeAudit(store, {
      ownerId: auth.user.ownerId,
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorUsername: auth.user.username,
      actorRole: 'owner',
      action: result.ok ? 'integrity_check_passed' : 'integrity_check_failed',
      targetType: 'database',
      severity: result.ok ? 'info' : 'critical',
      summary: result.ok
        ? `Database & audit chain integrity verified (${result.auditCheckedCount} log entries).`
        : `Database integrity check flagged an issue (SQLite: ${result.sqliteIntegrity}, audit chain valid: ${result.auditChainValid}).`,
    });
    sendJson(res, 200, { integrity: result });
    return true;
  }

  // --- Encrypted Local Backup & Restore (Owner-Only, Argon2id + AES-256-GCM) ---
  if (urlPath === '/api/backup/export-encrypted' && method === 'POST') {
    const auth = authenticateRequest(req, store);
    if (!auth) {
      sendJson(res, 401, { error: 'Sign in required.' });
      return true;
    }
    if (!isOwnerUser(auth.user)) {
      sendJson(res, 403, { error: 'Only the shop owner can export encrypted backups.' });
      return true;
    }
    try {
      const body = await readJsonBody(req);
      const passphrase = typeof body.passphrase === 'string' ? body.passphrase : '';
      if (passphrase.length < 8 || passphrase.length > 128) {
        sendJson(res, 400, { error: 'Backup passphrase must be between 8 and 128 characters.' });
        return true;
      }
      const bundle = store.exportOwnerBundle(auth.user.ownerId);
      const shopName =
        ((bundle.snapshot?.profile as Record<string, unknown> | undefined)?.shopName as string) ||
        'DukaanAI Shop';
      const envelope = await encryptBackupPayload({
        plaintextJson: JSON.stringify(bundle),
        passphrase,
        appVersion,
        shopName,
      });
      safeAudit(store, {
        ownerId: auth.user.ownerId,
        actorId: auth.user.id,
        actorName: auth.user.name,
        actorUsername: auth.user.username,
        actorRole: 'owner',
        action: 'backup_exported',
        targetType: 'backup',
        severity: 'info',
        summary: `Exported encrypted local backup (${envelope.checksumSha256.slice(0, 12)}...).`,
      });
      sendJson(res, 200, {
        ok: true,
        filename: `dukaanai-backup-${new Date().toISOString().slice(0, 10)}.dkbak`,
        backupJson: JSON.stringify(envelope, null, 2),
        checksumSha256: envelope.checksumSha256,
      });
    } catch (err) {
      sendJson(res, 400, {
        error: err instanceof Error ? err.message : 'Could not create encrypted backup.',
      });
    }
    return true;
  }

  if (urlPath === '/api/backup/restore-encrypted' && method === 'POST') {
    const auth = authenticateRequest(req, store);
    if (!auth) {
      sendJson(res, 401, { error: 'Sign in required.' });
      return true;
    }
    if (!isOwnerUser(auth.user)) {
      sendJson(res, 403, { error: 'Only the shop owner can restore backups.' });
      return true;
    }
    try {
      const body = await readJsonBody(req);
      const rawJson = typeof body.backupJson === 'string' ? body.backupJson : '';
      const passphrase = typeof body.passphrase === 'string' ? body.passphrase : '';
      if (!rawJson || !passphrase) {
        sendJson(res, 400, { error: 'Provide both the encrypted backup file and passphrase.' });
        return true;
      }
      const { plaintextJson, metadata } = await decryptBackupPayload(rawJson, passphrase);
      const bundle = JSON.parse(plaintextJson) as ReturnType<DukaanSqliteStore['exportOwnerBundle']>;
      if (!bundle || bundle.version !== 1 || !bundle.ownerId) {
        sendJson(res, 400, { error: 'Backup payload structure is invalid.' });
        return true;
      }
      const targetOwnerId = auth.user.ownerId;
      // Save safety pre-restore snapshot in meta so accidental restore can never lose current data
      const currentSnap = store.loadWorkspaceSnapshot(targetOwnerId);
      if (currentSnap) {
        store.setMeta(`pre_restore_snapshot_${targetOwnerId}`, currentSnap);
      }

      let productsCount = 0;
      let salesCount = 0;
      let invoicesCount = 0;
      if (bundle.snapshot) {
        const restoredSnap: StoredSnapshotRecord = {
          ...bundle.snapshot,
          workspaceId: targetOwnerId,
          savedAtIso: new Date().toISOString(),
        };
        store.saveWorkspaceSnapshot(restoredSnap);
        productsCount = Array.isArray(restoredSnap.products) ? restoredSnap.products.length : 0;
        salesCount = Array.isArray(restoredSnap.posSales) ? restoredSnap.posSales.length : 0;
        invoicesCount = Array.isArray(restoredSnap.invoices) ? restoredSnap.invoices.length : 0;
      }
      if (Array.isArray(bundle.outbox)) {
        for (const item of bundle.outbox) {
          if (item && typeof item === 'object' && item.id) {
            store.upsertOutboxItem({ ...item, workspaceId: targetOwnerId });
          }
        }
      }
      if (Array.isArray(bundle.users)) {
        for (const u of bundle.users) {
          if (u && u.role !== 'owner' && u.username && u.passwordHash) {
            store.upsertLocalUser({
              ...u,
              ownerId: targetOwnerId,
            });
          }
        }
      }
      safeAudit(store, {
        ownerId: targetOwnerId,
        actorId: auth.user.id,
        actorName: auth.user.name,
        actorUsername: auth.user.username,
        actorRole: 'owner',
        action: 'backup_restored',
        targetType: 'backup',
        severity: 'warning',
        summary: `Restored verified encrypted backup (${productsCount} products, ${salesCount} sales, ${invoicesCount} invoices).`,
        details: { checksumSha256: metadata.checksumSha256, backupCreatedAt: metadata.createdAtIso },
      });
      sendJson(res, 200, {
        ok: true,
        productsCount,
        salesCount,
        invoicesCount,
        snapshot: store.loadWorkspaceSnapshot(targetOwnerId),
      });
    } catch (err) {
      sendJson(res, 400, {
        error: err instanceof Error ? err.message : 'Backup decryption or integrity check failed.',
      });
    }
    return true;
  }

  // --- Backward-Compatible Staff Auth Routes (Argon2id + Owner RBAC) ---
  if (urlPath === '/api/staff/hash-password' && method === 'POST') {
    if (!checkRateLimit(`staffhash:${clientIp}`, 20, 60_000)) {
      sendJson(res, 429, { error: 'Too many password requests. Please wait a minute.' });
      return true;
    }
    const auth = authenticateRequest(req, store);
    try {
      const body = await readJsonBody(req);
      const isDemo = body.demoMode === true;
      if (!isDemo && (!auth || !isOwnerUser(auth.user))) {
        sendJson(res, 401, { error: 'Shop owner sign-in is required to set staff passwords.' });
        return true;
      }
      const password = typeof body.password === 'string' ? body.password : '';
      if (password.length < 6 || password.length > 128) {
        sendJson(res, 400, { error: 'Staff password must be between 6 and 128 characters.' });
        return true;
      }
      sendJson(res, 200, { passwordHash: await hashPasswordArgon2id(password) });
    } catch {
      sendJson(res, 400, { error: 'Invalid request payload.' });
    }
    return true;
  }

  if (urlPath === '/api/staff/verify-login' && method === 'POST') {
    if (!checkRateLimit(`stafflogin:${clientIp}`, 30, 60_000)) {
      sendJson(res, 429, { error: 'Too many login attempts. Please wait a minute.' });
      return true;
    }
    try {
      const body = await readJsonBody(req);
      const isDemo = body.demoMode === true;
      const auth = isDemo ? null : authenticateRequest(req, store);
      const ownerId = cleanText(body.ownerId, 128);
      if (isDemo && !ownerId.startsWith('demo')) {
        sendJson(res, 403, { error: 'Demo mode login is restricted to sample workspaces.' });
        return true;
      }
      if (!isDemo && (!auth || !isOwnerUser(auth.user) || auth.user.ownerId !== ownerId)) {
        sendJson(res, 401, { error: 'Shop terminal must be unlocked by the shop owner.' });
        return true;
      }
      const username = cleanText(body.username, 40).toLowerCase();
      const password = typeof body.password === 'string' ? body.password : '';
      const staffId = cleanText(body.staffId, 128);
      const role = cleanText(body.role, 30);
      const active = body.active === true;
      const passwordHash = typeof body.passwordHash === 'string' ? body.passwordHash : '';
      if (!username || !password || !staffId || !ownerId) {
        sendJson(res, 400, { error: 'Please enter both username and password.' });
        return true;
      }
      if (!active) {
        sendJson(res, 403, { error: 'This staff account is deactivated. Contact the shop owner.' });
        return true;
      }
      if (!VALID_STAFF_ROLES.has(role)) {
        sendJson(res, 400, { error: 'Invalid staff role.' });
        return true;
      }
      const verified = await verifyPasswordSecure(password, passwordHash);
      if (!verified.valid) {
        sendJson(res, 401, { error: 'Invalid username or password.' });
        return true;
      }
      const now = Date.now();
      const policy = store.getSecurityPolicy(ownerId);
      const ttlMs = policy.sessionAbsoluteHours * 60 * 60 * 1000;
      const permissions = sanitizePermissions(body.permissions);
      const payload: SessionTokenPayload = {
        kind: 'staff',
        sub: staffId,
        ownerId,
        employeeCode:
          cleanText(body.employeeCode, 24).toUpperCase().replace(/[^A-Z0-9_-]/g, '') || 'EMP-0000',
        name: cleanText(body.name, 100) || username,
        username,
        contactPhone: cleanText(body.contactPhone, 30) || undefined,
        assignedBranch: cleanText(body.assignedBranch, 100) || undefined,
        shiftTiming: cleanText(body.shiftTiming, 60) || undefined,
        profileCompleted: body.profileCompleted === true,
        role,
        permissions,
        passwordVersion: Number.isInteger(body.passwordVersion) ? Number(body.passwordVersion) : 1,
        iat: now,
        exp: now + ttlMs,
      };
      sendJson(res, 200, {
        token: signSessionToken(payload),
        staff: {
          staffId: payload.sub,
          ownerId: payload.ownerId,
          employeeCode: payload.employeeCode,
          name: payload.name,
          username: payload.username,
          contactPhone: payload.contactPhone,
          assignedBranch: payload.assignedBranch,
          shiftTiming: payload.shiftTiming,
          profileCompleted: payload.profileCompleted,
          role: payload.role,
          permissions: payload.permissions,
          passwordVersion: payload.passwordVersion,
          loginTime: new Date(now).toISOString(),
        },
      });
    } catch {
      sendJson(res, 400, { error: 'Invalid request payload.' });
    }
    return true;
  }

  if (urlPath === '/api/staff/verify-session' && method === 'GET') {
    const auth = authenticateRequest(req, store);
    if (!auth) {
      sendJson(res, 401, { error: 'Staff session expired or invalid.' });
      return true;
    }
    sendJson(res, 200, { ok: true, staff: auth.payload });
    return true;
  }

  if (urlPath === '/api/staff/check-permission' && method === 'POST') {
    const auth = authenticateRequest(req, store);
    if (!auth) {
      sendJson(res, 401, { error: 'Staff session expired or invalid.' });
      return true;
    }
    const body = await readJsonBody(req).catch((): Record<string, unknown> => ({}));
    const perm = cleanText(body.permission, 40) as keyof StaffPermMap;
    if (!STAFF_PERM_KEYS.includes(perm)) {
      sendJson(res, 400, { error: 'Unknown permission requested.' });
      return true;
    }
    if (!isOwnerUser(auth.user) && !auth.user.permissions[perm]) {
      sendJson(res, 403, { error: 'You do not have permission for this action.' });
      return true;
    }
    sendJson(res, 200, { ok: true, allowed: true, staffId: auth.user.id });
    return true;
  }

  // --- Local Offline AI Engine (llama.cpp + Qwen 2.5 1.5B Q4, Read-Only Default) ---
  if (urlPath.startsWith('/api/ai/')) {
    if (!aiEngine) {
      sendJson(res, 503, {
        code: 'ENGINE_MISSING',
        error: 'Local llama.cpp AI engine manager is not initialized in this runtime.',
      });
      return true;
    }

    const auth = authenticateRequest(req, store);
    if (!auth) {
      sendJson(res, 401, { error: 'Sign in required to access local AI features.' });
      return true;
    }

    const canUseAi = isOwnerUser(auth.user) || Boolean(auth.user.permissions.ai_assistant);

    if (urlPath === '/api/ai/status' && method === 'GET') {
      const includePaths = isOwnerUser(auth.user);
      const forceProbe = /[?&]refresh=1(?:&|$)/.test(req.url || '');
      sendJson(res, 200, { status: await aiEngine.getStatusAsync(includePaths, forceProbe) });
      return true;
    }

    if (urlPath === '/api/ai/test-connection' && method === 'POST') {
      if (!canUseAi) {
        sendJson(res, 403, { error: 'You do not have permission to check the local AI server.' });
        return true;
      }
      const probe = await aiEngine.probeExternalApi(true);
      const status = aiEngine.getStatus(isOwnerUser(auth.user));
      sendJson(res, 200, { ok: probe.connected, probe, status });
      return true;
    }

    if (urlPath === '/api/ai/config' && method === 'GET') {
      if (!isOwnerUser(auth.user)) {
        sendJson(res, 403, { error: 'Only the shop owner can manage local AI model settings.' });
        return true;
      }
      sendJson(res, 200, {
        settings: aiEngine.getSettings(),
        status: await aiEngine.getStatusAsync(true, true),
        presets: aiEngine.getPresets(),
        discoveredModels: aiEngine.getDiscoveredModels(),
      });
      return true;
    }

    if (urlPath === '/api/ai/config' && method === 'POST') {
      if (!isOwnerUser(auth.user)) {
        sendJson(res, 403, { error: 'Only the shop owner can change local AI settings.' });
        return true;
      }
      try {
        const body = await readJsonBody(req);
        const updated = aiEngine.updateSettings({
          enabled: typeof body.enabled === 'boolean' ? body.enabled : undefined,
          engineMode:
            body.engineMode === 'auto' ||
            body.engineMode === 'local' ||
            body.engineMode === 'external_api' ||
            body.engineMode === 'online' ||
            body.engineMode === 'llama_cpp'
              ? body.engineMode
              : undefined,
          autoStartOnLaunch:
            typeof body.autoStartOnLaunch === 'boolean' ? body.autoStartOnLaunch : undefined,
          allowOnlineAi:
            typeof body.allowOnlineAi === 'boolean' ? body.allowOnlineAi : undefined,
          setupDismissed:
            typeof body.setupDismissed === 'boolean' ? body.setupDismissed : undefined,
          localApiUrl: typeof body.localApiUrl === 'string' ? body.localApiUrl : undefined,
          localApiModel: typeof body.localApiModel === 'string' ? body.localApiModel : undefined,
          llamaServerPath:
            typeof body.llamaServerPath === 'string' ? body.llamaServerPath : undefined,
          modelPath: typeof body.modelPath === 'string' ? body.modelPath : undefined,
          modelSha256: typeof body.modelSha256 === 'string' ? body.modelSha256 : undefined,
          modelDisplayName:
            typeof body.modelDisplayName === 'string' ? body.modelDisplayName : undefined,
          contextSize: body.contextSize as 1024 | 2048 | 4096 | undefined,
          threads: typeof body.threads === 'number' ? body.threads : undefined,
          batchSize: body.batchSize as 128 | 256 | 512 | undefined,
          maxTokens: typeof body.maxTokens === 'number' ? body.maxTokens : undefined,
          temperature: typeof body.temperature === 'number' ? body.temperature : undefined,
          idleUnloadMinutes:
            typeof body.idleUnloadMinutes === 'number' ? body.idleUnloadMinutes : undefined,
          minFreeRamMb: typeof body.minFreeRamMb === 'number' ? body.minFreeRamMb : undefined,
          gpuLayers: typeof body.gpuLayers === 'number' ? body.gpuLayers : undefined,
        });
        safeAudit(store, {
          ownerId: auth.user.ownerId,
          actorId: auth.user.id,
          actorName: auth.user.name,
          actorUsername: auth.user.username,
          actorRole: auth.user.role,
          action: 'ai_config_updated',
          targetType: 'ai',
          severity: 'info',
          summary: `Updated AI settings (mode ${updated.engineMode}, ctx ${updated.contextSize}, threads ${updated.threads}, autoStart ${updated.autoStartOnLaunch}, onlineConsent ${updated.allowOnlineAi}).`,
        });
        sendJson(res, 200, { settings: updated, status: await aiEngine.getStatusAsync(true, true) });
      } catch (err) {
        sendJson(res, 400, {
          error: err instanceof Error ? err.message : 'Invalid local AI settings.',
        });
      }
      return true;
    }

    if (urlPath === '/api/ai/dismiss-setup' && method === 'POST') {
      if (!isOwnerUser(auth.user)) {
        sendJson(res, 403, { error: 'Only the shop owner can dismiss model setup.' });
        return true;
      }
      const updated = aiEngine.updateSettings({ setupDismissed: true });
      sendJson(res, 200, { ok: true, settings: updated, status: aiEngine.getStatus(true) });
      return true;
    }

    if (urlPath === '/api/ai/download/status' && method === 'GET') {
      sendJson(res, 200, {
        download: aiEngine.getDownloadProgress(),
        status: aiEngine.getStatus(isOwnerUser(auth.user)),
      });
      return true;
    }

    if (urlPath === '/api/ai/download/start' && method === 'POST') {
      if (!isOwnerUser(auth.user)) {
        sendJson(res, 403, { error: 'Only the shop owner can download AI models.' });
        return true;
      }
      try {
        const body = await readJsonBody(req);
        if (body.userConsent !== true) {
          sendJson(res, 400, {
            code: 'CONSENT_REQUIRED',
            error: 'Explicit owner consent is required before downloading a model file.',
          });
          return true;
        }
        const presetId = cleanText(body.presetId, 80);
        if (!presetId) {
          sendJson(res, 400, { error: 'Select a verified Qwen model preset first.' });
          return true;
        }
        const progress = await aiEngine.startModelDownload(presetId);
        safeAudit(store, {
          ownerId: auth.user.ownerId,
          actorId: auth.user.id,
          actorName: auth.user.name,
          actorUsername: auth.user.username,
          actorRole: auth.user.role,
          action: 'ai_model_download_started',
          targetType: 'ai',
          severity: 'info',
          summary: `Owner consented and started verified download for model preset "${presetId}".`,
        });
        sendJson(res, 202, { ok: true, download: progress, status: aiEngine.getStatus(true) });
      } catch (err) {
        if (err instanceof LocalAiEngineError) {
          sendJson(res, err.httpStatus, { code: err.code, error: err.message });
        } else {
          sendJson(res, 400, {
            error: err instanceof Error ? err.message : 'Could not start model download.',
            download: aiEngine.getDownloadProgress(),
          });
        }
      }
      return true;
    }

    if (urlPath === '/api/ai/download/cancel' && method === 'POST') {
      if (!isOwnerUser(auth.user)) {
        sendJson(res, 403, { error: 'Only the shop owner can pause or cancel model downloads.' });
        return true;
      }
      const body = await readJsonBody(req).catch((): Record<string, unknown> => ({}));
      const deletePartial = body.deletePartial === true;
      const progress = aiEngine.cancelModelDownload(deletePartial);
      sendJson(res, 200, { ok: true, download: progress, status: aiEngine.getStatus(true) });
      return true;
    }

    if (urlPath === '/api/ai/model/delete' && method === 'POST') {
      if (!isOwnerUser(auth.user)) {
        sendJson(res, 403, { error: 'Only the shop owner can remove installed model files.' });
        return true;
      }
      try {
        const body = await readJsonBody(req);
        const targetPath = typeof body.filePath === 'string' ? body.filePath : undefined;
        const result = await aiEngine.deleteInstalledModel(targetPath);
        safeAudit(store, {
          ownerId: auth.user.ownerId,
          actorId: auth.user.id,
          actorName: auth.user.name,
          actorUsername: auth.user.username,
          actorRole: auth.user.role,
          action: 'ai_model_deleted',
          targetType: 'ai',
          severity: 'warning',
          summary: `Owner removed local model file from app storage.`,
        });
        sendJson(res, 200, { ...result, status: aiEngine.getStatus(true) });
      } catch (err) {
        if (err instanceof LocalAiEngineError) {
          sendJson(res, err.httpStatus, { code: err.code, error: err.message });
        } else {
          sendJson(res, 400, {
            error: err instanceof Error ? err.message : 'Could not delete model file.',
          });
        }
      }
      return true;
    }

    if (urlPath === '/api/ai/logs' && method === 'GET') {
      if (!isOwnerUser(auth.user)) {
        sendJson(res, 403, { error: 'Only the shop owner can view AI engine logs.' });
        return true;
      }
      sendJson(res, 200, { logs: aiEngine.getLogs() });
      return true;
    }

    if (urlPath === '/api/ai/logs/clear' && method === 'POST') {
      if (!isOwnerUser(auth.user)) {
        sendJson(res, 403, { error: 'Only the shop owner can clear AI engine logs.' });
        return true;
      }
      aiEngine.clearLogs();
      sendJson(res, 200, { ok: true, logs: aiEngine.getLogs() });
      return true;
    }

    if (urlPath === '/api/ai/verify-model' && method === 'POST') {
      if (!isOwnerUser(auth.user)) {
        sendJson(res, 403, { error: 'Only the shop owner can verify model integrity.' });
        return true;
      }
      try {
        const result = await aiEngine.verifyAndPinModelChecksum();
        safeAudit(store, {
          ownerId: auth.user.ownerId,
          actorId: auth.user.id,
          actorName: auth.user.name,
          actorUsername: auth.user.username,
          actorRole: auth.user.role,
          action: 'ai_model_verified',
          targetType: 'ai',
          severity: 'info',
          summary: `Verified local GGUF model integrity (${result.fileName}, ${result.sizeMb} MB).`,
        });
        sendJson(res, 200, { ...result, status: aiEngine.getStatus(true) });
      } catch (err) {
        if (err instanceof LocalAiEngineError) {
          sendJson(res, err.httpStatus, { code: err.code, error: err.message });
        } else {
          sendJson(res, 500, {
            error: err instanceof Error ? err.message : 'Model verification failed.',
          });
        }
      }
      return true;
    }

    if ((urlPath === '/api/ai/load' || urlPath === '/api/ai/start') && method === 'POST') {
      if (!isOwnerUser(auth.user)) {
        sendJson(res, 403, { error: 'Only the shop owner can start the local AI engine.' });
        return true;
      }
      try {
        const body = await readJsonBody(req).catch((): Record<string, unknown> => ({}));
        if (body.forceLocal === true || urlPath === '/api/ai/start') {
          await aiEngine.startLocalEngine();
        } else {
          await aiEngine.ensureLoaded();
        }
        safeAudit(store, {
          ownerId: auth.user.ownerId,
          actorId: auth.user.id,
          actorName: auth.user.name,
          actorUsername: auth.user.username,
          actorRole: auth.user.role,
          action: 'ai_model_loaded',
          targetType: 'ai',
          severity: 'info',
          summary: 'Started local llama.cpp AI engine.',
        });
        sendJson(res, 200, { ok: true, status: aiEngine.getStatus(true) });
      } catch (err) {
        if (err instanceof LocalAiEngineError) {
          sendJson(res, err.httpStatus, {
            code: err.code,
            error: err.message,
            status: aiEngine.getStatus(true),
          });
        } else {
          sendJson(res, 503, {
            code: 'ENGINE_FAILED',
            error: err instanceof Error ? err.message : 'Failed to start local AI engine.',
            status: aiEngine.getStatus(true),
          });
        }
      }
      return true;
    }

    if (urlPath === '/api/ai/restart' && method === 'POST') {
      if (!isOwnerUser(auth.user)) {
        sendJson(res, 403, { error: 'Only the shop owner can restart the local AI engine.' });
        return true;
      }
      try {
        await aiEngine.restartEngine();
        safeAudit(store, {
          ownerId: auth.user.ownerId,
          actorId: auth.user.id,
          actorName: auth.user.name,
          actorUsername: auth.user.username,
          actorRole: auth.user.role,
          action: 'ai_engine_restarted',
          targetType: 'ai',
          severity: 'info',
          summary: 'Owner restarted local llama.cpp AI engine.',
        });
        sendJson(res, 200, { ok: true, status: aiEngine.getStatus(true) });
      } catch (err) {
        if (err instanceof LocalAiEngineError) {
          sendJson(res, err.httpStatus, {
            code: err.code,
            error: err.message,
            status: aiEngine.getStatus(true),
          });
        } else {
          sendJson(res, 503, {
            code: 'ENGINE_FAILED',
            error: err instanceof Error ? err.message : 'Failed to restart local AI engine.',
            status: aiEngine.getStatus(true),
          });
        }
      }
      return true;
    }

    if (urlPath === '/api/ai/test-engine' && method === 'POST') {
      if (!isOwnerUser(auth.user)) {
        sendJson(res, 403, { error: 'Only the shop owner can run an AI engine self-test.' });
        return true;
      }
      try {
        const testResult = await aiEngine.testActiveEngine();
        safeAudit(store, {
          ownerId: auth.user.ownerId,
          actorId: auth.user.id,
          actorName: auth.user.name,
          actorUsername: auth.user.username,
          actorRole: auth.user.role,
          action: 'ai_engine_tested',
          targetType: 'ai',
          severity: 'info',
          summary: `Engine self-test succeeded on ${testResult.engine} (${testResult.durationMs}ms).`,
        });
        sendJson(res, 200, { ...testResult, status: aiEngine.getStatus(true) });
      } catch (err) {
        if (err instanceof LocalAiEngineError) {
          sendJson(res, err.httpStatus, {
            code: err.code,
            error: err.message,
            status: aiEngine.getStatus(true),
          });
        } else {
          sendJson(res, 503, {
            code: 'ENGINE_FAILED',
            error: err instanceof Error ? err.message : 'Engine test failed.',
            status: aiEngine.getStatus(true),
          });
        }
      }
      return true;
    }

    if ((urlPath === '/api/ai/unload' || urlPath === '/api/ai/stop') && method === 'POST') {
      if (!isOwnerUser(auth.user)) {
        sendJson(res, 403, { error: 'Only the shop owner can stop the local AI engine.' });
        return true;
      }
      await aiEngine.unload('Manually stopped by shop owner to free RAM.');
      safeAudit(store, {
        ownerId: auth.user.ownerId,
        actorId: auth.user.id,
        actorName: auth.user.name,
        actorUsername: auth.user.username,
        actorRole: auth.user.role,
        action: 'ai_model_unloaded',
        targetType: 'ai',
        severity: 'info',
        summary: 'Stopped local AI engine and released RAM.',
      });
      sendJson(res, 200, { ok: true, status: aiEngine.getStatus(true) });
      return true;
    }

    if (urlPath === '/api/ai/cancel' && method === 'POST') {
      if (!canUseAi) {
        sendJson(res, 403, { error: 'You do not have permission to use AI features.' });
        return true;
      }
      const cancelled = aiEngine.cancelActiveRequest();
      sendJson(res, 200, { ok: true, cancelled, status: aiEngine.getStatus(isOwnerUser(auth.user)) });
      return true;
    }

    if (urlPath === '/api/ai/analyze-data' && method === 'POST') {
      if (!canUseAi) {
        sendJson(res, 403, { error: 'You do not have permission to view AI shop analysis.' });
        return true;
      }
      const snapshot = store.loadWorkspaceSnapshot(auth.user.ownerId) as Record<string, unknown> | null;
      const analytics = buildReadOnlyShopAnalytics(snapshot);
      // Only shop owner receives actionable stock/price proposal cards
      if (!isOwnerUser(auth.user)) {
        analytics.suggestedActions = [];
      }
      sendJson(res, 200, { analytics });
      return true;
    }

    if (urlPath === '/api/ai/generate' && method === 'POST') {
      if (!canUseAi) {
        sendJson(res, 403, { error: 'You do not have permission to use the AI Assistant.' });
        return true;
      }
      if (!checkRateLimit(`ai:${auth.user.id}`, 12, 60_000)) {
        sendJson(res, 429, { error: 'Please wait briefly before sending another AI request.' });
        return true;
      }
      try {
        const body = await readJsonBody(req);
        const validTasks = new Set<LocalAiTaskType>([
          'assistant_qa',
          'sales_analysis',
          'inventory_analysis',
          'demand_forecast',
          'product_description',
          'marketing_message',
          'customer_reply',
          'urdu_translator',
          'nl_query',
        ]);
        const taskRaw = cleanText(body.task, 40) as LocalAiTaskType;
        const task: LocalAiTaskType = validTasks.has(taskRaw) ? taskRaw : 'assistant_qa';
        const langRaw = cleanText(body.language, 16);
        const language: AiLanguage =
          langRaw === 'ur' || langRaw === 'roman_ur' ? langRaw : 'en';
        const userInput = cleanText(body.prompt, 1600);

        // Build strictly read-only, PII-free snapshot context from encrypted SQLite
        const snapshot = store.loadWorkspaceSnapshot(auth.user.ownerId) as Record<string, unknown> | null;
        const analytics = buildReadOnlyShopAnalytics(snapshot);
        const shopContext = buildCompactPromptContext(
          analytics,
          `${userInput} ${cleanText(body.productName, 100)}`,
          2400
        );

        const messages = buildLocalChatMessages({
          task,
          language,
          shopContext,
          userInput,
          productName: cleanText(body.productName, 120),
          pricePkr: Number.isFinite(Number(body.pricePkr)) && Number(body.pricePkr) >= 0 ? Number(body.pricePkr) : undefined,
          platform: cleanText(body.platform, 60),
          tone: cleanText(body.tone, 60),
          details: cleanText(body.details, 600),
          scenario: cleanText(body.scenario, 60),
        });

        const completion = await aiEngine.generateChat(messages);
        safeAudit(store, {
          ownerId: auth.user.ownerId,
          actorId: auth.user.id,
          actorName: auth.user.name,
          actorUsername: auth.user.username,
          actorRole: auth.user.role,
          action: 'ai_query_executed',
          targetType: 'ai',
          severity: 'info',
          summary: `${completion.engine === 'online_api' ? 'Online AI (consented)' : `Local ${completion.engine}`} task "${task}" (${language}) completed in ${completion.durationMs}ms.`,
        });

        sendJson(res, 200, {
          ...completion,
          readOnly: true,
          suggestedActions: isOwnerUser(auth.user) ? analytics.suggestedActions : [],
          status: aiEngine.getStatus(isOwnerUser(auth.user)),
        });
      } catch (err) {
        if (err instanceof LocalAiEngineError) {
          sendJson(res, err.httpStatus, {
            code: err.code,
            error: err.message,
            status: aiEngine.getStatus(isOwnerUser(auth.user)),
          });
        } else {
          sendJson(res, 503, {
            code: 'ENGINE_FAILED',
            error: err instanceof Error ? err.message : 'Local AI inference failed.',
            status: aiEngine.getStatus(isOwnerUser(auth.user)),
          });
        }
      }
      return true;
    }

    if (urlPath === '/api/ai/apply-action' && method === 'POST') {
      if (!isOwnerUser(auth.user)) {
        sendJson(res, 403, {
          error: 'Only the shop owner can confirm and apply AI-suggested stock or price changes.',
        });
        return true;
      }
      try {
        const body = await readJsonBody(req);
        if (body.ownerConfirmed !== true) {
          sendJson(res, 400, { error: 'Explicit owner confirmation is required before applying changes.' });
          return true;
        }
        const actionType = cleanText(body.type, 40);
        const productId = cleanText(body.productId, 128);
        const proposedValue = Number(body.proposedValue);
        if (!productId || !Number.isFinite(proposedValue) || proposedValue < 0 || proposedValue > 1_000_000_000) {
          sendJson(res, 400, { error: 'Invalid AI action target or value.' });
          return true;
        }

        const snapshot = (store.loadWorkspaceSnapshot(auth.user.ownerId) ?? {
          workspaceId: auth.user.ownerId,
          products: [],
        }) as Record<string, unknown>;
        const products = Array.isArray(snapshot.products)
          ? [...(snapshot.products as Record<string, unknown>[])]
          : [];
        const idx = products.findIndex((p) => String(p?.id || '') === productId);
        if (idx === -1) {
          sendJson(res, 404, { error: 'Referenced product no longer exists.' });
          return true;
        }

        const product = { ...products[idx] };
        const productName = String(product.name || productId);
        let auditSummary = '';
        let restockMovement: Record<string, unknown> | null = null;
        if (actionType === 'restock_product') {
          const prevQty = Number(product.quantity || 0);
          const nextQty = Math.round(proposedValue);
          product.quantity = nextQty;
          auditSummary = `Owner confirmed AI restock suggestion for "${productName}": ${prevQty} → ${nextQty} units.`;
          if (nextQty !== prevQty) {
            const nowMs = Date.now();
            restockMovement = {
              id: `mov_ai_${crypto.randomBytes(6).toString('hex')}`,
              ownerId: auth.user.ownerId,
              productId,
              productName,
              sku: String(product.sku || ''),
              changeType: nextQty > prevQty ? 'restock' : 'adjustment',
              quantityChange: nextQty - prevQty,
              previousQuantity: prevQty,
              newQuantity: nextQty,
              referenceId: 'ai_assistant',
              note: 'Owner-confirmed AI restock suggestion',
              createdAt: { __tsMillis: nowMs },
            };
          }
        } else if (actionType === 'update_price') {
          const prevPrice = Number(product.sellingPricePkr || 0);
          const nextPrice = Math.round(proposedValue);
          product.sellingPricePkr = nextPrice;
          auditSummary = `Owner confirmed AI price suggestion for "${productName}": Rs. ${prevPrice} → Rs. ${nextPrice}.`;
        } else {
          sendJson(res, 400, { error: 'Unsupported AI action type.' });
          return true;
        }

        products[idx] = product;
        snapshot.products = products;
        if (restockMovement) {
          const movements = Array.isArray(snapshot.movements)
            ? [...(snapshot.movements as Record<string, unknown>[])]
            : [];
          movements.unshift(restockMovement);
          snapshot.movements = movements;
        }
        snapshot.workspaceId = auth.user.ownerId;
        snapshot.savedAtIso = new Date().toISOString();
        store.saveWorkspaceSnapshot(snapshot as StoredSnapshotRecord);

        safeAudit(store, {
          ownerId: auth.user.ownerId,
          actorId: auth.user.id,
          actorName: auth.user.name,
          actorUsername: auth.user.username,
          actorRole: auth.user.role,
          action: 'ai_action_applied',
          targetType: 'product',
          targetId: productId,
          severity: 'warning',
          summary: auditSummary,
        });

        sendJson(res, 200, { ok: true, product, summary: auditSummary });
      } catch (err) {
        sendJson(res, 400, {
          error: err instanceof Error ? err.message : 'Failed to apply confirmed AI action.',
        });
      }
      return true;
    }

    sendJson(res, 404, { error: 'AI API route not found.' });
    return true;
  }

  sendJson(res, 404, { error: 'API route not found.' });
  return true;
}
