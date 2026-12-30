import { isMarketingPath, normalizePath } from './marketingRoutes';

/**
 * Web host split.
 *
 * Marketing hosts (rendasua.com, www.rendasua.com, dev.rendasua.com) serve only
 * the marketing pages. App hosts (app.rendasua.com, dev-app.rendasua.com) serve
 * sign-in, signup, onboarding, the marketplace, cart, checkout and every
 * persona app. Localhost and unknown hosts serve everything on one host.
 */

export type SiteHostRole = 'marketing' | 'app' | 'combined';

interface HostPair {
  marketingHost: string;
  marketingOrigin: string;
  appOrigin: string;
}

const PROD: HostPair = {
  marketingHost: 'rendasua.com',
  marketingOrigin: 'https://rendasua.com',
  appOrigin: 'https://app.rendasua.com',
};

const DEV: HostPair = {
  marketingHost: 'dev.rendasua.com',
  marketingOrigin: 'https://dev.rendasua.com',
  appOrigin: 'https://dev-app.rendasua.com',
};

const MARKETING_HOSTS: Record<string, HostPair> = {
  'rendasua.com': PROD,
  'www.rendasua.com': PROD,
  'dev.rendasua.com': DEV,
};

const APP_HOSTS: Record<string, HostPair> = {
  'app.rendasua.com': PROD,
  'dev-app.rendasua.com': DEV,
};

function envOrigin(name: 'REACT_APP_MARKETING_ORIGIN' | 'REACT_APP_APP_ORIGIN'): string | null {
  const value = (process.env[name] || '').trim().replace(/\/+$/, '');
  return value || null;
}

function currentHostname(): string {
  if (typeof window === 'undefined') return '';
  return (window.location.hostname || '').toLowerCase();
}

export function getSiteHostRole(hostname = currentHostname()): SiteHostRole {
  const host = hostname.toLowerCase();
  if (MARKETING_HOSTS[host]) return 'marketing';
  if (APP_HOSTS[host]) return 'app';
  return 'combined';
}

function pairFor(hostname: string): HostPair {
  const host = hostname.toLowerCase();
  return MARKETING_HOSTS[host] || APP_HOSTS[host] || PROD;
}

/** Origin of the marketing site for the current environment. */
export function marketingOrigin(hostname = currentHostname()): string {
  return envOrigin('REACT_APP_MARKETING_ORIGIN') || pairFor(hostname).marketingOrigin;
}

/** Origin of the web app for the current environment. */
export function appOrigin(hostname = currentHostname()): string {
  const override = envOrigin('REACT_APP_APP_ORIGIN');
  if (override) return override;
  if (getSiteHostRole(hostname) === 'combined') {
    return typeof window !== 'undefined' ? window.location.origin : PROD.appOrigin;
  }
  return pairFor(hostname).appOrigin;
}

/**
 * Canonical origin for public app pages (items, stores, ...). Unlike
 * appOrigin(), localhost resolves to the production app host so canonicals
 * never point at a developer machine.
 */
export function canonicalAppOrigin(hostname = currentHostname()): string {
  const override = envOrigin('REACT_APP_APP_ORIGIN');
  if (override) return override;
  return pairFor(hostname).appOrigin;
}

export function canonicalMarketingOrigin(hostname = currentHostname()): string {
  return envOrigin('REACT_APP_MARKETING_ORIGIN') || pairFor(hostname).marketingOrigin;
}

function joinPath(origin: string, path: string, search = '', hash = ''): string {
  return origin + path + search + hash;
}

/**
 * Link from a marketing page to an app route. Absolute on the marketing host,
 * relative elsewhere so local development stays on one host.
 */
export function appHref(path: string, hostname = currentHostname()): string {
  if (getSiteHostRole(hostname) !== 'marketing') return path;
  return appOrigin(hostname) + path;
}

/** Link from an app page to a marketing route. */
export function marketingHref(path: string, hostname = currentHostname()): string {
  if (getSiteHostRole(hostname) !== 'app') return path;
  return marketingOrigin(hostname) + path;
}

/** Sign-in entry on the app (the OTP login flow). */
export const APP_SIGN_IN_PATH = '/auth/otp?flow=login';
export const APP_SIGN_UP_PATH = '/signup';

export interface LocationLike {
  hostname: string;
  pathname: string;
  search: string;
  hash: string;
}

/**
 * Absolute URL to load on the other host, or null when the current location
 * belongs on this host.
 */
export function crossHostRedirectUrl(loc: LocationLike): string | null {
  const role = getSiteHostRole(loc.hostname);
  if (role === 'combined') return null;
  const path = normalizePath(loc.pathname);
  const marketing = isMarketingPath(loc.pathname);

  if (role === 'marketing') {
    if (path === '/' && new URLSearchParams(loc.search).get('openApp') === '1') {
      // Legacy app entry (?openApp=1) from before the host split.
      const params = new URLSearchParams(loc.search);
      params.delete('openApp');
      const rest = params.toString();
      return joinPath(appOrigin(loc.hostname), '/', rest ? '?' + rest : '', loc.hash);
    }
    if (marketing) return null;
    return joinPath(appOrigin(loc.hostname), loc.pathname, loc.search, loc.hash);
  }

  // App host.
  if (path === '/') return null; // handled by the app entry (SmartHome)
  if (marketing) {
    return joinPath(
      marketingOrigin(loc.hostname),
      loc.pathname,
      loc.search,
      loc.hash
    );
  }
  return null;
}

/** Redirects to the other host when needed. Returns true when redirecting. */
export function applyCrossHostRedirect(): boolean {
  if (typeof window === 'undefined') return false;
  const target = crossHostRedirectUrl(window.location);
  if (!target) return false;
  window.location.replace(target);
  return true;
}

/** Canonical origin for a path: marketing pages on rendasua.com, app pages on app.rendasua.com. */
export function canonicalOriginForPath(pathname: string, hostname = currentHostname()): string {
  return isMarketingPath(pathname)
    ? canonicalMarketingOrigin(hostname)
    : canonicalAppOrigin(hostname);
}
