import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import {
  AlertCircle,
  Calculator,
  Camera,
  CameraOff,
  CheckCircle2,
  Clock,
  History,
  LayoutGrid,
  List,
  Minus,
  Plus,
  Printer,
  RotateCcw,
  ScanLine,
  Search,
  ShoppingCart,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { ReceiptModal } from './ReceiptModal';
import { PosCalculator } from './PosCalculator';
import {
  calculateEarnedPoints,
  calculateRedemptionDiscount,
  getLoyaltyConfig,
} from '../utils/crm';
import {
  computeBillTotals,
  findProductByScannedCode,
  formatPkrExact,
  formatSaleDateTime,
  nowTimeText,
  type DiscountType,
  type PosPaymentStatus,
} from '../utils/billing';
import {
  cleanScannedBarcode,
  HidBurstTracker,
  restoreControlledInputValue,
  shouldDebounceHardwareScan,
  stripLeakedBurstFromValue,
} from '../utils/hidScanner';
import { computeNextLocalCode, dateKeyFromIso } from '../utils/refunds';
import {
  generateDocId,
  LIMITS,
  PAYMENT_METHOD_LABELS,
  todayIsoDate,
  type CustomerRecord,
  type NavSection,
  type PaymentMethod,
  type PaymentSplit,
  type PosSaleItem,
  type PosSaleRecord,
  type ProductRecord,
  type ShopProfile,
} from '../types';

export interface PosCheckoutPayload {
  clientRequestId: string;
  items: PosSaleItem[];
  totalLineItems?: number;
  totalQuantity?: number;
  subtotalPkr: number;
  discountPkr: number;
  discountType?: DiscountType;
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
  balanceDuePkr: number;
  paymentStatus: PosPaymentStatus;
  customerId?: string;
  customerName: string;
  customerPhone?: string;
  loyaltyPointsRedeemed?: number;
  loyaltyDiscountPkr?: number;
  loyaltyPointsEarned?: number;
  staffId?: string;
  employeeCode?: string;
  staffName?: string;
  staffUsername?: string;
  shiftId?: string;
  date: string;
  timeText: string;
  notes: string;
}

interface PosViewProps {
  profile: ShopProfile | null;
  products: ProductRecord[];
  customers: CustomerRecord[];
  posSales: PosSaleRecord[];
  activeActor?: {
    id: string;
    employeeCode?: string;
    name: string;
    username: string;
    role: 'owner' | 'manager' | 'employee' | 'cashier' | 'inventory_clerk';
  } | null;
  activeShiftId?: string | null;
  demoMode?: boolean;
  onNavigate?: (section: NavSection) => void;
  onOpenRefund?: (invoiceCode: string) => void;
  onCheckout: (params: PosCheckoutPayload) => Promise<PosSaleRecord>;
}

interface CartLine {
  product: ProductRecord;
  quantity: number;
}

const SUPPORTED_FORMATS = [
  Html5QrcodeSupportedFormats.QR_CODE,
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.ITF,
];

const QUICK_CASH_AMOUNTS = [500, 1000, 2000, 5000];

const STATUS_BADGE: Record<PosPaymentStatus, string> = {
  paid: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30',
  partial: 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30',
  unpaid: 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/30',
};

const STATUS_LABEL: Record<PosPaymentStatus, string> = {
  paid: 'Paid',
  partial: 'Partial',
  unpaid: 'Unpaid',
};

function deriveSaleStatus(sale: PosSaleRecord): PosPaymentStatus {
  if (sale.paymentStatus) return sale.paymentStatus;
  const balance = sale.balanceDuePkr ?? Math.max(0, sale.totalPkr - sale.amountTenderedPkr);
  if (sale.totalPkr > 0 && balance >= sale.totalPkr) return 'unpaid';
  if (balance > 0) return 'partial';
  return 'paid';
}

function playBeep(kind: 'success' | 'error') {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = kind === 'success' ? 'sine' : 'square';
    osc.frequency.value = kind === 'success' ? 880 : 240;
    gain.gain.value = 0.06;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + (kind === 'success' ? 0.08 : 0.16));
    setTimeout(() => void ctx.close(), 260);
  } catch {
    // Ignore audio context restrictions
  }
}

