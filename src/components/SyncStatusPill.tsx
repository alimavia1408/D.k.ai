import {
  AlertTriangle,
  Clock,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import type { SyncSummary } from '../utils/offlineSync';

interface SyncStatusPillProps {
  summary: SyncSummary;
  onClick: () => void;
  compact?: boolean;
}

export function SyncStatusPill({ summary, onClick, compact = false }: SyncStatusPillProps) {
  let label = 'Local · Encrypted';
  let classes =
    'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:border-emerald-500/35 dark:text-emerald-300 dark:hover:bg-emerald-500/25';
  let Icon = ShieldCheck;
  let iconClass = 'text-emerald-600 dark:text-emerald-400';

  if (summary.state === 'offline') {
    label =
      summary.unsyncedCount > 0 ? `Offline · ${summary.unsyncedCount} queued` : 'Offline · Local';
    classes =
      'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:border-emerald-500/35 dark:text-emerald-300 dark:hover:bg-emerald-500/25';
    Icon = ShieldCheck;
    iconClass = 'text-emerald-600 dark:text-emerald-400';
  } else if (summary.state === 'syncing') {
    label =
      summary.pendingCount > 0 ? `Saving ${summary.pendingCount}...` : 'Saving...';
    classes =
      'bg-blue-50 border-blue-200 text-blue-800 hover:bg-blue-100 dark:bg-blue-500/15 dark:border-blue-500/35 dark:text-blue-300 dark:hover:bg-blue-500/25';
    Icon = RefreshCw;
    iconClass = 'text-blue-600 dark:text-blue-400 animate-spin';
  } else if (summary.state === 'conflict') {
    label = `${summary.conflictCount} Conflict${summary.conflictCount > 1 ? 's' : ''}`;
    classes =
      'bg-rose-50 border-rose-300 text-rose-800 hover:bg-rose-100 dark:bg-rose-500/15 dark:border-rose-500/40 dark:text-rose-300 dark:hover:bg-rose-500/25';
    Icon = AlertTriangle;
    iconClass = 'text-rose-600 dark:text-rose-400';
  } else if (summary.state === 'error') {
    label = `Local Issue · ${summary.errorCount}`;
    classes =
      'bg-rose-50 border-rose-200 text-rose-800 hover:bg-rose-100 dark:bg-rose-500/15 dark:border-rose-500/35 dark:text-rose-300 dark:hover:bg-rose-500/25';
    Icon = AlertTriangle;
    iconClass = 'text-rose-600 dark:text-rose-400';
  } else if (summary.state === 'pending') {
    label = `${summary.pendingCount} Queued`;
    classes =
      'bg-amber-50 border-amber-200 text-amber-900 hover:bg-amber-100 dark:bg-amber-500/15 dark:border-amber-500/35 dark:text-amber-300 dark:hover:bg-amber-500/25';
    Icon = Clock;
    iconClass = 'text-amber-600 dark:text-amber-400';
  }

  return (
    <button
      type="button"
      onClick={onClick}
      data-testid="sync-status-pill"
      aria-label={`Storage status: ${label}. Click to open local offline storage manager.`}
      title={`Storage status: ${label}`}
      className={`inline-flex items-center gap-1.5 border font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${classes} ${
        compact
          ? 'px-2 py-1 rounded-lg text-[11px]'
          : 'px-2.5 py-1 rounded-lg text-xs'
      }`}
    >
      <Icon className={`w-3.5 h-3.5 shrink-0 ${iconClass}`} />
      <span className="tabular-nums">{compact && summary.state === 'synced' ? 'Local' : label}</span>
    </button>
  );
}
