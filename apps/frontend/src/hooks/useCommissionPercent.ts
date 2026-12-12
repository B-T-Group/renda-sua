import { useEffect, useState } from 'react';
import { useApiClient } from './useApiClient';

/**
 * The signed-in business's current item commission rate (percent), from the account-type
 * endpoint the plan page already uses. One request per page load, shared by every price
 * form; null until it loads or if it fails (forms then hide the buyer price).
 */
let cached: number | null = null;
let inflight: Promise<number | null> | null = null;

export function useCommissionPercent(): number | null {
  const apiClient = useApiClient();
  const [pct, setPct] = useState<number | null>(cached);
  useEffect(() => {
    if (!apiClient || cached != null) return;
    let alive = true;
    if (!inflight) {
      inflight = apiClient
        .get<{ success: boolean; data: { commissionPercentage: number } }>(
          '/business-items/business/account-type'
        )
        .then((res) => {
          const value = res.data?.success ? Number(res.data.data.commissionPercentage) : NaN;
          cached = Number.isFinite(value) ? value : null;
          return cached;
        })
        .catch(() => null)
        .finally(() => {
          inflight = null;
        });
    }
    void inflight.then((value) => {
      if (alive) setPct(value);
    });
    return () => {
      alive = false;
    };
  }, [apiClient]);
  return pct;
}
