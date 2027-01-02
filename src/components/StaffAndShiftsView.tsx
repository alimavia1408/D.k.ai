import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  BadgeCheck,
  Banknote,
  Building2,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  History,
  KeyRound,
  Pencil,
  Phone,
  Play,
  ReceiptText,
  Shield,
  Square,
  TrendingUp,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  exportRowsToCsv,
  formatPkr,
  LIMITS,
  PAYMENT_METHOD_LABELS,
  type ActiveActor,
  type AuditLogRecord,
  type PaymentMethod,
  type PosSaleRecord,
  type RefundRecord,
  type ShiftRecord,
  type StaffAccountRecord,
  type StaffPermissions,
  type StaffRole,
} from '../types';
import {
  AUDIT_ACTION_LABELS,
  computeEmployeeSalesSummaries,
  computeShiftMetrics,
  defaultPermissionsForRole,
  formatShiftDuration,
  generateNextEmployeeCode,
  isValidOptionalPhone,
  isValidUsername,
  normalizeUsername,
  PERMISSION_META,
  resolveEmployeeCode,
  STAFF_ROLE_LABELS,
} from '../utils/staff';

export interface CreateStaffInput {
  name: string;
  username: string;
  password: string;
  role: StaffRole;
  contactPhone?: string;
  assignedBranch?: string;
  shiftTiming?: string;
  permissions: StaffPermissions;
}

export interface UpdateStaffProfileInput {
  name: string;
  contactPhone?: string;
  assignedBranch?: string;
  shiftTiming?: string;
  role: StaffRole;
  permissions: StaffPermissions;
}

interface StaffAndShiftsViewProps {
  ownerId: string;
  ownerName: string;
  shopName?: string;
  actor: ActiveActor;
  staff: StaffAccountRecord[];
  shifts: ShiftRecord[];
  posSales: PosSaleRecord[];
  refunds: RefundRecord[];
  auditLogs: AuditLogRecord[];
  activeShift: ShiftRecord | null;
  onStartShift: (openingCashPkr: number) => Promise<void>;
  onEndShift: (shiftId: string, notes?: string) => Promise<void>;
  onCreateStaff: (input: CreateStaffInput) => Promise<void>;
  onToggleStaffActive: (staffId: string, nextActive: boolean) => Promise<void>;
  onUpdateStaffProfile: (staffId: string, input: UpdateStaffProfileInput) => Promise<void>;
  onUpdateOwnProfile: (payload: { name: string; contactPhone: string }) => Promise<void>;
  onResetStaffPassword: (staffId: string, newPassword: string) => Promise<void>;
  onSwitchToStaffLogin?: () => void;
}

function formatDateTimeShort(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-PK', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function paymentLabel(method: string): string {
  return PAYMENT_METHOD_LABELS[method as PaymentMethod] ?? method.replace(/_/g, ' ');
}

