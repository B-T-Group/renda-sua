import type { FailedDeliveryReturn } from '../types/failedDeliveryReturn';

/**
 * Shared cache for the failed-delivery return of an order (one entry per order id), kept
 * apart from the API so the session reset can clear it without importing the network layer.
 */
export const RETURN_CACHE_TTL_MS = 60_000;

type Entry = { at: number; value: FailedDeliveryReturn | null };
type Listener = (value: FailedDeliveryReturn | null) => void;

const cache = new Map<string, Entry>();
const inflight = new Map<string, Promise<FailedDeliveryReturn | null>>();
const listeners = new Map<string, Set<Listener>>();

export function readReturnCache(orderId: string): Entry | undefined {
  return cache.get(orderId);
}

export function isReturnCacheFresh(orderId: string, now = Date.now()): boolean {
  const hit = cache.get(orderId);
  return Boolean(hit) && now - (hit as Entry).at < RETURN_CACHE_TTL_MS;
}

/** Store the value and tell every mounted screen that shows this order. */
export function publishReturn(orderId: string, value: FailedDeliveryReturn | null): void {
  cache.set(orderId, { at: Date.now(), value });
  listeners.get(orderId)?.forEach((fn) => fn(value));
}

export function invalidateReturn(orderId: string): void {
  cache.delete(orderId);
}

export function subscribeReturn(orderId: string, fn: Listener): () => void {
  const set = listeners.get(orderId) ?? new Set<Listener>();
  set.add(fn);
  listeners.set(orderId, set);
  return () => {
    set.delete(fn);
  };
}

/** One request per order at a time, whoever asks. */
export function shareReturnRequest(
  orderId: string,
  factory: () => Promise<FailedDeliveryReturn | null>
): Promise<FailedDeliveryReturn | null> {
  const running = inflight.get(orderId);
  if (running) return running;
  const request = factory().finally(() => {
    inflight.delete(orderId);
  });
  inflight.set(orderId, request);
  return request;
}

export function clearFailedDeliveryReturnCache(): void {
  cache.clear();
  inflight.clear();
}
