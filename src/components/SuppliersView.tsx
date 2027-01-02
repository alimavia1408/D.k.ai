import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Edit3,
  Plus,
  Search,
  Trash2,
  Truck,
  Wallet,
  X,
} from 'lucide-react';
import {
  exportRowsToCsv,
  formatPkr,
  generateDocId,
  LIMITS,
  PAYMENT_METHOD_LABELS,
  todayIsoDate,
  type PaymentMethod,
  type PosSaleRecord,
  type ProductRecord,
  type PurchaseItem,
  type PurchaseRecord,
  type SupplierPaymentRecord,
  type SupplierRecord,
} from '../types';
import {
  calculatePurchaseItemsTotal,
  computePurchaseReport,
  computeReorderAlerts,
  computeSupplierBalances,
  validatePurchasePayload,
} from '../utils/suppliers';

export interface SupplierFormPayload {
  name: string;
  businessName: string;
  phone: string;
  address: string;
  notes: string;
}

export interface CreatePurchasePayload {
  clientRequestId: string;
  supplierId: string;
  supplierName: string;
  referenceNumber: string;
  items: PurchaseItem[];
  totalPkr: number;
  status: 'draft' | 'confirmed';
  date: string;
  notes: string;
}

export interface RecordSupplierPaymentPayload {
  supplierId: string;
  supplierName: string;
  amountPkr: number;
  paymentMethod: PaymentMethod;
  date: string;
  referenceNumber: string;
  notes: string;
}

interface SuppliersViewProps {
  suppliers: SupplierRecord[];
  purchases: PurchaseRecord[];
  supplierPayments: SupplierPaymentRecord[];
  products: ProductRecord[];
  posSales: PosSaleRecord[];
  onCreateSupplier: (payload: SupplierFormPayload) => Promise<void>;
  onUpdateSupplier: (id: string, payload: SupplierFormPayload) => Promise<void>;
  onToggleArchiveSupplier: (supplier: SupplierRecord, archived: boolean) => Promise<void>;
  onCreatePurchase: (payload: CreatePurchasePayload) => Promise<PurchaseRecord>;
  onConfirmPurchase: (purchase: PurchaseRecord) => Promise<void>;
  onCancelPurchase: (purchase: PurchaseRecord) => Promise<void>;
  onDeleteDraftPurchase: (purchaseId: string) => Promise<void>;
  onRecordPayment: (payload: RecordSupplierPaymentPayload) => Promise<void>;
}

type TabMode = 'suppliers' | 'purchases' | 'payments' | 'reports';

