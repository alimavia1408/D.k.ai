import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  collection,
  db,
  deleteDoc,
  doc,
  flushLocalWorkspaceNow,
  getDoc,
  getDocs,
  hydrateLocalWorkspace,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  setLocalDbSessionToken,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  applySnapshotToLocalDb,
} from './utils/localDbEngine';
import {
  ArrowDownCircle,
  ArrowUpCircle,
  BarChart3,
  BookOpen,
  Bot,
  Boxes,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  ReceiptText,
  RotateCcw,
  ScanLine,
  Settings,
  ShieldCheck,
  Square,
  Store,
  Truck,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LandingPage } from './components/LandingPage';
import { AuthModal, type AuthRegisterOwnerPayload, type AuthSignInPayload } from './components/AuthModal';
import { type OnboardingPayload } from './components/OnboardingWizard';
import { isValidLogoDataUrl } from './components/ShopLogoUploader';
import { type ShopProfileUpdatePayload } from './components/SettingsView';
import { StaffLoginModal } from './components/StaffLoginModal';
import { EmployeeProfileSetupModal } from './components/EmployeeProfileSetupModal';
import { SyncStatusPill } from './components/SyncStatusPill';
import { SyncCenterModal } from './components/SyncCenterModal';
import { LanguageSwitcher } from './components/LanguageSwitcher';
import { ThemeToggle } from './components/ThemeToggle';
import {
  appendSecurityAuditLog,
  deleteLocalAuthOwnerAccount,
  fetchLocalAuthStatus,
  loginOnServer,
  logoutOnServer,
  registerOwnerOnServer,
  syncLocalAuthUser,
  verifyLocalAuthSession,
} from './utils/authApi';
import type { LocalAuthSession } from './utils/localAuth';
import { useLanguage } from './i18n/LanguageContext';

interface LocalAppUser {
  uid: string;
  ownerId: string;
  displayName: string;
  email: string;
  username: string;
  role: 'owner' | StaffRole;
}

const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
} as const;
type OperationTypeValue = (typeof OperationType)[keyof typeof OperationType];
import {
  broadcastSyncMessage,
  clearSyncedOutboxItems,
  getAutoSyncEnabled,
  getLastSyncedAt,
  getOrCreateDeviceIdentity,
  getSimulatedOffline,
  listOutboxItems,
  loadWorkspaceSnapshot,
  nextOfflineSequence,
  replaceOutboxForWorkspace,
  saveDeviceName,
  saveWorkspaceSnapshot,
  setAutoSyncEnabled,
  setLastSyncedAt,
  setSimulatedOffline,
  subscribeSyncChannel,
  upsertOutboxItem,
} from './utils/offlineDb';
import {
  applyPendingOutboxToProducts,
  buildLocalPosSaleFromOutbox,
  classifySyncError,
  computeSyncSummary,
  createBackupFile,
  formatOfflineReceiptNumber,
  isNetworkLikeError,
  mergeInvoicesWithOutbox,
  mergeOutboxPreservingUnsynced,
  mergeSalesWithOutbox,
  mergeTransactionsWithOutbox,
  parseAndValidateBackup,
  type OutboxItem,
  type OutboxPosSalePayload,
  type WorkspaceSnapshot,
} from './utils/offlineSync';
import {
  createDemoWorkspaceState,
  DEMO_OWNER_ID,
  type DemoWorkspaceState,
} from './data/demoData';

const OnboardingWizard = lazy(() =>
  import('./components/OnboardingWizard').then((m) => ({ default: m.OnboardingWizard }))
);
const OverviewDashboard = lazy(() =>
  import('./components/OverviewDashboard').then((m) => ({ default: m.OverviewDashboard }))
);
const PosView = lazy(() => import('./components/PosView').then((m) => ({ default: m.PosView })));
const ProductsView = lazy(() =>
  import('./components/ProductsView').then((m) => ({ default: m.ProductsView }))
);
const InventoryView = lazy(() =>
  import('./components/InventoryView').then((m) => ({ default: m.InventoryView }))
);
const SuppliersView = lazy(() =>
  import('./components/SuppliersView').then((m) => ({ default: m.SuppliersView }))
);
const CustomersView = lazy(() =>
  import('./components/CustomersView').then((m) => ({ default: m.CustomersView }))
);
const LedgerView = lazy(() =>
  import('./components/LedgerView').then((m) => ({ default: m.LedgerView }))
);
const InvoiceGenerator = lazy(() =>
  import('./components/InvoiceGenerator').then((m) => ({ default: m.InvoiceGenerator }))
);
const AiAssistantView = lazy(() =>
  import('./components/AiAssistantView').then((m) => ({ default: m.AiAssistantView }))
);
const ReportsView = lazy(() =>
  import('./components/ReportsView').then((m) => ({ default: m.ReportsView }))
);
const RefundsView = lazy(() =>
  import('./components/RefundsView').then((m) => ({ default: m.RefundsView }))
);
const StaffAndShiftsView = lazy(() =>
  import('./components/StaffAndShiftsView').then((m) => ({ default: m.StaffAndShiftsView }))
);
const SecurityDashboardView = lazy(() =>
  import('./components/SecurityDashboardView').then((m) => ({ default: m.SecurityDashboardView }))
);
const SettingsView = lazy(() =>
  import('./components/SettingsView').then((m) => ({ default: m.SettingsView }))
);
const HelpManualView = lazy(() =>
  import('./components/HelpManualView').then((m) => ({ default: m.HelpManualView }))
);
import type { ProcessRefundPayload } from './components/RefundsView';
import {
  type CreatePurchasePayload,
  type RecordSupplierPaymentPayload,
  type SupplierFormPayload,
} from './components/SuppliersView';
import { computeCrmDashboardStats } from './utils/crm';
import { computeWeightedAverageCost } from './utils/suppliers';
import { roundPkr } from './utils/billing';
import {
  computeAndValidateRefund,
  computeNextLocalCode,
  dateKeyFromIso,
  formatSequentialCode,
} from './utils/refunds';
import {
  canActorAccessSection,
  computeShiftMetrics,
  formatShiftDuration,
  generateNextEmployeeCode,
  getFirstAllowedSection,
  isValidOptionalPhone,
  isValidUsername,
  normalizeUsername,
  OWNER_PERMISSIONS,
  resolveEmployeeCode,
  STAFF_ROLE_LABELS,
} from './utils/staff';
import { requestPasswordHash, verifyStaffCredentials } from './utils/staffApi';
import type { PosCheckoutPayload } from './components/PosView';
import {
  formatPkr,
  generateDocId,
  LIMITS,
  todayIsoDate,
  type ActiveActor,
  type ActiveStaffSession,
  type AiRecord,
  type AiToolType,
  type AuditActionType,
  type AuditLogRecord,
  type CustomerRecord,
  type InventoryMovementRecord,
  type InvoiceLineItem,
  type InvoiceRecord,
  type InvoiceStatus,
  type LanguageCode,
  type LoyaltyTransactionRecord,
  type NavSection,
  type PaymentMethod,
  type PosSaleItem,
  type PosSaleRecord,
  type ProductRecord,
  type PurchaseRecord,
  type RefundRecord,
  type ShiftRecord,
  type ShopProfile,
  type StaffAccountRecord,
  type StaffPermissions,
  type StaffRole,
  type SupplierPaymentRecord,
  type SupplierRecord,
  type TransactionRecord,
  type TransactionType,
} from './types';

const NAV_ITEMS: {
  id: NavSection;
  label: string;
  icon: typeof LayoutDashboard;
  iconColor: string;
  group?: 'main' | 'operations' | 'system';
}[] = [
  { id: 'overview', label: 'Dashboard', icon: LayoutDashboard, iconColor: 'text-blue-400', group: 'main' },
  { id: 'pos', label: 'Point of Sale', icon: ScanLine, iconColor: 'text-teal-400', group: 'main' },
  { id: 'products', label: 'Products', icon: Boxes, iconColor: 'text-violet-400', group: 'main' },
  { id: 'inventory', label: 'Inventory', icon: Layers, iconColor: 'text-purple-400', group: 'main' },
  { id: 'customers', label: 'Customers', icon: Users, iconColor: 'text-orange-400', group: 'main' },
  { id: 'staff', label: 'Employees', icon: UserCheck, iconColor: 'text-amber-400', group: 'main' },
  { id: 'invoices', label: 'Billing & Invoices', icon: ReceiptText, iconColor: 'text-sky-400', group: 'operations' },
  { id: 'reports', label: 'Reports & Analytics', icon: BarChart3, iconColor: 'text-indigo-400', group: 'operations' },
  { id: 'ai_assistant', label: 'AI Assistant', icon: Bot, iconColor: 'text-fuchsia-400', group: 'operations' },
  { id: 'suppliers', label: 'Suppliers', icon: Truck, iconColor: 'text-teal-300', group: 'operations' },
  { id: 'refunds', label: 'Refunds', icon: RotateCcw, iconColor: 'text-rose-400', group: 'operations' },
  { id: 'expenses', label: 'Expenses', icon: ArrowDownCircle, iconColor: 'text-red-400', group: 'operations' },
  { id: 'security', label: 'Security', icon: ShieldCheck, iconColor: 'text-emerald-400', group: 'system' },
  { id: 'settings', label: 'Settings', icon: Settings, iconColor: 'text-cyan-400', group: 'system' },
  { id: 'help', label: 'Help & Manual', icon: BookOpen, iconColor: 'text-blue-300', group: 'system' },
];

const MOBILE_BOTTOM_NAV: {
  id: NavSection;
  label: string;
  icon: typeof LayoutDashboard;
  activeColor: string;
}[] = [
  { id: 'overview', label: 'Home', icon: LayoutDashboard, activeColor: 'text-sky-600' },
  { id: 'pos', label: 'POS', icon: ScanLine, activeColor: 'text-emerald-600' },
  { id: 'products', label: 'Products', icon: Boxes, activeColor: 'text-violet-600' },
  { id: 'refunds', label: 'Refunds', icon: RotateCcw, activeColor: 'text-rose-600' },
  { id: 'reports', label: 'Reports', icon: BarChart3, activeColor: 'text-blue-600' },
];

function sortByCreatedDesc<T extends { createdAt?: { toMillis?: () => number } }>(list: T[]) {
  return [...list].sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
}

