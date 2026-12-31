import { jsPDF } from 'jspdf';
import type { ManualDiagramId, UserManualDocument } from '../data/manualTypes';

function ensureFontReady(): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return Promise.resolve();
  return Promise.allSettled([
    document.fonts.load('400 18px "Noto Naskh Arabic"'),
    document.fonts.load('700 24px "Noto Naskh Arabic"'),
  ]).then(() => undefined);
}

function drawEnglishDiagram(
  doc: jsPDF,
  diagram: ManualDiagramId,
  x: number,
  y: number,
  w: number
): number {
  const labelsMap: Record<ManualDiagramId, string[]> = {
    overview_flow: ['Sign In / Demo', 'Products & Stock', 'Counter POS', 'Reports & Sync'],
    barcode_sku: ['Create SKU', 'Generate Barcode/QR', 'Print Label', 'Scan at POS'],
    pos_checkout: ['Scan / Search', 'Cart & Discount', 'Confirm Sale', 'Print Receipt'],
    tax_discount: ['Subtotal', '- Discounts', '+ GST / Tax', 'Grand Total'],
    sync_lifecycle: ['Sell Offline', 'OFF- Queue (IDB)', 'Internet Returns', 'Auto-Sync (DKN-)'],
    backup_restore: ['Export JSON', 'FNV-1A Checksum', 'Safe Merge', 'Zero Data Loss'],
  };
  const boxes = labelsMap[diagram];
  const h = 20;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(x, y, w, h, 2, 2, 'FD');

  const gap = 4;
  const boxW = (w - 8 - gap * (boxes.length - 1)) / boxes.length;
  boxes.forEach((lbl, idx) => {
    const bx = x + 4 + idx * (boxW + gap);
    doc.setFillColor(idx === boxes.length - 1 ? 37 : 255, idx === boxes.length - 1 ? 99 : 255, idx === boxes.length - 1 ? 235 : 255);
    doc.setDrawColor(idx === boxes.length - 1 ? 37 : 191, idx === boxes.length - 1 ? 99 : 219, idx === boxes.length - 1 ? 235 : 254);
    doc.roundedRect(bx, y + 4.5, boxW, 11, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(idx === boxes.length - 1 ? 255 : 15, idx === boxes.length - 1 ? 255 : 23, idx === boxes.length - 1 ? 255 : 42);
    doc.text(lbl, bx + boxW / 2, y + 11.2, { align: 'center' });
    if (idx < boxes.length - 1) {
      doc.setDrawColor(37, 99, 235);
      doc.setLineWidth(0.35);
      doc.line(bx + boxW + 0.8, y + 10, bx + boxW + gap - 0.8, y + 10);
    }
  });
  return y + h + 4;
}

export function downloadEnglishManualPdf(manual: UserManualDocument): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = 210;
  const pageH = 297;
  const margin = 16;
  const contentW = pageW - margin * 2;

  // Cover page
  doc.setFillColor(11, 20, 38);
  doc.rect(0, 0, pageW, 108, 'F');
  doc.setFillColor(37, 99, 235);
  doc.rect(0, 108, pageW, 3, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(125, 211, 252);
  doc.text('DUKAANAI OFFICIAL DOCUMENTATION', margin, 30);

  doc.setFontSize(28);
  doc.setTextColor(255, 255, 255);
  doc.text(manual.title, margin, 48);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(13);
  doc.setTextColor(226, 232, 240);
  doc.text(manual.subtitle, margin, 60);

  doc.setFontSize(10);
  doc.setTextColor(148, 163, 184);
  doc.text(`${manual.version}  ·  ${manual.updatedLabel}`, margin, 76);

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, 126, contentW, 30, 3, 3, 'FD');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(51, 65, 85);
  const coverLines = doc.splitTextToSize(manual.coverNote, contentW - 12);
  doc.text(coverLines, margin + 6, 136);

  // Table of Contents on cover page
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text('Table of Contents (20 Chapters)', margin, 172);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);
  manual.chapters.forEach((ch, idx) => {
    const col = idx < 10 ? 0 : 1;
    const row = idx % 10;
    const tx = margin + col * (contentW / 2 + 2);
    const ty = 182 + row * 8.5;
    doc.text(`${String(ch.number).padStart(2, '0')}. ${ch.title}`, tx, ty);
  });

  // Chapter pages
  doc.addPage();
  let y = 20;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageH - 18) {
      doc.addPage();
      y = 20;
    }
  };

  for (const ch of manual.chapters) {
    ensureSpace(38);
    // Chapter header badge
    doc.setFillColor(239, 246, 255);
    doc.setDrawColor(191, 219, 254);
    doc.roundedRect(margin, y, contentW, 12, 2, 2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(30, 58, 138);
    doc.text(`${ch.number}. ${ch.title}`, margin + 4, y + 7.8);
    y += 16;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(51, 65, 85);
    const sumLines = doc.splitTextToSize(ch.summary, contentW);
    ensureSpace(sumLines.length * 4.8 + 4);
    doc.text(sumLines, margin, y);
    y += sumLines.length * 4.8 + 3;

    if (ch.diagram) {
      ensureSpace(26);
      y = drawEnglishDiagram(doc, ch.diagram, margin, y, contentW);
    }

    // Steps
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.2);
    doc.setTextColor(30, 41, 59);
    ch.steps.forEach((step, idx) => {
      const wrapped = doc.splitTextToSize(`${idx + 1}. ${step}`, contentW - 4);
      ensureSpace(wrapped.length * 4.6 + 2.5);
      doc.text(wrapped, margin + 2, y);
      y += wrapped.length * 4.6 + 2;
    });

    if (ch.table) {
      ensureSpace(14 + ch.table.rows.length * 6.5);
      y += 2;
      const colWidths = [contentW * 0.22, contentW * 0.50, contentW * 0.28];
      doc.setFillColor(15, 23, 42);
      doc.rect(margin, y, contentW, 6.5, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.2);
      doc.setTextColor(255, 255, 255);
      let cx = margin + 2;
      ch.table.headers.forEach((h, i) => {
        doc.text(h, cx, y + 4.5);
        cx += colWidths[i];
      });
      y += 6.5;
      ch.table.rows.forEach((row, rIdx) => {
        doc.setFillColor(rIdx % 2 === 0 ? 248 : 255, rIdx % 2 === 0 ? 250 : 255, rIdx % 2 === 0 ? 252 : 255);
        doc.setDrawColor(226, 232, 240);
        doc.rect(margin, y, contentW, 6.2, 'FD');
        doc.setFont('helvetica', rIdx >= 0 ? 'normal' : 'bold');
        doc.setFontSize(8);
        doc.setTextColor(30, 41, 59);
        let rx = margin + 2;
        row.forEach((cell, i) => {
          doc.text(cell, rx, y + 4.2);
          rx += colWidths[i];
        });
        y += 6.2;
      });
      y += 3;
    }

    if (ch.notes && ch.notes.length > 0) {
      const noteText = ch.notes.map((n) => `• ${n}`).join('\n');
      const noteLines = doc.splitTextToSize(noteText, contentW - 8);
      const boxH = noteLines.length * 4.4 + 6;
      ensureSpace(boxH + 3);
      doc.setFillColor(240, 253, 244);
      doc.setDrawColor(187, 247, 208);
      doc.roundedRect(margin, y, contentW, boxH, 2, 2, 'FD');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(22, 101, 52);
      doc.text(noteLines, margin + 4, y + 4.8);
      y += boxH + 3;
    }

    if (ch.warning) {
      const warnLines = doc.splitTextToSize(`Important: ${ch.warning}`, contentW - 8);
      const boxH = warnLines.length * 4.4 + 6;
      ensureSpace(boxH + 3);
      doc.setFillColor(255, 251, 235);
      doc.setDrawColor(253, 230, 138);
      doc.roundedRect(margin, y, contentW, boxH, 2, 2, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(146, 64, 14);
      doc.text(warnLines, margin + 4, y + 4.8);
      y += boxH + 3;
    }

    y += 5;
  }

  // Headers & Page Numbers
  const totalPages = doc.getNumberOfPages();
  for (let p = 2; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text('DukaanAI — English User Manual', margin, 10);
    doc.text(`${manual.version}`, pageW - margin, 10, { align: 'right' });
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, 12, pageW - margin, 12);
    doc.text(`Page ${p} of ${totalPages}`, pageW / 2, pageH - 8, { align: 'center' });
  }

  doc.save(manual.pdfFilename);
}

