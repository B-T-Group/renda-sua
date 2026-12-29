import type { MerchantPresence } from '../utils/merchantPresence';
import type { StoreFulfillmentSummary, StoreNextChange } from './stores';

/** A dish as GET /restaurants and GET /restaurants/:locationId/menu return it. Buyer prices only. */
export interface RestaurantDish {
  inventory_item_id: string;
  item_id: string;
  name: string;
  description: string | null;
  image_url: string | null;
  currency: string | null;
  /** Buyer prices (business price + Rendasua commission). Never computed on the client. */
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
  food_availability: {
    has_schedule: boolean;
    is_open_now: boolean;
    is_marked_unavailable_today: boolean;
    is_available_now: boolean;
    next_opening_at: string | null;
    refresh_at?: string | null;
    timezone: string;
  } | null;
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
  next_change: StoreNextChange | null;
  timezone: string | null;
  operating_hours: Record<string, { open?: string; close?: string; closed?: boolean }> | null;
  /** Business website (menu payload); null when not set. */
  website_url?: string | null;
  order_modes: StoreFulfillmentSummary;
  dish_count: number;
  preview_dishes: RestaurantDish[];
}

export interface RestaurantsPage {
  restaurants: RestaurantRow[];
  total: number;
  limit: number;
  offset: number;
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

export type RestaurantOrderMode = 'delivery' | 'pickup' | 'eat_in';
