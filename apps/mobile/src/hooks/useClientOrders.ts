import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { agentApi } from '../services/agentApi';
import {
  clientOrdersKey,
  isClientOrdersLoading,
  loadClientOrders,
  readClientOrders,
  subscribeClientOrders,
} from '../services/clientOrdersCache';
import { useStore } from '../stores/RootStore';
import type { Order } from '../types/agent';

export type ClientOrderListFilters = Record<string, string>;

function buildFiltersParam(
  filters: ClientOrderListFilters | undefined
): string | undefined {
  if (!filters) return undefined;
  const clean = Object.fromEntries(
    Object.entries(filters).filter(
      ([, v]) => v !== '' && v !== null && v !== undefined
    )
  ) as Record<string, string>;
  return Object.keys(clean).length ? JSON.stringify(clean) : undefined;
}

async function requestOrders(
  filters: string | undefined,
  limit: number | undefined
): Promise<{ orders: Order[]; error: string | null }> {
  const res = await agentApi.orders.getList(filters, limit);
  if (!res.success) {
    return { orders: [], error: res.message || 'Failed to fetch orders' };
  }
  return { orders: res.orders ?? [], error: null };
}

export type UseClientOrdersOptions = {
  /** Only the newest N orders (Home, success, order detail). Omit for the full history. */
  limit?: number;
  /** Refetch on mount even when a fresh copy is cached (e.g. right after checkout). */
  revalidateOnMount?: boolean;
  /**
   * Fixed GET /orders filters (JSON bool_exp) for this screen, e.g.
   * ACTIVE_CLIENT_ORDERS_FILTER. Cached separately from the unfiltered list.
   */
  queryFilters?: string;
};

/**
 * Buyer orders backed by the shared cache in services/clientOrdersCache:
 * screens asking for the same list share one request and one copy.
 */
export function useClientOrders(
  enabled = true,
  options: UseClientOrdersOptions = {}
) {
  const { limit, revalidateOnMount = false, queryFilters } = options;
  const { auth } = useStore();
  const scope = String(auth.user?.id ?? 'anon');
  const [filters, setFilters] = useState<string | undefined>(queryFilters);
  const key = useMemo(
    () => clientOrdersKey(scope, { filters, limit }),
    [scope, filters, limit]
  );
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const [blockingLoad, setBlockingLoad] = useState(false);
  const keyRef = useRef(key);
  keyRef.current = key;

  useEffect(() => subscribeClientOrders(rerender), []);

  const run = useCallback(
    (nextFilters: string | undefined, force: boolean) =>
      loadClientOrders(
        clientOrdersKey(scope, { filters: nextFilters, limit }),
        () => requestOrders(nextFilters, limit),
        { force }
      ),
    [limit, scope]
  );

  const fetchOrders = useCallback(
    async (nextFilters?: ClientOrderListFilters, silent = false) => {
      if (!enabled) return;
      const param = buildFiltersParam(nextFilters);
      setFilters(param);
      if (!silent) setBlockingLoad(true);
      try {
        await run(param, true);
      } finally {
        if (!silent) setBlockingLoad(false);
      }
    },
    [enabled, run]
  );

  const refresh = useCallback(async () => {
    if (!enabled) return;
    setBlockingLoad(true);
    try {
      await run(filters, true);
    } finally {
      setBlockingLoad(false);
    }
  }, [enabled, filters, run]);

  const mountedRef = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (!enabled) return;
      const force = revalidateOnMount && !mountedRef.current;
      mountedRef.current = true;
      void run(filters, force);
    }, [enabled, filters, revalidateOnMount, run])
  );

  const entry = enabled ? readClientOrders(key) : undefined;
  const orders = entry?.orders ?? EMPTY;
  const loading =
    enabled &&
    (blockingLoad ||
      (!entry && isClientOrdersLoading(key)) ||
      (!entry && !mountedRef.current));
  return {
    orders,
    loading,
    error: enabled ? entry?.error ?? null : null,
    /** True when a limited list came back full, so older orders may exist. */
    hasMore: limit != null && orders.length >= limit,
    fetchOrders,
    refresh,
  };
}

const EMPTY: Order[] = [];
