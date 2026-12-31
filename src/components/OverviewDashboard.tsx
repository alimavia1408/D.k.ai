import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  Boxes,
  CheckCircle2,
  Circle,
  PackagePlus,
  ReceiptText,
  ScanLine,
  Settings,
  Store,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { type CrmDashboardStats } from '../utils/crm';
import { isValidLogoDataUrl } from './ShopLogoUploader';
import {
  BUSINESS_TYPE_LABELS,
  formatPkr,
  PAYMENT_METHOD_LABELS,
  todayIsoDate,
  type BusinessType,
  type NavSection,
  type PosSaleRecord,
  type ProductRecord,
  type ShopProfile,
  type TransactionRecord,
} from '../types';

const EXAMPLE_PRODUCT_HINTS: Record<BusinessType, string> = {
  grocery: 'Basmati Rice 5kg, Tea Pack, or Cooking Oil 1L',
  clothing: 'Unstitched 3-Piece Suit, Cotton Kurta, or Lawn Dupatta',
  mobile: 'Fast Charger 25W, Tempered Glass, or Wireless Earbuds',
  general: 'Shampoo Bottle, Notebook Pack, or Kitchen Essentials',
  other: 'your best-selling item or service',
  home_business: 'Handmade Gift Box, Baked Goods, or Custom Order',
  instagram_seller: 'Featured Outfit, Skincare Kit, or Trending Accessory',
};

interface OverviewDashboardProps {
  profile: ShopProfile | null;
  products: ProductRecord[];
  customersCount: number;
  posSales: PosSaleRecord[];
  transactions: TransactionRecord[];
  invoicesCount: number;
  crmStats?: CrmDashboardStats;
  loading: boolean;
  demoMode?: boolean;
  onNavigate: (section: NavSection) => void;
}

