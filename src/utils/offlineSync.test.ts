import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyPendingOutboxToProducts,
  classifySyncError,
  computeBackupChecksum,
  computeSyncSummary,
  createBackupFile,
  formatOfflineReceiptNumber,
  mergeInvoicesWithOutbox,
  mergeOutboxPreservingUnsynced,
  mergeSalesWithOutbox,
  mergeTransactionsWithOutbox,
  parseAndValidateBackup,
  type OutboxItem,
  type WorkspaceSnapshot,
} from './offlineSync';
import type { InvoiceRecord, PosSaleRecord, ProductRecord, TransactionRecord } from '../types';

function makeProduct(overrides: Partial<ProductRecord> = {}): ProductRecord {
  return {
    id: 'prod_rice',
    ownerId: 'ws_1',
    name: 'Super Basmati Rice 5kg',
    sku: 'RIC-5KG',
    barcode: '8961001001014',
    category: 'Grocery',
    qrCode: 'QR-RIC-5KG',
    purchasePricePkr: 1500,
    sellingPricePkr: 1850,
    quantity: 10,
    lowStockThreshold: 3,
    ...overrides,
  };
}

function makePosOutboxItem(overrides: Partial<OutboxItem & { type: 'pos_sale' }> = {}): OutboxItem & { type: 'pos_sale' } {
  const id = overrides.id ?? 'req_001';
  return {
    id,
    workspaceId: 'ws_1',
    type: 'pos_sale',
    status: 'pending',
    createdAtIso: '2026-12-30T10:00:00.000Z',
    updatedAtIso: '2026-12-30T10:00:00.000Z',
    attempts: 0,
    deviceId: 'DEV-AAAA',
    deviceName: 'Counter 1',
    localCode: 'OFF-20261230-AAAA-0001',
    payload: {
      clientRequestId: id,
      items: [
        {
          productId: 'prod_rice',
          name: 'Super Basmati Rice 5kg',
          sku: 'RIC-5KG',
          unitPricePkr: 1850,
          purchasePricePkr: 1500,
          quantity: 2,
          totalPkr: 3700,
        },
      ],
      subtotalPkr: 3700,
      discountPkr: 0,
      taxRatePercent: 0,
      taxPkr: 0,
      totalPkr: 3700,
      paymentMethod: 'cash',
      amountTenderedPkr: 4000,
      changeDuePkr: 300,
      customerName: 'Walk-in Customer',
      date: '2026-12-30',
      timeText: '10:00 AM',
      notes: '',
    },
    ...overrides,
  };
}

test('formatOfflineReceiptNumber produces distinct device-scoped codes for two offline terminals', () => {
  const devA = formatOfflineReceiptNumber('DEV-1A2B3C', '2026-12-30', 1);
  const devB = formatOfflineReceiptNumber('DEV-9X8Y7Z', '2026-12-30', 1);
  assert.equal(devA, 'OFF-20261230-2B3C-0001');
  assert.equal(devB, 'OFF-20261230-8Y7Z-0001');
  assert.notEqual(devA, devB);
  assert.equal(formatOfflineReceiptNumber('DEV-1A2B3C', '2026-12-30', 12), 'OFF-20261230-2B3C-0012');
});

test('applyPendingOutboxToProducts decrements only unsynced sales and never double-decrements synced ones', () => {
  const base = [makeProduct({ quantity: 10 })];
  const outbox: OutboxItem[] = [
    makePosOutboxItem({ id: 'req_pending', status: 'pending' }), // -2
    makePosOutboxItem({ id: 'req_conflict', status: 'conflict' }), // -2
    makePosOutboxItem({ id: 'req_error', status: 'error' }), // -2
    makePosOutboxItem({ id: 'req_synced', status: 'synced', syncedCode: 'DKN-20261230-000001' }), // ignored
  ];
  const adjusted = applyPendingOutboxToProducts(base, outbox);
  assert.equal(adjusted[0].quantity, 4);
  assert.equal(base[0].quantity, 10, 'does not mutate input products array');
});

test('mergeSalesWithOutbox deduplicates strictly by clientRequestId and id', () => {
  const cloudSales: PosSaleRecord[] = [
    {
      id: 'req_1',
      ownerId: 'ws_1',
      receiptNumber: 'DKN-20261230-000001',
      clientRequestId: 'req_1',
      items: [],
      subtotalPkr: 100,
      discountPkr: 0,
      taxRatePercent: 0,
      taxPkr: 0,
      totalPkr: 100,
      paymentMethod: 'cash',
      amountTenderedPkr: 100,
      changeDuePkr: 0,
      customerName: 'Ali',
      date: '2026-12-30',
      timeText: '09:00 AM',
      notes: '',
    },
  ];
  const outbox: OutboxItem[] = [
    makePosOutboxItem({ id: 'req_1', status: 'pending' }), // duplicate of cloud sale
    makePosOutboxItem({ id: 'req_2', status: 'synced' }), // already synced
    makePosOutboxItem({ id: 'req_3', status: 'pending', localCode: 'OFF-20261230-AAAA-0003' }),
  ];
  const merged = mergeSalesWithOutbox(cloudSales, outbox);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].clientRequestId, 'req_3');
  assert.equal(merged[0].receiptNumber, 'OFF-20261230-AAAA-0003');
  assert.equal(merged[0].syncStatus, 'pending');
  assert.equal(merged[1].receiptNumber, 'DKN-20261230-000001');
});