// --- Urdu RTL Manual PDF via native browser Canvas 2D HarfBuzz shaping ---

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let line = words[0];
  for (let i = 1; i < words.length; i += 1) {
    const test = `${line} ${words[i]}`;
    if (ctx.measureText(test).width <= maxWidth) {
      line = test;
    } else {
      lines.push(line);
      line = words[i];
    }
  }
  lines.push(line);
  return lines;
}

const URDU_DIAGRAM_BOXES: Record<ManualDiagramId, string[]> = {
  overview_flow: ['سائن ان / ڈیمو', 'مصنوعات اور اسٹاک', 'کاؤنٹر پی او ایس', 'رپورٹس اور سنک'],
  barcode_sku: ['ایس کے یو بنائیں', 'بارکوڈ / کیو آر', 'لیبل پرنٹ', 'پی او ایس اسکین'],
  pos_checkout: ['اسکین / تلاش', 'کارٹ اور رعایت', 'فروخت کی تصدیق', 'رسید پرنٹ'],
  tax_discount: ['ذیلی کل', 'منفی رعایت', 'جمع ٹیکس', 'مجموعی کل'],
  sync_lifecycle: ['آف لائن فروخت', 'OFF- مقامی قطار', 'انٹرنیٹ واپسی', 'خودکار سنک'],
  backup_restore: ['JSON بیک اپ', 'چیک سم تصدیق', 'محفوظ مرج', 'صفر ڈیٹا نقصان'],
};

