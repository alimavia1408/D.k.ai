import { jsPDF } from 'jspdf';
import {
  PAYMENT_METHOD_LABELS,
  REFUND_REASON_LABELS,
  type PosSaleRecord,
  type ReceiptPaperSize,
  type RefundRecord,
  type ShopProfile,
} from '../types';
import { formatPkrExact, formatSaleDateTime, getSaleReceiptBreakdown } from './billing';
import { isValidLogoDataUrl } from '../components/ShopLogoUploader';
import type { AppLanguage } from '../i18n/translations';

const URDU_SCRIPT_RE = /[\u0600-\u06FF]/;

function containsUrduText(...parts: Array<string | undefined>): boolean {
  return parts.some((p) => Boolean(p && URDU_SCRIPT_RE.test(p)));
}

async function ensureUrduReceiptFont(): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  await Promise.allSettled([
    document.fonts.load('400 18px "Noto Naskh Arabic"'),
    document.fonts.load('700 22px "Noto Naskh Arabic"'),
  ]);
}

async function saveUrduCanvasReceiptPdf(params: {
  paperSize: ReceiptPaperSize;
  filename: string;
  title: string;
  subtitleLines: string[];
  badge?: string;
  metaRows: Array<[string, string]>;
  tableHeaders: [string, string, string, string];
  items: Array<[string, string, string, string]>;
  totalRows: Array<[string, string, boolean?]>;
  footerLines: string[];
}): Promise<void> {
  await ensureUrduReceiptFont();
  const widthMm = PAPER_WIDTH_MM[params.paperSize];
  const isA4 = params.paperSize === 'a4';
  const isNarrow = params.paperSize === 'thermal_58';
  const scale = isA4 ? 4.5 : 8; // px per mm for sharp thermal/A4 output
  const W = Math.round(widthMm * scale);
  const M = Math.round((isA4 ? 14 : isNarrow ? 3 : 4.5) * scale);
  const CW = W - M * 2;
  const FONT = '"Noto Naskh Arabic", "DM Sans", serif';

  const fsTitle = isA4 ? 48 : isNarrow ? 34 : 42;
  const fsBody = isA4 ? 26 : isNarrow ? 22 : 26;
  const fsSmall = isA4 ? 22 : isNarrow ? 19 : 22;
  const lh = isA4 ? 40 : isNarrow ? 32 : 36;

  // Estimate height cleanly
  const estHeightPx =
    M * 2 +
    fsTitle * 1.6 +
    params.subtitleLines.length * (lh * 0.85) +
    (params.badge ? lh * 1.2 : 0) +
    params.metaRows.length * lh +
    lh * 1.8 +
    params.items.length * (lh * 1.15) +
    params.totalRows.length * lh +
    params.footerLines.length * (lh * 0.9) +
    120;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = Math.max(Math.round(115 * scale), estHeightPx);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.direction = 'rtl';
  ctx.textBaseline = 'top';

  let y = M;
  const dash = () => {
    y += 8;
    ctx.save();
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(M, y);
    ctx.lineTo(W - M, y);
    ctx.stroke();
    ctx.restore();
    y += 14;
  };

  // Header
  ctx.textAlign = 'center';
  ctx.fillStyle = '#0F172A';
  ctx.font = `700 ${fsTitle}px ${FONT}`;
  ctx.fillText(params.title, W / 2, y);
  y += fsTitle * 1.35;

  ctx.fillStyle = '#475569';
  ctx.font = `400 ${fsSmall}px ${FONT}`;
  for (const s of params.subtitleLines) {
    ctx.fillText(s, W / 2, y);
    y += lh * 0.8;
  }

  if (params.badge) {
    y += 6;
    ctx.fillStyle = '#9F1239';
    ctx.font = `700 ${fsBody}px ${FONT}`;
    ctx.fillText(params.badge, W / 2, y);
    y += lh * 0.95;
  }

  dash();

  // Meta rows (Label on right, Value isolated LTR on left)
  for (const [label, val] of params.metaRows) {
    ctx.font = `400 ${fsBody}px ${FONT}`;
    ctx.fillStyle = '#334155';
    ctx.textAlign = 'right';
    ctx.fillText(label, W - M, y);
    ctx.save();
    ctx.direction = 'ltr';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#0F172A';
    ctx.font = `600 ${fsBody}px ${FONT}`;
    ctx.fillText(val, M, y);
    ctx.restore();
    y += lh * 0.95;
  }

  dash();

  // Table header
  ctx.fillStyle = '#0F172A';
  ctx.font = `700 ${fsSmall}px ${FONT}`;
  const colQtyX = W - M - CW * 0.50;
  const colRateX = W - M - CW * 0.72;
  ctx.textAlign = 'right';
  ctx.fillText(params.tableHeaders[0], W - M, y);
  ctx.textAlign = 'center';
  ctx.fillText(params.tableHeaders[1], colQtyX, y);
  ctx.fillText(params.tableHeaders[2], colRateX, y);
  ctx.textAlign = 'left';
  ctx.fillText(params.tableHeaders[3], M, y);
  y += lh * 0.85;
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(M, y);
  ctx.lineTo(W - M, y);
  ctx.stroke();
  y += 10;

  // Line items
  ctx.font = `400 ${fsSmall}px ${FONT}`;
  for (const [name, qty, rate, amt] of params.items) {
    ctx.fillStyle = '#0F172A';
    ctx.textAlign = 'right';
    ctx.fillText(name.slice(0, isNarrow ? 20 : 32), W - M, y);
    ctx.save();
    ctx.direction = 'ltr';
    ctx.textAlign = 'center';
    ctx.fillText(qty, colQtyX, y);
    ctx.fillText(rate, colRateX, y);
    ctx.textAlign = 'left';
    ctx.font = `700 ${fsSmall}px ${FONT}`;
    ctx.fillText(amt, M, y);
    ctx.restore();
    y += lh * 1.0;
  }

  dash();

  // Totals
  for (const [label, val, bold] of params.totalRows) {
    ctx.fillStyle = bold ? '#0F172A' : '#334155';
    ctx.font = `${bold ? 700 : 400} ${bold ? fsBody + 2 : fsBody}px ${FONT}`;
    ctx.textAlign = 'right';
    ctx.fillText(label, W - M, y);
    ctx.save();
    ctx.direction = 'ltr';
    ctx.textAlign = 'left';
    ctx.fillText(val, M, y);
    ctx.restore();
    y += lh * (bold ? 1.08 : 0.92);
  }

  dash();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#0F172A';
  ctx.font = `700 ${fsBody}px ${FONT}`;
  params.footerLines.forEach((ln, idx) => {
    if (idx > 0) {
      ctx.font = `400 ${fsSmall}px ${FONT}`;
      ctx.fillStyle = '#475569';
    }
    ctx.fillText(ln, W / 2, y);
    y += lh * 0.85;
  });

  const finalH = Math.min(canvas.height, y + M);
  const cropped = document.createElement('canvas');
  cropped.width = W;
  cropped.height = finalH;
  cropped.getContext('2d')!.drawImage(canvas, 0, 0);

  const heightMm = finalH / scale;
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [widthMm, heightMm] });
  pdf.addImage(cropped.toDataURL('image/png'), 'PNG', 0, 0, widthMm, heightMm);
  pdf.save(params.filename);
}

