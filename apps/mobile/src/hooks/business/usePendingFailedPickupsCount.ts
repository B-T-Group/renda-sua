import { useCallback, useEffect, useState } from 'react';
import { businessApi } from '../../services/businessApi';

/** Pending cooked-food failed pickups, for hiding the empty exception card. */
export function usePendingFailedPickupsCount() {
  const [count, setCount] = useState(0);

  const refresh = useCallback(async () => {
    try {
      const res = await businessApi.failedPickups.list('pending');
      setCount(res.success ? (res.failed_pickups ?? []).length : 0);
    } catch {
      setCount(0);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { count, refresh };
}
