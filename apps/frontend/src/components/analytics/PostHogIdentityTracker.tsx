import { useEffect, useRef } from 'react';
import { useSessionAuth } from '../../contexts/SessionAuthContext';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import {
  identifyPostHogUser,
  resetPostHogUserIfIdentified,
} from '../../utils/posthog';

/** Links PostHog activity to the Rendasua profile id used by backend events. */
export default function PostHogIdentityTracker() {
  const { isAuthenticated, isLoading, isSessionReady } = useSessionAuth();
  const { profile, userType } = useUserProfileContext();
  const lastIdentity = useRef<string | null>(null);

  const profileId = profile?.id?.trim();
  const type = userType || profile?.user_type_id || undefined;
  const country = profile?.country || undefined;
  const language = profile?.preferred_language || undefined;

  useEffect(() => {
    if (isLoading || !isSessionReady) return;
    if (!isAuthenticated) {
      resetPostHogUserIfIdentified();
      lastIdentity.current = null;
      return;
    }
    if (!profileId) return;
    const identity = JSON.stringify([profileId, type, country, language]);
    if (lastIdentity.current === identity) return;
    lastIdentity.current = identity;
    identifyPostHogUser(profileId, {
      user_type: type,
      country_code: country,
      preferred_language: language,
    });
  }, [
    country,
    isAuthenticated,
    isLoading,
    isSessionReady,
    language,
    profileId,
    type,
  ]);

  return null;
}
