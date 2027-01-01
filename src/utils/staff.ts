import type {
  ActiveActor,
  AuditActionType,
  NavSection,
  PosSaleRecord,
  RefundRecord,
  ShiftRecord,
  StaffAccountRecord,
  StaffPermissions,
  StaffRole,
} from '../types';

export const STAFF_ROLE_LABELS: Record<'owner' | StaffRole, string> = {
  owner: 'Owner',
  manager: 'Manager',
  employee: 'Employee',
  cashier: 'Cashier',
  inventory_clerk: 'Inventory Clerk',
};

export const OWNER_PERMISSIONS: StaffPermissions = {
  pos: true,
  products: true,
  inventory: true,
  customers: true,
  suppliers: true,
  refunds: true,
  expenses: true,
  reports: true,
  ai_assistant: true,
  viewAllShifts: true,
};

export function defaultPermissionsForRole(role: StaffRole): StaffPermissions {
  switch (role) {
    case 'manager':
      return {
        pos: true,
        products: true,
        inventory: true,
        customers: true,
        suppliers: true,
        refunds: true,
        expenses: true,
        reports: true,
        ai_assistant: true,
        viewAllShifts: true,
      };
    case 'inventory_clerk':
      return {
        pos: false,
        products: true,
        inventory: true,
        customers: false,
        suppliers: true,
        refunds: false,
        expenses: false,
        reports: false,
        ai_assistant: false,
        viewAllShifts: false,
      };
    case 'employee':
    case 'cashier':
    default:
      return {
        pos: true,
        products: false,
        inventory: false,
        customers: false,
        suppliers: false,
        refunds: false,
        expenses: false,
        reports: false,
        ai_assistant: false,
        viewAllShifts: false,
      };
  }
}

export const PERMISSION_META: {
  key: keyof StaffPermissions;
  label: string;
  description: string;
}[] = [
  { key: 'pos', label: 'Counter Billing / POS', description: 'Scan, bill, collect payments & print receipts' },
  { key: 'products', label: 'Products', description: 'View, add & edit product catalog' },
  { key: 'inventory', label: 'Inventory', description: 'Adjust stock & view movements' },
  { key: 'refunds', label: 'Refunds', description: 'Process customer returns & refunds' },
  { key: 'customers', label: 'Customers (CRM)', description: 'View customer profiles & loyalty' },
  { key: 'suppliers', label: 'Suppliers & Purchases', description: 'Manage suppliers & stock purchases' },
  { key: 'expenses', label: 'Expenses', description: 'Record & view shop expenses' },
  { key: 'reports', label: 'Reports & Analytics', description: 'View sales, profit & stock reports' },
  { key: 'ai_assistant', label: 'AI Assistant', description: 'Use AI retail copy & insights' },
  { key: 'viewAllShifts', label: 'All Staff Shifts', description: 'View other employees’ shift logs' },
];

export function normalizeUsername(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '')
    .slice(0, 40);
}

export function isValidUsername(username: string): boolean {
  return /^[a-z0-9][a-z0-9._-]{2,39}$/.test(username);
}

/** Validates an optional contact phone (empty allowed; otherwise 5–30 valid chars with >= 5 digits). */
export function isValidOptionalPhone(raw: string | undefined): boolean {
  if (!raw) return true;
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (trimmed.length > 30) return false;
  if (!/^[+\d\s\-()]{5,30}$/.test(trimmed)) return false;
  const digits = trimmed.replace(/\D/g, '');
  return digits.length >= 5 && digits.length <= 20;
}

export function canActorAccessSection(actor: ActiveActor | null, section: NavSection): boolean {
  if (!actor) return false;
  if (actor.kind === 'owner') return true;
  const p = actor.permissions;
  switch (section) {
    case 'pos':
      return Boolean(p.pos);
    case 'products':
      return Boolean(p.products);
    case 'inventory':
      return Boolean(p.inventory);
    case 'customers':
      return Boolean(p.customers);
    case 'suppliers':
      return Boolean(p.suppliers);
    case 'refunds':
      return Boolean(p.refunds);
    case 'expenses':
      return Boolean(p.expenses);
    case 'reports':
      return Boolean(p.reports);
    case 'ai_assistant':
      return Boolean(p.ai_assistant);
    case 'overview':
      return Boolean(p.reports);
    case 'staff':
      // Staff can access Staff & Shifts tab ONLY to view their own shift & duty status
      return true;
    case 'security':
    case 'settings':
      // Security Dashboard & Settings are strictly Owner-only
      return false;
    case 'sales':
    case 'invoices':
      return Boolean(p.reports || p.pos);
    case 'help':
      return true;
    default:
      return false;
  }
}

