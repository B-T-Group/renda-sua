import { useCallback, useEffect, useMemo, useState } from 'react';
import { useProfileMe } from '../useProfileMe';
import {
  normalizeBusinessFocus,
  rentsItems,
  sellsItems,
  type BusinessFocus,
} from '../../types/businessFocus';
import { businessApi } from '../../services/businessApi';
import { needsBusinessFocusChoice } from '../../utils/businessHomeMode';
import {
  notifyBusinessFocusChanged,
  onBusinessFocusChanged,
} from '../../utils/businessFocusEvents';

/** What the business does (sell, rent, both), and saving a new pick. */
export function useBusinessFocus(enabled = true) {
  const { me, loading, refetch } = useProfileMe(enabled);
  const [saving, setSaving] = useState(false);
  const known = Boolean(me?.business);
  const focus: BusinessFocus | null = useMemo(
    () => (known ? normalizeBusinessFocus(me?.business?.main_interest) : null),
    [known, me?.business?.main_interest]
  );

  useEffect(() => {
    if (!enabled) return undefined;
    return onBusinessFocusChanged(() => {
      void refetch({ silent: true });
    });
  }, [enabled, refetch]);

  /** Save a pick (choice screen, switch sheet) and refresh every listener. */
  const saveFocus = useCallback(async (next: BusinessFocus) => {
    setSaving(true);
    try {
      const res = await businessApi.focus.update(next);
      if (!res?.success) throw new Error('focus_not_saved');
      notifyBusinessFocusChanged();
    } finally {
      setSaving(false);
    }
  }, []);

  return {
    me,
    focus,
    userId: me?.id ?? null,
    needsChoice: needsBusinessFocusChoice(me?.business),
    sells: known ? sellsItems(focus) : true,
    rents: known ? rentsItems(focus) : false,
    loading,
    saving,
    saveFocus,
    refetch,
  };
}
