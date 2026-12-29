/**
 * Fire-and-forget hook for real merchant activity. Dependency-free so the
 * Hasura, delegation, WhatsApp and assistant code can call it without new
 * constructor wiring. Inert until MerchantPresenceService registers a sink.
 */
export interface MerchantActivity {
  businessId: string;
  /** Set for staff / till-phone activity; omitted for owner activity (all locations). */
  locationId?: string | null;
}

type Sink = (activity: MerchantActivity) => void;
let sink: Sink | null = null;

export function setMerchantActivitySink(next: Sink | null): void {
  sink = next;
}

export function recordMerchantActivity(activity: MerchantActivity): void {
  if (!sink || !activity.businessId) return;
  try {
    sink(activity);
  } catch {
    // Presence must never fail the request that produced it.
  }
}

/** Requests that run on a timer, in the background, or as platform staff. */
const SKIPPED_PATHS: RegExp[] = [
  /^\/locations\/agent\/me$/,
  /^\/locations\/orders\/[^/]+\/agent-location$/,
  /^\/messages\/unread-count$/,
  /^\/notifications\/(push-token|push-subscribe|internal)(\/|$)/,
  /^\/auth\//,
  /(^|\/)admin(\/|$)/,
];

export function isPresenceSkippedPath(url: string | undefined | null): boolean {
  if (!url) return false;
  const path = url
    .split('?')[0]
    .toLowerCase()
    .replace(/\/+$/, '')
    .replace(/^\/api(?=\/)/, '');
  return SKIPPED_PATHS.some((re) => re.test(path));
}
