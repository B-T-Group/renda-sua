/**
 * Store page views (site event `store.page_viewed`, subject business_location).
 * Owner / staff views of their own store are not counted.
 */

export type StoreViewerProfile = {
  business?: { id?: string | null } | null;
  delegations?: Array<{ businessId?: string | null; locationId?: string | null }> | null;
} | null | undefined;

export type StoreViewDecision = 'track' | 'skip' | 'wait';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function decideStorePageView(input: {
  locationId?: string | null;
  businessId?: string | null;
  previewMode?: boolean;
  isAuthenticated: boolean;
  /** Signed-in profile; undefined while unknown. */
  profile: StoreViewerProfile | undefined;
  profileLoading?: boolean;
}): StoreViewDecision {
  const { locationId, businessId, previewMode, isAuthenticated, profile, profileLoading } = input;
  if (previewMode) return 'skip';
  if (!locationId || !UUID_RE.test(locationId)) return 'wait';
  if (!isAuthenticated) return 'track';
  if (profileLoading || profile === undefined) return 'wait';
  if (profile === null) return 'track';
  const ownBusinessId = profile.business?.id ?? null;
  if (ownBusinessId && businessId && ownBusinessId === businessId) return 'skip';
  const staff = (profile.delegations ?? []).some(
    (d) => (businessId && d.businessId === businessId) || d.locationId === locationId
  );
  return staff ? 'skip' : 'track';
}
