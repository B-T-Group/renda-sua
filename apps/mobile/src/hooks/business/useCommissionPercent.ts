import { useEffect, useState } from 'react';
import { businessApi } from '@/services/businessApi';

/**
 * The signed-in business's current item commission rate (percent), from the account-type
 * call the plan card already uses. One request per app session, shared by every price
 * screen; null until it loads or if it fails (screens then just hide the buyer price).
 */
let cached: number | null = null;
let inflight: Promise<number | null> | null = null;

function loadCommissionPercent(): Promise<number | null> {
  if (cached != null) return Promise.resolve(cached);
  if (!inflight) {
    inflight = businessApi.accountType
      .get()
      .then((res) => {
        const pct = res?.success ? Number(res.data.commissionPercentage) : NaN;
        cached = Number.isFinite(pct) ? pct : null;
        return cached;
      })
      .catch(() => null)
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

/** Forget the cached rate (sign-out, or after the plan changes). */
export function resetCommissionPercentCache(): void {
  cached = null;
}

export function useCommissionPercent(): number | null {
  const [pct, setPct] = useState<number | null>(cached);
  useEffect(() => {
    let alive = true;
    void loadCommissionPercent().then((value) => {
      if (alive) setPct(value);
    });
    return () => {
      alive = false;
    };
  }, []);
  return pct;
}
