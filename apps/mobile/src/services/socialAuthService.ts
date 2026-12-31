import { activeSignupLanguage } from '../utils/signupLanguage';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { getApiUrl } from '../config/auth0';

export type SocialProvider = 'google' | 'apple';

export interface NativeSocialProviders {
  google: boolean;
  apple: boolean;
}

export type SocialAuthOutcome =
  | {
      status: 'signed_in';
      accessToken: string;
      refreshToken?: string;
      idToken?: string;
      expiresIn: number;
      user: Record<string, unknown>;
      promptAddPhone?: boolean;
      pendingDraftId?: string;
      pendingBusinessName?: string;
      isNewAccount?: boolean;
      needsBusinessOnboarding?: boolean;
      welcomeBack?: boolean;
    }
  | {
      status: 'confirm_required';
      provider: SocialProvider;
      finishToken: string;
      prefill: {
        name?: string;
        firstName?: string;
        lastName?: string;
        email?: string;
        isPrivateRelay?: boolean;
      };
    }
  | {
      status: 'email_mismatch';
      provider: SocialProvider;
      email?: string;
      typedEmail?: string;
    }
  | {
      status: 'link_required';
      provider: SocialProvider;
      linkToken: string;
      maskedEmail?: string;
      maskedPhone?: string;
      availableChannels: Array<'email' | 'sms'>;
    }
  | {
      status: 'finish_required';
      provider: SocialProvider;
      finishToken: string;
      prefill: {
        name?: string;
        firstName?: string;
        lastName?: string;
        email?: string;
        isPrivateRelay?: boolean;
      };
      intent?: string;
      referralCode?: string;
    };

function loadGoogleSigninModule(): any | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const mod = require('@react-native-google-signin/google-signin');
    return mod?.GoogleSignin ?? null;
  } catch {
    return null;
  }
}

function loadAppleAuthModule(): any | null {
  if (Platform.OS !== 'ios') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    return require('expo-apple-authentication');
  } catch {
    return null;
  }
}

function getExtraConfig(): { googleWebClientId: string; googleIosClientId: string } {
  const extra = (Constants?.expoConfig?.extra ?? {}) as Record<string, unknown>;
  return {
    googleWebClientId: String(extra.googleWebClientId || process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || '').trim(),
    googleIosClientId: String(extra.googleIosClientId || process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || '').trim(),
  };
}

let googleConfigured = false;

/**
 * Returns which native social providers can be shown on this device.
 * - Google: iOS & Android when native SDK is linked AND googleWebClientId is configured.
 * - Apple: iOS ONLY (never Android), when expo-apple-authentication is linked & available.
 */
export async function getAvailableNativeSocialProviders(deps?: {
  platformOs?: string;
  googleModule?: any;
  appleModule?: any;
  googleWebClientId?: string;
}): Promise<NativeSocialProviders> {
  const os = deps?.platformOs ?? Platform.OS;
  const googleMod = deps !== undefined && 'googleModule' in deps ? deps.googleModule : loadGoogleSigninModule();
  const appleMod = deps !== undefined && 'appleModule' in deps ? deps.appleModule : loadAppleAuthModule();
  const webClientId = deps?.googleWebClientId ?? getExtraConfig().googleWebClientId;

  const google = Boolean(googleMod && webClientId);
  let apple = false;
  if (os === 'ios' && appleMod?.isAvailableAsync) {
    try {
      apple = Boolean(await appleMod.isAvailableAsync());
    } catch {
      apple = false;
    }
  }
  return { google, apple };
}