function DukaanApp() {
  const { isRtl, bindUserKey, t } = useLanguage();
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<LocalAppUser | null>(null);
  const [localAuthSession, setLocalAuthSession] = useState<LocalAuthSession | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register'>('login');
  const [localAuthStatus, setLocalAuthStatus] = useState<{
    hasOwner: boolean;
    ownerUsername?: string;
  }>({ hasOwner: false });
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const lastActivityRef = useRef<number>(Date.now());

  const [activeSection, setActiveSection] = useState<NavSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('dukaan_sidebar_collapsed') === '1';
    } catch {
      return false;
    }
  });
  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('dukaan_sidebar_collapsed', next ? '1' : '0');
      } catch {
        // Ignore storage restrictions
      }
      return next;
    });
  };

  const [profile, setProfile] = useState<ShopProfile | null>(null);
  const [profileChecked, setProfileChecked] = useState(false);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [products, setProducts] = useState<ProductRecord[]>([]);
  const [movements, setMovements] = useState<InventoryMovementRecord[]>([]);
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [loyaltyTransactions, setLoyaltyTransactions] = useState<LoyaltyTransactionRecord[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierRecord[]>([]);
  const [purchases, setPurchases] = useState<PurchaseRecord[]>([]);
  const [supplierPayments, setSupplierPayments] = useState<SupplierPaymentRecord[]>([]);
  const [posSales, setPosSales] = useState<PosSaleRecord[]>([]);
  const [refunds, setRefunds] = useState<RefundRecord[]>([]);
  const [refundPrefillCode, setRefundPrefillCode] = useState<string>('');
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [aiRecords, setAiRecords] = useState<AiRecord[]>([]);
  const [staffAccounts, setStaffAccounts] = useState<StaffAccountRecord[]>([]);
  const [shifts, setShifts] = useState<ShiftRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [demoStaff, setDemoStaff] = useState<StaffAccountRecord[]>([]);
  const [demoShifts, setDemoShifts] = useState<ShiftRecord[]>([]);
  const [demoAuditLogs, setDemoAuditLogs] = useState<AuditLogRecord[]>([]);
  const [staffSession, setStaffSession] = useState<ActiveStaffSession | null>(null);
  const [showStaffLogin, setShowStaffLogin] = useState(false);
  const [staffLoginNotice, setStaffLoginNotice] = useState<string | null>(null);
  const [shiftModalOpen, setShiftModalOpen] = useState(false);
  const [shiftOpeningInput, setShiftOpeningInput] = useState('0');
  const [shiftBusy, setShiftBusy] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [dataLoading, setDataLoading] = useState(true);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  const [demoMode, setDemoMode] = useState(false);
  const [demoState, setDemoState] = useState<DemoWorkspaceState | null>(null);

  // Hybrid Offline + Online Sync Engine State
  const [deviceId, setDeviceId] = useState('DEV-INIT');
  const [deviceName, setDeviceName] = useState('Counter PC');
  const [autoSyncEnabled, setAutoSyncEnabledState] = useState(true);
  const [simulatedOffline, setSimulatedOfflineState] = useState(false);
  const [outboxItems, setOutboxItems] = useState<OutboxItem[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAtState] = useState<string | null>(null);
  const [syncCenterOpen, setSyncCenterOpen] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const syncInProgressRef = useRef(false);
  const demoStateRef = useRef<DemoWorkspaceState | null>(null);
  useEffect(() => {
    demoStateRef.current = demoState;
  }, [demoState]);
  const demoRestoredRef = useRef(false);
  const activeWorkspaceId = demoMode ? DEMO_OWNER_ID : user?.uid ?? '';
  const effectiveOnline = isOnline && !simulatedOffline;

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Load device identity and hybrid preferences on boot
  useEffect(() => {
    let active = true;
    void (async () => {
      const [identity, autoSync, simOff] = await Promise.all([
        getOrCreateDeviceIdentity(),
        getAutoSyncEnabled(),
        getSimulatedOffline(),
      ]);
      if (!active) return;
      setDeviceId(identity.deviceId);
      setDeviceName(identity.deviceName);
      setAutoSyncEnabledState(autoSync);
      setSimulatedOfflineState(simOff);
    })();
    return () => {
      active = false;
    };
  }, []);

  // Restore Demo Mode seamlessly on refresh if user was actively in Demo Mode
  useEffect(() => {
    if (demoRestoredRef.current) return;
    demoRestoredRef.current = true;
    try {
      if (window.localStorage.getItem('dukaan_demo_active') === '1') {
        void (async () => {
          const [snap, queued, lastSync] = await Promise.all([
            loadWorkspaceSnapshot(DEMO_OWNER_ID),
            listOutboxItems(DEMO_OWNER_ID),
            getLastSyncedAt(DEMO_OWNER_ID),
          ]);
          const base = createDemoWorkspaceState();
          if (snap && snap.profile) {
            setDemoState({
              ...base,
              profile: snap.profile,
              products: snap.products,
              movements: snap.movements ?? base.movements,
              customers: snap.customers ?? base.customers,
              loyaltyTransactions: snap.loyaltyTransactions ?? base.loyaltyTransactions,
              suppliers: snap.suppliers ?? base.suppliers,
              purchases: snap.purchases ?? base.purchases,
              supplierPayments: snap.supplierPayments ?? base.supplierPayments,
              posSales: snap.posSales ?? base.posSales,
              refunds: snap.refunds ?? base.refunds,
              transactions: snap.transactions ?? base.transactions,
              invoices: snap.invoices ?? base.invoices,
            });
          } else {
            setDemoState(base);
          }
          setOutboxItems(queued);
          setLastSyncedAtState(lastSync);
          setDemoMode(true);
        })();
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  const refreshOutboxFromDb = useCallback(async (wsId: string) => {
    if (!wsId) {
      setOutboxItems([]);
      return;
    }
    const [items, lastSync] = await Promise.all([
      listOutboxItems(wsId),
      getLastSyncedAt(wsId),
    ]);
    setOutboxItems(items);
    setLastSyncedAtState(lastSync);
  }, []);

  const enterDemoMode = () => {
    setAuthError(null);
    setBannerError(null);
    setSyncNotice(null);
    const fresh = createDemoWorkspaceState();
    setDemoState(fresh);
    setDemoStaff([]);
    setDemoShifts([]);
    setDemoAuditLogs([]);
    setStaffSession(null);
    setShowStaffLogin(false);
    setStaffLoginNotice(null);
    setDemoMode(true);
    setActiveSection('overview');
    setMobileMenuOpen(false);
    try {
      window.localStorage.setItem('dukaan_demo_active', '1');
    } catch {
      // ignore
    }
    void refreshOutboxFromDb(DEMO_OWNER_ID);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const resetDemoMode = () => {
    const fresh = createDemoWorkspaceState();
    setDemoState(fresh);
    setDemoStaff([]);
    setDemoShifts([]);
    setDemoAuditLogs([]);
    setStaffSession(null);
    setShowStaffLogin(false);
    setStaffLoginNotice(null);
    setBannerError(null);
    setSyncNotice(null);
    void (async () => {
      await replaceOutboxForWorkspace(DEMO_OWNER_ID, []);
      setOutboxItems([]);
      await saveWorkspaceSnapshot({
        workspaceId: DEMO_OWNER_ID,
        savedAtIso: new Date().toISOString(),
        profile: fresh.profile,
        products: fresh.products,
        movements: fresh.movements,
        customers: fresh.customers,
        loyaltyTransactions: fresh.loyaltyTransactions,
        suppliers: fresh.suppliers,
        purchases: fresh.purchases,
        supplierPayments: fresh.supplierPayments,
        posSales: fresh.posSales,
        refunds: fresh.refunds,
        transactions: fresh.transactions,
        invoices: fresh.invoices,
        shifts: [],
      });
      broadcastSyncMessage('snapshot_updated', DEMO_OWNER_ID);
    })();
  };

  const exitDemoMode = () => {
    setDemoMode(false);
    setDemoState(null);
    setDemoStaff([]);
    setDemoShifts([]);
    setDemoAuditLogs([]);
    setStaffSession(null);
    setShowStaffLogin(false);
    setStaffLoginNotice(null);
    setBannerError(null);
    setSyncNotice(null);
    setActiveSection('overview');
    setMobileMenuOpen(false);
    try {
      window.localStorage.removeItem('dukaan_demo_active');
    } catch {
      // ignore
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  // Initialize local offline auth status (zero external auth requests)
  useEffect(() => {
    let active = true;
    void fetchLocalAuthStatus()
      .then((status) => {
        if (!active) return;
        if (status) {
          setLocalAuthStatus({
            hasOwner: Boolean(status.hasOwner),
            ownerUsername: status.ownerUsername,
          });
          setAuthModalMode(status.hasOwner ? 'login' : 'register');
        }
      })
      .finally(() => {
        if (active) setAuthReady(true);
      });
    return () => {
      active = false;
    };
  }, []);

  // Track user activity & enforce automatic idle/absolute session expiration
  useEffect(() => {
    if (!localAuthSession) return;
    const bump = () => {
      lastActivityRef.current = Date.now();
    };
    const events = ['mousemove', 'keydown', 'click', 'touchstart'] as const;
    events.forEach((ev) => window.addEventListener(ev, bump, { passive: true }));
    const timer = window.setInterval(async () => {
      const idleMs = (localAuthSession.sessionIdleMinutes ?? 30) * 60 * 1000;
      const idleExpired = Date.now() - lastActivityRef.current > idleMs;
      const absExpired = localAuthSession.expiresAtIso
        ? Date.now() > Date.parse(localAuthSession.expiresAtIso)
        : false;
      if (idleExpired || absExpired) {
        if (user) {
          await flushLocalWorkspaceNow(user.uid).catch(() => {});
        }
        await logoutOnServer(localAuthSession.token);
        setLocalDbSessionToken(null);
        setLocalAuthSession(null);
        setStaffSession(null);
        setUser(null);
        setAuthError(
          idleExpired
            ? 'Your session timed out due to inactivity. Please sign in again.'
            : 'Your session has expired. Please sign in again.'
        );
        setAuthModalMode('login');
        setAuthModalOpen(true);
        return;
      }
      // Periodically verify token validity & active status against SQLite backend
      const verified = await verifyLocalAuthSession(localAuthSession.token);
      if (!verified) {
        setLocalDbSessionToken(null);
        setLocalAuthSession(null);
        setStaffSession(null);
        setUser(null);
        setAuthError('Your account was updated or session expired. Please sign in again.');
        setAuthModalMode('login');
        setAuthModalOpen(true);
      }
    }, 30_000);
    return () => {
      events.forEach((ev) => window.removeEventListener(ev, bump));
      window.clearInterval(timer);
    };
  }, [localAuthSession, user]);

  useEffect(() => {
    if (!authReady || !user) {
      setProfile(null);
      setProfileChecked(false);
      setNeedsOnboarding(false);
      setProducts([]);
      setMovements([]);
      setCustomers([]);
      setLoyaltyTransactions([]);
      setSuppliers([]);
      setPurchases([]);
      setSupplierPayments([]);
      setPosSales([]);
      setRefunds([]);
      setRefundPrefillCode('');
      setTransactions([]);
      setInvoices([]);
      setAiRecords([]);
      setStaffAccounts([]);
      setShifts([]);
      setAuditLogs([]);
      setStaffSession(null);
      setShowStaffLogin(false);
      setDataLoading(false);
      return;
    }

    const uid = user.uid;
    let cancelled = false;
    setDataLoading(true);
    setProfileChecked(false);
    setNeedsOnboarding(false);
    setBannerError(null);

    let unsubs: (() => void)[] = [];

    const attachListeners = () => {
      if (cancelled || unsubs.length > 0) return;
      const listen = <T extends { createdAt?: { toMillis?: () => number } }>(
        subPath: string,
        maxDocs: number,
        setter: (items: T[]) => void,
        isPrimary = false
      ) => {
        const fullPath = `users/${uid}/${subPath}`;
        const q = query(collection(db, fullPath), where('ownerId', '==', uid), limit(maxDocs));
        return onSnapshot(q, (snap) => {
          const items = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Record<string, unknown>),
          })) as unknown as T[];
          setter(sortByCreatedDesc(items));
          if (isPrimary) setDataLoading(false);
        });
      };

      unsubs = [
        listen<ProductRecord>('products', 500, setProducts),
        listen<InventoryMovementRecord>('inventoryMovements', 500, setMovements),
        listen<CustomerRecord>('customers', 500, setCustomers),
        listen<LoyaltyTransactionRecord>('loyaltyTransactions', 500, setLoyaltyTransactions),
        listen<SupplierRecord>('suppliers', 300, setSuppliers),
        listen<PurchaseRecord>('purchases', 300, setPurchases),
        listen<SupplierPaymentRecord>('supplierPayments', 300, setSupplierPayments),
        listen<PosSaleRecord>('posSales', 500, setPosSales),
        listen<RefundRecord>('refunds', 300, setRefunds),
        listen<TransactionRecord>('transactions', 500, setTransactions, true),
        listen<InvoiceRecord>('invoices', 300, setInvoices),
        listen<AiRecord>('aiRecords', 200, setAiRecords),
        listen<StaffAccountRecord>('staff', 200, setStaffAccounts),
        listen<ShiftRecord>('shifts', 300, setShifts),
        listen<AuditLogRecord>('auditLogs', 300, setAuditLogs),
      ];
    };

    const ensureProfile = async () => {
      try {
        await hydrateLocalWorkspace(uid, localAuthSession?.token ?? null);
        await refreshOutboxFromDb(uid);
        const snap = await getDoc(doc(db, 'users', uid));
        if (cancelled) return;
        if (snap.exists()) {
          const data = snap.data() as ShopProfile;
          setProfile(data);
          setNeedsOnboarding(data.onboardingCompleted === false);
        } else {
          setProfile(null);
          // Only owner goes through initial shop onboarding
          setNeedsOnboarding(user.role === 'owner');
        }
        attachListeners();
      } catch (err) {
        if (!cancelled) {
          setBannerError(
            err instanceof Error ? err.message : 'Could not load encrypted local workspace.'
          );
        }
      } finally {
        if (!cancelled) {
          setDataLoading(false);
          setProfileChecked(true);
        }
      }
    };

    void ensureProfile();

    return () => {
      cancelled = true;
      unsubs.forEach((u) => u());
    };
  }, [authReady, user, localAuthSession?.token]);

  const applyAuthenticatedSession = (session: LocalAuthSession) => {
    lastActivityRef.current = Date.now();
    setLocalDbSessionToken(session.token);
    setLocalAuthSession(session);
    const appUser: LocalAppUser = {
      uid: session.user.ownerId,
      ownerId: session.user.ownerId,
      displayName: session.user.name,
      email: session.user.email || '',
      username: session.user.username,
      role: session.user.role,
    };
    setUser(appUser);
    if (session.user.role !== 'owner') {
      const nextStaff: ActiveStaffSession = {
        token: session.token,
        staffId: session.user.id,
        ownerId: session.user.ownerId,
        employeeCode: session.user.employeeCode || 'EMP-0000',
        name: session.user.name,
        username: session.user.username,
        contactPhone: session.user.contactPhone,
        assignedBranch: session.user.assignedBranch,
        shiftTiming: session.user.shiftTiming,
        profileCompleted: session.user.profileCompleted !== false,
        role: session.user.role,
        permissions: session.user.permissions,
        passwordVersion: session.user.passwordVersion,
        loginTime: session.loginTime,
      };
      setStaffSession(nextStaff);
      setActiveSection(
        getFirstAllowedSection({
          kind: 'staff',
          id: nextStaff.staffId,
          employeeCode: nextStaff.employeeCode,
          name: nextStaff.name,
          username: nextStaff.username,
          role: nextStaff.role,
          permissions: nextStaff.permissions,
        })
      );
    } else {
      setStaffSession(null);
      setActiveSection('overview');
    }
    setLocalAuthStatus({
      hasOwner: true,
      ownerUsername:
        session.user.role === 'owner' ? session.user.username : localAuthStatus.ownerUsername,
    });
    setAuthModalOpen(false);
    setAuthError(null);
    setBannerError(null);
  };

  const handleOpenSignIn = () => {
    setAuthError(null);
    setAuthModalMode(localAuthStatus.hasOwner ? 'login' : 'register');
    setAuthModalOpen(true);
  };

  const handleOpenRegister = () => {
    setAuthError(null);
    setAuthModalMode('register');
    setAuthModalOpen(true);
  };

  const handleBuiltInSignIn = async (payload: AuthSignInPayload) => {
    setAuthError(null);
    setSigningIn(true);
    try {
      const session = await loginOnServer(payload);
      applyAuthenticatedSession(session);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Invalid username or password.';
      setAuthError(msg);
      throw err;
    } finally {
      setSigningIn(false);
    }
  };

  const handleRegisterOwner = async (payload: AuthRegisterOwnerPayload) => {
    setAuthError(null);
    setSigningIn(true);
    try {
      const session = await registerOwnerOnServer(payload);
      applyAuthenticatedSession(session);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not create owner account.';
      setAuthError(msg);
      throw err;
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    try {
      if (user) {
        await flushLocalWorkspaceNow(user.uid).catch(() => {});
      }
      if (localAuthSession?.token) {
        await logoutOnServer(localAuthSession.token);
      }
      setLocalDbSessionToken(null);
      setLocalAuthSession(null);
      setStaffSession(null);
      setShowStaffLogin(false);
      setUser(null);
      setActiveSection('overview');
      setMobileMenuOpen(false);
    } catch (err) {
      setBannerError(err instanceof Error ? `Sign-out failed: ${err.message}` : 'Could not sign out right now.');
    }
  };

  const currentActor: ActiveActor | null = demoMode
    ? staffSession
      ? {
          kind: 'staff',
          id: staffSession.staffId,
          employeeCode: resolveEmployeeCode(
            staffSession.employeeCode,
            staffSession.role,
            staffSession.staffId
          ),
          name: staffSession.name,
          username: staffSession.username,
          contactPhone: staffSession.contactPhone,
          assignedBranch: staffSession.assignedBranch,
          shiftTiming: staffSession.shiftTiming,
          profileCompleted: staffSession.profileCompleted,
          role: staffSession.role,
          permissions: staffSession.permissions,
        }
      : {
          kind: 'owner',
          id: DEMO_OWNER_ID,
          employeeCode: 'OWNER',
          name: demoState?.profile.displayName || demoState?.profile.shopName || 'Shop Owner',
          username: 'owner',
          assignedBranch: demoState?.profile.shopName || 'Main Branch',
          profileCompleted: true,
          role: 'owner',
          permissions: OWNER_PERMISSIONS,
        }
    : user
      ? staffSession
        ? {
            kind: 'staff',
            id: staffSession.staffId,
            employeeCode: resolveEmployeeCode(
              staffSession.employeeCode,
              staffSession.role,
              staffSession.staffId
            ),
            name: staffSession.name,
            username: staffSession.username,
            contactPhone: staffSession.contactPhone,
            assignedBranch: staffSession.assignedBranch,
            shiftTiming: staffSession.shiftTiming,
            profileCompleted: staffSession.profileCompleted,
            role: staffSession.role,
            permissions: staffSession.permissions,
          }
        : {
            kind: 'owner',
            id: user.uid,
            employeeCode: 'OWNER',
            name: profile?.displayName || user.displayName || profile?.shopName || 'Shop Owner',
            username: 'owner',
            assignedBranch: profile?.shopName || 'Main Branch',
            profileCompleted: true,
            role: 'owner',
            permissions: OWNER_PERMISSIONS,
          }
      : null;

  const liveOrDemoStaff = demoMode ? demoStaff : staffAccounts;
  const liveOrDemoShifts = demoMode ? demoShifts : shifts;
  const liveOrDemoAudit = demoMode ? demoAuditLogs : auditLogs;

  // Keep in-memory staff session synchronized with live account status & permission updates
  useEffect(() => {
    if (!staffSession) return;
    const match = liveOrDemoStaff.find((s) => s.id === staffSession.staffId);
    if (!match) return;
    if (!match.active || match.passwordVersion !== staffSession.passwordVersion) {
      setStaffSession(null);
      setStaffLoginNotice(
        !match.active
          ? 'Your staff account has been deactivated by the shop owner.'
          : 'Your password was reset. Please sign in again.'
      );
      setShowStaffLogin(true);
      return;
    }
    const nextCode = resolveEmployeeCode(match.employeeCode, match.role, match.id);
    const nextCompleted = Boolean(match.profileCompleted);
    const permsChanged =
      JSON.stringify(match.permissions) !== JSON.stringify(staffSession.permissions) ||
      match.role !== staffSession.role ||
      match.name !== staffSession.name ||
      (match.contactPhone || '') !== (staffSession.contactPhone || '') ||
      (match.assignedBranch || '') !== (staffSession.assignedBranch || '') ||
      (match.shiftTiming || '') !== (staffSession.shiftTiming || '') ||
      nextCode !== staffSession.employeeCode ||
      nextCompleted !== staffSession.profileCompleted;
    if (permsChanged) {
      setStaffSession((prev) =>
        prev
          ? {
              ...prev,
              employeeCode: nextCode,
              name: match.name,
              contactPhone: match.contactPhone,
              assignedBranch: match.assignedBranch,
              shiftTiming: match.shiftTiming,
              profileCompleted: nextCompleted,
              role: match.role,
              permissions: match.permissions,
            }
          : prev
      );
    }
  }, [liveOrDemoStaff, staffSession]);

  // Enforce role permissions on active section changes
  useEffect(() => {
    if (!currentActor) return;
    if (!canActorAccessSection(currentActor, activeSection)) {
      setActiveSection(getFirstAllowedSection(currentActor));
    }
  }, [currentActor, activeSection]);

  const navigate = (section: NavSection) => {
    if (currentActor && !canActorAccessSection(currentActor, section)) {
      setBannerError('You do not have permission to open that section.');
      return;
    }
    setActiveSection(section);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const throwFriendly = (err: unknown, _op: OperationTypeValue, _path: string): never => {
    throw new Error(err instanceof Error ? err.message : 'Local database operation failed.');
  };

  // --- Profile & Onboarding ---
  const saveShopProfile = async (updates: ShopProfileUpdatePayload | OnboardingPayload) => {
    if (demoMode && demoState) {
      setDemoState((prev) =>
        prev
          ? {
              ...prev,
              profile: {
                ...prev.profile,
                displayName: updates.displayName.trim().slice(0, LIMITS.displayNameMax),
                shopName: updates.shopName.trim().slice(0, LIMITS.shopNameMax),
                businessType: updates.businessType,
                city: updates.city.trim().slice(0, LIMITS.cityMax),
                address: updates.address.trim().slice(0, LIMITS.addressMax),
                phone: updates.phone.trim().slice(0, LIMITS.phoneMax),
                currency: updates.currency,
                defaultLanguage: updates.defaultLanguage,
                deliveryNote: updates.deliveryNote.trim().slice(0, LIMITS.deliveryNoteMax),
                ntnNumber: updates.ntnNumber.trim().slice(0, LIMITS.ntnNumberMax),
                logoDataUrl: isValidLogoDataUrl(updates.logoDataUrl) ? updates.logoDataUrl : '',
                taxRatePercent: updates.taxRatePercent,
                ...('salesTaxRatePercent' in updates
                  ? { salesTaxRatePercent: updates.salesTaxRatePercent ?? 0 }
                  : {}),
                ...('posServiceChargeEnabled' in updates
                  ? {
                      posServiceChargeEnabled: Boolean(updates.posServiceChargeEnabled),
                      posServiceChargeLabel: (updates.posServiceChargeLabel ?? '')
                        .trim()
                        .slice(0, LIMITS.posServiceChargeLabelMax),
                      posServiceChargePkr: updates.posServiceChargePkr ?? 0,
                    }
                  : {}),
                allowNegativeStock: updates.allowNegativeStock,
                receiptFooter: updates.receiptFooter.trim().slice(0, LIMITS.receiptFooterMax),
                onboardingCompleted: true,
                ...('loyaltyEnabled' in updates
                  ? {
                      loyaltyEnabled: Boolean(updates.loyaltyEnabled),
                      loyaltyPointsPer100Pkr: updates.loyaltyPointsPer100Pkr ?? 1,
                      loyaltyPointValuePkr: updates.loyaltyPointValuePkr ?? 1,
                    }
                  : {}),
              },
            }
          : prev
      );
      return;
    }
    if (!user) return;
    const path = `users/${user.uid}`;
    const docRef = doc(db, 'users', user.uid);
    const safeEmail = (user.email || '').slice(0, LIMITS.emailMax);
    const cleanUpdates: Record<string, unknown> = {
      displayName: updates.displayName.trim().slice(0, LIMITS.displayNameMax),
      shopName: updates.shopName.trim().slice(0, LIMITS.shopNameMax),
      businessType: updates.businessType,
      city: updates.city.trim().slice(0, LIMITS.cityMax),
      address: updates.address.trim().slice(0, LIMITS.addressMax),
      phone: updates.phone.trim().slice(0, LIMITS.phoneMax),
      currency: updates.currency,
      defaultLanguage: updates.defaultLanguage,
      deliveryNote: updates.deliveryNote.trim().slice(0, LIMITS.deliveryNoteMax),
      ntnNumber: updates.ntnNumber.trim().slice(0, LIMITS.ntnNumberMax),
      logoDataUrl: isValidLogoDataUrl(updates.logoDataUrl) ? updates.logoDataUrl : '',
      taxRatePercent: updates.taxRatePercent,
      allowNegativeStock: updates.allowNegativeStock,
      receiptFooter: updates.receiptFooter.trim().slice(0, LIMITS.receiptFooterMax),
      onboardingCompleted: updates.onboardingCompleted ?? true,
    };
    if ('salesTaxRatePercent' in updates) {
      cleanUpdates.salesTaxRatePercent = updates.salesTaxRatePercent ?? 0;
    }
    if ('posServiceChargeEnabled' in updates) {
      cleanUpdates.posServiceChargeEnabled = Boolean(updates.posServiceChargeEnabled);
      cleanUpdates.posServiceChargeLabel = (updates.posServiceChargeLabel ?? '')
        .trim()
        .slice(0, LIMITS.posServiceChargeLabelMax);
      cleanUpdates.posServiceChargePkr = updates.posServiceChargePkr ?? 0;
    }
    if ('loyaltyEnabled' in updates) {
      cleanUpdates.loyaltyEnabled = Boolean(updates.loyaltyEnabled);
      cleanUpdates.loyaltyPointsPer100Pkr = updates.loyaltyPointsPer100Pkr ?? 1;
      cleanUpdates.loyaltyPointValuePkr = updates.loyaltyPointValuePkr ?? 1;
    }

    let isExisting = false;
    try {
      const snap = await getDoc(docRef);
      isExisting = snap.exists();
      if (isExisting) {
        await updateDoc(docRef, {
          ...cleanUpdates,
          email: safeEmail,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(docRef, {
          ownerId: user.uid,
          ...cleanUpdates,
          email: safeEmail,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      setProfile((prev) =>
        prev
          ? { ...prev, ...cleanUpdates, email: safeEmail }
          : ({ ownerId: user.uid, email: safeEmail, ...cleanUpdates } as ShopProfile)
      );
      setNeedsOnboarding(false);
    } catch (err) {
      throwFriendly(err, isExisting ? OperationType.UPDATE : OperationType.CREATE, path);
    }
  };

  // --- Safe Local Account Deletion (Requires Owner Password Verification) ---
  const deleteBusinessAccount = async (currentPassword: string) => {
    if (!user || !localAuthSession || demoMode) return;
    const uid = user.uid;
    await deleteLocalAuthOwnerAccount({
      token: localAuthSession.token,
      currentPassword,
    });
    const deletableCollections = [
      'products',
      'customers',
      'suppliers',
      'transactions',
      'invoices',
      'aiRecords',
      'staff',
      'shifts',
    ];
    for (const colName of deletableCollections) {
      const snap = await getDocs(
        query(collection(db, 'users', uid, colName), where('ownerId', '==', uid), limit(500))
      );
      if (snap.empty) continue;
      const batch = writeBatch(db);
      snap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
    await deleteDoc(doc(db, 'users', uid));
    await flushLocalWorkspaceNow(uid).catch(() => {});
    setLocalDbSessionToken(null);
    setLocalAuthSession(null);
    setUser(null);
    setLocalAuthStatus({ hasOwner: false });
    setActiveSection('overview');
    setMobileMenuOpen(false);
  };

  // --- Products (atomic create with opening stock movement) ---
  const createProduct = async (product: {
    id: string;
    name: string;
    sku: string;
    barcode: string;
    qrCode: string;
    category: string;
    purchasePricePkr: number;
    sellingPricePkr: number;
    quantity: number;
    lowStockThreshold: number;
    imageUrl?: string;
    description?: string;
  }) => {
    if (demoMode) {
      const movId = generateDocId('demo_mov');
      setDemoState((prev) =>
        prev
          ? {
              ...prev,
              products: [{ ownerId: DEMO_OWNER_ID, ...product }, ...prev.products],
              movements: [
                {
                  id: movId,
                  ownerId: DEMO_OWNER_ID,
                  productId: product.id,
                  productName: product.name,
                  sku: product.sku,
                  changeType: 'initial',
                  quantityChange: product.quantity,
                  previousQuantity: 0,
                  newQuantity: product.quantity,
                  referenceId: 'DEMO-OPENING',
                  note: 'Opening stock (Demo Mode)',
                },
                ...prev.movements,
              ],
            }
          : prev
      );
      return;
    }
    if (!user) return;
    const uid = user.uid;
    const batch = writeBatch(db);
    const prdRef = doc(db, 'users', uid, 'products', product.id);
    const prdData: Record<string, unknown> = {
      ownerId: uid,
      name: product.name,
      sku: product.sku,
      barcode: product.barcode,
      qrCode: product.qrCode,
      category: product.category,
      purchasePricePkr: product.purchasePricePkr,
      sellingPricePkr: product.sellingPricePkr,
      quantity: product.quantity,
      lowStockThreshold: product.lowStockThreshold,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (product.imageUrl) prdData.imageUrl = product.imageUrl;
    if (product.description) prdData.description = product.description.slice(0, LIMITS.productDescriptionMax);
    batch.set(prdRef, prdData);

    const movId = generateDocId('mov');
    batch.set(doc(db, 'users', uid, 'inventoryMovements', movId), {
      ownerId: uid,
      productId: product.id,
      productName: product.name,
      sku: product.sku,
      changeType: 'initial',
      quantityChange: product.quantity,
      previousQuantity: 0,
      newQuantity: product.quantity,
      referenceId: 'OPENING',
      note: 'Opening stock on product creation',
      createdAt: serverTimestamp(),
    });

    try {
      await batch.commit();
    } catch (err) {
      throwFriendly(err, OperationType.WRITE, `users/${uid}/products/${product.id}`);
    }
  };

  const updateProduct = async (
    id: string,
    updates: {
      name: string;
      sku: string;
      barcode: string;
      qrCode: string;
      category: string;
      purchasePricePkr: number;
      sellingPricePkr: number;
      quantity: number;
      lowStockThreshold: number;
      imageUrl?: string;
      description?: string;
    }
  ) => {
    if (demoMode) {
      setDemoState((prev) => {
        if (!prev) return prev;
        const existing = prev.products.find((p) => p.id === id);
        const nextProducts = prev.products.map((p) =>
          p.id === id ? { ...p, ...updates } : p
        );
        const nextMovements =
          existing && existing.quantity !== updates.quantity
            ? [
                {
                  id: generateDocId('demo_mov'),
                  ownerId: DEMO_OWNER_ID,
                  productId: id,
                  productName: updates.name,
                  sku: updates.sku,
                  changeType: 'adjustment' as const,
                  quantityChange: updates.quantity - existing.quantity,
                  previousQuantity: existing.quantity,
                  newQuantity: updates.quantity,
                  referenceId: 'DEMO-EDIT',
                  note: 'Quantity updated (Demo Mode)',
                },
                ...prev.movements,
              ]
            : prev.movements;
        return { ...prev, products: nextProducts, movements: nextMovements };
      });
      return;
    }
    if (!user) return;
    const path = `users/${user.uid}/products/${id}`;
    const existing = products.find((p) => p.id === id);
    const batch = writeBatch(db);
    const payload: Record<string, unknown> = {
      name: updates.name,
      sku: updates.sku,
      barcode: updates.barcode,
      qrCode: updates.qrCode,
      category: updates.category,
      purchasePricePkr: updates.purchasePricePkr,
      sellingPricePkr: updates.sellingPricePkr,
      quantity: updates.quantity,
      lowStockThreshold: updates.lowStockThreshold,
      updatedAt: serverTimestamp(),
    };
    if (updates.imageUrl !== undefined) payload.imageUrl = updates.imageUrl;
    if (updates.description !== undefined) {
      payload.description = updates.description.slice(0, LIMITS.productDescriptionMax);
    }
    batch.update(doc(db, 'users', user.uid, 'products', id), payload);

    if (existing && existing.quantity !== updates.quantity) {
      const movId = generateDocId('mov');
      batch.set(doc(db, 'users', user.uid, 'inventoryMovements', movId), {
        ownerId: user.uid,
        productId: id,
        productName: updates.name,
        sku: updates.sku,
        changeType: 'adjustment',
        quantityChange: updates.quantity - existing.quantity,
        previousQuantity: existing.quantity,
        newQuantity: updates.quantity,
        referenceId: 'EDIT',
        note: 'Quantity updated via product edit',
        createdAt: serverTimestamp(),
      });
    }

    try {
      await batch.commit();
    } catch (err) {
      throwFriendly(err, OperationType.UPDATE, path);
    }
  };

  const deleteProduct = async (id: string) => {
    if (demoMode) {
      setDemoState((prev) =>
        prev ? { ...prev, products: prev.products.filter((p) => p.id !== id) } : prev
      );
      return;
    }
    if (!user) return;
    const path = `users/${user.uid}/products/${id}`;
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'products', id));
    } catch (err) {
      throwFriendly(err, OperationType.DELETE, path);
    }
  };

  // --- Inventory Adjustment (atomic transaction) ---
  const adjustStock = async (params: {
    product: ProductRecord;
    changeType: 'restock' | 'adjustment' | 'return';
    delta: number;
    note: string;
  }) => {
    if (!Number.isFinite(params.delta) || params.delta === 0 || Math.abs(params.delta) > 100000) {
      throw new Error('Quantity change must be between -100,000 and 100,000 (excluding 0).');
    }
    if (demoMode && demoState) {
      const target = demoState.products.find((p) => p.id === params.product.id);
      if (!target) throw new Error('Product no longer exists.');
      const nextQty = target.quantity + params.delta;
      if (nextQty < 0 && !demoState.profile.allowNegativeStock) {
        throw new Error('Stock cannot go below zero.');
      }
      if (nextQty < -100000 || nextQty > 1000000) {
        throw new Error('Resulting stock must be between -100,000 and 1,000,000.');
      }
      setDemoState((prev) =>
        prev
          ? {
              ...prev,
              products: prev.products.map((p) =>
                p.id === target.id ? { ...p, quantity: nextQty } : p
              ),
              movements: [
                {
                  id: generateDocId('demo_mov'),
                  ownerId: DEMO_OWNER_ID,
                  productId: target.id,
                  productName: target.name,
                  sku: target.sku,
                  changeType: params.changeType,
                  quantityChange: params.delta,
                  previousQuantity: target.quantity,
                  newQuantity: nextQty,
                  referenceId: `DEMO-${params.changeType.toUpperCase()}`,
                  note: params.note || `${params.changeType} update (Demo Mode)`,
                },
                ...prev.movements,
              ],
            }
          : prev
      );
      return;
    }
    if (!user) return;
    const uid = user.uid;
    const prdRef = doc(db, 'users', uid, 'products', params.product.id);
    const movId = generateDocId('mov');
    const movRef = doc(db, 'users', uid, 'inventoryMovements', movId);

    if (!Number.isFinite(params.delta) || params.delta === 0 || Math.abs(params.delta) > 100000) {
      throw new Error('Quantity change must be between -100,000 and 100,000 (excluding 0).');
    }

    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(prdRef);
        if (!snap.exists()) {
          throw new Error('Product no longer exists.');
        }
        const curQty = Number(snap.data().quantity ?? 0);
        const nextQty = curQty + params.delta;
        if (nextQty < 0 && !profile?.allowNegativeStock) {
          throw new Error('Stock cannot go below zero.');
        }
        if (nextQty < -100000 || nextQty > 1000000) {
          throw new Error('Resulting stock must be between -100,000 and 1,000,000.');
        }
        tx.update(prdRef, { quantity: nextQty, updatedAt: serverTimestamp() });
        tx.set(movRef, {
          ownerId: uid,
          productId: params.product.id,
          productName: params.product.name,
          sku: params.product.sku,
          changeType: params.changeType,
          quantityChange: params.delta,
          previousQuantity: curQty,
          newQuantity: nextQty,
          referenceId: params.changeType.toUpperCase(),
          note: params.note || `${params.changeType} update`,
          createdAt: serverTimestamp(),
        });
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (
        msg.includes('below zero') ||
        msg.includes('longer exists') ||
        msg.includes('must be between')
      ) {
        throw err;
      }
      throwFriendly(err, OperationType.WRITE, `users/${uid}/products/${params.product.id}`);
    }
  };

  // --- Customers & Loyalty ---
  const createCustomer = async (payload: {
    name: string;
    phone: string;
    email?: string;
    notes: string;
  }) => {
    if (demoMode) {
      setDemoState((prev) =>
        prev
          ? {
              ...prev,
              customers: [
                {
                  id: generateDocId('demo_cust'),
                  ownerId: DEMO_OWNER_ID,
                  name: payload.name,
                  phone: payload.phone,
                  email: payload.email || '',
                  notes: payload.notes,
                  totalPurchasesPkr: 0,
                  purchaseCount: 0,
                  lastPurchaseDate: '',
                  loyaltyPoints: 0,
                  lifetimePointsEarned: 0,
                  lifetimePointsRedeemed: 0,
                },
                ...prev.customers,
              ],
            }
          : prev
      );
      return;
    }
    if (!user) return;
    const id = generateDocId('cust');
    const path = `users/${user.uid}/customers/${id}`;
    const docData: Record<string, unknown> = {
      ownerId: user.uid,
      name: payload.name,
      phone: payload.phone,
      notes: payload.notes,
      totalPurchasesPkr: 0,
      purchaseCount: 0,
      lastPurchaseDate: '',
      loyaltyPoints: 0,
      lifetimePointsEarned: 0,
      lifetimePointsRedeemed: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (payload.email) docData.email = payload.email;
    try {
      await setDoc(doc(db, 'users', user.uid, 'customers', id), docData);
    } catch (err) {
      throwFriendly(err, OperationType.CREATE, path);
    }
  };

  const updateCustomer = async (
    id: string,
    payload: { name: string; phone: string; email?: string; notes: string }
  ) => {
    if (demoMode) {
      setDemoState((prev) =>
        prev
          ? {
              ...prev,
              customers: prev.customers.map((c) => (c.id === id ? { ...c, ...payload } : c)),
            }
          : prev
      );
      return;
    }
    if (!user) return;
    const path = `users/${user.uid}/customers/${id}`;
    try {
      await updateDoc(doc(db, 'users', user.uid, 'customers', id), {
        name: payload.name,
        phone: payload.phone,
        email: payload.email ?? '',
        notes: payload.notes,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      throwFriendly(err, OperationType.UPDATE, path);
    }
  };

  const deleteCustomer = async (id: string) => {
    if (demoMode) {
      setDemoState((prev) =>
        prev ? { ...prev, customers: prev.customers.filter((c) => c.id !== id) } : prev
      );
      return;
    }
    if (!user) return;
    const path = `users/${user.uid}/customers/${id}`;
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'customers', id));
    } catch (err) {
      throwFriendly(err, OperationType.DELETE, path);
    }
  };

  const adjustLoyaltyPoints = async (params: {
    customer: CustomerRecord;
    pointsDelta: number;
    note: string;
  }) => {
    const delta = Math.trunc(params.pointsDelta);
    if (!Number.isFinite(delta) || delta === 0) {
      throw new Error('Points change must be a non-zero integer.');
    }
    const today = todayIsoDate();
    if (demoMode) {
      setDemoState((prev) => {
        if (!prev) return prev;
        const target = prev.customers.find((c) => c.id === params.customer.id);
        if (!target) return prev;
        const current = Math.max(0, Math.floor(target.loyaltyPoints ?? 0));
        const nextBal = current + delta;
        if (nextBal < 0) {
          throw new Error(`Insufficient points balance (${current} pts).`);
        }
        return {
          ...prev,
          customers: prev.customers.map((c) =>
            c.id === target.id
              ? {
                  ...c,
                  loyaltyPoints: nextBal,
                  lifetimePointsEarned: (c.lifetimePointsEarned ?? 0) + (delta > 0 ? delta : 0),
                  lifetimePointsRedeemed:
                    (c.lifetimePointsRedeemed ?? 0) + (delta < 0 ? Math.abs(delta) : 0),
                }
              : c
          ),
          loyaltyTransactions: [
            {
              id: generateDocId('demo_loy'),
              ownerId: DEMO_OWNER_ID,
              customerId: target.id,
              customerName: target.name,
              type: delta > 0 ? 'adjust' : 'redeem',
              pointsDelta: delta,
              balanceAfter: nextBal,
              referenceId: 'DEMO-MANUAL',
              note: params.note.slice(0, 300),
              date: today,
            },
            ...prev.loyaltyTransactions,
          ],
        };
      });
      return;
    }
    if (!user) return;
    const uid = user.uid;
    const custRef = doc(db, 'users', uid, 'customers', params.customer.id);
    const loyId = generateDocId('loy');
    const loyRef = doc(db, 'users', uid, 'loyaltyTransactions', loyId);
    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(custRef);
        if (!snap.exists()) throw new Error('Customer record not found.');
        const data = snap.data();
        const current = Math.max(0, Math.floor(Number(data.loyaltyPoints ?? 0)));
        const nextBal = current + delta;
        if (nextBal < 0) {
          throw new Error(`Insufficient points balance (${current} pts available).`);
        }
        tx.update(custRef, {
          loyaltyPoints: nextBal,
          lifetimePointsEarned: Number(data.lifetimePointsEarned ?? 0) + (delta > 0 ? delta : 0),
          lifetimePointsRedeemed:
            Number(data.lifetimePointsRedeemed ?? 0) + (delta < 0 ? Math.abs(delta) : 0),
          updatedAt: serverTimestamp(),
        });
        tx.set(loyRef, {
          ownerId: uid,
          customerId: params.customer.id,
          customerName: String(data.name || params.customer.name).slice(0, LIMITS.customerNameMax),
          type: delta > 0 ? 'adjust' : 'redeem',
          pointsDelta: delta,
          balanceAfter: nextBal,
          referenceId: 'MANUAL',
          note: params.note.slice(0, 300),
          date: today,
          createdAt: serverTimestamp(),
        });
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('Insufficient points') || msg.includes('not found')) throw err;
      throwFriendly(err, OperationType.WRITE, `users/${uid}/loyaltyTransactions/${loyId}`);
    }
  };

  // --- Suppliers & Purchases ---
  const createSupplier = async (payload: SupplierFormPayload) => {
    if (demoMode) {
      setDemoState((prev) =>
        prev
          ? {
              ...prev,
              suppliers: [
                {
                  id: generateDocId('demo_sup'),
                  ownerId: DEMO_OWNER_ID,
                  ...payload,
                  archived: false,
                },
                ...prev.suppliers,
              ],
            }
          : prev
      );
      return;
    }
    if (!user) return;
    const id = generateDocId('sup');
    const path = `users/${user.uid}/suppliers/${id}`;
    try {
      await setDoc(doc(db, 'users', user.uid, 'suppliers', id), {
        ownerId: user.uid,
        name: payload.name,
        businessName: payload.businessName,
        phone: payload.phone,
        address: payload.address,
        notes: payload.notes,
        archived: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      throwFriendly(err, OperationType.CREATE, path);
    }
  };

  const updateSupplier = async (id: string, payload: SupplierFormPayload) => {
    if (demoMode) {
      setDemoState((prev) =>
        prev
          ? {
              ...prev,
              suppliers: prev.suppliers.map((s) => (s.id === id ? { ...s, ...payload } : s)),
            }
          : prev
      );
      return;
    }
    if (!user) return;
    const path = `users/${user.uid}/suppliers/${id}`;
    try {
      await updateDoc(doc(db, 'users', user.uid, 'suppliers', id), {
        name: payload.name,
        businessName: payload.businessName,
        phone: payload.phone,
        address: payload.address,
        notes: payload.notes,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      throwFriendly(err, OperationType.UPDATE, path);
    }
  };

  const toggleArchiveSupplier = async (supplier: SupplierRecord, archived: boolean) => {
    if (demoMode) {
      setDemoState((prev) =>
        prev
          ? {
              ...prev,
              suppliers: prev.suppliers.map((s) =>
                s.id === supplier.id ? { ...s, archived } : s
              ),
            }
          : prev
      );
      return;
    }
    if (!user) return;
    const path = `users/${user.uid}/suppliers/${supplier.id}`;
    try {
      await updateDoc(doc(db, 'users', user.uid, 'suppliers', supplier.id), {
        archived,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      throwFriendly(err, OperationType.UPDATE, path);
    }
  };

  const createPurchase = async (payload: CreatePurchasePayload): Promise<PurchaseRecord> => {
    const poId = payload.clientRequestId;
    if (demoMode && demoState) {
      const existing = demoState.purchases.find((p) => p.clientRequestId === poId);
      if (existing) return existing;
      const saved: PurchaseRecord = {
        id: poId,
        ownerId: DEMO_OWNER_ID,
        supplierId: payload.supplierId,
        supplierName: payload.supplierName,
        referenceNumber: payload.referenceNumber,
        clientRequestId: poId,
        items: payload.items,
        totalPkr: payload.totalPkr,
        status: payload.status,
        date: payload.date,
        notes: payload.notes,
      };
      setDemoState((prev) => {
        if (!prev) return prev;
        let nextProducts = prev.products;
        let nextMovements = prev.movements;
        if (payload.status === 'confirmed') {
          const addedMovs: InventoryMovementRecord[] = [];
          nextProducts = prev.products.map((p) => {
            const match = payload.items.find((it) => it.productId === p.id);
            if (!match) return p;
            const nextQty = p.quantity + match.quantity;
            const nextCost = computeWeightedAverageCost({
              existingQty: p.quantity,
              existingUnitCost: p.purchasePricePkr,
              incomingQty: match.quantity,
              incomingUnitCost: match.unitCostPkr,
            });
            addedMovs.push({
              id: generateDocId('demo_mov'),
              ownerId: DEMO_OWNER_ID,
              productId: p.id,
              productName: p.name,
              sku: p.sku,
              changeType: 'purchase',
              quantityChange: match.quantity,
              previousQuantity: p.quantity,
              newQuantity: nextQty,
              referenceId: payload.referenceNumber,
              note: `Demo purchase from ${payload.supplierName}`,
            });
            return { ...p, quantity: nextQty, purchasePricePkr: nextCost };
          });
          nextMovements = [...addedMovs, ...prev.movements];
        }
        return {
          ...prev,
          products: nextProducts,
          movements: nextMovements,
          purchases: [saved, ...prev.purchases],
        };
      });
      return saved;
    }

    if (!user) throw new Error('You must be signed in to save a purchase.');
    const uid = user.uid;
    const poRef = doc(db, 'users', uid, 'purchases', poId);
    let existingPo: PurchaseRecord | null = null;
    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(poRef);
        if (snap.exists()) {
          existingPo = { id: snap.id, ...(snap.data() as Omit<PurchaseRecord, 'id'>) };
          return;
        }
        if (payload.status === 'confirmed') {
          const prodUpdates: {
            ref: ReturnType<typeof doc>;
            curQty: number;
            curCost: number;
            item: PurchaseRecord['items'][number];
          }[] = [];
          for (const item of payload.items) {
            const pRef = doc(db, 'users', uid, 'products', item.productId);
            const pSnap = await tx.get(pRef);
            if (!pSnap.exists()) {
              throw new Error(`Product "${item.productName}" is no longer in your catalog.`);
            }
            prodUpdates.push({
              ref: pRef,
              curQty: Number(pSnap.data().quantity ?? 0),
              curCost: Number(pSnap.data().purchasePricePkr ?? 0),
              item,
            });
          }
          for (const entry of prodUpdates) {
            const nextQty = entry.curQty + entry.item.quantity;
            const nextCost = computeWeightedAverageCost({
              existingQty: entry.curQty,
              existingUnitCost: entry.curCost,
              incomingQty: entry.item.quantity,
              incomingUnitCost: entry.item.unitCostPkr,
            });
            tx.update(entry.ref, {
              quantity: nextQty,
              purchasePricePkr: nextCost,
              updatedAt: serverTimestamp(),
            });
            tx.set(doc(db, 'users', uid, 'inventoryMovements', generateDocId('mov')), {
              ownerId: uid,
              productId: entry.item.productId,
              productName: entry.item.productName,
              sku: entry.item.sku,
              changeType: 'purchase',
              quantityChange: entry.item.quantity,
              previousQuantity: entry.curQty,
              newQuantity: nextQty,
              referenceId: payload.referenceNumber,
              note: `Purchase confirmed (${payload.supplierName})`,
              createdAt: serverTimestamp(),
            });
          }
        }
        const poDoc: Record<string, unknown> = {
          ownerId: uid,
          supplierId: payload.supplierId,
          supplierName: payload.supplierName,
          referenceNumber: payload.referenceNumber,
          clientRequestId: poId,
          items: payload.items,
          totalPkr: payload.totalPkr,
          status: payload.status,
          date: payload.date,
          notes: payload.notes,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (payload.status === 'confirmed') poDoc.confirmedAt = serverTimestamp();
        tx.set(poRef, poDoc);
      });
      if (existingPo) return existingPo;
      return {
        id: poId,
        ownerId: uid,
        supplierId: payload.supplierId,
        supplierName: payload.supplierName,
        referenceNumber: payload.referenceNumber,
        clientRequestId: poId,
        items: payload.items,
        totalPkr: payload.totalPkr,
        status: payload.status,
        date: payload.date,
        notes: payload.notes,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('no longer in your catalog')) throw err;
      return throwFriendly(err, OperationType.WRITE, `users/${uid}/purchases/${poId}`);
    }
  };

  const confirmPurchase = async (purchase: PurchaseRecord) => {
    if (purchase.status !== 'draft') return;
    if (demoMode) {
      setDemoState((prev) => {
        if (!prev) return prev;
        const addedMovs: InventoryMovementRecord[] = [];
        const nextProducts = prev.products.map((p) => {
          const match = purchase.items.find((it) => it.productId === p.id);
          if (!match) return p;
          const nextQty = p.quantity + match.quantity;
          const nextCost = computeWeightedAverageCost({
            existingQty: p.quantity,
            existingUnitCost: p.purchasePricePkr,
            incomingQty: match.quantity,
            incomingUnitCost: match.unitCostPkr,
          });
          addedMovs.push({
            id: generateDocId('demo_mov'),
            ownerId: DEMO_OWNER_ID,
            productId: p.id,
            productName: p.name,
            sku: p.sku,
            changeType: 'purchase',
            quantityChange: match.quantity,
            previousQuantity: p.quantity,
            newQuantity: nextQty,
            referenceId: purchase.referenceNumber,
            note: `Demo purchase confirmed (${purchase.supplierName})`,
          });
          return { ...p, quantity: nextQty, purchasePricePkr: nextCost };
        });
        return {
          ...prev,
          products: nextProducts,
          movements: [...addedMovs, ...prev.movements],
          purchases: prev.purchases.map((p) =>
            p.id === purchase.id ? { ...p, status: 'confirmed' as const } : p
          ),
        };
      });
      return;
    }
    if (!user) return;
    const uid = user.uid;
    const poRef = doc(db, 'users', uid, 'purchases', purchase.id);
    try {
      await runTransaction(db, async (tx) => {
        const poSnap = await tx.get(poRef);
        if (!poSnap.exists()) throw new Error('Purchase order not found.');
        if (poSnap.data().status !== 'draft') return; // Duplicate-confirm guard

        const items = (poSnap.data().items as PurchaseRecord['items']) ?? [];
        const prodUpdates: {
          ref: ReturnType<typeof doc>;
          curQty: number;
          curCost: number;
          item: PurchaseRecord['items'][number];
        }[] = [];
        for (const item of items) {
          const pRef = doc(db, 'users', uid, 'products', item.productId);
          const pSnap = await tx.get(pRef);
          if (!pSnap.exists()) {
            throw new Error(`Product "${item.productName}" is no longer in your catalog.`);
          }
          prodUpdates.push({
            ref: pRef,
            curQty: Number(pSnap.data().quantity ?? 0),
            curCost: Number(pSnap.data().purchasePricePkr ?? 0),
            item,
          });
        }
        for (const entry of prodUpdates) {
          const nextQty = entry.curQty + entry.item.quantity;
          const nextCost = computeWeightedAverageCost({
            existingQty: entry.curQty,
            existingUnitCost: entry.curCost,
            incomingQty: entry.item.quantity,
            incomingUnitCost: entry.item.unitCostPkr,
          });
          tx.update(entry.ref, {
            quantity: nextQty,
            purchasePricePkr: nextCost,
            updatedAt: serverTimestamp(),
          });
          tx.set(doc(db, 'users', uid, 'inventoryMovements', generateDocId('mov')), {
            ownerId: uid,
            productId: entry.item.productId,
            productName: entry.item.productName,
            sku: entry.item.sku,
            changeType: 'purchase',
            quantityChange: entry.item.quantity,
            previousQuantity: entry.curQty,
            newQuantity: nextQty,
            referenceId: purchase.referenceNumber,
            note: `Purchase confirmed (${purchase.supplierName})`,
            createdAt: serverTimestamp(),
          });
        }
        tx.update(poRef, {
          status: 'confirmed',
          confirmedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('not found') || msg.includes('no longer in your catalog')) throw err;
      throwFriendly(err, OperationType.WRITE, `users/${uid}/purchases/${purchase.id}`);
    }
  };

  const cancelPurchase = async (purchase: PurchaseRecord) => {
    if (purchase.status !== 'draft') return;
    if (demoMode) {
      setDemoState((prev) =>
        prev
          ? {
              ...prev,
              purchases: prev.purchases.map((p) =>
                p.id === purchase.id ? { ...p, status: 'cancelled' as const } : p
              ),
            }
          : prev
      );
      return;
    }
    if (!user) return;
    try {
      await updateDoc(doc(db, 'users', user.uid, 'purchases', purchase.id), {
        status: 'cancelled',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      throwFriendly(err, OperationType.UPDATE, `users/${user.uid}/purchases/${purchase.id}`);
    }
  };

  const deleteDraftPurchase = async (purchaseId: string) => {
    if (demoMode) {
      setDemoState((prev) =>
        prev ? { ...prev, purchases: prev.purchases.filter((p) => p.id !== purchaseId) } : prev
      );
      return;
    }
    if (!user) return;
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'purchases', purchaseId));
    } catch (err) {
      throwFriendly(err, OperationType.DELETE, `users/${user.uid}/purchases/${purchaseId}`);
    }
  };

  const recordSupplierPayment = async (payload: RecordSupplierPaymentPayload) => {
    if (demoMode) {
      setDemoState((prev) =>
        prev
          ? {
              ...prev,
              supplierPayments: [
                {
                  id: generateDocId('demo_spay'),
                  ownerId: DEMO_OWNER_ID,
                  ...payload,
                },
                ...prev.supplierPayments,
              ],
            }
          : prev
      );
      return;
    }
    if (!user) return;
    const id = generateDocId('spay');
    try {
      await setDoc(doc(db, 'users', user.uid, 'supplierPayments', id), {
        ownerId: user.uid,
        supplierId: payload.supplierId,
        supplierName: payload.supplierName,
        amountPkr: payload.amountPkr,
        paymentMethod: payload.paymentMethod,
        date: payload.date,
        referenceNumber: payload.referenceNumber,
        notes: payload.notes,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      throwFriendly(err, OperationType.CREATE, `users/${user.uid}/supplierPayments/${id}`);
    }
  };

  // --- Hybrid Offline Queue Helpers ---
  const queueOfflinePosSale = useCallback(
    async (
      params: PosCheckoutPayload,
      wsId: string,
      activeShiftIdForActor: string | undefined,
      availableProducts: ProductRecord[]
    ): Promise<PosSaleRecord> => {
      // Idempotency guard against double-clicking checkout or multi-tab races while offline
      const persistedOutbox = await listOutboxItems(wsId);
      const existingOutbox = persistedOutbox.find(
        (it) =>
          it.workspaceId === wsId &&
          it.type === 'pos_sale' &&
          (it.id === params.clientRequestId ||
            it.payload.clientRequestId === params.clientRequestId)
      ) ?? outboxItems.find(
        (it) =>
          it.workspaceId === wsId &&
          it.type === 'pos_sale' &&
          (it.id === params.clientRequestId ||
            it.payload.clientRequestId === params.clientRequestId)
      );
      if (existingOutbox && existingOutbox.type === 'pos_sale') {
        return buildLocalPosSaleFromOutbox(existingOutbox);
      }

      for (const item of params.items) {
        const prod = availableProducts.find((p) => p.id === item.productId);
        if (!prod) {
          throw new Error(`Product "${item.name}" is no longer in your cached catalog.`);
        }
        if (prod.quantity - item.quantity < 0) {
          throw new Error(
            `Insufficient stock for "${item.name}". Available: ${prod.quantity}, requested: ${item.quantity}.`
          );
        }
      }

      const seq = await nextOfflineSequence(wsId, params.date);
      const localCode = formatOfflineReceiptNumber(deviceId, params.date, seq);
      const nowIso = new Date().toISOString();
      const normalizedSplits =
        params.paymentSplits && params.paymentSplits.length > 0
          ? params.paymentSplits.slice(0, 6).map((sp) => ({
              method: sp.method,
              amountPkr: sp.amountPkr,
            }))
          : undefined;

      const payload: OutboxPosSalePayload = {
        clientRequestId: params.clientRequestId,
        items: params.items,
        totalLineItems: params.totalLineItems ?? params.items.length,
        totalQuantity:
          params.totalQuantity ?? params.items.reduce((sum, item) => sum + item.quantity, 0),
        subtotalPkr: params.subtotalPkr,
        discountPkr: params.discountPkr,
        discountType: params.discountType,
        rebateDiscountPkr: params.rebateDiscountPkr ?? 0,
        cardDiscountPkr: params.cardDiscountPkr ?? 0,
        voucherDiscountPkr: params.voucherDiscountPkr ?? 0,
        voucherCode: params.voucherCode
          ? params.voucherCode.trim().slice(0, LIMITS.voucherCodeMax)
          : undefined,
        rebateDetails: params.rebateDetails
          ? params.rebateDetails.trim().slice(0, LIMITS.rebateDetailsMax)
          : undefined,
        taxRatePercent: params.taxRatePercent,
        taxPkr: params.taxPkr,
        salesTaxRatePercent: params.salesTaxRatePercent ?? 0,
        salesTaxPkr: params.salesTaxPkr ?? 0,
        posServiceChargeLabel: params.posServiceChargeLabel
          ? params.posServiceChargeLabel.trim().slice(0, LIMITS.posServiceChargeLabelMax)
          : undefined,
        posServiceChargePkr: params.posServiceChargePkr ?? 0,
        totalPkr: params.totalPkr,
        toBePaidPkr: params.toBePaidPkr ?? params.totalPkr,
        paymentMethod: params.paymentMethod,
        paymentSplits: normalizedSplits,
        amountTenderedPkr: params.amountTenderedPkr,
        changeDuePkr: params.changeDuePkr,
        balanceDuePkr: params.balanceDuePkr,
        paymentStatus: params.paymentStatus,
        customerId: params.customerId,
        customerName: params.customerName,
        customerPhone: params.customerPhone || '',
        loyaltyPointsEarned: params.loyaltyPointsEarned,
        loyaltyPointsRedeemed: params.loyaltyPointsRedeemed,
        loyaltyDiscountPkr: params.loyaltyDiscountPkr,
        staffId: currentActor?.id,
        employeeCode: currentActor?.employeeCode,
        staffName: currentActor?.name,
        staffUsername: currentActor?.username,
        shiftId: activeShiftIdForActor,
        date: params.date,
        timeText: params.timeText,
        notes: params.notes,
      };

      const item: OutboxItem = {
        id: params.clientRequestId,
        workspaceId: wsId,
        type: 'pos_sale',
        status: 'pending',
        createdAtIso: nowIso,
        updatedAtIso: nowIso,
        attempts: 0,
        deviceId,
        deviceName,
        localCode,
        payload,
      };

      await upsertOutboxItem(item);
      setOutboxItems((prev) => {
        const filtered = prev.filter((x) => x.id !== item.id);
        return [...filtered, item];
      });
      broadcastSyncMessage('outbox_updated', wsId);
      return buildLocalPosSaleFromOutbox(item);
    },
    [currentActor, deviceId, deviceName, outboxItems]
  );

  // --- Atomic POS Checkout (online Firestore transaction OR offline IndexedDB outbox) ---
  const performPosCheckout = async (params: PosCheckoutPayload): Promise<PosSaleRecord> => {
    const balanceDue = Math.max(
      0,
      roundPkr(params.balanceDuePkr ?? Math.max(0, params.totalPkr - params.amountTenderedPkr))
    );
    const paymentStatus: 'paid' | 'partial' | 'unpaid' =
      params.paymentStatus ??
      (params.totalPkr > 0 && balanceDue >= params.totalPkr
        ? 'unpaid'
        : balanceDue > 0
          ? 'partial'
          : 'paid');
    const collectedPkr = Math.min(params.totalPkr, Math.max(0, roundPkr(params.amountTenderedPkr)));
    // Always derive active shift directly from the authenticated actor (never trust client payload)
    const activeShiftIdForActor = liveOrDemoShifts.find(
      (s) => s.staffId === currentActor?.id && s.status === 'active'
    )?.id;

    // Offline Mode (either real network loss OR manual Offline switch): queue safely in IndexedDB
    if (!effectiveOnline) {
      const wsId = demoMode ? DEMO_OWNER_ID : user?.uid;
      if (!wsId) throw new Error('You must be signed in (or in Demo Mode) to complete checkout.');
      const baseCatalog = demoMode && demoState ? demoState.products : products;
      const effectiveCatalog = applyPendingOutboxToProducts(baseCatalog, outboxItems);
      return queueOfflinePosSale(params, wsId, activeShiftIdForActor, effectiveCatalog);
    }

    if (demoMode && demoState) {
      const existing = demoState.posSales.find(
        (s) => s.clientRequestId === params.clientRequestId
      );
      if (existing) return existing;

      for (const item of params.items) {
        const prod = demoState.products.find((p) => p.id === item.productId);
        if (!prod) {
          throw new Error(`Product "${item.name}" is no longer in your demo catalog.`);
        }
        if (prod.quantity - item.quantity < 0) {
          throw new Error(
            `Insufficient stock for "${item.name}". Available: ${prod.quantity}, requested: ${item.quantity}.`
          );
        }
      }

      const demoDateKey = dateKeyFromIso(params.date);
      const receiptNumber = computeNextLocalCode(
        demoState.posSales.map((s) => s.receiptNumber),
        'DKN',
        demoDateKey
      );
      const sale: PosSaleRecord = {
        id: params.clientRequestId,
        ownerId: DEMO_OWNER_ID,
        receiptNumber,
        clientRequestId: params.clientRequestId,
        items: params.items,
        totalLineItems: params.totalLineItems ?? params.items.length,
        totalQuantity:
          params.totalQuantity ?? params.items.reduce((sum, item) => sum + item.quantity, 0),
        subtotalPkr: params.subtotalPkr,
        discountPkr: params.discountPkr,
        discountType: params.discountType,
        rebateDiscountPkr: params.rebateDiscountPkr ?? 0,
        cardDiscountPkr: params.cardDiscountPkr ?? 0,
        voucherDiscountPkr: params.voucherDiscountPkr ?? 0,
        voucherCode: params.voucherCode
          ? params.voucherCode.trim().slice(0, LIMITS.voucherCodeMax)
          : undefined,
        rebateDetails: params.rebateDetails
          ? params.rebateDetails.trim().slice(0, LIMITS.rebateDetailsMax)
          : undefined,
        taxRatePercent: params.taxRatePercent,
        taxPkr: params.taxPkr,
        salesTaxRatePercent: params.salesTaxRatePercent ?? 0,
        salesTaxPkr: params.salesTaxPkr ?? 0,
        posServiceChargeLabel: params.posServiceChargeLabel
          ? params.posServiceChargeLabel.trim().slice(0, LIMITS.posServiceChargeLabelMax)
          : undefined,
        posServiceChargePkr: params.posServiceChargePkr ?? 0,
        totalPkr: params.totalPkr,
        toBePaidPkr: params.toBePaidPkr ?? params.totalPkr,
        paymentMethod: params.paymentMethod,
        paymentSplits:
          params.paymentSplits && params.paymentSplits.length > 0
            ? params.paymentSplits.slice(0, 6).map((sp) => ({
                method: sp.method,
                amountPkr: sp.amountPkr,
              }))
            : undefined,
        amountTenderedPkr: params.amountTenderedPkr,
        changeDuePkr: params.changeDuePkr,
        balanceDuePkr: balanceDue,
        paymentStatus,
        customerId: params.customerId,
        customerName: params.customerName,
        customerPhone: params.customerPhone || '',
        loyaltyPointsEarned: params.loyaltyPointsEarned,
        loyaltyPointsRedeemed: params.loyaltyPointsRedeemed,
        loyaltyDiscountPkr: params.loyaltyDiscountPkr,
        // Automatically bind sale to the authenticated actor (employees cannot override identity)
        staffId: currentActor?.id,
        employeeCode: currentActor?.employeeCode,
        staffName: currentActor?.name,
        staffUsername: currentActor?.username,
        shiftId: activeShiftIdForActor,
        date: params.date,
        timeText: params.timeText,
        notes: params.notes,
      };

      const redeemedPts = Math.max(0, Math.floor(params.loyaltyPointsRedeemed ?? 0));
      const earnedPts = Math.max(0, Math.floor(params.loyaltyPointsEarned ?? 0));

      setDemoState((prev) => {
        if (!prev) return prev;
        const qtyMap = new Map(params.items.map((it) => [it.productId, it.quantity]));
        const newMovements: InventoryMovementRecord[] = params.items.map((it) => {
          const cur = prev.products.find((p) => p.id === it.productId)?.quantity ?? 0;
          return {
            id: generateDocId('demo_mov'),
            ownerId: DEMO_OWNER_ID,
            productId: it.productId,
            productName: it.name,
            sku: it.sku,
            changeType: 'sale',
            quantityChange: -it.quantity,
            previousQuantity: cur,
            newQuantity: cur - it.quantity,
            referenceId: receiptNumber,
            note: `Demo POS sale (${params.customerName})`,
          };
        });
        const newLoyalty: LoyaltyTransactionRecord[] = [];
        const targetCust = params.customerId
          ? prev.customers.find((c) => c.id === params.customerId)
          : undefined;
        let runningBal = Math.max(0, Math.floor(targetCust?.loyaltyPoints ?? 0));
        if (targetCust && redeemedPts > 0 && runningBal >= redeemedPts) {
          runningBal -= redeemedPts;
          newLoyalty.push({
            id: `demo_loy_redeem_${params.clientRequestId}`,
            ownerId: DEMO_OWNER_ID,
            customerId: targetCust.id,
            customerName: targetCust.name,
            type: 'redeem',
            pointsDelta: -redeemedPts,
            balanceAfter: runningBal,
            referenceId: receiptNumber,
            note: `Redeemed on ${receiptNumber} (Demo)`,
            date: params.date,
          });
        }
        if (targetCust && earnedPts > 0) {
          runningBal += earnedPts;
          newLoyalty.push({
            id: `demo_loy_earn_${params.clientRequestId}`,
            ownerId: DEMO_OWNER_ID,
            customerId: targetCust.id,
            customerName: targetCust.name,
            type: 'earn',
            pointsDelta: earnedPts,
            balanceAfter: runningBal,
            referenceId: receiptNumber,
            note: `Earned on ${receiptNumber} (Demo)`,
            date: params.date,
          });
        }
        return {
          ...prev,
          products: prev.products.map((p) => {
            const dec = qtyMap.get(p.id);
            return dec ? { ...p, quantity: p.quantity - dec } : p;
          }),
          movements: [...newMovements, ...prev.movements],
          posSales: [sale, ...prev.posSales],
          loyaltyTransactions: [...newLoyalty, ...prev.loyaltyTransactions],
          transactions:
            collectedPkr > 0
              ? [
                  {
                    id: `demo_tx_${params.clientRequestId}`,
                    ownerId: DEMO_OWNER_ID,
                    type: 'sale',
                    title: `${receiptNumber} · ${params.customerName}`,
                    category: 'POS Counter Sale',
                    amountPkr: collectedPkr,
                    paymentMethod: params.paymentMethod,
                    date: params.date,
                    notes: `${params.items.reduce((s, i) => s + i.quantity, 0)} item(s)${
                      balanceDue > 0 ? ` · Balance due: Rs. ${balanceDue}` : ''
                    } (Demo Mode)`,
                  },
                  ...prev.transactions,
                ]
              : prev.transactions,
          customers: params.customerId
            ? prev.customers.map((c) =>
                c.id === params.customerId
                  ? {
                      ...c,
                      totalPurchasesPkr: c.totalPurchasesPkr + params.totalPkr,
                      purchaseCount: c.purchaseCount + 1,
                      lastPurchaseDate: params.date,
                      loyaltyPoints: runningBal,
                      lifetimePointsEarned: (c.lifetimePointsEarned ?? 0) + earnedPts,
                      lifetimePointsRedeemed: (c.lifetimePointsRedeemed ?? 0) + redeemedPts,
                    }
                  : c
              )
            : prev.customers,
        };
      });
      void writeAuditLog(
        'sale_completed',
        'sale',
        `Sale ${receiptNumber} completed (${formatPkr(params.totalPkr)})`,
        sale.id
      );
      return sale;
    }
    if (!user) throw new Error('You must be signed in to complete checkout.');
    const uid = user.uid;
    const saleId = params.clientRequestId;
    const dateKey = dateKeyFromIso(params.date);
    const counterRef = doc(db, 'users', uid, 'counters', `pos_${dateKey}`);
    const saleRef = doc(db, 'users', uid, 'posSales', saleId);
    const txLedgerRef = doc(db, 'users', uid, 'transactions', `tx_${saleId}`.slice(0, 64));
    let resolvedSale: PosSaleRecord | null = null;
    let committedReceiptNumber = '';

    try {
      await runTransaction(db, async (tx) => {
        // Idempotency guard against duplicate checkout submission
        const existingSale = await tx.get(saleRef);
        if (existingSale.exists()) {
          resolvedSale = {
            id: existingSale.id,
            ...(existingSale.data() as Omit<PosSaleRecord, 'id'>),
          };
          return;
        }

        // Read atomic daily counter BEFORE any writes (only incremented if checkout succeeds)
        const counterSnap = await tx.get(counterRef);
        const nextSeq = counterSnap.exists() ? Number(counterSnap.data().seq ?? 0) + 1 : 1;
        const receiptNumber = formatSequentialCode('DKN', dateKey, nextSeq);

        // Read all products inside the transaction before writing
        const productSnaps: { ref: ReturnType<typeof doc>; item: PosSaleItem; curQty: number }[] = [];
        for (const item of params.items) {
          const pRef = doc(db, 'users', uid, 'products', item.productId);
          const pSnap = await tx.get(pRef);
          if (!pSnap.exists()) {
            throw new Error(`Product "${item.name}" is no longer in your catalog.`);
          }
          const curQty = Number(pSnap.data().quantity ?? 0);
          if (curQty - item.quantity < 0) {
            throw new Error(
              `Insufficient stock for "${item.name}". Available: ${curQty}, requested: ${item.quantity}.`
            );
          }
          productSnaps.push({ ref: pRef, item, curQty });
        }

        // Optional customer read
        let custSnapData: Record<string, unknown> | null = null;
        let custRef: ReturnType<typeof doc> | null = null;
        if (params.customerId) {
          custRef = doc(db, 'users', uid, 'customers', params.customerId);
          const cSnap = await tx.get(custRef);
          if (cSnap.exists()) custSnapData = cSnap.data();
        }

        // Advance atomic daily sequence counter
        if (counterSnap.exists()) {
          tx.update(counterRef, {
            seq: nextSeq,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.set(counterRef, {
            ownerId: uid,
            prefix: 'DKN',
            dateKey,
            seq: 1,
            updatedAt: serverTimestamp(),
          });
        }

        // Decrement stock + log immutable movement records
        for (const entry of productSnaps) {
          const newQty = entry.curQty - entry.item.quantity;
          tx.update(entry.ref, {
            quantity: newQty,
            updatedAt: serverTimestamp(),
          });
          const movId = generateDocId('mov');
          tx.set(doc(db, 'users', uid, 'inventoryMovements', movId), {
            ownerId: uid,
            productId: entry.item.productId,
            productName: entry.item.name,
            sku: entry.item.sku,
            changeType: 'sale',
            quantityChange: -entry.item.quantity,
            previousQuantity: entry.curQty,
            newQuantity: newQty,
            referenceId: receiptNumber,
            note: `POS sale (${params.customerName})`,
            createdAt: serverTimestamp(),
          });
        }
        committedReceiptNumber = receiptNumber;

        // Write immutable POS sale receipt
        const normalizedSplits =
          params.paymentSplits && params.paymentSplits.length > 0
            ? params.paymentSplits.slice(0, 6).map((sp) => ({
                method: sp.method,
                amountPkr: sp.amountPkr,
              }))
            : undefined;
        const saleDocData: Record<string, unknown> = {
          ownerId: uid,
          receiptNumber,
          clientRequestId: params.clientRequestId,
          items: params.items,
          totalLineItems: params.totalLineItems ?? params.items.length,
          totalQuantity:
            params.totalQuantity ?? params.items.reduce((sum, item) => sum + item.quantity, 0),
          subtotalPkr: params.subtotalPkr,
          discountPkr: params.discountPkr,
          taxRatePercent: params.taxRatePercent,
          taxPkr: params.taxPkr,
          totalPkr: params.totalPkr,
          toBePaidPkr: params.toBePaidPkr ?? params.totalPkr,
          paymentMethod: params.paymentMethod,
          amountTenderedPkr: params.amountTenderedPkr,
          changeDuePkr: params.changeDuePkr,
          balanceDuePkr: balanceDue,
          paymentStatus,
          customerName: params.customerName.slice(0, LIMITS.customerNameMax),
          date: params.date,
          timeText: params.timeText.slice(0, 20),
          notes: params.notes.slice(0, 300),
          createdAt: serverTimestamp(),
        };
        if (params.discountType) saleDocData.discountType = params.discountType;
        if (params.rebateDiscountPkr !== undefined) {
          saleDocData.rebateDiscountPkr = params.rebateDiscountPkr;
        }
        if (params.cardDiscountPkr !== undefined) {
          saleDocData.cardDiscountPkr = params.cardDiscountPkr;
        }
        if (params.voucherDiscountPkr !== undefined) {
          saleDocData.voucherDiscountPkr = params.voucherDiscountPkr;
        }
        if (params.voucherCode && params.voucherCode.trim()) {
          saleDocData.voucherCode = params.voucherCode.trim().slice(0, LIMITS.voucherCodeMax);
        }
        if (params.rebateDetails && params.rebateDetails.trim()) {
          saleDocData.rebateDetails = params.rebateDetails.trim().slice(0, LIMITS.rebateDetailsMax);
        }
        if (params.salesTaxRatePercent !== undefined) {
          saleDocData.salesTaxRatePercent = params.salesTaxRatePercent;
        }
        if (params.salesTaxPkr !== undefined) {
          saleDocData.salesTaxPkr = params.salesTaxPkr;
        }
        if (params.posServiceChargeLabel && params.posServiceChargeLabel.trim()) {
          saleDocData.posServiceChargeLabel = params.posServiceChargeLabel
            .trim()
            .slice(0, LIMITS.posServiceChargeLabelMax);
        }
        if (params.posServiceChargePkr !== undefined) {
          saleDocData.posServiceChargePkr = params.posServiceChargePkr;
        }
        if (normalizedSplits) saleDocData.paymentSplits = normalizedSplits;
        if (params.customerId) saleDocData.customerId = params.customerId;
        if (params.customerPhone) saleDocData.customerPhone = params.customerPhone.slice(0, LIMITS.phoneMax);
        if (params.loyaltyPointsEarned) saleDocData.loyaltyPointsEarned = params.loyaltyPointsEarned;
        if (params.loyaltyPointsRedeemed) saleDocData.loyaltyPointsRedeemed = params.loyaltyPointsRedeemed;
        if (params.loyaltyDiscountPkr) saleDocData.loyaltyDiscountPkr = params.loyaltyDiscountPkr;
        // Always enforce authenticated actor identity on POS sale (prevents impersonation)
        const resolvedStaffId = currentActor?.id;
        const resolvedEmployeeCode = currentActor?.employeeCode;
        const resolvedStaffName = currentActor?.name;
        const resolvedStaffUsername = currentActor?.username;
        if (resolvedStaffId) saleDocData.staffId = resolvedStaffId.slice(0, 128);
        if (resolvedEmployeeCode) {
          saleDocData.employeeCode = resolvedEmployeeCode.slice(0, LIMITS.employeeCodeMax);
        }
        if (resolvedStaffName) saleDocData.staffName = resolvedStaffName.slice(0, LIMITS.staffNameMax);
        if (resolvedStaffUsername) {
          saleDocData.staffUsername = resolvedStaffUsername.slice(0, LIMITS.staffUsernameMax);
        }
        if (activeShiftIdForActor) saleDocData.shiftId = activeShiftIdForActor.slice(0, 128);
        tx.set(saleRef, saleDocData);

        // Mirror collected payment into Sales ledger (never overstates cashflow on partial/unpaid bills)
        if (collectedPkr > 0) {
          tx.set(txLedgerRef, {
            ownerId: uid,
            type: 'sale',
            title: `POS ${receiptNumber} · ${params.customerName}`.slice(0, LIMITS.titleMax),
            category: 'POS Counter Sale',
            amountPkr: collectedPkr,
            paymentMethod: params.paymentMethod,
            date: params.date,
            notes: `${params.items.reduce((s, i) => s + i.quantity, 0)} item(s)${
              balanceDue > 0 ? ` · Balance due: Rs. ${balanceDue}` : ''
            }`.slice(0, LIMITS.notesMax),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        // Update linked customer lifetime stats & atomic loyalty points (deduplicated by saleId)
        if (custRef && custSnapData) {
          const curPts = Math.max(0, Math.floor(Number(custSnapData.loyaltyPoints ?? 0)));
          const redeemPts = Math.min(
            curPts,
            Math.max(0, Math.floor(params.loyaltyPointsRedeemed ?? 0))
          );
          const earnPts = Math.max(0, Math.floor(params.loyaltyPointsEarned ?? 0));
          let nextPts = curPts;

          if (redeemPts > 0) {
            nextPts -= redeemPts;
            tx.set(doc(db, 'users', uid, 'loyaltyTransactions', `loy_r_${saleId}`.slice(0, 64)), {
              ownerId: uid,
              customerId: params.customerId!,
              customerName: params.customerName.slice(0, LIMITS.customerNameMax),
              type: 'redeem',
              pointsDelta: -redeemPts,
              balanceAfter: nextPts,
              referenceId: receiptNumber,
              note: `Redeemed on ${receiptNumber}`,
              date: params.date,
              createdAt: serverTimestamp(),
            });
          }
          if (earnPts > 0) {
            nextPts += earnPts;
            tx.set(doc(db, 'users', uid, 'loyaltyTransactions', `loy_e_${saleId}`.slice(0, 64)), {
              ownerId: uid,
              customerId: params.customerId!,
              customerName: params.customerName.slice(0, LIMITS.customerNameMax),
              type: 'earn',
              pointsDelta: earnPts,
              balanceAfter: nextPts,
              referenceId: receiptNumber,
              note: `Earned on ${receiptNumber}`,
              date: params.date,
              createdAt: serverTimestamp(),
            });
          }

          tx.update(custRef, {
            totalPurchasesPkr: Number(custSnapData.totalPurchasesPkr ?? 0) + params.totalPkr,
            purchaseCount: Number(custSnapData.purchaseCount ?? 0) + 1,
            lastPurchaseDate: params.date,
            loyaltyPoints: nextPts,
            lifetimePointsEarned: Number(custSnapData.lifetimePointsEarned ?? 0) + earnPts,
            lifetimePointsRedeemed: Number(custSnapData.lifetimePointsRedeemed ?? 0) + redeemPts,
            updatedAt: serverTimestamp(),
          });
        }
      });

      if (resolvedSale) {
        return resolvedSale;
      }

      const completedSale: PosSaleRecord = {
        id: saleId,
        ownerId: uid,
        receiptNumber: committedReceiptNumber,
        clientRequestId: params.clientRequestId,
        items: params.items,
        totalLineItems: params.totalLineItems ?? params.items.length,
        totalQuantity:
          params.totalQuantity ?? params.items.reduce((sum, item) => sum + item.quantity, 0),
        subtotalPkr: params.subtotalPkr,
        discountPkr: params.discountPkr,
        discountType: params.discountType,
        rebateDiscountPkr: params.rebateDiscountPkr ?? 0,
        cardDiscountPkr: params.cardDiscountPkr ?? 0,
        voucherDiscountPkr: params.voucherDiscountPkr ?? 0,
        voucherCode: params.voucherCode
          ? params.voucherCode.trim().slice(0, LIMITS.voucherCodeMax)
          : undefined,
        rebateDetails: params.rebateDetails
          ? params.rebateDetails.trim().slice(0, LIMITS.rebateDetailsMax)
          : undefined,
        taxRatePercent: params.taxRatePercent,
        taxPkr: params.taxPkr,
        salesTaxRatePercent: params.salesTaxRatePercent ?? 0,
        salesTaxPkr: params.salesTaxPkr ?? 0,
        posServiceChargeLabel: params.posServiceChargeLabel
          ? params.posServiceChargeLabel.trim().slice(0, LIMITS.posServiceChargeLabelMax)
          : undefined,
        posServiceChargePkr: params.posServiceChargePkr ?? 0,
        totalPkr: params.totalPkr,
        toBePaidPkr: params.toBePaidPkr ?? params.totalPkr,
        paymentMethod: params.paymentMethod,
        paymentSplits:
          params.paymentSplits && params.paymentSplits.length > 0
            ? params.paymentSplits.slice(0, 6).map((sp) => ({
                method: sp.method,
                amountPkr: sp.amountPkr,
              }))
            : undefined,
        amountTenderedPkr: params.amountTenderedPkr,
        changeDuePkr: params.changeDuePkr,
        balanceDuePkr: balanceDue,
        paymentStatus,
        customerId: params.customerId,
        customerName: params.customerName,
        customerPhone: params.customerPhone || '',
        loyaltyPointsEarned: params.loyaltyPointsEarned,
        loyaltyPointsRedeemed: params.loyaltyPointsRedeemed,
        loyaltyDiscountPkr: params.loyaltyDiscountPkr,
        staffId: currentActor?.id,
        employeeCode: currentActor?.employeeCode,
        staffName: currentActor?.name,
        staffUsername: currentActor?.username,
        shiftId: activeShiftIdForActor,
        date: params.date,
        timeText: params.timeText,
        notes: params.notes,
      };
      void writeAuditLog(
        'sale_completed',
        'sale',
        `Sale ${committedReceiptNumber} completed (${formatPkr(params.totalPkr)})`,
        saleId
      );
      return completedSale;
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('Insufficient stock') || msg.includes('no longer in your catalog')) {
        throw err;
      }
      // Graceful failover: if connectivity dropped mid-checkout, preserve sale in local IndexedDB outbox
      if (isNetworkLikeError(err)) {
        const effectiveCatalog = applyPendingOutboxToProducts(products, outboxItems);
        setSyncNotice('Connection dropped — sale was saved safely offline and will auto-sync.');
        return queueOfflinePosSale(params, uid, activeShiftIdForActor, effectiveCatalog);
      }
      return throwFriendly(err, OperationType.WRITE, `users/${uid}/posSales/${saleId}`);
    }
  };

  // --- Atomic Refund Processing (immutable refund + monotonic sale totals + optional restock + RFD counter) ---
  const processRefund = async (payload: ProcessRefundPayload): Promise<RefundRecord> => {
    const dateKey = dateKeyFromIso(payload.date);

    if (demoMode && demoState) {
      const existing = demoState.refunds.find(
        (r) => r.clientRequestId === payload.clientRequestId
      );
      if (existing) return existing;

      const sale = demoState.posSales.find((s) => s.id === payload.originalSaleId);
      if (!sale) throw new Error('Original invoice not found.');

      const calc = computeAndValidateRefund(
        sale,
        demoState.refunds,
        payload.items.map((it) => ({
          productId: it.productId,
          returnQty: it.quantity,
          restocked: it.restocked,
        }))
      );
      if (!calc.valid) {
        throw new Error(calc.error || 'Refund validation failed.');
      }

      const refundNumber = computeNextLocalCode(
        demoState.refunds.map((r) => r.refundNumber),
        'RFD',
        dateKey
      );
      const nextItems = calc.items.map((item) => {
        const exists = demoState.products.some((p) => p.id === item.productId);
        return { ...item, restocked: item.restocked && exists };
      });
      const record: RefundRecord = {
        id: payload.clientRequestId,
        ownerId: DEMO_OWNER_ID,
        refundNumber,
        clientRequestId: payload.clientRequestId,
        originalSaleId: sale.id,
        originalInvoiceCode: sale.receiptNumber,
        originalSaleDate: sale.date,
        customerId: sale.customerId,
        customerName: sale.customerName,
        customerPhone: sale.customerPhone,
        items: nextItems,
        totalRefundPkr: calc.totalRefundPkr,
        reason: payload.reason,
        refundPaymentMethod: payload.refundPaymentMethod,
        restockDecision: payload.restockDecision,
        staffId: currentActor?.id,
        employeeCode: currentActor?.employeeCode,
        staffName: currentActor?.name,
        staffUsername: currentActor?.username,
        shiftId: liveOrDemoShifts.find(
          (s) => s.staffId === currentActor?.id && s.status === 'active'
        )?.id,
        date: payload.date,
        timeText: payload.timeText,
        notes: payload.notes.slice(0, 400),
      };

      const nextRefundedTotal = roundPkr(calc.alreadyRefundedPkr + calc.totalRefundPkr);
      const nextStatus: 'partial' | 'full' = calc.becomesFullRefund ? 'full' : 'partial';

      setDemoState((prev) => {
        if (!prev) return prev;
        const restockMap = new Map<string, number>();
        for (const it of nextItems) {
          if (it.restocked) {
            restockMap.set(it.productId, (restockMap.get(it.productId) ?? 0) + it.quantity);
          }
        }
        const addedMovs: InventoryMovementRecord[] = nextItems
          .filter((it) => it.restocked)
          .map((it) => {
            const cur = prev.products.find((p) => p.id === it.productId)?.quantity ?? 0;
            return {
              id: generateDocId('demo_mov'),
              ownerId: DEMO_OWNER_ID,
              productId: it.productId,
              productName: it.name,
              sku: it.sku,
              changeType: 'return',
              quantityChange: it.quantity,
              previousQuantity: cur,
              newQuantity: cur + it.quantity,
              referenceId: refundNumber,
              note: `Refund return for ${sale.receiptNumber} (Demo)`,
            };
          });
        return {
          ...prev,
          refunds: [record, ...prev.refunds],
          posSales: prev.posSales.map((s) =>
            s.id === sale.id
              ? {
                  ...s,
                  refundedTotalPkr: nextRefundedTotal,
                  refundCount: (s.refundCount ?? 0) + 1,
                  refundStatus: nextStatus,
                }
              : s
          ),
          products: prev.products.map((p) => {
            const inc = restockMap.get(p.id);
            return inc ? { ...p, quantity: p.quantity + inc } : p;
          }),
          movements: [...addedMovs, ...prev.movements],
        };
      });
      void writeAuditLog(
        'refund_processed',
        'refund',
        `Refund ${refundNumber} processed for ${sale.receiptNumber} (${formatPkr(calc.totalRefundPkr)})`,
        record.id
      );
      return record;
    }

    if (!user) throw new Error('You must be signed in to process a refund.');
    const uid = user.uid;
    const refundId = payload.clientRequestId;
    const refundRef = doc(db, 'users', uid, 'refunds', refundId);
    const saleRef = doc(db, 'users', uid, 'posSales', payload.originalSaleId);
    const counterRef = doc(db, 'users', uid, 'counters', `rfd_${dateKey}`);

    // Fetch fresh refund docs outside transaction (single-field query needs no composite index)
    const priorSnap = await getDocs(
      query(collection(db, 'users', uid, 'refunds'), where('ownerId', '==', uid), limit(300))
    );
    const priorForSale = priorSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<RefundRecord, 'id'>) }))
      .filter((r) => r.originalSaleId === payload.originalSaleId);

    let savedRecord: RefundRecord | null = null;
    try {
      await runTransaction(db, async (tx) => {
        // 1. Idempotency check
        const existingRefund = await tx.get(refundRef);
        if (existingRefund.exists()) {
          savedRecord = {
            id: existingRefund.id,
            ...(existingRefund.data() as Omit<RefundRecord, 'id'>),
          };
          return;
        }

        // 2. Read original sale + atomic daily RFD counter
        const saleSnap = await tx.get(saleRef);
        if (!saleSnap.exists()) {
          throw new Error('Original invoice not found.');
        }
        const liveSale = {
          id: saleSnap.id,
          ...(saleSnap.data() as Omit<PosSaleRecord, 'id'>),
        };
        const counterSnap = await tx.get(counterRef);
        const nextSeq = counterSnap.exists() ? Number(counterSnap.data().seq ?? 0) + 1 : 1;
        const refundNumber = formatSequentialCode('RFD', dateKey, nextSeq);

        // 3. Re-validate against live sale totals & prior refunds
        const calc = computeAndValidateRefund(
          liveSale,
          priorForSale,
          payload.items.map((it) => ({
            productId: it.productId,
            returnQty: it.quantity,
            restocked: it.restocked,
          }))
        );
        if (!calc.valid) {
          throw new Error(calc.error || 'Refund validation failed.');
        }

        // 4. Read all products scheduled for restocking BEFORE any writes
        const restockPlans: {
          itemIndex: number;
          ref: ReturnType<typeof doc>;
          curQty: number;
          exists: boolean;
        }[] = [];
        for (let i = 0; i < calc.items.length; i += 1) {
          const item = calc.items[i];
          if (!item.restocked) continue;
          const pRef = doc(db, 'users', uid, 'products', item.productId);
          const pSnap = await tx.get(pRef);
          restockPlans.push({
            itemIndex: i,
            ref: pRef,
            curQty: pSnap.exists() ? Number(pSnap.data().quantity ?? 0) : 0,
            exists: pSnap.exists(),
          });
        }

        // If a product was previously removed from catalog, keep financial refund safe without crashing
        const finalItems = calc.items.map((item, idx) => {
          const plan = restockPlans.find((pl) => pl.itemIndex === idx);
          if (item.restocked && plan && !plan.exists) {
            return { ...item, restocked: false };
          }
          return item;
        });

        // 5. Commit counter increment
        if (counterSnap.exists()) {
          tx.update(counterRef, {
            seq: nextSeq,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.set(counterRef, {
            ownerId: uid,
            prefix: 'RFD',
            dateKey,
            seq: 1,
            updatedAt: serverTimestamp(),
          });
        }

        // 6. Write immutable refund document
        const refundDoc: Record<string, unknown> = {
          ownerId: uid,
          refundNumber,
          clientRequestId: refundId,
          originalSaleId: liveSale.id,
          originalInvoiceCode: liveSale.receiptNumber,
          originalSaleDate: liveSale.date,
          customerName: liveSale.customerName.slice(0, LIMITS.customerNameMax),
          items: finalItems,
          totalRefundPkr: calc.totalRefundPkr,
          reason: payload.reason,
          refundPaymentMethod: payload.refundPaymentMethod,
          restockDecision: payload.restockDecision,
          date: payload.date,
          notes: payload.notes.slice(0, 400),
          createdAt: serverTimestamp(),
        };
        if (liveSale.customerId) refundDoc.customerId = liveSale.customerId;
        if (liveSale.customerPhone) {
          refundDoc.customerPhone = liveSale.customerPhone.slice(0, LIMITS.phoneMax);
        }
        if (payload.timeText) refundDoc.timeText = payload.timeText.slice(0, 20);
        const refundShiftId = liveOrDemoShifts.find(
          (s) => s.staffId === currentActor?.id && s.status === 'active'
        )?.id;
        if (currentActor?.id) refundDoc.staffId = currentActor.id.slice(0, 128);
        if (currentActor?.employeeCode) {
          refundDoc.employeeCode = currentActor.employeeCode.slice(0, LIMITS.employeeCodeMax);
        }
        if (currentActor?.name) refundDoc.staffName = currentActor.name.slice(0, LIMITS.staffNameMax);
        if (currentActor?.username) {
          refundDoc.staffUsername = currentActor.username.slice(0, LIMITS.staffUsernameMax);
        }
        if (refundShiftId) refundDoc.shiftId = refundShiftId.slice(0, 128);
        tx.set(refundRef, refundDoc);

        // 7. Monotonically update original sale refund summary (ONLY allowed keys, no updatedAt)
        const nextRefundedTotal = roundPkr(calc.alreadyRefundedPkr + calc.totalRefundPkr);
        const nextRefundCount = Number(liveSale.refundCount ?? 0) + 1;
        const nextRefundStatus: 'partial' | 'full' = calc.becomesFullRefund ? 'full' : 'partial';
        tx.update(saleRef, {
          refundedTotalPkr: nextRefundedTotal,
          refundCount: nextRefundCount,
          refundStatus: nextRefundStatus,
        });

        // 8. Restock existing catalog items & record immutable return movements
        for (const plan of restockPlans) {
          if (!plan.exists) continue;
          const item = finalItems[plan.itemIndex];
          const nextQty = plan.curQty + item.quantity;
          tx.update(plan.ref, {
            quantity: nextQty,
            updatedAt: serverTimestamp(),
          });
          tx.set(doc(db, 'users', uid, 'inventoryMovements', generateDocId('mov')), {
            ownerId: uid,
            productId: item.productId,
            productName: item.name,
            sku: item.sku,
            changeType: 'return',
            quantityChange: item.quantity,
            previousQuantity: plan.curQty,
            newQuantity: nextQty,
            referenceId: refundNumber,
            note: `Refund return for ${liveSale.receiptNumber}`,
            createdAt: serverTimestamp(),
          });
        }

        savedRecord = {
          id: refundId,
          ownerId: uid,
          refundNumber,
          clientRequestId: refundId,
          originalSaleId: liveSale.id,
          originalInvoiceCode: liveSale.receiptNumber,
          originalSaleDate: liveSale.date,
          customerId: liveSale.customerId,
          customerName: liveSale.customerName,
          customerPhone: liveSale.customerPhone,
          items: finalItems,
          totalRefundPkr: calc.totalRefundPkr,
          reason: payload.reason,
          refundPaymentMethod: payload.refundPaymentMethod,
          restockDecision: payload.restockDecision,
          staffId: currentActor?.id,
          employeeCode: currentActor?.employeeCode,
          staffName: currentActor?.name,
          staffUsername: currentActor?.username,
          shiftId: refundShiftId,
          date: payload.date,
          timeText: payload.timeText,
          notes: payload.notes.slice(0, 400),
        };
      });

      if (!savedRecord) throw new Error('Refund could not be finalized. Please try again.');
      const committedRefund: RefundRecord = savedRecord;
      void writeAuditLog(
        'refund_processed',
        'refund',
        `Refund ${committedRefund.refundNumber} processed for ${committedRefund.originalInvoiceCode} (${formatPkr(committedRefund.totalRefundPkr)})`,
        committedRefund.id
      );
      return committedRefund;
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (
        msg.includes('not found') ||
        msg.includes('already been fully refunded') ||
        msg.includes('Cannot return') ||
        msg.includes('exceeds remaining') ||
        msg.includes('greater than')
      ) {
        throw err;
      }
      return throwFriendly(err, OperationType.WRITE, `users/${uid}/refunds/${refundId}`);
    }
  };

  // --- Transactions (Sales & Expenses) ---
  const addTransaction = async (payload: {
    type: TransactionType;
    title: string;
    category: string;
    amountPkr: number;
    paymentMethod: PaymentMethod;
    date: string;
    notes: string;
  }) => {
    if (demoMode) {
      setDemoState((prev) =>
        prev
          ? {
              ...prev,
              transactions: [
                {
                  id: generateDocId('demo_tx'),
                  ownerId: DEMO_OWNER_ID,
                  ...payload,
                },
                ...prev.transactions,
              ],
            }
          : prev
      );
      return;
    }
    if (!user) return;
    const id = generateDocId('tx');
    const queueExpenseOffline = async () => {
      const nowIso = new Date().toISOString();
      const item: OutboxItem = {
        id,
        workspaceId: user.uid,
        type: 'expense_add',
        status: 'pending',
        createdAtIso: nowIso,
        updatedAtIso: nowIso,
        attempts: 0,
        deviceId,
        deviceName,
        localCode: id.slice(-8).toUpperCase(),
        payload: { id, ...payload },
      };
      await upsertOutboxItem(item);
      setOutboxItems((prev) => [...prev.filter((x) => x.id !== id), item]);
      broadcastSyncMessage('outbox_updated', user.uid);
    };
    if (!effectiveOnline) {
      await queueExpenseOffline();
      return;
    }
    const path = `users/${user.uid}/transactions/${id}`;
    try {
      await setDoc(doc(db, 'users', user.uid, 'transactions', id), {
        ownerId: user.uid,
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      if (isNetworkLikeError(err)) {
        await queueExpenseOffline();
        setSyncNotice('Connection lost — entry saved offline and will auto-sync.');
        return;
      }
      throwFriendly(err, OperationType.CREATE, path);
    }
  };

  const deleteTransaction = async (id: string) => {
    if (demoMode) {
      setDemoState((prev) =>
        prev ? { ...prev, transactions: prev.transactions.filter((t) => t.id !== id) } : prev
      );
      return;
    }
    if (!user) return;
    const path = `users/${user.uid}/transactions/${id}`;
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'transactions', id));
    } catch (err) {
      throwFriendly(err, OperationType.DELETE, path);
    }
  };

  // --- Invoices ---
  const createInvoice = async (payload: {
    invoiceNumber: string;
    customerId?: string;
    customerName: string;
    customerPhone: string;
    customerAddress: string;
    items: InvoiceLineItem[];
    subtotalPkr: number;
    discountPkr: number;
    taxPkr: number;
    deliveryPkr: number;
    totalPkr: number;
    status: 'unpaid' | 'paid';
    paymentMethod: PaymentMethod;
    issueDate: string;
    notes: string;
  }) => {
    if (demoMode) {
      const id = generateDocId('demo_inv');
      if (!effectiveOnline) {
        const nowIso = new Date().toISOString();
        const item: OutboxItem = {
          id,
          workspaceId: DEMO_OWNER_ID,
          type: 'invoice_create',
          status: 'pending',
          createdAtIso: nowIso,
          updatedAtIso: nowIso,
          attempts: 0,
          deviceId,
          deviceName,
          localCode: payload.invoiceNumber,
          payload: { id, ...payload },
        };
        await upsertOutboxItem(item);
        setOutboxItems((prev) => [...prev.filter((x) => x.id !== id), item]);
        broadcastSyncMessage('outbox_updated', DEMO_OWNER_ID);
        return;
      }
      setDemoState((prev) =>
        prev
          ? {
              ...prev,
              invoices: [
                {
                  id,
                  ownerId: DEMO_OWNER_ID,
                  ...payload,
                },
                ...prev.invoices,
              ],
            }
          : prev
      );
      return;
    }
    if (!user) return;
    const id = generateDocId('inv');
    const queueInvoiceOffline = async () => {
      const nowIso = new Date().toISOString();
      const item: OutboxItem = {
        id,
        workspaceId: user.uid,
        type: 'invoice_create',
        status: 'pending',
        createdAtIso: nowIso,
        updatedAtIso: nowIso,
        attempts: 0,
        deviceId,
        deviceName,
        localCode: payload.invoiceNumber,
        payload: { id, ...payload },
      };
      await upsertOutboxItem(item);
      setOutboxItems((prev) => [...prev.filter((x) => x.id !== id), item]);
      broadcastSyncMessage('outbox_updated', user.uid);
    };
    if (!effectiveOnline) {
      await queueInvoiceOffline();
      return;
    }
    const path = `users/${user.uid}/invoices/${id}`;
    const docData: Record<string, unknown> = {
      ownerId: user.uid,
      invoiceNumber: payload.invoiceNumber,
      customerName: payload.customerName,
      customerPhone: payload.customerPhone,
      customerAddress: payload.customerAddress,
      items: payload.items,
      subtotalPkr: payload.subtotalPkr,
      discountPkr: payload.discountPkr,
      taxPkr: payload.taxPkr,
      deliveryPkr: payload.deliveryPkr,
      totalPkr: payload.totalPkr,
      status: payload.status,
      paymentMethod: payload.paymentMethod,
      issueDate: payload.issueDate,
      notes: payload.notes,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (payload.customerId) docData.customerId = payload.customerId;
    try {
      await setDoc(doc(db, 'users', user.uid, 'invoices', id), docData);
    } catch (err) {
      if (isNetworkLikeError(err)) {
        await queueInvoiceOffline();
        setSyncNotice('Connection lost — invoice saved offline and will auto-sync.');
        return;
      }
      throwFriendly(err, OperationType.CREATE, path);
    }
  };

  const updateInvoiceStatus = async (invoice: InvoiceRecord, nextStatus: InvoiceStatus) => {
    if (demoMode) {
      if (invoice.status === 'cancelled') return;
      setDemoState((prev) =>
        prev
          ? {
              ...prev,
              invoices: prev.invoices.map((inv) =>
                inv.id === invoice.id ? { ...inv, status: nextStatus } : inv
              ),
            }
          : prev
      );
      return;
    }
    if (!user || invoice.status === 'cancelled') return;
    const path = `users/${user.uid}/invoices/${invoice.id}`;
    try {
      await updateDoc(doc(db, 'users', user.uid, 'invoices', invoice.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      throwFriendly(err, OperationType.UPDATE, path);
    }
  };

  const deleteInvoice = async (id: string) => {
    if (demoMode) {
      setDemoState((prev) =>
        prev ? { ...prev, invoices: prev.invoices.filter((inv) => inv.id !== id) } : prev
      );
      return;
    }
    if (!user) return;
    const path = `users/${user.uid}/invoices/${id}`;
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'invoices', id));
    } catch (err) {
      throwFriendly(err, OperationType.DELETE, path);
    }
  };

  // --- AI Records ---
  const saveAiRecord = async (payload: {
    tool: AiToolType;
    title: string;
    language: LanguageCode;
    inputSummary: string;
    outputText: string;
    pricePkr?: number;
    platform?: string;
  }) => {
    if (demoMode) {
      setDemoState((prev) =>
        prev
          ? {
              ...prev,
              aiRecords: [
                {
                  id: generateDocId('demo_ai'),
                  ownerId: DEMO_OWNER_ID,
                  ...payload,
                },
                ...prev.aiRecords,
              ],
            }
          : prev
      );
      return;
    }
    if (!user) return;
    const id = generateDocId('ai');
    const path = `users/${user.uid}/aiRecords/${id}`;
    const docData: Record<string, unknown> = {
      ownerId: user.uid,
      tool: payload.tool,
      title: payload.title,
      language: payload.language,
      inputSummary: payload.inputSummary,
      outputText: payload.outputText,
      createdAt: serverTimestamp(),
    };
    if (payload.pricePkr !== undefined) docData.pricePkr = payload.pricePkr;
    if (payload.platform) docData.platform = payload.platform;
    try {
      await setDoc(doc(db, 'users', user.uid, 'aiRecords', id), docData);
    } catch (err) {
      throwFriendly(err, OperationType.CREATE, path);
    }
  };

  const deleteAiRecord = async (id: string) => {
    if (demoMode) {
      setDemoState((prev) =>
        prev ? { ...prev, aiRecords: prev.aiRecords.filter((r) => r.id !== id) } : prev
      );
      return;
    }
    if (!user) return;
    const path = `users/${user.uid}/aiRecords/${id}`;
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'aiRecords', id));
    } catch (err) {
      throwFriendly(err, OperationType.DELETE, path);
    }
  };

  // --- Immutable Audit Log, Staff Accounts, Staff Login & Shifts ---
  const writeAuditLog = async (
    action: AuditActionType,
    targetType: AuditLogRecord['targetType'],
    summary: string,
    targetId?: string,
    actorOverride?: ActiveActor
  ) => {
    const actor = actorOverride ?? currentActor;
    if (!actor) return;
    const cleanSummary = summary.trim().slice(0, LIMITS.auditSummaryMax) || action;
    const nowMs = Date.now();
    if (demoMode) {
      const entry: AuditLogRecord = {
        id: generateDocId('demo_aud'),
        ownerId: DEMO_OWNER_ID,
        actorId: actor.id,
        actorName: actor.name,
        actorUsername: actor.username,
        actorRole: actor.role,
        action,
        targetType,
        targetId,
        summary: cleanSummary,
        createdAt: Timestamp.fromMillis(nowMs),
      };
      setDemoAuditLogs((prev) => [entry, ...prev].slice(0, 200));
      return;
    }
    if (!user) return;
    const uid = user.uid;
    const logId = generateDocId('aud');
    const data: Record<string, unknown> = {
      ownerId: uid,
      actorId: actor.id.slice(0, 128),
      actorName: actor.name.slice(0, LIMITS.staffNameMax),
      actorUsername: actor.username.slice(0, LIMITS.staffUsernameMax),
      actorRole: actor.role,
      action,
      targetType,
      summary: cleanSummary,
      createdAt: serverTimestamp(),
    };
    if (targetId) data.targetId = targetId.slice(0, 128);
    try {
      await setDoc(doc(db, 'users', uid, 'auditLogs', logId), data);
      if (localAuthSession?.token) {
        const severity =
          action === 'refund_processed' ||
          action === 'permissions_changed' ||
          action === 'password_reset' ||
          action === 'staff_deactivated'
            ? 'warning'
            : 'info';
        void appendSecurityAuditLog(localAuthSession.token, {
          action,
          targetType,
          targetId,
          severity,
          summary: cleanSummary,
        });
      }
    } catch {
      // Audit failures must not block primary retail flows
    }
  };

  const ensureOwnerActor = () => {
    if (currentActor?.kind !== 'owner') {
      throw new Error('Only the shop owner can manage staff accounts.');
    }
  };

  const createStaffAccount = async (input: {
    name: string;
    username: string;
    password: string;
    role: StaffRole;
    contactPhone?: string;
    assignedBranch?: string;
    shiftTiming?: string;
    permissions: StaffPermissions;
  }) => {
    ensureOwnerActor();
    const cleanName = input.name.trim().slice(0, LIMITS.staffNameMax);
    const cleanUsername = normalizeUsername(input.username);
    const cleanPhone = input.contactPhone?.trim().slice(0, LIMITS.phoneMax) || '';
    const cleanBranch =
      input.assignedBranch?.trim().slice(0, LIMITS.branchNameMax) ||
      (demoMode ? demoState?.profile.shopName : profile?.shopName) ||
      'Main Branch';
    const cleanShiftTiming = input.shiftTiming?.trim().slice(0, LIMITS.shiftTimingMax) || '';

    if (!cleanName) throw new Error('Enter the employee full name.');
    if (!isValidOptionalPhone(cleanPhone)) {
      throw new Error('Enter a valid contact number (e.g. 0300-1234567) or leave it blank.');
    }
    if (!isValidUsername(cleanUsername)) {
      throw new Error('Username must be 3–40 characters (letters, numbers, ., _, -).');
    }
    if (input.password.length < 6 || input.password.length > 128) {
      throw new Error('Password must be between 6 and 128 characters.');
    }
    if (liveOrDemoStaff.some((s) => s.username.toLowerCase() === cleanUsername)) {
      throw new Error(`Username "@${cleanUsername}" is already taken.`);
    }

    const idToken = demoMode ? null : localAuthSession?.token ?? null;
    const passwordHash = await requestPasswordHash({
      password: input.password,
      idToken,
      demoMode,
    });
    const staffId = generateDocId('stf');
    const employeeCode = generateNextEmployeeCode(liveOrDemoStaff.map((s) => s.employeeCode));
    const nowMs = Date.now();

    if (demoMode) {
      const rec: StaffAccountRecord = {
        id: staffId,
        ownerId: DEMO_OWNER_ID,
        employeeCode,
        name: cleanName,
        username: cleanUsername,
        contactPhone: cleanPhone || undefined,
        assignedBranch: cleanBranch,
        shiftTiming: cleanShiftTiming || undefined,
        profileCompleted: false,
        role: input.role,
        active: true,
        permissions: input.permissions,
        passwordHash,
        passwordVersion: 1,
        createdAt: Timestamp.fromMillis(nowMs),
        updatedAt: Timestamp.fromMillis(nowMs),
      };
      setDemoStaff((prev) => [rec, ...prev]);
      await writeAuditLog(
        'staff_created',
        'staff',
        `Created ${STAFF_ROLE_LABELS[input.role]} account for ${cleanName} (${employeeCode})`,
        staffId
      );
      return;
    }
    if (!user) throw new Error('Please sign in as shop owner first.');
    const uid = user.uid;
    const docData: Record<string, unknown> = {
      ownerId: uid,
      employeeCode,
      name: cleanName,
      username: cleanUsername,
      assignedBranch: cleanBranch,
      profileCompleted: false,
      role: input.role,
      active: true,
      permissions: input.permissions,
      passwordHash,
      passwordVersion: 1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (cleanPhone) docData.contactPhone = cleanPhone;
    if (cleanShiftTiming) docData.shiftTiming = cleanShiftTiming;
    try {
      await setDoc(doc(db, 'users', uid, 'staff', staffId), docData);
      if (localAuthSession?.token) {
        await syncLocalAuthUser({
          token: localAuthSession.token,
          id: staffId,
          ownerId: uid,
          username: cleanUsername,
          name: cleanName,
          role: input.role,
          active: true,
          permissions: input.permissions,
          password: input.password,
          employeeCode,
          contactPhone: cleanPhone || undefined,
          assignedBranch: cleanBranch,
          shiftTiming: cleanShiftTiming || undefined,
          profileCompleted: false,
        });
      }
      await writeAuditLog(
        'staff_created',
        'staff',
        `Created ${STAFF_ROLE_LABELS[input.role]} account for ${cleanName} (${employeeCode})`,
        staffId
      );
    } catch (err) {
      throwFriendly(err, OperationType.WRITE, `users/${uid}/staff/${staffId}`);
    }
  };

  const toggleStaffActive = async (staffId: string, nextActive: boolean) => {
    ensureOwnerActor();
    const target = liveOrDemoStaff.find((s) => s.id === staffId);
    if (!target) throw new Error('Staff account not found.');
    const nowMs = Date.now();
    if (demoMode) {
      setDemoStaff((prev) =>
        prev.map((s) =>
          s.id === staffId ? { ...s, active: nextActive, updatedAt: Timestamp.fromMillis(nowMs) } : s
        )
      );
    } else {
      if (!user) throw new Error('Please sign in as shop owner first.');
      try {
        await updateDoc(doc(db, 'users', user.uid, 'staff', staffId), {
          active: nextActive,
          updatedAt: serverTimestamp(),
        });
        if (localAuthSession?.token) {
          await syncLocalAuthUser({
            token: localAuthSession.token,
            id: staffId,
            ownerId: user.uid,
            username: target.username,
            name: target.name,
            role: target.role,
            active: nextActive,
            permissions: target.permissions,
            passwordVersion: target.passwordVersion,
            employeeCode: target.employeeCode,
            contactPhone: target.contactPhone,
            assignedBranch: target.assignedBranch,
            shiftTiming: target.shiftTiming,
            profileCompleted: target.profileCompleted,
          });
        }
      } catch (err) {
        throwFriendly(err, OperationType.UPDATE, `users/${user.uid}/staff/${staffId}`);
      }
    }
    if (!nextActive && staffSession?.staffId === staffId) {
      setStaffSession(null);
    }
    await writeAuditLog(
      nextActive ? 'staff_activated' : 'staff_deactivated',
      'staff',
      `${nextActive ? 'Activated' : 'Deactivated'} employee account @${target.username}`,
      staffId
    );
  };

  const updateStaffProfileByOwner = async (
    staffId: string,
    input: {
      name: string;
      contactPhone?: string;
      assignedBranch?: string;
      shiftTiming?: string;
      role: StaffRole;
      permissions: StaffPermissions;
    }
  ) => {
    ensureOwnerActor();
    const target = liveOrDemoStaff.find((s) => s.id === staffId);
    if (!target) throw new Error('Staff account not found.');
    const cleanName = input.name.trim().slice(0, LIMITS.staffNameMax);
    const cleanPhone = input.contactPhone?.trim().slice(0, LIMITS.phoneMax) || '';
    const fallbackBranch =
      (demoMode ? demoState?.profile.shopName : profile?.shopName) || 'Main Branch';
    const cleanBranch =
      input.assignedBranch?.trim().slice(0, LIMITS.branchNameMax) ||
      target.assignedBranch ||
      fallbackBranch;
    const cleanShiftTiming = input.shiftTiming?.trim().slice(0, LIMITS.shiftTimingMax) || '';
    if (!cleanName) throw new Error('Employee name cannot be empty.');
    if (!isValidOptionalPhone(cleanPhone)) {
      throw new Error('Enter a valid contact number (e.g. 0300-1234567) or leave it blank.');
    }
    const nowMs = Date.now();

    if (demoMode) {
      setDemoStaff((prev) =>
        prev.map((s) =>
          s.id === staffId
            ? {
                ...s,
                name: cleanName,
                contactPhone: cleanPhone || undefined,
                assignedBranch: cleanBranch,
                shiftTiming: cleanShiftTiming || undefined,
                role: input.role,
                permissions: input.permissions,
                updatedAt: Timestamp.fromMillis(nowMs),
              }
            : s
        )
      );
    } else {
      if (!user) throw new Error('Please sign in as shop owner first.');
      const updatePayload: Record<string, unknown> = {
        name: cleanName,
        contactPhone: cleanPhone,
        assignedBranch: cleanBranch,
        shiftTiming: cleanShiftTiming,
        role: input.role,
        permissions: input.permissions,
        updatedAt: serverTimestamp(),
      };
      try {
        await updateDoc(doc(db, 'users', user.uid, 'staff', staffId), updatePayload);
        if (localAuthSession?.token) {
          await syncLocalAuthUser({
            token: localAuthSession.token,
            id: staffId,
            ownerId: user.uid,
            username: target.username,
            name: cleanName,
            role: input.role,
            active: target.active,
            permissions: input.permissions,
            employeeCode: target.employeeCode,
            contactPhone: cleanPhone || undefined,
            assignedBranch: cleanBranch,
            shiftTiming: cleanShiftTiming || undefined,
            profileCompleted: target.profileCompleted,
          });
        }
      } catch (err) {
        throwFriendly(err, OperationType.UPDATE, `users/${user.uid}/staff/${staffId}`);
      }
    }
    if (staffSession?.staffId === staffId) {
      setStaffSession((prev) =>
        prev
          ? {
              ...prev,
              name: cleanName,
              contactPhone: cleanPhone || undefined,
              assignedBranch: cleanBranch || prev.assignedBranch,
              shiftTiming: cleanShiftTiming || undefined,
              role: input.role,
              permissions: input.permissions,
            }
          : prev
      );
    }
    await writeAuditLog(
      'permissions_changed',
      'staff',
      `Updated profile/permissions for @${target.username} (${STAFF_ROLE_LABELS[input.role]})`,
      staffId
    );
  };

  // Employees can ONLY update permitted personal fields (name & optional contact phone)
  const completeOwnEmployeeProfile = async (payload: { name: string; contactPhone: string }) => {
    if (!staffSession) throw new Error('No active employee session.');
    const cleanName = payload.name.trim().slice(0, LIMITS.staffNameMax);
    const cleanPhone = payload.contactPhone.trim().slice(0, LIMITS.phoneMax);
    if (!cleanName) throw new Error('Enter your full name.');
    if (!isValidOptionalPhone(cleanPhone)) {
      throw new Error('Enter a valid contact number (e.g. 0300-1234567) or leave it blank.');
    }
    const staffId = staffSession.staffId;
    const nowMs = Date.now();

    if (demoMode) {
      setDemoStaff((prev) =>
        prev.map((s) =>
          s.id === staffId
            ? {
                ...s,
                name: cleanName,
                contactPhone: cleanPhone || undefined,
                profileCompleted: true,
                updatedAt: Timestamp.fromMillis(nowMs),
              }
            : s
        )
      );
    } else {
      if (!user) throw new Error('Shop workspace is not connected.');
      try {
        await updateDoc(doc(db, 'users', user.uid, 'staff', staffId), {
          name: cleanName,
          contactPhone: cleanPhone,
          profileCompleted: true,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        throwFriendly(err, OperationType.UPDATE, `users/${user.uid}/staff/${staffId}`);
      }
    }
    setStaffSession((prev) =>
      prev
        ? {
            ...prev,
            name: cleanName,
            contactPhone: cleanPhone || undefined,
            profileCompleted: true,
          }
        : prev
    );
    await writeAuditLog(
      'staff_updated',
      'staff',
      `${cleanName} (${staffSession.employeeCode || staffSession.username}) completed/updated employee profile`,
      staffId
    );
  };

  const resetStaffPassword = async (staffId: string, newPassword: string) => {
    ensureOwnerActor();
    if (newPassword.length < 6) {
      throw new Error('New password must be at least 6 characters.');
    }
    const target = liveOrDemoStaff.find((s) => s.id === staffId);
    if (!target) throw new Error('Staff account not found.');
    const idToken = demoMode ? null : localAuthSession?.token ?? null;
    const passwordHash = await requestPasswordHash({
      password: newPassword,
      idToken,
      demoMode,
    });
    const nextVersion = Math.max(1, target.passwordVersion) + 1;
    const nowMs = Date.now();
    if (demoMode) {
      setDemoStaff((prev) =>
        prev.map((s) =>
          s.id === staffId
            ? {
                ...s,
                passwordHash,
                passwordVersion: nextVersion,
                updatedAt: Timestamp.fromMillis(nowMs),
              }
            : s
        )
      );
    } else {
      if (!user) throw new Error('Please sign in as shop owner first.');
      try {
        await updateDoc(doc(db, 'users', user.uid, 'staff', staffId), {
          passwordHash,
          passwordVersion: nextVersion,
          updatedAt: serverTimestamp(),
        });
        if (localAuthSession?.token) {
          await syncLocalAuthUser({
            token: localAuthSession.token,
            id: staffId,
            ownerId: user.uid,
            username: target.username,
            name: target.name,
            role: target.role,
            active: target.active,
            permissions: target.permissions,
            password: newPassword,
            passwordVersion: nextVersion,
            employeeCode: target.employeeCode,
            contactPhone: target.contactPhone,
            assignedBranch: target.assignedBranch,
            shiftTiming: target.shiftTiming,
            profileCompleted: target.profileCompleted,
          });
        }
      } catch (err) {
        throwFriendly(err, OperationType.UPDATE, `users/${user.uid}/staff/${staffId}`);
      }
    }
    await writeAuditLog(
      'password_reset',
      'staff',
      `Reset password for @${target.username} (v${nextVersion})`,
      staffId
    );
  };

  const handleStaffLogin = async (username: string, password: string) => {
    const cleanUser = normalizeUsername(username);
    const ownerUid = demoMode ? DEMO_OWNER_ID : user?.uid;
    if (!ownerUid) {
      throw new Error('Shop workspace is not initialized yet.');
    }
    const record = liveOrDemoStaff.find((s) => s.username.toLowerCase() === cleanUser);
    if (!record) {
      await writeAuditLog(
        'staff_login_failed',
        'auth',
        `Failed staff login attempt for @${cleanUser || 'unknown'}`
      );
      throw new Error('Invalid username or password.');
    }
    try {
      const idToken = demoMode ? null : localAuthSession?.token ?? null;
      const session = await verifyStaffCredentials({
        ownerId: ownerUid,
        staffId: record.id,
        employeeCode: resolveEmployeeCode(record.employeeCode, record.role, record.id),
        name: record.name,
        username: record.username,
        contactPhone: record.contactPhone,
        assignedBranch: record.assignedBranch,
        shiftTiming: record.shiftTiming,
        profileCompleted: Boolean(record.profileCompleted),
        password,
        role: record.role,
        active: record.active,
        permissions: record.permissions,
        passwordHash: record.passwordHash,
        passwordVersion: record.passwordVersion,
        idToken,
        demoMode,
      });
      setStaffSession(session);
      setShowStaffLogin(false);
      setStaffLoginNotice(null);
      const nextActor: ActiveActor = {
        kind: 'staff',
        id: session.staffId,
        employeeCode: session.employeeCode,
        name: session.name,
        username: session.username,
        contactPhone: session.contactPhone,
        assignedBranch: session.assignedBranch,
        shiftTiming: session.shiftTiming,
        profileCompleted: session.profileCompleted,
        role: session.role,
        permissions: session.permissions,
      };
      setActiveSection(getFirstAllowedSection(nextActor));
      setMobileMenuOpen(false);
      await writeAuditLog(
        'staff_login_success',
        'auth',
        `${session.name} (${session.employeeCode || session.username}) signed in on counter terminal`,
        session.staffId,
        nextActor
      );
    } catch (err) {
      await writeAuditLog(
        'staff_login_failed',
        'auth',
        `Failed staff login attempt for @${cleanUser}`,
        record.id
      );
      throw err;
    }
  };

  const handleStaffLogout = () => {
    setStaffSession(null);
    setStaffLoginNotice('Signed out from counter. Another employee can sign in below.');
    setShowStaffLogin(true);
  };

  const handleStartShift = async (openingCashPkr: number) => {
    if (!currentActor) throw new Error('Sign in before starting a shift.');
    const existingActive = liveOrDemoShifts.find(
      (s) => s.staffId === currentActor.id && s.status === 'active'
    );
    if (existingActive) {
      throw new Error('You already have an active shift running.');
    }
    const cleanCash = Math.max(0, roundPkr(Number(openingCashPkr) || 0));
    const shiftId = generateDocId('shf');
    const loginTime = new Date().toISOString();
    const nowMs = Date.now();

    if (demoMode) {
      const rec: ShiftRecord = {
        id: shiftId,
        ownerId: DEMO_OWNER_ID,
        staffId: currentActor.id,
        employeeCode: currentActor.employeeCode,
        staffName: currentActor.name,
        staffUsername: currentActor.username,
        staffRole: currentActor.role,
        status: 'active',
        loginTime,
        openingCashPkr: cleanCash,
        salesTotalPkr: 0,
        billsCount: 0,
        cashCollectedPkr: 0,
        refundsTotalPkr: 0,
        createdAt: Timestamp.fromMillis(nowMs),
        updatedAt: Timestamp.fromMillis(nowMs),
      };
      setDemoShifts((prev) => [rec, ...prev]);
      await writeAuditLog(
        'shift_started',
        'shift',
        `${currentActor.name} started shift (Opening cash: ${formatPkr(cleanCash)})`,
        shiftId
      );
      return;
    }
    if (!user) throw new Error('Please sign in first.');
    const uid = user.uid;
    const shiftDoc: Record<string, unknown> = {
      ownerId: uid,
      staffId: currentActor.id.slice(0, 128),
      staffName: currentActor.name.slice(0, LIMITS.staffNameMax),
      staffUsername: currentActor.username.slice(0, LIMITS.staffUsernameMax),
      staffRole: currentActor.role,
      status: 'active',
      loginTime,
      openingCashPkr: cleanCash,
      salesTotalPkr: 0,
      billsCount: 0,
      cashCollectedPkr: 0,
      refundsTotalPkr: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (currentActor.employeeCode) {
      shiftDoc.employeeCode = currentActor.employeeCode.slice(0, LIMITS.employeeCodeMax);
    }
    try {
      await setDoc(doc(db, 'users', uid, 'shifts', shiftId), shiftDoc);
      await writeAuditLog(
        'shift_started',
        'shift',
        `${currentActor.name} started shift (Opening cash: ${formatPkr(cleanCash)})`,
        shiftId
      );
    } catch (err) {
      throwFriendly(err, OperationType.WRITE, `users/${uid}/shifts/${shiftId}`);
    }
  };

  const handleEndShift = async (shiftId: string, notes?: string) => {
    const shift = liveOrDemoShifts.find((s) => s.id === shiftId);
    if (!shift) throw new Error('Shift record not found.');
    if (shift.status === 'closed') throw new Error('This shift is already closed.');
    if (
      currentActor?.kind === 'staff' &&
      shift.staffId !== currentActor.id &&
      !currentActor.permissions.viewAllShifts
    ) {
      throw new Error('You can only end your own shift.');
    }
    const logoutTime = new Date().toISOString();
    const metrics = computeShiftMetrics(
      { ...shift, logoutTime },
      demoMode && demoState ? demoState.posSales : posSales,
      demoMode && demoState ? demoState.refunds : refunds
    );
    const cleanNotes = notes?.trim().slice(0, 300);
    const nowMs = Date.now();

    if (demoMode) {
      setDemoShifts((prev) =>
        prev.map((s) =>
          s.id === shiftId
            ? {
                ...s,
                status: 'closed',
                logoutTime,
                salesTotalPkr: metrics.salesTotalPkr,
                billsCount: metrics.billsCount,
                cashCollectedPkr: metrics.cashCollectedPkr,
                refundsTotalPkr: metrics.refundsTotalPkr,
                notes: cleanNotes || s.notes,
                updatedAt: Timestamp.fromMillis(nowMs),
              }
            : s
        )
      );
      await writeAuditLog(
        'shift_ended',
        'shift',
        `${shift.staffName} ended shift (${metrics.billsCount} bills, ${formatPkr(metrics.salesTotalPkr)})`,
        shiftId
      );
      return;
    }
    if (!user) throw new Error('Please sign in first.');
    const uid = user.uid;
    const updateData: Record<string, unknown> = {
      status: 'closed',
      logoutTime,
      salesTotalPkr: metrics.salesTotalPkr,
      billsCount: metrics.billsCount,
      cashCollectedPkr: metrics.cashCollectedPkr,
      refundsTotalPkr: metrics.refundsTotalPkr,
      updatedAt: serverTimestamp(),
    };
    if (cleanNotes) updateData.notes = cleanNotes;
    try {
      await updateDoc(doc(db, 'users', uid, 'shifts', shiftId), updateData);
      await writeAuditLog(
        'shift_ended',
        'shift',
        `${shift.staffName} ended shift (${metrics.billsCount} bills, ${formatPkr(metrics.salesTotalPkr)})`,
        shiftId
      );
    } catch (err) {
      throwFriendly(err, OperationType.UPDATE, `users/${uid}/shifts/${shiftId}`);
    }
  };

  // --- Hybrid Offline+Online Sync Execution (idempotent replay, conflict-safe, never deletes unsynced data) ---
  const syncSingleItemToDemo = useCallback(
    async (item: OutboxItem): Promise<{ status: 'synced' | 'conflict'; syncedCode?: string; conflictReason?: string }> => {
      const currentDemo = demoStateRef.current;
      if (!currentDemo) return { status: 'conflict', conflictReason: 'Demo workspace is not loaded.' };

      if (item.type === 'pos_sale') {
        const p = item.payload;
        const already = currentDemo.posSales.find(
          (s) => s.clientRequestId === p.clientRequestId || s.id === p.clientRequestId
        );
        if (already) {
          return { status: 'synced', syncedCode: already.receiptNumber };
        }
        for (const line of p.items) {
          const prod = currentDemo.products.find((pr) => pr.id === line.productId);
          if (!prod) {
            return {
              status: 'conflict',
              conflictReason: `Product "${line.name}" is no longer in your demo catalog.`,
            };
          }
          if (!item.allowNegativeStockOverride && prod.quantity - line.quantity < 0) {
            return {
              status: 'conflict',
              conflictReason: `Insufficient stock for "${line.name}". Available: ${prod.quantity}, offline sale sold: ${line.quantity}.`,
            };
          }
        }
        const receiptNumber = computeNextLocalCode(
          currentDemo.posSales.map((s) => s.receiptNumber),
          'DKN',
          dateKeyFromIso(p.date)
        );
        const collectedPkr = Math.min(p.totalPkr, Math.max(0, roundPkr(p.amountTenderedPkr)));
        const sale: PosSaleRecord = {
          ...buildLocalPosSaleFromOutbox({ ...item, status: 'synced', syncedCode: receiptNumber }),
          receiptNumber,
          syncStatus: 'synced',
          notes: item.allowNegativeStockOverride
            ? `${p.notes ? `${p.notes} · ` : ''}Synced offline sale (${item.localCode}, stock override)`.slice(0, 300)
            : `${p.notes ? `${p.notes} · ` : ''}Synced from ${item.localCode}`.slice(0, 300),
        };
        const applyDemoSale = (prev: DemoWorkspaceState | null): DemoWorkspaceState | null => {
          if (!prev) return prev;
          if (prev.posSales.some((s) => s.clientRequestId === p.clientRequestId)) return prev;
          const qtyMap = new Map(p.items.map((it) => [it.productId, it.quantity]));
          const newMovements: InventoryMovementRecord[] = p.items.map((it) => {
            const cur = prev.products.find((pr) => pr.id === it.productId)?.quantity ?? 0;
            return {
              id: `mov_sync_${p.clientRequestId}_${it.productId}`.slice(0, 64),
              ownerId: DEMO_OWNER_ID,
              productId: it.productId,
              productName: it.name,
              sku: it.sku,
              changeType: 'sale',
              quantityChange: -it.quantity,
              previousQuantity: cur,
              newQuantity: cur - it.quantity,
              referenceId: receiptNumber,
              note: item.allowNegativeStockOverride
                ? `Synced offline ${item.localCode} (stock override)`
                : `Synced offline ${item.localCode}`,
            };
          });
          return {
            ...prev,
            products: prev.products.map((pr) => {
              const dec = qtyMap.get(pr.id);
              return dec ? { ...pr, quantity: pr.quantity - dec } : pr;
            }),
            movements: [...newMovements, ...prev.movements],
            posSales: [sale, ...prev.posSales],
            transactions:
              collectedPkr > 0 && !prev.transactions.some((t) => t.id === `demo_tx_${p.clientRequestId}`)
                ? [
                    {
                      id: `demo_tx_${p.clientRequestId}`,
                      ownerId: DEMO_OWNER_ID,
                      type: 'sale',
                      title: `${receiptNumber} · ${p.customerName}`,
                      category: 'POS Counter Sale',
                      amountPkr: collectedPkr,
                      paymentMethod: p.paymentMethod,
                      date: p.date,
                      notes: `Synced from offline ${item.localCode}`,
                    },
                    ...prev.transactions,
                  ]
                : prev.transactions,
          };
        };
        demoStateRef.current = applyDemoSale(demoStateRef.current);
        setDemoState(applyDemoSale);
        return { status: 'synced', syncedCode: receiptNumber };
      }

      if (item.type === 'invoice_create') {
        const inv = item.payload;
        const applyDemoInvoice = (prev: DemoWorkspaceState | null): DemoWorkspaceState | null => {
          if (!prev) return prev;
          if (
            prev.invoices.some(
              (x) =>
                x.id === inv.id ||
                x.invoiceNumber.toLowerCase() === inv.invoiceNumber.toLowerCase()
            )
          ) {
            return prev;
          }
          return {
            ...prev,
            invoices: [{ ownerId: DEMO_OWNER_ID, ...inv }, ...prev.invoices],
          };
        };
        demoStateRef.current = applyDemoInvoice(demoStateRef.current);
        setDemoState(applyDemoInvoice);
        return { status: 'synced', syncedCode: inv.invoiceNumber };
      }

      // expense_add
      const exp = item.payload;
      const applyDemoExpense = (prev: DemoWorkspaceState | null): DemoWorkspaceState | null => {
        if (!prev) return prev;
        if (prev.transactions.some((t) => t.id === exp.id)) return prev;
        return {
          ...prev,
          transactions: [{ ownerId: DEMO_OWNER_ID, ...exp }, ...prev.transactions],
        };
      };
      demoStateRef.current = applyDemoExpense(demoStateRef.current);
      setDemoState(applyDemoExpense);
      return { status: 'synced', syncedCode: item.localCode };
    },
    []
  );

  const syncSingleItemToFirestore = useCallback(
    async (uid: string, item: OutboxItem): Promise<string | undefined> => {
      if (item.type === 'pos_sale') {
        const p = item.payload;
        const saleId = p.clientRequestId;
        const dateKey = dateKeyFromIso(p.date);
        const counterRef = doc(db, 'users', uid, 'counters', `pos_${dateKey}`);
        const saleRef = doc(db, 'users', uid, 'posSales', saleId);
        const txLedgerRef = doc(db, 'users', uid, 'transactions', `tx_${saleId}`.slice(0, 64));
        const balanceDue = Math.max(
          0,
          roundPkr(p.balanceDuePkr ?? Math.max(0, p.totalPkr - p.amountTenderedPkr))
        );
        const paymentStatus: 'paid' | 'partial' | 'unpaid' =
          p.paymentStatus ??
          (p.totalPkr > 0 && balanceDue >= p.totalPkr
            ? 'unpaid'
            : balanceDue > 0
              ? 'partial'
              : 'paid');
        const collectedPkr = Math.min(p.totalPkr, Math.max(0, roundPkr(p.amountTenderedPkr)));
        let committedReceiptNumber = '';

        await runTransaction(db, async (tx) => {
          const existingSale = await tx.get(saleRef);
          if (existingSale.exists()) {
            committedReceiptNumber = String(existingSale.data().receiptNumber ?? item.localCode);
            return;
          }
          const counterSnap = await tx.get(counterRef);
          const nextSeq = counterSnap.exists() ? Number(counterSnap.data().seq ?? 0) + 1 : 1;
          const receiptNumber = formatSequentialCode('DKN', dateKey, nextSeq);

          const productSnaps: { ref: ReturnType<typeof doc>; line: PosSaleItem; curQty: number }[] = [];
          for (const line of p.items) {
            const pRef = doc(db, 'users', uid, 'products', line.productId);
            const pSnap = await tx.get(pRef);
            if (!pSnap.exists()) {
              throw new Error(`Product "${line.name}" is no longer in your catalog.`);
            }
            const curQty = Number(pSnap.data().quantity ?? 0);
            if (!item.allowNegativeStockOverride && curQty - line.quantity < 0) {
              throw new Error(
                `Insufficient stock for "${line.name}". Available: ${curQty}, offline sale sold: ${line.quantity}.`
              );
            }
            productSnaps.push({ ref: pRef, line, curQty });
          }

          let custSnapData: Record<string, unknown> | null = null;
          let custRef: ReturnType<typeof doc> | null = null;
          if (p.customerId) {
            custRef = doc(db, 'users', uid, 'customers', p.customerId);
            const cSnap = await tx.get(custRef);
            if (cSnap.exists()) custSnapData = cSnap.data();
          }

          if (counterSnap.exists()) {
            tx.update(counterRef, { seq: nextSeq, updatedAt: serverTimestamp() });
          } else {
            tx.set(counterRef, {
              ownerId: uid,
              prefix: 'DKN',
              dateKey,
              seq: 1,
              updatedAt: serverTimestamp(),
            });
          }

          for (const entry of productSnaps) {
            const newQty = entry.curQty - entry.line.quantity;
            tx.update(entry.ref, { quantity: newQty, updatedAt: serverTimestamp() });
            const movId = `mov_${saleId}_${entry.line.productId}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
            tx.set(doc(db, 'users', uid, 'inventoryMovements', movId), {
              ownerId: uid,
              productId: entry.line.productId,
              productName: entry.line.name,
              sku: entry.line.sku,
              changeType: 'sale',
              quantityChange: -entry.line.quantity,
              previousQuantity: entry.curQty,
              newQuantity: newQty,
              referenceId: receiptNumber,
              note: item.allowNegativeStockOverride
                ? `Synced offline ${item.localCode} (stock override)`
                : `Synced offline ${item.localCode}`,
              createdAt: serverTimestamp(),
            });
          }

          const saleDocData: Record<string, unknown> = {
            ownerId: uid,
            receiptNumber,
            clientRequestId: saleId,
            items: p.items,
            totalLineItems: p.totalLineItems ?? p.items.length,
            totalQuantity: p.totalQuantity ?? p.items.reduce((s, it) => s + it.quantity, 0),
            subtotalPkr: p.subtotalPkr,
            discountPkr: p.discountPkr,
            taxRatePercent: p.taxRatePercent,
            taxPkr: p.taxPkr,
            totalPkr: p.totalPkr,
            toBePaidPkr: p.toBePaidPkr ?? p.totalPkr,
            paymentMethod: p.paymentMethod,
            amountTenderedPkr: p.amountTenderedPkr,
            changeDuePkr: p.changeDuePkr,
            balanceDuePkr: balanceDue,
            paymentStatus,
            customerName: p.customerName.slice(0, LIMITS.customerNameMax),
            date: p.date,
            timeText: p.timeText.slice(0, 20),
            notes: `${p.notes ? `${p.notes} · ` : ''}Synced from ${item.localCode}`.slice(0, 300),
            createdAt: serverTimestamp(),
          };
          if (p.discountType) saleDocData.discountType = p.discountType;
          if (p.rebateDiscountPkr !== undefined) saleDocData.rebateDiscountPkr = p.rebateDiscountPkr;
          if (p.cardDiscountPkr !== undefined) saleDocData.cardDiscountPkr = p.cardDiscountPkr;
          if (p.voucherDiscountPkr !== undefined) saleDocData.voucherDiscountPkr = p.voucherDiscountPkr;
          if (p.voucherCode) saleDocData.voucherCode = p.voucherCode.slice(0, LIMITS.voucherCodeMax);
          if (p.rebateDetails) saleDocData.rebateDetails = p.rebateDetails.slice(0, LIMITS.rebateDetailsMax);
          if (p.salesTaxRatePercent !== undefined) saleDocData.salesTaxRatePercent = p.salesTaxRatePercent;
          if (p.salesTaxPkr !== undefined) saleDocData.salesTaxPkr = p.salesTaxPkr;
          if (p.posServiceChargeLabel) saleDocData.posServiceChargeLabel = p.posServiceChargeLabel.slice(0, LIMITS.posServiceChargeLabelMax);
          if (p.posServiceChargePkr !== undefined) saleDocData.posServiceChargePkr = p.posServiceChargePkr;
          if (p.paymentSplits && p.paymentSplits.length > 0) saleDocData.paymentSplits = p.paymentSplits;
          if (p.customerId) saleDocData.customerId = p.customerId;
          if (p.customerPhone) saleDocData.customerPhone = p.customerPhone.slice(0, LIMITS.phoneMax);
          if (p.loyaltyPointsEarned) saleDocData.loyaltyPointsEarned = p.loyaltyPointsEarned;
          if (p.loyaltyPointsRedeemed) saleDocData.loyaltyPointsRedeemed = p.loyaltyPointsRedeemed;
          if (p.loyaltyDiscountPkr) saleDocData.loyaltyDiscountPkr = p.loyaltyDiscountPkr;
          if (p.staffId) saleDocData.staffId = p.staffId.slice(0, 128);
          if (p.employeeCode) saleDocData.employeeCode = p.employeeCode.slice(0, LIMITS.employeeCodeMax);
          if (p.staffName) saleDocData.staffName = p.staffName.slice(0, LIMITS.staffNameMax);
          if (p.staffUsername) saleDocData.staffUsername = p.staffUsername.slice(0, LIMITS.staffUsernameMax);
          if (p.shiftId) saleDocData.shiftId = p.shiftId.slice(0, 128);
          tx.set(saleRef, saleDocData);

          if (collectedPkr > 0) {
            tx.set(txLedgerRef, {
              ownerId: uid,
              type: 'sale',
              title: `POS ${receiptNumber} · ${p.customerName}`.slice(0, LIMITS.titleMax),
              category: 'POS Counter Sale',
              amountPkr: collectedPkr,
              paymentMethod: p.paymentMethod,
              date: p.date,
              notes: `Synced offline ${item.localCode}`.slice(0, LIMITS.notesMax),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }

          if (custRef && custSnapData) {
            const curPts = Math.max(0, Math.floor(Number(custSnapData.loyaltyPoints ?? 0)));
            const redeemPts = Math.min(curPts, Math.max(0, Math.floor(p.loyaltyPointsRedeemed ?? 0)));
            const earnPts = Math.max(0, Math.floor(p.loyaltyPointsEarned ?? 0));
            const nextPts = curPts - redeemPts + earnPts;
            tx.update(custRef, {
              totalPurchasesPkr: Number(custSnapData.totalPurchasesPkr ?? 0) + p.totalPkr,
              purchaseCount: Number(custSnapData.purchaseCount ?? 0) + 1,
              lastPurchaseDate: p.date,
              loyaltyPoints: nextPts,
              lifetimePointsEarned: Number(custSnapData.lifetimePointsEarned ?? 0) + earnPts,
              lifetimePointsRedeemed: Number(custSnapData.lifetimePointsRedeemed ?? 0) + redeemPts,
              updatedAt: serverTimestamp(),
            });
          }

          committedReceiptNumber = receiptNumber;
        });

        return committedReceiptNumber;
      }

      if (item.type === 'invoice_create') {
        const inv = item.payload;
        const invRef = doc(db, 'users', uid, 'invoices', inv.id);
        const existing = await getDoc(invRef);
        if (existing.exists()) return String(existing.data().invoiceNumber ?? inv.invoiceNumber);
        const docData: Record<string, unknown> = {
          ownerId: uid,
          invoiceNumber: inv.invoiceNumber,
          customerName: inv.customerName,
          customerPhone: inv.customerPhone,
          customerAddress: inv.customerAddress,
          items: inv.items,
          subtotalPkr: inv.subtotalPkr,
          discountPkr: inv.discountPkr,
          taxPkr: inv.taxPkr,
          deliveryPkr: inv.deliveryPkr,
          totalPkr: inv.totalPkr,
          status: inv.status,
          paymentMethod: inv.paymentMethod,
          issueDate: inv.issueDate,
          notes: inv.notes,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (inv.customerId) docData.customerId = inv.customerId;
        await setDoc(invRef, docData);
        return inv.invoiceNumber;
      }

      const exp = item.payload;
      const txRef = doc(db, 'users', uid, 'transactions', exp.id);
      const existingTx = await getDoc(txRef);
      if (existingTx.exists()) return item.localCode;
      await setDoc(txRef, {
        ownerId: uid,
        type: exp.type,
        title: exp.title,
        category: exp.category,
        amountPkr: exp.amountPkr,
        paymentMethod: exp.paymentMethod,
        date: exp.date,
        notes: exp.notes,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return item.localCode;
    },
    []
  );

  const runOutboxSync = useCallback(
    async (options?: { onlyItemId?: string; forceIncludeConflicts?: boolean }) => {
      if (!effectiveOnline || syncInProgressRef.current) return;
      const wsId = demoMode ? DEMO_OWNER_ID : user?.uid;
      if (!wsId) return;

      const latest = await listOutboxItems(wsId);
      const queue = latest.filter((it) => {
        if (options?.onlyItemId) return it.id === options.onlyItemId && it.status !== 'synced';
        if (it.status === 'synced') return false;
        if (it.status === 'conflict' && !options?.forceIncludeConflicts) return false;
        return true;
      });
      if (queue.length === 0) {
        const nowIso = new Date().toISOString();
        await setLastSyncedAt(wsId, nowIso);
        setLastSyncedAtState(nowIso);
        return;
      }

      syncInProgressRef.current = true;
      setIsSyncing(true);
      let syncedAny = 0;
      let conflictAny = 0;

      try {
        for (const item of queue) {
          const syncingCopy: OutboxItem = {
            ...item,
            status: 'syncing',
            attempts: item.attempts + 1,
            updatedAtIso: new Date().toISOString(),
          };
          await upsertOutboxItem(syncingCopy);
          setOutboxItems((prev) => prev.map((x) => (x.id === item.id ? syncingCopy : x)));

          try {
            if (demoMode) {
              const res = await syncSingleItemToDemo(syncingCopy);
              if (res.status === 'synced') {
                const done: OutboxItem = {
                  ...syncingCopy,
                  status: 'synced',
                  syncedCode: res.syncedCode,
                  lastError: undefined,
                  conflictReason: undefined,
                  updatedAtIso: new Date().toISOString(),
                };
                await upsertOutboxItem(done);
                setOutboxItems((prev) => prev.map((x) => (x.id === item.id ? done : x)));
                syncedAny += 1;
              } else {
                const conflictItem: OutboxItem = {
                  ...syncingCopy,
                  status: 'conflict',
                  conflictReason: res.conflictReason,
                  updatedAtIso: new Date().toISOString(),
                };
                await upsertOutboxItem(conflictItem);
                setOutboxItems((prev) => prev.map((x) => (x.id === item.id ? conflictItem : x)));
                conflictAny += 1;
              }
            } else if (user) {
              const syncedCode = await syncSingleItemToFirestore(user.uid, syncingCopy);
              const done: OutboxItem = {
                ...syncingCopy,
                status: 'synced',
                syncedCode: syncedCode || item.localCode,
                lastError: undefined,
                conflictReason: undefined,
                updatedAtIso: new Date().toISOString(),
              };
              await upsertOutboxItem(done);
              setOutboxItems((prev) => prev.map((x) => (x.id === item.id ? done : x)));
              syncedAny += 1;
            }
          } catch (err) {
            const classified = classifySyncError(err);
            if (classified.kind === 'duplicate') {
              const done: OutboxItem = {
                ...syncingCopy,
                status: 'synced',
                lastError: undefined,
                conflictReason: undefined,
                updatedAtIso: new Date().toISOString(),
              };
              await upsertOutboxItem(done);
              setOutboxItems((prev) => prev.map((x) => (x.id === item.id ? done : x)));
              syncedAny += 1;
            } else if (classified.kind === 'conflict') {
              const conflictItem: OutboxItem = {
                ...syncingCopy,
                status: 'conflict',
                conflictReason: classified.message,
                updatedAtIso: new Date().toISOString(),
              };
              await upsertOutboxItem(conflictItem);
              setOutboxItems((prev) => prev.map((x) => (x.id === item.id ? conflictItem : x)));
              conflictAny += 1;
            } else {
              const pendingItem: OutboxItem = {
                ...syncingCopy,
                status: 'pending',
                lastError: classified.message,
                updatedAtIso: new Date().toISOString(),
              };
              await upsertOutboxItem(pendingItem);
              setOutboxItems((prev) => prev.map((x) => (x.id === item.id ? pendingItem : x)));
              // Stop flushing on transient network drop so order is preserved
              break;
            }
          }
        }

        if (syncedAny > 0) {
          const nowIso = new Date().toISOString();
          await setLastSyncedAt(wsId, nowIso);
          setLastSyncedAtState(nowIso);
          setSyncNotice(
            `Synchronized ${syncedAny} offline record${syncedAny > 1 ? 's' : ''}${
              conflictAny > 0 ? ` · ${conflictAny} conflict${conflictAny > 1 ? 's' : ''} need review.` : '.'
            }`
          );
        } else if (conflictAny > 0) {
          setSyncNotice(
            `${conflictAny} offline sale${conflictAny > 1 ? 's' : ''} paused due to stock conflict. Open Sync Status to resolve safely.`
          );
        }
        broadcastSyncMessage('outbox_updated', wsId);
      } finally {
        syncInProgressRef.current = false;
        setIsSyncing(false);
      }
    },
    [demoMode, effectiveOnline, syncSingleItemToDemo, syncSingleItemToFirestore, user]
  );

  // Auto-sync when connectivity returns and pending items exist
  useEffect(() => {
    if (!effectiveOnline || !autoSyncEnabled || !activeWorkspaceId) return;
    const hasPending = outboxItems.some((it) => it.status === 'pending');
    if (!hasPending) return;
    const timer = window.setTimeout(() => {
      void runOutboxSync();
    }, 600);
    return () => window.clearTimeout(timer);
  }, [activeWorkspaceId, autoSyncEnabled, effectiveOnline, outboxItems, runOutboxSync]);

  // Cross-tab / multi-window real-time sync updates via BroadcastChannel
  useEffect(() => {
    return subscribeSyncChannel((msg) => {
      if (!activeWorkspaceId || msg.workspaceId !== activeWorkspaceId) return;
      void refreshOutboxFromDb(activeWorkspaceId);
      if (demoMode && (msg.type === 'snapshot_updated' || msg.type === 'backup_restored')) {
        void loadWorkspaceSnapshot(DEMO_OWNER_ID).then((snap) => {
          if (!snap || !snap.profile) return;
          setDemoState((prev) =>
            prev
              ? {
                  ...prev,
                  profile: snap.profile!,
                  products: snap.products,
                  posSales: snap.posSales,
                  invoices: snap.invoices,
                  transactions: snap.transactions,
                  customers: snap.customers,
                }
              : prev
          );
        });
      }
    });
  }, [activeWorkspaceId, demoMode, refreshOutboxFromDb]);

  // Debounced local snapshot persistence into IndexedDB (keeps offline catalog & settings fresh)
  useEffect(() => {
    if (!activeWorkspaceId) return;
    const snapProfile = demoMode && demoState ? demoState.profile : profile;
    if (!snapProfile) return;
    const timer = window.setTimeout(() => {
      const snapshot: WorkspaceSnapshot = {
        workspaceId: activeWorkspaceId,
        savedAtIso: new Date().toISOString(),
        profile: snapProfile,
        products: demoMode && demoState ? demoState.products : products,
        movements: demoMode && demoState ? demoState.movements : movements,
        customers: demoMode && demoState ? demoState.customers : customers,
        loyaltyTransactions:
          demoMode && demoState ? demoState.loyaltyTransactions : loyaltyTransactions,
        suppliers: demoMode && demoState ? demoState.suppliers : suppliers,
        purchases: demoMode && demoState ? demoState.purchases : purchases,
        supplierPayments:
          demoMode && demoState ? demoState.supplierPayments : supplierPayments,
        posSales: demoMode && demoState ? demoState.posSales : posSales,
        refunds: demoMode && demoState ? demoState.refunds : refunds,
        transactions: demoMode && demoState ? demoState.transactions : transactions,
        invoices: demoMode && demoState ? demoState.invoices : invoices,
        shifts: demoMode ? demoShifts : shifts,
      };
      void saveWorkspaceSnapshot(snapshot);
    }, 900);
    return () => window.clearTimeout(timer);
  }, [
    activeWorkspaceId,
    customers,
    demoMode,
    demoShifts,
    demoState,
    invoices,
    loyaltyTransactions,
    movements,
    posSales,
    products,
    profile,
    purchases,
    refunds,
    shifts,
    supplierPayments,
    suppliers,
    transactions,
  ]);

  const handleToggleSimulatedOffline = async (enabled: boolean) => {
    setSimulatedOfflineState(enabled);
    await setSimulatedOffline(enabled);
    if (!enabled && isOnline) {
      setSyncNotice('Back online — checking pending transactions...');
      window.setTimeout(() => {
        void runOutboxSync();
      }, 250);
    } else if (enabled) {
      setSyncNotice('Offline Mode enabled — POS sales save locally until you switch back online.');
    }
  };

  const handleToggleAutoSync = async (enabled: boolean) => {
    setAutoSyncEnabledState(enabled);
    await setAutoSyncEnabled(enabled);
  };

  const handleSaveDeviceName = async (name: string) => {
    const clean = await saveDeviceName(name);
    setDeviceName(clean);
  };

  const handleRetryOutboxItem = async (itemId: string) => {
    await runOutboxSync({ onlyItemId: itemId, forceIncludeConflicts: true });
  };

  const handleResolveConflictAllowNegative = async (itemId: string) => {
    const target = outboxItems.find((it) => it.id === itemId);
    if (!target || target.type !== 'pos_sale') return;
    const updated: OutboxItem = {
      ...target,
      status: 'pending',
      allowNegativeStockOverride: true,
      conflictReason: undefined,
      updatedAtIso: new Date().toISOString(),
    };
    await upsertOutboxItem(updated);
    setOutboxItems((prev) => prev.map((x) => (x.id === itemId ? updated : x)));
    await runOutboxSync({ onlyItemId: itemId, forceIncludeConflicts: true });
  };

  const handleClearSyncedOutbox = async () => {
    if (!activeWorkspaceId) return;
    await clearSyncedOutboxItems(activeWorkspaceId);
    await refreshOutboxFromDb(activeWorkspaceId);
    broadcastSyncMessage('outbox_updated', activeWorkspaceId);
  };

  const handleExportBackup = async () => {
    const wsId = activeWorkspaceId || DEMO_OWNER_ID;
    const snapshot: WorkspaceSnapshot = {
      workspaceId: wsId,
      savedAtIso: new Date().toISOString(),
      profile: demoMode && demoState ? demoState.profile : profile,
      products: demoMode && demoState ? demoState.products : products,
      movements: demoMode && demoState ? demoState.movements : movements,
      customers: demoMode && demoState ? demoState.customers : customers,
      loyaltyTransactions:
        demoMode && demoState ? demoState.loyaltyTransactions : loyaltyTransactions,
      suppliers: demoMode && demoState ? demoState.suppliers : suppliers,
      purchases: demoMode && demoState ? demoState.purchases : purchases,
      supplierPayments: demoMode && demoState ? demoState.supplierPayments : supplierPayments,
      posSales: demoMode && demoState ? demoState.posSales : posSales,
      refunds: demoMode && demoState ? demoState.refunds : refunds,
      transactions: demoMode && demoState ? demoState.transactions : transactions,
      invoices: demoMode && demoState ? demoState.invoices : invoices,
      shifts: demoMode ? demoShifts : shifts,
    };
    const backup = createBackupFile({
      workspaceId: wsId,
      deviceId,
      deviceName,
      snapshot,
      outbox: outboxItems,
    });
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dukaanai-backup-${todayIsoDate()}-${deviceId.slice(-4)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setSyncNotice('Local backup downloaded safely (.json).');
  };

  const handleRestoreBackup = async (rawJson: string) => {
    const backup = parseAndValidateBackup(rawJson);
    const wsId = activeWorkspaceId || backup.workspaceId || DEMO_OWNER_ID;
    const currentLocalOutbox = await listOutboxItems(wsId);
    const mergedOutbox = mergeOutboxPreservingUnsynced(
      currentLocalOutbox,
      backup.outbox.map((it) => ({ ...it, workspaceId: wsId }))
    );
    const preservedUnsyncedCount = mergedOutbox.filter((i) => i.status !== 'synced').length;

    await replaceOutboxForWorkspace(wsId, mergedOutbox);
    setOutboxItems(mergedOutbox);

    const restoredSnap: WorkspaceSnapshot = {
      ...backup.snapshot,
      workspaceId: wsId,
      savedAtIso: new Date().toISOString(),
    };
    await saveWorkspaceSnapshot(restoredSnap);

    if (demoMode) {
      setDemoState((prev) => {
        const base = prev ?? createDemoWorkspaceState();
        return {
          ...base,
          profile: restoredSnap.profile ?? base.profile,
          products: restoredSnap.products,
          movements: restoredSnap.movements ?? base.movements,
          customers: restoredSnap.customers ?? base.customers,
          loyaltyTransactions: restoredSnap.loyaltyTransactions ?? base.loyaltyTransactions,
          suppliers: restoredSnap.suppliers ?? base.suppliers,
          purchases: restoredSnap.purchases ?? base.purchases,
          supplierPayments: restoredSnap.supplierPayments ?? base.supplierPayments,
          posSales: restoredSnap.posSales,
          refunds: restoredSnap.refunds ?? base.refunds,
          transactions: restoredSnap.transactions ?? base.transactions,
          invoices: restoredSnap.invoices ?? base.invoices,
        };
      });
    } else if (user && !effectiveOnline) {
      if (restoredSnap.profile) setProfile(restoredSnap.profile);
      setProducts(restoredSnap.products);
      setCustomers(restoredSnap.customers ?? []);
      setPosSales(restoredSnap.posSales);
      setInvoices(restoredSnap.invoices ?? []);
      setTransactions(restoredSnap.transactions ?? []);
    }

    broadcastSyncMessage('backup_restored', wsId);
    return {
      productsCount: restoredSnap.products.length,
      salesCount: restoredSnap.posSales.length,
      invoicesCount: (restoredSnap.invoices ?? []).length,
      preservedUnsyncedCount,
    };
  };

  const syncSummary = useMemo(
    () =>
      computeSyncSummary({
        isOnline: effectiveOnline,
        isSyncing,
        outbox: outboxItems,
        lastSyncedAt,
      }),
    [effectiveOnline, isSyncing, lastSyncedAt, outboxItems]
  );

  const activeProfile = demoMode && demoState ? demoState.profile : profile;
  const activeActorKey = demoMode
    ? 'demo'
    : currentActor?.id || user?.uid || null;
  useEffect(() => {
    bindUserKey(activeActorKey, activeProfile?.defaultLanguage);
  }, [activeActorKey, activeProfile?.defaultLanguage, bindUserKey]);
  const baseProducts = demoMode && demoState ? demoState.products : products;
  const activeProducts = useMemo(
    () => applyPendingOutboxToProducts(baseProducts, outboxItems),
    [baseProducts, outboxItems]
  );
  const activeMovements = demoMode && demoState ? demoState.movements : movements;
  const activeCustomers = demoMode && demoState ? demoState.customers : customers;
  const activeLoyaltyTx =
    demoMode && demoState ? demoState.loyaltyTransactions : loyaltyTransactions;
  const activeSuppliers = demoMode && demoState ? demoState.suppliers : suppliers;
  const activePurchases = demoMode && demoState ? demoState.purchases : purchases;
  const activeSupplierPayments =
    demoMode && demoState ? demoState.supplierPayments : supplierPayments;
  const basePosSales = demoMode && demoState ? demoState.posSales : posSales;
  const activePosSales = useMemo(
    () => mergeSalesWithOutbox(basePosSales, outboxItems),
    [basePosSales, outboxItems]
  );
  const activeRefunds = demoMode && demoState ? demoState.refunds : refunds;
  const baseTransactions = demoMode && demoState ? demoState.transactions : transactions;
  const activeTransactions = useMemo(
    () => mergeTransactionsWithOutbox(baseTransactions, outboxItems),
    [baseTransactions, outboxItems]
  );
  const baseInvoices = demoMode && demoState ? demoState.invoices : invoices;
  const activeInvoices = useMemo(
    () => mergeInvoicesWithOutbox(baseInvoices, outboxItems),
    [baseInvoices, outboxItems]
  );
  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#FFFFFF] dark:bg-[#0B1120] flex items-center justify-center">
        <div className="text-center">
          <p className="font-display text-2xl font-bold tracking-tight text-[#0F172A] dark:text-white">
            Dukaan<span className="text-[#2563EB] dark:text-blue-400">AI</span>
          </p>
          <p className="text-xs text-[#64748B] dark:text-slate-400 mt-1.5">Initializing workspace...</p>
        </div>
      </div>
    );
  }

  if (!user && !demoMode) {
    return (
      <>
        <LandingPage
          onSignIn={handleOpenSignIn}
          onCreateAccount={handleOpenRegister}
          onTryDemo={enterDemoMode}
          signingIn={signingIn}
          authError={authError}
        />
        <AuthModal
          open={authModalOpen}
          initialMode={authModalMode}
          isOnline={isOnline}
          hasLocalOwner={localAuthStatus.hasOwner}
          localOwnerUsername={localAuthStatus.ownerUsername}
          busy={signingIn}
          error={authError}
          onClose={() => setAuthModalOpen(false)}
          onClearError={() => setAuthError(null)}
          onSignIn={handleBuiltInSignIn}
          onRegisterOwner={handleRegisterOwner}
        />
      </>
    );
  }

  if (!demoMode && !profileChecked) {
    return (
      <div className="min-h-screen bg-[#FFFFFF] dark:bg-[#0B1120] flex items-center justify-center">
        <div className="text-center">
          <p className="font-display text-2xl font-bold tracking-tight text-[#0F172A] dark:text-white">
            Dukaan<span className="text-[#2563EB] dark:text-blue-400">AI</span>
          </p>
          <p className="text-xs text-[#64748B] dark:text-slate-400 mt-1.5">Loading your shop profile...</p>
        </div>
      </div>
    );
  }

  if (!demoMode && needsOnboarding && user) {
    return (
      <Suspense
        fallback={
          <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#0B1120] flex items-center justify-center text-xs text-[#64748B] dark:text-slate-400">
            Loading setup wizard...
          </div>
        }
      >
        <OnboardingWizard
          initialOwnerName={profile?.displayName || user.displayName || ''}
          userEmail={user.email || ''}
          onComplete={saveShopProfile}
          onTryDemo={enterDemoMode}
          onSignOut={handleSignOut}
        />
      </Suspense>
    );
  }

  const activeAiRecords = demoMode && demoState ? demoState.aiRecords : aiRecords;
  const activeEmail = demoMode ? 'Sample Mode (Not saved)' : user?.email || '';
  const activeDataLoading = demoMode ? false : dataLoading;

  const crmStats = computeCrmDashboardStats({
    customers: activeCustomers,
    posSales: activePosSales,
    invoices: activeInvoices,
    loyaltyTransactions: activeLoyaltyTx,
    referenceDateIso: todayIsoDate(),
  });

  const lowStockCount = activeProducts.filter((p) => p.quantity <= p.lowStockThreshold).length;

  const activeActor: ActiveActor = currentActor ?? {
    kind: 'owner',
    id: demoMode ? DEMO_OWNER_ID : user?.uid ?? '',
    name: activeProfile?.displayName || activeProfile?.shopName || 'Shop Owner',
    username: 'owner',
    role: 'owner',
    permissions: OWNER_PERMISSIONS,
  };
  const activeShift =
    liveOrDemoShifts.find((s) => s.staffId === activeActor.id && s.status === 'active') ?? null;
  const activeShiftMetrics = activeShift
    ? computeShiftMetrics(activeShift, activePosSales, activeRefunds)
    : null;
  const visibleNavItems = NAV_ITEMS.filter((item) => canActorAccessSection(activeActor, item.id));
  const visibleMobileNav = MOBILE_BOTTOM_NAV.filter((item) =>
    canActorAccessSection(activeActor, item.id)
  );
  const isPosNoScroll = activeSection === 'pos';

  const isPosSubView = activeSection === 'pos' || activeSection === 'sales';
  const activeNavMeta =
    activeSection === 'sales'
      ? { id: 'sales' as NavSection, label: t('nav.sales') }
      : activeSection === 'invoices'
        ? { id: 'invoices' as NavSection, label: t('nav.invoices') }
        : (() => {
            const found = NAV_ITEMS.find((item) => item.id === activeSection) ?? NAV_ITEMS[0];
            return { ...found, label: t(`nav.${found.id}`) };
          })();

  return (
    <div
      className={`min-h-screen ambient-bg text-[#1E293B] flex flex-col lg:flex-row ${
        isPosNoScroll ? 'lg:h-screen lg:overflow-hidden' : ''
      }`}
    >
      {/* Desktop Navy Sidebar (Collapsible 256px <-> 72px icon rail) */}
      <aside
        className={`no-print hidden lg:flex lg:flex-col lg:fixed lg:inset-y-0 ${
          isRtl ? 'lg:right-0 lg:left-auto' : 'lg:left-0'
        } sidebar-navy text-slate-200 z-20 transition-[width] duration-200 ease-out ${
          sidebarCollapsed ? 'lg:w-[72px]' : 'lg:w-64'
        }`}
      >
        <div
          className={`h-14 flex items-center border-b border-white/[0.08] ${
            sidebarCollapsed ? 'px-2 justify-center' : 'px-4 justify-between'
          }`}
        >
          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={() => navigate('overview')}
              className="flex items-center gap-3 text-left rounded-xl px-1 py-1 hover:opacity-95 transition-opacity whitespace-nowrap cursor-pointer"
            >
              <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#3B82F6] via-[#8B5CF6] to-[#14B8A6] flex items-center justify-center shadow-[0_6px_18px_-4px_rgba(59,130,246,0.55)] shrink-0 font-display text-xs font-extrabold text-white tracking-tight">
                DA
              </span>
              <span className="flex flex-col leading-none">
                <span className="font-display text-[17px] font-bold tracking-[-0.025em] text-white">
                  Dukaan<span className="text-[#5EEAD4]">AI</span>
                </span>
                <span className="text-[10px] font-medium text-slate-400 mt-1 tracking-wide">
                  Desktop Retail Suite
                </span>
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={toggleSidebar}
            title={sidebarCollapsed ? t('header.expandSidebar') : t('header.collapseSidebar')}
            aria-label={sidebarCollapsed ? t('header.expandSidebar') : t('header.collapseSidebar')}
            className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className={`w-4 h-4 ${isRtl ? 'scale-x-[-1]' : ''}`} />
            ) : (
              <PanelLeftClose className={`w-4 h-4 ${isRtl ? 'scale-x-[-1]' : ''}`} />
            )}
          </button>
        </div>

        <nav
          aria-label="Primary navigation"
          className={`flex-1 py-2 space-y-0.5 overflow-y-auto ${sidebarCollapsed ? 'px-2' : 'px-2.5'}`}
        >
          {visibleNavItems.map((item, idx) => {
            const Icon = item.icon;
            const active =
              item.id === 'pos' ? isPosSubView : activeSection === item.id;
            const itemLabel = t(`nav.${item.id}`);
            const prevGroup = idx > 0 ? visibleNavItems[idx - 1].group : item.group;
            const showDivider = idx > 0 && item.group !== prevGroup;
            return (
              <div key={item.id}>
                {showDivider && (
                  <div className="my-1.5 mx-2 h-px bg-white/[0.08]" aria-hidden="true" />
                )}
                <button
                  type="button"
                  onClick={() => navigate(item.id)}
                  title={sidebarCollapsed ? itemLabel : undefined}
                  aria-label={itemLabel}
                  className={`group relative w-full flex items-center text-[13px] font-medium rounded-lg transition-all duration-150 whitespace-nowrap cursor-pointer ${
                    sidebarCollapsed
                      ? 'justify-center px-2 py-2'
                      : 'justify-between px-2.5 py-1.5'
                  } ${
                    active
                      ? 'text-white'
                      : 'text-slate-300/90 hover:text-white hover:bg-white/[0.07]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="sidebarActivePill"
                      transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                      className="absolute inset-0 rounded-lg sidebar-active-item"
                    />
                  )}
                  <span className={`relative flex items-center min-w-0 ${sidebarCollapsed ? '' : 'gap-2.5'}`}>
                    <span
                      className={`w-6 h-6 rounded-md flex items-center justify-center shrink-0 transition-colors duration-150 ${
                        active
                          ? 'bg-white/20 text-white'
                          : 'bg-white/[0.05] group-hover:bg-white/[0.1]'
                      }`}
                    >
                      <Icon
                        className={`w-[15px] h-[15px] shrink-0 ${
                          active ? 'text-white' : item.iconColor
                        }`}
                      />
                    </span>
                    {!sidebarCollapsed && <span className="truncate">{itemLabel}</span>}
                  </span>
                  {item.id === 'inventory' && lowStockCount > 0 && (
                    sidebarCollapsed ? (
                      <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-amber-400 ring-2 ring-[#111827]" />
                    ) : (
                      <span
                        className={`relative font-mono text-[10.5px] font-bold px-1.5 py-0.5 leading-none rounded tabular-nums ${
                          active
                            ? 'bg-white/20 text-white'
                            : 'bg-amber-400/20 text-amber-300 border border-amber-400/30'
                        }`}
                      >
                        {lowStockCount}
                      </span>
                    )
                  )}
                </button>
              </div>
            );
          })}
        </nav>

        <div className={`border-t border-white/[0.08] bg-[#0B1120]/70 ${sidebarCollapsed ? 'p-2' : 'p-3'}`}>
          {activeActor.kind === 'owner' ? (
            <button
              type="button"
              onClick={() => navigate('settings')}
              title={sidebarCollapsed ? activeProfile?.shopName || 'Shop Settings' : undefined}
              className={`w-full flex items-center min-w-0 text-left rounded-xl hover:bg-white/10 p-1.5 transition-colors cursor-pointer ${
                sidebarCollapsed ? 'justify-center' : 'gap-3'
              }`}
            >
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-sky-500/25 to-indigo-500/30 border border-sky-400/30 text-sky-200 flex items-center justify-center font-display text-xs font-bold shrink-0 overflow-hidden">
                {isValidLogoDataUrl(activeProfile?.logoDataUrl) ? (
                  <img
                    src={activeProfile?.logoDataUrl}
                    alt={`${activeProfile?.shopName || 'Shop'} logo`}
                    className="w-full h-full object-contain p-0.5 bg-white"
                  />
                ) : (
                  (activeProfile?.shopName || 'Dukaan').slice(0, 2).toUpperCase()
                )}
              </div>
              {!sidebarCollapsed && (
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-white truncate">
                    {activeProfile?.shopName || 'My Shop'}
                  </p>
                  <p className="text-[11px] text-slate-400 truncate mt-0.5">{activeEmail}</p>
                </div>
              )}
            </button>
          ) : (
            <div
              className={`w-full flex items-center min-w-0 p-1 ${
                sidebarCollapsed ? 'justify-center' : 'gap-3'
              }`}
            >
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-emerald-500/25 to-teal-500/30 border border-emerald-400/30 text-emerald-200 flex items-center justify-center font-display text-xs font-bold shrink-0">
                {activeActor.name.slice(0, 2).toUpperCase()}
              </div>
              {!sidebarCollapsed && (
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-white truncate">
                    {activeActor.name}
                  </p>
                  <p className="text-[11px] text-slate-400 truncate mt-0.5">
                    {STAFF_ROLE_LABELS[activeActor.role]} · @{activeActor.username}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Header */}
      <header className="no-print lg:hidden sticky top-0 z-30 h-14 bg-[#0D1A33] border-b border-white/10 px-2.5 sm:px-4 flex items-center justify-between gap-1.5 shadow-sm">
        <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => navigate('overview')}
            className="flex items-center gap-1.5 font-display text-sm sm:text-base font-bold tracking-[-0.02em] text-white shrink-0"
          >
            <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-[#3B82F6] via-[#8B5CF6] to-[#14B8A6] flex items-center justify-center text-[10px] font-extrabold text-white">
              DA
            </span>
            <span className="hidden min-[380px]:inline">
              Dukaan<span className="text-[#5EEAD4]">AI</span>
            </span>
          </button>
          <span className="text-slate-500 shrink-0 hidden sm:inline" aria-hidden="true">/</span>
          <span className="text-xs font-medium text-slate-300 truncate hidden sm:inline">
            {activeNavMeta.label}
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <ThemeToggle variant="dark" className="w-8 h-8 rounded-lg" />
          <LanguageSwitcher variant="dark" />
          <SyncStatusPill summary={syncSummary} onClick={() => setSyncCenterOpen(true)} compact />
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label={t('header.toggleNav')}
            className="w-9 h-9 flex items-center justify-center text-slate-200 hover:text-white hover:bg-white/10 rounded-lg transition-colors shrink-0"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </header>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className={`no-print lg:hidden fixed inset-0 top-14 z-40 bg-slate-950/45 backdrop-blur-[2px] flex ${
              isRtl ? 'justify-end' : 'justify-start'
            }`}
            onClick={() => setMobileMenuOpen(false)}
          >
            <motion.div
              initial={{ x: isRtl ? 260 : -260 }}
              animate={{ x: 0 }}
              exit={{ x: isRtl ? 260 : -260 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="w-72 max-w-[85vw] h-full sidebar-navy p-4 flex flex-col shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex-1 space-y-1 overflow-y-auto pr-1">
                {visibleNavItems.map((item) => {
                  const Icon = item.icon;
                  const active =
                    item.id === 'pos' ? isPosSubView : activeSection === item.id;
                  const itemLabel = t(`nav.${item.id}`);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigate(item.id)}
                      className={`w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium rounded-xl transition-all ${
                        active
                          ? 'sidebar-active-item text-white'
                          : 'text-slate-300 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-3">
                        <Icon
                          className={`w-[18px] h-[18px] ${
                            active ? 'text-white' : item.iconColor
                          }`}
                        />
                        {itemLabel}
                      </span>
                      {item.id === 'inventory' && lowStockCount > 0 && (
                        <span
                          className={`font-mono text-[11px] font-bold px-1.5 py-0.5 rounded-md tabular-nums ${
                            active
                              ? 'bg-white/20 text-white'
                              : 'bg-amber-400/20 text-amber-300'
                          }`}
                        >
                          {lowStockCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              <div className="pt-4 mt-4 border-t border-white/10">
                <p className="text-xs font-semibold text-white truncate">
                  {activeProfile?.shopName || 'My Shop'}
                </p>
                <p className="text-xs text-slate-400 truncate mt-0.5">{activeEmail}</p>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Content */}
      <div
        className={`flex-1 flex flex-col min-w-0 transition-[padding] duration-200 ease-out ${
          isPosNoScroll ? 'lg:h-full lg:min-h-0 lg:overflow-hidden' : ''
        } ${
          isRtl
            ? sidebarCollapsed
              ? 'lg:pr-[72px]'
              : 'lg:pr-64'
            : sidebarCollapsed
              ? 'lg:pl-[72px]'
              : 'lg:pl-64'
        }`}
      >
        {/* Desktop Contextual Top Bar with Employee Name & Shift Status */}
        <header
          className={`no-print hidden lg:flex sticky top-0 z-10 shrink-0 bg-white/95 dark:bg-[#0F172A]/95 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800 shadow-[0_2px_14px_-6px_rgba(17,24,39,0.08)] dark:shadow-[0_2px_16px_-6px_rgba(0,0,0,0.5)] px-4 2xl:px-6 items-center justify-between gap-3 ${
            isPosNoScroll ? 'h-12' : 'h-16'
          }`}
        >
          <div className="flex items-center gap-2 text-xs xl:text-sm min-w-0">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#F3F6FC] dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-medium truncate max-w-[155px] xl:max-w-[200px]">
              <Store className="w-3.5 h-3.5 text-[#3B82F6] dark:text-blue-400 shrink-0" />
              <span className="truncate">{activeProfile?.shopName || 'My Shop'}</span>
            </span>
            <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">/</span>
            <span className="font-display text-[15px] font-bold text-[#111827] dark:text-white whitespace-nowrap">
              {activeNavMeta.label}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Employee identity */}
            <div className="flex items-center gap-2 px-2 py-1 rounded-xl bg-[#F3F6FC] dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700 text-xs whitespace-nowrap shrink-0">
              <span className="w-6 h-6 rounded-lg bg-gradient-to-br from-[#3B82F6] to-[#8B5CF6] text-white font-display text-[10px] font-bold flex items-center justify-center shrink-0">
                {activeActor.name.slice(0, 2).toUpperCase()}
              </span>
              <span className="font-semibold text-[#111827] dark:text-slate-100 max-w-[115px] truncate">
                {activeActor.name}
              </span>
              {activeActor.employeeCode &&
                activeActor.employeeCode.toUpperCase() !==
                  STAFF_ROLE_LABELS[activeActor.role].toUpperCase() && (
                  <span className="font-mono text-[10px] font-bold text-[#2563EB] dark:text-blue-300 bg-blue-50 dark:bg-blue-500/15 border border-blue-200 dark:border-blue-500/30 rounded px-1 py-0.5">
                    {activeActor.employeeCode}
                  </span>
                )}
              <span className="text-[10px] font-semibold uppercase tracking-wide text-[#5B21B6] dark:text-violet-300 bg-violet-50 dark:bg-violet-500/15 border border-violet-200/80 dark:border-violet-500/30 rounded-md px-1.5 py-0.5">
                {STAFF_ROLE_LABELS[activeActor.role]}
              </span>
            </div>

            {/* Live Shift status + Quick Start/End */}
            {activeShift ? (
              <div className="flex items-center gap-1.5 pl-2.5 pr-1 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-xs text-emerald-900 dark:text-emerald-200">
                <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                <span className="font-semibold whitespace-nowrap">
                  {t('header.shiftOn')} · {formatShiftDuration(activeShift.loginTime, undefined, nowTick)}
                </span>
                {activeShiftMetrics && (
                  <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-300 hidden xl:inline tabular-nums">
                    {formatPkr(activeShiftMetrics.salesTotalPkr)}
                  </span>
                )}
                <button
                  type="button"
                  disabled={shiftBusy}
                  onClick={async () => {
                    setShiftBusy(true);
                    try {
                      await handleEndShift(activeShift.id);
                    } catch (err) {
                      setBannerError(err instanceof Error ? err.message : 'Could not end shift.');
                    } finally {
                      setShiftBusy(false);
                    }
                  }}
                  className="ms-1 inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-500/40 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-500/20 transition-colors disabled:opacity-50"
                >
                  <Square className="w-3 h-3" />
                  {t('header.end')}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setShiftOpeningInput('0');
                  setShiftModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-800 border border-[#CBD5E1] dark:border-slate-700 text-xs font-semibold text-[#334155] dark:text-slate-200 hover:bg-white dark:hover:bg-slate-700 hover:border-[#2563EB] dark:hover:border-blue-400 transition-colors whitespace-nowrap"
              >
                <span className="w-2 h-2 rounded-full bg-slate-400 shrink-0" />
                {t('header.shiftOff')}
                <span className="inline-flex items-center gap-0.5 text-[#2563EB] dark:text-blue-400 ms-0.5">
                  <Play className="w-3 h-3" />
                  {t('header.start')}
                </span>
              </button>
            )}

            {/* Switch Staff / Staff Sign-Out */}
            {activeActor.kind === 'owner' ? (
              <button
                type="button"
                onClick={() => {
                  setStaffLoginNotice(null);
                  setShowStaffLogin(true);
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-[#CBD5E1] dark:border-slate-700 text-xs font-medium text-[#334155] dark:text-slate-200 hover:bg-[#F8FAFC] dark:hover:bg-slate-700 hover:text-[#0F172A] dark:hover:text-white transition-colors whitespace-nowrap"
              >
                <UserCheck className="w-3.5 h-3.5 text-[#64748B] dark:text-slate-400" />
                {t('header.staffLogin')}
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStaffLogout}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-[#CBD5E1] dark:border-slate-700 text-xs font-medium text-[#334155] dark:text-slate-200 hover:bg-rose-50 dark:hover:bg-rose-500/15 hover:text-rose-700 dark:hover:text-rose-300 hover:border-rose-200 dark:hover:border-rose-500/35 transition-colors whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                {t('header.switchStaff')}
              </button>
            )}

            {/* Theme Toggle (Light / Dark) */}
            <ThemeToggle variant="compact" />

            {/* Language Switcher (EN / اردو) */}
            <LanguageSwitcher variant="compact" />

            {/* Hybrid Offline/Online Sync Indicator */}
            <SyncStatusPill summary={syncSummary} onClick={() => setSyncCenterOpen(true)} />

            {activeSection !== 'pos' && canActorAccessSection(activeActor, 'pos') && (
              <button
                type="button"
                onClick={() => navigate('pos')}
                className="arctic-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
              >
                <ScanLine className="w-3.5 h-3.5" />
                {t('header.pos')}
              </button>
            )}
          </div>
        </header>

        <main
          className={`flex-1 pb-20 ${
            isPosNoScroll
              ? 'lg:pb-0 lg:min-h-0 lg:flex lg:flex-col lg:overflow-hidden'
              : 'lg:pb-6'
          }`}
        >
          <div
            className={`mx-auto w-full px-3 sm:px-4 lg:px-4 2xl:px-6 ${
              isPosNoScroll
                ? 'max-w-none py-2 lg:flex-1 lg:min-h-0 lg:flex lg:flex-col lg:overflow-hidden'
                : 'max-w-[1800px] py-4 lg:py-5'
            }`}
          >
          {!effectiveOnline && (
            <div
              className={`no-print shrink-0 bg-amber-50 dark:bg-amber-500/12 border border-amber-300 dark:border-amber-500/35 text-amber-950 dark:text-amber-100 text-xs rounded-xl px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 ${
                isPosNoScroll ? 'mb-2' : 'mb-4 py-2.5 sm:text-sm'
              }`}
            >
              <span>
                <strong>{t('offline.banner')}</strong>{' '}
                {syncSummary.unsyncedCount > 0
                  ? `${syncSummary.unsyncedCount} transaction${syncSummary.unsyncedCount > 1 ? 's' : ''} saved locally — pending auto-sync.`
                  : t('offline.desc')}
              </span>
              <button
                type="button"
                onClick={() => setSyncCenterOpen(true)}
                className="text-xs font-semibold underline text-amber-900 dark:text-amber-300 shrink-0 cursor-pointer"
              >
                {t('offline.manageSync')}
              </button>
            </div>
          )}

          {effectiveOnline && syncNotice && (
            <div
              className={`no-print shrink-0 bg-emerald-50 dark:bg-emerald-500/12 border border-emerald-200 dark:border-emerald-500/35 text-emerald-900 dark:text-emerald-100 rounded-xl px-3 flex items-center justify-between gap-3 ${
                isPosNoScroll ? 'mb-2 py-1.5 text-xs' : 'mb-4 py-2.5 text-xs sm:text-sm'
              }`}
            >
              <span>{syncNotice}</span>
              <button
                type="button"
                onClick={() => setSyncNotice(null)}
                className="text-xs font-semibold underline shrink-0 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {demoMode && (
            <div
              className={`no-print shrink-0 bg-[#EFF6FF] dark:bg-blue-500/12 border border-[#BFDBFE] dark:border-blue-500/35 text-[#1E3A8A] dark:text-blue-100 rounded-xl flex items-center justify-between gap-2 ${
                isPosNoScroll
                  ? 'mb-2 px-3 py-1 text-[11px]'
                  : 'mb-4 px-4 py-2.5 text-xs sm:text-sm flex-col sm:flex-row'
              }`}
            >
              <div className="min-w-0 w-full sm:w-auto sm:truncate text-center sm:text-start break-words">
                <span className="font-semibold">{t('demo.title')}</span>{' '}
                {!isPosNoScroll && (
                  <span className="text-[#1D4ED8]/90 dark:text-blue-200/90">
                    {t('demo.desc')}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={resetDemoMode}
                  className={`font-medium rounded-md bg-[#FFFFFF] dark:bg-slate-800 border border-[#BFDBFE] dark:border-blue-500/35 text-[#1D4ED8] dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap ${
                    isPosNoScroll ? 'px-2 py-0.5 text-[11px]' : 'px-3 py-1.5 text-xs'
                  }`}
                >
                  {t('demo.reset')}
                </button>
                <button
                  type="button"
                  onClick={exitDemoMode}
                  className={`arctic-btn-primary font-semibold rounded-md whitespace-nowrap ${
                    isPosNoScroll ? 'px-2 py-0.5 text-[11px]' : 'px-3 py-1.5 text-xs'
                  }`}
                >
                  {user ? t('demo.exit') : t('demo.signIn')}
                </button>
              </div>
            </div>
          )}

          {bannerError && (
            <div
              className={`no-print shrink-0 bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 text-rose-800 dark:text-rose-200 rounded-xl px-3 flex items-center justify-between gap-4 ${
                isPosNoScroll ? 'mb-2 py-1.5 text-xs' : 'mb-5 py-3 text-sm'
              }`}
            >
              <span>{bannerError}</span>
              <button
                type="button"
                onClick={() => setBannerError(null)}
                className="text-xs font-semibold underline shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          <Suspense
            fallback={
              <div className="py-20 text-center text-xs text-[#64748B] dark:text-slate-400">
                Loading {activeNavMeta.label.toLowerCase()}...
              </div>
            }
          >
            <AnimatePresence mode="wait">
              <motion.div
                key={activeSection}
                initial={{ opacity: 0, y: isPosNoScroll ? 0 : 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: isPosNoScroll ? 0 : -6 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className={
                  isPosNoScroll ? 'lg:flex-1 lg:min-h-0 lg:flex lg:flex-col lg:overflow-hidden' : ''
                }
              >
                {activeSection === 'overview' && (
                  <OverviewDashboard
                    profile={activeProfile}
                    products={activeProducts}
                    customersCount={activeCustomers.length}
                    posSales={activePosSales}
                    transactions={activeTransactions}
                    invoicesCount={activeInvoices.length}
                    crmStats={crmStats}
                    loading={activeDataLoading}
                    demoMode={demoMode}
                    onNavigate={navigate}
                  />
                )}

                {activeSection === 'pos' && canActorAccessSection(activeActor, 'pos') && (
                  <PosView
                    profile={activeProfile}
                    products={activeProducts}
                    customers={activeCustomers}
                    posSales={activePosSales}
                    activeActor={{
                      id: activeActor.id,
                      employeeCode: activeActor.employeeCode,
                      name: activeActor.name,
                      username: activeActor.username,
                      role: activeActor.role,
                    }}
                    activeShiftId={activeShift?.id ?? null}
                    demoMode={demoMode}
                    onNavigate={navigate}
                    onOpenRefund={
                      canActorAccessSection(activeActor, 'refunds')
                        ? (invoiceCode) => {
                            setRefundPrefillCode(invoiceCode);
                            navigate('refunds');
                          }
                        : undefined
                    }
                    onCheckout={performPosCheckout}
                  />
                )}

                {activeSection === 'products' && (
                  <ProductsView
                    profile={activeProfile}
                    products={activeProducts}
                    onCreateProduct={createProduct}
                    onUpdateProduct={updateProduct}
                    onDeleteProduct={deleteProduct}
                  />
                )}

                {activeSection === 'inventory' && (
                  <InventoryView
                    profile={activeProfile}
                    products={activeProducts}
                    movements={activeMovements}
                    onAdjustStock={adjustStock}
                  />
                )}

                {activeSection === 'suppliers' && (
                  <SuppliersView
                    suppliers={activeSuppliers}
                    purchases={activePurchases}
                    supplierPayments={activeSupplierPayments}
                    products={activeProducts}
                    posSales={activePosSales}
                    onCreateSupplier={createSupplier}
                    onUpdateSupplier={updateSupplier}
                    onToggleArchiveSupplier={toggleArchiveSupplier}
                    onCreatePurchase={createPurchase}
                    onConfirmPurchase={confirmPurchase}
                    onCancelPurchase={cancelPurchase}
                    onDeleteDraftPurchase={deleteDraftPurchase}
                    onRecordPayment={recordSupplierPayment}
                  />
                )}

                {activeSection === 'customers' && (
                  <CustomersView
                    profile={activeProfile}
                    customers={activeCustomers}
                    posSales={activePosSales}
                    invoices={activeInvoices}
                    loyaltyTransactions={activeLoyaltyTx}
                    demoMode={demoMode}
                    onCreateCustomer={createCustomer}
                    onUpdateCustomer={updateCustomer}
                    onDeleteCustomer={deleteCustomer}
                    onAdjustLoyaltyPoints={adjustLoyaltyPoints}
                  />
                )}

                {activeSection === 'refunds' && (
                  <RefundsView
                    profile={activeProfile}
                    posSales={activePosSales}
                    refunds={activeRefunds}
                    initialInvoiceCode={refundPrefillCode}
                    onClearInitialInvoiceCode={() => setRefundPrefillCode('')}
                    onProcessRefund={processRefund}
                  />
                )}

                {activeSection === 'sales' && (
                  <div className="space-y-4">
                    <div className="no-print flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-slate-700/80 w-fit">
                      <button
                        type="button"
                        onClick={() => navigate('pos')}
                        className="px-3 py-1.5 text-xs font-medium rounded-lg text-[#475569] dark:text-slate-300 hover:text-[#0F172A] dark:hover:text-white hover:bg-[#F8FAFC] dark:hover:bg-slate-800 transition-colors inline-flex items-center gap-1.5"
                      >
                        <ScanLine className="w-3.5 h-3.5" />
                        POS Counter
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate('sales')}
                        className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#EFF6FF] dark:bg-blue-500/20 text-[#1D4ED8] dark:text-blue-300 border border-[#BFDBFE]/80 dark:border-blue-500/35 inline-flex items-center gap-1.5"
                      >
                        <ArrowUpCircle className="w-3.5 h-3.5" />
                        Manual Sales
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate('invoices')}
                        className="px-3 py-1.5 text-xs font-medium rounded-lg text-[#475569] dark:text-slate-300 hover:text-[#0F172A] dark:hover:text-white hover:bg-[#F8FAFC] dark:hover:bg-slate-800 transition-colors inline-flex items-center gap-1.5"
                      >
                        <ReceiptText className="w-3.5 h-3.5" />
                        Invoices
                      </button>
                    </div>
                    <LedgerView
                      mode="sale"
                      transactions={activeTransactions}
                      onAdd={addTransaction}
                      onDelete={deleteTransaction}
                    />
                  </div>
                )}

                {activeSection === 'expenses' && (
                  <LedgerView
                    mode="expense"
                    transactions={activeTransactions}
                    onAdd={addTransaction}
                    onDelete={deleteTransaction}
                  />
                )}

                {activeSection === 'invoices' && (
                  <div className="space-y-4">
                    <div className="no-print flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-slate-700/80 w-fit">
                      <button
                        type="button"
                        onClick={() => navigate('pos')}
                        className="px-3 py-1.5 text-xs font-medium rounded-lg text-[#475569] dark:text-slate-300 hover:text-[#0F172A] dark:hover:text-white hover:bg-[#F8FAFC] dark:hover:bg-slate-800 transition-colors inline-flex items-center gap-1.5"
                      >
                        <ScanLine className="w-3.5 h-3.5" />
                        POS Counter
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate('sales')}
                        className="px-3 py-1.5 text-xs font-medium rounded-lg text-[#475569] dark:text-slate-300 hover:text-[#0F172A] dark:hover:text-white hover:bg-[#F8FAFC] dark:hover:bg-slate-800 transition-colors inline-flex items-center gap-1.5"
                      >
                        <ArrowUpCircle className="w-3.5 h-3.5" />
                        Manual Sales
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate('invoices')}
                        className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#EFF6FF] dark:bg-blue-500/20 text-[#1D4ED8] dark:text-blue-300 border border-[#BFDBFE]/80 dark:border-blue-500/35 inline-flex items-center gap-1.5"
                      >
                        <ReceiptText className="w-3.5 h-3.5" />
                        Invoices
                      </button>
                    </div>
                    <InvoiceGenerator
                      profile={activeProfile}
                      customers={activeCustomers}
                      invoices={activeInvoices}
                      onCreateInvoice={createInvoice}
                      onUpdateStatus={updateInvoiceStatus}
                      onDeleteInvoice={deleteInvoice}
                    />
                  </div>
                )}

                {activeSection === 'ai_assistant' && (
                  <AiAssistantView
                    profile={activeProfile}
                    products={activeProducts}
                    transactions={activeTransactions}
                    records={activeAiRecords}
                    onSaveRecord={saveAiRecord}
                    onDeleteRecord={deleteAiRecord}
                    authToken={localAuthSession?.token ?? null}
                    isOwner={currentActor?.kind === 'owner'}
                    onRefreshWorkspace={
                      user ? () => hydrateLocalWorkspace(user.uid, localAuthSession?.token ?? null).then(() => undefined) : undefined
                    }
                    demoMode={demoMode}
                  />
                )}

                {activeSection === 'reports' && (
                  <ReportsView
                    profile={activeProfile}
                    products={activeProducts}
                    posSales={activePosSales}
                    refunds={activeRefunds}
                    transactions={activeTransactions}
                    invoices={activeInvoices}
                    demoMode={demoMode}
                  />
                )}

                {activeSection === 'staff' && (
                  <StaffAndShiftsView
                    ownerId={demoMode ? DEMO_OWNER_ID : user?.uid ?? ''}
                    ownerName={
                      activeProfile?.displayName || activeProfile?.shopName || user?.displayName || 'Shop Owner'
                    }
                    shopName={activeProfile?.shopName || 'Main Branch'}
                    actor={activeActor}
                    staff={liveOrDemoStaff}
                    shifts={liveOrDemoShifts}
                    posSales={activePosSales}
                    refunds={activeRefunds}
                    auditLogs={liveOrDemoAudit}
                    activeShift={activeShift}
                    onStartShift={handleStartShift}
                    onEndShift={handleEndShift}
                    onCreateStaff={createStaffAccount}
                    onToggleStaffActive={toggleStaffActive}
                    onUpdateStaffProfile={updateStaffProfileByOwner}
                    onUpdateOwnProfile={completeOwnEmployeeProfile}
                    onResetStaffPassword={resetStaffPassword}
                    onSwitchToStaffLogin={() => {
                      setStaffLoginNotice(null);
                      setShowStaffLogin(true);
                    }}
                  />
                )}

                {activeSection === 'security' && activeActor.kind === 'owner' && (
                  <SecurityDashboardView
                    session={localAuthSession}
                    isOwner={activeActor.kind === 'owner'}
                    onSessionTokenUpdated={(nextToken, expiresAtIso) => {
                      setLocalDbSessionToken(nextToken);
                      setLocalAuthSession((prev) =>
                        prev ? { ...prev, token: nextToken, expiresAtIso } : prev
                      );
                    }}
                    onBackupRestored={async (snapshot) => {
                      if (user && snapshot) {
                        applySnapshotToLocalDb(user.uid, snapshot);
                        await flushLocalWorkspaceNow(user.uid);
                      }
                    }}
                  />
                )}

                {activeSection === 'settings' && activeActor.kind === 'owner' && (
                  <SettingsView
                    profile={activeProfile}
                    userEmail={activeEmail}
                    workspaceId={demoMode ? undefined : user?.uid}
                    usageCounts={{
                      products: activeProducts.length,
                      customers: activeCustomers.length,
                      posSales: activePosSales.length,
                      transactions: activeTransactions.length,
                      invoices: activeInvoices.length,
                      aiRecords: activeAiRecords.length,
                    }}
                    demoMode={demoMode}
                    authToken={localAuthSession?.token ?? null}
                    offlinePanelProps={{
                      summary: syncSummary,
                      deviceId,
                      deviceName,
                      autoSyncEnabled,
                      simulatedOffline,
                      cachedProductsCount: baseProducts.length,
                      demoMode,
                      onSaveDeviceName: handleSaveDeviceName,
                      onToggleAutoSync: handleToggleAutoSync,
                      onToggleSimulatedOffline: handleToggleSimulatedOffline,
                      onSyncNow: () => runOutboxSync(),
                      onOpenSyncCenter: () => setSyncCenterOpen(true),
                      onExportBackup: handleExportBackup,
                      onRestoreBackup: handleRestoreBackup,
                    }}
                    onSave={saveShopProfile}
                    onSignOut={demoMode ? exitDemoMode : handleSignOut}
                    onDeleteAccount={deleteBusinessAccount}
                  />
                )}

                {activeSection === 'help' && <HelpManualView />}
              </motion.div>
            </AnimatePresence>
          </Suspense>
        </div>
        </main>
      </div>

      {/* Mobile Bottom Nav */}
      <nav
        aria-label="Mobile quick navigation"
        className="no-print lg:hidden fixed bottom-0 inset-x-0 z-30 h-14 bg-white/95 dark:bg-[#0F172A]/95 backdrop-blur-md border-t border-[#E2E8F0] dark:border-slate-800 shadow-[0_-4px_16px_-6px_rgba(15,23,42,0.08)] dark:shadow-[0_-4px_18px_-6px_rgba(0,0,0,0.6)] grid grid-cols-5"
      >
        {visibleMobileNav.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigate(item.id)}
              className={`relative flex flex-col items-center justify-center gap-0.5 px-1 min-w-0 text-[11px] font-medium transition-colors ${
                active
                  ? `${item.activeColor} font-semibold`
                  : 'text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white'
              }`}
            >
              {active && (
                <span className="absolute top-0 inset-x-4 h-0.5 rounded-full bg-gradient-to-r from-blue-600 to-indigo-600" />
              )}
              <Icon className="w-[18px] h-[18px] shrink-0" />
              <span className="truncate max-w-full">{t(`mobile.${item.id}`)}</span>
            </button>
          );
        })}
      </nav>

      {/* Quick Start Shift Modal */}
      {shiftModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 dark:bg-slate-950/70 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setShiftModalOpen(false)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={async (e) => {
              e.preventDefault();
              setShiftBusy(true);
              try {
                await handleStartShift(Number(shiftOpeningInput) || 0);
                setShiftModalOpen(false);
              } catch (err) {
                setBannerError(err instanceof Error ? err.message : 'Could not start shift.');
              } finally {
                setShiftBusy(false);
              }
            }}
            className="w-full max-w-sm arctic-card rounded-2xl bg-white dark:bg-[#111827] p-5 shadow-2xl space-y-4"
          >
            <div>
              <h2 className="font-display text-base font-bold text-[#0F172A] dark:text-white">Start Shift</h2>
              <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
                {activeActor.name} ({STAFF_ROLE_LABELS[activeActor.role]})
              </p>
            </div>
            <div>
              <label
                htmlFor="quick-shift-opening-cash"
                className="block text-xs font-semibold text-[#334155] dark:text-slate-300 mb-1"
              >
                Opening Drawer Cash (PKR)
              </label>
              <input
                id="quick-shift-opening-cash"
                type="number"
                min="0"
                step="any"
                autoFocus
                value={shiftOpeningInput}
                onChange={(e) => setShiftOpeningInput(e.target.value)}
                className="arctic-input w-full px-3 py-2 text-sm font-mono rounded-xl"
              />
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShiftModalOpen(false)}
                className="px-3.5 py-2 text-xs font-medium rounded-xl border border-[#E2E8F0] dark:border-slate-700 text-[#475569] dark:text-slate-300 hover:bg-[#F8FAFC] dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={shiftBusy}
                className="arctic-btn-primary px-4 py-2 text-xs font-semibold rounded-xl disabled:opacity-50"
              >
                {shiftBusy ? 'Starting...' : 'Start Shift'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Hybrid Sync & Offline Queue Modal */}
      <SyncCenterModal
        open={syncCenterOpen}
        onClose={() => setSyncCenterOpen(false)}
        summary={syncSummary}
        outbox={outboxItems}
        deviceId={deviceId}
        deviceName={deviceName}
        simulatedOffline={simulatedOffline}
        browserOnline={isOnline}
        autoSyncEnabled={autoSyncEnabled}
        isOwner={activeActor.kind === 'owner'}
        demoMode={demoMode}
        onToggleSimulatedOffline={(enabled) => void handleToggleSimulatedOffline(enabled)}
        onSyncNow={() => void runOutboxSync()}
        onRetryItem={(id) => void handleRetryOutboxItem(id)}
        onResolveConflictAllowNegative={(id) => void handleResolveConflictAllowNegative(id)}
        onClearSynced={() => void handleClearSyncedOutbox()}
        onExportBackup={() => void handleExportBackup()}
        onOpenSettings={() => navigate('settings')}
      />

      {/* Staff Login Overlay */}
      {showStaffLogin && (
        <StaffLoginModal
          shopName={activeProfile?.shopName || 'DukaanAI'}
          onLogin={handleStaffLogin}
          onBackToOwner={() => {
            setShowStaffLogin(false);
            setStaffLoginNotice(null);
          }}
          ownerLabel={staffSession ? 'Cancel & Stay Signed In' : 'Return to Owner Account'}
          notice={staffLoginNotice}
        />
      )}

      {/* First-Time Employee Profile Setup Overlay */}
      {staffSession && !staffSession.profileCompleted && !showStaffLogin && (
        <EmployeeProfileSetupModal
          session={staffSession}
          shopName={activeProfile?.shopName || 'DukaanAI'}
          onComplete={completeOwnEmployeeProfile}
          onSignOut={handleStaffLogout}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <DukaanApp />
    </ErrorBoundary>
  );
}
