import type { CreatedSaleItemSummary } from '../types/business/items';
import {
  computePriceEntryBreakdown,
  normalizeCommissionPricingMode,
  type CommissionPricingMode,
  type LocationWithPricingMode,
} from './buyerPrice';

type Row = Record<string, unknown>;

function asRow(value: unknown): Row | null {
  return value != null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Row)
    : null;
}

function validPrice(value: unknown): number | undefined {
  if (
    typeof value !== 'number' &&
    !(typeof value === 'string' && value.trim() !== '')
  ) {
    return undefined;
  }
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

function readBuyerPrice(value: unknown): number | undefined {
  const row = asRow(value);
  if (!row) return undefined;
  for (const key of ['buyer_price', 'buyerPrice', 'client_price']) {
    const price = validPrice(row[key]);
    if (price !== undefined) return price;
  }
  return undefined;
}

/** Buyer price computed by the server in an existing publish or item response, if any. */
export function serverBuyerPriceFromResponse(
  response: unknown,
  locationId?: string | null
): number | undefined {
  const res = asRow(response);
  if (!res || res.success === false) return undefined;
  const data = asRow(res.data);
  if (!data) return undefined;
  const item = asRow(data.item);
  const inventories: unknown[] = [data.inventory];
  if (Array.isArray(item?.business_inventories))
    inventories.push(...item.business_inventories);
  for (const value of inventories) {
    const inventory = asRow(value);
    if (!inventory) continue;
    const inventoryLocation = inventory.business_location_id;
    const matches =
      inventoryLocation != null
        ? inventoryLocation === locationId
        : value === data.inventory;
    if (matches) {
      const price = readBuyerPrice(inventory);
      if (price !== undefined) return price;
    }
  }
  return readBuyerPrice(item) ?? readBuyerPrice(data);
}

/** Same location mode as the step-2 price breakdown. */
export function donePricingMode(
  locations: ReadonlyArray<LocationWithPricingMode>,
  locationId?: string | null
): CommissionPricingMode {
  const location = locations.find((l) => l.id === locationId);
  return normalizeCommissionPricingMode(location?.commission_pricing_mode);
}

export type DonePriceDisplay =
  | { kind: 'buyer'; amount: number }
  | { kind: 'entered'; amount: number }
  | null;

export function resolveDonePrice(
  item: CreatedSaleItemSummary,
  commissionRate: number | null | undefined
): DonePriceDisplay {
  const server = validPrice(item.buyerPrice);
  if (server !== undefined) return { kind: 'buyer', amount: server };
  const price = item.price;
  if (price == null || !Number.isFinite(price)) return null;
  const breakdown = computePriceEntryBreakdown(
    price,
    commissionRate,
    item.currency,
    item.pricingMode
  );
  if (breakdown) return { kind: 'buyer', amount: breakdown.buyerPrice };
  return { kind: 'entered', amount: price };
}
