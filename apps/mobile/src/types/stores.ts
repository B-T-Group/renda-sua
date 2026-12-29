import type { MerchantPresence } from '../utils/merchantPresence';
export interface CatalogStore {
  business_location_id: string;
  business_id: string;
  name: string;
  city?: string | null;
  logo_url: string | null;
  item_count: number;
  is_verified: boolean;
  can_accept_orders: boolean;
  orders_paused?: boolean;
  /** Detail responses only. */
  presence?: MerchantPresence | null;
  may_delay_confirmation?: boolean;
  is_storefront_visible: boolean;
  is_partner?: boolean;
  distance_meters?: number | null;
  /** Store header details (GET /inventory-items/stores/:id only). */
  address?: StoreHeaderAddress | null;
  phone?: string | null;
  email?: string | null;
  /** Business website (store detail only); null when not set. */
  website_url?: string | null;
  operating_hours?: Record<string, { open?: string; close?: string; closed?: boolean }> | null;
  is_open_now?: boolean | null;
  next_change?: StoreNextChange | null;
  timezone?: string | null;
  fulfillment?: StoreFulfillmentSummary | null;
  /** Signed-in caller follows this business. */
  following?: boolean;
}

export interface StoreHeaderAddress {
  line: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  latitude: number | null;
  longitude: number | null;
}

export interface StoreNextChange {
  type: 'opens' | 'closes';
  at: string;
  /** Store-local HH:mm. */
  local_time: string;
  day: string;
  is_today: boolean;
}

export interface StoreFulfillmentSummary {
  delivery: boolean;
  pickup: boolean;
  eat_in: boolean;
}

export interface CatalogStoresEnvelope {
  success: boolean;
  data: { stores: CatalogStore[] };
  message: string;
}

export interface CatalogStoreEnvelope {
  success: boolean;
  data: { store: CatalogStore };
  message: string;
}

/** A seller (business location) in the Exports seller directory. */
export interface ExportSeller extends CatalogStore {
  /** ISO-2 country of the location. */
  country: string | null;
  /** Newest live export listing in the current context (ISO). */
  latest_export_at: string | null;
}

export interface ExportSellersPage {
  stores: ExportSeller[];
  /** Sellers matching the context and search, before limit / offset. */
  total: number;
  /** Context country: origin (From) or viewer market (Into). */
  country: string | null;
}

export interface ExportSellersEnvelope {
  success: boolean;
  data: ExportSellersPage;
  message: string;
}
