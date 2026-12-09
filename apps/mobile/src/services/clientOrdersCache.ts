import type { Order } from '../types/agent';
import { TERMINAL_ORDER_STATUSES } from '../utils/orderListGrouping';

/**
 * One shared, in-memory copy of the buyer's orders so Home, the success screen,
 * order detail and the activation checklist read the same list instead of each
 * downloading the whole order history (2 MB+ for heavy accounts).
 *
 * - Requests for the same query are de-duplicated while in flight.
 * - Data younger than CLIENT_ORDERS_STALE_MS is served from memory; screens
 *   revalidate on focus only once it is stale.
 * - Cleared on sign-out (RootStore.reset), so nothing leaks across accounts.
 */

/** Home and the post-checkout screens only need the newest few orders. */
export const RECENT_CLIENT_ORDERS_LIMIT = 5;
export const CLIENT_ORDERS_STALE_MS = 30_000;

export type ClientOrdersQuery = {
  /** JSON filters string as sent to GET /orders. */
  filters?: string;
  limit?: number;
};

export type ClientOrdersEntry = {
  orders: Order[];
  error: string | null;
  fetchedAt: number;
};

type Fetcher = () => Promise<{ orders: Order[]; error: string | null }>;

const entries = new Map<string, ClientOrdersEntry>();
const inflight = new Map<string, Promise<ClientOrdersEntry>>();
const listeners = new Set<() => void>();

function emit(): void {
  for (const fn of listeners) fn();
}

export function clientOrdersKey(
  scope: string,
  query: ClientOrdersQuery = {}
): string {
  return JSON.stringify([scope, query.filters ?? '', query.limit ?? 0]);
}

export function readClientOrders(key: string): ClientOrdersEntry | undefined {
  return entries.get(key);
}

export function isClientOrdersLoading(key: string): boolean {
  return inflight.has(key);
}

export function subscribeClientOrders(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function isClientOrdersFresh(
  entry: ClientOrdersEntry | undefined,
  now = Date.now()
): boolean {
  return (
    !!entry && !entry.error && now - entry.fetchedAt < CLIENT_ORDERS_STALE_MS
  );
}

/** Load a query, reusing a fresh copy or a request already in flight. */
export function loadClientOrders(
  key: string,
  fetcher: Fetcher,
  { force = false }: { force?: boolean } = {}
): Promise<ClientOrdersEntry> {
  const running = inflight.get(key);
  if (running) return running;
  const cached = entries.get(key);
  if (!force && cached && isClientOrdersFresh(cached))
    return Promise.resolve(cached);

  const request = fetcher()
    .then(
      (res): ClientOrdersEntry =>
        res.error
          ? {
              orders: cached?.orders ?? [],
              error: res.error,
              fetchedAt: Date.now(),
            }
          : { orders: res.orders, error: null, fetchedAt: Date.now() }
    )
    .catch(
      (e: unknown): ClientOrdersEntry => ({
        orders: cached?.orders ?? [],
        error: e instanceof Error ? e.message : 'Failed to fetch orders',
        fetchedAt: Date.now(),
      })
    )
    .then((entry) => {
      // A sign-out while this was in flight cleared the cache: drop the result.
      if (inflight.get(key) === request) {
        entries.set(key, entry);
        inflight.delete(key);
        emit();
      }
      return entry;
    });
  inflight.set(key, request);
  emit();
  return request;
}

/** Mark every list stale (after placing, cancelling or confirming an order). */
export function invalidateClientOrders(): void {
  for (const [key, entry] of entries)
    entries.set(key, { ...entry, fetchedAt: 0 });
  emit();
}

/** Patch one order everywhere it is cached (e.g. after order detail refetches it). */
export function upsertClientOrderInCache(
  order: Order | null | undefined
): void {
  if (!order?.id) return;
  let changed = false;
  for (const [key, entry] of entries) {
    const idx = entry.orders.findIndex((o) => o.id === order.id);
    if (idx < 0) continue;
    const prev = entry.orders[idx];
    if (prev === order) continue;
    const next = entry.orders.slice();
    next[idx] = { ...prev, ...order };
    entries.set(key, { ...entry, orders: next });
    changed = true;
  }
  if (changed) emit();
}

export function clearClientOrdersCache(): void {
  entries.clear();
  inflight.clear();
  emit();
}

/**
 * GET /orders filters for the buyer's active orders only (Home active strip).
 * Same status set as the agent Active tab (TERMINAL_ORDER_STATUSES are valid
 * `order_status` enum values only, so the `_nin` query cannot fail).
 */
export const ACTIVE_CLIENT_ORDERS_FILTER = JSON.stringify({
  current_status: { _nin: TERMINAL_ORDER_STATUSES },
});