test('mergeInvoicesWithOutbox deduplicates by id and case-insensitive invoiceNumber', () => {
  const cloud: InvoiceRecord[] = [
    {
      id: 'inv_1',
      ownerId: 'ws_1',
      invoiceNumber: 'INV-2026-0001',
      customerName: 'Sara',
      customerPhone: '',
      customerAddress: '',
      items: [],
      subtotalPkr: 500,
      discountPkr: 0,
      taxPkr: 0,
      deliveryPkr: 0,
      totalPkr: 500,
      status: 'unpaid',
      paymentMethod: 'cash',
      issueDate: '2026-12-30',
      notes: '',
    },
  ];
  const outbox: OutboxItem[] = [
    {
      id: 'inv_dup_num',
      workspaceId: 'ws_1',
      type: 'invoice_create',
      status: 'pending',
      createdAtIso: '2026-12-30T10:00:00.000Z',
      updatedAtIso: '2026-12-30T10:00:00.000Z',
      attempts: 0,
      deviceId: 'DEV-AAAA',
      deviceName: 'Counter 1',
      localCode: 'inv-2026-0001',
      payload: {
        id: 'inv_dup_num',
        invoiceNumber: 'inv-2026-0001',
        customerName: 'Sara',
        customerPhone: '',
        customerAddress: '',
        items: [],
        subtotalPkr: 500,
        discountPkr: 0,
        taxPkr: 0,
        deliveryPkr: 0,
        totalPkr: 500,
        status: 'unpaid',
        paymentMethod: 'cash',
        issueDate: '2026-12-30',
        notes: '',
      },
    },
    {
      id: 'inv_new',
      workspaceId: 'ws_1',
      type: 'invoice_create',
      status: 'pending',
      createdAtIso: '2026-12-30T10:05:00.000Z',
      updatedAtIso: '2026-12-30T10:05:00.000Z',
      attempts: 0,
      deviceId: 'DEV-AAAA',
      deviceName: 'Counter 1',
      localCode: 'INV-2026-0002',
      payload: {
        id: 'inv_new',
        invoiceNumber: 'INV-2026-0002',
        customerName: 'Bilal',
        customerPhone: '',
        customerAddress: '',
        items: [],
        subtotalPkr: 1000,
        discountPkr: 0,
        taxPkr: 0,
        deliveryPkr: 0,
        totalPkr: 1000,
        status: 'paid',
        paymentMethod: 'cash',
        issueDate: '2026-12-30',
        notes: '',
      },
    },
  ];
  const merged = mergeInvoicesWithOutbox(cloud, outbox);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].invoiceNumber, 'INV-2026-0002');
  assert.equal(merged[1].invoiceNumber, 'INV-2026-0001');
});

test('mergeTransactionsWithOutbox adds pending offline sale & expense entries without duplicates', () => {
  const cloudTx: TransactionRecord[] = [
    {
      id: 'tx_existing',
      ownerId: 'ws_1',
      type: 'sale',
      title: 'Existing',
      category: 'POS Counter Sale',
      amountPkr: 3700,
      paymentMethod: 'cash',
      date: '2026-12-30',
      notes: '',
    },
  ];
  const outbox: OutboxItem[] = [
    makePosOutboxItem({ id: 'existing', status: 'pending' }), // matches tx_existing
    makePosOutboxItem({ id: 'fresh', status: 'pending', localCode: 'OFF-20261230-AAAA-0002' }),
    {
      id: 'exp_1',
      workspaceId: 'ws_1',
      type: 'expense_add',
      status: 'pending',
      createdAtIso: '2026-12-30T11:00:00.000Z',
      updatedAtIso: '2026-12-30T11:00:00.000Z',
      attempts: 0,
      deviceId: 'DEV-AAAA',
      deviceName: 'Counter 1',
      localCode: 'EXP-1',
      payload: {
        id: 'exp_1',
        type: 'expense',
        title: 'Electricity Bill',
        category: 'Utilities',
        amountPkr: 2500,
        paymentMethod: 'cash',
        date: '2026-12-30',
        notes: '',
      },
    },
  ];
  const merged = mergeTransactionsWithOutbox(cloudTx, outbox);
  assert.equal(merged.length, 3);
  assert.ok(merged.some((t) => t.id === 'tx_fresh'));
  assert.ok(merged.some((t) => t.id === 'exp_1'));
});

