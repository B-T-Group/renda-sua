import { apiRequest } from './apiClient';
import type { BoostCurrency, BoostStatus, BoostTargetMode } from '../utils/businessBoosts';
import type { BoostEligibility } from '../utils/boostEligibility';

/** Business boost ads API (apps/backend/src/business-boosts). */

export type BoostPackage = {
  package_id: string;
  name_en: string;
  name_fr: string;
  duration_days: number;
  currency: BoostCurrency;
  ad_budget_amount: number;
  fee_amount: number;
  total_amount: number;
};

export type BusinessBoost = {
  id: string;
  business_id: string;
  business_location_id: string;
  package_id: string;
  status: BoostStatus;
  currency: BoostCurrency;
  ad_budget_amount: number | string;
  fee_amount: number | string;
  total_amount: number | string;
  meta_spend_cad: number | string;
  meta_spend_to_date_cad: number | string;
  duration_days: number;
  languages: string[];
  custom_text: string | null;
  website_url: string | null;
  contact_phone: string | null;
  target_mode?: BoostTargetMode;
  target_city?: string | null;
  target_country?: string | null;
  target_radius_km: number | null;
  payment_rail: 'mobile_money' | 'stripe' | 'wallet' | null;
  paid_at: string | null;
  submitted_at: string | null;
  activated_at: string | null;
  starts_at: string | null;
  ends_at: string | null;
  paused_at?: string | null;
  paused_by?: 'business' | 'superuser' | 'system' | null;
  completed_at: string | null;
  rejected_at: string | null;
  refunded_at: string | null;
  cancelled_at: string | null;
  rejection_reason: string | null;
  unspent_choice: 'extend' | 'wallet' | null;
  refund_amount: number | string | null;
  meta_last_synced_at: string | null;
  created_at: string;
  updated_at: string;
};

/** One of the business's products the boost carousel can show (never alcohol). */
export type BoostPreviewProduct = { inventory_id: string; name: string; image_url: string };
export type BoostCatalogPreview = { products: BoostPreviewProduct[] };

/** Meta's public preview link for the boost ad (GET /business-boosts/:id/ad-preview), fetched only on tap. */
export type BoostAdPreviewLink = {
  available: boolean;
  /** Signed Meta preview iframe URL (https, *.facebook.com); renders without a Facebook login. */
  preview_url: string | null;
  width?: number | null;
  height?: number | null;
};

export const BOOST_AD_PREVIEW_TIMEOUT_MS = 10_000;

export type BoostDailyStat = {
  snapshot_date: string;
  impressions: number | string;
  reach: number | string;
  clicks: number | string;
  link_clicks: number | string;
  store_visits: number | string;
};

export type BoostStats = {
  boost: {
    id: string;
    status: BoostStatus;
    currency: BoostCurrency;
    ad_budget_amount: number;
    fee_amount: number;
    total_amount: number;
    budget_used_percent: number;
    starts_at: string | null;
    ends_at: string | null;
    completed_at: string | null;
    updated_at: string | null;
  };
  totals: {
    impressions?: number | null;
    reach?: number | null;
    clicks?: number | null;
    link_clicks?: number | null;
    ctr?: number | null;
    store_visits?: number | null;
  };
  daily: BoostDailyStat[];
  /** Store opens of the boosted location since the boost started (app + web). */
  store_views_since_start?: number | null;
  /** Same, mobile app only (ios / android). */
  store_app_views_since_start?: number | null;
  store_views_since?: string | null;
  store_views_until?: string | null;
  store_views_daily?: BoostStoreViewsDaily[];
  store_views_daily_truncated?: boolean;
  /** Most viewed items of the business since the boost started (up to 5, views DESC). Absent on older backends. */
  top_viewed_items?: BoostTopViewedItem[] | null;
};

export type BoostTopViewedItem = {
  inventory_item_id: string;
  item_id: string | null;
  name: string;
  image_url: string | null;
  views_since_start: number | string;
};

export type BoostStoreViewsDaily = {
  date: string;
  store_views: number | string;
  store_app_views: number | string;
};

/** The business a boost is for, with its active stores (GET /business-boosts/target). */
export type BoostTargetLocation = {
  id: string;
  name: string;
  is_active: boolean;
  is_primary: boolean;
  location_type: string | null;
  /** Active, sellable items at this location (backend #1317). Absent on older backends. */
  active_inventory_count?: number;
  has_active_inventory?: boolean;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
  address: { city: string | null; state: string | null; country: string | null; latitude: number | null; longitude: number | null } | null;
};
export type BoostTarget = {
  id: string;
  eligibility?: BoostEligibility;
  name: string;
  /** Location a new boost should default to: primary if it has active items, else the first that has some, else null. */
  default_location_id?: string | null;
  locations: BoostTargetLocation[];
};

export type CreateBoostInput = {
  /** Superuser only: boost this business instead of the caller's own. */
  businessId?: string;
  businessLocationId: string;
  packageId: string;
  languages?: string[];
  customText?: string;
  websiteUrl?: string;
  contactPhone?: string;
  targetMode?: BoostTargetMode;
  targetRadiusKm?: number;
  targetCity?: string;
};

