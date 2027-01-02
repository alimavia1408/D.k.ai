import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  FolderOpen,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  Upload,
} from 'lucide-react';
import {
  changePasswordOnServer,
  exportEncryptedBackupOnServer,
  fetchSecurityAuditLogs,
  fetchSecurityOverview,
  restoreEncryptedBackupOnServer,
  runSecurityIntegrityCheck,
  unlockLocalUserOnServer,
  updateSecurityPolicyOnServer,
  type SecurityAuditLogDto,
  type SecurityOverviewDto,
} from '../utils/authApi';
import type { LocalAuthSession } from '../utils/localAuth';

interface SecurityDashboardViewProps {
  session: LocalAuthSession | null;
  isOwner: boolean;
  onSessionTokenUpdated: (nextToken: string, expiresAtIso?: string) => void;
  onBackupRestored: (snapshot: Record<string, unknown> | null) => Promise<void>;
}

const KEY_SOURCE_LABELS: Record<string, string> = {
  windows_dpapi: 'Windows DPAPI / Credential Manager',
  os_keychain: 'OS Secure Keychain (safeStorage)',
  env_key: 'Environment Master Key',
  local_protected_keyfile: 'Local Protected Keyfile (0600)',
  ephemeral_memory: 'Memory-Only Session Key',
};

