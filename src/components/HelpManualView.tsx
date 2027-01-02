import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Download,
  FileText,
  List,
  Search,
} from 'lucide-react';
import { ENGLISH_USER_MANUAL } from '../data/manualEnglish';
import { URDU_USER_MANUAL } from '../data/manualUrdu';
import type { ManualDiagramId, UserManualDocument } from '../data/manualTypes';
import { useLanguage } from '../i18n/LanguageContext';
import { downloadEnglishManualPdf, downloadUrduManualPdf } from '../utils/manualPdf';

function ManualDiagram({ id, isUrdu }: { id: ManualDiagramId; isUrdu: boolean }) {
  const steps: Record<ManualDiagramId, { en: string[]; ur: string[] }> = {
    overview_flow: {
      en: ['Sign In / Demo', 'Products & Stock', 'Counter POS', 'Reports & Sync'],
      ur: ['سائن ان / ڈیمو', 'مصنوعات اور اسٹاک', 'کاؤنٹر پی او ایس', 'رپورٹس اور سنک'],
    },
    barcode_sku: {
      en: ['Create SKU', 'Barcode & QR', 'Print Label', 'Scan at POS'],
      ur: ['ایس کے یو بنائیں', 'بارکوڈ اور کیو آر', 'لیبل پرنٹ', 'پی او ایس اسکین'],
    },
    pos_checkout: {
      en: ['Scan / Search', 'Cart & Discount', 'Confirm Sale', 'Print Receipt'],
      ur: ['اسکین / تلاش', 'کارٹ اور رعایت', 'فروخت کی تصدیق', 'رسید پرنٹ'],
    },
    tax_discount: {
      en: ['Subtotal', '− Discounts', '+ GST / Tax', 'Grand Total'],
      ur: ['ذیلی کل', '− رعایت', '+ ٹیکس', 'مجموعی کل'],
    },
    sync_lifecycle: {
      en: ['Sell Offline', 'OFF- Queue', 'Back Online', 'Auto-Sync'],
      ur: ['آف لائن فروخت', 'OFF- مقامی قطار', 'انٹرنیٹ واپسی', 'خودکار سنک'],
    },
    backup_restore: {
      en: ['Export JSON', 'FNV-1A Verify', 'Safe Merge', 'Zero Data Loss'],
      ur: ['JSON بیک اپ', 'چیک سم تصدیق', 'محفوظ مرج', 'صفر ڈیٹا نقصان'],
    },
  };
  const items = isUrdu ? steps[id].ur : steps[id].en;

  return (
    <div
      dir={isUrdu ? 'rtl' : 'ltr'}
      className="my-4 p-4 rounded-2xl bg-[#F8FAFC] dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-slate-700/80"
    >
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {items.map((label, idx) => {
          const isLast = idx === items.length - 1;
          return (
            <div key={label} className="flex items-center gap-2">
              <div
                className={`flex-1 rounded-xl border px-3 py-2.5 text-center ${
                  isLast
                    ? 'bg-[#2563EB] border-[#2563EB] text-white shadow-sm'
                    : 'bg-white dark:bg-[#111827] border-[#BFDBFE] dark:border-blue-500/35 text-[#0F172A] dark:text-slate-100'
                }`}
              >
                <span
                  className={`inline-block text-[10px] font-mono font-bold mb-0.5 ${
                    isLast ? 'text-sky-100' : 'text-[#2563EB] dark:text-blue-400'
                  }`}
                >
                  0{idx + 1}
                </span>
                <p
                  className={`text-xs font-semibold leading-snug ${
                    isUrdu ? 'font-urdu text-[13px]' : ''
                  }`}
                >
                  {label}
                </p>
              </div>
              {idx < items.length - 1 && (
                <span className="hidden sm:inline-flex text-[#2563EB] dark:text-blue-400 shrink-0">
                  {isUrdu ? (
                    <ArrowLeft className="w-3.5 h-3.5" />
                  ) : (
                    <ArrowRight className="w-3.5 h-3.5" />
                  )}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function HelpManualView() {
  const { lang, t } = useLanguage();
  const [selectedManual, setSelectedManual] = useState<'en' | 'ur'>(() =>
    lang === 'ur' ? 'ur' : 'en'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [activeChapterId, setActiveChapterId] = useState<string | null>(null);
  const [downloadingPdf, setDownloadingPdf] = useState<'en' | 'ur' | null>(null);
  const [pdfMessage, setPdfMessage] = useState<string | null>(null);

  const manual: UserManualDocument =
    selectedManual === 'ur' ? URDU_USER_MANUAL : ENGLISH_USER_MANUAL;
  const isManualUrdu = manual.language === 'ur';

  const filteredChapters = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return manual.chapters;
    return manual.chapters.filter((ch) => {
      const hay = [
        ch.number,
        ch.title,
        ch.summary,
        ...ch.steps,
        ...(ch.notes ?? []),
        ch.warning ?? '',
        ...(ch.table ? ch.table.rows.flat() : []),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [manual.chapters, searchQuery]);

  const focusedChapter = activeChapterId
    ? manual.chapters.find((c) => c.id === activeChapterId) ?? null
    : null;

  const focusedIndex = focusedChapter
    ? manual.chapters.findIndex((c) => c.id === focusedChapter.id)
    : -1;

  const handleDownloadPdf = async (target: 'en' | 'ur') => {
    setDownloadingPdf(target);
    setPdfMessage(null);
    try {
      if (target === 'en') {
        downloadEnglishManualPdf(ENGLISH_USER_MANUAL);
      } else {
        await downloadUrduManualPdf(URDU_USER_MANUAL);
      }
      setPdfMessage(
        target === 'en'
          ? 'English User Manual PDF downloaded (DukaanAI-User-Manual-English.pdf).'
          : 'اردو صارف دستی PDF ڈاؤن لوڈ ہو گئی (DukaanAI-User-Manual-Urdu.pdf)۔'
      );
    } catch (err) {
      setPdfMessage(
        err instanceof Error ? err.message : 'Could not generate PDF. Please try again.'
      );
    } finally {
      setDownloadingPdf(null);
    }
  };

  return (
    <div className="space-y-6 pb-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-[#2563EB] dark:text-blue-400 flex items-center gap-1.5">
            <BookOpen className="w-3.5 h-3.5" />
            <span>{t('nav.help')}</span>
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0F172A] dark:text-slate-100 tracking-tight mt-1">
            {t('help.title')}
          </h1>
          <p className="text-sm text-[#64748B] dark:text-slate-400 mt-1 max-w-2xl">{t('help.subtitle')}</p>
        </div>

        {/* Separate PDF downloads */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0" data-no-translate>
          <button
            type="button"
            disabled={downloadingPdf !== null}
            onClick={() => void handleDownloadPdf('en')}
            data-testid="download-en-manual-pdf"
            className="arctic-btn-secondary inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-xl disabled:opacity-60"
          >
            <Download className="w-3.5 h-3.5 text-[#2563EB] dark:text-blue-400" />
            <span>
              {downloadingPdf === 'en' ? 'Generating…' : 'English Manual (PDF)'}
            </span>
          </button>
          <button
            type="button"
            disabled={downloadingPdf !== null}
            onClick={() => void handleDownloadPdf('ur')}
            data-testid="download-ur-manual-pdf"
            className="arctic-btn-primary inline-flex items-center gap-2 px-3.5 py-2 text-xs font-urdu font-semibold rounded-xl disabled:opacity-60"
          >
            <Download className="w-3.5 h-3.5" />
            <span>
              {downloadingPdf === 'ur' ? 'تیار ہو رہی ہے…' : 'اردو دستی (PDF)'}
            </span>
          </button>
        </div>
      </div>

      {pdfMessage && (
        <div
          data-no-translate
          dir={pdfMessage.includes('اردو') ? 'rtl' : 'ltr'}
          className="rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/35 px-4 py-2.5 text-xs font-medium text-emerald-900 dark:text-emerald-200 flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
          <span className={pdfMessage.includes('اردو') ? 'font-urdu text-sm' : ''}>
            {pdfMessage}
          </span>
        </div>
      )}

      {/* Two Separate Manual Tabs + Search */}
      <div className="arctic-card rounded-2xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div
          className="inline-flex items-center p-1 rounded-xl bg-[#F1F5F9] dark:bg-slate-800/80 border border-[#E2E8F0] dark:border-slate-700/80 gap-1 self-start"
          data-no-translate
        >
          <button
            type="button"
            onClick={() => {
              setSelectedManual('en');
              setActiveChapterId(null);
            }}
            data-testid="tab-english-manual"
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
              selectedManual === 'en'
                ? 'bg-white dark:bg-[#111827] text-[#0F172A] dark:text-slate-100 shadow-sm border border-[#CBD5E1]/70'
                : 'text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white'
            }`}
          >
            <FileText className="w-3.5 h-3.5 text-[#2563EB] dark:text-blue-400" />
            <span>English User Manual (20)</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSelectedManual('ur');
              setActiveChapterId(null);
            }}
            data-testid="tab-urdu-manual"
            className={`px-3.5 py-2 text-xs font-urdu font-semibold rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
              selectedManual === 'ur'
                ? 'bg-white dark:bg-[#111827] text-[#0F172A] dark:text-slate-100 shadow-sm border border-[#CBD5E1]/70'
                : 'text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white'
            }`}
          >
            <FileText className="w-3.5 h-3.5 text-emerald-600" />
            <span>اردو صارف دستی (20)</span>
          </button>
        </div>

        <div className="relative w-full sm:w-72" data-no-translate>
          <Search className="w-4 h-4 text-[#64748B] dark:text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            dir={isManualUrdu ? 'rtl' : 'ltr'}
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setActiveChapterId(null);
            }}
            placeholder={
              isManualUrdu ? 'ابواب یا موضوعات تلاش کریں…' : 'Search chapters or topics…'
            }
            className={`arctic-input w-full pl-9 pr-3 py-2 text-xs rounded-xl ${
              isManualUrdu ? 'font-urdu text-sm' : ''
            }`}
          />
        </div>
      </div>

      {/* Strictly isolated manual document body (preserves pure EN LTR or pure UR RTL) */}
      <div
        dir={manual.dir}
        lang={manual.language}
        data-no-translate
        data-testid="manual-document-body"
        className={`grid grid-cols-1 lg:grid-cols-12 gap-6 items-start ${
          isManualUrdu ? 'font-urdu' : ''
        }`}
      >
        {/* Table of Contents */}
        <aside className="lg:col-span-4 arctic-card rounded-2xl p-4 lg:sticky lg:top-20">
          <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-[#E2E8F0] dark:border-slate-700/80">
            <h2 className="text-sm font-bold text-[#0F172A] dark:text-slate-100 flex items-center gap-2">
              <List className="w-4 h-4 text-[#2563EB] dark:text-blue-400 shrink-0" />
              <span>{isManualUrdu ? 'فہرستِ مضامین' : 'Table of Contents'}</span>
            </h2>
            <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded-md bg-[#EFF6FF] dark:bg-blue-500/15 text-[#2563EB] dark:text-blue-400">
              {filteredChapters.length}/20
            </span>
          </div>

          <button
            type="button"
            onClick={() => setActiveChapterId(null)}
            className={`w-full text-start px-3 py-2 rounded-xl text-xs font-semibold mb-1.5 transition-colors cursor-pointer ${
              !focusedChapter
                ? 'bg-[#EFF6FF] dark:bg-blue-500/15 text-[#1D4ED8] dark:text-blue-400 border border-[#BFDBFE] dark:border-blue-500/35'
                : 'text-[#475569] dark:text-slate-300 hover:bg-[#F8FAFC] dark:hover:bg-slate-800'
            }`}
          >
            {isManualUrdu ? 'تمام 20 ابواب دیکھیں' : 'View All 20 Chapters'}
          </button>

          <div className="space-y-0.5 max-h-[60vh] overflow-y-auto pr-1">
            {filteredChapters.map((ch) => {
              const active = focusedChapter?.id === ch.id;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => setActiveChapterId(ch.id)}
                  className={`w-full text-start px-3 py-2 rounded-xl text-xs transition-colors flex items-start gap-2 cursor-pointer ${
                    active
                      ? 'bg-[#2563EB] text-white font-semibold'
                      : 'text-[#334155] dark:text-slate-200 hover:bg-[#F8FAFC] dark:hover:bg-slate-800'
                  }`}
                >
                  <span
                    className={`font-mono text-[10px] font-bold px-1.5 py-0.5 rounded shrink-0 mt-0.5 ${
                      active ? 'bg-white/20 text-white' : 'bg-[#F1F5F9] dark:bg-slate-800/80 text-[#475569] dark:text-slate-300'
                    }`}
                  >
                    {String(ch.number).padStart(2, '0')}
                  </span>
                  <span className={isManualUrdu ? 'text-[13px] leading-snug' : 'leading-snug'}>
                    {ch.title}
                  </span>
                </button>
              );
            })}
          </div>
        </aside>

        {/* Manual Content */}
        <div className="lg:col-span-8 space-y-5">
          {/* Manual Cover Banner */}
          <div className="rounded-2xl bg-gradient-to-br from-[#0B1426] via-[#101F3F] to-[#1E3A8A] text-white p-6 shadow-md">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-sky-300">
              {manual.version} · {manual.updatedLabel}
            </p>
            <h2
              className={`font-bold mt-1.5 ${
                isManualUrdu ? 'text-2xl sm:text-3xl leading-relaxed' : 'font-display text-2xl sm:text-3xl'
              }`}
            >
              {manual.title}
            </h2>
            <p className={`text-slate-200 mt-1.5 ${isManualUrdu ? 'text-base' : 'text-sm'}`}>
              {manual.subtitle}
            </p>
            <p
              className={`text-slate-300 mt-3 pt-3 border-t border-white/15 ${
                isManualUrdu ? 'text-sm leading-loose' : 'text-xs leading-relaxed'
              }`}
            >
              {manual.coverNote}
            </p>
          </div>

          {filteredChapters.length === 0 ? (
            <div className="arctic-card rounded-2xl p-8 text-center text-sm text-[#64748B] dark:text-slate-400">
              {isManualUrdu
                ? 'آپ کی تلاش کے مطابق کوئی باب نہیں ملا۔'
                : 'No chapters matched your search.'}
            </div>
          ) : (
            (focusedChapter ? [focusedChapter] : filteredChapters).map((ch) => (
              <article
                key={ch.id}
                id={`manual-ch-${ch.id}`}
                className="arctic-card rounded-2xl p-5 sm:p-6 space-y-3"
              >
                <div className="flex items-start gap-3 pb-3 border-b border-[#E2E8F0] dark:border-slate-700/80">
                  <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-lg bg-[#EFF6FF] dark:bg-blue-500/15 border border-[#BFDBFE] dark:border-blue-500/35 text-[#1D4ED8] dark:text-blue-400 shrink-0">
                    {String(ch.number).padStart(2, '0')}
                  </span>
                  <div className="min-w-0">
                    <h3
                      className={`font-bold text-[#0F172A] dark:text-slate-100 ${
                        isManualUrdu ? 'text-xl leading-snug' : 'font-display text-lg'
                      }`}
                    >
                      {ch.title}
                    </h3>
                    <p
                      className={`text-[#64748B] dark:text-slate-400 mt-1 ${
                        isManualUrdu ? 'text-sm leading-loose' : 'text-sm leading-relaxed'
                      }`}
                    >
                      {ch.summary}
                    </p>
                  </div>
                </div>

                {ch.diagram && <ManualDiagram id={ch.diagram} isUrdu={isManualUrdu} />}

                <ol className="space-y-2.5 list-none">
                  {ch.steps.map((step, idx) => (
                    <li
                      key={idx}
                      className={`flex items-start gap-2.5 text-[#1E293B] dark:text-slate-100 ${
                        isManualUrdu ? 'text-[15px] leading-loose' : 'text-sm leading-relaxed'
                      }`}
                    >
                      <span className="font-mono text-[11px] font-bold w-5 h-5 rounded-full bg-[#F1F5F9] dark:bg-slate-800/80 border border-[#CBD5E1] dark:border-slate-700 text-[#334155] dark:text-slate-200 flex items-center justify-center shrink-0 mt-1">
                        {idx + 1}
                      </span>
                      <span className="min-w-0">{step}</span>
                    </li>
                  ))}
                </ol>

                {ch.table && (
                  <div className="overflow-x-auto rounded-xl border border-[#E2E8F0] dark:border-slate-700/80 mt-3">
                    <table className="w-full text-start border-collapse">
                      <thead>
                        <tr className="bg-[#0F172A] text-white text-xs">
                          {ch.table.headers.map((h) => (
                            <th key={h} className="px-3 py-2 text-start font-semibold">
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {ch.table.rows.map((row, rIdx) => (
                          <tr
                            key={rIdx}
                            className={rIdx % 2 === 0 ? 'bg-[#F8FAFC] dark:bg-[#0F172A]' : 'bg-white dark:bg-[#111827]'}
                          >
                            {row.map((cell, cIdx) => (
                              <td
                                key={cIdx}
                                className={`px-3 py-2 border-t border-[#E2E8F0] dark:border-slate-700/80 text-xs text-[#1E293B] dark:text-slate-100 ${
                                  cIdx === 0 ? 'font-mono font-bold text-[#1D4ED8] dark:text-blue-400' : ''
                                }`}
                              >
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {ch.notes && ch.notes.length > 0 && (
                  <div className="rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/35 p-3.5 space-y-1.5">
                    {ch.notes.map((n, i) => (
                      <p
                        key={i}
                        className={`text-emerald-900 dark:text-emerald-200 flex items-start gap-2 ${
                          isManualUrdu ? 'text-sm leading-loose' : 'text-xs leading-relaxed'
                        }`}
                      >
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-1" />
                        <span>{n}</span>
                      </p>
                    ))}
                  </div>
                )}

                {ch.warning && (
                  <div className="rounded-xl bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/35 p-3.5 flex items-start gap-2 text-amber-900 dark:text-amber-200">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-1" />
                    <p
                      className={`font-medium ${
                        isManualUrdu ? 'text-sm leading-loose' : 'text-xs leading-relaxed'
                      }`}
                    >
                      {ch.warning}
                    </p>
                  </div>
                )}
              </article>
            ))
          )}

          {focusedChapter && (
            <div className="flex items-center justify-between gap-3 pt-2">
              <button
                type="button"
                disabled={focusedIndex <= 0}
                onClick={() =>
                  setActiveChapterId(manual.chapters[focusedIndex - 1]?.id ?? null)
                }
                className="arctic-btn-secondary px-3.5 py-2 text-xs font-semibold rounded-xl disabled:opacity-40"
              >
                {isManualUrdu ? 'پچھلا باب' : 'Previous Chapter'}
              </button>
              <button
                type="button"
                onClick={() => setActiveChapterId(null)}
                className="text-xs font-semibold text-[#2563EB] dark:text-blue-400 hover:underline cursor-pointer"
              >
                {isManualUrdu ? 'تمام ابواب' : 'All Chapters'}
              </button>
              <button
                type="button"
                disabled={focusedIndex >= manual.chapters.length - 1}
                onClick={() =>
                  setActiveChapterId(manual.chapters[focusedIndex + 1]?.id ?? null)
                }
                className="arctic-btn-primary px-3.5 py-2 text-xs font-semibold rounded-xl disabled:opacity-40"
              >
                {isManualUrdu ? 'اگلا باب' : 'Next Chapter'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
