/** True when a pause switch is off and has not yet expired. */
export function pauseSwitchBlocks(
  accepting: boolean | null | undefined,
  pausedUntil: string | null | undefined,
  now = Date.now()
): boolean {
  if (accepting !== false) return false;
  if (!pausedUntil) return true;
  const until = new Date(pausedUntil).getTime();
  if (Number.isNaN(until)) return true;
  return until > now;
}

type PauseLocationRow = {
  accepting_orders?: boolean | null;
  paused_until?: string | null;
  business?: {
    accepting_orders?: boolean | null;
    paused_until?: string | null;
  } | null;
};

/** True when any cart line's store, or its business, is paused. */
export function inventoryRowsPauseBlocks(
  rows: Array<{ business_location?: PauseLocationRow | null }>,
  now = Date.now()
): boolean {
  return rows.some((row) => locationPauseBlocks(row.business_location, now));
}

function locationPauseBlocks(
  loc: PauseLocationRow | null | undefined,
  now: number
): boolean {
  return (
    pauseSwitchBlocks(
      loc?.business?.accepting_orders,
      loc?.business?.paused_until,
      now
    ) || pauseSwitchBlocks(loc?.accepting_orders, loc?.paused_until, now)
  );
}

/** Distinct location ids on checkout inventory rows, in first-seen order. */
export function checkoutLocationIds(
  rows: Array<{
    business_location_id?: string | null;
    business_location?: { id?: string | null } | null;
  }>
): string[] {
  const ids = new Set<string>();
  for (const row of rows) {
    const id = row.business_location?.id ?? row.business_location_id;
    if (id) ids.add(id);
  }
  return [...ids];
}
