import { activeSignupLanguage } from '../utils/signupLanguage';
import { getApiUrl } from '../config/auth0';
import { api } from './apiClient';
import storage from './storage/StorageService';
import type { OperatingHours } from '../utils/operatingHours';
import type { CommissionPricingMode } from '../utils/buyerPrice';
import { normalizeStoreSetupStatus } from '../utils/storeSetupLocations';
import { rememberStoreSetupStatus } from '../utils/storeSetupEvents';

export type MobileBusinessActivity = 'store' | 'restaurant' | 'rentals';
export type MobilePresignupRole = 'client' | 'business' | 'agent';
export type MobileAgentFocus = 'delivery' | 'commercial' | 'both' | '';

export interface MobileStoreLocationDraft {
  street: string;
  city: string;
  region: string;
  postal_code?: string;
  latitude?: number;
  longitude?: number;
}

export interface MobilePresignupDraft {
  role: MobilePresignupRole;
  activities: MobileBusinessActivity[];
  businessName: string;
  referralCode: string;
  country: string;
  storeLocation?: MobileStoreLocationDraft | null;
  agentFocus?: MobileAgentFocus;
  acceptedTerms?: boolean;
  typedEmail?: string;
  draftId?: string;
  savedAt: number;
}

export interface MobileStoreSetupLocationSummary {
  locationId: string;
  locationName: string;
  isRestaurant: boolean;
  isPrimary: boolean;
  completed: boolean;
  needsRestaurantChoice: boolean;
  commissionPricingMode: CommissionPricingMode;
  hoursConfirmed: boolean;
  country?: string | null;
}

export interface MobileStoreSetupStatus {
  completed: boolean;
  hasLocations?: boolean;
  missingLocation?: boolean;
  locationId: string | null;
  locationName: string | null;
  needsRestaurantChoice: boolean;
  isRestaurant: boolean;
  commissionPricingMode: CommissionPricingMode;
  hoursConfirmed: boolean;
  signupActivities: string[] | null;
  country: string | null;
  locations?: MobileStoreSetupLocationSummary[];
}

export type MobileBusinessOnboardingStep = 'activities' | 'name' | 'address' | 'done';

export interface MobileOnboardingLocationSummary {
  id: string;
  name: string;
  isRestaurant: boolean;
  isPrimary: boolean;
  storeSetupCompleted: boolean;
  hoursConfirmed: boolean;
  commissionPricingMode: string;
  address: {
    id: string;
    street: string;
    city: string;
    region: string;
    postalCode: string;
    country: string;
    latitude: number | null;
    longitude: number | null;
  } | null;
}

export interface MobileBusinessOnboardingStatus {
  hasBusiness: boolean;
  businessId: string | null;
  businessName: string;
  activities: MobileBusinessActivity[];
  hasDualLocations: boolean;
  country: string | null;
  hasLocations: boolean;
  locations: MobileOnboardingLocationSummary[];
  nextStep: MobileBusinessOnboardingStep;
  onboardingRequired: boolean;
}

const DRAFT_STORAGE_KEY = 'rs_mobile_presignup_draft_v2';
export const PRESIGNUP_TTL_MS = 24 * 60 * 60 * 1000;

let localQueue: Promise<unknown> = Promise.resolve();
const activeSyncs = new Set<Promise<unknown>>();

function queueLocal<T>(fn: () => Promise<T>): Promise<T> {
  const next = localQueue.then(fn, fn);
  localQueue = next.catch(() => {});
  return next;
}

/** Track background draft saves so sign-in can wait for the server draft id. */
export function trackMobilePresignupSync<T>(promise: Promise<T>): Promise<T> {
  activeSyncs.add(promise);
  void promise.finally(() => activeSyncs.delete(promise)).catch(() => {});
  return promise;
}

