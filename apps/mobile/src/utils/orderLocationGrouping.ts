import type { Order } from '../types/agent';

type GroupableOrder = Pick<Order, 'id' | 'business_location_id'> & {
  business_location?: { id?: string; name?: string; address?: { city?: string | null } | null } | null;
  business?: { name?: string } | null;
};

export type OrderLocationRow<T extends GroupableOrder> =
  | { kind: 'header'; key: string; name: string; city: string; count: number }
  | { kind: 'order'; key: string; order: T };

const UNKNOWN_LOCATION = 'unknown';

function locationKey(order: GroupableOrder): string {
  return order.business_location?.id || order.business_location_id || UNKNOWN_LOCATION;
}

/**
 * Groups orders by business location. Groups keep the order of their first
 * (most recent) order, and orders keep their incoming order inside each group.
 */
export function groupOrdersByLocation<T extends GroupableOrder>(orders: T[]): OrderLocationRow<T>[] {
  const groups = new Map<string, T[]>();
  for (const order of orders) {
    const key = locationKey(order);
    const bucket = groups.get(key);
    if (bucket) bucket.push(order);
    else groups.set(key, [order]);
  }
  const rows: OrderLocationRow<T>[] = [];
  for (const [key, bucket] of groups) {
    const first = bucket[0];
    rows.push({
      kind: 'header',
      key: `location:${key}`,
      name: first.business_location?.name?.trim() || first.business?.name?.trim() || '',
      city: first.business_location?.address?.city?.trim() || '',
      count: bucket.length,
    });
    for (const order of bucket) rows.push({ kind: 'order', key: order.id, order });
  }
  return rows;
}
