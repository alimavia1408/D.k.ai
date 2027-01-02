import { useRef, useState } from 'react';
import { ImagePlus, Store, Trash2 } from 'lucide-react';
import { LIMITS } from '../types';

const ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_INPUT_BYTES = 2 * 1024 * 1024; // 2 MB raw file before resizing
const MAX_DIMENSION = 256;

export function isValidLogoDataUrl(val: string | undefined): boolean {
  if (!val) return false;
  return (
    val.length <= LIMITS.logoDataUrlMax &&
    /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(val)
  );
}

async function compressLogoFile(file: File): Promise<string> {
  if (!ALLOWED_TYPES.includes(file.type)) {
    throw new Error('Please choose a PNG, JPG, or WebP image.');
  }
  if (file.size > MAX_INPUT_BYTES) {
    throw new Error('Logo image must be 2 MB or smaller.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the selected image file.'));
      el.src = objectUrl;
    });

    const scale = Math.min(1, MAX_DIMENSION / Math.max(img.width || 1, img.height || 1));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Image processing is not supported in this browser.');
    }

    // Use WebP (with JPEG fallback) for compact crisp logos; preserve PNG alpha when possible
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    let dataUrl =
      file.type === 'image/png'
        ? canvas.toDataURL('image/png')
        : canvas.toDataURL('image/webp', 0.85);

    // Fallback if browser returned PNG for webp or output exceeded Firestore field limit
    if (
      dataUrl.length > LIMITS.logoDataUrlMax ||
      !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(dataUrl)
    ) {
      ctx.globalCompositeOperation = 'destination-over';
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
      dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    }

    if (dataUrl.length > LIMITS.logoDataUrlMax) {
      // Final smaller pass
      const smallScale = Math.min(1, 160 / Math.max(img.width || 1, img.height || 1));
      canvas.width = Math.max(1, Math.round(img.width * smallScale));
      canvas.height = Math.max(1, Math.round(img.height * smallScale));
      const smallCtx = canvas.getContext('2d');
      if (smallCtx) {
        smallCtx.fillStyle = '#FFFFFF';
        smallCtx.fillRect(0, 0, canvas.width, canvas.height);
        smallCtx.drawImage(img, 0, 0, canvas.width, canvas.height);
        dataUrl = canvas.toDataURL('image/jpeg', 0.72);
      }
    }

    if (!isValidLogoDataUrl(dataUrl)) {
      throw new Error('Image is still too large after resizing. Please pick a simpler logo.');
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

interface ShopLogoUploaderProps {
  logoDataUrl: string;
  shopName: string;
  onChange: (nextDataUrl: string) => void;
  compact?: boolean;
}

export function ShopLogoUploader({
  logoDataUrl,
  shopName,
  onChange,
  compact = false,
}: ShopLogoUploaderProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setProcessing(true);
    try {
      const dataUrl = await compressLogoFile(file);
      onChange(dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not process logo image.');
    } finally {
      setProcessing(false);
    }
  };

  const hasValidLogo = isValidLogoDataUrl(logoDataUrl);

  return (
    <div className="space-y-2.5">
      <div
        className={`flex flex-col sm:flex-row sm:items-center gap-4 ${
          compact
            ? 'p-4 rounded-xl bg-[#F8FAFC] dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-slate-700/80'
            : 'p-5 rounded-2xl bg-[#F8FAFC] dark:bg-[#0F172A] border border-dashed border-[#CBD5E1] dark:border-slate-700'
        }`}
      >
        <div
          className={`${
            compact ? 'w-16 h-16' : 'w-20 h-20'
          } rounded-xl bg-[#FFFFFF] border border-[#E2E8F0] flex items-center justify-center overflow-hidden shrink-0`}
        >
          {hasValidLogo ? (
            <img
              src={logoDataUrl}
              alt={`${shopName || 'Shop'} logo`}
              className="w-full h-full object-contain p-1"
            />
          ) : (
            <Store className={`${compact ? 'w-6 h-6' : 'w-8 h-8'} text-[#94A3B8]`} />
          )}
        </div>

        <div className="flex-1 min-w-0 space-y-2">
          <div>
            <p className="text-sm font-medium text-[#0F172A] dark:text-slate-100">
              {hasValidLogo ? 'Shop logo ready' : 'Upload your shop logo'}
            </p>
            <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
              PNG, JPG, or WebP (max 2 MB). Resized automatically for fast loading and clean invoices.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={inputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleFileSelected}
              className="sr-only"
              aria-label="Upload shop logo"
            />
            <button
              type="button"
              disabled={processing}
              onClick={() => inputRef.current?.click()}
              className="arctic-btn-secondary inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg disabled:opacity-60"
            >
              <ImagePlus className="w-3.5 h-3.5 text-[#2563EB] dark:text-blue-400" />
              {processing ? 'Processing...' : hasValidLogo ? 'Change logo' : 'Choose image'}
            </button>
            {hasValidLogo && (
              <button
                type="button"
                disabled={processing}
                onClick={() => {
                  setError(null);
                  onChange('');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-500/20 rounded-lg border border-transparent hover:border-rose-200 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Remove
              </button>
            )}
          </div>
        </div>
      </div>

      {error && (
        <p className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 rounded-lg px-3 py-2">
          {error}
        </p>
      )}
    </div>
  );
}
