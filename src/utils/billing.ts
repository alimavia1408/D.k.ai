import type { PosSaleRecord, ProductRecord } from '../types';

export type DiscountType = 'amount' | 'percent';
export type PosPaymentStatus = 'paid' | 'partial' | 'unpaid';

/** Convert a PKR number safely to integer paisa (1 PKR = 100 paisa). */
export function toPaisa(amount: number): number {
  if (!Number.isFinite(amount)) return 0;
  return Math.round((amount + Math.sign(amount) * Number.EPSILON) * 100);
}

/** Convert integer paisa back to PKR with exact 2-decimal precision. */
export function fromPaisa(paisa: number): number {
  if (!Number.isFinite(paisa)) return 0;
  return Math.round(paisa) / 100;
}

/** Round any PKR value to 2 decimal places without binary float drift. */
export function roundPkr(amount: number): number {
  return fromPaisa(toPaisa(amount));
}

/** Format PKR preserving paisa decimals whenever non-zero (e.g. Rs. 125.50 or Rs. 1,250). */
export function formatPkrExact(amount: number): string {
  const safe = roundPkr(amount);
  const hasDecimals = Math.abs(toPaisa(safe) % 100) > 0;
  return `Rs. ${safe.toLocaleString('en-PK', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: hasDecimals ? 2 : 0,
  })}`;
}

export interface BillLineInput {
  quantity: number;
  unitPricePkr: number;
}

export interface BillTotalsResult {
  lineTotalsPkr: number[];
  totalLineItems: number;
  totalQuantity: number;
  subtotalPkr: number;
  manualDiscountPkr: number;
  loyaltyDiscountPkr: number;
  cardDiscountPkr: number;
  voucherDiscountPkr: number;
  discountPkr: number;
  taxableBasePkr: number;
  taxPkr: number;
  salesTaxPkr: number;
  totalTaxPkr: number;
  posServiceChargePkr: number;
  totalPkr: number;
  toBePaidPkr: number;
  amountReceivedPkr: number;
  changeDuePkr: number;
  balanceDuePkr: number;
  paymentStatus: PosPaymentStatus;
}

/**
 * Computes supermarket billing totals using integer-paisa arithmetic so
 * quantities, decimal prices, rebate/card/voucher/loyalty discounts,
 * GST & Sales Tax, configurable POS service charges, mixed payments,
 * change, and remaining balances never suffer floating-point rounding drift.
 */
