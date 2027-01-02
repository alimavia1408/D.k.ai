import { useMemo, useState } from 'react';
import { Download, Plus, Search, Trash2 } from 'lucide-react';
import {
  EXPENSE_CATEGORIES,
  exportRowsToCsv,
  formatPkr,
  LIMITS,
  PAYMENT_METHOD_LABELS,
  SALE_CATEGORIES,
  todayIsoDate,
  type PaymentMethod,
  type TransactionRecord,
  type TransactionType,
} from '../types';

interface LedgerViewProps {
  mode: TransactionType; // 'sale' or 'expense'
  transactions: TransactionRecord[];
  onAdd: (payload: {
    type: TransactionType;
    title: string;
    category: string;
    amountPkr: number;
    paymentMethod: PaymentMethod;
    date: string;
    notes: string;
  }) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

export function LedgerView({ mode, transactions, onAdd, onDelete }: LedgerViewProps) {
  const categories = mode === 'sale' ? SALE_CATEGORIES : EXPENSE_CATEGORIES;
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState(categories[0]);
  const [amountInput, setAmountInput] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [date, setDate] = useState(todayIsoDate());
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions
      .filter((tx) => tx.type === mode)
      .filter((tx) => {
        if (fromDate && tx.date < fromDate) return false;
        if (toDate && tx.date > toDate) return false;
        if (
          q &&
          !tx.title.toLowerCase().includes(q) &&
          !tx.category.toLowerCase().includes(q) &&
          !tx.notes.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      });
  }, [transactions, mode, search, fromDate, toDate]);

  const totalPkr = filtered.reduce((sum, tx) => sum + tx.amountPkr, 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const amount = Number(amountInput);
    if (!title.trim()) {
      setError('Please enter a description.');
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0 || amount > LIMITS.maxAmountPkr) {
      setError('Please enter a valid positive PKR amount.');
      return;
    }
    setSaving(true);
    try {
      await onAdd({
        type: mode,
        title: title.trim().slice(0, LIMITS.titleMax),
        category: categories.includes(category) ? category : categories[0],
        amountPkr: amount,
        paymentMethod,
        date,
        notes: notes.trim().slice(0, LIMITS.notesMax),
      });
      setTitle('');
      setAmountInput('');
      setNotes('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save entry.');
    } finally {
      setSaving(false);
    }
  };

  const handleExport = () => {
    exportRowsToCsv(
      `dukaanai-${mode}s-${todayIsoDate()}.csv`,
      ['Date', 'Title', 'Category', 'Payment Method', 'Amount (PKR)', 'Notes'],
      filtered.map((tx) => [
        tx.date,
        tx.title,
        tx.category,
        PAYMENT_METHOD_LABELS[tx.paymentMethod],
        String(tx.amountPkr),
        tx.notes,
      ])
    );
  };

