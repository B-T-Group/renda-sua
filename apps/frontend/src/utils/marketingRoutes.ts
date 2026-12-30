import { homeLaneAccountKey, rememberedHomeLanePath } from './homeLaneMemory';

const MARKETING_PATHS = new Set([
  '/',
  '/who-we-are',
  '/for-business',
  '/pricing',
  '/become-a-delivery-agent',
  '/about',
  '/vs/facebook-marketplace',
  '/vs/coinafrique',
  '/vs/rent-vs-buy',
  '/blog',
  '/privacy',
  '/terms',
  '/faq',
  '/support',
  '/contact',
]);

export function normalizePath(pathname: string): string {
  const path = pathname.toLowerCase().replace(/\/+$/, '');
  return path || '/';
}

export function isMarketingPath(pathname: string): boolean {
  const path = normalizePath(pathname);
  return MARKETING_PATHS.has(path) || path.startsWith('/blog/');
}

/** Root entry that resolves to the signed-in user's persona home. */
/** Root entry that resolves to the signed-in user's persona home (app host: / is the app entry). */
export const APP_HOME_ENTRY = '/';

export function isAppHomeEntry(pathname: string, search: string): boolean {
  return pathname === '/' && new URLSearchParams(search).get('openApp') === '1';
}

function withAppEntry(search: string, hash = ''): string {
  const params = new URLSearchParams(search);
  params.set('openApp', '1');
  return '/?' + params.toString() + hash;
}

export function stripAppEntry(search: string): string {
  const params = new URLSearchParams(search);
  params.delete('openApp');
  const rest = params.toString();
  return rest ? '?' + rest : '';
}

/**
 * After a successful sign-in, the root and other marketing pages lead to the
 * user's app home. Any other intended destination is preserved.
 */
export function postLoginDestination(target?: string | null): string {
  if (!target) return APP_HOME_ENTRY;
  if (
    !target.startsWith('/') ||
    target.startsWith('//') ||
    target.includes('\\')
  ) {
    return target;
  }
  const hashIndex = target.indexOf('#');
  const beforeHash = hashIndex >= 0 ? target.slice(0, hashIndex) : target;
  const hash = hashIndex >= 0 ? target.slice(hashIndex) : '';
  const queryIndex = beforeHash.indexOf('?');
  const pathname =
    queryIndex >= 0 ? beforeHash.slice(0, queryIndex) : beforeHash;
  const search = queryIndex >= 0 ? beforeHash.slice(queryIndex) : '';
  if (!isMarketingPath(pathname)) return target;
  // Carry root attribution parameters into the client catalog, as before.
  return normalizePath(pathname) === '/'
    ? withAppEntry(search, hash)
    : APP_HOME_ENTRY;
}

export interface PersonaHomeState {
  userType: string | null;
  needsPersonaSelection: boolean;
  needsContextSelection: boolean;
  isProfileComplete: boolean;
  isDelegationContext: boolean;
  delegations: unknown[];
  personas: string[];
  profile: { id?: string } | null;
}

export function getPersonaHomePath(
  state: PersonaHomeState,
  search = ''
): string {
  const hasDelegationsOnly =
    state.personas.length === 0 && state.delegations.length > 0;
  if (!state.isProfileComplete && !hasDelegationsOnly)
    return '/complete-profile';
  if (state.needsContextSelection || state.needsPersonaSelection) {
    return '/select-persona';
  }
  if (state.isDelegationContext) return '/delegate/orders';
  if (state.userType === 'client') {
    return (
      rememberedHomeLanePath(homeLaneAccountKey(true, state.profile?.id)) +
      search
    );
  }
  if (state.userType === 'agent' || state.userType === 'business') {
    return '/dashboard';
  }
  if (state.delegations.length > 0) return '/select-persona';
  return '/items' + search;
}

/** Installed PWAs start at /. Keep launching them into the app, once. */
export function withInstalledAppEntry(): void {
  try {
    const installed =
      (typeof window.matchMedia === 'function' &&
        window.matchMedia('(display-mode: standalone)').matches) ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone ===
        true;
    if (installed && window.location.pathname === '/') {
      window.history.replaceState(
        window.history.state,
        '',
        withAppEntry(window.location.search, window.location.hash)
      );
    }
  } catch {
    // A normal marketing page is a safe fallback.
  }
}