export async function waitForMobilePresignupSyncs(timeoutMs = 3000): Promise<void> {
  if (activeSyncs.size === 0) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      Promise.allSettled(Array.from(activeSyncs)),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function loadMobilePresignupDraft(now = Date.now()): Promise<MobilePresignupDraft | null> {
  return queueLocal(async () => {
    const parsed = await storage.getObject<MobilePresignupDraft>(DRAFT_STORAGE_KEY);
    if (!parsed || typeof parsed.savedAt !== 'number') return null;
    if (now - parsed.savedAt > PRESIGNUP_TTL_MS) {
      await storage.remove(DRAFT_STORAGE_KEY);
      return null;
    }
    return parsed;
  });
}

export function saveMobilePresignupDraft(
  draft: Omit<MobilePresignupDraft, 'savedAt'>,
  now = Date.now()
): Promise<void> {
  return queueLocal(() =>
    storage.setObject<MobilePresignupDraft>(DRAFT_STORAGE_KEY, {
      ...draft,
      savedAt: now,
    })
  );
}

export function clearMobilePresignupDraft(): Promise<void> {
  return queueLocal(() => storage.remove(DRAFT_STORAGE_KEY));
}

async function postPublicJson<T>(path: string, body: unknown, method = 'POST'): Promise<T> {
  const base = getApiUrl().replace(/\/$/, '');
  const res = await fetch(base + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'X-Client-Platform': 'mobile',
    },
    ...(method === 'POST' ? { body: JSON.stringify(body) } : {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || data?.message || 'Request failed');
  }
  return data as T;
}

export function saveServerSignupDraftMobile(payload: {
  draftId?: string;
  persona: MobilePresignupRole;
  country: string;
  language?: string;
  activities?: MobileBusinessActivity[];
  businessName?: string;
  storeLocation?: MobileStoreLocationDraft;
  agentFocus?: 'delivery' | 'commercial' | 'both';
  referralCode?: string;
  acceptedTerms?: boolean;
  typedEmail?: string;
  checkoutIntent?: {
    inventoryItemId: string;
    quantity?: number;
    variantId?: string;
    returnTo?: string;
  };
}): Promise<{ success: boolean; draftId: string; expiresAt: string }> {
  return postPublicJson('/auth/signup-drafts', payload, 'POST');
}

export function deleteServerSignupDraftMobile(
  draftId: string
): Promise<{ success: boolean }> {
  return postPublicJson(
    '/auth/signup-drafts/' + encodeURIComponent(draftId),
    undefined,
    'DELETE'
  );
}

export function applyServerSignupDraftMobile(draftId: string) {
  return api.post<
    | { success: true; business: { id: string; name: string }; locationId: string | null }
    | { success: false; code: 'BUSINESS_ALREADY_EXISTS'; existingBusiness: { id: string; name: string } }
  >('/auth/signup-drafts/' + encodeURIComponent(draftId) + '/apply', {});
}

export interface MobileSignupIdentifyResult {
  success: boolean;
  status: 'existing_account' | 'new_account';
  draftId?: string;
  flowId?: string;
  attemptId?: string;
  channel: 'email' | 'sms';
  maskedEmail?: string;
  maskedPhone?: string;
}

export function identifyManualSignupMobile(
  identifier: string,
  draftId?: string
): Promise<MobileSignupIdentifyResult> {
  return postPublicJson('/auth/signup/identify', {
    identifier,
    ...(draftId ? { draftId } : {}),
  });
}

export function verifyManualSignupCodeMobile(
  attemptId: string,
  otp: string
): Promise<{ success: boolean; verified: boolean; flowId: string }> {
  return postPublicJson('/auth/signup/verify-code', { attemptId, otp });
}

export function verifyExistingLoginOtpMobile(input: {
  email?: string;
  phone_number?: string;
  otp: string;
}): Promise<{
  success: boolean;
  verified: boolean;
  access_token?: string;
  refresh_token?: string;
  id_token?: string;
  expires_in?: number;
}> {
  return postPublicJson('/auth/login/verify-otp', input);
}

export function completeManualSignupDraftMobile(input: {
  flowId: string;
  draftId: string;
  first_name: string;
  last_name?: string;
  accept_terms: boolean;
}): Promise<{
  success: boolean;
  verified: boolean;
  access_token?: string;
  refresh_token?: string;
  id_token?: string;
  expires_in?: number;
}> {
  return postPublicJson('/auth/signup/complete-draft', { ...input, ...activeSignupLanguage() });
}

export async function fetchMobileStoreSetupStatus(): Promise<MobileStoreSetupStatus | null> {
  const res = await api.get<{
    success: boolean;
    data?: MobileStoreSetupStatus;
  }>('/business-items/store-setup-status');
  if (!res?.data) return null;
  const normalized = normalizeStoreSetupStatus(res.data);
  rememberStoreSetupStatus(normalized.locations ?? []);
  return normalized;
}

export function completeMobileStoreSetup(
  locationId: string,
  body: {
    is_restaurant?: boolean;
    commission_pricing_mode: CommissionPricingMode;
    operating_hours:
      | Record<string, { open?: string; close?: string; closed?: boolean }>
      | OperatingHours;
    copyToLocationIds?: string[];
  }
) {
  return api.post(
    '/business-items/locations/' +
      encodeURIComponent(locationId) +
      '/complete-store-setup',
    body
  );
}

export function fetchMobileBusinessOnboardingStatus(): Promise<MobileBusinessOnboardingStatus> {
  return api.get<MobileBusinessOnboardingStatus>('/businesses/me/onboarding/status');
}

export function saveMobileBusinessOnboardingActivities(body: {
  activities: MobileBusinessActivity[];
  referralCode?: string;
}): Promise<{
  success: true;
  businessId: string;
  activities: MobileBusinessActivity[];
  hasDualLocations: boolean;
}> {
  return api.post('/businesses/me/onboarding/activities', body);
}

export function saveMobileBusinessOnboardingName(body: {
  name: string;
}): Promise<{
  success: true;
  businessId: string;
  businessName: string;
  hasDualLocations: boolean;
}> {
  return api.post('/businesses/me/onboarding/name', body);
}

export function saveMobileBusinessOnboardingAddress(body: {
  country: string;
  street: string;
  city: string;
  region: string;
  postal_code?: string;
  latitude?: number;
  longitude?: number;
  name?: string;
}): Promise<{
  success: true;
  alreadyCreated: boolean;
  businessId: string;
  locations: MobileOnboardingLocationSummary[];
}> {
  return api.post('/businesses/me/onboarding/address', body);
}

export const PENDING_ONBOARDING_REFERRAL_KEY =
  '@RendasuaAgent:pendingOnboardingReferral';
