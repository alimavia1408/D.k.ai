import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { argon2id, argon2Verify } from 'hash-wasm';

export const ARGON2_MEMORY_KB = 32 * 1024; // 32 MiB (fast on retail laptops, strong against GPU cracking)
export const ARGON2_ITERATIONS = 3;
export const ARGON2_PARALLELISM = 1;
export const ARGON2_HASH_LEN = 32;

const ENVELOPE_PREFIX = 'enc:v1:';
const BACKUP_FORMAT_MAGIC = 'DUKAANAI_ENC_BACKUP_V1';
const KEY_BYTES = 32;

export interface EncryptionKeyProvider {
  getKey(): Buffer;
  source: 'windows_dpapi' | 'os_keychain' | 'env_key' | 'local_protected_keyfile' | 'ephemeral_memory';
}

export interface BackupEnvelopeV1 {
  format: typeof BACKUP_FORMAT_MAGIC;
  kdf: 'argon2id';
  saltHex: string;
  memorySize: number;
  iterations: number;
  parallelism: number;
  ivHex: string;
  tagHex: string;
  ciphertextBase64: string;
  checksumSha256: string;
  createdAtIso: string;
  appVersion: string;
  shopName: string;
}

/**
 * Hashes a user password with RFC 9106 Argon2id and a unique CSPRNG salt.
 * Returns a standard PHC-formatted `$argon2id$...` string. Plain-text passwords are never persisted.
 */
export async function hashPasswordArgon2id(password: string): Promise<string> {
  if (typeof password !== 'string' || password.length < 6 || password.length > 128) {
    throw new Error('Password must be between 6 and 128 characters.');
  }
  const salt = crypto.randomBytes(16);
  return argon2id({
    password,
    salt,
    parallelism: ARGON2_PARALLELISM,
    iterations: ARGON2_ITERATIONS,
    memorySize: ARGON2_MEMORY_KB,
    hashLength: ARGON2_HASH_LEN,
    outputType: 'encoded',
  });
}

/**
 * Verifies a password against an Argon2id PHC hash, or a legacy salted scrypt$ hash
 * (so previously migrated accounts seamlessly upgrade to Argon2id on login).
 */
export async function verifyPasswordSecure(
  password: string,
  storedHash: string
): Promise<{ valid: boolean; needsRehash: boolean }> {
  if (typeof password !== 'string' || !password || typeof storedHash !== 'string') {
    return { valid: false, needsRehash: false };
  }
  if (storedHash.startsWith('$argon2id$')) {
    try {
      const valid = await argon2Verify({ password, hash: storedHash });
      return { valid, needsRehash: false };
    } catch {
      return { valid: false, needsRehash: false };
    }
  }
  if (storedHash.startsWith('scrypt$')) {
    const parts = storedHash.split('$');
    if (parts.length !== 3) return { valid: false, needsRehash: false };
    const [, salt, hexDigest] = parts;
    if (!salt || !hexDigest || salt.length < 16 || hexDigest.length !== 128) {
      return { valid: false, needsRehash: false };
    }
    try {
      const derived = crypto.scryptSync(password, salt, 64);
      const expected = Buffer.from(hexDigest, 'hex');
      if (derived.length !== expected.length) return { valid: false, needsRehash: false };
      const valid = crypto.timingSafeEqual(derived, expected);
      return { valid, needsRehash: valid };
    } catch {
      return { valid: false, needsRehash: false };
    }
  }
  return { valid: false, needsRehash: false };
}

/**
 * AES-256-GCM encryption for sensitive SQLite columns and payloads at rest.
 */