export async function downloadUrduManualPdf(manual: UserManualDocument): Promise<void> {
  await ensureFontReady();

  // High-DPI A4 canvas (1240 x 1754 ~= 150 DPI for crisp readable Urdu ligatures & small PDF size)
  const W = 1240;
  const H = 1754;
  const M = 84;
  const CW = W - M * 2;
  const FONT = '"Noto Naskh Arabic", "DM Sans", serif';

  const pages: string[] = [];

  const makePage = () => {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, W, H);
    ctx.direction = 'rtl';
    ctx.textBaseline = 'top';
    return { canvas, ctx };
  };

  // 1. Cover Page
  const cover = makePage();
  const c = cover.ctx;
  c.fillStyle = '#0B1426';
  c.fillRect(0, 0, W, 560);
  c.fillStyle = '#2563EB';
  c.fillRect(0, 560, W, 14);

  c.textAlign = 'right';
  c.fillStyle = '#7DD3FC';
  c.font = `700 24px ${FONT}`;
  c.fillText('DukaanAI سرکاری دستاویزات', W - M, 140);

  c.fillStyle = '#FFFFFF';
  c.font = `700 62px ${FONT}`;
  c.fillText(manual.title, W - M, 210);

  c.fillStyle = '#E2E8F0';
  c.font = `500 32px ${FONT}`;
  c.fillText(manual.subtitle, W - M, 315);

  c.fillStyle = '#94A3B8';
  c.font = `400 24px ${FONT}`;
  c.fillText(`${manual.version}  ·  ${manual.updatedLabel}`, W - M, 405);

  // Intro box
  c.fillStyle = '#F8FAFC';
  c.strokeStyle = '#E2E8F0';
  c.lineWidth = 2;
  c.fillRect(M, 625, CW, 170);
  c.strokeRect(M, 625, CW, 170);
  c.fillStyle = '#334155';
  c.font = `400 25px ${FONT}`;
  const introLines = wrapCanvasText(c, manual.coverNote, CW - 60);
  introLines.forEach((ln, idx) => {
    c.fillText(ln, W - M - 30, 655 + idx * 44);
  });

  // Table of Contents
  c.fillStyle = '#0F172A';
  c.font = `700 30px ${FONT}`;
  c.fillText('فہرستِ مضامین (20 ابواب)', W - M, 845);

  c.font = `400 22px ${FONT}`;
  c.fillStyle = '#334155';
  manual.chapters.forEach((ch, idx) => {
    const col = idx < 10 ? 0 : 1;
    const row = idx % 10;
    const xRight = col === 0 ? W - M : W - M - CW / 2 - 14;
    const ty = 910 + row * 56;
    c.fillText(`${ch.number}. ${ch.title}`, xRight, ty);
  });

  pages.push(cover.canvas.toDataURL('image/jpeg', 0.9));

  // 2. Chapter pages
  let { canvas, ctx } = makePage();
  let y = 110;

  const commitAndNewPage = () => {
    pages.push(canvas.toDataURL('image/jpeg', 0.9));
    const next = makePage();
    canvas = next.canvas;
    ctx = next.ctx;
    y = 110;
  };

  const ensureSpace = (hNeeded: number) => {
    if (y + hNeeded > H - 96) {
      commitAndNewPage();
    }
  };

  for (const ch of manual.chapters) {
    ensureSpace(190);
    // Header strip
    ctx.fillStyle = '#EFF6FF';
    ctx.strokeStyle = '#BFDBFE';
    ctx.lineWidth = 2;
    ctx.fillRect(M, y, CW, 66);
    ctx.strokeRect(M, y, CW, 66);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#1E3A8A';
    ctx.font = `700 30px ${FONT}`;
    ctx.fillText(`${ch.number}. ${ch.title}`, W - M - 22, y + 10);
    y += 88;

    // Summary
    ctx.fillStyle = '#334155';
    ctx.font = `400 24px ${FONT}`;
    const sumLines = wrapCanvasText(ctx, ch.summary, CW - 10);
    ensureSpace(sumLines.length * 42 + 20);
    sumLines.forEach((ln) => {
      ctx.fillText(ln, W - M, y);
      y += 42;
    });
    y += 10;

    // Diagram
    if (ch.diagram) {
      ensureSpace(115);
      const boxes = URDU_DIAGRAM_BOXES[ch.diagram];
      ctx.fillStyle = '#F8FAFC';
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 2;
      ctx.fillRect(M, y, CW, 90);
      ctx.strokeRect(M, y, CW, 90);
      const gap = 22;
      const bw = (CW - 40 - gap * (boxes.length - 1)) / boxes.length;
      boxes.forEach((lbl, idx) => {
        // Draw right-to-left order!
        const bx = W - M - 20 - bw - idx * (bw + gap);
        const isLast = idx === boxes.length - 1;
        ctx.fillStyle = isLast ? '#2563EB' : '#FFFFFF';
        ctx.strokeStyle = isLast ? '#2563EB' : '#BFDBFE';
        ctx.fillRect(bx, y + 18, bw, 54);
        ctx.strokeRect(bx, y + 18, bw, 54);
        ctx.textAlign = 'center';
        ctx.fillStyle = isLast ? '#FFFFFF' : '#0F172A';
        ctx.font = `700 20px ${FONT}`;
        ctx.fillText(lbl, bx + bw / 2, y + 29);
        if (idx < boxes.length - 1) {
          ctx.strokeStyle = '#2563EB';
          ctx.beginPath();
          ctx.moveTo(bx - 3, y + 45);
          ctx.lineTo(bx - gap + 3, y + 45);
          ctx.stroke();
        }
      });
      ctx.textAlign = 'right';
      y += 110;
    }

    // Steps
    ctx.font = `400 23px ${FONT}`;
    ctx.fillStyle = '#1E293B';
    ch.steps.forEach((step, idx) => {
      const lines = wrapCanvasText(ctx, `${idx + 1}. ${step}`, CW - 18);
      ensureSpace(lines.length * 42 + 12);
      lines.forEach((ln) => {
        ctx.fillText(ln, W - M - 8, y);
        y += 40;
      });
      y += 8;
    });

    // Keyboard table
    if (ch.table) {
      ensureSpace(60 + ch.table.rows.length * 48);
      y += 10;
      const cW = [CW * 0.22, CW * 0.50, CW * 0.28];
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(M, y, CW, 46);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 21px ${FONT}`;
      let rx = W - M - 14;
      ch.table.headers.forEach((h, i) => {
        ctx.fillText(h, rx, y + 8);
        rx -= cW[i];
      });
      y += 46;
      ch.table.rows.forEach((row, rIdx) => {
        ctx.fillStyle = rIdx % 2 === 0 ? '#F8FAFC' : '#FFFFFF';
        ctx.strokeStyle = '#E2E8F0';
        ctx.fillRect(M, y, CW, 44);
        ctx.strokeRect(M, y, CW, 44);
        ctx.fillStyle = '#1E293B';
        ctx.font = `400 20px ${FONT}`;
        let cx = W - M - 14;
        row.forEach((cell, i) => {
          ctx.fillText(cell, cx, y + 8);
          cx -= cW[i];
        });
        y += 44;
      });
      y += 18;
    }

    // Notes
    if (ch.notes && ch.notes.length > 0) {
      ctx.font = `400 21px ${FONT}`;
      const wrapped: string[] = [];
      ch.notes.forEach((n) => wrapped.push(...wrapCanvasText(ctx, `• ${n}`, CW - 56)));
      const boxH = wrapped.length * 38 + 26;
      ensureSpace(boxH + 16);
      ctx.fillStyle = '#F0FDF4';
      ctx.strokeStyle = '#BBF7D0';
      ctx.fillRect(M, y, CW, boxH);
      ctx.strokeRect(M, y, CW, boxH);
      ctx.fillStyle = '#166534';
      wrapped.forEach((ln, idx) => ctx.fillText(ln, W - M - 26, y + 12 + idx * 38));
      y += boxH + 16;
    }

    // Warning
    if (ch.warning) {
      ctx.font = `700 21px ${FONT}`;
      const wrapped = wrapCanvasText(ctx, `اہم نوٹ: ${ch.warning}`, CW - 56);
      const boxH = wrapped.length * 38 + 26;
      ensureSpace(boxH + 16);
      ctx.fillStyle = '#FFFBEB';
      ctx.strokeStyle = '#FDE68A';
      ctx.fillRect(M, y, CW, boxH);
      ctx.strokeRect(M, y, CW, boxH);
      ctx.fillStyle = '#92400E';
      wrapped.forEach((ln, idx) => ctx.fillText(ln, W - M - 26, y + 12 + idx * 38));
      y += boxH + 16;
    }

    y += 28;
  }

  pages.push(canvas.toDataURL('image/jpeg', 0.9));

  // Combine pages into PDF with headers/footers stamped cleanly
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const totalPages = pages.length;
  pages.forEach((dataUrl, idx) => {
    if (idx > 0) pdf.addPage();
    pdf.addImage(dataUrl, 'JPEG', 0, 0, 210, 297);
    if (idx > 0) {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8);
      pdf.setTextColor(148, 163, 184);
      pdf.text(`Page ${idx + 1} / ${totalPages}`, 105, 291, { align: 'center' });
    }
  });

  pdf.save(manual.pdfFilename);
}