  const handleDelete = async (id: string) => {
    setActionError(null);
    try {
      await onDelete(id);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : `Could not delete ${mode} entry.`);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold text-[#2563EB] dark:text-blue-400 tracking-wide">Financial ledger</p>
          <h1 className="font-display text-xl sm:text-2xl font-bold tracking-[-0.02em] text-[#0F172A] dark:text-slate-100">
            {mode === 'sale' ? 'Sales' : 'Expenses'}
          </h1>
          <p className="text-xs sm:text-sm text-[#64748B] dark:text-slate-400 mt-0.5">
            {mode === 'sale'
              ? 'Includes all POS checkouts plus manual sales recorded in PKR.'
              : 'Record stock purchases, rent, utilities, salaries, and delivery costs.'}
          </p>
        </div>
        <button
          type="button"
          onClick={handleExport}
          disabled={filtered.length === 0}
          className="arctic-btn-secondary inline-flex items-center gap-2 px-4 py-2 text-sm font-medium disabled:opacity-45 rounded-xl whitespace-nowrap self-start sm:self-auto"
        >
          <Download className="w-4 h-4" />
          Export CSV
        </button>
      </div>

      {/* Add form */}
      <form onSubmit={handleSubmit} className="arctic-card rounded-2xl p-6 space-y-4">
        <h2 className="font-display text-base font-semibold text-[#0F172A] dark:text-slate-100">
          {mode === 'sale' ? 'Add manual sale' : 'Record new expense'}
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <input
            type="text"
            required
            maxLength={LIMITS.titleMax}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={mode === 'sale' ? 'Sale description' : 'Expense description'}
            className="arctic-input lg:col-span-2 px-3.5 py-2.5 text-sm rounded-xl"
          />
          <input
            type="number"
            required
            min={1}
            step="any"
            max={LIMITS.maxAmountPkr}
            value={amountInput}
            onChange={(e) => setAmountInput(e.target.value)}
            placeholder="Amount (PKR)"
            className="arctic-input px-3.5 py-2.5 text-sm font-mono rounded-xl"
          />
          <select
            value={categories.includes(category) ? category : categories[0]}
            onChange={(e) => setCategory(e.target.value)}
            className="arctic-input px-3 py-2.5 text-sm rounded-xl"
          >
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
            className="arctic-input px-3 py-2.5 text-sm rounded-xl"
          >
            {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((k) => (
              <option key={k} value={k}>
                {PAYMENT_METHOD_LABELS[k]}
              </option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <input
            type="date"
            required
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="arctic-input px-3.5 py-2.5 text-sm font-mono rounded-xl"
          />
          <input
            type="text"
            maxLength={LIMITS.notesMax}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional note..."
            className="arctic-input lg:col-span-3 px-3.5 py-2.5 text-sm rounded-xl"
          />
          <button
            type="submit"
            disabled={saving}
            className="arctic-btn-primary inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold disabled:opacity-60 rounded-xl whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            {saving ? 'Saving...' : mode === 'sale' ? 'Add sale' : 'Add expense'}
          </button>
        </div>
        {error && (
          <p className="text-sm text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 rounded-xl px-4 py-2">
            {error}
          </p>
        )}
      </form>

      {/* Filters & Total */}
      <div className="arctic-card rounded-2xl overflow-hidden">
        <div className="p-4 border-b border-[#E2E8F0] dark:border-slate-700/80 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-[#64748B] dark:text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={`Search ${mode}s...`}
                className="arctic-input w-full pl-9 pr-3 py-2 text-xs rounded-xl"
              />
            </div>
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                aria-label="From date"
                className="arctic-input flex-1 min-w-0 sm:flex-none px-2.5 py-2 text-xs font-mono rounded-xl"
              />
              <span className="text-xs text-[#64748B] dark:text-slate-400 shrink-0">to</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                aria-label="To date"
                className="arctic-input flex-1 min-w-0 sm:flex-none px-2.5 py-2 text-xs font-mono rounded-xl"
              />
            </div>
          </div>
          <div className="text-sm font-semibold">
            <span className="text-[#64748B] dark:text-slate-400 text-xs font-normal mr-2">
              Filtered total ({filtered.length}):
            </span>
            <span
              className={`font-mono tabular-nums ${
                mode === 'sale' ? 'text-[#2563EB] dark:text-blue-400' : 'text-rose-700 dark:text-rose-300'
              }`}
            >
              {formatPkr(totalPkr)}
            </span>
          </div>
        </div>

        {actionError && (
          <div className="mx-4 mt-4 flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl text-sm bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 text-rose-800 dark:text-rose-300">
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

        {fromDate && toDate && fromDate > toDate && (
          <div className="mx-4 mt-4 px-4 py-2.5 rounded-xl text-xs bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/35 text-amber-800 dark:text-amber-300">
            Start date is after end date. Swap the dates to view matching entries.
          </div>
        )}

        {filtered.length === 0 ? (
          <div className="py-12 px-6 text-center text-sm text-[#64748B] dark:text-slate-400">
            No {mode} entries match the current filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[660px] text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E2E8F0] dark:border-slate-700/80 text-xs font-semibold text-[#475569] dark:text-slate-300 bg-[#F8FAFC] dark:bg-[#0F172A]">
                  <th className="py-3 px-5">Date</th>
                  <th className="py-3 px-4">Description</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Payment</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-5 text-right w-16">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-800 text-sm">
                {filtered.map((tx) => (
                  <tr key={tx.id} className="hover:bg-[#F8FAFC] dark:hover:bg-slate-800 transition-colors">
                    <td className="py-3 px-5 font-mono text-xs text-[#64748B] dark:text-slate-400 whitespace-nowrap tabular-nums">
                      {tx.date}
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-[#0F172A] dark:text-slate-100">{tx.title}</p>
                      {tx.notes && <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">{tx.notes}</p>}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#475569] dark:text-slate-300 whitespace-nowrap">
                      {tx.category}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#64748B] dark:text-slate-400 whitespace-nowrap">
                      {PAYMENT_METHOD_LABELS[tx.paymentMethod]}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono font-semibold whitespace-nowrap tabular-nums ${
                        mode === 'sale' ? 'text-[#2563EB] dark:text-blue-400' : 'text-rose-700 dark:text-rose-300'
                      }`}
                    >
                      {formatPkr(tx.amountPkr)}
                    </td>
                    <td className="py-3 px-5 text-right">
                      <button
                        type="button"
                        onClick={() => void handleDelete(tx.id)}
                        aria-label={`Delete ${tx.title}`}
                        className="p-2 text-[#64748B] dark:text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/20 rounded-lg transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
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
