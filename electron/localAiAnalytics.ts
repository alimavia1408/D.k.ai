/**
 * Strictly read-only local business analytics & token-budgeted RAG context builder.
 * Strips ALL database credentials, password hashes, emails, phone numbers, and PII
 * before assembling prompts for the local llama.cpp model.
 */

export type LocalAiTaskType =
  | 'assistant_qa'
  | 'sales_analysis'
  | 'inventory_analysis'
  | 'demand_forecast'
  | 'product_description'
  | 'marketing_message'
  | 'customer_reply'
  | 'urdu_translator'
  | 'nl_query';

export type AiSalesPeriod = 'daily' | 'weekly' | 'monthly';
export type AiLanguage = 'en' | 'ur' | 'roman_ur';

export interface ProposedAiAction {
  id: string;
  type: 'restock_product' | 'update_price';
  productId: string;
  productName: string;
  currentValue: number;
  proposedValue: number;
  summary: string;
  reason: string;
}

export interface DemandEstimateItem {
  productId: string;
  name: string;
  sku: string;
  currentStock: number;
  lowStockThreshold: number;
  soldLast7Days: number;
  soldLast30Days: number;
  avgDailyUnits: number;
  daysOfStockLeft: number | null;
  recommendedReorderQty: number;
  estimatedReorderCostPkr: number;
  urgency: 'critical' | 'warning' | 'healthy';
}

export interface SalesPeriodStats {
  period: AiSalesPeriod;
  days: number;
  revenuePkr: number;
  expensesPkr: number;
  refundsPkr: number;
  netProfitPkr: number;
  saleCount: number;
  avgOrderValuePkr: number;
  paymentBreakdown: Record<string, number>;
  topProducts: Array<{ name: string; qty: number; revenuePkr: number }>;
}

export interface ReadOnlyShopAnalytics {
  generatedAtIso: string;
  shopName: string;
  businessType: string;
  daily: SalesPeriodStats;
  weekly: SalesPeriodStats;
  monthly: SalesPeriodStats;
  inventory: {
    totalProducts: number;
    totalUnits: number;
    costValuePkr: number;
    retailValuePkr: number;
    outOfStockCount: number;
    lowStockCount: number;
    lowStockItems: Array<{
      id: string;
      name: string;
      sku: string;
      quantity: number;
      threshold: number;
      purchasePricePkr: number;
      sellingPricePkr: number;
    }>;
  };
  demandEstimates: DemandEstimateItem[];
  suggestedActions: ProposedAiAction[];
}

interface RawProduct {
  id?: string;
  name?: string;
  sku?: string;
  category?: string;
  quantity?: number;
  lowStockThreshold?: number;
  purchasePricePkr?: number;
  sellingPricePkr?: number;
}

interface RawSaleItem {
  productId?: string;
  name?: string;
  productName?: string;
  quantity?: number;
  qty?: number;
  totalPkr?: number;
  lineTotalPkr?: number;
  unitPricePkr?: number;
}

interface RawPosSale {
  date?: string;
  totalPkr?: number;
  paymentMethod?: string;
  status?: string;
  refunded?: boolean;
  items?: RawSaleItem[];
}

interface RawTransaction {
  date?: string;
  type?: string;
  amountPkr?: number;
  paymentMethod?: string;
  category?: string;
  description?: string;
}

interface RawRefund {
  date?: string;
  totalRefundPkr?: number;
  refundAmountPkr?: number;
  amountPkr?: number;
}

function asArray<T>(val: unknown): T[] {
  return Array.isArray(val) ? (val as T[]) : [];
}

