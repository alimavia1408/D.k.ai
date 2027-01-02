import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  History,
  PackageCheck,
  Printer,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import {
  generateDocId,
  LIMITS,
  PAYMENT_METHOD_LABELS,
  REFUND_REASON_LABELS,
  RESTOCK_DECISION_LABELS,
  todayIsoDate,
  type PaymentMethod,
  type PosSaleRecord,
  type RefundReason,
  type RefundRecord,
  type RestockDecision,
  type ShopProfile,
} from '../types';
import { formatPkrExact, formatSaleDateTime, nowTimeText } from '../utils/billing';
import {
  computeAndValidateRefund,
  getRefundableLinesForSale,
  getTotalRefundedForSale,
} from '../utils/refunds';
import { ReceiptModal } from './ReceiptModal';

export interface ProcessRefundPayload {
  clientRequestId: string;
  originalSaleId: string;
  originalInvoiceCode: string;
  items: {
    productId: string;
    name: string;
    sku: string;
    quantity: number;
    unitPricePkr: number;
    refundAmountPkr: number;
    restocked: boolean;
  }[];
  totalRefundPkr: number;
  reason: RefundReason;
  refundPaymentMethod: PaymentMethod;
  restockDecision: RestockDecision;
  date: string;
  timeText: string;
  notes: string;
}

interface RefundsViewProps {
  profile: ShopProfile | null;
  posSales: PosSaleRecord[];
  refunds: RefundRecord[];
  initialInvoiceCode?: string;
  onClearInitialInvoiceCode?: () => void;
  onProcessRefund: (payload: ProcessRefundPayload) => Promise<RefundRecord>;
}

const REASON_OPTIONS: RefundReason[] = [
  'defective',
  'wrong_product',
  'changed_mind',
  'other',
];

