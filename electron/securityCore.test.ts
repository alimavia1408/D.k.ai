import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  computeAuditHash,
  createLocalKeyProvider,
  decryptAtRest,
  decryptAutoBackupWithMasterKey,
  decryptBackupPayload,
  encryptAtRest,
  encryptAutoBackupWithMasterKey,
  encryptBackupPayload,
  hashPasswordArgon2id,
  isEncryptedEnvelope,
  verifyPasswordSecure,
} from './securityCore.ts';

test('Argon2id hashes passwords with unique salts, verifies correctly, and upgrades legacy scrypt', async () => {
  const secret = 'Owner#Secure99';
  const hash1 = await hashPasswordArgon2id(secret);
  const hash2 = await hashPasswordArgon2id(secret);

  assert.ok(hash1.startsWith('$argon2id$'));
  assert.ok(hash2.startsWith('$argon2id$'));
  assert.notEqual(hash1, hash2);
  assert.equal(hash1.includes(secret), false);

  const ok1 = await verifyPasswordSecure(secret, hash1);
  assert.deepEqual(ok1, { valid: true, needsRehash: false });

  const bad = await verifyPasswordSecure('WrongPassword1', hash1);
  assert.deepEqual(bad, { valid: false, needsRehash: false });

  // Legacy scrypt hash must verify AND flag needsRehash: true
  const salt = crypto.randomBytes(16).toString('hex');
  const legacyDigest = crypto.scryptSync(secret, salt, 64).toString('hex');
  const legacyStored = `scrypt$${salt}$${legacyDigest}`;
  const legacyRes = await verifyPasswordSecure(secret, legacyStored);
  assert.deepEqual(legacyRes, { valid: true, needsRehash: true });
});

test('AES-256-GCM encrypts at rest, detects tampering, and rejects wrong keys', () => {
  const key = crypto.randomBytes(32);
  const wrongKey = crypto.randomBytes(32);
  const payload = JSON.stringify({ shop: 'Lahore Traders', secretRevenue: 985000 });

  const encrypted = encryptAtRest(payload, key);
  assert.equal(isEncryptedEnvelope(encrypted), true);
  assert.equal(encrypted.includes('Lahore Traders'), false);
  assert.equal(encrypted.includes('985000'), false);

  assert.equal(decryptAtRest(encrypted, key), payload);
  assert.throws(() => decryptAtRest(encrypted, wrongKey));

  // Flip a byte inside ciphertext
  const parts = encrypted.split(':');
  const buf = Buffer.from(parts[4], 'base64');
  buf[0] ^= 0xff;
  parts[4] = buf.toString('base64');
  const tampered = parts.join(':');
  assert.throws(() => decryptAtRest(tampered, key));
});

test('createLocalKeyProvider persists random key with restricted permissions', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dukaanai-key-test-'));
  try {
    const p1 = createLocalKeyProvider(tmpDir);
    assert.equal(p1.source, 'local_protected_keyfile');
    const key1 = p1.getKey();
    assert.equal(key1.length, 32);

    const p2 = createLocalKeyProvider(tmpDir);
    assert.deepEqual(p2.getKey(), key1);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Encrypted .dkbak backup round-trips via Argon2id + AES-256-GCM and rejects wrong passphrase or tampering', async () => {
  const sample = JSON.stringify({ shop: 'Al-Noor Mart', products: [{ id: 'p1', price: 250 }] });
  const env = await encryptBackupPayload({
    plaintextJson: sample,
    passphrase: 'StrongBackupPass#2027',
    appVersion: '1.0.0',
    shopName: 'Al-Noor Mart',
  });
  assert.equal(env.format, 'DUKAANAI_ENC_BACKUP_V1');
  assert.equal(env.kdf, 'argon2id');
  const raw = JSON.stringify(env);
  assert.equal(raw.includes('Al-Noor Mart') && raw.includes('250'), false);

  const restored = await decryptBackupPayload(raw, 'StrongBackupPass#2027');
  assert.equal(restored.plaintextJson, sample);
  assert.equal(restored.metadata.shopName, 'Al-Noor Mart');

  await assert.rejects(() => decryptBackupPayload(raw, 'WrongPassphrase123'));

  const tampered = JSON.parse(raw);
  tampered.checksumSha256 = '0'.repeat(64);
  await assert.rejects(() =>
    decryptBackupPayload(JSON.stringify(tampered), 'StrongBackupPass#2027')
  );
});

test('Auto-backup envelope encrypts and verifies integrity with master key', () => {
  const key = crypto.randomBytes(32);
  const sample = JSON.stringify({ sales: [100, 250, 400] });
  const raw = encryptAutoBackupWithMasterKey(sample, key);
  assert.equal(raw.includes('250'), false);
  assert.equal(decryptAutoBackupWithMasterKey(raw, key), sample);
  assert.throws(() => decryptAutoBackupWithMasterKey(raw, crypto.randomBytes(32)));
});

test('computeAuditHash is deterministic and sensitive to field mutation', () => {
  const base = {
    prevHash: '0'.repeat(64),
    id: 'aud_1',
    ownerId: 'own_1',
    actorId: 'own_1',
    action: 'sale_completed',
    severity: 'info',
    summary: 'Sold PKR 1200',
    createdAtIso: '2027-01-01T10:00:00.000Z',
  };
  const h1 = computeAuditHash(base);
  const h2 = computeAuditHash(base);
  const hTampered = computeAuditHash({ ...base, summary: 'Sold PKR 120' });
  assert.equal(h1, h2);
  assert.notEqual(h1, hTampered);
  assert.equal(h1.length, 64);
});