const PAPER_WIDTH_MM: Record<ReceiptPaperSize, number> = {
  thermal_58: 58,
  thermal_80: 80,
  a4: 210,
};

function drawDashedLine(doc: jsPDF, x1: number, x2: number, y: number) {
  doc.setDrawColor(100, 116, 139);
  doc.setLineWidth(0.2);
  doc.setLineDashPattern([1.2, 1.2], 0);
  doc.line(x1, y, x2, y);
  doc.setLineDashPattern([], 0);
}

function measureReceiptHeightMm(
  paper: ReceiptPaperSize,
  lineCount: number,
  extraLines: number
): number {
  if (paper === 'a4') return 297;
  const base = paper === 'thermal_58' ? 128 : 138;
  const perItem = paper === 'thermal_58' ? 7.8 : 7.0;
  return Math.max(130, base + lineCount * perItem + extraLines * 4.4);
}

function renderLogo(
  doc: jsPDF,
  profile: ShopProfile | null,
  centerX: number,
  y: number,
  sizeMm: number
): number {
  const logo = profile?.logoDataUrl;
  if (!isValidLogoDataUrl(logo) || !logo) return y;
  try {
    const fmt = logo.includes('image/jpeg') ? 'JPEG' : logo.includes('image/webp') ? 'WEBP' : 'PNG';
    doc.addImage(logo, fmt, centerX - sizeMm / 2, y, sizeMm, sizeMm);
    return y + sizeMm + 3;
  } catch {
    return y;
  }
}

