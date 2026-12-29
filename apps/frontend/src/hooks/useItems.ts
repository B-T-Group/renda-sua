import { useCallback, useEffect, useState } from 'react';
import { ItemImage } from '../types/image';
import type { FoodAvailabilitySlot } from '../types/food';
import type {
  ItemCondition,
  RejectionCategory,
} from '../types/itemRejectionRecovery';
import { useApiClient } from './useApiClient';
import { useDistanceMatrix } from './useDistanceMatrix';
import { useGraphQLRequest } from './useGraphQLRequest';
import { businessItemsApiParams } from '../utils/businessItemsApiParams';

export interface Item {
  id: string;
  name: string;
  description: string;
  item_sub_category_id: number;
  pay_on_delivery_enabled?: boolean;
  pay_at_pickup_enabled?: boolean;
  export_available?: boolean;
  export_markets?: Array<{ country_code: string }>;
  weight: number | null;
  weight_unit: string | null;
  dimensions?: string | null;
  price: number;
  currency: string;
  sku: string | null;
  brand_id: string | null;
  model: string | null;
  color: string | null;
  is_fragile: boolean;
  is_perishable: boolean;
  is_used: boolean;
  requires_special_handling: boolean;
  max_delivery_distance: number | null;
  estimated_delivery_time: number | null;
  /** Typical minutes to cook the dish (cooked food only). */
  preparation_minutes?: number | null;
  /** Durable cooked-food flag; independent of category. */
  is_cooked_food?: boolean | null;
  initial_deposit_enabled?: boolean | null;
  initial_deposit_percent?: number | null;
  min_order_quantity: number;
  max_order_quantity: number | null;
  is_active: boolean;
  moderation_status?: string | null;
  /** Set by API when moderation_status is rejected */
  rejection_reason?: string | null;
  /** Shopper likes on this item (all time). Absent on older backends. */
  likes_count?: number | null;
  /** Average client rating, null when the item has no ratings. */
  avg_rating?: number | null;
  /** Number of client ratings. */
  rating_count?: number | null;
  rejection_category?: RejectionCategory | null;
  condition?: ItemCondition | null;
  wear_note?: string | null;
  translation_available?: boolean | null;
  stripe_tax_code_id?: string | null;
  stripe_tax_code?: {
    id: string;
    name: string;
    description?: string | null;
    group_name?: string | null;
  } | null;
  business_id: string;
  created_at: string;
  updated_at: string;
  /** Business catalog favorite (from business-items page-data); business UI only. */
  is_favorite?: boolean;
  business?: {
    id: string;
    name: string;
    is_verified: boolean;
  };
  brand?: {
    id: string;
    name: string;
    description: string;
  };
  item_sub_category?: {
    id: number;
    name: string;
    google_product_category?: string | number | null;
    fb_product_category?: number | null;
    google_product_category_row?: {
      id?: string;
      name_en?: string | null;
      name_fr?: string | null;
    } | null;
    fb_product_category_row?: {
      id?: string;
      name_en?: string | null;
      name_fr?: string | null;
    } | null;
    item_category: {
      id: number;
      name: string;
    };
  };
  item_images?: ItemImage[];
  item_tags?: Array<{
    tag_id: string;
    tag: { id: string; name: string };
  }>;
  item_collections?: Array<{
    collection_id: string;
    collection: {
      id: string;
      slug: string;
      name_en: string;
      name_fr: string;
    };
  }>;
  /** Serving hours and sold-out state per location (cooked food only). */
  food_item_settings?: Array<{
    business_location_id: string;
    marked_unavailable_at: string | null;
    availability_slots?: FoodAvailabilitySlot[];
  }>;
  business_inventories?: {
    id: string;
    item_id: string;
    business_location_id: string;
    quantity: number;
    computed_available_quantity: number;
    reserved_quantity: number;
    selling_price: number;
    unit_cost: number;
    reorder_point: number;
    reorder_quantity: number;
    is_active: boolean;
    created_at: string;
    updated_at: string;
    business_location: {
      id: string;
      name: string;
      address_id: string;
      is_restaurant?: boolean | null;
    };
  }[];
  estimated_delivery_time_text?: string | null;
  estimated_distance_text?: string | null;
}

export interface Brand {
  id: string;
  name: string;
  description: string;
  created_at: string;
  updated_at: string;
}

