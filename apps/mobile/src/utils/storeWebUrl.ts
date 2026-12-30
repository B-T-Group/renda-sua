/** App host: store, item and poster pages live on app.rendasua.com (dev-app on DEV). */
function webOrigin(apiUrl: string): string {
  return apiUrl.includes('localhost') || apiUrl.includes('dev.api')
    ? 'https://dev-app.rendasua.com'
    : 'https://app.rendasua.com';
}

/** Marketing host: rendasua.com stays the marketing site. */
function marketingOrigin(apiUrl: string): string {
  return apiUrl.includes('localhost') || apiUrl.includes('dev.api')
    ? 'https://dev.rendasua.com'
    : 'https://rendasua.com';
}

/** Public web URL for a store page (location or business id), matching the API environment. */
export function storeWebUrl(storeId: string, apiUrl: string): string {
  return `${webOrigin(apiUrl)}/store/${storeId}`;
}

/** Public page for businesses thinking about joining. */
export function forBusinessWebUrl(apiUrl: string): string {
  return `${marketingOrigin(apiUrl)}/for-business`;
}

/** Public web URL for a catalog item page, matching the API environment. */
export function itemWebUrl(inventoryItemId: string, apiUrl: string): string {
  return `${webOrigin(apiUrl)}/items/${inventoryItemId}/seo`;
}

/**
 * Printable store poster on the web. Deliberately outside /store/* so the app's
 * universal / app links (which claim /store/*) never capture it.
 */
export function storePosterWebUrl(storeId: string, apiUrl: string): string {
  return `${webOrigin(apiUrl)}/store-poster/${encodeURIComponent(storeId)}`;
}

/** Optional text printed on the store poster, chosen at print time. */
export const STORE_POSTER_LABEL_MAX = 15;

/** Keeps at most 15 characters without cutting an emoji or other surrogate pair in half. */
export function limitStorePosterLabel(value: string): string {
  const cleaned = Array.from(value)
    .map((ch) => {
      const code = ch.codePointAt(0) ?? 0;
      return code < 32 || (code >= 127 && code <= 159) || code === 0x2028 || code === 0x2029 ? ' ' : ch;
    })
    .join('');
  if (cleaned.length <= STORE_POSTER_LABEL_MAX) return cleaned;
  let out = cleaned.slice(0, STORE_POSTER_LABEL_MAX);
  const last = out.charCodeAt(out.length - 1);
  if (last >= 0xd800 && last <= 0xdbff) out = out.slice(0, -1);
  return out;
}

export function normalizeStorePosterLabel(value?: string | null): string {
  if (!value) return '';
  // Trim first so surrounding whitespace does not use up the 15 characters.
  return limitStorePosterLabel(value.trim()).trim();
}

/** Carries the optional print label to the web poster, where the poster is printed. */
export function storePosterUrlWithLabel(posterUrl: string, label?: string | null): string {
  const normalized = normalizeStorePosterLabel(label);
  if (!normalized) return posterUrl;
  return posterUrl + (posterUrl.includes('?') ? '&' : '?') + 'label=' + encodeURIComponent(normalized);
}
