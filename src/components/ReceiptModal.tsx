import { useState } from 'react';
import { Check, Copy, Download, FileText, Printer, RotateCcw, X } from 'lucide-react';
import {
  PAYMENT_METHOD_LABELS,
  REFUND_REASON_LABELS,
  type PosSaleRecord,
  type ReceiptPaperSize,
  type RefundRecord,
  type ShopProfile,
} from '../types';
import { formatPkrExact, formatSaleDateTime, getSaleReceiptBreakdown } from '../utils/billing';
import { downloadRefundReceiptPdf, downloadSaleReceiptPdf } from '../utils/receiptPdf';
import { isValidLogoDataUrl } from './ShopLogoUploader';
import { useLanguage } from '../i18n/LanguageContext';

const PAPER_STORAGE_KEY = 'dukaan_receipt_paper_size';

function loadPaperSize(): ReceiptPaperSize {
  try {
    const val = window.localStorage.getItem(PAPER_STORAGE_KEY);
    if (val === 'thermal_58' || val === 'thermal_80' || val === 'a4') return val;
  } catch {
    // Ignore storage error
  }
  return 'thermal_80';
}

function persistPaperSize(size: ReceiptPaperSize) {
  try {
    window.localStorage.setItem(PAPER_STORAGE_KEY, size);
  } catch {
    // Ignore storage error
  }
}

const PAPER_OPTIONS: { id: ReceiptPaperSize; label: string; printClass: string; previewClass: string }[] = [
  { id: 'thermal_58', label: '58mm', printClass: 'print-thermal-58', previewClass: 'max-w-[238px] text-[10px]' },
  { id: 'thermal_80', label: '80mm', printClass: 'print-thermal-80', previewClass: 'max-w-[318px] text-[11px]' },
  { id: 'a4', label: 'A4', printClass: 'print-standard', previewClass: 'max-w-[600px] text-xs' },
];

type ReceiptModalProps =
  | {
      mode: 'sale';
      sale: PosSaleRecord;
      profile: ShopProfile | null;
      isReprint?: boolean;
      onClose: () => void;
    }
  | {
      mode: 'refund';
      refund: RefundRecord;
      profile: ShopProfile | null;
      onClose: () => void;
    };

