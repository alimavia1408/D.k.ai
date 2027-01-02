import { useMemo, useState } from 'react';
import { AlertTriangle, ArrowDownUp, PackagePlus, Search, X } from 'lucide-react';
import {
  formatPkr,
  LIMITS,
  type InventoryChangeType,
  type InventoryMovementRecord,
  type ProductRecord,
  type ShopProfile,
} from '../types';

interface InventoryViewProps {
  profile: ShopProfile | null;
  products: ProductRecord[];
  movements: InventoryMovementRecord[];
  onAdjustStock: (params: {
    product: ProductRecord;
    changeType: 'restock' | 'adjustment' | 'return';
    delta: number;
    note: string;
  }) => Promise<void>;
}

const CHANGE_TYPE_LABELS: Record<InventoryChangeType, string> = {
  sale: 'POS Sale',
  restock: 'Restock',
  purchase: 'Purchase Order',
  adjustment: 'Adjustment',
  initial: 'Opening Stock',
  return: 'Return',
};

export function InventoryView({
  profile,
  products,
  movements,
  onAdjustStock,
}: InventoryViewProps) {
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'low' | 'out'>('all');
  const [movementFilter, setMovementFilter] = useState<'all' | InventoryChangeType>('all');
  const [adjustTarget, setAdjustTarget] = useState<ProductRecord | null>(null);
  const [adjustType, setAdjustType] = useState<'restock' | 'adjustment' | 'return'>('restock');
  const [qtyInput, setQtyInput] = useState('10');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (filterMode === 'low' && p.quantity > p.lowStockThreshold) return false;
      if (filterMode === 'out' && p.quantity > 0) return false;
      if (!q) return true;
      return p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q);
    });
  }, [products, search, filterMode]);

  const filteredMovements = useMemo(() => {
    const q = search.trim().toLowerCase();
    return movements.filter((m) => {
      if (movementFilter !== 'all' && m.changeType !== movementFilter) return false;
      if (!q) return true;
      return (
        m.productName.toLowerCase().includes(q) ||
        m.sku.toLowerCase().includes(q) ||
        m.note.toLowerCase().includes(q) ||
        m.referenceId.toLowerCase().includes(q)
      );
    });
  }, [movements, movementFilter, search]);

  const summary = useMemo(() => {
    const lowCount = products.filter((p) => p.quantity <= p.lowStockThreshold && p.quantity > 0).length;
    const outCount = products.filter((p) => p.quantity <= 0).length;
    const totalUnits = products.reduce((sum, p) => sum + Math.max(0, p.quantity), 0);
    const totalValue = products.reduce((sum, p) => sum + Math.max(0, p.quantity) * p.purchasePricePkr, 0);
    return { lowCount, outCount, totalUnits, totalValue };
  }, [products]);

  const openAdjust = (p: ProductRecord, type: 'restock' | 'adjustment' | 'return') => {
    setAdjustTarget(p);
    setAdjustType(type);
    setQtyInput(type === 'restock' ? '10' : '1');
    setNote('');
    setError(null);
  };

  const handleAdjustSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget) return;
    setError(null);
    const raw = Number(qtyInput);
    if (!Number.isFinite(raw) || raw === 0) {
      setError('Enter a non-zero quantity change.');
      return;
    }
    const delta = adjustType === 'restock' || adjustType === 'return' ? Math.abs(raw) : raw;
    const nextQty = adjustTarget.quantity + delta;
    if (nextQty < 0 && !profile?.allowNegativeStock) {
      setError(
        `Resulting stock would be ${nextQty}. Negative stock is disabled in Settings.`
      );
      return;
    }
    setSaving(true);
    try {
      await onAdjustStock({
        product: adjustTarget,
        changeType: adjustType,
        delta,
        note: note.trim().slice(0, LIMITS.receiptFooterMax),
      });
      setAdjustTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update stock.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <p className="text-[11px] font-semibold text-[#2563EB] dark:text-blue-400 tracking-wide">Stock control</p>
        <h1 className="font-display text-xl sm:text-2xl font-bold tracking-[-0.02em] text-[#0F172A] dark:text-slate-100">
          Inventory
        </h1>
        <p className="text-xs sm:text-sm text-[#64748B] dark:text-slate-400 mt-0.5">
          Monitor live stock levels, restock items, and inspect the immutable movement history.
        </p>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="arctic-card rounded-2xl p-5 hover:border-[#CBD5E1] dark:hover:border-slate-600 transition-all">
          <p className="text-xs font-medium text-[#475569] dark:text-slate-300">Units in stock</p>
          <p className="mt-2 font-mono text-xl sm:text-2xl font-semibold text-[#0F172A] dark:text-slate-100 tabular-nums">
            {summary.totalUnits.toLocaleString('en-PK')}
          </p>
        </div>
        <div className="arctic-card rounded-2xl p-5 hover:border-[#CBD5E1] dark:hover:border-slate-600 transition-all">
          <p className="text-xs font-medium text-[#475569] dark:text-slate-300">Stock value (cost)</p>
          <p className="mt-2 font-mono text-xl sm:text-2xl font-semibold text-[#2563EB] dark:text-blue-400 tabular-nums truncate">
            {formatPkr(summary.totalValue)}
          </p>
        </div>
        <div className="arctic-card rounded-2xl p-5 hover:border-[#CBD5E1] dark:hover:border-slate-600 transition-all">
          <p className="text-xs font-medium text-[#475569] dark:text-slate-300">Low-stock alerts</p>
          <p className="mt-2 font-mono text-xl sm:text-2xl font-semibold text-amber-700 dark:text-amber-300 tabular-nums">
            {summary.lowCount}
          </p>
        </div>
        <div className="arctic-card rounded-2xl p-5 hover:border-[#CBD5E1] dark:hover:border-slate-600 transition-all">
          <p className="text-xs font-medium text-[#475569] dark:text-slate-300">Out of stock</p>
          <p className="mt-2 font-mono text-xl sm:text-2xl font-semibold text-rose-700 dark:text-rose-300 tabular-nums">
            {summary.outCount}
          </p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="arctic-card rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#F1F5F9] dark:bg-slate-800/80 border border-[#E2E8F0] dark:border-slate-700/80 rounded-xl self-start">
          {(
            [
              ['all', 'All items'],
              ['low', 'Low stock'],
              ['out', 'Out of stock'],
            ] as ['all' | 'low' | 'out', string][]
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilterMode(key)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-all whitespace-nowrap ${
                filterMode === key
                  ? 'bg-[#FFFFFF] dark:bg-[#111827] text-[#0F172A] dark:text-slate-100 shadow-sm'
                  : 'text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-[#64748B] dark:text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter stock or history..."
            className="arctic-input w-full pl-9 pr-3 py-2 text-sm rounded-xl"
          />
        </div>
      </div>

      {/* Stock levels table */}
      <div className="arctic-card rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E2E8F0] dark:border-slate-700/80 flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-[#0F172A] dark:text-slate-100">Available stock</h2>
          <span className="text-xs text-[#64748B] dark:text-slate-400">
            Negative stock: {profile?.allowNegativeStock ? 'Allowed' : 'Blocked'}
          </span>
        </div>
        {filteredProducts.length === 0 ? (
          <div className="py-12 px-6 text-center text-sm text-[#64748B] dark:text-slate-400">
            No products match this filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E2E8F0] dark:border-slate-700/80 text-xs font-semibold text-[#475569] dark:text-slate-300 bg-[#F8FAFC] dark:bg-[#0F172A]">
                  <th className="py-3 px-5">Product</th>
                  <th className="py-3 px-4">SKU</th>
                  <th className="py-3 px-4 text-right">Available</th>
                  <th className="py-3 px-4 text-right">Threshold</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-800 text-sm">
                {filteredProducts.map((p) => {
                  const isOut = p.quantity <= 0;
                  const isLow = !isOut && p.quantity <= p.lowStockThreshold;
                  return (
                    <tr key={p.id} className="hover:bg-[#F8FAFC] dark:hover:bg-slate-800 transition-colors">
                      <td className="py-3.5 px-5 font-medium text-[#0F172A] dark:text-slate-100">{p.name}</td>
                      <td className="py-3.5 px-4 font-mono text-xs text-[#64748B] dark:text-slate-400">{p.sku}</td>
                      <td className="py-3.5 px-4 text-right font-mono font-semibold text-[#0F172A] dark:text-slate-100 tabular-nums">
                        {p.quantity}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs text-[#64748B] dark:text-slate-400 tabular-nums">
                        {p.lowStockThreshold}
                      </td>
                      <td className="py-3.5 px-4 text-xs font-medium whitespace-nowrap">
                        {isOut ? (
                          <span className="inline-flex items-center gap-1 text-rose-700 dark:text-rose-300">
                            <AlertTriangle className="w-3.5 h-3.5" /> Out of stock
                          </span>
                        ) : isLow ? (
                          <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300">
                            <AlertTriangle className="w-3.5 h-3.5" /> Low stock
                          </span>
                        ) : (
                          <span className="text-emerald-700 dark:text-emerald-300">In stock</span>
                        )}
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openAdjust(p, 'restock')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#1D4ED8] dark:text-blue-400 bg-[#EFF6FF] dark:bg-blue-500/15 hover:bg-[#DBEAFE] border border-[#BFDBFE] dark:border-blue-500/35 rounded-lg transition-colors"
                          >
                            <PackagePlus className="w-3.5 h-3.5" />
                            Restock
                          </button>
                          <button
                            type="button"
                            onClick={() => openAdjust(p, 'adjustment')}
                            className="arctic-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg"
                          >
                            <ArrowDownUp className="w-3.5 h-3.5" />
                            Adjust
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Movement History */}
      <div className="arctic-card rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E2E8F0] dark:border-slate-700/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-[#0F172A] dark:text-slate-100">
              Inventory movement history
            </h2>
            <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
              Immutable audit log of sales, purchases, restocks, returns, and adjustments.
            </p>
          </div>
          <select
            value={movementFilter}
            onChange={(e) => setMovementFilter(e.target.value as 'all' | InventoryChangeType)}
            className="arctic-input px-3 py-1.5 text-xs rounded-lg"
          >
            <option value="all">All movements</option>
            {(Object.keys(CHANGE_TYPE_LABELS) as InventoryChangeType[]).map((k) => (
              <option key={k} value={k}>
                {CHANGE_TYPE_LABELS[k]}
              </option>
            ))}
          </select>
        </div>

        {filteredMovements.length === 0 ? (
          <div className="py-10 px-6 text-center text-sm text-[#64748B] dark:text-slate-400">
            No stock movements recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E2E8F0] dark:border-slate-700/80 text-xs font-semibold text-[#475569] dark:text-slate-300 bg-[#F8FAFC] dark:bg-[#0F172A]">
                  <th className="py-3 px-5">Product</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4 text-right">Change</th>
                  <th className="py-3 px-4 text-right">Prev → New</th>
                  <th className="py-3 px-5">Reference / Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-800 text-sm">
                {filteredMovements.slice(0, 60).map((m) => (
                  <tr key={m.id} className="hover:bg-[#F8FAFC] dark:hover:bg-slate-800 transition-colors">
                    <td className="py-3 px-5">
                      <p className="font-medium text-[#0F172A] dark:text-slate-100">{m.productName}</p>
                      <p className="font-mono text-[11px] text-[#64748B] dark:text-slate-400">{m.sku}</p>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#475569] dark:text-slate-300 whitespace-nowrap">
                      {CHANGE_TYPE_LABELS[m.changeType]}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono font-semibold whitespace-nowrap tabular-nums ${
                        m.quantityChange >= 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300'
                      }`}
                    >
                      {m.quantityChange >= 0 ? '+' : ''}
                      {m.quantityChange}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs text-[#64748B] dark:text-slate-400 whitespace-nowrap tabular-nums">
                      {m.previousQuantity} → {m.newQuantity}
                    </td>
                    <td className="py-3 px-5 text-xs text-[#64748B] dark:text-slate-400">
                      <span className="font-mono text-[#1E293B] dark:text-slate-100">{m.referenceId || '—'}</span>
                      {m.note ? ` · ${m.note}` : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Adjust Stock Modal */}
      {adjustTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setAdjustTarget(null)}
        >
          <form
            onSubmit={handleAdjustSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md arctic-card rounded-2xl p-6 space-y-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#E2E8F0] dark:border-slate-700/80 pb-3">
              <div>
                <h2 className="font-display text-lg font-semibold text-[#0F172A] dark:text-slate-100">
                  {adjustType === 'restock' ? 'Restock Item' : 'Adjust Stock'}
                </h2>
                <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
                  {adjustTarget.name} (Current: {adjustTarget.quantity})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                aria-label="Close stock adjustment modal"
                className="p-2 text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white rounded-lg hover:bg-[#F1F5F9] dark:hover:bg-slate-700/80 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1 p-1 bg-[#F1F5F9] dark:bg-slate-800/80 border border-[#E2E8F0] dark:border-slate-700/80 rounded-xl">
              {(['restock', 'adjustment', 'return'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setAdjustType(t)}
                  className={`py-2 text-xs font-medium rounded-lg capitalize transition-all ${
                    adjustType === t
                      ? 'bg-[#FFFFFF] dark:bg-[#111827] text-[#0F172A] dark:text-slate-100 shadow-sm'
                      : 'text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            <div>
              <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1.5">
                {adjustType === 'adjustment'
                  ? 'Quantity change (use negative to subtract, e.g. -2)'
                  : 'Units to add'}
              </label>
              <input
                type="number"
                required
                value={qtyInput}
                onChange={(e) => setQtyInput(e.target.value)}
                className="arctic-input w-full px-3.5 py-2.5 text-sm font-mono rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1.5">
                Reason / supplier note (optional)
              </label>
              <input
                type="text"
                maxLength={200}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. Received fresh carton from distributor"
                className="arctic-input w-full px-3.5 py-2.5 text-sm rounded-xl"
              />
            </div>

            {error && (
              <p className="text-sm text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 rounded-xl px-4 py-2.5">
                {error}
              </p>
            )}

            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                className="arctic-btn-secondary px-4 py-2 text-sm font-medium rounded-xl"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="arctic-btn-primary px-5 py-2 text-sm font-semibold rounded-xl disabled:opacity-60"
              >
                {saving ? 'Updating...' : 'Apply stock change'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
