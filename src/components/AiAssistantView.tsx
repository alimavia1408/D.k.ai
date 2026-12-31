import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  Bot,
  Check,
  Copy,
  ExternalLink,
  Languages,
  Loader2,
  Megaphone,
  MessageSquareText,
  Package,
  Search,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import {
  AI_TOOL_LABELS,
  formatPkr,
  LANGUAGE_LABELS,
  LIMITS,
  todayIsoDate,
  type AiRecord,
  type AiToolType,
  type LanguageCode,
  type ProductRecord,
  type ShopProfile,
  type TransactionRecord,
} from '../types';

interface AiAssistantViewProps {
  profile: ShopProfile | null;
  products: ProductRecord[];
  transactions: TransactionRecord[];
  records: AiRecord[];
  onSaveRecord: (payload: {
    tool: AiToolType;
    title: string;
    language: LanguageCode;
    inputSummary: string;
    outputText: string;
    pricePkr?: number;
    platform?: string;
  }) => Promise<void>;
  onDeleteRecord: (id: string) => Promise<void>;
  demoMode?: boolean;
}

const TOOL_TABS: { id: AiToolType; label: string; icon: typeof Megaphone; group: 'content' | 'insights' }[] = [
  { id: 'ad_writer', label: 'Ad Writer', icon: Megaphone, group: 'content' },
  { id: 'product_description', label: 'Product Desc', icon: Package, group: 'content' },
  { id: 'customer_reply', label: 'Customer Reply', icon: MessageSquareText, group: 'content' },
  { id: 'urdu_translator', label: 'Urdu Translator', icon: Languages, group: 'content' },
  { id: 'sales_summary', label: 'Sales Summary', icon: TrendingUp, group: 'insights' },
  { id: 'low_stock_advice', label: 'Low-Stock Tips', icon: AlertTriangle, group: 'insights' },
  { id: 'business_insight', label: 'Insights', icon: Bot, group: 'insights' },
];