export function PosView({
  profile,
  products,
  customers,
  posSales,
  activeActor,
  activeShiftId,
  demoMode = false,
  onNavigate,
  onOpenRefund,
  onCheckout,
}: PosViewProps) {
  const [activeTab, setActiveTab] = useState<'register' | 'history'>('register');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [codeInput, setCodeInput] = useState('');
  const [barcodeInputFocused, setBarcodeInputFocused] = useState(false);
  const [scanSoundEnabled, setScanSoundEnabled] = useState(true);
  const [scanStatus, setScanStatus] = useState<{
    type: 'info' | 'success' | 'error';
    message: string;
  } | null>(null);
  const [lastScanInfo, setLastScanInfo] = useState<{
    code: string;
    status: 'found' | 'not_found' | 'out_of_stock' | 'limit';
    productName?: string;
    pricePkr?: number;
    qtyAfter?: number;
    source: 'scanner' | 'camera' | 'manual';
    timeText: string;
  } | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const lastScanRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });
  const barcodeInputRef = useRef<HTMLInputElement | null>(null);
  const cartRef = useRef<CartLine[]>([]);
  const focusedInputBurstRef = useRef<HidBurstTracker>(new HidBurstTracker());

  // Discount & customer state
  const [discountType, setDiscountType] = useState<DiscountType>('amount');
  const [discountInput, setDiscountInput] = useState('0');
  const [showExtraAdjustments, setShowExtraAdjustments] = useState(false);
  const [cardDiscountInput, setCardDiscountInput] = useState('0');
  const [voucherDiscountInput, setVoucherDiscountInput] = useState('0');
  const [voucherCode, setVoucherCode] = useState('');
  const [rebateDetailsNote, setRebateDetailsNote] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [customCustomerName, setCustomCustomerName] = useState('');
  const [customCustomerPhone, setCustomCustomerPhone] = useState('');
  const [redeemPointsInput, setRedeemPointsInput] = useState('0');

  // Payment & calculator state
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [mixedPaymentEnabled, setMixedPaymentEnabled] = useState(false);
  const [splitRows, setSplitRows] = useState<{ method: PaymentMethod; amount: string }[]>([
    { method: 'cash', amount: '' },
    { method: 'easypaisa', amount: '' },
  ]);
  const [receivedInput, setReceivedInput] = useState('');
  const [saleNotes, setSaleNotes] = useState('');
  const [showCalculator, setShowCalculator] = useState(false);
  const [productViewMode, setProductViewMode] = useState<'table' | 'grid'>('grid');

  // Checkout confirmation, duplicate lock, and receipt printing
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [checkingOut, setCheckingOut] = useState(false);
  const checkoutLockRef = useRef(false);
  const pendingRequestIdRef = useRef<string | null>(null);
  const [receipt, setReceipt] = useState<PosSaleRecord | null>(null);
  const [isReprint, setIsReprint] = useState(false);

  // Live clock for billing invoice date & time
  const [clockText, setClockText] = useState(() => nowTimeText());
  useEffect(() => {
    const timer = window.setInterval(() => setClockText(nowTimeText()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Bill history filters
  const [historySearch, setHistorySearch] = useState('');
  const [historyStatusFilter, setHistoryStatusFilter] = useState<'all' | PosPaymentStatus>('all');

  const taxRatePercent = Math.max(0, Math.min(50, Number(profile?.taxRatePercent ?? 0)));
  const salesTaxRatePercent = Math.max(0, Math.min(50, Number(profile?.salesTaxRatePercent ?? 0)));
  const posServiceChargeLabel =
    (profile?.posServiceChargeLabel || 'POS Service Charge').trim().slice(0, LIMITS.posServiceChargeLabelMax);
  const configuredServiceChargePkr =
    profile?.posServiceChargeEnabled && Number(profile?.posServiceChargePkr ?? 0) > 0
      ? Math.max(0, Math.min(10000, Number(profile.posServiceChargePkr)))
      : 0;
  // POS sales strictly prevent stock from dropping below zero.
  const allowNegativeStock = false;
  const loyaltyConfig = getLoyaltyConfig(profile);

  const nextInvoiceNumber = useMemo(
    () =>
      computeNextLocalCode(
        posSales.map((s) => s.receiptNumber),
        'DKN',
        dateKeyFromIso(todayIsoDate())
      ),
    [posSales]
  );

  // Focus barcode input automatically when entering Billing Counter tab
  const focusBarcodeInput = useCallback(() => {
    requestAnimationFrame(() => {
      barcodeInputRef.current?.focus();
    });
  }, []);

  useEffect(() => {
    if (activeTab === 'register' && !confirmOpen && !receipt) {
      focusBarcodeInput();
    }
  }, [activeTab, confirmOpen, receipt, focusBarcodeInput]);

  // Keep cart synced with live product prices & stock; automatically remove deleted products
  const liveCart = useMemo(() => {
    const out: CartLine[] = [];
    for (const line of cart) {
      const fresh = products.find((p) => p.id === line.product.id);
      if (fresh && line.quantity > 0) {
        out.push({ product: fresh, quantity: line.quantity });
      }
    }
    return out;
  }, [cart, products]);

  useEffect(() => {
    if (cart.length === 0) return;
    const removed = cart.filter((line) => !products.some((p) => p.id === line.product.id));
    if (removed.length > 0) {
      setCart((prev) => prev.filter((line) => products.some((p) => p.id === line.product.id)));
      setScanStatus({
        type: 'error',
        message: `Removed ${removed.map((r) => `"${r.product.name}"`).join(', ')} from cart because it was deleted from Products.`,
      });
    }
  }, [cart, products]);

  const selectedCustomerObj = customers.find((c) => c.id === selectedCustomerId);
  const effectiveCustomerName =
    selectedCustomerObj?.name || customCustomerName.trim() || 'Walk-in Customer';
  const effectiveCustomerPhone =
    selectedCustomerObj?.phone || customCustomerPhone.trim() || '';
  const availableCustomerPoints = Math.max(0, Math.floor(selectedCustomerObj?.loyaltyPoints ?? 0));

  const parsedSplits: PaymentSplit[] = useMemo(() => {
    if (!mixedPaymentEnabled) return [];
    return splitRows
      .map((r) => ({ method: r.method, amountPkr: Math.max(0, Number(r.amount) || 0) }))
      .filter((r) => r.amountPkr > 0);
  }, [mixedPaymentEnabled, splitRows]);

  const mixedPaymentsTotal = useMemo(
    () =>
      mixedPaymentEnabled
        ? parsedSplits.reduce((sum, r) => sum + r.amountPkr, 0)
        : undefined,
    [mixedPaymentEnabled, parsedSplits]
  );

  // First pass: calculate subtotal & manual discount so loyalty redemption caps properly
  const preLoyaltyTotals = useMemo(
    () =>
      computeBillTotals({
        lines: liveCart.map((l) => ({
          quantity: l.quantity,
          unitPricePkr: l.product.sellingPricePkr,
        })),
        discountType,
        discountValue: Number(discountInput) || 0,
        loyaltyDiscountPkr: 0,
        cardDiscountPkr: Number(cardDiscountInput) || 0,
        voucherDiscountPkr: Number(voucherDiscountInput) || 0,
        taxRatePercent,
        salesTaxRatePercent,
        posServiceChargePkr: configuredServiceChargePkr,
        amountReceivedRaw: receivedInput,
        mixedPaymentsTotalPkr: mixedPaymentsTotal,
      }),
    [
      liveCart,
      discountType,
      discountInput,
      cardDiscountInput,
      voucherDiscountInput,
      taxRatePercent,
      salesTaxRatePercent,
      configuredServiceChargePkr,
      receivedInput,
      mixedPaymentsTotal,
    ]
  );

  const afterManualDiscount = Math.max(
    0,
    preLoyaltyTotals.subtotalPkr - preLoyaltyTotals.manualDiscountPkr
  );
  const redemption =
    selectedCustomerObj && loyaltyConfig.enabled
      ? calculateRedemptionDiscount(
          Number(redeemPointsInput) || 0,
          availableCustomerPoints,
          afterManualDiscount,
          loyaltyConfig
        )
      : { points: 0, discountPkr: 0 };

  const totals = useMemo(
    () =>
      computeBillTotals({
        lines: liveCart.map((l) => ({
          quantity: l.quantity,
          unitPricePkr: l.product.sellingPricePkr,
        })),
        discountType,
        discountValue: Number(discountInput) || 0,
        loyaltyDiscountPkr: redemption.discountPkr,
        cardDiscountPkr: Number(cardDiscountInput) || 0,
        voucherDiscountPkr: Number(voucherDiscountInput) || 0,
        taxRatePercent,
        salesTaxRatePercent,
        posServiceChargePkr: configuredServiceChargePkr,
        amountReceivedRaw: receivedInput,
        mixedPaymentsTotalPkr: mixedPaymentsTotal,
      }),
    [
      liveCart,
      discountType,
      discountInput,
      redemption.discountPkr,
      cardDiscountInput,
      voucherDiscountInput,
      taxRatePercent,
      salesTaxRatePercent,
      configuredServiceChargePkr,
      receivedInput,
      mixedPaymentsTotal,
    ]
  );

  const pointsToEarn =
    selectedCustomerObj && loyaltyConfig.enabled
      ? calculateEarnedPoints(totals.totalPkr, loyaltyConfig)
      : 0;

  const totalItemUnits = totals.totalQuantity;

  // Keep cartRef synchronized so rapid consecutive scans in the same tick see exact quantities
  useEffect(() => {
    cartRef.current = cart;
  }, [cart]);

  const addProductToCart = useCallback(
    (
      product: ProductRecord,
      sourceLabel?: string,
      scanMeta?: { code: string; source: 'camera' | 'scanner' | 'manual' }
    ): boolean => {
      const prev = cartRef.current;
      const existing = prev.find((line) => line.product.id === product.id);
      const scannedCode = scanMeta?.code || product.barcode || product.sku || product.id;
      const src = scanMeta?.source ?? 'manual';

      if (!existing && prev.length >= LIMITS.maxItemsPerPosSale) {
        if (scanSoundEnabled) playBeep('error');
        setScanStatus({
          type: 'error',
          message: `Cart limit reached (${LIMITS.maxItemsPerPosSale} distinct items per bill). Complete or clear this bill first.`,
        });
        if (scanMeta) {
          setLastScanInfo({
            code: scannedCode,
            status: 'limit',
            productName: product.name,
            pricePkr: product.sellingPricePkr,
            source: src,
            timeText: nowTimeText(),
          });
        }
        return false;
      }

      const currentQty = existing?.quantity ?? 0;
      const nextQty = currentQty + 1;
      if (!allowNegativeStock && nextQty > product.quantity) {
        if (scanSoundEnabled) playBeep('error');
        setScanStatus({
          type: 'error',
          message: `"${product.name}" only has ${product.quantity} unit(s) available in stock.`,
        });
        if (scanMeta) {
          setLastScanInfo({
            code: scannedCode,
            status: 'out_of_stock',
            productName: product.name,
            pricePkr: product.sellingPricePkr,
            qtyAfter: currentQty,
            source: src,
            timeText: nowTimeText(),
          });
        }
        return false;
      }

      const nextCart = existing
        ? prev.map((line) =>
            line.product.id === product.id ? { ...line, product, quantity: nextQty } : line
          )
        : [...prev, { product, quantity: 1 }];
      cartRef.current = nextCart;
      setCart(nextCart);

      pendingRequestIdRef.current = null;
      if (scanSoundEnabled) playBeep('success');
      setScanStatus({
        type: 'success',
        message: `Added ${product.name} (${formatPkrExact(product.sellingPricePkr)})${
          existing ? ` · Qty ${nextQty}` : ''
        }${sourceLabel ? ` via ${sourceLabel}` : ''}.`,
      });
      if (scanMeta) {
        setLastScanInfo({
          code: scannedCode,
          status: 'found',
          productName: product.name,
          pricePkr: product.sellingPricePkr,
          qtyAfter: nextQty,
          source: src,
          timeText: nowTimeText(),
        });
      }
      return true;
    },
    [allowNegativeStock, scanSoundEnabled]
  );

  const handleCodeDetected = useCallback(
    (rawCode: string, source: 'camera' | 'scanner' | 'manual'): boolean => {
      const code = cleanScannedBarcode(rawCode);
      if (!code) return false;
      const now = Date.now();

      if (source === 'camera') {
        if (shouldDebounceHardwareScan(lastScanRef.current, code, now, 1800)) {
          return false;
        }
      } else if (source === 'scanner') {
        // Short 120ms debounce prevents physical trigger bounce without blocking rapid repeat scans
        if (shouldDebounceHardwareScan(lastScanRef.current, code, now, 120)) {
          return false;
        }
      }
      lastScanRef.current = { code, at: now };

      const match = findProductByScannedCode(products, code);
      if (!match) {
        if (scanSoundEnabled) playBeep('error');
        setScanStatus({
          type: 'error',
          message: `Product not found for barcode "${code}". Check the code or add the product in Products.`,
        });
        setLastScanInfo({
          code,
          status: 'not_found',
          source,
          timeText: nowTimeText(),
        });
        return false;
      }
      return addProductToCart(
        match,
        source === 'camera'
          ? 'camera scanner'
          : source === 'scanner'
            ? 'barcode scanner'
            : 'code entry',
        { code, source }
      );
    },
    [products, addProductToCart, scanSoundEnabled]
  );

  // Stop camera helper
  const stopCamera = useCallback(async () => {
    const instance = scannerRef.current;
    scannerRef.current = null;
    if (instance) {
      try {
        if (instance.isScanning) {
          await instance.stop();
        }
        instance.clear();
      } catch {
        // Ignore cleanup errors when stream already stopped
      }
    }
    setCameraActive(false);
    setCameraStarting(false);
  }, []);

  useEffect(() => {
    return () => {
      void stopCamera();
    };
  }, [stopCamera]);

  const startCamera = useCallback(async () => {
    setCameraError(null);
    setCameraStarting(true);
    setScanStatus(null);
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Camera access is not supported in this browser or requires HTTPS.');
      }
      await new Promise((r) => setTimeout(r, 60));
      const qr = new Html5Qrcode('dukaan-qr-reader', {
        formatsToSupport: SUPPORTED_FORMATS,
        verbose: false,
      });
      scannerRef.current = qr;
      await qr.start(
        { facingMode: 'environment' },
        {
          fps: 10,
          qrbox: { width: 240, height: 170 },
          aspectRatio: 1.5,
        },
        (decodedText) => {
          handleCodeDetected(decodedText, 'camera');
        },
        () => {
          // Ignore per-frame misses
        }
      );
      setCameraActive(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('notallowed')) {
        setCameraError(
          'Camera permission was denied. Allow camera access in browser settings, or use the barcode input / USB scanner.'
        );
      } else if (msg.toLowerCase().includes('notfound') || msg.toLowerCase().includes('no camera')) {
        setCameraError(
          'No camera detected on this device. Use manual barcode entry, search, or a USB/Bluetooth barcode scanner.'
        );
      } else {
        setCameraError(msg || 'Could not start the camera scanner.');
      }
      await stopCamera();
    } finally {
      setCameraStarting(false);
    }
  }, [handleCodeDetected, stopCamera]);

  // Capture-phase USB / Bluetooth HID keyboard-emulation barcode scanner listener
  // + POS shortcuts. Works even when focus is lost or inside another form field,
  // stripping leaked barcode bursts from unrelated inputs without blocking slow typing.
  useEffect(() => {
    const globalTracker = new HidBurstTracker();
    const unrelatedFieldTracker = new HidBurstTracker({ maxInterKeyMs: 45, minLength: 4 });
    const focusedTracker = focusedInputBurstRef.current;
    let leakedField: HTMLInputElement | HTMLTextAreaElement | null = null;
    let preBurstValue = '';

    const onKeyDown = (e: KeyboardEvent) => {
      const now = performance.now();

      // Escape closes active modal or calculator popup immediately
      if (e.key === 'Escape') {
        globalTracker.reset();
        focusedTracker.reset();
        leakedField = null;
        if (confirmOpen && !checkingOut) {
          e.preventDefault();
          setConfirmOpen(false);
        } else if (receipt) {
          e.preventDefault();
          setReceipt(null);
        } else if (showCalculator) {
          e.preventDefault();
          setShowCalculator(false);
          focusBarcodeInput();
        }
        return;
      }

      // Global POS shortcuts
      if (activeTab === 'register' && !confirmOpen && !receipt) {
        if (e.key === 'F2') {
          e.preventDefault();
          globalTracker.reset();
          focusedTracker.reset();
          focusBarcodeInput();
          return;
        }
        if (e.key === 'F4') {
          e.preventDefault();
          if (cameraActive) {
            void stopCamera();
          } else if (!cameraStarting) {
            void startCamera();
          }
          return;
        }
        if (e.key === 'F8') {
          e.preventDefault();
          setShowCalculator((prev) => {
            const next = !prev;
            if (next) {
              setTimeout(() => document.getElementById('pos-calculator-panel')?.focus(), 40);
            }
            return next;
          });
          return;
        }
        if (e.key === 'F9' || ((e.ctrlKey || e.metaKey) && e.key === 'Enter')) {
          if (liveCart.length > 0 && !checkingOut) {
            e.preventDefault();
            setConfirmOpen(true);
          }
          return;
        }
      }

      if (activeTab !== 'register' || confirmOpen || receipt) {
        globalTracker.reset();
        focusedTracker.reset();
        leakedField = null;
        return;
      }

      const target = e.target as HTMLElement | null;
      const insideCalculator = Boolean(target?.closest('#pos-calculator-panel'));
      if (insideCalculator) {
        globalTracker.reset();
        leakedField = null;
        return;
      }

      // Case 1: Barcode input is focused — handle both Enter and Tab scanner terminators
      // and always clear on rapid hardware scans (even when unknown) so consecutive scans never concatenate.
      if (target && target === barcodeInputRef.current) {
        globalTracker.reset();
        leakedField = null;
        const step = focusedTracker.feed({
          key: e.key,
          timestampMs: now,
          ctrlKey: e.ctrlKey,
          metaKey: e.metaKey,
          altKey: e.altKey,
        });
        if (step.action === 'scan' && step.code) {
          e.preventDefault();
          e.stopPropagation();
          handleCodeDetected(step.code, 'scanner');
          setCodeInput('');
          focusBarcodeInput();
        }
        return;
      }

      // Case 2: Unrelated input / textarea is focused (e.g. Discount, Paid, Customer Name, Notes).
      // Snapshot the value before a burst starts; only intervene if keystrokes arrive at scanner speed
      // and end with Enter or Tab. Slow human typing is never disturbed.
      const isEditableField =
        target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;

      if (isEditableField) {
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          if (leakedField !== target) {
            unrelatedFieldTracker.reset();
            leakedField = target;
            preBurstValue = target.value;
          } else if (unrelatedFieldTracker.getBuffer().length === 0) {
            preBurstValue = target.value;
          }
          const step = unrelatedFieldTracker.feed({
            key: e.key,
            timestampMs: now,
            ctrlKey: e.ctrlKey,
            metaKey: e.metaKey,
            altKey: e.altKey,
          });
          if (step.bufferLength === 1) {
            // Idle gap triggered a fresh burst — update snapshot to current user value
            preBurstValue = target.value;
          }
          return;
        }

        const step = unrelatedFieldTracker.feed({
          key: e.key,
          timestampMs: now,
          ctrlKey: e.ctrlKey,
          metaKey: e.metaKey,
          altKey: e.altKey,
        });
        if (step.action === 'scan' && step.code) {
          e.preventDefault();
          e.stopPropagation();
          if (leakedField === target) {
            const cleanValue = stripLeakedBurstFromValue(
              target.value,
              preBurstValue,
              step.code
            );
            restoreControlledInputValue(target, cleanValue);
          }
          leakedField = null;
          handleCodeDetected(step.code, 'scanner');
          setCodeInput('');
          focusBarcodeInput();
        }
        return;
      }

      // Case 3: Select / contentEditable — ignore completely except clearing tracker
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'select' || target?.isContentEditable) {
        globalTracker.reset();
        unrelatedFieldTracker.reset();
        leakedField = null;
        return;
      }

      // Case 4: No input focused — '/' focuses scanner; rapid HID burst scans directly into cart
      if (e.key === '/') {
        e.preventDefault();
        focusBarcodeInput();
        return;
      }

      leakedField = null;
      const step = globalTracker.feed({
        key: e.key,
        timestampMs: now,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
        altKey: e.altKey,
      });
      if (step.action === 'scan' && step.code) {
        e.preventDefault();
        e.stopPropagation();
        handleCodeDetected(step.code, 'scanner');
        setCodeInput('');
        focusBarcodeInput();
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [
    activeTab,
    cameraActive,
    cameraStarting,
    checkingOut,
    confirmOpen,
    focusBarcodeInput,
    handleCodeDetected,
    liveCart.length,
    receipt,
    showCalculator,
    startCamera,
    stopCamera,
  ]);

  const searchResults = useMemo(() => {
    const q = codeInput.trim().toLowerCase();
    if (!q) return products.slice(0, 20);
    return products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.barcode.toLowerCase().includes(q) ||
          p.qrCode.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q)
      )
      .slice(0, 30);
  }, [products, codeInput]);

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return posSales.filter((sale) => {
      const status = deriveSaleStatus(sale);
      if (historyStatusFilter !== 'all' && status !== historyStatusFilter) return false;
      if (!q) return true;
      return (
        sale.receiptNumber.toLowerCase().includes(q) ||
        sale.customerName.toLowerCase().includes(q) ||
        (sale.customerPhone ?? '').toLowerCase().includes(q) ||
        sale.date.includes(q) ||
        sale.items.some((it) => it.name.toLowerCase().includes(q))
      );
    });
  }, [posSales, historySearch, historyStatusFilter]);

  const updateCartQty = (productId: string, nextQty: number, refocusScanner = false) => {
    pendingRequestIdRef.current = null;
    if (!Number.isFinite(nextQty) || nextQty <= 0) {
      const nextCart = cartRef.current.filter((l) => l.product.id !== productId);
      cartRef.current = nextCart;
      setCart(nextCart);
      if (refocusScanner) focusBarcodeInput();
      return;
    }
    const cleanQty = Math.min(100000, Math.round(nextQty * 100) / 100);
    const fresh = products.find((p) => p.id === productId);
    if (fresh && !allowNegativeStock && cleanQty > fresh.quantity) {
      setScanStatus({
        type: 'error',
        message: `Cannot exceed available stock (${fresh.quantity}) for "${fresh.name}".`,
      });
      if (refocusScanner) focusBarcodeInput();
      return;
    }
    const nextCart = cartRef.current.map((l) =>
      l.product.id === productId ? { ...l, quantity: cleanQty } : l
    );
    cartRef.current = nextCart;
    setCart(nextCart);
    if (refocusScanner) focusBarcodeInput();
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = cleanScannedBarcode(codeInput);
    if (!trimmed) {
      focusBarcodeInput();
      return;
    }
    const wasBurst = focusedInputBurstRef.current.isRapidBurst();
    focusedInputBurstRef.current.reset();
    const matched = handleCodeDetected(trimmed, wasBurst ? 'scanner' : 'manual');
    if (matched || wasBurst) {
      setCodeInput('');
      focusBarcodeInput();
    } else {
      // Keep manual typo visible and selected so the cashier can quickly re-scan or fix it
      barcodeInputRef.current?.focus();
      barcodeInputRef.current?.select();
    }
  };

  const handleOpenConfirm = () => {
    if (liveCart.length === 0 || checkingOut) return;
    if (receivedInput.trim() !== '') {
      const rawVal = Number(receivedInput);
      if (!Number.isFinite(rawVal) || rawVal < 0) {
        setScanStatus({
          type: 'error',
          message: 'Enter a valid non-negative amount received.',
        });
        return;
      }
    }
    setConfirmOpen(true);
  };

  const handleConfirmCheckout = async () => {
    if (checkoutLockRef.current || checkingOut || liveCart.length === 0) return;
    checkoutLockRef.current = true;
    setCheckingOut(true);
    setScanStatus(null);
    if (!pendingRequestIdRef.current) {
      pendingRequestIdRef.current = generateDocId('pos');
    }
    const clientRequestId = pendingRequestIdRef.current;
    const saleTimeText = nowTimeText();

    const items: PosSaleItem[] = liveCart.map((l, idx) => {
      const item: PosSaleItem = {
        productId: l.product.id,
        name: l.product.name,
        sku: l.product.sku,
        quantity: l.quantity,
        unitPricePkr: l.product.sellingPricePkr,
        purchasePricePkr: l.product.purchasePricePkr,
        totalPkr: totals.lineTotalsPkr[idx],
      };
      if (l.product.barcode) item.barcode = l.product.barcode;
      return item;
    });

    try {
      const effectiveMethod: PaymentMethod =
        mixedPaymentEnabled && parsedSplits.length > 0 ? parsedSplits[0].method : paymentMethod;
      const savedSale = await onCheckout({
        clientRequestId,
        items,
        totalLineItems: totals.totalLineItems,
        totalQuantity: totals.totalQuantity,
        subtotalPkr: totals.subtotalPkr,
        discountPkr: totals.discountPkr,
        discountType,
        rebateDiscountPkr: totals.manualDiscountPkr,
        cardDiscountPkr: totals.cardDiscountPkr,
        voucherDiscountPkr: totals.voucherDiscountPkr,
        voucherCode: voucherCode.trim().slice(0, LIMITS.voucherCodeMax),
        rebateDetails: rebateDetailsNote.trim().slice(0, LIMITS.rebateDetailsMax),
        taxRatePercent,
        taxPkr: totals.taxPkr,
        salesTaxRatePercent,
        salesTaxPkr: totals.salesTaxPkr,
        posServiceChargeLabel: configuredServiceChargePkr > 0 ? posServiceChargeLabel : '',
        posServiceChargePkr: totals.posServiceChargePkr,
        totalPkr: totals.totalPkr,
        toBePaidPkr: totals.toBePaidPkr,
        paymentMethod: effectiveMethod,
        paymentSplits: mixedPaymentEnabled ? parsedSplits : undefined,
        amountTenderedPkr: totals.amountReceivedPkr,
        changeDuePkr: totals.changeDuePkr,
        balanceDuePkr: totals.balanceDuePkr,
        paymentStatus: totals.paymentStatus,
        customerId: undefined,
        customerName: 'Walk-in',
        customerPhone: '',
        loyaltyPointsRedeemed: 0,
        loyaltyDiscountPkr: 0,
        loyaltyPointsEarned: 0,
        staffId: activeActor?.id,
        employeeCode: activeActor?.employeeCode,
        staffName: activeActor?.name,
        staffUsername: activeActor?.username,
        shiftId: activeShiftId || undefined,
        date: todayIsoDate(),
        timeText: saleTimeText,
        notes: saleNotes.trim().slice(0, 300),
      });
      setConfirmOpen(false);
      setIsReprint(false);
      setReceipt(savedSale);
      pendingRequestIdRef.current = null;
      cartRef.current = [];
      setCart([]);
      setDiscountInput('0');
      setDiscountType('amount');
      setCardDiscountInput('0');
      setVoucherDiscountInput('0');
      setVoucherCode('');
      setRebateDetailsNote('');
      setShowExtraAdjustments(false);
      setMixedPaymentEnabled(false);
      setSplitRows([
        { method: 'cash', amount: '' },
        { method: 'easypaisa', amount: '' },
      ]);
      setRedeemPointsInput('0');
      setReceivedInput('');
      setSaleNotes('');
      setSelectedCustomerId('');
      setCustomCustomerName('');
      setCustomCustomerPhone('');
      setScanStatus({
        type: 'success',
        message: `Bill ${savedSale.receiptNumber} saved (${STATUS_LABEL[deriveSaleStatus(savedSale)]}) and stock updated.${
          savedSale.loyaltyPointsEarned ? ` +${savedSale.loyaltyPointsEarned} loyalty pts awarded.` : ''
        }`,
      });
    } catch (err) {
      // Keep cart intact on failure so nothing is lost and retry stays idempotent
      setConfirmOpen(false);
      setScanStatus({
        type: 'error',
        message:
          err instanceof Error
            ? `${err.message} Your cart has been preserved — no duplicate charge was recorded.`
            : 'Checkout failed. Your cart has been preserved so you can retry safely.',
      });
    } finally {
      setCheckingOut(false);
      checkoutLockRef.current = false;
    }
  };

  const openHistoryReceipt = (sale: PosSaleRecord) => {
    setIsReprint(true);
    setReceipt(sale);
  };

  return (
    <div
      className={
        activeTab === 'register'
          ? 'flex flex-col gap-2 lg:h-full lg:overflow-hidden'
          : 'flex flex-col gap-3'
      }
    >
      {/* Ultra-Compact Single-Row POS Bar */}
      <div
        className={`${
          receipt || confirmOpen ? 'no-print ' : ''
        }shrink-0 flex flex-wrap items-center justify-between gap-2`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <h1 className="font-display text-lg font-bold tracking-[-0.02em] text-[#111827] dark:text-white whitespace-nowrap">
            Point of Sale
          </h1>
          {activeActor && (
            <span
              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#EFF6FF] dark:bg-blue-500/15 border border-[#BFDBFE] dark:border-blue-500/35 text-[11px] font-medium text-[#1E3A8A] dark:text-blue-200 whitespace-nowrap shrink-0"
              title="All completed bills are automatically assigned to this logged-in employee"
            >
              <span className="font-mono font-bold text-[#2563EB] dark:text-blue-400">
                {activeActor.employeeCode || (activeActor.role === 'owner' ? 'OWNER' : 'EMP')}
              </span>
              <span className="text-[#93C5FD]">·</span>
              <span className="truncate max-w-[120px]">{activeActor.name}</span>
            </span>
          )}
          <div className="hidden xl:flex items-center gap-2 text-[10.5px] text-[#64748B] dark:text-slate-400 whitespace-nowrap">
            <span>
              <kbd className="font-mono font-semibold text-[#0F172A] dark:text-slate-100 bg-white dark:bg-[#111827] border border-[#CBD5E1] dark:border-slate-700 px-1 rounded">F2</kbd> Scan
            </span>
            <span>
              <kbd className="font-mono font-semibold text-[#0F172A] dark:text-slate-100 bg-white dark:bg-[#111827] border border-[#CBD5E1] dark:border-slate-700 px-1 rounded">F4</kbd> Cam
            </span>
            <span>
              <kbd className="font-mono font-semibold text-[#0F172A] dark:text-slate-100 bg-white dark:bg-[#111827] border border-[#CBD5E1] dark:border-slate-700 px-1 rounded">F8</kbd> Calc
            </span>
            <span>
              <kbd className="font-mono font-semibold text-[#0F172A] dark:text-slate-100 bg-white dark:bg-[#111827] border border-[#CBD5E1] dark:border-slate-700 px-1 rounded">F9</kbd> Pay
            </span>
            <span className="hidden 2xl:inline text-[#CBD5E1]">|</span>
            <span className="hidden 2xl:inline font-mono text-[#475569] dark:text-slate-300 tabular-nums">
              Next: <strong className="text-[#0F172A] dark:text-slate-100">{nextInvoiceNumber}</strong> · GST {taxRatePercent}%
              {salesTaxRatePercent > 0 ? ` · ST ${salesTaxRatePercent}%` : ''}
              {configuredServiceChargePkr > 0 ? ` · Fee Rs. ${configuredServiceChargePkr}` : ''}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() =>
              setShowCalculator((prev) => {
                const next = !prev;
                if (next) {
                  setTimeout(() => document.getElementById('pos-calculator-panel')?.focus(), 40);
                }
                return next;
              })
            }
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
              showCalculator
                ? 'bg-[#EFF6FF] dark:bg-blue-500/15 border-[#2563EB] text-[#2563EB] dark:text-blue-400'
                : 'bg-[#FFFFFF] dark:bg-[#111827] border-[#E2E8F0] dark:border-slate-700/80 text-[#334155] dark:text-slate-200 hover:bg-[#F8FAFC] dark:hover:bg-slate-800'
            }`}
            title="Toggle built-in calculator (F8)"
          >
            <Calculator className="w-3.5 h-3.5" />
            <span>Calc</span>
            <kbd className="hidden sm:inline font-mono text-[9.5px] font-semibold px-1 rounded bg-[#F1F5F9] dark:bg-slate-800/80 border border-[#CBD5E1] dark:border-slate-700 text-[#475569] dark:text-slate-300">
              F8
            </kbd>
          </button>

          <div className="flex items-center gap-0.5 p-0.5 bg-[#F1F5F9] dark:bg-slate-800/80 border border-[#E2E8F0] dark:border-slate-700/80 rounded-lg">
            <button
              type="button"
              onClick={() => setActiveTab('register')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md transition-all whitespace-nowrap cursor-pointer ${
                activeTab === 'register'
                  ? 'bg-gradient-to-r from-[#3B82F6] to-[#8B5CF6] text-white shadow-sm'
                  : 'text-[#64748B] dark:text-slate-400 hover:text-[#111827] dark:hover:text-white'
              }`}
            >
              <ShoppingCart className="w-3.5 h-3.5" />
              Billing
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md transition-all whitespace-nowrap cursor-pointer ${
                activeTab === 'history'
                  ? 'bg-gradient-to-r from-[#3B82F6] to-[#8B5CF6] text-white shadow-sm'
                  : 'text-[#64748B] dark:text-slate-400 hover:text-[#111827] dark:hover:text-white'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              Bills ({posSales.length})
            </button>
          </div>

          <div className="hidden md:flex items-center gap-1 text-[11px] text-[#475569] dark:text-slate-300 bg-[#FFFFFF] dark:bg-[#111827] border border-[#E2E8F0] dark:border-slate-700/80 px-2 py-1 rounded-lg font-mono tabular-nums whitespace-nowrap">
            <Clock className="w-3 h-3 text-[#2563EB] dark:text-blue-400" />
            <span>{clockText}</span>
          </div>
        </div>
      </div>

      {/* Compact Feedback Banner */}
      {scanStatus && (
        <div
          className={`no-print shrink-0 flex items-center gap-2 px-3 py-1.5 rounded-lg text-[11.5px] border ${
            scanStatus.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/35 text-emerald-800 dark:text-emerald-300'
              : scanStatus.type === 'error'
                ? 'bg-rose-50 dark:bg-rose-500/15 border-rose-200 dark:border-rose-500/35 text-rose-800 dark:text-rose-300'
                : 'bg-[#EFF6FF] dark:bg-blue-500/15 border-[#BFDBFE] dark:border-blue-500/35 text-[#1E40AF]'
          }`}
        >
          {scanStatus.type === 'success' ? (
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          )}
          <span className="flex-1 truncate">{scanStatus.message}</span>
          <button
            type="button"
            onClick={() => setScanStatus(null)}
            className="text-[11px] font-semibold underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {activeTab === 'register' ? (
        <div
          className={`${
            receipt || confirmOpen ? 'no-print ' : ''
          }flex-1 min-h-0 flex flex-col`}
        >
          {/* Fixed-Height No-Scroll Landscape 2-Column Billing Workspace */}
          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-stretch">
            {/* LEFT SECTION: Barcode Scanner, Status & Scrollable Product Results */}
            <div className="lg:col-span-5 arctic-card rounded-xl p-2.5 flex flex-col gap-2 min-h-0 overflow-hidden">
              {/* Prominent Scanner Bar */}
              <div className="flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#3B82F6] to-[#8B5CF6] shadow-sm shadow-blue-500/30 flex items-center justify-center text-white shrink-0">
                    <ScanLine className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="font-display text-sm font-semibold text-[#0F172A] dark:text-slate-100 truncate">
                      Barcode &amp; QR Scanner
                    </h2>
                    <p className="text-[11px] text-[#64748B] dark:text-slate-400 truncate">
                      USB &amp; Bluetooth keyboard mode · Camera ready
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setScanSoundEnabled((v) => !v)}
                    title={scanSoundEnabled ? 'Mute scan beep' : 'Enable scan beep'}
                    aria-label={scanSoundEnabled ? 'Mute scan beep' : 'Enable scan beep'}
                    className="p-1.5 rounded-lg border border-[#E2E8F0] dark:border-slate-700/80 bg-[#FFFFFF] dark:bg-[#111827] hover:bg-[#F8FAFC] dark:hover:bg-slate-800 text-[#475569] dark:text-slate-300 transition-colors"
                  >
                    {scanSoundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                  </button>
                  {cameraActive ? (
                    <button
                      type="button"
                      onClick={stopCamera}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/15 hover:bg-rose-100 dark:hover:bg-rose-500/25 border border-rose-200 dark:border-rose-500/35 rounded-xl transition-colors"
                    >
                      <CameraOff className="w-3.5 h-3.5" />
                      Stop
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={startCamera}
                      disabled={cameraStarting}
                      className="btn-pos-camera inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold disabled:opacity-60 rounded-xl whitespace-nowrap"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      {cameraStarting ? 'Starting...' : 'Scan camera'}
                    </button>
                  )}
                </div>
              </div>

              {cameraError && (
                <div className="shrink-0 text-[11px] text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/35 rounded-xl px-3 py-2">
                  {cameraError}
                </div>
              )}

              {/* Camera preview stays compact unless active */}
              {(cameraActive || cameraStarting) ? (
                <div className="shrink-0 relative rounded-xl overflow-hidden border border-[#E2E8F0] dark:border-slate-700/80 bg-slate-900 min-h-[185px]">
                  <div id="dukaan-qr-reader" className="w-full" />
                </div>
              ) : (
                <div id="dukaan-qr-reader" className="hidden" />
              )}

              {/* Prominent Auto-Focused Barcode / Search Input */}
              <form onSubmit={handleManualSubmit} className="flex gap-2 shrink-0">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-[#2563EB] dark:text-blue-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    ref={barcodeInputRef}
                    type="text"
                    value={codeInput}
                    onChange={(e) => setCodeInput(e.target.value)}
                    onFocus={() => setBarcodeInputFocused(true)}
                    onBlur={() => setBarcodeInputFocused(false)}
                    placeholder="Scan barcode, SKU, QR or search..."
                    autoComplete="off"
                    autoCorrect="off"
                    spellCheck={false}
                    enterKeyHint="enter"
                    aria-label="Barcode scanner and product search input"
                    className={`arctic-input w-full pl-9 pr-8 py-3 text-sm font-mono rounded-xl transition-colors ${
                      barcodeInputFocused
                        ? 'border-[#3B82F6] bg-white dark:bg-[#111827] ring-2 ring-[#3B82F6]/20'
                        : 'border-blue-200 dark:border-blue-500/35 bg-[#F3F6FC] dark:bg-[#0D1526] focus:bg-white'
                    }`}
                  />
                  {codeInput && (
                    <button
                      type="button"
                      onClick={() => {
                        setCodeInput('');
                        focusedInputBurstRef.current.reset();
                        focusBarcodeInput();
                      }}
                      aria-label="Clear search"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <button
                  type="submit"
                  className="arctic-btn-primary px-3.5 py-2.5 text-xs font-semibold rounded-xl whitespace-nowrap"
                >
                  Add
                </button>
              </form>

              {/* Truthful Persistent Scanner Status Strip (never claims physical hardware detection) */}
              <div
                aria-live="polite"
                className="shrink-0 rounded-xl border border-indigo-100 dark:border-slate-700/80 bg-gradient-to-r from-indigo-50/70 via-blue-50/50 to-slate-50 dark:from-slate-800/90 dark:via-slate-800/75 dark:to-slate-900/90 px-3 py-2 flex flex-col gap-1.5 text-[11px]"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        barcodeInputFocused ? 'bg-emerald-500' : 'bg-[#2563EB]'
                      }`}
                      aria-hidden="true"
                    />
                    <span
                      className="font-semibold text-[#0F172A] dark:text-slate-100 truncate"
                      title="Standard USB and Bluetooth keyboard-emulation scanners do not expose physical connection status to web browsers."
                    >
                      Scanner input ready
                    </span>
                    <span className="text-[#64748B] dark:text-slate-400 hidden sm:inline">
                      · {barcodeInputFocused ? 'Input focused' : 'Auto-capture active'}
                    </span>
                  </div>
                  {!barcodeInputFocused && (
                    <button
                      type="button"
                      onClick={focusBarcodeInput}
                      className="text-[11px] font-semibold text-[#2563EB] dark:text-blue-400 hover:text-[#1D4ED8] whitespace-nowrap"
                    >
                      Focus (F2)
                    </button>
                  )}
                </div>
                <div className="flex items-center justify-between gap-2 flex-wrap border-t border-[#E2E8F0]/80 dark:border-slate-700/80 pt-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-[#64748B] dark:text-slate-400 shrink-0">Last scanned:</span>
                    {lastScanInfo ? (
                      <code className="font-mono font-semibold text-[#0F172A] dark:text-slate-100 bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-slate-700/80 px-1.5 py-0.5 rounded truncate max-w-[140px]">
                        {lastScanInfo.code}
                      </code>
                    ) : (
                      <span className="text-[#94A3B8]">None yet</span>
                    )}
                  </div>
                  {lastScanInfo && (
                    <div
                      className={`inline-flex items-center gap-1 font-semibold truncate max-w-full ${
                        lastScanInfo.status === 'found'
                          ? 'text-emerald-700 dark:text-emerald-300'
                          : lastScanInfo.status === 'not_found'
                            ? 'text-rose-700 dark:text-rose-300'
                            : 'text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {lastScanInfo.status === 'found' ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">
                            Product found{lastScanInfo.qtyAfter ? ` · Qty ${lastScanInfo.qtyAfter}` : ''}
                          </span>
                        </>
                      ) : lastScanInfo.status === 'not_found' ? (
                        <>
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>Product not found</span>
                        </>
                      ) : lastScanInfo.status === 'out_of_stock' ? (
                        <>
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>Out of stock</span>
                        </>
                      ) : (
                        <>
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>Cart limit reached</span>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Saved Product Results (Table / Grid toggle) */}
              <div className="flex-1 min-h-0 flex flex-col pt-2.5 border-t border-[#E2E8F0] dark:border-slate-700/80">
                <div className="flex items-center justify-between gap-2 mb-2 shrink-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <p className="text-xs font-semibold text-[#334155] dark:text-slate-200 truncate">
                      {codeInput.trim() ? `Matches for "${codeInput.trim()}"` : 'Saved products'}
                    </p>
                    <span className="text-[11px] font-mono text-[#64748B] dark:text-slate-400 tabular-nums">
                      ({searchResults.length}/{products.length})
                    </span>
                  </div>
                  <div className="inline-flex items-center p-0.5 rounded-lg bg-[#F1F5F9] dark:bg-slate-800/80 border border-[#E2E8F0] dark:border-slate-700/80 shrink-0">
                    <button
                      type="button"
                      onClick={() => setProductViewMode('table')}
                      title="Table view"
                      aria-label="Table view"
                      className={`p-1 rounded-md transition-colors ${
                        productViewMode === 'table'
                          ? 'bg-white dark:bg-[#111827] text-[#0F172A] dark:text-slate-100 shadow-sm'
                          : 'text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white'
                      }`}
                    >
                      <List className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setProductViewMode('grid')}
                      title="Grid view"
                      aria-label="Grid view"
                      className={`p-1 rounded-md transition-colors ${
                        productViewMode === 'grid'
                          ? 'bg-white dark:bg-[#111827] text-[#0F172A] dark:text-slate-100 shadow-sm'
                          : 'text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white'
                      }`}
                    >
                      <LayoutGrid className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {searchResults.length === 0 ? (
                  <p className="text-xs text-[#64748B] dark:text-slate-400 py-8 px-4 text-center border border-dashed border-[#CBD5E1] dark:border-slate-700 rounded-xl bg-[#F8FAFC] dark:bg-[#0F172A]">
                    {products.length === 0
                      ? 'No saved products yet. Add products in the Products tab to start billing.'
                      : 'No matching product found in your catalog.'}
                  </p>
                ) : productViewMode === 'table' ? (
                  <div className="flex-1 min-h-[200px] overflow-auto rounded-xl border border-[#E2E8F0] dark:border-slate-700/80">
                    <table className="w-full text-left border-collapse">
                      <thead className="sticky top-0 z-10 bg-[#F8FAFC] dark:bg-[#0F172A] border-b border-[#E2E8F0] dark:border-slate-700/80 text-[10px] font-semibold uppercase tracking-wide text-[#475569] dark:text-slate-300">
                        <tr>
                          <th className="py-2 px-2.5">Product</th>
                          <th className="py-2 px-2 hidden sm:table-cell">Barcode</th>
                          <th className="py-2 px-2 text-right">Price</th>
                          <th className="py-2 px-2 text-right">Stock</th>
                          <th className="py-2 px-2 text-center w-10">+</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-800 text-xs bg-white dark:bg-[#111827]">
                        {searchResults.map((p) => {
                          const outOfStock = !allowNegativeStock && p.quantity <= 0;
                          return (
                            <tr
                              key={p.id}
                              onClick={() => {
                                if (!outOfStock) {
                                  addProductToCart(p, 'catalog');
                                  focusBarcodeInput();
                                }
                              }}
                              className={`transition-colors ${
                                outOfStock
                                  ? 'opacity-45 cursor-not-allowed'
                                  : 'hover:bg-[#EFF6FF]/80 dark:hover:bg-slate-800/80 cursor-pointer'
                              }`}
                            >
                              <td className="py-2 px-2.5 font-medium text-[#0F172A] dark:text-slate-100 max-w-[160px]">
                                <p className="truncate">{p.name}</p>
                                <p className="sm:hidden text-[10px] font-mono text-[#64748B] dark:text-slate-400 truncate">
                                  {p.barcode || p.sku}
                                </p>
                              </td>
                              <td className="py-2 px-2 font-mono text-[11px] text-[#64748B] dark:text-slate-400 hidden sm:table-cell whitespace-nowrap">
                                {p.barcode || p.sku}
                              </td>
                              <td className="py-2 px-2 text-right font-mono font-semibold text-[#2563EB] dark:text-blue-400 tabular-nums whitespace-nowrap">
                                {formatPkrExact(p.sellingPricePkr)}
                              </td>
                              <td
                                className={`py-2 px-2 text-right font-mono text-[11px] font-medium tabular-nums whitespace-nowrap ${
                                  p.quantity <= 0
                                    ? 'text-rose-700 dark:text-rose-300'
                                    : p.quantity <= p.lowStockThreshold
                                      ? 'text-amber-700 dark:text-amber-300'
                                      : 'text-[#64748B] dark:text-slate-400'
                                }`}
                              >
                                {p.quantity}
                              </td>
                              <td className="py-1.5 px-2 text-center">
                                <button
                                  type="button"
                                  disabled={outOfStock}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    addProductToCart(p, 'catalog');
                                    focusBarcodeInput();
                                  }}
                                  aria-label={`Add ${p.name} to bill`}
                                  className="w-6 h-6 rounded-lg bg-gradient-to-br from-blue-50 to-indigo-50 dark:from-blue-500/20 dark:to-indigo-500/20 hover:from-blue-600 hover:to-indigo-600 text-blue-600 dark:text-blue-300 hover:text-white border border-blue-200/70 dark:border-blue-500/35 hover:border-transparent disabled:opacity-40 inline-flex items-center justify-center transition-all"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="flex-1 min-h-[200px] overflow-y-auto grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-3 gap-2.5 content-start pr-0.5">
                    {searchResults.map((p) => {
                      const outOfStock = !allowNegativeStock && p.quantity <= 0;
                      const lowStock = p.quantity > 0 && p.quantity <= p.lowStockThreshold;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          disabled={outOfStock}
                          onClick={() => {
                            addProductToCart(p, 'catalog');
                            focusBarcodeInput();
                          }}
                          className="group text-left p-3 rounded-xl bg-white dark:bg-[#111827] hover:bg-[#F3F6FC] dark:hover:bg-slate-800 disabled:opacity-45 disabled:cursor-not-allowed border border-slate-200/90 dark:border-slate-700/80 hover:border-[#3B82F6]/60 dark:hover:border-blue-500/60 shadow-[0_2px_8px_-4px_rgba(17,24,39,0.08)] hover:shadow-[0_10px_20px_-10px_rgba(59,130,246,0.28)] hover:-translate-y-0.5 transition-all duration-150 flex flex-col justify-between gap-2 cursor-pointer"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-[10px] font-semibold uppercase tracking-wide text-[#8B5CF6] dark:text-violet-400 truncate">
                                {p.category || 'General'}
                              </p>
                              <p className="text-xs sm:text-[13px] font-bold text-[#111827] dark:text-white leading-snug line-clamp-2 mt-0.5">
                                {p.name}
                              </p>
                            </div>
                            <span
                              aria-hidden="true"
                              className="w-7 h-7 rounded-lg bg-[#EFF6FF] dark:bg-blue-500/15 group-hover:bg-gradient-to-br group-hover:from-[#3B82F6] group-hover:to-[#8B5CF6] text-[#2563EB] dark:text-blue-400 group-hover:text-white border border-transparent dark:border-blue-500/25 flex items-center justify-center shrink-0 transition-colors"
                            >
                              <Plus className="w-4 h-4" />
                            </span>
                          </div>
                          <p className="text-[10px] font-mono text-slate-400 truncate">
                            {p.barcode || p.sku}
                          </p>
                          <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-1.5">
                            <span className="font-mono text-sm font-extrabold text-[#111827] dark:text-white tabular-nums truncate">
                              {formatPkrExact(p.sellingPricePkr)}
                            </span>
                            <span
                              className={`font-mono text-[10px] font-bold px-1.5 py-0.5 rounded-md tabular-nums shrink-0 ${
                                p.quantity <= 0
                                  ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300'
                                  : lowStock
                                    ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                    : 'bg-teal-50 dark:bg-teal-500/15 text-teal-700 dark:text-teal-300'
                              }`}
                            >
                              {p.quantity <= 0 ? 'Out' : `${p.quantity} left`}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* RIGHT SECTION: Scrollable Cart Table & Always-Visible Payment / Complete Sale Dock (no customer info required) */}
            <div className="lg:col-span-7 arctic-card rounded-xl flex flex-col min-h-0 overflow-hidden">
              {/* Deep Navy Executive Cart Header */}
              <div className="shrink-0 px-3.5 py-2.5 pos-total-navy flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-[#3B82F6] to-[#14B8A6] text-white flex items-center justify-center shrink-0">
                    <ShoppingCart className="w-4 h-4" />
                  </span>
                  <h2 className="font-display text-sm font-bold text-white whitespace-nowrap">
                    Shopping Cart
                  </h2>
                  <span className="font-mono text-[11px] font-semibold text-[#5EEAD4] tabular-nums whitespace-nowrap">
                    ({liveCart.length} item{liveCart.length === 1 ? '' : 's'} · {totalItemUnits} qty)
                  </span>
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                  <span className="font-mono text-[11px] text-slate-300 hidden sm:inline whitespace-nowrap">
                    Invoice <strong className="text-white">{nextInvoiceNumber}</strong>
                  </span>
                  {liveCart.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        cartRef.current = [];
                        setCart([]);
                        pendingRequestIdRef.current = null;
                        focusBarcodeInput();
                      }}
                      className="text-[11px] font-semibold text-rose-300 hover:text-rose-200 hover:underline underline-offset-4 whitespace-nowrap cursor-pointer"
                    >
                      Clear cart
                    </button>
                  )}
                </div>
              </div>

              {/* Scrollable Billing Cart Table (scrolls internally — never moves main billing screen) */}
              <div className="flex-1 min-h-0 overflow-y-auto overflow-x-auto bg-white dark:bg-[#111827]">
                {liveCart.length === 0 ? (
                  <div className="h-full min-h-[120px] py-6 px-6 flex flex-col items-center justify-center text-center">
                    <ShoppingCart className="w-7 h-7 text-[#CBD5E1] mb-1.5" />
                    <p className="text-sm font-medium text-[#475569] dark:text-slate-300">No items on this bill yet</p>
                    <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
                      Scan a barcode or click any product on the left to add it instantly.
                    </p>
                  </div>
                ) : (
                  <table className="w-full min-w-[540px] text-left border-collapse">
                    <thead className="sticky top-0 z-10 border-b border-[#E2E8F0] dark:border-slate-700/80 bg-[#F8FAFC] dark:bg-[#0F172A] text-[10px] font-semibold uppercase tracking-wide text-[#475569] dark:text-slate-300">
                      <tr>
                        <th className="py-2 px-3.5">Product</th>
                        <th className="py-2 px-2">Barcode</th>
                        <th className="py-2 px-2 text-center">Qty</th>
                        <th className="py-2 px-2 text-right">Unit Price</th>
                        <th className="py-2 px-2 text-right">Total</th>
                        <th className="py-2 px-2.5 text-center w-10">Del</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-800 text-xs">
                      {liveCart.map((line, idx) => (
                        <tr key={line.product.id} className="hover:bg-[#F8FAFC]/80 dark:hover:bg-slate-800/70 transition-colors">
                          <td className="py-2 px-3.5">
                            <p className="font-medium text-[#0F172A] dark:text-slate-100 leading-tight">
                              {line.product.name}
                            </p>
                            <p
                              className={`text-[10px] font-mono tabular-nums mt-0.5 ${
                                line.product.quantity <= line.product.lowStockThreshold
                                  ? 'text-amber-700 dark:text-amber-300'
                                  : 'text-[#64748B] dark:text-slate-400'
                              }`}
                            >
                              Stock: {line.product.quantity}
                            </p>
                          </td>
                          <td className="py-2 px-2 font-mono text-[11px] text-[#475569] dark:text-slate-300 whitespace-nowrap">
                            {line.product.barcode || line.product.sku}
                          </td>
                          <td className="py-2 px-2">
                            <div className="flex items-center justify-center gap-1">
                              <button
                                type="button"
                                onClick={() => updateCartQty(line.product.id, line.quantity - 1, true)}
                                aria-label={`Decrease ${line.product.name} quantity`}
                                className="w-6 h-6 rounded-md bg-[#F8FAFC] dark:bg-[#0F172A] hover:bg-[#E2E8F0] border border-[#E2E8F0] dark:border-slate-700/80 text-[#1E293B] dark:text-slate-100 flex items-center justify-center transition-colors"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <input
                                type="number"
                                min={1}
                                max={allowNegativeStock ? 100000 : Math.max(1, line.product.quantity)}
                                step="any"
                                value={line.quantity}
                                aria-label={`${line.product.name} quantity`}
                                onChange={(e) => {
                                  const val = Number(e.target.value);
                                  if (e.target.value === '') return;
                                  updateCartQty(line.product.id, val);
                                }}
                                className="arctic-input w-12 py-0.5 px-1 text-center font-mono text-xs font-semibold rounded-md tabular-nums"
                              />
                              <button
                                type="button"
                                onClick={() => updateCartQty(line.product.id, line.quantity + 1, true)}
                                aria-label={`Increase ${line.product.name} quantity`}
                                className="w-6 h-6 rounded-md bg-[#F8FAFC] dark:bg-[#0F172A] hover:bg-[#E2E8F0] border border-[#E2E8F0] dark:border-slate-700/80 text-[#1E293B] dark:text-slate-100 flex items-center justify-center transition-colors"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                          </td>
                          <td className="py-2 px-2 text-right font-mono text-[11px] text-[#475569] dark:text-slate-300 tabular-nums whitespace-nowrap">
                            {formatPkrExact(line.product.sellingPricePkr)}
                          </td>
                          <td className="py-2 px-2 text-right font-mono text-xs font-semibold text-[#0F172A] dark:text-slate-100 tabular-nums whitespace-nowrap">
                            {formatPkrExact(totals.lineTotalsPkr[idx])}
                          </td>
                          <td className="py-2 px-2.5 text-center">
                            <button
                              type="button"
                              onClick={() => updateCartQty(line.product.id, 0, true)}
                              aria-label={`Remove ${line.product.name}`}
                              className="p-1 text-[#64748B] dark:text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/20 rounded-md transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              {/* Compact Pinned Checkout & Change Calculator Dock (always visible at 1366x768, 1440x900, 1920x1080) */}
              <div className="shrink-0 border-t border-[#E2E8F0] dark:border-slate-700/80 bg-[#F8FAFC] dark:bg-[#0F172A] px-3 py-2 space-y-1.5">
                {/* Row 1: Discount, Method/Split, Customer Paid */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                  <div className="sm:col-span-3">
                    <div className="flex items-center justify-between mb-0.5">
                      <label className="text-[10px] font-semibold text-[#475569] dark:text-slate-300 uppercase tracking-wide">
                        Discount
                      </label>
                      <div className="inline-flex rounded border border-violet-200 dark:border-violet-500/35 overflow-hidden text-[9.5px] font-semibold">
                        <button
                          type="button"
                          onClick={() => setDiscountType('amount')}
                          className={`px-1.5 py-0.5 leading-none cursor-pointer ${
                            discountType === 'amount'
                              ? 'bg-[#8B5CF6] text-white'
                              : 'bg-white dark:bg-[#111827] text-[#64748B] dark:text-slate-400'
                          }`}
                        >
                          Rs.
                        </button>
                        <button
                          type="button"
                          onClick={() => setDiscountType('percent')}
                          className={`px-1.5 py-0.5 leading-none cursor-pointer ${
                            discountType === 'percent'
                              ? 'bg-[#8B5CF6] text-white'
                              : 'bg-white dark:bg-[#111827] text-[#64748B] dark:text-slate-400'
                          }`}
                        >
                          %
                        </button>
                      </div>
                    </div>
                    <input
                      type="number"
                      min={0}
                      max={discountType === 'percent' ? 100 : totals.subtotalPkr}
                      step="any"
                      value={discountInput}
                      onChange={(e) => setDiscountInput(e.target.value)}
                      className="arctic-input w-full px-2 py-1 text-xs font-mono rounded-lg bg-white dark:bg-[#111827]"
                    />
                  </div>

                  <div className="sm:col-span-4">
                    <div className="flex items-center justify-between mb-0.5">
                      <label className="text-[10px] font-semibold text-[#475569] dark:text-slate-300 uppercase tracking-wide">
                        Payment
                      </label>
                      <button
                        type="button"
                        onClick={() => setMixedPaymentEnabled((v) => !v)}
                        className={`text-[9.5px] font-semibold px-1.5 py-0.5 leading-none rounded border transition-colors cursor-pointer ${
                          mixedPaymentEnabled
                            ? 'bg-[#3B82F6] text-white border-[#3B82F6]'
                            : 'bg-white dark:bg-[#111827] text-[#2563EB] dark:text-blue-400 border-blue-200 dark:border-blue-500/35 hover:bg-blue-50 dark:hover:bg-blue-500/20'
                        }`}
                      >
                        {mixedPaymentEnabled ? 'Mixed On' : 'Split'}
                      </button>
                    </div>
                    <select
                      disabled={mixedPaymentEnabled}
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                      className="arctic-input w-full px-2 py-1 text-xs rounded-lg bg-white dark:bg-[#111827] disabled:opacity-60"
                    >
                      {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((k) => (
                        <option key={k} value={k}>
                          {PAYMENT_METHOD_LABELS[k]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-5">
                    <label className="block text-[10px] font-semibold text-[#0F172A] dark:text-slate-100 uppercase tracking-wide mb-0.5">
                      Customer Paid (PKR)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      disabled={mixedPaymentEnabled}
                      value={mixedPaymentEnabled ? String(mixedPaymentsTotal ?? 0) : receivedInput}
                      onChange={(e) => setReceivedInput(e.target.value)}
                      placeholder={`${totals.toBePaidPkr}`}
                      className="arctic-input w-full px-2.5 py-1 text-sm font-mono font-bold rounded-lg bg-white dark:bg-[#111827] border-[#BFDBFE] dark:border-blue-500/35 disabled:bg-[#F1F5F9]"
                    />
                  </div>
                </div>

                {/* Quick Cash + Optional Card/Voucher + Optional Bill Note */}
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex flex-wrap items-center gap-1">
                    {!mixedPaymentEnabled && (
                      <>
                        <button
                          type="button"
                          onClick={() => setReceivedInput('')}
                          className="px-2 py-0.5 text-[10px] font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-500/15 hover:bg-blue-100 dark:hover:bg-blue-500/25 border border-blue-200 dark:border-blue-500/35 rounded transition-colors cursor-pointer"
                        >
                          Exact
                        </button>
                        {QUICK_CASH_AMOUNTS.map((amt) => (
                          <button
                            key={amt}
                            type="button"
                            onClick={() => setReceivedInput(String(amt))}
                            className="px-2 py-0.5 text-[10px] font-mono font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-[#111827] hover:bg-blue-50 dark:hover:bg-blue-500/20 hover:text-blue-700 hover:border-blue-200 border border-[#CBD5E1] dark:border-slate-700 rounded transition-colors cursor-pointer"
                          >
                            {amt.toLocaleString('en-PK')}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => setReceivedInput('0')}
                          className="px-2 py-0.5 text-[10px] font-medium text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/15 hover:bg-amber-100 dark:hover:bg-amber-500/25 border border-amber-200 dark:border-amber-500/35 rounded transition-colors"
                        >
                          Unpaid
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowExtraAdjustments((v) => !v)}
                      className={`px-2 py-0.5 text-[10px] font-semibold rounded border transition-colors ${
                        showExtraAdjustments ||
                        Number(cardDiscountInput) > 0 ||
                        Number(voucherDiscountInput) > 0
                          ? 'bg-[#EFF6FF] dark:bg-blue-500/15 text-[#1D4ED8] dark:text-blue-400 border-[#BFDBFE] dark:border-blue-500/35'
                          : 'bg-white dark:bg-[#111827] text-[#475569] dark:text-slate-300 border-[#CBD5E1] dark:border-slate-700 hover:bg-[#F1F5F9] dark:hover:bg-slate-700/80'
                      }`}
                    >
                      {showExtraAdjustments ? 'Hide Extra' : '+ Card/Voucher'}
                    </button>
                  </div>
                  <input
                    type="text"
                    maxLength={200}
                    value={saleNotes}
                    onChange={(e) => setSaleNotes(e.target.value)}
                    placeholder="Optional note..."
                    className="arctic-input px-2 py-0.5 text-[11px] rounded bg-white dark:bg-[#111827] w-36 sm:w-44"
                  />
                </div>

                {mixedPaymentEnabled && (
                  <div className="rounded-lg bg-white dark:bg-[#111827] border border-[#BFDBFE] dark:border-blue-500/35 p-1.5 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-[#1D4ED8] dark:text-blue-400">
                        Mixed Payment Splits
                      </span>
                      {splitRows.length < 4 && (
                        <button
                          type="button"
                          onClick={() =>
                            setSplitRows((prev) => [...prev, { method: 'card', amount: '' }])
                          }
                          className="text-[10px] font-semibold text-[#2563EB] dark:text-blue-400 hover:underline"
                        >
                          + Add Method
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {splitRows.map((row, idx) => (
                        <div key={idx} className="flex items-center gap-1">
                          <select
                            value={row.method}
                            onChange={(e) =>
                              setSplitRows((prev) =>
                                prev.map((r, i) =>
                                  i === idx ? { ...r, method: e.target.value as PaymentMethod } : r
                                )
                              )
                            }
                            className="arctic-input px-1.5 py-0.5 text-[10.5px] rounded bg-white dark:bg-[#111827] w-[96px] shrink-0"
                          >
                            {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((k) => (
                              <option key={k} value={k}>
                                {PAYMENT_METHOD_LABELS[k]}
                              </option>
                            ))}
                          </select>
                          <input
                            type="number"
                            min={0}
                            step="any"
                            value={row.amount}
                            onChange={(e) =>
                              setSplitRows((prev) =>
                                prev.map((r, i) => (i === idx ? { ...r, amount: e.target.value } : r))
                              )
                            }
                            placeholder="PKR"
                            className="arctic-input w-full px-1.5 py-0.5 text-[10.5px] font-mono rounded bg-white dark:bg-[#111827]"
                          />
                          {splitRows.length > 2 && (
                            <button
                              type="button"
                              onClick={() =>
                                setSplitRows((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="p-0.5 text-[#94A3B8] hover:text-rose-600"
                              aria-label="Remove payment split"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {showExtraAdjustments && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 rounded-lg bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-slate-700/80 p-1.5">
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={cardDiscountInput}
                      onChange={(e) => setCardDiscountInput(e.target.value)}
                      placeholder="Card Disc."
                      aria-label="Card discount PKR"
                      className="arctic-input px-2 py-0.5 text-[10.5px] font-mono rounded bg-white dark:bg-[#111827]"
                    />
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={voucherDiscountInput}
                      onChange={(e) => setVoucherDiscountInput(e.target.value)}
                      placeholder="Voucher Disc."
                      aria-label="Voucher discount PKR"
                      className="arctic-input px-2 py-0.5 text-[10.5px] font-mono rounded bg-white dark:bg-[#111827]"
                    />
                    <input
                      type="text"
                      maxLength={LIMITS.voucherCodeMax}
                      value={voucherCode}
                      onChange={(e) => setVoucherCode(e.target.value)}
                      placeholder="Voucher Code"
                      aria-label="Voucher code"
                      className="arctic-input px-2 py-0.5 text-[10.5px] font-mono rounded bg-white dark:bg-[#111827]"
                    />
                    <input
                      type="text"
                      maxLength={LIMITS.rebateDetailsMax}
                      value={rebateDetailsNote}
                      onChange={(e) => setRebateDetailsNote(e.target.value)}
                      placeholder="Rebate note"
                      aria-label="Rebate details"
                      className="arctic-input px-2 py-0.5 text-[10.5px] rounded bg-white dark:bg-[#111827]"
                    />
                  </div>
                )}

                {/* High-Contrast Dark Navy Grand Total Bar (always visible) */}
                <div className="pos-total-navy rounded-xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[11px]">
                  <div className="flex flex-wrap items-center gap-x-3.5 gap-y-0.5 text-slate-300">
                    <span>
                      Subtotal:{' '}
                      <strong className="font-mono text-white tabular-nums">
                        {formatPkrExact(totals.subtotalPkr)}
                      </strong>
                    </span>
                    {totals.discountPkr > 0 && (
                      <span>
                        Disc:{' '}
                        <strong className="font-mono text-amber-300 tabular-nums">
                          -{formatPkrExact(totals.discountPkr)}
                        </strong>
                      </span>
                    )}
                    {taxRatePercent > 0 && (
                      <span>
                        GST ({taxRatePercent}%):{' '}
                        <strong className="font-mono text-white tabular-nums">
                          {formatPkrExact(totals.taxPkr)}
                        </strong>
                      </span>
                    )}
                    {salesTaxRatePercent > 0 && (
                      <span>
                        ST ({salesTaxRatePercent}%):{' '}
                        <strong className="font-mono text-white tabular-nums">
                          {formatPkrExact(totals.salesTaxPkr)}
                        </strong>
                      </span>
                    )}
                    {configuredServiceChargePkr > 0 && (
                      <span>
                        {posServiceChargeLabel}:{' '}
                        <strong className="font-mono text-white tabular-nums">
                          {formatPkrExact(totals.posServiceChargePkr)}
                        </strong>
                      </span>
                    )}
                  </div>
                  <div className="flex items-baseline gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
                      Grand Total
                    </span>
                    <span className="font-mono text-xl font-extrabold text-[#5EEAD4] tabular-nums leading-none">
                      {formatPkrExact(totals.toBePaidPkr)}
                    </span>
                  </div>
                </div>

                {/* Change / Remaining + Prominent Complete Sale CTA (always visible!) */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-stretch">
                  {totals.balanceDuePkr > 0 ? (
                    <div className="sm:col-span-5 rounded-xl bg-gradient-to-r from-amber-50 to-orange-50 dark:from-amber-950/55 dark:to-orange-950/45 border border-amber-300/80 dark:border-amber-500/40 px-3 py-1.5 flex items-center justify-between text-amber-900 dark:text-amber-200">
                      <span className="text-[10px] font-bold uppercase tracking-wide">
                        Remaining
                      </span>
                      <span className="font-mono text-base font-extrabold tabular-nums">
                        {formatPkrExact(totals.balanceDuePkr)}
                      </span>
                    </div>
                  ) : (
                    <div className="sm:col-span-5 rounded-xl bg-gradient-to-r from-emerald-50 to-teal-50 dark:from-emerald-950/55 dark:to-teal-950/45 border border-emerald-300/80 dark:border-emerald-500/40 px-3 py-1.5 flex items-center justify-between text-emerald-900 dark:text-emerald-200">
                      <span className="text-[10px] font-bold uppercase tracking-wide">
                        Change to Return
                      </span>
                      <span className="font-mono text-base font-extrabold tabular-nums">
                        {formatPkrExact(totals.changeDuePkr)}
                      </span>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={handleOpenConfirm}
                    disabled={checkingOut || liveCart.length === 0}
                    className="sm:col-span-7 btn-pos-complete py-2 px-4 text-sm font-bold tracking-wide uppercase disabled:opacity-45 disabled:cursor-not-allowed rounded-xl flex items-center justify-center gap-2"
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span className="truncate">
                      {checkingOut
                        ? 'Saving Sale...'
                        : `Complete Sale · ${formatPkrExact(totals.toBePaidPkr)}`}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Accessible Floating Calculator Popup (toggled via F8 or Header button) */}
          {showCalculator && (
            <div
              className="fixed inset-0 z-40 bg-slate-900/30 flex items-center justify-center p-4 md:inset-auto md:bottom-5 md:left-5 md:bg-transparent md:p-0 md:block"
              onClick={() => setShowCalculator(false)}
            >
              <div
                className="w-full max-w-[300px] shadow-2xl rounded-2xl overflow-hidden bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-slate-700/80"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between px-3 py-1.5 bg-[#F8FAFC] dark:bg-[#0F172A] border-b border-[#E2E8F0] dark:border-slate-700/80">
                  <span className="text-[11px] font-semibold text-[#334155] dark:text-slate-200">
                    Quick Calculator (F8 / Esc)
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setShowCalculator(false);
                      focusBarcodeInput();
                    }}
                    aria-label="Close calculator"
                    className="p-1 text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white rounded-md hover:bg-[#E2E8F0]/70 transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <PosCalculator />
              </div>
            </div>
          )}
        </div>
      ) : (
        /* BILL HISTORY TAB */
        <div className={`${receipt ? 'no-print ' : ''}arctic-card rounded-2xl overflow-hidden`}>
          <div className="p-5 border-b border-[#E2E8F0] dark:border-slate-700/80 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-[#0F172A] dark:text-slate-100">
                Previous Bills &amp; Receipts
              </h2>
              <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
                Search by invoice number, customer, phone, or item. Reprinting never creates duplicate records.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-[#64748B] dark:text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="Invoice #, customer, phone..."
                  className="arctic-input w-full pl-9 pr-3 py-2 text-xs rounded-xl"
                />
              </div>
              <select
                value={historyStatusFilter}
                onChange={(e) => setHistoryStatusFilter(e.target.value as 'all' | PosPaymentStatus)}
                className="arctic-input px-3 py-2 text-xs rounded-xl"
              >
                <option value="all">All statuses</option>
                <option value="paid">Paid</option>
                <option value="partial">Partial</option>
                <option value="unpaid">Unpaid</option>
              </select>
            </div>
          </div>

          {filteredHistory.length === 0 ? (
            <div className="py-14 px-6 text-center text-sm text-[#64748B] dark:text-slate-400">
              {posSales.length === 0
                ? 'No bills recorded yet. Complete a sale on the Billing Counter to see it here.'
                : 'No bills match your search or status filter.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E2E8F0] dark:border-slate-700/80 bg-[#F8FAFC] dark:bg-[#0F172A] text-[11px] font-semibold uppercase tracking-wide text-[#475569] dark:text-slate-300">
                    <th className="py-3 px-5">Invoice #</th>
                    <th className="py-3 px-4">Date &amp; Time</th>
                    <th className="py-3 px-4">Staff</th>
                    <th className="py-3 px-4">Method</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Total</th>
                    <th className="py-3 px-4 text-right">Balance</th>
                    <th className="py-3 px-5 text-right">Receipt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-800 text-sm">
                  {filteredHistory.map((sale) => {
                    const status = deriveSaleStatus(sale);
                    const bal =
                      sale.balanceDuePkr ?? Math.max(0, sale.totalPkr - sale.amountTenderedPkr);
                    return (
                      <tr key={sale.id} className="hover:bg-[#F8FAFC] dark:hover:bg-slate-800 transition-colors">
                        <td className="py-3 px-5 font-mono text-xs font-semibold text-[#0F172A] dark:text-slate-100 whitespace-nowrap">
                          {sale.receiptNumber}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-[#64748B] dark:text-slate-400 whitespace-nowrap">
                          {formatSaleDateTime(sale)}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-1.5">
                            <p className="text-xs font-medium text-[#0F172A] dark:text-slate-100">
                              {sale.staffName || 'Owner'}
                            </p>
                            {sale.employeeCode && (
                              <span className="font-mono text-[9.5px] font-semibold text-[#2563EB] dark:text-blue-400 bg-[#EFF6FF] dark:bg-blue-500/15 border border-[#BFDBFE] dark:border-blue-500/35 px-1 rounded">
                                {sale.employeeCode}
                              </span>
                            )}
                          </div>
                          <p className="text-[10.5px] font-mono text-[#64748B] dark:text-slate-400">
                            @{sale.staffUsername || 'owner'}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-xs text-[#475569] dark:text-slate-300 whitespace-nowrap">
                          {PAYMENT_METHOD_LABELS[sale.paymentMethod]}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="flex flex-col items-start gap-1">
                            <span
                              className={`inline-flex px-2 py-0.5 text-[11px] font-semibold rounded-md border ${STATUS_BADGE[status]}`}
                            >
                              {STATUS_LABEL[status]}
                            </span>
                            {(sale.refundStatus === 'partial' || sale.refundStatus === 'full') && (
                              <span className="inline-flex px-1.5 py-0.5 text-[10px] font-semibold rounded bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/35">
                                {sale.refundStatus === 'full' ? 'Fully refunded' : 'Partial refund'}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs font-semibold text-[#0F172A] dark:text-slate-100 tabular-nums whitespace-nowrap">
                          {formatPkrExact(sale.totalPkr)}
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-mono text-xs font-medium tabular-nums whitespace-nowrap ${
                            bal > 0 ? 'text-amber-700 dark:text-amber-300' : 'text-[#64748B] dark:text-slate-400'
                          }`}
                        >
                          {bal > 0 ? formatPkrExact(bal) : '—'}
                        </td>
                        <td className="py-3 px-5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {onOpenRefund && sale.refundStatus !== 'full' && (
                              <button
                                type="button"
                                onClick={() => onOpenRefund(sale.receiptNumber)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/15 hover:bg-rose-100 dark:hover:bg-rose-500/25 border border-rose-200 dark:border-rose-500/35 rounded-lg transition-colors"
                              >
                                <RotateCcw className="w-3 h-3" />
                                Refund
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openHistoryReceipt(sale)}
                              className="arctic-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              View / Reprint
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

      {/* Confirmation Modal BEFORE Saving Transaction */}
      {confirmOpen && (
        <div
          className="no-print fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => !checkingOut && setConfirmOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md arctic-card rounded-2xl overflow-hidden shadow-2xl"
          >
            <div className="px-5 py-4 border-b border-[#E2E8F0] dark:border-slate-700/80 bg-[#F8FAFC] dark:bg-[#0F172A] flex items-center justify-between">
              <div>
                <h2 className="font-display text-base font-bold text-[#0F172A] dark:text-slate-100">
                  Confirm Sale
                </h2>
                <p className="text-xs font-mono text-[#64748B] dark:text-slate-400 mt-0.5">
                  {nextInvoiceNumber} · {todayIsoDate()} {clockText}
                </p>
              </div>
              <button
                type="button"
                disabled={checkingOut}
                onClick={() => setConfirmOpen(false)}
                aria-label="Close confirmation modal"
                className="p-2 text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white rounded-lg hover:bg-[#E2E8F0]/60"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-sm">
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#64748B] dark:text-slate-400">Cashier / Employee</span>
                  <span className="font-medium text-[#0F172A] dark:text-slate-100">
                    {activeActor
                      ? `${activeActor.name}${activeActor.employeeCode ? ` (${activeActor.employeeCode})` : ''}`
                      : 'Owner'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#64748B] dark:text-slate-400">Items</span>
                  <span className="font-mono text-[#0F172A] dark:text-slate-100 tabular-nums">
                    {liveCart.length} line(s) · {totalItemUnits} unit(s)
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#64748B] dark:text-slate-400">Payment Method</span>
                  <span className="font-medium text-[#0F172A] dark:text-slate-100">
                    {mixedPaymentEnabled && parsedSplits.length > 0
                      ? `Mixed (${parsedSplits.map((s) => `${PAYMENT_METHOD_LABELS[s.method]} ${formatPkrExact(s.amountPkr)}`).join(', ')})`
                      : PAYMENT_METHOD_LABELS[paymentMethod]}
                  </span>
                </div>
              </div>

              <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-slate-700/80 p-3.5 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#64748B] dark:text-slate-400">Subtotal</span>
                  <span className="font-mono tabular-nums">{formatPkrExact(totals.subtotalPkr)}</span>
                </div>
                {totals.discountPkr > 0 && (
                  <div className="flex justify-between text-amber-700 dark:text-amber-300">
                    <span>Total Rebate / Discounts</span>
                    <span className="font-mono tabular-nums">-{formatPkrExact(totals.discountPkr)}</span>
                  </div>
                )}
                {taxRatePercent > 0 && (
                  <div className="flex justify-between">
                    <span className="text-[#64748B] dark:text-slate-400">GST ({taxRatePercent}%)</span>
                    <span className="font-mono tabular-nums">{formatPkrExact(totals.taxPkr)}</span>
                  </div>
                )}
                {salesTaxRatePercent > 0 && (
                  <div className="flex justify-between">
                    <span className="text-[#64748B] dark:text-slate-400">Sales Tax ({salesTaxRatePercent}%)</span>
                    <span className="font-mono tabular-nums">{formatPkrExact(totals.salesTaxPkr)}</span>
                  </div>
                )}
                {configuredServiceChargePkr > 0 && (
                  <div className="flex justify-between">
                    <span className="text-[#64748B] dark:text-slate-400">{posServiceChargeLabel}</span>
                    <span className="font-mono tabular-nums">{formatPkrExact(totals.posServiceChargePkr)}</span>
                  </div>
                )}
                <div className="flex justify-between pt-2 border-t border-[#E2E8F0] dark:border-slate-700/80 text-sm font-bold text-[#0F172A] dark:text-slate-100">
                  <span>Grand Total / To Be Paid</span>
                  <span className="font-mono text-[#2563EB] dark:text-blue-400 tabular-nums">
                    {formatPkrExact(totals.toBePaidPkr)}
                  </span>
                </div>
                <div className="flex justify-between pt-1">
                  <span className="text-[#64748B] dark:text-slate-400">Customer Paid</span>
                  <span className="font-mono font-semibold tabular-nums">
                    {formatPkrExact(totals.amountReceivedPkr)}
                  </span>
                </div>
                {totals.balanceDuePkr > 0 ? (
                  <div className="flex justify-between text-amber-800 dark:text-amber-300 font-semibold">
                    <span>Remaining Balance ({STATUS_LABEL[totals.paymentStatus]})</span>
                    <span className="font-mono tabular-nums">
                      {formatPkrExact(totals.balanceDuePkr)}
                    </span>
                  </div>
                ) : (
                  <div className="flex justify-between text-emerald-700 dark:text-emerald-300 font-semibold">
                    <span>Change to Return</span>
                    <span className="font-mono tabular-nums">
                      {formatPkrExact(totals.changeDuePkr)}
                    </span>
                  </div>
                )}
              </div>

              <p className="text-[11px] text-[#64748B] dark:text-slate-400">
                Stock quantities will decrease only after this bill is saved securely.
              </p>

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={checkingOut}
                  onClick={() => setConfirmOpen(false)}
                  className="arctic-btn-secondary px-4 py-2.5 text-xs font-semibold rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={checkingOut}
                  onClick={handleConfirmCheckout}
                  className="arctic-btn-primary px-5 py-2.5 text-xs font-bold rounded-xl disabled:opacity-60"
                >
                  {checkingOut ? 'Saving...' : 'Confirm & Complete Sale'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Shared Standard Printable Receipt Modal (58mm / 80mm / A4 + Download PDF) */}
      {receipt && (
        <ReceiptModal
          mode="sale"
          sale={receipt}
          profile={profile}
          isReprint={isReprint}
          onClose={() => setReceipt(null)}
        />
      )}
    </div>
  );
}
