import type { TrackViewerIdentity } from '../tracking/resolve-track-viewer';

// Internal marker: public request bodies cannot mark an event as server-originated.
const serverViewers = new WeakSet<TrackViewerIdentity>();

export function markServerOriginatedViewer(
  viewer: TrackViewerIdentity
): TrackViewerIdentity {
  const copy = { ...viewer };
  serverViewers.add(copy);
  return copy;
}

export function isServerOriginatedViewer(viewer: TrackViewerIdentity): boolean {
  return serverViewers.has(viewer);
}
