import { useMemo, useState } from 'react';
import {
  Edit3,
  Package,
  Plus,
  QrCode,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  formatPkr,
  generateDocId,
  generateInternalQrPayload,
  generateSku,
  isSafeHttpUrl,
  LIMITS,
  PRODUCT_CATEGORIES,
  type BusinessType,
  type ProductRecord,
  type ShopProfile,
} from '../types';
import { ProductCodeLabel } from './ProductCodeLabel';

interface ProductsViewProps {
  profile: ShopProfile | null;
  products: ProductRecord[];
  onCreateProduct: (product: {
    id: string;
    name: string;
    sku: string;
    barcode: string;
    qrCode: string;
    category: string;
    purchasePricePkr: number;
    sellingPricePkr: number;
    quantity: number;
    lowStockThreshold: number;
    imageUrl?: string;
    description?: string;
  }) => Promise<void>;
  onUpdateProduct: (
    id: string,
    updates: {
      name: string;
      sku: string;
      barcode: string;
      qrCode: string;
      category: string;
      purchasePricePkr: number;
      sellingPricePkr: number;
      quantity: number;
      lowStockThreshold: number;
      imageUrl?: string;
      description?: string;
    }
  ) => Promise<void>;
  onDeleteProduct: (id: string) => Promise<void>;
}

