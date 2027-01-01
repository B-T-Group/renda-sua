import { activeSignupLanguage } from '../utils/signupLanguage';
/**
 * Unauthenticated auth-related Nest endpoints (availability, deferred signup).
 */

import { Platform } from 'react-native';
import { publicApiGet, publicApiPost } from './publicApiClient';
import type { CommissionPricingMode } from '../utils/buyerPrice';
import type { OperatingHours } from '../utils/operatingHours';

export interface PhoneAvailabilityResponse {
  taken: boolean;
}

export interface EmailAvailabilityResponse {
  taken: boolean;
}

/** Personas supported by mobile signup (matches Nest `PersonaId` subset used in app). */
export type SignupStartPersona = 'client' | 'agent' | 'business';

export type SignupMainInterest = 'sell_items' | 'rent_items' | 'both';

export type SignupOtpChannel = 'email' | 'sms';

export interface SignupStartAddress {
  address_line_1: string;
  country: string;
  city: string;
  state: string;
  latitude?: number;
  longitude?: number;
}

export interface SignupStoreLocation {
  street: string;
  city: string;
  region: string;
  postal_code?: string;
  latitude?: number;
  longitude?: number;
  is_restaurant?: boolean;
  commission_pricing_mode?: CommissionPricingMode;
  operating_hours?: OperatingHours;
}

export interface SignupStartPayload {
  first_name: string;
  last_name: string;
  email: string | null;
  phone_number: string | null;
  personas: SignupStartPersona[];
  user_type_id: SignupStartPersona;
  profile: {
    vehicle_type_id?: string;
    agent_focus?: 'delivery' | 'commercial' | 'both';
    name?: string;
    main_interest?: SignupMainInterest;
    signup_activities?: Array<'store' | 'restaurant' | 'rentals'>;
  };
  /** ISO 3166-1 alpha-2 — preferred over address.country for full signup. */
  country?: string;
  /** First business location when personas includes business. */
  store_location?: SignupStoreLocation;
  /** @deprecated Prefer country + store_location. Kept for guest/legacy clients. */
  address?: SignupStartAddress;
  /** Optional agent referral code when signing up as a business. */
  referral_agent_code?: string;
  /** Optional business website; the backend normalizes it to an absolute http(s) URL. */
  website?: string;
  /** Preferred OTP channel; server validates contact exists for the channel. */
  verification_channel?: SignupOtpChannel;
}

export interface SignupCreatedUser {
  id: string;
  email: string | null;
  first_name: string;
  last_name: string;
  user_type_id: string;
  phone_number: string | null;
  email_verified: boolean;
}

export interface SignupAttemptStartResponse {
  success: boolean;
  attemptId: string;
  channel: SignupOtpChannel;
  expiresAt: string;
  resendAvailableAt: string;
  availableChannels?: SignupOtpChannel[];
  maskedEmail?: string;
  maskedPhone?: string;
}

export interface SignupVerifyOtpResponse {
  success: boolean;
  verified: boolean;
  attemptId: string;
  user: SignupCreatedUser;
  access_token: string;
  id_token?: string;
  refresh_token?: string;
  token_type?: string;
  expires_in?: number;
  scope?: string;
}

export async function getPhoneAvailability(
  phoneE164: string
): Promise<PhoneAvailabilityResponse> {
  return publicApiGet<PhoneAvailabilityResponse>('/auth/phone-availability', {
    phone_number: phoneE164,
  });
}

export async function getEmailAvailability(
  email: string
): Promise<EmailAvailabilityResponse> {
  return publicApiGet<EmailAvailabilityResponse>('/auth/email-availability', {
    email: email.trim().toLowerCase(),
  });
}

export async function postSignupStart(
  payload: SignupStartPayload
): Promise<SignupAttemptStartResponse> {
  return publicApiPost<SignupAttemptStartResponse>('/auth/signup/start', { ...payload, ...activeSignupLanguage() }, {
    headers: { 'x-rendasua-platform': Platform.OS },
  });
}

export async function postSignupResendOtp(
  attemptId: string,
  channel?: SignupOtpChannel
): Promise<SignupAttemptStartResponse> {
  return publicApiPost<SignupAttemptStartResponse>('/auth/signup/resend-otp', {
    attemptId,
    ...(channel ? { channel } : {}),
  });
}

export async function postSignupVerifyOtp(input: {
  attemptId: string;
  otp: string;
}): Promise<SignupVerifyOtpResponse> {
  return publicApiPost<SignupVerifyOtpResponse>('/auth/signup/verify-otp', { ...input, ...activeSignupLanguage() });
}
