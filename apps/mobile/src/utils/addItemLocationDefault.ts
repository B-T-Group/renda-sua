/**
 * Which business location the "Looks right?" card pre-selects for "Sold at".
 *
 * Priority when the form has no location (or one that no longer exists):
 * 1. An explicit initialLocationId (e.g. opened from a location page), if it exists.
 * 2. The only location, when the business has exactly one.
 * 3. With several: the last location the merchant used for an item (saved per business),
 *    if it still exists; otherwise the most recently created location
 *    (created_at, then updated_at, then the first in the list).
 */

export interface LocationChoice {
  id: string;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface PickDefaultLocationInput {
  locations: readonly LocationChoice[];
  /** Location already on the form (draft restore or merchant pick). Kept when still valid. */
  currentLocationId?: string | null;
  initialLocationId?: string | null;
  lastUsedLocationId?: string | null;
}

function has(
  locations: readonly LocationChoice[],
  id?: string | null
): id is string {
  return !!id && locations.some((l) => l.id === id);
}

function time(value?: string | null): number | null {
  if (!value) return null;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? null : ms;
}

/** Most recently created location; falls back to updated_at, then the first listed. */
export function mostRecentLocationId(
  locations: readonly LocationChoice[]
): string {
  if (!locations.length) return '';
  const anyCreated = locations.some((l) => time(l.created_at) !== null);
  let best: { id: string; t: number } | null = null;
  for (const l of locations) {
    const t = anyCreated ? time(l.created_at) : time(l.updated_at);
    if (t === null) continue;
    if (!best || t > best.t) best = { id: l.id, t };
  }
  return best?.id ?? locations[0].id;
}

export function pickDefaultLocationId({
  locations,
  currentLocationId,
  initialLocationId,
  lastUsedLocationId,
}: PickDefaultLocationInput): string {
  if (!locations.length) return currentLocationId ?? '';
  if (has(locations, currentLocationId)) return currentLocationId;
  if (has(locations, initialLocationId)) return initialLocationId;
  if (locations.length === 1) return locations[0].id;
  if (has(locations, lastUsedLocationId)) return lastUsedLocationId;
  return mostRecentLocationId(locations);
}