export function SuppliersView({
  suppliers,
  purchases,
  supplierPayments,
  products,
  posSales,
  onCreateSupplier,
  onUpdateSupplier,
  onToggleArchiveSupplier,
  onCreatePurchase,
  onConfirmPurchase,
  onCancelPurchase,
  onDeleteDraftPurchase,
  onRecordPayment,
}: SuppliersViewProps) {
  const [tab, setTab] = useState<TabMode>('suppliers');
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // Suppliers filter state
  const [supplierSearch, setSupplierSearch] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [expandedSupplierId, setExpandedSupplierId] = useState<string | null>(null);

  // Supplier modal state
  const [supplierModalOpen, setSupplierModalOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<SupplierRecord | null>(null);
  const [supName, setSupName] = useState('');
  const [supBusiness, setSupBusiness] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supAddress, setSupAddress] = useState('');
  const [supNotes, setSupNotes] = useState('');
  const [savingSupplier, setSavingSupplier] = useState(false);
  const [supplierFormError, setSupplierFormError] = useState<string | null>(null);

  // Purchase modal state
  const [purchaseModalOpen, setPurchaseModalOpen] = useState(false);
  const [poSupplierId, setPoSupplierId] = useState('');
  const [poRef, setPoRef] = useState('');
  const [poDate, setPoDate] = useState(todayIsoDate());
  const [poNotes, setPoNotes] = useState('');
  const [poStatus, setPoStatus] = useState<'draft' | 'confirmed'>('confirmed');
  const [poItems, setPoItems] = useState<
    { productId: string; quantity: string; unitCost: string }[]
  >([]);
  const [savingPurchase, setSavingPurchase] = useState(false);
  const [purchaseFormError, setPurchaseFormError] = useState<string | null>(null);
  const purchaseSubmitLockRef = useRef(false);
  const pendingPurchaseReqIdRef = useRef<string | null>(null);
  const [busyPurchaseId, setBusyPurchaseId] = useState<string | null>(null);

  // Payment modal state
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [paySupplierId, setPaySupplierId] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('cash');
  const [payDate, setPayDate] = useState(todayIsoDate());
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [savingPayment, setSavingPayment] = useState(false);
  const [paymentFormError, setPaymentFormError] = useState<string | null>(null);

  // Reports filter state
  const [reportFrom, setReportFrom] = useState('');
  const [reportTo, setReportTo] = useState('');

  const balances = useMemo(
    () =>
      computeSupplierBalances({
        suppliers,
        purchases,
        payments: supplierPayments,
      }),
    [suppliers, purchases, supplierPayments]
  );

  const report = useMemo(
    () => computePurchaseReport(purchases, reportFrom, reportTo),
    [purchases, reportFrom, reportTo]
  );

  const reorderAlerts = useMemo(
    () => computeReorderAlerts(products, posSales),
    [products, posSales]
  );

  const activeSuppliers = useMemo(
    () => suppliers.filter((s) => !s.archived),
    [suppliers]
  );

  const filteredSuppliers = useMemo(() => {
    const q = supplierSearch.trim().toLowerCase();
    return suppliers.filter((s) => {
      if (!showArchived && s.archived) return false;
      if (showArchived && !s.archived) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.businessName.toLowerCase().includes(q) ||
        s.phone.toLowerCase().includes(q) ||
        (s.address ?? '').toLowerCase().includes(q)
      );
    });
  }, [suppliers, supplierSearch, showArchived]);

  const showToast = (msg: string) => {
    setActionError(null);
    setActionSuccess(msg);
    setTimeout(() => setActionSuccess(null), 3500);
  };

  // --- Supplier Modal Handlers ---
  const openCreateSupplier = () => {
    setEditingSupplier(null);
    setSupName('');
    setSupBusiness('');
    setSupPhone('');
    setSupAddress('');
    setSupNotes('');
    setSupplierFormError(null);
    setSupplierModalOpen(true);
  };

  const openEditSupplier = (s: SupplierRecord) => {
    setEditingSupplier(s);
    setSupName(s.name);
    setSupBusiness(s.businessName);
    setSupPhone(s.phone);
    setSupAddress(s.address ?? '');
    setSupNotes(s.notes);
    setSupplierFormError(null);
    setSupplierModalOpen(true);
  };

  const handleSaveSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    setSupplierFormError(null);
    if (!supName.trim()) {
      setSupplierFormError('Please enter the supplier contact name.');
      return;
    }
    setSavingSupplier(true);
    try {
      const payload: SupplierFormPayload = {
        name: supName.trim().slice(0, LIMITS.supplierNameMax),
        businessName: supBusiness.trim().slice(0, LIMITS.businessNameMax),
        phone: supPhone.trim().slice(0, LIMITS.phoneMax),
        address: supAddress.trim().slice(0, LIMITS.addressMax),
        notes: supNotes.trim().slice(0, LIMITS.notesMax),
      };
      if (editingSupplier) {
        await onUpdateSupplier(editingSupplier.id, payload);
        showToast('Supplier profile updated.');
      } else {
        await onCreateSupplier(payload);
        showToast('Supplier added.');
      }
      setSupplierModalOpen(false);
    } catch (err) {
      setSupplierFormError(err instanceof Error ? err.message : 'Could not save supplier.');
    } finally {
      setSavingSupplier(false);
    }
  };

  const handleArchiveToggle = async (s: SupplierRecord) => {
    setActionError(null);
    try {
      await onToggleArchiveSupplier(s, !s.archived);
      showToast(s.archived ? 'Supplier restored.' : 'Supplier archived.');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not update supplier status.');
    }
  };

  // --- Purchase Modal Handlers ---
  const openCreatePurchase = (prefill?: { productId: string; qty: number; unitCost: number }) => {
    setPurchaseFormError(null);
    pendingPurchaseReqIdRef.current = generateDocId('po');
    setPoSupplierId(activeSuppliers[0]?.id ?? '');
    setPoRef(`PO-${todayIsoDate().replace(/-/g, '')}-${Math.floor(100 + Math.random() * 900)}`);
    setPoDate(todayIsoDate());
    setPoNotes('');
    setPoStatus(prefill ? 'draft' : 'confirmed');
    if (prefill) {
      setPoItems([
        {
          productId: prefill.productId,
          quantity: String(prefill.qty),
          unitCost: String(prefill.unitCost),
        },
      ]);
    } else if (products.length > 0) {
      setPoItems([
        {
          productId: products[0].id,
          quantity: '1',
          unitCost: String(products[0].purchasePricePkr || 0),
        },
      ]);
    } else {
      setPoItems([]);
    }
    setPurchaseModalOpen(true);
  };

  const addPoLine = () => {
    if (poItems.length >= LIMITS.maxItemsPerPurchase || products.length === 0) return;
    const firstProd = products[0];
    setPoItems((prev) => [
      ...prev,
      {
        productId: firstProd.id,
        quantity: '1',
        unitCost: String(firstProd.purchasePricePkr || 0),
      },
    ]);
  };

  const resolvedPoItems: PurchaseItem[] = useMemo(() => {
    const productById = new Map(products.map((p) => [p.id, p]));
    return poItems.map((line) => {
      const prod = productById.get(line.productId);
      const qty = Number(line.quantity);
      const cost = Number(line.unitCost);
      const safeQty = Number.isFinite(qty) && qty > 0 ? qty : 0;
      const safeCost = Number.isFinite(cost) && cost >= 0 ? cost : 0;
      return {
        productId: line.productId,
        productName: prod?.name ?? '',
        sku: prod?.sku ?? '',
        quantity: safeQty,
        unitCostPkr: safeCost,
        totalPkr: Math.round(safeQty * safeCost * 100) / 100,
      };
    });
  }, [poItems, products]);

  const computedPoTotal = useMemo(
    () => calculatePurchaseItemsTotal(resolvedPoItems),
    [resolvedPoItems]
  );

  const handleSavePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (purchaseSubmitLockRef.current || savingPurchase) return;
    setPurchaseFormError(null);

    const validation = validatePurchasePayload({
      supplierId: poSupplierId,
      items: resolvedPoItems,
      date: poDate,
      referenceNumber: poRef,
    });
    if (!validation.valid) {
      setPurchaseFormError(validation.error || 'Please check purchase details.');
      return;
    }
    const supplier = suppliers.find((s) => s.id === poSupplierId);
    if (!supplier) {
      setPurchaseFormError('Selected supplier was not found.');
      return;
    }

    purchaseSubmitLockRef.current = true;
    setSavingPurchase(true);
    if (!pendingPurchaseReqIdRef.current) {
      pendingPurchaseReqIdRef.current = generateDocId('po');
    }
    try {
      const saved = await onCreatePurchase({
        clientRequestId: pendingPurchaseReqIdRef.current,
        supplierId: supplier.id,
        supplierName: (supplier.businessName || supplier.name).slice(0, LIMITS.supplierNameMax),
        referenceNumber: poRef.trim().slice(0, LIMITS.referenceNumberMax),
        items: resolvedPoItems,
        totalPkr: validation.totalPkr,
        status: poStatus,
        date: poDate,
        notes: poNotes.trim().slice(0, LIMITS.notesMax),
      });
      pendingPurchaseReqIdRef.current = null;
      setPurchaseModalOpen(false);
      setTab('purchases');
      showToast(
        saved.status === 'confirmed'
          ? `Purchase ${saved.referenceNumber} confirmed — stock & costs updated.`
          : `Draft purchase ${saved.referenceNumber} saved. Stock unchanged until confirmed.`
      );
    } catch (err) {
      setPurchaseFormError(err instanceof Error ? err.message : 'Could not save purchase.');
    } finally {
      setSavingPurchase(false);
      purchaseSubmitLockRef.current = false;
    }
  };

  const handleConfirmPo = async (po: PurchaseRecord) => {
    if (busyPurchaseId) return;
    setBusyPurchaseId(po.id);
    setActionError(null);
    try {
      await onConfirmPurchase(po);
      showToast(`Purchase ${po.referenceNumber} confirmed — stock updated.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not confirm purchase.');
    } finally {
      setBusyPurchaseId(null);
    }
  };

  const handleCancelPo = async (po: PurchaseRecord) => {
    if (busyPurchaseId) return;
    setBusyPurchaseId(po.id);
    setActionError(null);
    try {
      await onCancelPurchase(po);
      showToast(`Purchase ${po.referenceNumber} cancelled.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not cancel purchase.');
    } finally {
      setBusyPurchaseId(null);
    }
  };

  const handleDeleteDraftPo = async (po: PurchaseRecord) => {
    if (busyPurchaseId) return;
    setBusyPurchaseId(po.id);
    setActionError(null);
    try {
      await onDeleteDraftPurchase(po.id);
      showToast('Draft purchase deleted.');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not delete draft purchase.');
    } finally {
      setBusyPurchaseId(null);
    }
  };

  // --- Payment Modal Handlers ---
  const openRecordPayment = (preselectSupplierId?: string) => {
    setPaymentFormError(null);
    setPaySupplierId(preselectSupplierId || suppliers[0]?.id || '');
    setPayAmount('');
    setPayMethod('cash');
    setPayDate(todayIsoDate());
    setPayRef(`PAY-${todayIsoDate().replace(/-/g, '')}-${Math.floor(100 + Math.random() * 900)}`);
    setPayNotes('');
    setPaymentModalOpen(true);
  };

  const handleSavePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setPaymentFormError(null);
    const amount = Number(payAmount);
    const supplier = suppliers.find((s) => s.id === paySupplierId);
    if (!supplier) {
      setPaymentFormError('Please select a supplier.');
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0 || amount > LIMITS.maxAmountPkr) {
      setPaymentFormError('Enter a valid payment amount greater than 0.');
      return;
    }
    setSavingPayment(true);
    try {
      await onRecordPayment({
        supplierId: supplier.id,
        supplierName: (supplier.businessName || supplier.name).slice(0, LIMITS.supplierNameMax),
        amountPkr: Math.round(amount * 100) / 100,
        paymentMethod: payMethod,
        date: payDate,
        referenceNumber: payRef.trim().slice(0, LIMITS.referenceNumberMax),
        notes: payNotes.trim().slice(0, LIMITS.notesMax),
      });
      setPaymentModalOpen(false);
      showToast(`Recorded ${formatPkr(amount)} payment to ${supplier.businessName || supplier.name}.`);
    } catch (err) {
      setPaymentFormError(err instanceof Error ? err.message : 'Could not record payment.');
    } finally {
      setSavingPayment(false);
    }
  };

  const handleExportReport = () => {
    const filteredPurchases = purchases.filter((p) => {
      if (reportFrom && p.date < reportFrom) return false;
      if (reportTo && p.date > reportTo) return false;
      return true;
    });
    exportRowsToCsv(
      `dukaanai-purchase-report-${todayIsoDate()}.csv`,
      ['Reference', 'Date', 'Supplier', 'Status', 'Items', 'Total (PKR)', 'Notes'],
      filteredPurchases.map((p) => [
        p.referenceNumber,
        p.date,
        p.supplierName,
        p.status,
        String(p.items.reduce((s, i) => s + i.quantity, 0)),
        String(p.totalPkr),
        p.notes,
      ])
    );
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold text-[#2563EB] dark:text-blue-400 tracking-wide">Supply chain</p>
          <h1 className="font-display text-xl sm:text-2xl font-bold tracking-[-0.02em] text-[#0F172A] dark:text-slate-100">
            Suppliers &amp; Purchases
          </h1>
          <p className="text-xs sm:text-sm text-[#64748B] dark:text-slate-400 mt-0.5">
            Manage vendors, record stock purchases, track manual supplier payments, and review reorder estimates.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => openRecordPayment()}
            disabled={suppliers.length === 0}
            className="arctic-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-xl disabled:opacity-45 whitespace-nowrap"
          >
            <Wallet className="w-4 h-4 text-[#64748B] dark:text-slate-400" />
            Record payment
          </button>
          <button
            type="button"
            onClick={() => openCreatePurchase()}
            disabled={activeSuppliers.length === 0 || products.length === 0}
            className="arctic-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-xl disabled:opacity-45 whitespace-nowrap"
          >
            <Truck className="w-4 h-4 text-[#2563EB] dark:text-blue-400" />
            New purchase
          </button>
          <button
            type="button"
            onClick={openCreateSupplier}
            className="arctic-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Add supplier
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="arctic-card rounded-2xl p-5">
          <p className="text-xs font-medium text-[#475569] dark:text-slate-300">Confirmed purchases</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#0F172A] dark:text-slate-100 tabular-nums">
            {formatPkr(balances.totalConfirmedPurchasesPkr)}
          </p>
          <p className="text-xs text-[#64748B] dark:text-slate-400 mt-1 tabular-nums">
            {purchases.filter((p) => p.status === 'confirmed').length} confirmed order(s)
          </p>
        </div>
        <div className="arctic-card rounded-2xl p-5">
          <p className="text-xs font-medium text-[#475569] dark:text-slate-300">Total paid</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
            {formatPkr(balances.totalPaidPkr)}
          </p>
          <p className="text-xs text-[#64748B] dark:text-slate-400 mt-1 tabular-nums">
            {supplierPayments.length} recorded payment(s)
          </p>
        </div>
        <div className="arctic-card rounded-2xl p-5">
          <p className="text-xs font-medium text-[#475569] dark:text-slate-300">Outstanding balance</p>
          <p
            className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
              balances.totalOutstandingPkr > 0 ? 'text-amber-700 dark:text-amber-300' : 'text-[#0F172A] dark:text-slate-100'
            }`}
          >
            {formatPkr(balances.totalOutstandingPkr)}
          </p>
          <p className="text-xs text-[#64748B] dark:text-slate-400 mt-1">Unpaid confirmed purchases</p>
        </div>
        <button
          type="button"
          onClick={() => setTab('reports')}
          className="text-left arctic-card-interactive rounded-2xl p-5 hover:border-amber-300"
        >
          <p className="text-xs font-medium text-[#475569] dark:text-slate-300">Low-stock alerts</p>
          <p
            className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
              reorderAlerts.length > 0 ? 'text-amber-700 dark:text-amber-300' : 'text-[#0F172A] dark:text-slate-100'
            }`}
          >
            {reorderAlerts.length}
          </p>
          <p className="text-xs text-[#64748B] dark:text-slate-400 mt-1">
            {reorderAlerts.length > 0 ? 'Review estimated reorders' : 'All stock above threshold'}
          </p>
        </button>
      </div>

      {/* Feedback */}
      {actionSuccess && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-xl text-sm bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/35 text-emerald-800 dark:text-emerald-300">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{actionSuccess}</span>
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

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F1F5F9] dark:bg-slate-800/80 border border-[#E2E8F0] dark:border-slate-700/80 rounded-xl w-fit">
        {(
          [
            { id: 'suppliers', label: `Suppliers (${activeSuppliers.length})` },
            { id: 'purchases', label: `Purchases (${purchases.length})` },
            { id: 'payments', label: `Payments (${supplierPayments.length})` },
            { id: 'reports', label: `Reports & Alerts` },
          ] as { id: TabMode; label: string }[]
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-all whitespace-nowrap ${
              tab === item.id
                ? 'bg-[#FFFFFF] dark:bg-[#111827] text-[#0F172A] dark:text-slate-100 shadow-sm'
                : 'text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* TAB 1: SUPPLIERS */}
      {tab === 'suppliers' && (
        <div className="space-y-4">
          <div className="arctic-card rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#64748B] dark:text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={supplierSearch}
                onChange={(e) => setSupplierSearch(e.target.value)}
                placeholder="Search supplier name, business, phone, or address..."
                className="arctic-input w-full pl-10 pr-4 py-2 text-sm rounded-xl"
              />
            </div>
            <div className="flex items-center gap-1 p-1 bg-[#F1F5F9] dark:bg-slate-800/80 border border-[#E2E8F0] dark:border-slate-700/80 rounded-xl self-start sm:self-auto">
              <button
                type="button"
                onClick={() => setShowArchived(false)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg ${
                  !showArchived ? 'bg-[#FFFFFF] dark:bg-[#111827] text-[#0F172A] dark:text-slate-100 shadow-sm' : 'text-[#64748B] dark:text-slate-400'
                }`}
              >
                Active
              </button>
              <button
                type="button"
                onClick={() => setShowArchived(true)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg ${
                  showArchived ? 'bg-[#FFFFFF] dark:bg-[#111827] text-[#0F172A] dark:text-slate-100 shadow-sm' : 'text-[#64748B] dark:text-slate-400'
                }`}
              >
                Archived
              </button>
            </div>
          </div>

          <div className="arctic-card rounded-2xl overflow-hidden">
            {filteredSuppliers.length === 0 ? (
              <div className="py-16 px-6 text-center">
                <p className="text-base font-medium text-[#0F172A] dark:text-slate-100">
                  {suppliers.length === 0
                    ? 'No suppliers added yet'
                    : showArchived
                      ? 'No archived suppliers'
                      : 'No matching suppliers'}
                </p>
                <p className="text-sm text-[#64748B] dark:text-slate-400 mt-1.5 max-w-sm mx-auto">
                  Add wholesalers and distributors to record stock purchases and track unpaid PKR balances.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#E2E8F0] dark:divide-slate-800">
                {filteredSuppliers.map((s) => {
                  const bal = balances.bySupplierId.get(s.id);
                  const linkedPos = purchases.filter((p) => p.supplierId === s.id);
                  const linkedPays = supplierPayments.filter((pay) => pay.supplierId === s.id);
                  const isOpen = expandedSupplierId === s.id;
                  const outstanding = bal?.outstandingBalancePkr ?? 0;

                  return (
                    <div key={s.id} className="p-5 hover:bg-[#F8FAFC] dark:hover:bg-slate-800 transition-colors">
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-display text-base font-semibold text-[#0F172A] dark:text-slate-100">
                              {s.businessName || s.name}
                            </p>
                            {s.archived && (
                              <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700/80">
                                Archived
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                            {s.name} · {s.phone || 'No phone saved'}
                          </p>
                          {s.address && (
                            <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">{s.address}</p>
                          )}
                          {s.notes && <p className="text-xs text-[#475569] dark:text-slate-300 mt-1">{s.notes}</p>}
                        </div>

                        <div className="flex flex-wrap items-center gap-4">
                          <div className="flex items-center gap-4 text-right text-xs">
                            <div>
                              <p className="text-[#64748B] dark:text-slate-400">Purchased</p>
                              <p className="font-mono font-semibold text-[#0F172A] dark:text-slate-100 tabular-nums">
                                {formatPkr(bal?.totalPurchasedPkr ?? 0)}
                              </p>
                            </div>
                            <div>
                              <p className="text-[#64748B] dark:text-slate-400">Paid</p>
                              <p className="font-mono font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
                                {formatPkr(bal?.totalPaidPkr ?? 0)}
                              </p>
                            </div>
                            <div>
                              <p className="text-[#64748B] dark:text-slate-400">Balance</p>
                              <p
                                className={`font-mono font-semibold tabular-nums ${
                                  outstanding > 0 ? 'text-amber-700 dark:text-amber-300' : 'text-emerald-700 dark:text-emerald-300'
                                }`}
                              >
                                {formatPkr(outstanding)}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openRecordPayment(s.id)}
                              className="arctic-btn-secondary px-2.5 py-1.5 text-xs font-medium rounded-lg"
                            >
                              Pay
                            </button>
                            <button
                              type="button"
                              onClick={() => setExpandedSupplierId(isOpen ? null : s.id)}
                              className="arctic-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg"
                            >
                              History
                              {isOpen ? (
                                <ChevronUp className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditSupplier(s)}
                              aria-label={`Edit ${s.name}`}
                              className="p-2 text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white hover:bg-[#F1F5F9] dark:hover:bg-slate-700/80 rounded-lg"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleArchiveToggle(s)}
                              aria-label={s.archived ? `Restore ${s.name}` : `Archive ${s.name}`}
                              className="p-2 text-[#64748B] dark:text-slate-400 hover:text-amber-700 hover:bg-amber-50 dark:hover:bg-amber-500/20 rounded-lg"
                            >
                              {s.archived ? (
                                <ArchiveRestore className="w-4 h-4" />
                              ) : (
                                <Archive className="w-4 h-4" />
                              )}
                            </button>
                          </div>
                        </div>
                      </div>

                      {isOpen && (
                        <div className="mt-4 bg-[#F8FAFC] dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-slate-700/80 rounded-xl p-4 space-y-3 text-xs">
                          {linkedPos.length === 0 && linkedPays.length === 0 ? (
                            <p className="text-[#64748B] dark:text-slate-400">
                              No purchase orders or payments recorded for this supplier yet.
                            </p>
                          ) : (
                            <>
                              {linkedPos.length > 0 && (
                                <div className="space-y-1.5">
                                  <p className="font-semibold text-[#0F172A] dark:text-slate-100">Purchase history</p>
                                  {linkedPos.map((po) => (
                                    <div
                                      key={po.id}
                                      className="flex flex-wrap items-center justify-between gap-3 py-1 text-[#475569] dark:text-slate-300"
                                    >
                                      <span>
                                        <span className="font-mono font-medium text-[#2563EB] dark:text-blue-400">
                                          {po.referenceNumber}
                                        </span>{' '}
                                        · {po.date} · {po.items.length} item(s) ·{' '}
                                        <span className="capitalize">{po.status}</span>
                                      </span>
                                      <span className="font-mono font-semibold text-[#0F172A] dark:text-slate-100 tabular-nums">
                                        {formatPkr(po.totalPkr)}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              )}
                              {linkedPays.length > 0 && (
                                <div className="space-y-1.5 pt-2 border-t border-[#E2E8F0] dark:border-slate-700/80">
                                  <p className="font-semibold text-[#0F172A] dark:text-slate-100">Recorded payments</p>
                                  {linkedPays.map((pay) => (
                                    <div
                                      key={pay.id}
                                      className="flex flex-wrap items-center justify-between gap-3 py-1 text-[#475569] dark:text-slate-300"
                                    >
                                      <span>
                                        <span className="font-mono font-medium text-emerald-700 dark:text-emerald-300">
                                          {pay.referenceNumber || 'Payment'}
                                        </span>{' '}
                                        · {pay.date} · {PAYMENT_METHOD_LABELS[pay.paymentMethod]}
                                      </span>
                                      <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
                                        -{formatPkr(pay.amountPkr)}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: PURCHASES */}
      {tab === 'purchases' && (
        <div className="arctic-card rounded-2xl overflow-hidden">
          {purchases.length === 0 ? (
            <div className="py-16 px-6 text-center">
              <p className="text-base font-medium text-[#0F172A] dark:text-slate-100">No purchases recorded yet</p>
              <p className="text-sm text-[#64748B] dark:text-slate-400 mt-1.5 max-w-sm mx-auto">
                Create a purchase order to receive stock from a supplier. Inventory only updates after confirmation.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#E2E8F0] dark:divide-slate-800">
              {purchases.map((po) => (
                <div key={po.id} className="p-5 hover:bg-[#F8FAFC] dark:hover:bg-slate-800 transition-colors space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-bold text-[#2563EB] dark:text-blue-400">
                          {po.referenceNumber}
                        </span>
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border capitalize ${
                            po.status === 'confirmed'
                              ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/35'
                              : po.status === 'cancelled'
                                ? 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700/80'
                                : 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/35'
                          }`}
                        >
                          {po.status}
                        </span>
                      </div>
                      <p className="text-sm font-medium text-[#0F172A] dark:text-slate-100 mt-1">{po.supplierName}</p>
                      <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                        {po.date} · {po.items.reduce((s, i) => s + i.quantity, 0)} unit(s)
                      </p>
                      {po.notes && <p className="text-xs text-[#475569] dark:text-slate-300 mt-1">{po.notes}</p>}
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <p className="font-mono text-base font-bold text-[#0F172A] dark:text-slate-100 tabular-nums">
                        {formatPkr(po.totalPkr)}
                      </p>
                      {po.status === 'draft' && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busyPurchaseId === po.id}
                            onClick={() => void handleConfirmPo(po)}
                            className="arctic-btn-primary px-3 py-1.5 text-xs font-semibold rounded-lg disabled:opacity-50"
                          >
                            {busyPurchaseId === po.id ? 'Updating...' : 'Confirm & add stock'}
                          </button>
                          <button
                            type="button"
                            disabled={busyPurchaseId === po.id}
                            onClick={() => void handleCancelPo(po)}
                            className="arctic-btn-secondary px-2.5 py-1.5 text-xs font-medium rounded-lg"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={busyPurchaseId === po.id}
                            onClick={() => void handleDeleteDraftPo(po)}
                            aria-label={`Delete draft ${po.referenceNumber}`}
                            className="p-1.5 text-[#64748B] dark:text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/20 rounded-lg"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="bg-[#F8FAFC] dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-slate-700/80 rounded-xl px-4 py-2.5 text-xs space-y-1">
                    {po.items.map((it, idx) => (
                      <div key={`${po.id}-${idx}`} className="flex justify-between gap-3 text-[#475569] dark:text-slate-300">
                        <span className="truncate">
                          {it.productName} <span className="font-mono text-[#94A3B8]">({it.sku})</span> ·{' '}
                          {it.quantity} × {formatPkr(it.unitCostPkr)}
                        </span>
                        <span className="font-mono font-medium text-[#0F172A] dark:text-slate-100 tabular-nums shrink-0">
                          {formatPkr(it.totalPkr)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: SUPPLIER PAYMENTS */}
      {tab === 'payments' && (
        <div className="space-y-4">
          <div className="px-4 py-3 rounded-xl text-xs bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/35 text-amber-900 dark:text-amber-200">
            Payments recorded here are manual bookkeeping entries only. DukaanAI does not process bank transfers, EasyPaisa, or JazzCash payments.
          </div>
          <div className="arctic-card rounded-2xl overflow-hidden">
            {supplierPayments.length === 0 ? (
              <div className="py-16 px-6 text-center">
                <p className="text-base font-medium text-[#0F172A] dark:text-slate-100">No supplier payments recorded</p>
                <p className="text-sm text-[#64748B] dark:text-slate-400 mt-1.5 max-w-sm mx-auto">
                  Log cash, bank, EasyPaisa, or JazzCash payments made to vendors to keep balances accurate.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[600px] text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] dark:border-slate-700/80 bg-[#F8FAFC] dark:bg-[#0F172A] text-xs font-semibold text-[#475569] dark:text-slate-300">
                      <th className="py-3 px-5">Date</th>
                      <th className="py-3 px-4">Reference</th>
                      <th className="py-3 px-4">Supplier</th>
                      <th className="py-3 px-4">Method</th>
                      <th className="py-3 px-5 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-800 text-sm">
                    {supplierPayments.map((pay) => (
                      <tr key={pay.id} className="hover:bg-[#F8FAFC] dark:hover:bg-slate-800">
                        <td className="py-3 px-5 font-mono text-xs text-[#64748B] dark:text-slate-400 tabular-nums">
                          {pay.date}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-[#0F172A] dark:text-slate-100">
                          {pay.referenceNumber || '—'}
                        </td>
                        <td className="py-3 px-4 text-[#0F172A] dark:text-slate-100 font-medium">
                          {pay.supplierName}
                          {pay.notes && (
                            <p className="text-xs font-normal text-[#64748B] dark:text-slate-400 mt-0.5">{pay.notes}</p>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs text-[#475569] dark:text-slate-300">
                          {PAYMENT_METHOD_LABELS[pay.paymentMethod]}
                        </td>
                        <td className="py-3 px-5 text-right font-mono font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
                          {formatPkr(pay.amountPkr)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: REPORTS & SMART REORDER ALERTS */}
      {tab === 'reports' && (
        <div className="space-y-5">
          <div className="arctic-card rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-[#64748B] dark:text-slate-400 w-full sm:w-auto">
              <input
                type="date"
                value={reportFrom}
                onChange={(e) => setReportFrom(e.target.value)}
                aria-label="Purchase report start date"
                className="arctic-input flex-1 sm:flex-none px-3 py-2 font-mono rounded-xl"
              />
              <span>to</span>
              <input
                type="date"
                value={reportTo}
                onChange={(e) => setReportTo(e.target.value)}
                aria-label="Purchase report end date"
                className="arctic-input flex-1 sm:flex-none px-3 py-2 font-mono rounded-xl"
              />
            </div>
            <button
              type="button"
              onClick={handleExportReport}
              disabled={purchases.length === 0}
              className="arctic-btn-secondary inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium rounded-xl disabled:opacity-45 self-start sm:self-auto"
            >
              <Download className="w-4 h-4" />
              Export CSV
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="arctic-card rounded-2xl p-5">
              <p className="text-xs font-medium text-[#475569] dark:text-slate-300">Confirmed spending</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-[#2563EB] dark:text-blue-400 tabular-nums">
                {formatPkr(report.totalConfirmedPkr)}
              </p>
              <p className="text-xs text-[#64748B] dark:text-slate-400 mt-1 tabular-nums">
                {report.confirmedCount} confirmed · {report.draftCount} draft · {report.cancelledCount} cancelled
              </p>
            </div>
            <div className="arctic-card rounded-2xl p-5">
              <p className="text-xs font-medium text-[#475569] dark:text-slate-300">Total paid (all time)</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
                {formatPkr(balances.totalPaidPkr)}
              </p>
            </div>
            <div className="arctic-card rounded-2xl p-5">
              <p className="text-xs font-medium text-[#475569] dark:text-slate-300">Unpaid balance</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-amber-700 dark:text-amber-300 tabular-nums">
                {formatPkr(balances.totalOutstandingPkr)}
              </p>
            </div>
          </div>

          {/* Supplier-wise spending */}
          <div className="arctic-card rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E2E8F0] dark:border-slate-700/80">
              <h2 className="font-display text-base font-semibold text-[#0F172A] dark:text-slate-100">
                Supplier-wise spending (confirmed purchases)
              </h2>
            </div>
            {report.supplierSpend.length === 0 ? (
              <p className="py-10 text-center text-sm text-[#64748B] dark:text-slate-400">
                No confirmed purchases in this date range.
              </p>
            ) : (
              <div className="divide-y divide-[#E2E8F0] dark:divide-slate-800">
                {report.supplierSpend.map((row) => {
                  const pct =
                    report.totalConfirmedPkr > 0
                      ? Math.round((row.totalPkr / report.totalConfirmedPkr) * 100)
                      : 0;
                  return (
                    <div key={row.supplierId} className="px-5 py-3.5 space-y-1.5">
                      <div className="flex items-center justify-between gap-3 text-sm">
                        <span className="font-medium text-[#0F172A] dark:text-slate-100 truncate">
                          {row.supplierName}{' '}
                          <span className="text-xs font-normal text-[#64748B] dark:text-slate-400">
                            ({row.count} order{row.count === 1 ? '' : 's'})
                          </span>
                        </span>
                        <span className="font-mono font-semibold text-[#2563EB] dark:text-blue-400 tabular-nums shrink-0">
                          {formatPkr(row.totalPkr)} ({pct}%)
                        </span>
                      </div>
                      <div className="h-1.5 w-full bg-[#F1F5F9] dark:bg-slate-800/80 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#2563EB] rounded-full"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Smart Low-Stock Reorder Suggestions */}
          <div className="arctic-card rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E2E8F0] dark:border-slate-700/80 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                <h2 className="font-display text-base font-semibold text-[#0F172A] dark:text-slate-100">
                  Low-stock reorder suggestions
                </h2>
              </div>
              <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/35 text-amber-800 dark:text-amber-300">
                Estimates based on recorded stock &amp; POS sales
              </span>
            </div>
            {reorderAlerts.length === 0 ? (
              <p className="py-10 text-center text-sm text-[#64748B] dark:text-slate-400">
                No products are currently at or below their low-stock threshold.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] dark:border-slate-700/80 bg-[#F8FAFC] dark:bg-[#0F172A] text-xs font-semibold text-[#475569] dark:text-slate-300">
                      <th className="py-3 px-5">Product</th>
                      <th className="py-3 px-4 text-right">Stock</th>
                      <th className="py-3 px-4 text-right">Sold (POS)</th>
                      <th className="py-3 px-4 text-right">Est. Reorder Qty</th>
                      <th className="py-3 px-4 text-right">Est. Cost</th>
                      <th className="py-3 px-5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-800 text-sm">
                    {reorderAlerts.map((item) => {
                      const prod = products.find((p) => p.id === item.productId);
                      return (
                        <tr key={item.productId} className="hover:bg-[#F8FAFC] dark:hover:bg-slate-800">
                          <td className="py-3 px-5">
                            <p className="font-medium text-[#0F172A] dark:text-slate-100">{item.name}</p>
                            <p className="text-[11px] font-mono text-[#64748B] dark:text-slate-400">
                              {item.sku} · Alert ≤ {item.lowStockThreshold}
                            </p>
                          </td>
                          <td
                            className={`py-3 px-4 text-right font-mono font-semibold tabular-nums ${
                              item.currentStock <= 0 ? 'text-rose-700 dark:text-rose-300' : 'text-amber-700 dark:text-amber-300'
                            }`}
                          >
                            {item.currentStock}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-[#64748B] dark:text-slate-400 tabular-nums">
                            {item.unitsSoldRecently}
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-semibold text-[#2563EB] dark:text-blue-400 tabular-nums">
                            ~{item.estimatedReorderQty}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-[#475569] dark:text-slate-300 tabular-nums">
                            {item.estimatedOrderCostPkr !== null
                              ? formatPkr(item.estimatedOrderCostPkr)
                              : 'Cost missing'}
                          </td>
                          <td className="py-3 px-5 text-right">
                            <button
                              type="button"
                              disabled={activeSuppliers.length === 0 || !prod}
                              onClick={() =>
                                prod &&
                                openCreatePurchase({
                                  productId: prod.id,
                                  qty: item.estimatedReorderQty,
                                  unitCost: prod.purchasePricePkr || 0,
                                })
                              }
                              className="arctic-btn-secondary px-2.5 py-1 text-xs font-medium rounded-lg disabled:opacity-45"
                            >
                              Draft PO
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Supplier Create / Edit Modal */}
      {supplierModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setSupplierModalOpen(false)}
        >
          <form
            onSubmit={handleSaveSupplier}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md arctic-card bg-[#FFFFFF] dark:bg-[#111827] rounded-2xl p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#E2E8F0] dark:border-slate-700/80 pb-3">
              <h2 className="font-display text-lg font-semibold text-[#0F172A] dark:text-slate-100">
                {editingSupplier ? 'Edit Supplier' : 'Add Supplier'}
              </h2>
              <button
                type="button"
                onClick={() => setSupplierModalOpen(false)}
                className="p-2 text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white rounded-lg"
                aria-label="Close supplier modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1">Contact name *</label>
              <input
                type="text"
                required
                maxLength={LIMITS.supplierNameMax}
                value={supName}
                onChange={(e) => setSupName(e.target.value)}
                placeholder="e.g. Haji Imran"
                className="arctic-input w-full px-3.5 py-2.5 text-sm rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1">Business name</label>
              <input
                type="text"
                maxLength={LIMITS.businessNameMax}
                value={supBusiness}
                onChange={(e) => setSupBusiness(e.target.value)}
                placeholder="e.g. Punjab Grain Traders"
                className="arctic-input w-full px-3.5 py-2.5 text-sm rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1">Phone / WhatsApp</label>
              <input
                type="text"
                maxLength={LIMITS.phoneMax}
                value={supPhone}
                onChange={(e) => setSupPhone(e.target.value)}
                placeholder="0300-1234567"
                className="arctic-input w-full px-3.5 py-2.5 text-sm font-mono rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1">
                Address <span className="text-[#94A3B8]">(optional)</span>
              </label>
              <input
                type="text"
                maxLength={LIMITS.addressMax}
                value={supAddress}
                onChange={(e) => setSupAddress(e.target.value)}
                placeholder="Akbari Mandi, Lahore"
                className="arctic-input w-full px-3.5 py-2.5 text-sm rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1">Notes</label>
              <textarea
                rows={2}
                maxLength={LIMITS.notesMax}
                value={supNotes}
                onChange={(e) => setSupNotes(e.target.value)}
                placeholder="Payment terms or delivery schedule..."
                className="arctic-input w-full px-3.5 py-2.5 text-sm rounded-xl resize-none"
              />
            </div>

            {supplierFormError && (
              <p className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 rounded-xl px-3.5 py-2">
                {supplierFormError}
              </p>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setSupplierModalOpen(false)}
                className="arctic-btn-secondary px-4 py-2 text-sm font-medium rounded-xl"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingSupplier}
                className="arctic-btn-primary px-5 py-2 text-sm font-semibold rounded-xl disabled:opacity-60"
              >
                {savingSupplier ? 'Saving...' : editingSupplier ? 'Save changes' : 'Add supplier'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* New Purchase Modal */}
      {purchaseModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => !savingPurchase && setPurchaseModalOpen(false)}
        >
          <form
            onSubmit={handleSavePurchase}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[90vh] flex flex-col arctic-card bg-[#FFFFFF] dark:bg-[#111827] rounded-2xl overflow-hidden shadow-2xl"
          >
            <div className="px-6 py-4 border-b border-[#E2E8F0] dark:border-slate-700/80 flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-[#0F172A] dark:text-slate-100">New Purchase Order</h2>
              <button
                type="button"
                onClick={() => !savingPurchase && setPurchaseModalOpen(false)}
                className="p-2 text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white rounded-lg"
                aria-label="Close purchase modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1">Supplier *</label>
                  <select
                    required
                    value={poSupplierId}
                    onChange={(e) => setPoSupplierId(e.target.value)}
                    className="arctic-input w-full px-3 py-2.5 text-sm rounded-xl"
                  >
                    {activeSuppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.businessName ? `${s.businessName} (${s.name})` : s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1">Date *</label>
                  <input
                    type="date"
                    required
                    value={poDate}
                    onChange={(e) => setPoDate(e.target.value)}
                    className="arctic-input w-full px-3 py-2.5 text-sm font-mono rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1">
                    Reference number *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={LIMITS.referenceNumberMax}
                    value={poRef}
                    onChange={(e) => setPoRef(e.target.value)}
                    className="arctic-input w-full px-3.5 py-2.5 text-sm font-mono rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1">
                    Save as
                  </label>
                  <select
                    value={poStatus}
                    onChange={(e) => setPoStatus(e.target.value as 'draft' | 'confirmed')}
                    className="arctic-input w-full px-3 py-2.5 text-sm rounded-xl"
                  >
                    <option value="confirmed">Confirm now (updates stock &amp; costs)</option>
                    <option value="draft">Save as draft (stock unchanged)</option>
                  </select>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-[#0F172A] dark:text-slate-100">Products *</label>
                  <button
                    type="button"
                    onClick={addPoLine}
                    className="text-xs font-medium text-[#2563EB] dark:text-blue-400 hover:underline"
                  >
                    + Add product line
                  </button>
                </div>

                <div className="space-y-2">
                  {poItems.map((line, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-12 gap-2 items-center bg-[#F8FAFC] dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-slate-700/80 rounded-xl p-2.5"
                    >
                      <select
                        value={line.productId}
                        onChange={(e) => {
                          const prod = products.find((p) => p.id === e.target.value);
                          setPoItems((prev) =>
                            prev.map((row, i) =>
                              i === idx
                                ? {
                                    ...row,
                                    productId: e.target.value,
                                    unitCost: String(prod?.purchasePricePkr ?? 0),
                                  }
                                : row
                            )
                          );
                        }}
                        className="arctic-input col-span-12 sm:col-span-5 px-2.5 py-2 text-xs rounded-lg"
                      >
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({p.quantity} in stock)
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min={1}
                        max={100000}
                        value={line.quantity}
                        onChange={(e) =>
                          setPoItems((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, quantity: e.target.value } : row))
                          )
                        }
                        placeholder="Qty"
                        aria-label="Purchase quantity"
                        className="arctic-input col-span-4 sm:col-span-2 px-2.5 py-2 text-xs font-mono rounded-lg"
                      />
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={line.unitCost}
                        onChange={(e) =>
                          setPoItems((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, unitCost: e.target.value } : row))
                          )
                        }
                        placeholder="Unit cost"
                        aria-label="Unit purchase cost PKR"
                        className="arctic-input col-span-6 sm:col-span-3 px-2.5 py-2 text-xs font-mono rounded-lg"
                      />
                      <div className="col-span-2 flex items-center justify-end gap-1">
                        <span className="hidden sm:inline text-[11px] font-mono text-[#475569] dark:text-slate-300 tabular-nums">
                          {Math.round((Number(line.quantity) || 0) * (Number(line.unitCost) || 0))}
                        </span>
                        <button
                          type="button"
                          onClick={() => setPoItems((prev) => prev.filter((_, i) => i !== idx))}
                          aria-label="Remove product line"
                          className="p-1.5 text-[#64748B] dark:text-slate-400 hover:text-rose-600 rounded-lg"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1">Notes</label>
                <input
                  type="text"
                  maxLength={LIMITS.notesMax}
                  value={poNotes}
                  onChange={(e) => setPoNotes(e.target.value)}
                  placeholder="Optional invoice/delivery note..."
                  className="arctic-input w-full px-3.5 py-2 text-xs rounded-xl"
                />
              </div>

              {purchaseFormError && (
                <p className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 rounded-xl px-3.5 py-2">
                  {purchaseFormError}
                </p>
              )}
            </div>

            <div className="px-6 py-4 border-t border-[#E2E8F0] dark:border-slate-700/80 bg-[#F8FAFC] dark:bg-[#0F172A] flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs text-[#64748B] dark:text-slate-400">Automatic purchase total</p>
                <p className="font-mono text-lg font-bold text-[#2563EB] dark:text-blue-400 tabular-nums">
                  {formatPkr(computedPoTotal)}
                </p>
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  disabled={savingPurchase}
                  onClick={() => setPurchaseModalOpen(false)}
                  className="arctic-btn-secondary px-4 py-2 text-sm font-medium rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingPurchase || poItems.length === 0}
                  className="arctic-btn-primary px-5 py-2 text-sm font-semibold rounded-xl disabled:opacity-50"
                >
                  {savingPurchase
                    ? 'Saving...'
                    : poStatus === 'confirmed'
                      ? 'Confirm purchase'
                      : 'Save draft'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Supplier Payment Modal */}
      {paymentModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setPaymentModalOpen(false)}
        >
          <form
            onSubmit={handleSavePayment}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md arctic-card bg-[#FFFFFF] dark:bg-[#111827] rounded-2xl p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#E2E8F0] dark:border-slate-700/80 pb-3">
              <h2 className="font-display text-lg font-semibold text-[#0F172A] dark:text-slate-100">
                Record Supplier Payment
              </h2>
              <button
                type="button"
                onClick={() => setPaymentModalOpen(false)}
                className="p-2 text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white rounded-lg"
                aria-label="Close payment modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-[11px] text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/35 rounded-lg px-3 py-2">
              Manual record only. No bank or wallet transfer will be initiated.
            </p>

            <div>
              <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1">Supplier *</label>
              <select
                required
                value={paySupplierId}
                onChange={(e) => setPaySupplierId(e.target.value)}
                className="arctic-input w-full px-3 py-2.5 text-sm rounded-xl"
              >
                {suppliers.map((s) => {
                  const bal = balances.bySupplierId.get(s.id)?.outstandingBalancePkr ?? 0;
                  return (
                    <option key={s.id} value={s.id}>
                      {s.businessName || s.name} (Balance: {formatPkr(bal)})
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1">Amount (PKR) *</label>
                <input
                  type="number"
                  required
                  min={1}
                  step="0.01"
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="arctic-input w-full px-3.5 py-2.5 text-sm font-mono rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1">Date *</label>
                <input
                  type="date"
                  required
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  className="arctic-input w-full px-3 py-2.5 text-sm font-mono rounded-xl"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1">Method</label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                  className="arctic-input w-full px-3 py-2.5 text-sm rounded-xl"
                >
                  {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((m) => (
                    <option key={m} value={m}>
                      {PAYMENT_METHOD_LABELS[m]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1">Reference</label>
                <input
                  type="text"
                  maxLength={LIMITS.referenceNumberMax}
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  className="arctic-input w-full px-3.5 py-2.5 text-sm font-mono rounded-xl"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1">Notes</label>
              <input
                type="text"
                maxLength={LIMITS.notesMax}
                value={payNotes}
                onChange={(e) => setPayNotes(e.target.value)}
                placeholder="e.g. Slip # or cash handed to salesman"
                className="arctic-input w-full px-3.5 py-2 text-xs rounded-xl"
              />
            </div>

            {paymentFormError && (
              <p className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 rounded-xl px-3.5 py-2">
                {paymentFormError}
              </p>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setPaymentModalOpen(false)}
                className="arctic-btn-secondary px-4 py-2 text-sm font-medium rounded-xl"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingPayment}
                className="arctic-btn-primary px-5 py-2 text-sm font-semibold rounded-xl disabled:opacity-60"
              >
                {savingPayment ? 'Saving...' : 'Save payment'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
