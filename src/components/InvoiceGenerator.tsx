import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Plus, Printer, Trash2 } from 'lucide-react';
import { isValidLogoDataUrl } from './ShopLogoUploader';
import {
  formatPkr,
  LIMITS,
  PAYMENT_METHOD_LABELS,
  todayIsoDate,
  type CustomerRecord,
  type InvoiceLineItem,
  type InvoiceRecord,
  type InvoiceStatus,
  type PaymentMethod,
  type ShopProfile,
} from '../types';

interface InvoiceGeneratorProps {
  profile: ShopProfile | null;
  customers: CustomerRecord[];
  invoices: InvoiceRecord[];
  onCreateInvoice: (payload: {
    invoiceNumber: string;
    customerId?: string;
    customerName: string;
    customerPhone: string;
    customerAddress: string;
    items: InvoiceLineItem[];
    subtotalPkr: number;
    discountPkr: number;
    taxPkr: number;
    deliveryPkr: number;
    totalPkr: number;
    status: 'unpaid' | 'paid';
    paymentMethod: PaymentMethod;
    issueDate: string;
    notes: string;
  }) => Promise<void>;
  onUpdateStatus: (invoice: InvoiceRecord, nextStatus: InvoiceStatus) => Promise<void>;
  onDeleteInvoice: (id: string) => Promise<void>;
}

function makeInvoiceNumber(existingInvoices: InvoiceRecord[]): string {
  const year = new Date().getFullYear();
  const maxSeq = existingInvoices.reduce((max, inv) => {
    const m = new RegExp(`^INV-${year}-(\\d+)$`).exec(inv.invoiceNumber);
    return m ? Math.max(max, Number(m[1]) || 0) : max;
  }, 0);
  return `INV-${year}-${String(maxSeq + 1).padStart(3, '0')}`;
}

