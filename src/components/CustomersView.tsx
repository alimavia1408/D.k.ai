import { useMemo, useState } from 'react';
import {
  Award,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Edit3,
  MessageSquare,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  formatPkr,
  LANGUAGE_LABELS,
  LIMITS,
  PAYMENT_METHOD_LABELS,
  todayIsoDate,
  type CustomerRecord,
  type CustomerSegment,
  type InvoiceRecord,
  type LanguageCode,
  type LoyaltyTransactionRecord,
  type PosSaleRecord,
  type ShopProfile,
} from '../types';
import {
  computeCrmDashboardStats,
  computeCustomerInsightsMap,
  getLoyaltyConfig,
  SEGMENT_LABELS,
} from '../utils/crm';

interface CustomersViewProps {
  profile: ShopProfile | null;
  customers: CustomerRecord[];
  posSales: PosSaleRecord[];
  invoices: InvoiceRecord[];
  loyaltyTransactions: LoyaltyTransactionRecord[];
  demoMode?: boolean;
  onCreateCustomer: (payload: {
    name: string;
    phone: string;
    email: string;
    notes: string;
  }) => Promise<void>;
  onUpdateCustomer: (
    id: string,
    payload: { name: string; phone: string; email: string; notes: string }
  ) => Promise<void>;
  onDeleteCustomer: (id: string) => Promise<void>;
  onAdjustLoyaltyPoints: (params: {
    customer: CustomerRecord;
    pointsDelta: number;
    note: string;
  }) => Promise<void>;
}

const SEGMENT_BADGE_CLASSES: Record<CustomerSegment, string> = {
  regular: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30',
  returning: 'bg-[#EFF6FF] dark:bg-blue-500/15 text-[#1D4ED8] dark:text-blue-300 border-[#BFDBFE] dark:border-blue-500/30',
  new: 'bg-slate-50 dark:bg-slate-800 text-[#475569] dark:text-slate-300 border-[#E2E8F0] dark:border-slate-700',
  inactive: 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30',
};

