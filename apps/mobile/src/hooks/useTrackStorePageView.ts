import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { trackSiteEvent } from '../services/analytics/AppEventsService';
import { useStore } from '../stores/RootStore';
import { useProfileMe } from './useProfileMe';
import { decideStorePageView } from '../utils/storePageView';

/**
 * Fire-and-forget store view for boost stats. Sends `store.page_viewed` once per
 * store location per screen mount, after the store has loaded. Never blocks render.
 * Skips owner preview and the store's own owner / staff.
 */
export function useTrackStorePageView(input: {
  locationId?: string | null;
  businessId?: string | null;
  ready: boolean;
  previewMode?: boolean;
}) {
  const { auth } = useStore();
  const isAuthenticated = !!auth.isAuthenticated;
  // Shared cached profile (same request the rest of the app uses); guests never fetch.
  const { me, loading } = useProfileMe(isAuthenticated);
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
      profile: isAuthenticated ? (loading && !me ? undefined : me) : null,
      profileLoading: isAuthenticated && loading && !me,
    });
    if (decision !== 'track') return;
    trackedRef.current.add(locationId);
    trackSiteEvent({
      eventType: 'store.page_viewed',
      subjectType: 'business_location',
      subjectId: locationId,
      metadata: { platform: Platform.OS === 'ios' ? 'ios' : 'android' },
    });
  }, [ready, locationId, businessId, previewMode, isAuthenticated, me, loading]);
}
