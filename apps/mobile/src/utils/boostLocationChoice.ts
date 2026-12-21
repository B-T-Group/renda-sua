/**
 * Boost create: pick a store that actually has items to advertise (backend #1317).
 * GET /business-boosts/target returns default_location_id and, per location, has_active_inventory.
 * Older backends omit those fields; then the previous default (primary, else first) is kept.
 */
export interface BoostLocationChoice {
  id: string;
  is_primary?: boolean | null;
  has_active_inventory?: boolean;
}

export interface BoostLocationSelection<T extends BoostLocationChoice> {
  /** True when the backend sent inventory flags. */
  inventoryKnown: boolean;
  /** True when flags are known and no location has active items. */
  noneAdvertisable: boolean;
  /** Location to preselect when the user (or a route param) has not chosen one. */
  defaultId: string | null;
  rows: T[];
}

export function boostLocationIsEmpty(l: BoostLocationChoice | null | undefined): boolean {
  return l?.has_active_inventory === false;
}

export function resolveBoostLocationSelection<T extends BoostLocationChoice>(
  rows: T[],
  defaultLocationId: string | null | undefined
): BoostLocationSelection<T> {
  const inventoryKnown =
    rows.some((l) => typeof l.has_active_inventory === 'boolean') || defaultLocationId === null || typeof defaultLocationId === 'string';
  if (!inventoryKnown) {
    return {
      inventoryKnown: false,
      noneAdvertisable: false,
      defaultId: (rows.find((l) => l.is_primary) ?? rows[0])?.id ?? null,
      rows,
    };
  }
  const advertised = rows.filter((l) => l.has_active_inventory !== false);
  const fromBackend = defaultLocationId ? advertised.find((l) => l.id === defaultLocationId) : undefined;
  const picked = fromBackend ?? advertised.find((l) => l.is_primary) ?? advertised[0] ?? null;
  return {
    inventoryKnown: true,
    noneAdvertisable: rows.length > 0 && advertised.length === 0,
    defaultId: picked?.id ?? null,
    rows,
  };
}
