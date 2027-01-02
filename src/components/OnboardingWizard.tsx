import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  LogOut,
  ReceiptText,
  Shirt,
  ShoppingBasket,
  Smartphone,
  Sparkles,
  Store,
  Tag,
} from 'lucide-react';
import { ShopLogoUploader, isValidLogoDataUrl } from './ShopLogoUploader';
import {
  BUSINESS_TYPE_LABELS,
  CURRENCY_LABELS,
  LANGUAGE_LABELS,
  LIMITS,
  PRIMARY_BUSINESS_TYPES,
  type BusinessType,
  type CurrencyCode,
  type LanguageCode,
} from '../types';

export interface OnboardingPayload {
  displayName: string;
  shopName: string;
  businessType: BusinessType;
  city: string;
  address: string;
  phone: string;
  currency: CurrencyCode;
  defaultLanguage: LanguageCode;
  deliveryNote: string;
  ntnNumber: string;
  logoDataUrl: string;
  taxRatePercent: number;
  allowNegativeStock: boolean;
  receiptFooter: string;
  onboardingCompleted: boolean;
}

interface OnboardingWizardProps {
  initialOwnerName: string;
  userEmail: string;
  onComplete: (payload: OnboardingPayload) => Promise<void>;
  onTryDemo?: () => void;
  onSignOut: () => void;
}

const STEPS = [
  { id: 1, title: 'Shop details', subtitle: 'Name, type & contact info' },
  { id: 2, title: 'Shop logo', subtitle: 'Optional branding for bills' },
  { id: 3, title: 'Preferences', subtitle: 'Currency, language & invoices' },
] as const;

const TYPE_ICONS: Record<string, typeof Store> = {
  grocery: ShoppingBasket,
  clothing: Shirt,
  mobile: Smartphone,
  general: Store,
  other: Tag,
};

