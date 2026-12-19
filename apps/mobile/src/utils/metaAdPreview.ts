/** Client-side guard for Meta's signed ad preview iframe URL: https on facebook.com or a subdomain. */
export function isSafeMetaPreviewUrl(value: string | null | undefined): value is string {
  const raw = (value ?? '').trim();
  if (!/^https:\/\//i.test(raw)) return false;
  try {
    const url = new URL(raw);
    const host = url.hostname.toLowerCase();
    return url.protocol === 'https:' && (host === 'facebook.com' || host.endsWith('.facebook.com'));
  } catch {
    return false;
  }
}

/**
 * Navigation allowed inside the in-app preview WebView: the preview itself and Meta's CDN assets.
 * Anything else (store links, app-store links, custom schemes) is blocked so a tap cannot hijack the modal.
 */
export function isAllowedMetaPreviewNavigation(value: string | null | undefined): boolean {
  const raw = (value ?? '').trim();
  if (raw === 'about:blank') return true;
  if (!/^https:\/\//i.test(raw)) return false;
  try {
    const url = new URL(raw);
    const host = url.hostname.toLowerCase();
    return (
      url.protocol === 'https:' &&
      (host === 'facebook.com' ||
        host.endsWith('.facebook.com') ||
        host === 'fbcdn.net' ||
        host.endsWith('.fbcdn.net'))
    );
  } catch {
    return false;
  }
}
