import { useRef, useState } from 'react';
import {
  Check,
  CloudOff,
  Download,
  HardDrive,
  Laptop,
  RefreshCw,
  ShieldCheck,
  Upload,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { SyncSummary } from '../utils/offlineSync';
import { usePWAInstall } from '../utils/usePWAInstall';

export interface OfflineBackupPanelProps {
  summary: SyncSummary;
  deviceId: string;
  deviceName: string;
  autoSyncEnabled: boolean;
  simulatedOffline: boolean;
  cachedProductsCount: number;
  demoMode: boolean;
  onSaveDeviceName: (name: string) => Promise<void>;
  onToggleAutoSync: (enabled: boolean) => Promise<void>;
  onToggleSimulatedOffline: (enabled: boolean) => Promise<void>;
  onSyncNow: () => Promise<void>;
  onOpenSyncCenter: () => void;
  onExportBackup: () => Promise<void>;
  onRestoreBackup: (rawJson: string) => Promise<{
    productsCount: number;
    salesCount: number;
    invoicesCount: number;
    preservedUnsyncedCount: number;
  }>;
}

export function OfflineBackupPanel({
  summary,
  deviceId,
  deviceName,
  autoSyncEnabled,
  simulatedOffline,
  cachedProductsCount,
  demoMode,
  onSaveDeviceName,
  onToggleAutoSync,
  onToggleSimulatedOffline,
  onSyncNow,
  onOpenSyncCenter,
  onExportBackup,
  onRestoreBackup,
}: OfflineBackupPanelProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [nameInput, setNameInput] = useState(deviceName);
  const [savingName, setSavingName] = useState(false);
  const [nameSaved, setNameSaved] = useState(false);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [busyRestore, setBusyRestore] = useState(false);
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleSaveName = async () => {
    setSavingName(true);
    setNameSaved(false);
    try {
      await onSaveDeviceName(nameInput);
      setNameSaved(true);
      setTimeout(() => setNameSaved(false), 2000);
    } finally {
      setSavingName(false);
    }
  };

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    setBackupError(null);
    setBackupNotice(null);
    setBusyRestore(true);
    try {
      const text = await file.text();
      const result = await onRestoreBackup(text);
      setBackupNotice(
        `Backup restored safely: ${result.productsCount} products, ${result.salesCount} sales, ${result.invoicesCount} invoices.${
          result.preservedUnsyncedCount > 0
            ? ` ${result.preservedUnsyncedCount} unsynchronized local item(s) were preserved.`
            : ''
        }`
      );
    } catch (err) {
      setBackupError(
        err instanceof Error ? err.message : 'Could not restore backup file.'
      );
    } finally {
      setBusyRestore(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div className="arctic-card rounded-2xl p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E2E8F0] dark:border-slate-700/80 pb-3">
        <div>
          <h2 className="font-display text-sm font-semibold text-[#0F172A] dark:text-slate-100 flex items-center gap-2">
            <HardDrive className="w-4 h-4 text-[#2563EB] dark:text-blue-400" />
            Hybrid Offline Mode, Sync &amp; Backup
          </h2>
          <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
            Continue POS billing and barcode scanning without internet. Sales queue safely in this device&apos;s local database and auto-sync when reconnected.
            {demoMode ? ' Works in Demo Mode too.' : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenSyncCenter}
          className="arctic-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer"
        >
          {summary.isOnline ? (
            <Wifi className="w-3.5 h-3.5 text-emerald-600" />
          ) : (
            <WifiOff className="w-3.5 h-3.5 text-amber-600" />
          )}
          Open Sync Queue ({summary.unsyncedCount})
        </button>
      </div>

      {/* Live local cache stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-slate-700/80 px-3.5 py-3">
          <p className="text-[11px] text-[#64748B] dark:text-slate-400">Mode</p>
          <p
            className={`text-xs font-bold mt-1 ${
              summary.isOnline ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'
            }`}
          >
            {summary.isOnline ? 'Online · Hybrid' : 'Offline Mode'}
          </p>
        </div>
        <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-slate-700/80 px-3.5 py-3">
          <p className="text-[11px] text-[#64748B] dark:text-slate-400">Cached Products</p>
          <p className="font-mono text-base font-bold text-[#0F172A] dark:text-slate-100 tabular-nums mt-0.5">
            {cachedProductsCount}
          </p>
        </div>
        <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-slate-700/80 px-3.5 py-3">
          <p className="text-[11px] text-[#64748B] dark:text-slate-400">Unsynced Queue</p>
          <p
            className={`font-mono text-base font-bold tabular-nums mt-0.5 ${
              summary.unsyncedCount > 0 ? 'text-amber-700 dark:text-amber-300' : 'text-emerald-700 dark:text-emerald-300'
            }`}
          >
            {summary.unsyncedCount}
          </p>
        </div>
        <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-slate-700/80 px-3.5 py-3">
          <p className="text-[11px] text-[#64748B] dark:text-slate-400">Conflicts</p>
          <p
            className={`font-mono text-base font-bold tabular-nums mt-0.5 ${
              summary.conflictCount + summary.errorCount > 0 ? 'text-rose-700 dark:text-rose-300' : 'text-[#0F172A] dark:text-slate-100'
            }`}
          >
            {summary.conflictCount + summary.errorCount}
          </p>
        </div>
      </div>

      {/* Multi-device terminal label */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
        <div className="sm:col-span-8">
          <label
            htmlFor="terminal-device-name"
            className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1.5 flex items-center gap-1.5"
          >
            <Laptop className="w-3.5 h-3.5 text-[#64748B] dark:text-slate-400" />
            This Computer / Terminal Name (ID: <span className="font-mono">{deviceId.slice(-4)}</span>)
          </label>
          <input
            id="terminal-device-name"
            type="text"
            maxLength={48}
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            placeholder="e.g. Main Counter PC"
            className="arctic-input w-full px-3.5 py-2 text-sm rounded-xl"
          />
        </div>
        <div className="sm:col-span-4 flex items-center gap-2">
          <button
            type="button"
            disabled={savingName}
            onClick={handleSaveName}
            className="arctic-btn-secondary w-full px-4 py-2 text-xs font-semibold rounded-xl disabled:opacity-50 cursor-pointer"
          >
            {nameSaved ? 'Saved' : savingName ? 'Saving...' : 'Save terminal name'}
          </button>
        </div>
      </div>

      {/* Toggles */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="flex items-start gap-3 p-3.5 rounded-xl bg-[#F8FAFC] dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-slate-700/80 cursor-pointer">
          <input
            type="checkbox"
            checked={autoSyncEnabled}
            onChange={(e) => void onToggleAutoSync(e.target.checked)}
            className="mt-0.5 accent-[#2563EB]"
          />
          <div>
            <p className="text-xs font-semibold text-[#0F172A] dark:text-slate-100">Auto-sync when internet returns</p>
            <p className="text-[11px] text-[#64748B] dark:text-slate-400 mt-0.5">
              Automatically replays pending offline sales and prevents duplicate invoices.
            </p>
          </div>
        </label>

        <label className="flex items-start gap-3 p-3.5 rounded-xl bg-[#F8FAFC] dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-slate-700/80 cursor-pointer">
          <input
            type="checkbox"
            checked={simulatedOffline}
            onChange={(e) => void onToggleSimulatedOffline(e.target.checked)}
            className="mt-0.5 accent-amber-600"
          />
          <div>
            <p className="text-xs font-semibold text-[#0F172A] dark:text-slate-100 flex items-center gap-1.5">
              <CloudOff className="w-3.5 h-3.5 text-amber-600" />
              Work offline manually
            </p>
            <p className="text-[11px] text-[#64748B] dark:text-slate-400 mt-0.5">
              Save POS bills locally until you switch back online to sync.
            </p>
          </div>
        </label>
      </div>

      {/* Actions: Sync, Backup, Restore, Install App */}
      <div className="flex flex-wrap items-center gap-2.5 pt-1">
        <button
          type="button"
          disabled={!summary.isOnline || summary.isSyncing}
          onClick={() => void onSyncNow()}
          className="arctic-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl disabled:opacity-50 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${summary.isSyncing ? 'animate-spin' : ''}`} />
          {summary.isSyncing ? 'Syncing...' : 'Sync Now'}
        </button>

        <button
          type="button"
          onClick={() => void onExportBackup()}
          className="arctic-btn-secondary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          Download Backup (.json)
        </button>

        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => void handleFileChange(e.target.files?.[0])}
        />
        <button
          type="button"
          disabled={busyRestore}
          onClick={() => fileInputRef.current?.click()}
          className="arctic-btn-secondary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl disabled:opacity-50 cursor-pointer"
        >
          <Upload className="w-3.5 h-3.5" />
          {busyRestore ? 'Restoring...' : 'Restore Backup'}
        </button>

        {!isInstalled && isInstallable && (
          <button
            type="button"
            onClick={() => void install()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
          >
            Install Desktop / Mobile App
          </button>
        )}

        {!isInstalled && !isInstallable && isIOS && (
          <button
            type="button"
            onClick={() => setShowIOSGuide(true)}
            className="arctic-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl cursor-pointer"
          >
            Install on iPhone / iPad
          </button>
        )}
      </div>

      <div className="rounded-xl bg-[#EFF6FF] dark:bg-blue-500/15 border border-[#BFDBFE] dark:border-blue-500/35 px-3.5 py-2.5 flex items-start gap-2 text-[11px] text-[#1E3A8A] dark:text-blue-200">
        <ShieldCheck className="w-4 h-4 text-[#2563EB] dark:text-blue-400 shrink-0 mt-0.5" />
        <span>
          Restoring a backup validates its integrity checksum and <strong>merges safely</strong> so unsynchronized local sales on this terminal are never overwritten or deleted.
        </span>
      </div>

      {backupNotice && (
        <p className="text-xs text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/35 rounded-xl px-3.5 py-2.5 flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          {backupNotice}
        </p>
      )}

      {backupError && (
        <p className="text-xs text-rose-800 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 rounded-xl px-3.5 py-2.5">
          {backupError}
        </p>
      )}

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            className="w-full max-w-sm bg-white dark:bg-[#111827] rounded-2xl border border-[#E2E8F0] dark:border-slate-700/80 p-5 shadow-xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display text-base font-bold text-[#0F172A] dark:text-slate-100">
              Install DukaanAI on iOS
            </h3>
            <p className="text-xs text-[#475569] dark:text-slate-300 leading-relaxed">
              1. Tap the <strong>Share</strong> button in Safari.
              <br />
              2. Scroll down and tap <strong>Add to Home Screen</strong>.
            </p>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="arctic-btn-secondary w-full py-2 text-xs font-semibold rounded-xl cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