export function OnboardingWizard({
  initialOwnerName,
  userEmail,
  onComplete,
  onTryDemo,
  onSignOut,
}: OnboardingWizardProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Step 1: Shop Identity & Contact
  const [shopName, setShopName] = useState('');
  const [businessType, setBusinessType] = useState<BusinessType>('grocery');
  const [displayName, setDisplayName] = useState(
    initialOwnerName.slice(0, LIMITS.displayNameMax)
  );
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [address, setAddress] = useState('');

  // Step 2: Logo
  const [logoDataUrl, setLogoDataUrl] = useState('');

  // Step 3: Business & Invoice Preferences
  const [currency] = useState<CurrencyCode>('PKR');
  const [defaultLanguage, setDefaultLanguage] = useState<LanguageCode>('en');
  const [taxRateInput, setTaxRateInput] = useState('0');
  const [ntnNumber, setNtnNumber] = useState('');
  const [deliveryNote, setDeliveryNote] = useState(
    'Cash on Delivery available across Pakistan.'
  );
  const [receiptFooter, setReceiptFooter] = useState(
    'Thank you for shopping with us!'
  );

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const validateStep1 = (): boolean => {
    if (!shopName.trim()) {
      setError('Please enter your shop name to continue.');
      return false;
    }
    if (!displayName.trim()) {
      setError('Please enter the owner name to continue.');
      return false;
    }
    setError(null);
    return true;
  };

  const handleNext = () => {
    setError(null);
    if (step === 1) {
      if (!validateStep1()) return;
      setStep(2);
    } else if (step === 2) {
      setStep(3);
    }
  };

  const handleBack = () => {
    setError(null);
    if (step === 2) setStep(1);
    else if (step === 3) setStep(2);
  };

  const handleFinish = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!validateStep1()) {
      setStep(1);
      return;
    }
    const taxRate = Number(taxRateInput || 0);
    if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 50) {
      setError('Tax rate must be between 0% and 50%.');
      setStep(3);
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      await onComplete({
        displayName: displayName.trim().slice(0, LIMITS.displayNameMax),
        shopName: shopName.trim().slice(0, LIMITS.shopNameMax),
        businessType,
        city: city.trim().slice(0, LIMITS.cityMax),
        address: address.trim().slice(0, LIMITS.addressMax),
        phone: phone.trim().slice(0, LIMITS.phoneMax),
        currency,
        defaultLanguage,
        deliveryNote: deliveryNote.trim().slice(0, LIMITS.deliveryNoteMax),
        ntnNumber: ntnNumber.trim().slice(0, LIMITS.ntnNumberMax),
        logoDataUrl: isValidLogoDataUrl(logoDataUrl) ? logoDataUrl : '',
        taxRatePercent: taxRate,
        allowNegativeStock: false,
        receiptFooter: receiptFooter.trim().slice(0, LIMITS.receiptFooterMax),
        onboardingCompleted: true,
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not save your shop profile. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#0F172A] text-[#1E293B] dark:text-slate-100 flex flex-col">
      {/* Minimal Top Header */}
      <header className="bg-[#FFFFFF] dark:bg-[#111827] border-b border-[#E2E8F0] dark:border-slate-700/80 px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <span className="font-display text-lg font-bold tracking-[-0.02em] text-[#0F172A] dark:text-slate-100 shrink-0">
            Dukaan<span className="text-[#2563EB] dark:text-blue-400">AI</span>
          </span>
          <span className="text-[#CBD5E1] hidden sm:inline" aria-hidden="true">
            /
          </span>
          <span className="text-xs font-medium text-[#64748B] dark:text-slate-400 truncate hidden sm:inline">
            Shop setup
          </span>
        </div>

        <div className="flex items-center gap-2.5 min-w-0">
          <span className="text-xs text-[#64748B] dark:text-slate-400 truncate hidden md:inline">
            {userEmail}
          </span>
          {onTryDemo && (
            <button
              type="button"
              onClick={onTryDemo}
              className="arctic-btn-secondary px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0"
            >
              Preview demo
            </button>
          )}
          <button
            type="button"
            onClick={onSignOut}
            className="arctic-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign out
          </button>
        </div>
      </header>

      <main className="flex-1 flex flex-col items-center justify-center px-4 sm:px-6 py-8 sm:py-12">
        <div className="w-full max-w-3xl space-y-6">
          {/* Welcome Intro */}
          <div className="text-center max-w-xl mx-auto">
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2563EB] dark:text-blue-400 tracking-wide">
              <Sparkles className="w-3.5 h-3.5" />
              First-time setup · Takes under 1 minute
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-[-0.02em] text-[#0F172A] dark:text-slate-100 mt-2">
              Let&apos;s set up your shop
            </h1>
            <p className="text-sm text-[#64748B] dark:text-slate-400 mt-1.5">
              Personalize your dashboard, POS receipts, and invoices. Everything saves securely to your account and can be updated anytime in Settings.
            </p>
          </div>

          {/* Stepper */}
          <div
            aria-label="Setup steps"
            className="grid grid-cols-3 gap-2 sm:gap-3"
          >
            {STEPS.map((s) => {
              const isDone = step > s.id;
              const isActive = step === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    if (s.id === 1) {
                      setError(null);
                      setStep(1);
                    } else if (s.id < step || validateStep1()) {
                      setStep(s.id);
                    }
                  }}
                  className={`text-left p-3 sm:p-3.5 rounded-xl border transition-all ${
                    isActive
                      ? 'bg-[#FFFFFF] dark:bg-[#111827] border-[#2563EB] shadow-sm'
                      : isDone
                        ? 'bg-[#EFF6FF]/60 dark:bg-blue-500/15 border-[#BFDBFE] dark:border-blue-500/35'
                        : 'bg-[#FFFFFF]/70 dark:bg-[#111827]/70 border-[#E2E8F0] dark:border-slate-700/80'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`w-6 h-6 rounded-full text-xs font-semibold flex items-center justify-center shrink-0 ${
                        isDone
                          ? 'bg-[#2563EB] text-white'
                          : isActive
                            ? 'bg-[#EFF6FF] dark:bg-blue-500/15 text-[#2563EB] dark:text-blue-400 border border-[#BFDBFE] dark:border-blue-500/35'
                            : 'bg-[#F1F5F9] dark:bg-slate-800/80 text-[#64748B] dark:text-slate-400'
                      }`}
                    >
                      {isDone ? <Check className="w-3.5 h-3.5" /> : s.id}
                    </span>
                    <span
                      className={`text-xs sm:text-sm font-semibold truncate ${
                        isActive || isDone ? 'text-[#0F172A] dark:text-slate-100' : 'text-[#64748B] dark:text-slate-400'
                      }`}
                    >
                      {s.title}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#64748B] dark:text-slate-400 mt-1 pl-8 hidden sm:block truncate">
                    {s.subtitle}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Main Step Card */}
          <form
            onSubmit={handleFinish}
            className="arctic-card rounded-2xl p-5 sm:p-8 space-y-6"
          >
            <AnimatePresence mode="wait">
              {step === 1 && (
                <motion.div
                  key="step-1"
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -10 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  className="space-y-6"
                >
                  <div>
                    <h2 className="font-display text-base font-semibold text-[#0F172A] dark:text-slate-100">
                      Tell us about your business
                    </h2>
                    <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
                      These details personalize your dashboard and appear on customer bills.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="onboard-shop-name"
                        className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1.5"
                      >
                        Shop name <span className="text-rose-600">*</span>
                      </label>
                      <input
                        id="onboard-shop-name"
                        type="text"
                        required
                        maxLength={LIMITS.shopNameMax}
                        value={shopName}
                        onChange={(e) => setShopName(e.target.value)}
                        placeholder="e.g., Al-Noor Kiryana Store"
                        className="arctic-input w-full px-3.5 py-2.5 text-sm rounded-xl"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="onboard-owner-name"
                        className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1.5"
                      >
                        Owner name <span className="text-rose-600">*</span>
                      </label>
                      <input
                        id="onboard-owner-name"
                        type="text"
                        required
                        maxLength={LIMITS.displayNameMax}
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="e.g., Muhammad Ali"
                        className="arctic-input w-full px-3.5 py-2.5 text-sm rounded-xl"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <p className="text-xs font-medium text-[#475569] dark:text-slate-300">
                      Business type <span className="text-rose-600">*</span>
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {PRIMARY_BUSINESS_TYPES.map((type) => {
                        const Icon = TYPE_ICONS[type.id] || Store;
                        const selected = businessType === type.id;
                        return (
                          <button
                            key={type.id}
                            type="button"
                            onClick={() => setBusinessType(type.id)}
                            className={`text-left p-3.5 rounded-xl border transition-all flex items-start gap-3 ${
                              selected
                                ? 'bg-[#EFF6FF] dark:bg-blue-500/15 border-[#2563EB] text-[#0F172A] dark:text-slate-100'
                                : 'bg-[#FFFFFF] dark:bg-[#111827] border-[#E2E8F0] dark:border-slate-700/80 hover:border-[#CBD5E1] dark:hover:border-slate-600 hover:bg-[#F8FAFC] dark:hover:bg-slate-800'
                            }`}
                          >
                            <span
                              className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                                selected
                                  ? 'bg-[#2563EB] text-white'
                                  : 'bg-[#F8FAFC] dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-slate-700/80 text-[#475569] dark:text-slate-300'
                              }`}
                            >
                              <Icon className="w-4 h-4" />
                            </span>
                            <span className="min-w-0">
                              <span className="block text-sm font-semibold text-[#0F172A] dark:text-slate-100">
                                {type.label}
                              </span>
                              <span className="block text-[11px] text-[#64748B] dark:text-slate-400 mt-0.5 leading-snug">
                                {type.hint}
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="onboard-phone"
                        className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1.5"
                      >
                        Phone / WhatsApp
                      </label>
                      <input
                        id="onboard-phone"
                        type="tel"
                        maxLength={LIMITS.phoneMax}
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="0300-1234567"
                        className="arctic-input w-full px-3.5 py-2.5 text-sm font-mono rounded-xl"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="onboard-city"
                        className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1.5"
                      >
                        City
                      </label>
                      <input
                        id="onboard-city"
                        type="text"
                        maxLength={LIMITS.cityMax}
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        placeholder="Lahore, Karachi, Islamabad..."
                        className="arctic-input w-full px-3.5 py-2.5 text-sm rounded-xl"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="onboard-address"
                      className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1.5"
                    >
                      Shop address <span className="text-[#94A3B8]">(optional)</span>
                    </label>
                    <input
                      id="onboard-address"
                      type="text"
                      maxLength={LIMITS.addressMax}
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="Shop #12, Main Market, Gulberg..."
                      className="arctic-input w-full px-3.5 py-2.5 text-sm rounded-xl"
                    />
                  </div>
                </motion.div>
              )}

              {step === 2 && (
                <motion.div
                  key="step-2"
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -10 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  className="space-y-6"
                >
                  <div>
                    <h2 className="font-display text-base font-semibold text-[#0F172A] dark:text-slate-100">
                      Add your shop logo
                    </h2>
                    <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
                      Optional — your logo appears on your sidebar, dashboard header, POS receipts, and printed invoices.
                    </p>
                  </div>

                  <ShopLogoUploader
                    logoDataUrl={logoDataUrl}
                    shopName={shopName}
                    onChange={setLogoDataUrl}
                  />

                  {/* Live Brand Header Preview */}
                  <div className="rounded-xl border border-[#E2E8F0] dark:border-slate-700/80 bg-[#FFFFFF] dark:bg-[#111827] p-4 space-y-2">
                    <p className="text-[11px] font-semibold text-[#64748B] dark:text-slate-400 uppercase tracking-wider">
                      Live receipt &amp; invoice header preview
                    </p>
                    <div className="flex items-center gap-3.5 pt-1">
                      <div className="w-12 h-12 rounded-xl bg-[#EFF6FF] dark:bg-blue-500/15 border border-[#DBEAFE] dark:border-blue-500/30 flex items-center justify-center overflow-hidden shrink-0">
                        {isValidLogoDataUrl(logoDataUrl) ? (
                          <img
                            src={logoDataUrl}
                            alt="Logo preview"
                            className="w-full h-full object-contain p-0.5"
                          />
                        ) : (
                          <span className="font-display text-sm font-bold text-[#2563EB] dark:text-blue-400">
                            {(shopName || 'DS').slice(0, 2).toUpperCase()}
                          </span>
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="font-display text-base font-bold text-[#0F172A] dark:text-slate-100 truncate">
                          {shopName || 'Your Shop Name'}
                        </p>
                        <p className="text-xs text-[#64748B] dark:text-slate-400 truncate">
                          {[BUSINESS_TYPE_LABELS[businessType], city, phone]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}

              {step === 3 && (
                <motion.div
                  key="step-3"
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -10 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  className="space-y-6"
                >
                  <div>
                    <h2 className="font-display text-base font-semibold text-[#0F172A] dark:text-slate-100">
                      Business &amp; invoice preferences
                    </h2>
                    <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
                      Set your default currency, preferred language, and bill footer text.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="onboard-currency"
                        className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1.5"
                      >
                        Currency
                      </label>
                      <select
                        id="onboard-currency"
                        value={currency}
                        disabled
                        className="arctic-input w-full px-3 py-2.5 text-sm rounded-xl bg-[#F8FAFC] dark:bg-[#0F172A] text-[#475569] dark:text-slate-300 cursor-not-allowed"
                      >
                        <option value="PKR">{CURRENCY_LABELS.PKR}</option>
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="onboard-language"
                        className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1.5"
                      >
                        Default language
                      </label>
                      <select
                        id="onboard-language"
                        value={defaultLanguage}
                        onChange={(e) =>
                          setDefaultLanguage(e.target.value as LanguageCode)
                        }
                        className="arctic-input w-full px-3 py-2.5 text-sm rounded-xl"
                      >
                        {(Object.keys(LANGUAGE_LABELS) as LanguageCode[]).map((code) => (
                          <option key={code} value={code}>
                            {LANGUAGE_LABELS[code]}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="onboard-tax"
                        className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1.5"
                      >
                        Default tax rate (%) <span className="text-[#94A3B8]">(optional)</span>
                      </label>
                      <input
                        id="onboard-tax"
                        type="number"
                        min={0}
                        max={50}
                        step="0.5"
                        value={taxRateInput}
                        onChange={(e) => setTaxRateInput(e.target.value)}
                        className="arctic-input w-full px-3.5 py-2.5 text-sm font-mono rounded-xl"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="onboard-ntn"
                        className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1.5"
                      >
                        NTN / Tax ID <span className="text-[#94A3B8]">(optional)</span>
                      </label>
                      <input
                        id="onboard-ntn"
                        type="text"
                        maxLength={LIMITS.ntnNumberMax}
                        value={ntnNumber}
                        onChange={(e) => setNtnNumber(e.target.value)}
                        placeholder="e.g., 1234567-8"
                        className="arctic-input w-full px-3.5 py-2.5 text-sm font-mono rounded-xl"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="onboard-delivery"
                      className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1.5"
                    >
                      Default delivery / return policy
                    </label>
                    <textarea
                      id="onboard-delivery"
                      rows={2}
                      maxLength={LIMITS.deliveryNoteMax}
                      value={deliveryNote}
                      onChange={(e) => setDeliveryNote(e.target.value)}
                      className="arctic-input w-full px-3.5 py-2.5 text-sm rounded-xl resize-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="onboard-footer"
                      className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1.5"
                    >
                      Receipt &amp; invoice footer note
                    </label>
                    <input
                      id="onboard-footer"
                      type="text"
                      maxLength={LIMITS.receiptFooterMax}
                      value={receiptFooter}
                      onChange={(e) => setReceiptFooter(e.target.value)}
                      placeholder="Thank you for shopping with us!"
                      className="arctic-input w-full px-3.5 py-2.5 text-sm rounded-xl"
                    />
                  </div>

                  {/* Summary Preview */}
                  <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-slate-700/80 p-4 flex items-start gap-3">
                    <span className="w-9 h-9 rounded-lg bg-[#FFFFFF] dark:bg-[#111827] border border-[#E2E8F0] dark:border-slate-700/80 flex items-center justify-center shrink-0">
                      <ReceiptText className="w-4 h-4 text-[#2563EB] dark:text-blue-400" />
                    </span>
                    <div className="min-w-0 text-xs text-[#475569] dark:text-slate-300 space-y-1">
                      <p className="font-semibold text-[#0F172A] dark:text-slate-100">
                        Ready to launch {shopName || 'your shop'}
                      </p>
                      <p className="truncate">
                        {BUSINESS_TYPE_LABELS[businessType]} · Owner: {displayName || '—'} ·{' '}
                        {CURRENCY_LABELS[currency].split(' — ')[0]} ·{' '}
                        {LANGUAGE_LABELS[defaultLanguage]}
                      </p>
                      {(address || city || phone || ntnNumber) && (
                        <p className="text-[#64748B] dark:text-slate-400 truncate">
                          {[address, city, phone, ntnNumber ? `NTN: ${ntnNumber}` : '']
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      )}
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {error && (
              <p className="text-sm text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 rounded-xl px-4 py-2.5">
                {error}
              </p>
            )}

            {/* Navigation Buttons */}
            <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#E2E8F0] dark:border-slate-700/80">
              <div>
                {step > 1 && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleBack}
                    className="arctic-btn-secondary inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-xl"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    Back
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2.5">
                {step === 2 && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => setStep(3)}
                    className="text-xs font-medium text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white px-3 py-2 rounded-lg transition-colors"
                  >
                    Skip for now
                  </button>
                )}

                {step < 3 ? (
                  <button
                    type="button"
                    onClick={handleNext}
                    className="arctic-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-xl"
                  >
                    Continue
                    <ArrowRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={submitting}
                    className="arctic-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-xl disabled:opacity-60"
                  >
                    <Check className="w-4 h-4" />
                    {submitting ? 'Setting up...' : 'Finish & open dashboard'}
                  </button>
                )}
              </div>
            </div>
          </form>
        </div>
      </main>
    </div>
  );
}
