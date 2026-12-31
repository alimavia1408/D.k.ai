import { URDU_PHRASE_MAP } from './translations';

const LOWER_PHRASE_MAP = new Map<string, string>();
for (const [en, ur] of Object.entries(URDU_PHRASE_MAP)) {
  LOWER_PHRASE_MAP.set(en.toLowerCase(), ur);
}

const DYNAMIC_PATTERNS: Array<{ regex: RegExp; replace: (...args: string[]) => string }> = [
  { regex: /^(\d+)\s+total POS receipts$/i, replace: (_, n) => `${n} کل پی او ایس رسیدیں` },
  { regex: /^(\d+)\s+products in catalog$/i, replace: (_, n) => `فہرست میں ${n} مصنوعات` },
  { regex: /^(\d+)\s+expense entries$/i, replace: (_, n) => `${n} اخراجات اندراجات` },
  { regex: /^(\d+)\s+item\(s\)$/i, replace: (_, n) => `${n} اشیاء` },
  { regex: /^(\d+)\s+line\(s\)\s*·\s*(\d+)\s+unit\(s\)$/i, replace: (_, l, u) => `${l} لائن · ${u} عدد` },
  { regex: /^(\d+)\s+items?$/i, replace: (_, n) => `${n} اشیاء` },
  { regex: /^(\d+)\s+qty$/i, replace: (_, n) => `${n} عدد` },
  { regex: /^Open Sync Queue \((\d+)\)$/i, replace: (_, n) => `سنک قطار کھولیں (${n})` },
  { regex: /^LOCAL TRANSACTION QUEUE \((\d+)\)$/i, replace: (_, n) => `مقامی لین دین کی قطار (${n})` },
  { regex: /^Saved products \((\d+)\/(\d+)\)$/i, replace: (_, a, b) => `محفوظ مصنوعات (${a}/${b})` },
  { regex: /^Bills \((\d+)\)$/i, replace: (_, n) => `بلز (${n})` },
  { regex: /^Cart \((\d+)\s+items?\s*·\s*(\d+)\s+qty\)$/i, replace: (_, i, q) => `کارٹ (${i} اشیاء · ${q} عدد)` },
  { regex: /^COMPLETE SALE\s*·\s*(.+)$/i, replace: (_, amt) => `فروخت مکمل کریں · ${amt}` },
  { regex: /^Last sync:\s*(.+)$/i, replace: (_, val) => `آخری سنک: ${val === 'Not synced yet' ? 'ابھی سنک نہیں ہوا' : val}` },
  { regex: /^Last scanned:\s*(.+)$/i, replace: (_, code) => `آخری اسکین: ${code}` },
  { regex: /^This Computer \/ Terminal Name \(ID:\s*([^)]+)\s*\)$/i, replace: (_, id) => `اس کمپیوٹر کا نام (آئی ڈی: ${id.trim()})` },
  { regex: /^Insufficient stock for "(.+)"\.\s*Available:\s*(-?\d+),\s*requested:\s*(\d+)\.$/i, replace: (_, name, a, req) => `"${name}" کا اسٹاک ناکافی ہے۔ دستیاب: ${a}، مطلوب: ${req}۔` },
  { regex: /^Next:\s*(DKN-.+|OFF-.+)$/i, replace: (_, code) => `اگلا بل: ${code}` },
  { regex: /^GST\s*(\d+(?:\.\d+)?)%$/i, replace: (_, rate) => `جی ایس ٹی ${rate}%` },
  { regex: /^Sales Tax\s*(\d+(?:\.\d+)?)%$/i, replace: (_, rate) => `سیلز ٹیکس ${rate}%` },
  { regex: /^(\d+)\s+offline record(s?)\s+synced\.?$/i, replace: (_, n) => `${n} آف لائن ریکارڈ سنک ہو گئے۔` },
  { regex: /^Synchronized\s+(\d+)\s+offline record(s?)\.$/i, replace: (_, n) => `${n} آف لائن ریکارڈ کامیابی سے سنک ہو گئے۔` },
  { regex: /^Offline\s*·\s*(\d+)$/i, replace: (_, n) => `آف لائن · ${n}` },
  { regex: /^Pending\s*·\s*(\d+)$/i, replace: (_, n) => `زیرِ التوا · ${n}` },
  { regex: /^Conflict(s?)\s*·\s*(\d+)$/i, replace: (_, _s, n) => `تضاد · ${n}` },
  { regex: /^Shift On\s*·\s*(.+)$/i, replace: (_, dur) => `شفٹ جاری · ${dur}` },
  { regex: /^Showing\s+(\d+)\s+of\s+(\d+)$/i, replace: (_, a, b) => `${b} میں سے ${a} دکھائے جا رہے ہیں` },
  { regex: /^Page\s+(\d+)\s+of\s+(\d+)$/i, replace: (_, a, b) => `صفحہ ${a} از ${b}` },
  { regex: /^Grocery Store\s*·\s*Owner:\s*(.+)$/i, replace: (_, name) => `کریانہ اسٹور · مالک: ${name}` },
  { regex: /^Owner:\s*(.+)$/i, replace: (_, name) => `مالک: ${name}` },
  { regex: /^Processed by\s+(.+)$/i, replace: (_, name) => `پروسیس کنندہ: ${name}` },
  { regex: /^Refund\s+(.+)$/i, replace: (_, ref) => `ریفنڈ ${ref}` },
];