export function InvoiceGenerator({
  profile,
  customers,
  invoices,
  onCreateInvoice,
  onUpdateStatus,
  onDeleteInvoice,
}: InvoiceGeneratorProps) {
  const userEditedInvNoRef = useRef(false);
  const userEditedNotesRef = useRef(false);

  const [invoiceNumber, setInvoiceNumber] = useState(() => makeInvoiceNumber(invoices));
  const [issueDate, setIssueDate] = useState(todayIsoDate());
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [items, setItems] = useState<{ name: string; qty: string; price: string }[]>([
    { name: '', qty: '1', price: '' },
  ]);
  const [discountInput, setDiscountInput] = useState('0');
  const [deliveryInput, setDeliveryInput] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [status, setStatus] = useState<'unpaid' | 'paid'>('unpaid');
  const [notes, setNotes] = useState(profile?.deliveryNote ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [viewingInvoice, setViewingInvoice] = useState<InvoiceRecord | null>(null);

  // Keep auto invoice number & default note synced when Firestore finishes loading
  useEffect(() => {
    if (!userEditedInvNoRef.current) {
      setInvoiceNumber(makeInvoiceNumber(invoices));
    }
  }, [invoices]);

  useEffect(() => {
    if (!userEditedNotesRef.current && profile?.deliveryNote) {
      setNotes(profile.deliveryNote);
    }
  }, [profile?.deliveryNote]);

  const taxRatePercent = Math.max(0, Math.min(50, Number(profile?.taxRatePercent ?? 0)));

  const handleCustomerPick = (id: string) => {
    setSelectedCustomerId(id);
    const found = customers.find((c) => c.id === id);
    if (found) {
      setCustomerName(found.name);
      setCustomerPhone(found.phone);
    }
  };

  const computedItems: InvoiceLineItem[] = useMemo(() => {
    return items.map((it) => {
      const q = Math.max(0, Number(it.qty) || 0);
      const p = Math.max(0, Number(it.price) || 0);
      return { name: it.name.trim(), quantity: q, unitPricePkr: p, totalPkr: q * p };
    });
  }, [items]);

  const subtotalPkr = Math.round(
    computedItems.reduce((sum, it) => sum + it.totalPkr, 0) * 100
  ) / 100;
  const discountPkr = Math.round(
    Math.min(subtotalPkr, Math.max(0, Number(discountInput) || 0)) * 100
  ) / 100;
  const taxableBase = Math.max(0, subtotalPkr - discountPkr);
  const taxPkr = Math.round((taxableBase * taxRatePercent) / 100);
  const deliveryPkr = Math.round(Math.max(0, Number(deliveryInput) || 0) * 100) / 100;
  const totalPkr = Math.round(Math.max(0, taxableBase + taxPkr + deliveryPkr) * 100) / 100;

  const updateItem = (idx: number, field: 'name' | 'qty' | 'price', val: string) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, [field]: val } : it)));
  };

  const addItem = () => {
    if (items.length >= LIMITS.maxItemsPerInvoice) return;
    setItems((prev) => [...prev, { name: '', qty: '1', price: '' }]);
  };

  const removeItem = (idx: number) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const buildWhatsappSummary = (inv: {
    invoiceNumber: string;
    customerName: string;
    issueDate: string;
    items: InvoiceLineItem[];
    subtotalPkr: number;
    discountPkr: number;
    taxPkr?: number;
    deliveryPkr: number;
    totalPkr: number;
    status: InvoiceStatus;
    paymentMethod: PaymentMethod;
    notes: string;
  }) => {
    const shop = profile?.shopName || 'DukaanAI Shop';
    return [
      `*${shop} — Invoice ${inv.invoiceNumber}*`,
      `Date: ${inv.issueDate}`,
      `Customer: ${inv.customerName}`,
      '',
      ...inv.items.map(
        (it) => `- ${it.name} (${it.quantity} x ${formatPkr(it.unitPricePkr)}) = ${formatPkr(it.totalPkr)}`
      ),
      '',
      `Subtotal: ${formatPkr(inv.subtotalPkr)}`,
      inv.discountPkr > 0 ? `Discount: -${formatPkr(inv.discountPkr)}` : '',
      inv.taxPkr && inv.taxPkr > 0 ? `Tax: ${formatPkr(inv.taxPkr)}` : '',
      inv.deliveryPkr > 0 ? `Delivery: ${formatPkr(inv.deliveryPkr)}` : '',
      `*Total: ${formatPkr(inv.totalPkr)}*`,
      `Payment: ${PAYMENT_METHOD_LABELS[inv.paymentMethod]} (${inv.status.toUpperCase()})`,
      inv.notes ? `\nNote: ${inv.notes}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  };

  const handleCopy = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
    } catch {
      setError('Could not copy automatically.');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanedNo = invoiceNumber.trim().replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, LIMITS.invoiceNumberMax);
    if (!cleanedNo) {
      setError('Please enter a valid invoice number.');
      return;
    }
    if (!customerName.trim()) {
      setError('Please enter the customer name.');
      return;
    }
    const validItems = computedItems
      .filter((it) => it.name && it.quantity > 0)
      .map((it) => ({
        name: it.name.slice(0, LIMITS.itemNameMax),
        quantity: it.quantity,
        unitPricePkr: it.unitPricePkr,
        totalPkr: it.totalPkr,
      }));
    if (validItems.length === 0) {
      setError('Add at least one item with name and quantity.');
      return;
    }
    if (
      subtotalPkr > LIMITS.maxAmountPkr ||
      deliveryPkr > LIMITS.maxAmountPkr ||
      totalPkr > LIMITS.maxAmountPkr
    ) {
      setError(`Invoice amounts cannot exceed ${formatPkr(LIMITS.maxAmountPkr)}.`);
      return;
    }
    setSaving(true);
    try {
      await onCreateInvoice({
        invoiceNumber: cleanedNo,
        customerId: selectedCustomerId || undefined,
        customerName: customerName.trim().slice(0, LIMITS.customerNameMax),
        customerPhone: customerPhone.trim().slice(0, LIMITS.phoneMax),
        customerAddress: customerAddress.trim().slice(0, LIMITS.customerAddressMax),
        items: validItems,
        subtotalPkr,
        discountPkr,
        taxPkr,
        deliveryPkr,
        totalPkr,
        status,
        paymentMethod,
        issueDate,
        notes: notes.trim().slice(0, LIMITS.notesMax),
      });
      userEditedInvNoRef.current = false;
      setSelectedCustomerId('');
      setCustomerName('');
      setCustomerPhone('');
      setCustomerAddress('');
      setItems([{ name: '', qty: '1', price: '' }]);
      setDiscountInput('0');
      setInvoiceNumber(makeInvoiceNumber(invoices));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save invoice.');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (inv: InvoiceRecord, nextStatus: InvoiceStatus) => {
    setActionError(null);
    try {
      await onUpdateStatus(inv, nextStatus);
      if (viewingInvoice?.id === inv.id) {
        setViewingInvoice({ ...inv, status: nextStatus });
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not update invoice status.');
    }
  };

  const handleDelete = async (inv: InvoiceRecord) => {
    setActionError(null);
    try {
      await onDeleteInvoice(inv.id);
      if (viewingInvoice?.id === inv.id) {
        setViewingInvoice(null);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not delete invoice.');
    }
  };

  const preview = viewingInvoice ?? {
    invoiceNumber: invoiceNumber || 'INV-PREVIEW',
    customerName: customerName || 'Customer Name',
    customerPhone,
    customerAddress,
    items: computedItems.filter((it) => it.name || it.unitPricePkr > 0),
    subtotalPkr,
    discountPkr,
    taxPkr,
    deliveryPkr,
    totalPkr,
    status,
    paymentMethod,
    issueDate,
    notes,
  };

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold text-[#2563EB] dark:text-blue-400 tracking-wide">Billing</p>
          <h1 className="font-display text-xl sm:text-2xl font-bold tracking-[-0.02em] text-[#0F172A] dark:text-slate-100">
            Invoices
          </h1>
          <p className="text-sm text-[#64748B] dark:text-slate-400 mt-1">
            Build printable PKR invoices with discounts, tax, delivery charges, and payment status.
          </p>
        </div>
        {viewingInvoice && (
          <button
            type="button"
            onClick={() => setViewingInvoice(null)}
            className="px-4 py-2 text-xs font-medium text-[#1D4ED8] dark:text-blue-400 bg-[#EFF6FF] dark:bg-blue-500/15 hover:bg-[#DBEAFE] border border-[#BFDBFE] dark:border-blue-500/35 rounded-xl whitespace-nowrap transition-colors"
          >
            Back to draft builder
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSave}
          className="no-print xl:col-span-6 arctic-card rounded-2xl p-6 space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1">Invoice #</label>
              <input
                type="text"
                required
                maxLength={LIMITS.invoiceNumberMax}
                value={invoiceNumber}
                onChange={(e) => {
                  userEditedInvNoRef.current = true;
                  setInvoiceNumber(e.target.value);
                }}
                className="arctic-input w-full px-3.5 py-2 text-sm font-mono rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1">Issue date</label>
              <input
                type="date"
                required
                value={issueDate}
                onChange={(e) => setIssueDate(e.target.value)}
                className="arctic-input w-full px-3.5 py-2 text-sm font-mono rounded-xl"
              />
            </div>
          </div>

          {customers.length > 0 && (
            <div>
              <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1">
                Select saved customer (optional)
              </label>
              <select
                value={selectedCustomerId}
                onChange={(e) => handleCustomerPick(e.target.value)}
                className="arctic-input w-full px-3 py-2 text-sm rounded-xl"
              >
                <option value="">Manual entry</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.phone ? `(${c.phone})` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1">Customer name</label>
              <input
                type="text"
                required
                maxLength={LIMITS.customerNameMax}
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="e.g. Ayesha Khan"
                className="arctic-input w-full px-3.5 py-2 text-sm rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1">Phone (optional)</label>
              <input
                type="text"
                maxLength={LIMITS.phoneMax}
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="0301-9876543"
                className="arctic-input w-full px-3.5 py-2 text-sm font-mono rounded-xl"
              />
            </div>
          </div>

          <input
            type="text"
            maxLength={LIMITS.customerAddressMax}
            value={customerAddress}
            onChange={(e) => setCustomerAddress(e.target.value)}
            placeholder="Delivery address / city (optional)"
            className="arctic-input w-full px-3.5 py-2 text-sm rounded-xl"
          />

          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-[#475569] dark:text-slate-300">Line items</label>
              <button
                type="button"
                onClick={addItem}
                disabled={items.length >= LIMITS.maxItemsPerInvoice}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#2563EB] dark:text-blue-400 hover:underline"
              >
                <Plus className="w-3.5 h-3.5" /> Add item
              </button>
            </div>
            {items.map((it, idx) => (
              <div
                key={idx}
                className="grid grid-cols-12 gap-2 items-center p-2.5 sm:p-0 rounded-xl sm:rounded-none bg-[#F8FAFC] dark:bg-[#0F172A] sm:bg-transparent border border-[#E2E8F0] dark:border-slate-700/80 sm:border-0"
              >
                <input
                  type="text"
                  placeholder="Item name"
                  maxLength={LIMITS.itemNameMax}
                  value={it.name}
                  onChange={(e) => updateItem(idx, 'name', e.target.value)}
                  className="arctic-input col-span-12 sm:col-span-6 px-3 py-2 text-sm rounded-xl"
                />
                <input
                  type="number"
                  min={1}
                  placeholder="Qty"
                  value={it.qty}
                  onChange={(e) => updateItem(idx, 'qty', e.target.value)}
                  className="arctic-input col-span-3 sm:col-span-2 px-2 py-2 text-sm font-mono text-center rounded-xl"
                />
                <input
                  type="number"
                  min={0}
                  placeholder="PKR"
                  value={it.price}
                  onChange={(e) => updateItem(idx, 'price', e.target.value)}
                  className="arctic-input col-span-7 sm:col-span-3 px-2.5 py-2 text-sm font-mono text-right rounded-xl"
                />
                <button
                  type="button"
                  onClick={() => removeItem(idx)}
                  disabled={items.length <= 1}
                  aria-label="Remove line item"
                  className="col-span-2 sm:col-span-1 flex justify-center p-2 text-[#64748B] dark:text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/20 rounded-lg disabled:opacity-30 transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-[#475569] dark:text-slate-300 mb-1">Discount</label>
              <input
                type="number"
                min={0}
                value={discountInput}
                onChange={(e) => setDiscountInput(e.target.value)}
                className="arctic-input w-full px-3 py-2 text-sm font-mono rounded-xl"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#475569] dark:text-slate-300 mb-1">Delivery</label>
              <input
                type="number"
                min={0}
                value={deliveryInput}
                onChange={(e) => setDeliveryInput(e.target.value)}
                className="arctic-input w-full px-3 py-2 text-sm font-mono rounded-xl"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#475569] dark:text-slate-300 mb-1">Method</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                className="arctic-input w-full px-2 py-2 text-xs rounded-xl"
              >
                {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((k) => (
                  <option key={k} value={k}>
                    {PAYMENT_METHOD_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#475569] dark:text-slate-300 mb-1">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as 'unpaid' | 'paid')}
                className="arctic-input w-full px-2 py-2 text-xs rounded-xl"
              >
                <option value="unpaid">Unpaid</option>
                <option value="paid">Paid</option>
              </select>
            </div>
          </div>

          <textarea
            rows={2}
            maxLength={LIMITS.notesMax}
            value={notes}
            onChange={(e) => {
              userEditedNotesRef.current = true;
              setNotes(e.target.value);
            }}
            placeholder="Invoice note or exchange policy..."
            className="arctic-input w-full px-3.5 py-2 text-xs rounded-xl resize-none"
          />

          {error && (
            <p className="text-sm text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 rounded-xl px-4 py-2.5">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={saving}
            className="arctic-btn-primary w-full py-3 text-sm font-semibold disabled:opacity-60 rounded-xl"
          >
            {saving ? 'Saving invoice...' : `Save invoice (${formatPkr(totalPkr)})`}
          </button>
        </form>

        {/* Print preview */}
        <div className="xl:col-span-6 space-y-3">
          <div className="no-print flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => handleCopy(buildWhatsappSummary(preview), 'inv-preview')}
              className="arctic-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg"
            >
              {copiedId === 'inv-preview' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedId === 'inv-preview' ? 'Copied' : 'Copy WhatsApp text'}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="arctic-btn-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg"
            >
              <Printer className="w-3.5 h-3.5" />
              Print / PDF
            </button>
          </div>

          <div className="print-only-area arctic-card bg-[#FFFFFF] text-[#0F172A] rounded-2xl p-7 sm:p-9 space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-[#E2E8F0] dark:border-slate-700/80">
              <div className="flex items-start gap-3 min-w-0">
                {isValidLogoDataUrl(profile?.logoDataUrl) && (
                  <img
                    src={profile?.logoDataUrl}
                    alt={`${profile?.shopName || 'Shop'} logo`}
                    className="w-12 h-12 rounded-lg object-contain border border-[#E2E8F0] dark:border-slate-700/80 p-0.5 shrink-0 bg-white dark:bg-[#111827]"
                  />
                )}
                <div className="min-w-0">
                  <h2 className="font-display text-xl font-bold text-[#0F172A] dark:text-slate-100">
                    {profile?.shopName || 'DukaanAI Shop'}
                  </h2>
                  <p className="text-xs text-[#64748B] dark:text-slate-400 mt-1">
                    {[profile?.address, profile?.city, profile?.phone].filter(Boolean).join(' · ') || 'Pakistan'}
                  </p>
                  {profile?.ntnNumber && (
                    <p className="text-[11px] font-mono text-[#64748B] dark:text-slate-400 mt-0.5">
                      NTN: {profile.ntnNumber}
                    </p>
                  )}
                </div>
              </div>
              <div className="text-left sm:text-right">
                <p className="font-mono text-sm font-semibold text-[#0F172A] dark:text-slate-100">{preview.invoiceNumber}</p>
                <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5 tabular-nums">{preview.issueDate}</p>
                <p
                  className={`text-xs font-semibold mt-1 capitalize ${
                    preview.status === 'paid'
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : preview.status === 'cancelled'
                        ? 'text-rose-700 dark:text-rose-300'
                        : 'text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {preview.status}
                </p>
              </div>
            </div>

            <div className="text-sm">
              <p className="text-xs text-[#64748B] dark:text-slate-400">Billed to</p>
              <p className="font-semibold text-[#0F172A] dark:text-slate-100 mt-0.5">{preview.customerName}</p>
              {preview.customerPhone && (
                <p className="text-xs font-mono text-[#475569] dark:text-slate-300">{preview.customerPhone}</p>
              )}
              {preview.customerAddress && (
                <p className="text-xs text-[#475569] dark:text-slate-300">{preview.customerAddress}</p>
              )}
            </div>

            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-[#E2E8F0] dark:border-slate-700/80 text-xs font-medium text-[#64748B] dark:text-slate-400">
                  <th className="py-2 text-left">Item</th>
                  <th className="py-2 text-center w-14">Qty</th>
                  <th className="py-2 text-right w-24">Price</th>
                  <th className="py-2 text-right w-24">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9] dark:divide-slate-800">
                {preview.items.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-5 text-center text-xs text-[#64748B] dark:text-slate-400">
                      Add items to preview your invoice.
                    </td>
                  </tr>
                ) : (
                  preview.items.map((it, i) => (
                    <tr key={i}>
                      <td className="py-2 text-[#1E293B] dark:text-slate-100">{it.name || 'Item'}</td>
                      <td className="py-2 text-center font-mono text-[#475569] dark:text-slate-300 tabular-nums">
                        {it.quantity}
                      </td>
                      <td className="py-2 text-right font-mono text-[#475569] dark:text-slate-300 tabular-nums">
                        {formatPkr(it.unitPricePkr)}
                      </td>
                      <td className="py-2 text-right font-mono font-semibold text-[#0F172A] dark:text-slate-100 tabular-nums">
                        {formatPkr(it.totalPkr)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>

            <div className="pt-4 border-t border-[#E2E8F0] dark:border-slate-700/80 flex flex-col items-end space-y-1 text-sm">
              <div className="w-full max-w-xs flex justify-between text-[#475569] dark:text-slate-300">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums">{formatPkr(preview.subtotalPkr)}</span>
              </div>
              {preview.discountPkr > 0 && (
                <div className="w-full max-w-xs flex justify-between text-[#475569] dark:text-slate-300">
                  <span>Discount</span>
                  <span className="font-mono tabular-nums">-{formatPkr(preview.discountPkr)}</span>
                </div>
              )}
              {(preview.taxPkr ?? 0) > 0 && (() => {
                const previewTaxable = Math.max(0, preview.subtotalPkr - preview.discountPkr);
                const displayTaxRate = viewingInvoice
                  ? previewTaxable > 0
                    ? Math.round(((preview.taxPkr ?? 0) / previewTaxable) * 1000) / 10
                    : 0
                  : taxRatePercent;
                return (
                  <div className="w-full max-w-xs flex justify-between text-[#475569] dark:text-slate-300">
                    <span>Tax{displayTaxRate > 0 ? ` (${displayTaxRate}%)` : ''}</span>
                    <span className="font-mono tabular-nums">{formatPkr(preview.taxPkr ?? 0)}</span>
                  </div>
                );
              })()}
              {preview.deliveryPkr > 0 && (
                <div className="w-full max-w-xs flex justify-between text-[#475569] dark:text-slate-300">
                  <span>Delivery</span>
                  <span className="font-mono tabular-nums">{formatPkr(preview.deliveryPkr)}</span>
                </div>
              )}
              <div className="w-full max-w-xs flex justify-between pt-2 border-t border-[#CBD5E1] dark:border-slate-700 text-base font-bold text-[#0F172A] dark:text-slate-100">
                <span>Total (PKR)</span>
                <span className="font-mono text-[#2563EB] dark:text-blue-400 tabular-nums">
                  {formatPkr(preview.totalPkr)}
                </span>
              </div>
              <p className="text-xs text-[#64748B] dark:text-slate-400 pt-1">
                {PAYMENT_METHOD_LABELS[preview.paymentMethod]}
              </p>
            </div>

            {preview.notes && (
              <p className="text-xs text-[#64748B] dark:text-slate-400 pt-3 border-t border-[#F1F5F9] dark:border-slate-800">
                {preview.notes}
              </p>
            )}
            {profile?.receiptFooter && (
              <p className="text-xs text-center text-[#64748B] dark:text-slate-400 pt-2 border-t border-dashed border-[#E2E8F0] dark:border-slate-700/80">
                {profile.receiptFooter}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Saved Invoices */}
      <section className="no-print arctic-card rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E2E8F0] dark:border-slate-700/80">
          <h2 className="font-display text-base font-semibold text-[#0F172A] dark:text-slate-100">
            Saved invoices ({invoices.length})
          </h2>
        </div>
        {actionError && (
          <div className="mx-5 mt-4 flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl text-sm bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 text-rose-800 dark:text-rose-300">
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
        {invoices.length === 0 ? (
          <div className="py-10 text-center text-sm text-[#64748B] dark:text-slate-400">No invoices saved yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E2E8F0] dark:border-slate-700/80 text-xs font-semibold text-[#475569] dark:text-slate-300 bg-[#F8FAFC] dark:bg-[#0F172A]">
                  <th className="py-3 px-5">Invoice #</th>
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Total</th>
                  <th className="py-3 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-800 text-sm">
                {invoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-[#F8FAFC] dark:hover:bg-slate-800 transition-colors">
                    <td className="py-3 px-5 font-mono text-xs font-medium text-[#0F172A] dark:text-slate-100 whitespace-nowrap">
                      {inv.invoiceNumber}
                    </td>
                    <td className="py-3 px-4 text-[#1E293B] dark:text-slate-100">{inv.customerName}</td>
                    <td className="py-3 px-4 font-mono text-xs text-[#64748B] dark:text-slate-400 whitespace-nowrap tabular-nums">
                      {inv.issueDate}
                    </td>
                    <td className="py-3 px-4 text-xs font-semibold capitalize">
                      <span
                        className={
                          inv.status === 'paid'
                            ? 'text-emerald-700'
                            : inv.status === 'cancelled'
                              ? 'text-rose-700'
                              : 'text-amber-700'
                        }
                      >
                        {inv.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold text-[#2563EB] dark:text-blue-400 tabular-nums whitespace-nowrap">
                      {formatPkr(inv.totalPkr)}
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap text-xs font-medium">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setViewingInvoice(inv)}
                          className="text-[#2563EB] dark:text-blue-400 hover:underline"
                        >
                          View
                        </button>
                        {inv.status === 'unpaid' && (
                          <>
                            <span className="text-[#CBD5E1]">·</span>
                            <button
                              type="button"
                              onClick={() => void handleStatusChange(inv, 'paid')}
                              className="text-emerald-700 dark:text-emerald-300 hover:underline"
                            >
                              Paid
                            </button>
                            <span className="text-[#CBD5E1]">·</span>
                            <button
                              type="button"
                              onClick={() => void handleStatusChange(inv, 'cancelled')}
                              className="text-rose-700 dark:text-rose-300 hover:underline"
                            >
                              Cancel
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleDelete(inv)}
                          aria-label={`Delete ${inv.invoiceNumber}`}
                          className="p-2 text-[#64748B] dark:text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/20 rounded-lg ml-0.5 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