function toNum(val: unknown, fallback = 0): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function dateOffsetIso(baseDate: string, daysAgo: number): string {
  const parsed = new Date(`${baseDate}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) {
    const fallback = new Date();
    fallback.setUTCDate(fallback.getUTCDate() - daysAgo);
    return fallback.toISOString().slice(0, 10);
  }
  parsed.setUTCDate(parsed.getUTCDate() - daysAgo);
  return parsed.toISOString().slice(0, 10);
}

function computePeriodStats(
  period: AiSalesPeriod,
  days: number,
  todayIso: string,
  posSales: RawPosSale[],
  transactions: RawTransaction[],
  refunds: RawRefund[]
): SalesPeriodStats {
  const startIso = dateOffsetIso(todayIso, days - 1);
  let revenuePkr = 0;
  let expensesPkr = 0;
  let refundsPkr = 0;
  let saleCount = 0;
  const paymentBreakdown: Record<string, number> = {};
  const productMap = new Map<string, { name: string; qty: number; revenuePkr: number }>();

  for (const sale of posSales) {
    const d = String(sale.date || '').slice(0, 10);
    if (!d || d < startIso || d > todayIso) continue;
    const total = Math.max(0, toNum(sale.totalPkr));
    revenuePkr += total;
    saleCount += 1;
    const method = String(sale.paymentMethod || 'cash').toLowerCase();
    paymentBreakdown[method] = (paymentBreakdown[method] || 0) + total;

    for (const item of asArray<RawSaleItem>(sale.items)) {
      const name = String(item.name || item.productName || 'Item').trim().slice(0, 60);
      const qty = Math.max(0, toNum(item.quantity ?? item.qty, 0));
      const lineTotal = Math.max(
        0,
        toNum(item.totalPkr ?? item.lineTotalPkr, qty * toNum(item.unitPricePkr, 0))
      );
      const prev = productMap.get(name) || { name, qty: 0, revenuePkr: 0 };
      prev.qty += qty;
      prev.revenuePkr += lineTotal;
      productMap.set(name, prev);
    }
  }

  for (const tx of transactions) {
    const d = String(tx.date || '').slice(0, 10);
    if (!d || d < startIso || d > todayIso) continue;
    const amount = Math.max(0, toNum(tx.amountPkr));
    if (tx.type === 'expense') {
      expensesPkr += amount;
    } else if (tx.type === 'sale') {
      const desc = String(tx.description || '');
      // Avoid double-counting transactions generated automatically by POS checkouts
      if (!desc.startsWith('POS Sale')) {
        revenuePkr += amount;
        saleCount += 1;
        const method = String(tx.paymentMethod || 'cash').toLowerCase();
        paymentBreakdown[method] = (paymentBreakdown[method] || 0) + amount;
      }
    }
  }

  for (const ref of refunds) {
    const d = String(ref.date || '').slice(0, 10);
    if (!d || d < startIso || d > todayIso) continue;
    refundsPkr += Math.max(0, toNum(ref.totalRefundPkr ?? ref.refundAmountPkr ?? ref.amountPkr));
  }

  const netSales = Math.max(0, revenuePkr - refundsPkr);
  const topProducts = Array.from(productMap.values())
    .sort((a, b) => b.revenuePkr - a.revenuePkr)
    .slice(0, 8);

  return {
    period,
    days,
    revenuePkr: Math.round(revenuePkr),
    expensesPkr: Math.round(expensesPkr),
    refundsPkr: Math.round(refundsPkr),
    netProfitPkr: Math.round(netSales - expensesPkr),
    saleCount,
    avgOrderValuePkr: saleCount > 0 ? Math.round(revenuePkr / saleCount) : 0,
    paymentBreakdown,
    topProducts,
  };
}

/**
 * Computes completely read-only, PII-free retail analytics and 14-day demand estimates
 * directly from a workspace snapshot.
 */
export function buildReadOnlyShopAnalytics(
  snapshot: Record<string, unknown> | null,
  todayIso = new Date().toISOString().slice(0, 10)
): ReadOnlyShopAnalytics {
  const profile = (snapshot?.profile ?? {}) as Record<string, unknown>;
  const shopName = String(profile.shopName || 'DukaanAI Shop').slice(0, 80);
  const businessType = String(profile.businessType || 'retail').slice(0, 40);

  const products = asArray<RawProduct>(snapshot?.products);
  const posSales = asArray<RawPosSale>(snapshot?.posSales);
  const transactions = asArray<RawTransaction>(snapshot?.transactions);
  const refunds = asArray<RawRefund>(snapshot?.refunds);

  const daily = computePeriodStats('daily', 1, todayIso, posSales, transactions, refunds);
  const weekly = computePeriodStats('weekly', 7, todayIso, posSales, transactions, refunds);
  const monthly = computePeriodStats('monthly', 30, todayIso, posSales, transactions, refunds);

  // Inventory metrics
  let totalUnits = 0;
  let costValuePkr = 0;
  let retailValuePkr = 0;
  let outOfStockCount = 0;
  const lowStockItems: ReadOnlyShopAnalytics['inventory']['lowStockItems'] = [];

  for (const p of products) {
    const qty = Math.max(0, toNum(p.quantity));
    const threshold = Math.max(0, toNum(p.lowStockThreshold, 5));
    const cost = Math.max(0, toNum(p.purchasePricePkr));
    const sell = Math.max(0, toNum(p.sellingPricePkr));
    totalUnits += qty;
    costValuePkr += qty * cost;
    retailValuePkr += qty * sell;
    if (qty <= 0) outOfStockCount += 1;
    if (qty <= threshold) {
      lowStockItems.push({
        id: String(p.id || ''),
        name: String(p.name || 'Unnamed Product').slice(0, 80),
        sku: String(p.sku || '').slice(0, 40),
        quantity: qty,
        threshold,
        purchasePricePkr: cost,
        sellingPricePkr: sell,
      });
    }
  }
  lowStockItems.sort((a, b) => a.quantity - b.quantity);

  // Historical demand velocity (last 7 and 30 days)
  const start7 = dateOffsetIso(todayIso, 6);
  const start30 = dateOffsetIso(todayIso, 29);
  const sold7Map = new Map<string, number>();
  const sold30Map = new Map<string, number>();

  for (const sale of posSales) {
    const d = String(sale.date || '').slice(0, 10);
    if (!d || d < start30 || d > todayIso) continue;
    for (const item of asArray<RawSaleItem>(sale.items)) {
      const key = String(item.productId || item.name || item.productName || '').trim();
      if (!key) continue;
      const qty = Math.max(0, toNum(item.quantity ?? item.qty, 0));
      sold30Map.set(key, (sold30Map.get(key) || 0) + qty);
      if (d >= start7) {
        sold7Map.set(key, (sold7Map.get(key) || 0) + qty);
      }
    }
  }

  const demandEstimates: DemandEstimateItem[] = products.map((p) => {
    const pid = String(p.id || '');
    const pname = String(p.name || 'Unnamed Product').slice(0, 80);
    const sold30 = (sold30Map.get(pid) || 0) + (pid ? 0 : sold30Map.get(pname) || 0);
    const sold7 = (sold7Map.get(pid) || 0) + (pid ? 0 : sold7Map.get(pname) || 0);
    // Weighted daily velocity: gives higher weight to recent 7-day trend when available
    const avgDailyUnits = Number(((sold30 / 30) * 0.4 + (sold7 / 7) * 0.6).toFixed(2));
    const currentStock = Math.max(0, toNum(p.quantity));
    const threshold = Math.max(0, toNum(p.lowStockThreshold, 5));
    const daysOfStockLeft =
      avgDailyUnits > 0 ? Math.round((currentStock / avgDailyUnits) * 10) / 10 : null;
    // Target 14 days of demand cover or at least 2× threshold
    const targetCover = Math.max(threshold * 2, Math.ceil(avgDailyUnits * 14));
    const recommendedReorderQty = Math.max(0, targetCover - currentStock);
    const purchasePrice = Math.max(0, toNum(p.purchasePricePkr));

    let urgency: 'critical' | 'warning' | 'healthy' = 'healthy';
    if (currentStock <= 0 || (daysOfStockLeft !== null && daysOfStockLeft <= 3)) {
      urgency = 'critical';
    } else if (
      currentStock <= threshold ||
      (daysOfStockLeft !== null && daysOfStockLeft <= 7)
    ) {
      urgency = 'warning';
    }

    return {
      productId: pid,
      name: pname,
      sku: String(p.sku || '').slice(0, 40),
      currentStock,
      lowStockThreshold: threshold,
      soldLast7Days: sold7,
      soldLast30Days: sold30,
      avgDailyUnits,
      daysOfStockLeft,
      recommendedReorderQty,
      estimatedReorderCostPkr: Math.round(recommendedReorderQty * purchasePrice),
      urgency,
    };
  });

  demandEstimates.sort((a, b) => {
    const rank = { critical: 0, warning: 1, healthy: 2 };
    if (rank[a.urgency] !== rank[b.urgency]) return rank[a.urgency] - rank[b.urgency];
    return b.avgDailyUnits - a.avgDailyUnits;
  });

  // Safe owner-confirmed restock proposals (NEVER auto-applied)
  const suggestedActions: ProposedAiAction[] = demandEstimates
    .filter((item) => item.productId && item.urgency !== 'healthy' && item.recommendedReorderQty > 0)
    .slice(0, 4)
    .map((item) => ({
      id: `act_restock_${item.productId}`,
      type: 'restock_product',
      productId: item.productId,
      productName: item.name,
      currentValue: item.currentStock,
      proposedValue: item.currentStock + item.recommendedReorderQty,
      summary: `Add +${item.recommendedReorderQty} units to "${item.name}" (${item.currentStock} → ${item.currentStock + item.recommendedReorderQty})`,
      reason:
        item.daysOfStockLeft !== null
          ? `~${item.daysOfStockLeft} days of stock left at ${item.avgDailyUnits}/day`
          : `At/below low-stock threshold (${item.lowStockThreshold})`,
    }));

  return {
    generatedAtIso: new Date().toISOString(),
    shopName,
    businessType,
    daily,
    weekly,
    monthly,
    inventory: {
      totalProducts: products.length,
      totalUnits,
      costValuePkr: Math.round(costValuePkr),
      retailValuePkr: Math.round(retailValuePkr),
      outOfStockCount,
      lowStockCount: lowStockItems.length,
      lowStockItems: lowStockItems.slice(0, 15),
    },
    demandEstimates: demandEstimates.slice(0, 20),
    suggestedActions,
  };
}

/**
 * Formats a compact, strictly read-only business snapshot for 2048-context quantized local models.
 * Guaranteed zero DB secrets, zero customer phone numbers, zero staff password hashes.
 */
export function buildCompactPromptContext(
  analytics: ReadOnlyShopAnalytics,
  userQuery: string,
  maxChars = 2400
): string {
  const fmt = (n: number) => `Rs.${n.toLocaleString('en-PK')}`;
  const lines: string[] = [
    `Shop: ${analytics.shopName} (${analytics.businessType})`,
    `Today: Rev ${fmt(analytics.daily.revenuePkr)} | Sales ${analytics.daily.saleCount} | Exp ${fmt(analytics.daily.expensesPkr)} | Refunds ${fmt(analytics.daily.refundsPkr)} | Net ${fmt(analytics.daily.netProfitPkr)}`,
    `Last 7d: Rev ${fmt(analytics.weekly.revenuePkr)} | Sales ${analytics.weekly.saleCount} | Exp ${fmt(analytics.weekly.expensesPkr)} | Net ${fmt(analytics.weekly.netProfitPkr)} | AvgBill ${fmt(analytics.weekly.avgOrderValuePkr)}`,
    `Last 30d: Rev ${fmt(analytics.monthly.revenuePkr)} | Sales ${analytics.monthly.saleCount} | Exp ${fmt(analytics.monthly.expensesPkr)} | Refunds ${fmt(analytics.monthly.refundsPkr)} | Net ${fmt(analytics.monthly.netProfitPkr)}`,
    `Stock: ${analytics.inventory.totalProducts} products, ${analytics.inventory.totalUnits} units, Cost ${fmt(analytics.inventory.costValuePkr)}, Retail ${fmt(analytics.inventory.retailValuePkr)}, Out=${analytics.inventory.outOfStockCount}, Low=${analytics.inventory.lowStockCount}`,
  ];

  if (analytics.monthly.topProducts.length > 0) {
    lines.push(
      `Top 30d Sellers: ${analytics.monthly.topProducts
        .slice(0, 5)
        .map((p) => `${p.name} (${p.qty}u, ${fmt(p.revenuePkr)})`)
        .join('; ')}`
    );
  }

  if (analytics.inventory.lowStockItems.length > 0) {
    lines.push(
      `Low Stock: ${analytics.inventory.lowStockItems
        .slice(0, 8)
        .map((p) => `${p.name} [qty:${p.quantity}, min:${p.threshold}]`)
        .join('; ')}`
    );
  }

  const urgentDemand = analytics.demandEstimates.filter((d) => d.urgency !== 'healthy').slice(0, 6);
  if (urgentDemand.length > 0) {
    lines.push(
      `Reorder Forecast: ${urgentDemand
        .map(
          (d) =>
            `${d.name} (${d.avgDailyUnits}/day, ${d.daysOfStockLeft ?? 'N/A'}d left, suggest +${d.recommendedReorderQty}u)`
        )
        .join('; ')}`
    );
  }

  // Keyword-match relevant products for natural-language queries
  const tokens = userQuery
    .toLowerCase()
    .split(/[^a-z0-9\u0600-\u06ff]+/)
    .filter((t) => t.length >= 2);
  if (tokens.length > 0) {
    const matched = analytics.demandEstimates.filter((d) => {
      const hay = `${d.name} ${d.sku}`.toLowerCase();
      return tokens.some((tk) => hay.includes(tk));
    });
    if (matched.length > 0) {
      lines.push(
        `Matched Items: ${matched
          .slice(0, 6)
          .map(
            (d) =>
              `${d.name} (SKU:${d.sku || '-'}, stock:${d.currentStock}, 7d:${d.soldLast7Days}, 30d:${d.soldLast30Days})`
          )
          .join('; ')}`
      );
    }
  }

  const joined = lines.join('\n');
  return joined.length > maxChars ? `${joined.slice(0, maxChars)}\n[truncated]` : joined;
}

export function buildLocalChatMessages(params: {
  task: LocalAiTaskType;
  language: AiLanguage;
  shopContext: string;
  userInput: string;
  productName?: string;
  pricePkr?: number;
  platform?: string;
  tone?: string;
  details?: string;
  scenario?: string;
}): Array<{ role: 'system' | 'user'; content: string }> {
  const langInstruction =
    params.language === 'ur'
      ? 'Respond clearly in Urdu script (اردو). Keep PKR numbers exact (e.g. Rs. 1,500).'
      : params.language === 'roman_ur'
        ? 'Respond in polite Pakistani Roman Urdu (easy everyday wording). Keep PKR numbers exact.'
        : 'Respond in clear, concise English. Keep PKR numbers exact.';

  const systemContent = [
    'You are DukaanAI, an offline retail business assistant running locally inside a Pakistani shop POS.',
    'STRICT RULES:',
    '- Use ONLY the shop data provided below. Never invent sales, stock, prices, or customer details.',
    '- You have READ-ONLY access to shop data. Never claim you modified stock, prices, or invoices.',
    '- Keep answers short, practical, and easy for a shop owner to scan.',
    langInstruction,
    '',
    'READ-ONLY SHOP SNAPSHOT:',
    params.shopContext,
  ].join('\n');

  let userContent = params.userInput.trim();
  if (params.task === 'product_description') {
    userContent = `Write a clear, appealing retail product description for: ${params.productName || 'Product'}. Price: ${params.pricePkr ? `Rs. ${params.pricePkr}` : 'Not specified'}. Details: ${params.details || 'General retail quality.'}`;
  } else if (params.task === 'marketing_message') {
    userContent = `Write a short ${params.tone || 'friendly'} marketing message for ${params.platform || 'WhatsApp/Instagram'} promoting: ${params.productName || 'Product'}. Price: ${params.pricePkr ? `Rs. ${params.pricePkr}` : 'Check in-store'}. Details: ${params.details || 'Limited stock.'}`;
  } else if (params.task === 'customer_reply') {
    userContent = `Scenario: ${params.scenario || 'General inquiry'}. Customer message: "${params.userInput.trim()}". Write a polite, helpful shop reply.`;
  } else if (params.task === 'urdu_translator') {
    userContent = `Translate this retail/business text accurately while preserving PKR prices and product codes:\n${params.userInput.trim()}`;
  } else if (params.task === 'sales_analysis') {
    userContent =
      params.userInput.trim() ||
      'Summarize daily, weekly, and monthly sales performance, profit trend, top sellers, and 2 actionable next steps.';
  } else if (params.task === 'inventory_analysis') {
    userContent =
      params.userInput.trim() ||
      'Analyze current inventory health, highlight out-of-stock/low-stock items, and give clear restocking priorities.';
  } else if (params.task === 'demand_forecast') {
    userContent =
      params.userInput.trim() ||
      'Based on historical 7-day and 30-day sales velocity in the snapshot, explain expected demand and recommended reorder quantities.';
  }

  return [
    { role: 'system', content: systemContent },
    { role: 'user', content: userContent.slice(0, 1600) },
  ];
}