export function AiAssistantView({
  profile,
  products,
  transactions,
  records,
  onSaveRecord,
  onDeleteRecord,
  demoMode = false,
}: AiAssistantViewProps) {
  const [activeTool, setActiveTool] = useState<AiToolType>('ad_writer');
  const [language, setLanguage] = useState<LanguageCode>(profile?.defaultLanguage ?? 'en');
  const [productName, setProductName] = useState('');
  const [priceInput, setPriceInput] = useState('');
  const [platform, setPlatform] = useState('Instagram & Facebook');
  const [tone, setTone] = useState('Friendly & Persuasive');
  const [details, setDetails] = useState('');
  const [customerMessage, setCustomerMessage] = useState('');
  const [scenario, setScenario] = useState('Price Inquiry');
  const [sourceText, setSourceText] = useState('');
  const [question, setQuestion] = useState('');
  const [includeMetricsConsent, setIncludeMetricsConsent] = useState(false);

  const [generating, setGenerating] = useState(false);
  const [output, setOutput] = useState('');
  const [outputLang, setOutputLang] = useState<LanguageCode>('en');
  const [lastMeta, setLastMeta] = useState<{ title: string; summary: string; price?: number }>({
    title: '',
    summary: '',
  });
  const [error, setError] = useState<string | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedFlag, setSavedFlag] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [historySearch, setHistorySearch] = useState('');

  const isInsightTool =
    activeTool === 'sales_summary' ||
    activeTool === 'low_stock_advice' ||
    activeTool === 'business_insight';

  // Compute strictly real, non-PII aggregate metrics snapshot
  const realSnapshot = useMemo(() => {
    const today = todayIsoDate();
    const todaySales = transactions
      .filter((t) => t.type === 'sale' && t.date === today)
      .reduce((s, t) => s + t.amountPkr, 0);
    const totalSales = transactions
      .filter((t) => t.type === 'sale')
      .reduce((s, t) => s + t.amountPkr, 0);
    const totalExpenses = transactions
      .filter((t) => t.type === 'expense')
      .reduce((s, t) => s + t.amountPkr, 0);
    const lowStock = products.filter((p) => p.quantity <= p.lowStockThreshold);
    const invValue = products.reduce(
      (s, p) => s + Math.max(0, p.quantity) * p.purchasePricePkr,
      0
    );

    const lines = [
      `Date: ${today}`,
      `Total recorded sales entries: ${transactions.filter((t) => t.type === 'sale').length}`,
      `Today's sales total: ${formatPkr(todaySales)}`,
      `All-time recorded sales: ${formatPkr(totalSales)}`,
      `All-time recorded expenses: ${formatPkr(totalExpenses)}`,
      `Net recorded profit (sales - expenses): ${formatPkr(totalSales - totalExpenses)}`,
      `Total products in catalog: ${products.length}`,
      `Estimated inventory cost value: ${formatPkr(invValue)}`,
      `Low-stock/out-of-stock product count: ${lowStock.length}`,
    ];

    if (lowStock.length > 0) {
      lines.push(
        `Low-stock items: ${lowStock
          .slice(0, 12)
          .map((p) => `${p.name} (qty ${p.quantity}, min ${p.lowStockThreshold}, sell ${formatPkr(p.sellingPricePkr)})`)
          .join('; ')}`
      );
    }
    return {
      text: lines.join('\n'),
      totalSales,
      totalExpenses,
      lowStockCount: lowStock.length,
    };
  }, [transactions, products]);

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return records.filter(
      (r) =>
        !q ||
        r.title.toLowerCase().includes(q) ||
        r.outputText.toLowerCase().includes(q) ||
        AI_TOOL_LABELS[r.tool].toLowerCase().includes(q)
    );
  }, [records, historySearch]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavedFlag(false);
    setOutput('');

    if (demoMode) {
      setError('Live AI generation is turned off in Demo Mode. Sign in with your real shop account to generate ads, replies, and insights.');
      return;
    }

    const parsedPrice =
      priceInput.trim() !== '' && Number.isFinite(Number(priceInput))
        ? Math.min(LIMITS.maxAmountPkr, Math.max(0, Number(priceInput)))
        : undefined;

    let endpoint = '/api/ai/ad-writer';
    let body: Record<string, unknown> = {};
    let title = '';
    let summary = '';

    if (isInsightTool) {
      if (!includeMetricsConsent) {
        setError('Please confirm sending your anonymized shop totals to generate AI insights.');
        return;
      }
      endpoint = '/api/ai/insights';
      body = {
        mode: activeTool,
        language,
        question: question.trim(),
        metricsSummary: realSnapshot.text,
      };
      title = `${AI_TOOL_LABELS[activeTool]} (${todayIsoDate()})`;
      summary = question.trim() || `Aggregate snapshot (${transactions.length} entries, ${products.length} products)`;
    } else if (activeTool === 'ad_writer') {
      if (!productName.trim()) {
        setError('Please enter a product name.');
        return;
      }
      endpoint = '/api/ai/ad-writer';
      body = {
        productName: productName.trim(),
        pricePkr: parsedPrice,
        platform,
        language,
        tone,
        details: details.trim(),
        shopName: profile?.shopName ?? '',
        city: profile?.city ?? '',
        phone: profile?.phone ?? '',
      };
      title = `Ad: ${productName.trim()}`;
      summary = `${platform} ad for ${productName.trim()}`;
    } else if (activeTool === 'product_description') {
      if (!productName.trim()) {
        setError('Please enter a product name.');
        return;
      }
      endpoint = '/api/ai/product-description';
      body = {
        productName: productName.trim(),
        pricePkr: parsedPrice,
        language,
        features: details.trim(),
        shopName: profile?.shopName ?? '',
      };
      title = `Desc: ${productName.trim()}`;
      summary = `Description for ${productName.trim()}`;
    } else if (activeTool === 'customer_reply') {
      if (!customerMessage.trim()) {
        setError('Please enter the customer message.');
        return;
      }
      endpoint = '/api/ai/customer-reply';
      body = {
        customerMessage: customerMessage.trim(),
        scenario,
        tone,
        language,
        productContext: productName.trim(),
        pricePkr: parsedPrice,
        shopName: profile?.shopName ?? '',
        deliveryNote: profile?.deliveryNote ?? '',
      };
      title = `Reply: ${scenario}`;
      summary = customerMessage.trim().slice(0, 180);
    } else {
      if (!sourceText.trim()) {
        setError('Please enter text to translate.');
        return;
      }
      endpoint = '/api/ai/translate';
      body = {
        sourceText: sourceText.trim(),
        targetLanguage: language,
        tone,
      };
      title = `Translation (${LANGUAGE_LABELS[language]})`;
      summary = sourceText.trim().slice(0, 180);
    }

    setGenerating(true);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 45_000);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      const raw = await res.text();
      let data: { output?: string; error?: string } = {};
      try {
        data = JSON.parse(raw) as { output?: string; error?: string };
      } catch {
        throw new Error(
          res.ok
            ? 'Received an unexpected response from the AI service. Please try again.'
            : 'The AI service is temporarily unavailable. Please try again in a moment.'
        );
      }
      if (!res.ok || !data.output) {
        throw new Error(data.error || 'Could not generate response.');
      }
      setOutput(data.output);
      setOutputLang(language);
      setLastMeta({
        title: title.slice(0, LIMITS.titleMax),
        summary: summary.slice(0, LIMITS.inputSummaryMax),
        price: parsedPrice,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setError('Request timed out on a slow connection. Please check your internet and try again.');
      } else {
        setError(err instanceof Error ? err.message : 'AI request failed.');
      }
    } finally {
      window.clearTimeout(timeoutId);
      setGenerating(false);
    }
  };

  const handleSave = async () => {
    if (!output.trim() || savedFlag) return;
    setSaving(true);
    try {
      await onSaveRecord({
        tool: activeTool,
        title: lastMeta.title || AI_TOOL_LABELS[activeTool],
        language: outputLang,
        inputSummary: lastMeta.summary || 'AI generated draft',
        outputText: output.slice(0, LIMITS.outputTextMax),
        pricePkr: lastMeta.price,
      });
      setSavedFlag(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save draft.');
    } finally {
      setSaving(false);
    }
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

  const handleDeleteRecord = async (id: string) => {
    setHistoryError(null);
    try {
      await onDeleteRecord(id);
    } catch (err) {
      setHistoryError(err instanceof Error ? err.message : 'Could not delete saved draft.');
    }
  };

  const isRtl = outputLang === 'ur';

  return (
    <div className="space-y-4">
      <div>
        <p className="text-[11px] font-semibold text-[#2563EB] tracking-wide">AI workspace</p>
        <h1 className="font-display text-xl sm:text-2xl font-bold tracking-[-0.02em] text-[#0F172A]">
          AI Assistant
        </h1>
        <p className="text-xs sm:text-sm text-[#64748B] mt-0.5">
          Generate ads, descriptions, Urdu translations, customer replies, and grounded business
          insights from your real shop records.
        </p>
      </div>

      {/* Mode Tabs */}
      <div className="flex flex-nowrap overflow-x-auto no-scrollbar pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0 -mx-1 px-1 gap-2 items-center">
        {TOOL_TABS.map((t, idx) => {
          const Icon = t.icon;
          const active = activeTool === t.id;
          const showDivider = idx > 0 && TOOL_TABS[idx - 1].group !== t.group;
          return (
            <div key={t.id} className="flex items-center gap-2 shrink-0">
              {showDivider && (
                <span className="hidden sm:inline-block w-px h-5 bg-[#E2E8F0] mx-0.5" aria-hidden="true" />
              )}
              <button
                type="button"
                onClick={() => {
                  setActiveTool(t.id);
                  setOutput('');
                  setError(null);
                  setSavedFlag(false);
                  if (t.id === 'urdu_translator') setLanguage('ur');
                }}
                className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-xl border transition-all whitespace-nowrap ${
                  active
                    ? 'bg-[#EFF6FF] border-[#BFDBFE] text-[#1D4ED8] shadow-xs'
                    : 'bg-[#FFFFFF] border-[#E2E8F0] text-[#475569] hover:text-[#0F172A] hover:border-[#CBD5E1]'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${active ? 'text-[#2563EB]' : 'text-[#64748B]'}`} />
                {t.label}
              </button>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form onSubmit={handleGenerate} className="lg:col-span-5 arctic-card rounded-2xl p-6 space-y-4">
          {/* Language Switch */}
          <div>
            <label className="block text-xs font-medium text-[#475569] mb-1.5">Language</label>
            <div className="grid grid-cols-3 gap-1 p-1 bg-[#F1F5F9] border border-[#E2E8F0] rounded-xl">
              {(['en', 'roman_ur', 'ur'] as LanguageCode[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setLanguage(code)}
                  className={`py-2 text-xs font-medium rounded-lg transition-all ${
                    language === code
                      ? 'bg-[#FFFFFF] text-[#0F172A] shadow-sm'
                      : 'text-[#64748B] hover:text-[#0F172A]'
                  }`}
                >
                  {code === 'en' ? 'English' : code === 'roman_ur' ? 'Roman Urdu' : 'اردو'}
                </button>
              ))}
            </div>
          </div>

          {!isInsightTool && (activeTool === 'ad_writer' || activeTool === 'product_description') && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#475569] mb-1">Product name</label>
                <input
                  type="text"
                  required
                  value={productName}
                  onChange={(e) => setProductName(e.target.value)}
                  placeholder="e.g. Basmati Rice 5kg"
                  className="arctic-input w-full px-3.5 py-2.5 text-sm rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#475569] mb-1">Price (PKR)</label>
                <input
                  type="number"
                  min={0}
                  value={priceInput}
                  onChange={(e) => setPriceInput(e.target.value)}
                  placeholder="1850"
                  className="arctic-input w-full px-3.5 py-2.5 text-sm font-mono rounded-xl"
                />
              </div>
            </div>
          )}

          {activeTool === 'ad_writer' && (
            <div className="grid grid-cols-2 gap-3">
              <select
                value={platform}
                onChange={(e) => setPlatform(e.target.value)}
                className="arctic-input px-3 py-2.5 text-xs rounded-xl"
              >
                <option>Instagram &amp; Facebook</option>
                <option>WhatsApp Status</option>
                <option>Facebook Marketplace</option>
              </select>
              <select
                value={tone}
                onChange={(e) => setTone(e.target.value)}
                className="arctic-input px-3 py-2.5 text-xs rounded-xl"
              >
                <option>Friendly &amp; Persuasive</option>
                <option>Urgent Sale Offer</option>
                <option>Minimal &amp; Premium</option>
              </select>
            </div>
          )}

          {(activeTool === 'ad_writer' || activeTool === 'product_description') && (
            <textarea
              rows={3}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Key specs, offer details, sizes, or delivery info..."
              className="arctic-input w-full px-3.5 py-2.5 text-sm rounded-xl resize-none"
            />
          )}

          {activeTool === 'customer_reply' && (
            <>
              <select
                value={scenario}
                onChange={(e) => setScenario(e.target.value)}
                className="arctic-input w-full px-3 py-2.5 text-sm rounded-xl"
              >
                <option>Price Inquiry</option>
                <option>Discount / Bargaining</option>
                <option>Cash on Delivery Check</option>
                <option>Order Confirmation</option>
                <option>Out of Stock</option>
                <option>Complaint / Late Delivery</option>
              </select>
              <textarea
                rows={4}
                required
                value={customerMessage}
                onChange={(e) => setCustomerMessage(e.target.value)}
                placeholder='Paste customer message (e.g. "Bhai last price kya hogi?")'
                className="arctic-input w-full px-3.5 py-2.5 text-sm rounded-xl resize-none"
              />
            </>
          )}

          {activeTool === 'urdu_translator' && (
            <textarea
              rows={5}
              required
              value={sourceText}
              onChange={(e) => setSourceText(e.target.value)}
              placeholder="Enter English, Urdu, or Roman Urdu business text to translate..."
              className="arctic-input w-full px-3.5 py-2.5 text-sm rounded-xl resize-none"
            />
          )}

          {isInsightTool && (
            <div className="space-y-3">
              <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-xs text-[#475569] space-y-1 font-mono">
                <p className="text-[#2563EB] font-sans font-semibold mb-1.5">
                  Aggregate Snapshot Preview (No customer phone/PII sent)
                </p>
                <p className="tabular-nums">Recorded sales: {formatPkr(realSnapshot.totalSales)}</p>
                <p className="tabular-nums">Recorded expenses: {formatPkr(realSnapshot.totalExpenses)}</p>
                <p className="tabular-nums">
                  Catalog items: {products.length} ({realSnapshot.lowStockCount} low-stock)
                </p>
              </div>
              <textarea
                rows={2}
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Optional specific question (e.g. Which items should I restock first?)"
                className="arctic-input w-full px-3.5 py-2.5 text-sm rounded-xl resize-none"
              />
              <label className="flex items-start gap-2.5 text-xs text-[#475569] cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeMetricsConsent}
                  onChange={(e) => setIncludeMetricsConsent(e.target.checked)}
                  className="mt-0.5 rounded border-[#CBD5E1] accent-[#2563EB]"
                />
                <span>
                  I agree to share this aggregate shop snapshot to generate grounded analysis.
                </span>
              </label>
            </div>
          )}

          {error && (
            <p className="text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-4 py-2.5">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={generating}
            className="arctic-btn-primary w-full inline-flex items-center justify-center gap-2 py-3 text-sm font-semibold disabled:opacity-60 rounded-xl"
          >
            {generating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Generating...
              </>
            ) : (
              `Run ${AI_TOOL_LABELS[activeTool]}`
            )}
          </button>
        </form>

        {/* Output */}
        <div className="lg:col-span-7 arctic-card rounded-2xl flex flex-col min-h-[380px]">
          <div className="px-5 py-4 border-b border-[#E2E8F0] bg-[#F8FAFC]/60 flex flex-wrap items-center justify-between gap-2 rounded-t-2xl">
            <p className="text-sm font-semibold text-[#0F172A]">
              {output ? `${AI_TOOL_LABELS[activeTool]} · ${LANGUAGE_LABELS[outputLang]}` : 'Output'}
            </p>
            {output && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCopy(output, 'current')}
                  className="arctic-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg"
                >
                  {copiedId === 'current' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedId === 'current' ? 'Copied' : 'Copy'}
                </button>
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(output)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="arctic-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  WhatsApp
                </a>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving || savedFlag}
                  className="arctic-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold disabled:opacity-60 rounded-lg"
                >
                  {savedFlag ? <Check className="w-3.5 h-3.5" /> : <Bookmark className="w-3.5 h-3.5" />}
                  {savedFlag ? 'Saved' : 'Save'}
                </button>
              </div>
            )}
          </div>
          <div className="p-6 flex-1 flex flex-col">
            {generating ? (
              <div className="space-y-3 animate-pulse">
                <div className="h-4 bg-[#E2E8F0] rounded w-3/4" />
                <div className="h-4 bg-[#E2E8F0] rounded w-full" />
                <div className="h-4 bg-[#E2E8F0] rounded w-5/6" />
                <div className="h-4 bg-[#E2E8F0] rounded w-2/3" />
              </div>
            ) : output ? (
              <div
                dir={isRtl ? 'rtl' : 'ltr'}
                className={`whitespace-pre-wrap text-[#1E293B] flex-1 ${
                  isRtl ? 'font-urdu text-lg text-right' : 'text-sm leading-relaxed'
                }`}
              >
                {output}
              </div>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-center py-12">
                <div className="w-11 h-11 rounded-xl bg-[#EFF6FF] border border-[#DBEAFE] text-[#2563EB] flex items-center justify-center mb-3">
                  <Bot className="w-5 h-5" />
                </div>
                <p className="text-sm font-medium text-[#0F172A]">Ready to help</p>
                <p className="text-xs text-[#64748B] mt-1 max-w-xs">
                  Choose any tool above. AI insights never fabricate numbers and only analyze the
                  real totals you opt to share.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Saved History */}
      <div className="arctic-card rounded-2xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="font-display text-base font-semibold text-[#0F172A]">
            Saved AI drafts ({filteredHistory.length})
          </h2>
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={historySearch}
              onChange={(e) => setHistorySearch(e.target.value)}
              placeholder="Search saved drafts..."
              className="arctic-input w-full pl-9 pr-3 py-2 text-xs rounded-xl"
            />
          </div>
        </div>

        {historyError && (
          <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl text-sm bg-rose-50 border border-rose-200 text-rose-800">
            <span>{historyError}</span>
            <button
              type="button"
              onClick={() => setHistoryError(null)}
              className="text-xs font-semibold underline shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {filteredHistory.length === 0 ? (
          <p className="text-sm text-[#64748B] py-6 text-center">No saved AI items yet.</p>
        ) : (
          <div className="divide-y divide-[#E2E8F0]">
            {filteredHistory.slice(0, 20).map((rec) => {
              const rtl = rec.language === 'ur';
              return (
                <div key={rec.id} className="py-4 space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-[#0F172A]">{rec.title}</p>
                      <p className="text-xs text-[#64748B]">
                        {AI_TOOL_LABELS[rec.tool]} · {LANGUAGE_LABELS[rec.language]}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleCopy(rec.outputText, rec.id)}
                        aria-label={`Copy ${rec.title}`}
                        className="p-2 text-[#64748B] hover:text-[#0F172A] rounded-lg hover:bg-[#F1F5F9] transition-colors"
                      >
                        {copiedId === rec.id ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteRecord(rec.id)}
                        aria-label={`Delete ${rec.title}`}
                        className="p-2 text-[#64748B] hover:text-rose-600 rounded-lg hover:bg-rose-50 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <p
                    dir={rtl ? 'rtl' : 'ltr'}
                    className={`whitespace-pre-wrap text-[#1E293B] bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-3.5 ${
                      rtl ? 'font-urdu text-base text-right' : 'text-xs leading-relaxed'
                    }`}
                  >
                    {rec.outputText}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