export function getFirstAllowedSection(actor: ActiveActor): NavSection {
  if (actor.kind === 'owner') return 'overview';
  if (actor.permissions.pos) return 'pos';
  if (actor.permissions.products) return 'products';
  if (actor.permissions.inventory) return 'inventory';
  if (actor.permissions.reports) return 'overview';
  if (actor.permissions.refunds) return 'refunds';
  if (actor.permissions.customers) return 'customers';
  if (actor.permissions.suppliers) return 'suppliers';
  if (actor.permissions.expenses) return 'expenses';
  return 'staff';
}

/**
 * Calculates net cash collected for a single POS sale (never counts change given back
 * or non-cash payment methods/splits as drawer cash).
 */
export function computeCashCollectedForSale(sale: PosSaleRecord): number {
  const total = Math.max(0, Number(sale.toBePaidPkr ?? sale.totalPkr ?? 0));
  const tendered = Math.max(0, Number(sale.amountTenderedPkr ?? 0));
  const change = Math.max(0, Number(sale.changeDuePkr ?? 0));
  const netPaid = Math.min(total, Math.max(0, tendered - change));

  if (sale.paymentSplits && sale.paymentSplits.length > 0) {
    const cashSplit = sale.paymentSplits
      .filter((s) => s.method === 'cash')
      .reduce((sum, s) => sum + Math.max(0, Number(s.amountPkr) || 0), 0);
    return Math.round(Math.max(0, cashSplit - change) * 100) / 100;
  }
  if (sale.paymentMethod === 'cash') {
    return Math.round(netPaid * 100) / 100;
  }
  return 0;
}

export function computeShiftMetrics(
  shift: ShiftRecord,
  sales: PosSaleRecord[],
  refunds: RefundRecord[] = []
): {
  billsCount: number;
  salesTotalPkr: number;
  cashCollectedPkr: number;
  refundsTotalPkr: number;
  expectedDrawerCashPkr: number;
} {
  const startMs = new Date(shift.loginTime).getTime();
  const endMs = shift.logoutTime ? new Date(shift.logoutTime).getTime() : Infinity;

  const shiftSales = sales.filter((s) => {
    if (s.shiftId === shift.id) return true;
    if (s.shiftId) return false;
    if (s.staffId !== shift.staffId) return false;
    const saleTime = s.createdAt?.toMillis?.() ?? new Date(`${s.date}T${s.timeText || '00:00:00'}`).getTime();
    return saleTime >= startMs && saleTime <= endMs;
  });

  const billsCount = shiftSales.length;
  const salesTotalPkr =
    Math.round(shiftSales.reduce((sum, s) => sum + Math.max(0, Number(s.totalPkr ?? 0)), 0) * 100) / 100;
  const cashCollectedPkr =
    Math.round(shiftSales.reduce((sum, s) => sum + computeCashCollectedForSale(s), 0) * 100) / 100;

  const shiftRefunds = refunds.filter((r) => {
    if (r.shiftId === shift.id) return true;
    if (r.shiftId) return false;
    const rTime = r.createdAt?.toMillis?.() ?? new Date(`${r.date}T${r.timeText || '00:00:00'}`).getTime();
    if (rTime < startMs || rTime > endMs) return false;
    if (r.staffId) return r.staffId === shift.staffId;
    return shiftSales.some((s) => s.id === r.originalSaleId);
  });
  const refundsTotalPkr =
    Math.round(shiftRefunds.reduce((sum, r) => sum + Math.max(0, Number(r.totalRefundPkr ?? 0)), 0) * 100) / 100;
  // Only cash refunds leave the physical cash drawer
  const cashRefundsTotalPkr =
    Math.round(
      shiftRefunds
        .filter((r) => !r.refundPaymentMethod || r.refundPaymentMethod === 'cash')
        .reduce((sum, r) => sum + Math.max(0, Number(r.totalRefundPkr ?? 0)), 0) * 100
    ) / 100;
  const expectedDrawerCashPkr =
    Math.round((Math.max(0, shift.openingCashPkr ?? 0) + cashCollectedPkr - cashRefundsTotalPkr) * 100) / 100;

  return { billsCount, salesTotalPkr, cashCollectedPkr, refundsTotalPkr, expectedDrawerCashPkr };
}