export function OverviewDashboard({
  profile,
  products,
  customersCount,
  posSales,
  transactions,
  invoicesCount,
  crmStats,
  loading,
  demoMode = false,
  onNavigate,
}: OverviewDashboardProps) {
  const today = todayIsoDate();
  const checklistStorageKey = profile?.ownerId
    ? `dukaan_checklist_dismissed_${profile.ownerId}`
    : null;
  const [checklistDismissed, setChecklistDismissed] = useState(false);

  useEffect(() => {
    if (!checklistStorageKey) {
      setChecklistDismissed(false);
      return;
    }
    try {
      setChecklistDismissed(window.localStorage.getItem(checklistStorageKey) === '1');
    } catch {
      setChecklistDismissed(false);
    }
  }, [checklistStorageKey]);

  const dismissChecklist = () => {
    setChecklistDismissed(true);
    if (!checklistStorageKey) return;
    try {
      window.localStorage.setItem(checklistStorageKey, '1');
    } catch {
      // Ignore storage quota errors
    }
  };

  const metrics = useMemo(() => {
    const todaySaleEntries = transactions.filter((t) => t.type === 'sale' && t.date === today);
    const todaySalesPkr = todaySaleEntries.reduce((sum, t) => sum + t.amountPkr, 0);

    const totalSalesPkr = transactions
      .filter((t) => t.type === 'sale')
      .reduce((sum, t) => sum + t.amountPkr, 0);
    const totalExpensesPkr = transactions
      .filter((t) => t.type === 'expense')
      .reduce((sum, t) => sum + t.amountPkr, 0);

    const estimatedProfitPkr = totalSalesPkr - totalExpensesPkr;

    const inventoryValuePkr = products.reduce(
      (sum, p) => sum + Math.max(0, p.quantity) * p.purchasePricePkr,
      0
    );
    const lowStockProducts = products.filter((p) => p.quantity <= p.lowStockThreshold);

    const todayPosCount = posSales.filter((s) => s.date === today).length;
    const todayTxCount = Math.max(todayPosCount, todaySaleEntries.length);

    return {
      todaySalesPkr,
      todayTxCount,
      totalExpensesPkr,
      estimatedProfitPkr,
      inventoryValuePkr,
      lowStockProducts,
      totalSalesPkr,
    };
  }, [transactions, products, posSales, today]);

  const chartData = useMemo(() => {
    const buckets = new Map<string, { day: string; sales: number; expenses: number }>();
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')}`;
      buckets.set(iso, {
        day: d.toLocaleDateString('en-PK', { weekday: 'short', day: 'numeric' }),
        sales: 0,
        expenses: 0,
      });
    }
    for (const tx of transactions) {
      const b = buckets.get(tx.date);
      if (b) {
        if (tx.type === 'sale') b.sales += tx.amountPkr;
        else b.expenses += tx.amountPkr;
      }
    }
    return Array.from(buckets.values());
  }, [transactions]);

  const recentSales = useMemo(() => {
    return transactions.filter((t) => t.type === 'sale').slice(0, 6);
  }, [transactions]);

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-9 w-64 bg-[#E2E8F0] rounded-lg" />
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {[1, 2, 3, 4, 5, 6].map((k) => (
            <div key={k} className="h-28 arctic-card rounded-2xl" />
          ))}
        </div>
        <div className="h-72 arctic-card rounded-2xl" />
      </div>
    );
  }

  const hasAnySales =
    posSales.length > 0 || transactions.some((t) => t.type === 'sale');
  const hasLogo = isValidLogoDataUrl(profile?.logoDataUrl);
  const profileComplete = Boolean(
    profile?.shopName?.trim() &&
      profile?.displayName?.trim() &&
      (profile?.phone?.trim() || profile?.city?.trim())
  );

  const checklistSteps = [
    {
      id: 'profile',
      title: 'Complete your shop profile',
      description: 'Add shop name, phone, city & address for bills.',
      done: profileComplete,
      actionLabel: 'Edit profile',
      target: 'settings' as NavSection,
    },
    {
      id: 'logo',
      title: 'Upload your shop logo',
      description: 'Brand your dashboard, receipts, and PDF invoices.',
      done: hasLogo,
      actionLabel: 'Add logo',
      target: 'settings' as NavSection,
    },
    {
      id: 'product',
      title: 'Add your first product',
      description: `Start with an item like ${
        EXAMPLE_PRODUCT_HINTS[profile?.businessType ?? 'general']
      }.`,
      done: products.length > 0,
      actionLabel: 'Add product',
      target: 'products' as NavSection,
    },
    {
      id: 'customer',
      title: 'Save a customer record',
      description: 'Keep WhatsApp numbers and purchase history handy.',
      done: customersCount > 0,
      actionLabel: 'Add customer',
      target: 'customers' as NavSection,
    },
    {
      id: 'sale',
      title: 'Record your first sale or invoice',
      description: 'Use Point of Sale checkout, Sales ledger, or Invoices.',
      done: hasAnySales || invoicesCount > 0,
      actionLabel: 'Open POS',
      target: 'pos' as NavSection,
    },
  ];
  const completedCount = checklistSteps.filter((s) => s.done).length;
  const allStepsDone = completedCount === checklistSteps.length;
  const showChecklist = !demoMode && !checklistDismissed && !allStepsDone;
  const isBrandNewShop = products.length === 0 && transactions.length === 0 && posSales.length === 0;
  const greetingName = profile?.displayName?.trim().split(' ')[0] || '';

  return (
    <div className="space-y-4">
      {/* Personalized Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 shadow-md shadow-blue-500/20 flex items-center justify-center overflow-hidden shrink-0">
            {hasLogo ? (
              <img
                src={profile?.logoDataUrl}
                alt={`${profile?.shopName || 'Shop'} logo`}
                className="w-full h-full object-contain p-1 bg-white"
              />
            ) : (
              <Store className="w-5 h-5 text-white" />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-[#2563EB] tracking-wide">
              {demoMode
                ? 'Demo Mode · Sample retail data'
                : greetingName
                  ? `${isBrandNewShop ? 'Welcome' : 'Welcome back'}, ${greetingName}`
                  : 'Overview'}
            </p>
            <h1 className="font-display text-xl sm:text-2xl font-bold tracking-[-0.02em] text-[#0F172A] truncate">
              {profile?.shopName || 'DukaanAI Control Center'}
            </h1>
            <p className="text-xs text-[#64748B] truncate">
              {[
                profile?.businessType ? BUSINESS_TYPE_LABELS[profile.businessType] : null,
                profile?.city || null,
                profile?.currency || 'PKR',
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="arctic-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-xl whitespace-nowrap"
          >
            <Settings className="w-4 h-4 text-[#64748B]" />
            Shop profile
          </button>
          <button
            type="button"
            onClick={() => onNavigate('products')}
            className="arctic-btn-secondary inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-xl whitespace-nowrap"
          >
            <PackagePlus className="w-4 h-4 text-[#2563EB]" />
            Add product
          </button>
          <button
            type="button"
            onClick={() => onNavigate('pos')}
            className="arctic-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl whitespace-nowrap"
          >
            <ScanLine className="w-4 h-4" />
            Open POS
          </button>
        </div>
      </div>

      {/* Getting-Started Checklist (real database state only) */}
      {showChecklist && (
        <section className="arctic-card rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="font-display text-base font-semibold text-[#0F172A]">
                  Getting started checklist
                </h2>
                <span className="font-mono text-xs font-semibold text-[#2563EB] bg-[#EFF6FF] border border-[#DBEAFE] px-2 py-0.5 rounded-md tabular-nums">
                  {completedCount}/{checklistSteps.length} complete
                </span>
              </div>
              <p className="text-xs text-[#64748B] mt-1">
                Follow these quick steps to start tracking sales, stock, and invoices for{' '}
                {profile?.shopName || 'your shop'}.
              </p>
            </div>
            <button
              type="button"
              onClick={dismissChecklist}
              aria-label="Dismiss getting started checklist"
              className="p-1.5 text-[#64748B] hover:text-[#0F172A] hover:bg-[#F8FAFC] rounded-lg transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="h-2 w-full bg-[#E2E8F0] rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-blue-600 via-indigo-600 to-emerald-500 rounded-full transition-all duration-300"
              style={{ width: `${Math.round((completedCount / checklistSteps.length) * 100)}%` }}
            />
          </div>

          <div className="divide-y divide-[#E2E8F0]">
            {checklistSteps.map((item) => (
              <div
                key={item.id}
                className="py-3 first:pt-1 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-3 min-w-0">
                  {item.done ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <Circle className="w-4 h-4 text-[#CBD5E1] shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <p
                      className={`text-sm font-medium ${
                        item.done ? 'text-[#64748B] line-through' : 'text-[#0F172A]'
                      }`}
                    >
                      {item.title}
                    </p>
                    <p className="text-xs text-[#64748B] mt-0.5">{item.description}</p>
                  </div>
                </div>
                {!item.done && (
                  <button
                    type="button"
                    onClick={() => onNavigate(item.target)}
                    className="arctic-btn-secondary self-start sm:self-center inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0"
                  >
                    {item.actionLabel}
                    <ArrowRight className="w-3.5 h-3.5 text-[#2563EB]" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* KPI Grid (Real DB values only) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6 gap-3.5">
        <div className="kpi-sales rounded-2xl p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-emerald-900">Today&apos;s sales</span>
            <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-500 shadow-sm shadow-emerald-500/30 flex items-center justify-center shrink-0">
              <TrendingUp className="w-4 h-4 text-white" />
            </span>
          </div>
          <p className="mt-2 font-mono text-xl 2xl:text-lg font-bold text-emerald-950 tabular-nums whitespace-nowrap">
            {formatPkr(metrics.todaySalesPkr)}
          </p>
          <p className="mt-0.5 text-[11px] font-medium text-emerald-700/80 tabular-nums">{today}</p>
        </div>

        <div className="kpi-customers rounded-2xl p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-orange-900">Transactions today</span>
            <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-orange-500 to-amber-500 shadow-sm shadow-orange-500/30 flex items-center justify-center shrink-0">
              <ReceiptText className="w-4 h-4 text-white" />
            </span>
          </div>
          <p className="mt-2 font-mono text-xl 2xl:text-lg font-bold text-orange-950 tabular-nums whitespace-nowrap">
            {metrics.todayTxCount}
          </p>
          <p className="mt-0.5 text-[11px] font-medium text-orange-700/85 tabular-nums truncate">
            {posSales.length} total POS receipts
          </p>
        </div>

        <div className="kpi-expenses rounded-2xl p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-rose-900">Total expenses</span>
            <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-rose-500 to-red-500 shadow-sm shadow-rose-500/30 flex items-center justify-center shrink-0">
              <Wallet className="w-4 h-4 text-white" />
            </span>
          </div>
          <p className="mt-2 font-mono text-xl 2xl:text-lg font-bold text-rose-950 tabular-nums whitespace-nowrap">
            {formatPkr(metrics.totalExpensesPkr)}
          </p>
          <p className="mt-0.5 text-[11px] font-medium text-rose-700/85 tabular-nums truncate">
            {transactions.filter((t) => t.type === 'expense').length} expense entries
          </p>
        </div>

        <div className={`${metrics.estimatedProfitPkr >= 0 ? 'kpi-profit' : 'kpi-expenses'} rounded-2xl p-4`}>
          <div className="flex items-center justify-between gap-2">
            <span
              className={`text-xs font-semibold ${
                metrics.estimatedProfitPkr >= 0 ? 'text-blue-900' : 'text-rose-900'
              }`}
            >
              Estimated profit
            </span>
            <span
              className={`w-8 h-8 rounded-xl shadow-sm flex items-center justify-center shrink-0 ${
                metrics.estimatedProfitPkr >= 0
                  ? 'bg-gradient-to-br from-blue-600 to-indigo-600 shadow-blue-500/30'
                  : 'bg-gradient-to-br from-rose-500 to-red-600 shadow-rose-500/30'
              }`}
            >
              <TrendingUp className="w-4 h-4 text-white" />
            </span>
          </div>
          <p
            className={`mt-2 font-mono text-xl 2xl:text-lg font-bold tabular-nums whitespace-nowrap ${
              metrics.estimatedProfitPkr >= 0 ? 'text-blue-950' : 'text-rose-950'
            }`}
          >
            {formatPkr(metrics.estimatedProfitPkr)}
          </p>
          <p
            className={`mt-0.5 text-[11px] font-medium truncate ${
              metrics.estimatedProfitPkr >= 0 ? 'text-blue-700/85' : 'text-rose-700/85'
            }`}
          >
            Sales minus expenses
          </p>
        </div>

        <div className="kpi-inventory rounded-2xl p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-purple-900">Inventory value</span>
            <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-violet-500 to-purple-600 shadow-sm shadow-purple-500/30 flex items-center justify-center shrink-0">
              <Boxes className="w-4 h-4 text-white" />
            </span>
          </div>
          <p className="mt-2 font-mono text-xl 2xl:text-lg font-bold text-purple-950 tabular-nums whitespace-nowrap">
            {formatPkr(metrics.inventoryValuePkr)}
          </p>
          <p className="mt-0.5 text-[11px] font-medium text-purple-700/85 tabular-nums truncate">
            {products.length} products in catalog
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('inventory')}
          className={`text-left rounded-2xl p-4 cursor-pointer ${
            metrics.lowStockProducts.length > 0 ? 'kpi-amber' : 'kpi-inventory'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className={`text-xs font-semibold ${
                metrics.lowStockProducts.length > 0 ? 'text-amber-900' : 'text-purple-900'
              }`}
            >
              Low-stock alerts
            </span>
            <span
              className={`w-8 h-8 rounded-xl shadow-sm flex items-center justify-center shrink-0 ${
                metrics.lowStockProducts.length > 0
                  ? 'bg-gradient-to-br from-amber-500 to-orange-500 shadow-amber-500/30'
                  : 'bg-gradient-to-br from-purple-500 to-indigo-500 shadow-purple-500/25'
              }`}
            >
              <AlertTriangle className="w-4 h-4 text-white" />
            </span>
          </div>
          <p
            className={`mt-2 font-mono text-xl 2xl:text-lg font-bold tabular-nums whitespace-nowrap ${
              metrics.lowStockProducts.length > 0 ? 'text-amber-950' : 'text-purple-950'
            }`}
          >
            {metrics.lowStockProducts.length}
          </p>
          <p
            className={`mt-0.5 text-[11px] font-medium truncate ${
              metrics.lowStockProducts.length > 0 ? 'text-amber-800/85' : 'text-purple-700/85'
            }`}
          >
            {metrics.lowStockProducts.length > 0
              ? 'Click to review & restock'
              : 'All stocked items healthy'}
          </p>
        </button>
      </div>

      {/* Chart + Quick Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <section className="lg:col-span-8 arctic-card rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-[#0F172A]">
                7-Day Sales &amp; Expenses
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">Actual recorded daily totals (PKR)</p>
            </div>
            <div className="flex items-center gap-4 text-xs font-semibold text-[#475569]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shadow-xs" />
                Sales
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shadow-xs" />
                Expenses
              </span>
            </div>
          </div>

          {transactions.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-center border border-dashed border-[#CBD5E1] bg-[#F8FAFC] rounded-xl p-6">
              <p className="text-sm font-semibold text-[#0F172A]">
                {products.length === 0
                  ? 'Add products and record your first sale'
                  : 'No sales or expenses recorded yet'}
              </p>
              <p className="text-xs text-[#64748B] mt-1.5 max-w-sm">
                {products.length === 0
                  ? `Start by adding items like ${
                      EXAMPLE_PRODUCT_HINTS[profile?.businessType ?? 'general']
                    }. Once you ring up a sale or log an expense, live PKR trends appear here.`
                  : 'Complete a checkout in Point of Sale or log a sale or expense manually to see live cashflow charts.'}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2.5 mt-4">
                {products.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => onNavigate('products')}
                    className="arctic-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg"
                  >
                    <PackagePlus className="w-3.5 h-3.5" />
                    Add first product
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onNavigate('pos')}
                    className="arctic-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg"
                  >
                    <ScanLine className="w-3.5 h-3.5" />
                    Go to Point of Sale
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onNavigate('sales')}
                  className="arctic-btn-secondary px-4 py-2 text-xs font-medium rounded-lg"
                >
                  Log manual sale
                </button>
              </div>
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData}>
                  <defs>
                    <linearGradient id="dukaanSalesGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10B981" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#10B981" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="dukaanExpGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#F43F5E" stopOpacity={0.24} />
                      <stop offset="95%" stopColor="#F43F5E" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                  <XAxis
                    dataKey="day"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 12, fill: '#64748B' }}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    width={64}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))}
                  />
                  <Tooltip
                    formatter={(value: unknown, name: unknown) => [
                      formatPkr(Number(value) || 0),
                      String(name || ''),
                    ]}
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #E2E8F0',
                      borderRadius: '12px',
                      fontSize: '12px',
                      color: '#0F172A',
                      boxShadow: '0 10px 24px -8px rgba(15, 23, 42, 0.14)',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="sales"
                    name="Sales"
                    stroke="#10B981"
                    strokeWidth={2.5}
                    fillOpacity={1}
                    fill="url(#dukaanSalesGrad)"
                    activeDot={{ r: 5, strokeWidth: 2, stroke: '#FFFFFF' }}
                  />
                  <Area
                    type="monotone"
                    dataKey="expenses"
                    name="Expenses"
                    stroke="#F43F5E"
                    strokeWidth={2.5}
                    fillOpacity={1}
                    fill="url(#dukaanExpGrad)"
                    activeDot={{ r: 5, strokeWidth: 2, stroke: '#FFFFFF' }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        {/* Quick Actions */}
        <section className="lg:col-span-4 arctic-card rounded-2xl p-5 flex flex-col gap-2">
          <h2 className="font-display text-base font-semibold text-[#0F172A] mb-0.5">
            Quick actions
          </h2>
          {[
            {
              id: 'pos' as NavSection,
              label: 'Start POS Checkout',
              sub: 'Scan QR or barcode',
              icon: ScanLine,
              iconBg: 'bg-gradient-to-br from-emerald-500 to-teal-500 text-white shadow-sm shadow-emerald-500/25',
              hoverClass: 'hover:bg-emerald-50/70 hover:border-emerald-200',
            },
            {
              id: 'products' as NavSection,
              label: 'Manage Products',
              sub: 'SKUs, prices & labels',
              icon: Boxes,
              iconBg: 'bg-gradient-to-br from-violet-500 to-purple-600 text-white shadow-sm shadow-purple-500/25',
              hoverClass: 'hover:bg-purple-50/70 hover:border-purple-200',
            },
            {
              id: 'ai_assistant' as NavSection,
              label: 'Ask AI Assistant',
              sub: 'Ads, replies & insights',
              icon: Bot,
              iconBg: 'bg-gradient-to-br from-fuchsia-500 to-pink-500 text-white shadow-sm shadow-fuchsia-500/25',
              hoverClass: 'hover:bg-fuchsia-50/70 hover:border-fuchsia-200',
            },
            {
              id: 'invoices' as NavSection,
              label: 'Create Invoice',
              sub: 'Printable PKR billing',
              icon: ReceiptText,
              iconBg: 'bg-gradient-to-br from-orange-500 to-amber-500 text-white shadow-sm shadow-orange-500/25',
              hoverClass: 'hover:bg-orange-50/70 hover:border-orange-200',
            },
            {
              id: 'reports' as NavSection,
              label: 'View Reports',
              sub: 'Daily/monthly CSV',
              icon: TrendingUp,
              iconBg: 'bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-sm shadow-blue-500/25',
              hoverClass: 'hover:bg-blue-50/70 hover:border-blue-200',
            },
          ].map((action) => {
            const Icon = action.icon;
            return (
              <button
                key={action.id}
                type="button"
                onClick={() => onNavigate(action.id)}
                className={`group w-full text-left flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] transition-all duration-150 hover:-translate-y-0.5 cursor-pointer ${action.hoverClass}`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-transform duration-150 group-hover:scale-105 ${action.iconBg}`}>
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#0F172A] truncate">{action.label}</p>
                    <p className="text-xs text-[#64748B] truncate">{action.sub}</p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-[#64748B] group-hover:text-[#0F172A] group-hover:translate-x-0.5 shrink-0 transition-all" />
              </button>
            );
          })}
        </section>
      </div>

      {/* Recent Sales & Low Stock split */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="arctic-card rounded-2xl p-5">
          <div className="flex items-center justify-between gap-4 mb-3">
            <h2 className="font-display text-base font-semibold text-[#0F172A]">Recent sales</h2>
            <button
              type="button"
              onClick={() => onNavigate('sales')}
              className="text-xs font-medium text-[#2563EB] hover:underline underline-offset-4"
            >
              View all
            </button>
          </div>
          {recentSales.length === 0 ? (
            <div className="py-8 text-center space-y-3">
              <p className="text-sm text-[#64748B]">
                No sales recorded yet. Complete a POS checkout or log a manual sale to see it here.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate('pos')}
                  className="arctic-btn-secondary px-3.5 py-1.5 text-xs font-medium rounded-lg"
                >
                  Open POS
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('sales')}
                  className="arctic-btn-secondary px-3.5 py-1.5 text-xs font-medium rounded-lg"
                >
                  Record a sale
                </button>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-[#E2E8F0]">
              {recentSales.map((sale) => (
                <div key={sale.id} className="py-3 px-2 -mx-2 rounded-lg hover:bg-[#F8FAFC] transition-colors flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#0F172A] truncate">{sale.title}</p>
                    <p className="text-xs text-[#64748B] mt-0.5 truncate tabular-nums">
                      {PAYMENT_METHOD_LABELS[sale.paymentMethod]} · {sale.date}
                    </p>
                  </div>
                  <p className="font-mono text-sm font-bold text-emerald-700 tabular-nums shrink-0">
                    +{formatPkr(sale.amountPkr)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="arctic-card rounded-2xl p-5">
          <div className="flex items-center justify-between gap-4 mb-3">
            <h2 className="font-display text-base font-semibold text-[#0F172A]">Low-stock items</h2>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="text-xs font-medium text-[#2563EB] hover:underline underline-offset-4"
            >
              Manage stock
            </button>
          </div>
          {metrics.lowStockProducts.length === 0 ? (
            <div className="py-8 text-center space-y-3">
              <p className="text-sm text-[#64748B]">
                {products.length === 0
                  ? 'Add products to start automatic low-stock monitoring.'
                  : 'No products are currently below their low-stock threshold.'}
              </p>
              {products.length === 0 && (
                <button
                  type="button"
                  onClick={() => onNavigate('products')}
                  className="arctic-btn-secondary px-3.5 py-1.5 text-xs font-medium rounded-lg"
                >
                  Add your first product
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-[#E2E8F0]">
              {metrics.lowStockProducts.slice(0, 6).map((p) => (
                <div key={p.id} className="py-3 px-2 -mx-2 rounded-lg hover:bg-[#F8FAFC] transition-colors flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#0F172A] truncate">{p.name}</p>
                    <p className="text-xs text-[#64748B] mt-0.5 font-mono truncate tabular-nums">
                      {p.sku} · Threshold {p.lowStockThreshold}
                    </p>
                  </div>
                  <p
                    className={`font-mono text-sm font-semibold tabular-nums shrink-0 ${
                      p.quantity <= 0 ? 'text-rose-700' : 'text-amber-700'
                    }`}
                  >
                    {p.quantity} left
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* CRM & Loyalty Overview */}
      {crmStats && (
        <section className="arctic-card rounded-2xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-[#0F172A]">
                Customers &amp; Loyalty
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Live customer segments and loyalty points from recorded purchases.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('customers')}
              className="text-xs font-medium text-[#2563EB] hover:underline underline-offset-4"
            >
              Manage CRM
            </button>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="kpi-customers rounded-xl px-4 py-3">
              <p className="text-[11px] font-semibold text-orange-800">Total customers</p>
              <p className="font-mono text-xl font-bold text-orange-950 tabular-nums mt-0.5">
                {crmStats.totalCustomers}
              </p>
            </div>
            <div className="kpi-profit rounded-xl px-4 py-3">
              <p className="text-[11px] font-semibold text-blue-800">Returning &amp; regular</p>
              <p className="font-mono text-xl font-bold text-blue-950 tabular-nums mt-0.5">
                {crmStats.returningOrRegularCount}
              </p>
            </div>
            <div className="kpi-sales rounded-xl px-4 py-3">
              <p className="text-[11px] font-semibold text-emerald-800">Points issued</p>
              <p className="font-mono text-xl font-bold text-emerald-950 tabular-nums mt-0.5">
                {crmStats.totalPointsIssued.toLocaleString('en-PK')}
              </p>
            </div>
            <div className="kpi-inventory rounded-xl px-4 py-3">
              <p className="text-[11px] font-semibold text-purple-800">Points redeemed</p>
              <p className="font-mono text-xl font-bold text-purple-950 tabular-nums mt-0.5">
                {crmStats.totalPointsRedeemed.toLocaleString('en-PK')}
              </p>
            </div>
          </div>

          {crmStats.activeCustomersByMonth.length > 0 && (
            <div className="h-44 w-full pt-2">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={crmStats.activeCustomersByMonth}>
                  <defs>
                    <linearGradient id="dukaanCrmBarGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#F97316" />
                      <stop offset="100%" stopColor="#F59E0B" />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                  <XAxis
                    dataKey="month"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                  />
                  <YAxis
                    allowDecimals={false}
                    axisLine={false}
                    tickLine={false}
                    width={36}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #E2E8F0',
                      borderRadius: '12px',
                      fontSize: '12px',
                      color: '#0F172A',
                      boxShadow: '0 10px 24px -8px rgba(15, 23, 42, 0.14)',
                    }}
                  />
                  <Bar
                    dataKey="activeCustomers"
                    name="Active customers"
                    fill="url(#dukaanCrmBarGrad)"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={32}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
