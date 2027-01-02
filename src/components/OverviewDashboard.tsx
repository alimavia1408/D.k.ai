import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  Bot,
  Boxes,
  CheckCircle2,
  Circle,
  PackagePlus,
  ReceiptText,
  ScanLine,
  Settings,
  Sparkles,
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
import { useTheme } from '../theme/ThemeContext';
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

const RANK_BAR_COLORS = [
  'bg-gradient-to-r from-[#3B82F6] to-[#2563EB]',
  'bg-gradient-to-r from-[#8B5CF6] to-[#7C3AED]',
  'bg-gradient-to-r from-[#14B8A6] to-[#0D9488]',
  'bg-gradient-to-r from-[#F97316] to-[#EA580C]',
  'bg-gradient-to-r from-[#6366F1] to-[#4F46E5]',
];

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
  const { isDark } = useTheme();
  const chartGridColor = isDark ? 'rgba(148,163,184,0.14)' : '#E2E8F0';
  const chartTickColor = isDark ? '#94A3B8' : '#64748B';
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
    const profitMarginPct =
      totalSalesPkr > 0 ? Math.round((estimatedProfitPkr / totalSalesPkr) * 100) : 0;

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
      profitMarginPct,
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

  const topProducts = useMemo(() => {
    const map = new Map<
      string,
      { id: string; name: string; sku?: string; qty: number; revenue: number }
    >();
    for (const sale of posSales) {
      if (sale.refundStatus === 'full') continue;
      for (const item of sale.items ?? []) {
        const key = item.productId || item.name;
        const prev = map.get(key);
        if (prev) {
          prev.qty += item.quantity;
          prev.revenue += item.totalPkr;
        } else {
          map.set(key, {
            id: key,
            name: item.name,
            sku: item.sku,
            qty: item.quantity,
            revenue: item.totalPkr,
          });
        }
      }
    }
    return Array.from(map.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);
  }, [posSales]);

  const insights = useMemo(() => {
    const activeDays = chartData.filter((d) => d.sales > 0).length;
    const sevenDayTotal = chartData.reduce((s, d) => s + d.sales, 0);
    const avgDaily = activeDays > 0 ? Math.round(sevenDayTotal / activeDays) : 0;
    const outOfStockCount = products.filter((p) => p.quantity <= 0).length;

    const list: {
      id: string;
      label: string;
      detail: string;
      tone: 'teal' | 'blue' | 'purple' | 'amber';
      target: NavSection;
    }[] = [];

    if (metrics.todaySalesPkr > 0 && avgDaily > 0) {
      const pct = Math.round(((metrics.todaySalesPkr - avgDaily) / avgDaily) * 100);
      list.push({
        id: 'trend',
        label:
          pct >= 0
            ? `Today is ${pct}% above your 7-day average`
            : `Today is ${Math.abs(pct)}% below your 7-day average`,
        detail: `${formatPkr(metrics.todaySalesPkr)} today vs ${formatPkr(avgDaily)} daily avg.`,
        tone: pct >= 0 ? 'teal' : 'blue',
        target: 'reports',
      });
    } else {
      list.push({
        id: 'trend-empty',
        label: 'Track daily momentum automatically',
        detail: 'Complete a POS sale to unlock real-time daily sales pace comparisons.',
        tone: 'blue',
        target: 'pos',
      });
    }

    if (topProducts.length > 0) {
      const best = topProducts[0];
      list.push({
        id: 'top',
        label: `Top mover: ${best.name}`,
        detail: `${best.qty} units sold generating ${formatPkr(best.revenue)} in POS revenue.`,
        tone: 'purple',
        target: 'products',
      });
    }

    if (metrics.totalSalesPkr > 0) {
      list.push({
        id: 'margin',
        label: `Estimated net margin: ${metrics.profitMarginPct}%`,
        detail: `${formatPkr(metrics.estimatedProfitPkr)} profit after ${formatPkr(
          metrics.totalExpensesPkr
        )} in expenses.`,
        tone: metrics.estimatedProfitPkr >= 0 ? 'teal' : 'amber',
        target: 'reports',
      });
    }

    if (metrics.lowStockProducts.length > 0) {
      list.push({
        id: 'restock',
        label:
          outOfStockCount > 0
            ? `${outOfStockCount} out of stock · ${metrics.lowStockProducts.length} low`
            : `${metrics.lowStockProducts.length} items need restocking soon`,
        detail: `Lowest: ${metrics.lowStockProducts
          .slice(0, 2)
          .map((p) => p.name)
          .join(', ')}.`,
        tone: 'amber',
        target: 'inventory',
      });
    } else if (products.length > 0) {
      list.push({
        id: 'stock-ok',
        label: 'Inventory levels are healthy',
        detail: `All ${products.length} catalog SKUs are above their low-stock thresholds.`,
        tone: 'teal',
        target: 'inventory',
      });
    }

    return list.slice(0, 4);
  }, [chartData, products, topProducts, metrics]);

  const recentSales = useMemo(() => {
    return transactions.filter((t) => t.type === 'sale').slice(0, 6);
  }, [transactions]);

  if (loading) {
    return (
      <div className="space-y-5 animate-pulse">
        <div className="h-32 bg-slate-200 dark:bg-slate-700 rounded-2xl" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6 gap-3.5">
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
  const maxTopRevenue = topProducts[0]?.revenue || 1;

  return (
    <div className="space-y-4">
      {/* Executive Deep Navy Hero Banner */}
      <section className="hero-navy-banner rounded-2xl p-5 sm:p-6 text-white">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-5">
          <div className="flex items-start sm:items-center gap-4 min-w-0">
            <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-gradient-to-br from-[#3B82F6] via-[#8B5CF6] to-[#14B8A6] shadow-[0_8px_24px_-6px_rgba(59,130,246,0.55)] flex items-center justify-center overflow-hidden shrink-0 ring-2 ring-white/15">
              {hasLogo ? (
                <img
                  src={profile?.logoDataUrl}
                  alt={`${profile?.shopName || 'Shop'} logo`}
                  className="w-full h-full object-contain p-1 bg-white dark:bg-[#111827]"
                />
              ) : (
                <Store className="w-6 h-6 text-white" />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-[#5EEAD4] tracking-wide uppercase">
                {demoMode
                  ? 'Demo Mode · Sample retail data'
                  : greetingName
                    ? `${isBrandNewShop ? 'Welcome' : 'Welcome back'}, ${greetingName}`
                    : 'Executive Overview'}
              </p>
              <h1 className="font-display text-xl sm:text-2xl font-bold tracking-[-0.02em] text-white truncate mt-0.5">
                {profile?.shopName || 'DukaanAI Control Center'}
              </h1>
              <p className="text-xs text-slate-300 truncate mt-0.5">
                {[
                  profile?.businessType ? BUSINESS_TYPE_LABELS[profile.businessType] : null,
                  profile?.city || null,
                  profile?.currency || 'PKR',
                  today,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {/* Compact live summary callouts */}
            <div className="hidden sm:flex items-center gap-2.5 me-1">
              <div className="px-3.5 py-2 rounded-xl bg-white/[0.07] border border-white/10 min-w-[118px]">
                <p className="text-[10px] font-medium text-slate-300 uppercase tracking-wide">
                  Today&apos;s Revenue
                </p>
                <p className="font-mono text-sm font-bold text-[#5EEAD4] tabular-nums mt-0.5 whitespace-nowrap">
                  {formatPkr(metrics.todaySalesPkr)}
                </p>
              </div>
              <div className="px-3.5 py-2 rounded-xl bg-white/[0.07] border border-white/10 min-w-[92px]">
                <p className="text-[10px] font-medium text-slate-300 uppercase tracking-wide">
                  Total Orders
                </p>
                <p className="font-mono text-sm font-bold text-white tabular-nums mt-0.5">
                  {posSales.length}
                </p>
              </div>
              <div className="px-3.5 py-2 rounded-xl bg-white/[0.07] border border-white/10 min-w-[96px]">
                <p className="text-[10px] font-medium text-slate-300 uppercase tracking-wide">
                  Catalog SKUs
                </p>
                <p className="font-mono text-sm font-bold text-violet-200 tabular-nums mt-0.5">
                  {products.length}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('settings')}
              title="Shop settings"
              aria-label="Shop settings"
              className="w-9 h-9 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 flex items-center justify-center text-slate-200 hover:text-white transition-colors cursor-pointer"
            >
              <Settings className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('products')}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-xl bg-white/10 hover:bg-white/[0.16] border border-white/15 text-white transition-colors whitespace-nowrap cursor-pointer"
            >
              <PackagePlus className="w-4 h-4 text-[#93C5FD]" />
              Add product
            </button>
            <button
              type="button"
              onClick={() => onNavigate('pos')}
              className="btn-pos-complete inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl whitespace-nowrap cursor-pointer"
            >
              <ScanLine className="w-4 h-4" />
              Open POS
            </button>
          </div>
        </div>
      </section>

      {/* Getting-Started Checklist (real database state only) */}
      {showChecklist && (
        <section className="arctic-card rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="font-display text-base font-bold text-[#111827] dark:text-white">
                  Getting started checklist
                </h2>
                <span className="font-mono text-xs font-semibold text-[#2563EB] dark:text-blue-400 bg-blue-50 dark:bg-blue-500/15 border border-blue-200/80 dark:border-blue-500/35 px-2 py-0.5 rounded-md tabular-nums">
                  {completedCount}/{checklistSteps.length} complete
                </span>
              </div>
              <p className="text-xs text-[#64748B] dark:text-slate-400 mt-1">
                Follow these quick steps to start tracking sales, stock, and invoices for{' '}
                {profile?.shopName || 'your shop'}.
              </p>
            </div>
            <button
              type="button"
              onClick={dismissChecklist}
              aria-label="Dismiss getting started checklist"
              className="p-1.5 text-[#64748B] dark:text-slate-400 hover:text-[#111827] dark:hover:text-white hover:bg-[#F3F6FC] dark:hover:bg-slate-800 rounded-lg transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="h-2 w-full bg-slate-200/80 rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-[#3B82F6] via-[#8B5CF6] to-[#14B8A6] rounded-full transition-all duration-300"
              style={{ width: `${Math.round((completedCount / checklistSteps.length) * 100)}%` }}
            />
          </div>

          <div className="divide-y divide-slate-200/70">
            {checklistSteps.map((item) => (
              <div
                key={item.id}
                className="py-3 first:pt-1 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-3 min-w-0">
                  {item.done ? (
                    <CheckCircle2 className="w-4 h-4 text-[#14B8A6] shrink-0 mt-0.5" />
                  ) : (
                    <Circle className="w-4 h-4 text-slate-300 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <p
                      className={`text-sm font-medium ${
                        item.done ? 'text-[#64748B] dark:text-slate-400 line-through' : 'text-[#111827] dark:text-white'
                      }`}
                    >
                      {item.title}
                    </p>
                    <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">{item.description}</p>
                  </div>
                </div>
                {!item.done && (
                  <button
                    type="button"
                    onClick={() => onNavigate(item.target)}
                    className="arctic-btn-secondary self-start sm:self-center inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0"
                  >
                    {item.actionLabel}
                    <ArrowRight className="w-3.5 h-3.5 text-[#3B82F6]" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Colorful 6-Card KPI Grid (Real DB values only) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6 gap-3.5">
        <div className="kpi-sales rounded-2xl p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-teal-900 dark:text-teal-200">Today&apos;s sales</span>
            <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#14B8A6] to-[#0D9488] shadow-sm shadow-teal-500/30 flex items-center justify-center shrink-0">
              <TrendingUp className="w-4 h-4 text-white" />
            </span>
          </div>
          <p className="mt-2.5 font-mono text-xl 2xl:text-lg font-bold text-teal-950 dark:text-teal-100 tabular-nums whitespace-nowrap">
            {formatPkr(metrics.todaySalesPkr)}
          </p>
          <p className="mt-0.5 text-[11px] font-medium text-teal-700/90 tabular-nums">{today}</p>
        </div>

        <div className="kpi-customers rounded-2xl p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-orange-900 dark:text-orange-200">Orders today</span>
            <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-orange-500 to-amber-500 shadow-sm shadow-orange-500/30 flex items-center justify-center shrink-0">
              <ReceiptText className="w-4 h-4 text-white" />
            </span>
          </div>
          <p className="mt-2.5 font-mono text-xl 2xl:text-lg font-bold text-orange-950 dark:text-orange-100 tabular-nums whitespace-nowrap">
            {metrics.todayTxCount}
          </p>
          <p className="mt-0.5 text-[11px] font-medium text-orange-700/90 tabular-nums truncate">
            {posSales.length} total POS receipts
          </p>
        </div>

        <div className="kpi-expenses rounded-2xl p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-rose-900 dark:text-rose-200">Total expenses</span>
            <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-rose-500 to-red-500 shadow-sm shadow-rose-500/30 flex items-center justify-center shrink-0">
              <Wallet className="w-4 h-4 text-white" />
            </span>
          </div>
          <p className="mt-2.5 font-mono text-xl 2xl:text-lg font-bold text-rose-950 dark:text-rose-100 tabular-nums whitespace-nowrap">
            {formatPkr(metrics.totalExpensesPkr)}
          </p>
          <p className="mt-0.5 text-[11px] font-medium text-rose-700/90 tabular-nums truncate">
            {transactions.filter((t) => t.type === 'expense').length} expense entries
          </p>
        </div>

        <div className={`${metrics.estimatedProfitPkr >= 0 ? 'kpi-profit' : 'kpi-expenses'} rounded-2xl p-4`}>
          <div className="flex items-center justify-between gap-2">
            <span
              className={`text-xs font-semibold ${
                metrics.estimatedProfitPkr >= 0 ? 'text-blue-900 dark:text-blue-200' : 'text-rose-900 dark:text-rose-200'
              }`}
            >
              Estimated profit
            </span>
            <span
              className={`w-8 h-8 rounded-xl shadow-sm flex items-center justify-center shrink-0 ${
                metrics.estimatedProfitPkr >= 0
                  ? 'bg-gradient-to-br from-[#3B82F6] to-[#2563EB] shadow-blue-500/30'
                  : 'bg-gradient-to-br from-rose-500 to-red-600 shadow-rose-500/30'
              }`}
            >
              <TrendingUp className="w-4 h-4 text-white" />
            </span>
          </div>
          <p
            className={`mt-2.5 font-mono text-xl 2xl:text-lg font-bold tabular-nums whitespace-nowrap ${
              metrics.estimatedProfitPkr >= 0 ? 'text-blue-950 dark:text-blue-100' : 'text-rose-950 dark:text-rose-100'
            }`}
          >
            {formatPkr(metrics.estimatedProfitPkr)}
          </p>
          <p
            className={`mt-0.5 text-[11px] font-medium truncate ${
              metrics.estimatedProfitPkr >= 0 ? 'text-blue-700/90' : 'text-rose-700/90'
            }`}
          >
            {metrics.totalSalesPkr > 0
              ? `${metrics.profitMarginPct}% margin · Net`
              : 'Sales minus expenses'}
          </p>
        </div>

        <div className="kpi-inventory rounded-2xl p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-purple-900 dark:text-purple-200">Inventory value</span>
            <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#8B5CF6] to-[#7C3AED] shadow-sm shadow-purple-500/30 flex items-center justify-center shrink-0">
              <Boxes className="w-4 h-4 text-white" />
            </span>
          </div>
          <p className="mt-2.5 font-mono text-xl 2xl:text-lg font-bold text-purple-950 dark:text-purple-100 tabular-nums whitespace-nowrap">
            {formatPkr(metrics.inventoryValuePkr)}
          </p>
          <p className="mt-0.5 text-[11px] font-medium text-purple-700/90 tabular-nums truncate">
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
                metrics.lowStockProducts.length > 0 ? 'text-amber-900 dark:text-amber-200' : 'text-purple-900 dark:text-purple-200'
              }`}
            >
              Low-stock alerts
            </span>
            <span
              className={`w-8 h-8 rounded-xl shadow-sm flex items-center justify-center shrink-0 ${
                metrics.lowStockProducts.length > 0
                  ? 'bg-gradient-to-br from-amber-500 to-orange-500 shadow-amber-500/30'
                  : 'bg-gradient-to-br from-[#8B5CF6] to-[#6366F1] shadow-purple-500/25'
              }`}
            >
              <AlertTriangle className="w-4 h-4 text-white" />
            </span>
          </div>
          <p
            className={`mt-2.5 font-mono text-xl 2xl:text-lg font-bold tabular-nums whitespace-nowrap ${
              metrics.lowStockProducts.length > 0 ? 'text-amber-950 dark:text-amber-100' : 'text-purple-950 dark:text-purple-100'
            }`}
          >
            {metrics.lowStockProducts.length}
          </p>
          <p
            className={`mt-0.5 text-[11px] font-medium truncate ${
              metrics.lowStockProducts.length > 0 ? 'text-amber-800/90' : 'text-purple-700/90'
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
              <h2 className="font-display text-base font-bold text-[#111827] dark:text-white">
                7-Day Sales &amp; Expenses
              </h2>
              <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">Actual recorded daily totals (PKR)</p>
            </div>
            <div className="flex items-center gap-4 text-xs font-semibold text-[#475569] dark:text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#14B8A6]" />
                Sales
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#3B82F6]" />
                Expenses
              </span>
            </div>
          </div>

          {transactions.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-center border border-dashed border-slate-300 dark:border-slate-600 bg-[#F3F6FC] dark:bg-[#0D1526] rounded-xl p-6">
              <p className="text-sm font-semibold text-[#111827] dark:text-white">
                {products.length === 0
                  ? 'Add products and record your first sale'
                  : 'No sales or expenses recorded yet'}
              </p>
              <p className="text-xs text-[#64748B] dark:text-slate-400 mt-1.5 max-w-sm">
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
                    className="btn-pos-complete inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg"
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
                <AreaChart data={chartData} margin={{ top: 8, right: 22, left: 4, bottom: 0 }}>
                  <defs>
                    <linearGradient id="dukaanSalesGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#14B8A6" stopOpacity={0.32} />
                      <stop offset="95%" stopColor="#14B8A6" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="dukaanExpGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#3B82F6" stopOpacity={0.24} />
                      <stop offset="95%" stopColor="#3B82F6" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={chartGridColor} />
                  <XAxis
                    dataKey="day"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 12, fill: chartTickColor }}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    width={64}
                    tick={{ fontSize: 11, fill: chartTickColor }}
                    tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))}
                  />
                  <Tooltip
                    formatter={(value: unknown, name: unknown) => [
                      formatPkr(Number(value) || 0),
                      String(name || ''),
                    ]}
                    contentStyle={{
                      backgroundColor: isDark ? '#0F172A' : '#111827',
                      border: isDark ? '1px solid #334155' : '1px solid #334155',
                      borderRadius: '12px',
                      fontSize: '12px',
                      color: '#F8FAFC',
                      boxShadow: '0 12px 28px -8px rgba(0, 0, 0, 0.45)',
                    }}
                    itemStyle={{ color: '#F8FAFC' }}
                    labelStyle={{ color: '#94A3B8', marginBottom: 4 }}
                  />
                  <Area
                    type="monotone"
                    dataKey="sales"
                    name="Sales"
                    stroke="#14B8A6"
                    strokeWidth={2.5}
                    fillOpacity={1}
                    fill="url(#dukaanSalesGrad)"
                    activeDot={{ r: 5, strokeWidth: 2, stroke: isDark ? '#0F172A' : '#FFFFFF' }}
                  />
                  <Area
                    type="monotone"
                    dataKey="expenses"
                    name="Expenses"
                    stroke="#3B82F6"
                    strokeWidth={2.5}
                    fillOpacity={1}
                    fill="url(#dukaanExpGrad)"
                    activeDot={{ r: 5, strokeWidth: 2, stroke: isDark ? '#0F172A' : '#FFFFFF' }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        {/* Quick Actions */}
        <section className="lg:col-span-4 arctic-card rounded-2xl p-5 flex flex-col gap-2">
          <h2 className="font-display text-base font-bold text-[#111827] dark:text-white mb-0.5">
            Quick actions
          </h2>
          {[
            {
              id: 'pos' as NavSection,
              label: 'Start POS Checkout',
              sub: 'Scan QR or barcode',
              icon: ScanLine,
              iconBg: 'bg-gradient-to-br from-[#14B8A6] to-[#0D9488] text-white shadow-sm shadow-teal-500/25',
              hoverClass: 'hover:bg-teal-50/70 dark:hover:bg-teal-500/10 hover:border-teal-200 dark:hover:border-teal-500/30',
            },
            {
              id: 'products' as NavSection,
              label: 'Manage Products',
              sub: 'SKUs, prices & labels',
              icon: Boxes,
              iconBg: 'bg-gradient-to-br from-[#8B5CF6] to-[#7C3AED] text-white shadow-sm shadow-purple-500/25',
              hoverClass: 'hover:bg-purple-50/70 dark:hover:bg-purple-500/10 hover:border-purple-200 dark:hover:border-purple-500/30',
            },
            {
              id: 'ai_assistant' as NavSection,
              label: 'Ask AI Assistant',
              sub: 'Offline insights & copy',
              icon: Bot,
              iconBg: 'bg-gradient-to-br from-[#6366F1] to-[#8B5CF6] text-white shadow-sm shadow-indigo-500/25',
              hoverClass: 'hover:bg-indigo-50/70 dark:hover:bg-indigo-500/10 hover:border-indigo-200 dark:hover:border-indigo-500/30',
            },
            {
              id: 'invoices' as NavSection,
              label: 'Create Invoice',
              sub: 'Printable PKR billing',
              icon: ReceiptText,
              iconBg: 'bg-gradient-to-br from-orange-500 to-amber-500 text-white shadow-sm shadow-orange-500/25',
              hoverClass: 'hover:bg-orange-50/70 dark:hover:bg-orange-500/10 hover:border-orange-200 dark:hover:border-orange-500/30',
            },
            {
              id: 'reports' as NavSection,
              label: 'View Reports',
              sub: 'Daily/monthly CSV',
              icon: TrendingUp,
              iconBg: 'bg-gradient-to-br from-[#3B82F6] to-[#2563EB] text-white shadow-sm shadow-blue-500/25',
              hoverClass: 'hover:bg-blue-50/70 dark:hover:bg-blue-500/10 hover:border-blue-200 dark:hover:border-blue-500/30',
            },
          ].map((action) => {
            const Icon = action.icon;
            return (
              <button
                key={action.id}
                type="button"
                onClick={() => onNavigate(action.id)}
                className={`group w-full text-left flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-[#F3F6FC] dark:bg-[#0D1526] border border-slate-200/80 dark:border-slate-700/80 transition-all duration-150 hover:-translate-y-0.5 cursor-pointer ${action.hoverClass}`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-transform duration-150 group-hover:scale-105 ${action.iconBg}`}>
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#111827] dark:text-white truncate">{action.label}</p>
                    <p className="text-xs text-[#64748B] dark:text-slate-400 truncate">{action.sub}</p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-[#64748B] dark:text-slate-400 group-hover:text-[#111827] group-hover:translate-x-0.5 shrink-0 transition-all" />
              </button>
            );
          })}
        </section>
      </div>

      {/* Top-Selling Products + AI Business Insights */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <section className="lg:col-span-7 arctic-card rounded-2xl p-5">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#3B82F6] to-[#8B5CF6] text-white flex items-center justify-center shrink-0 shadow-sm">
                <Award className="w-4 h-4" />
              </span>
              <div>
                <h2 className="font-display text-base font-bold text-[#111827] dark:text-white">
                  Top-selling products
                </h2>
                <p className="text-xs text-[#64748B] dark:text-slate-400">Ranked by POS revenue</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-xs font-semibold text-[#3B82F6] hover:underline underline-offset-4 whitespace-nowrap cursor-pointer"
            >
              Full analytics
            </button>
          </div>

          {topProducts.length === 0 ? (
            <div className="py-10 text-center rounded-xl border border-dashed border-slate-300 dark:border-slate-600 bg-[#F3F6FC] dark:bg-[#0D1526] px-4">
              <p className="text-sm font-semibold text-[#111827] dark:text-white">No POS product sales yet</p>
              <p className="text-xs text-[#64748B] dark:text-slate-400 mt-1">
                Complete a checkout in Point of Sale to see your top performers here.
              </p>
            </div>
          ) : (
            <div className="space-y-3.5">
              {topProducts.map((item, idx) => {
                const widthPct = Math.max(8, Math.round((item.revenue / maxTopRevenue) * 100));
                return (
                  <div key={item.id} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="font-mono text-xs font-bold text-slate-400 w-5 shrink-0 tabular-nums">
                          #{idx + 1}
                        </span>
                        <span className="font-semibold text-[#111827] dark:text-white truncate">{item.name}</span>
                        {item.sku && (
                          <span className="hidden sm:inline font-mono text-[10px] text-slate-400 shrink-0">
                            {item.sku}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="font-mono text-xs font-medium text-[#64748B] dark:text-slate-400 tabular-nums">
                          {item.qty} sold
                        </span>
                        <span className="font-mono text-sm font-bold text-[#111827] dark:text-white tabular-nums min-w-[82px] text-right">
                          {formatPkr(item.revenue)}
                        </span>
                      </div>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${RANK_BAR_COLORS[idx % RANK_BAR_COLORS.length]} transition-all duration-300`}
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* AI Business Insights (real computed shop metrics) */}
        <section className="lg:col-span-5 arctic-card rounded-2xl overflow-hidden flex flex-col">
          <div className="hero-navy-banner px-5 py-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#8B5CF6] to-[#3B82F6] text-white flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <h2 className="font-display text-sm sm:text-base font-bold text-white truncate">
                  AI Business Insights
                </h2>
                <p className="text-[11px] text-slate-300 truncate">
                  Live signals from your local shop records
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('ai_assistant')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-[11px] font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Ask AI
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          <div className="p-4 space-y-2.5 flex-1">
            {insights.map((ins) => {
              const toneClass =
                ins.tone === 'teal'
                  ? 'bg-teal-50/75 dark:bg-teal-500/10 border-teal-200/80 dark:border-teal-500/25 text-teal-900 dark:text-teal-200'
                  : ins.tone === 'purple'
                    ? 'bg-violet-50/75 dark:bg-violet-500/10 border-violet-200/80 dark:border-violet-500/25 text-violet-900 dark:text-violet-200'
                    : ins.tone === 'amber'
                      ? 'bg-amber-50/80 dark:bg-amber-500/10 border-amber-200/80 dark:border-amber-500/25 text-amber-900 dark:text-amber-200'
                      : 'bg-blue-50/75 dark:bg-blue-500/10 border-blue-200/80 dark:border-blue-500/25 text-blue-900 dark:text-blue-200';
              const dotClass =
                ins.tone === 'teal'
                  ? 'bg-[#14B8A6]'
                  : ins.tone === 'purple'
                    ? 'bg-[#8B5CF6]'
                    : ins.tone === 'amber'
                      ? 'bg-amber-500'
                      : 'bg-[#3B82F6]';
              return (
                <button
                  key={ins.id}
                  type="button"
                  onClick={() => onNavigate(ins.target)}
                  className={`w-full text-left flex items-start gap-3 p-3 rounded-xl border transition-all hover:-translate-y-0.5 cursor-pointer ${toneClass}`}
                >
                  <span className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${dotClass}`} />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs sm:text-[13px] font-semibold leading-snug">{ins.label}</p>
                    <p className="text-[11px] opacity-80 mt-0.5 leading-relaxed">{ins.detail}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* Recent Sales & Low Stock split */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="arctic-card rounded-2xl p-5">
          <div className="flex items-center justify-between gap-4 mb-3">
            <h2 className="font-display text-base font-bold text-[#111827] dark:text-white">Recent transactions</h2>
            <button
              type="button"
              onClick={() => onNavigate('sales')}
              className="text-xs font-semibold text-[#3B82F6] hover:underline underline-offset-4 cursor-pointer"
            >
              View all
            </button>
          </div>
          {recentSales.length === 0 ? (
            <div className="py-8 text-center space-y-3">
              <p className="text-sm text-[#64748B] dark:text-slate-400">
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
            <div className="divide-y divide-slate-200/70">
              {recentSales.map((sale) => (
                <div
                  key={sale.id}
                  className="py-3 px-2 -mx-2 rounded-lg hover:bg-[#F3F6FC] dark:hover:bg-slate-800 transition-colors flex items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-8 h-8 rounded-lg bg-teal-50 dark:bg-teal-500/15 border border-teal-200/70 text-[#0D9488] flex items-center justify-center shrink-0">
                      <ReceiptText className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#111827] dark:text-white truncate">{sale.title}</p>
                      <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5 truncate tabular-nums">
                        {PAYMENT_METHOD_LABELS[sale.paymentMethod]} · {sale.date}
                      </p>
                    </div>
                  </div>
                  <p className="font-mono text-sm font-bold text-[#0F766E] tabular-nums shrink-0">
                    +{formatPkr(sale.amountPkr)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="arctic-card rounded-2xl p-5">
          <div className="flex items-center justify-between gap-4 mb-3">
            <h2 className="font-display text-base font-bold text-[#111827] dark:text-white">Low-stock notifications</h2>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="text-xs font-semibold text-[#3B82F6] hover:underline underline-offset-4 cursor-pointer"
            >
              Manage stock
            </button>
          </div>
          {metrics.lowStockProducts.length === 0 ? (
            <div className="py-8 text-center space-y-3">
              <p className="text-sm text-[#64748B] dark:text-slate-400">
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
            <div className="divide-y divide-slate-200/70">
              {metrics.lowStockProducts.slice(0, 6).map((p) => (
                <div
                  key={p.id}
                  className="py-3 px-2 -mx-2 rounded-lg hover:bg-[#F3F6FC] dark:hover:bg-slate-800 transition-colors flex items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                        p.quantity <= 0
                          ? 'bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 text-rose-600'
                          : 'bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/35 text-amber-600'
                      }`}
                    >
                      <AlertTriangle className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#111827] dark:text-white truncate">{p.name}</p>
                      <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5 font-mono truncate tabular-nums">
                        {p.sku} · Threshold {p.lowStockThreshold}
                      </p>
                    </div>
                  </div>
                  <p
                    className={`font-mono text-xs font-bold px-2 py-1 rounded-lg tabular-nums shrink-0 ${
                      p.quantity <= 0
                        ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/35'
                        : 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-500/35'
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
              <h2 className="font-display text-base font-bold text-[#111827] dark:text-white">
                Customers &amp; Loyalty
              </h2>
              <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
                Live customer segments and loyalty points from recorded purchases.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('customers')}
              className="text-xs font-semibold text-[#3B82F6] hover:underline underline-offset-4 cursor-pointer"
            >
              Manage CRM
            </button>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="kpi-customers rounded-xl px-4 py-3">
              <p className="text-[11px] font-semibold text-orange-800 dark:text-orange-300">Total customers</p>
              <p className="font-mono text-xl font-bold text-orange-950 dark:text-orange-100 tabular-nums mt-0.5">
                {crmStats.totalCustomers}
              </p>
            </div>
            <div className="kpi-profit rounded-xl px-4 py-3">
              <p className="text-[11px] font-semibold text-blue-800 dark:text-blue-300">Returning &amp; regular</p>
              <p className="font-mono text-xl font-bold text-blue-950 dark:text-blue-100 tabular-nums mt-0.5">
                {crmStats.returningOrRegularCount}
              </p>
            </div>
            <div className="kpi-sales rounded-xl px-4 py-3">
              <p className="text-[11px] font-semibold text-teal-800 dark:text-teal-300">Points issued</p>
              <p className="font-mono text-xl font-bold text-teal-950 dark:text-teal-100 tabular-nums mt-0.5">
                {crmStats.totalPointsIssued.toLocaleString('en-PK')}
              </p>
            </div>
            <div className="kpi-inventory rounded-xl px-4 py-3">
              <p className="text-[11px] font-semibold text-purple-800 dark:text-purple-300">Points redeemed</p>
              <p className="font-mono text-xl font-bold text-purple-950 dark:text-purple-100 tabular-nums mt-0.5">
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
                      <stop offset="0%" stopColor="#8B5CF6" />
                      <stop offset="100%" stopColor="#3B82F6" />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={chartGridColor} />
                  <XAxis
                    dataKey="month"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: chartTickColor }}
                  />
                  <YAxis
                    allowDecimals={false}
                    axisLine={false}
                    tickLine={false}
                    width={36}
                    tick={{ fontSize: 11, fill: chartTickColor }}
                  />
                  <Tooltip
                    cursor={{ fill: isDark ? 'rgba(148,163,184,0.08)' : 'rgba(59,130,246,0.06)' }}
                    contentStyle={{
                      backgroundColor: isDark ? '#0F172A' : '#111827',
                      border: '1px solid #334155',
                      borderRadius: '12px',
                      fontSize: '12px',
                      color: '#F8FAFC',
                      boxShadow: '0 12px 28px -8px rgba(0, 0, 0, 0.45)',
                    }}
                    itemStyle={{ color: '#F8FAFC' }}
                    labelStyle={{ color: '#94A3B8', marginBottom: 4 }}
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