export function ReceiptModal(props: ReceiptModalProps) {
  const { profile, onClose } = props;
  const { lang, isRtl } = useLanguage();
  const [paperSize, setPaperSize] = useState<ReceiptPaperSize>(() => loadPaperSize());
  const [copied, setCopied] = useState(false);

  const selectedPaper =
    PAPER_OPTIONS.find((opt) => opt.id === paperSize) ?? PAPER_OPTIONS[1];

  const handlePaperChange = (size: ReceiptPaperSize) => {
    setPaperSize(size);
    persistPaperSize(size);
  };

  const buildText = (): string => {
    const shop = profile?.shopName || 'DukaanAI Shop';
    const addr = [profile?.address, profile?.city].filter(Boolean).join(', ');
    if (props.mode === 'sale') {
      const { sale, isReprint } = props;
      const b = getSaleReceiptBreakdown(sale);
      const paymentSummary =
        sale.paymentSplits && sale.paymentSplits.length > 0
          ? `Mixed (${sale.paymentSplits.map((s) => `${PAYMENT_METHOD_LABELS[s.method]}: ${formatPkrExact(s.amountPkr)}`).join(', ')})`
          : PAYMENT_METHOD_LABELS[sale.paymentMethod];

      return [
        shop,
        addr || '',
        profile?.phone ? `Tel: ${profile.phone}` : '',
        profile?.ntnNumber ? `NTN: ${profile.ntnNumber}` : '',
        '---',
        `Invoice Code: ${sale.receiptNumber}`,
        `Date & Time: ${formatSaleDateTime(sale)}`,
        sale.staffName ? `Cashier: ${sale.staffName}${sale.employeeCode ? ` (${sale.employeeCode})` : ''}` : '',
        sale.customerName ? `Customer: ${sale.customerName}${sale.customerPhone ? ` (${sale.customerPhone})` : ''}` : '',
        isReprint ? 'REPRINT — Original Copy' : '',
        '---',
        'Description | Qty | Rate | Amount',
        ...sale.items.map(
          (it) =>
            `${it.name} | ${it.quantity} x ${formatPkrExact(it.unitPricePkr)} = ${formatPkrExact(it.totalPkr)}`
        ),
        '---',
        `Total Items: ${b.totalLineItems} (${b.totalQuantity} qty)`,
        `Subtotal: ${formatPkrExact(b.subtotalPkr)}`,
        b.gstPkr > 0 || b.gstRatePercent > 0
          ? `GST (${b.gstRatePercent}%): ${formatPkrExact(b.gstPkr)}`
          : '',
        b.salesTaxPkr > 0 || b.salesTaxRatePercent > 0
          ? `Sales Tax (${b.salesTaxRatePercent}%): ${formatPkrExact(b.salesTaxPkr)}`
          : '',
        b.posServiceChargePkr > 0
          ? `${b.posServiceChargeLabel}: ${formatPkrExact(b.posServiceChargePkr)}`
          : '',
        b.rebateDiscountPkr > 0 ? `Rebate / Discount: -${formatPkrExact(b.rebateDiscountPkr)}` : '',
        b.cardDiscountPkr > 0 ? `Credit Card Discount: -${formatPkrExact(b.cardDiscountPkr)}` : '',
        b.voucherDiscountPkr > 0
          ? `Voucher Discount${sale.voucherCode ? ` (${sale.voucherCode})` : ''}: -${formatPkrExact(b.voucherDiscountPkr)}`
          : '',
        b.loyaltyDiscountPkr > 0 ? `Loyalty Discount: -${formatPkrExact(b.loyaltyDiscountPkr)}` : '',
        `Grand Total: ${formatPkrExact(b.grandTotalPkr)}`,
        `To Be Paid: ${formatPkrExact(b.toBePaidPkr)}`,
        `Payment Received: ${formatPkrExact(b.amountReceivedPkr)}`,
        b.balanceDuePkr > 0
          ? `Remaining Balance: ${formatPkrExact(b.balanceDuePkr)}`
          : `Change: ${formatPkrExact(b.changeDuePkr)}`,
        `Payment Method: ${paymentSummary}`,
        b.hasRebateDetails ? '---' : '',
        b.hasRebateDetails ? 'REBATE DETAILS' : '',
        ...b.rebateLines.map((rl) => `${rl.label}: -${formatPkrExact(rl.amountPkr)}`),
        sale.rebateDetails ? sale.rebateDetails : '',
        (sale.refundedTotalPkr ?? 0) > 0
          ? `Refunded: -${formatPkrExact(sale.refundedTotalPkr ?? 0)} (${sale.refundStatus === 'full' ? 'Full' : 'Partial'})`
          : '',
        '---',
        'Thank you for shopping!',
        profile?.receiptFooter || 'Please keep your receipt.',
      ]
        .filter(Boolean)
        .join('\n');
    }

    const { refund } = props;
    return [
      shop,
      addr || '',
      profile?.phone ? `Tel: ${profile.phone}` : '',
      'REFUND RECEIPT',
      '---',
      `Refund Ref: ${refund.refundNumber}`,
      `Original Invoice: ${refund.originalInvoiceCode}`,
      `Refund Date & Time: ${refund.date}${refund.timeText ? ` ${refund.timeText}` : ''}`,
      refund.staffName ? `Processed By: ${refund.staffName}${refund.employeeCode ? ` (${refund.employeeCode})` : ''}` : '',
      `Customer: ${refund.customerName}`,
      `Reason: ${REFUND_REASON_LABELS[refund.reason]}`,
      '---',
      ...refund.items.map(
        (it) =>
          `${it.name} | ${it.quantity} x ${formatPkrExact(it.unitPricePkr)} = ${formatPkrExact(it.refundAmountPkr)} (${it.restocked ? 'Restocked' : 'Not restocked'})`
      ),
      '---',
      `Total Refunded: ${formatPkrExact(refund.totalRefundPkr)}`,
      `Refund Method: ${PAYMENT_METHOD_LABELS[refund.refundPaymentMethod]}`,
      refund.notes ? `Notes: ${refund.notes}` : '',
      '---',
      'Please keep this refund receipt for your records.',
    ]
      .filter(Boolean)
      .join('\n');
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(buildText());
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleDownloadPdf = () => {
    if (props.mode === 'sale') {
      downloadSaleReceiptPdf({
        sale: props.sale,
        profile,
        paperSize,
        isReprint: props.isReprint,
        lang,
      });
    } else {
      downloadRefundReceiptPdf({
        refund: props.refund,
        profile,
        paperSize,
        lang,
      });
    }
  };

  const isRefund = props.mode === 'refund';

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[2px] flex items-center justify-center p-4 print:static print:bg-transparent print:backdrop-blur-none print:p-0 print:block"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[92vh] flex flex-col arctic-card rounded-2xl overflow-hidden shadow-2xl print:max-w-none print:max-h-none print:shadow-none print:border-0 print:overflow-visible"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Controls (Hidden when printing) */}
        <div className="no-print shrink-0 px-5 py-3.5 border-b border-[#E2E8F0] dark:border-slate-700/80 bg-[#F8FAFC] dark:bg-[#0F172A] flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            {isRefund ? (
              <RotateCcw className="w-4 h-4 text-rose-600" />
            ) : (
              <FileText className="w-4 h-4 text-[#2563EB] dark:text-blue-400" />
            )}
            <p className="font-display text-sm font-bold text-[#0F172A] dark:text-slate-100">
              {isRefund
                ? 'Refund Receipt'
                : props.isReprint
                  ? 'Reprint Original Invoice'
                  : 'Customer Receipt'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div
              className="flex items-center p-0.5 rounded-lg bg-[#E2E8F0]/75 text-[11px] font-semibold"
              role="group"
              aria-label="Receipt printer paper width"
            >
              {PAPER_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handlePaperChange(opt.id)}
                  className={`px-2.5 py-1 rounded-md transition-all ${
                    paperSize === opt.id
                      ? 'bg-white dark:bg-[#111827] text-[#0F172A] dark:text-slate-100 shadow-sm'
                      : 'text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close receipt modal"
              className="p-1.5 text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white hover:bg-[#E2E8F0]/60 rounded-lg transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Shared Standard Printable Body */}
        <div className="flex-1 overflow-y-auto bg-[#F8FAFC] dark:bg-[#0F172A] p-4 sm:p-6 print:p-0 print:bg-white">
          <div
            dir={isRtl ? 'rtl' : 'ltr'}
            className={`print-only-area ${selectedPaper.printClass} ${selectedPaper.previewClass} mx-auto bg-white text-slate-900 border border-[#E2E8F0] rounded-xl p-4 sm:p-5 space-y-2.5 print:border-0 print:rounded-none print:p-1 ${
              isRtl ? 'font-urdu' : ''
            }`}
          >
            {/* 1. Shop Name, Logo, Address & Contact Details */}
            <div className="text-center border-b border-dashed border-slate-500 pb-2.5">
              {isValidLogoDataUrl(profile?.logoDataUrl) && (
                <img
                  src={profile?.logoDataUrl}
                  alt={`${profile?.shopName || 'Shop'} logo`}
                  className="w-11 h-11 mx-auto mb-1.5 rounded-md object-contain border border-slate-200 dark:border-slate-700/80 p-0.5 bg-white dark:bg-[#111827]"
                />
              )}
              <p className="font-display text-sm sm:text-base font-extrabold leading-tight uppercase tracking-wide">
                {profile?.shopName || 'DukaanAI Shop'}
              </p>
              <p className="text-[10.5px] text-slate-600 dark:text-slate-300 mt-0.5 leading-snug">
                {[profile?.address, profile?.city].filter(Boolean).join(', ') || 'Pakistan'}
              </p>
              {profile?.phone && (
                <p className="text-[10.5px] font-mono text-slate-700 dark:text-slate-200">Tel: {profile.phone}</p>
              )}
              {profile?.ntnNumber && (
                <p className="text-[10px] font-mono text-slate-600 dark:text-slate-300">NTN: {profile.ntnNumber}</p>
              )}
              {isRefund && (
                <div className="mt-2 inline-block px-3 py-0.5 border border-rose-700 text-rose-800 dark:text-rose-300 font-display text-[11px] font-bold tracking-widest uppercase">
                  REFUND RECEIPT
                </div>
              )}
            </div>

            {props.mode === 'sale' ? (() => {
              const { sale, isReprint } = props;
              const b = getSaleReceiptBreakdown(sale);
              const hasMixed = Boolean(sale.paymentSplits && sale.paymentSplits.length > 0);
              return (
                <>
                  {/* 2. Unique Invoice Code · 3. Date & Time · 4. Optional Customer Info */}
                  <div className="space-y-0.5 border-b border-dashed border-slate-500 pb-2.5">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-600 dark:text-slate-300">Invoice #:</span>
                      <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                        {sale.receiptNumber}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-600 dark:text-slate-300">Date &amp; Time:</span>
                      <span className="font-mono">{formatSaleDateTime(sale)}</span>
                    </div>
                    {sale.staffName && (
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-600 dark:text-slate-300">Cashier:</span>
                        <span className="font-medium text-right">
                          {sale.staffName}
                          {sale.employeeCode ? (
                            <span className="font-mono text-[10px] text-slate-600 dark:text-slate-300">
                              {' '}({sale.employeeCode})
                            </span>
                          ) : null}
                        </span>
                      </div>
                    )}
                    {sale.customerName && (
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-600 dark:text-slate-300">Customer:</span>
                        <span className="font-medium text-right">{sale.customerName}</span>
                      </div>
                    )}
                    {sale.customerPhone && (
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-600 dark:text-slate-300">Phone:</span>
                        <span className="font-mono">{sale.customerPhone}</span>
                      </div>
                    )}
                    {isReprint && (
                      <p className="text-[9.5px] font-mono font-bold text-slate-600 dark:text-slate-300 text-center pt-1 uppercase tracking-wider">
                        — Reprint · Original Invoice Copy —
                      </p>
                    )}
                    {sale.syncStatus && sale.syncStatus !== 'synced' && (
                      <p
                        className={`text-[9.5px] font-mono font-bold text-center mt-1 px-2 py-0.5 rounded uppercase tracking-wide border ${
                          sale.syncStatus === 'conflict' || sale.syncStatus === 'error'
                            ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-800 dark:text-rose-300 border-rose-300 dark:border-rose-500/40'
                            : 'bg-amber-50 dark:bg-amber-500/15 text-amber-900 dark:text-amber-200 border-amber-300 dark:border-amber-500/40'
                        }`}
                      >
                        {sale.syncStatus === 'conflict'
                          ? 'Saved Offline · Needs Sync Review'
                          : 'Saved Offline · Pending Sync'}
                      </p>
                    )}
                  </div>

                  {/* 5. Product Table: Description, Quantity, Rate, Amount */}
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-y border-slate-800 text-[9.5px] font-bold uppercase tracking-wide text-slate-800 dark:text-slate-100">
                        <th className="py-1 pr-1">Description</th>
                        <th className="py-1 px-1 text-center">Qty</th>
                        <th className="py-1 px-1 text-right">Rate</th>
                        <th className="py-1 pl-1 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-dotted divide-slate-300">
                      {sale.items.map((it, i) => (
                        <tr key={`${it.productId}_${i}`}>
                          <td className="py-1 pr-1 align-top font-medium leading-snug">
                            {it.name}
                          </td>
                          <td className="py-1 px-1 text-center font-mono tabular-nums align-top">
                            {it.quantity}
                          </td>
                          <td className="py-1 px-1 text-right font-mono tabular-nums align-top whitespace-nowrap">
                            {formatPkrExact(it.unitPricePkr)}
                          </td>
                          <td className="py-1 pl-1 text-right font-mono font-semibold tabular-nums align-top whitespace-nowrap">
                            {formatPkrExact(it.totalPkr)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  {/* 6. Total Items · 7. Subtotal · 8. Tax Breakdown · 9. POS Service Charges · 10-12. Discounts */}
                  <div className="border-t border-dashed border-slate-500 pt-2 space-y-0.5">
                    <div className="flex justify-between font-medium">
                      <span className="text-slate-700 dark:text-slate-200">Total Items:</span>
                      <span className="font-mono tabular-nums">
                        {b.totalLineItems} ({b.totalQuantity} qty)
                      </span>
                    </div>
                    <div className="flex justify-between pt-0.5">
                      <span className="text-slate-600 dark:text-slate-300">Subtotal:</span>
                      <span className="font-mono tabular-nums">
                        {formatPkrExact(b.subtotalPkr)}
                      </span>
                    </div>

                    {/* 8. Tax Breakdown (GST & Sales Tax only when configured / > 0) */}
                    {(b.gstPkr > 0 || b.gstRatePercent > 0) && (
                      <div className="flex justify-between">
                        <span className="text-slate-600 dark:text-slate-300">GST ({b.gstRatePercent}%):</span>
                        <span className="font-mono tabular-nums">
                          {formatPkrExact(b.gstPkr)}
                        </span>
                      </div>
                    )}
                    {(b.salesTaxPkr > 0 || b.salesTaxRatePercent > 0) && (
                      <div className="flex justify-between">
                        <span className="text-slate-600 dark:text-slate-300">
                          Sales Tax ({b.salesTaxRatePercent}%):
                        </span>
                        <span className="font-mono tabular-nums">
                          {formatPkrExact(b.salesTaxPkr)}
                        </span>
                      </div>
                    )}

                    {/* 9. Configurable POS Service Charge */}
                    {b.posServiceChargePkr > 0 && (
                      <div className="flex justify-between">
                        <span className="text-slate-600 dark:text-slate-300">{b.posServiceChargeLabel}:</span>
                        <span className="font-mono tabular-nums">
                          {formatPkrExact(b.posServiceChargePkr)}
                        </span>
                      </div>
                    )}

                    {/* 10. Rebate / Discount */}
                    <div className="flex justify-between">
                      <span className="text-slate-600 dark:text-slate-300">Rebate / Discount:</span>
                      <span className="font-mono tabular-nums">
                        {b.rebateDiscountPkr > 0
                          ? `-${formatPkrExact(b.rebateDiscountPkr)}`
                          : formatPkrExact(0)}
                      </span>
                    </div>

                    {/* 11. Credit Card Discount */}
                    {b.cardDiscountPkr > 0 && (
                      <div className="flex justify-between">
                        <span className="text-slate-600 dark:text-slate-300">Credit Card Discount:</span>
                        <span className="font-mono tabular-nums">
                          -{formatPkrExact(b.cardDiscountPkr)}
                        </span>
                      </div>
                    )}

                    {/* 12. Voucher Discount */}
                    {b.voucherDiscountPkr > 0 && (
                      <div className="flex justify-between">
                        <span className="text-slate-600 dark:text-slate-300">
                          Voucher Discount{sale.voucherCode ? ` (${sale.voucherCode})` : ''}:
                        </span>
                        <span className="font-mono tabular-nums">
                          -{formatPkrExact(b.voucherDiscountPkr)}
                        </span>
                      </div>
                    )}

                    {/* Loyalty Discount line when redeemed */}
                    {b.loyaltyDiscountPkr > 0 && (
                      <div className="flex justify-between">
                        <span className="text-slate-600 dark:text-slate-300">Loyalty Discount:</span>
                        <span className="font-mono tabular-nums">
                          -{formatPkrExact(b.loyaltyDiscountPkr)}
                        </span>
                      </div>
                    )}

                    {/* 13. Grand Total & 14. To Be Paid */}
                    <div className="flex justify-between text-xs sm:text-sm font-extrabold pt-1.5 mt-1 border-t border-slate-800">
                      <span>GRAND TOTAL:</span>
                      <span className="font-mono tabular-nums">
                        {formatPkrExact(b.grandTotalPkr)}
                      </span>
                    </div>
                    <div className="flex justify-between font-bold text-slate-900 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded-sm">
                      <span>TO BE PAID:</span>
                      <span className="font-mono tabular-nums">
                        {formatPkrExact(b.toBePaidPkr)}
                      </span>
                    </div>

                    {/* 15. Payment Received · 16. Change / Balance · 17. Payment Method */}
                    <div className="flex justify-between pt-1">
                      <span className="text-slate-600 dark:text-slate-300">Payment Received:</span>
                      <span className="font-mono font-semibold tabular-nums">
                        {formatPkrExact(b.amountReceivedPkr)}
                      </span>
                    </div>
                    {b.balanceDuePkr > 0 ? (
                      <div className="flex justify-between font-bold text-amber-800 dark:text-amber-300">
                        <span>Remaining Balance:</span>
                        <span className="font-mono tabular-nums">
                          {formatPkrExact(b.balanceDuePkr)}
                        </span>
                      </div>
                    ) : (
                      <div className="flex justify-between font-bold text-emerald-700 dark:text-emerald-300">
                        <span>Change:</span>
                        <span className="font-mono tabular-nums">
                          {formatPkrExact(b.changeDuePkr)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between pt-0.5">
                      <span className="text-slate-600 dark:text-slate-300">Payment Method:</span>
                      <span className="font-semibold text-right">
                        {hasMixed ? 'Mixed Payment' : PAYMENT_METHOD_LABELS[sale.paymentMethod]}
                      </span>
                    </div>
                    {hasMixed && sale.paymentSplits && (
                      <div className="pl-2 border-l-2 border-slate-300 dark:border-slate-600 space-y-0.5 py-0.5 text-[10px]">
                        {sale.paymentSplits.map((sp, idx) => (
                          <div key={`${sp.method}_${idx}`} className="flex justify-between text-slate-600 dark:text-slate-300">
                            <span>{PAYMENT_METHOD_LABELS[sp.method]}</span>
                            <span className="font-mono tabular-nums">
                              {formatPkrExact(sp.amountPkr)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {(sale.refundedTotalPkr ?? 0) > 0 && (
                      <div className="flex justify-between pt-1.5 mt-1 border-t border-dashed border-rose-300 dark:border-rose-500/40 text-rose-700 dark:text-rose-300 font-semibold">
                        <span>
                          Refunded ({sale.refundStatus === 'full' ? 'Full' : 'Partial'}):
                        </span>
                        <span className="font-mono tabular-nums">
                          -{formatPkrExact(sale.refundedTotalPkr ?? 0)}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Separate Rebate Details Section (when applicable) */}
                  {b.hasRebateDetails && (
                    <div className="border-t border-dashed border-slate-500 pt-2 space-y-0.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100 text-center">
                        Rebate Details
                      </p>
                      {b.rebateLines.map((rl, idx) => (
                        <div key={`${rl.label}_${idx}`} className="flex justify-between text-[10px]">
                          <span className="text-slate-600 dark:text-slate-300">{rl.label}</span>
                          <span className="font-mono font-semibold tabular-nums">
                            -{formatPkrExact(rl.amountPkr)}
                          </span>
                        </div>
                      ))}
                      {b.rebateLines.length > 1 && (
                        <div className="flex justify-between text-[10px] font-bold border-t border-dotted border-slate-400 pt-0.5">
                          <span>Total Rebate / Savings</span>
                          <span className="font-mono tabular-nums">
                            -{formatPkrExact(b.totalDiscountPkr)}
                          </span>
                        </div>
                      )}
                      {sale.rebateDetails && (
                        <p className="text-[9.5px] text-slate-600 dark:text-slate-300 pt-0.5">{sale.rebateDetails}</p>
                      )}
                    </div>
                  )}

                  {sale.loyaltyPointsRedeemed || sale.loyaltyPointsEarned ? (
                    <p className="text-[9.5px] font-mono text-slate-600 dark:text-slate-300 text-center pt-0.5">
                      {sale.loyaltyPointsRedeemed
                        ? `Redeemed: -${sale.loyaltyPointsRedeemed} pts `
                        : ''}
                      {sale.loyaltyPointsEarned ? `Earned: +${sale.loyaltyPointsEarned} pts` : ''}
                    </p>
                  ) : null}

                  {sale.notes && (
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 pt-0.5">Note: {sale.notes}</p>
                  )}

                  {/* 18. Thank-You Message */}
                  <div className="text-center border-t border-dashed border-slate-500 pt-2.5 space-y-0.5">
                    <p className="font-bold text-slate-900 dark:text-slate-100">Thank you for shopping!</p>
                    <p className="text-[10px] text-slate-600 dark:text-slate-300">Please keep your receipt.</p>
                    {profile?.receiptFooter && (
                      <p className="text-[9.5px] text-slate-500 dark:text-slate-400 pt-0.5">{profile.receiptFooter}</p>
                    )}
                  </div>
                </>
              );
            })() : (
              <>
                {/* Refund Metadata */}
                <div className="space-y-0.5 border-b border-dashed border-slate-500 pb-2.5">
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-600 dark:text-slate-300">Refund Ref:</span>
                    <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                      {props.refund.refundNumber}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-600 dark:text-slate-300">Original Invoice:</span>
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {props.refund.originalInvoiceCode}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-600 dark:text-slate-300">Refund Date:</span>
                    <span className="font-mono">
                      {props.refund.date}
                      {props.refund.timeText ? ` ${props.refund.timeText}` : ''}
                    </span>
                  </div>
                  {props.refund.staffName && (
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-600 dark:text-slate-300">Processed By:</span>
                      <span className="font-medium text-right">
                        {props.refund.staffName}
                        {props.refund.employeeCode ? (
                          <span className="font-mono text-[10px] text-slate-600 dark:text-slate-300">
                            {' '}({props.refund.employeeCode})
                          </span>
                        ) : null}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-600 dark:text-slate-300">Customer:</span>
                    <span className="font-medium text-right">{props.refund.customerName}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-600 dark:text-slate-300">Refund Reason:</span>
                    <span className="font-medium text-right">
                      {REFUND_REASON_LABELS[props.refund.reason]}
                    </span>
                  </div>
                </div>

                {/* Returned Items Table */}
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-y border-slate-800 text-[9.5px] font-bold uppercase text-slate-800 dark:text-slate-100">
                      <th className="py-1 pr-1">Description</th>
                      <th className="py-1 px-1 text-center">Qty</th>
                      <th className="py-1 px-1 text-right">Rate</th>
                      <th className="py-1 pl-1 text-right">Refund</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-dotted divide-slate-300">
                    {props.refund.items.map((it, i) => (
                      <tr key={`${it.productId}_${i}`}>
                        <td className="py-1 pr-1 align-top">
                          <span className="font-medium block">{it.name}</span>
                          <span className="text-[9px] text-slate-500 dark:text-slate-400">
                            {it.restocked ? 'Restocked to inventory' : 'Not restocked'}
                          </span>
                        </td>
                        <td className="py-1 px-1 text-center font-mono tabular-nums align-top">
                          {it.quantity}
                        </td>
                        <td className="py-1 px-1 text-right font-mono tabular-nums align-top whitespace-nowrap">
                          {formatPkrExact(it.unitPricePkr)}
                        </td>
                        <td className="py-1 pl-1 text-right font-mono font-semibold tabular-nums align-top whitespace-nowrap">
                          {formatPkrExact(it.refundAmountPkr)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {/* Refund Totals */}
                <div className="border-t border-dashed border-slate-500 pt-2.5 space-y-1">
                  <div className="flex justify-between text-sm font-bold text-rose-800 dark:text-rose-300">
                    <span>Total Refunded:</span>
                    <span className="font-mono tabular-nums">
                      {formatPkrExact(props.refund.totalRefundPkr)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600 dark:text-slate-300">Refund Method:</span>
                    <span className="font-medium">
                      {PAYMENT_METHOD_LABELS[props.refund.refundPaymentMethod]}
                    </span>
                  </div>
                  {props.refund.notes && (
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 pt-1">Notes: {props.refund.notes}</p>
                  )}
                </div>

                {/* Refund Footer */}
                <div className="text-center border-t border-dashed border-slate-500 pt-2.5 space-y-0.5">
                  <p className="font-semibold text-slate-900 dark:text-slate-100">Refund Processed</p>
                  <p className="text-[10px] text-slate-600 dark:text-slate-300">
                    Please keep this refund receipt for your records.
                  </p>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Action Buttons (Hidden when printing) */}
        <div className="no-print px-5 py-3.5 border-t border-[#E2E8F0] dark:border-slate-700/80 bg-[#F8FAFC] dark:bg-[#0F172A] flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={handleCopy}
            className="arctic-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy text'}
          </button>
          <button
            type="button"
            onClick={handleDownloadPdf}
            className="arctic-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg"
          >
            <Download className="w-3.5 h-3.5" />
            Download PDF
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="arctic-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg"
          >
            <Printer className="w-3.5 h-3.5" />
            Print Receipt ({selectedPaper.label})
          </button>
        </div>
      </div>
    </div>
  );
}
