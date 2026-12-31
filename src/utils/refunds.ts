import type { PosSaleRecord, RefundRecord } from '../types';
import { fromPaisa, roundPkr, toPaisa } from './billing';

/** Returns YYYYMMDD date key from local date (e.g. 20261230). */
export function dateKeyFromIso(isoDate?: string): string {
  if (isoDate && /^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    return isoDate.replace(/-/g, '');
  }
  const now = new Date();
  return `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

/** Formats unique invoice/refund codes like DKN-20261230-000001 or RFD-20261230-000001. */
export function formatSequentialCode(prefix: 'DKN' | 'RFD', dateKey: string, seq: number): string {
  const safeSeq = Math.max(1, Math.floor(Number.isFinite(seq) ? seq : 1));
  return `${prefix}-${dateKey}-${String(safeSeq).padStart(6, '0')}`;
}

/** Computes next local preview/demo sequential code without mutating existing records. */
export function computeNextLocalCode(
  existingCodes: string[],
  prefix: 'DKN' | 'RFD',
  dateKey: string
): string {
  const re = new RegExp(`^${prefix}-${dateKey}-(\\d+)$`);
  const existingSet = new Set(existingCodes);
  let seq =
    existingCodes.reduce((max, code) => {
      const m = re.exec(code);
      return m ? Math.max(max, Number(m[1]) || 0) : max;
    }, 0) + 1;
  let candidate = formatSequentialCode(prefix, dateKey, seq);
  while (existingSet.has(candidate)) {
    seq += 1;
    candidate = formatSequentialCode(prefix, dateKey, seq);
  }
  return candidate;
}

/** Sums returned quantities per productId for a specific original POS sale. */
export function getReturnedQtyByProduct(
  originalSaleId: string,
  refunds: RefundRecord[]
): Map<string, number> {
  const map = new Map<string, number>();
  for (const r of refunds) {
    if (r.originalSaleId !== originalSaleId) continue;
    for (const it of r.items) {
      map.set(it.productId, roundQty((map.get(it.productId) ?? 0) + it.quantity));
    }
  }
  return map;
}

function roundQty(q: number): number {
  return Math.round((Number.isFinite(q) ? q : 0) * 1000) / 1000;
}

/** Total already-refunded amount (PKR) recorded for a specific original sale. */
export function getTotalRefundedForSale(
  sale: Pick<PosSaleRecord, 'id' | 'refundedTotalPkr'>,
  refunds: RefundRecord[]
): number {
  const fromRefundDocs = refunds
    .filter((r) => r.originalSaleId === sale.id)
    .reduce((sum, r) => sum + toPaisa(r.totalRefundPkr), 0);
  const fromSaleField = toPaisa(sale.refundedTotalPkr ?? 0);
  return fromPaisa(Math.max(fromRefundDocs, fromSaleField));
}

export interface RefundableLineState {
  productId: string;
  name: string;
  sku: string;
  barcode?: string;
  soldQty: number;
  alreadyRefundedQty: number;
  remainingQty: number;
  unitPricePkr: number;
  lineTotalPkr: number;
  /** Effective refundable amount per unit after proportional bill-level discount/tax. */
  effectiveUnitRefundPkr: number;
  /** Whether the original bill had a discount or tax adjusting unit refund. */
  adjustedByBillTerms: boolean;
}

/**
 * Derives remaining refundable quantities and fair proportional refund values
 * per line item so cumulative partial refunds never exceed the original bill total.
 */
export function getRefundableLinesForSale(
  sale: PosSaleRecord,
  refunds: RefundRecord[]
): RefundableLineState[] {
  const returnedMap = getReturnedQtyByProduct(sale.id, refunds);
  const subtotalPaisa = Math.max(0, toPaisa(sale.subtotalPkr));
  const totalPaisa = Math.max(0, toPaisa(sale.totalPkr));
  const adjustedByBillTerms = subtotalPaisa > 0 && Math.abs(totalPaisa - subtotalPaisa) > 0;
  const ratio = subtotalPaisa > 0 ? totalPaisa / subtotalPaisa : 1;

  return sale.items.map((item) => {
    const already = returnedMap.get(item.productId) ?? 0;
    const remaining = Math.max(0, roundQty(item.quantity - already));
    const effectiveUnitPaisa = Math.round(toPaisa(item.unitPricePkr) * ratio);
    return {
      productId: item.productId,
      name: item.name,
      sku: item.sku,
      barcode: item.barcode,
      soldQty: item.quantity,
      alreadyRefundedQty: already,
      remainingQty: remaining,
      unitPricePkr: item.unitPricePkr,
      lineTotalPkr: item.totalPkr,
      effectiveUnitRefundPkr: fromPaisa(effectiveUnitPaisa),
      adjustedByBillTerms,
    };
  });
}

export interface RefundSelectionInput {
  productId: string;
  returnQty: number;
  restocked: boolean;
}

export interface ComputedRefundItem {
  productId: string;
  name: string;
  sku: string;
  quantity: number;
  unitPricePkr: number;
  refundAmountPkr: number;
  restocked: boolean;
}

export interface RefundCalculationResult {
  valid: boolean;
  error?: string;
  items: ComputedRefundItem[];
  totalRefundPkr: number;
  alreadyRefundedPkr: number;
  remainingBalancePkr: number;
  becomesFullRefund: boolean;
}

/**
 * Validates a proposed return against original invoice quantities and prior refunds,
 * computing exact paisa-safe refund amounts that can never exceed remaining refundable value.
 */
export function computeAndValidateRefund(
  sale: PosSaleRecord,
  existingRefunds: RefundRecord[],
  selections: RefundSelectionInput[]
): RefundCalculationResult {
  const refundableLines = getRefundableLinesForSale(sale, existingRefunds);
  const alreadyRefundedPaisa = toPaisa(getTotalRefundedForSale(sale, existingRefunds));
  const saleTotalPaisa = Math.max(0, toPaisa(sale.totalPkr));
  const remainingSalePaisa = Math.max(0, saleTotalPaisa - alreadyRefundedPaisa);

  const lineMap = new Map(refundableLines.map((l) => [l.productId, l]));
  const picked = selections.filter((s) => Number.isFinite(s.returnQty) && s.returnQty > 0);

  if (remainingSalePaisa <= 0 || refundableLines.every((l) => l.remainingQty <= 0)) {
    return {
      valid: false,
      error: 'This invoice has already been fully refunded.',
      items: [],
      totalRefundPkr: 0,
      alreadyRefundedPkr: fromPaisa(alreadyRefundedPaisa),
      remainingBalancePkr: 0,
      becomesFullRefund: false,
    };
  }

  if (picked.length === 0) {
    return {
      valid: false,
      error: 'Select at least one product and enter a return quantity greater than 0.',
      items: [],
      totalRefundPkr: 0,
      alreadyRefundedPkr: fromPaisa(alreadyRefundedPaisa),
      remainingBalancePkr: fromPaisa(remainingSalePaisa),
      becomesFullRefund: false,
    };
  }

  // Deduplicate by productId if caller accidentally passed duplicates
  const merged = new Map<string, RefundSelectionInput>();
  for (const s of picked) {
    const prev = merged.get(s.productId);
    if (prev) {
      merged.set(s.productId, {
        productId: s.productId,
        returnQty: roundQty(prev.returnQty + s.returnQty),
        restocked: prev.restocked && s.restocked,
      });
    } else {
      merged.set(s.productId, { ...s, returnQty: roundQty(s.returnQty) });
    }
  }

  const subtotalPaisa = Math.max(0, toPaisa(sale.subtotalPkr));
  const ratio = subtotalPaisa > 0 ? saleTotalPaisa / subtotalPaisa : 1;

  const computedItems: ComputedRefundItem[] = [];
  let totalRefundPaisa = 0;

  for (const sel of merged.values()) {
    const line = lineMap.get(sel.productId);
    if (!line) {
      return {
        valid: false,
        error: 'Selected product was not found on the original invoice.',
        items: [],
        totalRefundPkr: 0,
        alreadyRefundedPkr: fromPaisa(alreadyRefundedPaisa),
        remainingBalancePkr: fromPaisa(remainingSalePaisa),
        becomesFullRefund: false,
      };
    }
    if (sel.returnQty > line.remainingQty) {
      return {
        valid: false,
        error: `Cannot return ${sel.returnQty} of "${line.name}". Only ${line.remainingQty} unit(s) remain refundable.`,
        items: [],
        totalRefundPkr: 0,
        alreadyRefundedPkr: fromPaisa(alreadyRefundedPaisa),
        remainingBalancePkr: fromPaisa(remainingSalePaisa),
        becomesFullRefund: false,
      };
    }
    const lineRefundPaisa = Math.max(
      0,
      Math.round(toPaisa(line.unitPricePkr) * sel.returnQty * ratio)
    );
    totalRefundPaisa += lineRefundPaisa;
    computedItems.push({
      productId: line.productId,
      name: line.name,
      sku: line.sku,
      quantity: sel.returnQty,
      unitPricePkr: line.unitPricePkr,
      refundAmountPkr: fromPaisa(lineRefundPaisa),
      restocked: sel.restocked,
    });
  }

  // Check if this return clears every remaining unit across the whole invoice
  const returnsAllRemaining = refundableLines.every((line) => {
    const sel = merged.get(line.productId);
    return roundQty(line.remainingQty - (sel?.returnQty ?? 0)) <= 0;
  });

  // Snap rounding delta to exact remaining balance on final full return,
  // or cap strictly so cumulative refunds never exceed original total by even 1 paisa.
  if (returnsAllRemaining && Math.abs(remainingSalePaisa - totalRefundPaisa) <= computedItems.length * 5) {
    const delta = remainingSalePaisa - totalRefundPaisa;
    const last = computedItems[computedItems.length - 1];
    if (last && toPaisa(last.refundAmountPkr) + delta >= 0) {
      last.refundAmountPkr = fromPaisa(toPaisa(last.refundAmountPkr) + delta);
      totalRefundPaisa = remainingSalePaisa;
    }
  } else if (totalRefundPaisa > remainingSalePaisa) {
    const excess = totalRefundPaisa - remainingSalePaisa;
    const last = computedItems[computedItems.length - 1];
    if (last && toPaisa(last.refundAmountPkr) >= excess) {
      last.refundAmountPkr = fromPaisa(toPaisa(last.refundAmountPkr) - excess);
      totalRefundPaisa = remainingSalePaisa;
    } else {
      return {
        valid: false,
        error: `Refund total (${roundPkr(fromPaisa(totalRefundPaisa))}) exceeds remaining refundable balance (${roundPkr(fromPaisa(remainingSalePaisa))}).`,
        items: [],
        totalRefundPkr: 0,
        alreadyRefundedPkr: fromPaisa(alreadyRefundedPaisa),
        remainingBalancePkr: fromPaisa(remainingSalePaisa),
        becomesFullRefund: false,
      };
    }
  }

  if (totalRefundPaisa <= 0) {
    return {
      valid: false,
      error: 'Refund amount must be greater than Rs. 0.',
      items: [],
      totalRefundPkr: 0,
      alreadyRefundedPkr: fromPaisa(alreadyRefundedPaisa),
      remainingBalancePkr: fromPaisa(remainingSalePaisa),
      becomesFullRefund: false,
    };
  }

  const becomesFullRefund =
    returnsAllRemaining || alreadyRefundedPaisa + totalRefundPaisa >= saleTotalPaisa;

  return {
    valid: true,
    items: computedItems,
    totalRefundPkr: fromPaisa(totalRefundPaisa),
    alreadyRefundedPkr: fromPaisa(alreadyRefundedPaisa),
    remainingBalancePkr: fromPaisa(remainingSalePaisa),
    becomesFullRefund,
  };
}
