import type {
  CustomerRecord,
  InventoryMovementRecord,
  InvoiceRecord,
  LoyaltyTransactionRecord,
  PaymentMethod,
  PosSaleItem,
  PosSaleRecord,
  ProductRecord,
  PurchaseRecord,
  RefundRecord,
  ShiftRecord,
  ShopProfile,
  SupplierPaymentRecord,
  SupplierRecord,
  TransactionRecord,
} from '../types';

export type SyncBadgeState = 'synced' | 'offline' | 'syncing' | 'pending' | 'conflict' | 'error';

export type OutboxOperationType = 'pos_sale' | 'invoice_create' | 'expense_add';

export type OutboxStatus = 'pending' | 'syncing' | 'synced' | 'conflict' | 'error';

export interface OutboxPosSalePayload {
  clientRequestId: string;
  items: PosSaleItem[];
  totalLineItems?: number;
  totalQuantity?: number;
  subtotalPkr: number;
  discountPkr: number;
  discountType?: 'amount' | 'percent';
  rebateDiscountPkr?: number;
  cardDiscountPkr?: number;
  voucherDiscountPkr?: number;
  voucherCode?: string;
  rebateDetails?: string;
  taxRatePercent: number;
  taxPkr: number;
  salesTaxRatePercent?: number;
  salesTaxPkr?: number;
  posServiceChargeLabel?: string;
  posServiceChargePkr?: number;
  totalPkr: number;
  toBePaidPkr?: number;
  paymentMethod: PaymentMethod;
  paymentSplits?: { method: PaymentMethod; amountPkr: number }[];
  amountTenderedPkr: number;
  changeDuePkr: number;
  balanceDuePkr?: number;
  paymentStatus?: 'paid' | 'partial' | 'unpaid';
  customerId?: string;
  customerName: string;
  customerPhone?: string;
  loyaltyPointsEarned?: number;
  loyaltyPointsRedeemed?: number;
  loyaltyDiscountPkr?: number;
  staffId?: string;
  employeeCode?: string;
  staffName?: string;
  staffUsername?: string;
  shiftId?: string;
  date: string;
  timeText: string;
  notes: string;
}

export interface OutboxInvoicePayload {
  id: string;
  invoiceNumber: string;
  customerId?: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  items: InvoiceRecord['items'];
  subtotalPkr: number;
  discountPkr: number;
  taxPkr: number;
  deliveryPkr: number;
  totalPkr: number;
  status: 'unpaid' | 'paid';
  paymentMethod: PaymentMethod;
  issueDate: string;
  notes: string;
}

export interface OutboxExpensePayload {
  id: string;
  type: 'sale' | 'expense';
  title: string;
  category: string;
  amountPkr: number;
  paymentMethod: PaymentMethod;
  date: string;
  notes: string;
}

export type OutboxItem = {
  /** Equals clientRequestId / deterministic document ID for idempotency. */
  id: string;
  workspaceId: string;
  type: OutboxOperationType;
  status: OutboxStatus;
  createdAtIso: string;
  updatedAtIso: string;
  attempts: number;
  deviceId: string;
  deviceName: string;
  /** Device-scoped offline receipt/invoice code to prevent cross-device collisions. */
  localCode: string;
  /** Official server code assigned after successful cloud sync. */
  syncedCode?: string;
  lastError?: string;
  conflictReason?: string;
  allowNegativeStockOverride?: boolean;
} & (
  | { type: 'pos_sale'; payload: OutboxPosSalePayload }
  | { type: 'invoice_create'; payload: OutboxInvoicePayload }
  | { type: 'expense_add'; payload: OutboxExpensePayload }
);

export interface SyncSummary {
  state: SyncBadgeState;
  isOnline: boolean;
  isSyncing: boolean;
  pendingCount: number;
  conflictCount: number;
  errorCount: number;
  syncedCount: number;
  unsyncedCount: number;
  lastSyncedAt: string | null;
}

