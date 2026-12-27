import { useCallback, useEffect, useState } from 'react';
import { agentApi } from '../services/agentApi';
import type { MeResponse, MeUser } from '../types/me';
import {
  DASHBOARD_CACHE_KEYS,
  getDashboardCacheGeneration,
  getProfileMeCache,
  setProfileMeCache,
  shareInflight,
} from '../utils/dashboardDataCache';

export function useProfileMe(enabled = true) {
  const cached = enabled ? getProfileMeCache() : null;
  const [me, setMe] = useState<MeUser | null>(cached?.value.me ?? null);
  const [auth0User, setAuth0User] = useState<MeResponse['auth0User']>(
    cached?.value.auth0User
  );
  const [loading, setLoading] = useState(enabled && !cached);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async (options?: { silent?: boolean }) => {
    if (!enabled) return;
    const silent = options?.silent || !!getProfileMeCache();
    if (!silent) {
      setLoading(true);
      setError(null);
    }
    const gen = getDashboardCacheGeneration();
    try {
      const res = await shareInflight(DASHBOARD_CACHE_KEYS.profileMe, () =>
        agentApi.users.getMe()
      );
      if (getDashboardCacheGeneration() !== gen) return;
      if (!res.success || !res.user) {
        throw new Error(res.message || 'Failed to load profile');
      }
      setProfileMeCache({ me: res.user, auth0User: res.auth0User });
      setMe(res.user);
      setAuth0User(res.auth0User);
      return res;
    } catch (e: unknown) {
      if (getDashboardCacheGeneration() !== gen) return;
      if (!silent) {
        setError(e instanceof Error ? e.message : 'Error');
        setMe(null);
        setAuth0User(undefined);
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [enabled]);

  // A caller can enable this hook after other data loads. Mark the first
  // enabled render as loading so it does not briefly look like a missing profile.
  const [wasEnabled, setWasEnabled] = useState(enabled);
  if (enabled !== wasEnabled) {
    setWasEnabled(enabled);
    if (enabled && !me) {
      const latest = getProfileMeCache();
      if (latest) {
        setMe(latest.value.me);
        setAuth0User(latest.value.auth0User);
      } else {
        setLoading(true);
      }
    }
  }

  const syncFromCache = useCallback(() => {
    if (!enabled) return;
    const latest = getProfileMeCache();
    if (latest) {
      setMe(latest.value.me);
      setAuth0User(latest.value.auth0User);
    }
  }, [enabled]);

  useEffect(() => {
    if (enabled) void refetch();
  }, [enabled, refetch]);

  return { me, auth0User, loading, error, refetch, syncFromCache };
}