export function computeBillTotals(params: {
  lines: BillLineInput[];
  discountType: DiscountType;
  discountValue: number;
  loyaltyDiscountPkr: number;
  cardDiscountPkr?: number;
  voucherDiscountPkr?: number;
  taxRatePercent: number;
  salesTaxRatePercent?: number;
  posServiceChargePkr?: number;
  amountReceivedRaw: string;
  mixedPaymentsTotalPkr?: number;
}): BillTotalsResult {
  const linePaisa = params.lines.map((line) => {
    const qty = Number.isFinite(line.quantity) && line.quantity > 0 ? line.quantity : 0;
    const unitPaisa = toPaisa(Math.max(0, Number.isFinite(line.unitPricePkr) ? line.unitPricePkr : 0));
    return Math.round(unitPaisa * qty);
  });

  const totalLineItems = params.lines.length;
  const totalQuantity =
    Math.round(
      params.lines.reduce(
        (sum, line) => sum + (Number.isFinite(line.quantity) && line.quantity > 0 ? line.quantity : 0),
        0
      ) * 1000
    ) / 1000;

  const subtotalPaisa = linePaisa.reduce((sum, p) => sum + p, 0);

  const safeDiscountInput = Math.max(0, Number.isFinite(params.discountValue) ? params.discountValue : 0);
  const rawManualDiscountPaisa =
    params.discountType === 'percent'
      ? Math.round((subtotalPaisa * Math.min(100, safeDiscountInput)) / 100)
      : toPaisa(safeDiscountInput);
  const manualDiscountPaisa = Math.min(subtotalPaisa, Math.max(0, rawManualDiscountPaisa));

  let remainingPaisa = Math.max(0, subtotalPaisa - manualDiscountPaisa);
  const loyaltyDiscountPaisa = Math.min(
    remainingPaisa,
    Math.max(0, toPaisa(params.loyaltyDiscountPkr))
  );
  remainingPaisa = Math.max(0, remainingPaisa - loyaltyDiscountPaisa);

  const cardDiscountPaisa = Math.min(
    remainingPaisa,
    Math.max(0, toPaisa(params.cardDiscountPkr ?? 0))
  );
  remainingPaisa = Math.max(0, remainingPaisa - cardDiscountPaisa);

  const voucherDiscountPaisa = Math.min(
    remainingPaisa,
    Math.max(0, toPaisa(params.voucherDiscountPkr ?? 0))
  );
  remainingPaisa = Math.max(0, remainingPaisa - voucherDiscountPaisa);

  const discountPaisa = Math.min(
    subtotalPaisa,
    manualDiscountPaisa + loyaltyDiscountPaisa + cardDiscountPaisa + voucherDiscountPaisa
  );

  const taxableBasePaisa = Math.max(0, subtotalPaisa - discountPaisa);
  const safeTaxRate = Math.max(
    0,
    Math.min(50, Number.isFinite(params.taxRatePercent) ? params.taxRatePercent : 0)
  );
  const safeSalesTaxRate = Math.max(
    0,
    Math.min(
      50,
      Number.isFinite(params.salesTaxRatePercent ?? 0) ? (params.salesTaxRatePercent ?? 0) : 0
    )
  );
  const taxPaisa = Math.round((taxableBasePaisa * safeTaxRate) / 100);
  const salesTaxPaisa = Math.round((taxableBasePaisa * safeSalesTaxRate) / 100);
  const totalTaxPaisa = taxPaisa + salesTaxPaisa;

  const serviceChargePaisa = Math.max(
    0,
    toPaisa(Number.isFinite(params.posServiceChargePkr ?? 0) ? (params.posServiceChargePkr ?? 0) : 0)
  );

  const totalPaisa = Math.max(0, taxableBasePaisa + totalTaxPaisa + serviceChargePaisa);
  const toBePaidPaisa = totalPaisa;

  const trimmedReceived = params.amountReceivedRaw.trim();
  const parsedReceived = Number(trimmedReceived);
  const receivedPaisa =
    params.mixedPaymentsTotalPkr !== undefined
      ? Math.max(0, toPaisa(params.mixedPaymentsTotalPkr))
      : trimmedReceived === ''
        ? toBePaidPaisa
        : Number.isFinite(parsedReceived)
          ? Math.max(0, toPaisa(parsedReceived))
          : 0;

  const changeDuePaisa = Math.max(0, receivedPaisa - toBePaidPaisa);
  const balanceDuePaisa = Math.max(0, toBePaidPaisa - receivedPaisa);

  let paymentStatus: PosPaymentStatus = 'paid';
  if (toBePaidPaisa > 0 && balanceDuePaisa >= toBePaidPaisa) {
    paymentStatus = 'unpaid';
  } else if (balanceDuePaisa > 0) {
    paymentStatus = 'partial';
  }

  return {
    lineTotalsPkr: linePaisa.map(fromPaisa),
    totalLineItems,
    totalQuantity,
    subtotalPkr: fromPaisa(subtotalPaisa),
    manualDiscountPkr: fromPaisa(manualDiscountPaisa),
    loyaltyDiscountPkr: fromPaisa(loyaltyDiscountPaisa),
    cardDiscountPkr: fromPaisa(cardDiscountPaisa),
    voucherDiscountPkr: fromPaisa(voucherDiscountPaisa),
    discountPkr: fromPaisa(discountPaisa),
    taxableBasePkr: fromPaisa(taxableBasePaisa),
    taxPkr: fromPaisa(taxPaisa),
    salesTaxPkr: fromPaisa(salesTaxPaisa),
    totalTaxPkr: fromPaisa(totalTaxPaisa),
    posServiceChargePkr: fromPaisa(serviceChargePaisa),
    totalPkr: fromPaisa(totalPaisa),
    toBePaidPkr: fromPaisa(toBePaidPaisa),
    amountReceivedPkr: fromPaisa(receivedPaisa),
    changeDuePkr: fromPaisa(changeDuePaisa),
    balanceDuePkr: fromPaisa(balanceDuePaisa),
    paymentStatus,
  };
}

