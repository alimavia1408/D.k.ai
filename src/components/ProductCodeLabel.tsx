import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import JsBarcode from 'jsbarcode';
import { Download, Printer, X } from 'lucide-react';
import { formatPkr, type ProductRecord } from '../types';

interface ProductCodeLabelProps {
  product: ProductRecord;
  shopName: string;
  onClose: () => void;
}

export function ProductCodeLabel({ product, shopName, onClose }: ProductCodeLabelProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [barcodeError, setBarcodeError] = useState<string | null>(null);
  const [renderedFormat, setRenderedFormat] = useState<'EAN-13' | 'CODE-128'>('CODE-128');
  const barcodeSvgRef = useRef<SVGSVGElement | null>(null);

  const retailBarcodeValue = (product.barcode || product.sku).trim();

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(product.qrCode, {
      width: 240,
      margin: 2,
      color: { dark: '#0F172A', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [product.qrCode]);

  useEffect(() => {
    setBarcodeError(null);
    if (!barcodeSvgRef.current || !retailBarcodeValue) return;
    try {
      const isEan13 = /^\d{12,13}$/.test(retailBarcodeValue);
      JsBarcode(barcodeSvgRef.current, retailBarcodeValue, {
        format: isEan13 ? 'EAN13' : 'CODE128',
        lineColor: '#0F172A',
        background: '#FFFFFF',
        width: 2,
        height: 62,
        displayValue: true,
        fontSize: 13,
        margin: 8,
      });
      setRenderedFormat(isEan13 ? 'EAN-13' : 'CODE-128');
    } catch {
      try {
        JsBarcode(barcodeSvgRef.current, retailBarcodeValue, {
          format: 'CODE128',
          lineColor: '#0F172A',
          background: '#FFFFFF',
          width: 2,
          height: 62,
          displayValue: true,
          fontSize: 13,
          margin: 8,
        });
        setRenderedFormat('CODE-128');
      } catch {
        setBarcodeError('Barcode format could not be rendered for this value. Edit SKU/barcode to alphanumeric characters.');
      }
    }
  }, [retailBarcodeValue]);

  const handleDownloadQr = () => {
    if (!qrDataUrl) return;
    const a = document.createElement('a');
    a.href = qrDataUrl;
    a.download = `qr-${product.sku.replace(/[^a-zA-Z0-9_-]/g, '_')}.png`;
    a.click();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[2px] flex items-center justify-center p-4 print:static print:bg-transparent print:backdrop-blur-none print:p-0 print:block"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] flex flex-col arctic-card rounded-2xl overflow-hidden shadow-2xl print:max-w-none print:max-h-none print:shadow-none print:border-0 print:overflow-visible"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="no-print shrink-0 px-6 py-4 border-b border-[#E2E8F0] dark:border-slate-700/80 bg-[#F8FAFC] dark:bg-[#0F172A] flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#0F172A] dark:text-slate-100">
              Product Labels &amp; Codes
            </h2>
            <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
              Internal QR code vs. standard retail barcode for {product.name}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close labels modal"
            className="p-2 text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white rounded-lg hover:bg-[#E2E8F0]/60 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="print-only-area flex-1 overflow-y-auto p-6 bg-[#FFFFFF] space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            {/* Internal QR Code */}
            <div className="bg-[#FFFFFF] dark:bg-[#111827] text-[#0F172A] dark:text-slate-100 rounded-xl p-5 flex flex-col items-center text-center border border-[#E2E8F0] dark:border-slate-700/80">
              <p className="text-xs font-semibold text-[#2563EB] dark:text-blue-400">
                Internal QR Code
              </p>
              <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5 mb-3">
                For DukaanAI camera scanning &amp; quick lookup
              </p>
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`QR code for ${product.name}`}
                  className="w-40 h-40 object-contain"
                />
              ) : (
                <div className="w-40 h-40 flex items-center justify-center text-xs text-[#64748B] dark:text-slate-400 border border-dashed border-[#CBD5E1] dark:border-slate-700 rounded-lg">
                  Generating QR...
                </div>
              )}
              <p className="font-display text-sm font-bold text-[#0F172A] dark:text-slate-100 mt-2">{product.name}</p>
              <p className="font-mono text-xs text-[#1E293B] dark:text-slate-100 mt-0.5 tabular-nums">
                {formatPkr(product.sellingPricePkr)}
              </p>
              <p className="font-mono text-[10px] text-[#64748B] dark:text-slate-400 mt-1 break-all">
                {product.qrCode}
              </p>
            </div>

            {/* Retail Barcode */}
            <div className="bg-[#FFFFFF] dark:bg-[#111827] text-[#0F172A] dark:text-slate-100 rounded-xl p-5 flex flex-col items-center justify-center text-center border border-[#E2E8F0] dark:border-slate-700/80">
              <p className="text-xs font-semibold text-[#1E293B] dark:text-slate-100">
                Retail Barcode ({renderedFormat})
              </p>
              <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5 mb-4">
                For USB/Bluetooth barcode scanners &amp; shelf tags
              </p>
              {barcodeError ? (
                <p className="text-xs text-rose-700 dark:text-rose-300 px-3 py-4">{barcodeError}</p>
              ) : (
                <svg ref={barcodeSvgRef} className="max-w-full" />
              )}
              <p className="font-display text-sm font-bold text-[#0F172A] dark:text-slate-100 mt-3">{shopName}</p>
              <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
                SKU: <span className="font-mono text-[#1E293B] dark:text-slate-100">{product.sku}</span> ·{' '}
                <span className="font-mono font-semibold text-[#0F172A] dark:text-slate-100 tabular-nums">
                  {formatPkr(product.sellingPricePkr)}
                </span>
              </p>
            </div>
          </div>
        </div>

        <div className="no-print shrink-0 px-6 py-4 border-t border-[#E2E8F0] dark:border-slate-700/80 bg-[#F8FAFC] dark:bg-[#0F172A] flex flex-wrap items-center justify-end gap-3">
          <button
            type="button"
            onClick={handleDownloadQr}
            disabled={!qrDataUrl}
            className="arctic-btn-secondary inline-flex items-center gap-2 px-4 py-2 text-xs font-medium disabled:opacity-50 rounded-lg"
          >
            <Download className="w-3.5 h-3.5" />
            Download QR PNG
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="arctic-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg"
          >
            <Printer className="w-3.5 h-3.5" />
            Print Labels
          </button>
        </div>
      </div>
    </div>
  );
}
