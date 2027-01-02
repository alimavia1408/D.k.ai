import { useEffect, useState } from 'react';
import { Check, Copy, Cpu, LogOut, ShieldAlert, Sparkles, Store, Trash2, X } from 'lucide-react';
import { SAAS_PLANS, resolvePlanTier } from '../config/plans';
import { ShopLogoUploader, isValidLogoDataUrl } from './ShopLogoUploader';
import { OfflineBackupPanel, type OfflineBackupPanelProps } from './OfflineBackupPanel';
import { AiEngineManager } from './AiEngineManager';
import { ModelSetupModal } from './ModelSetupModal';
import { fetchLocalAiStatus, type LocalAiStatus } from '../utils/localAiApi';
import { LanguageSwitcher } from './LanguageSwitcher';
import { ThemeSelectorCards } from './ThemeToggle';
import { useLanguage } from '../i18n/LanguageContext';
import {
  BUSINESS_TYPE_LABELS,
  CURRENCY_LABELS,
  LANGUAGE_LABELS,
  LIMITS,
  PRIMARY_BUSINESS_TYPES,
  type BusinessType,
  type CurrencyCode,
  type LanguageCode,
  type ShopProfile,
} from '../types';

export interface ShopProfileUpdatePayload {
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
  salesTaxRatePercent?: number;
  posServiceChargeEnabled?: boolean;
  posServiceChargeLabel?: string;
  posServiceChargePkr?: number;
  allowNegativeStock: boolean;
  receiptFooter: string;
  onboardingCompleted?: boolean;
  loyaltyEnabled?: boolean;
  loyaltyPointsPer100Pkr?: number;
  loyaltyPointValuePkr?: number;
}

export interface WorkspaceUsageCounts {
  products: number;
  customers: number;
  posSales: number;
  transactions: number;
  invoices: number;
  aiRecords: number;
}

interface SettingsViewProps {
  profile: ShopProfile | null;
  userEmail: string;
  workspaceId?: string;
  usageCounts?: WorkspaceUsageCounts;
  demoMode?: boolean;
  authToken?: string | null;
  offlinePanelProps?: OfflineBackupPanelProps;
  onSave: (updates: ShopProfileUpdatePayload) => Promise<void>;
  onSignOut: () => void;
  onDeleteAccount?: (currentPassword: string) => Promise<void>;
}

