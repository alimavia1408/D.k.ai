import { Globe } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';

interface LanguageSwitcherProps {
  variant?: 'light' | 'dark' | 'compact';
  onChange?: (lang: 'en' | 'ur') => void;
  className?: string;
}

export function LanguageSwitcher({
  variant = 'light',
  onChange,
  className = '',
}: LanguageSwitcherProps) {
  const { lang, setLang } = useLanguage();

  const handleSelect = (next: 'en' | 'ur') => {
    if (next === lang) return;
    setLang(next);
    onChange?.(next);
  };

  if (variant === 'dark') {
    return (
      <div
        role="group"
        aria-label="Language switcher"
        data-testid="language-switcher"
        data-no-translate
        className={`inline-flex items-center p-0.5 rounded-lg bg-white/10 border border-white/15 shrink-0 ${className}`}
      >
        <button
          type="button"
          onClick={() => handleSelect('en')}
          className={`px-2 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
            lang === 'en'
              ? 'bg-white text-[#0F172A] shadow-sm'
              : 'text-slate-200 hover:text-white'
          }`}
        >
          EN
        </button>
        <button
          type="button"
          onClick={() => handleSelect('ur')}
          className={`px-2 py-1 text-[11px] font-urdu font-semibold rounded-md transition-colors leading-none cursor-pointer ${
            lang === 'ur'
              ? 'bg-white text-[#0F172A] shadow-sm'
              : 'text-slate-200 hover:text-white'
          }`}
        >
          اردو
        </button>
      </div>
    );
  }

  if (variant === 'compact') {
    return (
      <div
        role="group"
        aria-label="Language switcher"
        data-testid="language-switcher"
        data-no-translate
        className={`inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[#F1F5F9] border border-[#E2E8F0] shrink-0 ${className}`}
      >
        <button
          type="button"
          onClick={() => handleSelect('en')}
          className={`px-2 py-1 text-[11px] font-semibold rounded-md transition-all cursor-pointer ${
            lang === 'en'
              ? 'bg-white text-[#0F172A] shadow-sm border border-[#CBD5E1]/70'
              : 'text-[#64748B] hover:text-[#0F172A]'
          }`}
        >
          EN
        </button>
        <button
          type="button"
          onClick={() => handleSelect('ur')}
          className={`px-2 py-1 text-[11px] font-urdu font-semibold rounded-md leading-none transition-all cursor-pointer ${
            lang === 'ur'
              ? 'bg-white text-[#0F172A] shadow-sm border border-[#CBD5E1]/70'
              : 'text-[#64748B] hover:text-[#0F172A]'
          }`}
        >
          اردو
        </button>
      </div>
    );
  }

  return (
    <div
      role="group"
      aria-label="Language switcher"
      data-testid="language-switcher"
      data-no-translate
      className={`inline-flex items-center gap-1 p-1 rounded-xl bg-[#F8FAFC] border border-[#CBD5E1] shrink-0 ${className}`}
    >
      <Globe className="w-3.5 h-3.5 text-[#64748B] mx-1 shrink-0" />
      <button
        type="button"
        onClick={() => handleSelect('en')}
        className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
          lang === 'en'
            ? 'bg-[#2563EB] text-white shadow-sm'
            : 'text-[#475569] hover:text-[#0F172A] hover:bg-white'
        }`}
      >
        English
      </button>
      <button
        type="button"
        onClick={() => handleSelect('ur')}
        className={`px-2.5 py-1 text-xs font-urdu font-semibold rounded-lg leading-tight transition-all cursor-pointer ${
          lang === 'ur'
            ? 'bg-[#2563EB] text-white shadow-sm'
            : 'text-[#475569] hover:text-[#0F172A] hover:bg-white'
        }`}
      >
        اردو
      </button>
    </div>
  );
}