export function ProductsView({
  profile,
  products,
  onCreateProduct,
  onUpdateProduct,
  onDeleteProduct,
}: ProductsViewProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ProductRecord | null>(null);
  const [labelProduct, setLabelProduct] = useState<ProductRecord | null>(null);

  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState('');
  const [category, setCategory] = useState(PRODUCT_CATEGORIES[0]);
  const [purchasePrice, setPurchasePrice] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [quantity, setQuantity] = useState('0');
  const [lowStockThreshold, setLowStockThreshold] = useState('5');
  const [imageUrl, setImageUrl] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProductRecord | null>(null);
  const [stockTarget, setStockTarget] = useState<ProductRecord | null>(null);
  const [stockInput, setStockInput] = useState('');
  const [stockSaving, setStockSaving] = useState(false);
  const [stockError, setStockError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        p.qrCode.toLowerCase().includes(q)
      );
    });
  }, [products, search, categoryFilter]);

  const catalogStats = useMemo(() => {
    const totalUnits = products.reduce((sum, p) => sum + Math.max(0, p.quantity), 0);
    const lowStock = products.filter((p) => p.quantity <= p.lowStockThreshold).length;
    const costValue = products.reduce(
      (sum, p) => sum + Math.max(0, p.quantity) * p.purchasePricePkr,
      0
    );
    return { totalProducts: products.length, totalUnits, lowStock, costValue };
  }, [products]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setSku('');
    setBarcode('');
    setCategory(PRODUCT_CATEGORIES[0]);
    setPurchasePrice('');
    setSellingPrice('');
    setQuantity('10');
    setLowStockThreshold('5');
    setImageUrl('');
    setDescription('');
    setError(null);
    setModalOpen(true);
  };

  const openEdit = (p: ProductRecord) => {
    setEditing(p);
    setName(p.name);
    setSku(p.sku);
    setBarcode(p.barcode);
    setCategory(p.category);
    setPurchasePrice(String(p.purchasePricePkr));
    setSellingPrice(String(p.sellingPricePkr));
    setQuantity(String(p.quantity));
    setLowStockThreshold(String(p.lowStockThreshold));
    setImageUrl(p.imageUrl ?? '');
    setDescription(p.description ?? '');
    setError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Please enter a product name.');
      return;
    }
    const cleanSku = (sku.trim() || generateSku(trimmedName))
      .replace(/[^a-zA-Z0-9_\-/]/g, '-')
      .slice(0, LIMITS.skuMax);
    const buy = Number(purchasePrice || 0);
    const sell = Number(sellingPrice || 0);
    const qty = Number(quantity || 0);
    const low = Math.max(0, Number(lowStockThreshold || 0));

    if (!Number.isFinite(buy) || buy < 0 || buy > LIMITS.maxAmountPkr) {
      setError('Please enter a valid purchase price (PKR).');
      return;
    }
    if (!Number.isFinite(sell) || sell < 0 || sell > LIMITS.maxAmountPkr) {
      setError('Please enter a valid selling price (PKR).');
      return;
    }
    if (!Number.isFinite(qty) || qty < (profile?.allowNegativeStock ? -100000 : 0) || qty > 1000000) {
      setError(
        profile?.allowNegativeStock
          ? 'Please enter a valid quantity.'
          : 'Quantity cannot be negative. Enable negative stock in Settings if required.'
      );
      return;
    }
    if (!isSafeHttpUrl(imageUrl)) {
      setError('Product image URL must start with https:// or http:// (or leave blank).');
      return;
    }

    setSaving(true);
    try {
      if (editing) {
        await onUpdateProduct(editing.id, {
          name: trimmedName.slice(0, LIMITS.productNameMax),
          sku: cleanSku,
          barcode: barcode.trim().slice(0, LIMITS.barcodeMax),
          qrCode: editing.qrCode || generateInternalQrPayload(editing.id, cleanSku),
          category: category.slice(0, LIMITS.categoryMax),
          purchasePricePkr: buy,
          sellingPricePkr: sell,
          quantity: qty,
          lowStockThreshold: low,
          imageUrl: imageUrl.trim().slice(0, LIMITS.imageUrlMax),
          description: description.trim().slice(0, LIMITS.productDescriptionMax),
        });
      } else {
        const id = generateDocId('prd');
        await onCreateProduct({
          id,
          name: trimmedName.slice(0, LIMITS.productNameMax),
          sku: cleanSku,
          barcode: barcode.trim().slice(0, LIMITS.barcodeMax),
          qrCode: generateInternalQrPayload(id, cleanSku),
          category: category.slice(0, LIMITS.categoryMax),
          purchasePricePkr: buy,
          sellingPricePkr: sell,
          quantity: qty,
          lowStockThreshold: low,
          imageUrl: imageUrl.trim().slice(0, LIMITS.imageUrlMax),
          description: description.trim().slice(0, LIMITS.productDescriptionMax),
        });
      }
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save product.');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setActionError(null);
    setDeletingId(deleteTarget.id);
    try {
      await onDeleteProduct(deleteTarget.id);
      setDeleteTarget(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not delete product.');
    } finally {
      setDeletingId(null);
    }
  };

  const openStockUpdate = (p: ProductRecord) => {
    setStockTarget(p);
    setStockInput(String(p.quantity));
    setStockError(null);
  };

  const handleStockSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stockTarget) return;
    setStockError(null);
    const nextQty = Number(stockInput);
    if (!Number.isFinite(nextQty) || nextQty < 0 || nextQty > 1000000) {
      setStockError('Enter a valid non-negative stock quantity.');
      return;
    }
    setStockSaving(true);
    try {
      await onUpdateProduct(stockTarget.id, {
        name: stockTarget.name,
        sku: stockTarget.sku,
        barcode: stockTarget.barcode,
        qrCode: stockTarget.qrCode,
        category: stockTarget.category,
        purchasePricePkr: stockTarget.purchasePricePkr,
        sellingPricePkr: stockTarget.sellingPricePkr,
        quantity: nextQty,
        lowStockThreshold: stockTarget.lowStockThreshold,
        imageUrl: stockTarget.imageUrl ?? '',
        description: stockTarget.description ?? '',
      });
      setStockTarget(null);
    } catch (err) {
      setStockError(err instanceof Error ? err.message : 'Could not update stock quantity.');
    } finally {
      setStockSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className={`${labelProduct ? 'no-print ' : ''}flex flex-col sm:flex-row sm:items-end justify-between gap-3`}>
        <div>
          <p className="text-[11px] font-semibold text-[#2563EB] dark:text-blue-400 tracking-wide">Catalog</p>
          <h1 className="font-display text-xl sm:text-2xl font-bold tracking-[-0.02em] text-[#0F172A] dark:text-slate-100">
            Products
          </h1>
          <p className="text-xs sm:text-sm text-[#64748B] dark:text-slate-400 mt-0.5">
            Manage SKUs, retail barcodes, internal QR codes, and PKR margins.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="arctic-btn-primary inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-xl whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          Add New Product
        </button>
      </div>

      {/* Desktop 4-column Catalog KPI Strip */}
      <div className={`${labelProduct ? 'no-print ' : ''}grid grid-cols-2 lg:grid-cols-4 gap-3.5`}>
        <div className="arctic-card rounded-2xl p-4">
          <p className="text-xs font-medium text-[#64748B] dark:text-slate-400">Total products</p>
          <p className="mt-1 font-mono text-xl font-semibold text-[#0F172A] dark:text-slate-100 tabular-nums">
            {catalogStats.totalProducts}
          </p>
        </div>
        <div className="arctic-card rounded-2xl p-4">
          <p className="text-xs font-medium text-[#64748B] dark:text-slate-400">Units in stock</p>
          <p className="mt-1 font-mono text-xl font-semibold text-[#0F172A] dark:text-slate-100 tabular-nums">
            {catalogStats.totalUnits.toLocaleString('en-PK')}
          </p>
        </div>
        <div className="arctic-card rounded-2xl p-4">
          <p className="text-xs font-medium text-[#64748B] dark:text-slate-400">Low / out of stock</p>
          <p
            className={`mt-1 font-mono text-xl font-semibold tabular-nums ${
              catalogStats.lowStock > 0 ? 'text-amber-700 dark:text-amber-300' : 'text-emerald-700 dark:text-emerald-300'
            }`}
          >
            {catalogStats.lowStock}
          </p>
        </div>
        <div className="arctic-card rounded-2xl p-4">
          <p className="text-xs font-medium text-[#64748B] dark:text-slate-400">Inventory value (cost)</p>
          <p className="mt-1 font-mono text-xl font-semibold text-[#2563EB] dark:text-blue-400 tabular-nums whitespace-nowrap">
            {formatPkr(catalogStats.costValue)}
          </p>
        </div>
      </div>

      {actionError && (
        <div className="no-print flex items-center justify-between gap-3 px-4 py-3 rounded-xl text-sm bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 text-rose-800 dark:text-rose-300">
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

      {/* Filters */}
      <div className={`${labelProduct ? 'no-print ' : ''}arctic-card rounded-2xl p-3 flex flex-col sm:flex-row gap-3`}>
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#64748B] dark:text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, SKU, barcode, or QR code..."
            className="arctic-input w-full pl-10 pr-4 py-2 text-sm rounded-xl"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="arctic-input px-4 py-2 text-sm rounded-xl"
        >
          <option value="all">All categories</option>
          {PRODUCT_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      {/* Products Table */}
      <div className={`${labelProduct ? 'no-print ' : ''}arctic-card rounded-2xl overflow-hidden`}>
        {filtered.length === 0 ? (
          <div className="py-16 px-6 text-center">
            <p className="text-base font-medium text-[#0F172A] dark:text-slate-100">
              {products.length === 0 ? 'No products in your catalog yet' : 'No matching products'}
            </p>
            <p className="text-sm text-[#64748B] dark:text-slate-400 mt-1.5 max-w-md mx-auto">
              {products.length === 0
                ? (() => {
                    const examples: Record<BusinessType, string> = {
                      grocery: 'Try adding Basmati Rice 5kg, Tea Pack, or Cooking Oil 1L.',
                      clothing: 'Try adding Unstitched 3-Piece Suit, Cotton Kurta, or Lawn Dupatta.',
                      mobile: 'Try adding Fast Charger 25W, Tempered Glass, or Wireless Earbuds.',
                      general: 'Try adding Shampoo Bottle, Notebook Pack, or Kitchen Essentials.',
                      other: 'Add your first item with purchase price, selling price, and stock quantity.',
                      home_business: 'Try adding Handmade Gift Box, Baked Goods, or Custom Order.',
                      instagram_seller: 'Try adding Featured Outfit, Skincare Kit, or Trending Accessory.',
                    };
                    return `Add your first product to generate its QR code, retail barcode, and start scanning at POS. ${examples[profile?.businessType ?? 'general']}`;
                  })()
                : 'Try adjusting your search or category filter.'}
            </p>
            {products.length === 0 && (
              <button
                type="button"
                onClick={openCreate}
                className="arctic-btn-primary mt-5 inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-xl"
              >
                <Plus className="w-4 h-4" />
                Add first product
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E2E8F0] dark:border-slate-700/80 text-xs font-semibold text-[#475569] dark:text-slate-300 bg-[#F8FAFC] dark:bg-[#0F172A]">
                  <th className="py-2.5 px-4">Product</th>
                  <th className="py-2.5 px-4">SKU / Barcode</th>
                  <th className="py-2.5 px-4 text-right">Cost</th>
                  <th className="py-2.5 px-4 text-right">Price</th>
                  <th className="py-2.5 px-4 text-right">Stock</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-800 text-sm">
                {filtered.map((p) => {
                  const isLow = p.quantity <= p.lowStockThreshold;
                  const margin = p.sellingPricePkr - p.purchasePricePkr;
                  return (
                    <tr key={p.id} className="hover:bg-[#F8FAFC] dark:hover:bg-slate-800 transition-colors">
                      <td className="py-2.5 px-4">
                        <div className="flex items-center gap-3 min-w-[200px]">
                          {p.imageUrl && isSafeHttpUrl(p.imageUrl) ? (
                            <img
                              src={p.imageUrl}
                              alt={p.name}
                              referrerPolicy="no-referrer"
                              className="w-9 h-9 rounded-lg object-cover border border-[#E2E8F0] dark:border-slate-700/80 shrink-0 bg-[#F1F5F9] dark:bg-slate-800/80"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-lg bg-[#EFF6FF] dark:bg-blue-500/15 border border-[#DBEAFE] dark:border-blue-500/30 flex items-center justify-center text-xs font-display font-bold text-[#2563EB] dark:text-blue-400 shrink-0">
                              {p.name.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="font-medium text-[#0F172A] dark:text-slate-100 truncate">{p.name}</p>
                            <p className="text-xs text-[#64748B] dark:text-slate-400 truncate tabular-nums">
                              {p.category} · Margin {formatPkr(margin)}
                            </p>
                            {p.description && (
                              <p className="text-[11px] text-[#94A3B8] truncate max-w-[260px]">
                                {p.description}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-4 font-mono text-xs text-[#1E293B] dark:text-slate-100 whitespace-nowrap">
                        <p>{p.sku}</p>
                        <p className="text-[#64748B] dark:text-slate-400 mt-0.5">{p.barcode || 'No retail barcode'}</p>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs text-[#64748B] dark:text-slate-400 whitespace-nowrap tabular-nums">
                        {formatPkr(p.purchasePricePkr)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono font-semibold text-[#2563EB] dark:text-blue-400 whitespace-nowrap tabular-nums">
                        {formatPkr(p.sellingPricePkr)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono whitespace-nowrap tabular-nums">
                        <span
                          className={
                            p.quantity <= 0
                              ? 'text-rose-700 font-semibold'
                              : isLow
                                ? 'text-amber-700 font-semibold'
                                : 'text-emerald-700 font-medium'
                          }
                        >
                          {p.quantity}
                        </span>
                        <span className="text-[11px] text-[#64748B] dark:text-slate-400 block">
                          min {p.lowStockThreshold}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setLabelProduct(p)}
                            title="View QR code & barcode labels"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#1D4ED8] dark:text-blue-400 bg-[#EFF6FF] dark:bg-blue-500/15 hover:bg-[#DBEAFE] border border-[#BFDBFE] dark:border-blue-500/35 rounded-lg transition-colors"
                          >
                            <QrCode className="w-3.5 h-3.5" />
                            Labels
                          </button>
                          <button
                            type="button"
                            onClick={() => openStockUpdate(p)}
                            title="Quick update stock quantity"
                            aria-label={`Update stock for ${p.name}`}
                            className="p-2 text-[#64748B] dark:text-slate-400 hover:text-[#2563EB] hover:bg-[#EFF6FF] rounded-lg transition-colors"
                          >
                            <Package className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(p)}
                            aria-label={`Edit ${p.name}`}
                            className="p-2 text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white hover:bg-[#F1F5F9] dark:hover:bg-slate-700/80 rounded-lg transition-colors"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(p)}
                            disabled={deletingId === p.id}
                            aria-label={`Delete ${p.name}`}
                            className="p-2 text-[#64748B] dark:text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/20 rounded-lg transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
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

      {/* Add/Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setModalOpen(false)}
        >
          <form
            onSubmit={handleSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl max-h-[90vh] overflow-y-auto arctic-card rounded-2xl p-6 space-y-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#E2E8F0] dark:border-slate-700/80 pb-4">
              <div>
                <h2 className="font-display text-lg font-semibold text-[#0F172A] dark:text-slate-100">
                  {editing ? 'Edit Product' : 'Add New Product'}
                </h2>
                <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
                  A unique internal QR code is generated automatically.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close product modal"
                className="p-2 text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white rounded-lg hover:bg-[#F1F5F9] dark:hover:bg-slate-700/80 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1.5">
                  Product name
                </label>
                <input
                  type="text"
                  required
                  maxLength={LIMITS.productNameMax}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Tapal Danedar 450g"
                  className="arctic-input w-full px-3.5 py-2.5 text-sm rounded-xl"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1.5">
                  SKU (auto-generated if empty)
                </label>
                <input
                  type="text"
                  maxLength={LIMITS.skuMax}
                  value={sku}
                  onChange={(e) => setSku(e.target.value)}
                  placeholder="e.g. TAPA-1042"
                  className="arctic-input w-full px-3.5 py-2.5 text-sm font-mono rounded-xl"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1.5">
                  Retail barcode (EAN-13 / Code-128)
                </label>
                <input
                  type="text"
                  maxLength={LIMITS.barcodeMax}
                  value={barcode}
                  onChange={(e) => setBarcode(e.target.value)}
                  placeholder="Optional manufacturer barcode"
                  className="arctic-input w-full px-3.5 py-2.5 text-sm font-mono rounded-xl"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1.5">Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="arctic-input w-full px-3.5 py-2.5 text-sm rounded-xl"
                >
                  {PRODUCT_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1.5">
                  Low-stock threshold
                </label>
                <input
                  type="number"
                  min={0}
                  max={100000}
                  value={lowStockThreshold}
                  onChange={(e) => setLowStockThreshold(e.target.value)}
                  className="arctic-input w-full px-3.5 py-2.5 text-sm font-mono rounded-xl"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1.5">
                  Purchase price (PKR)
                </label>
                <input
                  type="number"
                  required
                  min={0}
                  step="any"
                  max={LIMITS.maxAmountPkr}
                  value={purchasePrice}
                  onChange={(e) => setPurchasePrice(e.target.value)}
                  placeholder="0"
                  className="arctic-input w-full px-3.5 py-2.5 text-sm font-mono rounded-xl"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1.5">
                  Selling price (PKR)
                </label>
                <input
                  type="number"
                  required
                  min={0}
                  step="any"
                  max={LIMITS.maxAmountPkr}
                  value={sellingPrice}
                  onChange={(e) => setSellingPrice(e.target.value)}
                  placeholder="0"
                  className="arctic-input w-full px-3.5 py-2.5 text-sm font-mono rounded-xl"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1.5">
                  {editing ? 'Current quantity' : 'Opening stock quantity'}
                </label>
                <input
                  type="number"
                  required
                  min={profile?.allowNegativeStock ? -100000 : 0}
                  max={1000000}
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="arctic-input w-full px-3.5 py-2.5 text-sm font-mono rounded-xl"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1.5">
                  Image URL (optional)
                </label>
                <input
                  type="url"
                  maxLength={LIMITS.imageUrlMax}
                  value={imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  placeholder="https://..."
                  className="arctic-input w-full px-3.5 py-2.5 text-sm rounded-xl"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1.5">
                  Product description (optional)
                </label>
                <textarea
                  rows={2}
                  maxLength={LIMITS.productDescriptionMax}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Optional details such as size, pack weight, brand, or variant"
                  className="arctic-input w-full px-3.5 py-2.5 text-sm rounded-xl resize-none"
                />
              </div>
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
                className="arctic-btn-secondary px-4 py-2.5 text-sm font-medium rounded-xl"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="arctic-btn-primary px-5 py-2.5 text-sm font-semibold disabled:opacity-60 rounded-xl"
              >
                {saving ? 'Saving...' : editing ? 'Save changes' : 'Create product'}
              </button>
            </div>
          </form>
        </div>
      )}

      {stockTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => !stockSaving && setStockTarget(null)}
        >
          <form
            onSubmit={handleStockSave}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm arctic-card rounded-2xl p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-base font-semibold text-[#0F172A] dark:text-slate-100">
                  Update Stock Quantity
                </h2>
                <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5 truncate max-w-[260px]">
                  {stockTarget.name}
                </p>
              </div>
              <button
                type="button"
                disabled={stockSaving}
                onClick={() => setStockTarget(null)}
                aria-label="Close stock modal"
                className="p-1.5 text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1.5">
                Available stock quantity (was {stockTarget.quantity})
              </label>
              <input
                type="number"
                required
                min={0}
                max={1000000}
                value={stockInput}
                onChange={(e) => setStockInput(e.target.value)}
                className="arctic-input w-full px-3.5 py-2.5 text-sm font-mono rounded-xl"
              />
            </div>
            {stockError && (
              <p className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 rounded-xl px-3 py-2">
                {stockError}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={stockSaving}
                onClick={() => setStockTarget(null)}
                className="arctic-btn-secondary px-4 py-2 text-xs font-semibold rounded-xl"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={stockSaving}
                className="arctic-btn-primary px-4 py-2 text-xs font-semibold rounded-xl disabled:opacity-60"
              >
                {stockSaving ? 'Updating...' : 'Save Stock'}
              </button>
            </div>
          </form>
        </div>
      )}

      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => !deletingId && setDeleteTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md arctic-card rounded-2xl p-6 space-y-4 shadow-2xl"
          >
            <div>
              <h2 className="font-display text-base font-bold text-[#0F172A] dark:text-slate-100">
                Delete Product?
              </h2>
              <p className="text-xs text-[#64748B] dark:text-slate-400 mt-1.5 leading-relaxed">
                Are you sure you want to delete{' '}
                <strong className="text-[#0F172A] dark:text-slate-100">{deleteTarget.name}</strong>? It will be removed
                from future POS sales, while all historical invoices and receipts will remain safely
                preserved.
              </p>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={Boolean(deletingId)}
                onClick={() => setDeleteTarget(null)}
                className="arctic-btn-secondary px-4 py-2 text-xs font-semibold rounded-xl"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={Boolean(deletingId)}
                onClick={() => void confirmDelete()}
                className="px-4 py-2 text-xs font-semibold rounded-xl bg-rose-600 hover:bg-rose-700 text-white disabled:opacity-60 transition-colors"
              >
                {deletingId ? 'Deleting...' : 'Delete Product'}
              </button>
            </div>
          </div>
        </div>
      )}

      {labelProduct && (
        <ProductCodeLabel
          product={labelProduct}
          shopName={profile?.shopName || 'DukaanAI Shop'}
          onClose={() => setLabelProduct(null)}
        />
      )}
    </div>
  );
}