export function SettingsView({
  profile,
  userEmail,
  workspaceId,
  usageCounts,
  demoMode = false,
  authToken = null,
  offlinePanelProps,
  onSave,
  onSignOut,
  onDeleteAccount,
}: SettingsViewProps) {
  const [displayName, setDisplayName] = useState(profile?.displayName ?? '');
  const [shopName, setShopName] = useState(profile?.shopName ?? '');
  const [businessType, setBusinessType] = useState<BusinessType>(profile?.businessType ?? 'general');
  const [city, setCity] = useState(profile?.city ?? '');
  const [address, setAddress] = useState(profile?.address ?? '');
  const [phone, setPhone] = useState(profile?.phone ?? '');
  const [currency] = useState<CurrencyCode>(profile?.currency ?? 'PKR');
  const [defaultLanguage, setDefaultLanguage] = useState<LanguageCode>(
    profile?.defaultLanguage ?? 'en'
  );
  const [deliveryNote, setDeliveryNote] = useState(profile?.deliveryNote ?? '');
  const [ntnNumber, setNtnNumber] = useState(profile?.ntnNumber ?? '');
  const [logoDataUrl, setLogoDataUrl] = useState(profile?.logoDataUrl ?? '');
  const [taxRateInput, setTaxRateInput] = useState(String(profile?.taxRatePercent ?? 0));
  const [salesTaxRateInput, setSalesTaxRateInput] = useState(
    String(profile?.salesTaxRatePercent ?? 0)
  );
  const [posServiceChargeEnabled, setPosServiceChargeEnabled] = useState(
    Boolean(profile?.posServiceChargeEnabled)
  );
  const [posServiceChargeLabel, setPosServiceChargeLabel] = useState(
    profile?.posServiceChargeLabel || 'POS Service Charge'
  );
  const [posServiceChargeInput, setPosServiceChargeInput] = useState(
    String(profile?.posServiceChargePkr ?? 0)
  );
  const [allowNegativeStock, setAllowNegativeStock] = useState(Boolean(profile?.allowNegativeStock));
  const [receiptFooter, setReceiptFooter] = useState(
    profile?.receiptFooter ?? 'Thank you for shopping with us!'
  );
  const [loyaltyEnabled, setLoyaltyEnabled] = useState(Boolean(profile?.loyaltyEnabled));
  const [loyaltyEarnInput, setLoyaltyEarnInput] = useState(
    String(profile?.loyaltyPointsPer100Pkr ?? 1)
  );
  const [loyaltyValueInput, setLoyaltyValueInput] = useState(
    String(profile?.loyaltyPointValuePkr ?? 1)
  );

  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedWsId, setCopiedWsId] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.displayName);
      setShopName(profile.shopName);
      setBusinessType(profile.businessType);
      setCity(profile.city);
      setAddress(profile.address ?? '');
      setPhone(profile.phone);
      setDefaultLanguage(profile.defaultLanguage);
      setDeliveryNote(profile.deliveryNote);
      setNtnNumber(profile.ntnNumber ?? '');
      setLogoDataUrl(profile.logoDataUrl ?? '');
      setTaxRateInput(String(profile.taxRatePercent ?? 0));
      setSalesTaxRateInput(String(profile.salesTaxRatePercent ?? 0));
      setPosServiceChargeEnabled(Boolean(profile.posServiceChargeEnabled));
      setPosServiceChargeLabel(profile.posServiceChargeLabel || 'POS Service Charge');
      setPosServiceChargeInput(String(profile.posServiceChargePkr ?? 0));
      setAllowNegativeStock(Boolean(profile.allowNegativeStock));
      setReceiptFooter(profile.receiptFooter ?? 'Thank you for shopping with us!');
      setLoyaltyEnabled(Boolean(profile.loyaltyEnabled));
      setLoyaltyEarnInput(String(profile.loyaltyPointsPer100Pkr ?? 1));
      setLoyaltyValueInput(String(profile.loyaltyPointValuePkr ?? 1));
    }
  }, [profile]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavedNotice(false);
    const trimmedName = displayName.trim();
    const trimmedShop = shopName.trim();
    if (!trimmedName || !trimmedShop) {
      setError('Please enter both the owner name and shop name.');
      return;
    }
    const taxRate = Number(taxRateInput || 0);
    if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 50) {
      setError('GST rate must be between 0 and 50%.');
      return;
    }
    const salesTaxRate = Number(salesTaxRateInput || 0);
    if (!Number.isFinite(salesTaxRate) || salesTaxRate < 0 || salesTaxRate > 50) {
      setError('Sales Tax rate must be between 0 and 50%.');
      return;
    }
    const posServiceChargePkr = Number(posServiceChargeInput || 0);
    if (!Number.isFinite(posServiceChargePkr) || posServiceChargePkr < 0 || posServiceChargePkr > 10000) {
      setError('POS service charge must be between Rs. 0 and Rs. 10,000.');
      return;
    }

    const loyaltyEarn = Number(loyaltyEarnInput || 0);
    const loyaltyValue = Number(loyaltyValueInput || 0);
    if (!Number.isFinite(loyaltyEarn) || loyaltyEarn < 0 || loyaltyEarn > 50) {
      setError('Points earned per Rs. 100 must be between 0 and 50.');
      return;
    }
    if (!Number.isFinite(loyaltyValue) || loyaltyValue < 0 || loyaltyValue > 100) {
      setError('PKR value per redeemed point must be between 0 and 100.');
      return;
    }

    setSaving(true);
    try {
      await onSave({
        displayName: trimmedName.slice(0, LIMITS.displayNameMax),
        shopName: trimmedShop.slice(0, LIMITS.shopNameMax),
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
        salesTaxRatePercent: salesTaxRate,
        posServiceChargeEnabled,
        posServiceChargeLabel:
          posServiceChargeLabel.trim().slice(0, LIMITS.posServiceChargeLabelMax) ||
          'POS Service Charge',
        posServiceChargePkr,
        allowNegativeStock,
        receiptFooter: receiptFooter.trim().slice(0, LIMITS.receiptFooterMax),
        onboardingCompleted: true,
        loyaltyEnabled,
        loyaltyPointsPer100Pkr: loyaltyEarn,
        loyaltyPointValuePkr: loyaltyValue,
      });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save settings.');
    } finally {
      setSaving(false);
    }
  };

  // Preserve legacy business types if an existing account already selected one
  const isLegacyType =
    businessType === 'home_business' || businessType === 'instagram_seller';

  const profileFieldsCompleted = [
    Boolean(shopName.trim()),
    Boolean(displayName.trim()),
    Boolean(phone.trim()),
    Boolean(city.trim()),
    Boolean(address.trim()),
    isValidLogoDataUrl(logoDataUrl),
  ].filter(Boolean).length;
  const profilePercent = Math.round((profileFieldsCompleted / 6) * 100);

  return (
    <div className="max-w-6xl space-y-4">
      <div>
        <p className="text-[11px] font-semibold text-[#2563EB] dark:text-blue-400 tracking-wide">Configuration</p>
        <h1 className="font-display text-xl sm:text-2xl font-bold tracking-[-0.02em] text-[#0F172A] dark:text-white">
          Shop Profile &amp; Settings
        </h1>
        <p className="text-xs sm:text-sm text-[#64748B] dark:text-slate-400 mt-0.5">
          Update your shop profile, logo, currency, language, and invoice or POS receipt defaults.
        </p>
      </div>

      {/* Theme & Appearance (100% Offline Light / Dark / System Default) */}
      <ThemeSettingsCard />

      {/* Application Language (Instant EN/UR RTL Switcher) */}
      <ApplicationLanguageCard
        onLanguagePicked={(picked) => {
          setDefaultLanguage(picked);
        }}
      />

      {/* Shop Profile Summary Card */}
      <div className="arctic-card rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <div className="w-14 h-14 rounded-xl bg-[#EFF6FF] dark:bg-blue-500/15 border border-[#DBEAFE] dark:border-blue-500/30 flex items-center justify-center overflow-hidden shrink-0">
            {isValidLogoDataUrl(logoDataUrl) ? (
              <img
                src={logoDataUrl}
                alt={`${shopName || 'Shop'} logo`}
                className="w-full h-full object-contain p-1"
              />
            ) : (
              <Store className="w-6 h-6 text-[#2563EB] dark:text-blue-400" />
            )}
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-base font-bold text-[#0F172A] dark:text-white truncate">
              {shopName || 'My Shop'}
            </h2>
            <p className="text-xs text-[#475569] dark:text-slate-300 mt-0.5 truncate">
              {BUSINESS_TYPE_LABELS[businessType]}
              {displayName ? ` · Owner: ${displayName}` : ''}
            </p>
            <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5 truncate">
              {[city, phone, userEmail].filter(Boolean).join(' · ')}
            </p>
          </div>
        </div>

        <div className="sm:text-right shrink-0 w-full sm:w-44">
          <div className="flex items-center justify-between sm:justify-end gap-2 text-xs mb-1.5">
            <span className="text-[#64748B] dark:text-slate-400">Profile completeness</span>
            <span className="font-mono font-semibold text-[#2563EB] dark:text-blue-400 tabular-nums">
              {profilePercent}%
            </span>
          </div>
          <div className="h-1.5 w-full bg-[#E2E8F0] dark:bg-slate-700 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#2563EB] dark:bg-blue-500 rounded-full transition-all duration-300"
              style={{ width: `${profilePercent}%` }}
            />
          </div>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="arctic-card rounded-2xl p-5 sm:p-6 space-y-5">
        {/* Section 1: Shop Profile & Branding */}
        <div className="space-y-4">
          <div className="border-b border-[#E2E8F0] dark:border-slate-700/80 pb-2.5">
            <h2 className="font-display text-sm font-semibold text-[#0F172A] dark:text-white">Shop profile</h2>
            <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
              Appears on your dashboard, printed POS receipts, invoices, and AI-drafted ads.
            </p>
          </div>

          <ShopLogoUploader
            logoDataUrl={logoDataUrl}
            shopName={shopName}
            onChange={setLogoDataUrl}
            compact
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1.5">Owner name</label>
              <input
                type="text"
                required
                maxLength={LIMITS.displayNameMax}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="arctic-input w-full px-3.5 py-2.5 text-sm rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1.5">Shop name</label>
              <input
                type="text"
                required
                maxLength={LIMITS.shopNameMax}
                value={shopName}
                onChange={(e) => setShopName(e.target.value)}
                className="arctic-input w-full px-3.5 py-2.5 text-sm rounded-xl"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1.5">Business type</label>
              <select
                value={businessType}
                onChange={(e) => setBusinessType(e.target.value as BusinessType)}
                className="arctic-input w-full px-3 py-2.5 text-sm rounded-xl"
              >
                {PRIMARY_BUSINESS_TYPES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
                {isLegacyType && (
                  <option value={businessType}>{BUSINESS_TYPE_LABELS[businessType]}</option>
                )}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1.5">WhatsApp / Phone</label>
              <input
                type="text"
                maxLength={LIMITS.phoneMax}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0300-1234567"
                className="arctic-input w-full px-3.5 py-2.5 text-sm font-mono rounded-xl"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1.5">City</label>
              <input
                type="text"
                maxLength={LIMITS.cityMax}
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Lahore, Karachi, Islamabad..."
                className="arctic-input w-full px-3.5 py-2.5 text-sm rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1.5">
                Shop address <span className="text-[#94A3B8]">(optional)</span>
              </label>
              <input
                type="text"
                maxLength={LIMITS.addressMax}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Shop #12, Main Market..."
                className="arctic-input w-full px-3.5 py-2.5 text-sm rounded-xl"
              />
            </div>
          </div>
        </div>

        {/* Section 2: Business Settings & Invoice Details */}
        <div className="space-y-4">
          <div className="border-b border-[#E2E8F0] dark:border-slate-700/80 pb-2.5">
            <h2 className="font-display text-sm font-semibold text-[#0F172A] dark:text-slate-100">
              Business &amp; invoice details
            </h2>
            <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
              Controls currency, default language, tax registration, receipt text, and stock policy.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1.5">Currency</label>
              <select
                value={currency}
                disabled
                className="arctic-input w-full px-3 py-2.5 text-sm rounded-xl bg-[#F8FAFC] text-[#475569] dark:text-slate-300 cursor-not-allowed"
              >
                <option value="PKR">{CURRENCY_LABELS.PKR}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1.5">
                Default language
              </label>
              <select
                value={defaultLanguage}
                onChange={(e) => {
                  const next = e.target.value as LanguageCode;
                  setDefaultLanguage(next);
                  if (next === 'en' || next === 'ur') {
                    window.dispatchEvent(new CustomEvent('dukaanai:set-lang', { detail: next }));
                  }
                }}
                className="arctic-input w-full px-3 py-2.5 text-sm rounded-xl"
              >
                {(Object.keys(LANGUAGE_LABELS) as LanguageCode[]).map((k) => (
                  <option key={k} value={k}>
                    {LANGUAGE_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1.5">
                GST Rate (%)
              </label>
              <input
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
              <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1.5">
                Additional Sales Tax (%)
              </label>
              <input
                type="number"
                min={0}
                max={50}
                step="0.5"
                value={salesTaxRateInput}
                onChange={(e) => setSalesTaxRateInput(e.target.value)}
                className="arctic-input w-full px-3.5 py-2.5 text-sm font-mono rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1.5">
                NTN / Tax ID <span className="text-[#94A3B8]">(optional)</span>
              </label>
              <input
                type="text"
                maxLength={LIMITS.ntnNumberMax}
                value={ntnNumber}
                onChange={(e) => setNtnNumber(e.target.value)}
                placeholder="e.g., 1234567-8"
                className="arctic-input w-full px-3.5 py-2.5 text-sm font-mono rounded-xl"
              />
            </div>
          </div>

          <div className="rounded-xl bg-[#F8FAFC] dark:bg-slate-800/70 border border-[#E2E8F0] dark:border-slate-700/80 p-4 space-y-3">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={posServiceChargeEnabled}
                onChange={(e) => setPosServiceChargeEnabled(e.target.checked)}
                className="mt-0.5 accent-[#2563EB]"
              />
              <div>
                <p className="text-sm font-medium text-[#0F172A] dark:text-slate-100">
                  Enable configurable POS / FBR service charge
                </p>
                <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
                  Disabled by default. No tax or FBR charge is ever added automatically unless you enable and configure it here.
                </p>
              </div>
            </label>
            {posServiceChargeEnabled && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1">
                    Charge Label on Receipt
                  </label>
                  <input
                    type="text"
                    maxLength={LIMITS.posServiceChargeLabelMax}
                    value={posServiceChargeLabel}
                    onChange={(e) => setPosServiceChargeLabel(e.target.value)}
                    placeholder="POS Service Charge / FBR POS Fee"
                    className="arctic-input w-full px-3 py-2 text-xs rounded-xl bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1">
                    Fixed Fee per Bill (PKR)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={10000}
                    step="0.5"
                    value={posServiceChargeInput}
                    onChange={(e) => setPosServiceChargeInput(e.target.value)}
                    placeholder="0"
                    className="arctic-input w-full px-3 py-2 text-xs font-mono rounded-xl bg-white"
                  />
                </div>
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1.5">
              Default delivery / return policy
            </label>
            <textarea
              rows={2}
              maxLength={LIMITS.deliveryNoteMax}
              value={deliveryNote}
              onChange={(e) => setDeliveryNote(e.target.value)}
              className="arctic-input w-full px-3.5 py-2.5 text-sm rounded-xl resize-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1.5">
              Printed POS receipt &amp; invoice footer
            </label>
            <input
              type="text"
              maxLength={LIMITS.receiptFooterMax}
              value={receiptFooter}
              onChange={(e) => setReceiptFooter(e.target.value)}
              placeholder="Thank you for shopping with us! No return without receipt."
              className="arctic-input w-full px-3.5 py-2.5 text-sm rounded-xl"
            />
          </div>

          <label className="flex items-start gap-3 p-4 rounded-xl bg-[#F8FAFC] dark:bg-slate-800/70 border border-[#E2E8F0] dark:border-slate-700/80 hover:border-[#CBD5E1] transition-colors cursor-pointer">
            <input
              type="checkbox"
              checked={allowNegativeStock}
              onChange={(e) => setAllowNegativeStock(e.target.checked)}
              className="mt-0.5 accent-[#2563EB]"
            />
            <div>
              <p className="text-sm font-medium text-[#0F172A] dark:text-slate-100">Allow negative stock on manual inventory adjustments</p>
              <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
                POS checkout always prevents selling below zero stock. Enable this only if manual stock audits may go negative.
              </p>
            </div>
          </label>
        </div>

        {/* Section 3: Customer Loyalty Program */}
        <div className="space-y-4">
          <div className="border-b border-[#E2E8F0] dark:border-slate-700/80 pb-2.5">
            <h2 className="font-display text-sm font-semibold text-[#0F172A] dark:text-slate-100">
              Customer loyalty points
            </h2>
            <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
              Optional points awarded on confirmed POS checkouts linked to a saved customer.
            </p>
          </div>

          <label className="flex items-start gap-3 p-4 rounded-xl bg-[#F8FAFC] dark:bg-slate-800/70 border border-[#E2E8F0] dark:border-slate-700/80 hover:border-[#CBD5E1] transition-colors cursor-pointer">
            <input
              type="checkbox"
              checked={loyaltyEnabled}
              onChange={(e) => setLoyaltyEnabled(e.target.checked)}
              className="mt-0.5 accent-[#2563EB]"
            />
            <div>
              <p className="text-sm font-medium text-[#0F172A] dark:text-slate-100">Enable loyalty points rewards</p>
              <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
                Let returning buyers earn points and redeem them as discounts at POS checkout.
              </p>
            </div>
          </label>

          {loyaltyEnabled && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1.5">
                  Points earned per Rs. 100 spent
                </label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  step="0.5"
                  value={loyaltyEarnInput}
                  onChange={(e) => setLoyaltyEarnInput(e.target.value)}
                  className="arctic-input w-full px-3.5 py-2.5 text-sm font-mono rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1.5">
                  PKR discount value per 1 point
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  value={loyaltyValueInput}
                  onChange={(e) => setLoyaltyValueInput(e.target.value)}
                  className="arctic-input w-full px-3.5 py-2.5 text-sm font-mono rounded-xl"
                />
              </div>
            </div>
          )}
        </div>

        {error && (
          <p className="text-sm text-rose-700 bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 rounded-xl px-4 py-2.5">
            {error}
          </p>
        )}

        <div className="flex items-center justify-between gap-4 pt-2">
          <div className="text-xs font-medium text-emerald-700 flex items-center gap-1.5 h-5">
            {savedNotice && (
              <>
                <Check className="w-4 h-4" />
                Shop profile saved
              </>
            )}
          </div>
          <button
            type="submit"
            disabled={saving}
            className="arctic-btn-primary px-5 py-2.5 text-sm font-semibold disabled:opacity-60 rounded-xl"
          >
            {saving ? 'Saving...' : 'Save profile & settings'}
          </button>
        </div>
      </form>

      {/* Workspace & Future Plan Architecture */}
      <div className="arctic-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E2E8F0] dark:border-slate-700/80 pb-3">
          <div>
            <h2 className="font-display text-sm font-semibold text-[#0F172A] dark:text-slate-100">
              Workspace &amp; usage overview
            </h2>
            <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
              Your business records are isolated inside your private account workspace.
            </p>
          </div>
          {workspaceId && !demoMode && (
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(workspaceId);
                  setCopiedWsId(true);
                  setTimeout(() => setCopiedWsId(false), 2000);
                } catch {
                  // Clipboard unavailable
                }
              }}
              className="arctic-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-mono rounded-lg"
            >
              {copiedWsId ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  Copied ID
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-[#64748B] dark:text-slate-400" />
                  ID: {workspaceId.slice(0, 10)}...
                </>
              )}
            </button>
          )}
        </div>

        {usageCounts && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: 'Products', value: usageCounts.products },
              { label: 'Customers', value: usageCounts.customers },
              { label: 'Invoices', value: usageCounts.invoices },
              { label: 'POS Receipts', value: usageCounts.posSales },
            ].map((stat) => (
              <div
                key={stat.label}
                className="rounded-xl bg-[#F8FAFC] dark:bg-slate-800/70 border border-[#E2E8F0] dark:border-slate-700/80 px-3.5 py-3"
              >
                <p className="text-[11px] text-[#64748B] dark:text-slate-400">{stat.label}</p>
                <p className="font-mono text-lg font-semibold text-[#0F172A] dark:text-slate-100 tabular-nums mt-0.5">
                  {stat.value}
                </p>
              </div>
            ))}
          </div>
        )}

        <div className="rounded-xl bg-[#F8FAFC] dark:bg-slate-800/70 border border-[#E2E8F0] dark:border-slate-700/80 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#0F172A] dark:text-slate-100">
              {(() => {
                const tier = resolvePlanTier(profile);
                return tier
                  ? `Assigned plan: ${SAAS_PLANS[tier].name}`
                  : 'Subscription billing not active yet';
              })()}
            </p>
            <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
              All core features are currently open with no payment gateway or active charges. Free and Pro tier limits are prepared in configuration for a future launch.
            </p>
          </div>
        </div>
      </div>

      {/* Hybrid Offline, Sync & Backup Panel */}
      {offlinePanelProps && <OfflineBackupPanel {...offlinePanelProps} />}

      {/* Owner-only Local AI Engine Manager */}
      {!demoMode && authToken && <OwnerAiEngineSettingsCard authToken={authToken} />}

      {/* Signed-in Account */}
      <div className="arctic-card rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-[#0F172A] dark:text-slate-100">
            {demoMode ? 'Demo session' : 'Signed-in account'}
          </p>
          <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">{userEmail}</p>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          className="arctic-btn-secondary inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium rounded-xl whitespace-nowrap"
        >
          <LogOut className="w-4 h-4" />
          {demoMode ? 'Exit Demo Mode' : 'Sign out'}
        </button>
      </div>

      {/* Safe Account Deletion */}
      {!demoMode && onDeleteAccount && (
        <div className="rounded-2xl border border-rose-200 dark:border-rose-500/35 bg-[#FFFFFF] dark:bg-[#111827] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-rose-800 dark:text-rose-300 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              Delete account &amp; business workspace
            </p>
            <p className="text-xs text-[#64748B] dark:text-slate-400 mt-1 max-w-xl">
              Permanently deletes your profile, products, customers, manual ledger entries, invoices, and saved AI history, then removes your sign-in account. Immutable POS receipts and stock movement audit logs remain locked by database rules until purged by an admin.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setDeleteError(null);
              setDeleteConfirmText('');
              setDeletePassword('');
              setDeleteModalOpen(true);
            }}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/15 hover:bg-rose-100 dark:hover:bg-rose-500/25 border border-rose-200 dark:border-rose-500/35 rounded-xl whitespace-nowrap shrink-0 transition-colors"
          >
            <Trash2 className="w-4 h-4" />
            Delete account
          </button>
        </div>
      )}

      {/* Confirmation Modal */}
      {deleteModalOpen && onDeleteAccount && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 dark:bg-slate-950/70 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-account-title"
        >
          <div className="w-full max-w-md arctic-card bg-[#FFFFFF] dark:bg-[#111827] rounded-2xl p-6 space-y-4 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 id="delete-account-title" className="font-display text-base font-bold text-[#0F172A] dark:text-slate-100">
                  Confirm permanent account deletion
                </h3>
                <p className="text-xs text-[#64748B] dark:text-slate-400 mt-1">
                  Confirm your owner password before permanent deletion begins.
                </p>
              </div>
              <button
                type="button"
                onClick={() => !deletingAccount && setDeleteModalOpen(false)}
                className="p-1.5 text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white rounded-lg"
                aria-label="Close confirmation dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 p-3.5 text-xs text-rose-900 dark:text-rose-100 space-y-1.5">
              <p className="font-semibold">What will be deleted immediately:</p>
              <p>Shop profile, product catalog, customers, manual sales/expenses, invoices, saved AI records, and your login account.</p>
              <p className="text-rose-800 dark:text-rose-200 pt-1">
                Note: Immutable POS receipts and stock movement logs cannot be removed from the browser due to audit protection rules.
              </p>
            </div>

            <div>
              <label
                htmlFor="confirm-delete-input"
                className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1.5"
              >
                Type <span className="font-mono font-bold text-rose-700">DELETE</span> to confirm
              </label>
              <input
                id="confirm-delete-input"
                type="text"
                autoComplete="off"
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder="DELETE"
                className="arctic-input w-full px-3.5 py-2.5 text-sm font-mono rounded-xl"
              />
            </div>

            <div>
              <label
                htmlFor="confirm-delete-password"
                className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1.5"
              >
                Current owner password
              </label>
              <input
                id="confirm-delete-password"
                type="password"
                autoComplete="current-password"
                value={deletePassword}
                onChange={(e) => setDeletePassword(e.target.value)}
                placeholder="Enter your password"
                className="arctic-input w-full px-3.5 py-2.5 text-sm rounded-xl"
              />
            </div>

            {deleteError && (
              <p className="text-xs text-rose-700 bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 rounded-lg px-3 py-2">
                {deleteError}
              </p>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={deletingAccount}
                onClick={() => setDeleteModalOpen(false)}
                className="arctic-btn-secondary px-4 py-2 text-xs font-medium rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingAccount || deleteConfirmText !== 'DELETE' || !deletePassword}
                onClick={async () => {
                  setDeleteError(null);
                  setDeletingAccount(true);
                  try {
                    await onDeleteAccount(deletePassword);
                    setDeletePassword('');
                    setDeleteModalOpen(false);
                  } catch (err) {
                    setDeleteError(
                      err instanceof Error
                        ? err.message
                        : 'Could not delete account. Please try again.'
                    );
                  } finally {
                    setDeletingAccount(false);
                  }
                }}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-rose-600 hover:bg-rose-700 text-white disabled:opacity-50 transition-colors"
              >
                {deletingAccount ? 'Deleting...' : 'Permanently delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ThemeSettingsCard() {
  const { t } = useLanguage();

  return (
    <div
      className="arctic-card rounded-2xl p-4 sm:p-5 space-y-4"
      data-testid="settings-theme-card"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="font-display text-sm font-bold text-[#0F172A] dark:text-white">
            {t('theme.title')}
          </h2>
          <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5 max-w-2xl leading-relaxed">
            {t('theme.subtitle')}
          </p>
        </div>
      </div>
      <ThemeSelectorCards />
    </div>
  );
}

function ApplicationLanguageCard({
  onLanguagePicked,
}: {
  onLanguagePicked: (lang: 'en' | 'ur') => void;
}) {
  const { lang, setLang, t } = useLanguage();

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail;
      if (detail === 'en' || detail === 'ur') {
        setLang(detail);
      }
    };
    window.addEventListener('dukaanai:set-lang', handler);
    return () => window.removeEventListener('dukaanai:set-lang', handler);
  }, [setLang]);

  return (
    <div
      className="arctic-card rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-[#BFDBFE]/80 dark:border-blue-500/30 bg-gradient-to-r from-[#FFFFFF] via-[#F8FAFC] to-[#EFF6FF]/60 dark:from-[#111827] dark:via-[#111827] dark:to-[#172554]/50"
      data-testid="settings-language-card"
    >
      <div className="min-w-0">
        <h2 className="font-display text-sm font-bold text-[#0F172A] dark:text-white">
          {t('lang.cardTitle')}
        </h2>
        <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5 max-w-xl leading-relaxed">
          {t('lang.cardDesc')}
        </p>
        <p className="text-[11px] font-medium text-[#1D4ED8] dark:text-blue-400 mt-1.5">
          {t('lang.savedHint')}{' '}
          <span className="font-semibold">
            {lang === 'ur' ? t('lang.currentUr') : t('lang.currentEn')}
          </span>
        </p>
      </div>
      <LanguageSwitcher variant="light" onChange={onLanguagePicked} />
    </div>
  );
}

function OwnerAiEngineSettingsCard({ authToken }: { authToken: string }) {
  const [expanded, setExpanded] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [aiStatus, setAiStatus] = useState<LocalAiStatus | null>(null);

  useEffect(() => {
    let active = true;
    fetchLocalAiStatus(authToken)
      .then((status) => {
        if (active) setAiStatus(status);
      })
      .catch(() => {
        // Non-fatal: owner can expand the manager to inspect detailed diagnostics.
      });
    return () => {
      active = false;
    };
  }, [authToken]);

  const statusBadge = (() => {
    if (!aiStatus) return { label: 'Checking...', cls: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700' };
    switch (aiStatus.state) {
      case 'connected_api':
        return { label: 'Local Qwen API · Offline', cls: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/35' };
      case 'connected_online':
        return { label: 'Online AI · Active', cls: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300 border-indigo-200 dark:border-indigo-500/35' };
      case 'running':
        return { label: 'llama.cpp Running · Offline', cls: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/35' };
      case 'ready_unloaded':
        return { label: 'llama.cpp Ready (Standby)', cls: 'bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300 border-blue-200 dark:border-blue-500/35' };
      case 'loading':
        return { label: 'Starting Engine...', cls: 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300 border-amber-200 dark:border-amber-500/35' };
      default:
        return aiStatus.needsModelSetup
          ? { label: 'Model Setup Needed', cls: 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300 border-amber-200 dark:border-amber-500/35' }
          : { label: 'No Engine Ready', cls: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700' };
    }
  })();

  return (
    <div className="space-y-4" data-testid="settings-ai-engine-section">
      <div className="arctic-card rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Cpu className="w-4 h-4 text-[#1D4ED8] dark:text-blue-400 shrink-0" />
            <h2 className="font-display text-sm font-bold text-[#0F172A] dark:text-white">
              AI Engine Manager (Local llama.cpp &amp; Qwen)
            </h2>
            <span className={`inline-flex items-center px-2 py-0.5 text-[11px] font-semibold rounded-md border ${statusBadge.cls}`}>
              {statusBadge.label}
            </span>
          </div>
          <p className="text-xs text-[#64748B] dark:text-slate-400 mt-1 max-w-2xl leading-relaxed">
            Configure Automatic / Local / Online modes, download verified Qwen GGUF models into persistent app storage, inspect RAM/disk compatibility, start or restart llama.cpp, and review engine logs.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setSetupOpen(true)}
            className="arctic-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#1D4ED8] dark:text-blue-400" />
            Setup Model
          </button>
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="arctic-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl whitespace-nowrap"
          >
            <Cpu className="w-3.5 h-3.5" />
            {expanded ? 'Hide Manager' : 'Manage Engine'}
          </button>
        </div>
      </div>

      {expanded && (
        <AiEngineManager
          authToken={authToken}
          aiStatus={aiStatus}
          onStatusChange={setAiStatus}
          onOpenSetupWizard={() => setSetupOpen(true)}
          onClose={() => setExpanded(false)}
        />
      )}

      {setupOpen && (
        <ModelSetupModal
          authToken={authToken}
          initialStatus={aiStatus}
          onClose={() => setSetupOpen(false)}
          onInstalled={(nextStatus) => {
            setAiStatus(nextStatus);
            setSetupOpen(false);
          }}
          onOpenManualSettings={() => {
            setSetupOpen(false);
            setExpanded(true);
          }}
        />
      )}
    </div>
  );
}