test('classifySyncError separates duplicates, conflicts, and transient network drops', () => {
  assert.equal(classifySyncError(new Error('Document already exists')).kind, 'duplicate');
  assert.equal(classifySyncError(new Error('Insufficient stock for Rice')).kind, 'conflict');
  assert.equal(classifySyncError(new Error('Product "Tea" is no longer in your catalog.')).kind, 'conflict');
  assert.equal(classifySyncError(new Error('Failed to fetch')).kind, 'transient');
  assert.equal(classifySyncError(new Error('unavailable: client is offline')).kind, 'transient');
});

test('computeSyncSummary reflects priority states and accurate unsynced counts', () => {
  const pending = makePosOutboxItem({ id: 'p1', status: 'pending' });
  const conflict = makePosOutboxItem({ id: 'c1', status: 'conflict' });
  const error = makePosOutboxItem({ id: 'e1', status: 'error' });
  const synced = makePosOutboxItem({ id: 's1', status: 'synced' });

  const offline = computeSyncSummary({ isOnline: false, isSyncing: false, outbox: [pending, synced], lastSyncedAt: null });
  assert.equal(offline.state, 'offline');
  assert.equal(offline.pendingCount, 1);
  assert.equal(offline.unsyncedCount, 1);
  assert.equal(offline.syncedCount, 1);

  const syncing = computeSyncSummary({ isOnline: true, isSyncing: true, outbox: [conflict, pending], lastSyncedAt: null });
  assert.equal(syncing.state, 'syncing');

  const withConflict = computeSyncSummary({ isOnline: true, isSyncing: false, outbox: [conflict, error, pending], lastSyncedAt: null });
  assert.equal(withConflict.state, 'conflict');
  assert.equal(withConflict.unsyncedCount, 3);

  const clean = computeSyncSummary({ isOnline: true, isSyncing: false, outbox: [synced], lastSyncedAt: '2026-12-30T10:00:00.000Z' });
  assert.equal(clean.state, 'synced');
  assert.equal(clean.unsyncedCount, 0);
});

test('createBackupFile and parseAndValidateBackup round-trip and reject tampered or stripped files', () => {
  const snapshot: WorkspaceSnapshot = {
    workspaceId: 'ws_1',
    savedAtIso: '2026-12-30T10:00:00.000Z',
    profile: null,
    products: [makeProduct()],
    movements: [],
    customers: [],
    loyaltyTransactions: [],
    suppliers: [],
    purchases: [],
    supplierPayments: [],
    posSales: [],
    refunds: [],
    transactions: [],
    invoices: [],
    shifts: [],
  };
  const backup = createBackupFile({
    workspaceId: 'ws_1',
    deviceId: 'DEV-AAAA',
    deviceName: 'Counter 1',
    snapshot,
    outbox: [makePosOutboxItem({ id: 'b1' })],
  });
  const parsed = parseAndValidateBackup(JSON.stringify(backup));
  assert.equal(parsed.checksum, backup.checksum);
  assert.equal(parsed.outbox.length, 1);
  assert.equal(computeBackupChecksum('hello'), computeBackupChecksum('hello'));

  const tampered = { ...backup, deviceName: 'Tampered PC' };
  assert.throws(() => parseAndValidateBackup(JSON.stringify(tampered)), /integrity check failed/i);

  const stripped: Record<string, unknown> = { ...backup };
  delete stripped.checksum;
  assert.throws(() => parseAndValidateBackup(JSON.stringify(stripped)), /checksum is missing/i);
  assert.throws(() => parseAndValidateBackup('not-json'), /not valid JSON/i);
});

test('mergeOutboxPreservingUnsynced never deletes or overwrites unsynced local sales or downgrades synced ones', () => {
  const localPending = makePosOutboxItem({ id: 'sale_local_unsynced', status: 'pending', updatedAtIso: '2026-12-30T12:00:00.000Z' });
  const localSynced = makePosOutboxItem({ id: 'sale_already_synced', status: 'synced', syncedCode: 'DKN-20261230-000001' });

  const backupClaimsSynced = makePosOutboxItem({ id: 'sale_local_unsynced', status: 'synced', syncedCode: 'DKN-OLD' });
  const backupClaimsPending = makePosOutboxItem({ id: 'sale_already_synced', status: 'pending' });
  const backupExtra = makePosOutboxItem({ id: 'sale_from_backup', status: 'pending' });

  const merged = mergeOutboxPreservingUnsynced(
    [localPending, localSynced],
    [backupClaimsSynced, backupClaimsPending, backupExtra]
  );

  assert.equal(merged.length, 3);
  assert.equal(merged.find((i) => i.id === 'sale_local_unsynced')?.status, 'pending');
  assert.equal(merged.find((i) => i.id === 'sale_already_synced')?.status, 'synced');
  assert.equal(merged.find((i) => i.id === 'sale_from_backup')?.status, 'pending');
});
