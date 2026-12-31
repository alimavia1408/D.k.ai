/**
 * Pure helpers for standard USB and Bluetooth HID (keyboard-emulation)
 * barcode scanners. No proprietary driver or SDK is required.
 */

export interface HidScannerOptions {
  /** Maximum milliseconds allowed between consecutive scanner keystrokes. */
  maxInterKeyMs?: number;
  /** Minimum barcode length required to classify a rapid burst as a scan. */
  minLength?: number;
  /** Short hardware-bounce debounce for identical scans from a physical gun. */
  duplicateDebounceMs?: number;
}

export interface HidKeyInput {
  key: string;
  timestampMs: number;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
}

export interface HidBurstStepResult {
  action: 'ignore' | 'buffer' | 'scan';
  code?: string;
  /** True when the burst speed indicates a hardware scanner rather than slow typing. */
  isRapidBurst: boolean;
  bufferLength: number;
}

const DEFAULT_MAX_INTER_KEY_MS = 65;
const DEFAULT_MIN_LENGTH = 3;
const DEFAULT_DUPLICATE_DEBOUNCE_MS = 120;

// Common AIM symbology identifier prefixes emitted by some retail scanners
// (e.g. ]C1 Code 128/GS1, ]E0 EAN-13, ]E3 EAN-8, ]Q1/]Q3 QR, ]d2 DataMatrix).
const AIM_PREFIX_RE = /^\](?:C1|C0|E0|E3|E4|Q1|Q3|d2|A0)/;

/**
 * Normalizes a raw scanned barcode payload from USB/Bluetooth HID or camera:
 * strips control bytes (STX/ETX/CR/LF/TAB), trims whitespace, and strips
 * AIM symbology prefixes when a real payload follows.
 */
export function cleanScannedBarcode(raw: string): string {
  if (!raw) return '';
  // Remove ASCII control characters (0x00-0x1F and 0x7F)
  let cleaned = '';
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code >= 0x20 && code !== 0x7f) {
      cleaned += raw[i];
    }
  }
  cleaned = cleaned.trim();
  if (AIM_PREFIX_RE.test(cleaned) && cleaned.length > 3) {
    cleaned = cleaned.slice(3).trim();
  }
  return cleaned;
}

export function isScannerTerminator(key: string): boolean {
  return key === 'Enter' || key === 'Tab';
}

/**
 * Tracks inter-keystroke timing to distinguish rapid USB/Bluetooth HID
 * barcode scanner bursts from normal human typing without swallowing
 * deliberate slow input in unrelated form fields.
 */
export class HidBurstTracker {
  private readonly maxInterKeyMs: number;
  private readonly minLength: number;
  private buffer = '';
  private intervals: number[] = [];
  private firstKeyTime = 0;
  private lastKeyTime = 0;

  constructor(options: HidScannerOptions = {}) {
    this.maxInterKeyMs = options.maxInterKeyMs ?? DEFAULT_MAX_INTER_KEY_MS;
    this.minLength = options.minLength ?? DEFAULT_MIN_LENGTH;
  }

  reset(): void {
    this.buffer = '';
    this.intervals = [];
    this.firstKeyTime = 0;
    this.lastKeyTime = 0;
  }

  getBuffer(): string {
    return this.buffer;
  }

  getFirstKeyTime(): number {
    return this.firstKeyTime;
  }

  /** Returns true when current buffered chars arrived at hardware-scanner speed. */
  isRapidBurst(): boolean {
    if (this.buffer.length < this.minLength || this.intervals.length === 0) {
      return false;
    }
    const maxGap = Math.max(...this.intervals);
    const avgGap =
      this.intervals.reduce((sum, gap) => sum + gap, 0) / this.intervals.length;
    return avgGap <= this.maxInterKeyMs && maxGap <= this.maxInterKeyMs * 2.2;
  }

