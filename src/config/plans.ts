import type { ShopProfile } from '../types';

export type PlanTier = 'free' | 'pro';

export interface PlanDefinition {
  id: PlanTier;
  name: string;
  tagline: string;
  /**
   * Configurable future usage limits (`null` = unlimited).
   * Enforcement is intentionally disabled (`PLAN_LIMITS_ENFORCED = false`) until
   * billing and server-verified plan management are added.
   */
  limits: {
    products: number | null;
    customers: number | null;
    invoices: number | null;
    aiRecords: number | null;
  };
  features: string[];
}

export const PLAN_LIMITS_ENFORCED = false;

export const SAAS_PLANS: Record<PlanTier, PlanDefinition> = {
  free: {
    id: 'free',
    name: 'Free (Planned)',
    tagline: 'Core single-shop POS, inventory, invoices, and basic AI tools.',
    limits: {
      products: 200,
      customers: 150,
      invoices: 120,
      aiRecords: 100,
    },
    features: [
      'Isolated business workspace',
      'POS scanner & PKR receipts',
      'Products, inventory & customers',
      'Reports & CSV export',
    ],
  },
  pro: {
    id: 'pro',
    name: 'Pro (Planned)',
    tagline: 'Expanded capacity and future multi-staff tools for growing shops.',
    limits: {
      products: null,
      customers: null,
      invoices: null,
      aiRecords: null,
    },
    features: [
      'Higher or unlimited catalog & invoice limits',
      'Priority AI retail insights (planned)',
      'Multi-staff roles & permissions (planned)',
      'Automated cloud backups (planned)',
    ],
  },
};

/**
 * Resolves the workspace's plan tier without inventing a paid subscription.
 * Plan upgrades must be assigned exclusively server-side once billing exists.
 */
export function resolvePlanTier(profile: ShopProfile | null | undefined): PlanTier | null {
  if (!profile?.plan) return null;
  return profile.plan === 'pro' ? 'pro' : 'free';
}
