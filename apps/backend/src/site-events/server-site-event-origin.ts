import type { TrackViewerIdentity } from '../tracking/resolve-track-viewer';

// Internal marker: public request bodies cannot mark an event as server-originated.
const serverViewers = new WeakSet<TrackViewerIdentity>();

export function markServerOriginatedViewer(
  viewer: TrackViewerIdentity,
  analyticsIdentity?: ServerAnalyticsIdentity
): TrackViewerIdentity {
  const copy = { ...viewer };
  serverViewers.add(copy);
  if (analyticsIdentity) analyticsIdentities.set(copy, analyticsIdentity);
  return copy;
}

/** PostHog-only identity for pre-auth events; never persisted to site_events. */
export interface ServerAnalyticsIdentity {
  anonymousId: string;
}
const analyticsIdentities = new WeakMap<
  TrackViewerIdentity,
  ServerAnalyticsIdentity
>();

export function getServerAnalyticsIdentity(
  viewer: TrackViewerIdentity
): ServerAnalyticsIdentity | undefined {
  return analyticsIdentities.get(viewer);
}

export function isServerOriginatedViewer(viewer: TrackViewerIdentity): boolean {
  return serverViewers.has(viewer);
}
