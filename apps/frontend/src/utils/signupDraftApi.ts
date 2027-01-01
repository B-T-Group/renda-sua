import { activeSignupLanguage } from './signupLanguage';
import type { AxiosInstance } from 'axios';
import { environment } from '../config/environment';
import type { BusinessActivity } from '../components/signup/presignup/presignupStorage';
import type { OperatingHours } from './operatingHours';
import type { CommissionPricingMode } from './buyerPrice';
import { normalizeStoreSetupStatus } from './storeSetupLocations';
import {
  getDashboardCacheGeneration,
  invalidateAllLocationsCache,
} from './dashboardDataCache';
import { rememberStoreSetupStatus } from './storeSetupEvents';

export interface SignupDraftStoreLocation {
  street: string;
  city: string;
  region: string;
  postal_code?: string;
  latitude?: number;
  longitude?: number;
}

export interface SaveSignupDraftPayload {
  draftId?: string;
  persona: 'client' | 'agent' | 'business';
  country: string;
  language?: string;
  activities?: BusinessActivity[];
  businessName?: string;
  storeLocation?: SignupDraftStoreLocation;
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
}

export interface ServerSignupDraft {
  id: string;
  persona: 'client' | 'agent' | 'business';
  country: string;
  language?: string;
  activities?: BusinessActivity[];
  businessName?: string;
  storeLocation?: SignupDraftStoreLocation;
  agentFocus?: 'delivery' | 'commercial' | 'both';
  referralCode?: string;
  acceptedTerms?: boolean;
  updatedAt: number;
}

