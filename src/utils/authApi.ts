import type { StaffPermissions } from '../types';
import type { BuiltInRole, LocalAuthSession, LocalAuthUser } from './localAuth';

export interface AuthStatusResponse {
  hasOwner: boolean;
  ownerUsername?: string;
  ownerName?: string;
  ownerId?: string;
  offlineOnly?: boolean;
  kdf?: string;
  sessionIdleMinutes?: number;
  sessionAbsoluteHours?: number;
}

export interface SecurityPolicyDto {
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

export interface IntegrityCheckDto {
  ok: boolean;
  sqliteIntegrity: string;
  foreignKeysOk: boolean;
  auditChainValid: boolean;
  auditCheckedCount: number;
  brokenAuditId?: string;
  encryption: {
    encryptedAtRest: boolean;
    algorithm: string;
    keySource: string;
    unencryptedSnapshots: number;
  };
  checkedAtIso: string;
}

export interface SecurityAuditLogDto {
  id: string;
  ownerId: string;
  actorId: string;
  actorName: string;
  actorUsername: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  severity: 'info' | 'warning' | 'critical';
  summary: string;
  prevHash: string;
  entryHash: string;
  createdAtIso: string;
}

export interface SecurityOverviewDto {
  policy: SecurityPolicyDto;
  integrity: IntegrityCheckDto;
  stats: {
    snapshots: number;
    totalOutbox: number;
    unsyncedOutbox: number;
    syncedOutbox: number;
    dbPath: string;
    auditLogCount: number;
    localUserCount: number;
    encryptionAlgorithm: string;
    keySource: string;
  };
  metrics: {
    totalAccounts: number;
    activeAccounts: number;
    lockedAccounts: number;
    failedLogins24h: number;
    successfulLogins24h: number;
    criticalAlertsCount: number;
  };
  users: LocalAuthUser[];
}

function authHeaders(token: string): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export async function fetchLocalAuthStatus(): Promise<AuthStatusResponse | null> {
  try {
    const resp = await fetch('/api/auth/status', { cache: 'no-store' });
    if (!resp.ok) return null;
    return (await resp.json()) as AuthStatusResponse;
  } catch {
    return null;
  }
}

export async function registerOwnerOnServer(params: {
  ownerId?: string;
  name: string;
  username: string;
  email?: string;
  password: string;
}): Promise<LocalAuthSession> {
  const resp = await fetch('/api/auth/register-owner', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    token?: string;
    user?: LocalAuthUser;
    expiresAtIso?: string;
    sessionIdleMinutes?: number;
    error?: string;
  };
  if (!resp.ok || !data.token || !data.user) {
    throw new Error(data.error || 'Could not register shop owner account.');
  }
  return {
    token: data.token,
    user: data.user,
    mode: 'local_server',
    loginTime: new Date().toISOString(),
    expiresAtIso: data.expiresAtIso,
    sessionIdleMinutes: data.sessionIdleMinutes,
  };
}

export async function loginOnServer(params: {
  username: string;
  password: string;
}): Promise<LocalAuthSession> {
  const resp = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    token?: string;
    user?: LocalAuthUser;
    expiresAtIso?: string;
    sessionIdleMinutes?: number;
    error?: string;
  };
  if (!resp.ok || !data.token || !data.user) {
    throw new Error(data.error || 'Invalid username or password.');
  }
  return {
    token: data.token,
    user: data.user,
    mode: 'local_server',
    loginTime: new Date().toISOString(),
    expiresAtIso: data.expiresAtIso,
    sessionIdleMinutes: data.sessionIdleMinutes,
  };
}

export async function logoutOnServer(token: string): Promise<void> {
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: authHeaders(token),
    });
  } catch {
    // Ignore logout transport errors
  }
}