export function encryptAtRest(plaintext: string, masterKey: Buffer): string {
  if (masterKey.length !== KEY_BYTES) {
    throw new Error('Invalid master encryption key length.');
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', masterKey, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${ENVELOPE_PREFIX}${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('base64')}`;
}

export function isEncryptedEnvelope(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith(ENVELOPE_PREFIX);
}

/**
 * AES-256-GCM decryption. Rejects tampered ciphertexts or wrong keys.
 * If legacy unencrypted JSON is passed, returns it so existing data migrates cleanly.
 */
export function decryptAtRest(stored: string, masterKey: Buffer): string {
  if (!isEncryptedEnvelope(stored)) {
    return stored;
  }
  if (masterKey.length !== KEY_BYTES) {
    throw new Error('Invalid master encryption key length.');
  }
  const body = stored.slice(ENVELOPE_PREFIX.length);
  const parts = body.split(':');
  if (parts.length !== 3) {
    throw new Error('Malformed encrypted database record.');
  }
  const [ivHex, tagHex, ciphertextB64] = parts;
  const iv = Buffer.from(ivHex, 'hex');
  const tag = Buffer.from(tagHex, 'hex');
  const ciphertext = Buffer.from(ciphertextB64, 'base64');
  if (iv.length !== 12 || tag.length !== 16) {
    throw new Error('Corrupted encryption envelope parameters.');
  }
  const decipher = crypto.createDecipheriv('aes-256-gcm', masterKey, iv);
  decipher.setAuthTag(tag);
  const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return plain.toString('utf8');
}

/**
 * Creates a file-backed CSPRNG master key provider for Node/dev/test runtimes
 * with strict 0600 file permissions (no hardcoded keys). On Electron Windows desktop,
 * `main.ts` passes a Windows DPAPI / `safeStorage`-wrapped key provider instead.
 */
export function createLocalKeyProvider(keyDir?: string): EncryptionKeyProvider {
  const envKey = process.env.DUKAAN_MASTER_KEY?.trim();
  if (envKey) {
    const buf = /^[a-f0-9]{64}$/i.test(envKey)
      ? Buffer.from(envKey, 'hex')
      : Buffer.from(envKey, 'base64');
    if (buf.length === KEY_BYTES) {
      return {
        getKey: () => Buffer.from(buf),
        source: 'env_key',
      };
    }
  }

  if (!keyDir) {
    const memKey = crypto.randomBytes(KEY_BYTES);
    return {
      getKey: () => Buffer.from(memKey),
      source: 'ephemeral_memory',
    };
  }

  const resolvedDir = path.resolve(keyDir);
  fs.mkdirSync(resolvedDir, { recursive: true });
  const keyFile = path.join(resolvedDir, 'master.key');

  let keyBuf: Buffer;
  if (fs.existsSync(keyFile)) {
    const raw = fs.readFileSync(keyFile, 'utf8').trim();
    const parsed = Buffer.from(raw, 'hex');
    if (parsed.length !== KEY_BYTES) {
      throw new Error('Local database master key file is invalid or corrupted.');
    }
    keyBuf = parsed;
  } else {
    keyBuf = crypto.randomBytes(KEY_BYTES);
    fs.writeFileSync(keyFile, keyBuf.toString('hex'), { encoding: 'utf8', mode: 0o600 });
    try {
      fs.chmodSync(keyFile, 0o600);
    } catch {
      // chmod may be a no-op on Windows filesystems
    }
  }

  return {
    getKey: () => Buffer.from(keyBuf),
    source: 'local_protected_keyfile',
  };
}

export function sha256Hex(input: string): string {
  return crypto.createHash('sha256').update(input, 'utf8').digest('hex');
}

/**
 * Computes the chained audit hash so unauthorized offline edits to audit logs are detectable.
 */
export function computeAuditHash(params: {
  prevHash: string;
  id: string;
  ownerId: string;
  actorId: string;
  action: string;
  severity: string;
  summary: string;
  createdAtIso: string;
}): string {
  const payload = [
    params.prevHash,
    params.id,
    params.ownerId,
    params.actorId,
    params.action,
    params.severity,
    params.summary,
    params.createdAtIso,
  ].join('|');
  return sha256Hex(payload);
}

/**
 * Encrypts a complete offline backup payload with Argon2id key derivation + AES-256-GCM
 * and includes a SHA-256 integrity checksum. Never uploaded anywhere.
 */
export async function encryptBackupPayload(params: {
  plaintextJson: string;
  passphrase: string;
  appVersion: string;
  shopName: string;
}): Promise<BackupEnvelopeV1> {
  if (!params.passphrase || params.passphrase.length < 8) {
    throw new Error('Backup passphrase must be at least 8 characters.');
  }
  const salt = crypto.randomBytes(16);
  const derivedKeyHex = await argon2id({
    password: params.passphrase,
    salt,
    parallelism: ARGON2_PARALLELISM,
    iterations: ARGON2_ITERATIONS,
    memorySize: ARGON2_MEMORY_KB,
    hashLength: KEY_BYTES,
    outputType: 'hex',
  });
  const key = Buffer.from(derivedKeyHex, 'hex');
  const iv = crypto.randomBytes(12);
  const checksumSha256 = sha256Hex(params.plaintextJson);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(params.plaintextJson, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  key.fill(0);

  return {
    format: BACKUP_FORMAT_MAGIC,
    kdf: 'argon2id',
    saltHex: salt.toString('hex'),
    memorySize: ARGON2_MEMORY_KB,
    iterations: ARGON2_ITERATIONS,
    parallelism: ARGON2_PARALLELISM,
    ivHex: iv.toString('hex'),
    tagHex: tag.toString('hex'),
    ciphertextBase64: encrypted.toString('base64'),
    checksumSha256,
    createdAtIso: new Date().toISOString(),
    appVersion: params.appVersion.slice(0, 32),
    shopName: params.shopName.slice(0, 120),
  };
}

/**
 * Decrypts and integrity-verifies an encrypted `.dkbak` backup envelope.
 */
export async function decryptBackupPayload(
  rawJson: string,
  passphrase: string
): Promise<{ plaintextJson: string; metadata: Omit<BackupEnvelopeV1, 'ciphertextBase64'> }> {
  if (!passphrase) {
    throw new Error('Enter the backup passphrase to restore this encrypted backup.');
  }
  let parsed: BackupEnvelopeV1;
  try {
    parsed = JSON.parse(rawJson) as BackupEnvelopeV1;
  } catch {
    throw new Error('Backup file is not valid JSON or is corrupted.');
  }
  if (parsed?.format !== BACKUP_FORMAT_MAGIC || parsed.kdf !== 'argon2id') {
    throw new Error('Unsupported or tampered backup file format.');
  }
  if (
    !parsed.saltHex ||
    !parsed.ivHex ||
    !parsed.tagHex ||
    !parsed.ciphertextBase64 ||
    !parsed.checksumSha256
  ) {
    throw new Error('Encrypted backup file is missing required fields.');
  }

  const salt = Buffer.from(parsed.saltHex, 'hex');
  const iv = Buffer.from(parsed.ivHex, 'hex');
  const tag = Buffer.from(parsed.tagHex, 'hex');
  const ciphertext = Buffer.from(parsed.ciphertextBase64, 'base64');

  const derivedKeyHex = await argon2id({
    password: passphrase,
    salt,
    parallelism: Math.max(1, Math.min(4, Number(parsed.parallelism) || 1)),
    iterations: Math.max(1, Math.min(10, Number(parsed.iterations) || ARGON2_ITERATIONS)),
    memorySize: Math.max(8 * 1024, Math.min(128 * 1024, Number(parsed.memorySize) || ARGON2_MEMORY_KB)),
    hashLength: KEY_BYTES,
    outputType: 'hex',
  });
  const key = Buffer.from(derivedKeyHex, 'hex');

  let plaintextJson: string;
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    plaintextJson = plain.toString('utf8');
  } catch {
    key.fill(0);
    throw new Error('Wrong backup passphrase or tampered backup file.');
  }
  key.fill(0);

  const actualHash = sha256Hex(plaintextJson);
  if (actualHash !== parsed.checksumSha256) {
    throw new Error('Backup integrity check failed (checksum mismatch).');
  }

  const { ciphertextBase64: _omit, ...metadata } = parsed;
  return { plaintextJson, metadata };
}

/**
 * Generates an automatic backup key encrypted at rest inside SQLite meta (used only for scheduled local auto-backups).
 */
export function encryptAutoBackupWithMasterKey(plaintextJson: string, masterKey: Buffer): string {
  const checksumSha256 = sha256Hex(plaintextJson);
  const envelope = encryptAtRest(plaintextJson, masterKey);
  return JSON.stringify({
    format: 'DUKAANAI_AUTO_BACKUP_V1',
    checksumSha256,
    createdAtIso: new Date().toISOString(),
    envelope,
  });
}

export function decryptAutoBackupWithMasterKey(rawJson: string, masterKey: Buffer): string {
  const parsed = JSON.parse(rawJson) as {
    format?: string;
    checksumSha256?: string;
    envelope?: string;
  };
  if (parsed?.format !== 'DUKAANAI_AUTO_BACKUP_V1' || !parsed.envelope || !parsed.checksumSha256) {
    throw new Error('Invalid automatic backup file format.');
  }
  const plaintext = decryptAtRest(parsed.envelope, masterKey);
  if (sha256Hex(plaintext) !== parsed.checksumSha256) {
    throw new Error('Automatic backup integrity verification failed.');
  }
  return plaintext;
}
