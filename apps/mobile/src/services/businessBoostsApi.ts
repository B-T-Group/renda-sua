import { apiRequest } from './apiClient';
import type { BoostCurrency, BoostStatus } from '../utils/businessBoosts';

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
  target_radius_km: number;
  payment_rail: 'mobile_money' | 'stripe' | 'wallet' | null;
  paid_at: string | null;
  submitted_at: string | null;
  activated_at: string | null;
  starts_at: string | null;
  ends_at: string | null;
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

export type BoostMedia = { inventory_id?: string; item_name?: string; image_url: string };

export type BoostCreative = {
  id: string;
  format: 'image' | 'carousel';
  language: 'fr' | 'en';
  headline: string;
  primary_text: string;
  description: string | null;
  call_to_action: 'ORDER_NOW' | 'SHOP_NOW' | 'LEARN_MORE';
  media: BoostMedia[];
  source: 'ai' | 'business' | 'ops';
  is_selected: boolean;
  policy_status: 'pending' | 'passed' | 'flagged';
};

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
};

export type CreateBoostInput = {
  businessLocationId: string;
  packageId: string;
  languages?: string[];
  customText?: string;
  websiteUrl?: string;
  contactPhone?: string;
  targetRadiusKm?: number;
};

export type BoostPayResult = {
  success: boolean;
  payment_rail: 'wallet' | 'stripe' | 'mobile_money';
  payment_method?: 'checkout' | 'payment_sheet';
  paymentUrl?: string;
  paymentPending: boolean;
  amount: number;
  currency: string;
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

export const businessBoostsApi = {
  packages: () => get<BoostPackage[]>('/business-boosts/packages'),
  list: (limit = 20) => get<BusinessBoost[]>('/business-boosts?limit=' + limit),
  get: (boostId: string) => get<BusinessBoost>(id(boostId)),
  create: (input: CreateBoostInput) => send<BusinessBoost>('POST', '/business-boosts', input),
  generateCreatives: (boostId: string) => send<BoostCreative[]>('POST', id(boostId) + '/creatives/generate'),
  creatives: (boostId: string) => get<BoostCreative[]>(id(boostId) + '/creatives'),
  updateCreative: (
    boostId: string,
    creativeId: string,
    patch: { headline?: string; primaryText?: string; description?: string; isSelected?: boolean }
  ) => send<BoostCreative>('PATCH', id(boostId) + '/creatives/' + encodeURIComponent(creativeId), patch),
  stats: (boostId: string) => get<BoostStats>(id(boostId) + '/stats'),
  pay: (
    boostId: string,
    body: { method: 'wallet' | 'rail'; phone_number?: string; stripe_payment_method?: 'checkout' | 'payment_sheet' }
  ) => send<BoostPayResult>('POST', id(boostId) + '/pay', body),
  refund: (boostId: string) => send<{ refunded: number }>('POST', id(boostId) + '/refund'),
  resubmit: (boostId: string) => send<{ status: string }>('POST', id(boostId) + '/resubmit'),
  unspent: (boostId: string, choice: 'extend' | 'wallet') =>
    send<{ choice: string; refunded?: number; extra_days?: number }>('POST', id(boostId) + '/unspent', { choice }),
};
