import {
  type InvoiceRecord,
  type InvoiceStatus,
  type PaymentMethod,
  type PosSaleRecord,
  type ProductRecord,
  type RefundRecord,
  type TransactionRecord,
} from '../types';

export type GroupMode = 'daily' | 'weekly' | 'monthly';
export type StatusFilter = 'all' | 'completed' | InvoiceStatus;

export interface AnalyticsFilters {
  groupMode: GroupMode;
  fromDate: string;
  toDate: string;
  category: string; // '' = all
  paymentMethod: PaymentMethod | 'all';
  status: StatusFilter;
}

export interface PeriodRow {
  period: string;
  grossSales: number;
  refunds: number;
  sales: number; // net sales (gross - refunds)
  expenses: number;
  net: number; // net sales - expenses
  saleCount: number;
  refundCount: number;
  expenseCount: number;
  txCount: number;
}

export interface ProductVelocityRow {
  productId: string;
  name: string;
  sku: string;
  category: string;
  currentStock: number;
  lowStockThreshold: number;
  unitsSold: number;
  revenuePkr: number;
  costKnown: boolean;
  estimatedGrossProfitPkr: number;
  suggestedReorderQty: number;
}

export interface SalesAnomaly {
  period: string;
  sales: number;
  averageSales: number;
  direction: 'spike' | 'dip';
  ratio: number;
}

export interface AnalyticsSummary {
  // Sales & Refunds
  grossSalesPkr: number;
  totalRefundsPkr: number;
  refundCount: number;
  netSalesPkr: number;
  totalSalesPkr: number;
  totalExpensesPkr: number;
  netCashflowProfitPkr: number;
  saleTransactionCount: number;
  expenseTransactionCount: number;
  averageOrderValuePkr: number;
  posReceiptCount: number;
  // Period comparison
  previousPeriodSalesPkr: number | null;
  previousPeriodLabel: string | null;
  salesChangePercent: number | null;
  // Profit (POS itemized cost vs revenue — never fabricated)
  grossRevenueWithKnownCostPkr: number;
  knownCogsPkr: number;
  estimatedGrossProfitPkr: number;
  grossMarginPercent: number | null;
  posItemsMissingCostCount: number;
  manualSalesWithoutItemCostPkr: number;
  // Grouped series & breakdowns
  groupedRows: PeriodRow[];
  paymentBreakdown: [PaymentMethod, number][];
  bestSellers: ProductVelocityRow[];
  fastMovers: ProductVelocityRow[];
  slowMovers: ProductVelocityRow[];
  lowStockProducts: ProductRecord[];
  restockSuggestions: ProductVelocityRow[];
  // Inventory valuation
  inventoryValueCostPkr: number;
  inventoryRetailValuePkr: number;
  productsMissingCostCount: number;
  // Invoice status breakdown
  filteredInvoices: InvoiceRecord[];
  invoiceCounts: { paid: number; unpaid: number; cancelled: number };
  invoiceTotals: { paid: number; unpaid: number };
  // Trend anomalies (deterministic)
  anomalies: SalesAnomaly[];
}