export type BoostPayResult = {
  success: boolean;
  payment_rail: 'wallet' | 'stripe' | 'mobile_money';
  payment_method?: 'checkout' | 'payment_sheet';
  paymentUrl?: string;
  paymentPending: boolean;
  amount: number;
  currency: string;
  /** payment_sheet: PaymentIntent secret for the in-app Stripe PaymentSheet (same contract as orders). */
  payment_intent_client_secret?: string;
  payment_reference?: string;
  payment_transaction?: { success: boolean; transaction_id: string; message?: string; mode?: string };
  /** An earlier Stripe attempt was already paid; the boost is settled, nothing to pay. */
  already_paid?: boolean;
  status?: string;
};

export type BoostCancelResult = { status: 'cancelled'; already_cancelled?: boolean; stripe_attempts_closed?: boolean };

export type BoostLifecycleResult = {
  id: string;
  status: BoostStatus;
  changed: boolean;
  paused_at: string | null;
  paused_by: 'business' | 'superuser' | 'system' | null;
  starts_at: string | null;
  ends_at: string | null;
  meta_budget_cad: number;
  meta_spent_cad: number;
  boost: BusinessBoost | null;
};

type Envelope<T> = { success?: boolean; data: T };

async function get<T>(path: string): Promise<T> {
  const res = await apiRequest<Envelope<T>>(path, { method: 'GET' });
  return res.data;
}

async function send<T>(method: 'POST' | 'PATCH', path: string, body: unknown = {}): Promise<T> {
  const res = await apiRequest<Envelope<T>>(path, { method, body: JSON.stringify(body) });
  return res.data;
}

const id = (boostId: string) => '/business-boosts/' + encodeURIComponent(boostId);

/** Adds ?businessId= (or &businessId=) when a superuser acts for another business. */
export function withBoostBusiness(path: string, businessId?: string | null): string {
  const b = (businessId ?? '').trim();
  if (!b) return path;
  return path + (path.includes('?') ? '&' : '?') + 'businessId=' + encodeURIComponent(b);
}

export const businessBoostsApi = {
  eligibility: (businessId?: string | null) => get<BoostEligibility>(withBoostBusiness('/business-boosts/eligibility', businessId)),
  listWithEligibility: async (limit = 30, businessId?: string | null) => {
    const res = await apiRequest<Envelope<BusinessBoost[]> & { eligibility?: BoostEligibility }>(
      withBoostBusiness('/business-boosts?limit=' + limit + '&includeEligibility=true', businessId),
      { method: 'GET' }
    );
    return { data: res.data, eligibility: res.eligibility };
  },
  getWithEligibility: async (boostId: string) => {
    const res = await apiRequest<Envelope<BusinessBoost> & { eligibility?: BoostEligibility }>(
      id(boostId) + '?includeEligibility=true',
      { method: 'GET' }
    );
    return { data: res.data, eligibility: res.eligibility };
  },
  packages: (businessId?: string | null) => get<BoostPackage[]>(withBoostBusiness('/business-boosts/packages', businessId)),
  list: (limit = 20, businessId?: string | null) => get<BusinessBoost[]>(withBoostBusiness('/business-boosts?limit=' + limit, businessId)),
  get: (boostId: string) => get<BusinessBoost>(id(boostId)),
  create: (input: CreateBoostInput) => send<BusinessBoost>('POST', '/business-boosts', input),
  catalogPreview: (businessId?: string | null) => get<BoostCatalogPreview>(withBoostBusiness('/business-boosts/catalog-preview', businessId)),
  target: (businessId?: string | null) => get<BoostTarget>(withBoostBusiness('/business-boosts/target', businessId)),
  stats: (boostId: string) => get<BoostStats>(id(boostId) + '/stats'),
  /** On demand only (never on screen mount). Aborts after 10 s so slow Meta retries never hang the button. */
  adPreview: async (boostId: string): Promise<BoostAdPreviewLink> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), BOOST_AD_PREVIEW_TIMEOUT_MS);
    try {
      const res = await apiRequest<Envelope<BoostAdPreviewLink>>(id(boostId) + '/ad-preview', {
        method: 'GET',
        signal: controller.signal,
      });
      return res.data;
    } finally {
      clearTimeout(timer);
    }
  },
  pay: (
    boostId: string,
    body: { method: 'wallet' | 'rail'; phone_number?: string; stripe_payment_method?: 'checkout' | 'payment_sheet' }
  ) => send<BoostPayResult>('POST', id(boostId) + '/pay', body),
  /** Cancel a draft or awaiting-payment boost (closes open Stripe attempts). */
  cancel: (boostId: string) => send<BoostCancelResult>('POST', id(boostId) + '/cancel'),
  refund: (boostId: string) => send<{ refunded: number }>('POST', id(boostId) + '/refund'),
  resubmit: (boostId: string) => send<{ status: string }>('POST', id(boostId) + '/resubmit'),
  unspent: (boostId: string, choice: 'extend' | 'wallet') =>
    send<{ choice: string; refunded?: number; extra_days?: number }>('POST', id(boostId) + '/unspent', { choice }),
  pause: (boostId: string, businessId?: string | null) =>
    send<BoostLifecycleResult>('POST', withBoostBusiness(id(boostId) + '/pause', businessId)),
  resume: (boostId: string, businessId?: string | null) =>
    send<BoostLifecycleResult>('POST', withBoostBusiness(id(boostId) + '/resume', businessId)),
};
