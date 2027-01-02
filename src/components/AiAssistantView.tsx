import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bookmark,
  Bot,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  FolderOpen,
  HardDrive,
  Languages,
  Loader2,
  Megaphone,
  MessageSquareText,
  Package,
  Play,
  Power,
  RefreshCw,
  Search,
  Send,
  Settings2,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  TrendingUp,
  X,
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
import {
  applyConfirmedAiAction,
  cancelLocalAiGeneration,
  fetchLocalAiConfig,
  fetchLocalAiStatus,
  fetchReadOnlyAiAnalytics,
  loadLocalAiModel,
  runLocalAiGenerate,
  saveLocalAiConfig,
  testLocalAiConnection,
  unloadLocalAiModel,
  verifyLocalAiModelChecksum,
  type LocalAiEngineMode,
  type LocalAiPreset,
  type LocalAiSettings,
  type LocalAiStatus,
  type LocalAiTaskType,
  type ProposedAiAction,
  type ReadOnlyShopAnalytics,
} from '../utils/localAiApi';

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
  authToken?: string | null;
  isOwner?: boolean;
  onRefreshWorkspace?: () => Promise<void>;
  demoMode?: boolean;
}

const TOOL_TABS: {
  id: LocalAiTaskType;
  saveAs: AiToolType;
  label: string;
  icon: typeof Megaphone;
  group: 'assistant' | 'content';
}[] = [
  { id: 'assistant_qa', saveAs: 'business_insight', label: 'Chat & Q&A', icon: Bot, group: 'assistant' },
  { id: 'sales_analysis', saveAs: 'sales_summary', label: 'Sales Analysis', icon: TrendingUp, group: 'assistant' },
  { id: 'inventory_analysis', saveAs: 'low_stock_advice', label: 'Inventory', icon: AlertTriangle, group: 'assistant' },
  { id: 'demand_forecast', saveAs: 'business_insight', label: 'Demand', icon: BarChart3, group: 'assistant' },
  { id: 'product_description', saveAs: 'product_description', label: 'Product Desc', icon: Package, group: 'content' },
  { id: 'marketing_message', saveAs: 'ad_writer', label: 'Marketing', icon: Megaphone, group: 'content' },
  { id: 'customer_reply', saveAs: 'customer_reply', label: 'Cust. Reply', icon: MessageSquareText, group: 'content' },
  { id: 'urdu_translator', saveAs: 'urdu_translator', label: 'Urdu Translate', icon: Languages, group: 'content' },
];

const SUGGESTED_QUESTIONS: Record<'en' | 'ur', string[]> = {
  en: [
    'Which products should I reorder before the weekend?',
    'Summarize my top sales trends from this week',
    'How can I improve my net profit margin?',
    'Draft a short WhatsApp promo for slow-moving stock',
  ],
  ur: [
    'اس ہفتے کے آخر سے پہلے کون سی اشیاء دوبارہ منگوائیں؟',
    'اس ہفتے کی فروخت کا مختصر خلاصہ بتائیں',
    'منافع کا تناسب بہتر بنانے کے لیے کیا کریں؟',
    'کم فروخت ہونے والی اشیاء کے لیے واٹس ایپ اشتہار لکھیں',
  ],
};

