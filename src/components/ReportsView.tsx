import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Download,
  Printer,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useTheme } from '../theme/ThemeContext';
import {
  exportRowsToCsv,
  formatPkr,
  LANGUAGE_LABELS,
  PAYMENT_METHOD_LABELS,
  PRODUCT_CATEGORIES,
  todayIsoDate,
  type InvoiceRecord,
  type LanguageCode,
  type PaymentMethod,
  type PosSaleRecord,
  type ProductRecord,
  type RefundRecord,
  type ShopProfile,
  type TransactionRecord,
} from '../types';
import {
  computeBusinessAnalytics,
  type GroupMode,
  type StatusFilter,
} from '../utils/analytics';

interface ReportsViewProps {
  profile: ShopProfile | null;
  products: ProductRecord[];
  posSales: PosSaleRecord[];
  refunds?: RefundRecord[];
  transactions: TransactionRecord[];
  invoices: InvoiceRecord[];
  demoMode?: boolean;
}

function daysAgoIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function monthStartIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}

const PAYMENT_BAR_COLORS: Record<PaymentMethod, string> = {
  cash: 'bg-gradient-to-r from-emerald-500 to-teal-500',
  card: 'bg-gradient-to-r from-blue-600 to-indigo-600',
  easypaisa: 'bg-gradient-to-r from-teal-500 to-cyan-500',
  jazzcash: 'bg-gradient-to-r from-orange-500 to-amber-500',
  bank_transfer: 'bg-gradient-to-r from-violet-500 to-purple-600',
  cod: 'bg-gradient-to-r from-rose-500 to-pink-500',
};