export interface CreateItemData {
  name: string;
  description: string;
  item_sub_category_id: number;
  categoryName?: string;
  subCategoryName?: string;
  weight?: number;
  weight_unit?: string;
  dimensions?: string;
  price: number;
  currency: string;
  sku?: string;
  brand_id?: string;
  brandName?: string;
  model?: string;
  color?: string;
  is_fragile?: boolean;
  is_perishable?: boolean;
  is_used?: boolean;
  requires_special_handling?: boolean;
  max_delivery_distance?: number;
  estimated_delivery_time?: number;
  preparation_minutes?: number | null;
  /** Durable cooked-food flag; independent of category. */
  is_cooked_food?: boolean;
  initial_deposit_enabled?: boolean;
  initial_deposit_percent?: number | null;
  min_order_quantity?: number;
  max_order_quantity?: number;
  is_active?: boolean;
  pay_on_delivery_enabled?: boolean;
  pay_at_pickup_enabled?: boolean;
  /** When true, shoppers submit export interest instead of buying. */
  export_available?: boolean;
  /** Destination ISO-2 markets for export_available items. */
  export_market_country_codes?: string[];
  stripe_tax_code_id?: string;
  business_id: string;
  confirmWithdrawAppeal?: boolean;
}

export interface CreateBrandData {
  name: string;
  description: string;
}

const GET_BRANDS = `
  query GetBrands {
    brands(
      order_by: { name: asc }
    ) {
      id
      name
      description
      created_at
      updated_at
    }
  }
`;

const GET_ITEM_SUB_CATEGORIES = `
  query GetItemSubCategories {
    item_sub_categories(
      order_by: { name: asc }
    ) {
      id
      name
      description
      item_category {
        id
        name
      }
    }
  }
`;


export interface UseItemsOptions {
  /** When true, skip the initial fetch of items (e.g. when using page-data endpoint) */
  skipInitialItemsFetch?: boolean;
}

