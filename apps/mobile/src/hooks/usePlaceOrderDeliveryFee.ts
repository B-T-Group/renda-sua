import { useCallback, useEffect, useState } from 'react';
import { agentApi } from '../services/agentApi';
import type { ItemDeliveryFeeResponse } from '../types/placeOrderPricing';

export function usePlaceOrderDeliveryFee(params: {
  itemId: string;
  addressId: string;
  enabled: boolean;
  requiresFastDelivery?: boolean;
  subtotal?: number;
}) {
  const [data, setData] = useState<ItemDeliveryFeeResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resolvedKey, setResolvedKey] = useState<string | null>(null);
  const requestKey = JSON.stringify([
    params.itemId,
    params.addressId,
    params.enabled,
    params.requiresFastDelivery,
    params.subtotal,
  ]);

  const { itemId, addressId, enabled, requiresFastDelivery, subtotal } = params;

  const load = useCallback(async () => {
    const key = requestKey;
    setResolvedKey(null);
    if (!enabled || !itemId || !addressId) {
      setData(null);
      setError(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await agentApi.orders.getItemDeliveryFee(itemId, {
        addressId,
        requiresFastDelivery,
        subtotal,
      });
      setData(res);
      setResolvedKey(key);
    } catch (e: unknown) {
      setResolvedKey(key);
      setData(null);
      setError(e instanceof Error ? e.message : 'Delivery fee error');
    } finally {
      setLoading(false);
    }
  }, [addressId, enabled, itemId, requiresFastDelivery, subtotal, requestKey]);

  useEffect(() => {
    void load();
  }, [load]);

  return { data, loading, error, refetch: load, resolvedKey, requestKey };
}