export interface SaleReceiptBreakdown {
  totalLineItems: number;
  totalQuantity: number;
  subtotalPkr: number;
  rebateDiscountPkr: number;
  loyaltyDiscountPkr: number;
  cardDiscountPkr: number;
  voucherDiscountPkr: number;
  totalDiscountPkr: number;
  gstRatePercent: number;
  gstPkr: number;
  salesTaxRatePercent: number;
  salesTaxPkr: number;
  posServiceChargeLabel: string;
  posServiceChargePkr: number;
  grandTotalPkr: number;
  toBePaidPkr: number;
  amountReceivedPkr: number;
  changeDuePkr: number;
  balanceDuePkr: number;
  rebateLines: { label: string; amountPkr: number }[];
  hasRebateDetails: boolean;
}

/**
 * Single source of truth for receipt rendering (screen preview, thermal/A4 print,
 * plain-text copy, and vector PDF download). Preserves full backwards compatibility
 * with older saved invoices that only stored discountPkr/taxPkr.
 */
export function getSaleReceiptBreakdown(sale: PosSaleRecord): SaleReceiptBreakdown {
  const totalLineItems = sale.totalLineItems ?? sale.items.length;
  const totalQuantity =
    sale.totalQuantity ??
    Math.round(sale.items.reduce((sum, it) => sum + (Number.isFinite(it.quantity) ? it.quantity : 0), 0) * 1000) /
      1000;

  const loyaltyDiscountPaisa = Math.max(0, toPaisa(sale.loyaltyDiscountPkr ?? 0));
  const cardDiscountPaisa = Math.max(0, toPaisa(sale.cardDiscountPkr ?? 0));
  const voucherDiscountPaisa = Math.max(0, toPaisa(sale.voucherDiscountPkr ?? 0));
  const totalDiscountPaisa = Math.max(0, toPaisa(sale.discountPkr ?? 0));
  const rebateDiscountPaisa =
    sale.rebateDiscountPkr !== undefined
      ? Math.max(0, toPaisa(sale.rebateDiscountPkr))
      : Math.max(0, totalDiscountPaisa - loyaltyDiscountPaisa - cardDiscountPaisa - voucherDiscountPaisa);

  const rebateLines: { label: string; amountPkr: number }[] = [];
  if (rebateDiscountPaisa > 0) {
    rebateLines.push({ label: 'Rebate / Discount', amountPkr: fromPaisa(rebateDiscountPaisa) });
  }
  if (loyaltyDiscountPaisa > 0) {
    rebateLines.push({
      label: sale.loyaltyPointsRedeemed
        ? `Loyalty Points (${sale.loyaltyPointsRedeemed} pts)`
        : 'Loyalty Discount',
      amountPkr: fromPaisa(loyaltyDiscountPaisa),
    });
  }
  if (cardDiscountPaisa > 0) {
    rebateLines.push({ label: 'Credit Card Discount', amountPkr: fromPaisa(cardDiscountPaisa) });
  }
  if (voucherDiscountPaisa > 0) {
    rebateLines.push({
      label: sale.voucherCode ? `Voucher (${sale.voucherCode})` : 'Voucher Discount',
      amountPkr: fromPaisa(voucherDiscountPaisa),
    });
  }

  const gstRatePercent = Math.max(0, sale.taxRatePercent ?? 0);
  const gstPkr = Math.max(0, roundPkr(sale.taxPkr ?? 0));
  const salesTaxRatePercent = Math.max(0, sale.salesTaxRatePercent ?? 0);
  const salesTaxPkr = Math.max(0, roundPkr(sale.salesTaxPkr ?? 0));
  const posServiceChargeLabel = (sale.posServiceChargeLabel || 'POS Service Charge').trim();
  const posServiceChargePkr = Math.max(0, roundPkr(sale.posServiceChargePkr ?? 0));

  const grandTotalPkr = roundPkr(sale.totalPkr ?? 0);
  const toBePaidPkr = roundPkr(sale.toBePaidPkr ?? grandTotalPkr);
  const amountReceivedPkr = roundPkr(sale.amountTenderedPkr ?? 0);
  const balanceDuePkr =
    sale.balanceDuePkr !== undefined
      ? Math.max(0, roundPkr(sale.balanceDuePkr))
      : Math.max(0, roundPkr(toBePaidPkr - amountReceivedPkr));
  const changeDuePkr = Math.max(0, roundPkr(sale.changeDuePkr ?? 0));

  return {
    totalLineItems,
    totalQuantity,
    subtotalPkr: roundPkr(sale.subtotalPkr ?? 0),
    rebateDiscountPkr: fromPaisa(rebateDiscountPaisa),
    loyaltyDiscountPkr: fromPaisa(loyaltyDiscountPaisa),
    cardDiscountPkr: fromPaisa(cardDiscountPaisa),
    voucherDiscountPkr: fromPaisa(voucherDiscountPaisa),
    totalDiscountPkr: fromPaisa(totalDiscountPaisa),
    gstRatePercent,
    gstPkr,
    salesTaxRatePercent,
    salesTaxPkr,
    posServiceChargeLabel,
    posServiceChargePkr,
    grandTotalPkr,
    toBePaidPkr,
    amountReceivedPkr,
    changeDuePkr,
    balanceDuePkr,
    rebateLines,
    hasRebateDetails: rebateLines.length > 0 || Boolean(sale.rebateDetails?.trim()),
  };
}