export function ReportsView({
  profile,
  products,
  posSales,
  refunds = [],
  transactions,
  invoices,
  demoMode = false,
}: ReportsViewProps) {
  const { isDark } = useTheme();
  const [groupMode, setGroupMode] = useState<GroupMode>('daily');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [category, setCategory] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | 'all'>('all');
  const [status, setStatus] = useState<StatusFilter>('all');

  const [aiLang, setAiLang] = useState<LanguageCode>(profile?.defaultLanguage ?? 'en');
  const [aiSummary, setAiSummary] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const invertedDates = Boolean(fromDate && toDate && fromDate > toDate);

  const availableCategories = useMemo(() => {
    const set = new Set<string>(PRODUCT_CATEGORIES);
    for (const p of products) {
      if (p.category) set.add(p.category);
    }
    return Array.from(set);
  }, [products]);

  const analytics = useMemo(
    () =>
      computeBusinessAnalytics({
        transactions,
        posSales,
        refunds,
        products,
        invoices,
        filters: {
          groupMode,
          fromDate: invertedDates ? '' : fromDate,
          toDate: invertedDates ? '' : toDate,
          category,
          paymentMethod,
          status,
        },
      }),
    [transactions, posSales, refunds, products, invoices, groupMode, fromDate, toDate, category, paymentMethod, status, invertedDates]
  );

  const periodLabel = fromDate || toDate ? `${fromDate || 'Start'} to ${toDate || 'Today'}` : 'All recorded dates';

  const handleExport = () => {
    const shopName = profile?.shopName || 'DukaanAI Shop';
    exportRowsToCsv(
      `dukaanai-${groupMode}-analytics-${todayIsoDate()}.csv`,
      [
        'Business',
        'Reporting Period',
        'Currency',
        'Period Bucket',
        'Sale Entries',
        'Refund Entries',
        'Expense Entries',
        'Gross Sales (PKR)',
        'Refunds (PKR)',
        'Net Sales (PKR)',
        'Expenses (PKR)',
        'Net Cashflow Profit (PKR)',
      ],
      analytics.groupedRows.map((r) => [
        shopName,
        periodLabel,
        'PKR',
        r.period,
        String(r.saleCount),
        String(r.refundCount),
        String(r.expenseCount),
        String(r.grossSales),
        String(r.refunds),
        String(r.sales),
        String(r.expenses),
        String(r.net),
      ])
    );
  };

  const handleGenerateAiInsights = async () => {
    setAiError(null);
    setAiLoading(true);
    try {
      const topProducts =
        analytics.bestSellers
          .slice(0, 5)
          .map((b, i) => `${i + 1}. ${b.name} (${b.unitsSold} sold, ${formatPkr(b.revenuePkr)})`)
          .join('\n') || 'No product sales recorded in this period.';
      const lowStock =
        analytics.restockSuggestions
          .slice(0, 5)
          .map((r) => `• ${r.name}: ${r.currentStock} left (suggested reorder: ${r.suggestedReorderQty})`)
          .join('\n') || 'No urgent low-stock items detected.';
      const trendLine =
        analytics.salesChangePercent !== null
          ? `Sales vs previous period (${analytics.previousPeriodLabel}): ${analytics.salesChangePercent >= 0 ? '+' : ''}${analytics.salesChangePercent}%`
          : 'No previous period sales data available for comparison.';
      const summary = [
        `Offline Business Summary — ${profile?.shopName || 'DukaanAI Shop'} (${periodLabel})`,
        `• Gross Sales: ${formatPkr(analytics.grossSalesPkr)} (${analytics.saleTransactionCount} sale(s))`,
        `• Refunds: ${formatPkr(analytics.totalRefundsPkr)} (${analytics.refundCount} refund(s))`,
        `• Net Sales: ${formatPkr(analytics.netSalesPkr)} | Avg Order: ${formatPkr(analytics.averageOrderValuePkr)}`,
        `• Expenses: ${formatPkr(analytics.totalExpensesPkr)} | Net Cashflow: ${formatPkr(analytics.netCashflowProfitPkr)}`,
        `• ${trendLine}`,
        `\nTop Products:\n${topProducts}`,
        `\nRestock Watchlist:\n${lowStock}`,
      ].join('\n');
      setAiSummary(summary);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Could not generate offline summary.');
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Print-only Header */}
      <div className="hidden print:block border-b border-slate-300 dark:border-slate-600 pb-4 mb-4">
        <h1 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
          {profile?.shopName || 'DukaanAI Shop'} — Business Analytics Report
        </h1>
        <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
          Period: {periodLabel} · Currency: PKR · Generated: {todayIsoDate()}
        </p>
      </div>

      {/* Screen Header */}
      <div className="no-print flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold text-[#2563EB] dark:text-blue-400 tracking-wide">Business Intelligence</p>
          <h1 className="font-display text-xl sm:text-2xl font-bold tracking-[-0.02em] text-[#0F172A] dark:text-slate-100">
            Reports &amp; Analytics
          </h1>
          <p className="text-xs sm:text-sm text-[#64748B] dark:text-slate-400 mt-0.5">
            Sales, profit, inventory valuation, and AI summaries built strictly from recorded PKR data.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => window.print()}
            className="arctic-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-xl whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            Print / PDF
          </button>
          <button
            type="button"
            onClick={handleExport}
            disabled={analytics.groupedRows.length === 0}
            className="arctic-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium disabled:opacity-45 rounded-xl whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="no-print arctic-card rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-[#F1F5F9] dark:bg-slate-800/80 border border-[#E2E8F0] dark:border-slate-700/80 rounded-xl">
            {(['daily', 'weekly', 'monthly'] as GroupMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setGroupMode(m)}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg capitalize transition-all cursor-pointer ${
                  groupMode === m
                    ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-sm'
                    : 'text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white'
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { label: '7d', from: daysAgoIso(6), to: todayIsoDate() },
              { label: '30d', from: daysAgoIso(29), to: todayIsoDate() },
              { label: 'This month', from: monthStartIso(), to: todayIsoDate() },
              { label: 'All', from: '', to: '' },
            ].map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setFromDate(preset.from);
                  setToDate(preset.to);
                }}
                className="arctic-btn-secondary px-2.5 py-1.5 text-xs font-medium rounded-lg"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            aria-label="Report start date"
            className="arctic-input px-3 py-2 font-mono rounded-xl"
          />
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            aria-label="Report end date"
            className="arctic-input px-3 py-2 font-mono rounded-xl"
          />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            aria-label="Filter by product category"
            className="arctic-input px-3 py-2 rounded-xl"
          >
            <option value="">All product categories</option>
            {availableCategories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod | 'all')}
            aria-label="Filter by payment method"
            className="arctic-input px-3 py-2 rounded-xl"
          >
            <option value="all">All payment methods</option>
            {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((m) => (
              <option key={m} value={m}>
                {PAYMENT_METHOD_LABELS[m]}
              </option>
            ))}
          </select>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as StatusFilter)}
            aria-label="Filter by transaction or invoice status"
            className="arctic-input px-3 py-2 rounded-xl"
          >
            <option value="all">All statuses</option>
            <option value="completed">Completed / Paid</option>
            <option value="paid">Invoices: Paid</option>
            <option value="unpaid">Invoices: Unpaid</option>
            <option value="cancelled">Invoices: Cancelled</option>
          </select>
        </div>
      </div>

      {invertedDates && (
        <div className="px-4 py-2.5 rounded-xl text-xs bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/35 text-amber-800 dark:text-amber-300">
          Start date is after end date. Showing all dates until the range is corrected.
        </div>
      )}

      {/* Sales, Refunds & Profit KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        <div className="kpi-sales rounded-2xl p-4">
          <p className="text-xs font-semibold text-emerald-900 dark:text-emerald-200">Gross sales</p>
          <p className="mt-1.5 font-mono text-xl font-bold text-emerald-950 dark:text-emerald-100 tabular-nums">
            {formatPkr(analytics.grossSalesPkr)}
          </p>
          <p className="mt-1 text-xs font-medium text-emerald-700/85 tabular-nums">
            {analytics.saleTransactionCount} sales · Avg {formatPkr(analytics.averageOrderValuePkr)}
          </p>
        </div>

        <div className="kpi-expenses rounded-2xl p-4">
          <p className="text-xs font-semibold text-rose-900 dark:text-rose-200">Refunds</p>
          <p className="mt-1.5 font-mono text-xl font-bold text-rose-700 dark:text-rose-300 tabular-nums">
            -{formatPkr(analytics.totalRefundsPkr)}
          </p>
          <p className="mt-1 text-xs font-medium text-rose-700/85 tabular-nums">
            {analytics.refundCount} return record(s)
          </p>
        </div>

        <div className="kpi-profit rounded-2xl p-4">
          <p className="text-xs font-semibold text-blue-900 dark:text-blue-200">Net sales</p>
          <p className="mt-1.5 font-mono text-xl font-bold text-blue-700 dark:text-blue-300 tabular-nums">
            {formatPkr(analytics.netSalesPkr)}
          </p>
          {analytics.previousPeriodLabel ? (
            <p className="mt-1 text-[11px] font-mono tabular-nums flex items-center gap-1">
              {analytics.salesChangePercent === null ? (
                <span className="text-blue-700/80">No prior data</span>
              ) : analytics.salesChangePercent >= 0 ? (
                <span className="text-emerald-700 dark:text-emerald-300 font-semibold inline-flex items-center gap-1">
                  <TrendingUp className="w-3 h-3" />+{analytics.salesChangePercent}% vs prior
                </span>
              ) : (
                <span className="text-rose-700 dark:text-rose-300 font-semibold inline-flex items-center gap-1">
                  <TrendingDown className="w-3 h-3" />{analytics.salesChangePercent}% vs prior
                </span>
              )}
            </p>
          ) : (
            <p className="mt-1 text-xs font-medium text-blue-700/85">Gross sales minus refunds</p>
          )}
        </div>

        <div className="kpi-expenses rounded-2xl p-4">
          <p className="text-xs font-semibold text-rose-900 dark:text-rose-200">Period expenses</p>
          <p className="mt-1.5 font-mono text-xl font-bold text-rose-950 dark:text-rose-100 tabular-nums">
            {formatPkr(analytics.totalExpensesPkr)}
          </p>
          <p className="mt-1 text-xs font-medium text-rose-700/85 tabular-nums">
            {analytics.expenseTransactionCount} expense entries
          </p>
        </div>

        <div className={`${analytics.netCashflowProfitPkr >= 0 ? 'kpi-profit' : 'kpi-expenses'} rounded-2xl p-4`}>
          <p
            className={`text-xs font-semibold ${
              analytics.netCashflowProfitPkr >= 0 ? 'text-blue-900 dark:text-blue-200' : 'text-rose-900 dark:text-rose-200'
            }`}
          >
            Net profit (cashflow)
          </p>
          <p
            className={`mt-1.5 font-mono text-xl font-bold tabular-nums ${
              analytics.netCashflowProfitPkr >= 0 ? 'text-blue-950 dark:text-blue-100' : 'text-rose-700 dark:text-rose-300'
            }`}
          >
            {formatPkr(analytics.netCashflowProfitPkr)}
          </p>
          <p
            className={`mt-1 text-xs font-medium ${
              analytics.netCashflowProfitPkr >= 0 ? 'text-blue-700/85' : 'text-rose-700/85'
            }`}
          >
            Net sales minus expenses
          </p>
        </div>
      </div>

      {/* Gross Profit & Inventory Valuation */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="arctic-card rounded-2xl p-5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[#0F172A] dark:text-slate-100">
              Estimated gross profit (itemized POS cost)
            </p>
            {analytics.grossMarginPercent !== null && (
              <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/35 px-2 py-0.5 rounded-md tabular-nums">
                {analytics.grossMarginPercent}% margin
              </span>
            )}
          </div>
          <p className="font-mono text-2xl font-semibold text-[#0F172A] dark:text-slate-100 tabular-nums">
            {formatPkr(analytics.estimatedGrossProfitPkr)}
          </p>
          <p className="text-xs text-[#64748B] dark:text-slate-400 tabular-nums">
            Calculated from {formatPkr(analytics.grossRevenueWithKnownCostPkr)} POS revenue minus{' '}
            {formatPkr(analytics.knownCogsPkr)} known cost.
          </p>
          {(analytics.posItemsMissingCostCount > 0 || analytics.manualSalesWithoutItemCostPkr > 0) && (
            <p className="text-[11px] text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/35 rounded-lg px-3 py-2">
              Missing cost excluded (never guessed): {analytics.posItemsMissingCostCount} POS item(s) without purchase price
              {analytics.manualSalesWithoutItemCostPkr > 0
                ? `, plus ${formatPkr(analytics.manualSalesWithoutItemCostPkr)} in manual ledger sales without item cost.`
                : '.'}
            </p>
          )}
        </div>

        <div className="arctic-card rounded-2xl p-5 space-y-2">
          <p className="text-xs font-semibold text-[#0F172A] dark:text-slate-100">Inventory valuation</p>
          <div className="grid grid-cols-2 gap-3 pt-1">
            <div className="kpi-inventory rounded-xl px-3.5 py-2.5">
              <p className="text-[11px] font-semibold text-purple-800 dark:text-purple-300">At purchase cost</p>
              <p className="font-mono text-xl font-bold text-purple-950 dark:text-purple-100 tabular-nums">
                {formatPkr(analytics.inventoryValueCostPkr)}
              </p>
            </div>
            <div className="kpi-profit rounded-xl px-3.5 py-2.5">
              <p className="text-[11px] font-semibold text-blue-800 dark:text-blue-300">At retail selling price</p>
              <p className="font-mono text-xl font-bold text-blue-950 dark:text-blue-100 tabular-nums">
                {formatPkr(analytics.inventoryRetailValuePkr)}
              </p>
            </div>
          </div>
          <p className="text-xs text-[#64748B] dark:text-slate-400">
            Invoices in view: {analytics.invoiceCounts.paid} paid ({formatPkr(analytics.invoiceTotals.paid)}) ·{' '}
            {analytics.invoiceCounts.unpaid} unpaid ({formatPkr(analytics.invoiceTotals.unpaid)}) ·{' '}
            {analytics.invoiceCounts.cancelled} cancelled
          </p>
          {analytics.productsMissingCostCount > 0 && (
            <p className="text-[11px] text-amber-800 dark:text-amber-300">
              {analytics.productsMissingCostCount} stocked product(s) are missing purchase cost and excluded from cost valuation.
            </p>
          )}
        </div>
      </div>

      {/* Chart + Payment Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 arctic-card rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h2 className="font-display text-base font-semibold text-[#0F172A] dark:text-slate-100 capitalize">
              {groupMode} sales vs expenses
            </h2>
            <div className="flex items-center gap-3 text-xs font-semibold text-[#475569] dark:text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                Sales
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
                Expenses
              </span>
            </div>
          </div>
          {analytics.groupedRows.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-sm text-[#64748B] dark:text-slate-400">
              No transactions found for the selected filters.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.groupedRows.slice(-14)} barGap={5}>
                  <defs>
                    <linearGradient id="repSalesBar" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#10B981" />
                      <stop offset="100%" stopColor="#059669" />
                    </linearGradient>
                    <linearGradient id="repExpBar" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#FB7185" />
                      <stop offset="100%" stopColor="#E11D48" />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke={isDark ? 'rgba(148,163,184,0.14)' : '#E2E8F0'}
                  />
                  <XAxis
                    dataKey="period"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: isDark ? '#94A3B8' : '#64748B' }}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    width={64}
                    tick={{ fontSize: 11, fill: isDark ? '#94A3B8' : '#64748B' }}
                    tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))}
                  />
                  <Tooltip
                    cursor={{ fill: isDark ? 'rgba(148,163,184,0.08)' : 'rgba(59,130,246,0.06)' }}
                    formatter={(value: unknown, name: unknown) => [
                      formatPkr(Number(value) || 0),
                      String(name || ''),
                    ]}
                    contentStyle={{
                      backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
                      border: isDark ? '1px solid #334155' : '1px solid #E2E8F0',
                      borderRadius: '12px',
                      fontSize: '12px',
                      color: isDark ? '#F1F5F9' : '#0F172A',
                      boxShadow: isDark
                        ? '0 12px 28px -8px rgba(0, 0, 0, 0.5)'
                        : '0 10px 24px -8px rgba(15, 23, 42, 0.14)',
                    }}
                    itemStyle={{ color: isDark ? '#F1F5F9' : '#0F172A' }}
                    labelStyle={{ color: isDark ? '#94A3B8' : '#64748B', marginBottom: 4 }}
                  />
                  <Bar dataKey="sales" name="Sales" fill="url(#repSalesBar)" radius={[6, 6, 0, 0]} maxBarSize={28} />
                  <Bar dataKey="expenses" name="Expenses" fill="url(#repExpBar)" radius={[6, 6, 0, 0]} maxBarSize={28} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-4 arctic-card rounded-2xl p-5">
          <h2 className="font-display text-base font-semibold text-[#0F172A] dark:text-slate-100 mb-3">
            Sales by payment method
          </h2>
          {analytics.paymentBreakdown.length === 0 ? (
            <p className="text-sm text-[#64748B] dark:text-slate-400 py-8 text-center">No sales yet.</p>
          ) : (
            <div className="space-y-3.5">
              {analytics.paymentBreakdown.map(([method, amt]) => {
                const pct =
                  analytics.totalSalesPkr > 0 ? Math.round((amt / analytics.totalSalesPkr) * 100) : 0;
                return (
                  <div key={method} className="space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold text-[#1E293B] dark:text-slate-100">
                        {PAYMENT_METHOD_LABELS[method]}
                      </span>
                      <span className="font-mono text-[#475569] dark:text-slate-300 tabular-nums">
                        {formatPkr(amt)} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2.5 bg-[#F1F5F9] dark:bg-slate-800/80 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${PAYMENT_BAR_COLORS[method] ?? 'bg-gradient-to-r from-blue-600 to-indigo-600'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Best Sellers, Fast vs Slow Movers, and Restock Suggestions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="arctic-card rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E2E8F0] dark:border-slate-700/80">
            <h2 className="font-display text-base font-semibold text-[#0F172A] dark:text-slate-100">
              Best-selling products (POS)
            </h2>
          </div>
          {analytics.bestSellers.length === 0 ? (
            <p className="py-10 text-center text-sm text-[#64748B] dark:text-slate-400">
              No itemized POS sales recorded in this range.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[420px] text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-[#E2E8F0] dark:border-slate-700/80 bg-[#F8FAFC] dark:bg-[#0F172A] text-xs font-semibold text-[#475569] dark:text-slate-300">
                    <th className="py-2.5 px-5">Product</th>
                    <th className="py-2.5 px-3 text-right">Units</th>
                    <th className="py-2.5 px-3 text-right">Revenue</th>
                    <th className="py-2.5 px-5 text-right">Est. GP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-800">
                  {analytics.bestSellers.map((row) => (
                    <tr key={row.productId} className="hover:bg-[#F8FAFC] dark:hover:bg-slate-800">
                      <td className="py-2.5 px-5 font-medium text-[#0F172A] dark:text-slate-100 truncate max-w-[180px]">
                        {row.name}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-[#475569] dark:text-slate-300 tabular-nums">
                        {row.unitsSold}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-[#2563EB] dark:text-blue-400 tabular-nums">
                        {formatPkr(row.revenuePkr)}
                      </td>
                      <td className="py-2.5 px-5 text-right font-mono text-emerald-700 dark:text-emerald-300 tabular-nums">
                        {row.costKnown ? formatPkr(row.estimatedGrossProfitPkr) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="arctic-card rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-[#0F172A] dark:text-slate-100">
              Stock velocity &amp; restocking
            </h2>
            <span className="text-[11px] text-[#64748B] dark:text-slate-400">Suggestions are estimates</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <p className="font-semibold text-[#0F172A] dark:text-slate-100 mb-2">Fast-moving</p>
              {analytics.fastMovers.length === 0 ? (
                <p className="text-[#64748B] dark:text-slate-400">No POS sales recorded yet.</p>
              ) : (
                <ul className="space-y-1.5">
                  {analytics.fastMovers.slice(0, 4).map((r) => (
                    <li key={r.productId} className="flex justify-between gap-2 text-[#475569] dark:text-slate-300">
                      <span className="truncate">{r.name}</span>
                      <span className="font-mono font-medium text-[#2563EB] dark:text-blue-400 tabular-nums shrink-0">
                        {r.unitsSold} sold
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <p className="font-semibold text-[#0F172A] dark:text-slate-100 mb-2">Slow-moving (0 sold)</p>
              {analytics.slowMovers.length === 0 ? (
                <p className="text-[#64748B] dark:text-slate-400">No unsold stocked items.</p>
              ) : (
                <ul className="space-y-1.5">
                  {analytics.slowMovers.slice(0, 4).map((r) => (
                    <li key={r.productId} className="flex justify-between gap-2 text-[#475569] dark:text-slate-300">
                      <span className="truncate">{r.name}</span>
                      <span className="font-mono text-[#64748B] dark:text-slate-400 tabular-nums shrink-0">
                        {r.currentStock} in stock
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {analytics.restockSuggestions.length > 0 && (
            <div className="pt-3 border-t border-[#E2E8F0] dark:border-slate-700/80">
              <p className="text-xs font-semibold text-amber-800 dark:text-amber-300 mb-2 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5" />
                Low-stock reorder estimates
              </p>
              <div className="space-y-1.5 text-xs">
                {analytics.restockSuggestions.slice(0, 4).map((r) => (
                  <div key={r.productId} className="flex justify-between gap-2 text-[#475569] dark:text-slate-300">
                    <span className="truncate">{r.name}</span>
                    <span className="font-mono tabular-nums shrink-0">
                      {r.currentStock} left · <strong className="text-[#2563EB] dark:text-blue-400">~{r.suggestedReorderQty} reorder</strong>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* AI Business Intelligence */}
      <div className="no-print arctic-card rounded-2xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-[#0F172A] dark:text-slate-100 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#2563EB] dark:text-blue-400" />
              AI Business Insights
            </h2>
            <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
              Plain-language summaries generated strictly from the numbers above.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={aiLang}
              onChange={(e) => setAiLang(e.target.value as LanguageCode)}
              aria-label="AI insight language"
              className="arctic-input px-3 py-2 text-xs rounded-xl"
            >
              {(Object.keys(LANGUAGE_LABELS) as LanguageCode[]).map((lang) => (
                <option key={lang} value={lang}>
                  {LANGUAGE_LABELS[lang]}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={demoMode || aiLoading}
              onClick={() => void handleGenerateAiInsights()}
              className="arctic-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {aiLoading ? 'Analyzing...' : 'Generate AI Insights'}
            </button>
          </div>
        </div>

        <p className="text-[11px] font-medium text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/35 rounded-xl px-3.5 py-2">
          AI suggestions are estimates based on your recorded data, not guaranteed predictions.
        </p>

        {analytics.anomalies.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-[#0F172A] dark:text-slate-100">Unusual sales changes detected</p>
            {analytics.anomalies.map((a) => (
              <p key={a.period} className="text-xs text-[#475569] dark:text-slate-300 font-mono tabular-nums">
                {a.period}: {formatPkr(a.sales)} ({a.direction === 'spike' ? 'above' : 'below'} avg{' '}
                {formatPkr(a.averageSales)}, {a.ratio}×)
              </p>
            ))}
          </div>
        )}

        {demoMode && (
          <p className="text-xs text-[#64748B] dark:text-slate-400">
            Live AI insight calls are paused in Demo Mode. Sign in with your DukaanAI account to analyze your real shop records.
          </p>
        )}

        {aiError && (
          <p className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 rounded-xl px-3.5 py-2.5">
            {aiError}
          </p>
        )}

        {aiSummary && (
          <div
            className="rounded-xl bg-[#F8FAFC] dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-slate-700/80 p-4 text-sm text-[#1E293B] dark:text-slate-100 whitespace-pre-wrap leading-relaxed"
            dir={aiLang === 'ur' ? 'rtl' : 'ltr'}
          >
            {aiSummary}
          </div>
        )}
      </div>

      {/* Detailed Summary Table */}
      <div className="arctic-card rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E2E8F0] dark:border-slate-700/80">
          <h2 className="font-display text-base font-semibold text-[#0F172A] dark:text-slate-100">Summary table</h2>
        </div>
        {analytics.groupedRows.length === 0 ? (
          <div className="py-10 text-center text-sm text-[#64748B] dark:text-slate-400">No data to display.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E2E8F0] dark:border-slate-700/80 text-xs font-semibold text-[#475569] dark:text-slate-300 bg-[#F8FAFC] dark:bg-[#0F172A]">
                  <th className="py-3 px-5">Period</th>
                  <th className="py-3 px-3 text-right">Entries</th>
                  <th className="py-3 px-3 text-right">Gross Sales</th>
                  <th className="py-3 px-3 text-right">Refunds</th>
                  <th className="py-3 px-3 text-right">Net Sales</th>
                  <th className="py-3 px-3 text-right">Expenses</th>
                  <th className="py-3 px-5 text-right">Net Profit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-800 text-sm">
                {[...analytics.groupedRows].reverse().map((r) => (
                  <tr key={r.period} className="hover:bg-[#F8FAFC] dark:hover:bg-slate-800 transition-colors">
                    <td className="py-3 px-5 font-mono text-[#0F172A] dark:text-slate-100 tabular-nums">{r.period}</td>
                    <td className="py-3 px-3 text-right font-mono text-[#64748B] dark:text-slate-400 tabular-nums">
                      {r.txCount + r.refundCount}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-[#0F172A] dark:text-slate-100 tabular-nums">
                      {formatPkr(r.grossSales)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-rose-700 dark:text-rose-300 tabular-nums">
                      {r.refunds > 0 ? `-${formatPkr(r.refunds)}` : '—'}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-[#2563EB] dark:text-blue-400 font-medium tabular-nums">
                      {formatPkr(r.sales)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-amber-700 dark:text-amber-300 tabular-nums">
                      {formatPkr(r.expenses)}
                    </td>
                    <td
                      className={`py-3 px-5 text-right font-mono font-semibold tabular-nums ${
                        r.net >= 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300'
                      }`}
                    >
                      {formatPkr(r.net)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
