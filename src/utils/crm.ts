import {
  type CustomerRecord,
  type CustomerSegment,
  type InvoiceRecord,
  type LoyaltyTransactionRecord,
  type PosSaleRecord,
  type ShopProfile,
} from '../types';

export interface LoyaltyConfig {
  enabled: boolean;
  pointsPer100Pkr: number;
  pointValuePkr: number;
}

export function getLoyaltyConfig(profile: ShopProfile | null | undefined): LoyaltyConfig {
  const enabled = Boolean(profile?.loyaltyEnabled);
  const rawEarn = Number(profile?.loyaltyPointsPer100Pkr ?? 1);
  const rawValue = Number(profile?.loyaltyPointValuePkr ?? 1);
  return {
    enabled,
    pointsPer100Pkr: Number.isFinite(rawEarn) && rawEarn >= 0 ? Math.min(50, rawEarn) : 1,
    pointValuePkr: Number.isFinite(rawValue) && rawValue >= 0 ? Math.min(100, rawValue) : 1,
  };
}

export function calculateEarnedPoints(totalPaidPkr: number, config: LoyaltyConfig): number {
  if (!config.enabled || config.pointsPer100Pkr <= 0) return 0;
  if (!Number.isFinite(totalPaidPkr) || totalPaidPkr <= 0) return 0;
  return Math.max(0, Math.floor((totalPaidPkr / 100) * config.pointsPer100Pkr));
}

export function calculateMaxRedeemablePoints(params: {
  availablePoints: number;
  orderBasePkr: number;
  config: LoyaltyConfig;
}): { maxPoints: number; maxDiscountPkr: number } {
  const { availablePoints, orderBasePkr, config } = params;
  if (!config.enabled || config.pointValuePkr <= 0) {
    return { maxPoints: 0, maxDiscountPkr: 0 };
  }
  const safeAvail = Math.max(0, Math.floor(Number.isFinite(availablePoints) ? availablePoints : 0));
  const safeOrder = Math.max(0, Number.isFinite(orderBasePkr) ? orderBasePkr : 0);
  const maxByOrder = Math.floor(safeOrder / config.pointValuePkr);
  const maxPoints = Math.min(safeAvail, maxByOrder);
  const maxDiscountPkr = Math.round(maxPoints * config.pointValuePkr * 100) / 100;
  return { maxPoints, maxDiscountPkr };
}

export function calculateRedemptionDiscount(
  pointsToRedeem: number,
  availablePoints: number,
  orderBasePkr: number,
  config: LoyaltyConfig
): { points: number; discountPkr: number } {
  const { maxPoints } = calculateMaxRedeemablePoints({ availablePoints, orderBasePkr, config });
  const requested = Math.max(0, Math.floor(Number.isFinite(pointsToRedeem) ? pointsToRedeem : 0));
  const points = Math.min(requested, maxPoints);
  const discountPkr = Math.round(points * config.pointValuePkr * 100) / 100;
  return { points, discountPkr };
}

function daysBetweenIso(fromIso: string, toIso: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fromIso) || !/^\d{4}-\d{2}-\d{2}$/.test(toIso)) {
    return 9999;
  }
  const [fy, fm, fd] = fromIso.split('-').map(Number);
  const [ty, tm, td] = toIso.split('-').map(Number);
  const fromMs = Date.UTC(fy, fm - 1, fd);
  const toMs = Date.UTC(ty, tm - 1, td);
  return Math.max(0, Math.round((toMs - fromMs) / 86_400_000));
}

/**
 * Classifies a customer strictly from actual recorded purchase count and recency:
 * - inactive: had purchases before, last purchase > 45 days ago
 * - regular: >= 4 purchases and active within last 45 days
 * - returning: 2-3 purchases and active within last 45 days
 * - new: 0-1 purchases (and not stale > 45 days)
 */
export function classifyCustomerSegment(
  purchaseCount: number,
  lastPurchaseDate: string,
  referenceDateIso: string
): CustomerSegment {
  const count = Math.max(0, Math.floor(Number.isFinite(purchaseCount) ? purchaseCount : 0));
  if (count === 0) return 'new';
  const daysSince = lastPurchaseDate ? daysBetweenIso(lastPurchaseDate, referenceDateIso) : 0;
  if (daysSince > 45) return 'inactive';
  if (count >= 4) return 'regular';
  if (count >= 2) return 'returning';
  return 'new';
}

export const SEGMENT_LABELS: Record<CustomerSegment, string> = {
  new: 'New',
  returning: 'Returning',
  regular: 'Regular',
  inactive: 'Inactive',
};

export interface CustomerInsight {
  customerId: string;
  segment: CustomerSegment;
  recordedOrderCount: number;
  recordedLifetimeSpendPkr: number;
  lastPurchaseDate: string;
  daysSinceLastPurchase: number | null;
  topProducts: { name: string; quantity: number; spendPkr: number }[];
  pointsBalance: number;
  pointsEarned: number;
  pointsRedeemed: number;
}

