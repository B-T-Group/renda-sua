import { useEffect, useRef } from 'react';
import { useSessionAuth } from '../contexts/SessionAuthContext';
import { useUserProfileContext } from '../contexts/UserProfileContext';
import { decideStorePageView } from '../utils/storePageView';
import { useTrackSiteEvent } from './useTrackSiteEvent';

/**
 * Fire-and-forget store view for boost stats. Sends `store.page_viewed` once per
 * store location per page mount, after the store has loaded. Never blocks render.
 * Skips owner preview and the store's own owner / staff.
 */
export function useTrackStorePageView(input: {
  locationId?: string | null;
  businessId?: string | null;
  ready: boolean;
  previewMode?: boolean;
}) {
  const { isAuthenticated } = useSessionAuth();
  const { profile, loading, delegations } = useUserProfileContext();
  const { trackSiteEvent } = useTrackSiteEvent();
  const trackedRef = useRef<Set<string>>(new Set());
  const { locationId, businessId, ready, previewMode } = input;

  useEffect(() => {
    if (!ready || !locationId) return;
    if (trackedRef.current.has(locationId)) return;
    const decision = decideStorePageView({
      locationId,
      businessId,
      previewMode,
      isAuthenticated,
      profile: isAuthenticated
        ? profile
          ? { business: profile.business ?? null, delegations }
          : undefined
        : null,
      profileLoading: isAuthenticated && (loading || !profile),
    });
    if (decision !== 'track') return;
    trackedRef.current.add(locationId);
    void trackSiteEvent({
      eventType: 'store.page_viewed',
      subjectType: 'business_location',
      subjectId: locationId,
      metadata: { platform: 'web' },
    });
  }, [
    ready,
    locationId,
    businessId,
    previewMode,
    isAuthenticated,
    profile,
    loading,
    delegations,
    trackSiteEvent,
  ]);
}
