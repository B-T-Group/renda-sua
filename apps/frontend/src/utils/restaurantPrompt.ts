import { isFoodCategoryName } from '../constants/food';
import { readLocationRestaurantSettings } from '../hooks/locationRestaurantSettingsQuery';

export type CookedFoodItemLike = {
  is_cooked_food?: boolean | null;
  item_sub_category?: { item_category?: { name?: string | null } | null } | null;
} | null | undefined;

/** Cooked food: is_cooked_food, or the "Restaurant & Cooked Food" category. */
export function isCookedFoodItem(item: CookedFoodItemLike): boolean {
  if (!item) return false;
  return item.is_cooked_food === true || isFoodCategoryName(item.item_sub_category?.item_category?.name);
}

const PROMPT_KEY_PREFIX = 'rendasua_restaurant_prompt_v1:';
const memorySeen = new Set<string>();

/** Once per location: remembered in this browser after the owner answers or dismisses. */
export function restaurantPromptSeen(locationId: string): boolean {
  if (memorySeen.has(locationId)) return true;
  try {
    return window.localStorage.getItem(PROMPT_KEY_PREFIX + locationId) === '1';
  } catch {
    return false;
  }
}

export function markRestaurantPromptSeen(locationId: string): void {
  memorySeen.add(locationId);
  try {
    window.localStorage.setItem(PROMPT_KEY_PREFIX + locationId, '1');
  } catch {
    /* storage unavailable: remembered for this session only */
  }
}

export function resetRestaurantPromptMemory() {
  memorySeen.clear();
}

const ITEM_COOKED_FOOD = `
  query ItemCookedFoodFlag($id: uuid!) {
    items_by_pk(id: $id) {
      id
      is_cooked_food
      item_sub_category {
        item_category {
          name
        }
      }
    }
  }
`;

type GqlClient = { request: <T>(q: string, v?: Record<string, unknown>) => Promise<T> };

export async function readItemCookedFood(client: GqlClient, itemId: string): Promise<CookedFoodItemLike> {
  const data = await client.request<{ items_by_pk: CookedFoodItemLike }>(ITEM_COOKED_FOOD, { id: itemId });
  return data?.items_by_pk ?? null;
}

export interface RestaurantPromptRequest {
  locationId: string;
  locationName?: string | null;
}

type Listener = (request: RestaurantPromptRequest) => void;
let listener: Listener | null = null;
const pending: RestaurantPromptRequest[] = [];

export function subscribeRestaurantPrompt(next: Listener): () => void {
  listener = next;
  let queued = pending.shift();
  while (queued) {
    next(queued);
    queued = pending.shift();
  }
  return () => {
    if (listener === next) listener = null;
  };
}

function emit(request: RestaurantPromptRequest) {
  if (listener) listener(request);
  else pending.push(request);
}

/**
 * After a cooked-food item was added to a location: ask the owner once whether to mark
 * the location as a restaurant, only if it isn't one yet. Never throws; never changes anything.
 */
export async function maybePromptRestaurantAfterCookedFoodAdd(params: {
  client: GqlClient | null | undefined;
  locationId: string | null | undefined;
  locationName?: string | null;
  item?: CookedFoodItemLike;
  itemId?: string | null;
  isOwner: boolean;
}): Promise<'prompted' | 'skipped'> {
  const { client, locationId } = params;
  if (!params.isOwner || !client || !locationId) return 'skipped';
  if (restaurantPromptSeen(locationId)) return 'skipped';
  try {
    let item = params.item;
    if (!isCookedFoodItem(item) && params.itemId && item?.is_cooked_food == null && !item?.item_sub_category) {
      item = await readItemCookedFood(client, params.itemId);
    }
    if (!isCookedFoodItem(item)) return 'skipped';
    const settings = await readLocationRestaurantSettings(client, locationId);
    if (!settings || settings.is_restaurant) return 'skipped';
    if (restaurantPromptSeen(locationId)) return 'skipped';
    emit({ locationId, locationName: params.locationName ?? null });
    return 'prompted';
  } catch {
    return 'skipped';
  }
}
