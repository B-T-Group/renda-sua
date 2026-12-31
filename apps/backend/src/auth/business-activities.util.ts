/**
 * Business activities chosen in the pre-signup "What do you offer?" step.
 * Multi-select: store items, restaurant / meals, item rentals.
 *
 * Stored as-is in `businesses.signup_activities` so business setup can tell a
 * restaurant-only signup from a restaurant mixed with other activities (the
 * restaurant flag is per location and drives commission). `main_interest`
 * keeps its existing three values.
 */
export const BUSINESS_ACTIVITIES = ['store', 'restaurant', 'rentals'] as const;
export type BusinessActivity = (typeof BUSINESS_ACTIVITIES)[number];
export type BusinessMainInterestValue = 'sell_items' | 'rent_items' | 'both';

const ACTIVITY_ORDER: Record<BusinessActivity, number> = {
  store: 0,
  restaurant: 1,
  rentals: 2,
};

function isBusinessActivity(value: unknown): value is BusinessActivity {
  return (
    typeof value === 'string' &&
    (BUSINESS_ACTIVITIES as readonly string[]).includes(value)
  );
}

/**
 * Normalizes an activities value from a request body (array) or a query
 * string ("store,rentals"). Unknown entries are dropped, duplicates removed,
 * and the result is returned in a stable order. Returns undefined when
 * nothing valid remains.
 */
export function normalizeBusinessActivities(
  raw: unknown
): BusinessActivity[] | undefined {
  let list: unknown[];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (typeof raw === 'string') {
    list = raw.split(',');
  } else {
    return undefined;
  }
  const set = new Set<BusinessActivity>();
  for (const entry of list) {
    const v = typeof entry === 'string' ? entry.trim().toLowerCase() : entry;
    if (isBusinessActivity(v)) set.add(v);
  }
  if (set.size === 0) return undefined;
  return [...set].sort((a, b) => ACTIVITY_ORDER[a] - ACTIVITY_ORDER[b]);
}

/**
 * Deep-link aliases accepted for `/signup?intent=` and social sign-in intents.
 * `restaurant` is the short alias for the restaurant signup link.
 */
const SIGNUP_INTENT_ALIASES: Record<string, string> = {
  restaurant: 'business_restaurant',
  buy: 'client',
  sell: 'business_sell',
  rent: 'business_rent',
  deliver: 'agent',
};

/** Maps aliases to canonical signup intents; leaves other values unchanged. */
export function normalizeSignupIntent(
  raw: string | null | undefined
): string | undefined {
  const v = raw?.trim().toLowerCase();
  if (!v) return undefined;
  return SIGNUP_INTENT_ALIASES[v] ?? v;
}

/** Activities implied by a single canonical (or alias) business intent. */
export function activitiesFromSignupIntent(
  intent: string | null | undefined
): BusinessActivity[] | undefined {
  switch (normalizeSignupIntent(intent)) {
    case 'business_restaurant':
      return ['restaurant'];
    case 'business_rent':
      return ['rentals'];
    case 'business_sell':
      return ['store'];
    default:
      return undefined;
  }
}

/** Maps activities to the existing `businesses.main_interest` values. */
export function mainInterestFromActivities(
  activities: BusinessActivity[]
): BusinessMainInterestValue {
  const sells =
    activities.includes('store') || activities.includes('restaurant');
  const rents = activities.includes('rentals');
  if (sells && rents) return 'both';
  if (rents) return 'rent_items';
  return 'sell_items';
}

/**
 * True when the restaurant choice is unambiguous: restaurant was picked and
 * no other activity was. Mixed selections keep the restaurant confirmation
 * during business setup.
 */
export function isRestaurantOnly(
  activities: BusinessActivity[] | undefined
): boolean {
  return (
    !!activities && activities.length === 1 && activities[0] === 'restaurant'
  );
}

interface BusinessActivitiesWriter {
  executeMutation<T = unknown>(
    mutation: string,
    variables?: Record<string, unknown>
  ): Promise<T>;
}

/**
 * Saves the pre-signup activities on a newly created business.
 * Best effort: a failure (for example the column not yet migrated) is logged
 * and never blocks account creation. main_interest is written in the same
 * user insert, so the core choice is kept even if this write fails.
 */
export async function saveBusinessSignupActivities(
  hasura: BusinessActivitiesWriter,
  businessId: string | undefined,
  activities: BusinessActivity[] | undefined,
  onError?: (message: string) => void
): Promise<void> {
  if (!businessId || !activities?.length) return;
  try {
    await hasura.executeMutation(
      `mutation SaveBusinessSignupActivities($id: uuid!, $activities: [String!]) {
        update_businesses_by_pk(pk_columns: { id: $id }, _set: { signup_activities: $activities }) { id }
      }`,
      { id: businessId, activities: [...activities] }
    );
  } catch (err) {
    onError?.(err instanceof Error ? err.message : String(err));
  }
}

/**
 * True when both restaurant and retail/rentals are selected, meaning
 * onboarding provisions two business_locations with the same name and address:
 * one store (is_restaurant=false, primary) and one restaurant (is_restaurant=true).
 */
export function hasDualLocationActivities(
  activities: readonly BusinessActivity[] | undefined
): boolean {
  if (!activities || activities.length < 2) return false;
  return (
    activities.includes('restaurant') &&
    (activities.includes('store') || activities.includes('rentals'))
  );
}

export interface ActivityLocationSpec {
  isRestaurant: boolean;
  isPrimary: boolean;
}

/**
 * Resolves the business_location rows to provision for the selected activities:
 * - restaurant only -> 1 location (primary, is_restaurant=true)
 * - store and/or rentals -> 1 location (primary, is_restaurant=false)
 * - restaurant + (store and/or rentals) -> 2 locations with the same name & address:
 *   primary store (is_restaurant=false) + secondary restaurant (is_restaurant=true).
 */
export function resolveActivityLocationSpecs(
  activities: readonly BusinessActivity[] | undefined
): ActivityLocationSpec[] {
  if (isRestaurantOnly(activities ? [...activities] : undefined)) {
    return [{ isRestaurant: true, isPrimary: true }];
  }
  if (hasDualLocationActivities(activities)) {
    return [
      { isRestaurant: false, isPrimary: true },
      { isRestaurant: true, isPrimary: false },
    ];
  }
  return [{ isRestaurant: false, isPrimary: true }];
}
