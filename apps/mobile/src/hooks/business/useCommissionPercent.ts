import { useEffect, useState } from 'react';
import { businessApi } from '@/services/businessApi';

/**
 * The signed-in business's item commission rates (percent), from the account-type call the
 * plan card already uses: the delivery rate (its plan) and the store pickup / eat-in rate.
 * One request per app session, shared by every price screen; null until it loads or if it
 * fails (screens then just hide the buyer price).
 */
interface CommissionRates {
  delivery: number;
  pickup: number | null;
}

let cached: CommissionRates | null = null;
let inflight: Promise<CommissionRates | null> | null = null;

function finitePercent(value: unknown): number | null {
  const n = Number(value);
  return value != null && Number.isFinite(n) ? n : null;
}

function loadCommissionRates(): Promise<CommissionRates | null> {
  if (cached != null) return Promise.resolve(cached);
  if (!inflight) {
    inflight = businessApi.accountType
      .get()
      .then((res) => {
        const delivery = res?.success ? finitePercent(res.data.commissionPercentage) : null;
        cached =
          delivery == null
            ? null
            : { delivery, pickup: finitePercent(res.data.pickupCommissionPercentage) };
        return cached;
      })
      .catch(() => null)
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

/** Forget the cached rates (sign-out, or after the plan changes). */
export function resetCommissionPercentCache(): void {
  cached = null;
}

function useCommissionRates(): CommissionRates | null {
  const [rates, setRates] = useState<CommissionRates | null>(cached);
  useEffect(() => {
    let alive = true;
    void loadCommissionRates().then((value) => {
      if (alive) setRates(value);
    });
    return () => {
      alive = false;
    };
  }, []);
  return rates;
}

/** Delivery (plan) commission percent. */
export function useCommissionPercent(): number | null {
  return useCommissionRates()?.delivery ?? null;
}

/** Store pickup / eat-in commission percent; null when unknown (older backend). */
export function usePickupCommissionPercent(): number | null {
  return useCommissionRates()?.pickup ?? null;
}
