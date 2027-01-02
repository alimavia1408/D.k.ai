import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  BadgeCheck,
  Building2,
  Clock,
  Phone,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { LIMITS, type ActiveStaffSession } from '../types';
import { isValidOptionalPhone, resolveEmployeeCode, STAFF_ROLE_LABELS } from '../utils/staff';

interface EmployeeProfileSetupModalProps {
  session: ActiveStaffSession;
  shopName: string;
  onComplete: (payload: { name: string; contactPhone: string }) => Promise<void>;
  onSignOut: () => void;
}

export function EmployeeProfileSetupModal({
  session,
  shopName,
  onComplete,
  onSignOut,
}: EmployeeProfileSetupModalProps) {
  const [name, setName] = useState(session.name || '');
  const [contactPhone, setContactPhone] = useState(session.contactPhone || '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const employeeCode = resolveEmployeeCode(session.employeeCode, session.role, session.staffId);
  const assignedBranch = session.assignedBranch || shopName || 'Main Branch';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim().slice(0, LIMITS.staffNameMax);
    const cleanPhone = contactPhone.trim().slice(0, LIMITS.phoneMax);
    if (!cleanName) {
      setError('Please enter your full name to continue.');
      return;
    }
    if (!isValidOptionalPhone(cleanPhone)) {
      setError('Please enter a valid contact number (e.g. 0300-1234567) or leave it blank.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onComplete({ name: cleanName, contactPhone: cleanPhone });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your profile right now.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[3px] flex items-center justify-center p-4">
      <div className="w-full max-w-lg arctic-card rounded-2xl overflow-hidden shadow-2xl bg-white dark:bg-[#111827]">
        <div className="px-6 py-5 border-b border-[#E2E8F0] dark:border-slate-700/80 bg-[#F8FAFC] dark:bg-[#0F172A] flex items-start justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#2563EB] dark:text-blue-400">
              <BadgeCheck className="w-3.5 h-3.5" />
              First-Time Employee Setup
            </div>
            <h1 className="font-display text-xl font-bold text-[#0F172A] dark:text-slate-100 mt-1">
              Complete Your Profile
            </h1>
            <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
              Confirm your details once to start billing inside <strong>{shopName || 'this shop'}</strong>.
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-[#EFF6FF] dark:bg-blue-500/15 border border-[#DBEAFE] dark:border-blue-500/30 flex items-center justify-center text-[#2563EB] dark:text-blue-400 shrink-0">
            <UserCheck className="w-5 h-5" />
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Owner-Assigned Read-Only Identity Details */}
          <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-slate-700/80 p-3.5 grid grid-cols-2 gap-3 text-xs">
            <div>
              <p className="text-[10.5px] font-semibold uppercase tracking-wide text-[#64748B] dark:text-slate-400">
                Employee ID
              </p>
              <p className="font-mono font-bold text-[#2563EB] dark:text-blue-400 mt-0.5">{employeeCode}</p>
            </div>
            <div>
              <p className="text-[10.5px] font-semibold uppercase tracking-wide text-[#64748B] dark:text-slate-400">
                Username
              </p>
              <p className="font-mono font-semibold text-[#0F172A] dark:text-slate-100 mt-0.5">@{session.username}</p>
            </div>
            <div>
              <p className="text-[10.5px] font-semibold uppercase tracking-wide text-[#64748B] dark:text-slate-400">
                Assigned Role
              </p>
              <p className="font-semibold text-[#0F172A] dark:text-slate-100 mt-0.5">
                {STAFF_ROLE_LABELS[session.role]}
              </p>
            </div>
            <div>
              <p className="text-[10.5px] font-semibold uppercase tracking-wide text-[#64748B] dark:text-slate-400 flex items-center gap-1">
                <Building2 className="w-3 h-3" />
                Assigned Shop / Branch
              </p>
              <p className="font-semibold text-[#0F172A] dark:text-slate-100 mt-0.5 truncate">{assignedBranch}</p>
            </div>
            {session.shiftTiming && (
              <div className="col-span-2 pt-2 border-t border-[#E2E8F0] dark:border-slate-700/80">
                <p className="text-[10.5px] font-semibold uppercase tracking-wide text-[#64748B] dark:text-slate-400 flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  Assigned Shift Timing
                </p>
                <p className="font-mono font-semibold text-[#0F172A] dark:text-slate-100 mt-0.5">{session.shiftTiming}</p>
              </div>
            )}
          </div>

          {/* Editable Permitted Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label
                htmlFor="emp-setup-name"
                className="block text-xs font-semibold text-[#334155] dark:text-slate-200 mb-1.5"
              >
                Full Name <span className="text-rose-500">*</span>
              </label>
              <input
                id="emp-setup-name"
                type="text"
                required
                autoFocus
                maxLength={LIMITS.staffNameMax}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Enter your full name"
                className="arctic-input w-full px-3.5 py-2.5 text-sm rounded-xl"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="emp-setup-phone"
                className="block text-xs font-semibold text-[#334155] dark:text-slate-200 mb-1.5"
              >
                Contact Number <span className="text-[#94A3B8] font-normal">(optional)</span>
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="emp-setup-phone"
                  type="tel"
                  maxLength={LIMITS.phoneMax}
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder="e.g. 0300-1234567"
                  className="arctic-input w-full pl-10 pr-3.5 py-2.5 text-sm font-mono rounded-xl"
                />
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-[#EFF6FF] dark:bg-blue-500/15 border border-[#BFDBFE] dark:border-blue-500/35 px-3.5 py-2.5 text-[11px] text-[#1E3A8A] dark:text-blue-200 flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-[#2563EB] dark:text-blue-400" />
            <span>
              Your role, branch, shift timing, and employee ID are managed by your shop owner. Every
              bill you complete will automatically be saved under <strong>{employeeCode}</strong>.
            </span>
          </div>

          <div className="flex items-center justify-between gap-3 pt-1">
            <button
              type="button"
              disabled={submitting}
              onClick={onSignOut}
              className="px-3.5 py-2.5 text-xs font-semibold rounded-xl border border-[#E2E8F0] dark:border-slate-700/80 text-[#475569] dark:text-slate-300 hover:bg-[#F8FAFC] dark:hover:bg-slate-800 transition-colors"
            >
              Sign Out
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="arctic-btn-primary px-5 py-2.5 text-xs font-semibold rounded-xl disabled:opacity-60"
            >
              {submitting ? 'Saving Profile...' : 'Save & Enter Counter Billing'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
