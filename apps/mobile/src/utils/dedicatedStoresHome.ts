import type { MyDedicatedAssignment, SlotKey, SlotPreferences } from '../types/dedicatedAgents';
import { postingMatchesPrefs } from './slotPrefs';

export interface DedicatedHomeStore {
  locationId: string;
  storeName: string;
  slotKeys: string[];
  paused: boolean;
}

const SLOT_ORDER = ['morning', 'afternoon', 'evening'] as const;

/** Morning → afternoon → evening; unknown keys keep their relative order at the end. */
export function sortDedicatedSlotKeys(keys: string[]): string[] {
  return [...keys].sort((a, b) => {
    const ia = SLOT_ORDER.indexOf(a as (typeof SLOT_ORDER)[number]);
    const ib = SLOT_ORDER.indexOf(b as (typeof SLOT_ORDER)[number]);
    if (ia < 0 && ib < 0) return a.localeCompare(b);
    if (ia < 0) return 1;
    if (ib < 0) return -1;
    return ia - ib;
  });
}

export type BusinessesHubTab = 'dedicated' | 'referred';

/**
 * Openings the agent can still apply to and whose times they have turned on.
 * Applied, blocked and out-of-preference rows do not count. Without loaded
 * preferences every open row counts.
 */
export function countApplicableDedicatedOpenings(
  opportunities:
    | Array<{
        disabledReason?: string | null;
        application?: unknown;
        slots?: Array<{ slotKey: SlotKey }>;
      }>
    | null
    | undefined,
  prefs?: SlotPreferences | null
): number {
  return (opportunities ?? []).filter(
    (row) =>
      !row.disabledReason && !row.application && postingMatchesPrefs(row.slots ?? [], prefs)
  ).length;
}

/**
 * Initial My Businesses tab. A route param is ignored when that persona focus is off.
 */
export function resolveBusinessesHubTab(
  param: BusinessesHubTab | undefined,
  showDelivery: boolean,
  showCommercial: boolean
): BusinessesHubTab {
  if (param === 'dedicated' && showDelivery) return 'dedicated';
  if (param === 'referred' && showCommercial) return 'referred';
  if (showDelivery) return 'dedicated';
  return 'referred';
}

/** Agent Home "My dedicated stores": one row per store (removed assignments left out). */
export function groupDedicatedHomeStores(assignments: MyDedicatedAssignment[] | null | undefined): DedicatedHomeStore[] {
  const byStore = new Map<string, DedicatedHomeStore>();
  for (const a of assignments ?? []) {
    if ((a.status as string) === 'removed') continue;
    const row = byStore.get(a.locationId) ?? { locationId: a.locationId, storeName: a.storeName, slotKeys: [], paused: true };
    if (!row.slotKeys.includes(a.slotKey)) row.slotKeys.push(a.slotKey);
    if (a.status === 'active') row.paused = false;
    byStore.set(a.locationId, row);
  }
  return [...byStore.values()]
    .map((s) => ({ ...s, slotKeys: sortDedicatedSlotKeys(s.slotKeys) }))
    .sort((x, y) => x.storeName.localeCompare(y.storeName));
}

export interface DedicatedStoreGroup {
  locationId: string;
  storeName: string;
  assignments: MyDedicatedAssignment[];
}

/** My stores: live assignments grouped by store, slots in morning → evening order. */
export function groupAssignmentsByStore(
  assignments: MyDedicatedAssignment[] | null | undefined
): DedicatedStoreGroup[] {
  const byStore = new Map<string, DedicatedStoreGroup>();
  for (const a of assignments ?? []) {
    if ((a.status as string) === 'removed') continue;
    const row = byStore.get(a.locationId) ?? {
      locationId: a.locationId,
      storeName: a.storeName,
      assignments: [],
    };
    row.assignments.push(a);
    byStore.set(a.locationId, row);
  }
  return [...byStore.values()]
    .map((s) => ({
      ...s,
      assignments: [...s.assignments].sort((x, y) => {
        const ordered = sortDedicatedSlotKeys([x.slotKey, y.slotKey]);
        return ordered.indexOf(x.slotKey) - ordered.indexOf(y.slotKey);
      }),
    }))
    .sort((x, y) => x.storeName.localeCompare(y.storeName));
}
