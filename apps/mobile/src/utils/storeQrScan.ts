/**
 * Parse a scanned QR payload into a Rendasua store id.
 *
 * Store QR codes (#1156 / #1157) encode the public store link
 * `https://rendasua.com/store/<business_location_id>` (dev.rendasua.com on DEV).
 * Unlike the generic deep-link parser (`extractAppPath`, see issue #1158), a
 * scanned code comes from an arbitrary camera source, so the host must be a
 * Rendasua host (or the `rendasua://` scheme) and the path must be a store path.
 */

export const RENDASUA_QR_HOSTS = ['rendasua.com', 'www.rendasua.com', 'dev.rendasua.com', 'app.rendasua.com', 'dev-app.rendasua.com'];

const STORE_ID = /^[A-Za-z0-9_-]{1,128}$/;

function decodeId(raw: string): string | null {
  try {
    const id = decodeURIComponent(raw);
    return STORE_ID.test(id) ? id : null;
  } catch {
    return null;
  }
}

function storeIdFromSegments(segments: string[]): string | null {
  if (segments[0] === 'app') segments = segments.slice(1);
  if (segments.length !== 2 || segments[0] !== 'store') return null;
  return decodeId(segments[1]);
}

/** Returns the store (business location) id, or null when not a Rendasua store QR. */
export function parseStoreQrPayload(raw: string | null | undefined): string | null {
  const text = (raw ?? '').trim();
  if (!text) return null;
  let parsed: URL;
  try {
    parsed = new URL(text);
  } catch {
    return null;
  }
  const segments = parsed.pathname.split('/').filter(Boolean);
  if (parsed.protocol === 'rendasua:') {
    // rendasua://store/<id> or rendasua://app/store/<id>
    const host = parsed.hostname.toLowerCase();
    return storeIdFromSegments(host ? [host, ...segments] : segments);
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  if (!RENDASUA_QR_HOSTS.includes(parsed.hostname.toLowerCase())) return null;
  return storeIdFromSegments(segments);
}