export function downloadSaleReceiptPdf(params: {
  sale: PosSaleRecord;
  profile: ShopProfile | null;
  paperSize: ReceiptPaperSize;
  isReprint?: boolean;
  lang?: AppLanguage;
}) {
  const { sale, profile, paperSize, isReprint, lang } = params;
  const useUrdu =
    lang === 'ur' ||
    containsUrduText(
      profile?.shopName,
      profile?.address,
      profile?.city,
      profile?.receiptFooter,
      sale.customerName,
      sale.notes,
      ...sale.items.map((i) => i.name)
    );

  if (useUrdu) {
    const b = getSaleReceiptBreakdown(sale);
    const metaRows: Array<[string, string]> = [
      ['انوائس نمبر:', sale.receiptNumber],
      ['تاریخ اور وقت:', formatSaleDateTime(sale)],
    ];
    if (sale.staffName) metaRows.push(['کیشیئر:', sale.staffName]);
    if (sale.customerName) metaRows.push(['گاہک:', sale.customerName]);
    if (sale.customerPhone) metaRows.push(['فون:', sale.customerPhone]);

    const totalRows: Array<[string, string, boolean?]> = [
      ['کل اشیاء:', `${b.totalLineItems} (${b.totalQuantity})`],
      ['ذیلی کل:', formatPkrExact(b.subtotalPkr)],
    ];
    if (b.gstPkr > 0 || b.gstRatePercent > 0) {
      totalRows.push([`جی ایس ٹی (${b.gstRatePercent}%):`, formatPkrExact(b.gstPkr)]);
    }
    if (b.salesTaxPkr > 0 || b.salesTaxRatePercent > 0) {
      totalRows.push([`سیلز ٹیکس (${b.salesTaxRatePercent}%):`, formatPkrExact(b.salesTaxPkr)]);
    }
    if (b.rebateDiscountPkr > 0) {
      totalRows.push(['رعایت:', `-${formatPkrExact(b.rebateDiscountPkr)}`]);
    }
    totalRows.push(['مجموعی کل:', formatPkrExact(b.grandTotalPkr), true]);
    totalRows.push(['وصول شدہ رقم:', formatPkrExact(b.amountReceivedPkr)]);
    if (b.balanceDuePkr > 0) {
      totalRows.push(['بقایا رقم:', formatPkrExact(b.balanceDuePkr), true]);
    } else {
      totalRows.push(['واپس بقایا:', formatPkrExact(b.changeDuePkr), true]);
    }
    totalRows.push([
      'ادائیگی کا طریقہ:',
      sale.paymentSplits && sale.paymentSplits.length > 0
        ? 'مخلوط ادائیگی'
        : PAYMENT_METHOD_LABELS[sale.paymentMethod],
    ]);

    void saveUrduCanvasReceiptPdf({
      paperSize,
      filename: `${sale.receiptNumber}.pdf`,
      title: profile?.shopName || 'DukaanAI',
      subtitleLines: [
        [profile?.address, profile?.city].filter(Boolean).join(', ') || 'پاکستان',
        profile?.phone ? `فون: ${profile.phone}` : '',
        profile?.ntnNumber ? `NTN: ${profile.ntnNumber}` : '',
      ].filter(Boolean),
      badge: isReprint ? 'دوبارہ پرنٹ — اصل انوائس کی کاپی' : undefined,
      metaRows,
      tableHeaders: ['تفصیل', 'تعداد', 'ریٹ', 'رقم'],
      items: sale.items.map((it) => [
        it.name,
        String(it.quantity),
        formatPkrExact(it.unitPricePkr),
        formatPkrExact(it.totalPkr),
      ]),
      totalRows,
      footerLines: [
        'خریداری کا شکریہ!',
        'براہِ کرم اپنی رسید محفوظ رکھیں۔',
        ...(profile?.receiptFooter ? [profile.receiptFooter] : []),
      ],
    });
    return;
  }

  const b = getSaleReceiptBreakdown(sale);
  const isNarrow = paperSize === 'thermal_58';
  const isA4 = paperSize === 'a4';
  const widthMm = PAPER_WIDTH_MM[paperSize];
  const margin = isA4 ? 18 : isNarrow ? 3.5 : 5;
  const contentW = widthMm - margin * 2;
  const centerX = widthMm / 2;

  const extraLines =
    (b.gstPkr > 0 || b.gstRatePercent > 0 ? 1 : 0) +
    (b.salesTaxPkr > 0 || b.salesTaxRatePercent > 0 ? 1 : 0) +
    (b.posServiceChargePkr > 0 ? 1 : 0) +
    (b.cardDiscountPkr > 0 ? 1 : 0) +
    (b.voucherDiscountPkr > 0 ? 1 : 0) +
    (b.loyaltyDiscountPkr > 0 ? 1 : 0) +
    (b.hasRebateDetails ? b.rebateLines.length + 3 : 0) +
    (sale.paymentSplits ? sale.paymentSplits.length : 0) +
    (sale.notes ? 2 : 0) +
    (profile?.receiptFooter ? 2 : 0) +
    (sale.refundedTotalPkr ? 1 : 0) +
    (isReprint ? 1 : 0);

  const heightMm = measureReceiptHeightMm(paperSize, sale.items.length, extraLines);
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [widthMm, heightMm],
  });

  const fsTitle = isA4 ? 18 : isNarrow ? 10 : 12;
  const fsBody = isA4 ? 9.5 : isNarrow ? 6.5 : 7.8;
  const fsSmall = isA4 ? 8.2 : isNarrow ? 5.8 : 6.8;
  const lh = isA4 ? 5.0 : isNarrow ? 3.3 : 3.9;

  // 1. Shop Header
  let y = isA4 ? 18 : 6;
  y = renderLogo(doc, profile, centerX, y, isA4 ? 18 : 11);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(fsTitle);
  doc.setTextColor(15, 23, 42);
  doc.text((profile?.shopName || 'DukaanAI Shop').toUpperCase(), centerX, y, { align: 'center' });
  y += isA4 ? 6 : lh;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(fsSmall);
  doc.setTextColor(71, 85, 105);
  const addr = [profile?.address, profile?.city].filter(Boolean).join(', ') || 'Pakistan';
  const addrLines = doc.splitTextToSize(addr, contentW);
  doc.text(addrLines, centerX, y, { align: 'center' });
  y += addrLines.length * (lh * 0.85);
  if (profile?.phone) {
    doc.text(`Tel: ${profile.phone}`, centerX, y, { align: 'center' });
    y += lh * 0.85;
  }
  if (profile?.ntnNumber) {
    doc.text(`NTN: ${profile.ntnNumber}`, centerX, y, { align: 'center' });
    y += lh * 0.85;
  }

  y += 1.5;
  drawDashedLine(doc, margin, widthMm - margin, y);
  y += lh;

  const kv = (label: string, val: string, bold = false) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(bold ? fsBody + 0.4 : fsBody);
    doc.setTextColor(bold ? 15 : 51, bold ? 23 : 65, bold ? 42 : 85);
    doc.text(label, margin, y);
    doc.setFont('courier', bold ? 'bold' : 'normal');
    doc.text(val, widthMm - margin, y, { align: 'right' });
    y += lh;
  };

  // 2. Unique Invoice Code · 3. Date & Time · 4. Optional Customer Info
  kv('Invoice #:', sale.receiptNumber, true);
  kv('Date & Time:', formatSaleDateTime(sale));
  if (sale.staffName) {
    const label = sale.employeeCode ? `${sale.staffName} (${sale.employeeCode})` : sale.staffName;
    kv('Cashier:', label.slice(0, isNarrow ? 22 : 36));
  }
  if (sale.customerName) {
    kv('Customer:', sale.customerName.slice(0, isNarrow ? 20 : 34));
  }
  if (sale.customerPhone) kv('Phone:', sale.customerPhone);
  if (isReprint) {
    doc.setFont('courier', 'bold');
    doc.setFontSize(fsSmall);
    doc.setTextColor(71, 85, 105);
    doc.text('REPRINT — ORIGINAL INVOICE COPY', centerX, y, { align: 'center' });
    y += lh;
  }

  drawDashedLine(doc, margin, widthMm - margin, y);
  y += lh;

  // 5. Product Table: Description, Qty, Rate, Amount
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(fsSmall);
  doc.setTextColor(15, 23, 42);
  const colQtyX = margin + contentW * 0.50;
  const colRateX = margin + contentW * 0.73;
  doc.text('Description', margin, y);
  doc.text('Qty', colQtyX, y, { align: 'right' });
  doc.text('Rate', colRateX, y, { align: 'right' });
  doc.text('Amount', widthMm - margin, y, { align: 'right' });
  y += lh * 0.65;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.3);
  doc.line(margin, y, widthMm - margin, y);
  y += lh * 0.85;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(fsSmall);
  doc.setTextColor(15, 23, 42);
  for (const it of sale.items) {
    const nameLines = doc.splitTextToSize(it.name, contentW * 0.44);
    doc.text(nameLines, margin, y);
    doc.setFont('courier', 'normal');
    doc.text(String(it.quantity), colQtyX, y, { align: 'right' });
    doc.text(formatPkrExact(it.unitPricePkr), colRateX, y, { align: 'right' });
    doc.setFont('courier', 'bold');
    doc.text(formatPkrExact(it.totalPkr), widthMm - margin, y, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    y += Math.max(1, nameLines.length) * (lh * 0.88);
  }

  y += 1;
  drawDashedLine(doc, margin, widthMm - margin, y);
  y += lh;

  // 6. Total Items · 7. Subtotal · 8. Tax Breakdown · 9. POS Service Charges · 10-12. Discounts
  kv('Total Items:', `${b.totalLineItems} (${b.totalQuantity} qty)`);
  kv('Subtotal:', formatPkrExact(b.subtotalPkr));
  if (b.gstPkr > 0 || b.gstRatePercent > 0) {
    kv(`GST (${b.gstRatePercent}%):`, formatPkrExact(b.gstPkr));
  }
  if (b.salesTaxPkr > 0 || b.salesTaxRatePercent > 0) {
    kv(`Sales Tax (${b.salesTaxRatePercent}%):`, formatPkrExact(b.salesTaxPkr));
  }
  if (b.posServiceChargePkr > 0) {
    kv(`${b.posServiceChargeLabel}:`, formatPkrExact(b.posServiceChargePkr));
  }
  kv(
    'Rebate / Discount:',
    b.rebateDiscountPkr > 0 ? `-${formatPkrExact(b.rebateDiscountPkr)}` : formatPkrExact(0)
  );
  if (b.cardDiscountPkr > 0) {
    kv('Credit Card Discount:', `-${formatPkrExact(b.cardDiscountPkr)}`);
  }
  if (b.voucherDiscountPkr > 0) {
    kv(
      `Voucher${sale.voucherCode ? ` (${sale.voucherCode})` : ''}:`,
      `-${formatPkrExact(b.voucherDiscountPkr)}`
    );
  }
  if (b.loyaltyDiscountPkr > 0) {
    kv('Loyalty Discount:', `-${formatPkrExact(b.loyaltyDiscountPkr)}`);
  }

  // 13. Grand Total & 14. To Be Paid
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.35);
  doc.line(margin, y - lh * 0.55, widthMm - margin, y - lh * 0.55);
  kv('GRAND TOTAL:', formatPkrExact(b.grandTotalPkr), true);
  kv('TO BE PAID:', formatPkrExact(b.toBePaidPkr), true);

  // 15. Payment Received · 16. Change · 17. Payment Method
  kv('Payment Received:', formatPkrExact(b.amountReceivedPkr));
  if (b.balanceDuePkr > 0) {
    kv('Remaining Balance:', formatPkrExact(b.balanceDuePkr), true);
  } else {
    kv('Change:', formatPkrExact(b.changeDuePkr), true);
  }

  const hasMixed = Boolean(sale.paymentSplits && sale.paymentSplits.length > 0);
  kv('Payment Method:', hasMixed ? 'Mixed Payment' : PAYMENT_METHOD_LABELS[sale.paymentMethod]);
  if (hasMixed && sale.paymentSplits) {
    for (const sp of sale.paymentSplits) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(fsSmall);
      doc.setTextColor(71, 85, 105);
      doc.text(`  ${PAYMENT_METHOD_LABELS[sp.method]}`, margin, y);
      doc.setFont('courier', 'normal');
      doc.text(formatPkrExact(sp.amountPkr), widthMm - margin, y, { align: 'right' });
      y += lh * 0.85;
    }
  }

  if ((sale.refundedTotalPkr ?? 0) > 0) {
    kv(`Refunded (${sale.refundStatus === 'full' ? 'Full' : 'Partial'}):`, `-${formatPkrExact(sale.refundedTotalPkr ?? 0)}`);
  }

  // Separate Rebate Details Section
  if (b.hasRebateDetails) {
    y += 0.8;
    drawDashedLine(doc, margin, widthMm - margin, y);
    y += lh * 0.9;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(fsSmall);
    doc.setTextColor(15, 23, 42);
    doc.text('REBATE DETAILS', centerX, y, { align: 'center' });
    y += lh * 0.85;
    for (const rl of b.rebateLines) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(fsSmall);
      doc.setTextColor(51, 65, 85);
      doc.text(rl.label, margin, y);
      doc.setFont('courier', 'bold');
      doc.text(`-${formatPkrExact(rl.amountPkr)}`, widthMm - margin, y, { align: 'right' });
      y += lh * 0.82;
    }
    if (b.rebateLines.length > 1) {
      doc.setFont('helvetica', 'bold');
      doc.text('Total Rebate / Savings', margin, y);
      doc.setFont('courier', 'bold');
      doc.text(`-${formatPkrExact(b.totalDiscountPkr)}`, widthMm - margin, y, { align: 'right' });
      y += lh * 0.85;
    }
    if (sale.rebateDetails) {
      doc.setFont('helvetica', 'italic');
      doc.setTextColor(71, 85, 105);
      const rLines = doc.splitTextToSize(sale.rebateDetails, contentW);
      doc.text(rLines, margin, y);
      y += rLines.length * (lh * 0.82);
    }
  }

  if (sale.notes) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(fsSmall);
    doc.setTextColor(71, 85, 105);
    const noteLines = doc.splitTextToSize(`Note: ${sale.notes}`, contentW);
    doc.text(noteLines, margin, y);
    y += noteLines.length * (lh * 0.82);
  }

  // 18. Thank-You Message
  y += 1.5;
  drawDashedLine(doc, margin, widthMm - margin, y);
  y += lh;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(fsBody);
  doc.setTextColor(15, 23, 42);
  doc.text('Thank you for shopping!', centerX, y, { align: 'center' });
  y += lh * 0.85;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(fsSmall);
  doc.setTextColor(71, 85, 105);
  doc.text('Please keep your receipt.', centerX, y, { align: 'center' });
  y += lh * 0.85;
  if (profile?.receiptFooter) {
    const footLines = doc.splitTextToSize(profile.receiptFooter, contentW);
    doc.text(footLines, centerX, y, { align: 'center' });
  }

  doc.save(`${sale.receiptNumber}.pdf`);
}

