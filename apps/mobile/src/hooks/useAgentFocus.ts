import { useCallback, useEffect, useMemo, useState } from 'react';
import { useProfileMe } from './useProfileMe';
import {
  normalizeAgentFocus,
  showsCommercialChrome,
  showsDeliveryChrome,
  type AgentFocus,
} from '../types/agentFocus';
import { agentApi } from '../services/agentApi';
import { needsEarnChoice } from '../utils/agentHomeMode';
import {
  notifyAgentFocusChanged,
  onAgentFocusChanged,
} from '../utils/agentFocusEvents';

export function useAgentFocus(enabled = true) {
  const { me, loading, refetch } = useProfileMe(enabled);
  const [saving, setSaving] = useState(false);
  const known = Boolean(me?.agent);
  const focus: AgentFocus | null = useMemo(() => {
    if (!known) return null;
    return normalizeAgentFocus(me?.agent?.focus);
  }, [known, me?.agent?.focus]);

  useEffect(() => {
    if (!enabled) return undefined;
    return onAgentFocusChanged(() => {
      void refetch({ silent: true });
    });
  }, [enabled, refetch]);

  /** Save a pick (choice screen, switch sheet, profile) and refresh every listener. */
  const saveFocus = useCallback(async (next: AgentFocus) => {
    setSaving(true);
    try {
      await agentApi.agents.updateFocus(next);
      notifyAgentFocusChanged();
    } finally {
      setSaving(false);
    }
  }, []);

  return {
    focus,
    userId: me?.id ?? null,
    needsChoice: needsEarnChoice(me?.agent),
    showDelivery: !known || showsDeliveryChrome(focus),
    showCommercial: known && showsCommercialChrome(focus),
    loading,
    saving,
    saveFocus,
    refetch,
  };
}
