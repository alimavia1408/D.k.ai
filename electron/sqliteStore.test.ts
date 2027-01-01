import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { createLocalKeyProvider, hashPasswordArgon2id, verifyPasswordSecure } from './securityCore.ts';
import { DukaanSqliteStore } from './sqliteStore.ts';

function withTempStoreDir(fn: (dir: string, dbPath: string) => void | Promise<void>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dukaanai-sqlite-test-'));
  const dbPath = path.join(dir, 'dukaanai.sqlite');
  const cleanup = () => fs.rmSync(dir, { recursive: true, force: true });
  try {
    const res = fn(dir, dbPath);
    if (res instanceof Promise) {
      return res.finally(cleanup);
    }
    cleanup();
  } catch (err) {
    cleanup();
    throw err;
  }
}

test('SQLite store encrypts snapshots at rest and persists across full restart', () => {
  withTempStoreDir((dir, dbPath) => {
    const keyProvider = createLocalKeyProvider(dir);
    const store1 = new DukaanSqliteStore(dbPath, keyProvider);
    store1.setMeta('device_id', 'DEV-WIN-01');
    store1.saveWorkspaceSnapshot({
      workspaceId: 'shop_alpha',
      products: [{ id: 'p1', name: 'SecretBasmatiRice99', sellingPricePkr: 1450, quantity: 10 }],
      posSales: [{ id: 's1', receiptNumber: 'OFF-20261231-0001', totalPkr: 1450 }],
      refunds: [],
      invoices: [],
    });
    store1.upsertOutboxItem({
      id: 'out_001',
      workspaceId: 'shop_alpha',
      type: 'pos_sale',
      status: 'pending',
      createdAtIso: '2026-12-31T08:00:00.000Z',
      payload: { receiptNumber: 'OFF-20261231-0001', totalPkr: 1450 },
    });
    assert.equal(store1.nextOfflineSequence('shop_alpha', '2026-12-31'), 1);
    assert.equal(store1.nextOfflineSequence('shop_alpha', '2026-12-31'), 2);
    store1.close();

    // Verify raw SQLite snapshot column is encrypted (no plaintext product name on disk)
    const rawDb = new DatabaseSync(dbPath);
    const rawRow = rawDb
      .prepare('SELECT payload_json FROM snapshots WHERE workspace_id = ?')
      .get('shop_alpha') as { payload_json: string };
    rawDb.close();
    assert.ok(rawRow.payload_json.startsWith('enc:v1:'));
    assert.equal(rawRow.payload_json.includes('SecretBasmatiRice99'), false);

    // Reopen database with same key provider to simulate Windows app restart
    const store2 = new DukaanSqliteStore(dbPath, createLocalKeyProvider(dir));
    assert.equal(store2.getMeta('device_id', ''), 'DEV-WIN-01');
    const snap = store2.loadWorkspaceSnapshot('shop_alpha');
    assert.ok(snap);
    assert.equal((snap.products as Array<{ name: string }>)[0].name, 'SecretBasmatiRice99');
    const outbox = store2.listOutboxItems('shop_alpha');
    assert.equal(outbox.length, 1);
    assert.equal(outbox[0].status, 'pending');
    assert.equal(store2.nextOfflineSequence('shop_alpha', '2026-12-31'), 3);
    store2.close();
  });
});

test('SQLite store strictly isolates shops and never deletes unsynchronized records', () => {
  withTempStoreDir((dir, dbPath) => {
    const store = new DukaanSqliteStore(dbPath, createLocalKeyProvider(dir));
    store.upsertOutboxItem({
      id: 'a_pending',
      workspaceId: 'shop_a',
      type: 'pos_sale',
      status: 'pending',
      createdAtIso: '2026-12-31T08:00:00.000Z',
    });
    store.upsertOutboxItem({
      id: 'a_synced',
      workspaceId: 'shop_a',
      type: 'pos_sale',
      status: 'synced',
      createdAtIso: '2026-12-31T08:01:00.000Z',
    });
    store.upsertOutboxItem({
      id: 'b_pending',
      workspaceId: 'shop_b',
      type: 'pos_sale',
      status: 'pending',
      createdAtIso: '2026-12-31T08:02:00.000Z',
    });

    assert.equal(store.listOutboxItems('shop_a').length, 2);
    assert.equal(store.listOutboxItems('shop_b').length, 1);
    assert.equal(store.clearSyncedOutboxItems('shop_a'), 1);
    assert.equal(store.listOutboxItems('shop_a').length, 1);
    assert.equal(store.listOutboxItems('shop_a')[0].id, 'a_pending');
    store.replaceOutboxForWorkspace('shop_a', []);
    assert.equal(store.listOutboxItems('shop_a').length, 1);

    const stats = store.getStats('shop_a');
    assert.equal(stats.unsyncedOutbox, 1);
    assert.equal(stats.syncedOutbox, 0);
    store.close();
  });
});