export function CustomersView({
  profile,
  customers,
  posSales,
  invoices,
  loyaltyTransactions,
  demoMode = false,
  onCreateCustomer,
  onUpdateCustomer,
  onDeleteCustomer,
  onAdjustLoyaltyPoints,
}: CustomersViewProps) {
  const today = todayIsoDate();
  const loyaltyConfig = getLoyaltyConfig(profile);

  const [search, setSearch] = useState('');
  const [segmentFilter, setSegmentFilter] = useState<'all' | CustomerSegment>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CustomerRecord | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // Manual Loyalty Adjustment Modal
  const [adjustTarget, setAdjustTarget] = useState<CustomerRecord | null>(null);
  const [adjustMode, setAdjustMode] = useState<'add' | 'redeem'>('add');
  const [adjustPointsInput, setAdjustPointsInput] = useState('');
  const [adjustNote, setAdjustNote] = useState('');
  const [adjusting, setAdjusting] = useState(false);
  const [adjustError, setAdjustError] = useState<string | null>(null);

  // AI WhatsApp Promo Draft Modal
  const [promoTarget, setPromoTarget] = useState<CustomerRecord | null>(null);
  const [promoLang, setPromoLang] = useState<LanguageCode>(profile?.defaultLanguage ?? 'roman_ur');
  const [promoOffer, setPromoOffer] = useState('');
  const [promoDraft, setPromoDraft] = useState('');
  const [generatingPromo, setGeneratingPromo] = useState(false);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [copiedPromo, setCopiedPromo] = useState(false);

  const insightsMap = useMemo(
    () =>
      computeCustomerInsightsMap({
        customers,
        posSales,
        invoices,
        loyaltyTransactions,
        referenceDateIso: today,
      }),
    [customers, posSales, invoices, loyaltyTransactions, today]
  );

  const crmStats = useMemo(
    () =>
      computeCrmDashboardStats({
        customers,
        posSales,
        invoices,
        loyaltyTransactions,
        referenceDateIso: today,
      }),
    [customers, posSales, invoices, loyaltyTransactions, today]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      const ins = insightsMap.get(c.id);
      if (segmentFilter !== 'all' && ins?.segment !== segmentFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        (c.email ?? '').toLowerCase().includes(q) ||
        c.notes.toLowerCase().includes(q)
      );
    });
  }, [customers, search, segmentFilter, insightsMap]);

  const showToast = (msg: string) => {
    setActionError(null);
    setActionSuccess(msg);
    setTimeout(() => setActionSuccess(null), 3500);
  };

  const openCreate = () => {
    setEditing(null);
    setName('');
    setPhone('');
    setEmail('');
    setNotes('');
    setError(null);
    setModalOpen(true);
  };

  const openEdit = (c: CustomerRecord) => {
    setEditing(c);
    setName(c.name);
    setPhone(c.phone);
    setEmail(c.email ?? '');
    setNotes(c.notes);
    setError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError('Please enter customer name.');
      return;
    }
    const trimmedEmail = email.trim();
    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Please enter a valid email address or leave it blank.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: name.trim().slice(0, LIMITS.customerNameMax),
        phone: phone.trim().slice(0, LIMITS.phoneMax),
        email: trimmedEmail.slice(0, LIMITS.emailMax),
        notes: notes.trim().slice(0, LIMITS.notesMax),
      };
      if (editing) {
        await onUpdateCustomer(editing.id, payload);
        showToast('Customer profile updated.');
      } else {
        await onCreateCustomer(payload);
        showToast('Customer added.');
      }
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save customer.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    setActionError(null);
    try {
      await onDeleteCustomer(id);
      showToast('Customer removed.');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not delete customer.');
    }
  };

  const handleAdjustPoints = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget) return;
    setAdjustError(null);
    const qty = Math.floor(Number(adjustPointsInput));
    if (!Number.isFinite(qty) || qty <= 0) {
      setAdjustError('Enter a whole number of points greater than 0.');
      return;
    }
    const avail = Math.max(0, Math.floor(adjustTarget.loyaltyPoints ?? 0));
    if (adjustMode === 'redeem' && qty > avail) {
      setAdjustError(`Cannot redeem ${qty} pts. Available balance is ${avail} pts.`);
      return;
    }
    setAdjusting(true);
    try {
      await onAdjustLoyaltyPoints({
        customer: adjustTarget,
        pointsDelta: adjustMode === 'add' ? qty : -qty,
        note: adjustNote.trim() || (adjustMode === 'add' ? 'Manual points added' : 'Manual points redeemed'),
      });
      setAdjustTarget(null);
      showToast(`Loyalty points updated for ${adjustTarget.name}.`);
    } catch (err) {
      setAdjustError(err instanceof Error ? err.message : 'Could not update points.');
    } finally {
      setAdjusting(false);
    }
  };

  const openPromoModal = (c: CustomerRecord) => {
    setPromoTarget(c);
    setPromoLang(profile?.defaultLanguage ?? 'roman_ur');
    setPromoOffer('');
    setPromoDraft('');
    setPromoError(null);
    setCopiedPromo(false);
  };

  const handleGeneratePromo = async () => {
    if (!promoTarget) return;
    const ins = insightsMap.get(promoTarget.id);
    setPromoError(null);
    setGeneratingPromo(true);
    try {
      const { generateOfflineCustomerPromo } = await import('../utils/offlineInsights');
      const base = generateOfflineCustomerPromo({
        shopName: profile?.shopName ?? 'Our Shop',
        customerName: promoTarget.name,
        segment: ins ? ins.segment : 'returning',
        loyaltyPoints: ins?.pointsBalance ?? 0,
        language: promoLang,
      });
      const extra = promoOffer.trim() ? `\n\nSpecial Offer: ${promoOffer.trim()}` : '';
      const contact = profile?.phone ? `\nContact: ${profile.phone}` : '';
      setPromoDraft(`${base}${extra}${contact}`);
    } catch (err) {
      setPromoError(err instanceof Error ? err.message : 'Could not generate draft.');
    } finally {
      setGeneratingPromo(false);
    }
  };

  const handleCopyPromo = async () => {
    if (!promoDraft) return;
    try {
      await navigator.clipboard.writeText(promoDraft);
      setCopiedPromo(true);
      setTimeout(() => setCopiedPromo(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold text-[#2563EB] dark:text-blue-400 tracking-wide">CRM &amp; Loyalty</p>
          <h1 className="font-display text-xl sm:text-2xl font-bold tracking-[-0.02em] text-[#0F172A] dark:text-slate-100">
            Customers
          </h1>
          <p className="text-xs sm:text-sm text-[#64748B] dark:text-slate-400 mt-0.5">
            Segment buyers, track purchase history and loyalty points, and draft WhatsApp messages manually.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="arctic-btn-primary inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-xl whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          Add customer
        </button>
      </div>

      {/* CRM & Loyalty KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="arctic-card rounded-2xl p-4 sm:p-5">
          <p className="text-xs font-medium text-[#475569] dark:text-slate-300">Total customers</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#0F172A] dark:text-slate-100 tabular-nums">
            {crmStats.totalCustomers}
          </p>
          <p className="text-[11px] text-[#64748B] dark:text-slate-400 mt-1">
            {crmStats.segmentCounts.new} new · {crmStats.segmentCounts.inactive} inactive
          </p>
        </div>
        <div className="arctic-card rounded-2xl p-4 sm:p-5">
          <p className="text-xs font-medium text-[#475569] dark:text-slate-300">Returning &amp; regular</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#2563EB] dark:text-blue-400 tabular-nums">
            {crmStats.returningOrRegularCount}
          </p>
          <p className="text-[11px] text-[#64748B] dark:text-slate-400 mt-1">
            {crmStats.segmentCounts.regular} regular · {crmStats.segmentCounts.returning} returning
          </p>
        </div>
        <div className="arctic-card rounded-2xl p-4 sm:p-5">
          <p className="text-xs font-medium text-[#475569] dark:text-slate-300">Points issued</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
            {crmStats.totalPointsIssued.toLocaleString('en-PK')}
          </p>
          <p className="text-[11px] text-[#64748B] dark:text-slate-400 mt-1">
            {loyaltyConfig.enabled
              ? `${loyaltyConfig.pointsPer100Pkr} pt / Rs. 100`
              : 'Loyalty off (Settings)'}
          </p>
        </div>
        <div className="arctic-card rounded-2xl p-4 sm:p-5">
          <p className="text-xs font-medium text-[#475569] dark:text-slate-300">Points redeemed</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-amber-700 dark:text-amber-300 tabular-nums">
            {crmStats.totalPointsRedeemed.toLocaleString('en-PK')}
          </p>
          <p className="text-[11px] text-[#64748B] dark:text-slate-400 mt-1">
            1 pt = {formatPkr(loyaltyConfig.pointValuePkr)}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="arctic-card rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#64748B] dark:text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customers by name, phone, email, or note..."
            className="arctic-input w-full pl-10 pr-4 py-2 text-sm rounded-xl"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F1F5F9] dark:bg-slate-800/80 border border-[#E2E8F0] dark:border-slate-700/80 rounded-xl self-start sm:self-auto">
          {(['all', 'regular', 'returning', 'new', 'inactive'] as const).map((seg) => (
            <button
              key={seg}
              type="button"
              onClick={() => setSegmentFilter(seg)}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-lg capitalize transition-all ${
                segmentFilter === seg
                  ? 'bg-[#FFFFFF] dark:bg-[#111827] text-[#0F172A] dark:text-slate-100 shadow-sm'
                  : 'text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white'
              }`}
            >
              {seg === 'all' ? 'All' : SEGMENT_LABELS[seg]}
            </button>
          ))}
        </div>
      </div>

      {actionSuccess && (
        <div className="px-4 py-3 rounded-xl text-sm bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/35 text-emerald-800 dark:text-emerald-300">
          {actionSuccess}
        </div>
      )}
      {actionError && (
        <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl text-sm bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 text-rose-800 dark:text-rose-300">
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="text-xs font-semibold underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Privacy Notice */}
      <p className="text-[11px] text-[#64748B] dark:text-slate-400">
        Privacy note: Store only necessary customer contact info. Messages are drafted for manual copy to WhatsApp and are never sent automatically.
      </p>

      {/* Customer List */}
      <div className="arctic-card rounded-2xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-16 px-6 text-center">
            <p className="text-base font-medium text-[#0F172A] dark:text-slate-100">
              {customers.length === 0 ? 'No customers saved yet' : 'No matching customers'}
            </p>
            <p className="text-sm text-[#64748B] dark:text-slate-400 mt-1.5 max-w-sm mx-auto">
              Add regular buyers to track repeat PKR purchases, segments, and optional loyalty points.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#E2E8F0] dark:divide-slate-800">
            {filtered.map((c) => {
              const ins = insightsMap.get(c.id);
              const linkedSales = posSales.filter((s) => s.customerId === c.id);
              const linkedInvoices = invoices.filter((i) => i.customerId === c.id);
              const linkedLoyalty = loyaltyTransactions.filter((lt) => lt.customerId === c.id);
              const isOpen = expandedId === c.id;
              const seg = ins?.segment ?? 'new';

              return (
                <div key={c.id} className="p-5 hover:bg-[#F8FAFC] dark:hover:bg-slate-800 transition-colors">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-display text-base font-semibold text-[#0F172A] dark:text-slate-100">{c.name}</p>
                        <span
                          className={`text-[11px] font-medium px-2 py-0.5 rounded-md border ${SEGMENT_BADGE_CLASSES[seg]}`}
                        >
                          {SEGMENT_LABELS[seg]}
                        </span>
                        {(ins?.pointsBalance ?? 0) > 0 && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-mono font-semibold text-[#2563EB] dark:text-blue-400 bg-[#EFF6FF] dark:bg-blue-500/15 border border-[#BFDBFE] dark:border-blue-500/35 px-2 py-0.5 rounded-md tabular-nums">
                            <Award className="w-3 h-3" />
                            {ins?.pointsBalance} pts
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                        {c.phone || 'No phone saved'}
                        {c.email ? ` · ${c.email}` : ''}
                        {ins?.lastPurchaseDate ? ` · Last purchase ${ins.lastPurchaseDate}` : ''}
                      </p>
                      {c.notes && <p className="text-xs text-[#475569] dark:text-slate-300 mt-1">{c.notes}</p>}
                    </div>

                    <div className="flex flex-wrap items-center gap-4">
                      <div className="text-right">
                        <p className="font-mono text-sm font-semibold text-[#2563EB] dark:text-blue-400 tabular-nums">
                          {formatPkr(ins?.recordedLifetimeSpendPkr ?? c.totalPurchasesPkr)}
                        </p>
                        <p className="text-[11px] text-[#64748B] dark:text-slate-400 tabular-nums">
                          {ins?.recordedOrderCount ?? c.purchaseCount}{' '}
                          {(ins?.recordedOrderCount ?? c.purchaseCount) === 1 ? 'order' : 'orders'}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openPromoModal(c)}
                          title="Draft WhatsApp message"
                          className="arctic-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg"
                        >
                          <MessageSquare className="w-3.5 h-3.5 text-[#2563EB] dark:text-blue-400" />
                          <span className="hidden sm:inline">Draft</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAdjustTarget(c);
                            setAdjustMode('add');
                            setAdjustPointsInput('');
                            setAdjustNote('');
                            setAdjustError(null);
                          }}
                          title="Adjust loyalty points"
                          className="arctic-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg"
                        >
                          <Award className="w-3.5 h-3.5 text-amber-600" />
                          <span className="hidden sm:inline">Points</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setExpandedId(isOpen ? null : c.id)}
                          className="arctic-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg"
                        >
                          Details
                          {isOpen ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(c)}
                          aria-label={`Edit ${c.name}`}
                          className="p-2 text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white hover:bg-[#F1F5F9] dark:hover:bg-slate-700/80 rounded-lg transition-colors"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(c.id)}
                          aria-label={`Delete ${c.name}`}
                          className="p-2 text-[#64748B] dark:text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/20 rounded-lg transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {isOpen && (
                    <div className="mt-4 bg-[#F8FAFC] dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-slate-700/80 rounded-xl p-4 space-y-4 text-xs">
                      {/* Customer Activity Summary */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="rounded-lg bg-[#FFFFFF] dark:bg-[#111827] border border-[#E2E8F0] dark:border-slate-700/80 p-3">
                          <p className="text-[#64748B] dark:text-slate-400">Lifetime spending</p>
                          <p className="font-mono text-sm font-semibold text-[#0F172A] dark:text-slate-100 tabular-nums mt-0.5">
                            {formatPkr(ins?.recordedLifetimeSpendPkr ?? c.totalPurchasesPkr)}
                          </p>
                        </div>
                        <div className="rounded-lg bg-[#FFFFFF] dark:bg-[#111827] border border-[#E2E8F0] dark:border-slate-700/80 p-3">
                          <p className="text-[#64748B] dark:text-slate-400">Loyalty balance</p>
                          <p className="font-mono text-sm font-semibold text-[#2563EB] dark:text-blue-400 tabular-nums mt-0.5">
                            {ins?.pointsBalance ?? 0} pts
                            <span className="text-[11px] font-normal text-[#64748B] dark:text-slate-400 ml-1.5">
                              (+{ins?.pointsEarned ?? 0} / -{ins?.pointsRedeemed ?? 0})
                            </span>
                          </p>
                        </div>
                        <div className="rounded-lg bg-[#FFFFFF] dark:bg-[#111827] border border-[#E2E8F0] dark:border-slate-700/80 p-3">
                          <p className="text-[#64748B] dark:text-slate-400">Last activity</p>
                          <p className="font-mono text-sm font-semibold text-[#0F172A] dark:text-slate-100 mt-0.5">
                            {ins?.lastPurchaseDate || 'No purchases yet'}
                            {ins?.daysSinceLastPurchase !== null && ins?.daysSinceLastPurchase !== undefined
                              ? ` (${ins.daysSinceLastPurchase}d ago)`
                              : ''}
                          </p>
                        </div>
                      </div>

                      {/* Frequently Purchased Products */}
                      {ins && ins.topProducts.length > 0 && (
                        <div>
                          <p className="font-semibold text-[#0F172A] dark:text-slate-100 mb-1.5">
                            Frequently purchased products
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {ins.topProducts.map((prod) => (
                              <span
                                key={prod.name}
                                className="px-2.5 py-1 rounded-lg bg-[#FFFFFF] dark:bg-[#111827] border border-[#E2E8F0] dark:border-slate-700/80 text-[#1E293B] dark:text-slate-100"
                              >
                                {prod.name}{' '}
                                <span className="font-mono text-[#64748B] dark:text-slate-400 tabular-nums">
                                  ×{prod.quantity}
                                </span>
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Purchase History */}
                      <div>
                        <p className="font-semibold text-[#0F172A] dark:text-slate-100 mb-1.5">Purchase history</p>
                        {linkedSales.length === 0 && linkedInvoices.length === 0 ? (
                          <p className="text-[#64748B] dark:text-slate-400">No linked receipts or invoices yet.</p>
                        ) : (
                          <div className="space-y-1">
                            {linkedSales.map((s) => (
                              <div
                                key={s.id}
                                className="flex flex-wrap items-center justify-between gap-4 py-1 text-[#475569] dark:text-slate-300"
                              >
                                <span>
                                  <span className="font-mono font-medium text-[#2563EB] dark:text-blue-400">
                                    {s.receiptNumber}
                                  </span>{' '}
                                  · {PAYMENT_METHOD_LABELS[s.paymentMethod]} · {s.date}
                                  {s.loyaltyPointsEarned ? ` · +${s.loyaltyPointsEarned} pts` : ''}
                                  {s.loyaltyPointsRedeemed
                                    ? ` · -${s.loyaltyPointsRedeemed} pts`
                                    : ''}
                                </span>
                                <span className="font-mono font-semibold text-[#0F172A] dark:text-slate-100 tabular-nums">
                                  {formatPkr(s.totalPkr)}
                                </span>
                              </div>
                            ))}
                            {linkedInvoices.map((inv) => (
                              <div
                                key={inv.id}
                                className="flex flex-wrap items-center justify-between gap-4 py-1 text-[#475569] dark:text-slate-300"
                              >
                                <span>
                                  <span className="font-mono font-medium text-[#0F172A] dark:text-slate-100">
                                    {inv.invoiceNumber}
                                  </span>{' '}
                                  · Invoice ({inv.status}) · {inv.issueDate}
                                </span>
                                <span className="font-mono font-semibold text-[#0F172A] dark:text-slate-100 tabular-nums">
                                  {formatPkr(inv.totalPkr)}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Loyalty History */}
                      {linkedLoyalty.length > 0 && (
                        <div className="pt-2 border-t border-[#E2E8F0] dark:border-slate-700/80">
                          <p className="font-semibold text-[#0F172A] dark:text-slate-100 mb-1.5">
                            Loyalty points history
                          </p>
                          <div className="space-y-1">
                            {linkedLoyalty.slice(0, 8).map((lt) => (
                              <div
                                key={lt.id}
                                className="flex flex-wrap items-center justify-between gap-3 py-1 text-[#475569] dark:text-slate-300"
                              >
                                <span>
                                  <span className="font-mono text-[#64748B] dark:text-slate-400">{lt.date}</span> ·{' '}
                                  {lt.note} ({lt.referenceId})
                                </span>
                                <span
                                  className={`font-mono font-semibold tabular-nums ${
                                    lt.pointsDelta >= 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'
                                  }`}
                                >
                                  {lt.pointsDelta >= 0 ? `+${lt.pointsDelta}` : lt.pointsDelta} pts
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add / Edit Customer Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setModalOpen(false)}
        >
          <form
            onSubmit={handleSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md arctic-card bg-[#FFFFFF] dark:bg-[#111827] rounded-2xl p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#E2E8F0] dark:border-slate-700/80 pb-3">
              <h2 className="font-display text-lg font-semibold text-[#0F172A] dark:text-slate-100">
                {editing ? 'Edit Customer' : 'Add Customer'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close customer modal"
                className="p-2 text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white rounded-lg hover:bg-[#F1F5F9] dark:hover:bg-slate-700/80 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1.5">Full name *</label>
              <input
                type="text"
                required
                maxLength={LIMITS.customerNameMax}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Usman Tariq"
                className="arctic-input w-full px-3.5 py-2.5 text-sm rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1.5">
                Phone / WhatsApp (optional)
              </label>
              <input
                type="text"
                maxLength={LIMITS.phoneMax}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="e.g. 0300-1234567"
                className="arctic-input w-full px-3.5 py-2.5 text-sm font-mono rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1.5">
                Email (optional)
              </label>
              <input
                type="email"
                maxLength={LIMITS.emailMax}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                className="arctic-input w-full px-3.5 py-2.5 text-sm rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1.5">
                Notes (optional, avoid sensitive IDs)
              </label>
              <textarea
                rows={2}
                maxLength={LIMITS.notesMax}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Prefers evening delivery or wholesale pack"
                className="arctic-input w-full px-3.5 py-2.5 text-sm rounded-xl resize-none"
              />
            </div>

            {error && (
              <p className="text-sm text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 rounded-xl px-4 py-2.5">
                {error}
              </p>
            )}

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="arctic-btn-secondary px-4 py-2 text-sm font-medium rounded-xl"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="arctic-btn-primary px-5 py-2 text-sm font-semibold rounded-xl disabled:opacity-60"
              >
                {saving ? 'Saving...' : editing ? 'Save changes' : 'Add customer'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Loyalty Points Manual Adjustment Modal */}
      {adjustTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setAdjustTarget(null)}
        >
          <form
            onSubmit={handleAdjustPoints}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md arctic-card bg-[#FFFFFF] dark:bg-[#111827] rounded-2xl p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#E2E8F0] dark:border-slate-700/80 pb-3">
              <div>
                <h2 className="font-display text-base font-semibold text-[#0F172A] dark:text-slate-100">
                  Loyalty Points — {adjustTarget.name}
                </h2>
                <p className="text-xs text-[#64748B] dark:text-slate-400 font-mono tabular-nums mt-0.5">
                  Current balance: {Math.max(0, Math.floor(adjustTarget.loyaltyPoints ?? 0))} pts
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                className="p-2 text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white rounded-lg"
                aria-label="Close loyalty modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-1 p-1 bg-[#F1F5F9] dark:bg-slate-800/80 border border-[#E2E8F0] dark:border-slate-700/80 rounded-xl">
              <button
                type="button"
                onClick={() => setAdjustMode('add')}
                className={`flex-1 py-1.5 text-xs font-medium rounded-lg ${
                  adjustMode === 'add' ? 'bg-[#FFFFFF] dark:bg-[#111827] text-[#0F172A] dark:text-slate-100 shadow-sm' : 'text-[#64748B] dark:text-slate-400'
                }`}
              >
                Add points
              </button>
              <button
                type="button"
                onClick={() => setAdjustMode('redeem')}
                className={`flex-1 py-1.5 text-xs font-medium rounded-lg ${
                  adjustMode === 'redeem' ? 'bg-[#FFFFFF] dark:bg-[#111827] text-[#0F172A] dark:text-slate-100 shadow-sm' : 'text-[#64748B] dark:text-slate-400'
                }`}
              >
                Redeem points
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1">Points</label>
              <input
                type="number"
                required
                min={1}
                step={1}
                value={adjustPointsInput}
                onChange={(e) => setAdjustPointsInput(e.target.value)}
                placeholder="e.g. 25"
                className="arctic-input w-full px-3.5 py-2.5 text-sm font-mono rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1">Reason / note</label>
              <input
                type="text"
                maxLength={200}
                value={adjustNote}
                onChange={(e) => setAdjustNote(e.target.value)}
                placeholder={
                  adjustMode === 'add'
                    ? 'e.g. Bonus reward for repeat order'
                    : 'e.g. Redeemed on manual invoice'
                }
                className="arctic-input w-full px-3.5 py-2.5 text-sm rounded-xl"
              />
            </div>

            {adjustError && (
              <p className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 rounded-xl px-3.5 py-2">
                {adjustError}
              </p>
            )}

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                className="arctic-btn-secondary px-4 py-2 text-xs font-medium rounded-xl"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={adjusting}
                className="arctic-btn-primary px-5 py-2 text-xs font-semibold rounded-xl disabled:opacity-60"
              >
                {adjusting ? 'Saving...' : adjustMode === 'add' ? 'Add points' : 'Redeem points'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* AI WhatsApp Promotional Message Draft Modal */}
      {promoTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setPromoTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg arctic-card bg-[#FFFFFF] dark:bg-[#111827] rounded-2xl p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#E2E8F0] dark:border-slate-700/80 pb-3">
              <div>
                <h2 className="font-display text-base font-semibold text-[#0F172A] dark:text-slate-100">
                  WhatsApp Message Draft
                </h2>
                <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
                  For {promoTarget.name} — review and copy manually (never auto-sent).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPromoTarget(null)}
                className="p-2 text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white rounded-lg"
                aria-label="Close message draft modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {demoMode && (
              <p className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/35 rounded-xl px-3.5 py-2.5">
                AI message drafting is paused in Demo Mode. Sign in with your DukaanAI account to generate live personalized drafts.
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1">Language</label>
                <select
                  value={promoLang}
                  onChange={(e) => setPromoLang(e.target.value as LanguageCode)}
                  className="arctic-input w-full px-3 py-2 text-sm rounded-xl"
                >
                  {(Object.keys(LANGUAGE_LABELS) as LanguageCode[]).map((lang) => (
                    <option key={lang} value={lang}>
                      {LANGUAGE_LABELS[lang]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1">
                  Offer / reminder (optional)
                </label>
                <input
                  type="text"
                  maxLength={250}
                  value={promoOffer}
                  onChange={(e) => setPromoOffer(e.target.value)}
                  placeholder="e.g. Fresh stock arrived today"
                  className="arctic-input w-full px-3 py-2 text-sm rounded-xl"
                />
              </div>
            </div>

            <button
              type="button"
              disabled={demoMode || generatingPromo}
              onClick={() => void handleGeneratePromo()}
              className="arctic-btn-primary w-full inline-flex items-center justify-center gap-2 py-2.5 text-sm font-semibold rounded-xl disabled:opacity-50"
            >
              <Sparkles className="w-4 h-4" />
              {generatingPromo ? 'Drafting message...' : 'Generate AI draft'}
            </button>

            {promoError && (
              <p className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 rounded-xl px-3.5 py-2">
                {promoError}
              </p>
            )}

            {promoDraft && (
              <div className="space-y-2.5">
                <textarea
                  readOnly
                  rows={5}
                  value={promoDraft}
                  className="arctic-input w-full px-3.5 py-2.5 text-sm rounded-xl bg-[#F8FAFC] dark:bg-[#0F172A] resize-none"
                  dir={promoLang === 'ur' ? 'rtl' : 'ltr'}
                />
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyPromo()}
                    className="arctic-btn-secondary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl"
                  >
                    {copiedPromo ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        Copied for WhatsApp
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Copy message
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
