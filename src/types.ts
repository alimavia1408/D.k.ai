export interface LocalTimestamp {
  toMillis(): number;
  toDate(): Date;
  seconds?: number;
  nanoseconds?: number;
}

type Timestamp = LocalTimestamp;

export type LanguageCode = 'en' | 'ur' | 'roman_ur';

export type BusinessType =
  | 'grocery'
  | 'clothing'
  | 'mobile'
  | 'general'
  | 'other'
  | 'home_business'
  | 'instagram_seller';

export type CurrencyCode = 'PKR';

export type PaymentMethod = 'cash' | 'card' | 'easypaisa' | 'jazzcash' | 'bank_transfer' | 'cod';

export type AiToolType =
  | 'ad_writer'
  | 'product_description'
  | 'customer_reply'
  | 'urdu_translator'
  | 'sales_summary'
  | 'low_stock_advice'
  | 'business_insight';

export type InvoiceStatus = 'unpaid' | 'paid' | 'cancelled';

export type TransactionType = 'sale' | 'expense';

export type InventoryChangeType =
  | 'sale'
  | 'restock'
  | 'purchase'
  | 'adjustment'
  | 'initial'
  | 'return';

export type PurchaseStatus = 'draft' | 'confirmed' | 'cancelled';

export type LoyaltyTxType = 'earn' | 'redeem' | 'adjust';

export type CustomerSegment = 'new' | 'returning' | 'regular' | 'inactive';

export type RefundReason = 'defective' | 'wrong_product' | 'changed_mind' | 'other';

export type RestockDecision = 'restock_all' | 'restock_selected' | 'no_restock';

export type RefundStatus = 'none' | 'partial' | 'full';

export type ReceiptPaperSize = 'thermal_58' | 'thermal_80' | 'a4';

export type NavSection =
  | 'overview'
  | 'pos'
  | 'products'
  | 'inventory'
  | 'suppliers'
  | 'customers'
  | 'refunds'
  | 'sales'
  | 'expenses'
  | 'invoices'
  | 'ai_assistant'
  | 'reports'
  | 'staff'
  | 'security'
  | 'settings'
  | 'help';

export type AccountRole = 'owner' | 'staff';

export type StaffRole = 'employee' | 'cashier' | 'manager' | 'inventory_clerk';

export interface StaffPermissions {
  pos: boolean;
  products: boolean;
  inventory: boolean;
  customers: boolean;
  suppliers: boolean;
  refunds: boolean;
  expenses: boolean;
  reports: boolean;
  ai_assistant: boolean;
  viewAllShifts: boolean;
}