function statusBadgeMeta(state: LocalAiStatus['state']) {
  switch (state) {
    case 'connected_api':
      return { label: 'Local Qwen API · Connected', cls: 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/35 text-emerald-800 dark:text-emerald-300', dot: 'bg-emerald-500' };
    case 'running':
      return { label: 'llama.cpp · Running', cls: 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/35 text-emerald-800 dark:text-emerald-300', dot: 'bg-emerald-500' };
    case 'busy':
      return { label: 'Generating...', cls: 'bg-blue-50 dark:bg-blue-500/15 border-blue-200 dark:border-blue-500/35 text-blue-800 dark:text-blue-300', dot: 'bg-blue-500 animate-pulse' };
    case 'loading':
      return { label: 'Loading Model...', cls: 'bg-blue-50 dark:bg-blue-500/15 border-blue-200 dark:border-blue-500/35 text-blue-800 dark:text-blue-300', dot: 'bg-blue-500 animate-pulse' };
    case 'ready_unloaded':
      return { label: 'Ready (Unloaded)', cls: 'bg-sky-50 dark:bg-sky-500/15 border-sky-200 dark:border-sky-500/35 text-sky-800 dark:text-sky-300', dot: 'bg-sky-500' };
    case 'low_memory':
      return { label: 'Low RAM', cls: 'bg-amber-50 dark:bg-amber-500/15 border-amber-300 dark:border-amber-500/40 text-amber-900 dark:text-amber-200', dot: 'bg-amber-500' };
    case 'engine_missing':
      return { label: 'Local AI Server Offline', cls: 'bg-amber-50 dark:bg-amber-500/15 border-amber-200 dark:border-amber-500/35 text-amber-900 dark:text-amber-200', dot: 'bg-amber-500' };
    case 'model_missing':
      return { label: 'Model Not Selected', cls: 'bg-amber-50 dark:bg-amber-500/15 border-amber-200 dark:border-amber-500/35 text-amber-900 dark:text-amber-200', dot: 'bg-amber-500' };
    case 'error':
      return { label: 'Engine Error', cls: 'bg-rose-50 dark:bg-rose-500/15 border-rose-200 dark:border-rose-500/35 text-rose-800 dark:text-rose-300', dot: 'bg-rose-500' };
    default:
      return { label: 'Disabled / Unconfigured', cls: 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700/80 text-slate-700 dark:text-slate-200', dot: 'bg-slate-400' };
  }
}

export function AiAssistantView({
  profile,
  products,
  transactions,
  records,
  onSaveRecord,
  onDeleteRecord,
  authToken = null,
  isOwner = false,
  onRefreshWorkspace,
  demoMode = false,
}: AiAssistantViewProps) {
  const [activeTask, setActiveTask] = useState<LocalAiTaskType>('assistant_qa');
  const [language, setLanguage] = useState<LanguageCode>(profile?.defaultLanguage ?? 'en');
  const [productName, setProductName] = useState('');
  const [priceInput, setPriceInput] = useState('');
  const [platform, setPlatform] = useState('WhatsApp & Instagram');
  const [tone, setTone] = useState('Friendly & Persuasive');
  const [details, setDetails] = useState('');
  const [scenario, setScenario] = useState('Price Inquiry');
  const [promptInput, setPromptInput] = useState('');
  const [salesPeriodTab, setSalesPeriodTab] = useState<'daily' | 'weekly' | 'monthly'>('weekly');

  // Local llama.cpp engine state
  const [aiStatus, setAiStatus] = useState<LocalAiStatus | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [configLoading, setConfigLoading] = useState(false);
  const [configSaving, setConfigSaving] = useState(false);
  const [configMsg, setConfigMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [aiSettings, setAiSettings] = useState<LocalAiSettings | null>(null);
  const [presets, setPresets] = useState<LocalAiPreset[]>([]);
  const [discoveredModels, setDiscoveredModels] = useState<
    Array<{ path: string; fileName: string; sizeMb: number; valid: boolean }>
  >([]);
  const [engineBusyAction, setEngineBusyAction] = useState<'load' | 'unload' | 'verify' | 'probe' | null>(null);

  // Read-only exact SQLite analytics (always available even without LLM loaded)
  const [analytics, setAnalytics] = useState<ReadOnlyShopAnalytics | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [proposedActions, setProposedActions] = useState<ProposedAiAction[]>([]);
  const [applyingActionId, setApplyingActionId] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Inference output
  const [generating, setGenerating] = useState(false);
  const [lastAskedPrompt, setLastAskedPrompt] = useState('');
  const [output, setOutput] = useState('');
  const [outputLang, setOutputLang] = useState<LanguageCode>('en');
  const [outputStats, setOutputStats] = useState<{
    model: string;
    durationMs: number;
    tokensPerSec: number;
    completionTokens: number;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedFlag, setSavedFlag] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [historySearch, setHistorySearch] = useState('');

  const activeTabMeta = TOOL_TABS.find((t) => t.id === activeTask) || TOOL_TABS[0];
  const isContentTask = activeTabMeta.group === 'content';

  const refreshStatus = useCallback(async (force = false) => {
    if (!authToken || demoMode) return;
    try {
      const s = await fetchLocalAiStatus(authToken, force);
      setAiStatus(s);
    } catch {
      // Status poll failure must not disturb POS
    }
  }, [authToken, demoMode]);

  const handleTestConnection = useCallback(async () => {
    if (!authToken || demoMode) return;
    setEngineBusyAction('probe');
    setConfigMsg(null);
    setError(null);
    try {
      const res = await testLocalAiConnection(authToken);
      setAiStatus(res.status);
      if (res.ok) {
        const modelsNote =
          res.probe.models.length > 0
            ? ` Detected model(s): ${res.probe.models.slice(0, 3).join(', ')}.`
            : '';
        setConfigMsg({
          kind: 'ok',
          text: `Connected to local Qwen API at ${res.status.externalApiUrl || 'http://127.0.0.1:2414/v1/chat/completions'}.${modelsNote}`,
        });
      } else {
        setConfigMsg({
          kind: 'err',
          text:
            res.probe.error ||
            'Local Qwen API was not detected on 127.0.0.1:2414. Start the local server or configure llama-server.exe.',
        });
      }
    } catch (err) {
      setConfigMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Could not test local AI server connection.',
      });
    } finally {
      setEngineBusyAction(null);
    }
  }, [authToken, demoMode]);

  const refreshAnalytics = useCallback(async () => {
    if (!authToken || demoMode) return;
    setAnalyticsLoading(true);
    try {
      const data = await fetchReadOnlyAiAnalytics(authToken);
      setAnalytics(data);
      setProposedActions(isOwner ? data.suggestedActions : []);
    } catch {
      // Silent fallback
    } finally {
      setAnalyticsLoading(false);
    }
  }, [authToken, demoMode, isOwner]);

  const loadOwnerConfig = useCallback(async () => {
    if (!authToken || !isOwner || demoMode) return;
    setConfigLoading(true);
    setConfigMsg(null);
    try {
      const cfg = await fetchLocalAiConfig(authToken);
      setAiSettings(cfg.settings);
      setAiStatus(cfg.status);
      setPresets(cfg.presets);
      setDiscoveredModels(cfg.discoveredModels);
    } catch (err) {
      setConfigMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Could not load local AI settings.',
      });
    } finally {
      setConfigLoading(false);
    }
  }, [authToken, isOwner, demoMode]);

  useEffect(() => {
    void refreshStatus();
    void refreshAnalytics();
    const timer = setInterval(() => void refreshStatus(), 15_000);
    return () => clearInterval(timer);
  }, [refreshStatus, refreshAnalytics]);

  useEffect(() => {
    if (settingsOpen && isOwner) {
      void loadOwnerConfig();
    }
  }, [settingsOpen, isOwner, loadOwnerConfig]);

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

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken || !aiSettings) return;
    setConfigSaving(true);
    setConfigMsg(null);
    try {
      const res = await saveLocalAiConfig(authToken, aiSettings);
      setAiSettings(res.settings);
      setAiStatus(res.status);
      setConfigMsg({
        kind: 'ok',
        text: 'Local AI settings saved. Model remains unloaded until you run an AI request or click Load.',
      });
    } catch (err) {
      setConfigMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to save settings.',
      });
    } finally {
      setConfigSaving(false);
    }
  };

  const handleLoadModel = async () => {
    if (!authToken) return;
    setEngineBusyAction('load');
    setConfigMsg(null);
    setError(null);
    try {
      const s = await loadLocalAiModel(authToken);
      setAiStatus(s);
      setConfigMsg({ kind: 'ok', text: `Loaded ${s.modelName} into RAM safely.` });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not load model.';
      setError(msg);
      setConfigMsg({ kind: 'err', text: msg });
      await refreshStatus();
    } finally {
      setEngineBusyAction(null);
    }
  };

  const handleUnloadModel = async () => {
    if (!authToken) return;
    setEngineBusyAction('unload');
    setConfigMsg(null);
    try {
      const s = await unloadLocalAiModel(authToken);
      setAiStatus(s);
      setConfigMsg({ kind: 'ok', text: 'Unloaded model and released memory back to Windows.' });
    } catch (err) {
      setConfigMsg({ kind: 'err', text: err instanceof Error ? err.message : 'Unload failed.' });
    } finally {
      setEngineBusyAction(null);
    }
  };

  const handleVerifyChecksum = async () => {
    if (!authToken) return;
    setEngineBusyAction('verify');
    setConfigMsg(null);
    try {
      const res = await verifyLocalAiModelChecksum(authToken);
      setAiStatus(res.status);
      setAiSettings((prev) => (prev ? { ...prev, modelSha256: res.sha256 } : prev));
      setConfigMsg({
        kind: 'ok',
        text:
          res.matchedPrevious === true
            ? `Model integrity verified (${res.fileName}, SHA-256 matches pinned hash).`
            : `SHA-256 checksum pinned for ${res.fileName}. Future loads will detect tampering.`,
      });
    } catch (err) {
      setConfigMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Model checksum verification failed.',
      });
    } finally {
      setEngineBusyAction(null);
    }
  };

  const handlePickModelDesktop = async () => {
    const picker = window.dukaanDesktop?.ai?.pickModelFile;
    if (!picker) return;
    const res = await picker();
    if (!res.canceled && res.filePath) {
      setAiSettings((prev) =>
        prev ? { ...prev, modelPath: res.filePath!, modelSha256: '' } : prev
      );
    }
  };

  const handlePickEngineDesktop = async () => {
    const picker = window.dukaanDesktop?.ai?.pickEngineBinary;
    if (!picker) return;
    const res = await picker();
    if (!res.canceled && res.filePath) {
      setAiSettings((prev) =>
        prev ? { ...prev, llamaServerPath: res.filePath! } : prev
      );
    }
  };

  const handleOpenModelsFolder = async () => {
    await window.dukaanDesktop?.ai?.openModelsFolder?.();
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavedFlag(false);
    setOutput('');
    setOutputStats(null);

    if (demoMode || !authToken) {
      setError('Sign in to your local shop account to run the offline llama.cpp AI engine.');
      return;
    }

    if ((activeTask === 'product_description' || activeTask === 'marketing_message') && !productName.trim()) {
      setError('Please enter a product name.');
      return;
    }
    if ((activeTask === 'customer_reply' || activeTask === 'urdu_translator') && !promptInput.trim()) {
      setError(
        activeTask === 'customer_reply'
          ? 'Please enter the customer message.'
          : 'Please enter the text to translate.'
      );
      return;
    }

    const parsedPrice =
      priceInput.trim() !== '' && Number.isFinite(Number(priceInput))
        ? Math.min(LIMITS.maxAmountPkr, Math.max(0, Number(priceInput)))
        : undefined;

    setLastAskedPrompt(
      promptInput.trim() || productName.trim() || `Run ${activeTabMeta.label}`
    );
    setGenerating(true);
    try {
      const result = await runLocalAiGenerate(authToken, {
        task: activeTask,
        language,
        prompt: promptInput.trim(),
        productName: productName.trim() || undefined,
        pricePkr: parsedPrice,
        platform,
        tone,
        details: details.trim() || undefined,
        scenario,
      });
      setOutput(result.text);
      setOutputLang(language);
      setOutputStats({
        model: result.model,
        durationMs: result.durationMs,
        tokensPerSec: result.tokensPerSec,
        completionTokens: result.completionTokens,
      });
      setAiStatus(result.status);
      if (isOwner && result.suggestedActions?.length) {
        setProposedActions(result.suggestedActions);
      }
    } catch (err) {
      const typed = err as Error & { status?: LocalAiStatus };
      setError(typed.message || 'Local AI engine could not generate a response.');
      if (typed.status) setAiStatus(typed.status);
    } finally {
      setGenerating(false);
    }
  };

  const handleStop = async () => {
    if (!authToken) return;
    await cancelLocalAiGeneration(authToken);
    setGenerating(false);
    setError('Generation stopped. POS remains fully responsive.');
    await refreshStatus();
  };

  const handleApplyProposal = async (action: ProposedAiAction) => {
    if (!authToken || !isOwner) return;
    setApplyingActionId(action.id);
    setActionMsg(null);
    try {
      const res = await applyConfirmedAiAction(authToken, action);
      setProposedActions((prev) => prev.filter((a) => a.id !== action.id));
      setActionMsg({ kind: 'ok', text: res.summary });
      await onRefreshWorkspace?.();
      await refreshAnalytics();
    } catch (err) {
      setActionMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to apply confirmed action.',
      });
    } finally {
      setApplyingActionId(null);
    }
  };

  const handleSaveDraft = async () => {
    if (!output.trim() || savedFlag) return;
    setSaving(true);
    try {
      await onSaveRecord({
        tool: activeTabMeta.saveAs,
        title: `${activeTabMeta.label} (${todayIsoDate()})`.slice(0, LIMITS.titleMax),
        language: outputLang,
        inputSummary: (promptInput.trim() || productName.trim() || activeTabMeta.label).slice(
          0,
          LIMITS.inputSummaryMax
        ),
        outputText: output.slice(0, LIMITS.outputTextMax),
        pricePkr: priceInput.trim() ? Number(priceInput) : undefined,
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

  const badge = statusBadgeMeta(aiStatus?.state ?? 'unconfigured');
  const activePeriodStats = analytics?.[salesPeriodTab] ?? null;
  const isRtl = outputLang === 'ur';

  return (
    <div className="space-y-5">
      {/* Executive Deep Navy AI Workspace Banner */}
      <section className="hero-navy-banner rounded-2xl p-5 sm:p-6 text-white">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#8B5CF6] via-[#6366F1] to-[#3B82F6] shadow-[0_8px_22px_-6px_rgba(139,92,246,0.6)] flex items-center justify-center shrink-0 ring-2 ring-white/15">
              <Sparkles className="w-6 h-6 text-white" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-[#5EEAD4] tracking-wide uppercase">
                100% Offline · Local Qwen API / llama.cpp · Zero Cloud APIs
              </p>
              <h1 className="font-display text-xl sm:text-2xl font-bold tracking-[-0.02em] text-white mt-0.5">
                AI Business Assistant
              </h1>
              <p className="text-xs sm:text-sm text-slate-300 mt-0.5">
                Connects automatically to your local Qwen API (
                <span className="font-mono text-slate-100">127.0.0.1:2414</span>) with{' '}
                <span className="font-mono text-slate-100">
                  {aiStatus?.externalApiModel || 'bartowski/Qwen2.5.1-Coder-1.5B-Instruct-GGUF:Q4_K_M'}
                </span>{' '}
                or managed <span className="font-mono text-slate-100">llama.cpp</span>. Zero shop data leaves this computer.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap xl:flex-nowrap items-center gap-2 shrink-0">
            <span
              data-testid="ai-engine-status-badge"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-semibold whitespace-nowrap ${badge.cls}`}
            >
              <span className={`w-2 h-2 rounded-full ${badge.dot}`} />
              {badge.label}
            </span>

            {aiStatus?.memory && (
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-mono tabular-nums whitespace-nowrap ${
                  aiStatus.memory.isLowMemory
                    ? 'bg-amber-50 dark:bg-amber-500/15 border-amber-300 dark:border-amber-500/40 text-amber-900 dark:text-amber-200'
                    : 'bg-white/10 border-white/15 text-slate-100'
                }`}
                title="System RAM available for safe local AI inference"
              >
                <Cpu className="w-3.5 h-3.5 text-[#5EEAD4]" />
                {Math.round((aiStatus.memory.freeMb / 1024) * 10) / 10} GB free /{' '}
                {Math.round((aiStatus.memory.totalMb / 1024) * 10) / 10} GB
              </span>
            )}

            {!demoMode && authToken && (
              <button
                type="button"
                onClick={() => void handleTestConnection()}
                disabled={engineBusyAction !== null}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
                title="Check local Qwen API at 127.0.0.1:2414"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${engineBusyAction === 'probe' ? 'animate-spin' : ''}`} />
                Check Server
              </button>
            )}

            {isOwner && !demoMode && (
              <>
                {aiStatus?.activeBackend === 'llama.cpp' && aiStatus?.running ? (
                  <button
                    type="button"
                    onClick={() => void handleUnloadModel()}
                    disabled={engineBusyAction !== null}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Power className="w-3.5 h-3.5" />
                    Unload
                  </button>
                ) : aiStatus?.activeBackend !== 'external_api' ? (
                  <button
                    type="button"
                    onClick={() => void handleLoadModel()}
                    disabled={engineBusyAction !== null || !aiStatus?.ready}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {engineBusyAction === 'load' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Play className="w-3.5 h-3.5" />
                    )}
                    Load Model
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => setSettingsOpen((v) => !v)}
                  className="btn-pos-complete inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl whitespace-nowrap cursor-pointer"
                >
                  <Settings2 className="w-3.5 h-3.5" />
                  {settingsOpen ? 'Hide Setup' : 'Model Setup'}
                </button>
              </>
            )}
          </div>
        </div>
      </section>

      {/* Honest Engine Missing / Low RAM Banner */}
      {aiStatus && !aiStatus.ready && !demoMode && (
        <div
          data-testid="ai-setup-notice"
          className="rounded-2xl border border-amber-200 dark:border-amber-500/35 bg-amber-50/90 dark:bg-amber-500/10 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="text-xs sm:text-sm text-amber-950 dark:text-amber-100 space-y-0.5">
              <p className="font-semibold">
                {aiStatus.state === 'engine_missing'
                  ? `Local Qwen API not detected at ${aiStatus.externalApiUrl || 'http://127.0.0.1:2414/v1/chat/completions'} (and llama-server.exe is not configured).`
                  : 'No valid Qwen 2.5 GGUF model file is selected yet.'}
              </p>
              <p className="text-amber-900/90 dark:text-amber-200/90">
                Start your local OpenAI-compatible server for{' '}
                <strong className="font-mono">
                  {aiStatus.externalApiModel || 'bartowski/Qwen2.5.1-Coder-1.5B-Instruct-GGUF:Q4_K_M'}
                </strong>{' '}
                (no <code className="font-mono">llama-server.exe</code> needed), or configure managed{' '}
                <code className="font-mono">llama.cpp</code> below. Exact Local Analytics stays available 100% offline with zero fake replies.
              </p>
            </div>
          </div>
          {isOwner && !settingsOpen && (
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="px-3.5 py-2 rounded-xl bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 transition-colors shrink-0 cursor-pointer"
            >
              Configure Local AI
            </button>
          )}
        </div>
      )}

      {/* Owner-Only Local AI Model & 8GB RAM Configuration Panel */}
      {settingsOpen && isOwner && (
        <div className="arctic-card rounded-2xl p-6 space-y-5 border-[#BFDBFE] dark:border-blue-500/35">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-[#0F172A] dark:text-slate-100">
                Local Qwen API &amp; llama.cpp Settings (Owner Only)
              </h2>
              <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
                Auto mode detects your running local OpenAI-compatible Qwen server at{' '}
                <code className="font-mono">127.0.0.1:2414</code> first (no{' '}
                <code className="font-mono">llama-server.exe</code> required) and keeps managed{' '}
                <code className="font-mono">llama.cpp</code> available as an alternative.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSettingsOpen(false)}
              className="p-1.5 rounded-lg text-[#64748B] dark:text-slate-400 hover:bg-[#F1F5F9] dark:hover:bg-slate-700/80"
              aria-label="Close AI settings"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Recommended Model Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {presets.map((preset) => (
              <div
                key={preset.id}
                className={`rounded-xl border p-4 space-y-1.5 ${
                  preset.recommended
                    ? 'border-[#2563EB] bg-[#EFF6FF]/60 dark:bg-blue-500/15'
                    : 'border-[#E2E8F0] dark:border-slate-700/80 bg-[#F8FAFC] dark:bg-[#0F172A]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-[#0F172A] dark:text-slate-100">{preset.name}</p>
                  {preset.recommended && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-[#2563EB] text-white">
                      Recommended
                    </span>
                  )}
                </div>
                <p className="text-[11px] font-mono text-[#475569] dark:text-slate-300">
                  {preset.quantization} · ~{preset.approxSizeMb} MB · {preset.recommendedRamGb}GB+ RAM
                </p>
                <p className="text-xs text-[#475569] dark:text-slate-300">{preset.description}</p>
                <p className="text-[11px] text-[#64748B] dark:text-slate-400 break-all">
                  Expected file: <span className="font-mono">{preset.filename}</span>
                </p>
              </div>
            ))}
          </div>

          {configLoading || !aiSettings ? (
            <div className="py-6 text-center text-xs text-[#64748B] dark:text-slate-400">Loading settings...</div>
          ) : (
            <form onSubmit={handleSaveSettings} className="space-y-4">
              {/* Existing Local OpenAI-Compatible Qwen API */}
              <div className="rounded-xl border border-emerald-200/80 dark:border-emerald-500/30 bg-emerald-50/40 dark:bg-emerald-500/10 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-[#0F172A] dark:text-slate-100">
                      Existing Local Qwen API (OpenAI-Compatible · Recommended)
                    </p>
                    <p className="text-[11px] text-[#475569] dark:text-slate-300">
                      Only loopback addresses (<code className="font-mono">127.0.0.1</code> /{' '}
                      <code className="font-mono">localhost</code>) are allowed.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleTestConnection()}
                    disabled={engineBusyAction !== null}
                    className="arctic-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${engineBusyAction === 'probe' ? 'animate-spin' : ''}`}
                    />
                    Test Connection
                  </button>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                  <label className="space-y-1 text-xs font-semibold text-[#334155] dark:text-slate-200">
                    <span>Engine Mode</span>
                    <select
                      value={aiSettings.engineMode || 'auto'}
                      onChange={(e) =>
                        setAiSettings((prev) =>
                          prev
                            ? { ...prev, engineMode: e.target.value as LocalAiEngineMode }
                            : prev
                        )
                      }
                      className="arctic-input w-full px-3 py-2 text-xs rounded-xl"
                    >
                      <option value="auto">Auto (Local API first, then llama.cpp)</option>
                      <option value="external_api">Local Qwen API only (127.0.0.1:2414)</option>
                      <option value="llama_cpp">Managed llama.cpp only</option>
                    </select>
                  </label>

                  <label className="space-y-1 text-xs font-semibold text-[#334155] dark:text-slate-200">
                    <span>Local API Endpoint URL</span>
                    <input
                      type="text"
                      value={aiSettings.localApiUrl || 'http://127.0.0.1:2414/v1/chat/completions'}
                      onChange={(e) =>
                        setAiSettings((prev) =>
                          prev ? { ...prev, localApiUrl: e.target.value } : prev
                        )
                      }
                      placeholder="http://127.0.0.1:2414/v1/chat/completions"
                      className="arctic-input w-full px-3 py-2 text-xs font-mono rounded-xl"
                    />
                  </label>

                  <label className="space-y-1 text-xs font-semibold text-[#334155] dark:text-slate-200">
                    <span>Model Alias</span>
                    <input
                      type="text"
                      value={
                        aiSettings.localApiModel ||
                        'bartowski/Qwen2.5.1-Coder-1.5B-Instruct-GGUF:Q4_K_M'
                      }
                      onChange={(e) =>
                        setAiSettings((prev) =>
                          prev ? { ...prev, localApiModel: e.target.value } : prev
                        )
                      }
                      placeholder="bartowski/Qwen2.5.1-Coder-1.5B-Instruct-GGUF:Q4_K_M"
                      className="arctic-input w-full px-3 py-2 text-xs font-mono rounded-xl"
                    />
                  </label>
                </div>

                {aiStatus?.externalApiModels && aiStatus.externalApiModels.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="text-[11px] font-medium text-[#475569] dark:text-slate-300">
                      Models advertised by local server:
                    </span>
                    {aiStatus.externalApiModels.map((modelId) => (
                      <button
                        key={modelId}
                        type="button"
                        onClick={() =>
                          setAiSettings((prev) =>
                            prev ? { ...prev, localApiModel: modelId } : prev
                          )
                        }
                        className="px-2 py-0.5 rounded-lg border border-emerald-300 dark:border-emerald-500/40 bg-white dark:bg-[#111827] text-[11px] font-mono text-emerald-900 dark:text-emerald-300 hover:border-emerald-500 cursor-pointer"
                      >
                        {modelId}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#334155] dark:text-slate-200">
                    llama.cpp Server Binary (<code className="font-mono">llama-server.exe</code>)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={aiSettings.llamaServerPath}
                      onChange={(e) =>
                        setAiSettings((prev) =>
                          prev ? { ...prev, llamaServerPath: e.target.value } : prev
                        )
                      }
                      placeholder="Auto-detect in PATH or userData/ai/bin"
                      className="arctic-input flex-1 px-3 py-2 text-xs font-mono rounded-xl"
                    />
                    {window.dukaanDesktop?.ai?.pickEngineBinary && (
                      <button
                        type="button"
                        onClick={() => void handlePickEngineDesktop()}
                        className="arctic-btn-secondary px-3 py-2 text-xs font-semibold rounded-xl shrink-0"
                      >
                        Browse
                      </button>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#334155] dark:text-slate-200">
                    Local GGUF Model File (<code className="font-mono">.gguf</code>)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={aiSettings.modelPath}
                      onChange={(e) =>
                        setAiSettings((prev) =>
                          prev ? { ...prev, modelPath: e.target.value, modelSha256: '' } : prev
                        )
                      }
                      placeholder="C:\DukaanAI-Models\qwen2.5-1.5b-instruct-q4_k_m.gguf"
                      className="arctic-input flex-1 px-3 py-2 text-xs font-mono rounded-xl"
                    />
                    {window.dukaanDesktop?.ai?.pickModelFile && (
                      <button
                        type="button"
                        onClick={() => void handlePickModelDesktop()}
                        className="arctic-btn-secondary px-3 py-2 text-xs font-semibold rounded-xl shrink-0"
                      >
                        Browse
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {discoveredModels.length > 0 && (
                <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-slate-700/80 p-3 space-y-2">
                  <p className="text-[11px] font-semibold text-[#475569] dark:text-slate-300">
                    Detected .gguf files in local models folder:
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {discoveredModels.map((m) => (
                      <button
                        key={m.path}
                        type="button"
                        onClick={() =>
                          setAiSettings((prev) =>
                            prev ? { ...prev, modelPath: m.path, modelSha256: '' } : prev
                          )
                        }
                        className="px-2.5 py-1.5 rounded-lg border border-[#CBD5E1] dark:border-slate-700 bg-white dark:bg-[#111827] text-xs font-mono hover:border-[#2563EB]"
                      >
                        {m.fileName} ({m.sizeMb} MB){m.valid ? '' : ' [invalid]'}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <label className="space-y-1 text-xs font-medium text-[#475569] dark:text-slate-300">
                  <span>Context Size</span>
                  <select
                    value={aiSettings.contextSize}
                    onChange={(e) =>
                      setAiSettings((prev) =>
                        prev
                          ? { ...prev, contextSize: Number(e.target.value) as 1024 | 2048 | 4096 }
                          : prev
                      )
                    }
                    className="arctic-input w-full px-3 py-2 text-xs rounded-xl"
                  >
                    <option value={1024}>1024 (Lowest RAM)</option>
                    <option value={2048}>2048 (8GB Recommended)</option>
                    <option value={4096}>4096 (16GB+ RAM)</option>
                  </select>
                </label>

                <label className="space-y-1 text-xs font-medium text-[#475569] dark:text-slate-300">
                  <span>CPU Threads</span>
                  <input
                    type="number"
                    min={1}
                    max={Math.max(1, aiStatus?.memory.cpuCount ?? 8)}
                    value={aiSettings.threads}
                    onChange={(e) =>
                      setAiSettings((prev) =>
                        prev ? { ...prev, threads: Number(e.target.value) } : prev
                      )
                    }
                    className="arctic-input w-full px-3 py-2 text-xs font-mono rounded-xl"
                  />
                </label>

                <label className="space-y-1 text-xs font-medium text-[#475569] dark:text-slate-300">
                  <span>Idle Auto-Unload (min)</span>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={aiSettings.idleUnloadMinutes}
                    onChange={(e) =>
                      setAiSettings((prev) =>
                        prev ? { ...prev, idleUnloadMinutes: Number(e.target.value) } : prev
                      )
                    }
                    className="arctic-input w-full px-3 py-2 text-xs font-mono rounded-xl"
                  />
                </label>

                <label className="space-y-1 text-xs font-medium text-[#475569] dark:text-slate-300">
                  <span>Min Free RAM Guard (MB)</span>
                  <input
                    type="number"
                    min={512}
                    max={16384}
                    step={128}
                    value={aiSettings.minFreeRamMb}
                    onChange={(e) =>
                      setAiSettings((prev) =>
                        prev ? { ...prev, minFreeRamMb: Number(e.target.value) } : prev
                      )
                    }
                    className="arctic-input w-full px-3 py-2 text-xs font-mono rounded-xl"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E2E8F0] dark:border-slate-700/80">
                <label className="inline-flex items-center gap-2 text-xs text-[#334155] dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={aiSettings.enabled}
                    onChange={(e) =>
                      setAiSettings((prev) => (prev ? { ...prev, enabled: e.target.checked } : prev))
                    }
                    className="rounded accent-[#2563EB]"
                  />
                  Enable local AI engine (never loads at startup — lazy loads on demand)
                </label>

                <div className="flex flex-wrap items-center gap-2">
                  {window.dukaanDesktop?.ai?.openModelsFolder && (
                    <button
                      type="button"
                      onClick={() => void handleOpenModelsFolder()}
                      className="arctic-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                      Models Folder
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleVerifyChecksum()}
                    disabled={engineBusyAction !== null || !aiSettings.modelPath}
                    className="arctic-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl disabled:opacity-50"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    {engineBusyAction === 'verify' ? 'Hashing...' : 'Verify SHA-256'}
                  </button>
                  <button
                    type="submit"
                    disabled={configSaving}
                    className="arctic-btn-primary px-4 py-2 text-xs font-semibold rounded-xl disabled:opacity-60"
                  >
                    {configSaving ? 'Saving...' : 'Save Settings'}
                  </button>
                </div>
              </div>

              {aiSettings.modelSha256 && (
                <p className="text-[11px] font-mono text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/35 rounded-xl px-3 py-2 break-all">
                  Pinned SHA-256: {aiSettings.modelSha256}
                </p>
              )}

              {configMsg && (
                <p
                  className={`text-xs rounded-xl px-3.5 py-2.5 border ${
                    configMsg.kind === 'ok'
                      ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/35 text-emerald-800 dark:text-emerald-300'
                      : 'bg-rose-50 dark:bg-rose-500/15 border-rose-200 dark:border-rose-500/35 text-rose-800 dark:text-rose-300'
                  }`}
                >
                  {configMsg.text}
                </p>
              )}
            </form>
          )}
        </div>
      )}

      {/* Exact Local SQLite Business Analytics (Always Works Offline, Zero AI RAM) */}
      {!demoMode && (
        <div className="arctic-card rounded-2xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-sm sm:text-base font-bold text-[#0F172A] dark:text-slate-100 flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-[#2563EB] dark:text-blue-400" />
                Exact Local Shop Analytics (Read-Only · Zero AI RAM)
              </h2>
              <p className="text-xs text-[#64748B] dark:text-slate-400">
                Calculated straight from your encrypted local SQLite records — always works even
                when the AI model is unloaded or not installed.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="inline-flex rounded-xl bg-[#F1F5F9] dark:bg-slate-800/80 border border-[#E2E8F0] dark:border-slate-700/80 p-0.5">
                {(['daily', 'weekly', 'monthly'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setSalesPeriodTab(p)}
                    className={`px-3 py-1 text-xs font-semibold rounded-lg capitalize transition-all ${
                      salesPeriodTab === p
                        ? 'bg-white dark:bg-[#111827] text-[#0F172A] dark:text-slate-100 shadow-sm'
                        : 'text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => void refreshAnalytics()}
                disabled={analyticsLoading}
                className="arctic-btn-secondary p-2 rounded-xl"
                aria-label="Refresh analytics"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${analyticsLoading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {activePeriodStats && (
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
              <div className="kpi-sales rounded-xl p-3.5">
                <p className="text-[11px] font-semibold text-teal-800 dark:text-teal-300 capitalize">{salesPeriodTab} Revenue</p>
                <p className="font-mono text-base font-bold text-teal-950 dark:text-teal-100 tabular-nums mt-0.5">
                  {formatPkr(activePeriodStats.revenuePkr)}
                </p>
                <p className="text-[11px] text-teal-700/90">{activePeriodStats.saleCount} sale(s)</p>
              </div>
              <div className="kpi-expenses rounded-xl p-3.5">
                <p className="text-[11px] font-semibold text-rose-800 dark:text-rose-300">Expenses</p>
                <p className="font-mono text-base font-bold text-rose-950 dark:text-rose-100 tabular-nums mt-0.5">
                  {formatPkr(activePeriodStats.expensesPkr)}
                </p>
                <p className="text-[11px] text-rose-700/90">
                  Refunds: {formatPkr(activePeriodStats.refundsPkr)}
                </p>
              </div>
              <div
                className={`${
                  activePeriodStats.netProfitPkr >= 0 ? 'kpi-profit' : 'kpi-expenses'
                } rounded-xl p-3.5`}
              >
                <p
                  className={`text-[11px] font-semibold ${
                    activePeriodStats.netProfitPkr >= 0 ? 'text-blue-800 dark:text-blue-300' : 'text-rose-800 dark:text-rose-300'
                  }`}
                >
                  Net Profit
                </p>
                <p
                  className={`font-mono text-base font-bold tabular-nums mt-0.5 ${
                    activePeriodStats.netProfitPkr >= 0 ? 'text-blue-950 dark:text-blue-100' : 'text-rose-950 dark:text-rose-100'
                  }`}
                >
                  {formatPkr(activePeriodStats.netProfitPkr)}
                </p>
                <p
                  className={`text-[11px] ${
                    activePeriodStats.netProfitPkr >= 0 ? 'text-blue-700/90' : 'text-rose-700/90'
                  }`}
                >
                  Avg bill: {formatPkr(activePeriodStats.avgOrderValuePkr)}
                </p>
              </div>
              <div className="kpi-inventory rounded-xl p-3.5">
                <p className="text-[11px] font-semibold text-purple-800 dark:text-purple-300">Inventory Value</p>
                <p className="font-mono text-base font-bold text-purple-950 dark:text-purple-100 tabular-nums mt-0.5">
                  {formatPkr(analytics?.inventory.costValuePkr ?? 0)}
                </p>
                <p className="text-[11px] text-purple-700/90">
                  {analytics?.inventory.totalProducts ?? 0} SKUs
                </p>
              </div>
              <div
                className={`${
                  (analytics?.inventory.lowStockCount ?? 0) > 0 ? 'kpi-amber' : 'kpi-sales'
                } rounded-xl p-3.5`}
              >
                <p
                  className={`text-[11px] font-semibold ${
                    (analytics?.inventory.lowStockCount ?? 0) > 0
                      ? 'text-amber-800 dark:text-amber-300'
                      : 'text-teal-800 dark:text-teal-300'
                  }`}
                >
                  Low / Out of Stock
                </p>
                <p
                  className={`font-mono text-base font-bold tabular-nums mt-0.5 ${
                    (analytics?.inventory.lowStockCount ?? 0) > 0
                      ? 'text-amber-950 dark:text-amber-100'
                      : 'text-teal-950 dark:text-teal-100'
                  }`}
                >
                  {analytics?.inventory.lowStockCount ?? 0}
                </p>
                <p
                  className={`text-[11px] ${
                    (analytics?.inventory.lowStockCount ?? 0) > 0
                      ? 'text-amber-700/90'
                      : 'text-teal-700/90'
                  }`}
                >
                  {analytics?.inventory.outOfStockCount ?? 0} out of stock
                </p>
              </div>
            </div>
          )}

          {/* Demand Estimates & Low-Stock Priority Table */}
          {analytics && analytics.demandEstimates.length > 0 && (
            <div className="rounded-xl border border-[#E2E8F0] dark:border-slate-700/80 bg-[#FFFFFF] dark:bg-[#111827] overflow-hidden">
              <div className="px-4 py-2.5 bg-[#F8FAFC] dark:bg-[#0F172A] border-b border-[#E2E8F0] dark:border-slate-700/80 flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#0F172A] dark:text-slate-100">
                  Historical Demand Estimates &amp; Low-Stock Priority (14-day target cover)
                </p>
                <span className="text-[11px] font-mono text-[#64748B] dark:text-slate-400">
                  Top {Math.min(6, analytics.demandEstimates.length)} SKUs
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] dark:border-slate-700/80 text-[11px] text-[#64748B] dark:text-slate-400 bg-[#F8FAFC]/50">
                      <th className="py-2 px-3 font-medium">Product</th>
                      <th className="py-2 px-3 font-medium text-right">Stock</th>
                      <th className="py-2 px-3 font-medium text-right">7d / 30d</th>
                      <th className="py-2 px-3 font-medium text-right">Avg / Day</th>
                      <th className="py-2 px-3 font-medium text-right">Days Left</th>
                      <th className="py-2 px-3 font-medium text-right">Reorder</th>
                      <th className="py-2 px-3 font-medium text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-800">
                    {analytics.demandEstimates.slice(0, 6).map((item) => {
                      const badgeCls =
                        item.urgency === 'critical'
                          ? 'bg-rose-50 dark:bg-rose-500/15 border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300'
                          : item.urgency === 'warning'
                            ? 'bg-amber-50 dark:bg-amber-500/15 border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300'
                            : 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300';
                      return (
                        <tr key={item.productId || item.name} className="hover:bg-[#F8FAFC] dark:hover:bg-slate-800">
                          <td className="py-2 px-3 font-medium text-[#0F172A] dark:text-slate-100 max-w-[180px] truncate">
                            {item.name}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-[#334155] dark:text-slate-200">
                            {item.currentStock}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-[#64748B] dark:text-slate-400">
                            {item.soldLast7Days} / {item.soldLast30Days}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-[#334155] dark:text-slate-200">
                            {item.avgDailyUnits}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-[#334155] dark:text-slate-200">
                            {item.daysOfStockLeft !== null ? `${item.daysOfStockLeft}d` : '—'}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-[#0F172A] dark:text-slate-100">
                            {item.recommendedReorderQty > 0 ? `+${item.recommendedReorderQty}` : '0'}
                          </td>
                          <td className="py-2 px-3 text-right">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-md border text-[10px] font-semibold capitalize ${badgeCls}`}
                            >
                              {item.urgency}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Owner Confirmation Gate for Suggested Restock Actions */}
          {isOwner && proposedActions.length > 0 && (
            <div className="rounded-xl border border-[#BFDBFE] dark:border-blue-500/35 bg-[#EFF6FF]/60 p-4 space-y-2.5">
              <p className="text-xs font-bold text-[#1E3A8A] dark:text-blue-200">
                Suggested Restock Proposals (Owner Confirmation Required — Never Auto-Applied)
              </p>
              <div className="space-y-2">
                {proposedActions.map((act) => (
                  <div
                    key={act.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white dark:bg-[#111827] border border-[#DBEAFE] dark:border-blue-500/30 rounded-xl px-3.5 py-2.5"
                  >
                    <div>
                      <p className="text-xs font-semibold text-[#0F172A] dark:text-slate-100">{act.summary}</p>
                      <p className="text-[11px] text-[#64748B] dark:text-slate-400">{act.reason}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setProposedActions((prev) => prev.filter((a) => a.id !== act.id))
                        }
                        className="px-2.5 py-1.5 text-xs font-medium text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white"
                      >
                        Dismiss
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleApplyProposal(act)}
                        disabled={applyingActionId === act.id}
                        className="arctic-btn-primary inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg disabled:opacity-60"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {applyingActionId === act.id ? 'Applying...' : 'Confirm & Apply'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {actionMsg && (
            <p
              className={`text-xs rounded-xl px-3.5 py-2 border ${
                actionMsg.kind === 'ok'
                  ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/35 text-emerald-800 dark:text-emerald-300'
                  : 'bg-rose-50 dark:bg-rose-500/15 border-rose-200 dark:border-rose-500/35 text-rose-800 dark:text-rose-300'
              }`}
            >
              {actionMsg.text}
            </p>
          )}
        </div>
      )}

      {/* AI Task Mode Tabs */}
      <div className="flex flex-nowrap overflow-x-auto no-scrollbar pb-1 gap-1.5 items-center">
        {TOOL_TABS.map((t, idx) => {
          const Icon = t.icon;
          const active = activeTask === t.id;
          const showDivider = idx > 0 && TOOL_TABS[idx - 1].group !== t.group;
          return (
            <div key={t.id} className="flex items-center gap-1.5 shrink-0">
              {showDivider && (
                <span className="hidden sm:inline-block w-px h-5 bg-[#E2E8F0] dark:bg-slate-700 mx-0.5" />
              )}
              <button
                type="button"
                onClick={() => {
                  setActiveTask(t.id);
                  setError(null);
                  setOutput('');
                  setOutputStats(null);
                  setSavedFlag(false);
                  if (t.id === 'urdu_translator') setLanguage('ur');
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11.5px] font-semibold rounded-xl border transition-all whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-[#3B82F6] to-[#8B5CF6] border-transparent text-white shadow-sm'
                    : 'bg-[#FFFFFF] dark:bg-[#111827] border-slate-200/90 text-[#475569] dark:text-slate-300 hover:text-[#111827] dark:hover:text-white hover:border-blue-200'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${active ? 'text-white' : 'text-[#64748B] dark:text-slate-400'}`} />
                {t.label}
              </button>
            </div>
          );
        })}
      </div>

      {/* Main Prompt + Output Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form onSubmit={handleGenerate} className="lg:col-span-5 arctic-card rounded-2xl p-6 space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1.5">
              Response Language
            </label>
            <div className="grid grid-cols-3 gap-1 p-1 bg-[#F1F5F9] dark:bg-slate-800/80 border border-[#E2E8F0] dark:border-slate-700/80 rounded-xl">
              {(['en', 'roman_ur', 'ur'] as LanguageCode[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setLanguage(code)}
                  className={`py-2 text-xs font-medium rounded-lg transition-all ${
                    language === code
                      ? 'bg-[#FFFFFF] dark:bg-[#111827] text-[#0F172A] dark:text-slate-100 shadow-sm'
                      : 'text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white'
                  }`}
                >
                  {code === 'en' ? 'English' : code === 'roman_ur' ? 'Roman Urdu' : 'اردو'}
                </button>
              ))}
            </div>
          </div>

          {(activeTask === 'marketing_message' || activeTask === 'product_description') && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1">Product name</label>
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
                <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1">Price (PKR)</label>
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

          {activeTask === 'marketing_message' && (
            <div className="grid grid-cols-2 gap-3">
              <select
                value={platform}
                onChange={(e) => setPlatform(e.target.value)}
                className="arctic-input px-3 py-2.5 text-xs rounded-xl"
              >
                <option>WhatsApp &amp; Instagram</option>
                <option>Facebook Post</option>
                <option>SMS / Broadcast</option>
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

          {(activeTask === 'marketing_message' || activeTask === 'product_description') && (
            <textarea
              rows={3}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Key specs, offer details, sizes, or delivery info..."
              className="arctic-input w-full px-3.5 py-2.5 text-sm rounded-xl resize-none"
            />
          )}

          {activeTask === 'customer_reply' && (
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
          )}

          {!isContentTask || activeTask === 'customer_reply' || activeTask === 'urdu_translator' ? (
            <div>
              <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1">
                {activeTask === 'customer_reply'
                  ? 'Customer Message'
                  : activeTask === 'urdu_translator'
                    ? 'Text to Translate'
                    : 'Ask your shop question (English or اردو)'}
              </label>
              <textarea
                rows={4}
                dir={language === 'ur' ? 'rtl' : 'ltr'}
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                placeholder={
                  activeTask === 'sales_analysis'
                    ? 'Optional focus (e.g. Compare this week vs last month, or top profit items)...'
                    : activeTask === 'inventory_analysis'
                      ? 'Optional focus (e.g. Which items need urgent restocking first?)...'
                      : activeTask === 'demand_forecast'
                        ? 'Optional focus (e.g. Estimate demand for the next 14 days)...'
                        : activeTask === 'customer_reply'
                          ? 'Paste customer message...'
                          : activeTask === 'urdu_translator'
                            ? 'Enter English, Urdu, or Roman Urdu text...'
                            : language === 'ur'
                              ? 'مثلاً: اس ہفتے سب سے زیادہ کون سی پروڈکٹ فروخت ہوئی؟'
                              : 'e.g. Which products should I reorder before the weekend?'
                }
                className={`arctic-input w-full px-3.5 py-2.5 text-sm rounded-xl resize-none ${
                  language === 'ur' ? 'font-urdu text-right' : ''
                }`}
              />
            </div>
          ) : null}

          {!isContentTask && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold text-[#64748B] dark:text-slate-400">
                Suggested business questions
              </p>
              <div className="flex flex-wrap gap-1.5">
                {SUGGESTED_QUESTIONS[language === 'ur' ? 'ur' : 'en'].map((q) => (
                  <button
                    key={q}
                    type="button"
                    dir={language === 'ur' ? 'rtl' : 'ltr'}
                    onClick={() => {
                      setActiveTask('assistant_qa');
                      setPromptInput(q);
                      setError(null);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg bg-[#F3F6FC] dark:bg-[#0D1526] hover:bg-blue-50 dark:hover:bg-blue-500/20 border border-slate-200/80 dark:border-slate-700/80 hover:border-blue-300 dark:hover:border-blue-500/50 text-[11px] font-medium text-[#334155] dark:text-slate-200 hover:text-[#1D4ED8] transition-colors text-left cursor-pointer ${
                      language === 'ur' ? 'font-urdu text-right' : ''
                    }`}
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          )}

          <p className="text-[11px] text-[#64748B] dark:text-slate-400 bg-[#F3F6FC] dark:bg-[#0D1526] border border-slate-200/80 dark:border-slate-700/80 rounded-xl px-3 py-2">
            Read-only local context: {products.length} products, {transactions.length} transactions
            (zero DB credentials, zero customer phone numbers, zero external network calls).
          </p>

          {error && (
            <p className="text-xs sm:text-sm text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 rounded-xl px-4 py-2.5">
              {error}
            </p>
          )}

          <div className="flex gap-2">
            <button
              type="submit"
              disabled={generating}
              className="arctic-btn-primary flex-1 inline-flex items-center justify-center gap-2 py-3 text-sm font-semibold disabled:opacity-60 rounded-xl cursor-pointer"
            >
              {generating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Generating locally...
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  Run {activeTabMeta.label}
                </>
              )}
            </button>
            {generating && (
              <button
                type="button"
                onClick={() => void handleStop()}
                className="px-4 py-3 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 text-rose-700 dark:text-rose-300 text-sm font-semibold hover:bg-rose-100 dark:hover:bg-rose-500/25 inline-flex items-center gap-1.5"
              >
                <Square className="w-3.5 h-3.5" />
                Stop
              </button>
            )}
          </div>
        </form>

        {/* Local AI Output */}
        <div className="lg:col-span-7 arctic-card rounded-2xl flex flex-col min-h-[380px]">
          <div className="px-5 py-4 border-b border-[#E2E8F0] dark:border-slate-700/80 bg-[#F8FAFC]/60 dark:bg-[#0F172A] flex flex-wrap items-center justify-between gap-2 rounded-t-2xl">
            <div>
              <p className="text-sm font-semibold text-[#0F172A] dark:text-slate-100">
                {output ? `${activeTabMeta.label} · ${LANGUAGE_LABELS[outputLang]}` : 'Local AI Response'}
              </p>
              {outputStats && (
                <p className="text-[11px] font-mono text-[#64748B] dark:text-slate-400">
                  {outputStats.model} · {outputStats.durationMs}ms ·{' '}
                  {outputStats.tokensPerSec > 0 ? `${outputStats.tokensPerSec} tok/s` : `${outputStats.completionTokens} tok`}
                </p>
              )}
            </div>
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
                <button
                  type="button"
                  onClick={() => void handleSaveDraft()}
                  disabled={saving || savedFlag}
                  className="arctic-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold disabled:opacity-60 rounded-lg"
                >
                  {savedFlag ? <Check className="w-3.5 h-3.5" /> : <Bookmark className="w-3.5 h-3.5" />}
                  {savedFlag ? 'Saved' : 'Save'}
                </button>
              </div>
            )}
          </div>
          <div className="p-5 sm:p-6 flex-1 flex flex-col gap-4">
            {generating ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center py-10 space-y-2.5">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#3B82F6] to-[#8B5CF6] text-white flex items-center justify-center shadow-md">
                  <Loader2 className="w-6 h-6 animate-spin" />
                </div>
                <p className="text-sm font-bold text-[#111827] dark:text-white">
                  Running local quantized inference...
                </p>
                <p className="text-xs text-[#64748B] dark:text-slate-400 max-w-sm">
                  Processing strictly on your computer with CPU thread limits so POS billing and
                  barcode scanning remain responsive.
                </p>
              </div>
            ) : output ? (
              <div className="flex-1 space-y-4">
                {lastAskedPrompt && (
                  <div className="flex justify-end">
                    <div
                      dir={isRtl ? 'rtl' : 'ltr'}
                      className={`max-w-[85%] rounded-2xl rounded-tr-sm bg-gradient-to-r from-[#3B82F6] to-[#6366F1] text-white px-4 py-2.5 shadow-sm ${
                        isRtl ? 'font-urdu text-base text-right' : 'text-xs sm:text-sm'
                      }`}
                    >
                      {lastAskedPrompt}
                    </div>
                  </div>
                )}
                <div className="flex items-start gap-3">
                  <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#8B5CF6] to-[#14B8A6] text-white flex items-center justify-center shrink-0 mt-0.5 shadow-sm">
                    <Bot className="w-4 h-4" />
                  </span>
                  <div
                    dir={isRtl ? 'rtl' : 'ltr'}
                    className={`flex-1 whitespace-pre-wrap text-[#1E293B] dark:text-slate-100 bg-[#F3F6FC] dark:bg-[#0D1526] border border-slate-200/90 rounded-2xl rounded-tl-sm px-4 py-3.5 ${
                      isRtl ? 'font-urdu text-lg text-right' : 'text-sm leading-relaxed'
                    }`}
                  >
                    {output}
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-center py-10">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#3B82F6] via-[#8B5CF6] to-[#14B8A6] text-white flex items-center justify-center mb-3 shadow-md shadow-indigo-500/20">
                  <Bot className="w-6 h-6" />
                </div>
                <p className="text-sm font-bold text-[#111827] dark:text-white">
                  Your offline retail chat workspace
                </p>
                <p className="text-xs text-[#64748B] dark:text-slate-400 mt-1 max-w-md leading-relaxed">
                  Click any suggested business question or write your own in English or اردو.
                  Answers run locally via Qwen 2.5 1.5B Instruct (Q4_K_M) using read-only SQLite
                  snapshots and auto-unload when idle to protect your 8GB RAM.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Saved Drafts History */}
      <div className="arctic-card rounded-2xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="font-display text-base font-semibold text-[#0F172A] dark:text-slate-100">
            Saved AI drafts ({filteredHistory.length})
          </h2>
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-[#64748B] dark:text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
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
          <p className="text-xs text-rose-800 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 rounded-xl px-4 py-2.5">
            {historyError}
          </p>
        )}

        {filteredHistory.length === 0 ? (
          <p className="text-sm text-[#64748B] dark:text-slate-400 py-6 text-center">No saved AI items yet.</p>
        ) : (
          <div className="divide-y divide-[#E2E8F0] dark:divide-slate-800">
            {filteredHistory.slice(0, 20).map((rec) => {
              const rtl = rec.language === 'ur';
              return (
                <div key={rec.id} className="py-4 space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-[#0F172A] dark:text-slate-100">{rec.title}</p>
                      <p className="text-xs text-[#64748B] dark:text-slate-400">
                        {AI_TOOL_LABELS[rec.tool]} · {LANGUAGE_LABELS[rec.language]}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleCopy(rec.outputText, rec.id)}
                        className="p-2 text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white rounded-lg hover:bg-[#F1F5F9] dark:hover:bg-slate-700/80"
                      >
                        {copiedId === rec.id ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          setHistoryError(null);
                          try {
                            await onDeleteRecord(rec.id);
                          } catch (err) {
                            setHistoryError(err instanceof Error ? err.message : 'Delete failed.');
                          }
                        }}
                        className="p-2 text-[#64748B] dark:text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-500/20"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <p
                    dir={rtl ? 'rtl' : 'ltr'}
                    className={`whitespace-pre-wrap text-[#1E293B] dark:text-slate-100 bg-[#F8FAFC] dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-slate-700/80 rounded-xl p-3.5 ${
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