function round2(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

function parseIsoUtc(iso: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function formatUtcIso(dt: Date): string {
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate()
  ).padStart(2, '0')}`;
}

export function getPeriodKey(isoDate: string, mode: GroupMode): string {
  if (mode === 'monthly') return isoDate.slice(0, 7);
  if (mode === 'weekly') {
    const dt = parseIsoUtc(isoDate);
    if (!dt) return isoDate;
    // ISO Monday-start week
    const day = dt.getUTCDay(); // 0=Sun .. 6=Sat
    const diff = day === 0 ? -6 : 1 - day;
    dt.setUTCDate(dt.getUTCDate() + diff);
    return formatUtcIso(dt);
  }
  return isoDate;
}

function isDateInRange(iso: string, fromDate: string, toDate: string): boolean {
  if (!iso) return false;
  if (fromDate && iso < fromDate) return false;
  if (toDate && iso > toDate) return false;
  return true;
}

export function computeBusinessAnalytics(params: {
  transactions: TransactionRecord[];
  posSales: PosSaleRecord[];
  refunds?: RefundRecord[];
  products: ProductRecord[];
  invoices: InvoiceRecord[];
  filters: AnalyticsFilters;
}): AnalyticsSummary {
  const { transactions, posSales, refunds = [], products, invoices, filters } = params;
  const productById = new Map(products.map((p) => [p.id, p]));

  const inCategory = (productId: string): boolean => {
    if (!filters.category) return true;
    const p = productById.get(productId);
    return (p?.category ?? '') === filters.category;
  };

  // Ledger transactions filtered by date, payment method, and status
  const ledgerAllowedByStatus =
    filters.status === 'all' || filters.status === 'completed';

  const filteredTx = ledgerAllowedByStatus
    ? transactions.filter((tx) => {
        if (!isDateInRange(tx.date, filters.fromDate, filters.toDate)) return false;
        if (filters.paymentMethod !== 'all' && tx.paymentMethod !== filters.paymentMethod) {
          return false;
        }
        return true;
      })
    : [];

  // POS sales filtered by date, payment method, and status
  const filteredPosSales = ledgerAllowedByStatus
    ? posSales.filter((sale) => {
        if (!isDateInRange(sale.date, filters.fromDate, filters.toDate)) return false;
        if (filters.paymentMethod !== 'all' && sale.paymentMethod !== filters.paymentMethod) {
          return false;
        }
        return true;
      })
    : [];

  // Refunds filtered by date, payment method, and status
  const filteredRefunds = ledgerAllowedByStatus
    ? refunds.filter((r) => {
        if (!isDateInRange(r.date, filters.fromDate, filters.toDate)) return false;
        if (filters.paymentMethod !== 'all' && r.refundPaymentMethod !== filters.paymentMethod) {
          return false;
        }
        return true;
      })
    : [];

  // Invoices filtered by date, payment method, and status
  const filteredInvoices = invoices.filter((inv) => {
    if (!isDateInRange(inv.issueDate, filters.fromDate, filters.toDate)) return false;
    if (filters.paymentMethod !== 'all' && inv.paymentMethod !== filters.paymentMethod) {
      return false;
    }
    if (filters.status === 'paid' || filters.status === 'unpaid' || filters.status === 'cancelled') {
      return inv.status === filters.status;
    }
    if (filters.status === 'completed') {
      return inv.status === 'paid';
    }
    return true;
  });

  const invoiceCounts = { paid: 0, unpaid: 0, cancelled: 0 };
  const invoiceTotals = { paid: 0, unpaid: 0 };
  for (const inv of filteredInvoices) {
    if (inv.status === 'paid') {
      invoiceCounts.paid += 1;
      invoiceTotals.paid += inv.totalPkr;
    } else if (inv.status === 'unpaid') {
      invoiceCounts.unpaid += 1;
      invoiceTotals.unpaid += inv.totalPkr;
    } else {
      invoiceCounts.cancelled += 1;
    }
  }

  // Totals (ledger transactions already include mirrored POS receipts, avoiding double-counting)
  let grossSalesPkr = 0;
  let totalRefundsPkr = 0;
  let refundCount = 0;
  let totalExpensesPkr = 0;
  let saleTransactionCount = 0;
  let expenseTransactionCount = 0;
  let manualSalesWithoutItemCostPkr = 0;

  const periodMap = new Map<string, PeriodRow>();
  const paymentMap = new Map<PaymentMethod, number>();

  for (const tx of filteredTx) {
    const key = getPeriodKey(tx.date, filters.groupMode);
    const cur = periodMap.get(key) ?? {
      period: key,
      grossSales: 0,
      refunds: 0,
      sales: 0,
      expenses: 0,
      net: 0,
      saleCount: 0,
      refundCount: 0,
      expenseCount: 0,
      txCount: 0,
    };

    if (tx.type === 'sale') {
      grossSalesPkr += tx.amountPkr;
      saleTransactionCount += 1;
      cur.grossSales += tx.amountPkr;
      cur.sales += tx.amountPkr;
      cur.saleCount += 1;
      paymentMap.set(tx.paymentMethod, (paymentMap.get(tx.paymentMethod) ?? 0) + tx.amountPkr);
      if (tx.category !== 'POS Counter Sale') {
        manualSalesWithoutItemCostPkr += tx.amountPkr;
      }
    } else {
      totalExpensesPkr += tx.amountPkr;
      expenseTransactionCount += 1;
      cur.expenses += tx.amountPkr;
      cur.expenseCount += 1;
    }
    cur.txCount += 1;
    cur.net = round2(cur.sales - cur.expenses);
    periodMap.set(key, cur);
  }

  for (const r of filteredRefunds) {
    const key = getPeriodKey(r.date, filters.groupMode);
    const cur = periodMap.get(key) ?? {
      period: key,
      grossSales: 0,
      refunds: 0,
      sales: 0,
      expenses: 0,
      net: 0,
      saleCount: 0,
      refundCount: 0,
      expenseCount: 0,
      txCount: 0,
    };
    totalRefundsPkr += r.totalRefundPkr;
    refundCount += 1;
    cur.refunds += r.totalRefundPkr;
    cur.refundCount += 1;
    cur.sales = cur.grossSales - cur.refunds;
    cur.net = cur.sales - cur.expenses;
    periodMap.set(key, cur);
  }

  grossSalesPkr = round2(grossSalesPkr);
  totalRefundsPkr = round2(totalRefundsPkr);
  const netSalesPkr = round2(grossSalesPkr - totalRefundsPkr);
  const totalSalesPkr = netSalesPkr;
  totalExpensesPkr = round2(totalExpensesPkr);
  const netCashflowProfitPkr = round2(netSalesPkr - totalExpensesPkr);
  const averageOrderValuePkr =
    saleTransactionCount > 0 ? round2(grossSalesPkr / saleTransactionCount) : 0;

  const groupedRows = Array.from(periodMap.values())
    .map((r) => {
      const gs = round2(r.grossSales);
      const rf = round2(r.refunds);
      const ns = round2(gs - rf);
      const ex = round2(r.expenses);
      return {
        ...r,
        grossSales: gs,
        refunds: rf,
        sales: ns,
        expenses: ex,
        net: round2(ns - ex),
      };
    })
    .sort((a, b) => a.period.localeCompare(b.period));

  const paymentBreakdown = Array.from(paymentMap.entries())
    .map(([m, amt]) => [m, round2(amt)] as [PaymentMethod, number])
    .sort((a, b) => b[1] - a[1]);

  // Period-over-period comparison (only when a valid fromDate & toDate range is selected)
  let previousPeriodSalesPkr: number | null = null;
  let previousPeriodLabel: string | null = null;
  let salesChangePercent: number | null = null;

  const startDt = filters.fromDate ? parseIsoUtc(filters.fromDate) : null;
  const endDt = filters.toDate ? parseIsoUtc(filters.toDate) : null;
  if (startDt && endDt && startDt <= endDt && ledgerAllowedByStatus) {
    const daySpan = Math.round((endDt.getTime() - startDt.getTime()) / 86_400_000) + 1;
    const prevEnd = new Date(startDt);
    prevEnd.setUTCDate(prevEnd.getUTCDate() - 1);
    const prevStart = new Date(prevEnd);
    prevStart.setUTCDate(prevStart.getUTCDate() - (daySpan - 1));
    const prevFromIso = formatUtcIso(prevStart);
    const prevToIso = formatUtcIso(prevEnd);

    previousPeriodLabel = `${prevFromIso} to ${prevToIso}`;
    previousPeriodSalesPkr = round2(
      transactions
        .filter(
          (tx) =>
            tx.type === 'sale' &&
            isDateInRange(tx.date, prevFromIso, prevToIso) &&
            (filters.paymentMethod === 'all' || tx.paymentMethod === filters.paymentMethod)
        )
        .reduce((sum, tx) => sum + tx.amountPkr, 0)
    );
    if (previousPeriodSalesPkr > 0) {
      salesChangePercent = round2(
        ((totalSalesPkr - previousPeriodSalesPkr) / previousPeriodSalesPkr) * 100
      );
    }
  }

  // Gross Profit & Product Velocity from real POS line items
  let grossRevenueWithKnownCostPkr = 0;
  let knownCogsPkr = 0;
  let posItemsMissingCostCount = 0;

  const velocityMap = new Map<string, ProductVelocityRow>();
  for (const prod of products) {
    if (filters.category && prod.category !== filters.category) continue;
    velocityMap.set(prod.id, {
      productId: prod.id,
      name: prod.name,
      sku: prod.sku,
      category: prod.category,
      currentStock: prod.quantity,
      lowStockThreshold: prod.lowStockThreshold,
      unitsSold: 0,
      revenuePkr: 0,
      costKnown: prod.purchasePricePkr > 0,
      estimatedGrossProfitPkr: 0,
      suggestedReorderQty: 0,
    });
  }

  for (const sale of filteredPosSales) {
    for (const item of sale.items) {
      if (!inCategory(item.productId)) continue;
      const prod = productById.get(item.productId);
      const unitCost =
        typeof item.purchasePricePkr === 'number' && item.purchasePricePkr > 0
          ? item.purchasePricePkr
          : prod && prod.purchasePricePkr > 0
            ? prod.purchasePricePkr
            : null;

      const lineRevenue = item.totalPkr;
      const lineProfit = unitCost !== null ? round2(lineRevenue - unitCost * item.quantity) : 0;

      if (unitCost !== null) {
        grossRevenueWithKnownCostPkr += lineRevenue;
        knownCogsPkr += unitCost * item.quantity;
      } else {
        posItemsMissingCostCount += 1;
      }

      const existing = velocityMap.get(item.productId) ?? {
        productId: item.productId,
        name: item.name,
        sku: item.sku,
        category: prod?.category ?? 'Uncategorized',
        currentStock: prod?.quantity ?? 0,
        lowStockThreshold: prod?.lowStockThreshold ?? 0,
        unitsSold: 0,
        revenuePkr: 0,
        costKnown: unitCost !== null,
        estimatedGrossProfitPkr: 0,
        suggestedReorderQty: 0,
      };
      existing.unitsSold += item.quantity;
      existing.revenuePkr = round2(existing.revenuePkr + lineRevenue);
      if (unitCost !== null) {
        existing.costKnown = true;
        existing.estimatedGrossProfitPkr = round2(existing.estimatedGrossProfitPkr + lineProfit);
      }
      velocityMap.set(item.productId, existing);
    }
  }

  grossRevenueWithKnownCostPkr = round2(grossRevenueWithKnownCostPkr);
  knownCogsPkr = round2(knownCogsPkr);
  const estimatedGrossProfitPkr = round2(grossRevenueWithKnownCostPkr - knownCogsPkr);
  const grossMarginPercent =
    grossRevenueWithKnownCostPkr > 0
      ? round2((estimatedGrossProfitPkr / grossRevenueWithKnownCostPkr) * 100)
      : null;

  const allVelocity = Array.from(velocityMap.values()).map((row) => {
    const targetStock = Math.max(row.lowStockThreshold * 2, row.unitsSold, row.lowStockThreshold + 1);
    const suggested =
      row.currentStock <= row.lowStockThreshold
        ? Math.max(0, Math.ceil(targetStock - Math.max(0, row.currentStock)))
        : 0;
    return { ...row, suggestedReorderQty: suggested };
  });

  const bestSellers = [...allVelocity]
    .filter((r) => r.unitsSold > 0)
    .sort((a, b) => b.revenuePkr - a.revenuePkr)
    .slice(0, 8);

  const fastMovers = [...allVelocity]
    .filter((r) => r.unitsSold > 0)
    .sort((a, b) => b.unitsSold - a.unitsSold)
    .slice(0, 6);

  const slowMovers = [...allVelocity]
    .filter((r) => r.currentStock > 0 && r.unitsSold === 0)
    .sort((a, b) => b.currentStock - a.currentStock)
    .slice(0, 6);

  const scopedProducts = products.filter((p) => !filters.category || p.category === filters.category);
  const lowStockProducts = scopedProducts.filter((p) => p.quantity <= p.lowStockThreshold);
  const restockSuggestions = allVelocity
    .filter((r) => r.currentStock <= r.lowStockThreshold)
    .sort((a, b) => a.currentStock - b.currentStock);

  // Inventory valuation (cost vs retail; flags items with missing purchase cost)
  let inventoryValueCostPkr = 0;
  let inventoryRetailValuePkr = 0;
  let productsMissingCostCount = 0;
  for (const p of scopedProducts) {
    const qty = Math.max(0, p.quantity);
    inventoryRetailValuePkr += qty * p.sellingPricePkr;
    if (p.purchasePricePkr > 0) {
      inventoryValueCostPkr += qty * p.purchasePricePkr;
    } else if (qty > 0) {
      productsMissingCostCount += 1;
    }
  }
  inventoryValueCostPkr = round2(inventoryValueCostPkr);
  inventoryRetailValuePkr = round2(inventoryRetailValuePkr);

  // Deterministic trend anomaly detection (>= 3 periods with sales > 0)
  const activeSalePeriods = groupedRows.filter((r) => r.sales > 0);
  const anomalies: SalesAnomaly[] = [];
  if (activeSalePeriods.length >= 3) {
    const avgSales =
      activeSalePeriods.reduce((sum, r) => sum + r.sales, 0) / activeSalePeriods.length;
    if (avgSales > 0) {
      for (const r of activeSalePeriods) {
        const ratio = r.sales / avgSales;
        if (ratio >= 1.8) {
          anomalies.push({
            period: r.period,
            sales: r.sales,
            averageSales: round2(avgSales),
            direction: 'spike',
            ratio: round2(ratio),
          });
        } else if (ratio <= 0.45) {
          anomalies.push({
            period: r.period,
            sales: r.sales,
            averageSales: round2(avgSales),
            direction: 'dip',
            ratio: round2(ratio),
          });
        }
      }
    }
  }

  return {
    grossSalesPkr,
    totalRefundsPkr,
    refundCount,
    netSalesPkr,
    totalSalesPkr,
    totalExpensesPkr,
    netCashflowProfitPkr,
    saleTransactionCount,
    expenseTransactionCount,
    averageOrderValuePkr,
    posReceiptCount: filteredPosSales.length,
    previousPeriodSalesPkr,
    previousPeriodLabel,
    salesChangePercent,
    grossRevenueWithKnownCostPkr,
    knownCogsPkr,
    estimatedGrossProfitPkr,
    grossMarginPercent,
    posItemsMissingCostCount,
    manualSalesWithoutItemCostPkr: round2(manualSalesWithoutItemCostPkr),
    groupedRows,
    paymentBreakdown,
    bestSellers,
    fastMovers,
    slowMovers,
    lowStockProducts,
    restockSuggestions,
    inventoryValueCostPkr,
    inventoryRetailValuePkr,
    productsMissingCostCount,
    filteredInvoices,
    invoiceCounts,
    invoiceTotals: {
      paid: round2(invoiceTotals.paid),
      unpaid: round2(invoiceTotals.unpaid),
    },
    anomalies,
  };
}