/**
 * Generates the next sequential employee ID (e.g. EMP-0001, EMP-0002) within a shop.
 */
export function generateNextEmployeeCode(existingCodes: (string | undefined)[]): string {
  let maxSeq = 0;
  for (const raw of existingCodes) {
    if (!raw) continue;
    const match = /^EMP-(\d+)$/i.exec(raw.trim());
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  }
  return `EMP-${String(maxSeq + 1).padStart(4, '0')}`;
}

export function resolveEmployeeCode(
  employeeCode: string | undefined,
  role: 'owner' | StaffRole,
  fallbackId?: string
): string {
  if (employeeCode && employeeCode.trim()) return employeeCode.trim().toUpperCase();
  if (role === 'owner') return 'OWNER';
  if (fallbackId) {
    const clean = fallbackId.replace(/[^a-zA-Z0-9]/g, '').slice(-4).toUpperCase();
    return clean ? `EMP-${clean}` : 'EMP-0000';
  }
  return 'EMP-0000';
}

export type PaymentBreakdownMap = Record<string, number>;

/**
 * Computes net collected amount per payment method for a set of POS sales.
 * Handles split payments accurately and never counts returned change as revenue.
 */
export function computePaymentBreakdownForSales(sales: PosSaleRecord[]): PaymentBreakdownMap {
  const totals: PaymentBreakdownMap = {};
  const add = (method: string, amount: number) => {
    if (!Number.isFinite(amount) || amount <= 0) return;
    totals[method] = Math.round(((totals[method] ?? 0) + amount) * 100) / 100;
  };
  for (const sale of sales) {
    const total = Math.max(0, Number(sale.toBePaidPkr ?? sale.totalPkr ?? 0));
    const tendered = Math.max(0, Number(sale.amountTenderedPkr ?? 0));
    const change = Math.max(0, Number(sale.changeDuePkr ?? 0));
    if (sale.paymentSplits && sale.paymentSplits.length > 0) {
      let remainingChange = change;
      // Subtract returned cash change from cash splits first
      const adjusted = sale.paymentSplits.map((sp) => {
        const amt = Math.max(0, Number(sp.amountPkr) || 0);
        if (sp.method === 'cash' && remainingChange > 0) {
          const deducted = Math.min(amt, remainingChange);
          remainingChange -= deducted;
          return { method: sp.method || 'cash', amount: amt - deducted };
        }
        return { method: sp.method || 'cash', amount: amt };
      });
      // If any excess change remains (e.g. non-cash overpayment), clamp it off remaining splits
      for (const entry of adjusted) {
        if (remainingChange <= 0) {
          add(entry.method, entry.amount);
        } else {
          const deducted = Math.min(entry.amount, remainingChange);
          remainingChange -= deducted;
          add(entry.method, entry.amount - deducted);
        }
      }
    } else {
      const netPaid = Math.min(total, Math.max(0, tendered - change));
      add(sale.paymentMethod || 'cash', netPaid);
    }
  }
  return totals;
}

export interface EmployeeSalesSummary {
  staffId: string;
  employeeCode: string;
  staffName: string;
  staffUsername: string;
  contactPhone?: string;
  assignedBranch?: string;
  shiftTiming?: string;
  profileCompleted: boolean;
  role: 'owner' | StaffRole;
  active: boolean;
  billsCount: number;
  salesTotalPkr: number;
  cashCollectedPkr: number;
  refundsTotalPkr: number;
  paymentBreakdown: PaymentBreakdownMap;
  shiftsCount: number;
  hasActiveShift: boolean;
}

