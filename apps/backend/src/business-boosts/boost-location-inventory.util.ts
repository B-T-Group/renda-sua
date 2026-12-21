/**
 * Boost locations must have something to sell (Samuel, 2026-12-20): a boost ad links to
 * /store/<business_location_id>, so a location with no active, sellable inventory sends paid clicks
 * to an empty store page (e.g. Blasong - Joliette, whose books live under CoachBlaise - Joliette).
 *
 * "Active inventory" mirrors what the public store page lists (store-browse-context.service.ts
 * baseInventoryWhere): parent inventory rows (item_variant_id null) that are active, whose item is
 * active and approved, and that are in stock themselves or through an active sibling variant.
 * Unlike the shop scope it keeps cooked food, because restaurant boosts open the /store page menu.
 */
export const BOOST_ACTIVE_INVENTORY_WHERE = {
  is_active: { _eq: true },
  item_variant_id: { _is_null: true },
  item: { is_active: { _eq: true }, moderation_status: { _eq: 'approved' } },
  _or: [
    { computed_available_quantity: { _gt: 0 } },
    {
      sibling_inventory: {
        item_variant_id: { _is_null: false },
        is_active: { _eq: true },
        computed_available_quantity: { _gt: 0 },
      },
    },
  ],
} as const;

export const BOOST_LOCATION_NO_ACTIVE_ITEMS =
  'This location has no active items to advertise. Choose a location with active items or add items first.';

export const BOOST_BUSINESS_NO_ACTIVE_ITEMS =
  'None of your locations has active items to advertise. Add items first.';

export interface BoostLocationInventoryCount {
  id: string;
  is_primary?: boolean | null;
  active_inventory?: { aggregate?: { count?: number | null } | null } | null;
}

export function activeInventoryCount(l: BoostLocationInventoryCount): number {
  return Number(l.active_inventory?.aggregate?.count ?? 0) || 0;
}

/**
 * Default boost location: the primary location when it has active inventory, else the first location
 * (input order: primary first, then name) that has active inventory, else null.
 */
export function pickDefaultBoostLocation<T extends BoostLocationInventoryCount>(locations: T[]): T | null {
  const withItems = locations.filter((l) => activeInventoryCount(l) > 0);
  return withItems.find((l) => l.is_primary === true) ?? withItems[0] ?? null;
}
