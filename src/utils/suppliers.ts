import {
  type PosSaleRecord,
  type ProductRecord,
  type PurchaseItem,
  type PurchaseRecord,
  type SupplierPaymentRecord,
  type SupplierRecord,
} from '../types';

function round2(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

export function calculatePurchaseItemsTotal(items: PurchaseItem[]): number {
  return round2(
    items.reduce((sum, item) => {
      const qty = Number.isFinite(item.quantity) && item.quantity > 0 ? item.quantity : 0;
      const cost =
        Number.isFinite(item.unitCostPkr) && item.unitCostPkr >= 0 ? item.unitCostPkr : 0;
      return sum + qty * cost;
    }, 0)
  );
}

export function validatePurchasePayload(params: {
  supplierId: string;
  items: PurchaseItem[];
  date: string;
  referenceNumber: string;
}): { valid: boolean; error?: string; totalPkr: number } {
  if (!params.supplierId.trim()) {
    return { valid: false, error: 'Please select a supplier.', totalPkr: 0 };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(params.date)) {
    return { valid: false, error: 'Please choose a valid purchase date.', totalPkr: 0 };
  }
  if (!params.referenceNumber.trim()) {
    return { valid: false, error: 'Reference number is required.', totalPkr: 0 };
  }
  if (params.items.length === 0) {
    return { valid: false, error: 'Add at least one product to the purchase.', totalPkr: 0 };
  }
  if (params.items.length > 50) {
    return { valid: false, error: 'A single purchase can include at most 50 products.', totalPkr: 0 };
  }
  for (const item of params.items) {
    if (!item.productId || !item.productName.trim()) {
      return { valid: false, error: 'Each purchase line must reference a valid product.', totalPkr: 0 };
    }
    if (!Number.isFinite(item.quantity) || item.quantity <= 0 || item.quantity > 100_000) {
      return {
        valid: false,
        error: `Quantity for "${item.productName}" must be between 1 and 100,000.`,
        totalPkr: 0,
      };
    }
    if (!Number.isFinite(item.unitCostPkr) || item.unitCostPkr < 0 || item.unitCostPkr > 100_000_000) {
      return {
        valid: false,
        error: `Purchase cost for "${item.productName}" must be 0 or greater.`,
        totalPkr: 0,
      };
    }
  }
  const totalPkr = calculatePurchaseItemsTotal(params.items);
  if (totalPkr > 100_000_000) {
    return { valid: false, error: 'Purchase total exceeds the Rs. 100,000,000 limit.', totalPkr: 0 };
  }
  return { valid: true, totalPkr };
}

/**
 * Weighted average unit cost when new stock arrives at a new purchase price.
 * If existing stock is <= 0 or existing cost is 0, adopts the new unit cost.
 */
export function computeWeightedAverageCost(params: {
  existingQty: number;
  existingUnitCost: number;
  incomingQty: number;
  incomingUnitCost: number;
}): number {
  const prevQty = Math.max(0, Number.isFinite(params.existingQty) ? params.existingQty : 0);
  const prevCost = Math.max(0, Number.isFinite(params.existingUnitCost) ? params.existingUnitCost : 0);
  const addQty = Math.max(0, Number.isFinite(params.incomingQty) ? params.incomingQty : 0);
  const addCost = Math.max(0, Number.isFinite(params.incomingUnitCost) ? params.incomingUnitCost : 0);

  if (addQty <= 0) return round2(prevCost);
  if (prevQty <= 0 || prevCost <= 0) return round2(addCost);
  return round2((prevQty * prevCost + addQty * addCost) / (prevQty + addQty));
}

export interface SupplierBalanceSummary {
  supplierId: string;
  supplierName: string;
  businessName: string;
  archived: boolean;
  confirmedPurchaseCount: number;
  draftPurchaseCount: number;
  totalPurchasedPkr: number;
  totalPaidPkr: number;
  outstandingBalancePkr: number;
}

export function computeSupplierBalances(params: {
  suppliers: SupplierRecord[];
  purchases: PurchaseRecord[];
  payments: SupplierPaymentRecord[];
}): {
  bySupplierId: Map<string, SupplierBalanceSummary>;
  rows: SupplierBalanceSummary[];
  totalConfirmedPurchasesPkr: number;
  totalPaidPkr: number;
  totalOutstandingPkr: number;
} {
  const { suppliers, purchases, payments } = params;
  const bySupplierId = new Map<string, SupplierBalanceSummary>();

  for (const s of suppliers) {
    bySupplierId.set(s.id, {
      supplierId: s.id,
      supplierName: s.name,
      businessName: s.businessName,
      archived: Boolean(s.archived),
      confirmedPurchaseCount: 0,
      draftPurchaseCount: 0,
      totalPurchasedPkr: 0,
      totalPaidPkr: 0,
      outstandingBalancePkr: 0,
    });
  }

  for (const p of purchases) {
    if (p.status === 'cancelled') continue;
    const entry = bySupplierId.get(p.supplierId) ?? {
      supplierId: p.supplierId,
      supplierName: p.supplierName,
      businessName: '',
      archived: false,
      confirmedPurchaseCount: 0,
      draftPurchaseCount: 0,
      totalPurchasedPkr: 0,
      totalPaidPkr: 0,
      outstandingBalancePkr: 0,
    };
    if (p.status === 'confirmed') {
      entry.confirmedPurchaseCount += 1;
      entry.totalPurchasedPkr = round2(entry.totalPurchasedPkr + p.totalPkr);
    } else if (p.status === 'draft') {
      entry.draftPurchaseCount += 1;
    }
    bySupplierId.set(p.supplierId, entry);
  }

  for (const pay of payments) {
    const entry = bySupplierId.get(pay.supplierId) ?? {
      supplierId: pay.supplierId,
      supplierName: pay.supplierName,
      businessName: '',
      archived: false,
      confirmedPurchaseCount: 0,
      draftPurchaseCount: 0,
      totalPurchasedPkr: 0,
      totalPaidPkr: 0,
      outstandingBalancePkr: 0,
    };
    entry.totalPaidPkr = round2(entry.totalPaidPkr + pay.amountPkr);
    bySupplierId.set(pay.supplierId, entry);
  }

  let totalConfirmedPurchasesPkr = 0;
  let totalPaidPkr = 0;
  let totalOutstandingPkr = 0;

  const rows = Array.from(bySupplierId.values()).map((row) => {
    const outstanding = round2(row.totalPurchasedPkr - row.totalPaidPkr);
    totalConfirmedPurchasesPkr += row.totalPurchasedPkr;
    totalPaidPkr += row.totalPaidPkr;
    totalOutstandingPkr += Math.max(0, outstanding);
    return {
      ...row,
      outstandingBalancePkr: outstanding,
    };
  });

  rows.sort((a, b) => b.outstandingBalancePkr - a.outstandingBalancePkr || b.totalPurchasedPkr - a.totalPurchasedPkr);

  return {
    bySupplierId,
    rows,
    totalConfirmedPurchasesPkr: round2(totalConfirmedPurchasesPkr),
    totalPaidPkr: round2(totalPaidPkr),
    totalOutstandingPkr: round2(totalOutstandingPkr),
  };
}

export interface PurchaseReportSummary {
  totalConfirmedPkr: number;
  confirmedCount: number;
  draftCount: number;
  cancelledCount: number;
  supplierSpend: { supplierId: string; supplierName: string; totalPkr: number; count: number }[];
}

export function computePurchaseReport(
  purchases: PurchaseRecord[],
  fromDate: string,
  toDate: string
): PurchaseReportSummary {
  let totalConfirmedPkr = 0;
  let confirmedCount = 0;
  let draftCount = 0;
  let cancelledCount = 0;
  const spendMap = new Map<string, { supplierId: string; supplierName: string; totalPkr: number; count: number }>();

  for (const p of purchases) {
    if (fromDate && p.date < fromDate) continue;
    if (toDate && p.date > toDate) continue;

    if (p.status === 'confirmed') {
      totalConfirmedPkr += p.totalPkr;
      confirmedCount += 1;
      const cur = spendMap.get(p.supplierId) ?? {
        supplierId: p.supplierId,
        supplierName: p.supplierName,
        totalPkr: 0,
        count: 0,
      };
      cur.totalPkr = round2(cur.totalPkr + p.totalPkr);
      cur.count += 1;
      spendMap.set(p.supplierId, cur);
    } else if (p.status === 'draft') {
      draftCount += 1;
    } else {
      cancelledCount += 1;
    }
  }

  return {
    totalConfirmedPkr: round2(totalConfirmedPkr),
    confirmedCount,
    draftCount,
    cancelledCount,
    supplierSpend: Array.from(spendMap.values()).sort((a, b) => b.totalPkr - a.totalPkr),
  };
}

export interface ReorderAlertItem {
  productId: string;
  name: string;
  sku: string;
  currentStock: number;
  lowStockThreshold: number;
  unitsSoldRecently: number;
  estimatedReorderQty: number;
  estimatedOrderCostPkr: number | null;
}

/**
 * Generates low-stock alerts and estimated reorder quantities from actual
 * product stock thresholds and recorded POS sales. Always labelled as estimates.
 */
export function computeReorderAlerts(
  products: ProductRecord[],
  posSales: PosSaleRecord[]
): ReorderAlertItem[] {
  const soldByProduct = new Map<string, number>();
  for (const sale of posSales) {
    for (const item of sale.items) {
      soldByProduct.set(item.productId, (soldByProduct.get(item.productId) ?? 0) + item.quantity);
    }
  }

  return products
    .filter((p) => p.quantity <= p.lowStockThreshold)
    .map((p) => {
      const unitsSoldRecently = soldByProduct.get(p.id) ?? 0;
      const targetStock = Math.max(p.lowStockThreshold * 2, unitsSoldRecently, p.lowStockThreshold + 1);
      const estimatedReorderQty = Math.max(1, Math.ceil(targetStock - Math.max(0, p.quantity)));
      const estimatedOrderCostPkr =
        p.purchasePricePkr > 0 ? round2(estimatedReorderQty * p.purchasePricePkr) : null;
      return {
        productId: p.id,
        name: p.name,
        sku: p.sku,
        currentStock: p.quantity,
        lowStockThreshold: p.lowStockThreshold,
        unitsSoldRecently,
        estimatedReorderQty,
        estimatedOrderCostPkr,
      };
    })
    .sort((a, b) => a.currentStock - b.currentStock);
}