export async function changePasswordOnServer(params: {
  token: string;
  currentPassword: string;
  newPassword: string;
}): Promise<{ token: string; user: LocalAuthUser; expiresAtIso?: string }> {
  const resp = await fetch('/api/auth/change-password', {
    method: 'POST',
    headers: authHeaders(params.token),
    body: JSON.stringify({
      currentPassword: params.currentPassword,
      newPassword: params.newPassword,
    }),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    token?: string;
    user?: LocalAuthUser;
    expiresAtIso?: string;
    error?: string;
  };
  if (!resp.ok || !data.token || !data.user) {
    throw new Error(data.error || 'Could not update password.');
  }
  return { token: data.token, user: data.user, expiresAtIso: data.expiresAtIso };
}

export async function listLocalUsersOnServer(token: string): Promise<LocalAuthUser[]> {
  const resp = await fetch('/api/auth/users', {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  const data = (await resp.json().catch(() => ({}))) as {
    users?: LocalAuthUser[];
    error?: string;
  };
  if (!resp.ok) {
    throw new Error(data.error || 'Could not load accounts.');
  }
  return data.users ?? [];
}

export async function syncLocalAuthUser(params: {
  token: string;
  id: string;
  ownerId: string;
  username: string;
  name: string;
  email?: string;
  role: BuiltInRole;
  active: boolean;
  permissions: StaffPermissions;
  password?: string;
  passwordHash?: string;
  passwordVersion?: number;
  employeeCode?: string;
  contactPhone?: string;
  assignedBranch?: string;
  shiftTiming?: string;
  profileCompleted?: boolean;
}): Promise<LocalAuthUser | null> {
  const resp = await fetch('/api/auth/users', {
    method: 'POST',
    headers: authHeaders(params.token),
    body: JSON.stringify({
      id: params.id,
      ownerId: params.ownerId,
      username: params.username,
      name: params.name,
      email: params.email,
      role: params.role,
      active: params.active,
      permissions: params.permissions,
      password: params.password,
      passwordHash: params.passwordHash,
      passwordVersion: params.passwordVersion,
      employeeCode: params.employeeCode,
      contactPhone: params.contactPhone,
      assignedBranch: params.assignedBranch,
      shiftTiming: params.shiftTiming,
      profileCompleted: params.profileCompleted,
    }),
  });
  if (!resp.ok) {
    const data = (await resp.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || 'Could not save user account.');
  }
  const data = (await resp.json().catch(() => ({}))) as { user?: LocalAuthUser };
  return data.user ?? null;
}

export async function deleteLocalUserOnServer(token: string, id: string): Promise<boolean> {
  const resp = await fetch('/api/auth/users/delete', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ id }),
  });
  if (!resp.ok) {
    const data = (await resp.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || 'Could not remove account.');
  }
  return true;
}

export async function unlockLocalUserOnServer(token: string, id: string): Promise<boolean> {
  const resp = await fetch('/api/auth/users/unlock', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ id }),
  });
  if (!resp.ok) {
    const data = (await resp.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || 'Could not unlock account.');
  }
  return true;
}