export const useItems = (
  businessId?: string,
  options?: UseItemsOptions
) => {
  const [items, setItems] = useState<Item[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [itemSubCategories, setItemSubCategories] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const apiClient = useApiClient();
  const { execute: executeBrandsQuery } = useGraphQLRequest(GET_BRANDS);
  const { execute: executeSubCategoriesQuery } = useGraphQLRequest(
    GET_ITEM_SUB_CATEGORIES
  );
  const { fetchDistanceMatrix } = useDistanceMatrix();

  // Create brand mutation
  const createBrandMutation = `
    mutation CreateBrand($brandData: brands_insert_input!) {
      insert_brands_one(object: $brandData) {
        id
        name
        description
        created_at
        updated_at
      }
    }
  `;
  const { execute: executeCreateBrand } =
    useGraphQLRequest(createBrandMutation);

  const fetchItems = useCallback(
    async (withDistanceMatrix = true) => {
      if (!businessId) {
        console.log('useItems: No businessId provided, skipping fetch');
        return;
      }

      console.log('useItems: Fetching items for businessId:', businessId);
      setLoading(true);
      setError(null);

      try {
        const response = await apiClient.get<{
          success: boolean;
          data: { items: any[] };
        }>('/business-items/items', businessItemsApiParams(businessId));
        console.log('useItems: Fetch result:', response.data);
        const fetchedItems = response.data?.data?.items ?? [];
        // Collect unique destination address IDs from all business_inventories
        const allAddressIds = fetchedItems
          .flatMap((item: any) =>
            (item.business_inventories || []).map((inv: any) =>
              String(inv.business_location?.address_id)
            )
          )
          .filter(Boolean);
        const uniqueAddressIds: string[] = Array.from(new Set(allAddressIds));
        // Call distance-matrix API if there are addresses
        let distanceMatrix: any = null;
        if (uniqueAddressIds.length > 0 && withDistanceMatrix) {
          try {
            distanceMatrix = await fetchDistanceMatrix({
              destination_address_ids: uniqueAddressIds,
            });
          } catch (e) {
            console.warn('Failed to fetch distance matrix:', e);
          }
        }
        // Map distances/times to items
        const updatedItems = fetchedItems.map((item: any) => {
          let estDeliveryTime: string | null = null;
          let estDistance: string | null = null;
          const addressId =
            item.business_inventories?.[0]?.business_location?.address_id;
          if (distanceMatrix && addressId) {
            const idx = distanceMatrix.destination_ids.indexOf(addressId);
            if (idx !== -1 && distanceMatrix.rows[0]?.elements[idx]) {
              const el = distanceMatrix.rows[0].elements[idx];
              estDeliveryTime = el.duration?.text || null;
              estDistance = el.distance?.text || null;
            }
          }
          return {
            ...item,
            estimated_delivery_time_text: estDeliveryTime,
            estimated_distance_text: estDistance,
          };
        });
        setItems(updatedItems);
      } catch (err) {
        console.error('useItems: Fetch error:', err);
        setError(err instanceof Error ? err.message : 'Failed to fetch items');
      } finally {
        setLoading(false);
      }
    },
    [businessId, apiClient, fetchDistanceMatrix]
  );

  const fetchSingleItem = useCallback(
    async (itemId: string) => {
      setLoading(true);
      setError(null);

      try {
        const response = await apiClient.get<{
          success: boolean;
          data: { item: any };
          message?: string;
        }>(`/business-items/items/${itemId}`, businessItemsApiParams(businessId));
        if (response.data.success && response.data.data?.item) {
          return response.data.data.item;
        }
        setError(
          response.data.message || 'Failed to fetch item'
        );
        return null;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to fetch item');
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [apiClient, businessId]
  );

  const fetchBrands = useCallback(async () => {
    try {
      const result = await executeBrandsQuery();
      setBrands(result.brands || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch brands');
    }
  }, [executeBrandsQuery]);

  const fetchItemSubCategories = useCallback(async () => {
    try {
      const result = await executeSubCategoriesQuery();
      setItemSubCategories(result.item_sub_categories || []);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to fetch item sub categories'
      );
    }
  }, [executeSubCategoriesQuery]);

  const createItem = useCallback(
    async (itemData: CreateItemData) => {
      if (!itemData.business_id) {
        throw new Error('business_id is required for creating items');
      }

      try {
        const { business_id: _businessId, ...body } = itemData;
        const response = await apiClient.post<{
          success: boolean;
          data: { item: Item };
        }>('/business-items/items', body, businessItemsApiParams(businessId));

        const created = response.data?.data?.item;
        await fetchItems();
        return created;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to create item');
        throw err;
      }
    },
    [apiClient, fetchItems, businessId]
  );

  const createBrand = useCallback(
    async (brandData: CreateBrandData) => {
      try {
        const result = await executeCreateBrand({ brandData });

        // Refresh brands after creating
        await fetchBrands();

        return result.insert_brands_one;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to create brand');
        throw err;
      }
    },
    [executeCreateBrand, fetchBrands]
  );

  const updateItem = useCallback(
    async (
      id: string,
      itemData: Omit<
        Partial<CreateItemData>,
        'brand_id' | 'weight' | 'weight_unit' | 'dimensions' | 'color' | 'model'
      > & {
        brand_id?: string | null;
        weight?: number | null;
        weight_unit?: string | null;
        dimensions?: string | null;
        color?: string | null;
        model?: string | null;
      },
      options?: { skipRefetch?: boolean }
    ) => {
      try {
        const response = await apiClient.patch<{
          success: boolean;
          data: { item: Item };
        }>(`/business-items/items/${id}`, itemData, businessItemsApiParams(businessId));

        const updated = response.data?.data?.item;

        if (options?.skipRefetch && updated) {
          setItems((prev) =>
            prev.map((it) => (it.id === id ? { ...it, ...updated } : it))
          );
          return updated;
        }

        await fetchItems();
        return updated;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to update item');
        throw err;
      }
    },
    [apiClient, fetchItems, businessId]
  );

  const publishItem = useCallback(
    async (itemId: string) => {
      const response = await apiClient.post<{
        success: boolean;
        data?: { item: { id: string; moderation_status: string } };
        error?: string;
      }>(`/business-items/items/${itemId}/publish`, {}, businessItemsApiParams(businessId));
      if (!response.data?.success) {
        throw new Error(response.data?.error || 'Failed to publish item');
      }
      return response.data.data?.item;
    },
    [apiClient, businessId]
  );

  const quickPublishItem = useCallback(
    async (
      itemId: string,
      body: { locationId: string; quantity?: number; sellingPrice?: number }
    ) => {
      const response = await apiClient.post<{
        success: boolean;
        data?: {
          item: { id: string; moderation_status: string };
          inventory: { id: string };
        };
        error?: string;
      }>(
        `/business-items/items/${itemId}/quick-publish`,
        body,
        businessItemsApiParams(businessId)
      );
      if (!response.data?.success) {
        throw new Error(response.data?.error || 'Failed to publish item');
      }
      return response.data.data;
    },
    [apiClient, businessId]
  );

  const setItemTags = useCallback(
    async (itemId: string, tags: string[]) => {
      const response = await apiClient.put<{
        success: boolean;
        data?: { tags: string[] };
        error?: string;
      }>(
        `/business-items/items/${itemId}/tags`,
        { tags },
        businessItemsApiParams(businessId)
      );
      if (!response.data?.success) {
        throw new Error(response.data?.error || 'Failed to update tags');
      }
      return response.data.data?.tags ?? [];
    },
    [apiClient, businessId]
  );

  const fetchItemAiProposal = useCallback(
    async (itemId: string): Promise<BusinessItemAiProposalPayload> => {
      const { data } = await apiClient.get<{
        success: boolean;
        item: BusinessItemAiProposalPayload['item'];
        proposal: BusinessItemAiProposalPayload['proposal'];
      }>(
        `/business-items/items/${itemId}/ai-proposal`,
        businessItemsApiParams(businessId)
      );
      return {
        item: data.item ?? null,
        proposal: data.proposal ?? null,
      };
    },
    [apiClient, businessId]
  );

  const acceptItemAiProposal = useCallback(
    async (
      itemId: string,
      edits?: {
        applyTitle?: boolean;
        applyDescription?: boolean;
        title?: string;
        description?: string;
        applyPrice?: boolean;
        price?: number;
      }
    ) => {
      const { data } = await apiClient.post<{ success: boolean }>(
        `/business-items/items/${itemId}/ai-proposal/accept`,
        edits ?? {},
        businessItemsApiParams(businessId)
      );
      return !!data.success;
    },
    [apiClient, businessId]
  );

  const declineItemAiProposal = useCallback(
    async (itemId: string) => {
      const { data } = await apiClient.post<{ success: boolean }>(
        `/business-items/items/${itemId}/ai-proposal/decline`,
        {},
        businessItemsApiParams(businessId)
      );
      return !!data.success;
    },
    [apiClient, businessId]
  );

  const getDraftSuggestions = useCallback(
    async (
      itemId: string
    ): Promise<import('../utils/draftSuggestions').DraftSuggestionsView | null> => {
      const { data } = await apiClient.get<{
        success: boolean;
        data?: import('../utils/draftSuggestions').DraftSuggestionsView;
      }>(
        `/business-items/items/${encodeURIComponent(itemId)}/draft-suggestions`,
        businessItemsApiParams(businessId)
      );
      return data?.success && data.data ? data.data : null;
    },
    [apiClient, businessId]
  );

  const applyDraftSuggestion = useCallback(
    async (
      itemId: string,
      field: 'title' | 'description'
    ): Promise<import('../utils/draftSuggestions').DraftSuggestionsView | null> => {
      const { data } = await apiClient.post<{
        success: boolean;
        data?: import('../utils/draftSuggestions').DraftSuggestionsView;
        error?: string;
      }>(
        `/business-items/items/${encodeURIComponent(itemId)}/draft-suggestions/apply`,
        { field },
        businessItemsApiParams(businessId)
      );
      if (!data?.success) {
        throw new Error(data?.error || 'Could not apply suggestion');
      }
      return data.data ?? null;
    },
    [apiClient, businessId]
  );

  const dismissDraftSuggestion = useCallback(
    async (
      itemId: string,
      body: { field: 'title' | 'description' | 'image'; imageId?: string }
    ): Promise<import('../utils/draftSuggestions').DraftSuggestionsView | null> => {
      const { data } = await apiClient.post<{
        success: boolean;
        data?: import('../utils/draftSuggestions').DraftSuggestionsView;
        error?: string;
      }>(
        `/business-items/items/${encodeURIComponent(itemId)}/draft-suggestions/dismiss`,
        body,
        businessItemsApiParams(businessId)
      );
      if (!data?.success) {
        throw new Error(data?.error || 'Could not dismiss suggestion');
      }
      return data.data ?? null;
    },
    [apiClient, businessId]
  );

  useEffect(() => {
    console.log('useItems: useEffect triggered, businessId:', businessId);
    if (businessId && !options?.skipInitialItemsFetch) {
      fetchItems(false);
    }
  }, [businessId, options?.skipInitialItemsFetch]);

  return {
    items,
    brands,
    itemSubCategories,
    loading,
    error,
    fetchItems,
    fetchSingleItem,
    fetchBrands,
    fetchItemSubCategories,
    createItem,
    createBrand,
    updateItem,
    publishItem,
    quickPublishItem,
    setItemTags,
    fetchItemAiProposal,
    acceptItemAiProposal,
    declineItemAiProposal,
    getDraftSuggestions,
    applyDraftSuggestion,
    dismissDraftSuggestion,
  };
};

export interface BusinessItemAiProposalPayload {
  item: {
    id: string;
    name: string;
    description: string | null;
    price?: number | string | null;
    currency?: string | null;
    moderation_status: string;
    item_images?: Array<{
      id: string;
      image_url: string;
      display_order: number;
    }>;
  } | null;
  proposal: {
    id: string;
    decision_reason: string | null;
    proposed_title: string | null;
    proposed_description: string | null;
    /** Present once the backend returns the price review; older servers omit it. */
    price_review?: {
      flagged: boolean;
      message: string | null;
      suggested_price: number | null;
    };
  } | null;
}
