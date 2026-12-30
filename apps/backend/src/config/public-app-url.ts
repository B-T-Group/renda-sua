/**
 * Public origins of the two web hosts.
 *
 * rendasua.com (and dev.rendasua.com) is the marketing site; the signed-in app,
 * sign-in, signup, marketplace, cart and checkout live on app.rendasua.com
 * (dev-app.rendasua.com on DEV). Links the backend sends to people (emails,
 * WhatsApp/SMS links, payment returns, share pages, catalog feeds) must point
 * at the app host. Old rendasua.com links still work: the marketing host
 * redirects app routes to the same path on the app host.
 */

const APP_HOST_BY_MARKETING_HOST: Record<string, string> = {
  'rendasua.com': 'app.rendasua.com',
  'www.rendasua.com': 'app.rendasua.com',
  'dev.rendasua.com': 'dev-app.rendasua.com',
};

function stripTrailingSlash(url: string): string {
  return url.replace(/\/+$/, '');
}

/** Maps a marketing origin to its app origin; any other origin is returned unchanged. */
export function toAppOrigin(origin: string): string {
  const trimmed = stripTrailingSlash(origin.trim());
  try {
    const url = new URL(trimmed);
    const appHost = APP_HOST_BY_MARKETING_HOST[url.hostname.toLowerCase()];
    if (!appHost) return trimmed;
    url.hostname = appHost;
    return stripTrailingSlash(url.toString());
  } catch {
    return trimmed;
  }
}

/**
 * App origin for links. PUBLIC_APP_WEB_URL wins when set; otherwise it is
 * derived from PUBLIC_WEB_APP_URL so no environment change is needed.
 */
export function resolvePublicAppUrl(
  env: NodeJS.ProcessEnv = process.env
): string {
  const explicit = env.PUBLIC_APP_WEB_URL?.trim();
  if (explicit) return stripTrailingSlash(explicit);
  return toAppOrigin(env.PUBLIC_WEB_APP_URL || 'https://rendasua.com');
}
