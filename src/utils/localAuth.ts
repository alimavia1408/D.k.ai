import type { StaffPermissions, StaffRole } from '../types';

export type BuiltInRole = 'owner' | StaffRole;

export interface LocalAuthUser {
  id: string;
  ownerId: string;
  username: string;
  name: string;
  email?: string;
  role: BuiltInRole;
  active: boolean;
  permissions: StaffPermissions;
  passwordVersion: number;
  employeeCode?: string;
  contactPhone?: string;
  assignedBranch?: string;
  shiftTiming?: string;
  profileCompleted?: boolean;
  failedAttempts?: number;
  lockedUntilIso?: string;
  lastLoginAtIso?: string;
}

export interface LocalAuthSession {
  token: string;
  user: LocalAuthUser;
  mode: 'local_server' | 'offline_cached';
  loginTime: string;
  expiresAtIso?: string;
  sessionIdleMinutes?: number;
}

export interface OfflineCredentialVerifier {
  userId: string;
  ownerId: string;
  username: string;
  name: string;
  email?: string;
  role: BuiltInRole;
  active: boolean;
  permissions: StaffPermissions;
  passwordVersion: number;
  /** PBKDF2-SHA256 verifier formatted as pbkdf2$iterations$saltHex$hashHex. Never plain-text. */
  verifierHash: string;
  employeeCode?: string;
  contactPhone?: string;
  assignedBranch?: string;
  shiftTiming?: string;
  profileCompleted?: boolean;
  updatedAtIso: string;
}

const PBKDF2_ITERATIONS = 150_000;

export function normalizeLoginUsername(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '')
    .slice(0, 40);
}

export function isValidLoginUsername(username: string): boolean {
  return /^[a-z0-9][a-z0-9._-]{2,39}$/.test(username);
}

export function isValidPasswordLength(password: string): boolean {
  return typeof password === 'string' && password.length >= 6 && password.length <= 128;
}

export function isEmailLike(input: string): boolean {
  const trimmed = input.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed);
}

export function extractDisplayIdentifier(
  username?: string | null,
  email?: string | null
): string {
  if (username && username.trim()) return username.trim();
  if (email && email.trim()) return email.trim();
  return 'owner';
}

export function formatRoleLabel(role: BuiltInRole): string {
  switch (role) {
    case 'owner':
      return 'Owner';
    case 'manager':
      return 'Manager';
    case 'employee':
      return 'Employee';
    case 'cashier':
      return 'Employee (Cashier)';
    case 'inventory_clerk':
      return 'Inventory Clerk';
    default:
      return 'Employee';
  }
}

export function sanitizeRoleInput(raw: string): BuiltInRole {
  switch (raw) {
    case 'owner':
    case 'manager':
    case 'employee':
    case 'cashier':
    case 'inventory_clerk':
      return raw;
    default:
      return 'employee';
  }
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  if (clean.length % 2 !== 0 || !/^[a-f0-9]+$/i.test(clean)) {
    throw new Error('Invalid hex input.');
  }
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

function getWebCrypto(): Crypto {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.subtle) {
    return globalThis.crypto;
  }
  throw new Error('Secure Web Crypto API is unavailable in this environment.');
}

/**
 * Generates a salted PBKDF2-SHA256 verifier hash used only when the browser runs
 * without the local SQLite backend (e.g. strict standalone preview).
 * In Electron Desktop & local server mode, Argon2id is used inside SQLite.
 */
export async function hashPasswordOffline(
  password: string,
  iterations = PBKDF2_ITERATIONS
): Promise<string> {
  if (!isValidPasswordLength(password)) {
    throw new Error('Password must be between 6 and 128 characters.');
  }
  const cryptoApi = getWebCrypto();
  const salt = new Uint8Array(16);
  cryptoApi.getRandomValues(salt);
  const enc = new TextEncoder();
  const keyMaterial = await cryptoApi.subtle.importKey(
    'raw',
    enc.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const derivedBits = await cryptoApi.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return `pbkdf2$${iterations}$${bytesToHex(salt)}$${bytesToHex(new Uint8Array(derivedBits))}`;
}

export async function verifyPasswordOffline(
  password: string,
  storedVerifier: string
): Promise<boolean> {
  if (!password || typeof storedVerifier !== 'string') return false;
  const parts = storedVerifier.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
  const iterations = Number(parts[1]);
  const saltHex = parts[2];
  const expectedHex = parts[3];
  if (!Number.isInteger(iterations) || iterations < 10_000 || iterations > 1_000_000) {
    return false;
  }
  try {
    const salt = hexToBytes(saltHex);
    const expected = hexToBytes(expectedHex);
    const cryptoApi = getWebCrypto();
    const enc = new TextEncoder();
    const keyMaterial = await cryptoApi.subtle.importKey(
      'raw',
      enc.encode(password),
      { name: 'PBKDF2' },
      false,
      ['deriveBits']
    );
    const derivedBits = await cryptoApi.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: salt as BufferSource,
        iterations,
        hash: 'SHA-256',
      },
      keyMaterial,
      expected.length * 8
    );
    return timingSafeEqualBytes(new Uint8Array(derivedBits), expected);
  } catch {
    return false;
  }
}

export function isOfflineVerifierArray(value: unknown): value is OfflineCredentialVerifier[] {
  return Array.isArray(value);
}
