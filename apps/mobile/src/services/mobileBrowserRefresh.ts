import { getApiUrl } from '../config/auth0';

const PREFIX = 'rs_mobile_browser_refresh_';

export function isMobileBrowserRefreshToken(token: string): boolean {
  return token.startsWith(PREFIX);
}

export function refreshMobileBrowserSession(
  refreshToken: string,
  activePersona?: string,
  signal?: AbortSignal
): Promise<Response> {
  return fetch(getApiUrl().replace(/\/$/, '') + '/auth/social/mobile/refresh', {
    method: 'POST',
    ...(signal ? { signal } : {}),
    headers: {
      'Content-Type': 'application/json',
      'X-Rendasua-Platform': 'mobile',
      'X-Client-Platform': 'mobile',
    },
    body: JSON.stringify({
      refreshToken,
      ...(activePersona ? { activePersona } : {}),
    }),
  });
}