export interface StaffAccountRecord {
  id: string;
  ownerId: string;
  /** Auto-generated immutable employee ID unique within shop (e.g. EMP-0001). */
  employeeCode?: string;
  name: string;
  username: string; // lowercase normalized unique within shop
  contactPhone?: string;
  assignedBranch?: string;
  shiftTiming?: string;
  /** False until the employee finishes first-time profile setup (true for owner-completed records). */
  profileCompleted?: boolean;
  role: StaffRole;
  active: boolean;
  permissions: StaffPermissions;
  /** Salted scrypt hash computed on server. Plain-text passwords are NEVER stored. */
  passwordHash: string;
  passwordVersion: number;
  authUid?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ShiftRecord {
  id: string;
  ownerId: string;
  staffId: string;
  employeeCode?: string;
  staffName: string;
  staffUsername: string;
  staffRole: 'owner' | StaffRole;
  status: 'active' | 'closed';
  loginTime: string; // ISO string
  logoutTime?: string; // ISO string
  openingCashPkr: number;
  salesTotalPkr: number;
  billsCount: number;
  cashCollectedPkr: number;
  refundsTotalPkr: number;
  notes?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type AuditActionType =
  | 'staff_created'
  | 'staff_updated'
  | 'staff_activated'
  | 'staff_deactivated'
  | 'password_reset'
  | 'permissions_changed'
  | 'staff_login_success'
  | 'staff_login_failed'
  | 'shift_started'
  | 'shift_ended'
  | 'sale_completed'
  | 'refund_processed'
  | 'product_changed';

export interface AuditLogRecord {
  id: string;
  ownerId: string;
  actorId: string;
  actorName: string;
  actorUsername: string;
  actorRole: 'owner' | StaffRole;
  action: AuditActionType;
  targetType: 'staff' | 'shift' | 'sale' | 'refund' | 'product' | 'auth';
  targetId?: string;
  summary: string;
  createdAt?: Timestamp;
}

export interface ActiveStaffSession {
  token: string; // Server-signed HMAC Bearer token held in memory only
  staffId: string;
  ownerId: string;
  employeeCode?: string;
  name: string;
  username: string;
  contactPhone?: string;
  assignedBranch?: string;
  shiftTiming?: string;
  profileCompleted: boolean;
  role: StaffRole;
  permissions: StaffPermissions;
  passwordVersion: number;
  loginTime: string;
}

export interface ActiveActor {
  kind: AccountRole;
  id: string;
  employeeCode?: string;
  name: string;
  username: string;
  contactPhone?: string;
  assignedBranch?: string;
  shiftTiming?: string;
  profileCompleted?: boolean;
  role: 'owner' | StaffRole;
  permissions: StaffPermissions;
}

export interface ShopProfile {
  ownerId: string;
  displayName: string;
  shopName: string;
  businessType: BusinessType;
  city: string;
  address?: string;
  phone: string;
  email: string;
  currency?: CurrencyCode;
  defaultLanguage: LanguageCode;
  deliveryNote: string;
  ntnNumber?: string;
  logoDataUrl?: string;
  taxRatePercent?: number;
  /** Optional additional Sales Tax percentage (0-50, defaults to 0 — never invented). */
  salesTaxRatePercent?: number;
  /** Optional toggle for configurable flat POS / FBR service charge per bill. */
  posServiceChargeEnabled?: boolean;
  /** Configurable label shown on receipt (e.g. "POS Service Charge" or "FBR POS Fee"). */
  posServiceChargeLabel?: string;
  /** Flat fee in PKR added per bill only when enabled (defaults to 0). */
  posServiceChargePkr?: number;
  allowNegativeStock?: boolean;
  receiptFooter?: string;
  onboardingCompleted?: boolean;
  /** Optional CRM loyalty program configuration (store-owner editable). */
  loyaltyEnabled?: boolean;
  /** Points earned per 100 PKR spent (e.g. 1 = 1 pt per Rs. 100). */
  loyaltyPointsPer100Pkr?: number;
  /** Value in PKR of 1 redeemed loyalty point (e.g. 1 = Rs. 1 off per pt). */
  loyaltyPointValuePkr?: number;
  /** Optional server-managed SaaS plan tier (never writable from the browser). */
  plan?: 'free' | 'pro';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ProductRecord {
  id: string;
  ownerId: string;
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
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface InventoryMovementRecord {
  id: string;
  ownerId: string;
  productId: string;
  productName: string;
  sku: string;
  changeType: InventoryChangeType;
  quantityChange: number;
  previousQuantity: number;
  newQuantity: number;
  referenceId: string;
  note: string;
  createdAt?: Timestamp;
}

export interface CustomerRecord {
  id: string;
  ownerId: string;
  name: string;
  phone: string;
  email?: string;
  notes: string;
  totalPurchasesPkr: number;
  purchaseCount: number;
  lastPurchaseDate: string;
  loyaltyPoints?: number;
  lifetimePointsEarned?: number;
  lifetimePointsRedeemed?: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PosSaleItem {
  productId: string;
  name: string;
  sku: string;
  barcode?: string;
  quantity: number;
  unitPricePkr: number;
  purchasePricePkr?: number;
  totalPkr: number;
}

export interface PaymentSplit {
  method: PaymentMethod;
  amountPkr: number;
}

export interface PosSaleRecord {
  id: string;
  ownerId: string;
  receiptNumber: string;
  clientRequestId: string;
  items: PosSaleItem[];
  totalLineItems?: number;
  totalQuantity?: number;
  subtotalPkr: number;
  discountPkr: number;
  discountType?: 'amount' | 'percent';
  rebateDiscountPkr?: number;
  cardDiscountPkr?: number;
  voucherDiscountPkr?: number;
  voucherCode?: string;
  rebateDetails?: string;
  taxRatePercent: number;
  taxPkr: number;
  salesTaxRatePercent?: number;
  salesTaxPkr?: number;
  posServiceChargeLabel?: string;
  posServiceChargePkr?: number;
  totalPkr: number;
  toBePaidPkr?: number;
  paymentMethod: PaymentMethod;
  paymentSplits?: PaymentSplit[];
  amountTenderedPkr: number;
  changeDuePkr: number;
  balanceDuePkr?: number;
  paymentStatus?: 'paid' | 'partial' | 'unpaid';
  customerId?: string;
  customerName: string;
  customerPhone?: string;
  loyaltyPointsEarned?: number;
  loyaltyPointsRedeemed?: number;
  loyaltyDiscountPkr?: number;
  refundedTotalPkr?: number;
  refundCount?: number;
  refundStatus?: RefundStatus;
  staffId?: string;
  employeeCode?: string;
  staffName?: string;
  staffUsername?: string;
  shiftId?: string;
  date: string; // YYYY-MM-DD
  timeText?: string; // HH:MM:SS
  notes: string;
  /** Client-only offline queue display status (never persisted to Firestore). */
  syncStatus?: 'pending' | 'syncing' | 'synced' | 'conflict' | 'error';
  /** Client-only device-scoped receipt code assigned while offline (never persisted to Firestore). */
  offlineLocalCode?: string;
  createdAt?: Timestamp;
}

export interface RefundItem {
  productId: string;
  name: string;
  sku: string;
  quantity: number;
  unitPricePkr: number;
  refundAmountPkr: number;
  restocked: boolean;
}

export interface RefundRecord {
  id: string;
  ownerId: string;
  refundNumber: string; // RFD-YYYYMMDD-000001
  clientRequestId: string;
  originalSaleId: string;
  originalInvoiceCode: string; // DKN-YYYYMMDD-000001
  originalSaleDate: string;
  customerId?: string;
  customerName: string;
  customerPhone?: string;
  items: RefundItem[];
  totalRefundPkr: number;
  reason: RefundReason;
  refundPaymentMethod: PaymentMethod;
  restockDecision: RestockDecision;
  staffId?: string;
  employeeCode?: string;
  staffName?: string;
  staffUsername?: string;
  shiftId?: string;
  date: string; // YYYY-MM-DD
  timeText?: string; // HH:MM:SS
  notes: string;
  createdAt?: Timestamp;
}

export interface CounterRecord {
  ownerId: string;
  prefix: string;
  dateKey: string;
  seq: number;
  updatedAt?: Timestamp;
}

export interface SupplierRecord {
  id: string;
  ownerId: string;
  name: string;
  businessName: string;
  phone: string;
  address?: string;
  notes: string;
  archived: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PurchaseItem {
  productId: string;
  productName: string;
  sku: string;
  quantity: number;
  unitCostPkr: number;
  totalPkr: number;
}

export interface PurchaseRecord {
  id: string;
  ownerId: string;
  supplierId: string;
  supplierName: string;
  referenceNumber: string;
  clientRequestId: string;
  items: PurchaseItem[];
  totalPkr: number;
  status: PurchaseStatus;
  date: string; // YYYY-MM-DD
  notes: string;
  confirmedAt?: Timestamp;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface SupplierPaymentRecord {
  id: string;
  ownerId: string;
  supplierId: string;
  supplierName: string;
  amountPkr: number;
  paymentMethod: PaymentMethod;
  date: string; // YYYY-MM-DD
  referenceNumber: string;
  notes: string;
  createdAt?: Timestamp;
}

export interface LoyaltyTransactionRecord {
  id: string;
  ownerId: string;
  customerId: string;
  customerName: string;
  type: LoyaltyTxType;
  pointsDelta: number;
  balanceAfter: number;
  referenceId: string;
  note: string;
  date: string; // YYYY-MM-DD
  createdAt?: Timestamp;
}

export interface AiRecord {
  id: string;
  ownerId: string;
  tool: AiToolType;
  title: string;
  language: LanguageCode;
  inputSummary: string;
  outputText: string;
  pricePkr?: number;
  platform?: string;
  createdAt?: Timestamp;
}

export interface TransactionRecord {
  id: string;
  ownerId: string;
  type: TransactionType;
  title: string;
  category: string;
  amountPkr: number;
  paymentMethod: PaymentMethod;
  date: string; // YYYY-MM-DD
  notes: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface InvoiceLineItem {
  name: string;
  quantity: number;
  unitPricePkr: number;
  totalPkr: number;
}

export interface InvoiceRecord {
  id: string;
  ownerId: string;
  invoiceNumber: string;
  customerId?: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  items: InvoiceLineItem[];
  subtotalPkr: number;
  discountPkr: number;
  taxPkr?: number;
  deliveryPkr: number;
  totalPkr: number;
  status: InvoiceStatus;
  paymentMethod: PaymentMethod;
  issueDate: string; // YYYY-MM-DD
  notes: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export const BUSINESS_TYPE_LABELS: Record<BusinessType, string> = {
  grocery: 'Grocery Store',
  clothing: 'Clothing Store',
  mobile: 'Mobile Shop',
  general: 'General Store',
  other: 'Other',
  home_business: 'Home-Based Business',
  instagram_seller: 'Instagram / Facebook Seller',
};

export const PRIMARY_BUSINESS_TYPES: {
  id: Extract<BusinessType, 'grocery' | 'clothing' | 'mobile' | 'general' | 'other'>;
  label: string;
  hint: string;
}[] = [
  { id: 'grocery', label: 'Grocery Store', hint: 'Kiryana, mini mart, snacks & daily essentials' },
  { id: 'clothing', label: 'Clothing Store', hint: 'Garments, boutique, fabrics & footwear' },
  { id: 'mobile', label: 'Mobile Shop', hint: 'Phones, chargers, accessories & repairs' },
  { id: 'general', label: 'General Store', hint: 'Mixed retail, stationery, cosmetics & homeware' },
  { id: 'other', label: 'Other', hint: 'Hardware, bakery, pharmacy, online or custom shop' },
];

export const CURRENCY_LABELS: Record<CurrencyCode, string> = {
  PKR: 'PKR — Pakistani Rupee (Rs.)',
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Cash',
  card: 'Card (Manual)',
  easypaisa: 'EasyPaisa (Manual)',
  jazzcash: 'JazzCash (Manual)',
  bank_transfer: 'Bank Transfer (Manual)',
  cod: 'Cash on Delivery',
};

export const REFUND_REASON_LABELS: Record<RefundReason, string> = {
  defective: 'Defective product',
  wrong_product: 'Wrong product',
  changed_mind: 'Customer changed mind',
  other: 'Other',
};

export const RESTOCK_DECISION_LABELS: Record<RestockDecision, string> = {
  restock_all: 'Restock all returned items',
  restock_selected: 'Restock selected items',
  no_restock: 'Do not restock (damaged / write-off)',
};

export const LANGUAGE_LABELS: Record<LanguageCode, string> = {
  en: 'English',
  roman_ur: 'Roman Urdu',
  ur: 'اردو (Urdu)',
};

export const AI_TOOL_LABELS: Record<AiToolType, string> = {
  ad_writer: 'AI Ad Writer',
  product_description: 'Product Description',
  customer_reply: 'Customer Reply',
  urdu_translator: 'Urdu Translator',
  sales_summary: 'Sales Summary',
  low_stock_advice: 'Low-Stock Advice',
  business_insight: 'Business Insights',
};

export const PRODUCT_CATEGORIES = [
  'Groceries & Pantry',
  'Beverages & Snacks',
  'Clothing & Apparel',
  'Mobile & Accessories',
  'Electronics',
  'Health & Personal Care',
  'Household Essentials',
  'General Merchandise',
];

export const SALE_CATEGORIES = [
  'POS Counter Sale',
  'Walk-in Sale',
  'Online / DM Order',
  'WhatsApp Order',
  'Wholesale Order',
  'Service / Repair',
  'Other Income',
];

export const EXPENSE_CATEGORIES = [
  'Inventory / Stock',
  'Packaging & Delivery',
  'Shop Rent',
  'Electricity & Internet',
  'Staff Salary',
  'Ads & Marketing',
  'Maintenance',
  'Other Expense',
];

export const LIMITS = {
  displayNameMax: 100,
  shopNameMax: 120,
  cityMax: 80,
  addressMax: 240,
  phoneMax: 30,
  emailMax: 120,
  ntnNumberMax: 40,
  logoDataUrlMax: 150_000,
  deliveryNoteMax: 300,
  receiptFooterMax: 300,
  productNameMax: 160,
  skuMax: 60,
  barcodeMax: 80,
  qrCodeMax: 120,
  titleMax: 160,
  categoryMax: 80,
  notesMax: 400,
  inputSummaryMax: 1000,
  outputTextMax: 8000,
  platformMax: 60,
  invoiceNumberMax: 40,
  receiptNumberMax: 40,
  customerNameMax: 120,
  customerAddressMax: 300,
  supplierNameMax: 120,
  businessNameMax: 140,
  referenceNumberMax: 50,
  itemNameMax: 140,
  imageUrlMax: 500,
  productDescriptionMax: 500,
  posServiceChargeLabelMax: 60,
  voucherCodeMax: 40,
  rebateDetailsMax: 240,
  staffNameMax: 100,
  staffUsernameMax: 40,
  employeeCodeMax: 24,
  branchNameMax: 100,
  shiftTimingMax: 60,
  passwordHashMax: 240,
  auditSummaryMax: 300,
  maxItemsPerInvoice: 30,
  maxItemsPerPosSale: 50,
  maxItemsPerPurchase: 50,
  maxItemsPerRefund: 50,
  maxAmountPkr: 100_000_000,
};

export function formatPkr(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `Rs. ${safe.toLocaleString('en-PK')}`;
}

export function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function generateDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
}

export function generateSku(name: string): string {
  const clean = name
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '')
    .slice(0, 4)
    .padEnd(3, 'X');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${clean}-${rand}`;
}

export function generateInternalQrPayload(productId: string, sku: string): string {
  return `DUKAAN:${productId}:${sku}`.slice(0, LIMITS.qrCodeMax);
}

export function isSafeHttpUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('/src/assets/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function exportRowsToCsv(filename: string, headers: string[], rows: string[][]): void {
  const escape = (val: string) => `"${String(val).replace(/"/g, '""')}"`;
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