/** Matches scanned barcode, QR code, SKU, or product ID against live catalog records. */
export function findProductByScannedCode(
  products: ProductRecord[],
  rawCode: string
): ProductRecord | undefined {
  const normalized = rawCode.trim().toLowerCase();
  if (!normalized) return undefined;
  return products.find(
    (p) =>
      p.barcode.trim().toLowerCase() === normalized ||
      p.qrCode.trim().toLowerCase() === normalized ||
      p.sku.trim().toLowerCase() === normalized ||
      p.id.trim().toLowerCase() === normalized
  );
}

/** Generates a guaranteed-unique sequential invoice/receipt number for the current year. */
export function generateNextReceiptNumber(
  existingSales: Pick<PosSaleRecord, 'receiptNumber'>[],
  prefix: string
): string {
  const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`^${escaped}-(\\d+)$`);
  const existingSet = new Set(existingSales.map((s) => s.receiptNumber));
  let seq =
    existingSales.reduce((max, sale) => {
      const m = re.exec(sale.receiptNumber);
      return m ? Math.max(max, Number(m[1]) || 0) : max;
    }, 0) + 1;
  let candidate = `${prefix}-${String(seq).padStart(4, '0')}`;
  while (existingSet.has(candidate)) {
    seq += 1;
    candidate = `${prefix}-${String(seq).padStart(4, '0')}`;
  }
  return candidate;
}

/** Returns local HH:MM:SS timestamp for printed receipts. */
export function nowTimeText(date = new Date()): string {
  return [
    String(date.getHours()).padStart(2, '0'),
    String(date.getMinutes()).padStart(2, '0'),
    String(date.getSeconds()).padStart(2, '0'),
  ].join(':');
}

/** Formats a saved POS sale's date and time cleanly without throwing on missing timestamps. */
export function formatSaleDateTime(sale: Pick<PosSaleRecord, 'date' | 'timeText' | 'createdAt'>): string {
  if (sale.timeText) return `${sale.date} ${sale.timeText}`;
  const ts = sale.createdAt;
  if (ts && typeof ts.toDate === 'function') {
    try {
      const d = ts.toDate();
      return `${sale.date} ${nowTimeText(d)}`;
    } catch {
      return sale.date;
    }
  }
  return sale.date;
}

// --- Safe Built-in Calculator State Machine (no eval) ---

export type CalcOperator = '+' | '-' | '*' | '/';
export type CalcKey =
  | '0'
  | '1'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | '.'
  | CalcOperator
  | '%'
  | 'C'
  | 'BACK'
  | '=';

export interface CalculatorState {
  display: string;
  accumulator: number | null;
  operator: CalcOperator | null;
  waitingForOperand: boolean;
  expression: string;
  error: boolean;
}

export const INITIAL_CALC_STATE: CalculatorState = {
  display: '0',
  accumulator: null,
  operator: null,
  waitingForOperand: false,
  expression: '',
  error: false,
};

function formatCalcNumber(num: number): string {
  if (!Number.isFinite(num)) return 'Error';
  if (Math.abs(num) < 1e-12) return '0';
  const fixed = num.toFixed(10).replace(/\.?0+$/, '');
  if (fixed.length > 14) {
    return Number(num.toPrecision(10)).toString();
  }
  return fixed;
}