export interface WorkspaceSnapshot {
  workspaceId: string;
  savedAtIso: string;
  profile: ShopProfile | null;
  products: ProductRecord[];
  movements: InventoryMovementRecord[];
  customers: CustomerRecord[];
  loyaltyTransactions: LoyaltyTransactionRecord[];
  suppliers: SupplierRecord[];
  purchases: PurchaseRecord[];
  supplierPayments: SupplierPaymentRecord[];
  posSales: PosSaleRecord[];
  refunds: RefundRecord[];
  transactions: TransactionRecord[];
  invoices: InvoiceRecord[];
  shifts: ShiftRecord[];
}

export interface DukaanBackupFile {
  schemaVersion: 1;
  app: 'DukaanAI';
  exportedAtIso: string;
  workspaceId: string;
  deviceId: string;
  deviceName: string;
  snapshot: WorkspaceSnapshot;
  outbox: OutboxItem[];
  checksum: string;
}

export interface SyncErrorClassification {
  kind: 'duplicate' | 'conflict' | 'transient';
  message: string;
}

export function sanitizeDeviceShortCode(deviceId: string): string {
  const cleaned = deviceId.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return (cleaned.slice(-4) || 'DEV1').padStart(4, '0');
}

export function generateDeviceId(): string {
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  const ts = Date.now().toString(36).slice(-4).toUpperCase();
  return `DEV-${ts}${rand}`;
}

export function formatOfflineReceiptNumber(
  deviceId: string,
  dateIso: string,
  seq: number
): string {
  const datePart = dateIso.replace(/[^0-9]/g, '').slice(0, 8) || '00000000';
  const devPart = sanitizeDeviceShortCode(deviceId);
  const seqPart = String(Math.max(1, Math.floor(seq))).padStart(4, '0');
  return `OFF-${datePart}-${devPart}-${seqPart}`;
}

export function isNetworkLikeError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes('offline') ||
    msg.includes('network') ||
    msg.includes('failed to fetch') ||
    msg.includes('unavailable') ||
    msg.includes('timeout') ||
    msg.includes('deadline-exceeded') ||
    msg.includes('net::err') ||
    msg.includes('aborted') ||
    msg.includes('connection')
  );
}

export function classifySyncError(err: unknown): SyncErrorClassification {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();

  if (lower.includes('already exists') || lower.includes('already-exists') || lower.includes('duplicate')) {
    return { kind: 'duplicate', message: 'Already synchronized in cloud.' };
  }
  if (lower.includes('insufficient stock')) {
    return { kind: 'conflict', message: raw };
  }
  if (lower.includes('no longer in your catalog')) {
    return { kind: 'conflict', message: raw };
  }
  if (isNetworkLikeError(err)) {
    return {
      kind: 'transient',
      message: 'Waiting for a stable internet connection to retry automatically.',
    };
  }
  return {
    kind: 'transient',
    message: raw || 'Sync paused — will retry safely without losing data.',
  };
}

export function isUnsyncedOutboxItem(item: OutboxItem): boolean {
  return item.status !== 'synced';
}

export function computeSyncSummary(params: {
  isOnline: boolean;
  isSyncing: boolean;
  outbox: OutboxItem[];
  lastSyncedAt: string | null;
}): SyncSummary {
  let pendingCount = 0;
  let conflictCount = 0;
  let errorCount = 0;
  let syncedCount = 0;

  for (const item of params.outbox) {
    if (item.status === 'synced') syncedCount += 1;
    else if (item.status === 'conflict') conflictCount += 1;
    else if (item.status === 'error') errorCount += 1;
    else pendingCount += 1; // pending or syncing
  }

  const unsyncedCount = pendingCount + conflictCount + errorCount;

  let state: SyncBadgeState = 'synced';
  if (!params.isOnline) state = 'offline';
  else if (params.isSyncing) state = 'syncing';
  else if (conflictCount > 0) state = 'conflict';
  else if (errorCount > 0) state = 'error';
  else if (pendingCount > 0) state = 'pending';

  return {
    state,
    isOnline: params.isOnline,
    isSyncing: params.isSyncing,
    pendingCount,
    conflictCount,
    errorCount,
    syncedCount,
    unsyncedCount,
    lastSyncedAt: params.lastSyncedAt,
  };
}