export function SecurityDashboardView({
  session,
  isOwner,
  onSessionTokenUpdated,
  onBackupRestored,
}: SecurityDashboardViewProps) {
  const [overview, setOverview] = useState<SecurityOverviewDto | null>(null);
  const [logs, setLogs] = useState<SecurityAuditLogDto[]>([]);
  const [chainValid, setChainValid] = useState(true);
  const [severityFilter, setSeverityFilter] = useState<'all' | 'info' | 'warning' | 'critical'>(
    'all'
  );
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Policy draft
  const [maxAttempts, setMaxAttempts] = useState(5);
  const [lockoutMinutes, setLockoutMinutes] = useState(5);
  const [idleMinutes, setIdleMinutes] = useState(30);
  const [absHours, setAbsHours] = useState(8);
  const [autoBackupEnabled, setAutoBackupEnabled] = useState(true);
  const [autoBackupInterval, setAutoBackupInterval] = useState(12);
  const [backupRetention, setBackupRetention] = useState(10);

  // Encrypted backup passphrase
  const [backupPassphrase, setBackupPassphrase] = useState('');
  const [restorePassphrase, setRestorePassphrase] = useState('');

  // Change password form
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');

  const token = session?.token ?? '';

  const loadData = useCallback(async () => {
    if (!token || !isOwner) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [ov, logRes] = await Promise.all([
        fetchSecurityOverview(token),
        fetchSecurityAuditLogs(token, 200),
      ]);
      setOverview(ov);
      setLogs(logRes.logs);
      setChainValid(logRes.chain.valid);
      setMaxAttempts(ov.policy.maxFailedAttempts);
      setLockoutMinutes(ov.policy.lockoutMinutes);
      setIdleMinutes(ov.policy.sessionIdleMinutes);
      setAbsHours(ov.policy.sessionAbsoluteHours);
      setAutoBackupEnabled(ov.policy.autoBackupEnabled);
      setAutoBackupInterval(ov.policy.autoBackupIntervalHours);
      setBackupRetention(ov.policy.backupRetentionCount);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load security dashboard.');
    } finally {
      setLoading(false);
    }
  }, [token, isOwner]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  if (!isOwner) {
    return (
      <div className="max-w-xl mx-auto mt-10 arctic-card rounded-2xl p-6 text-center space-y-2">
        <ShieldAlert className="w-8 h-8 text-rose-600 mx-auto" />
        <h2 className="font-display text-lg font-bold text-[#0F172A] dark:text-slate-100">Owner Access Required</h2>
        <p className="text-sm text-[#64748B] dark:text-slate-400">
          Only the shop owner can view audit logs, manage encryption &amp; backup settings, or
          unlock accounts.
        </p>
      </div>
    );
  }

  const handleIntegrityCheck = async () => {
    if (!token) return;
    setBusyAction('integrity');
    setError(null);
    setNotice(null);
    try {
      const result = await runSecurityIntegrityCheck(token);
      setNotice(
        result.ok
          ? `Integrity check passed: SQLite (${result.sqliteIntegrity}), foreign keys OK, audit hash chain verified (${result.auditCheckedCount} records).`
          : `Integrity check flagged an issue: SQLite=${result.sqliteIntegrity}, Audit Chain=${result.auditChainValid ? 'OK' : 'TAMPERED'}.`
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Integrity check failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleUnlockUser = async (userId: string, username: string) => {
    if (!token) return;
    setBusyAction(`unlock:${userId}`);
    setError(null);
    setNotice(null);
    try {
      await unlockLocalUserOnServer(token, userId);
      setNotice(`Cleared login lockout for "${username}".`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not unlock account.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSavePolicy = async (e: FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setBusyAction('policy');
    setError(null);
    setNotice(null);
    try {
      await updateSecurityPolicyOnServer(token, {
        maxFailedAttempts: maxAttempts,
        lockoutMinutes,
        sessionIdleMinutes: idleMinutes,
        sessionAbsoluteHours: absHours,
        autoBackupEnabled,
        autoBackupIntervalHours: autoBackupInterval,
        backupRetentionCount: backupRetention,
      });
      setNotice('Security policy updated and logged locally.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save security policy.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setError(null);
    setNotice(null);
    if (newPw.length < 6) {
      setError('New password must be at least 6 characters.');
      return;
    }
    if (newPw !== confirmPw) {
      setError('New passwords do not match.');
      return;
    }
    setBusyAction('password');
    try {
      const updated = await changePasswordOnServer({
        token,
        currentPassword: currentPw,
        newPassword: newPw,
      });
      onSessionTokenUpdated(updated.token, updated.expiresAtIso);
      setCurrentPw('');
      setNewPw('');
      setConfirmPw('');
      setNotice('Owner password updated with Argon2id. Previous sessions were invalidated.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update password.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleExportEncryptedBackup = async () => {
    if (!token) return;
    if (backupPassphrase.length < 8) {
      setError('Backup passphrase must be at least 8 characters.');
      return;
    }
    setBusyAction('export');
    setError(null);
    setNotice(null);
    try {
      const result = await exportEncryptedBackupOnServer(token, backupPassphrase);
      if (window.dukaanDesktop?.backup) {
        const saved = await window.dukaanDesktop.backup.saveEncryptedFile(
          result.filename,
          result.backupJson
        );
        if (saved.canceled) {
          setBusyAction(null);
          return;
        }
        setNotice(`Encrypted backup saved locally (${saved.filePath}).`);
      } else {
        const blob = new Blob([result.backupJson], { type: 'application/json;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = result.filename;
        a.click();
        URL.revokeObjectURL(url);
        setNotice(
          `Encrypted backup downloaded (${result.filename}) · Checksum ${result.checksumSha256.slice(0, 12)}...`
        );
      }
      setBackupPassphrase('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Encrypted backup failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRestoreEncryptedFile = async (rawContent: string) => {
    if (!token) return;
    if (!restorePassphrase) {
      setError('Enter the backup passphrase before restoring.');
      return;
    }
    setBusyAction('restore');
    setError(null);
    setNotice(null);
    try {
      const res = await restoreEncryptedBackupOnServer(token, rawContent, restorePassphrase);
      await onBackupRestored(res.snapshot);
      setRestorePassphrase('');
      setNotice(
        `Verified encrypted backup restored (${res.productsCount} products, ${res.salesCount} sales, ${res.invoicesCount} invoices).`
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Backup restore failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handlePickBackupDir = async () => {
    if (!window.dukaanDesktop?.backup) {
      setNotice('Custom backup folder selection is available in the Windows Desktop app.');
      return;
    }
    setBusyAction('pickdir');
    try {
      const res = await window.dukaanDesktop.backup.pickDirectory();
      if (!res.canceled && res.directoryPath) {
        setNotice(`Automatic local backups will be stored in: ${res.directoryPath}`);
        await loadData();
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleRunAutoBackupNow = async () => {
    if (!window.dukaanDesktop?.backup) {
      setNotice('Automatic scheduled backups run inside the Windows Desktop application.');
      return;
    }
    setBusyAction('autobackup');
    try {
      const res = await window.dukaanDesktop.backup.runAutoBackupNow();
      if (res.created) {
        setNotice(`Automatic encrypted backup created: ${res.filePath}`);
      } else {
        setError(res.error || 'Could not create automatic backup.');
      }
      await loadData();
    } finally {
      setBusyAction(null);
    }
  };

  const filteredLogs = logs.filter(
    (l) => severityFilter === 'all' || l.severity === severityFilter
  );

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0F172A] dark:text-slate-100 flex items-center gap-2.5">
            <ShieldCheck className="w-6 h-6 text-[#2563EB] dark:text-blue-400" />
            Offline Security Dashboard
          </h1>
          <p className="text-sm text-[#64748B] dark:text-slate-400 mt-0.5">
            100% local encryption, Argon2id accounts, brute-force lockouts, hash-chained audit logs,
            and encrypted backups. Zero cloud uploads.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={busyAction === 'integrity'}
            onClick={() => void handleIntegrityCheck()}
            className="arctic-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busyAction === 'integrity' ? 'animate-spin' : ''}`} />
            Run Integrity Check
          </button>
          <button
            type="button"
            onClick={() => void loadData()}
            className="arctic-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl"
          >
            Refresh
          </button>
        </div>
      </div>

      {notice && (
        <div className="rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/35 px-4 py-3 text-xs text-emerald-900 dark:text-emerald-200 flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700 dark:text-emerald-300" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div className="rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 px-4 py-3 text-xs text-rose-800 dark:text-rose-300 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-700 dark:text-rose-300" />
          <span>{error}</span>
        </div>
      )}

      {loading && !overview ? (
        <div className="arctic-card rounded-2xl p-8 text-center text-sm text-[#64748B] dark:text-slate-400">
          Loading local security diagnostics...
        </div>
      ) : (
        <>
          {/* Status KPI Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="arctic-card rounded-2xl p-4 space-y-1">
              <p className="text-[11px] font-medium text-[#64748B] dark:text-slate-400 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-[#2563EB] dark:text-blue-400" />
                Database Encryption
              </p>
              <p className="text-base font-bold text-[#0F172A] dark:text-slate-100">
                {overview?.integrity.encryption.algorithm || 'AES-256-GCM'}
              </p>
              <p className="text-[11px] text-[#64748B] dark:text-slate-400">
                {KEY_SOURCE_LABELS[overview?.integrity.encryption.keySource || ''] ||
                  'Protected Local Key'}
              </p>
            </div>

            <div className="arctic-card rounded-2xl p-4 space-y-1">
              <p className="text-[11px] font-medium text-[#64748B] dark:text-slate-400 flex items-center gap-1.5">
                <Database className="w-3.5 h-3.5 text-emerald-600" />
                DB &amp; Audit Integrity
              </p>
              <p
                className={`text-base font-bold ${
                  overview?.integrity.ok && chainValid ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300'
                }`}
              >
                {overview?.integrity.ok && chainValid ? 'Verified OK' : 'Action Required'}
              </p>
              <p className="text-[11px] text-[#64748B] dark:text-slate-400">
                {overview?.integrity.auditCheckedCount ?? 0} hash-chained log entries
              </p>
            </div>

            <div className="arctic-card rounded-2xl p-4 space-y-1">
              <p className="text-[11px] font-medium text-[#64748B] dark:text-slate-400 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                Failed Logins (24h)
              </p>
              <p className="font-mono text-xl font-bold text-[#0F172A] dark:text-slate-100 tabular-nums">
                {overview?.metrics.failedLogins24h ?? 0}
              </p>
              <p className="text-[11px] text-[#64748B] dark:text-slate-400">
                {overview?.metrics.lockedAccounts ?? 0} account(s) currently locked
              </p>
            </div>

            <div className="arctic-card rounded-2xl p-4 space-y-1">
              <p className="text-[11px] font-medium text-[#64748B] dark:text-slate-400 flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-indigo-600" />
                Password Hashing
              </p>
              <p className="text-base font-bold text-[#0F172A] dark:text-slate-100">Argon2id</p>
              <p className="text-[11px] text-[#64748B] dark:text-slate-400">
                {overview?.metrics.activeAccounts ?? 0} active local account(s)
              </p>
            </div>
          </div>

          {/* Account Lockouts + Change Owner Password */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 arctic-card rounded-2xl p-5 space-y-4">
              <h2 className="font-display text-sm font-bold text-[#0F172A] dark:text-slate-100">
                Account Security &amp; Lockouts
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] dark:border-slate-700/80 text-left text-[#64748B] dark:text-slate-400">
                      <th className="py-2 pr-3 font-semibold">User</th>
                      <th className="py-2 px-3 font-semibold">Role</th>
                      <th className="py-2 px-3 font-semibold">Status</th>
                      <th className="py-2 px-3 font-semibold">Failed</th>
                      <th className="py-2 pl-3 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9] dark:divide-slate-800">
                    {(overview?.users ?? []).map((u) => {
                      const isLocked =
                        Boolean(u.lockedUntilIso) && Date.parse(u.lockedUntilIso!) > Date.now();
                      return (
                        <tr key={u.id}>
                          <td className="py-2.5 pr-3">
                            <p className="font-semibold text-[#0F172A] dark:text-slate-100">{u.name}</p>
                            <p className="font-mono text-[11px] text-[#64748B] dark:text-slate-400">{u.username}</p>
                          </td>
                          <td className="py-2.5 px-3 capitalize text-[#334155] dark:text-slate-200">{u.role}</td>
                          <td className="py-2.5 px-3">
                            {isLocked ? (
                              <span className="inline-block px-2 py-0.5 rounded-md bg-rose-100 dark:bg-rose-500/20 text-rose-800 dark:text-rose-300 font-semibold text-[11px]">
                                Locked
                              </span>
                            ) : u.active ? (
                              <span className="inline-block px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 font-semibold text-[11px]">
                                Active
                              </span>
                            ) : (
                              <span className="inline-block px-2 py-0.5 rounded-md bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold text-[11px]">
                                Disabled
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 font-mono tabular-nums text-[#334155] dark:text-slate-200">
                            {u.failedAttempts ?? 0}
                          </td>
                          <td className="py-2.5 pl-3 text-right">
                            {(isLocked || (u.failedAttempts ?? 0) > 0) && (
                              <button
                                type="button"
                                disabled={busyAction === `unlock:${u.id}`}
                                onClick={() => void handleUnlockUser(u.id, u.username)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#EFF6FF] dark:bg-blue-500/15 text-[#1D4ED8] dark:text-blue-400 hover:bg-[#DBEAFE] font-semibold text-[11px]"
                              >
                                <Unlock className="w-3 h-3" />
                                Unlock
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <form
              onSubmit={handleChangePassword}
              className="lg:col-span-5 arctic-card rounded-2xl p-5 space-y-3"
            >
              <h2 className="font-display text-sm font-bold text-[#0F172A] dark:text-slate-100">
                Change Owner Password
              </h2>
              <p className="text-[11px] text-[#64748B] dark:text-slate-400">
                Re-hashes with Argon2id and invalidates any previously issued session tokens.
              </p>
              <input
                type="password"
                value={currentPw}
                onChange={(e) => setCurrentPw(e.target.value)}
                placeholder="Current password"
                autoComplete="current-password"
                className="arctic-input w-full px-3 py-2 text-xs rounded-xl"
              />
              <input
                type="password"
                value={newPw}
                onChange={(e) => setNewPw(e.target.value)}
                placeholder="New password (min 6 chars)"
                autoComplete="new-password"
                className="arctic-input w-full px-3 py-2 text-xs rounded-xl"
              />
              <input
                type="password"
                value={confirmPw}
                onChange={(e) => setConfirmPw(e.target.value)}
                placeholder="Confirm new password"
                autoComplete="new-password"
                className="arctic-input w-full px-3 py-2 text-xs rounded-xl"
              />
              <button
                type="submit"
                disabled={busyAction === 'password'}
                className="arctic-btn-primary w-full py-2 text-xs font-semibold rounded-xl disabled:opacity-60"
              >
                {busyAction === 'password' ? 'Updating...' : 'Update Password Securely'}
              </button>
            </form>
          </div>

          {/* Policy + Encrypted Offline Backups */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <form
              onSubmit={handleSavePolicy}
              className="lg:col-span-6 arctic-card rounded-2xl p-5 space-y-4"
            >
              <h2 className="font-display text-sm font-bold text-[#0F172A] dark:text-slate-100">
                Security Policy &amp; Session Expiration
              </h2>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="text-[#475569] dark:text-slate-300 font-medium">Max Failed Attempts</span>
                  <input
                    type="number"
                    min={3}
                    max={20}
                    value={maxAttempts}
                    onChange={(e) => setMaxAttempts(Number(e.target.value))}
                    className="arctic-input w-full px-3 py-1.5 rounded-lg font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[#475569] dark:text-slate-300 font-medium">Lockout Duration (min)</span>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={lockoutMinutes}
                    onChange={(e) => setLockoutMinutes(Number(e.target.value))}
                    className="arctic-input w-full px-3 py-1.5 rounded-lg font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[#475569] dark:text-slate-300 font-medium">Idle Auto-Lock (min)</span>
                  <input
                    type="number"
                    min={5}
                    max={240}
                    value={idleMinutes}
                    onChange={(e) => setIdleMinutes(Number(e.target.value))}
                    className="arctic-input w-full px-3 py-1.5 rounded-lg font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[#475569] dark:text-slate-300 font-medium">Max Session Life (hrs)</span>
                  <input
                    type="number"
                    min={1}
                    max={24}
                    value={absHours}
                    onChange={(e) => setAbsHours(Number(e.target.value))}
                    className="arctic-input w-full px-3 py-1.5 rounded-lg font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[#475569] dark:text-slate-300 font-medium">Auto-Backup Every (hrs)</span>
                  <input
                    type="number"
                    min={1}
                    max={168}
                    value={autoBackupInterval}
                    onChange={(e) => setAutoBackupInterval(Number(e.target.value))}
                    className="arctic-input w-full px-3 py-1.5 rounded-lg font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[#475569] dark:text-slate-300 font-medium">Backup Copies Kept</span>
                  <input
                    type="number"
                    min={2}
                    max={50}
                    value={backupRetention}
                    onChange={(e) => setBackupRetention(Number(e.target.value))}
                    className="arctic-input w-full px-3 py-1.5 rounded-lg font-mono"
                  />
                </label>
              </div>
              <label className="flex items-center gap-2 text-xs text-[#334155] dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={autoBackupEnabled}
                  onChange={(e) => setAutoBackupEnabled(e.target.checked)}
                  className="accent-[#2563EB]"
                />
                Enable automatic scheduled local encrypted backups
              </label>
              <button
                type="submit"
                disabled={busyAction === 'policy'}
                className="arctic-btn-primary px-4 py-2 text-xs font-semibold rounded-xl disabled:opacity-60"
              >
                {busyAction === 'policy' ? 'Saving...' : 'Save Security Policy'}
              </button>
            </form>

            <div className="lg:col-span-6 arctic-card rounded-2xl p-5 space-y-4">
              <div>
                <h2 className="font-display text-sm font-bold text-[#0F172A] dark:text-slate-100">
                  Encrypted Offline Backups (.dkbak)
                </h2>
                <p className="text-[11px] text-[#64748B] dark:text-slate-400 mt-0.5">
                  Encrypted with Argon2id + AES-256-GCM + SHA-256 checksum. Stored strictly on your
                  computer — never uploaded anywhere.
                </p>
              </div>

              <div className="space-y-2">
                <label className="block text-[11px] font-semibold text-[#334155] dark:text-slate-200">
                  Export Manual Encrypted Backup
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="password"
                    value={backupPassphrase}
                    onChange={(e) => setBackupPassphrase(e.target.value)}
                    placeholder="Backup passphrase (min 8 chars)"
                    className="arctic-input flex-1 px-3 py-2 text-xs rounded-xl"
                  />
                  <button
                    type="button"
                    disabled={busyAction === 'export'}
                    onClick={() => void handleExportEncryptedBackup()}
                    className="arctic-btn-primary inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl disabled:opacity-60"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export
                  </button>
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-[#E2E8F0] dark:border-slate-700/80">
                <label className="block text-[11px] font-semibold text-[#334155] dark:text-slate-200">
                  Restore Encrypted Backup
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="password"
                    value={restorePassphrase}
                    onChange={(e) => setRestorePassphrase(e.target.value)}
                    placeholder="Enter backup passphrase"
                    className="arctic-input flex-1 px-3 py-2 text-xs rounded-xl"
                  />
                  {window.dukaanDesktop?.backup ? (
                    <button
                      type="button"
                      disabled={busyAction === 'restore'}
                      onClick={async () => {
                        const opened = await window.dukaanDesktop!.backup.openEncryptedFile();
                        if (!opened.canceled && opened.content) {
                          await handleRestoreEncryptedFile(opened.content);
                        }
                      }}
                      className="arctic-btn-secondary inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Select &amp; Restore
                    </button>
                  ) : (
                    <label className="arctic-btn-secondary inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      Choose File
                      <input
                        type="file"
                        accept=".dkbak,.json,application/json"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (!file) return;
                          const text = await file.text();
                          await handleRestoreEncryptedFile(text);
                        }}
                      />
                    </label>
                  )}
                </div>
              </div>

              <div className="pt-2 border-t border-[#E2E8F0] dark:border-slate-700/80 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busyAction === 'pickdir'}
                  onClick={() => void handlePickBackupDir()}
                  className="arctic-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold rounded-lg"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  Choose Auto-Backup Folder
                </button>
                <button
                  type="button"
                  disabled={busyAction === 'autobackup'}
                  onClick={() => void handleRunAutoBackupNow()}
                  className="arctic-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold rounded-lg"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Run Auto-Backup Now
                </button>
              </div>
              {overview?.policy.autoBackupDir && (
                <p className="text-[11px] font-mono text-[#64748B] dark:text-slate-400 truncate">
                  Folder: {overview.policy.autoBackupDir}
                </p>
              )}
              {overview?.policy.lastAutoBackupAtIso && (
                <p className="text-[11px] text-[#64748B] dark:text-slate-400">
                  Last automatic backup:{' '}
                  {new Date(overview.policy.lastAutoBackupAtIso).toLocaleString()}
                </p>
              )}
            </div>
          </div>

          {/* Append-Only Security Audit Log */}
          <div className="arctic-card rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-sm font-bold text-[#0F172A] dark:text-slate-100">
                  Local Audit Log (Tamper-Evident)
                </h2>
                <p className="text-[11px] text-[#64748B] dark:text-slate-400">
                  Append-only SHA-256 hash-chained log. Ordinary employees cannot view or alter
                  these records.
                </p>
              </div>
              <select
                value={severityFilter}
                onChange={(e) =>
                  setSeverityFilter(e.target.value as 'all' | 'info' | 'warning' | 'critical')
                }
                aria-label="Filter audit logs by severity"
                className="arctic-input px-3 py-1.5 text-xs rounded-lg"
              >
                <option value="all">All Severities ({logs.length})</option>
                <option value="info">Info</option>
                <option value="warning">Warning</option>
                <option value="critical">Critical</option>
              </select>
            </div>

            <div className="overflow-x-auto max-h-96 overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-[#F8FAFC] dark:bg-[#0F172A] border-b border-[#E2E8F0] dark:border-slate-700/80 text-left text-[#64748B] dark:text-slate-400">
                  <tr>
                    <th className="py-2 pr-3 font-semibold">Time</th>
                    <th className="py-2 px-3 font-semibold">Severity</th>
                    <th className="py-2 px-3 font-semibold">Actor</th>
                    <th className="py-2 px-3 font-semibold">Event</th>
                    <th className="py-2 pl-3 font-semibold">Hash</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9] dark:divide-slate-800">
                  {filteredLogs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-[#64748B] dark:text-slate-400">
                        No security events recorded for this filter yet.
                      </td>
                    </tr>
                  ) : (
                    filteredLogs.map((log) => (
                      <tr key={log.id}>
                        <td className="py-2 pr-3 font-mono text-[11px] text-[#475569] dark:text-slate-300 whitespace-nowrap">
                          {new Date(log.createdAtIso).toLocaleString()}
                        </td>
                        <td className="py-2 px-3">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-md font-semibold text-[10px] uppercase ${
                              log.severity === 'critical'
                                ? 'bg-rose-100 dark:bg-rose-500/20 text-rose-800 dark:text-rose-300'
                                : log.severity === 'warning'
                                  ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                            }`}
                          >
                            {log.severity}
                          </span>
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap">
                          <span className="font-semibold text-[#0F172A] dark:text-slate-100">{log.actorUsername}</span>{' '}
                          <span className="text-[10px] text-[#64748B] dark:text-slate-400">({log.actorRole})</span>
                        </td>
                        <td className="py-2 px-3 text-[#1E293B] dark:text-slate-100">{log.summary}</td>
                        <td className="py-2 pl-3 font-mono text-[10px] text-[#64748B] dark:text-slate-400">
                          {log.entryHash.slice(0, 10)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
