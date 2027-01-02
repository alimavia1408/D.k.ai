import { useEffect } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CloudOff,
  Download,
  Laptop,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { formatPkr } from '../types';
import type { OutboxItem, SyncSummary } from '../utils/offlineSync';

interface SyncCenterModalProps {
  open: boolean;
  onClose: () => void;
  summary: SyncSummary;
  outbox: OutboxItem[];
  deviceId: string;
  deviceName: string;
  simulatedOffline: boolean;
  browserOnline: boolean;
  autoSyncEnabled: boolean;
  isOwner: boolean;
  demoMode: boolean;
  onToggleSimulatedOffline: (enabled: boolean) => void;
  onSyncNow: () => void;
  onRetryItem: (itemId: string) => void;
  onResolveConflictAllowNegative: (itemId: string) => void;
  onClearSynced: () => void;
  onExportBackup: () => void;
  onOpenSettings: () => void;
}

function formatShortTime(iso: string | null): string {
  if (!iso) return 'Not synced yet';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString('en-PK', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function describeOutboxItem(item: OutboxItem): { title: string; subtitle: string } {
  if (item.type === 'pos_sale') {
    const qty = item.payload.items.reduce((sum, i) => sum + i.quantity, 0);
    return {
      title: `${item.syncedCode || item.localCode} · ${formatPkr(item.payload.totalPkr)}`,
      subtitle: `POS Sale · ${qty} item(s) · ${item.payload.customerName} · ${item.payload.date} ${item.payload.timeText}`,
    };
  }
  if (item.type === 'invoice_create') {
    return {
      title: `${item.payload.invoiceNumber} · ${formatPkr(item.payload.totalPkr)}`,
      subtitle: `Invoice · ${item.payload.customerName} · ${item.payload.issueDate}`,
    };
  }
  return {
    title: `${item.payload.title} · ${formatPkr(item.payload.amountPkr)}`,
    subtitle: `${item.payload.type === 'expense' ? 'Expense' : 'Sale entry'} · ${item.payload.date}`,
  };
}

export function SyncCenterModal({
  open,
  onClose,
  summary,
  outbox,
  deviceId,
  deviceName,
  simulatedOffline,
  browserOnline,
  autoSyncEnabled,
  isOwner,
  demoMode,
  onToggleSimulatedOffline,
  onSyncNow,
  onRetryItem,
  onResolveConflictAllowNegative,
  onClearSynced,
  onExportBackup,
  onOpenSettings,
}: SyncCenterModalProps) {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const sortedItems = [...outbox].sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/45 dark:bg-slate-950/75 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sync-center-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[88vh] flex flex-col bg-white dark:bg-[#111827] rounded-2xl border border-[#E2E8F0] dark:border-slate-700/80 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E2E8F0] dark:border-slate-800 flex items-center justify-between gap-3 bg-[#F8FAFC] dark:bg-[#0F172A]">
          <div>
            <h2 id="sync-center-title" className="font-display text-base font-bold text-[#0F172A] dark:text-white">
              Hybrid Sync &amp; Offline Queue
            </h2>
            <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5 flex items-center gap-1.5">
              <Laptop className="w-3.5 h-3.5 shrink-0" />
              <span>
                {deviceName} ({deviceId.slice(-4)}) · Last sync: {formatShortTime(summary.lastSyncedAt)}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sync dialog"
            className="p-1.5 rounded-lg text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Status grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-xl bg-[#F8FAFC] dark:bg-slate-800/70 border border-[#E2E8F0] dark:border-slate-700/80 px-3 py-2.5">
              <p className="text-[11px] text-[#64748B] dark:text-slate-400">Connection</p>
              <p
                className={`text-xs font-bold mt-0.5 flex items-center gap-1 ${
                  summary.isOnline ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {summary.isOnline ? (
                  <>
                    <Wifi className="w-3.5 h-3.5" /> Online
                  </>
                ) : (
                  <>
                    <WifiOff className="w-3.5 h-3.5" /> Offline
                  </>
                )}
              </p>
            </div>
            <div className="rounded-xl bg-[#F8FAFC] dark:bg-slate-800/70 border border-[#E2E8F0] dark:border-slate-700/80 px-3 py-2.5">
              <p className="text-[11px] text-[#64748B] dark:text-slate-400">Pending</p>
              <p className="font-mono text-sm font-bold text-amber-700 tabular-nums mt-0.5">
                {summary.pendingCount}
              </p>
            </div>
            <div className="rounded-xl bg-[#F8FAFC] dark:bg-slate-800/70 border border-[#E2E8F0] dark:border-slate-700/80 px-3 py-2.5">
              <p className="text-[11px] text-[#64748B] dark:text-slate-400">Conflicts</p>
              <p className="font-mono text-sm font-bold text-rose-700 tabular-nums mt-0.5">
                {summary.conflictCount + summary.errorCount}
              </p>
            </div>
            <div className="rounded-xl bg-[#F8FAFC] dark:bg-slate-800/70 border border-[#E2E8F0] dark:border-slate-700/80 px-3 py-2.5">
              <p className="text-[11px] text-[#64748B] dark:text-slate-400">Synced</p>
              <p className="font-mono text-sm font-bold text-emerald-700 tabular-nums mt-0.5">
                {summary.syncedCount}
              </p>
            </div>
          </div>

          {/* Offline Mode Toggle for safe testing & intermittent networks */}
          <div className="rounded-xl border border-[#E2E8F0] dark:border-slate-700/80 bg-[#FFFFFF] dark:bg-[#0F172A] p-3.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#0F172A] dark:text-slate-100 flex items-center gap-1.5">
                <CloudOff className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                Work Offline Manually
              </p>
              <p className="text-[11px] text-[#64748B] dark:text-slate-400 mt-0.5">
                {!browserOnline
                  ? 'No internet detected — POS is automatically saving sales locally.'
                  : simulatedOffline
                    ? 'Manual offline mode is active. Sales save locally until you reconnect.'
                    : `Save sales locally first without waiting for the cloud (${autoSyncEnabled ? 'auto-sync enabled' : 'manual sync'}).`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onToggleSimulatedOffline(!simulatedOffline)}
              aria-pressed={simulatedOffline}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap border transition-colors cursor-pointer ${
                simulatedOffline
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-700'
                  : 'bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-500/15 dark:hover:bg-amber-500/25 dark:text-amber-200 dark:border-amber-500/40'
              }`}
            >
              {simulatedOffline ? 'Go Online & Sync' : 'Switch Offline'}
            </button>
          </div>

          {/* Safety note */}
          <div className="rounded-xl bg-[#EFF6FF] dark:bg-blue-500/12 border border-[#BFDBFE] dark:border-blue-500/35 px-3.5 py-2.5 flex items-start gap-2.5 text-[11px] text-[#1E3A8A] dark:text-blue-100">
            <ShieldCheck className="w-4 h-4 text-[#2563EB] dark:text-blue-400 shrink-0 mt-0.5" />
            <span>
              Unsynchronized sales are locked safely in this computer&apos;s local database and are{' '}
              <strong>never deleted automatically</strong>. Duplicate receipts are prevented using
              unique request IDs.
              {demoMode ? ' (In Demo Mode, syncing replays cleanly into your demo workspace.)' : ''}
            </span>
          </div>

          {/* Action bar */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!summary.isOnline || summary.isSyncing}
              onClick={onSyncNow}
              className="arctic-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${summary.isSyncing ? 'animate-spin' : ''}`} />
              {summary.isSyncing ? 'Syncing...' : 'Sync Now'}
            </button>
            <button
              type="button"
              onClick={onExportBackup}
              className="arctic-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export Backup
            </button>
            {summary.syncedCount > 0 && (
              <button
                type="button"
                onClick={onClearSynced}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl border border-[#E2E8F0] dark:border-slate-700 text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white hover:bg-[#F8FAFC] dark:hover:bg-slate-800 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear Synced ({summary.syncedCount})
              </button>
            )}
            {isOwner && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSettings();
                }}
                className="ml-auto text-xs font-semibold text-[#2563EB] dark:text-blue-400 hover:underline cursor-pointer"
              >
                Backup &amp; Restore →
              </button>
            )}
          </div>

          {/* Queue items */}
          <div className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wide text-[#64748B] dark:text-slate-400">
              Local Transaction Queue ({sortedItems.length})
            </h3>
            {sortedItems.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#CBD5E1] dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800/60 px-4 py-7 text-center">
                <CheckCircle2 className="w-6 h-6 text-emerald-500 mx-auto mb-1.5" />
                <p className="text-xs font-semibold text-[#0F172A] dark:text-slate-100">All records are synchronized</p>
                <p className="text-[11px] text-[#64748B] dark:text-slate-400 mt-0.5">
                  Offline sales and invoices will appear here until synced.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {sortedItems.map((item) => {
                  const info = describeOutboxItem(item);
                  const badge =
                    item.status === 'synced'
                      ? { label: 'Synced', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/35', icon: CheckCircle2 }
                      : item.status === 'conflict'
                        ? { label: 'Conflict', cls: 'bg-rose-50 text-rose-700 border-rose-300 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/40', icon: AlertTriangle }
                        : item.status === 'error'
                          ? { label: 'Retry', cls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/35', icon: AlertTriangle }
                          : item.status === 'syncing'
                            ? { label: 'Syncing', cls: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/35', icon: RefreshCw }
                            : { label: 'Pending', cls: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/35', icon: Clock };
                  const BadgeIcon = badge.icon;

                  return (
                    <div
                      key={item.id}
                      className="rounded-xl border border-[#E2E8F0] dark:border-slate-700/80 bg-white dark:bg-[#0F172A] p-3 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#0F172A] dark:text-slate-100 truncate">
                            {info.title}
                          </p>
                          <p className="text-[11px] text-[#64748B] dark:text-slate-400 mt-0.5 truncate">
                            {info.subtitle}
                          </p>
                        </div>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-semibold shrink-0 ${badge.cls}`}
                        >
                          <BadgeIcon
                            className={`w-3 h-3 ${item.status === 'syncing' ? 'animate-spin' : ''}`}
                          />
                          {badge.label}
                        </span>
                      </div>

                      {(item.conflictReason || item.lastError) && item.status !== 'synced' && (
                        <p className="text-[11px] text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 rounded-lg px-2.5 py-1.5 leading-snug">
                          {item.conflictReason || item.lastError}
                        </p>
                      )}

                      {item.status !== 'synced' && (
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                          <span className="text-[10px] text-[#94A3B8] font-mono">
                            Req: {item.id.slice(-10)} · Attempts: {item.attempts}
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={!summary.isOnline || summary.isSyncing}
                              onClick={() => onRetryItem(item.id)}
                              className="px-2.5 py-1 rounded-md border border-[#CBD5E1] dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-[#F8FAFC] dark:hover:bg-slate-700 text-[11px] font-semibold text-[#334155] dark:text-slate-200 disabled:opacity-50 cursor-pointer"
                            >
                              Retry
                            </button>
                            {item.status === 'conflict' &&
                              item.type === 'pos_sale' &&
                              isOwner &&
                              (item.conflictReason || '').toLowerCase().includes('insufficient stock') && (
                                <button
                                  type="button"
                                  disabled={!summary.isOnline || summary.isSyncing}
                                  onClick={() => onResolveConflictAllowNegative(item.id)}
                                  className="px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-700 text-[11px] font-semibold text-white disabled:opacity-50 cursor-pointer"
                                >
                                  Accept Negative Stock &amp; Sync
                                </button>
                              )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