/**
 * Applies unsynced offline POS sales onto the latest cloud product catalog so
 * stock displayed on this terminal never oversells items already sold offline.
 * Already-synced items are ignored because cloud stock already reflects them.
 */
export function applyPendingOutboxToProducts(
  baseProducts: ProductRecord[],
  outbox: OutboxItem[]
): ProductRecord[] {
  const pendingDec = new Map<string, number>();
  for (const item of outbox) {
    if (item.type !== 'pos_sale' || item.status === 'synced') continue;
    for (const line of item.payload.items) {
      pendingDec.set(line.productId, (pendingDec.get(line.productId) ?? 0) + line.quantity);
    }
  }
  if (pendingDec.size === 0) return baseProducts;
  return baseProducts.map((product) => {
    const dec = pendingDec.get(product.id);
    if (!dec) return product;
    return {
      ...product,
      quantity: product.quantity - dec,
    };
  });
}

export function buildLocalPosSaleFromOutbox(item: OutboxItem & { type: 'pos_sale' }): PosSaleRecord & {
  syncStatus?: OutboxStatus;
  offlineLocalCode?: string;
} {
  const p = item.payload;
  const totalPkr = p.totalPkr;
  const balanceDue = Math.max(
    0,
    p.balanceDuePkr ?? Math.max(0, totalPkr - p.amountTenderedPkr)
  );
  const paymentStatus: 'paid' | 'partial' | 'unpaid' =
    p.paymentStatus ??
    (totalPkr > 0 && balanceDue >= totalPkr
      ? 'unpaid'
      : balanceDue > 0
        ? 'partial'
        : 'paid');

  return {
    id: p.clientRequestId,
    ownerId: item.workspaceId,
    receiptNumber: item.syncedCode || item.localCode,
    clientRequestId: p.clientRequestId,
    items: p.items,
    totalLineItems: p.totalLineItems ?? p.items.length,
    totalQuantity: p.totalQuantity ?? p.items.reduce((sum, l) => sum + l.quantity, 0),
    subtotalPkr: p.subtotalPkr,
    discountPkr: p.discountPkr,
    discountType: p.discountType,
    rebateDiscountPkr: p.rebateDiscountPkr ?? 0,
    cardDiscountPkr: p.cardDiscountPkr ?? 0,
    voucherDiscountPkr: p.voucherDiscountPkr ?? 0,
    voucherCode: p.voucherCode,
    rebateDetails: p.rebateDetails,
    taxRatePercent: p.taxRatePercent,
    taxPkr: p.taxPkr,
    salesTaxRatePercent: p.salesTaxRatePercent ?? 0,
    salesTaxPkr: p.salesTaxPkr ?? 0,
    posServiceChargeLabel: p.posServiceChargeLabel,
    posServiceChargePkr: p.posServiceChargePkr ?? 0,
    totalPkr,
    toBePaidPkr: p.toBePaidPkr ?? totalPkr,
    paymentMethod: p.paymentMethod,
    paymentSplits: p.paymentSplits,
    amountTenderedPkr: p.amountTenderedPkr,
    changeDuePkr: p.changeDuePkr,
    balanceDuePkr: balanceDue,
    paymentStatus,
    customerId: p.customerId,
    customerName: p.customerName,
    customerPhone: p.customerPhone || '',
    loyaltyPointsEarned: p.loyaltyPointsEarned,
    loyaltyPointsRedeemed: p.loyaltyPointsRedeemed,
    loyaltyDiscountPkr: p.loyaltyDiscountPkr,
    staffId: p.staffId,
    employeeCode: p.employeeCode,
    staffName: p.staffName,
    staffUsername: p.staffUsername,
    shiftId: p.shiftId,
    date: p.date,
    timeText: p.timeText,
    notes: p.notes,
    syncStatus: item.status,
    offlineLocalCode: item.localCode,
  };
}

