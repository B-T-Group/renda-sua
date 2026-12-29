import type { PersonaSlug } from './persona';
import type { AgentLocationTrackingConsent } from './agentLocationConsent';
import type { ActiveContext, DelegationGrant } from './delegation';

export interface MeUser {
  id: string;
  user_type_id?: string;
  personas?: PersonaSlug[];
  client?: { id?: string } | null;
  agent?: {
    id?: string;
    vehicle_type_id?: string | null;
    agent_code?: string;
    focus?: import('./agentFocus').AgentFocus;
    /** Set once the agent picked a focus; null = show the earn choice once. */
    focus_confirmed_at?: string | null;
    is_verified?: boolean;
    status?: string;
    is_available?: boolean;
    location_tracking_consent_ios?: AgentLocationTrackingConsent;
    location_tracking_consent_android?: AgentLocationTrackingConsent;
  } | null;
  business?: {
    id?: string;
    name?: string;
    is_verified?: boolean;
    lifecycle_status?: string | null;
    can_accept_orders?: boolean;
    setup_complete?: boolean;
    main_interest?: 'sell_items' | 'rent_items' | 'both';
    /** Null = the business never picked a focus; ask "What does your business do?" once. */
    main_interest_confirmed_at?: string | null;
    ai_tokens?: number;
    /** Optional business website (absolute http(s) URL); null when not set. */
    website_url?: string | null;
    /** @deprecated Removed from API; use is_superuser / permissions */
    is_admin?: boolean;
    account_type?: 'STANDARD' | 'PREMIUM' | 'ELITE';
    account_type_locked_until?: string | null;
  } | null;
  email?: string;
  first_name?: string;
  last_name?: string;
  /** From Hasura `users.phone_number` (may be set even when Auth0 userinfo has no phone). */
  phone_number?: string | null;
  email_verified?: boolean | null;
  phone_number_verified?: boolean | null;
  /**
   * From `GET /users/me` (backend #1131): true when the current phone can sign in, i.e. it is
   * verified by code or a legacy phone that was on the account before add-phone confirmation.
   */
  phone_signin_capable?: boolean | null;
  profile_picture_url?: string | null;
  timezone?: string | null;
  preferred_language?: string | null;
  created_at?: string;
  /** User-level referral code (persona-agnostic). */
  referral_code?: string | null;
  /** Internal Rendasua employee — higher referral commission. */
  internal?: boolean;
  /** ISO alpha-2 from primary address (GET /users/me). */
  country?: string | null;
  /** Display currency from supported_country_states (GET /users/me). */
  currency?: string | null;
  is_stripe_enabled?: boolean;
  roles?: string[];
  permissions?: string[];
  is_superuser?: boolean;
  /** Additive when location_delegations flag is on (also on MeResponse). */
  delegations?: DelegationGrant[];
  active_context?: ActiveContext | null;
}

export interface MeResponse {
  success: boolean;
  message?: string;
  user?: MeUser;
  userId?: string;
  /** True when /me just created a legacy personal wallet. */
  personalAccountCreated?: boolean;
  /** Session persona when present (null for delegation-only users). */
  active_persona?: PersonaSlug | null;
  /** Location grants when location_delegations flag is on. */
  delegations?: DelegationGrant[];
  /** Active persona or delegation context when flag is on. */
  active_context?: ActiveContext | null;
  auth0User?: {
    sub?: string;
    email?: string;
    email_verified?: boolean;
  };
}

/** `POST /users/me/update` */
export interface UpdateMeResponse {
  success: boolean;
  user?: MeUser;
  error?: string;
}

/** `POST /users/me/phone` */
export interface SetMyPhoneResponse {
  success: boolean;
  message?: string;
  error?: string;
  user?: MeUser;
}

/** `POST /users/me/update-email` */
export interface UpdateMyEmailResponse {
  success: boolean;
  message?: string;
  error?: string;
  user?: MeUser;
}

/** `POST /users/me/phone/verification/start` (backend #1131) */
export interface PhoneSignInVerificationStartResponse {
  success: boolean;
  alreadyVerified: boolean;
  maskedPhone: string;
  codeExpiresAt?: string;
  resendAvailableAt?: string;
}

/** `POST /users/me/phone/verification/confirm` (backend #1131) */
export interface PhoneSignInVerificationConfirmResponse {
  success: boolean;
  user?: Pick<MeUser, 'id'> & {
    phone_number?: string | null;
    phone_number_verified?: boolean | null;
  };
}