function applyCalcOperator(left: number, right: number, op: CalcOperator): number | null {
  switch (op) {
    case '+':
      return left + right;
    case '-':
      return left - right;
    case '*':
      return left * right;
    case '/':
      return right === 0 ? null : left / right;
  }
}

function opSymbol(op: CalcOperator): string {
  switch (op) {
    case '+':
      return '+';
    case '-':
      return '−';
    case '*':
      return '×';
    case '/':
      return '÷';
  }
}

export function pressCalcKey(state: CalculatorState, key: CalcKey): CalculatorState {
  if (key === 'C') return { ...INITIAL_CALC_STATE };

  if (state.error) {
    if (key >= '0' && key <= '9') {
      return { ...INITIAL_CALC_STATE, display: key };
    }
    if (key === '.') {
      return { ...INITIAL_CALC_STATE, display: '0.' };
    }
    return state;
  }

  if (key === 'BACK') {
    if (state.waitingForOperand) return state;
    if (state.display.length <= 1 || (state.display.length === 2 && state.display.startsWith('-'))) {
      return { ...state, display: '0' };
    }
    return { ...state, display: state.display.slice(0, -1) };
  }

  if (key >= '0' && key <= '9') {
    if (state.waitingForOperand) {
      return { ...state, display: key, waitingForOperand: false };
    }
    if (state.display === '0') {
      return { ...state, display: key };
    }
    if (state.display.length >= 14) return state;
    return { ...state, display: state.display + key };
  }

  if (key === '.') {
    if (state.waitingForOperand) {
      return { ...state, display: '0.', waitingForOperand: false };
    }
    if (state.display.includes('.')) return state;
    return { ...state, display: `${state.display}.` };
  }

  if (key === '%') {
    const current = Number(state.display);
    if (!Number.isFinite(current)) return state;
    const pctValue =
      state.accumulator !== null && (state.operator === '+' || state.operator === '-')
        ? (state.accumulator * current) / 100
        : current / 100;
    const formatted = formatCalcNumber(pctValue);
    return {
      ...state,
      display: formatted,
      waitingForOperand: false,
      error: formatted === 'Error',
    };
  }

  if (key === '+' || key === '-' || key === '*' || key === '/') {
    const inputVal = Number(state.display);
    if (!Number.isFinite(inputVal)) return state;

    if (state.accumulator === null) {
      return {
        ...state,
        accumulator: inputVal,
        operator: key,
        waitingForOperand: true,
        expression: `${formatCalcNumber(inputVal)} ${opSymbol(key)}`,
      };
    }

    if (state.operator && !state.waitingForOperand) {
      const next = applyCalcOperator(state.accumulator, inputVal, state.operator);
      if (next === null) {
        return {
          ...INITIAL_CALC_STATE,
          display: 'Cannot divide by 0',
          error: true,
        };
      }
      const formatted = formatCalcNumber(next);
      if (formatted === 'Error') {
        return { ...INITIAL_CALC_STATE, display: 'Error', error: true };
      }
      return {
        display: formatted,
        accumulator: Number(formatted),
        operator: key,
        waitingForOperand: true,
        expression: `${formatted} ${opSymbol(key)}`,
        error: false,
      };
    }

    return {
      ...state,
      operator: key,
      waitingForOperand: true,
      expression: `${formatCalcNumber(state.accumulator)} ${opSymbol(key)}`,
    };
  }

  if (key === '=') {
    if (state.accumulator === null || !state.operator) {
      return state;
    }
    const rightVal = Number(state.display);
    if (!Number.isFinite(rightVal)) return state;
    const result = applyCalcOperator(state.accumulator, rightVal, state.operator);
    if (result === null) {
      return {
        ...INITIAL_CALC_STATE,
        display: 'Cannot divide by 0',
        error: true,
      };
    }
    const formatted = formatCalcNumber(result);
    return {
      display: formatted,
      accumulator: null,
      operator: null,
      waitingForOperand: true,
      expression: `${formatCalcNumber(state.accumulator)} ${opSymbol(state.operator)} ${formatCalcNumber(rightVal)} =`,
      error: formatted === 'Error',
    };
  }

  return state;
}