export function translatePhraseToUrdu(raw: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 260) return null;
  // Never alter numeric amounts, barcodes, receipt codes, emails, URLs, or already-Urdu strings
  if (/[\u0600-\u06FF]/.test(trimmed)) return null;
  if (/^(DukaanAI|DA|PKR|Rs\.?|DKN-|OFF-|INV-|REF-|DEV-|https?:|mailto:|[\d\s,.:/+%()-]+)$/i.test(trimmed)) {
    return null;
  }

  const exact = URDU_PHRASE_MAP[trimmed];
  if (exact) {
    const leading = raw.match(/^\s*/)?.[0] ?? '';
    const trailing = raw.match(/\s*$/)?.[0] ?? '';
    return `${leading}${exact}${trailing}`;
  }

  const lower = LOWER_PHRASE_MAP.get(trimmed.toLowerCase());
  if (lower) {
    const leading = raw.match(/^\s*/)?.[0] ?? '';
    const trailing = raw.match(/\s*$/)?.[0] ?? '';
    return `${leading}${lower}${trailing}`;
  }

  for (const pat of DYNAMIC_PATTERNS) {
    if (pat.regex.test(trimmed)) {
      const leading = raw.match(/^\s*/)?.[0] ?? '';
      const trailing = raw.match(/\s*$/)?.[0] ?? '';
      return `${leading}${trimmed.replace(pat.regex, pat.replace)}${trailing}`;
    }
  }

  return null;
}

const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'CODE', 'KBD', 'PRE', 'TEXTAREA', 'NOSCRIPT', 'SVG', 'PATH']);
const ATTRS_TO_TRANSLATE = ['placeholder', 'title', 'aria-label'] as const;

const originalTextNodes = new WeakMap<Text, string>();
const originalAttrs = new WeakMap<Element, Partial<Record<(typeof ATTRS_TO_TRANSLATE)[number], string>>>();

function shouldSkipElement(el: Element | null): boolean {
  let cur: Element | null = el;
  while (cur) {
    if (SKIP_TAGS.has(cur.tagName)) return true;
    if (cur.hasAttribute('data-no-translate') || cur.getAttribute('contenteditable') === 'true') {
      return true;
    }
    cur = cur.parentElement;
  }
  return false;
}

function applyNodeToUrdu(node: Node) {
  if (node.nodeType === Node.TEXT_NODE) {
    const textNode = node as Text;
    if (shouldSkipElement(textNode.parentElement)) return;
    const current = textNode.nodeValue ?? '';
    const translated = translatePhraseToUrdu(current);
    if (translated && translated !== current) {
      if (!originalTextNodes.has(textNode)) {
        originalTextNodes.set(textNode, current);
      }
      textNode.nodeValue = translated;
    }
    return;
  }

  if (node.nodeType !== Node.ELEMENT_NODE) return;
  const el = node as Element;
  if (shouldSkipElement(el)) return;

  for (const attr of ATTRS_TO_TRANSLATE) {
    const val = el.getAttribute(attr);
    if (!val) continue;
    const translated = translatePhraseToUrdu(val);
    if (translated && translated !== val) {
      const saved = originalAttrs.get(el) ?? {};
      if (!(attr in saved)) {
        saved[attr] = val;
        originalAttrs.set(el, saved);
      }
      el.setAttribute(attr, translated);
    }
  }

  const children = el.childNodes;
  for (let i = 0; i < children.length; i += 1) {
    applyNodeToUrdu(children[i]);
  }
}

function restoreNodeToEnglish(node: Node) {
  if (node.nodeType === Node.TEXT_NODE) {
    const textNode = node as Text;
    const orig = originalTextNodes.get(textNode);
    if (orig !== undefined) {
      textNode.nodeValue = orig;
      originalTextNodes.delete(textNode);
    }
    return;
  }

  if (node.nodeType !== Node.ELEMENT_NODE) return;
  const el = node as Element;
  const saved = originalAttrs.get(el);
  if (saved) {
    for (const attr of ATTRS_TO_TRANSLATE) {
      if (saved[attr] !== undefined) {
        el.setAttribute(attr, saved[attr]!);
      }
    }
    originalAttrs.delete(el);
  }

  const children = el.childNodes;
  for (let i = 0; i < children.length; i += 1) {
    restoreNodeToEnglish(children[i]);
  }
}

let activeObserver: MutationObserver | null = null;
let rafHandle: number | null = null;
const pendingRoots = new Set<Node>();

function flushPendingTranslations() {
  rafHandle = null;
  if (pendingRoots.size === 0) return;
  const nodes = Array.from(pendingRoots);
  pendingRoots.clear();
  for (const n of nodes) {
    applyNodeToUrdu(n);
  }
}

export function applyDomLanguage(lang: 'en' | 'ur', root: HTMLElement = document.body) {
  if (typeof document === 'undefined') return;

  if (activeObserver) {
    activeObserver.disconnect();
    activeObserver = null;
  }
  if (rafHandle !== null) {
    window.cancelAnimationFrame(rafHandle);
    rafHandle = null;
  }
  pendingRoots.clear();

  if (lang === 'en') {
    restoreNodeToEnglish(root);
    return;
  }

  applyNodeToUrdu(root);

  activeObserver = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (m.type === 'characterData' && m.target) {
        pendingRoots.add(m.target);
      } else if (m.type === 'childList') {
        m.addedNodes.forEach((n) => pendingRoots.add(n));
      } else if (m.type === 'attributes' && m.target) {
        pendingRoots.add(m.target);
      }
    }
    if (rafHandle === null && pendingRoots.size > 0) {
      rafHandle = window.requestAnimationFrame(flushPendingTranslations);
    }
  });

  activeObserver.observe(root, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['placeholder', 'title', 'aria-label'],
  });
}
