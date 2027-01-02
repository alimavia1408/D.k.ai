import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldCheck,
  UserPlus,
  WifiOff,
  X,
} from 'lucide-react';
import {
  isValidLoginUsername,
  isValidPasswordLength,
  normalizeLoginUsername,
} from '../utils/localAuth';
import { LanguageSwitcher } from './LanguageSwitcher';
import { ThemeToggle } from './ThemeToggle';

export interface AuthSignInPayload {
  username: string;
  password: string;
}

export interface AuthRegisterOwnerPayload {
  name: string;
  username: string;
  email?: string;
  password: string;
}

interface AuthModalProps {
  open: boolean;
  initialMode?: 'login' | 'register';
  isOnline: boolean;
  hasLocalOwner?: boolean;
  localOwnerUsername?: string;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onClearError: () => void;
  onSignIn: (payload: AuthSignInPayload) => Promise<void>;
  onRegisterOwner: (payload: AuthRegisterOwnerPayload) => Promise<void>;
}

export function AuthModal({
  open,
  initialMode = 'login',
  isOnline,
  hasLocalOwner = false,
  localOwnerUsername,
  busy,
  error,
  onClose,
  onClearError,
  onSignIn,
  onRegisterOwner,
}: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>(
    hasLocalOwner ? initialMode : 'register'
  );
  const [loginUsername, setLoginUsername] = useState(localOwnerUsername || '');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  const [regName, setRegName] = useState('');
  const [regUsername, setRegUsername] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirm, setRegConfirm] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);

  const [localError, setLocalError] = useState<string | null>(null);

  if (!open) return null;

  const displayError = localError || error;

  const switchMode = (next: 'login' | 'register') => {
    setMode(next);
    setLocalError(null);
    onClearError();
  };

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    onClearError();
    const rawId = loginUsername.trim();
    if (!rawId) {
      setLocalError('Please enter your username.');
      return;
    }
    if (!loginPassword) {
      setLocalError('Please enter your password.');
      return;
    }
    try {
      await onSignIn({ username: rawId, password: loginPassword });
      setLoginPassword('');
    } catch {
      // Error surfaced via parent error prop
    }
  };

  const handleRegisterSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    onClearError();
    const cleanName = regName.trim();
    const cleanUser = normalizeLoginUsername(regUsername);
    const cleanEmail = regEmail.trim().toLowerCase();

    if (cleanName.length < 2) {
      setLocalError('Enter your full name or shop owner name (at least 2 characters).');
      return;
    }
    if (!isValidLoginUsername(cleanUser)) {
      setLocalError(
        'Username must be 3–40 characters using letters, numbers, dots, underscores, or hyphens.'
      );
      return;
    }
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      setLocalError('Enter a valid optional email address, or leave it blank.');
      return;
    }
    if (!isValidPasswordLength(regPassword)) {
      setLocalError('Password must be between 6 and 128 characters.');
      return;
    }
    if (regPassword !== regConfirm) {
      setLocalError('Passwords do not match.');
      return;
    }
    try {
      await onRegisterOwner({
        name: cleanName,
        username: cleanUser,
        email: cleanEmail || undefined,
        password: regPassword,
      });
      setRegPassword('');
      setRegConfirm('');
    } catch {
      // Error surfaced via parent error prop
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-slate-950/75 backdrop-blur-[3px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="dukaan-auth-title"
    >
      <div className="w-full max-w-md arctic-card rounded-2xl overflow-hidden shadow-2xl bg-[#FFFFFF] dark:bg-[#111827]">
        <div className="px-6 py-5 border-b border-[#E2E8F0] dark:border-slate-800 bg-[#F8FAFC] dark:bg-[#0F172A] flex items-start justify-between gap-3">
          <div>
            <p className="font-display text-lg font-bold tracking-[-0.02em] text-[#0F172A] dark:text-white">
              Dukaan<span className="text-[#2563EB] dark:text-blue-400">AI</span>
            </p>
            <h2
              id="dukaan-auth-title"
              className="font-display text-xl font-bold text-[#0F172A] dark:text-white mt-0.5"
            >
              {mode === 'login' ? 'Sign in to your shop' : 'Create owner account'}
            </h2>
            <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
              {mode === 'login'
                ? 'Owner, Manager, and Employee sign-in using username & password.'
                : 'Register your shop owner account. Add managers and employees anytime.'}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <ThemeToggle variant="compact" />
            <LanguageSwitcher variant="compact" />
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              aria-label="Close sign-in dialog"
              className="p-1.5 text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white hover:bg-[#E2E8F0]/60 dark:hover:bg-slate-800 rounded-lg transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Mode Tabs */}
        <div className="px-6 pt-4">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#F1F5F9] dark:bg-slate-800/80 border border-[#E2E8F0] dark:border-slate-700">
            <button
              type="button"
              onClick={() => switchMode('login')}
              disabled={busy}
              className={`py-2 text-xs font-semibold rounded-lg transition-colors ${
                mode === 'login'
                  ? 'bg-[#FFFFFF] dark:bg-[#0F172A] text-[#0F172A] dark:text-white shadow-sm'
                  : 'text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => switchMode('register')}
              disabled={busy}
              className={`py-2 text-xs font-semibold rounded-lg transition-colors ${
                mode === 'register'
                  ? 'bg-[#FFFFFF] dark:bg-[#0F172A] text-[#0F172A] dark:text-white shadow-sm'
                  : 'text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white'
              }`}
            >
              Create Owner Account
            </button>
          </div>
        </div>

        <div className="p-6 pt-4 space-y-4">
          {!isOnline && (
            <div className="rounded-xl bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/35 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-100 flex items-start gap-2">
              <WifiOff className="w-4 h-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400" />
              <span>
                Offline mode detected. Previously registered accounts on this device can sign in
                using their locally stored password hash.
              </span>
            </div>
          )}

          {displayError && (
            <div
              role="alert"
              className="rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-200 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{displayError}</span>
            </div>
          )}

          {mode === 'login' ? (
            <form onSubmit={handleLoginSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="auth-login-username"
                  className="block text-xs font-semibold text-[#334155] dark:text-slate-300 mb-1.5"
                >
                  Username (or Email)
                </label>
                <input
                  id="auth-login-username"
                  type="text"
                  autoFocus
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={loginUsername}
                  onChange={(e) => setLoginUsername(e.target.value)}
                  placeholder="e.g. ali.owner or ahmad.staff"
                  className="arctic-input w-full px-3.5 py-2.5 text-sm font-mono rounded-xl"
                />
              </div>

              <div>
                <label
                  htmlFor="auth-login-password"
                  className="block text-xs font-semibold text-[#334155] dark:text-slate-300 mb-1.5"
                >
                  Password
                </label>
                <div className="relative">
                  <input
                    id="auth-login-password"
                    type={showLoginPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="arctic-input w-full px-3.5 py-2.5 pr-10 text-sm rounded-xl"
                  />
                  <button
                    type="button"
                    onClick={() => setShowLoginPassword((prev) => !prev)}
                    aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#64748B] hover:text-[#0F172A] dark:text-slate-400 dark:hover:text-white"
                  >
                    {showLoginPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="arctic-btn-primary w-full py-2.5 px-4 text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <KeyRound className="w-4 h-4" />
                {busy ? 'Signing in...' : 'Sign In'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleRegisterSubmit} className="space-y-3.5">
              <div>
                <label
                  htmlFor="auth-reg-name"
                  className="block text-xs font-semibold text-[#334155] dark:text-slate-300 mb-1"
                >
                  Owner Full Name
                </label>
                <input
                  id="auth-reg-name"
                  type="text"
                  autoFocus
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                  placeholder="e.g. Muhammad Ali"
                  className="arctic-input w-full px-3.5 py-2 text-sm rounded-xl"
                />
              </div>

              <div>
                <label
                  htmlFor="auth-reg-username"
                  className="block text-xs font-semibold text-[#334155] dark:text-slate-300 mb-1"
                >
                  Owner Username
                </label>
                <input
                  id="auth-reg-username"
                  type="text"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={regUsername}
                  onChange={(e) => setRegUsername(e.target.value)}
                  placeholder="e.g. ali.owner"
                  className="arctic-input w-full px-3.5 py-2 text-sm font-mono rounded-xl"
                />
              </div>

              <div>
                <label
                  htmlFor="auth-reg-email"
                  className="block text-xs font-semibold text-[#334155] dark:text-slate-300 mb-1"
                >
                  Email <span className="font-normal text-[#94A3B8]">(optional)</span>
                </label>
                <input
                  id="auth-reg-email"
                  type="email"
                  autoComplete="email"
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                  placeholder="owner@myshop.com"
                  className="arctic-input w-full px-3.5 py-2 text-sm rounded-xl"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="auth-reg-password"
                    className="block text-xs font-semibold text-[#334155] dark:text-slate-300 mb-1"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="auth-reg-password"
                      type={showRegPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      placeholder="Min 6 chars"
                      className="arctic-input w-full px-3.5 py-2 pr-9 text-sm rounded-xl"
                    />
                    <button
                      type="button"
                      onClick={() => setShowRegPassword((prev) => !prev)}
                      aria-label={showRegPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#64748B] hover:text-[#0F172A] dark:text-slate-400 dark:hover:text-white"
                    >
                      {showRegPassword ? (
                        <EyeOff className="w-3.5 h-3.5" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="auth-reg-confirm"
                    className="block text-xs font-semibold text-[#334155] dark:text-slate-300 mb-1"
                  >
                    Confirm Password
                  </label>
                  <input
                    id="auth-reg-confirm"
                    type={showRegPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={regConfirm}
                    onChange={(e) => setRegConfirm(e.target.value)}
                    placeholder="Repeat password"
                    className="arctic-input w-full px-3.5 py-2 text-sm rounded-xl"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="arctic-btn-primary w-full py-2.5 px-4 text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-2 disabled:opacity-60 mt-1"
              >
                <UserPlus className="w-4 h-4" />
                {busy ? 'Creating account...' : 'Create Shop Owner Account'}
              </button>
            </form>
          )}

          <div className="pt-3 border-t border-[#E2E8F0] dark:border-slate-800 flex items-start gap-2 text-[11px] text-[#64748B] dark:text-slate-400">
            <ShieldCheck className="w-3.5 h-3.5 text-[#2563EB] dark:text-blue-400 shrink-0 mt-0.5" />
            <span>
              100% offline local security: passwords are protected with Argon2id hashing and
              business records are encrypted at rest with AES-256-GCM. Nothing leaves this computer.
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-[#64748B] dark:text-slate-400">
            <Lock className="w-3 h-3 text-[#64748B] dark:text-slate-400" />
            <span>Roles supported: Owner · Manager · Employee</span>
          </div>
        </div>
      </div>
    </div>
  );
}