export function StaffAndShiftsView({
  ownerId,
  ownerName,
  shopName,
  actor,
  staff,
  shifts,
  posSales,
  refunds,
  auditLogs,
  activeShift,
  onStartShift,
  onEndShift,
  onCreateStaff,
  onToggleStaffActive,
  onUpdateStaffProfile,
  onUpdateOwnProfile,
  onResetStaffPassword,
  onSwitchToStaffLogin,
}: StaffAndShiftsViewProps) {
  const isOwner = actor.kind === 'owner';
  const canSeeAllShifts = isOwner || actor.permissions.viewAllShifts;

  const [tab, setTab] = useState<'dashboard' | 'staff' | 'shifts' | 'sales' | 'audit'>(
    isOwner ? 'staff' : 'dashboard'
  );
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  // Add staff modal state
  const [addOpen, setAddOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newBranch, setNewBranch] = useState(shopName || 'Main Branch');
  const [newShiftTiming, setNewShiftTiming] = useState('');
  const [newRole, setNewRole] = useState<StaffRole>('employee');
  const [newPerms, setNewPerms] = useState<StaffPermissions>(() =>
    defaultPermissionsForRole('employee')
  );
  const [busy, setBusy] = useState(false);

  // Owner edit employee profile & permissions modal
  const [editingStaff, setEditingStaff] = useState<StaffAccountRecord | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editBranch, setEditBranch] = useState('');
  const [editShiftTiming, setEditShiftTiming] = useState('');
  const [editRole, setEditRole] = useState<StaffRole>('cashier');
  const [editPerms, setEditPerms] = useState<StaffPermissions>(() =>
    defaultPermissionsForRole('cashier')
  );

  // Employee self-profile modal (permitted fields only)
  const [ownProfileOpen, setOwnProfileOpen] = useState(false);
  const [ownName, setOwnName] = useState(actor.name);
  const [ownPhone, setOwnPhone] = useState(actor.contactPhone || '');

  // Password reset modal
  const [resetTarget, setResetTarget] = useState<StaffAccountRecord | null>(null);
  const [resetPasswordVal, setResetPasswordVal] = useState('');

  // Shift start / end inputs
  const [openingCashInput, setOpeningCashInput] = useState('0');
  const [closingNote, setClosingNote] = useState('');
  const [shiftFilterStaff, setShiftFilterStaff] = useState<string>('all');
  const [shiftFilterStatus, setShiftFilterStatus] = useState<'all' | 'active' | 'closed'>('all');

  // Reset tab, filters, and open modals when switching between Owner and Staff accounts
  useEffect(() => {
    setTab(isOwner ? 'staff' : 'dashboard');
    setShiftFilterStaff('all');
    setAddOpen(false);
    setEditingStaff(null);
    setOwnProfileOpen(false);
    setResetTarget(null);
    setModalError(null);
    setFeedback(null);
  }, [actor.id, isOwner]);

  const nextEmployeeCode = useMemo(
    () => generateNextEmployeeCode(staff.map((s) => s.employeeCode)),
    [staff]
  );

  const actorEmployeeCode = resolveEmployeeCode(actor.employeeCode, actor.role, actor.id);

  const employeeSummaries = useMemo(
    () =>
      computeEmployeeSalesSummaries(
        staff,
        posSales,
        shifts,
        { id: ownerId, name: ownerName, branch: shopName || 'Main Branch' },
        refunds
      ),
    [staff, posSales, shifts, ownerId, ownerName, shopName, refunds]
  );

  // Current employee's own dashboard summary (strictly scoped to actor.id for staff!)
  const mySummary = useMemo(() => {
    const match = employeeSummaries.find((e) => e.staffId === actor.id);
    if (match) return match;
    return {
      staffId: actor.id,
      employeeCode: actorEmployeeCode,
      staffName: actor.name,
      staffUsername: actor.username,
      contactPhone: actor.contactPhone,
      assignedBranch: actor.assignedBranch || shopName || 'Main Branch',
      shiftTiming: actor.shiftTiming,
      profileCompleted: true,
      role: actor.role,
      active: true,
      billsCount: 0,
      salesTotalPkr: 0,
      cashCollectedPkr: 0,
      refundsTotalPkr: 0,
      paymentBreakdown: {},
      shiftsCount: 0,
      hasActiveShift: Boolean(activeShift),
    };
  }, [employeeSummaries, actor, actorEmployeeCode, shopName, activeShift]);

  const myPreviousShifts = useMemo(
    () =>
      shifts
        .filter((s) => s.staffId === actor.id)
        .sort((a, b) => b.loginTime.localeCompare(a.loginTime)),
    [shifts, actor.id]
  );

  const visibleShifts = useMemo(() => {
    const base = canSeeAllShifts ? shifts : shifts.filter((s) => s.staffId === actor.id);
    return base
      .filter((s) => {
        if (shiftFilterStaff !== 'all' && s.staffId !== shiftFilterStaff) return false;
        if (shiftFilterStatus !== 'all' && s.status !== shiftFilterStatus) return false;
        return true;
      })
      .sort((a, b) => b.loginTime.localeCompare(a.loginTime));
  }, [canSeeAllShifts, shifts, actor.id, shiftFilterStaff, shiftFilterStatus]);

  const activeShiftLive = useMemo(() => {
    if (!activeShift) return null;
    return computeShiftMetrics(activeShift, posSales, refunds);
  }, [activeShift, posSales, refunds]);

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanName = newName.trim().slice(0, LIMITS.staffNameMax);
    const cleanUser = normalizeUsername(newUsername);
    const cleanPhone = newPhone.trim().slice(0, LIMITS.phoneMax);
    if (!cleanName) {
      setModalError('Enter the employee’s full name.');
      return;
    }
    if (!isValidUsername(cleanUser)) {
      setModalError(
        'Username must be 3–40 characters using lowercase letters, numbers, dots, or underscores.'
      );
      return;
    }
    if (staff.some((s) => s.username.toLowerCase() === cleanUser)) {
      setModalError(`Username "${cleanUser}" is already taken.`);
      return;
    }
    if (!isValidOptionalPhone(cleanPhone)) {
      setModalError('Enter a valid contact number (e.g. 0300-1234567) or leave it blank.');
      return;
    }
    if (newPassword.length < 6 || newPassword.length > 128) {
      setModalError('Temporary password must be between 6 and 128 characters.');
      return;
    }
    const createdCode = nextEmployeeCode;
    setBusy(true);
    setModalError(null);
    setFeedback(null);
    try {
      await onCreateStaff({
        name: cleanName,
        username: cleanUser,
        password: newPassword,
        role: newRole,
        contactPhone: cleanPhone || undefined,
        assignedBranch: newBranch.trim() || shopName || 'Main Branch',
        shiftTiming: newShiftTiming.trim() || undefined,
        permissions: newPerms,
      });
      setAddOpen(false);
      setNewName('');
      setNewUsername('');
      setNewPassword('');
      setNewPhone('');
      setNewBranch(shopName || 'Main Branch');
      setNewShiftTiming('');
      setNewRole('employee');
      setNewPerms(defaultPermissionsForRole('employee'));
      setFeedback({
        type: 'success',
        text: `Employee "${cleanName}" (@${cleanUser}) created with ID ${createdCode}. They will complete their profile on first login.`,
      });
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Could not create employee account.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveStaffEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingStaff) return;
    const cleanName = editName.trim().slice(0, LIMITS.staffNameMax);
    const cleanPhone = editPhone.trim().slice(0, LIMITS.phoneMax);
    if (!cleanName) {
      setModalError('Employee name cannot be empty.');
      return;
    }
    if (!isValidOptionalPhone(cleanPhone)) {
      setModalError('Enter a valid contact number (e.g. 0300-1234567) or leave it blank.');
      return;
    }
    setBusy(true);
    setModalError(null);
    setFeedback(null);
    try {
      await onUpdateStaffProfile(editingStaff.id, {
        name: cleanName,
        contactPhone: cleanPhone || undefined,
        assignedBranch: editBranch.trim() || editingStaff.assignedBranch || shopName || 'Main Branch',
        shiftTiming: editShiftTiming.trim() || undefined,
        role: editRole,
        permissions: editPerms,
      });
      setFeedback({
        type: 'success',
        text: `Updated profile, shift, and permissions for ${cleanName}.`,
      });
      setEditingStaff(null);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Could not update employee profile.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveOwnProfile = async (e: FormEvent) => {
    e.preventDefault();
    const cleanName = ownName.trim().slice(0, LIMITS.staffNameMax);
    const cleanPhone = ownPhone.trim().slice(0, LIMITS.phoneMax);
    if (!cleanName) {
      setModalError('Enter your full name.');
      return;
    }
    if (!isValidOptionalPhone(cleanPhone)) {
      setModalError('Enter a valid contact number (e.g. 0300-1234567) or leave it blank.');
      return;
    }
    setBusy(true);
    setModalError(null);
    setFeedback(null);
    try {
      await onUpdateOwnProfile({
        name: cleanName,
        contactPhone: cleanPhone,
      });
      setOwnProfileOpen(false);
      setFeedback({ type: 'success', text: 'Your employee profile has been updated.' });
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Could not update your profile.');
    } finally {
      setBusy(false);
    }
  };

  const handleResetPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    if (resetPasswordVal.length < 6 || resetPasswordVal.length > 128) {
      setModalError('New password must be between 6 and 128 characters.');
      return;
    }
    setBusy(true);
    setModalError(null);
    setFeedback(null);
    try {
      await onResetStaffPassword(resetTarget.id, resetPasswordVal);
      setFeedback({
        type: 'success',
        text: `Password reset for @${resetTarget.username}. Share the new password securely.`,
      });
      setResetTarget(null);
      setResetPasswordVal('');
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Could not reset password.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleActive = async (member: StaffAccountRecord) => {
    const nextActive = !member.active;
    setBusy(true);
    setFeedback(null);
    try {
      await onToggleStaffActive(member.id, nextActive);
      setFeedback({
        type: 'success',
        text: `${member.name} (@${member.username}) has been ${nextActive ? 'activated' : 'deactivated'}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not update employee status.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleStartShiftClick = async () => {
    const raw = Number(openingCashInput);
    if (!Number.isFinite(raw) || raw < 0 || raw > LIMITS.maxAmountPkr) {
      setFeedback({
        type: 'error',
        text: 'Enter a valid opening cash amount between 0 and Rs. 100,000,000.',
      });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      await onStartShift(raw);
      setOpeningCashInput('0');
      setFeedback({ type: 'success', text: 'Shift started. Your sales will now be tracked.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not start shift.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleEndShiftClick = async () => {
    if (!activeShift) return;
    setBusy(true);
    setFeedback(null);
    try {
      await onEndShift(activeShift.id, closingNote.trim());
      setClosingNote('');
      setFeedback({ type: 'success', text: 'Shift closed and summary locked.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not end shift.',
      });
    } finally {
      setBusy(false);
    }
  };

  const exportShiftsCsv = () => {
    const headers = [
      'Employee ID',
      'Staff Name',
      'Username',
      'Role',
      'Status',
      'Login Time',
      'Logout Time',
      'Duration',
      'Opening Cash (PKR)',
      'Bills',
      'Sales Total (PKR)',
      'Cash Collected (PKR)',
      'Refunds (PKR)',
    ];
    const rows = visibleShifts.map((s) => {
      const m = s.status === 'active' ? computeShiftMetrics(s, posSales, refunds) : s;
      return [
        resolveEmployeeCode(s.employeeCode, s.staffRole, s.staffId),
        s.staffName,
        s.staffUsername,
        STAFF_ROLE_LABELS[s.staffRole],
        s.status,
        s.loginTime,
        s.logoutTime || '',
        formatShiftDuration(s.loginTime, s.logoutTime),
        String(s.openingCashPkr ?? 0),
        String(m.billsCount),
        String(m.salesTotalPkr),
        String(m.cashCollectedPkr),
        String(m.refundsTotalPkr),
      ];
    });
    exportRowsToCsv(`dukaanai-shifts-${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
  };

  const paymentEntries = Object.entries(mySummary.paymentBreakdown).sort((a, b) => b[1] - a[1]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-[-0.02em] text-[#0F172A] dark:text-slate-100">
            {isOwner ? 'Staff & Shift Management' : 'My Employee Dashboard'}
          </h1>
          <p className="text-sm text-[#64748B] dark:text-slate-400 mt-0.5">
            {isOwner
              ? 'Manage employee profiles, auto-assigned IDs, roles, shifts, sales performance, and audit history.'
              : 'View your personal sales, payment breakdown, duty shift status, and profile details.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isOwner && (
            <button
              type="button"
              onClick={() => {
                setOwnName(actor.name);
                setOwnPhone(actor.contactPhone || '');
                setModalError(null);
                setOwnProfileOpen(true);
              }}
              className="arctic-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl"
            >
              <Pencil className="w-3.5 h-3.5" />
              Edit My Profile
            </button>
          )}
          {isOwner && onSwitchToStaffLogin && (
            <button
              type="button"
              onClick={onSwitchToStaffLogin}
              className="arctic-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl"
            >
              <UserCheck className="w-3.5 h-3.5" />
              Staff Login Screen
            </button>
          )}
          {isOwner && (
            <button
              type="button"
              onClick={() => {
                setNewBranch(shopName || 'Main Branch');
                setModalError(null);
                setAddOpen(true);
                setFeedback(null);
              }}
              className="arctic-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl"
            >
              <UserPlus className="w-4 h-4" />
              Add Employee
            </button>
          )}
        </div>
      </div>

      {/* Feedback */}
      {feedback && (
        <div
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs border ${
            feedback.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/35 text-emerald-800 dark:text-emerald-300'
              : 'bg-rose-50 dark:bg-rose-500/15 border-rose-200 dark:border-rose-500/35 text-rose-700 dark:text-rose-300'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span className="flex-1">{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-[11px] font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Active Shift Control Card */}
      <div className="arctic-card rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                activeShift ? 'bg-emerald-500' : 'bg-slate-300'
              }`}
            />
            <span className="text-xs font-bold uppercase tracking-wide text-[#475569] dark:text-slate-300">
              {activeShift ? 'Shift Active' : 'No Active Shift'}
            </span>
            <span className="font-mono text-[11px] font-semibold text-[#2563EB] dark:text-blue-400 bg-[#EFF6FF] dark:bg-blue-500/15 border border-[#BFDBFE] dark:border-blue-500/35 px-1.5 py-0.5 rounded">
              {actorEmployeeCode}
            </span>
            <span className="text-xs text-[#64748B] dark:text-slate-400">
              {actor.name} (@{actor.username})
            </span>
            {actor.shiftTiming && (
              <span className="text-[11px] text-[#475569] dark:text-slate-300 inline-flex items-center gap-1">
                <Clock className="w-3 h-3 text-[#64748B] dark:text-slate-400" />
                {actor.shiftTiming}
              </span>
            )}
          </div>
          {activeShift && activeShiftLive ? (
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 pt-1 text-xs text-[#475569] dark:text-slate-300">
              <span>
                Started:{' '}
                <strong className="font-mono text-[#0F172A] dark:text-slate-100">
                  {formatDateTimeShort(activeShift.loginTime)}
                </strong>
              </span>
              <span>
                Duration:{' '}
                <strong className="font-mono text-[#0F172A] dark:text-slate-100">
                  {formatShiftDuration(activeShift.loginTime)}
                </strong>
              </span>
              <span>
                Bills:{' '}
                <strong className="font-mono text-[#0F172A] dark:text-slate-100 tabular-nums">
                  {activeShiftLive.billsCount}
                </strong>
              </span>
              <span>
                Sales:{' '}
                <strong className="font-mono text-[#2563EB] dark:text-blue-400 tabular-nums">
                  {formatPkr(activeShiftLive.salesTotalPkr)}
                </strong>
              </span>
              <span>
                Cash Collected:{' '}
                <strong className="font-mono text-emerald-700 dark:text-emerald-300 tabular-nums">
                  {formatPkr(activeShiftLive.cashCollectedPkr)}
                </strong>
              </span>
            </div>
          ) : (
            <p className="text-xs text-[#64748B] dark:text-slate-400">
              Start your shift to track bills completed, sales totals, and drawer cash collected during duty.
            </p>
          )}
        </div>

        {activeShift ? (
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={closingNote}
              onChange={(e) => setClosingNote(e.target.value)}
              placeholder="Optional closing note..."
              className="arctic-input px-3 py-2 text-xs rounded-xl w-48"
            />
            <button
              type="button"
              disabled={busy}
              onClick={handleEndShiftClick}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/15 hover:bg-rose-100 dark:hover:bg-rose-500/25 border border-rose-200 dark:border-rose-500/35 rounded-xl transition-colors disabled:opacity-60"
            >
              <Square className="w-3.5 h-3.5" />
              End Shift
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5">
              <label htmlFor="opening-cash" className="text-xs text-[#64748B] dark:text-slate-400 whitespace-nowrap">
                Opening cash:
              </label>
              <input
                id="opening-cash"
                type="number"
                min={0}
                value={openingCashInput}
                onChange={(e) => setOpeningCashInput(e.target.value)}
                className="arctic-input w-24 px-2.5 py-1.5 text-xs font-mono rounded-xl"
              />
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={handleStartShiftClick}
              className="arctic-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl disabled:opacity-60"
            >
              <Play className="w-3.5 h-3.5" />
              Start Shift
            </button>
          </div>
        )}
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F1F5F9] dark:bg-slate-800/80 border border-[#E2E8F0] dark:border-slate-700/80 rounded-xl w-fit">
        {!isOwner && (
          <button
            type="button"
            onClick={() => setTab('dashboard')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
              tab === 'dashboard'
                ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-sm'
                : 'text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            My Sales Dashboard
          </button>
        )}
        {isOwner && (
          <button
            type="button"
            onClick={() => setTab('staff')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
              tab === 'staff'
                ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-sm'
                : 'text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Employee Profiles ({staff.length})
          </button>
        )}
        <button
          type="button"
          onClick={() => setTab('shifts')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
            tab === 'shifts'
              ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-sm'
              : 'text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white'
          }`}
        >
          <Clock className="w-3.5 h-3.5" />
          Shift Records ({visibleShifts.length})
        </button>
        {isOwner && (
          <>
            <button
              type="button"
              onClick={() => setTab('sales')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                tab === 'sales'
                  ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-sm'
                  : 'text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5" />
              Sales by Employee
            </button>
            <button
              type="button"
              onClick={() => setTab('audit')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                tab === 'audit'
                  ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-sm'
                  : 'text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              Audit History ({auditLogs.length})
            </button>
          </>
        )}
      </div>

      {/* TAB: EMPLOYEE PERSONAL SALES DASHBOARD (Staff View) */}
      {tab === 'dashboard' && !isOwner && (
        <div className="space-y-4">
          {/* KPI Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="kpi-sales rounded-2xl p-4">
              <div className="flex items-center justify-between text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                <span>My Total Sales</span>
                <TrendingUp className="w-4 h-4 text-emerald-600" />
              </div>
              <p className="font-mono text-2xl font-bold text-emerald-950 dark:text-emerald-100 mt-2 tabular-nums">
                {formatPkr(mySummary.salesTotalPkr)}
              </p>
              <p className="text-[11px] font-medium text-emerald-700/85 mt-1">Assigned automatically to {actorEmployeeCode}</p>
            </div>
            <div className="kpi-profit rounded-2xl p-4">
              <div className="flex items-center justify-between text-xs font-semibold text-blue-900 dark:text-blue-200">
                <span>Bills Created</span>
                <ReceiptText className="w-4 h-4 text-blue-600" />
              </div>
              <p className="font-mono text-2xl font-bold text-blue-950 dark:text-blue-100 mt-2 tabular-nums">
                {mySummary.billsCount}
              </p>
              <p className="text-[11px] font-medium text-blue-700/85 mt-1">{mySummary.shiftsCount} total shift(s)</p>
            </div>
            <div className="kpi-inventory rounded-2xl p-4">
              <div className="flex items-center justify-between text-xs font-semibold text-purple-900 dark:text-purple-200">
                <span>Total Cash Collected</span>
                <Banknote className="w-4 h-4 text-purple-600" />
              </div>
              <p className="font-mono text-2xl font-bold text-purple-950 dark:text-purple-100 mt-2 tabular-nums">
                {formatPkr(mySummary.cashCollectedPkr)}
              </p>
              <p className="text-[11px] font-medium text-purple-700/85 mt-1">Net cash after change returned</p>
            </div>
            <div className="kpi-expenses rounded-2xl p-4">
              <div className="flex items-center justify-between text-xs font-semibold text-rose-900 dark:text-rose-200">
                <span>Refunds Processed</span>
                <AlertCircle className="w-4 h-4 text-rose-600" />
              </div>
              <p className="font-mono text-2xl font-bold text-rose-700 dark:text-rose-300 mt-2 tabular-nums">
                {formatPkr(mySummary.refundsTotalPkr)}
              </p>
              <p className="text-[11px] font-medium text-rose-700/85 mt-1">Linked to your employee ID</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Payment Method Breakdown */}
            <div className="arctic-card rounded-2xl p-5 space-y-3">
              <div className="flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-[#2563EB] dark:text-blue-400" />
                <h2 className="font-display text-sm font-bold text-[#0F172A] dark:text-slate-100">
                  Payment Method Breakdown
                </h2>
              </div>
              {paymentEntries.length === 0 ? (
                <p className="text-xs text-[#64748B] dark:text-slate-400 py-4">
                  No sales recorded under your account yet. Completed bills will appear here automatically.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {paymentEntries.map(([method, amount]) => {
                    const pct =
                      mySummary.salesTotalPkr > 0
                        ? Math.min(100, Math.round((amount / mySummary.salesTotalPkr) * 100))
                        : 0;
                    return (
                      <div key={method} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-[#334155] dark:text-slate-200">{paymentLabel(method)}</span>
                          <span className="font-mono font-semibold text-[#0F172A] dark:text-slate-100 tabular-nums">
                            {formatPkr(amount)}{' '}
                            <span className="text-[10.5px] font-normal text-[#64748B] dark:text-slate-400">({pct}%)</span>
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-[#F1F5F9] dark:bg-slate-800/80 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#2563EB]"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Employee Profile Summary */}
            <div className="arctic-card rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <BadgeCheck className="w-4 h-4 text-[#2563EB] dark:text-blue-400" />
                  <h2 className="font-display text-sm font-bold text-[#0F172A] dark:text-slate-100">My Profile</h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setOwnName(actor.name);
                    setOwnPhone(actor.contactPhone || '');
                    setModalError(null);
                    setOwnProfileOpen(true);
                  }}
                  className="text-xs font-semibold text-[#2563EB] dark:text-blue-400 hover:underline"
                >
                  Edit
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs pt-1">
                <div>
                  <p className="text-[10.5px] uppercase tracking-wide text-[#64748B] dark:text-slate-400">Employee ID</p>
                  <p className="font-mono font-bold text-[#2563EB] dark:text-blue-400 mt-0.5">{actorEmployeeCode}</p>
                </div>
                <div>
                  <p className="text-[10.5px] uppercase tracking-wide text-[#64748B] dark:text-slate-400">Role</p>
                  <p className="font-semibold text-[#0F172A] dark:text-slate-100 mt-0.5">{STAFF_ROLE_LABELS[actor.role]}</p>
                </div>
                <div>
                  <p className="text-[10.5px] uppercase tracking-wide text-[#64748B] dark:text-slate-400">Full Name</p>
                  <p className="font-semibold text-[#0F172A] dark:text-slate-100 mt-0.5">{actor.name}</p>
                </div>
                <div>
                  <p className="text-[10.5px] uppercase tracking-wide text-[#64748B] dark:text-slate-400">Contact</p>
                  <p className="font-mono text-[#0F172A] dark:text-slate-100 mt-0.5">{actor.contactPhone || '—'}</p>
                </div>
                <div>
                  <p className="text-[10.5px] uppercase tracking-wide text-[#64748B] dark:text-slate-400">Assigned Branch</p>
                  <p className="font-semibold text-[#0F172A] dark:text-slate-100 mt-0.5">
                    {actor.assignedBranch || shopName || 'Main Branch'}
                  </p>
                </div>
                <div>
                  <p className="text-[10.5px] uppercase tracking-wide text-[#64748B] dark:text-slate-400">Shift Timing</p>
                  <p className="font-mono text-[#0F172A] dark:text-slate-100 mt-0.5">{actor.shiftTiming || 'Not set'}</p>
                </div>
              </div>
            </div>
          </div>

          {/* Previous Shift History */}
          <div className="arctic-card rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E2E8F0] dark:border-slate-700/80 flex items-center justify-between">
              <h2 className="font-display text-sm font-bold text-[#0F172A] dark:text-slate-100">
                My Shift History ({myPreviousShifts.length})
              </h2>
            </div>
            {myPreviousShifts.length === 0 ? (
              <p className="text-xs text-[#64748B] dark:text-slate-400 px-5 py-8 text-center">
                No previous shifts yet. Start a shift above to begin tracking.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] dark:border-slate-700/80 bg-[#F8FAFC] dark:bg-[#0F172A] text-[11px] font-semibold uppercase tracking-wide text-[#475569] dark:text-slate-300">
                      <th className="py-2.5 px-5">Shift Time</th>
                      <th className="py-2.5 px-4">Duration</th>
                      <th className="py-2.5 px-4">Status</th>
                      <th className="py-2.5 px-4 text-right">Bills</th>
                      <th className="py-2.5 px-4 text-right">Sales</th>
                      <th className="py-2.5 px-5 text-right">Cash Collected</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-800">
                    {myPreviousShifts.map((sh) => {
                      const live = sh.status === 'active' ? computeShiftMetrics(sh, posSales, refunds) : sh;
                      return (
                        <tr key={sh.id} className="hover:bg-[#F8FAFC] dark:hover:bg-slate-800">
                          <td className="py-2.5 px-5 font-mono text-[11px] text-[#475569] dark:text-slate-300">
                            {formatDateTimeShort(sh.loginTime)} → {sh.logoutTime ? formatDateTimeShort(sh.logoutTime) : 'Active'}
                          </td>
                          <td className="py-2.5 px-4 font-mono">{formatShiftDuration(sh.loginTime, sh.logoutTime)}</td>
                          <td className="py-2.5 px-4">
                            <span
                              className={`inline-flex px-2 py-0.5 text-[10.5px] font-semibold rounded-md border ${
                                sh.status === 'active'
                                  ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/35'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700/80'
                              }`}
                            >
                              {sh.status === 'active' ? 'Active' : 'Closed'}
                            </span>
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums">{live.billsCount}</td>
                          <td className="py-2.5 px-4 text-right font-mono font-semibold text-[#0F172A] dark:text-slate-100 tabular-nums">
                            {formatPkr(live.salesTotalPkr)}
                          </td>
                          <td className="py-2.5 px-5 text-right font-mono font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
                            {formatPkr(live.cashCollectedPkr)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: EMPLOYEE PROFILES (Owner Only) */}
      {tab === 'staff' && isOwner && (
        <div className="arctic-card rounded-2xl overflow-hidden">
          {staff.length === 0 ? (
            <div className="py-14 px-6 text-center">
              <Users className="w-8 h-8 text-[#CBD5E1] mx-auto mb-2" />
              <p className="text-sm font-semibold text-[#334155] dark:text-slate-200">No employees added yet</p>
              <p className="text-xs text-[#64748B] dark:text-slate-400 mt-1 max-w-md mx-auto">
                Add employees inside this same shop workspace. Each gets an automatic Employee ID,
                completes their profile on first login, and every sale is assigned to them automatically.
              </p>
              <button
                type="button"
                onClick={() => {
                  setNewBranch(shopName || 'Main Branch');
                  setModalError(null);
                  setAddOpen(true);
                }}
                className="arctic-btn-primary mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl"
              >
                <UserPlus className="w-4 h-4" />
                Add First Employee
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[920px] text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E2E8F0] dark:border-slate-700/80 bg-[#F8FAFC] dark:bg-[#0F172A] text-[11px] font-semibold uppercase tracking-wide text-[#475569] dark:text-slate-300">
                    <th className="py-3 px-5">Employee</th>
                    <th className="py-3 px-4">Role & Branch</th>
                    <th className="py-3 px-4">Shift / Contact</th>
                    <th className="py-3 px-4">Profile / Status</th>
                    <th className="py-3 px-4 text-right">Sales</th>
                    <th className="py-3 px-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-800 text-xs">
                  {staff.map((member) => {
                    const summary = employeeSummaries.find((e) => e.staffId === member.id);
                    const empCode = resolveEmployeeCode(member.employeeCode, member.role, member.id);
                    return (
                      <tr key={member.id} className="hover:bg-[#F8FAFC] dark:hover:bg-slate-800">
                        <td className="py-3 px-5">
                          <div className="flex items-center gap-1.5">
                            <p className="font-semibold text-[#0F172A] dark:text-slate-100">{member.name}</p>
                            <span className="font-mono text-[10px] font-semibold text-[#2563EB] dark:text-blue-400 bg-[#EFF6FF] dark:bg-blue-500/15 border border-[#BFDBFE] dark:border-blue-500/35 px-1.5 py-0.5 rounded">
                              {empCode}
                            </span>
                          </div>
                          <p className="font-mono text-[11px] text-[#64748B] dark:text-slate-400">@{member.username}</p>
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-medium text-[#334155] dark:text-slate-200">
                            {STAFF_ROLE_LABELS[member.role]}
                          </p>
                          <p className="text-[11px] text-[#64748B] dark:text-slate-400 flex items-center gap-1">
                            <Building2 className="w-3 h-3" />
                            {member.assignedBranch || shopName || 'Main Branch'}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-[11px] text-[#475569] dark:text-slate-300">
                          <p className="font-mono">{member.shiftTiming || 'Flexible shift'}</p>
                          {member.contactPhone && (
                            <p className="font-mono text-[#64748B] dark:text-slate-400 flex items-center gap-1 mt-0.5">
                              <Phone className="w-3 h-3" />
                              {member.contactPhone}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex flex-col items-start gap-1">
                            <span
                              className={`inline-flex px-2 py-0.5 text-[10.5px] font-semibold rounded-md border ${
                                member.active
                                  ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/35'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700/80'
                              }`}
                            >
                              {member.active ? 'Active' : 'Deactivated'}
                            </span>
                            <span
                              className={`text-[10.5px] font-medium ${
                                member.profileCompleted ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'
                              }`}
                            >
                              {member.profileCompleted ? 'Profile complete' : 'Pending first login'}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          <p className="font-semibold text-[#0F172A] dark:text-slate-100">
                            {formatPkr(summary?.salesTotalPkr ?? 0)}
                          </p>
                          <p className="text-[10.5px] text-[#64748B] dark:text-slate-400">
                            {summary?.billsCount ?? 0} bill(s)
                          </p>
                        </td>
                        <td className="py-3 px-5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingStaff(member);
                                setEditName(member.name);
                                setEditPhone(member.contactPhone || '');
                                setEditBranch(member.assignedBranch || shopName || 'Main Branch');
                                setEditShiftTiming(member.shiftTiming || '');
                                setEditRole(member.role);
                                setEditPerms({ ...member.permissions });
                                setModalError(null);
                              }}
                              className="arctic-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg"
                            >
                              <Shield className="w-3 h-3" />
                              Edit / Access
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setResetTarget(member);
                                setResetPasswordVal('');
                                setModalError(null);
                              }}
                              className="arctic-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg"
                            >
                              <KeyRound className="w-3 h-3" />
                              Reset
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleToggleActive(member)}
                              className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors disabled:opacity-60 ${
                                member.active
                                  ? 'text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/15 hover:bg-rose-100 dark:hover:bg-rose-500/25 border-rose-200 dark:border-rose-500/35'
                                  : 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 border-emerald-200 dark:border-emerald-500/35'
                              }`}
                            >
                              {member.active ? 'Deactivate' : 'Activate'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB: SHIFT RECORDS */}
      {tab === 'shifts' && (
        <div className="arctic-card rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E2E8F0] dark:border-slate-700/80 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {canSeeAllShifts && (
                <select
                  value={shiftFilterStaff}
                  onChange={(e) => setShiftFilterStaff(e.target.value)}
                  className="arctic-input px-3 py-1.5 text-xs rounded-xl"
                >
                  <option value="all">All Employees</option>
                  <option value={ownerId}>{ownerName} (Owner)</option>
                  {staff.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({resolveEmployeeCode(m.employeeCode, m.role, m.id)})
                    </option>
                  ))}
                </select>
              )}
              <select
                value={shiftFilterStatus}
                onChange={(e) => setShiftFilterStatus(e.target.value as 'all' | 'active' | 'closed')}
                className="arctic-input px-3 py-1.5 text-xs rounded-xl"
              >
                <option value="all">All Statuses</option>
                <option value="active">Active</option>
                <option value="closed">Closed</option>
              </select>
            </div>
            <button
              type="button"
              onClick={exportShiftsCsv}
              className="arctic-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </div>

          {visibleShifts.length === 0 ? (
            <div className="py-12 px-6 text-center text-sm text-[#64748B] dark:text-slate-400">
              No shift records found yet. Click <strong>Start Shift</strong> above to begin tracking duty sales.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E2E8F0] dark:border-slate-700/80 bg-[#F8FAFC] dark:bg-[#0F172A] text-[11px] font-semibold uppercase tracking-wide text-[#475569] dark:text-slate-300">
                    <th className="py-3 px-5">Employee</th>
                    <th className="py-3 px-4">Login / Logout</th>
                    <th className="py-3 px-4">Duration</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Bills</th>
                    <th className="py-3 px-4 text-right">Shift Sales</th>
                    <th className="py-3 px-5 text-right">Cash Collected</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-800 text-xs">
                  {visibleShifts.map((sh) => {
                    const live = sh.status === 'active' ? computeShiftMetrics(sh, posSales, refunds) : sh;
                    return (
                      <tr key={sh.id} className="hover:bg-[#F8FAFC] dark:hover:bg-slate-800">
                        <td className="py-3 px-5">
                          <div className="flex items-center gap-1.5">
                            <p className="font-semibold text-[#0F172A] dark:text-slate-100">{sh.staffName}</p>
                            <span className="font-mono text-[10px] font-semibold text-[#2563EB] dark:text-blue-400 bg-[#EFF6FF] dark:bg-blue-500/15 border border-[#BFDBFE] dark:border-blue-500/35 px-1 py-0.5 rounded">
                              {resolveEmployeeCode(sh.employeeCode, sh.staffRole, sh.staffId)}
                            </span>
                          </div>
                          <p className="font-mono text-[10.5px] text-[#64748B] dark:text-slate-400">
                            @{sh.staffUsername} · {STAFF_ROLE_LABELS[sh.staffRole]}
                          </p>
                        </td>
                        <td className="py-3 px-4 font-mono text-[11px] text-[#475569] dark:text-slate-300">
                          <p>In: {formatDateTimeShort(sh.loginTime)}</p>
                          <p className="text-[#64748B] dark:text-slate-400">
                            Out: {sh.logoutTime ? formatDateTimeShort(sh.logoutTime) : 'Active'}
                          </p>
                        </td>
                        <td className="py-3 px-4 font-mono text-[#334155] dark:text-slate-200">
                          {formatShiftDuration(sh.loginTime, sh.logoutTime)}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex px-2 py-0.5 text-[11px] font-semibold rounded-md border ${
                              sh.status === 'active'
                                ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/35'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700/80'
                            }`}
                          >
                            {sh.status === 'active' ? 'Active' : 'Closed'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          {live.billsCount}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-semibold text-[#0F172A] dark:text-slate-100 tabular-nums">
                          {formatPkr(live.salesTotalPkr)}
                        </td>
                        <td className="py-3 px-5 text-right font-mono font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
                          {formatPkr(live.cashCollectedPkr)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB: SALES BY EMPLOYEE (Owner Only — includes Payment Method Breakdown & Refunds) */}
      {tab === 'sales' && isOwner && (
        <div className="arctic-card rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[880px] text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E2E8F0] dark:border-slate-700/80 bg-[#F8FAFC] dark:bg-[#0F172A] text-[11px] font-semibold uppercase tracking-wide text-[#475569] dark:text-slate-300">
                  <th className="py-3 px-5">Employee</th>
                  <th className="py-3 px-4">Payment Breakdown</th>
                  <th className="py-3 px-4 text-right">Shifts</th>
                  <th className="py-3 px-4 text-right">Bills</th>
                  <th className="py-3 px-4 text-right">Total Sales</th>
                  <th className="py-3 px-4 text-right">Cash</th>
                  <th className="py-3 px-5 text-right">Refunds</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-800 text-xs">
                {employeeSummaries.map((row) => {
                  const methods = Object.entries(row.paymentBreakdown).sort((a, b) => b[1] - a[1]);
                  return (
                    <tr key={row.staffId} className="hover:bg-[#F8FAFC] dark:hover:bg-slate-800">
                      <td className="py-3 px-5">
                        <div className="flex items-center gap-1.5">
                          <p className="font-semibold text-[#0F172A] dark:text-slate-100">{row.staffName}</p>
                          <span className="font-mono text-[10px] font-semibold text-[#2563EB] dark:text-blue-400 bg-[#EFF6FF] dark:bg-blue-500/15 border border-[#BFDBFE] dark:border-blue-500/35 px-1.5 py-0.5 rounded">
                            {row.employeeCode}
                          </span>
                        </div>
                        <p className="font-mono text-[10.5px] text-[#64748B] dark:text-slate-400">
                          @{row.staffUsername} · {STAFF_ROLE_LABELS[row.role]}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        {methods.length === 0 ? (
                          <span className="text-[#94A3B8]">No sales yet</span>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {methods.map(([m, amt]) => (
                              <span
                                key={m}
                                className="inline-flex items-center gap-1 text-[10.5px] font-mono bg-[#F8FAFC] dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-slate-700/80 px-1.5 py-0.5 rounded text-[#334155] dark:text-slate-200"
                              >
                                {paymentLabel(m).split(' (')[0]}: <strong>{formatPkr(amt)}</strong>
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {row.shiftsCount}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {row.billsCount}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-[#2563EB] dark:text-blue-400 tabular-nums">
                        {formatPkr(row.salesTotalPkr)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
                        {formatPkr(row.cashCollectedPkr)}
                      </td>
                      <td className="py-3 px-5 text-right font-mono text-rose-700 dark:text-rose-300 tabular-nums">
                        {row.refundsTotalPkr > 0 ? formatPkr(row.refundsTotalPkr) : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: AUDIT HISTORY (Owner Only) */}
      {tab === 'audit' && isOwner && (
        <div className="arctic-card rounded-2xl overflow-hidden">
          {auditLogs.length === 0 ? (
            <div className="py-12 px-6 text-center text-sm text-[#64748B] dark:text-slate-400">
              No audit events recorded yet. Important staff, shift, sale, and security actions are logged automatically.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E2E8F0] dark:border-slate-700/80 bg-[#F8FAFC] dark:bg-[#0F172A] text-[11px] font-semibold uppercase tracking-wide text-[#475569] dark:text-slate-300">
                    <th className="py-3 px-5">Event</th>
                    <th className="py-3 px-4">Actor</th>
                    <th className="py-3 px-4">Details</th>
                    <th className="py-3 px-5 text-right">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-800 text-xs">
                  {auditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-[#F8FAFC] dark:hover:bg-slate-800">
                      <td className="py-2.5 px-5 font-semibold text-[#0F172A] dark:text-slate-100 whitespace-nowrap">
                        {AUDIT_ACTION_LABELS[log.action] || log.action}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <span className="font-medium text-[#0F172A] dark:text-slate-100">{log.actorName}</span>{' '}
                        <span className="font-mono text-[10.5px] text-[#64748B] dark:text-slate-400">
                          @{log.actorUsername}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-[#475569] dark:text-slate-300">{log.summary}</td>
                      <td className="py-2.5 px-5 text-right font-mono text-[11px] text-[#64748B] dark:text-slate-400 whitespace-nowrap">
                        {log.createdAt?.toDate
                          ? log.createdAt.toDate().toLocaleString('en-PK')
                          : 'Just now'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ADD EMPLOYEE MODAL (Owner Only) */}
      {addOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => !busy && setAddOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg arctic-card rounded-2xl overflow-hidden shadow-2xl max-h-[90vh] flex flex-col"
          >
            <div className="px-5 py-4 border-b border-[#E2E8F0] dark:border-slate-700/80 bg-[#F8FAFC] dark:bg-[#0F172A] flex items-center justify-between">
              <div>
                <h2 className="font-display text-base font-bold text-[#0F172A] dark:text-slate-100">Add Employee</h2>
                <p className="text-[11px] text-[#64748B] dark:text-slate-400">
                  Auto Employee ID:{' '}
                  <strong className="font-mono text-[#2563EB] dark:text-blue-400">{nextEmployeeCode}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="p-1.5 text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateSubmit} className="p-5 space-y-4 overflow-y-auto">
              {modalError && (
                <div className="rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 px-3 py-2 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{modalError}</span>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#334155] dark:text-slate-200 mb-1">
                    Full Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={LIMITS.staffNameMax}
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="e.g. Bilal Ahmed"
                    className="arctic-input w-full px-3 py-2 text-xs rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#334155] dark:text-slate-200 mb-1">
                    Username <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={LIMITS.staffUsernameMax}
                    value={newUsername}
                    onChange={(e) => setNewUsername(normalizeUsername(e.target.value))}
                    placeholder="bilal.cashier"
                    className="arctic-input w-full px-3 py-2 text-xs font-mono rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#334155] dark:text-slate-200 mb-1">
                    Temporary Password <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    maxLength={128}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Min 6 characters"
                    className="arctic-input w-full px-3 py-2 text-xs rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#334155] dark:text-slate-200 mb-1">
                    Assigned Role
                  </label>
                  <select
                    value={newRole}
                    onChange={(e) => {
                      const next = e.target.value as StaffRole;
                      setNewRole(next);
                      setNewPerms(defaultPermissionsForRole(next));
                    }}
                    className="arctic-input w-full px-3 py-2 text-xs rounded-xl"
                  >
                    <option value="employee">Employee</option>
                    <option value="manager">Manager</option>
                    <option value="cashier">Cashier</option>
                    <option value="inventory_clerk">Inventory Clerk</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#334155] dark:text-slate-200 mb-1">
                    Assigned Shop / Branch
                  </label>
                  <input
                    type="text"
                    maxLength={LIMITS.branchNameMax}
                    value={newBranch}
                    onChange={(e) => setNewBranch(e.target.value)}
                    placeholder="Main Branch"
                    className="arctic-input w-full px-3 py-2 text-xs rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#334155] dark:text-slate-200 mb-1">
                    Shift Timing <span className="text-[#94A3B8] font-normal">(optional)</span>
                  </label>
                  <input
                    type="text"
                    maxLength={LIMITS.shiftTimingMax}
                    value={newShiftTiming}
                    onChange={(e) => setNewShiftTiming(e.target.value)}
                    placeholder="e.g. 09:00 AM – 06:00 PM"
                    className="arctic-input w-full px-3 py-2 text-xs rounded-xl"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#334155] dark:text-slate-200 mb-1">
                    Contact Number <span className="text-[#94A3B8] font-normal">(optional)</span>
                  </label>
                  <input
                    type="tel"
                    maxLength={LIMITS.phoneMax}
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    placeholder="e.g. 0300-1234567"
                    className="arctic-input w-full px-3 py-2 text-xs font-mono rounded-xl"
                  />
                </div>
              </div>

              <div>
                <p className="text-xs font-semibold text-[#334155] dark:text-slate-200 mb-2">Allowed Permissions</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {PERMISSION_META.map((item) => (
                    <label
                      key={item.key}
                      className="flex items-start gap-2 p-2 rounded-xl border border-[#E2E8F0] dark:border-slate-700/80 bg-[#F8FAFC] dark:bg-[#0F172A] cursor-pointer hover:border-[#BFDBFE]"
                    >
                      <input
                        type="checkbox"
                        checked={newPerms[item.key]}
                        onChange={(e) =>
                          setNewPerms((prev) => ({ ...prev, [item.key]: e.target.checked }))
                        }
                        className="mt-0.5 accent-[#2563EB]"
                      />
                      <span className="text-[11px] leading-tight">
                        <strong className="text-[#0F172A] dark:text-slate-100 block">{item.label}</strong>
                        <span className="text-[#64748B] dark:text-slate-400">{item.description}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[#E2E8F0] dark:border-slate-700/80">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setAddOpen(false)}
                  className="arctic-btn-secondary px-4 py-2 text-xs font-semibold rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="arctic-btn-primary px-4 py-2 text-xs font-semibold rounded-xl disabled:opacity-60"
                >
                  {busy ? 'Creating...' : 'Create Employee Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* OWNER EDIT EMPLOYEE PROFILE, SHIFT & PERMISSIONS MODAL */}
      {editingStaff && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => !busy && setEditingStaff(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg arctic-card rounded-2xl overflow-hidden shadow-2xl max-h-[90vh] flex flex-col"
          >
            <div className="px-5 py-4 border-b border-[#E2E8F0] dark:border-slate-700/80 bg-[#F8FAFC] dark:bg-[#0F172A] flex items-center justify-between">
              <div>
                <h2 className="font-display text-base font-bold text-[#0F172A] dark:text-slate-100">
                  Edit Employee · {editingStaff.name}
                </h2>
                <p className="text-[11px] font-mono text-[#64748B] dark:text-slate-400">
                  {resolveEmployeeCode(editingStaff.employeeCode, editingStaff.role, editingStaff.id)} · @
                  {editingStaff.username}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingStaff(null)}
                className="p-1.5 text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveStaffEdit} className="p-5 space-y-4 overflow-y-auto">
              {modalError && (
                <div className="rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 px-3 py-2 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{modalError}</span>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#334155] dark:text-slate-200 mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    maxLength={LIMITS.staffNameMax}
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="arctic-input w-full px-3 py-2 text-xs rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#334155] dark:text-slate-200 mb-1">Role</label>
                  <select
                    value={editRole}
                    onChange={(e) => setEditRole(e.target.value as StaffRole)}
                    className="arctic-input w-full px-3 py-2 text-xs rounded-xl"
                  >
                    <option value="employee">Employee</option>
                    <option value="manager">Manager</option>
                    <option value="cashier">Cashier</option>
                    <option value="inventory_clerk">Inventory Clerk</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#334155] dark:text-slate-200 mb-1">
                    Assigned Branch
                  </label>
                  <input
                    type="text"
                    maxLength={LIMITS.branchNameMax}
                    value={editBranch}
                    onChange={(e) => setEditBranch(e.target.value)}
                    className="arctic-input w-full px-3 py-2 text-xs rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#334155] dark:text-slate-200 mb-1">
                    Shift Timing
                  </label>
                  <input
                    type="text"
                    maxLength={LIMITS.shiftTimingMax}
                    value={editShiftTiming}
                    onChange={(e) => setEditShiftTiming(e.target.value)}
                    placeholder="e.g. 09:00 AM – 06:00 PM"
                    className="arctic-input w-full px-3 py-2 text-xs rounded-xl"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#334155] dark:text-slate-200 mb-1">
                    Contact Number
                  </label>
                  <input
                    type="tel"
                    maxLength={LIMITS.phoneMax}
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    className="arctic-input w-full px-3 py-2 text-xs font-mono rounded-xl"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-[#334155] dark:text-slate-200">Allowed Permissions</p>
                <button
                  type="button"
                  onClick={() => setEditPerms(defaultPermissionsForRole(editRole))}
                  className="text-[11px] font-semibold text-[#2563EB] dark:text-blue-400 hover:underline"
                >
                  Apply {STAFF_ROLE_LABELS[editRole]} defaults
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {PERMISSION_META.map((item) => (
                  <label
                    key={item.key}
                    className="flex items-start gap-2 p-2 rounded-xl border border-[#E2E8F0] dark:border-slate-700/80 bg-[#F8FAFC] dark:bg-[#0F172A] cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={editPerms[item.key]}
                      onChange={(e) =>
                        setEditPerms((prev) => ({ ...prev, [item.key]: e.target.checked }))
                      }
                      className="mt-0.5 accent-[#2563EB]"
                    />
                    <span className="text-[11px] leading-tight">
                      <strong className="text-[#0F172A] dark:text-slate-100 block">{item.label}</strong>
                      <span className="text-[#64748B] dark:text-slate-400">{item.description}</span>
                    </span>
                  </label>
                ))}
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-[#E2E8F0] dark:border-slate-700/80">
                <button
                  type="button"
                  onClick={() => setEditingStaff(null)}
                  className="arctic-btn-secondary px-4 py-2 text-xs font-semibold rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="arctic-btn-primary px-4 py-2 text-xs font-semibold rounded-xl disabled:opacity-60"
                >
                  {busy ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EMPLOYEE SELF-PROFILE MODAL (Permitted Fields Only) */}
      {ownProfileOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => !busy && setOwnProfileOpen(false)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveOwnProfile}
            className="w-full max-w-md arctic-card rounded-2xl overflow-hidden shadow-2xl"
          >
            <div className="px-5 py-4 border-b border-[#E2E8F0] dark:border-slate-700/80 bg-[#F8FAFC] dark:bg-[#0F172A] flex items-center justify-between">
              <div>
                <h2 className="font-display text-base font-bold text-[#0F172A] dark:text-slate-100">Edit My Profile</h2>
                <p className="text-[11px] font-mono text-[#64748B] dark:text-slate-400">
                  {actorEmployeeCode} · @{actor.username}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOwnProfileOpen(false)}
                className="p-1.5 text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5">
              {modalError && (
                <div className="rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 px-3 py-2 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{modalError}</span>
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-[#334155] dark:text-slate-200 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  maxLength={LIMITS.staffNameMax}
                  value={ownName}
                  onChange={(e) => setOwnName(e.target.value)}
                  className="arctic-input w-full px-3 py-2 text-sm rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#334155] dark:text-slate-200 mb-1">
                  Contact Number <span className="text-[#94A3B8] font-normal">(optional)</span>
                </label>
                <input
                  type="tel"
                  maxLength={LIMITS.phoneMax}
                  value={ownPhone}
                  onChange={(e) => setOwnPhone(e.target.value)}
                  placeholder="e.g. 0300-1234567"
                  className="arctic-input w-full px-3 py-2 text-sm font-mono rounded-xl"
                />
              </div>
              <p className="text-[11px] text-[#64748B] dark:text-slate-400">
                Employee ID, role, branch, shift timing, and permissions are managed by your shop owner.
              </p>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setOwnProfileOpen(false)}
                  className="arctic-btn-secondary px-4 py-2 text-xs font-semibold rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="arctic-btn-primary px-4 py-2 text-xs font-semibold rounded-xl disabled:opacity-60"
                >
                  {busy ? 'Saving...' : 'Save Profile'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* RESET PASSWORD MODAL */}
      {resetTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => !busy && setResetTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm arctic-card rounded-2xl overflow-hidden shadow-2xl"
          >
            <div className="px-5 py-4 border-b border-[#E2E8F0] dark:border-slate-700/80 bg-[#F8FAFC] dark:bg-[#0F172A] flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-[#0F172A] dark:text-slate-100">Reset Password</h2>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="p-1.5 text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleResetPassword} className="p-5 space-y-4">
              {modalError && (
                <div className="rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 px-3 py-2 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{modalError}</span>
                </div>
              )}
              <p className="text-xs text-[#64748B] dark:text-slate-400">
                Set a new encrypted password for{' '}
                <strong className="text-[#0F172A] dark:text-slate-100">{resetTarget.name}</strong> (@
                {resetTarget.username}).
              </p>
              <input
                type="password"
                required
                minLength={6}
                maxLength={128}
                autoFocus
                value={resetPasswordVal}
                onChange={(e) => setResetPasswordVal(e.target.value)}
                placeholder="New password (min 6 chars)"
                className="arctic-input w-full px-3 py-2 text-sm rounded-xl"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="arctic-btn-secondary px-4 py-2 text-xs font-semibold rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="arctic-btn-primary px-4 py-2 text-xs font-semibold rounded-xl disabled:opacity-60"
                >
                  {busy ? 'Resetting...' : 'Update Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
