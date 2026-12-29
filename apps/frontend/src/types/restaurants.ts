import type { MerchantPresence } from '../utils/merchantPresence';
import type { FoodAvailability } from './food';
import type { OperatingHours } from '../utils/operatingHours';

/** Shapes returned by GET /restaurants and GET /restaurants/:locationId/menu (#1224). */

export interface RestaurantNextChange {
  type: 'opens' | 'closes';
  at: string;
  local_time: string;
  day: string;
  is_today: boolean;
}

export interface RestaurantOrderModes {
  delivery: boolean;
  pickup: boolean;
  eat_in: boolean;
}

export interface RestaurantDish {
  inventory_item_id: string;
  item_id: string;
  name: string;
  description: string | null;
  image_url: string | null;
  currency: string | null;
  /** Buyer prices (business price + Rendasua commission). */
  client_price: number | null;
  client_pickup_price: number | null;
  client_original_price: number | null;
  client_discounted_price: number | null;
  client_pickup_discounted_price: number | null;
  has_active_deal: boolean;
  deal_end_at: string | null;
  preparation_minutes: number | null;
  pay_at_pickup_enabled: boolean;
  subcategory: { id: string; name: string } | null;
  /** Alcoholic drink; checkout asks for the legal-drinking-age confirmation. */
  is_alcohol?: boolean;
  food_availability: FoodAvailability | null;
}

export interface RestaurantRow {
  business_location_id: string;
  business_id: string;
  name: string;
  business_name: string | null;
  logo_url: string | null;
  cuisine_label: string | null;
  is_restaurant: boolean;
  city: string | null;
  state: string | null;
  country: string | null;
  distance_meters: number | null;
  is_verified: boolean;
  can_accept_orders: boolean;
  orders_paused?: boolean;
  /** Detail responses only. */
  presence?: MerchantPresence | null;
  may_delay_confirmation?: boolean;
  is_open_now: boolean | null;
  next_change: RestaurantNextChange | null;
  timezone: string | null;
  operating_hours: OperatingHours | null;
  /** Business website (menu payload); null when not set. */
  website_url?: string | null;
  order_modes: RestaurantOrderModes;
  dish_count: number;
  preview_dishes: RestaurantDish[];
}

export interface RestaurantMenuSection {
  /** Dish subcategory id, "section:<key>" for a section without a cooked row (Alcohol), null for none. */
  id: string | null;
  /** Fixed section key (breakfast … alcohol, other); null for any other subcategory. */
  key?: string | null;
  name: string | null;
  name_en?: string | null;
  name_fr?: string | null;
  sort_order?: number;
  dishes: RestaurantDish[];
}

export interface RestaurantMenu {
  restaurant: RestaurantRow;
  sections: RestaurantMenuSection[];
}

export interface RestaurantsPage {
  restaurants: RestaurantRow[];
  total: number;
  limit: number;
  offset: number;
}

export type RestaurantOrderMode = 'delivery' | 'pickup' | 'eat_in';

/** Buyer price for the chosen order mode. Pickup and eat-in use the pickup rate. */
export function dishBuyerPrice(
  dish: RestaurantDish,
  mode: RestaurantOrderMode
): { price: number | null; original: number | null } {
  if (mode !== 'delivery' && dish.client_pickup_price != null) {
    const deal = dish.has_active_deal ? dish.client_pickup_discounted_price : null;
    return {
      price: deal ?? dish.client_pickup_price,
      original: deal != null ? dish.client_pickup_price : null,
    };
  }
  const deal = dish.has_active_deal ? dish.client_discounted_price : null;
  return {
    price: deal ?? dish.client_price,
    original: deal != null ? dish.client_original_price ?? dish.client_price : null,
  };
}

/** Modes the restaurant offers, in display order. Delivery is the default when offered. */
export function offeredModes(modes: RestaurantOrderModes | undefined): RestaurantOrderMode[] {
  if (!modes) return [];
  return (['delivery', 'pickup', 'eat_in'] as RestaurantOrderMode[]).filter(
    (mode) => modes[mode] === true
  );
}

export function restaurantPath(locationId: string): string {
  return '/store/' + encodeURIComponent(locationId) + '?menu=food';
}