/**
 * Merges cloud POS sales with unsynced offline sales, deduplicating strictly by
 * clientRequestId so reconnecting or retrying never creates duplicate receipts.
 */
export function mergeSalesWithOutbox(
  cloudSales: PosSaleRecord[],
  outbox: OutboxItem[]
): PosSaleRecord[] {
  const seenClientIds = new Set<string>();
  const merged: PosSaleRecord[] = [];

  for (const sale of cloudSales) {
    if (sale.clientRequestId) seenClientIds.add(sale.clientRequestId);
    if (sale.id) seenClientIds.add(sale.id);
    merged.push(sale);
  }

  const localPending: PosSaleRecord[] = [];
  for (const item of outbox) {
    if (item.type !== 'pos_sale' || item.status === 'synced') continue;
    const reqId = item.payload.clientRequestId;
    if (seenClientIds.has(reqId) || seenClientIds.has(item.id)) continue;
    seenClientIds.add(reqId);
    localPending.push(buildLocalPosSaleFromOutbox(item));
  }

  // Put newest unsynced offline sales at the top of the bills list
  return [...localPending.reverse(), ...merged];
}

export function mergeInvoicesWithOutbox(
  cloudInvoices: InvoiceRecord[],
  outbox: OutboxItem[]
): InvoiceRecord[] {
  const seenIds = new Set<string>();
  const seenNumbers = new Set<string>();
  const merged: InvoiceRecord[] = [];

  for (const inv of cloudInvoices) {
    seenIds.add(inv.id);
    if (inv.invoiceNumber) seenNumbers.add(inv.invoiceNumber.toLowerCase());
    merged.push(inv);
  }

  const localPending: InvoiceRecord[] = [];
  for (const item of outbox) {
    if (item.type !== 'invoice_create' || item.status === 'synced') continue;
    const inv = item.payload;
    if (seenIds.has(inv.id) || seenNumbers.has(inv.invoiceNumber.toLowerCase())) continue;
    seenIds.add(inv.id);
    seenNumbers.add(inv.invoiceNumber.toLowerCase());
    localPending.push({
      ownerId: item.workspaceId,
      ...inv,
    });
  }

  return [...localPending.reverse(), ...merged];
}

export function mergeTransactionsWithOutbox(
  cloudTransactions: TransactionRecord[],
  outbox: OutboxItem[]
): TransactionRecord[] {
  const seenIds = new Set(cloudTransactions.map((t) => t.id));
  const localPending: TransactionRecord[] = [];

  for (const item of outbox) {
    if (item.status === 'synced') continue;
    if (item.type === 'pos_sale') {
      const txId = `tx_${item.payload.clientRequestId}`.slice(0, 64);
      const demoTxId = `demo_tx_${item.payload.clientRequestId}`;
      const collected = Math.min(
        item.payload.totalPkr,
        Math.max(0, item.payload.amountTenderedPkr)
      );
      if (collected <= 0 || seenIds.has(txId) || seenIds.has(demoTxId)) continue;
      seenIds.add(txId);
      localPending.push({
        id: txId,
        ownerId: item.workspaceId,
        type: 'sale',
        title: `POS ${item.localCode} · ${item.payload.customerName} (Pending sync)`,
        category: 'POS Counter Sale',
        amountPkr: collected,
        paymentMethod: item.payload.paymentMethod,
        date: item.payload.date,
        notes: `${item.payload.items.reduce((s, i) => s + i.quantity, 0)} item(s) · Saved offline`,
      });
    } else if (item.type === 'expense_add') {
      if (seenIds.has(item.payload.id)) continue;
      seenIds.add(item.payload.id);
      localPending.push({
        ownerId: item.workspaceId,
        ...item.payload,
      });
    }
  }

  return [...localPending.reverse(), ...cloudTransactions];
}

