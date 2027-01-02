type PickupResult = {
  id?: string;
  current_status?: string | null;
  fulfillment_method?: string | null;
};

export function pickupPatch(orderId: string, result: unknown): Record<string, unknown> {
  if (!result || typeof result !== 'object') return {};
  const next = result as Record<string, unknown>;
  if (typeof next.current_status !== 'string' || (next.id && next.id !== orderId)) {
    return {};
  }
  const patch: Record<string, unknown> = { current_status: next.current_status };
  for (const key of [
    'updated_at',
    'merchant_cash_paid_at',
    'merchant_cash_paid_by_user_id',
    'merchant_cash_amount',
  ]) {
    if (next[key] !== undefined) patch[key] = next[key];
  }
  return patch;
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
