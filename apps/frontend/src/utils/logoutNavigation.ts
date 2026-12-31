import { appOrigin, getSiteHostRole } from './siteHosts';
import { validateReturnTo } from './returnToValidator';

const SWITCH_KEY = 'rendasua.switchAccountReturnTo';

/** Auth0 return destination: the app origin, which renders the marketplace for visitors. */
export function logoutAuth0ReturnTo(): string {
  return getSiteHostRole() === 'marketing'
    ? appOrigin()
    : window.location.origin;
}

export function logoutMarketplaceUrl(): string {
  if (getSiteHostRole() === 'combined') {
    return window.location.origin + '/items';
  }
  return logoutAuth0ReturnTo() + '/';
}

export function redirectAfterLogout(): void {
  window.location.replace(logoutMarketplaceUrl());
}

export function currentRouteReturnTo(location: {
  pathname: string;
  search: string;
  hash: string;
}): string {
  const candidates = [
    location.pathname + location.search + location.hash,
    location.pathname + location.search,
    location.pathname,
  ];
  for (const candidate of candidates) {
    if (validateReturnTo(candidate) === candidate) return candidate;
  }
  return '/items';
}

export function rememberSwitchAccountRoute(): void {
  try {
    sessionStorage.setItem(
      SWITCH_KEY,
      JSON.stringify({
        path: currentRouteReturnTo(window.location),
        at: Date.now(),
      })
    );
  } catch {
    // Storage may be unavailable; the user then lands on the marketplace.
  }
}

export function clearSwitchAccountRoute(): void {
  try {
    sessionStorage.removeItem(SWITCH_KEY);
  } catch {
    // Ignore unavailable storage.
  }
}

/** After an Auth0 account switch returns to the app origin, reopen the original route. */
export function restoreSwitchAccountRoute(): void {
  try {
    const raw = sessionStorage.getItem(SWITCH_KEY);
    if (!raw) return;
    sessionStorage.removeItem(SWITCH_KEY);
    const saved = JSON.parse(raw) as { path?: string; at?: number };
    if (
      window.location.pathname !== '/' ||
      !saved.path ||
      !saved.at ||
      Date.now() - saved.at > 5 * 60 * 1000
    ) {
      return;
    }
    const path = validateReturnTo(saved.path);
    if (path === saved.path) {
      window.history.replaceState(null, '', path);
    }
  } catch {
    // Ignore unavailable storage or malformed data.
  }
}
