import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  FolderOpen,
  HardDrive,
  Loader2,
  Play,
  Power,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import {
  clearAiEngineLogs,
  deleteInstalledAiModel,
  fetchAiEngineLogs,
  fetchLocalAiConfig,
  saveLocalAiConfig,
  startLocalAiEngine,
  restartLocalAiEngine,
  testActiveAiEngine,
  testLocalAiConnection,
  unloadLocalAiModel,
  verifyLocalAiModelChecksum,
  type EngineLogEntry,
  type LocalAiEngineMode,
  type LocalAiPreset,
  type LocalAiSettings,
  type LocalAiStatus,
} from '../utils/localAiApi';

interface AiEngineManagerProps {
  authToken: string;
  aiStatus: LocalAiStatus | null;
  onStatusChange: (status: LocalAiStatus) => void;
  onOpenSetupWizard: () => void;
  onClose: () => void;
}

export function AiEngineManager({
  authToken,
  aiStatus,
  onStatusChange,
  onOpenSetupWizard,
  onClose,
}: AiEngineManagerProps) {
  const [configLoading, setConfigLoading] = useState(true);
  const [configSaving, setConfigSaving] = useState(false);
  const [aiSettings, setAiSettings] = useState<LocalAiSettings | null>(null);
  const [presets, setPresets] = useState<LocalAiPreset[]>([]);
  const [discoveredModels, setDiscoveredModels] = useState<
    Array<{ path: string; fileName: string; sizeMb: number; valid: boolean }>
  >([]);
  const [logs, setLogs] = useState<EngineLogEntry[]>([]);
  const [logsOpen, setLogsOpen] = useState(false);
  const [logsLoading, setLogsLoading] = useState(false);
  const [engineBusyAction, setEngineBusyAction] = useState<
    'start' | 'stop' | 'restart' | 'test' | 'verify' | 'probe' | 'delete' | null
  >(null);
  const [configMsg, setConfigMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [confirmDeletePath, setConfirmDeletePath] = useState<string | null>(null);

  const loadConfig = useCallback(async () => {
    setConfigLoading(true);
    try {
      const cfg = await fetchLocalAiConfig(authToken);
      setAiSettings(cfg.settings);
      onStatusChange(cfg.status);
      setPresets(cfg.presets);
      setDiscoveredModels(cfg.discoveredModels);
    } catch (err) {
      setConfigMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Could not load AI engine settings.',
      });
    } finally {
      setConfigLoading(false);
    }
  }, [authToken, onStatusChange]);

  const loadLogs = useCallback(async () => {
    setLogsLoading(true);
    try {
      const entries = await fetchAiEngineLogs(authToken);
      setLogs(entries);
    } catch {
      // ignore
    } finally {
      setLogsLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void loadConfig();
    void loadLogs();
  }, [loadConfig, loadLogs]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiSettings) return;
    setConfigSaving(true);
    setConfigMsg(null);
    try {
      const res = await saveLocalAiConfig(authToken, aiSettings);
      setAiSettings(res.settings);
      onStatusChange(res.status);
      setConfigMsg({ kind: 'ok', text: 'AI Engine settings saved.' });
      void loadLogs();
    } catch (err) {
      setConfigMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to save settings.',
      });
    } finally {
      setConfigSaving(false);
    }
  };

  const handleStartEngine = async () => {
    setEngineBusyAction('start');
    setConfigMsg(null);
    try {
      const s = await startLocalAiEngine(authToken, true);
      onStatusChange(s);
      setConfigMsg({ kind: 'ok', text: `Built-in llama.cpp started (${s.modelName}).` });
      void loadLogs();
    } catch (err) {
      setConfigMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to start built-in engine.',
      });
      void loadLogs();
    } finally {
      setEngineBusyAction(null);
    }
  };

  const handleStopEngine = async () => {
    setEngineBusyAction('stop');
    setConfigMsg(null);
    try {
      const s = await unloadLocalAiModel(authToken);
      onStatusChange(s);
      setConfigMsg({ kind: 'ok', text: 'Engine stopped and RAM released back to Windows.' });
      void loadLogs();
    } catch (err) {
      setConfigMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Could not stop engine.',
      });
    } finally {
      setEngineBusyAction(null);
    }
  };

  const handleRestartEngine = async () => {
    setEngineBusyAction('restart');
    setConfigMsg(null);
    try {
      const s = await restartLocalAiEngine(authToken);
      onStatusChange(s);
      setConfigMsg({ kind: 'ok', text: 'Built-in llama.cpp restarted successfully.' });
      void loadLogs();
    } catch (err) {
      setConfigMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Restart failed.',
      });
      void loadLogs();
    } finally {
      setEngineBusyAction(null);
    }
  };

  const handleTestEngine = async () => {
    setEngineBusyAction('test');
    setConfigMsg(null);
    try {
      const res = await testActiveAiEngine(authToken);
      onStatusChange(res.status);
      setConfigMsg({
        kind: 'ok',
        text: `Test passed on ${res.engine} (${res.model}, ${res.durationMs}ms): "${res.sampleReply}"`,
      });
      void loadLogs();
    } catch (err) {
      setConfigMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Engine self-test failed.',
      });
      void loadLogs();
    } finally {
      setEngineBusyAction(null);
    }
  };

  const handleProbeLocalApi = async () => {
    setEngineBusyAction('probe');
    setConfigMsg(null);
    try {
      const res = await testLocalAiConnection(authToken);
      onStatusChange(res.status);
      if (res.ok) {
        const modelsNote =
          res.probe.models.length > 0
            ? ` Models: ${res.probe.models.slice(0, 3).join(', ')}.`
            : '';
        setConfigMsg({
          kind: 'ok',
          text: `Connected to Local Qwen API at ${res.status.externalApiUrl}.${modelsNote}`,
        });
      } else {
        setConfigMsg({
          kind: 'err',
          text: res.probe.error || 'Local Qwen API was not detected on 127.0.0.1:2414.',
        });
      }
    } catch (err) {
      setConfigMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Connection check failed.',
      });
    } finally {
      setEngineBusyAction(null);
    }
  };

  const handleVerifyChecksum = async () => {
    setEngineBusyAction('verify');
    setConfigMsg(null);
    try {
      const res = await verifyLocalAiModelChecksum(authToken);
      onStatusChange(res.status);
      setAiSettings((prev) => (prev ? { ...prev, modelSha256: res.sha256 } : prev));
      setConfigMsg({
        kind: 'ok',
        text:
          res.matchedPrevious === true
            ? `Model integrity verified (${res.fileName}, SHA-256 matches).`
            : `SHA-256 checksum pinned for ${res.fileName}.`,
      });
      void loadLogs();
    } catch (err) {
      setConfigMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'SHA-256 verification failed.',
      });
    } finally {
      setEngineBusyAction(null);
    }
  };

  const handleDeleteModel = async (filePath: string) => {
    setEngineBusyAction('delete');
    setConfigMsg(null);
    try {
      const res = await deleteInstalledAiModel(authToken, filePath);
      onStatusChange(res.status);
      setConfirmDeletePath(null);
      setConfigMsg({ kind: 'ok', text: 'Local model file deleted from app storage.' });
      await loadConfig();
      void loadLogs();
    } catch (err) {
      setConfigMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Could not delete model file.',
      });
    } finally {
      setEngineBusyAction(null);
    }
  };

  const handlePickModelDesktop = async () => {
    const res = await window.dukaanDesktop?.ai?.pickModelFile?.();
    if (res && !res.canceled && res.filePath) {
      setAiSettings((prev) =>
        prev ? { ...prev, modelPath: res.filePath!, modelSha256: '' } : prev
      );
    }
  };

  const handlePickEngineDesktop = async () => {
    const res = await window.dukaanDesktop?.ai?.pickEngineBinary?.();
    if (res && !res.canceled && res.filePath) {
      setAiSettings((prev) => (prev ? { ...prev, llamaServerPath: res.filePath! } : prev));
    }
  };

  const handleOpenModelsFolder = async () => {
    await window.dukaanDesktop?.ai?.openModelsFolder?.();
  };

  const handleClearLogs = async () => {
    const cleared = await clearAiEngineLogs(authToken).catch(() => []);
    setLogs(cleared);
  };

  const hw = aiStatus?.hardware;
  const online = aiStatus?.onlineProvider;
  const isLlamaRunning =
    aiStatus?.activeBackend === 'llama.cpp' && aiStatus?.running === true;

  return (
    <div className="arctic-card rounded-2xl p-6 space-y-5 border-[#BFDBFE] dark:border-blue-500/35">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-bold text-[#0F172A] dark:text-slate-100">
            AI Engine Manager (Owner Only)
          </h2>
          <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
            Manage built-in offline <code className="font-mono">llama.cpp</code>, verified Qwen GGUF
            downloads, your existing Local Qwen API (<code className="font-mono">127.0.0.1:2414</code>),
            and optional server-configured Online AI.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg text-[#64748B] dark:text-slate-400 hover:bg-[#F1F5F9] dark:hover:bg-slate-700/80 cursor-pointer"
          aria-label="Close AI Engine Manager"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Engine Lifecycle Action Bar */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-[#F8FAFC] dark:bg-[#0F172A] p-3">
        <button
          type="button"
          onClick={onOpenSetupWizard}
          className="arctic-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          Download / Setup Model
        </button>
        <button
          type="button"
          onClick={() => void handleStartEngine()}
          disabled={engineBusyAction !== null || isLlamaRunning}
          className="arctic-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg disabled:opacity-50 cursor-pointer"
        >
          {engineBusyAction === 'start' ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Play className="w-3.5 h-3.5" />
          )}
          Start Engine
        </button>
        <button
          type="button"
          onClick={() => void handleStopEngine()}
          disabled={engineBusyAction !== null || !isLlamaRunning}
          className="arctic-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg disabled:opacity-50 cursor-pointer"
        >
          <Power className="w-3.5 h-3.5" />
          Stop Engine
        </button>
        <button
          type="button"
          onClick={() => void handleRestartEngine()}
          disabled={engineBusyAction !== null}
          className="arctic-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg disabled:opacity-50 cursor-pointer"
        >
          <RotateCcw className={`w-3.5 h-3.5 ${engineBusyAction === 'restart' ? 'animate-spin' : ''}`} />
          Restart
        </button>
        <button
          type="button"
          onClick={() => void handleTestEngine()}
          disabled={engineBusyAction !== null}
          className="arctic-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg disabled:opacity-50 cursor-pointer"
        >
          <Activity className={`w-3.5 h-3.5 ${engineBusyAction === 'test' ? 'animate-pulse' : ''}`} />
          {engineBusyAction === 'test' ? 'Testing...' : 'Test Engine'}
        </button>
        <button
          type="button"
          onClick={() => {
            setLogsOpen((v) => !v);
            void loadLogs();
          }}
          className="arctic-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg ml-auto cursor-pointer"
        >
          <Terminal className="w-3.5 h-3.5" />
          {logsOpen ? 'Hide Logs' : `Engine Logs (${logs.length})`}
        </button>
      </div>

      {/* Hardware Compatibility Grid */}
      {hw && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-[#F8FAFC] dark:bg-[#0F172A] p-3 space-y-1">
            <p className="text-[11px] font-semibold text-[#64748B] dark:text-slate-400 flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5 text-[#3B82F6]" />
              RAM Headroom
            </p>
            <p className="text-xs font-mono font-bold text-[#0F172A] dark:text-slate-100">
              {(hw.freeMb / 1024).toFixed(1)} GB free / {(hw.totalMb / 1024).toFixed(1)} GB
            </p>
            <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className={`h-full ${hw.isLowMemory ? 'bg-amber-500' : 'bg-[#3B82F6]'}`}
                style={{ width: `${Math.min(100, hw.usedPercent)}%` }}
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-[#F8FAFC] dark:bg-[#0F172A] p-3 space-y-1">
            <p className="text-[11px] font-semibold text-[#64748B] dark:text-slate-400 flex items-center gap-1.5">
              <HardDrive className="w-3.5 h-3.5 text-[#14B8A6]" />
              Model Disk Space
            </p>
            <p className="text-xs font-mono font-bold text-[#0F172A] dark:text-slate-100">
              {hw.disk.available ? `${(hw.disk.freeMb / 1024).toFixed(1)} GB free` : 'Unavailable'}
            </p>
            <p className="text-[10px] text-[#64748B] dark:text-slate-400 truncate">
              {hw.cpuCount} CPU cores · rec {hw.recommendedThreads} threads
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-[#F8FAFC] dark:bg-[#0F172A] p-3 space-y-1">
            <p className="text-[11px] font-semibold text-[#64748B] dark:text-slate-400 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#8B5CF6]" />
              Active Backend
            </p>
            <p className="text-xs font-bold text-[#0F172A] dark:text-slate-100 truncate">
              {aiStatus?.engineName || 'None'}
            </p>
            <p className="text-[10px] text-[#64748B] dark:text-slate-400 truncate">
              Model integrity: {aiStatus?.modelIntegrity || 'missing'}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-[#F8FAFC] dark:bg-[#0F172A] p-3 space-y-1">
            <p className="text-[11px] font-semibold text-[#64748B] dark:text-slate-400">
              GPU Acceleration
            </p>
            <p className="text-xs font-bold text-[#0F172A] dark:text-slate-100">
              {hw.gpuAccelerationSupported
                ? `${hw.gpuBackendDetected.toUpperCase()} Detected`
                : 'CPU Mode (Safe)'}
            </p>
            <p className="text-[10px] text-[#64748B] dark:text-slate-400 line-clamp-2">
              {hw.gpuNote}
            </p>
          </div>
        </div>
      )}

      {/* Storage Location */}
      {aiStatus?.modelsDir && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-[#F8FAFC] dark:bg-[#0F172A] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-[#64748B] dark:text-slate-400">
              Persistent Model Storage Directory
            </p>
            <p className="text-xs font-mono text-[#0F172A] dark:text-slate-100 truncate">
              {aiStatus.modelsDir}
            </p>
          </div>
          {window.dukaanDesktop?.ai?.openModelsFolder && (
            <button
              type="button"
              onClick={() => void handleOpenModelsFolder()}
              className="arctic-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              Open Folder
            </button>
          )}
        </div>
      )}

      {/* Engine Logs Panel */}
      {logsOpen && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-[#0B1220] text-slate-200 overflow-hidden">
          <div className="px-3.5 py-2 border-b border-slate-800 flex items-center justify-between gap-2">
            <span className="text-xs font-mono font-semibold text-[#5EEAD4]">
              Engine Diagnostics &amp; Lifecycle Logs
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void loadLogs()}
                className="text-[11px] text-slate-300 hover:text-white inline-flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${logsLoading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
              <button
                type="button"
                onClick={() => void handleClearLogs()}
                className="text-[11px] text-rose-300 hover:text-rose-200 cursor-pointer"
              >
                Clear
              </button>
            </div>
          </div>
          <div className="max-h-48 overflow-y-auto p-3 font-mono text-[11px] space-y-1">
            {logs.length === 0 ? (
              <p className="text-slate-500">No engine log entries yet.</p>
            ) : (
              [...logs].reverse().map((entry) => (
                <div key={entry.id} className="flex gap-2">
                  <span className="text-slate-500 shrink-0">
                    {entry.timestampIso.slice(11, 19)}
                  </span>
                  <span
                    className={`uppercase font-semibold shrink-0 w-16 ${
                      entry.level === 'error'
                        ? 'text-rose-400'
                        : entry.level === 'warn'
                          ? 'text-amber-400'
                          : entry.level === 'lifecycle'
                            ? 'text-cyan-400'
                            : 'text-slate-400'
                    }`}
                  >
                    {entry.level}
                  </span>
                  <span className="text-slate-200 break-words">{entry.message}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Recommended Model Cards */}
      {presets.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {presets.map((preset) => (
            <div
              key={preset.id}
              className={`rounded-xl border p-3.5 space-y-1 ${
                preset.recommended
                  ? 'border-[#2563EB] bg-[#EFF6FF]/60 dark:bg-blue-500/10'
                  : 'border-[#E2E8F0] dark:border-slate-700/80 bg-[#F8FAFC] dark:bg-[#0F172A]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-[#0F172A] dark:text-slate-100">{preset.name}</p>
                {preset.recommended && (
                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#2563EB] text-white">
                    8GB Rec
                  </span>
                )}
              </div>
              <p className="text-[11px] font-mono text-[#475569] dark:text-slate-300">
                ~{preset.approxSizeMb} MB · {preset.recommendedRamGb}GB+ RAM
              </p>
              <p className="text-[11px] text-[#64748B] dark:text-slate-400">{preset.description}</p>
            </div>
          ))}
        </div>
      )}

      {configLoading || !aiSettings ? (
        <div className="py-6 text-center text-xs text-[#64748B] dark:text-slate-400">
          Loading engine settings...
        </div>
      ) : (
        <form onSubmit={handleSaveSettings} className="space-y-4">
          {/* Engine Mode & Online Privacy Card */}
          <div className="rounded-xl border border-emerald-200/80 dark:border-emerald-500/30 bg-emerald-50/40 dark:bg-emerald-500/10 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-[#0F172A] dark:text-slate-100">
                  Engine Routing Mode &amp; Local Qwen API
                </p>
                <p className="text-[11px] text-[#475569] dark:text-slate-300">
                  Auto mode uses offline local AI first (Local Qwen API or built-in{' '}
                  <code className="font-mono">llama.cpp</code>). Private data is never sent online
                  without your explicit consent.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleProbeLocalApi()}
                disabled={engineBusyAction !== null}
                className="arctic-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl cursor-pointer disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${engineBusyAction === 'probe' ? 'animate-spin' : ''}`}
                />
                Test Local Qwen API
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
              <label className="space-y-1 text-xs font-semibold text-[#334155] dark:text-slate-200">
                <span>Engine Mode</span>
                <select
                  value={aiSettings.engineMode || 'auto'}
                  onChange={(e) =>
                    setAiSettings((prev) =>
                      prev ? { ...prev, engineMode: e.target.value as LocalAiEngineMode } : prev
                    )
                  }
                  className="arctic-input w-full px-3 py-2 text-xs rounded-xl"
                >
                  <option value="auto">Automatic (Local first, opt-in online)</option>
                  <option value="local">Local Built-in llama.cpp (Offline only)</option>
                  <option value="external_api">Local Qwen API (127.0.0.1:2414 only)</option>
                  <option value="online">Online AI Provider (Configured server-side)</option>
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
                <span>Local API Model Alias</span>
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
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-medium text-[#475569] dark:text-slate-300">
                  Detected local server models:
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
                    className="px-2 py-0.5 rounded-lg border border-emerald-300 dark:border-emerald-500/40 bg-white dark:bg-[#111827] text-[11px] font-mono text-emerald-900 dark:text-emerald-300 cursor-pointer"
                  >
                    {modelId}
                  </button>
                ))}
              </div>
            )}

            {/* Server-configured Online Provider Status & Consent Gate (Zero API Key UI) */}
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-white/80 dark:bg-[#111827]/80 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="text-[11px] text-[#475569] dark:text-slate-300">
                <p className="font-semibold text-[#0F172A] dark:text-slate-100 flex items-center gap-1.5">
                  {online?.configured ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5 text-slate-400" />
                  )}
                  Online AI Provider:{' '}
                  {online?.configured
                    ? `${online.providerLabel} (${online.model})`
                    : 'Not configured on this PC (set DUKAANAI_ONLINE_AI_* env vars server-side)'}
                </p>
                <p className="text-[10.5px] text-[#64748B] dark:text-slate-400 mt-0.5">
                  Customer phones, owner emails, and passwords are always stripped before any query.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#334155] dark:text-slate-200 shrink-0 cursor-pointer">
                <input
                  type="checkbox"
                  checked={aiSettings.allowOnlineAi}
                  onChange={(e) =>
                    setAiSettings((prev) =>
                      prev ? { ...prev, allowOnlineAi: e.target.checked } : prev
                    )
                  }
                  className="rounded accent-[#2563EB]"
                />
                Allow Online Fallback
              </label>
            </div>
          </div>

          {/* Local Binary & Model File Paths */}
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
                  placeholder="Auto-detect in resources/llama or userData/ai/bin"
                  className="arctic-input flex-1 px-3 py-2 text-xs font-mono rounded-xl"
                />
                {window.dukaanDesktop?.ai?.pickEngineBinary && (
                  <button
                    type="button"
                    onClick={() => void handlePickEngineDesktop()}
                    className="arctic-btn-secondary px-3 py-2 text-xs font-semibold rounded-xl shrink-0 cursor-pointer"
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
                  placeholder="Use Setup Wizard or Browse for a .gguf file"
                  className="arctic-input flex-1 px-3 py-2 text-xs font-mono rounded-xl"
                />
                {window.dukaanDesktop?.ai?.pickModelFile && (
                  <button
                    type="button"
                    onClick={() => void handlePickModelDesktop()}
                    className="arctic-btn-secondary px-3 py-2 text-xs font-semibold rounded-xl shrink-0 cursor-pointer"
                  >
                    Browse
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Installed Models with Safe Delete */}
          {discoveredModels.length > 0 && (
            <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-slate-700/80 p-3 space-y-2">
              <p className="text-[11px] font-semibold text-[#475569] dark:text-slate-300">
                Installed .gguf models in persistent app storage:
              </p>
              <div className="space-y-1.5">
                {discoveredModels.map((m) => {
                  const isActiveModel = aiSettings.modelPath === m.path;
                  return (
                    <div
                      key={m.path}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#111827]"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setAiSettings((prev) =>
                            prev ? { ...prev, modelPath: m.path, modelSha256: '' } : prev
                          )
                        }
                        className="text-left text-xs font-mono text-[#0F172A] dark:text-slate-100 hover:text-[#2563EB] cursor-pointer"
                      >
                        {m.fileName} ({m.sizeMb} MB)
                        {isActiveModel ? ' · selected' : ''}
                        {!m.valid ? ' [invalid header]' : ''}
                      </button>
                      {confirmDeletePath === m.path ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleDeleteModel(m.path)}
                            disabled={engineBusyAction === 'delete'}
                            className="px-2 py-1 rounded bg-rose-600 text-white text-[11px] font-semibold cursor-pointer"
                          >
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeletePath(null)}
                            className="px-2 py-1 text-[11px] text-[#64748B] cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeletePath(m.path)}
                          className="p-1 text-[#64748B] hover:text-rose-600 rounded cursor-pointer"
                          title="Delete model file"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Performance Tuning */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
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
                <option value={2048}>2048 (8GB Rec)</option>
                <option value={4096}>4096 (16GB+)</option>
              </select>
            </label>

            <label className="space-y-1 text-xs font-medium text-[#475569] dark:text-slate-300">
              <span>CPU Threads</span>
              <input
                type="number"
                min={1}
                max={Math.max(1, hw?.cpuCount ?? 8)}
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
              <span>Idle Unload (min)</span>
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
              <span>Min RAM Guard</span>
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

            <label className="space-y-1 text-xs font-medium text-[#475569] dark:text-slate-300">
              <span>GPU Layers</span>
              <input
                type="number"
                min={0}
                max={99}
                value={aiSettings.gpuLayers}
                onChange={(e) =>
                  setAiSettings((prev) =>
                    prev ? { ...prev, gpuLayers: Number(e.target.value) } : prev
                  )
                }
                title={hw?.gpuNote || '0 = safe CPU mode'}
                className="arctic-input w-full px-3 py-2 text-xs font-mono rounded-xl"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E2E8F0] dark:border-slate-700/80">
            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-2 text-xs text-[#334155] dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={aiSettings.enabled}
                  onChange={(e) =>
                    setAiSettings((prev) => (prev ? { ...prev, enabled: e.target.checked } : prev))
                  }
                  className="rounded accent-[#2563EB]"
                />
                Enable AI engine
              </label>
              <label className="inline-flex items-center gap-2 text-xs text-[#334155] dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={aiSettings.autoStartOnLaunch}
                  onChange={(e) =>
                    setAiSettings((prev) =>
                      prev ? { ...prev, autoStartOnLaunch: e.target.checked } : prev
                    )
                  }
                  className="rounded accent-[#2563EB]"
                />
                Auto-start on launch (when RAM allows)
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleVerifyChecksum()}
                disabled={engineBusyAction !== null || !aiSettings.modelPath}
                className="arctic-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl disabled:opacity-50 cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                {engineBusyAction === 'verify' ? 'Hashing...' : 'Verify SHA-256'}
              </button>
              <button
                type="submit"
                disabled={configSaving}
                className="arctic-btn-primary px-4 py-2 text-xs font-semibold rounded-xl disabled:opacity-60 cursor-pointer"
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
  );
}
