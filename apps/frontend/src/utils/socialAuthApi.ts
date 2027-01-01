import { activeSignupLanguage } from './signupLanguage';
import { environment } from '../config/environment';

export type SocialProvider = 'google' | 'apple';

export interface SocialProvidersStatus {
  google: boolean;
  apple: boolean;
}

let cachedProvidersPromise: Promise<SocialProvidersStatus> | null = null;

export function resetSocialProvidersCache(): void {
  cachedProvidersPromise = null;
}

export function fetchSocialProviders(): Promise<SocialProvidersStatus> {
  if (typeof fetch !== 'function') {
    return Promise.resolve({ google: false, apple: false });
  }
  if (!cachedProvidersPromise) {
    const base = environment.apiUrl.replace(/\/$/, '');
    cachedProvidersPromise = fetch(`${base}/auth/social/providers`, {
      credentials: 'include',
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => ({
        google: Boolean(data?.providers?.google),
        apple: Boolean(data?.providers?.apple),
      }))
      .catch(() => ({ google: false, apple: false }));
  }
  return cachedProvidersPromise;
}

export function buildWebSocialStartUrl(input: {
  provider: SocialProvider;
  intent?: string;
  activities?: string[];
  referralCode?: string;
  returnTo?: string;
  surface?: string;
  draftId?: string;
}): string {
  const base = environment.apiUrl.replace(/\/$/, '');
  const params = new URLSearchParams({ provider: input.provider });
  if (input.intent) params.set('intent', input.intent);
  if (input.activities?.length) params.set('activities', input.activities.join(','));
  if (input.referralCode) params.set('referralCode', input.referralCode);
  if (input.returnTo) params.set('returnTo', input.returnTo);
  if (input.surface) params.set('surface', input.surface);
  if (input.draftId) params.set('draftId', input.draftId);
  const language = activeSignupLanguage().preferred_language;
  if (language) params.set('preferred_language', language);
  return `${base}/auth/social/start?${params.toString()}`;
}


