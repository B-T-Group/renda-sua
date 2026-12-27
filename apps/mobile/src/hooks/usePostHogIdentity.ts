import { useEffect } from 'react';
import { reaction } from 'mobx';
import i18n from 'i18next';
import type { RootStore } from '../stores/RootStore';
import {
  identifyPostHogUser,
  initPostHog,
  resetPostHogUser,
} from '../services/posthog';
import { identifyHeyCatchUser, resetHeyCatchUser } from '../services/heycatch';
import { decodeHasuraUserIdFromAccessToken } from '../utils/jwtHasura';

export function syncPostHogIdentity(store: RootStore): () => void {
  initPostHog();

  const readIdentity = () => {
    const { auth, persona, market } = store;
    if (!auth.isAuthenticated) {
      return { signedIn: false as const };
    }
    const token = auth.tokens?.accessToken;
    const tokenUserId = token ? decodeHasuraUserIdFromAccessToken(token) : undefined;
    const userId = tokenUserId || persona.hasuraUserId;
    const language = (i18n.language || '').split('-')[0];
    return {
      signedIn: true as const,
      userId: userId || undefined,
      userType:
        persona.loadState === 'ready' ? persona.activePersona : auth.user?.role,
      country: market.selectedCountryCode || undefined,
      language: language === 'en' || language === 'fr' ? language : undefined,
    };
  };

  const apply = (identity: ReturnType<typeof readIdentity>) => {
    if (!identity.signedIn) {
      void resetHeyCatchUser();
      resetPostHogUser();
    } else if (identity.userId) {
      const traits = {
        user_type: identity.userType,
        country_code: identity.country,
        preferred_language: identity.language,
      };
      void identifyHeyCatchUser(identity.userId, traits);
      identifyPostHogUser(identity.userId, traits);
    }
  };

  const dispose = reaction(readIdentity, apply, {
    fireImmediately: true,
    equals: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  });
  const onLanguageChanged = () => apply(readIdentity());
  i18n.on('languageChanged', onLanguageChanged);

  return () => {
    dispose();
    i18n.off('languageChanged', onLanguageChanged);
  };
}

export function usePostHogIdentity(store: RootStore, hydrated: boolean): void {
  useEffect(() => {
    if (!hydrated) return;
    try {
      return syncPostHogIdentity(store);
    } catch {
      console.warn('PostHog identity tracking failed');
      return undefined;
    }
  }, [store, hydrated]);
}
