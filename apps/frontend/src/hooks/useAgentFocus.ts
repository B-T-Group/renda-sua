import { useCallback, useMemo, useState } from 'react';
import { useUserProfileContext } from '../contexts/UserProfileContext';
import {
  normalizeAgentFocus,
  showsCommercialChrome,
  showsDeliveryChrome,
  type AgentFocus,
} from '../utils/agentFocus';
import { needsEarnChoice } from '../utils/agentHomeMode';
import { useApiClient } from './useApiClient';

export function useAgentFocus() {
  const { profile, loading, refetch } = useUserProfileContext();
  const apiClient = useApiClient();
  const [saving, setSaving] = useState(false);
  const known = Boolean(profile?.agent);
  const focus: AgentFocus | null = useMemo(() => {
    if (!known) return null;
    return normalizeAgentFocus(profile?.agent?.focus);
  }, [known, profile?.agent?.focus]);

  /** Save a pick (choice screen, switch dialog); the backend stamps focus_confirmed_at. */
  const saveFocus = useCallback(
    async (next: AgentFocus) => {
      setSaving(true);
      try {
        await apiClient.patch('/agents/me/focus', { focus: next });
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
    needsChoice: needsEarnChoice(profile?.agent),
    showDelivery: !known || showsDeliveryChrome(focus),
    showCommercial: known && showsCommercialChrome(focus),
    loading,
    saving,
    saveFocus,
  };
}