export function downloadRefundReceiptPdf(params: {
  refund: RefundRecord;
  profile: ShopProfile | null;
  paperSize: ReceiptPaperSize;
  lang?: AppLanguage;
}) {
  const { refund, profile, paperSize, lang } = params;
  const useUrdu =
    lang === 'ur' ||
    containsUrduText(
      profile?.shopName,
      profile?.address,
      profile?.city,
      refund.customerName,
      refund.notes,
      ...refund.items.map((i) => i.name)
    );

  if (useUrdu) {
    void saveUrduCanvasReceiptPdf({
      paperSize,
      filename: `${refund.refundNumber}.pdf`,
      title: profile?.shopName || 'DukaanAI',
      subtitleLines: [
        [profile?.address, profile?.city].filter(Boolean).join(', ') || 'پاکستان',
        profile?.phone ? `فون: ${profile.phone}` : '',
      ].filter(Boolean),
      badge: 'ریفنڈ رسید',
      metaRows: [
        ['ریفنڈ حوالہ:', refund.refundNumber],
        ['اصل انوائس:', refund.originalInvoiceCode],
        ['ریفنڈ تاریخ:', `${refund.date}${refund.timeText ? ` ${refund.timeText}` : ''}`],
        ...(refund.staffName ? [['پروسیس کنندہ:', refund.staffName] as [string, string]] : []),
        ['گاہک:', refund.customerName],
        ['وجہ:', REFUND_REASON_LABELS[refund.reason]],
      ],
      tableHeaders: ['تفصیل', 'تعداد', 'ریٹ', 'واپسی'],
      items: refund.items.map((it) => [
        it.name,
        String(it.quantity),
        formatPkrExact(it.unitPricePkr),
        formatPkrExact(it.refundAmountPkr),
      ]),
      totalRows: [
        ['کل واپس شدہ رقم:', formatPkrExact(refund.totalRefundPkr), true],
        ['واپسی کا طریقہ:', PAYMENT_METHOD_LABELS[refund.refundPaymentMethod]],
      ],
      footerLines: ['ریفنڈ کی تصدیق ہو گئی — براہِ کرم یہ رسید محفوظ رکھیں۔'],
    });
    return;
  }

  const isNarrow = paperSize === 'thermal_58';
  const isA4 = paperSize === 'a4';
  const widthMm = PAPER_WIDTH_MM[paperSize];
  const margin = isA4 ? 18 : isNarrow ? 3.5 : 5;
  const contentW = widthMm - margin * 2;
  const centerX = widthMm / 2;

  const extraLines = 4 + (refund.notes ? 2 : 0) + (profile?.receiptFooter ? 2 : 0);
  const heightMm = measureReceiptHeightMm(paperSize, refund.items.length, extraLines);
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [widthMm, heightMm],
  });

  const fsTitle = isA4 ? 18 : isNarrow ? 10 : 12;
  const fsBody = isA4 ? 10 : isNarrow ? 6.8 : 8;
  const fsSmall = isA4 ? 8.5 : isNarrow ? 6 : 7;
  const lh = isA4 ? 5.2 : isNarrow ? 3.5 : 4.1;

  let y = isA4 ? 18 : 6;
  y = renderLogo(doc, profile, centerX, y, isA4 ? 18 : 11);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(fsTitle);
  doc.setTextColor(15, 23, 42);
  doc.text((profile?.shopName || 'DukaanAI Shop').toUpperCase(), centerX, y, { align: 'center' });
  y += isA4 ? 6 : lh;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(fsSmall);
  doc.setTextColor(71, 85, 105);
  const addr = [profile?.address, profile?.city].filter(Boolean).join(', ') || 'Pakistan';
  doc.text(doc.splitTextToSize(addr, contentW), centerX, y, { align: 'center' });
  y += lh * 0.9;
  if (profile?.phone) {
    doc.text(`Tel: ${profile.phone}`, centerX, y, { align: 'center' });
    y += lh * 0.9;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(fsBody + 1);
  doc.setTextColor(159, 18, 57);
  doc.text('REFUND RECEIPT', centerX, y + 1, { align: 'center' });
  y += lh + 1.5;

  drawDashedLine(doc, margin, widthMm - margin, y);
  y += lh;

  const kv = (label: string, val: string, bold = false) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(bold ? fsBody + 0.5 : fsBody);
    doc.setTextColor(bold ? 15 : 51, bold ? 23 : 65, bold ? 42 : 85);
    doc.text(label, margin, y);
    doc.setFont('courier', bold ? 'bold' : 'normal');
    doc.text(val, widthMm - margin, y, { align: 'right' });
    y += lh;
  };

  kv('Refund Ref:', refund.refundNumber, true);
  kv('Original Invoice:', refund.originalInvoiceCode, true);
  kv('Refund Date:', `${refund.date}${refund.timeText ? ` ${refund.timeText}` : ''}`);
  if (refund.staffName) {
    const label = refund.employeeCode
      ? `${refund.staffName} (${refund.employeeCode})`
      : refund.staffName;
    kv('Processed By:', label.slice(0, isNarrow ? 22 : 36));
  }
  kv('Customer:', refund.customerName.slice(0, isNarrow ? 22 : 36));
  kv('Reason:', REFUND_REASON_LABELS[refund.reason]);

  drawDashedLine(doc, margin, widthMm - margin, y);
  y += lh;

  const colQtyX = margin + contentW * 0.50;
  const colPriceX = margin + contentW * 0.73;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(fsSmall);
  doc.setTextColor(15, 23, 42);
  doc.text('Description', margin, y);
  doc.text('Qty', colQtyX, y, { align: 'right' });
  doc.text('Rate', colPriceX, y, { align: 'right' });
  doc.text('Refund', widthMm - margin, y, { align: 'right' });
  y += lh * 0.7;
  doc.line(margin, y, widthMm - margin, y);
  y += lh * 0.85;

  doc.setFont('helvetica', 'normal');
  for (const it of refund.items) {
    const label = `${it.name} (${it.restocked ? 'Restocked' : 'No restock'})`;
    const nameLines = doc.splitTextToSize(label, contentW * 0.44);
    doc.text(nameLines, margin, y);
    doc.setFont('courier', 'normal');
    doc.text(String(it.quantity), colQtyX, y, { align: 'right' });
    doc.text(formatPkrExact(it.unitPricePkr), colPriceX, y, { align: 'right' });
    doc.setFont('courier', 'bold');
    doc.text(formatPkrExact(it.refundAmountPkr), widthMm - margin, y, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    y += Math.max(1, nameLines.length) * (lh * 0.9);
  }

  y += 1;
  drawDashedLine(doc, margin, widthMm - margin, y);
  y += lh;

  kv('Total Refunded:', formatPkrExact(refund.totalRefundPkr), true);
  kv('Refund Method:', PAYMENT_METHOD_LABELS[refund.refundPaymentMethod]);

  if (refund.notes) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(fsSmall);
    doc.setTextColor(71, 85, 105);
    const noteLines = doc.splitTextToSize(`Note: ${refund.notes}`, contentW);
    doc.text(noteLines, margin, y);
    y += noteLines.length * (lh * 0.85);
  }

  y += 1.5;
  drawDashedLine(doc, margin, widthMm - margin, y);
  y += lh;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(fsSmall);
  doc.setTextColor(15, 23, 42);
  doc.text('Refund confirmed — please keep this receipt.', centerX, y, { align: 'center' });

  doc.save(`${refund.refundNumber}.pdf`);
}