export function computeEmployeeSalesSummaries(
  staff: StaffAccountRecord[],
  sales: PosSaleRecord[],
  shifts: ShiftRecord[],
  ownerInfo?: { id: string; name: string; branch?: string },
  refunds: RefundRecord[] = []
): EmployeeSalesSummary[] {
  const map = new Map<string, EmployeeSalesSummary>();
  const salesByStaff = new Map<string, PosSaleRecord[]>();

  if (ownerInfo) {
    map.set(ownerInfo.id, {
      staffId: ownerInfo.id,
      employeeCode: 'OWNER',
      staffName: ownerInfo.name,
      staffUsername: 'owner',
      assignedBranch: ownerInfo.branch,
      profileCompleted: true,
      role: 'owner',
      active: true,
      billsCount: 0,
      salesTotalPkr: 0,
      cashCollectedPkr: 0,
      refundsTotalPkr: 0,
      paymentBreakdown: {},
      shiftsCount: 0,
      hasActiveShift: false,
    });
  }

  for (const s of staff) {
    map.set(s.id, {
      staffId: s.id,
      employeeCode: resolveEmployeeCode(s.employeeCode, s.role, s.id),
      staffName: s.name,
      staffUsername: s.username,
      contactPhone: s.contactPhone,
      assignedBranch: s.assignedBranch,
      shiftTiming: s.shiftTiming,
      profileCompleted: Boolean(s.profileCompleted),
      role: s.role,
      active: s.active,
      billsCount: 0,
      salesTotalPkr: 0,
      cashCollectedPkr: 0,
      refundsTotalPkr: 0,
      paymentBreakdown: {},
      shiftsCount: 0,
      hasActiveShift: false,
    });
  }

  for (const sale of sales) {
    const sid = sale.staffId || ownerInfo?.id || 'owner';
    let row = map.get(sid);
    if (!row) {
      row = {
        staffId: sid,
        employeeCode: resolveEmployeeCode(
          sale.employeeCode,
          sid === ownerInfo?.id ? 'owner' : 'cashier',
          sid
        ),
        staffName: sale.staffName || (sid === ownerInfo?.id ? ownerInfo?.name || 'Owner' : 'Unknown'),
        staffUsername: sale.staffUsername || 'owner',
        profileCompleted: true,
        role: sid === ownerInfo?.id ? 'owner' : 'cashier',
        active: true,
        billsCount: 0,
        salesTotalPkr: 0,
        cashCollectedPkr: 0,
        refundsTotalPkr: 0,
        paymentBreakdown: {},
        shiftsCount: 0,
        hasActiveShift: false,
      };
      map.set(sid, row);
    }
    row.billsCount += 1;
    row.salesTotalPkr = Math.round((row.salesTotalPkr + Math.max(0, Number(sale.totalPkr ?? 0))) * 100) / 100;
    row.cashCollectedPkr =
      Math.round((row.cashCollectedPkr + computeCashCollectedForSale(sale)) * 100) / 100;
    const list = salesByStaff.get(sid) ?? [];
    list.push(sale);
    salesByStaff.set(sid, list);
  }

  for (const [sid, list] of salesByStaff.entries()) {
    const row = map.get(sid);
    if (row) {
      row.paymentBreakdown = computePaymentBreakdownForSales(list);
    }
  }

  for (const refund of refunds) {
    const sid = refund.staffId || ownerInfo?.id || 'owner';
    const row = map.get(sid);
    if (row) {
      row.refundsTotalPkr =
        Math.round((row.refundsTotalPkr + Math.max(0, Number(refund.totalRefundPkr ?? 0))) * 100) / 100;
    }
  }

  for (const sh of shifts) {
    const row = map.get(sh.staffId);
    if (row) {
      row.shiftsCount += 1;
      if (sh.status === 'active') row.hasActiveShift = true;
    }
  }

  return Array.from(map.values()).sort((a, b) => b.salesTotalPkr - a.salesTotalPkr);
}

export function formatShiftDuration(
  loginIso: string,
  logoutIso?: string,
  nowMs?: number
): string {
  const start = new Date(loginIso).getTime();
  const end = logoutIso ? new Date(logoutIso).getTime() : (nowMs ?? Date.now());
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return '0m';
  const totalMins = Math.floor((end - start) / 60_000);
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hrs === 0) return `${mins}m`;
  return `${hrs}h ${mins}m`;
}

export const AUDIT_ACTION_LABELS: Record<AuditActionType, string> = {
  staff_created: 'Staff account created',
  staff_updated: 'Staff profile updated',
  staff_activated: 'Staff account activated',
  staff_deactivated: 'Staff account deactivated',
  password_reset: 'Staff password reset',
  permissions_changed: 'Staff permissions updated',
  staff_login_success: 'Staff signed in',
  staff_login_failed: 'Failed staff sign-in attempt',
  shift_started: 'Shift started',
  shift_ended: 'Shift ended',
  sale_completed: 'POS sale completed',
  refund_processed: 'Refund processed',
  product_changed: 'Product catalog updated',
};
