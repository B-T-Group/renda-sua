import { fromMinor, percentOfMinor, toMinor } from '../commissions/money-rounding';

/**
 * "Items (your price)" on a business order card for orders placed before net pricing
 * (pricing_version 1). The business was paid the item subtotal minus Rendasua's item
 * commission, taken at payout (CommissionsService.splitItemSubtotal). That commission
 * rate is not stored on the order, so the amount comes from the payout the order
 * actually produced (commission_payouts, recipient business, order_subtotal). Orders not
 * paid out yet get the same split at the business's current item commission rate.
 *
 * Net-priced orders (pricing_version 2) are left untouched: they carry
 * merchant_items_subtotal. The client service fee never enters this amount.
 */
export interface BusinessAmountOrder {
  id?: string | null;
  pricing_version?: number | string | null;
  subtotal?: number | string | null;
  currency?: string | null;
  business_location_id?: string | null;
}

export interface BusinessItemsAmountDeps {
  /** commission_payouts rows (business / order_subtotal) for these order ids. */
  fetchBusinessPayouts(
    orderIds: string[]
  ): Promise<Array<{ order_id: string; amount: number | string }>>;
  /** The business location's item commission percentage (12 = 12%). */
  itemCommissionPercent(businessLocationId: string | null): Promise<number>;
}

function isLegacy(order: BusinessAmountOrder): boolean {
  const v = Number(order.pricing_version);
  return !(Number.isFinite(v) && v >= 2);
}

/** Subtotal minus the item commission, in the currency's minor unit (same rounding as payout). */
export function legacyBusinessItemsFromRate(
  subtotal: number | string | null | undefined,
  commissionPercent: number,
  currency: string | null | undefined
): number {
  const minor = Math.max(0, toMinor(subtotal ?? 0, currency));
  const pct = Number(commissionPercent) || 0;
  return fromMinor(percentOfMinor(minor, 100 - pct), currency);
}

export async function withBusinessItemsAmount<T extends BusinessAmountOrder>(
  orders: T[],
  deps: BusinessItemsAmountDeps
): Promise<Array<T & { business_items_amount?: number }>> {
  const legacy = orders.filter((o) => isLegacy(o) && o.id);
  if (legacy.length === 0) return orders;

  const paid = new Map<string, number>();
  const rows = await deps.fetchBusinessPayouts(legacy.map((o) => o.id as string));
  for (const row of rows) {
    const amount = Number(row.amount);
    if (!Number.isFinite(amount)) continue;
    paid.set(row.order_id, (paid.get(row.order_id) ?? 0) + amount);
  }

  const rates = new Map<string, Promise<number>>();
  const rateFor = (locationId: string | null) => {
    const key = locationId ?? '';
    if (!rates.has(key)) rates.set(key, deps.itemCommissionPercent(locationId));
    return rates.get(key) as Promise<number>;
  };

  const amounts = new Map<string, number>();
  for (const order of legacy) {
    const id = order.id as string;
    const actual = paid.get(id);
    if (actual !== undefined) {
      amounts.set(id, actual);
      continue;
    }
    const pct = await rateFor(order.business_location_id ?? null);
    amounts.set(id, legacyBusinessItemsFromRate(order.subtotal, pct, order.currency));
  }
  return orders.map((o) =>
    o.id && amounts.has(o.id) ? { ...o, business_items_amount: amounts.get(o.id) } : o
  );
}
