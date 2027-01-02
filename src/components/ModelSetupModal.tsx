import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  FolderOpen,
  HardDrive,
  Loader2,
  Pause,
  Play,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  cancelModelDownload,
  dismissModelSetup,
  fetchLocalAiConfig,
  fetchModelDownloadStatus,
  formatBytesCompact,
  formatEtaCompact,
  startVerifiedModelDownload,
  type LocalAiPreset,
  type LocalAiStatus,
  type ModelDownloadProgress,
} from '../utils/localAiApi';

interface ModelSetupModalProps {
  authToken: string;
  initialStatus?: LocalAiStatus | null;
  onClose: (dismissed?: boolean) => void;
  onInstalled: (status: LocalAiStatus) => void;
  onOpenManualSettings?: () => void;
}

export function ModelSetupModal({
  authToken,
  initialStatus = null,
  onClose,
  onInstalled,
  onOpenManualSettings,
}: ModelSetupModalProps) {
  const [status, setStatus] = useState<LocalAiStatus | null>(initialStatus);
  const [presets, setPresets] = useState<LocalAiPreset[]>([]);
  const [selectedPresetId, setSelectedPresetId] = useState('qwen2.5-1.5b-instruct-q4_k_m');
  const [consentChecked, setConsentChecked] = useState(false);
  const [download, setDownload] = useState<ModelDownloadProgress | null>(
    initialStatus?.download ?? null
  );
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadInfo = useCallback(async () => {
    setLoading(true);
    try {
      const cfg = await fetchLocalAiConfig(authToken);
      setStatus(cfg.status);
      setPresets(cfg.presets);
      if (cfg.status.download) setDownload(cfg.status.download);
      const rec = cfg.status.hardware?.recommendedPresetId;
      if (rec && cfg.presets.some((p) => p.id === rec)) {
        setSelectedPresetId(rec);
      } else {
        const defaultPreset = cfg.presets.find((p) => p.recommended) || cfg.presets[0];
        if (defaultPreset) setSelectedPresetId(defaultPreset.id);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not inspect AI setup status.');
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void loadInfo();
  }, [loadInfo]);

  const isDownloading =
    download?.state === 'checking' ||
    download?.state === 'downloading' ||
    download?.state === 'verifying';

  // Poll live download progress while active
  useEffect(() => {
    if (!isDownloading) return;
    const timer = setInterval(() => {
      void fetchModelDownloadStatus(authToken)
        .then((res) => {
          setDownload(res.download);
          setStatus(res.status);
          if (res.download.state === 'completed') {
            onInstalled(res.status);
          } else if (res.download.state === 'error' && res.download.error) {
            setErrorMsg(res.download.error);
          }
        })
        .catch(() => {});
    }, 600);
    return () => clearInterval(timer);
  }, [authToken, isDownloading, onInstalled]);

  const selectedPreset = presets.find((p) => p.id === selectedPresetId) || presets[0] || null;
  const hw = status?.hardware;
  const totalRamGb = hw ? Math.round((hw.totalMb / 1024) * 10) / 10 : 0;
  const freeRamGb = hw ? Math.round((hw.freeMb / 1024) * 10) / 10 : 0;
  const freeDiskGb = hw?.disk.available ? Math.round((hw.disk.freeMb / 1024) * 10) / 10 : null;
  const requiredDiskMb = selectedPreset ? selectedPreset.approxSizeMb + 250 : 0;
  const insufficientDisk =
    Boolean(hw?.disk.available && selectedPreset && hw.disk.freeMb < requiredDiskMb);

  const handleStartDownload = async () => {
    if (!selectedPreset) return;
    if (!consentChecked) {
      setErrorMsg('Please check the consent box before downloading the model file.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await startVerifiedModelDownload(authToken, selectedPreset.id, true);
      setDownload(res.download);
      setStatus(res.status);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not start model download.');
    } finally {
      setBusy(false);
    }
  };

  const handlePause = async (deletePartial = false) => {
    setBusy(true);
    try {
      const res = await cancelModelDownload(authToken, deletePartial);
      setDownload(res.download);
      setStatus(res.status);
    } finally {
      setBusy(false);
    }
  };

  const handleSkip = async () => {
    await dismissModelSetup(authToken);
    onClose(true);
  };

  const handleOpenFolder = async () => {
    await window.dukaanDesktop?.ai?.openModelsFolder?.();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="model-setup-title"
    >
      <div className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#0F172A] shadow-2xl">
        {/* Header */}
        <div className="hero-navy-banner px-6 py-5 text-white flex items-start justify-between gap-4 rounded-t-2xl">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#8B5CF6] via-[#6366F1] to-[#14B8A6] flex items-center justify-center shrink-0 ring-2 ring-white/15">
              <Sparkles className="w-5 h-5 text-white" />
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5EEAD4]">
                Offline AI First-Launch Setup
              </p>
              <h2 id="model-setup-title" className="font-display text-lg sm:text-xl font-bold mt-0.5">
                Install Local Qwen Model (Private &amp; Offline)
              </h2>
              <p className="text-xs text-slate-300 mt-0.5 max-w-xl">
                DukaanAI runs AI locally via built-in <span className="font-mono text-white">llama.cpp</span>.
                No LM Studio or Ollama required. Models are never downloaded without your consent and are
                verified with SHA-256 before activation.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onClose(false)}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
            aria-label="Close model setup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Hardware Compatibility Strip */}
          {hw && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-[#F8FAFC] dark:bg-[#111827] px-3.5 py-2.5 flex items-center gap-2.5">
                <Cpu className="w-4 h-4 text-[#3B82F6] shrink-0" />
                <div className="min-w-0">
                  <p className="text-[11px] text-[#64748B] dark:text-slate-400">System RAM</p>
                  <p className="text-xs font-mono font-bold text-[#0F172A] dark:text-slate-100">
                    {freeRamGb} GB free / {totalRamGb} GB
                  </p>
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-[#F8FAFC] dark:bg-[#111827] px-3.5 py-2.5 flex items-center gap-2.5">
                <HardDrive className="w-4 h-4 text-[#14B8A6] shrink-0" />
                <div className="min-w-0">
                  <p className="text-[11px] text-[#64748B] dark:text-slate-400">Free Disk Space</p>
                  <p className="text-xs font-mono font-bold text-[#0F172A] dark:text-slate-100">
                    {freeDiskGb !== null ? `${freeDiskGb} GB available` : 'Check skipped'}
                  </p>
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-[#F8FAFC] dark:bg-[#111827] px-3.5 py-2.5 flex items-center gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[#8B5CF6] shrink-0" />
                <div className="min-w-0">
                  <p className="text-[11px] text-[#64748B] dark:text-slate-400">Acceleration</p>
                  <p className="text-xs font-semibold text-[#0F172A] dark:text-slate-100 truncate">
                    {hw.gpuAccelerationSupported ? hw.gpuBackendDetected.toUpperCase() : 'CPU Mode (Safe)'}
                  </p>
                </div>
              </div>
            </div>
          )}

          {loading ? (
            <div className="py-10 flex items-center justify-center gap-2 text-sm text-[#64748B] dark:text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin" />
              Checking hardware compatibility and local models...
            </div>
          ) : (
            <>
              {/* Verified Preset Selector */}
              <div className="space-y-2.5">
                <p className="text-xs font-bold uppercase tracking-wide text-[#475569] dark:text-slate-300">
                  Choose a Verified Qwen 2.5 GGUF Model
                </p>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {presets.map((preset) => {
                    const selected = preset.id === selectedPresetId;
                    const tightRam = hw ? hw.totalMb < preset.recommendedRamGb * 900 : false;
                    const isHwRec = hw?.recommendedPresetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        disabled={isDownloading}
                        onClick={() => {
                          setSelectedPresetId(preset.id);
                          setErrorMsg(null);
                        }}
                        className={`text-left rounded-xl border p-4 space-y-1.5 transition-all cursor-pointer disabled:opacity-60 ${
                          selected
                            ? 'border-[#3B82F6] bg-[#EFF6FF]/70 dark:bg-blue-500/15 ring-2 ring-[#3B82F6]/30'
                            : 'border-slate-200 dark:border-slate-700/80 bg-[#F8FAFC] dark:bg-[#111827] hover:border-blue-300'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs font-bold text-[#0F172A] dark:text-slate-100 leading-snug">
                            {preset.name}
                          </p>
                          {(isHwRec || preset.recommended) && (
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-[#2563EB] text-white shrink-0">
                              Best Fit
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] font-mono text-[#475569] dark:text-slate-300">
                          ~{preset.approxSizeMb} MB · {preset.recommendedRamGb}GB+ RAM
                        </p>
                        <p className="text-[11px] text-[#64748B] dark:text-slate-400 leading-relaxed">
                          {preset.description}
                        </p>
                        {tightRam && (
                          <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 flex items-center gap-1 pt-0.5">
                            <AlertTriangle className="w-3 h-3" />
                            May be tight for {totalRamGb} GB RAM
                          </p>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Storage path */}
              {status?.modelsDir && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-[#F8FAFC] dark:bg-[#111827] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] text-[#64748B] dark:text-slate-400">
                      Persistent Model Storage (never removed by updates)
                    </p>
                    <p className="text-[11px] font-mono text-[#0F172A] dark:text-slate-200 truncate">
                      {status.modelsDir}
                    </p>
                  </div>
                  {window.dukaanDesktop?.ai?.openModelsFolder && (
                    <button
                      type="button"
                      onClick={() => void handleOpenFolder()}
                      className="arctic-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg cursor-pointer"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                      Open Folder
                    </button>
                  )}
                </div>
              )}

              {/* Live Download Progress */}
              {download && download.state !== 'idle' && (
                <div className="rounded-xl border border-blue-200 dark:border-blue-500/35 bg-blue-50/60 dark:bg-blue-500/10 p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold text-[#0F172A] dark:text-slate-100 flex items-center gap-2">
                      {download.state === 'verifying' ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin text-[#8B5CF6]" />
                          Verifying GGUF header &amp; SHA-256 checksum...
                        </>
                      ) : download.state === 'completed' ? (
                        <>
                          <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                          Verified &amp; installed successfully!
                        </>
                      ) : download.state === 'downloading' || download.state === 'checking' ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin text-[#3B82F6]" />
                          Downloading {download.fileName}...
                        </>
                      ) : download.state === 'cancelled' ? (
                        <>
                          <Pause className="w-4 h-4 text-amber-500" />
                          Download paused
                        </>
                      ) : (
                        <>
                          <AlertTriangle className="w-4 h-4 text-rose-500" />
                          Download issue
                        </>
                      )}
                    </p>
                    <span className="text-xs font-mono font-bold text-[#1E3A8A] dark:text-blue-200 tabular-nums">
                      {download.percent}%
                    </span>
                  </div>

                  <div className="w-full h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${
                        download.state === 'completed'
                          ? 'bg-emerald-500'
                          : download.state === 'error'
                            ? 'bg-rose-500'
                            : 'bg-gradient-to-r from-[#3B82F6] to-[#8B5CF6]'
                      }`}
                      style={{ width: `${Math.max(2, Math.min(100, download.percent))}%` }}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[#475569] dark:text-slate-300">
                    <span>
                      {formatBytesCompact(download.downloadedBytes)} /{' '}
                      {formatBytesCompact(download.totalBytes)}
                    </span>
                    <span>
                      {download.state === 'downloading' && download.speedBytesPerSec > 0
                        ? `${formatBytesCompact(download.speedBytesPerSec)}/s · ${formatEtaCompact(download.etaSeconds)}`
                        : download.state === 'verifying'
                          ? 'Checking integrity...'
                          : download.state === 'completed'
                            ? 'SHA-256 verified'
                            : download.canResume
                              ? 'Partial file saved (resumable)'
                              : ''}
                    </span>
                  </div>

                  {isDownloading && (
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => void handlePause(false)}
                        className="arctic-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer"
                      >
                        <Pause className="w-3.5 h-3.5" />
                        Pause
                      </button>
                      <button
                        type="button"
                        onClick={() => void handlePause(true)}
                        className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-rose-200 dark:border-rose-500/40 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-500/20 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Cancel &amp; Delete Partial
                      </button>
                    </div>
                  )}
                </div>
              )}

              {insufficientDisk && (
                <p className="text-xs text-rose-800 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 rounded-xl px-3.5 py-2.5">
                  Insufficient disk space for {selectedPreset?.name}. Free at least{' '}
                  <strong>{requiredDiskMb} MB</strong> on this drive or choose the smaller Qwen 2.5 0.5B model.
                </p>
              )}

              {errorMsg && (
                <p className="text-xs text-rose-800 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 rounded-xl px-3.5 py-2.5">
                  {errorMsg}
                </p>
              )}

              {/* Explicit User Consent */}
              {download?.state !== 'completed' && (
                <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-[#F8FAFC] dark:bg-[#111827] px-3.5 py-3 text-xs text-[#334155] dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={consentChecked}
                    disabled={isDownloading}
                    onChange={(e) => setConsentChecked(e.target.checked)}
                    className="mt-0.5 rounded accent-[#2563EB]"
                  />
                  <span>
                    I consent to downloading{' '}
                    <strong className="font-mono">{selectedPreset?.filename}</strong> (
                    ~{selectedPreset?.approxSizeMb} MB) from{' '}
                    <strong>{selectedPreset?.sourceLabel}</strong> into DukaanAI&apos;s local storage.
                    After download, DukaanAI works 100% offline.
                  </span>
                </label>
              )}

              {/* Footer Actions */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-700/80">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleSkip()}
                    className="arctic-btn-secondary px-3.5 py-2 text-xs font-semibold rounded-xl cursor-pointer"
                  >
                    Skip for Now (POS Works Offline)
                  </button>
                  {onOpenManualSettings && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose(false);
                        onOpenManualSettings();
                      }}
                      className="text-xs font-semibold text-[#2563EB] dark:text-blue-400 hover:underline px-2 cursor-pointer"
                    >
                      Use existing file / Local Qwen API
                    </button>
                  )}
                </div>

                {download?.state === 'completed' ? (
                  <button
                    type="button"
                    onClick={() => onClose(true)}
                    className="arctic-btn-primary inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold rounded-xl cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    Done — Open AI Assistant
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy || isDownloading || insufficientDisk || !selectedPreset}
                    onClick={() => void handleStartDownload()}
                    className="arctic-btn-primary inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold rounded-xl disabled:opacity-50 cursor-pointer"
                  >
                    {busy ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : download?.canResume && download.presetId === selectedPresetId ? (
                      <Play className="w-4 h-4" />
                    ) : (
                      <Download className="w-4 h-4" />
                    )}
                    {download?.canResume && download.presetId === selectedPresetId
                      ? 'Resume Download & Verify'
                      : 'Download & Verify Model'}
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
