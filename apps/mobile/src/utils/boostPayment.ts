/**
 * Boost card payment helpers (mobile). Pure functions so the pay flow can be unit tested.
 */

export type BoostLike = { id: string; status: string };

/** HTTP status of an apiClient error, if any. */
export function boostErrorStatus(e: unknown): number | undefined {
  const s = (e as { status?: unknown } | null | undefined)?.status;
  return typeof s === 'number' ? s : undefined;
}

export const BOOST_PAYMENT_POLL_ATTEMPTS = 8;
export const BOOST_PAYMENT_POLL_INTERVAL_MS = 1500;

/**
 * After the in-app PaymentSheet succeeds, poll GET /business-boosts/:id (not the Stripe
 * transaction status) until the boost leaves `pending_payment`, i.e. the webhook settled it.
 * Returns the latest boost seen, or null if it could not be loaded. Never throws.
 */
export async function pollBoostAfterCardPayment<T extends BoostLike>(
  boostId: string,
  getBoost: (id: string) => Promise<T>,
  opts: { attempts?: number; intervalMs?: number; sleep?: (ms: number) => Promise<void> } = {}
): Promise<T | null> {
  const attempts = opts.attempts ?? BOOST_PAYMENT_POLL_ATTEMPTS;
  const intervalMs = opts.intervalMs ?? BOOST_PAYMENT_POLL_INTERVAL_MS;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  let last: T | null = null;
  for (let i = 0; i < attempts; i += 1) {
    try {
      last = await getBoost(boostId);
      if (last && last.status !== 'pending_payment') return last;
    } catch {
      // transient error: keep polling
    }
    if (i < attempts - 1) await sleep(intervalMs);
  }
  return last;
}
