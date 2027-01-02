import React from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import { type ThemePreference, useTheme } from '../theme/ThemeContext';
import { useLanguage } from '../i18n/LanguageContext';

interface ThemeToggleProps {
  variant?: 'compact' | 'light' | 'dark';
  showLabel?: boolean;
  className?: string;
}

export const ThemeToggle: React.FC<ThemeToggleProps> = ({
  variant = 'light',
  showLabel = false,
  className = '',
}) => {
  const { isDark, preference, toggleTheme } = useTheme();
  const { t } = useLanguage();

  const label = isDark ? t('theme.switchToLight') : t('theme.switchToDark');
  const shortText = isDark ? t('theme.darkShort') : t('theme.lightShort');

  const baseStyles =
    variant === 'dark'
      ? 'bg-white/10 hover:bg-white/20 text-slate-100 border border-white/15'
      : variant === 'compact'
        ? 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200/80 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-100 dark:border-slate-700'
        : 'bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 shadow-xs dark:bg-slate-800/90 dark:hover:bg-slate-700 dark:text-slate-100 dark:border-slate-700';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      title={`${label}${preference === 'system' ? ` (${t('theme.systemDefault')})` : ''}`}
      aria-label={label}
      aria-pressed={isDark}
      data-testid="theme-toggle-btn"
      className={`inline-flex items-center justify-center gap-1.5 rounded-xl font-semibold transition-all active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 shrink-0 cursor-pointer ${
        showLabel ? 'px-3 h-9 text-xs' : variant === 'compact' ? 'w-8 h-8' : 'w-9 h-9'
      } ${baseStyles} ${className}`}
    >
      {isDark ? (
        <Sun className="w-4 h-4 text-amber-400 shrink-0" />
      ) : (
        <Moon className="w-4 h-4 text-indigo-600 dark:text-indigo-300 shrink-0" />
      )}
      {showLabel && <span className="whitespace-nowrap">{shortText}</span>}
    </button>
  );
};

interface ThemeOption {
  value: ThemePreference;
  labelKey: string;
  descKey: string;
  Icon: React.FC<{ className?: string }>;
  previewClass: string;
}

const THEME_OPTIONS: ThemeOption[] = [
  {
    value: 'light',
    labelKey: 'theme.lightMode',
    descKey: 'theme.lightDesc',
    Icon: Sun,
    previewClass: 'bg-gradient-to-br from-[#F3F6FC] via-white to-[#EFF6FF] border-slate-200',
  },
  {
    value: 'dark',
    labelKey: 'theme.darkMode',
    descKey: 'theme.darkDesc',
    Icon: Moon,
    previewClass: 'bg-gradient-to-br from-[#0B1120] via-[#111827] to-[#1E293B] border-slate-700',
  },
  {
    value: 'system',
    labelKey: 'theme.systemDefault',
    descKey: 'theme.systemDesc',
    Icon: Monitor,
    previewClass:
      'bg-[linear-gradient(135deg,#F3F6FC_0%,#F3F6FC_49%,#0B1120_51%,#111827_100%)] border-slate-300 dark:border-slate-600',
  },
];

export const ThemeSelectorCards: React.FC = () => {
  const { preference, resolvedTheme, setPreference } = useTheme();
  const { t } = useLanguage();

  return (
    <div
      className="grid grid-cols-1 sm:grid-cols-3 gap-3.5"
      role="radiogroup"
      aria-label={t('theme.title')}
    >
      {THEME_OPTIONS.map(({ value, labelKey, descKey, Icon, previewClass }) => {
        const active = preference === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={active}
            data-testid={`theme-option-${value}`}
            onClick={() => setPreference(value)}
            className={`group text-left rounded-2xl border p-4 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 cursor-pointer ${
              active
                ? 'border-blue-500 bg-blue-50/70 shadow-sm ring-1 ring-blue-500/30 dark:bg-blue-500/15 dark:border-blue-400'
                : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70 dark:border-slate-700/80 dark:bg-[#0F172A] dark:hover:border-slate-600 dark:hover:bg-[#162033]'
            }`}
          >
            <div
              className={`h-16 w-full rounded-xl border mb-3 p-2.5 flex flex-col justify-between overflow-hidden ${previewClass}`}
            >
              <div className="flex items-center justify-between">
                <span
                  className={`w-8 h-1.5 rounded-full ${
                    value === 'dark' ? 'bg-blue-400/80' : 'bg-blue-500/80'
                  }`}
                />
                <div className="flex items-center gap-1">
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      value === 'dark' ? 'bg-slate-500' : 'bg-slate-300'
                    }`}
                  />
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      value === 'dark' ? 'bg-teal-400' : 'bg-teal-500'
                    }`}
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                <span
                  className={`h-4 rounded ${
                    value === 'dark'
                      ? 'bg-slate-800 border border-slate-700'
                      : 'bg-white border border-slate-200'
                  }`}
                />
                <span
                  className={`h-4 rounded ${
                    value === 'dark'
                      ? 'bg-slate-800 border border-slate-700'
                      : 'bg-white border border-slate-200'
                  }`}
                />
                <span
                  className={`h-4 rounded ${
                    value === 'dark'
                      ? 'bg-indigo-500/30 border border-indigo-400/30'
                      : 'bg-indigo-100 border border-indigo-200'
                  }`}
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 mb-1">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                    active
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 text-slate-600 group-hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:group-hover:bg-slate-700'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </span>
                <span className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                  {t(labelKey)}
                </span>
              </div>
              <span
                className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
                  active
                    ? 'border-blue-600 bg-blue-600 dark:border-blue-400 dark:bg-blue-400'
                    : 'border-slate-300 dark:border-slate-600'
                }`}
              >
                {active && <span className="w-1.5 h-1.5 rounded-full bg-white dark:bg-slate-950" />}
              </span>
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {t(descKey)}
            </p>

            {value === 'system' && active && (
              <p className="mt-2 text-[11px] font-semibold text-blue-700 dark:text-blue-300">
                {t('theme.currentlyActive')}:{' '}
                {resolvedTheme === 'dark' ? t('theme.darkMode') : t('theme.lightMode')}
              </p>
            )}
          </button>
        );
      })}
    </div>
  );
};
