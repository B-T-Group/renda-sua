import type { MerchantPresence } from '../utils/merchantPresence';
import { useCallback, useEffect, useState } from 'react';
import { ImageType } from '../types/image';
import type { FoodAvailability } from '../types/food';
import type {
  ItemVariant,
  VariantPriceOverride,
} from '../types/itemVariant';
import { useApiClient } from './useApiClient';

export interface InventoryItem {
  id: string;
  /** Item detail only: business or location is temporarily not accepting orders. */
  orders_paused?: boolean;
  presence?: MerchantPresence | null;
  business_location_id: string;
  item_id: string;
  computed_available_quantity: number;
  selling_price: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  viewsCount?: number;
  payments_enabled?: boolean;
  likes_count?: number;
  liked?: boolean;
  hasActiveDeal?: boolean;
  original_price?: number;
  discounted_price?: number;
  deal_discount_type?: 'percentage' | 'fixed';
  deal_discount_value?: number;
  deal_end_at?: string;
  /** Location-specific variant price overrides (shared stock). */
  variant_price_overrides?: VariantPriceOverride[];
  item: {
    id: string;
    name: string;
    export_available?: boolean;
    is_cooked_food?: boolean;
    preparation_minutes?: number | null;
    export_markets?: Array<{ country_code: string }> | null;
    description: string;
    pay_on_delivery_enabled?: boolean;
    pay_at_pickup_enabled?: boolean;
    price: number;
    currency: string;
    weight: number;
    weight_unit: string;
    dimensions?: string | null;
    item_sub_category_id: number;
    sku: string;
    brand: {
      id: string;
      name: string;
    };
    model: string;
    color: string;
    is_fragile: boolean;
    is_perishable: boolean;
    is_used: boolean;
    requires_special_handling: boolean;
    max_delivery_distance: number;
    estimated_delivery_time: number;
    min_order_quantity: number;
    max_order_quantity: number;
    is_active: boolean;
    created_at: string;
    updated_at: string;
    item_sub_category: {
      id: number;
      name: string;
      google_product_category?: string | number | null;
      google_product_category_row?: {
        id: string | number;
        name_en?: string | null;
        name_fr?: string | null;
      } | null;
      fb_product_category?: number | null;
      fb_product_category_row?: {
        id: number;
        name_en?: string | null;
        name_fr?: string | null;
      } | null;
      item_category: {
        id: number;
        name: string;
      };
    };
    item_images: Array<{
      id: string;
      image_url: string;
      image_type: ImageType;
      alt_text?: string;
      caption?: string;
      display_order: number;
    }>;
    tags?: Array<{ id: string; name: string }>;
    item_variants?: ItemVariant[];
  };
  food_availability?: FoodAvailability | null;
  /** Item detail only: what the item's store offers. */
  store_fulfillment?: { delivery: boolean; pickup: boolean; eat_in: boolean } | null;
  business_location: {
    id: string;
    business_id: string;
    name: string;
    location_type: string;
    is_primary: boolean;
    business: {
      id: string;
      name: string;
      is_verified: boolean;
      can_accept_orders?: boolean;
    };
    address: {
      id: string;
      address_line_1: string;
      address_line_2?: string;
      city: string;
      state: string;
      postal_code: string;
      country: string;
      instructions?: string;
    };
  };
}

export const useInventoryItem = (id: string | null) => {
  const [inventoryItem, setInventoryItem] = useState<InventoryItem | null>(
    null
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const apiClient = useApiClient();

  const fetchInventoryItem = useCallback(
    async (itemId: string) => {
      if (!apiClient) {
        setError('API client not available');
        return;
      }

      setLoading(true);
      setError(null);

      try {
        const response = await apiClient.get(`/inventory-items/${itemId}`);

        if (response.data.success) {
          setInventoryItem(response.data.data);
        } else {
          setError(response.data.message || 'Failed to fetch inventory item');
        }
      } catch (err: unknown) {
        console.error('Error fetching inventory item:', err);
        const errorMessage =
          (err as { response?: { data?: { message?: string } } })?.response
            ?.data?.message ||
          (err as { message?: string })?.message ||
          'An error occurred while fetching the inventory item';
        setError(errorMessage);
      } finally {
        setLoading(false);
      }
    },
    [apiClient]
  );

  const refetch = useCallback(async () => {
    if (id) {
      await fetchInventoryItem(id);
    }
  }, [fetchInventoryItem, id]);

  useEffect(() => {
    if (id) {
      fetchInventoryItem(id);
    } else {
      setInventoryItem(null);
      setError(null);
    }
  }, [id, fetchInventoryItem]);

  return {
    inventoryItem,
    loading,
    error,
    refetch,
  };
};