export interface StoreSetupLocationSummary {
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

export interface StoreSetupStatus {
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
  locations?: StoreSetupLocationSummary[];
}

export type BusinessOnboardingStep = 'activities' | 'name' | 'address' | 'done';

export interface OnboardingLocationSummary {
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

export interface BusinessOnboardingStatus {
  hasBusiness: boolean;
  businessId: string | null;
  businessName: string;
  activities: BusinessActivity[];
  hasDualLocations: boolean;
  country: string | null;
  hasLocations: boolean;
  locations: OnboardingLocationSummary[];
  nextStep: BusinessOnboardingStep;
  onboardingRequired: boolean;
}

const apiBase = () => environment.apiUrl.replace(/\/$/, '');

async function jsonRequest<T>(
  path: string,
  init: RequestInit = {}
): Promise<T> {
  const res = await fetch(`${apiBase()}${path}`, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Client-Platform': 'web',
      ...(init.headers || {}),
    },
    ...init,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(
      data?.error || data?.message || 'Request failed'
    ) as Error & { status?: number; code?: string; data?: unknown };
    err.status = res.status;
    err.code = data?.code;
    err.data = data;
    throw err;
  }
  return data as T;
}

export function saveServerSignupDraft(
  payload: SaveSignupDraftPayload
): Promise<{ success: boolean; draftId: string; expiresAt: string }> {
  return jsonRequest('/auth/signup-drafts', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchServerSignupDraft(
  draftId: string
): Promise<{ success: boolean; found: boolean; draft?: ServerSignupDraft }> {
  return jsonRequest(`/auth/signup-drafts/${encodeURIComponent(draftId)}`, {
    method: 'GET',
  });
}

export function deleteServerSignupDraft(draftId: string): Promise<{ success: boolean }> {
  return jsonRequest(`/auth/signup-drafts/${encodeURIComponent(draftId)}`, {
    method: 'DELETE',
  });
}

export async function applyServerSignupDraft(
  apiClient: AxiosInstance | null,
  draftId: string
): Promise<
  | { success: true; business: { id: string; name: string }; locationId: string | null }
  | { success: false; code: 'BUSINESS_ALREADY_EXISTS'; existingBusiness: { id: string; name: string } }
> {
  if (!apiClient) {
    return jsonRequest(`/auth/signup-drafts/${encodeURIComponent(draftId)}/apply`, { method: 'POST' });
  }
  const { data } = await apiClient.post(
    `/auth/signup-drafts/${encodeURIComponent(draftId)}/apply`
  );
  return data;
}

export interface SignupIdentifyResult {
  success: boolean;
  status: 'existing_account' | 'new_account';
  draftId?: string;
  flowId?: string;
  attemptId?: string;
  channel: 'email' | 'sms';
  maskedEmail?: string;
  maskedPhone?: string;
  availableChannels?: Array<'email' | 'sms'>;
  expiresAt?: string;
  resendAvailableAt?: string;
}

export function identifyManualSignup(
  identifier: string,
  draftId?: string
): Promise<SignupIdentifyResult> {
  return jsonRequest('/auth/signup/identify', {
    method: 'POST',
    body: JSON.stringify({ identifier, ...(draftId ? { draftId } : {}) }),
  });
}

export function verifyManualSignupCode(
  attemptId: string,
  otp: string
): Promise<{ success: boolean; verified: boolean; flowId: string }> {
  return jsonRequest('/auth/signup/verify-code', {
    method: 'POST',
    body: JSON.stringify({ attemptId, otp }),
  });
}

export function verifyExistingLoginOtp(input: {
  email?: string;
  phone_number?: string;
  otp: string;
}): Promise<{ success: boolean; verified: boolean; access_token?: string }> {
  return jsonRequest('/auth/login/verify-otp', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function completeManualSignupDraft(input: {
  flowId: string;
  draftId: string;
  first_name: string;
  last_name?: string;
  accept_terms: boolean;
}): Promise<{ success: boolean; verified: boolean; user?: { id: string } }> {
  return jsonRequest('/auth/signup/complete-draft', {
    method: 'POST',
    body: JSON.stringify({ ...input, ...activeSignupLanguage() }),
  });
}

export async function fetchStoreSetupStatus(
  apiClient: AxiosInstance
): Promise<StoreSetupStatus | null> {
  const generation = getDashboardCacheGeneration();
  const { data } = await apiClient.get<{
    success: boolean;
    data?: StoreSetupStatus;
  }>('/business-items/store-setup-status');
  if (!data?.data) return null;
  const status = normalizeStoreSetupStatus(data.data);
  if (generation === getDashboardCacheGeneration())
    rememberStoreSetupStatus(status);
  return status;
}

export async function completeStoreSetup(
  apiClient: AxiosInstance,
  locationId: string,
  body: {
    is_restaurant?: boolean;
    commission_pricing_mode: CommissionPricingMode;
    operating_hours: OperatingHours;
    copyToLocationIds?: string[];
  }
) {
  const { data } = await apiClient.post(
    `/business-items/locations/${encodeURIComponent(locationId)}/complete-store-setup`,
    body
  );
  invalidateAllLocationsCache();
  return data;
}

export async function fetchBusinessOnboardingStatus(
  apiClient: AxiosInstance | null
): Promise<BusinessOnboardingStatus> {
  if (!apiClient) {
    return jsonRequest<BusinessOnboardingStatus>('/businesses/me/onboarding/status', {
      method: 'GET',
    });
  }
  const { data } = await apiClient.get<BusinessOnboardingStatus>(
    '/businesses/me/onboarding/status'
  );
  return data;
}

export async function saveBusinessOnboardingActivities(
  apiClient: AxiosInstance | null,
  body: { activities: BusinessActivity[]; referralCode?: string }
): Promise<{
  success: true;
  businessId: string;
  activities: BusinessActivity[];
  hasDualLocations: boolean;
}> {
  if (!apiClient) {
    return jsonRequest('/businesses/me/onboarding/activities', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }
  const { data } = await apiClient.post('/businesses/me/onboarding/activities', body);
  return data;
}

export async function saveBusinessOnboardingName(
  apiClient: AxiosInstance | null,
  body: { name: string }
): Promise<{
  success: true;
  businessId: string;
  businessName: string;
  hasDualLocations: boolean;
}> {
  if (!apiClient) {
    return jsonRequest('/businesses/me/onboarding/name', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }
  const { data } = await apiClient.post('/businesses/me/onboarding/name', body);
  return data;
}

export async function saveBusinessOnboardingAddress(
  apiClient: AxiosInstance | null,
  body: {
    country: string;
    street: string;
    city: string;
    region: string;
    postal_code?: string;
    latitude?: number;
    longitude?: number;
    name?: string;
  }
): Promise<{
  success: true;
  alreadyCreated: boolean;
  businessId: string;
  locations: OnboardingLocationSummary[];
}> {
  if (!apiClient) {
    return jsonRequest('/businesses/me/onboarding/address', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }
  const { data } = await apiClient.post('/businesses/me/onboarding/address', body);
  return data;
}
