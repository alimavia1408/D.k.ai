import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { DukaanSqliteStore } from './sqliteStore.ts';

function withTempDbPath(fn: (dbPath: string) => void) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dukaanai-sqlite-test-'));
  const dbPath = path.join(dir, 'dukaanai.sqlite');
  try {
    fn(dbPath);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('SQLite store persists snapshots, outbox sales, and settings across full restart', () => {
  withTempDbPath((dbPath) => {
    const store1 = new DukaanSqliteStore(dbPath);
    store1.setMeta('device_id', 'DEV-WIN-01');
    store1.saveWorkspaceSnapshot({
      workspaceId: 'shop_alpha',
      products: [{ id: 'p1', name: 'Basmati Rice 5kg', sellingPricePkr: 1450, quantity: 10 }],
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
    const seq1 = store1.nextOfflineSequence('shop_alpha', '2026-12-31');
    const seq2 = store1.nextOfflineSequence('shop_alpha', '2026-12-31');
    assert.equal(seq1, 1);
    assert.equal(seq2, 2);
    store1.close();

    // Reopen database to simulate restarting the Windows desktop app
    const store2 = new DukaanSqliteStore(dbPath);
    assert.equal(store2.getMeta('device_id', ''), 'DEV-WIN-01');
    const snap = store2.loadWorkspaceSnapshot('shop_alpha');
    assert.ok(snap);
    assert.equal((snap.products as unknown[]).length, 1);
    const outbox = store2.listOutboxItems('shop_alpha');
    assert.equal(outbox.length, 1);
    assert.equal(outbox[0].status, 'pending');
    assert.equal(store2.nextOfflineSequence('shop_alpha', '2026-12-31'), 3);
    store2.close();
  });
});

test('SQLite store strictly isolates shops and never deletes unsynchronized records', () => {
  withTempDbPath((dbPath) => {
    const store = new DukaanSqliteStore(dbPath);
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

    // Clear synced removes ONLY synced items for shop_a
    const removed = store.clearSyncedOutboxItems('shop_a');
    assert.equal(removed, 1);
    assert.equal(store.listOutboxItems('shop_a').length, 1);
    assert.equal(store.listOutboxItems('shop_a')[0].id, 'a_pending');
    assert.equal(store.listOutboxItems('shop_b').length, 1);

    // Replace outbox must preserve unsynced local records
    store.replaceOutboxForWorkspace('shop_a', []);
    assert.equal(store.listOutboxItems('shop_a').length, 1);
    assert.equal(store.listOutboxItems('shop_a')[0].id, 'a_pending');

    const stats = store.getStats('shop_a');
    assert.equal(stats.unsyncedOutbox, 1);
    assert.equal(stats.syncedOutbox, 0);
    store.close();
  });
});

test('SQLite store rejects malformed keys and handles deduplication via upsert', () => {
  withTempDbPath((dbPath) => {
    const store = new DukaanSqliteStore(dbPath);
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
    const list = store.listOutboxItems('shop_x');
    assert.equal(list.length, 1);
    assert.equal(list[0].status, 'synced');
    store.close();
  });
});
