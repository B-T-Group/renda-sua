import { useCallback, useEffect, useState } from 'react';
import { businessApi } from '../../services/businessApi';

/** Pending cooked-food failed pickups, for hiding the empty exception card. */
export function usePendingFailedPickupsCount(enabled = true) {
  const [count, setCount] = useState(0);

  const refresh = useCallback(async () => {
    if (!enabled) {
      setCount(0);
      return;
    }
    try {
      const res = await businessApi.failedPickups.list('pending');
      setCount(res.success ? (res.failed_pickups ?? []).length : 0);
    } catch {
      setCount(0);
    }
  }, [enabled]);

  useEffect(() => {
    if (enabled) void refresh();
  }, [enabled, refresh]);

  return { count, refresh };
}