test('SQLite store handles Argon2id local_users, brute-force lockouts, and owner unlock', async () => {
  await withTempStoreDir(async (dir, dbPath) => {
    const store = new DukaanSqliteStore(dbPath, createLocalKeyProvider(dir));
    const pwHash = await hashPasswordArgon2id('Cashier@123');
    store.upsertLocalUser({
      id: 'emp_01',
      ownerId: 'own_01',
      username: 'cashier1',
      name: 'Ahmed Khan',
      email: 'ahmed@example.local',
      role: 'employee',
      active: true,
      permissions: { pos: true },
      passwordHash: pwHash,
      passwordVersion: 1,
      contactPhone: '0300-5551234',
    });

    const user = store.getLocalUserByUsername('cashier1');
    assert.ok(user);
    assert.equal(user.contactPhone, '0300-5551234');
    assert.equal((await verifyPasswordSecure('Cashier@123', user.passwordHash)).valid, true);

    // Raw DB phone column must be encrypted
    const rawDb = new DatabaseSync(dbPath);
    const rawUser = rawDb
      .prepare('SELECT contact_phone FROM local_users WHERE id = ?')
      .get('emp_01') as { contact_phone: string };
    rawDb.close();
    assert.ok(rawUser.contact_phone.startsWith('enc:v1:'));
    assert.equal(rawUser.contact_phone.includes('0300-5551234'), false);

    // Simulate 5 failed logins → escalating lockout
    let lockState = store.recordLoginFailure('emp_01', 3, 5);
    assert.equal(lockState.isLocked, false);
    lockState = store.recordLoginFailure('emp_01', 3, 5);
    assert.equal(lockState.isLocked, false);
    lockState = store.recordLoginFailure('emp_01', 3, 5);
    assert.equal(lockState.isLocked, true);
    assert.ok(lockState.lockedUntilIso);

    // Owner unlocks user
    store.unlockLocalUser('emp_01', 'own_01');
    const afterUnlock = store.getLocalUserById('emp_01');
    assert.equal(afterUnlock?.failedAttempts, 0);
    assert.equal(afterUnlock?.lockedUntilIso, '');
    store.close();
  });
});

test('SQLite hash-chained security audit log detects direct offline tampering', () => {
  withTempStoreDir((dir, dbPath) => {
    const store = new DukaanSqliteStore(dbPath, createLocalKeyProvider(dir));
    store.appendAuditLog({
      ownerId: 'own_01',
      actorId: 'own_01',
      actorName: 'Owner',
      actorUsername: 'owner',
      actorRole: 'owner',
      action: 'owner_created',
      targetType: 'auth',
      severity: 'info',
      summary: 'Created owner account',
    });
    store.appendAuditLog({
      ownerId: 'own_01',
      actorId: 'own_01',
      actorName: 'Owner',
      actorUsername: 'owner',
      actorRole: 'owner',
      action: 'sale_completed',
      targetType: 'pos',
      severity: 'info',
      summary: 'Completed sale Rs. 2,500',
    });

    const checkOk = store.verifyAuditLogIntegrity('own_01');
    assert.equal(checkOk.valid, true);
    assert.equal(checkOk.checkedCount, 2);
    store.close();

    // Tamper directly with raw SQLite row
    const rawDb = new DatabaseSync(dbPath);
    rawDb
      .prepare('UPDATE security_audit_logs SET summary = ? WHERE action = ?')
      .run('Completed sale Rs. 25', 'sale_completed');
    rawDb.close();

    const reopened = new DukaanSqliteStore(dbPath, createLocalKeyProvider(dir));
    const checkTampered = reopened.verifyAuditLogIntegrity('own_01');
    assert.equal(checkTampered.valid, false);
    assert.ok(checkTampered.brokenAtId);
    reopened.close();
  });
});

test('SQLite store rejects malformed keys and handles deduplication via upsert', () => {
  withTempStoreDir((dir, dbPath) => {
    const store = new DukaanSqliteStore(dbPath, createLocalKeyProvider(dir));
    assert.throws(() => store.getMeta('../bad key; DROP TABLE meta;--', null));
    assert.throws(() => store.listOutboxItems('invalid space id'));
    store.upsertOutboxItem({
      id: 'dup_01',
      workspaceId: 'shop_x',
      type: 'pos_sale',
      status: 'pending',
      createdAtIso: '2026-12-31T08:00:00.000Z',
    });
    store.upsertOutboxItem({
      id: 'dup_01',
      workspaceId: 'shop_x',
      type: 'pos_sale',
      status: 'synced',
      createdAtIso: '2026-12-31T08:00:00.000Z',
    });
    assert.equal(store.listOutboxItems('shop_x').length, 1);
    assert.equal(store.listOutboxItems('shop_x')[0].status, 'synced');
    store.close();
  });
});