export function computeCustomerInsightsMap(params: {
  customers: CustomerRecord[];
  posSales: PosSaleRecord[];
  invoices: InvoiceRecord[];
  loyaltyTransactions: LoyaltyTransactionRecord[];
  referenceDateIso: string;
}): Map<string, CustomerInsight> {
  const { customers, posSales, invoices, loyaltyTransactions, referenceDateIso } = params;
  const map = new Map<string, CustomerInsight>();

  for (const c of customers) {
    const linkedSales = posSales.filter((s) => s.customerId === c.id);
    const linkedPaidInvoices = invoices.filter(
      (inv) => inv.customerId === c.id && inv.status === 'paid'
    );
    const linkedLoyalty = loyaltyTransactions.filter((lt) => lt.customerId === c.id);

    const productFreq = new Map<string, { name: string; quantity: number; spendPkr: number }>();
    let posTotal = 0;
    let latestDate = c.lastPurchaseDate || '';

    for (const s of linkedSales) {
      posTotal += s.totalPkr;
      if (!latestDate || s.date > latestDate) latestDate = s.date;
      for (const it of s.items) {
        const cur = productFreq.get(it.name) ?? { name: it.name, quantity: 0, spendPkr: 0 };
        cur.quantity += it.quantity;
        cur.spendPkr += it.totalPkr;
        productFreq.set(it.name, cur);
      }
    }

    let invTotal = 0;
    for (const inv of linkedPaidInvoices) {
      invTotal += inv.totalPkr;
      if (!latestDate || inv.issueDate > latestDate) latestDate = inv.issueDate;
      for (const it of inv.items) {
        const cur = productFreq.get(it.name) ?? { name: it.name, quantity: 0, spendPkr: 0 };
        cur.quantity += it.quantity;
        cur.spendPkr += it.totalPkr;
        productFreq.set(it.name, cur);
      }
    }

    const recordedOrderCount = Math.max(
      c.purchaseCount || 0,
      linkedSales.length + linkedPaidInvoices.length
    );
    const recordedLifetimeSpendPkr = Math.max(
      c.totalPurchasesPkr || 0,
      Math.round((posTotal + invTotal) * 100) / 100
    );

    const segment = classifyCustomerSegment(recordedOrderCount, latestDate, referenceDateIso);
    const daysSinceLastPurchase = latestDate
      ? daysBetweenIso(latestDate, referenceDateIso)
      : null;

    const topProducts = Array.from(productFreq.values())
      .sort((a, b) => b.quantity - a.quantity || b.spendPkr - a.spendPkr)
      .slice(0, 4);

    let txEarned = 0;
    let txRedeemed = 0;
    for (const lt of linkedLoyalty) {
      if (lt.pointsDelta > 0) txEarned += lt.pointsDelta;
      else txRedeemed += Math.abs(lt.pointsDelta);
    }

    map.set(c.id, {
      customerId: c.id,
      segment,
      recordedOrderCount,
      recordedLifetimeSpendPkr,
      lastPurchaseDate: latestDate,
      daysSinceLastPurchase,
      topProducts,
      pointsBalance: Math.max(0, Math.floor(c.loyaltyPoints ?? 0)),
      pointsEarned: Math.max(c.lifetimePointsEarned ?? 0, txEarned),
      pointsRedeemed: Math.max(c.lifetimePointsRedeemed ?? 0, txRedeemed),
    });
  }

  return map;
}

export interface CrmDashboardStats {
  totalCustomers: number;
  segmentCounts: Record<CustomerSegment, number>;
  returningOrRegularCount: number;
  totalPointsIssued: number;
  totalPointsRedeemed: number;
  activeCustomersByMonth: { month: string; activeCustomers: number; orders: number }[];
}

export function computeCrmDashboardStats(params: {
  customers: CustomerRecord[];
  posSales: PosSaleRecord[];
  invoices: InvoiceRecord[];
  loyaltyTransactions: LoyaltyTransactionRecord[];
  referenceDateIso: string;
}): CrmDashboardStats {
  const insights = computeCustomerInsightsMap(params);
  const segmentCounts: Record<CustomerSegment, number> = {
    new: 0,
    returning: 0,
    regular: 0,
    inactive: 0,
  };

  for (const ins of insights.values()) {
    segmentCounts[ins.segment] += 1;
  }

  let totalPointsIssued = 0;
  let totalPointsRedeemed = 0;
  if (params.loyaltyTransactions.length > 0) {
    for (const lt of params.loyaltyTransactions) {
      if (lt.pointsDelta > 0) totalPointsIssued += lt.pointsDelta;
      else totalPointsRedeemed += Math.abs(lt.pointsDelta);
    }
  } else {
    for (const c of params.customers) {
      totalPointsIssued += Math.max(0, c.lifetimePointsEarned ?? 0);
      totalPointsRedeemed += Math.max(0, c.lifetimePointsRedeemed ?? 0);
    }
  }

  const monthBuckets = new Map<string, { customers: Set<string>; orders: number }>();
  for (const s of params.posSales) {
    if (!s.customerId || !s.date) continue;
    const m = s.date.slice(0, 7);
    const cur = monthBuckets.get(m) ?? { customers: new Set<string>(), orders: 0 };
    cur.customers.add(s.customerId);
    cur.orders += 1;
    monthBuckets.set(m, cur);
  }
  for (const inv of params.invoices) {
    if (!inv.customerId || inv.status !== 'paid' || !inv.issueDate) continue;
    const m = inv.issueDate.slice(0, 7);
    const cur = monthBuckets.get(m) ?? { customers: new Set<string>(), orders: 0 };
    cur.customers.add(inv.customerId);
    cur.orders += 1;
    monthBuckets.set(m, cur);
  }

  const activeCustomersByMonth = Array.from(monthBuckets.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-6)
    .map(([month, data]) => ({
      month,
      activeCustomers: data.customers.size,
      orders: data.orders,
    }));

  return {
    totalCustomers: params.customers.length,
    segmentCounts,
    returningOrRegularCount: segmentCounts.returning + segmentCounts.regular,
    totalPointsIssued,
    totalPointsRedeemed,
    activeCustomersByMonth,
  };
}
