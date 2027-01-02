import { useCallback, useEffect, useRef, useState } from 'react';
import { agentApi } from '../services/agentApi';
import type { ItemDeliveryFeeResponse } from '../types/placeOrderPricing';

export interface CartBusinessFeeRow {
  businessId: string;
  sampleInventoryItemId: string;
  subtotal?: number;
}

export function useCartDeliveryFees(params: {
  rows: CartBusinessFeeRow[];
  addressId: string;
  enabled: boolean;
  requiresFastDelivery?: boolean;
}) {
  const { rows, addressId, enabled, requiresFastDelivery } = params;
  const [map, setMap] = useState<Map<string, ItemDeliveryFeeResponse | null>>(
    new Map()
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resolvedKey, setResolvedKey] = useState<string | null>(null);
  const generation = useRef(0);
  const requestKey = JSON.stringify([
    rows,
    addressId,
    enabled,
    requiresFastDelivery ?? null,
  ]);

  const load = useCallback(async () => {
    const current = ++generation.current;
    setResolvedKey(null);
    if (!enabled || !addressId || rows.length === 0) {
      setMap(new Map());
      setError(null);
      setLoading(false);
      setResolvedKey(requestKey);
      return;
    }
    setLoading(true);
    setError(null);
    let nextError: string | null = null;
    const next = new Map<string, ItemDeliveryFeeResponse | null>();
    try {
      for (const r of rows) {
        if (current !== generation.current) return;
        try {
          const res = await agentApi.orders.getItemDeliveryFee(
            r.sampleInventoryItemId,
            {
              addressId,
              requiresFastDelivery,
              subtotal: r.subtotal,
            }
          );
          next.set(r.businessId, res);
        } catch (e: unknown) {
          next.set(r.businessId, null);
          nextError = e instanceof Error ? e.message : 'Delivery fee error';
        }
      }
      if (current !== generation.current) return;
      setMap(next);
      setError(nextError);
      setResolvedKey(requestKey);
    } finally {
      if (current === generation.current) setLoading(false);
    }
  }, [addressId, enabled, requiresFastDelivery, rows, requestKey]);

  useEffect(() => {
    void load();
  }, [load]);

  return {
    byBusiness: map,
    loading,
    error,
    refetch: load,
    resolvedKey,
    requestKey,
  };
}