async function postSocialJson<T>(path: string, body: Record<string, unknown>): Promise<T> {
  const base = getApiUrl().replace(/\/$/, '');
  const res = await fetch(`${base}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Rendasua-Platform': 'mobile',
      'X-Client-Platform': 'mobile',
    },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.error || 'Social sign-in failed') as Error & {
      status?: number;
      code?: string;
    };
    err.status = res.status;
    err.code = data?.code;
    throw err;
  }
  return data as T;
}

export async function signInWithGoogleNative(opts?: {
  intent?: string;
  referralCode?: string;
  surface?: string;
  businessActivities?: string[];
  draftId?: string;
  onProviderSuccess?: () => void;
}): Promise<SocialAuthOutcome> {
  const GoogleSignin = loadGoogleSigninModule();
  const { googleWebClientId, googleIosClientId } = getExtraConfig();
  if (!GoogleSignin || !googleWebClientId) {
    throw new Error('Google sign-in is not configured on this build');
  }
  if (!googleConfigured) {
    GoogleSignin.configure({
      webClientId: googleWebClientId,
      iosClientId: googleIosClientId || undefined,
      offlineAccess: false,
    });
    googleConfigured = true;
  }
  if (Platform.OS === 'android' && GoogleSignin.hasPlayServices) {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
  }
  const response = await GoogleSignin.signIn();
  const idToken = response?.data?.idToken ?? response?.idToken;
  if (!idToken) {
    throw new Error('Google sign-in was cancelled');
  }
  opts?.onProviderSuccess?.();
  return postSocialJson<SocialAuthOutcome>('/auth/social/native', {
    ...activeSignupLanguage(),
    provider: 'google',
    idToken,
    intent: opts?.intent,
    businessActivities: opts?.businessActivities?.length
      ? opts.businessActivities
      : undefined,
    referralCode: opts?.referralCode,
    surface: opts?.surface || 'mobile',
    ...(opts?.draftId ? { draftId: opts.draftId } : {}),
  });
}

export async function signInWithAppleNative(opts?: {
  intent?: string;
  referralCode?: string;
  surface?: string;
  businessActivities?: string[];
  draftId?: string;
  onProviderSuccess?: () => void;
}): Promise<SocialAuthOutcome> {
  if (Platform.OS !== 'ios') {
    throw new Error('Apple sign-in is only supported on iOS');
  }
  const AppleAuth = loadAppleAuthModule();
  if (!AppleAuth) {
    throw new Error('Apple sign-in is not available on this build');
  }
  const cred = await AppleAuth.signInAsync({
    requestedScopes: [
      AppleAuth.AppleAuthenticationScope.FULL_NAME,
      AppleAuth.AppleAuthenticationScope.EMAIL,
    ],
  });
  if (!cred?.authorizationCode) {
    throw new Error('Apple sign-in was cancelled');
  }
  opts?.onProviderSuccess?.();
  return postSocialJson<SocialAuthOutcome>('/auth/social/native', {
    ...activeSignupLanguage(),
    provider: 'apple',
    authorizationCode: cred.authorizationCode,
    firstName: cred.fullName?.givenName || undefined,
    lastName: cred.fullName?.familyName || undefined,
    email: cred.email || undefined,
    intent: opts?.intent,
    businessActivities: opts?.businessActivities?.length
      ? opts.businessActivities
      : undefined,
    referralCode: opts?.referralCode,
    surface: opts?.surface || 'mobile',
    ...(opts?.draftId ? { draftId: opts.draftId } : {}),
  });
}

/** Discard the native provider session for a social identity that has no account. */
export async function signOutPendingSocialIdentity(provider: SocialProvider): Promise<void> {
  if (provider !== 'google') return; // Apple Sign-In keeps no local session to revoke on device.
  try {
    const GoogleSignin = loadGoogleSigninModule();
    if (!GoogleSignin?.signOut) return;
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, 3000);
      Promise.resolve()
        .then(() => GoogleSignin.signOut())
        .catch(() => {})
        .finally(() => {
          clearTimeout(timer);
          resolve();
        });
    });
  } catch {
    // The pending token is discarded by the caller even if the provider is unavailable.
  }
}

export function startSocialLinkOtp(input: {
  token: string;
  channel?: 'email' | 'sms';
  identifier?: string;
}) {
  return postSocialJson<{
    success: true;
    channel: 'email' | 'sms';
    maskedDestination: string;
  }>('/auth/social/link/start', input);
}

export function confirmSocialLinkOtp(input: {
  token: string;
  code: string;
  channel?: 'email' | 'sms';
  identifier?: string;
}) {
  return postSocialJson<Extract<SocialAuthOutcome, { status: 'signed_in' }>>(
    '/auth/social/link/confirm',
    input
  );
}

export function finishSocialSignupNative(input: {
  finishToken: string;
  firstName: string;
  lastName?: string;
  countryCode: string;
  persona: 'client' | 'business' | 'agent';
  businessName?: string;
  referralCode?: string;
  intent?: string;
  businessActivities?: string[];
  acceptedTerms: boolean;
}) {
  return postSocialJson<Extract<SocialAuthOutcome, { status: 'signed_in' }>>(
    '/auth/social/finish',
    { ...input, ...activeSignupLanguage() }
  );
}

