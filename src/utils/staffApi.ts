import type { ActiveStaffSession, StaffPermissions, StaffRole } from '../types';

export async function requestPasswordHash(params: {
  password: string;
  idToken?: string | null;
  demoMode?: boolean;
}): Promise<string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (params.idToken) {
    headers.Authorization = `Bearer ${params.idToken}`;
  }
  const resp = await fetch('/api/staff/hash-password', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      password: params.password,
      demoMode: Boolean(params.demoMode),
    }),
  });
  const data = (await resp.json().catch(() => ({}))) as { passwordHash?: string; error?: string };
  if (!resp.ok || !data.passwordHash) {
    throw new Error(data.error || 'Could not secure staff password on the server.');
  }
  return data.passwordHash;
}

export async function verifyStaffCredentials(params: {
  ownerId: string;
  staffId: string;
  employeeCode?: string;
  name: string;
  username: string;
  contactPhone?: string;
  assignedBranch?: string;
  shiftTiming?: string;
  profileCompleted?: boolean;
  password: string;
  role: StaffRole;
  active: boolean;
  permissions: StaffPermissions;
  passwordHash: string;
  passwordVersion: number;
  idToken?: string | null;
  demoMode?: boolean;
}): Promise<ActiveStaffSession> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (params.idToken) {
    headers.Authorization = `Bearer ${params.idToken}`;
  }
  const resp = await fetch('/api/staff/verify-login', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      ownerId: params.ownerId,
      staffId: params.staffId,
      employeeCode: params.employeeCode,
      name: params.name,
      username: params.username,
      contactPhone: params.contactPhone,
      assignedBranch: params.assignedBranch,
      shiftTiming: params.shiftTiming,
      profileCompleted: Boolean(params.profileCompleted),
      password: params.password,
      role: params.role,
      active: params.active,
      permissions: params.permissions,
      passwordHash: params.passwordHash,
      passwordVersion: params.passwordVersion,
      demoMode: Boolean(params.demoMode),
    }),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    token?: string;
    staff?: Omit<ActiveStaffSession, 'token'>;
    error?: string;
  };
  if (!resp.ok || !data.token || !data.staff) {
    throw new Error(data.error || 'Invalid username or password.');
  }
  return {
    token: data.token,
    ...data.staff,
  };
}

export async function verifyStaffSessionToken(token: string): Promise<boolean> {
  try {
    const resp = await fetch('/api/staff/verify-session', {
      headers: { Authorization: `Bearer ${token}` },
    });
    return resp.ok;
  } catch {
    return false;
  }
}
