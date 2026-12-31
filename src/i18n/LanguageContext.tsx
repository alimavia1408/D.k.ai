import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { APP_MESSAGES, type AppLanguage, type TranslationParams } from './translations';
import { applyDomLanguage } from './urduDomBridge';

const STORAGE_PREFIX = 'dukaanai_lang_';
const DEFAULT_STORAGE_KEY = 'dukaanai_lang_global';

export function resolveLanguageStorageKey(userKey?: string | null): string {
  const clean = (userKey || '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return clean ? `${STORAGE_PREFIX}${clean}` : DEFAULT_STORAGE_KEY;
}

export function loadSavedLanguage(userKey?: string | null): AppLanguage {
  if (typeof window === 'undefined') return 'en';
  try {
    const specific = window.localStorage.getItem(resolveLanguageStorageKey(userKey));
    if (specific === 'ur' || specific === 'en') return specific;
    const global = window.localStorage.getItem(DEFAULT_STORAGE_KEY);
    if (global === 'ur' || global === 'en') return global;
  } catch {
    // Ignore storage errors
  }
  return 'en';
}

export function persistLanguage(lang: AppLanguage, userKey?: string | null) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(resolveLanguageStorageKey(userKey), lang);
    window.localStorage.setItem(DEFAULT_STORAGE_KEY, lang);
  } catch {
    // Ignore storage errors
  }
}

interface LanguageContextValue {
  lang: AppLanguage;
  isRtl: boolean;
  setLang: (next: AppLanguage) => void;
  bindUserKey: (userKey: string | null | undefined, profileDefault?: string | null) => void;
  t: (key: string, params?: TranslationParams) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [userKey, setUserKey] = useState<string | null>(null);
  const [lang, setLangState] = useState<AppLanguage>(() => loadSavedLanguage(null));

  const setLang = useCallback(
    (next: AppLanguage) => {
      setLangState(next);
      persistLanguage(next, userKey);
    },
    [userKey]
  );

  const bindUserKey = useCallback(
    (nextUserKey: string | null | undefined, profileDefault?: string | null) => {
      const normalized = nextUserKey || null;
      setUserKey(normalized);
      if (normalized) {
        try {
          const savedForUser = window.localStorage.getItem(resolveLanguageStorageKey(normalized));
          if (savedForUser === 'ur' || savedForUser === 'en') {
            setLangState(savedForUser);
            return;
          }
        } catch {
          // Ignore storage error
        }
        if (profileDefault === 'ur' || profileDefault === 'en') {
          setLangState(profileDefault);
          persistLanguage(profileDefault, normalized);
        }
      }
    },
    []
  );

  const isRtl = lang === 'ur';

  // Apply dir, lang, font class, and DOM translation bridge immediately with zero reload
  useEffect(() => {
    const html = document.documentElement;
    html.dir = isRtl ? 'rtl' : 'ltr';
    html.lang = lang;
    html.classList.toggle('lang-urdu', isRtl);
    applyDomLanguage(lang, document.body);
  }, [isRtl, lang]);

  const t = useCallback(
    (key: string, params?: TranslationParams): string => {
      const dict = APP_MESSAGES[lang] ?? APP_MESSAGES.en;
      let text = dict[key] ?? APP_MESSAGES.en[key] ?? key;
      if (params) {
        for (const [k, v] of Object.entries(params)) {
          text = text.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
        }
      }
      return text;
    },
    [lang]
  );

  const value = useMemo<LanguageContextValue>(
    () => ({ lang, isRtl, setLang, bindUserKey, t }),
    [bindUserKey, isRtl, lang, setLang, t]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return ctx;
}
