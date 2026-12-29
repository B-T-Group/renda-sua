export const BUSINESS_WEBSITE_MAX_LENGTH = 500;

/** Bare domain for display, e.g. "https://www.myremih.com/" → "myremih.com". */
export function websiteDisplayDomain(url: string | null | undefined): string | null {
  const raw = (url ?? '').trim();
  if (!raw) return null;
  try {
    const parsed = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.replace(/^www\./i, '');
    return host || null;
  } catch {
    return null;
  }
}

/** Only http(s) links may be opened from the store info sheet. */
export function safeWebsiteHref(url: string | null | undefined): string | null {
  const raw = (url ?? '').trim();
  if (!/^https?:\/\//i.test(raw)) return null;
  return websiteDisplayDomain(raw) ? raw : null;
}

/** Light client check; the backend is the authority and normalizes the value. */
export function looksLikeWebsite(value: string): boolean {
  const v = value.trim();
  if (!v) return true;
  if (v.length > BUSINESS_WEBSITE_MAX_LENGTH || /\s/.test(v)) return false;
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(v)?.[1]?.toLowerCase();
  if (scheme && !scheme.includes('.') && scheme !== 'http' && scheme !== 'https') return false;
  if (v.startsWith('//')) return false;
  try {
    const parsed = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
    return /\.[a-z]{2,}$/i.test(parsed.hostname);
  } catch {
    return false;
  }
}
