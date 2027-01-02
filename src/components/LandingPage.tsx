import { useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  BarChart3,
  Bot,
  Boxes,
  Languages,
  ReceiptText,
  ScanLine,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { LanguageSwitcher } from './LanguageSwitcher';
import { ThemeToggle } from './ThemeToggle';

interface LandingPageProps {
  onSignIn: () => void;
  onCreateAccount?: () => void;
  onTryDemo?: () => void;
  signingIn: boolean;
  authError: string | null;
}

const HERO_IMG = '/src/assets/images/hero_pakistani_boutique_1798568857486.jpg';
const MOBILE_IMG = '/src/assets/images/shop_mobile_store_1798568857530.jpg';
const GROCERY_IMG = '/src/assets/images/shop_grocery_mart_1798568857487.jpg';
const HOME_IMG = '/src/assets/images/shop_home_business_1798568858556.jpg';

function ImageFrame({
  src,
  alt,
  className,
  lazy = false,
}: {
  src: string;
  alt: string;
  className?: string;
  lazy?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div
        className={`bg-[#F1F5F9] dark:bg-slate-800 flex items-center justify-center text-[#475569] dark:text-slate-300 ${className ?? ''}`}
        role="img"
        aria-label={alt}
      >
        <div className="text-center px-6">
          <p className="font-display text-lg font-semibold text-[#0F172A] dark:text-white">DukaanAI</p>
          <p className="text-xs text-[#64748B] dark:text-slate-400 mt-1">{alt}</p>
        </div>
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      loading={lazy ? 'lazy' : 'eager'}
      decoding={lazy ? 'async' : 'auto'}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

const CAPABILITIES = [
  {
    num: '01',
    title: 'Smart POS & Live Scanner',
    desc: 'Scan QR codes and retail barcodes (EAN-13, Code-128, UPC) with your camera or USB/Bluetooth scanner. Instant cart, discounts, configurable tax, and atomic stock updates.',
    icon: ScanLine,
    wide: true,
    tileClass: 'bg-gradient-to-br from-[#14B8A6] to-[#0D9488] text-white shadow-[0_8px_18px_-6px_rgba(20,184,166,0.55)]',
  },
  {
    num: '02',
    title: 'Products & Code Labels',
    desc: 'Manage SKUs, purchase/selling PKR prices, and generate distinct internal QR codes and printable retail barcode labels.',
    icon: Boxes,
    wide: false,
    tileClass: 'bg-gradient-to-br from-[#8B5CF6] to-[#7C3AED] text-white shadow-[0_8px_18px_-6px_rgba(139,92,246,0.55)]',
  },
  {
    num: '03',
    title: 'Inventory & Audit Trail',
    desc: 'Real-time stock counts, low-stock alerts, restocking, adjustments, and an immutable movement log tied to every sale.',
    icon: BarChart3,
    wide: false,
    tileClass: 'bg-gradient-to-br from-[#3B82F6] to-[#2563EB] text-white shadow-[0_8px_18px_-6px_rgba(59,130,246,0.55)]',
  },
  {
    num: '04',
    title: 'Offline AI Retail Assistant',
    desc: 'Write English, Urdu, and Roman Urdu ads, product descriptions, and customer replies—plus real-data sales summaries and restocking advice running locally on your computer.',
    icon: Bot,
    wide: true,
    tileClass: 'bg-gradient-to-br from-[#6366F1] to-[#8B5CF6] text-white shadow-[0_8px_18px_-6px_rgba(99,102,241,0.55)]',
  },
  {
    num: '05',
    title: 'Customer CRM & History',
    desc: 'Save basic customer profiles, link buyers to POS checkouts or invoices, and track repeat PKR purchases without collecting sensitive IDs.',
    icon: Users,
    wide: false,
    tileClass: 'bg-gradient-to-br from-[#F97316] to-[#EA580C] text-white shadow-[0_8px_18px_-6px_rgba(249,115,22,0.5)]',
  },
  {
    num: '06',
    title: 'Receipts, Invoices & Reports',
    desc: 'Generate printable PKR receipts and invoices, filter daily and monthly sales/expense reports, and export clean CSV sheets anytime.',
    icon: ReceiptText,
    wide: true,
    tileClass: 'bg-gradient-to-br from-[#0EA5E9] to-[#2563EB] text-white shadow-[0_8px_18px_-6px_rgba(14,165,233,0.5)]',
  },
];

export function LandingPage({
  onSignIn,
  onCreateAccount,
  onTryDemo,
  signingIn,
  authError,
}: LandingPageProps) {
  return (
    <div className="min-h-screen bg-[#FFFFFF] dark:bg-[#0B1120] text-[#1E293B] dark:text-slate-100 flex flex-col">
      {/* Top Bar Contract: 3 zones */}
      <header className="sticky top-0 z-30 bg-[#FFFFFF]/95 dark:bg-[#0F172A]/95 backdrop-blur-md border-b border-[#E2E8F0] dark:border-slate-800">
        <div className="max-w-[1240px] mx-auto px-5 sm:px-6 h-16 flex items-center justify-between gap-6 sm:gap-8">
          <a
            href="#top"
            className="inline-flex items-center gap-2.5 font-display text-lg font-bold tracking-[-0.02em] text-[#111827] dark:text-white whitespace-nowrap shrink-0 rounded-md px-1 -ml-1"
          >
            <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#3B82F6] via-[#8B5CF6] to-[#14B8A6] flex items-center justify-center text-[11px] font-extrabold text-white shadow-sm">
              DA
            </span>
            <span>
              Dukaan<span className="text-[#3B82F6] dark:text-blue-400">AI</span>
            </span>
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#64748B] dark:text-slate-400">
            <a
              href="#platform"
              className="hover:text-[#0F172A] dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Platform
            </a>
            <a
              href="#retailers"
              className="hover:text-[#0F172A] dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              For Shops
            </a>
            <a
              href="#languages"
              className="hover:text-[#0F172A] dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Languages
            </a>
            <a
              href="#security"
              className="hover:text-[#0F172A] dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Security
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <ThemeToggle variant="compact" />
            <LanguageSwitcher variant="compact" />
            <button
              type="button"
              onClick={onSignIn}
              disabled={signingIn}
              className="arctic-btn-primary px-4 py-2 text-sm font-medium disabled:opacity-60 rounded-lg whitespace-nowrap shrink-0"
            >
              {signingIn ? 'Signing in...' : 'Sign in'}
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero */}
        <section className="bg-[#FFFFFF] dark:bg-[#0B1120]">
          <div className="max-w-[1240px] mx-auto px-5 sm:px-6 pt-10 pb-14 sm:pt-14 sm:pb-16 lg:pt-20 lg:pb-24">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                className="lg:col-span-5 flex flex-col justify-center"
              >
                <p className="text-xs font-semibold text-[#3B82F6] dark:text-blue-400 tracking-wide mb-3.5">
                  Smart Retail. Simplified.
                </p>
                <h1
                  className="font-display font-bold tracking-[-0.025em] text-[#111827] dark:text-white text-balance leading-[1.08]"
                  style={{ fontSize: 'clamp(2.1rem, 4vw, 3.45rem)' }}
                >
                  One smart <span className="text-[#3B82F6] dark:text-blue-400">POS</span> and{' '}
                  <span className="text-[#8B5CF6] dark:text-violet-400">AI</span> workspace for modern Pakistani shops.
                </h1>
                <p className="mt-5 text-[15px] sm:text-base text-[#475569] dark:text-slate-300 leading-relaxed max-w-[46ch]">
                  Scan QR codes and barcodes, track live stock movements, record PKR cash and manual
                  wallet payments, print clean receipts, and generate Urdu or English marketing copy.
                </p>

                <div className="mt-8 flex flex-wrap items-center gap-3.5">
                  <button
                    type="button"
                    onClick={onSignIn}
                    disabled={signingIn}
                    className="arctic-btn-primary inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold disabled:opacity-60 rounded-xl whitespace-nowrap"
                  >
                    {signingIn ? 'Opening Sign-In...' : 'Sign In'}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  {onCreateAccount && (
                    <button
                      type="button"
                      onClick={onCreateAccount}
                      disabled={signingIn}
                      className="arctic-btn-secondary inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold rounded-xl whitespace-nowrap"
                    >
                      Create Owner Account
                    </button>
                  )}
                  {onTryDemo && (
                    <button
                      type="button"
                      onClick={onTryDemo}
                      disabled={signingIn}
                      className="arctic-btn-secondary inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold rounded-xl whitespace-nowrap"
                    >
                      Try Demo Mode
                    </button>
                  )}
                  <a
                    href="#platform"
                    className="text-sm font-medium text-[#475569] dark:text-slate-300 hover:text-[#2563EB] dark:hover:text-blue-400 transition-colors whitespace-nowrap underline underline-offset-4 decoration-[#CBD5E1] dark:decoration-slate-600 hover:decoration-[#2563EB]"
                  >
                    Explore modules
                  </a>
                </div>

                {authError && (
                  <p className="mt-4 text-sm text-rose-700 dark:text-rose-200 bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 rounded-xl px-4 py-2.5">
                    {authError}
                  </p>
                )}

                <div className="mt-8 pt-6 border-t border-[#E2E8F0] dark:border-slate-800 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[#64748B] dark:text-slate-400">
                  <span>PKR (Rs.) native</span>
                  <span aria-hidden="true">·</span>
                  <span>QR &amp; Barcode POS</span>
                  <span aria-hidden="true">·</span>
                  <span>Private shop account</span>
                </div>
              </motion.div>

              <motion.div
                initial={{ opacity: 0, scale: 0.99 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.5, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
                className="lg:col-span-7"
              >
                <div className="relative h-full min-h-[300px] lg:min-h-[470px] rounded-2xl overflow-hidden border border-[#E2E8F0] dark:border-slate-700/80 shadow-[0_20px_50px_-20px_rgba(15,23,42,0.16)] dark:shadow-[0_20px_50px_-20px_rgba(0,0,0,0.65)] bg-[#F1F5F9] dark:bg-slate-800">
                  <ImageFrame
                    src={HERO_IMG}
                    alt="Modern Pakistani retail shop counter and fabric display"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/25 to-transparent" />
                  <div className="absolute bottom-6 left-6 right-6 flex flex-wrap items-end justify-between gap-4">
                    <div>
                      <p className="text-xs text-blue-200 font-medium">Built for real counters</p>
                      <p className="font-display text-lg font-semibold text-white mt-0.5">
                        Camera scanning, USB barcode guns, and instant PKR receipts.
                      </p>
                    </div>
                  </div>
                </div>
              </motion.div>
            </div>

            <div className="mt-14 pt-8 border-t border-[#E2E8F0] dark:border-slate-800 grid grid-cols-2 lg:grid-cols-4 gap-8">
              <div>
                <p className="font-mono text-2xl font-semibold text-[#0F172A] dark:text-white tabular-nums">11 views</p>
                <p className="text-sm text-[#64748B] dark:text-slate-400 mt-1">POS, stock, customers, billing, and AI</p>
              </div>
              <div>
                <p className="font-mono text-2xl font-semibold text-[#0F172A] dark:text-white tabular-nums">QR + 1D</p>
                <p className="text-sm text-[#64748B] dark:text-slate-400 mt-1">Camera, manual lookup, and USB scanners</p>
              </div>
              <div>
                <p className="font-mono text-2xl font-semibold text-[#0F172A] dark:text-white tabular-nums">3 scripts</p>
                <p className="text-sm text-[#64748B] dark:text-slate-400 mt-1">English, Nastaliq Urdu, and Roman Urdu</p>
              </div>
              <div>
                <p className="font-mono text-2xl font-semibold text-[#0F172A] dark:text-white tabular-nums">Offline</p>
                <p className="text-sm text-[#64748B] dark:text-slate-400 mt-1">AES-256-GCM encrypted local SQLite</p>
              </div>
            </div>
          </div>
        </section>

        {/* Platform Capabilities */}
        <section id="platform" className="border-y border-slate-200/80 dark:border-slate-800 bg-[#F3F6FC] dark:bg-[#0D1425] py-16 lg:py-24">
          <div className="max-w-[1240px] mx-auto px-6">
            <div className="max-w-2xl mb-12">
              <p className="text-xs font-semibold text-[#3B82F6] dark:text-blue-400 mb-2">Core platform</p>
              <h2 className="font-display text-3xl font-bold tracking-tight text-[#111827] dark:text-white text-balance">
                Everything needed to run the counter and grow the shop.
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {CAPABILITIES.map((item, idx) => {
                const Icon = item.icon;
                return (
                  <motion.div
                    key={item.num}
                    initial={{ opacity: 0, y: 10 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true, amount: 0.15 }}
                    transition={{ duration: 0.28, delay: idx * 0.04, ease: [0.16, 1, 0.3, 1] }}
                    className={`${
                      item.wide ? 'md:col-span-2' : ''
                    } arctic-card-interactive rounded-2xl p-6 sm:p-7 flex flex-col justify-between`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-4 mb-5">
                        <span className="font-mono text-xs font-semibold text-slate-400 tabular-nums">
                          {item.num}
                        </span>
                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${item.tileClass}`}>
                          <Icon className="w-5 h-5" />
                        </div>
                      </div>
                      <h3 className="font-display text-lg sm:text-xl font-bold tracking-[-0.015em] text-[#111827] dark:text-white">
                        {item.title}
                      </h3>
                      <p className="mt-2 text-sm text-[#475569] dark:text-slate-300 leading-relaxed max-w-[56ch]">
                        {item.desc}
                      </p>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Retailers */}
        <section id="retailers" className="bg-[#FFFFFF] dark:bg-[#0B1120] py-16 lg:py-24">
          <div className="max-w-[1240px] mx-auto px-6">
            <div className="max-w-2xl mb-12">
              <p className="text-xs font-semibold text-[#2563EB] dark:text-blue-400 mb-2">Built for Pakistani retail</p>
              <h2 className="font-display text-3xl font-bold tracking-tight text-[#0F172A] dark:text-white text-balance">
                Designed for high-speed counters and online orders alike.
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {[
                {
                  img: GROCERY_IMG,
                  title: 'Grocery & Mini Marts',
                  desc: 'Scan EAN-13 packaged goods rapidly, track low-stock essentials, and review daily cash vs EasyPaisa/JazzCash totals.',
                },
                {
                  img: MOBILE_IMG,
                  title: 'Mobile & Electronics',
                  desc: 'Track SKU serial items, print QR labels and PKR invoices, and write clear warranty & spec replies for WhatsApp buyers.',
                },
                {
                  img: HOME_IMG,
                  title: 'Clothing & Online Sellers',
                  desc: 'Manage stock across sizes, write Urdu and English social ads, log COD orders, and print packing receipts.',
                },
              ].map((shop) => (
                <article
                  key={shop.title}
                  className="arctic-card-interactive rounded-2xl overflow-hidden flex flex-col"
                >
                  <div className="aspect-[4/3] overflow-hidden bg-[#F1F5F9] dark:bg-slate-800">
                    <ImageFrame
                      src={shop.img}
                      alt={shop.title}
                      lazy
                      className="w-full h-full object-cover hover:scale-[1.03] transition-transform duration-500"
                    />
                  </div>
                  <div className="p-6 flex-1">
                    <h3 className="font-display text-lg font-semibold text-[#0F172A] dark:text-white">
                      {shop.title}
                    </h3>
                    <p className="mt-2 text-sm text-[#475569] dark:text-slate-300 leading-relaxed">{shop.desc}</p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Languages & Security */}
        <section id="languages" className="border-t border-slate-200/80 dark:border-slate-800 bg-[#F3F6FC] dark:bg-[#0D1425] py-16 lg:py-24">
          <div className="max-w-[1240px] mx-auto px-6 grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-7 arctic-card rounded-2xl p-8 flex flex-col justify-between">
              <div>
                <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#8B5CF6] to-[#3B82F6] text-white flex items-center justify-center mb-5 shadow-[0_8px_18px_-6px_rgba(139,92,246,0.5)]">
                  <Languages className="w-5 h-5" />
                </div>
                <h2 className="font-display text-2xl font-bold text-[#111827] dark:text-white">
                  Sell and advertise in English, Roman Urdu, or Urdu script.
                </h2>
                <p className="mt-3 text-sm text-[#475569] dark:text-slate-300 leading-relaxed max-w-[54ch]">
                  DukaanAI respects how Pakistani businesses actually talk to customers. Switch
                  between crisp English, everyday WhatsApp Roman Urdu, and right-to-left Urdu
                  script for ads, product descriptions, replies, and AI business insights.
                </p>
              </div>
              <div className="mt-6 pt-5 border-t border-slate-200/80 dark:border-slate-700/80 flex flex-wrap items-center justify-between gap-4">
                <span className="text-xs text-[#64748B] dark:text-slate-400">Cash · EasyPaisa · JazzCash · COD</span>
                <span className="font-urdu text-base text-[#111827] dark:text-slate-100" dir="rtl">
                  اسمارٹ ریٹیل، اب اور بھی آسان
                </span>
              </div>
            </div>

            <div
              id="security"
              className="lg:col-span-5 hero-navy-banner rounded-2xl p-8 flex flex-col justify-between text-white"
            >
              <div>
                <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#14B8A6] to-[#0D9488] text-white flex items-center justify-center mb-5 shadow-[0_8px_18px_-6px_rgba(20,184,166,0.55)]">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <h2 className="font-display text-2xl font-bold text-white">
                  100% offline encryption &amp; role-based access control.
                </h2>
                <p className="mt-3 text-sm text-slate-300 leading-relaxed">
                  Your shop data stays exclusively on this computer inside an AES-256-GCM encrypted
                  SQLite database with Argon2id password hashing, Windows DPAPI key protection,
                  brute-force lockouts, and tamper-evident audit logs.
                </p>
              </div>
              <button
                type="button"
                onClick={onSignIn}
                disabled={signingIn}
                className="btn-pos-complete mt-8 w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold disabled:opacity-60 rounded-xl whitespace-nowrap"
              >
                {signingIn ? 'Signing in...' : 'Launch your retail workspace'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-[#FFFFFF] dark:bg-[#0B1120] border-t border-[#E2E8F0] dark:border-slate-800 py-8">
        <div className="max-w-[1240px] mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#64748B] dark:text-slate-400">
          <div className="flex items-center gap-3">
            <span className="font-display font-semibold text-[#0F172A] dark:text-white text-sm">
              Dukaan<span className="text-[#2563EB] dark:text-blue-400">AI</span>
            </span>
            <span aria-hidden="true">·</span>
            <span>Smart Retail. Simplified.</span>
          </div>
          <div className="flex items-center gap-5">
            <a href="#platform" className="hover:text-[#0F172A] dark:hover:text-white transition-colors">
              Platform
            </a>
            <a href="#retailers" className="hover:text-[#0F172A] dark:hover:text-white transition-colors">
              For Shops
            </a>
            <a href="#security" className="hover:text-[#0F172A] dark:hover:text-white transition-colors">
              Security
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