export async function verifyLocalAuthSession(token: string): Promise<LocalAuthUser | null> {
  try {
    const resp = await fetch('/api/auth/verify-session', {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    if (!resp.ok) return null;
    const data = (await resp.json().catch(() => ({}))) as { user?: LocalAuthUser };
    return data.user ?? null;
  } catch {
    return null;
  }
}

export async function deleteLocalAuthOwnerAccount(params: {
  token: string;
  currentPassword: string;
}): Promise<boolean> {
  const resp = await fetch('/api/auth/delete-owner', {
    method: 'POST',
    headers: authHeaders(params.token),
    body: JSON.stringify({ currentPassword: params.currentPassword }),
  });
  if (!resp.ok) {
    const data = (await resp.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || 'Could not delete shop account.');
  }
  return true;
}

// --- Encrypted Local Workspace Snapshot & Outbox API ---
export async function fetchWorkspaceSnapshotFromServer<T = Record<string, unknown>>(
  token: string
): Promise<T | null> {
  try {
    const resp = await fetch('/api/workspace/snapshot', {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    if (!resp.ok) return null;
    const data = (await resp.json().catch(() => ({}))) as { snapshot?: T | null };
    return data.snapshot ?? null;
  } catch {
    return null;
  }
}

export async function saveWorkspaceSnapshotToServer(
  token: string,
  snapshot: unknown
): Promise<boolean> {
  try {
    const resp = await fetch('/api/workspace/snapshot', {
      method: 'POST',
      headers: authHeaders(token),
      body: JSON.stringify({ snapshot }),
    });
    return resp.ok;
  } catch {
    return false;
  }
}

// --- Owner-Only Security Monitoring & Audit API ---
export async function fetchSecurityOverview(token: string): Promise<SecurityOverviewDto> {
  const resp = await fetch('/api/security/overview', {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  const data = (await resp.json().catch(() => ({}))) as SecurityOverviewDto & { error?: string };
  if (!resp.ok) throw new Error(data.error || 'Could not load security overview.');
  return data;
}

export async function fetchSecurityAuditLogs(
  token: string,
  limit = 200
): Promise<{ logs: SecurityAuditLogDto[]; chain: { valid: boolean; checkedCount: number; brokenAtId?: string } }> {
  const resp = await fetch(`/api/security/audit-logs?limit=${encodeURIComponent(String(limit))}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  const data = (await resp.json().catch(() => ({}))) as {
    logs?: SecurityAuditLogDto[];
    chain?: { valid: boolean; checkedCount: number; brokenAtId?: string };
    error?: string;
  };
  if (!resp.ok) throw new Error(data.error || 'Could not load audit logs.');
  return {
    logs: data.logs ?? [],
    chain: data.chain ?? { valid: true, checkedCount: 0 },
  };
}

export async function appendSecurityAuditLog(
  token: string,
  entry: {
    action: string;
    targetType?: string;
    targetId?: string;
    severity?: 'info' | 'warning' | 'critical';
    summary: string;
  }
): Promise<void> {
  try {
    await fetch('/api/security/audit-logs', {
      method: 'POST',
      headers: authHeaders(token),
      body: JSON.stringify(entry),
    });
  } catch {
    // Non-blocking audit call
  }
}

export async function updateSecurityPolicyOnServer(
  token: string,
  policy: Partial<SecurityPolicyDto>
): Promise<SecurityPolicyDto> {
  const resp = await fetch('/api/security/policy', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify(policy),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    policy?: SecurityPolicyDto;
    error?: string;
  };
  if (!resp.ok || !data.policy) {
    throw new Error(data.error || 'Could not update security policy.');
  }
  return data.policy;
}

export async function runSecurityIntegrityCheck(token: string): Promise<IntegrityCheckDto> {
  const resp = await fetch('/api/security/integrity-check', {
    method: 'POST',
    headers: authHeaders(token),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    integrity?: IntegrityCheckDto;
    error?: string;
  };
  if (!resp.ok || !data.integrity) {
    throw new Error(data.error || 'Integrity check failed.');
  }
  return data.integrity;
}

export async function exportEncryptedBackupOnServer(
  token: string,
  passphrase: string
): Promise<{ filename: string; backupJson: string; checksumSha256: string }> {
  const resp = await fetch('/api/backup/export-encrypted', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ passphrase }),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    filename?: string;
    backupJson?: string;
    checksumSha256?: string;
    error?: string;
  };
  if (!resp.ok || !data.backupJson || !data.filename) {
    throw new Error(data.error || 'Could not export encrypted backup.');
  }
  return {
    filename: data.filename,
    backupJson: data.backupJson,
    checksumSha256: data.checksumSha256 || '',
  };
}

export async function restoreEncryptedBackupOnServer(
  token: string,
  backupJson: string,
  passphrase: string
): Promise<{
  productsCount: number;
  salesCount: number;
  invoicesCount: number;
  snapshot: Record<string, unknown> | null;
}> {
  const resp = await fetch('/api/backup/restore-encrypted', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ backupJson, passphrase }),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    productsCount?: number;
    salesCount?: number;
    invoicesCount?: number;
    snapshot?: Record<string, unknown> | null;
    error?: string;
  };
  if (!resp.ok) {
    throw new Error(data.error || 'Could not restore encrypted backup.');
  }
  return {
    productsCount: data.productsCount ?? 0,
    salesCount: data.salesCount ?? 0,
    invoicesCount: data.invoicesCount ?? 0,
    snapshot: data.snapshot ?? null,
  };
}
