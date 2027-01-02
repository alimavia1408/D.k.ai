import { useState, type FormEvent } from 'react';
import { AlertCircle, ArrowLeft, KeyRound, Lock, ShieldCheck, UserCheck } from 'lucide-react';
import { normalizeUsername } from '../utils/staff';
import { LanguageSwitcher } from './LanguageSwitcher';
import { ThemeToggle } from './ThemeToggle';

interface StaffLoginModalProps {
  shopName: string;
  onLogin: (username: string, password: string) => Promise<void>;
  onBackToOwner?: () => void;
  ownerLabel?: string;
  fullScreen?: boolean;
  notice?: string | null;
}

export function StaffLoginModal({
  shopName,
  onLogin,
  onBackToOwner,
  ownerLabel = 'Return to Owner Account',
  fullScreen = true,
  notice,
}: StaffLoginModalProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanUser = normalizeUsername(username);
    if (!cleanUser || !password) {
      setError('Enter your staff username and password.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onLogin(cleanUser, password);
      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid username or password.');
    } finally {
      setSubmitting(false);
    }
  };

  const card = (
    <div className="w-full max-w-md arctic-card rounded-2xl overflow-hidden shadow-2xl bg-white dark:bg-[#111827]">
      <div className="px-6 py-5 border-b border-[#E2E8F0] dark:border-slate-800 bg-[#F8FAFC] dark:bg-[#0F172A] flex items-start justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#2563EB] dark:text-blue-400">
            <UserCheck className="w-3.5 h-3.5" />
            Staff Duty Login
          </div>
          <h1 className="font-display text-xl font-bold text-[#0F172A] dark:text-white mt-1">
            {shopName || 'DukaanAI'}
          </h1>
          <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
            Sign in with the username &amp; password created by your shop owner.
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <ThemeToggle variant="compact" />
          <LanguageSwitcher variant="compact" />
          <div className="w-9 h-9 rounded-xl bg-[#EFF6FF] dark:bg-blue-500/15 border border-[#DBEAFE] dark:border-blue-500/30 flex items-center justify-center text-[#2563EB] dark:text-blue-400 shrink-0">
            <Lock className="w-4 h-4" />
          </div>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="p-6 space-y-4">
        {notice && (
          <div className="rounded-xl bg-[#EFF6FF] dark:bg-blue-500/15 border border-[#BFDBFE] dark:border-blue-500/35 px-3.5 py-2.5 text-xs text-[#1E3A8A] dark:text-blue-100">
            {notice}
          </div>
        )}

        {error && (
          <div className="rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-200 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div>
          <label
            htmlFor="staff-login-username"
            className="block text-xs font-semibold text-[#334155] dark:text-slate-300 mb-1.5"
          >
            Staff Username
          </label>
          <input
            id="staff-login-username"
            type="text"
            autoFocus
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="e.g. ahmad.cashier"
            className="arctic-input w-full px-3.5 py-2.5 text-sm font-mono rounded-xl"
          />
        </div>

        <div>
          <label
            htmlFor="staff-login-password"
            className="block text-xs font-semibold text-[#334155] dark:text-slate-300 mb-1.5"
          >
            Password
          </label>
          <input
            id="staff-login-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter staff password"
            className="arctic-input w-full px-3.5 py-2.5 text-sm rounded-xl"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="arctic-btn-primary w-full py-2.5 px-4 text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-2 disabled:opacity-60"
        >
          <KeyRound className="w-4 h-4" />
          {submitting ? 'Verifying...' : 'Sign In & Start Counter Duty'}
        </button>

        <div className="pt-3 border-t border-[#E2E8F0] dark:border-slate-800 space-y-2.5">
          <div className="flex items-start gap-2 text-[11px] text-[#64748B] dark:text-slate-400">
            <ShieldCheck className="w-3.5 h-3.5 text-[#2563EB] dark:text-blue-400 shrink-0 mt-0.5" />
            <span>
              Public staff signup is disabled. Only the shop owner can register this business,
              create staff accounts, and reset passwords.
            </span>
          </div>

          {onBackToOwner && (
            <button
              type="button"
              onClick={onBackToOwner}
              className="arctic-btn-secondary w-full py-2 px-3 text-xs font-semibold rounded-xl inline-flex items-center justify-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              {ownerLabel}
            </button>
          )}
        </div>
      </form>
    </div>
  );

  if (!fullScreen) {
    return card;
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#0B1120] flex items-center justify-center p-4">
      {card}
    </div>
  );
}
