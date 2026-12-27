import { useEffect } from 'react';
import { useSessionAuth } from '../../contexts/SessionAuthContext';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import { identifyHeyCatchUser, resetHeyCatchUser } from '../../utils/heycatch';

/** Links HeyCatch activity to the same internal profile id used by PostHog. */
export default function HeyCatchIdentityTracker() {
  const { isAuthenticated, isLoading, isSessionReady } = useSessionAuth();
  const { profile, userType } = useUserProfileContext();

  const profileId = profile?.id?.trim();
  const type = userType || profile?.user_type_id || undefined;
  const country = profile?.country || undefined;
  const language = profile?.preferred_language || undefined;
  const createdAt = profile?.created_at || undefined;

  useEffect(() => {
    if (isLoading || !isSessionReady) return;
    if (!isAuthenticated) {
      resetHeyCatchUser();
      return;
    }
    if (!profileId) return;
    identifyHeyCatchUser(
      profileId,
      {
        user_type: type,
        country_code: country,
        preferred_language: language,
      },
      createdAt
    );
  }, [
    country,
    createdAt,
    isAuthenticated,
    isLoading,
    isSessionReady,
    language,
    profileId,
    type,
  ]);

  return null;
}
