import type { AxiosInstance } from 'axios';
import { environment } from '../config/environment';
import type { BusinessActivity } from '../components/signup/presignup/presignupStorage';
import type { OperatingHours } from './operatingHours';
import type { CommissionPricingMode } from './buyerPrice';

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

export interface StoreSetupStatus {
  completed: boolean;
  locationId: string | null;
  locationName: string | null;
  needsRestaurantChoice: boolean;
  isRestaurant: boolean;
  commissionPricingMode: CommissionPricingMode;
  hoursConfirmed: boolean;
  signupActivities: string[] | null;
  country: string | null;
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
    body: JSON.stringify(input),
  });
}

export async function fetchStoreSetupStatus(
  apiClient: AxiosInstance
): Promise<StoreSetupStatus | null> {
  const { data } = await apiClient.get<{ success: boolean; data?: StoreSetupStatus }>(
    '/business-items/store-setup-status'
  );
  return data?.data ?? null;
}

export async function completeStoreSetup(
  apiClient: AxiosInstance,
  locationId: string,
  body: {
    is_restaurant?: boolean;
    commission_pricing_mode: CommissionPricingMode;
    operating_hours: OperatingHours;
  }
) {
  const { data } = await apiClient.post(
    `/business-items/locations/${encodeURIComponent(locationId)}/complete-store-setup`,
    body
  );
  return data;
}
