import { useCallback, useMemo, useState, useSyncExternalStore } from 'react';
import {
  getOnboardingBusinessFocus,
  subscribeOnboardingBusinessFocus,
} from '../utils/onboardingBusinessFocus';
import { useUserProfileContext } from '../contexts/UserProfileContext';
import { normalizeBusinessFocus, type BusinessFocus } from '../utils/businessFocus';
import { needsBusinessFocusChoice } from '../utils/businessHomeMode';
import { useApiClient } from './useApiClient';

/** What the business does (sell, rent, both), and saving a new pick. */
export function useBusinessFocus() {
  const { profile, loading, refetch } = useUserProfileContext();
  const apiClient = useApiClient();
  const [saving, setSaving] = useState(false);
  const known = Boolean(profile?.business);
  const onboarding = useSyncExternalStore(
    subscribeOnboardingBusinessFocus,
    getOnboardingBusinessFocus,
    getOnboardingBusinessFocus
  );
  const derived =
    onboarding &&
    profile?.business?.id === onboarding.businessId &&
    profile.business.main_interest_confirmed_at === null
      ? onboarding.focus
      : null;
  const focus: BusinessFocus | null = useMemo(
    () =>
      known
        ? normalizeBusinessFocus(derived ?? profile?.business?.main_interest)
        : null,
    [known, derived, profile?.business?.main_interest]
  );

  /** Save a pick (choice screen, switch dialog); the backend stamps main_interest_confirmed_at. */
  const saveFocus = useCallback(
    async (next: BusinessFocus) => {
      setSaving(true);
      try {
        if (!apiClient) throw new Error('API client not available');
        await apiClient.patch('/businesses/me/focus', { main_interest: next });
        await refetch();
      } finally {
        setSaving(false);
      }
    },
    [apiClient, refetch]
  );

  return {
    focus,
    userId: profile?.id ?? null,
    needsChoice:
      !derived && needsBusinessFocusChoice(profile?.business),
    loading,
    saving,
    saveFocus,
  };
}