export function RefundsView({
  profile,
  posSales,
  refunds,
  initialInvoiceCode = '',
  onClearInitialInvoiceCode,
  onProcessRefund,
}: RefundsViewProps) {
  const [activeTab, setActiveTab] = useState<'process' | 'history'>('process');
  const [invoiceSearch, setInvoiceSearch] = useState(initialInvoiceCode);
  const [selectedSaleId, setSelectedSaleId] = useState<string>('');
  const [returnQtyMap, setReturnQtyMap] = useState<Record<string, string>>({});
  const [restockMap, setRestockMap] = useState<Record<string, boolean>>({});
  const [restockDecision, setRestockDecision] = useState<RestockDecision>('restock_all');
  const [reason, setReason] = useState<RefundReason>('defective');
  const [refundMethod, setRefundMethod] = useState<PaymentMethod>('cash');
  const [notes, setNotes] = useState('');

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [processing, setProcessing] = useState(false);
  const lockRef = useRef(false);
  const pendingReqIdRef = useRef<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const [historySearch, setHistorySearch] = useState('');
  const [activeRefundReceipt, setActiveRefundReceipt] = useState<RefundRecord | null>(null);
  const [activeOriginalReceipt, setActiveOriginalReceipt] = useState<PosSaleRecord | null>(null);

  useEffect(() => {
    if (!initialInvoiceCode) return;
    setActiveTab('process');
    setInvoiceSearch(initialInvoiceCode);
    const match = posSales.find(
      (s) => s.receiptNumber.toLowerCase() === initialInvoiceCode.trim().toLowerCase()
    );
    if (match) {
      setSelectedSaleId(match.id);
      setRefundMethod(match.paymentMethod);
      setReturnQtyMap({});
      setRestockMap({});
      setRestockDecision('restock_all');
      pendingReqIdRef.current = null;
    }
    onClearInitialInvoiceCode?.();
  }, [initialInvoiceCode, onClearInitialInvoiceCode, posSales]);

  const stats = useMemo(() => {
    const totalRefundedPkr = refunds.reduce((sum, r) => sum + r.totalRefundPkr, 0);
    const partialInvoices = posSales.filter((s) => s.refundStatus === 'partial').length;
    const fullInvoices = posSales.filter((s) => s.refundStatus === 'full').length;
    return {
      refundCount: refunds.length,
      totalRefundedPkr,
      partialInvoices,
      fullInvoices,
    };
  }, [refunds, posSales]);

  const matchingSales = useMemo(() => {
    const q = invoiceSearch.trim().toLowerCase();
    if (!q) return posSales.slice(0, 20);
    return posSales.filter(
      (s) =>
        s.receiptNumber.toLowerCase().includes(q) ||
        s.customerName.toLowerCase().includes(q) ||
        (s.customerPhone ?? '').toLowerCase().includes(q) ||
        s.date.includes(q) ||
        s.items.some((it) => it.name.toLowerCase().includes(q))
    );
  }, [posSales, invoiceSearch]);

  const selectedSale = useMemo(
    () => posSales.find((s) => s.id === selectedSaleId) ?? null,
    [posSales, selectedSaleId]
  );

  const refundableLines = useMemo(
    () => (selectedSale ? getRefundableLinesForSale(selectedSale, refunds) : []),
    [selectedSale, refunds]
  );

  const alreadyRefundedPkr = useMemo(
    () => (selectedSale ? getTotalRefundedForSale(selectedSale, refunds) : 0),
    [selectedSale, refunds]
  );

  const priorRefundsForSale = useMemo(
    () =>
      selectedSale
        ? refunds.filter((r) => r.originalSaleId === selectedSale.id)
        : [],
    [selectedSale, refunds]
  );

  const selectionInputs = useMemo(() => {
    return refundableLines.map((line) => {
      const raw = Number(returnQtyMap[line.productId] ?? 0);
      const returnQty = Number.isFinite(raw) && raw > 0 ? raw : 0;
      const restocked =
        restockDecision === 'restock_all'
          ? true
          : restockDecision === 'no_restock'
            ? false
            : restockMap[line.productId] ?? true;
      return {
        productId: line.productId,
        returnQty,
        restocked,
      };
    });
  }, [refundableLines, returnQtyMap, restockDecision, restockMap]);

  const refundCalc = useMemo(() => {
    if (!selectedSale) return null;
    return computeAndValidateRefund(selectedSale, refunds, selectionInputs);
  }, [selectedSale, refunds, selectionInputs]);

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return refunds;
    return refunds.filter(
      (r) =>
        r.refundNumber.toLowerCase().includes(q) ||
        r.originalInvoiceCode.toLowerCase().includes(q) ||
        r.customerName.toLowerCase().includes(q) ||
        REFUND_REASON_LABELS[r.reason].toLowerCase().includes(q) ||
        r.items.some((it) => it.name.toLowerCase().includes(q))
    );
  }, [refunds, historySearch]);

  const selectSale = (sale: PosSaleRecord) => {
    setSelectedSaleId(sale.id);
    setReturnQtyMap({});
    setRestockMap({});
    setRestockDecision('restock_all');
    setReason('defective');
    setRefundMethod(sale.paymentMethod);
    setNotes('');
    setFeedback(null);
    pendingReqIdRef.current = null;
  };

  const handleSelectAllRemaining = () => {
    if (!selectedSale) return;
    const next: Record<string, string> = {};
    for (const line of refundableLines) {
      if (line.remainingQty > 0) {
        next[line.productId] = String(line.remainingQty);
      }
    }
    setReturnQtyMap(next);
    pendingReqIdRef.current = null;
  };

  const handleOpenConfirm = () => {
    setFeedback(null);
    if (!selectedSale || !refundCalc) return;
    if (!refundCalc.valid) {
      setFeedback({
        type: 'error',
        message: refundCalc.error || 'Please review your refund selection.',
      });
      return;
    }
    setConfirmOpen(true);
  };

  const handleConfirmRefund = async () => {
    if (lockRef.current || processing || !selectedSale || !refundCalc || !refundCalc.valid) {
      return;
    }
    lockRef.current = true;
    setProcessing(true);
    setFeedback(null);
    if (!pendingReqIdRef.current) {
      pendingReqIdRef.current = generateDocId('rfd');
    }
    const clientRequestId = pendingReqIdRef.current;

    try {
      const savedRefund = await onProcessRefund({
        clientRequestId,
        originalSaleId: selectedSale.id,
        originalInvoiceCode: selectedSale.receiptNumber,
        items: refundCalc.items,
        totalRefundPkr: refundCalc.totalRefundPkr,
        reason,
        refundPaymentMethod: refundMethod,
        restockDecision,
        date: todayIsoDate(),
        timeText: nowTimeText(),
        notes: notes.trim().slice(0, LIMITS.notesMax),
      });
      setConfirmOpen(false);
      pendingReqIdRef.current = null;
      setReturnQtyMap({});
      setRestockMap({});
      setNotes('');
      setActiveRefundReceipt(savedRefund);
      setFeedback({
        type: 'success',
        message: `Refund ${savedRefund.refundNumber} confirmed for ${savedRefund.originalInvoiceCode} (${formatPkrExact(savedRefund.totalRefundPkr)}).`,
      });
    } catch (err) {
      setConfirmOpen(false);
      setFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? `${err.message} No duplicate refund was recorded.`
            : 'Could not process refund right now. Please try again.',
      });
    } finally {
      setProcessing(false);
      lockRef.current = false;
    }
  };

  const anyModalOpen = Boolean(activeRefundReceipt || activeOriginalReceipt || confirmOpen);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className={`${anyModalOpen ? 'no-print ' : ''}flex flex-col sm:flex-row sm:items-end justify-between gap-3`}>
        <div>
          <p className="text-[11px] font-semibold text-[#2563EB] dark:text-blue-400 tracking-wide">Returns &amp; Adjustments</p>
          <h1 className="font-display text-xl sm:text-2xl font-bold tracking-[-0.02em] text-[#0F172A] dark:text-slate-100">
            Refunds
          </h1>
          <p className="text-xs sm:text-sm text-[#64748B] dark:text-slate-400 mt-0.5">
            Search any invoice code to process partial or full returns with atomic stock &amp; report updates.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#F1F5F9] dark:bg-slate-800/80 border border-[#E2E8F0] dark:border-slate-700/80 rounded-xl self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setActiveTab('process')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap ${
              activeTab === 'process'
                ? 'bg-white dark:bg-[#111827] text-[#0F172A] dark:text-slate-100 shadow-sm'
                : 'text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Process Return
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap ${
              activeTab === 'history'
                ? 'bg-white dark:bg-[#111827] text-[#0F172A] dark:text-slate-100 shadow-sm'
                : 'text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            Refund History ({refunds.length})
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className={`${anyModalOpen ? 'no-print ' : ''}grid grid-cols-2 lg:grid-cols-4 gap-3.5`}>
        <div className="arctic-card rounded-2xl p-4">
          <p className="text-xs font-medium text-[#64748B] dark:text-slate-400">Total refunds processed</p>
          <p className="mt-1 font-mono text-xl font-semibold text-[#0F172A] dark:text-slate-100 tabular-nums">
            {stats.refundCount}
          </p>
        </div>
        <div className="arctic-card rounded-2xl p-4">
          <p className="text-xs font-medium text-[#64748B] dark:text-slate-400">Total refunded amount</p>
          <p className="mt-1 font-mono text-xl font-semibold text-rose-700 dark:text-rose-300 tabular-nums">
            {formatPkrExact(stats.totalRefundedPkr)}
          </p>
        </div>
        <div className="arctic-card rounded-2xl p-4">
          <p className="text-xs font-medium text-[#64748B] dark:text-slate-400">Partially refunded bills</p>
          <p className="mt-1 font-mono text-xl font-semibold text-amber-700 dark:text-amber-300 tabular-nums">
            {stats.partialInvoices}
          </p>
        </div>
        <div className="arctic-card rounded-2xl p-4">
          <p className="text-xs font-medium text-[#64748B] dark:text-slate-400">Fully refunded bills</p>
          <p className="mt-1 font-mono text-xl font-semibold text-[#475569] dark:text-slate-300 tabular-nums">
            {stats.fullInvoices}
          </p>
        </div>
      </div>

      {feedback && (
        <div
          className={`no-print flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs border ${
            feedback.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/35 text-emerald-800 dark:text-emerald-300'
              : 'bg-rose-50 dark:bg-rose-500/15 border-rose-200 dark:border-rose-500/35 text-rose-800 dark:text-rose-300'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span className="flex-1">{feedback.message}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-semibold underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {activeTab === 'process' ? (
        <div className={`${anyModalOpen ? 'no-print ' : ''}grid grid-cols-1 lg:grid-cols-12 gap-4 items-start`}>
          {/* LEFT: Search & Select Original Invoice */}
          <div className="lg:col-span-5 arctic-card rounded-2xl p-4 space-y-3">
            <div>
              <h2 className="font-display text-sm font-semibold text-[#0F172A] dark:text-slate-100">
                1. Find Original Invoice
              </h2>
              <p className="text-[11px] text-[#64748B] dark:text-slate-400 mt-0.5">
                Search by unique bill code (e.g. DKN-20261230-000001), customer, or item.
              </p>
            </div>
            <div className="relative">
              <Search className="w-4 h-4 text-[#2563EB] dark:text-blue-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={invoiceSearch}
                onChange={(e) => setInvoiceSearch(e.target.value)}
                placeholder="Search invoice code, customer, or phone..."
                className="arctic-input w-full pl-9 pr-8 py-2.5 text-xs font-mono rounded-xl"
              />
              {invoiceSearch && (
                <button
                  type="button"
                  onClick={() => setInvoiceSearch('')}
                  aria-label="Clear invoice search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {matchingSales.length === 0 ? (
              <p className="text-xs text-[#64748B] dark:text-slate-400 py-10 text-center border border-dashed border-[#CBD5E1] dark:border-slate-700 rounded-xl bg-[#F8FAFC] dark:bg-[#0F172A]">
                {posSales.length === 0
                  ? 'No completed POS sales yet. Complete a sale first to process returns.'
                  : 'No invoice matched your search.'}
              </p>
            ) : (
              <div className="max-h-[480px] overflow-y-auto space-y-2 pr-1">
                {matchingSales.map((sale) => {
                  const refunded = getTotalRefundedForSale(sale, refunds);
                  const isFull =
                    sale.refundStatus === 'full' || refunded >= sale.totalPkr - 0.01;
                  const isPartial = !isFull && refunded > 0;
                  const active = sale.id === selectedSaleId;
                  return (
                    <button
                      key={sale.id}
                      type="button"
                      onClick={() => selectSale(sale)}
                      className={`w-full text-left p-3 rounded-xl border transition-colors ${
                        active
                          ? 'bg-[#EFF6FF] dark:bg-blue-500/15 border-[#2563EB]'
                          : 'bg-[#FFFFFF] dark:bg-[#111827] border-[#E2E8F0] dark:border-slate-700/80 hover:bg-[#F8FAFC] dark:hover:bg-slate-800'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-[#0F172A] dark:text-slate-100">
                          {sale.receiptNumber}
                        </span>
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border whitespace-nowrap ${
                            isFull
                              ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600'
                              : isPartial
                                ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/35'
                                : 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/35'
                          }`}
                        >
                          {isFull ? 'Fully refunded' : isPartial ? 'Partial refund' : 'Eligible'}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-[#64748B] dark:text-slate-400">
                        <span className="truncate">{sale.customerName}</span>
                        <span className="font-mono shrink-0">{sale.date}</span>
                      </div>
                      <div className="mt-1.5 flex items-center justify-between gap-2 text-xs">
                        <span className="font-mono font-semibold text-[#2563EB] dark:text-blue-400 tabular-nums">
                          {formatPkrExact(sale.totalPkr)}
                        </span>
                        <span className="text-[11px] font-mono text-[#64748B] dark:text-slate-400 tabular-nums">
                          {sale.items.length} item(s)
                          {refunded > 0 ? ` · Ref ${formatPkrExact(refunded)}` : ''}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* RIGHT: Return Builder */}
          <div className="lg:col-span-7 arctic-card rounded-2xl p-5 space-y-4">
            {!selectedSale ? (
              <div className="py-16 px-6 text-center">
                <RotateCcw className="w-8 h-8 text-[#CBD5E1] mx-auto mb-2" />
                <p className="text-sm font-semibold text-[#0F172A] dark:text-slate-100">
                  Select an invoice to process a return
                </p>
                <p className="text-xs text-[#64748B] dark:text-slate-400 mt-1 max-w-sm mx-auto">
                  Choose any completed sale on the left to review its items, choose return quantities, and confirm a refund.
                </p>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[#E2E8F0] dark:border-slate-700/80">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="font-display text-base font-bold text-[#0F172A] dark:text-slate-100 font-mono">
                        {selectedSale.receiptNumber}
                      </h2>
                      <button
                        type="button"
                        onClick={() => setActiveOriginalReceipt(selectedSale)}
                        className="text-[11px] font-medium text-[#2563EB] dark:text-blue-400 hover:underline inline-flex items-center gap-1"
                      >
                        <FileText className="w-3 h-3" />
                        View Original Bill
                      </button>
                    </div>
                    <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
                      {formatSaleDateTime(selectedSale)} · {selectedSale.customerName} ·{' '}
                      {PAYMENT_METHOD_LABELS[selectedSale.paymentMethod]}
                    </p>
                  </div>
                  <div className="text-right font-mono text-xs">
                    <p className="text-[#64748B] dark:text-slate-400">
                      Original Total:{' '}
                      <strong className="text-[#0F172A] dark:text-slate-100">
                        {formatPkrExact(selectedSale.totalPkr)}
                      </strong>
                    </p>
                    <p className="text-rose-700 dark:text-rose-300">
                      Already Refunded: <strong>{formatPkrExact(alreadyRefundedPkr)}</strong>
                    </p>
                    <p className="text-emerald-700 dark:text-emerald-300">
                      Remaining:{' '}
                      <strong>
                        {formatPkrExact(Math.max(0, selectedSale.totalPkr - alreadyRefundedPkr))}
                      </strong>
                    </p>
                  </div>
                </div>

                {/* Items table */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold text-[#0F172A] dark:text-slate-100">
                      2. Select Products &amp; Return Quantities
                    </h3>
                    {refundableLines.some((l) => l.remainingQty > 0) && (
                      <button
                        type="button"
                        onClick={handleSelectAllRemaining}
                        className="text-[11px] font-semibold text-[#2563EB] dark:text-blue-400 hover:underline"
                      >
                        Return all remaining items
                      </button>
                    )}
                  </div>

                  {refundableLines.some((l) => l.adjustedByBillTerms) && (
                    <p className="text-[11px] text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/35 rounded-lg px-3 py-2">
                      This bill included a discount or tax. Per-unit refund amounts are adjusted proportionally so total refunds never exceed the original paid invoice total.
                    </p>
                  )}

                  <div className="overflow-x-auto rounded-xl border border-[#E2E8F0] dark:border-slate-700/80">
                    <table className="w-full min-w-[560px] text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-[#F8FAFC] dark:bg-[#0F172A] border-b border-[#E2E8F0] dark:border-slate-700/80 text-[10px] font-semibold uppercase tracking-wide text-[#475569] dark:text-slate-300">
                          <th className="py-2.5 px-3">Product</th>
                          <th className="py-2.5 px-2 text-center">Sold / Left</th>
                          <th className="py-2.5 px-2 text-right">Orig. Price</th>
                          <th className="py-2.5 px-2 text-center">Return Qty</th>
                          {restockDecision === 'restock_selected' && (
                            <th className="py-2.5 px-2 text-center">Restock?</th>
                          )}
                          <th className="py-2.5 px-3 text-right">Refund Est.</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-800 bg-white dark:bg-[#111827]">
                        {refundableLines.map((line) => {
                          const rawQty = Number(returnQtyMap[line.productId] ?? 0);
                          const validQty = Number.isFinite(rawQty) && rawQty > 0 ? rawQty : 0;
                          const calcLine = refundCalc?.items.find(
                            (it) => it.productId === line.productId
                          );
                          const exhausted = line.remainingQty <= 0;
                          return (
                            <tr key={line.productId} className={exhausted ? 'opacity-50' : ''}>
                              <td className="py-2.5 px-3">
                                <p className="font-medium text-[#0F172A] dark:text-slate-100">{line.name}</p>
                                <p className="text-[10px] font-mono text-[#64748B] dark:text-slate-400">{line.sku}</p>
                              </td>
                              <td className="py-2.5 px-2 text-center font-mono tabular-nums whitespace-nowrap">
                                <span className="text-[#475569] dark:text-slate-300">{line.soldQty}</span>
                                <span className="text-[#94A3B8]"> / </span>
                                <strong className={exhausted ? 'text-slate-500' : 'text-emerald-700'}>
                                  {line.remainingQty}
                                </strong>
                                {line.alreadyRefundedQty > 0 && (
                                  <span className="block text-[10px] text-rose-600">
                                    {line.alreadyRefundedQty} returned
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                                <span className="text-[#475569] dark:text-slate-300">
                                  {formatPkrExact(line.unitPricePkr)}
                                </span>
                                {line.adjustedByBillTerms && (
                                  <span className="block text-[10px] text-amber-700 dark:text-amber-300">
                                    net {formatPkrExact(line.effectiveUnitRefundPkr)}
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 px-2 text-center">
                                <input
                                  type="number"
                                  min={0}
                                  max={line.remainingQty}
                                  step="any"
                                  disabled={exhausted}
                                  value={returnQtyMap[line.productId] ?? ''}
                                  placeholder="0"
                                  aria-label={`Return quantity for ${line.name}`}
                                  onChange={(e) => {
                                    pendingReqIdRef.current = null;
                                    const val = e.target.value;
                                    setReturnQtyMap((prev) => ({
                                      ...prev,
                                      [line.productId]: val,
                                    }));
                                  }}
                                  className="arctic-input w-16 px-2 py-1 text-center font-mono text-xs rounded-lg disabled:bg-[#F8FAFC] dark:disabled:bg-slate-800/60"
                                />
                              </td>
                              {restockDecision === 'restock_selected' && (
                                <td className="py-2.5 px-2 text-center">
                                  <input
                                    type="checkbox"
                                    disabled={exhausted || validQty <= 0}
                                    checked={restockMap[line.productId] ?? true}
                                    onChange={(e) =>
                                      setRestockMap((prev) => ({
                                        ...prev,
                                        [line.productId]: e.target.checked,
                                      }))
                                    }
                                    aria-label={`Restock ${line.name}`}
                                    className="w-4 h-4 accent-[#2563EB]"
                                  />
                                </td>
                              )}
                              <td className="py-2.5 px-3 text-right font-mono font-semibold text-rose-700 dark:text-rose-300 tabular-nums whitespace-nowrap">
                                {calcLine
                                  ? formatPkrExact(calcLine.refundAmountPkr)
                                  : validQty > 0
                                    ? 'Invalid qty'
                                    : '—'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Refund Reason, Restocking & Method */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#475569] dark:text-slate-300 mb-1">
                      Refund reason
                    </label>
                    <select
                      value={reason}
                      onChange={(e) => setReason(e.target.value as RefundReason)}
                      className="arctic-input w-full px-3 py-2 text-xs rounded-xl"
                    >
                      {REASON_OPTIONS.map((r) => (
                        <option key={r} value={r}>
                          {REFUND_REASON_LABELS[r]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[#475569] dark:text-slate-300 mb-1">
                      Restocking decision
                    </label>
                    <select
                      value={restockDecision}
                      onChange={(e) => setRestockDecision(e.target.value as RestockDecision)}
                      className="arctic-input w-full px-3 py-2 text-xs rounded-xl"
                    >
                      {(Object.keys(RESTOCK_DECISION_LABELS) as RestockDecision[]).map((d) => (
                        <option key={d} value={d}>
                          {RESTOCK_DECISION_LABELS[d]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[#475569] dark:text-slate-300 mb-1">
                      Refund payment method
                    </label>
                    <select
                      value={refundMethod}
                      onChange={(e) => setRefundMethod(e.target.value as PaymentMethod)}
                      className="arctic-input w-full px-3 py-2 text-xs rounded-xl"
                    >
                      {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((m) => (
                        <option key={m} value={m}>
                          {PAYMENT_METHOD_LABELS[m]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#475569] dark:text-slate-300 mb-1">
                    Notes (optional)
                  </label>
                  <textarea
                    rows={2}
                    maxLength={LIMITS.notesMax}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Reason details, condition of returned packaging, etc."
                    className="arctic-input w-full px-3 py-2 text-xs rounded-xl resize-none"
                  />
                </div>

                {/* Live Summary & Action */}
                <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-slate-700/80 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B] dark:text-slate-400">
                      Calculated refund amount
                    </p>
                    <p className="font-mono text-2xl font-bold text-rose-700 dark:text-rose-300 tabular-nums">
                      {formatPkrExact(refundCalc?.totalRefundPkr ?? 0)}
                    </p>
                    <p className="text-[11px] text-[#64748B] dark:text-slate-400 mt-0.5 inline-flex items-center gap-1">
                      <PackageCheck className="w-3.5 h-3.5 text-[#2563EB] dark:text-blue-400" />
                      {RESTOCK_DECISION_LABELS[restockDecision]}
                      {refundCalc?.becomesFullRefund ? ' · Marks invoice fully refunded' : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSaleId('');
                        setReturnQtyMap({});
                        setNotes('');
                        setFeedback(null);
                      }}
                      className="arctic-btn-secondary px-4 py-2.5 text-xs font-semibold rounded-xl"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={processing || !refundCalc?.valid}
                      onClick={handleOpenConfirm}
                      className="arctic-btn-primary px-5 py-2.5 text-xs font-bold rounded-xl disabled:opacity-45"
                    >
                      Confirm Refund
                    </button>
                  </div>
                </div>

                {priorRefundsForSale.length > 0 && (
                  <div className="pt-2 border-t border-[#E2E8F0] dark:border-slate-700/80 space-y-2">
                    <p className="text-xs font-semibold text-[#0F172A] dark:text-slate-100">
                      Previous refunds on this invoice ({priorRefundsForSale.length})
                    </p>
                    <div className="space-y-1.5">
                      {priorRefundsForSale.map((r) => (
                        <div
                          key={r.id}
                          className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#F8FAFC] dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-slate-700/80 text-xs"
                        >
                          <div>
                            <span className="font-mono font-semibold text-[#0F172A] dark:text-slate-100">
                              {r.refundNumber}
                            </span>
                            <span className="text-[#64748B] dark:text-slate-400 ml-2">
                              {r.date} · {REFUND_REASON_LABELS[r.reason]}
                            </span>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="font-mono font-semibold text-rose-700 dark:text-rose-300 tabular-nums">
                              -{formatPkrExact(r.totalRefundPkr)}
                            </span>
                            <button
                              type="button"
                              onClick={() => setActiveRefundReceipt(r)}
                              className="text-[11px] font-semibold text-[#2563EB] dark:text-blue-400 hover:underline"
                            >
                              Receipt
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      ) : (
        /* Refund History Tab */
        <div className={`${anyModalOpen ? 'no-print ' : ''}arctic-card rounded-2xl overflow-hidden`}>
          <div className="p-4 border-b border-[#E2E8F0] dark:border-slate-700/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-[#0F172A] dark:text-slate-100">
                Refund History
              </h2>
              <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
                Every confirmed refund is permanently linked to its original invoice code.
              </p>
            </div>
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-[#64748B] dark:text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Refund ref, invoice code, customer..."
                className="arctic-input w-full pl-9 pr-3 py-2 text-xs rounded-xl"
              />
            </div>
          </div>

          {filteredHistory.length === 0 ? (
            <div className="py-14 px-6 text-center text-sm text-[#64748B] dark:text-slate-400">
              {refunds.length === 0
                ? 'No refunds recorded yet.'
                : 'No refund records match your search.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F8FAFC] dark:bg-[#0F172A] border-b border-[#E2E8F0] dark:border-slate-700/80 text-[11px] font-semibold uppercase tracking-wide text-[#475569] dark:text-slate-300">
                    <th className="py-3 px-4">Refund Ref</th>
                    <th className="py-3 px-4">Original Invoice</th>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Customer</th>
                    <th className="py-3 px-4">Reason</th>
                    <th className="py-3 px-4">Method</th>
                    <th className="py-3 px-4 text-right">Amount</th>
                    <th className="py-3 px-4 text-right">Receipt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-800">
                  {filteredHistory.map((r) => (
                    <tr key={r.id} className="hover:bg-[#F8FAFC] dark:hover:bg-slate-800 transition-colors">
                      <td className="py-3 px-4 font-mono font-semibold text-[#0F172A] dark:text-slate-100 whitespace-nowrap">
                        {r.refundNumber}
                      </td>
                      <td className="py-3 px-4 font-mono text-[#2563EB] dark:text-blue-400 whitespace-nowrap">
                        {r.originalInvoiceCode}
                      </td>
                      <td className="py-3 px-4 font-mono text-[#64748B] dark:text-slate-400 whitespace-nowrap">
                        {r.date}
                        {r.timeText ? ` ${r.timeText}` : ''}
                      </td>
                      <td className="py-3 px-4 text-[#0F172A] dark:text-slate-100">{r.customerName}</td>
                      <td className="py-3 px-4 text-[#475569] dark:text-slate-300">
                        {REFUND_REASON_LABELS[r.reason]}
                      </td>
                      <td className="py-3 px-4 text-[#475569] dark:text-slate-300 whitespace-nowrap">
                        {PAYMENT_METHOD_LABELS[r.refundPaymentMethod]}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-rose-700 dark:text-rose-300 tabular-nums whitespace-nowrap">
                        -{formatPkrExact(r.totalRefundPkr)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setActiveRefundReceipt(r)}
                          className="arctic-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          View / Print
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Confirm Refund Modal */}
      {confirmOpen && selectedSale && refundCalc && (
        <div
          className="no-print fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => !processing && setConfirmOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md arctic-card rounded-2xl overflow-hidden shadow-2xl"
          >
            <div className="px-5 py-4 border-b border-[#E2E8F0] dark:border-slate-700/80 bg-[#F8FAFC] dark:bg-[#0F172A] flex items-center justify-between">
              <div>
                <h2 className="font-display text-base font-bold text-[#0F172A] dark:text-slate-100">
                  Confirm Customer Refund
                </h2>
                <p className="text-xs font-mono text-[#64748B] dark:text-slate-400 mt-0.5">
                  Invoice: {selectedSale.receiptNumber}
                </p>
              </div>
              <button
                type="button"
                disabled={processing}
                onClick={() => setConfirmOpen(false)}
                aria-label="Close refund confirmation"
                className="p-1.5 text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div className="space-y-1.5 rounded-xl bg-[#F8FAFC] dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-slate-700/80 p-3.5">
                {refundCalc.items.map((it) => (
                  <div key={it.productId} className="flex justify-between gap-2">
                    <span className="text-[#1E293B] dark:text-slate-100">
                      {it.name} × {it.quantity}{' '}
                      <span className="text-[#64748B] dark:text-slate-400">
                        ({it.restocked ? 'restock' : 'no restock'})
                      </span>
                    </span>
                    <span className="font-mono font-semibold text-rose-700 dark:text-rose-300 tabular-nums shrink-0">
                      -{formatPkrExact(it.refundAmountPkr)}
                    </span>
                  </div>
                ))}
                <div className="flex justify-between pt-2 border-t border-[#E2E8F0] dark:border-slate-700/80 text-sm font-bold">
                  <span className="text-[#0F172A] dark:text-slate-100">Total Refund</span>
                  <span className="font-mono text-rose-700 dark:text-rose-300 tabular-nums">
                    {formatPkrExact(refundCalc.totalRefundPkr)}
                  </span>
                </div>
              </div>
              <p className="text-[#64748B] dark:text-slate-400">
                Reason: <strong className="text-[#0F172A] dark:text-slate-100">{REFUND_REASON_LABELS[reason]}</strong> ·
                Method:{' '}
                <strong className="text-[#0F172A] dark:text-slate-100">{PAYMENT_METHOD_LABELS[refundMethod]}</strong>.
                Original invoice history will be preserved permanently.
              </p>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={processing}
                  onClick={() => setConfirmOpen(false)}
                  className="arctic-btn-secondary px-4 py-2 text-xs font-semibold rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={processing}
                  onClick={handleConfirmRefund}
                  className="arctic-btn-primary px-5 py-2 text-xs font-bold rounded-xl disabled:opacity-60"
                >
                  {processing ? 'Processing...' : 'Confirm & Issue Receipt'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeRefundReceipt && (
        <ReceiptModal
          mode="refund"
          refund={activeRefundReceipt}
          profile={profile}
          onClose={() => setActiveRefundReceipt(null)}
        />
      )}

      {activeOriginalReceipt && (
        <ReceiptModal
          mode="sale"
          sale={activeOriginalReceipt}
          profile={profile}
          isReprint
          onClose={() => setActiveOriginalReceipt(null)}
        />
      )}
    </div>
  );
}