  /**
   * Feeds a single keydown event into the burst state machine.
   * Note: Bluetooth HID scanners occasionally have slightly jittery gaps
   * on the first packet, so we allow up to 2.2x tolerance on individual gaps
   * while requiring the average inter-key speed to stay fast.
   */
  feed(input: HidKeyInput): HidBurstStepResult {
    const { key, timestampMs, ctrlKey = false, metaKey = false, altKey = false } = input;

    if (ctrlKey || metaKey || altKey) {
      return { action: 'ignore', isRapidBurst: false, bufferLength: this.buffer.length };
    }

    if (isScannerTerminator(key)) {
      const code = cleanScannedBarcode(this.buffer);
      const rapid = this.isRapidBurst();
      const validScan = rapid && code.length >= this.minLength;
      // Only permit a slightly delayed terminator right after the last char
      const termGap = this.lastKeyTime > 0 ? timestampMs - this.lastKeyTime : Infinity;
      const timelyTerminator = termGap <= Math.max(220, this.maxInterKeyMs * 3.5);
      this.reset();
      if (validScan && timelyTerminator) {
        return { action: 'scan', code, isRapidBurst: true, bufferLength: 0 };
      }
      return { action: 'ignore', isRapidBurst: false, bufferLength: 0 };
    }

    if (key.length !== 1) {
      if (key === 'Backspace' || key === 'Delete' || key === 'Escape') {
        this.reset();
      }
      return { action: 'ignore', isRapidBurst: false, bufferLength: this.buffer.length };
    }

    const gap = this.lastKeyTime > 0 ? timestampMs - this.lastKeyTime : 0;
    const hardResetMs = Math.max(180, this.maxInterKeyMs * 3);

    if (this.buffer.length === 0 || gap > hardResetMs) {
      this.buffer = key;
      this.intervals = [];
      this.firstKeyTime = timestampMs;
      this.lastKeyTime = timestampMs;
      return { action: 'buffer', isRapidBurst: false, bufferLength: 1 };
    }

    this.intervals.push(gap);
    this.buffer += key;
    this.lastKeyTime = timestampMs;

    return {
      action: 'buffer',
      isRapidBurst: this.isRapidBurst(),
      bufferLength: this.buffer.length,
    };
  }
}

/**
 * Checks if a physical barcode scan should be treated as an accidental
 * duplicate bounce. Different products are NEVER debounced, and intentional
 * repeated scans of the same product >120ms apart are always accepted.
 */
export function shouldDebounceHardwareScan(
  lastScan: { code: string; at: number },
  nextCode: string,
  nowMs: number,
  debounceMs = DEFAULT_DUPLICATE_DEBOUNCE_MS
): boolean {
  if (!lastScan.code || debounceMs <= 0) return false;
  return (
    lastScan.code.toLowerCase() === nextCode.toLowerCase() &&
    nowMs - lastScan.at < debounceMs
  );
}

/**
 * Sets an HTMLInputElement / HTMLTextAreaElement value in a way that keeps
 * React's controlled input state fully synchronized after stripping a leaked
 * barcode burst from an unrelated form field.
 */
export function restoreControlledInputValue(
  el: HTMLInputElement | HTMLTextAreaElement,
  previousValue: string
): void {
  const prototype =
    el instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(prototype, 'value');
  if (descriptor?.set) {
    descriptor.set.call(el, previousValue);
  } else {
    el.value = previousValue;
  }
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

/**
 * Removes a leaked scanner suffix from an unrelated field's current value if
 * the burst characters ended up appended or inserted during the scan.
 */
export function stripLeakedBurstFromValue(
  currentValue: string,
  preBurstValue: string,
  burstCode: string
): string {
  if (preBurstValue === currentValue) return currentValue;
  if (currentValue.endsWith(burstCode)) {
    const trimmed = currentValue.slice(0, currentValue.length - burstCode.length);
    if (trimmed === preBurstValue) return preBurstValue;
    return trimmed;
  }
  return preBurstValue;
}
