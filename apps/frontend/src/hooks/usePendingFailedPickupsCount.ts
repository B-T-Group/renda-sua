import { useCallback, useEffect, useState } from 'react';
import { useApiClient } from './useApiClient';

/** Pending cooked-food failed pickups, for hiding the empty exception card. */
export function usePendingFailedPickupsCount() {
  const api = useApiClient();
  const [count, setCount] = useState(0);

  const refresh = useCallback(async () => {
    if (!api) return;
    try {
      const res = await api.get<{ success?: boolean; failed_pickups?: unknown[] }>(
        '/failed-pickups?status=pending'
      );
      const list = res.data?.failed_pickups;
      setCount(Array.isArray(list) ? list.length : 0);
    } catch {
      setCount(0);
    }
  }, [api]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { count, refresh };
}
