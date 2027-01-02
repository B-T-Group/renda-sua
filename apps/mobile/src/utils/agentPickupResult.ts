type PickupResult = {
  id?: string;
  current_status?: string | null;
  fulfillment_method?: string | null;
};

/** POST /orders/pick_up returns a partial order. Keep the fields already loaded. */
export function mergePickupResult<T extends { id: string }>(current: T, result: unknown): T {
  if (!result || typeof result !== 'object') return current;
  const next = result as PickupResult;
  if (!next.current_status || (next.id && next.id !== current.id)) return current;
  return { ...current, ...next };
}

export type PickupFeedback = {
  key: string;
  defaultValue: string;
  fallback: boolean;
};

/** Copy follows the status the server actually returned. */
export function pickupFeedback(
  result: unknown,
  previous?: { fulfillment_method?: string | null } | null
): PickupFeedback | null {
  if (!result || typeof result !== 'object') return null;
  const next = result as PickupResult;
  const fulfillment = next.fulfillment_method ?? previous?.fulfillment_method;
  if (fulfillment === 'pickup' || fulfillment === 'shipping') return null;
  if (next.current_status === 'out_for_delivery') {
    return {
      key: 'agentPickupResult.outForDelivery',
      defaultValue: 'Order picked up and out for delivery.',
      fallback: false,
    };
  }
  if (next.current_status === 'picked_up') {
    return {
      key: 'agentPickupResult.fallback',
      defaultValue:
        'Order picked up, but it is not out for delivery yet. Use the out for delivery button to continue.',
      fallback: true,
    };
  }
  return null;
}