/**
 * Deterministic non-cryptographic integrity checksum for JSON backup files.
 */
export function computeBackupChecksum(serializedBody: string): string {
  let hash = 2166136261;
  for (let i = 0; i < serializedBody.length; i += 1) {
    hash ^= serializedBody.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `FNV1A-${(hash >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;
}

export function createBackupFile(params: {
  workspaceId: string;
  deviceId: string;
  deviceName: string;
  snapshot: WorkspaceSnapshot;
  outbox: OutboxItem[];
}): DukaanBackupFile {
  const body = {
    schemaVersion: 1 as const,
    app: 'DukaanAI' as const,
    exportedAtIso: new Date().toISOString(),
    workspaceId: params.workspaceId,
    deviceId: params.deviceId,
    deviceName: params.deviceName,
    snapshot: params.snapshot,
    outbox: params.outbox,
  };
  return {
    ...body,
    checksum: computeBackupChecksum(JSON.stringify(body)),
  };
}

export function parseAndValidateBackup(rawJson: string): DukaanBackupFile {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('The selected file is not valid JSON.');
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid backup format.');
  }
  const candidate = parsed as Partial<DukaanBackupFile>;
  if (candidate.app !== 'DukaanAI' || candidate.schemaVersion !== 1) {
    throw new Error('This file is not a supported DukaanAI v1 backup.');
  }
  if (!candidate.snapshot || typeof candidate.snapshot !== 'object') {
    throw new Error('Backup is missing shop snapshot data.');
  }
  if (!Array.isArray(candidate.snapshot.products) || !Array.isArray(candidate.snapshot.posSales)) {
    throw new Error('Backup snapshot is missing required products or sales records.');
  }
  if (!Array.isArray(candidate.outbox)) {
    throw new Error('Backup is missing offline queue metadata.');
  }
  if (typeof candidate.checksum !== 'string' || !candidate.checksum.startsWith('FNV1A-')) {
    throw new Error('Backup integrity checksum is missing or invalid.');
  }
  const { checksum, ...bodyWithoutChecksum } = candidate as DukaanBackupFile;
  const expected = computeBackupChecksum(JSON.stringify(bodyWithoutChecksum));
  if (checksum !== expected) {
    throw new Error('Backup integrity check failed — the file may be incomplete or edited.');
  }
  return candidate as DukaanBackupFile;
}

/**
 * Merges restored outbox items safely with local outbox items so existing
 * unsynchronized sales on this computer are NEVER deleted or downgraded.
 */
export function mergeOutboxPreservingUnsynced(
  currentOutbox: OutboxItem[],
  incomingOutbox: OutboxItem[]
): OutboxItem[] {
  const byId = new Map<string, OutboxItem>();

  for (const item of currentOutbox) {
    byId.set(item.id, item);
  }

  for (const incoming of incomingOutbox) {
    const existing = byId.get(incoming.id);
    if (!existing) {
      byId.set(incoming.id, incoming);
      continue;
    }
    // Never downgrade a synced item back to pending, and never let a backup
    // silence a local unsynchronized sale (server idempotency reconciles safely online).
    if (existing.status === 'synced') {
      continue;
    }
    if (incoming.status === 'synced') {
      continue;
    }
    // Both unsynced: keep whichever has newer updatedAtIso
    if (incoming.updatedAtIso > existing.updatedAtIso) {
      byId.set(incoming.id, incoming);
    }
  }

  return Array.from(byId.values()).sort((a, b) => a.createdAtIso.localeCompare(b.createdAtIso));
}
